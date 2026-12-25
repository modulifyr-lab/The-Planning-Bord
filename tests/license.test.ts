import crypto from 'node:crypto';
import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CompanyLicenseClient,
  validateLicenseKeyFormat,
  type LeaseStorage,
  type TrialClockProvider,
} from '../server/licenseClient.js';
import { validateLicenseKeyFormatClient } from '../client/lib/license.js';
import { getTierFallbackLimits } from '../server/licensePolicy.js';
import type { LicenseServerConfig } from '../server/types.js';

function createMemoryStorage(): LeaseStorage {
  let value: any = null;
  return {
    load: () => value,
    save: (lease) => {
      value = lease;
    },
    clear: () => {
      value = null;
    },
  };
}

function createMemoryTrialClock(startMs: number): TrialClockProvider {
  let startedAt = new Date(startMs).toISOString();
  let lastSeenAt = new Date(startMs).toISOString();
  return {
    getOrStartTrial: (_slug, nowMs) => {
      const next = Math.max(nowMs, Date.parse(lastSeenAt));
      lastSeenAt = new Date(next).toISOString();
      return { startedAt, lastSeenAt };
    },
  };
}

function generateEd25519Pair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const spki = publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
  // Raw 32-byte key is the trailing 32 bytes of SPKI DER for Ed25519
  const rawPubBase64 = spki.subarray(spki.length - 32).toString('base64');
  return {
    publicKeyBase64: rawPubBase64,
    sign: (rawBody: string) => crypto.sign(null, Buffer.from(rawBody, 'utf8'), privateKey).toString('base64'),
  };
}

const servers: http.Server[] = [];

async function startMockLicenseServer(
  handler: (body: any, urlPath: string) => {
    status?: number;
    body: unknown;
    signature?: string;
    keyId?: string;
    rawOverride?: string;
  }
): Promise<string> {
  const server = http.createServer((req, res) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      let parsed: any = {};
      try {
        parsed = JSON.parse(data || '{}');
      } catch {
        parsed = {};
      }
      const out = handler(parsed, req.url || '/');
      const raw = out.rawOverride ?? JSON.stringify(out.body);
      res.statusCode = out.status ?? 200;
      res.setHeader('Content-Type', out.rawOverride ? 'text/plain' : 'application/json');
      if (out.signature) res.setHeader('X-License-Signature', out.signature);
      if (out.keyId) res.setHeader('X-License-Key-Id', out.keyId);
      res.end(raw);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  servers.push(server);
  const port = (server.address() as { port: number }).port;
  return `http://127.0.0.1:${port}`;
}

afterEach(async () => {
  while (servers.length > 0) {
    const s = servers.pop()!;
    await new Promise<void>((resolve) => s.close(() => resolve()));
  }
});

describe('CompanyLicenseClient Ed25519 Licensing', () => {
  const TEST_KEY = 'TPB-ENT-1234-EFGH-5678-IJKL-9ABC';

  it('accepts exactly 7-part license keys and rejects 5-, 6-, and 8-part keys on server and client', () => {
    const valid = validateLicenseKeyFormat(' tpb-ent-1234-efgh-5678-ijkl-9abc ');
    expect(valid.valid).toBe(true);
    expect(valid.normalized).toBe(TEST_KEY);
    expect(valid.parts).toEqual({
      prefix: 'TPB',
      plan: 'ENT',
      seg1: '1234',
      seg2: 'EFGH',
      seg3: '5678',
      seg4: 'IJKL',
      checksum: '9ABC',
    });

    expect(validateLicenseKeyFormatClient(' tpb-ent-1234-efgh-5678-ijkl-9abc ')).toEqual({
      valid: true,
      normalized: TEST_KEY,
    });

    for (const invalidKey of [
      'TPB-ENT-1234-EFGH-5678',
      'TPB-ENT-1234-EFGH-5678-IJKL',
      'TPB-ENT-1234-EFGH-5678-IJKL-9ABC-DEFG',
    ]) {
      expect(validateLicenseKeyFormat(invalidKey).valid, `server should reject ${invalidKey}`).toBe(false);
      expect(validateLicenseKeyFormatClient(invalidKey).valid, `client should reject ${invalidKey}`).toBe(false);
    }
  });

  it('rejects bad signatures, missing nonce, wrong nonce, unknown key_id, and revoked key_id', async () => {
    const pair = generateEd25519Pair();
    const otherPair = generateEd25519Pair();
    const storage = createMemoryStorage();
    const nowMs = Date.parse('2026-01-10T00:00:00.000Z');

    let scenario: 'bad-sig' | 'missing-nonce' | 'wrong-nonce' | 'unknown-key' | 'revoked-key' = 'bad-sig';
    const url = await startMockLicenseServer((reqBody) => {
      const base = {
        valid: true,
        status: 'active',
        reason: 'OK',
        plan: 'professional',
        tier: 'professional',
        product_slug: 'planning-bord',
        offline_grace_days: 30,
        expires_at: '2027-01-01T00:00:00.000Z',
        nonce: reqBody.nonce,
      };
      if (scenario === 'bad-sig') {
        const raw = JSON.stringify({ ...base, key_id: 'k1' });
        return { body: base, rawOverride: raw, signature: otherPair.sign(raw), keyId: 'k1' };
      }
      if (scenario === 'missing-nonce') {
        const { nonce: _omit, ...noNonce } = base;
        const raw = JSON.stringify({ ...noNonce, key_id: 'k1' });
        return { body: noNonce, rawOverride: raw, signature: pair.sign(raw), keyId: 'k1' };
      }
      if (scenario === 'wrong-nonce') {
        const raw = JSON.stringify({ ...base, nonce: 'tampered-nonce', key_id: 'k1' });
        return { body: base, rawOverride: raw, signature: pair.sign(raw), keyId: 'k1' };
      }
      if (scenario === 'unknown-key') {
        const raw = JSON.stringify({ ...base, key_id: 'unknown-k9' });
        return { body: base, rawOverride: raw, signature: pair.sign(raw), keyId: 'unknown-k9' };
      }
      const raw = JSON.stringify({ ...base, key_id: 'k-revoked' });
      return { body: base, rawOverride: raw, signature: pair.sign(raw), keyId: 'k-revoked' };
    });

    const cfg: LicenseServerConfig = {
      serverUrl: url,
      productSlug: 'planning-bord',
      ed25519PublicKeyBase64: '',
      keyring: [
        { key_id: 'k1', public_key: pair.publicKeyBase64, revoked: false },
        { key_id: 'k-revoked', public_key: pair.publicKeyBase64, revoked: true },
      ],
      hasClientApiKey: false,
      autoValidateOnStartup: true,
      heartbeatIntervalMinutes: 30,
    };

    const client = new CompanyLicenseClient(
      () => cfg,
      () => ({ licenseKey: TEST_KEY, appVersion: '1.0.0' }),
      storage,
      { trialClock: createMemoryTrialClock(nowMs), nowFn: () => nowMs }
    );

    for (const s of ['bad-sig', 'missing-nonce', 'wrong-nonce', 'unknown-key', 'revoked-key'] as const) {
      scenario = s;
      await expect(client.activate(TEST_KEY), `Scenario ${s} should throw`).rejects.toThrow();
    }
  });

  it('activates with valid signature, preserves grace on HTTP 500/SERVER_ERROR/RATE_LIMITED, warns at 7 days, expires at 30 days, and renews without re-entering key', async () => {
    const pair = generateEd25519Pair();
    const storage = createMemoryStorage();
    let nowMs = Date.parse('2026-01-01T00:00:00.000Z');
    let serverMode: 'active' | 'http500' | 'server-error' | 'rate-limit' | 'renewed' = 'active';

    const url = await startMockLicenseServer((reqBody) => {
      if (serverMode === 'http500') {
        return { status: 500, body: { error: 'boom' } };
      }
      if (serverMode === 'server-error') {
        return { status: 503, body: { reason: 'SERVER_ERROR', message: 'temporarily down' } };
      }
      if (serverMode === 'rate-limit') {
        return { status: 429, body: { reason: 'RATE_LIMITED', message: 'slow down' } };
      }
      const expiresAt =
        serverMode === 'renewed' ? '2027-06-01T00:00:00.000Z' : '2026-03-01T00:00:00.000Z';
      const payload = {
        valid: true,
        status: 'active',
        reason: 'OK',
        plan: 'enterprise',
        tier: 'enterprise',
        product_slug: 'planning-bord',
        offline_grace_days: 30,
        expires_at: expiresAt,
        nonce: reqBody.nonce,
        key_id: 'k1',
      };
      const raw = JSON.stringify(payload);
      return { body: payload, rawOverride: raw, signature: pair.sign(raw), keyId: 'k1' };
    });

    const cfg: LicenseServerConfig = {
      serverUrl: url,
      productSlug: 'planning-bord',
      ed25519PublicKeyBase64: '',
      keyring: [{ key_id: 'k1', public_key: pair.publicKeyBase64 }],
      hasClientApiKey: false,
      autoValidateOnStartup: true,
      heartbeatIntervalMinutes: 30,
    };

    const client = new CompanyLicenseClient(
      () => cfg,
      () => ({ licenseKey: TEST_KEY, appVersion: '1.0.0' }),
      storage,
      { trialClock: createMemoryTrialClock(nowMs), nowFn: () => nowMs }
    );

    // 1. Activate online
    const act = await client.activate(TEST_KEY);
    expect(act.valid).toBe(true);
    expect(act.tier).toBe('enterprise');
    expect(act.readOnly).toBe(false);

    // 2. Transient errors preserve offline grace without invalidating cached lease
    for (const m of ['http500', 'server-error', 'rate-limit'] as const) {
      serverMode = m;
      const check = await client.validateOnStartup();
      expect(check.valid).toBe(true);
      expect(check.readOnly).toBe(false);
      expect(check.mode).toBe('offline-grace');
    }

    // 3. Advance 25 days (5 days remaining in 30-day offline grace) -> warning banner active
    nowMs += 25 * 24 * 60 * 60 * 1000;
    const warningStatus = client.getStatus();
    expect(warningStatus.valid).toBe(true);
    expect(warningStatus.readOnly).toBe(false);
    expect(warningStatus.warningBanner).toBeTruthy();

    // 4. Advance past 30-day offline grace -> read-only mode
    nowMs += 7 * 24 * 60 * 60 * 1000;
    const expiredGrace = client.getStatus();
    expect(expiredGrace.valid).toBe(false);
    expect(expiredGrace.readOnly).toBe(true);

    // 5. Server comes back renewed -> validateOnStartup() restores access without re-entering key
    serverMode = 'renewed';
    const renewed = await client.validateOnStartup();
    expect(renewed.valid).toBe(true);
    expect(renewed.readOnly).toBe(false);
    expect(renewed.tier).toBe('enterprise');
  });

  it('transitions 14-day trial to read-only on expiry and keeps fallback limits <= professional', () => {
    let nowMs = Date.parse('2026-01-01T00:00:00.000Z');
    const storage = createMemoryStorage();
    const cfg: LicenseServerConfig = {
      serverUrl: '',
      productSlug: 'planning-bord',
      ed25519PublicKeyBase64: '',
      hasClientApiKey: false,
      autoValidateOnStartup: true,
      heartbeatIntervalMinutes: 30,
    };

    const client = new CompanyLicenseClient(
      () => cfg,
      () => ({ licenseKey: '', appVersion: '1.0.0' }),
      storage,
      { trialClock: createMemoryTrialClock(nowMs), nowFn: () => nowMs }
    );

    const start = client.getStatus();
    expect(start.mode).toBe('trial');
    expect(start.tier).toBe('professional');
    expect(start.readOnly).toBe(false);

    // Move past 14-day trial
    nowMs += 15 * 24 * 60 * 60 * 1000;
    const ended = client.getStatus();
    expect(ended.mode).toBe('trial-expired');
    expect(ended.readOnly).toBe(true);
    expect(ended.tier).toBe('single');

    // Verify fallback limits for single/professional never grant enterprise-only features
    const singleFallback = getTierFallbackLimits('single');
    const proFallback = getTierFallbackLimits('professional');
    expect(singleFallback.hasAuditLogs).toBe(false);
    expect(proFallback.hasAuditLogs).toBe(false);
    expect(proFallback.maxUsers).not.toBe(-1);
  });
});
