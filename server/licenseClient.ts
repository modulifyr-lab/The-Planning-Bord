import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  CachedSignedLease,
  LicenseLeasePayload,
  LicenseLimits,
  LicenseServerConfig,
  LicenseStatusResponse,
  LicenseTier,
  PortalDeviceRecord,
  PortalLookupResponse,
} from './types.js';

// RFC 8410 SubjectPublicKeyInfo (SPKI) DER prefix for a raw 32-byte Ed25519 public key
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

const LICENSE_KEY_REGEX = /^[A-Z0-9]{2,12}-[A-Z0-9]{2,12}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

const DEFAULT_OFFLINE_GRACE_DAYS = 14;
const REQUEST_TIMEOUT_MS = 8000;

export interface LeaseStorage {
  load(): CachedSignedLease | null;
  save(entry: CachedSignedLease): void;
  clear(): void;
  getPath(): string;
}

export class FileLeaseStorage implements LeaseStorage {
  constructor(private readonly filePath: string) {}

  getPath(): string {
    return this.filePath;
  }

  load(): CachedSignedLease | null {
    try {
      if (!fs.existsSync(this.filePath)) return null;
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<CachedSignedLease>;
      if (typeof parsed.rawBody !== 'string' || typeof parsed.signature !== 'string') {
        return null;
      }
      return {
        rawBody: parsed.rawBody,
        signature: parsed.signature,
        licenseKey: String(parsed.licenseKey || ''),
        deviceId: String(parsed.deviceId || ''),
        cachedAt: String(parsed.cachedAt || new Date().toISOString()),
        source: parsed.source === 'offline-file' ? 'offline-file' : 'online',
        serverUrl: parsed.serverUrl,
        productSlug: parsed.productSlug,
      };
    } catch {
      return null;
    }
  }

  save(entry: CachedSignedLease): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(entry, null, 2), 'utf-8');
  }

  clear(): void {
    try {
      if (fs.existsSync(this.filePath)) {
        fs.unlinkSync(this.filePath);
      }
    } catch {
      // ignore cleanup failures
    }
  }
}

export function resolveDefaultLeasePath(): string {
  const baseDir = process.env.USER_DATA_DIR || process.cwd();
  return path.join(baseDir, '.license-lease.json');
}

export function getLocalDeviceInfo(productSlug = 'planning-bord'): { deviceId: string; deviceName: string } {
  const host = os.hostname() || 'desktop-workstation';
  const cpuModel = os.cpus()?.[0]?.model || 'cpu';
  const fingerprint = `${productSlug}:${host}:${os.platform()}:${os.arch()}:${cpuModel}`;
  const deviceId = crypto.createHash('sha256').update(fingerprint).digest('hex');
  return {
    deviceId,
    deviceName: host,
  };
}

export function normalizeLicenseKey(key: string): string {
  return String(key || '').trim().toUpperCase();
}

export function validateLicenseKeyFormat(rawKey: string): {
  valid: boolean;
  normalized: string;
  parts?: { prefix: string; plan: string; seg1: string; seg2: string; checksum: string };
  error?: string;
} {
  const normalized = normalizeLicenseKey(rawKey);
  if (!normalized) {
    return { valid: false, normalized, error: 'License key is required.' };
  }
  if (!LICENSE_KEY_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Please enter a valid license key.',
    };
  }
  const [prefix, plan, seg1, seg2, checksum] = normalized.split('-');
  return {
    valid: true,
    normalized,
    parts: { prefix, plan, seg1, seg2, checksum },
  };
}

function decodeBase64Flexible(input: string): Buffer {
  const trimmed = input.trim().replace(/^Bearer\s+/i, '');
  const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

export function createEd25519PublicKey(publicKeyInput: string): crypto.KeyObject {
  const trimmed = publicKeyInput.trim();
  if (!trimmed) {
    throw new Error('Ed25519 public key is not configured.');
  }
  if (trimmed.includes('BEGIN PUBLIC KEY')) {
    return crypto.createPublicKey(trimmed);
  }
  const keyBytes = decodeBase64Flexible(trimmed);
  if (keyBytes.length === 32) {
    const spkiDer = Buffer.concat([ED25519_SPKI_PREFIX, keyBytes]);
    return crypto.createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });
  }
  if (keyBytes.length > 32) {
    return crypto.createPublicKey({ key: keyBytes, format: 'der', type: 'spki' });
  }
  throw new Error(`Invalid Ed25519 public key length (${keyBytes.length} bytes; expected 32-byte Base64).`);
}

export function verifyRawBodySignature(
  rawBody: string,
  signatureHeader: string,
  ed25519PublicKeyBase64: string
): boolean {
  try {
    if (!signatureHeader || !ed25519PublicKeyBase64) return false;
    const pubKey = createEd25519PublicKey(ed25519PublicKeyBase64);
    const sigClean = signatureHeader.trim();
    const sigBuf = /^[0-9a-fA-F]{128}$/.test(sigClean)
      ? Buffer.from(sigClean, 'hex')
      : decodeBase64Flexible(sigClean);
    if (sigBuf.length !== 64) return false;
    return crypto.verify(null, Buffer.from(rawBody, 'utf8'), pubKey, sigBuf);
  } catch {
    return false;
  }
}

export function normalizeFeatures(features?: LicenseLeasePayload['features']): string[] {
  if (!features) return [];
  if (Array.isArray(features)) {
    return features.map((f) => String(f).trim()).filter(Boolean);
  }
  if (typeof features === 'object') {
    return Object.entries(features)
      .filter(([, enabled]) => Boolean(enabled))
      .map(([name]) => name);
  }
  return [];
}

export function hasFeature(lease: LicenseLeasePayload | null | undefined, featureName: string): boolean {
  if (!lease) return false;
  const target = featureName.trim().toLowerCase();
  return normalizeFeatures(lease.features).some((f) => f.toLowerCase() === target);
}

export function getLimit<T extends number | string | boolean = number>(
  lease: LicenseLeasePayload | null | undefined,
  limitKey: string
): T | undefined {
  if (!lease?.limits || typeof lease.limits !== 'object') return undefined;
  const val = lease.limits[limitKey];
  if (val === null || val === undefined) return undefined;
  return val as T;
}

export function resolveTierFromLease(
  lease: LicenseLeasePayload | null | undefined,
  fallbackTier: LicenseTier
): LicenseTier {
  const raw = String(lease?.tier || lease?.plan_slug || lease?.plan || '').toLowerCase();
  if (!raw) return fallbackTier;
  if (raw.includes('ent')) return 'enterprise';
  if (raw.includes('pro') || raw.includes('team') || raw.includes('biz') || raw.includes('business')) {
    return 'professional';
  }
  if (raw.includes('single') || raw.includes('solo') || raw.includes('free') || raw.includes('basic')) {
    return 'single';
  }
  return fallbackTier;
}

export function deriveLicenseLimitsFromLease(
  lease: LicenseLeasePayload | null | undefined,
  baseLimits: LicenseLimits
): LicenseLimits {
  if (!lease) return baseLimits;
  const features = new Set(normalizeFeatures(lease.features).map((f) => f.toLowerCase()));
  const hasAnyFeatures = features.size > 0;
  const readNum = (keys: string[], fallback: number): number => {
    for (const k of keys) {
      const val = getLimit<number>(lease, k);
      if (typeof val === 'number' && Number.isFinite(val)) return val;
    }
    return fallback;
  };
  const checkFeat = (names: string[], fallback: boolean): boolean => {
    if (!hasAnyFeatures) return fallback;
    return names.some((n) => features.has(n));
  };

  return {
    maxUsers: readNum(['max_users', 'maxUsers'], baseLimits.maxUsers),
    maxEmployees: readNum(['max_employees', 'maxEmployees'], baseLimits.maxEmployees),
    maxItems: readNum(['max_items', 'maxItems', 'max_products'], baseLimits.maxItems),
    maxServices: readNum(['max_services', 'maxServices'], baseLimits.maxServices),
    maxTools: readNum(['max_tools', 'maxTools'], baseLimits.maxTools),
    maxClients: readNum(['max_clients', 'maxClients'], baseLimits.maxClients),
    maxProjects: readNum(['max_projects', 'maxProjects'], baseLimits.maxProjects),
    hasDashboard: checkFeat(['dashboard', 'executive_dashboard', 'analytics'], baseLimits.hasDashboard),
    hasAuditLogs: checkFeat(['audit_logs', 'audit', 'compliance'], baseLimits.hasAuditLogs),
    hasExport: checkFeat(['api_export', 'export', 'csv_pdf_export'], baseLimits.hasExport),
    hasSmtp: checkFeat(['smtp', 'email_sync', 'm365_sync'], baseLimits.hasSmtp),
    hasFinance: checkFeat(['finance', 'general_ledger', 'accounting'], baseLimits.hasFinance),
    hasTools: checkFeat(['tools', 'equipment'], baseLimits.hasTools),
    hasEmployees: checkFeat(['employees', 'hr'], baseLimits.hasEmployees),
    supportIncluded: checkFeat(['support', 'priority_support'], baseLimits.supportIncluded),
    hasMobile: checkFeat(['mobile', 'mobile_sync'], baseLimits.hasMobile),
    hasCrm: checkFeat(['crm', 'crm_pipeline'], baseLimits.hasCrm),
    hasCalendar: checkFeat(['calendar', 'scheduling'], baseLimits.hasCalendar),
    hasAssets: checkFeat(['assets', 'asset_management'], baseLimits.hasAssets),
    hasSlaTracking: checkFeat(['sla', 'sla_tracking'], baseLimits.hasSlaTracking),
  };
}

function normalizeServerUrl(url: string): string {
  return String(url || '').trim().replace(/\/+$/, '');
}

function parseOfflineLicenseFile(rawContent: string): {
  rawBody: string;
  signature: string;
  payload: LicenseLeasePayload;
} {
  const trimmed = rawContent.trim();
  if (!trimmed) {
    throw new Error('Offline license file is empty.');
  }
  const outer = JSON.parse(trimmed) as Record<string, any>;

  // Format 1: { rawBody: string, signature: string }
  if (typeof outer.rawBody === 'string' && typeof outer.signature === 'string') {
    const payload = JSON.parse(outer.rawBody) as LicenseLeasePayload;
    return { rawBody: outer.rawBody, signature: outer.signature, payload };
  }

  // Format 2: { payload: object|string, signature: string } or { lease: object|string, signature: string }
  const inner = outer.payload ?? outer.lease ?? outer.data;
  const sig = outer.signature ?? outer.sig ?? outer['X-License-Signature'];
  if (inner && typeof sig === 'string') {
    const rawBody = typeof inner === 'string' ? inner : JSON.stringify(inner);
    const payload = (typeof inner === 'string' ? JSON.parse(inner) : inner) as LicenseLeasePayload;
    return { rawBody, signature: sig, payload };
  }

  throw new Error('Unrecognized .lic file format. Expected a signed JSON license envelope with signature.');
}

function computeGraceRemainingDays(
  lease: LicenseLeasePayload,
  cachedAtIso: string
): { expired: boolean; graceDays: number; daysRemaining: number } {
  const now = Date.now();
  const graceDays =
    typeof lease.offline_grace_days === 'number' && lease.offline_grace_days >= 0
      ? lease.offline_grace_days
      : DEFAULT_OFFLINE_GRACE_DAYS;

  const leaseExpMs = lease.lease_expires_at ? Date.parse(lease.lease_expires_at) : NaN;
  const licenseExpMs = lease.license_expires_at ? Date.parse(lease.license_expires_at) : NaN;

  if (!Number.isNaN(licenseExpMs) && now > licenseExpMs) {
    return { expired: true, graceDays, daysRemaining: 0 };
  }

  let effectiveDeadlineMs: number;
  if (!Number.isNaN(leaseExpMs)) {
    effectiveDeadlineMs = leaseExpMs;
  } else {
    const cachedMs = Date.parse(cachedAtIso);
    const baseMs = Number.isNaN(cachedMs) ? now : cachedMs;
    effectiveDeadlineMs = baseMs + graceDays * 24 * 60 * 60 * 1000;
  }

  const remainingMs = effectiveDeadlineMs - now;
  const daysRemaining = Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
  return {
    expired: remainingMs <= 0,
    graceDays,
    daysRemaining,
  };
}

export class CompanyLicenseClient {
  private readonly storage: LeaseStorage;

  constructor(
    private getConfig: () => LicenseServerConfig,
    private getFallbackState: () => {
      licenseTier: LicenseTier;
      licenseKey: string;
      appVersion: string;
      getBaseLimits: (tier: LicenseTier) => LicenseLimits;
    },
    storage?: LeaseStorage
  ) {
    this.storage = storage || new FileLeaseStorage(resolveDefaultLeasePath());
  }

  private getHeaders(config: LicenseServerConfig): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (config.clientApiKey && config.clientApiKey.trim()) {
      headers['x-api-key'] = config.clientApiKey.trim();
    }
    return headers;
  }

  isConfigured(config?: LicenseServerConfig): boolean {
    const cfg = config || this.getConfig();
    return Boolean(
      normalizeServerUrl(cfg.serverUrl) &&
        cfg.productSlug?.trim() &&
        cfg.ed25519PublicKeyBase64?.trim()
    );
  }

  getDeviceInfo() {
    const cfg = this.getConfig();
    return getLocalDeviceInfo(cfg.productSlug || 'planning-bord');
  }

  private buildStatus(params: {
    valid: boolean;
    mode: LicenseStatusResponse['mode'];
    message: string;
    signatureVerified: boolean;
    lease: LicenseLeasePayload | null;
    licenseKey?: string;
    cachedAt?: string | null;
  }): LicenseStatusResponse {
    const cfg = this.getConfig();
    const fb = this.getFallbackState();
    const device = this.getDeviceInfo();
    const tier = params.valid ? resolveTierFromLease(params.lease, fb.licenseTier) : fb.licenseTier;
    const baseLimits = fb.getBaseLimits(tier);
    const effectiveLimits = params.valid
      ? deriveLicenseLimitsFromLease(params.lease, baseLimits)
      : baseLimits;

    let graceDays = DEFAULT_OFFLINE_GRACE_DAYS;
    let graceDaysRemaining: number | null = null;
    if (params.lease && params.cachedAt) {
      const grace = computeGraceRemainingDays(params.lease, params.cachedAt);
      graceDays = grace.graceDays;
      graceDaysRemaining = grace.daysRemaining;
    } else if (typeof params.lease?.offline_grace_days === 'number') {
      graceDays = params.lease.offline_grace_days;
    }

    return {
      configured: this.isConfigured(cfg),
      valid: params.valid,
      mode: params.mode,
      message: params.message,
      deviceId: device.deviceId,
      deviceName: device.deviceName,
      appVersion: fb.appVersion,
      licenseKey:
        params.licenseKey ||
        params.lease?.license_key ||
        params.lease?.licenseKey ||
        fb.licenseKey ||
        '',
      productSlug: cfg.productSlug || 'planning-bord',
      serverUrl: normalizeServerUrl(cfg.serverUrl),
      plan: String(params.lease?.plan || params.lease?.plan_slug || params.lease?.tier || tier),
      tier,
      customerEmail: String(params.lease?.customer_email || ''),
      signatureVerified: params.signatureVerified,
      offlineGraceDays: graceDays,
      graceDaysRemaining,
      leaseExpiresAt: params.lease?.lease_expires_at || null,
      licenseExpiresAt: params.lease?.license_expires_at || null,
      lastVerifiedAt: params.cachedAt || null,
      features: normalizeFeatures(params.lease?.features),
      limits: (params.lease?.limits && typeof params.lease.limits === 'object')
        ? params.lease.limits
        : {},
      effectiveLimits,
      lease: params.lease,
    };
  }

  private verifyCachedLease(): LicenseStatusResponse | null {
    const cfg = this.getConfig();
    const cached = this.storage.load();
    if (!cached) return null;

    if (!cfg.ed25519PublicKeyBase64?.trim()) {
      return this.buildStatus({
        valid: false,
        mode: 'unconfigured',
        message: 'License server is not configured yet. The Planning Bord is running in unconfigured mode.',
        signatureVerified: false,
        lease: null,
        licenseKey: cached.licenseKey,
        cachedAt: cached.cachedAt,
      });
    }

    const sigOk = verifyRawBodySignature(cached.rawBody, cached.signature, cfg.ed25519PublicKeyBase64);
    if (!sigOk) {
      return this.buildStatus({
        valid: false,
        mode: 'invalid',
        message: 'Saved license could not be verified.',
        signatureVerified: false,
        lease: null,
        licenseKey: cached.licenseKey,
        cachedAt: cached.cachedAt,
      });
    }

    let payload: LicenseLeasePayload;
    try {
      payload = JSON.parse(cached.rawBody) as LicenseLeasePayload;
    } catch {
      return this.buildStatus({
        valid: false,
        mode: 'invalid',
        message: 'Cached license lease JSON is malformed.',
        signatureVerified: false,
        lease: null,
        licenseKey: cached.licenseKey,
        cachedAt: cached.cachedAt,
      });
    }

    const device = this.getDeviceInfo();
    if (payload.device_id && payload.device_id !== device.deviceId) {
      return this.buildStatus({
        valid: false,
        mode: 'invalid',
        message: 'Cached license lease is bound to a different device ID.',
        signatureVerified: true,
        lease: payload,
        licenseKey: cached.licenseKey,
        cachedAt: cached.cachedAt,
      });
    }

    const grace = computeGraceRemainingDays(payload, cached.cachedAt);
    if (grace.expired) {
      return this.buildStatus({
        valid: false,
        mode: 'expired',
        message: 'Offline license grace period has expired. Reconnect to validate or import a new .lic file.',
        signatureVerified: true,
        lease: payload,
        licenseKey: cached.licenseKey,
        cachedAt: cached.cachedAt,
      });
    }

    return this.buildStatus({
      valid: payload.valid !== false && payload.status !== 'revoked' && payload.status !== 'expired',
      mode: cached.source === 'offline-file' ? 'offline-file' : 'offline-grace',
      message:
        cached.source === 'offline-file'
          ? `Active via verified air-gapped .lic file (${grace.daysRemaining} day(s) remaining).`
          : `Server unreachable — running in signed offline grace mode (${grace.daysRemaining} day(s) remaining).`,
      signatureVerified: true,
      lease: payload,
      licenseKey: cached.licenseKey,
      cachedAt: cached.cachedAt,
    });
  }

  private async postSigned(
    endpoint: '/api/v1/activate' | '/api/v1/validate' | '/api/v1/heartbeat',
    body: Record<string, unknown>,
    licenseKey: string
  ): Promise<{ rawBody: string; signature: string; payload: LicenseLeasePayload; ok: boolean; status: number }> {
    const cfg = this.getConfig();
    const serverUrl = normalizeServerUrl(cfg.serverUrl);
    if (!serverUrl || !cfg.ed25519PublicKeyBase64?.trim()) {
      throw new Error('License Server URL and Ed25519 Public Key must be configured first.');
    }

    const nonce = crypto.randomUUID();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch(`${serverUrl}${endpoint}`, {
        method: 'POST',
        headers: this.getHeaders(cfg),
        body: JSON.stringify({
          ...body,
          product_slug: cfg.productSlug || 'planning-bord',
          app_version: this.getFallbackState().appVersion,
          nonce,
        }),
        signal: controller.signal,
      });
      const rawBody = await res.text();
      const signature = res.headers.get('x-license-signature') || '';
      let payload: LicenseLeasePayload = {};
      try {
        payload = JSON.parse(rawBody) as LicenseLeasePayload;
      } catch {
        throw new Error(`License Server returned non-JSON response (HTTP ${res.status}).`);
      }

      if (!res.ok) {
        return { rawBody, signature, payload, ok: false, status: res.status };
      }

      if (!signature) {
        throw new Error('License server response could not be verified.');
      }
      if (!verifyRawBodySignature(rawBody, signature, cfg.ed25519PublicKeyBase64)) {
        throw new Error('License server response could not be verified.');
      }
      if (payload.nonce && payload.nonce !== nonce) {
        throw new Error('License server response could not be verified.');
      }

      const device = this.getDeviceInfo();
      this.storage.save({
        rawBody,
        signature,
        licenseKey,
        deviceId: device.deviceId,
        cachedAt: new Date().toISOString(),
        source: 'online',
        serverUrl,
        productSlug: cfg.productSlug || 'planning-bord',
      });

      return { rawBody, signature, payload, ok: true, status: res.status };
    } finally {
      clearTimeout(timer);
    }
  }

  getStatus(): LicenseStatusResponse {
    const cfg = this.getConfig();
    const fb = this.getFallbackState();
    const cached = this.verifyCachedLease();
    if (cached) return cached;

    if (!this.isConfigured(cfg)) {
      return this.buildStatus({
        valid: true,
        mode: 'unconfigured',
        message: 'License server is not configured yet. The Planning Bord is running in unconfigured mode.',
        signatureVerified: false,
        lease: null,
        licenseKey: fb.licenseKey,
      });
    }

    return this.buildStatus({
      valid: false,
      mode: 'unlicensed',
      message: 'No active license on this device. Enter your license key to activate.',
      signatureVerified: false,
      lease: null,
      licenseKey: fb.licenseKey,
    });
  }

  async activate(rawKey: string, customDeviceName?: string): Promise<LicenseStatusResponse> {
    const fmt = validateLicenseKeyFormat(rawKey);
    if (!fmt.valid) {
      throw new Error(fmt.error || 'Invalid license key format.');
    }

    const device = this.getDeviceInfo();
    const result = await this.postSigned(
      '/api/v1/activate',
      {
        license_key: fmt.normalized,
        device_id: device.deviceId,
        device_name: customDeviceName?.trim() || device.deviceName,
      },
      fmt.normalized
    );

    if (!result.ok || result.payload.valid === false) {
      throw new Error(result.payload.message || result.payload.error || `Activation rejected (HTTP ${result.status}).`);
    }

    return this.buildStatus({
      valid: true,
      mode: 'online',
      message: result.payload.message || 'License activated.',
      signatureVerified: true,
      lease: result.payload,
      licenseKey: fmt.normalized,
      cachedAt: new Date().toISOString(),
    });
  }

  async validateOnStartup(overrideKey?: string): Promise<LicenseStatusResponse> {
    const cfg = this.getConfig();
    const fb = this.getFallbackState();
    const cachedRaw = this.storage.load();
    const candidateKey = normalizeLicenseKey(overrideKey || cachedRaw?.licenseKey || fb.licenseKey || '');

    if (!this.isConfigured(cfg)) {
      return this.getStatus();
    }

    // If cached offline air-gapped .lic file exists and no server call override requested, respect it when valid
    if (cachedRaw?.source === 'offline-file' && !overrideKey) {
      const verified = this.verifyCachedLease();
      if (verified?.valid) return verified;
    }

    const fmt = validateLicenseKeyFormat(candidateKey);
    if (!fmt.valid) {
      const cached = this.verifyCachedLease();
      if (cached) return cached;
      return this.buildStatus({
        valid: false,
        mode: 'unlicensed',
        message: fmt.error || 'Enter your license key to activate.',
        signatureVerified: false,
        lease: null,
        licenseKey: candidateKey,
      });
    }

    try {
      const device = this.getDeviceInfo();
      const result = await this.postSigned(
        '/api/v1/validate',
        {
          license_key: fmt.normalized,
          device_id: device.deviceId,
          device_name: device.deviceName,
        },
        fmt.normalized
      );

      if (!result.ok || result.payload.valid === false) {
        // Explicit server rejection (revoked/expired/invalid) — do NOT silently mask with offline grace
        return this.buildStatus({
          valid: false,
          mode: result.payload.status === 'expired' ? 'expired' : 'invalid',
          message: result.payload.message || result.payload.error || `License validation failed (HTTP ${result.status}).`,
          signatureVerified: Boolean(result.signature),
          lease: result.payload,
          licenseKey: fmt.normalized,
        });
      }

      return this.buildStatus({
        valid: true,
        mode: 'online',
        message: result.payload.message || 'License validated and signed lease refreshed.',
        signatureVerified: true,
        lease: result.payload,
        licenseKey: fmt.normalized,
        cachedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      // Network error / timeout / Render cold start -> fall back to signed offline grace lease
      const fallbackLease = this.verifyCachedLease();
      if (fallbackLease && fallbackLease.valid) {
        return fallbackLease;
      }
      if (fallbackLease) {
        return fallbackLease;
      }
      return this.buildStatus({
        valid: false,
        mode: 'invalid',
        message: err?.name === 'AbortError'
          ? 'License Server timed out and no valid offline lease is cached.'
          : err?.message || 'Unable to reach License Server and no valid offline lease is cached.',
        signatureVerified: false,
        lease: null,
        licenseKey: fmt.normalized,
      });
    }
  }

  async heartbeat(): Promise<LicenseStatusResponse> {
    const cachedRaw = this.storage.load();
    const key = normalizeLicenseKey(cachedRaw?.licenseKey || this.getFallbackState().licenseKey || '');
    const fmt = validateLicenseKeyFormat(key);
    if (!fmt.valid) {
      throw new Error('Activate a valid license key before sending a seat heartbeat.');
    }
    const device = this.getDeviceInfo();
    const result = await this.postSigned(
      '/api/v1/heartbeat',
      {
        license_key: fmt.normalized,
        device_id: device.deviceId,
      },
      fmt.normalized
    );

    if (!result.ok || result.payload.valid === false) {
      throw new Error(result.payload.message || result.payload.error || `Heartbeat failed (HTTP ${result.status}).`);
    }

    return this.buildStatus({
      valid: true,
      mode: 'online',
      message: result.payload.message || 'Floating seat heartbeat refreshed.',
      signatureVerified: true,
      lease: result.payload,
      licenseKey: fmt.normalized,
      cachedAt: new Date().toISOString(),
    });
  }

  async deactivate(overrideKey?: string): Promise<{ ok: boolean; message: string }> {
    const cfg = this.getConfig();
    const cachedRaw = this.storage.load();
    const key = normalizeLicenseKey(overrideKey || cachedRaw?.licenseKey || this.getFallbackState().licenseKey || '');
    const device = this.getDeviceInfo();

    let serverMsg = 'Local license cache cleared.';
    if (normalizeServerUrl(cfg.serverUrl) && key) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const res = await fetch(`${normalizeServerUrl(cfg.serverUrl)}/api/v1/deactivate`, {
          method: 'POST',
          headers: this.getHeaders(cfg),
          body: JSON.stringify({
            license_key: key,
            product_slug: cfg.productSlug || 'planning-bord',
            device_id: device.deviceId,
          }),
          signal: controller.signal,
        });
        const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
        if (!res.ok) {
          throw new Error(data.message || data.error || `Deactivation failed (HTTP ${res.status}).`);
        }
        serverMsg = data.message || 'Device seat released from License Server.';
      } finally {
        clearTimeout(timer);
      }
    }

    this.storage.clear();
    return { ok: true, message: serverMsg };
  }

  importOfflineFile(rawContent: string): LicenseStatusResponse {
    const cfg = this.getConfig();
    if (!cfg.ed25519PublicKeyBase64?.trim()) {
      throw new Error('Configure the license server public key first.');
    }

    const { rawBody, signature, payload } = parseOfflineLicenseFile(rawContent);
    const sigOk = verifyRawBodySignature(rawBody, signature, cfg.ed25519PublicKeyBase64);
    if (!sigOk) {
      throw new Error('Offline license file could not be verified.');
    }

    const device = this.getDeviceInfo();
    if (payload.device_id && payload.device_id !== device.deviceId) {
      throw new Error('This license file is assigned to a different device.');
    }

    const cachedAt = new Date().toISOString();
    const grace = computeGraceRemainingDays(payload, cachedAt);
    if (grace.expired) {
      throw new Error('This offline .lic file has already expired.');
    }

    const licenseKey = normalizeLicenseKey(payload.license_key || payload.licenseKey || '');
    this.storage.save({
      rawBody,
      signature,
      licenseKey,
      deviceId: device.deviceId,
      cachedAt,
      source: 'offline-file',
      serverUrl: normalizeServerUrl(cfg.serverUrl),
      productSlug: cfg.productSlug || 'planning-bord',
    });

    return this.buildStatus({
      valid: true,
      mode: 'offline-file',
      message: `Air-gapped .lic file verified and installed (${grace.daysRemaining} day(s) remaining).`,
      signatureVerified: true,
      lease: payload,
      licenseKey,
      cachedAt,
    });
  }

  async portalLookup(rawKey: string, email: string): Promise<PortalLookupResponse> {
    const cfg = this.getConfig();
    const serverUrl = normalizeServerUrl(cfg.serverUrl);
    if (!serverUrl) {
      throw new Error('License Server URL is not configured.');
    }
    const fmt = validateLicenseKeyFormat(rawKey);
    if (!fmt.valid) {
      throw new Error(fmt.error || 'Invalid license key format.');
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail) {
      throw new Error('Customer email is required.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(`${serverUrl}/api/v1/portal/lookup`, {
        method: 'POST',
        headers: this.getHeaders(cfg),
        body: JSON.stringify({
          license_key: fmt.normalized,
          email: cleanEmail,
          product_slug: cfg.productSlug || 'planning-bord',
        }),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, any>;
      if (!res.ok) {
        throw new Error(data.message || data.error || `Portal lookup failed (HTTP ${res.status}).`);
      }
      const currentDeviceId = this.getDeviceInfo().deviceId;
      const rawDevices: any[] = Array.isArray(data.devices) ? data.devices : [];
      const devices: PortalDeviceRecord[] = rawDevices.map((d) => ({
        id: d.id,
        device_id: String(d.device_id || ''),
        device_name: d.device_name,
        app_version: d.app_version,
        last_seen_at: d.last_seen_at,
        activated_at: d.activated_at,
        is_current_device: String(d.device_id || '') === currentDeviceId,
      }));
      return {
        ok: true,
        licenseKey: fmt.normalized,
        plan: data.plan || data.plan_slug,
        status: data.status,
        maxDevices: typeof data.max_devices === 'number' ? data.max_devices : null,
        devices,
        message: data.message,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async portalDeactivate(rawKey: string, email: string, targetDeviceId: string): Promise<{ ok: boolean; message: string }> {
    const cfg = this.getConfig();
    const serverUrl = normalizeServerUrl(cfg.serverUrl);
    if (!serverUrl) {
      throw new Error('License Server URL is not configured.');
    }
    const fmt = validateLicenseKeyFormat(rawKey);
    if (!fmt.valid) {
      throw new Error(fmt.error || 'Invalid license key format.');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(`${serverUrl}/api/v1/portal/deactivate`, {
        method: 'POST',
        headers: this.getHeaders(cfg),
        body: JSON.stringify({
          license_key: fmt.normalized,
          email: String(email || '').trim().toLowerCase(),
          device_id: String(targetDeviceId || '').trim(),
          product_slug: cfg.productSlug || 'planning-bord',
        }),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.message || data.error || `Device removal failed (HTTP ${res.status}).`);
      }
      if (targetDeviceId === this.getDeviceInfo().deviceId) {
        this.storage.clear();
      }
      return { ok: true, message: data.message || 'Device seat released.' };
    } finally {
      clearTimeout(timer);
    }
  }
}
