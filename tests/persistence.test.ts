import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import {
  APP_SCHEMA_VERSION,
  NewerSchemaVersionError,
  WorkspaceDatabase,
  type Migration,
} from '../server/db.js';
import { createEmptyStore, createSeededStore } from '../server/store.js';

const tmpDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tpb-persist-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup failures
    }
  }
});

describe('WorkspaceDatabase SQLite persistence', () => {
  it('round-trips workspace state across a simulated restart', () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, 'workspace.db');

    const db1 = new WorkspaceDatabase({ dbPath });
    db1.open();
    expect(db1.isOpen()).toBe(true);
    expect(db1.getSchemaVersion()).toBe(APP_SCHEMA_VERSION);

    const store = createEmptyStore();
    store.setupComplete = true;
    store.companyName = 'Acme Logistics';
    store.clients.push({
      id: 1,
      company: 'Harbor Freight Co',
      contact: 'Alice Smith',
      email: 'alice@harbor.example',
      phone: '555-0100',
      address: '100 Dock Rd',
      industry: 'Shipping',
      status: 'Active',
      notes: '',
      createdAt: '2026-01-01',
    });
    const dirty = db1.flushNow(store);
    expect(dirty.length).toBeGreaterThan(0);

    // Unchanged save should write zero collections
    expect(db1.flushNow(store)).toEqual([]);
    db1.close();

    // Simulated restart
    const db2 = new WorkspaceDatabase({ dbPath });
    db2.open();
    const loaded = db2.loadState(createEmptyStore());
    db2.close();

    expect(loaded).not.toBeNull();
    expect(loaded!.companyName).toBe('Acme Logistics');
    expect(loaded!.clients).toHaveLength(1);
    expect(loaded!.clients[0].company).toBe('Harbor Freight Co');
  });

  it('rolls back atomically when a crash occurs inside the write transaction', () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, 'workspace.db');

    const db = new WorkspaceDatabase({ dbPath });
    db.open();

    const initial = createEmptyStore();
    initial.companyName = 'Before Crash';
    initial.products.push({
      id: 1,
      sku: 'SKU-001',
      name: 'Original Widget',
      category: 'Hardware',
      quantity: 10,
      minQuantity: 2,
      costPrice: 5,
      unitPrice: 15,
      supplier: 'Vendor A',
      location: 'Bin A',
      description: '',
    });
    db.flushNow(initial);

    const mutated = structuredClone(initial);
    mutated.companyName = 'After Crash Partial';
    mutated.products[0].name = 'Corrupted Partial Widget';
    mutated.clients.push({
      id: 99,
      company: 'Should Not Persist',
      contact: 'Nobody',
      email: 'n@example.com',
      phone: '',
      address: '',
      industry: '',
      status: 'Active',
      notes: '',
      createdAt: '2026-01-02',
    });

    expect(() =>
      db.persistDirtyCollections(mutated, {
        beforeCommitHook: () => {
          throw new Error('SIMULATED_POWER_LOSS');
        },
      })
    ).toThrow('SIMULATED_POWER_LOSS');

    db.close();

    // Reopen and verify database holds strictly the prior committed snapshot
    const dbAfter = new WorkspaceDatabase({ dbPath });
    dbAfter.open();
    const loaded = dbAfter.loadState(createEmptyStore())!;
    dbAfter.close();

    expect(loaded.companyName).toBe('Before Crash');
    expect(loaded.products[0].name).toBe('Original Widget');
    expect(loaded.clients).toHaveLength(0);
  });

  it('applies forward-only migrations and refuses databases from newer schema versions', () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, 'migrate.db');

    // Create v1 database manually
    const raw = new Database(dbPath);
    raw.exec(`
      CREATE TABLE schema_version (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
      CREATE TABLE collections (
        name TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO schema_version (version, name, applied_at)
      VALUES (1, 'initial_collections', '2026-01-01T00:00:00.000Z');
    `);
    raw.close();

    const db = new WorkspaceDatabase({ dbPath });
    db.open();
    expect(db.getSchemaVersion()).toBe(APP_SCHEMA_VERSION);
    db.close();

    // Bump schema version beyond app max version to verify refusal
    const rawNewer = new Database(dbPath);
    rawNewer
      .prepare('INSERT INTO schema_version (version, name, applied_at) VALUES (?, ?, ?)')
      .run(APP_SCHEMA_VERSION + 5, 'future_migration', new Date().toISOString());
    rawNewer.close();

    const dbRefused = new WorkspaceDatabase({ dbPath });
    expect(() => dbRefused.open()).toThrow(NewerSchemaVersionError);
    expect(dbRefused.recoveryRequired).toBe(true);
    expect(dbRefused.newerSchemaVersion).toBe(true);
    expect(dbRefused.isOpen()).toBe(false);

    // Also verify custom forward migration works
    const dbPath2 = path.join(dir, 'custom-mig.db');
    const customMigs: Migration[] = [
      {
        version: 1,
        name: 'v1_base',
        up(handle) {
          handle.exec('CREATE TABLE t1 (id INTEGER PRIMARY KEY)');
        },
      },
      {
        version: 2,
        name: 'v2_add_col',
        up(handle) {
          handle.exec('ALTER TABLE t1 ADD COLUMN note TEXT');
        },
      },
    ];
    const dbCustom = new WorkspaceDatabase({ dbPath: dbPath2, migrations: customMigs });
    dbCustom.open();
    expect(dbCustom.getSchemaVersion()).toBe(2);
    dbCustom.close();
  });

  it('creates online SQLite backups, prunes to 14 newest, and restores with a safety backup', async () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, 'workspace.db');

    const db = new WorkspaceDatabase({ dbPath, maxBackups: 14 });
    db.open();

    const stateA = createSeededStore();
    stateA.companyName = 'Snapshot Alpha';
    db.flushNow(stateA);

    const firstBackup = await db.createBackup('manual', stateA);
    expect(fs.existsSync(path.join(db.backupDir, firstBackup.filename))).toBe(true);

    // Create 16 more backups and assert retention caps at 14
    for (let i = 0; i < 16; i++) {
      await db.createBackup('daily');
    }
    const afterPrune = db.listBackups();
    expect(afterPrune.length).toBeLessThanOrEqual(14);

    // Mutate state, create explicit named backup of Alpha, mutate again to Beta, then restore
    stateA.companyName = 'State Alpha Restorable';
    const alphaSnap = await db.createBackup('manual', stateA);

    const stateB = structuredClone(stateA);
    stateB.companyName = 'State Beta Overwrite';
    db.flushNow(stateB);

    const restored = await db.restoreFromBackup(alphaSnap.filename);
    expect(restored.restoredFrom).toBe(alphaSnap.filename);
    expect(restored.safetyBackup).toBeTruthy();

    const reloaded = db.loadState(createEmptyStore())!;
    expect(reloaded.companyName).toBe('State Alpha Restorable');
    db.close();
  });

  it('detects database corruption without deleting or overwriting the original file', () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, 'corrupt.db');
    const garbage = Buffer.from('NOT A VALID SQLITE DATABASE FILE - PRESERVE ME!');
    fs.writeFileSync(dbPath, garbage);

    const db = new WorkspaceDatabase({ dbPath });
    db.open();

    expect(db.isOpen()).toBe(false);
    expect(db.recoveryRequired).toBe(true);
    expect(db.recoveryError).toBeTruthy();
    expect(fs.existsSync(dbPath)).toBe(true);
    expect(fs.readFileSync(dbPath)).toEqual(garbage);
  });
});
