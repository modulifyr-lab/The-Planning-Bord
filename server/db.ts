import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type { BackupFileInfo, CachedSignedLease, RecoveryStatusResponse } from './types.js';
import type { AppStoreState } from './store.js';

export const APP_SCHEMA_VERSION = 2;
export const MAX_BACKUPS_RETAINED = 14;
export const PERSIST_DEBOUNCE_MS = 250;

export interface Migration {
  version: number;
  name: string;
  up(db: Database.Database): void;
}

export const DEFAULT_MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_collections_and_meta',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS collections (
          name TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          hash TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 2,
    name: 'trial_state_and_indexes',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS trial_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          started_at TEXT NOT NULL,
          last_seen_at TEXT NOT NULL,
          product_slug TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_collections_updated_at ON collections(updated_at);
      `);
    },
  },
];

export class NewerSchemaVersionError extends Error {
  constructor(
    public readonly dbVersion: number,
    public readonly appVersion: number
  ) {
    super(
      `This database was created by a newer version of The Planning Bord (schema v${dbVersion}; this app supports up to v${appVersion}). Please update the application before opening this workspace.`
    );
    this.name = 'NewerSchemaVersionError';
  }
}

export const STORE_COLLECTION_KEYS: (keyof AppStoreState)[] = [
  'setupComplete',
  'companyName',
  'businessType',
  'licenseTier',
  'licenseKey',
  'globalOrderEmail',
  'smtpConfig',
  'featureToggles',
  'hiddenDashboardWidgets',
  'dashboardKpiConfig',
  'updaterConfig',
  'licenseConfig',
  'companyProfile',
  'fiscalConfig',
  'rolePermissions',
  'users',
  'products',
  'sales',
  'tools',
  'employees',
  'invites',
  'leaveRequests',
  'attendance',
  'clients',
  'services',
  'projects',
  'projectPhases',
  'projectMilestones',
  'tasks',
  'timeEntries',
  'crmDeals',
  'suppliers',
  'purchaseOrders',
  'salesOrders',
  'quotes',
  'contracts',
  'invoices',
  'payments',
  'expenses',
  'glAccounts',
  'journalEntries',
  'assets',
  'slas',
  'workflows',
  'approvals',
  'scheduledTasks',
  'complaints',
  'auditLogs',
  'messages',
  'notifications',
  'integrations',
];

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function formatBackupTimestamp(date = new Date()): string {
  return date.toISOString().replace(/[:.]/g, '-');
}

function parseBackupReason(filename: string): BackupFileInfo['reason'] {
  if (filename.includes('-daily-')) return 'daily';
  if (filename.includes('-pre-update-')) return 'pre-update';
  if (filename.includes('-manual-')) return 'manual';
  if (filename.includes('-safety-')) return 'safety';
  return 'unknown';
}

export function resolveDefaultDbPath(): string {
  const baseDir = process.env.USER_DATA_DIR || process.cwd();
  return path.join(baseDir, 'planning-bord.db');
}

export interface WorkspaceDbOptions {
  dbPath?: string;
  migrations?: Migration[];
  maxSchemaVersion?: number;
  maxBackups?: number;
  debounceMs?: number;
}

export class WorkspaceDatabase {
  public readonly dbPath: string;
  public readonly backupDir: string;
  private readonly migrations: Migration[];
  private readonly maxSchemaVersion: number;
  private readonly maxBackups: number;
  private readonly debounceMs: number;

  private db: Database.Database | null = null;
  private lastHashes = new Map<string, string>();
  private debounceTimer: NodeJS.Timeout | null = null;
  private pendingStateProvider: (() => AppStoreState) | null = null;

  public recoveryRequired = false;
  public recoveryError: string | null = null;
  public newerSchemaVersion = false;
  public schemaVersion = 0;

  constructor(options: WorkspaceDbOptions = {}) {
    this.dbPath = path.resolve(options.dbPath || resolveDefaultDbPath());
    this.backupDir = path.join(path.dirname(this.dbPath), 'backups');
    this.migrations = [...(options.migrations || DEFAULT_MIGRATIONS)].sort((a, b) => a.version - b.version);
    this.maxSchemaVersion =
      options.maxSchemaVersion ??
      (this.migrations.length > 0 ? this.migrations[this.migrations.length - 1].version : APP_SCHEMA_VERSION);
    this.maxBackups = options.maxBackups ?? MAX_BACKUPS_RETAINED;
    this.debounceMs = Math.min(options.debounceMs ?? PERSIST_DEBOUNCE_MS, PERSIST_DEBOUNCE_MS);
  }

  public open(): void {
    fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    fs.mkdirSync(this.backupDir, { recursive: true });

    let handle: Database.Database | null = null;
    try {
      handle = new Database(this.dbPath);

      // Run integrity check first before touching or modifying anything
      const integrityRows = handle.pragma('integrity_check') as { integrity_check?: string }[];
      const integrityOk =
        Array.isArray(integrityRows) &&
        integrityRows.length === 1 &&
        String(integrityRows[0]?.integrity_check || '').toLowerCase() === 'ok';

      if (!integrityOk) {
        const msg = integrityRows
          .map((r) => r.integrity_check)
          .filter(Boolean)
          .join('; ');
        handle.close();
        this.db = null;
        this.recoveryRequired = true;
        this.recoveryError = `Database integrity check failed: ${msg || 'Unknown corruption'}. Original file was left untouched.`;
        return;
      }

      handle.pragma('journal_mode = WAL');
      handle.pragma('synchronous = NORMAL');
      handle.pragma('foreign_keys = ON');

      this.runMigrations(handle);
      this.db = handle;
      this.recoveryRequired = false;
      this.recoveryError = null;
      this.newerSchemaVersion = false;
    } catch (err: any) {
      if (handle) {
        try {
          handle.close();
        } catch {
          // ignore close errors
        }
      }
      this.db = null;
      if (err instanceof NewerSchemaVersionError) {
        this.recoveryRequired = true;
        this.newerSchemaVersion = true;
        this.schemaVersion = err.dbVersion;
        this.recoveryError = err.message;
        throw err;
      }
      this.recoveryRequired = true;
      this.recoveryError = `Failed to open database: ${err?.message || String(err)}. Original file was left untouched.`;
    }
  }

  private runMigrations(handle: Database.Database): void {
    handle.exec(`
      CREATE TABLE IF NOT EXISTS schema_version (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);

    const row = handle.prepare('SELECT COALESCE(MAX(version), 0) AS v FROM schema_version').get() as { v: number };
    const currentVersion = Number(row?.v || 0);
    this.schemaVersion = currentVersion;

    if (currentVersion > this.maxSchemaVersion) {
      throw new NewerSchemaVersionError(currentVersion, this.maxSchemaVersion);
    }

    const insertVersion = handle.prepare(
      'INSERT INTO schema_version (version, name, applied_at) VALUES (?, ?, ?)'
    );

    const pending = this.migrations.filter((m) => m.version > currentVersion && m.version <= this.maxSchemaVersion);
    for (const migration of pending) {
      const apply = handle.transaction(() => {
        migration.up(handle);
        insertVersion.run(migration.version, migration.name, new Date().toISOString());
      });
      apply();
      this.schemaVersion = migration.version;
    }
  }

  public isOpen(): boolean {
    return this.db !== null && !this.recoveryRequired;
  }

  public getSchemaVersion(): number {
    return this.schemaVersion;
  }

  public hasPersistedState(): boolean {
    if (!this.db) return false;
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM collections').get() as { cnt: number };
    return Number(row?.cnt || 0) > 0;
  }

  public loadState(emptyFallback: AppStoreState): AppStoreState | null {
    if (!this.db) return null;
    const rows = this.db.prepare('SELECT name, data, hash FROM collections').all() as {
      name: string;
      data: string;
      hash: string;
    }[];
    if (!rows || rows.length === 0) {
      return null;
    }

    const next: AppStoreState = structuredClone(emptyFallback);
    this.lastHashes.clear();
    for (const row of rows) {
      this.lastHashes.set(row.name, row.hash);
      if (STORE_COLLECTION_KEYS.includes(row.name as keyof AppStoreState)) {
        try {
          (next as Record<string, any>)[row.name] = JSON.parse(row.data);
        } catch {
          // leave empty fallback for unrecognized field
        }
      }
    }
    return next;
  }

  /**
   * Computes JSON hashes per collection and writes only changed collections inside ONE SQLite transaction.
   * Accepts an optional `beforeCommitHook` strictly for automated crash/atomicity testing.
   */
  public persistDirtyCollections(
    state: AppStoreState,
    options?: { force?: boolean; beforeCommitHook?: () => void }
  ): string[] {
    if (!this.db || this.recoveryRequired) return [];

    const dirty: { name: string; data: string; hash: string }[] = [];
    for (const key of STORE_COLLECTION_KEYS) {
      const val = (state as unknown as Record<string, unknown>)[key];
      const serialized = JSON.stringify(val ?? null);
      const hash = sha256(serialized);
      if (options?.force || this.lastHashes.get(key) !== hash) {
        dirty.push({ name: key, data: serialized, hash });
      }
    }

    if (dirty.length === 0) return [];

    const nowIso = new Date().toISOString();
    const upsert = this.db.prepare(`
      INSERT INTO collections (name, data, hash, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(name) DO UPDATE SET
        data = excluded.data,
        hash = excluded.hash,
        updated_at = excluded.updated_at
    `);

    const tx = this.db.transaction((rows: typeof dirty) => {
      for (const row of rows) {
        upsert.run(row.name, row.data, row.hash, nowIso);
      }
      if (options?.beforeCommitHook) {
        options.beforeCommitHook();
      }
    });

    tx(dirty);

    for (const row of dirty) {
      this.lastHashes.set(row.name, row.hash);
    }
    return dirty.map((d) => d.name);
  }

  public schedulePersist(getState: () => AppStoreState): void {
    if (!this.db || this.recoveryRequired) return;
    this.pendingStateProvider = getState;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      const provider = this.pendingStateProvider;
      this.pendingStateProvider = null;
      if (provider) {
        try {
          this.persistDirtyCollections(provider());
        } catch (err) {
          console.error('[DB] Debounced persist failed:', err);
        }
      }
    }, this.debounceMs);
  }

  public flushNow(stateOverride?: AppStoreState): string[] {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    const provider = this.pendingStateProvider;
    this.pendingStateProvider = null;
    const target = stateOverride || (provider ? provider() : null);
    if (!target || !this.db || this.recoveryRequired) return [];
    return this.persistDirtyCollections(target);
  }

  public clearCollectionsForReset(preserveTrial = true): void {
    if (!this.db || this.recoveryRequired) return;
    const tx = this.db.transaction(() => {
      this.db!.prepare('DELETE FROM collections').run();
      if (!preserveTrial) {
        this.db!.prepare('DELETE FROM trial_state').run();
      }
    });
    tx();
    this.lastHashes.clear();
  }

  // Meta key-value store (used for signed license lease cache, etc.)
  public getMeta(key: string): string | null {
    if (!this.db || this.recoveryRequired) return null;
    const row = this.db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined;
    return row ? row.value : null;
  }

  public setMeta(key: string, value: string): void {
    if (!this.db || this.recoveryRequired) return;
    this.db
      .prepare(
        `INSERT INTO meta (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      )
      .run(key, value);
  }

  public deleteMeta(key: string): void {
    if (!this.db || this.recoveryRequired) return;
    this.db.prepare('DELETE FROM meta WHERE key = ?').run(key);
  }

  public loadLease(): CachedSignedLease | null {
    const raw = this.getMeta('signed_license_lease');
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<CachedSignedLease>;
      if (typeof parsed.rawBody !== 'string' || typeof parsed.signature !== 'string') return null;
      return {
        rawBody: parsed.rawBody,
        signature: parsed.signature,
        licenseKey: String(parsed.licenseKey || ''),
        deviceId: String(parsed.deviceId || ''),
        cachedAt: String(parsed.cachedAt || new Date().toISOString()),
        source: parsed.source === 'offline-file' ? 'offline-file' : 'online',
        serverUrl: parsed.serverUrl,
        productSlug: parsed.productSlug,
        keyId: parsed.keyId,
      };
    } catch {
      return null;
    }
  }

  public saveLease(entry: CachedSignedLease): void {
    this.setMeta('signed_license_lease', JSON.stringify(entry));
  }

  public clearLease(): void {
    this.deleteMeta('signed_license_lease');
  }

  /**
   * Persistent 14-day trial clock in SQLite with monotonic last_seen_at protection.
   */
  public getOrStartTrial(productSlug = 'planning-bord', nowMs = Date.now()): {
    startedAt: string;
    lastSeenAt: string;
  } {
    const nowIso = new Date(nowMs).toISOString();
    if (!this.db || this.recoveryRequired) {
      return { startedAt: nowIso, lastSeenAt: nowIso };
    }
    const existing = this.db
      .prepare('SELECT started_at, last_seen_at FROM trial_state WHERE id = 1')
      .get() as { started_at: string; last_seen_at: string } | undefined;

    if (!existing) {
      this.db
        .prepare('INSERT INTO trial_state (id, started_at, last_seen_at, product_slug) VALUES (1, ?, ?, ?)')
        .run(nowIso, nowIso, productSlug);
      return { startedAt: nowIso, lastSeenAt: nowIso };
    }

    const lastSeenMs = Date.parse(existing.last_seen_at);
    if (Number.isNaN(lastSeenMs) || nowMs > lastSeenMs) {
      this.db.prepare('UPDATE trial_state SET last_seen_at = ? WHERE id = 1').run(nowIso);
      return { startedAt: existing.started_at, lastSeenAt: nowIso };
    }
    return { startedAt: existing.started_at, lastSeenAt: existing.last_seen_at };
  }

  public setTrialStartedAtForTest(startedAtIso: string, lastSeenAtIso?: string): void {
    if (!this.db) return;
    const seen = lastSeenAtIso || startedAtIso;
    this.db
      .prepare(
        `INSERT INTO trial_state (id, started_at, last_seen_at, product_slug)
         VALUES (1, ?, ?, 'planning-bord')
         ON CONFLICT(id) DO UPDATE SET started_at = excluded.started_at, last_seen_at = excluded.last_seen_at`
      )
      .run(startedAtIso, seen);
  }

  /**
   * Uses the official SQLite Online Backup API (never a raw file copy while open).
   */
  public async createBackup(
    reason: 'daily' | 'pre-update' | 'manual' | 'safety' = 'manual',
    stateToFlush?: AppStoreState
  ): Promise<BackupFileInfo> {
    if (!this.db || this.recoveryRequired) {
      throw new Error('Cannot create backup while database is unavailable or in recovery mode.');
    }
    if (stateToFlush) {
      this.flushNow(stateToFlush);
    }
    fs.mkdirSync(this.backupDir, { recursive: true });
    const filename = `planning-bord-${reason}-${formatBackupTimestamp()}.db`;
    const destPath = path.join(this.backupDir, filename);
    await this.db.backup(destPath);
    const stat = fs.statSync(destPath);
    this.pruneOldBackups();
    return {
      filename,
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString(),
      reason,
      schemaVersion: this.schemaVersion,
    };
  }

  public async maybeRunDailyBackup(now = new Date()): Promise<BackupFileInfo | null> {
    if (!this.db || this.recoveryRequired) return null;
    const todayPrefix = now.toISOString().slice(0, 10);
    const existing = this.listBackups().find(
      (b) => b.reason === 'daily' && b.createdAt.slice(0, 10) === todayPrefix
    );
    if (existing) return null;
    return this.createBackup('daily');
  }

  public pruneOldBackups(): number {
    if (!fs.existsSync(this.backupDir)) return 0;
    const files = fs
      .readdirSync(this.backupDir)
      .filter((f) => f.endsWith('.db'))
      .map((filename) => {
        const full = path.join(this.backupDir, filename);
        const stat = fs.statSync(full);
        return { filename, full, mtimeMs: stat.mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs || b.filename.localeCompare(a.filename));

    let removed = 0;
    for (const old of files.slice(this.maxBackups)) {
      try {
        fs.unlinkSync(old.full);
        removed++;
      } catch {
        // ignore deletion failure
      }
    }
    return removed;
  }

  public listBackups(): BackupFileInfo[] {
    if (!fs.existsSync(this.backupDir)) return [];
    const results: BackupFileInfo[] = [];
    for (const filename of fs.readdirSync(this.backupDir)) {
      if (!filename.endsWith('.db')) continue;
      const full = path.join(this.backupDir, filename);
      try {
        const stat = fs.statSync(full);
        if (!stat.isFile()) continue;
        results.push({
          filename,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
          reason: parseBackupReason(filename),
        });
      } catch {
        // skip unreadable files
      }
    }
    return results.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.filename.localeCompare(a.filename));
  }

  private resolveSafeBackupPath(filename: string): string {
    const baseName = path.basename(String(filename || ''));
    if (!baseName || !baseName.endsWith('.db') || baseName !== filename) {
      throw new Error('Invalid backup filename.');
    }
    const resolved = path.resolve(this.backupDir, baseName);
    const rootWithSep = this.backupDir.endsWith(path.sep) ? this.backupDir : this.backupDir + path.sep;
    if (!resolved.startsWith(rootWithSep)) {
      throw new Error('Backup path traversal blocked.');
    }
    if (!fs.existsSync(resolved)) {
      throw new Error(`Backup file "${baseName}" was not found.`);
    }
    return resolved;
  }

  public async restoreFromBackup(
    filename?: string
  ): Promise<{ restoredFrom: string; safetyBackup: string | null }> {
    const backups = this.listBackups();
    if (backups.length === 0) {
      throw new Error('No automatic backups are available to restore.');
    }
    const chosenFilename = filename ? path.basename(filename) : backups[0].filename;
    const backupPath = this.resolveSafeBackupPath(chosenFilename);

    // 1. Verify the target backup passes integrity_check BEFORE touching the live DB
    let probe: Database.Database | null = null;
    try {
      probe = new Database(backupPath, { readonly: true });
      const rows = probe.pragma('integrity_check') as { integrity_check?: string }[];
      const ok = rows.length === 1 && String(rows[0]?.integrity_check || '').toLowerCase() === 'ok';
      if (!ok) {
        throw new Error(`Backup "${chosenFilename}" failed integrity check and cannot be restored.`);
      }
      const hasVer = probe
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_version'")
        .get();
      if (hasVer) {
        const verRow = probe.prepare('SELECT COALESCE(MAX(version), 0) AS v FROM schema_version').get() as { v: number };
        if (Number(verRow.v || 0) > this.maxSchemaVersion) {
          throw new NewerSchemaVersionError(Number(verRow.v), this.maxSchemaVersion);
        }
      }
    } finally {
      if (probe) {
        try {
          probe.close();
        } catch {
          // ignore
        }
      }
    }

    // 2. Take a safety backup if live DB is healthy; otherwise preserve corrupted DB by renaming aside
    let safetyBackup: string | null = null;
    if (this.db && !this.recoveryRequired) {
      try {
        const info = await this.createBackup('safety');
        safetyBackup = info.filename;
      } catch {
        // continue with file preservation
      }
    }

    this.close();

    if (fs.existsSync(this.dbPath) && !safetyBackup) {
      const asidePath = `${this.dbPath}.corrupt-${formatBackupTimestamp()}.bak`;
      fs.renameSync(this.dbPath, asidePath);
    }

    // Remove stale WAL/SHM sidecar files before copying verified backup into place
    for (const suffix of ['-wal', '-shm']) {
      const sidecar = `${this.dbPath}${suffix}`;
      if (fs.existsSync(sidecar)) {
        try {
          fs.unlinkSync(sidecar);
        } catch {
          // ignore
        }
      }
    }

    // Copy verified backup using SQLite backup API into target DB path
    const src = new Database(backupPath, { readonly: true });
    try {
      await src.backup(this.dbPath);
    } finally {
      src.close();
    }

    this.lastHashes.clear();
    this.open();
    if (this.recoveryRequired) {
      throw new Error(this.recoveryError || 'Restored database could not be opened.');
    }

    return { restoredFrom: chosenFilename, safetyBackup };
  }

  public getRecoveryStatus(): RecoveryStatusResponse {
    return {
      recoveryRequired: this.recoveryRequired,
      errorMessage: this.recoveryError,
      dbPath: this.dbPath,
      backupDir: this.backupDir,
      backups: this.listBackups(),
      schemaVersion: this.schemaVersion,
      newerSchemaVersion: this.newerSchemaVersion,
    };
  }

  public close(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.pendingStateProvider = null;
    if (this.db) {
      try {
        this.db.close();
      } catch {
        // ignore close errors
      }
      this.db = null;
    }
  }
}
