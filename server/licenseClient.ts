import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getTierFallbackFeatures, getTierFallbackLimits } from './licensePolicy.js';
import type {
  CachedSignedLease,
  LicenseKeyringEntry,
  LicenseLeasePayload,
  LicenseLimits,
  LicenseReason,
  LicenseServerConfig,
  LicenseStatusResponse,
  LicenseTier,
  PortalDeviceRecord,
  PortalLookupResponse,
} from './types.js';

// RFC 8410 SubjectPublicKeyInfo (SPKI) DER prefix for a raw 32-byte Ed25519 public key
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

const LICENSE_KEY_REGEX = /^[A-Z0-9]{2,12}-[A-Z0-9]{2,12}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export const TRIAL_DURATION_DAYS = 14;
export const DEFAULT_OFFLINE_GRACE_DAYS = 30;
export const WARNING_DAYS_BEFORE_EXPIRY = 7;
export const DEFAULT_PRODUCT_SLUG = 'planning-bord';
const REQUEST_TIMEOUT_MS = 8000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface LeaseStorage {
  load(): CachedSignedLease | null;
  save(entry: CachedSignedLease): void;
  clear(): void;
  getPath(): string;
}

export interface TrialClockProvider {
  getOrStartTrial(productSlug: string, nowMs?: number): { startedAt: string; lastSeenAt: string };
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
        keyId: parsed.keyId,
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

export class SqliteLeaseStorage implements LeaseStorage {
  constructor(
    private readonly db: {
      dbPath: string;
      loadLease(): CachedSignedLease | null;
      saveLease(entry: CachedSignedLease): void;
      clearLease(): void;
    }
  ) {}

  getPath(): string {
    return this.db.dbPath;
  }

  load(): CachedSignedLease | null {
    return this.db.loadLease();
  }

  save(entry: CachedSignedLease): void {
    this.db.saveLease(entry);
  }

  clear(): void {
    this.db.clearLease();
  }
}

export function resolveDefaultLeasePath(): string {
  const baseDir = process.env.USER_DATA_DIR || process.cwd();
  return path.join(baseDir, '.license-lease.json');
}

export function getLocalDeviceInfo(productSlug = DEFAULT_PRODUCT_SLUG): { deviceId: string; deviceName: string } {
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
  parts?: {
    prefix: string;
    plan: string;
    seg1: string;
    seg2: string;
    seg3: string;
    seg4: string;
    checksum: string;
  };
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
  const [prefix, plan, seg1, seg2, seg3, seg4, checksum] = normalized.split('-');
  return {
    valid: true,
    normalized,
    parts: { prefix, plan, seg1, seg2, seg3, seg4, checksum },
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

export function resolveEffectiveKeyring(config: LicenseServerConfig): LicenseKeyringEntry[] {
  const list: LicenseKeyringEntry[] = [];
  if (Array.isArray(config.keyring)) {
    for (const entry of config.keyring) {
      if (entry && typeof entry.key_id === 'string' && entry.key_id.trim() && typeof entry.public_key === 'string' && entry.public_key.trim()) {
        list.push({
          key_id: entry.key_id.trim(),
          public_key: entry.public_key.trim(),
          revoked: Boolean(entry.revoked),
          label: entry.label,
        });
      }
    }
  }
  if (list.length === 0 && config.ed25519PublicKeyBase64?.trim()) {
    list.push({
      key_id: 'default',
      public_key: config.ed25519PublicKeyBase64.trim(),
      revoked: false,
    });
  }
  return list;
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

export function verifyWithKeyring(
  rawBody: string,
  signatureHeader: string,
  keyring: LicenseKeyringEntry[],
  hintKeyId?: string | null
): { ok: boolean; keyId?: string; error?: string } {
  if (!signatureHeader || keyring.length === 0) {
    return { ok: false, error: 'Missing signature or empty public keyring.' };
  }

  let parsedKeyId: string | undefined;
  try {
    const obj = JSON.parse(rawBody) as { key_id?: string };
    if (typeof obj?.key_id === 'string' && obj.key_id.trim()) {
      parsedKeyId = obj.key_id.trim();
    }
  } catch {
    return { ok: false, error: 'Signed lease body is not valid JSON.' };
  }

  const targetKeyId = parsedKeyId || (hintKeyId ? String(hintKeyId).trim() : undefined);

  if (targetKeyId) {
    const entry = keyring.find((k) => k.key_id === targetKeyId);
    if (!entry) {
      return { ok: false, error: `Unknown signing key_id "${targetKeyId}".` };
    }
    if (entry.revoked) {
      return { ok: false, error: `Signing key_id "${targetKeyId}" has been revoked.` };
    }
    const verified = verifyRawBodySignature(rawBody, signatureHeader, entry.public_key);
    return verified
      ? { ok: true, keyId: entry.key_id }
      : { ok: false, error: 'Invalid Ed25519 signature.' };
  }

  // No key_id in payload: check active (non-revoked) keys
  for (const entry of keyring) {
    if (entry.revoked) continue;
    if (verifyRawBodySignature(rawBody, signatureHeader, entry.public_key)) {
      return { ok: true, keyId: entry.key_id };
    }
  }
  return { ok: false, error: 'Signature did not match any active key in keyring.' };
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
  lease: LicenseLeasePayload | null | undefined
): LicenseTier {
  const raw = String(lease?.tier || lease?.plan_slug || lease?.plan || '').toLowerCase().trim();
  if (raw === 'enterprise' || raw.includes('ent')) return 'enterprise';
  if (raw === 'professional' || raw.includes('pro') || raw.includes('team') || raw.includes('business')) {
    return 'professional';
  }
  return 'single';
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
    return names.some((n) => features.has(n.toLowerCase()));
  };

  return {
    maxUsers: readNum(['maxUsers', 'max_users'], baseLimits.maxUsers),
    maxEmployees: readNum(['maxEmployees', 'max_employees'], baseLimits.maxEmployees),
    maxItems: readNum(['maxItems', 'max_items', 'max_products'], baseLimits.maxItems),
    maxServices: readNum(['maxServices', 'max_services'], baseLimits.maxServices),
    maxTools: readNum(['maxTools', 'max_tools'], baseLimits.maxTools),
    maxClients: readNum(['maxClients', 'max_clients'], baseLimits.maxClients),
    maxProjects: readNum(['maxProjects', 'max_projects'], baseLimits.maxProjects),
    hasDashboard: checkFeat(['dashboard', 'executive_dashboard', 'analytics'], baseLimits.hasDashboard),
    hasAuditLogs: checkFeat(['auditLogs', 'audit_logs', 'audit', 'compliance'], baseLimits.hasAuditLogs),
    hasExport: checkFeat(['export', 'api_export', 'csv_pdf_export'], baseLimits.hasExport),
    hasSmtp: checkFeat(['smtp', 'email_sync', 'm365_sync'], baseLimits.hasSmtp),
    hasFinance: checkFeat(['finance', 'general_ledger', 'accounting'], baseLimits.hasFinance),
    hasTools: checkFeat(['tools', 'equipment'], baseLimits.hasTools),
    hasEmployees: checkFeat(['employees', 'hr'], baseLimits.hasEmployees),
    supportIncluded: checkFeat(['support', 'priority_support'], baseLimits.supportIncluded),
    hasMobile: checkFeat(['mobile', 'mobile_sync'], baseLimits.hasMobile),
    hasCrm: checkFeat(['crm', 'crm_pipeline'], baseLimits.hasCrm),
    hasCalendar: checkFeat(['calendar', 'scheduling'], baseLimits.hasCalendar),
    hasAssets: checkFeat(['assets', 'asset_management'], baseLimits.hasAssets),
    hasSlaTracking: checkFeat(['slaTracking', 'sla_tracking', 'sla'], baseLimits.hasSlaTracking),
  };
}

export function isHttpsLicenseServerUrl(url: string): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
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

  if (typeof outer.rawBody === 'string' && typeof outer.signature === 'string') {
    const payload = JSON.parse(outer.rawBody) as LicenseLeasePayload;
    return { rawBody: outer.rawBody, signature: outer.signature, payload };
  }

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
  cachedAtIso: string,
  nowMs = Date.now()
): { expired: boolean; licenseExpired: boolean; graceDays: number; daysRemaining: number } {
  const graceDays =
    typeof lease.offline_grace_days === 'number' && lease.offline_grace_days >= 0
      ? lease.offline_grace_days
      : DEFAULT_OFFLINE_GRACE_DAYS;

  const leaseExpMs = lease.lease_expires_at ? Date.parse(lease.lease_expires_at) : NaN;
  const licenseExpMs = lease.license_expires_at ? Date.parse(lease.license_expires_at) : NaN;

  if (!Number.isNaN(licenseExpMs) && nowMs > licenseExpMs) {
    return { expired: true, licenseExpired: true, graceDays, daysRemaining: 0 };
  }

  let effectiveDeadlineMs: number;
  if (!Number.isNaN(leaseExpMs)) {
    effectiveDeadlineMs = leaseExpMs;
  } else {
    const cachedMs = Date.parse(cachedAtIso);
    const baseMs = Number.isNaN(cachedMs) ? nowMs : cachedMs;
    effectiveDeadlineMs = baseMs + graceDays * DAY_MS;
  }

  const remainingMs = effectiveDeadlineMs - nowMs;
  const daysRemaining = Math.max(0, Math.ceil(remainingMs / DAY_MS));
  return {
    expired: remainingMs <= 0,
    licenseExpired: false,
    graceDays,
    daysRemaining,
  };
}

function isBlockingReason(reason?: string): 'revoked' | 'suspended' | 'expired' | null {
  const r = String(reason || '').toUpperCase();
  if (r === 'REVOKED') return 'revoked';
  if (r === 'SUSPENDED') return 'suspended';
  if (r === 'EXPIRED') return 'expired';
  return null;
}

export class CompanyLicenseClient {
  private readonly storage: LeaseStorage;
  private readonly trialClock?: TrialClockProvider;
  private readonly nowFn: () => number;
  private readonly requireHttps: boolean;

  constructor(
    private getConfig: () => LicenseServerConfig,
    private getFallbackState: () => {
      licenseKey: string;
      appVersion: string;
    },
    storage?: LeaseStorage,
    options?: {
      trialClock?: TrialClockProvider;
      nowFn?: () => number;
      requireHttps?: boolean;
    }
  ) {
    this.storage = storage || new FileLeaseStorage(resolveDefaultLeasePath());
    this.trialClock = options?.trialClock;
    this.nowFn = options?.nowFn || (() => Date.now());
    this.requireHttps = Boolean(options?.requireHttps);
  }

  private getValidatedServerUrl(rawUrl: string): string {
    const cleaned = normalizeServerUrl(rawUrl);
    if (!cleaned) return '';
    if (this.requireHttps && !isHttpsLicenseServerUrl(cleaned)) {
      return '';
    }
    return cleaned;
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
    const keyring = resolveEffectiveKeyring(cfg);
    return Boolean(
      this.getValidatedServerUrl(cfg.serverUrl) &&
        cfg.productSlug?.trim() &&
        keyring.some((k) => !k.revoked)
    );
  }

  getDeviceInfo() {
    const cfg = this.getConfig();
    return getLocalDeviceInfo(cfg.productSlug || DEFAULT_PRODUCT_SLUG);
  }

  private computeTrialStatus(): LicenseStatusResponse {
    const cfg = this.getConfig();
    const fb = this.getFallbackState();
    const device = this.getDeviceInfo();
    const nowMs = this.nowFn();
    const productSlug = cfg.productSlug || DEFAULT_PRODUCT_SLUG;

    const trialState = this.trialClock
      ? this.trialClock.getOrStartTrial(productSlug, nowMs)
      : { startedAt: new Date(nowMs).toISOString(), lastSeenAt: new Date(nowMs).toISOString() };

    const startMs = Date.parse(trialState.startedAt);
    const seenMs = Date.parse(trialState.lastSeenAt);
    const effectiveNowMs = Number.isNaN(seenMs) ? nowMs : Math.max(nowMs, seenMs);
    const endsMs = (Number.isNaN(startMs) ? nowMs : startMs) + TRIAL_DURATION_DAYS * DAY_MS;
    const remainingMs = endsMs - effectiveNowMs;
    const daysRemaining = Math.max(0, Math.ceil(remainingMs / DAY_MS));
    const trialEndsAt = new Date(endsMs).toISOString();

    if (remainingMs <= 0) {
      return {
        configured: this.isConfigured(cfg),
        valid: false,
        readOnly: true,
        readOnlyReason: 'Your 14-day free trial has ended. Enter a license key to resume editing. All existing data remains viewable and exportable.',
        warningBanner: 'Trial expired — Workspace is in read-only mode. Enter a license key to unlock editing.',
        mode: 'trial-expired',
        reason: 'EXPIRED',
        message: '14-day trial expired. Workspace is in read-only mode.',
        deviceId: device.deviceId,
        deviceName: device.deviceName,
        appVersion: fb.appVersion,
        licenseKey: fb.licenseKey || '',
        keyId: null,
        productSlug,
        serverUrl: normalizeServerUrl(cfg.serverUrl),
        plan: 'trial-expired',
        tier: 'single',
        customerEmail: '',
        signatureVerified: false,
        offlineGraceDays: DEFAULT_OFFLINE_GRACE_DAYS,
        graceDaysRemaining: null,
        trialStartedAt: trialState.startedAt,
        trialEndsAt,
        trialDaysRemaining: 0,
        leaseExpiresAt: null,
        licenseExpiresAt: null,
        lastVerifiedAt: null,
        features: getTierFallbackFeatures('single'),
        limits: {},
        effectiveLimits: getTierFallbackLimits('single'),
        lease: null,
      };
    }

    const warningBanner =
      daysRemaining <= WARNING_DAYS_BEFORE_EXPIRY
        ? `Your free trial ends in ${daysRemaining} day(s). Enter a license key to avoid read-only mode.`
        : null;

    return {
      configured: this.isConfigured(cfg),
      valid: true,
      readOnly: false,
      readOnlyReason: null,
      warningBanner,
      mode: 'trial',
      reason: 'OK',
      message: `14-day Professional trial active (${daysRemaining} day(s) remaining).`,
      deviceId: device.deviceId,
      deviceName: device.deviceName,
      appVersion: fb.appVersion,
      licenseKey: fb.licenseKey || '',
      keyId: null,
      productSlug,
      serverUrl: normalizeServerUrl(cfg.serverUrl),
      plan: 'trial-professional',
      tier: 'professional',
      customerEmail: '',
      signatureVerified: false,
      offlineGraceDays: DEFAULT_OFFLINE_GRACE_DAYS,
      graceDaysRemaining: null,
      trialStartedAt: trialState.startedAt,
      trialEndsAt,
      trialDaysRemaining: daysRemaining,
      leaseExpiresAt: null,
      licenseExpiresAt: null,
      lastVerifiedAt: null,
      features: getTierFallbackFeatures('professional'),
      limits: {},
      effectiveLimits: getTierFallbackLimits('professional'),
      lease: null,
    };
  }

  private buildStatus(params: {
    valid: boolean;
    readOnly: boolean;
    readOnlyReason?: string | null;
    warningBanner?: string | null;
    mode: LicenseStatusResponse['mode'];
    reason?: LicenseReason | string;
    message: string;
    signatureVerified: boolean;
    lease: LicenseLeasePayload | null;
    licenseKey?: string;
    keyId?: string | null;
    cachedAt?: string | null;
  }): LicenseStatusResponse {
    const cfg = this.getConfig();
    const fb = this.getFallbackState();
    const device = this.getDeviceInfo();
    const nowMs = this.nowFn();

    // Never grant a tier higher than what is verified by signature
    const verifiedTier: LicenseTier =
      params.signatureVerified && params.lease
        ? resolveTierFromLease(params.lease)
        : 'single';
    const baseLimits = getTierFallbackLimits(verifiedTier);
    const effectiveLimits =
      params.valid && params.signatureVerified
        ? deriveLicenseLimitsFromLease(params.lease, baseLimits)
        : baseLimits;

    let graceDays = DEFAULT_OFFLINE_GRACE_DAYS;
    let graceDaysRemaining: number | null = null;
    if (params.lease && params.cachedAt) {
      const grace = computeGraceRemainingDays(params.lease, params.cachedAt, nowMs);
      graceDays = grace.graceDays;
      graceDaysRemaining = grace.daysRemaining;
    } else if (typeof params.lease?.offline_grace_days === 'number') {
      graceDays = params.lease.offline_grace_days;
    }

    let warningBanner = params.warningBanner ?? null;
    if (!warningBanner && params.valid && graceDaysRemaining !== null && graceDaysRemaining <= WARNING_DAYS_BEFORE_EXPIRY) {
      warningBanner =
        params.mode === 'offline-file'
          ? `Your offline license expires in ${graceDaysRemaining} day(s). Import a renewed .lic file to avoid read-only mode.`
          : `Unable to verify license online. ${graceDaysRemaining} day(s) of offline grace remaining before read-only mode.`;
    }

    return {
      configured: this.isConfigured(cfg),
      valid: params.valid,
      readOnly: params.readOnly,
      readOnlyReason: params.readOnlyReason ?? (params.readOnly ? params.message : null),
      warningBanner,
      mode: params.mode,
      reason: params.reason || params.lease?.reason,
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
      keyId: params.keyId ?? params.lease?.key_id ?? null,
      productSlug: cfg.productSlug || DEFAULT_PRODUCT_SLUG,
      serverUrl: normalizeServerUrl(cfg.serverUrl),
      plan: String(params.lease?.plan || params.lease?.plan_slug || params.lease?.tier || verifiedTier),
      tier: verifiedTier,
      customerEmail: String(params.lease?.customer_email || ''),
      signatureVerified: params.signatureVerified,
      offlineGraceDays: graceDays,
      graceDaysRemaining,
      leaseExpiresAt: params.lease?.lease_expires_at || null,
      licenseExpiresAt: params.lease?.license_expires_at || null,
      lastVerifiedAt: params.cachedAt || null,
      features: params.signatureVerified
        ? (normalizeFeatures(params.lease?.features).length > 0
            ? normalizeFeatures(params.lease?.features)
            : getTierFallbackFeatures(verifiedTier))
        : [],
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

    const keyring = resolveEffectiveKeyring(cfg);
    if (keyring.length === 0) {
      return this.buildStatus({
        valid: false,
        readOnly: true,
        mode: 'invalid',
        message: 'Public keyring is not configured; cached license cannot be verified.',
        signatureVerified: false,
        lease: null,
        licenseKey: cached.licenseKey,
        cachedAt: cached.cachedAt,
      });
    }

    const sigResult = verifyWithKeyring(cached.rawBody, cached.signature, keyring, cached.keyId);
    if (!sigResult.ok) {
      return this.buildStatus({
        valid: false,
        readOnly: true,
        mode: 'invalid',
        message: sigResult.error || 'Saved license could not be verified.',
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
        readOnly: true,
        mode: 'invalid',
        message: 'Cached license lease JSON is malformed.',
        signatureVerified: false,
        lease: null,
        licenseKey: cached.licenseKey,
        cachedAt: cached.cachedAt,
      });
    }

    const expectedSlug = cfg.productSlug || DEFAULT_PRODUCT_SLUG;
    const leaseSlug = payload.product_slug || payload.productSlug;
    if (leaseSlug && leaseSlug !== expectedSlug) {
      return this.buildStatus({
        valid: false,
        readOnly: true,
        mode: 'invalid',
        reason: 'PRODUCT_MISMATCH',
        message: `Cached license is for product "${leaseSlug}", not "${expectedSlug}".`,
        signatureVerified: true,
        lease: payload,
        licenseKey: cached.licenseKey,
        keyId: sigResult.keyId,
        cachedAt: cached.cachedAt,
      });
    }

    const device = this.getDeviceInfo();
    if (payload.device_id && payload.device_id !== device.deviceId) {
      return this.buildStatus({
        valid: false,
        readOnly: true,
        mode: 'invalid',
        reason: 'DEVICE_NOT_ACTIVATED',
        message: 'Cached license lease is bound to a different device ID.',
        signatureVerified: true,
        lease: payload,
        licenseKey: cached.licenseKey,
        keyId: sigResult.keyId,
        cachedAt: cached.cachedAt,
      });
    }

    const blocking = isBlockingReason(String(payload.reason || payload.status || ''));
    if (blocking || payload.valid === false) {
      return this.buildStatus({
        valid: false,
        readOnly: true,
        mode: blocking || 'invalid',
        reason: payload.reason || blocking?.toUpperCase() || 'INVALID',
        message:
          blocking === 'revoked'
            ? 'This license has been revoked. Workspace is in read-only mode.'
            : blocking === 'suspended'
              ? 'This license is suspended. Workspace is in read-only mode.'
              : 'This license has expired. Workspace is in read-only mode.',
        signatureVerified: true,
        lease: payload,
        licenseKey: cached.licenseKey,
        keyId: sigResult.keyId,
        cachedAt: cached.cachedAt,
      });
    }

    const grace = computeGraceRemainingDays(payload, cached.cachedAt, this.nowFn());
    if (grace.expired) {
      return this.buildStatus({
        valid: false,
        readOnly: true,
        mode: 'expired',
        reason: 'EXPIRED',
        message: grace.licenseExpired
          ? 'Your license has expired. Renew your subscription and check license status to resume editing.'
          : 'Offline license grace period has expired. Reconnect to validate or import a renewed .lic file.',
        signatureVerified: true,
        lease: payload,
        licenseKey: cached.licenseKey,
        keyId: sigResult.keyId,
        cachedAt: cached.cachedAt,
      });
    }

    return this.buildStatus({
      valid: true,
      readOnly: false,
      mode: cached.source === 'offline-file' ? 'offline-file' : 'offline-grace',
      reason: 'OK',
      message:
        cached.source === 'offline-file'
          ? `Active via verified offline .lic file (${grace.daysRemaining} day(s) remaining).`
          : `Running in signed offline grace mode (${grace.daysRemaining} day(s) remaining).`,
      signatureVerified: true,
      lease: payload,
      licenseKey: cached.licenseKey,
      keyId: sigResult.keyId,
      cachedAt: cached.cachedAt,
    });
  }

  private async postSigned(
    endpoint: '/api/v1/activate' | '/api/v1/validate' | '/api/v1/heartbeat',
    body: Record<string, unknown>,
    licenseKey: string
  ): Promise<{
    rawBody: string;
    signature: string;
    payload: LicenseLeasePayload;
    keyId?: string;
    ok: boolean;
    status: number;
    isTransientError: boolean;
  }> {
    const cfg = this.getConfig();
    const rawServerUrl = normalizeServerUrl(cfg.serverUrl);
    if (this.requireHttps && rawServerUrl && !isHttpsLicenseServerUrl(rawServerUrl)) {
      throw new Error('License Server URL must use https:// in packaged builds.');
    }
    const serverUrl = this.getValidatedServerUrl(rawServerUrl);
    const keyring = resolveEffectiveKeyring(cfg);
    if (!serverUrl || !keyring.some((k) => !k.revoked)) {
      throw new Error('License Server URL and Ed25519 public keyring must be configured first.');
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
          product_slug: cfg.productSlug || DEFAULT_PRODUCT_SLUG,
          app_version: this.getFallbackState().appVersion,
          nonce,
        }),
        signal: controller.signal,
      });
      const rawBody = await res.text();
      const signature = res.headers.get('x-license-signature') || '';
      const keyIdHeader = res.headers.get('x-license-key-id') || '';

      let payload: LicenseLeasePayload = {};
      try {
        payload = JSON.parse(rawBody) as LicenseLeasePayload;
      } catch {
        // Non-JSON 5xx or proxy error is treated as transient/unknown, NOT invalid
        return {
          rawBody,
          signature,
          payload: { reason: 'SERVER_ERROR', message: `License Server returned non-JSON HTTP ${res.status}.` },
          ok: false,
          status: res.status,
          isTransientError: true,
        };
      }

      if (res.status >= 500 || String(payload.reason || '').toUpperCase() === 'SERVER_ERROR') {
        return {
          rawBody,
          signature,
          payload,
          ok: false,
          status: res.status,
          isTransientError: true,
        };
      }

      if (res.status === 429 || String(payload.reason || '').toUpperCase() === 'RATE_LIMITED') {
        return {
          rawBody,
          signature,
          payload,
          ok: false,
          status: res.status,
          isTransientError: true,
        };
      }

      // Verify signature strictly for any signed lease (and ALWAYS for 2xx responses)
      const sigResult = signature
        ? verifyWithKeyring(rawBody, signature, keyring, keyIdHeader || payload.key_id)
        : { ok: false, error: 'Missing X-License-Signature header.' };

      if (res.ok) {
        if (!sigResult.ok) {
          throw new Error(sigResult.error || 'License server response signature could not be verified.');
        }
        if (payload.nonce && payload.nonce !== nonce) {
          throw new Error('License server response nonce mismatch.');
        }
        if (!payload.nonce) {
          throw new Error('License server response is missing required nonce.');
        }

        const expectedSlug = cfg.productSlug || DEFAULT_PRODUCT_SLUG;
        const leaseSlug = payload.product_slug || payload.productSlug;
        if (leaseSlug && leaseSlug !== expectedSlug) {
          return {
            rawBody,
            signature,
            payload: { ...payload, valid: false, reason: 'PRODUCT_MISMATCH', message: `License is for "${leaseSlug}", not "${expectedSlug}".` },
            keyId: sigResult.keyId,
            ok: false,
            status: res.status,
            isTransientError: false,
          };
        }

        const device = this.getDeviceInfo();
        this.storage.save({
          rawBody,
          signature,
          licenseKey,
          deviceId: device.deviceId,
          cachedAt: new Date(this.nowFn()).toISOString(),
          source: 'online',
          serverUrl,
          productSlug: expectedSlug,
          keyId: sigResult.keyId,
        });

        return { rawBody, signature, payload, keyId: sigResult.keyId, ok: true, status: res.status, isTransientError: false };
      }

      // Non-2xx, non-5xx: if it is signed with a blocking reason (EXPIRED/REVOKED/SUSPENDED), persist the revocation lease so offline grace cannot mask it!
      const blocking = isBlockingReason(String(payload.reason || payload.status || ''));
      if (sigResult.ok && blocking) {
        const device = this.getDeviceInfo();
        this.storage.save({
          rawBody,
          signature,
          licenseKey,
          deviceId: device.deviceId,
          cachedAt: new Date(this.nowFn()).toISOString(),
          source: 'online',
          serverUrl,
          productSlug: cfg.productSlug || DEFAULT_PRODUCT_SLUG,
          keyId: sigResult.keyId,
        });
      }

      return {
        rawBody,
        signature,
        payload,
        keyId: sigResult.ok ? sigResult.keyId : undefined,
        ok: false,
        status: res.status,
        isTransientError: false,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  getStatus(): LicenseStatusResponse {
    const cached = this.verifyCachedLease();
    if (cached) return cached;
    return this.computeTrialStatus();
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

    if (result.isTransientError) {
      throw new Error(result.payload.message || 'License server is temporarily unavailable. Please try again shortly.');
    }

    if (!result.ok || result.payload.valid === false) {
      throw new Error(result.payload.message || result.payload.error || `Activation rejected (${result.payload.reason || result.status}).`);
    }

    return this.buildStatus({
      valid: true,
      readOnly: false,
      mode: 'online',
      reason: 'OK',
      message: result.payload.message || 'License activated and verified.',
      signatureVerified: true,
      lease: result.payload,
      licenseKey: fmt.normalized,
      keyId: result.keyId,
      cachedAt: new Date(this.nowFn()).toISOString(),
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

    if (cachedRaw?.source === 'offline-file' && !overrideKey) {
      const verified = this.verifyCachedLease();
      if (verified) return verified;
    }

    const fmt = validateLicenseKeyFormat(candidateKey);
    if (!fmt.valid) {
      const cached = this.verifyCachedLease();
      if (cached) return cached;
      return this.computeTrialStatus();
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

      // Network/5xx/SERVER_ERROR/RATE_LIMITED -> treat as unknown, fall back to valid signed offline grace lease!
      if (result.isTransientError) {
        const cached = this.verifyCachedLease();
        if (cached && cached.valid) {
          return {
            ...cached,
            mode: 'offline-grace',
            message: `License server temporarily unavailable; continuing in offline grace mode (${cached.graceDaysRemaining ?? 0} day(s) remaining).`,
          };
        }
        return this.buildStatus({
          valid: false,
          readOnly: true,
          mode: 'unknown',
          reason: result.payload.reason || 'SERVER_ERROR',
          message: 'Unable to verify license due to a server error and no valid offline grace lease is cached.',
          signatureVerified: false,
          lease: null,
          licenseKey: fmt.normalized,
        });
      }

      if (!result.ok || result.payload.valid === false) {
        const blocking = isBlockingReason(String(result.payload.reason || result.payload.status || ''));
        return this.buildStatus({
          valid: false,
          readOnly: true,
          mode: blocking || 'invalid',
          reason: result.payload.reason || blocking?.toUpperCase() || 'INVALID',
          message: result.payload.message || result.payload.error || `License validation failed (${result.payload.reason || result.status}).`,
          signatureVerified: Boolean(result.keyId),
          lease: result.payload,
          licenseKey: fmt.normalized,
          keyId: result.keyId,
        });
      }

      return this.buildStatus({
        valid: true,
        readOnly: false,
        mode: 'online',
        reason: 'OK',
        message: result.payload.message || 'License validated and signed lease refreshed.',
        signatureVerified: true,
        lease: result.payload,
        licenseKey: fmt.normalized,
        keyId: result.keyId,
        cachedAt: new Date(this.nowFn()).toISOString(),
      });
    } catch (err: any) {
      // Network error / timeout -> treat as unknown, rely on signed offline grace lease
      const fallbackLease = this.verifyCachedLease();
      if (fallbackLease && fallbackLease.valid) {
        return {
          ...fallbackLease,
          mode: fallbackLease.mode === 'offline-file' ? 'offline-file' : 'offline-grace',
          message: `Server unreachable — running in signed offline grace mode (${fallbackLease.graceDaysRemaining ?? 0} day(s) remaining).`,
        };
      }
      if (fallbackLease) {
        return fallbackLease;
      }
      // Bad signature or nonce mismatch from server should surface as invalid, not silently grant trial
      if (/signature|nonce|key_id/i.test(String(err?.message || ''))) {
        return this.buildStatus({
          valid: false,
          readOnly: true,
          mode: 'invalid',
          message: err?.message || 'License server response could not be verified.',
          signatureVerified: false,
          lease: null,
          licenseKey: fmt.normalized,
        });
      }
      return this.computeTrialStatus();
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

    if (result.isTransientError) {
      const cached = this.verifyCachedLease();
      if (cached && cached.valid) return cached;
      throw new Error('License server temporarily unavailable.');
    }

    if (!result.ok || result.payload.valid === false) {
      throw new Error(result.payload.message || result.payload.error || `Heartbeat failed (${result.payload.reason || result.status}).`);
    }

    return this.buildStatus({
      valid: true,
      readOnly: false,
      mode: 'online',
      reason: 'OK',
      message: result.payload.message || 'Floating seat heartbeat refreshed.',
      signatureVerified: true,
      lease: result.payload,
      licenseKey: fmt.normalized,
      keyId: result.keyId,
      cachedAt: new Date(this.nowFn()).toISOString(),
    });
  }

  async deactivate(overrideKey?: string): Promise<{ ok: boolean; message: string }> {
    const cfg = this.getConfig();
    const cachedRaw = this.storage.load();
    const key = normalizeLicenseKey(overrideKey || cachedRaw?.licenseKey || this.getFallbackState().licenseKey || '');
    const device = this.getDeviceInfo();

    let serverMsg = 'Local license cache cleared.';
    const serverUrl = this.getValidatedServerUrl(cfg.serverUrl);
    if (serverUrl && key) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const res = await fetch(`${serverUrl}/api/v1/deactivate`, {
          method: 'POST',
          headers: this.getHeaders(cfg),
          body: JSON.stringify({
            license_key: key,
            product_slug: cfg.productSlug || DEFAULT_PRODUCT_SLUG,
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
    const keyring = resolveEffectiveKeyring(cfg);
    if (!keyring.some((k) => !k.revoked)) {
      throw new Error('Configure the license server public keyring first.');
    }

    const { rawBody, signature, payload } = parseOfflineLicenseFile(rawContent);
    const sigResult = verifyWithKeyring(rawBody, signature, keyring, payload.key_id);
    if (!sigResult.ok) {
      throw new Error(sigResult.error || 'Offline license file could not be verified.');
    }

    const expectedSlug = cfg.productSlug || DEFAULT_PRODUCT_SLUG;
    const leaseSlug = payload.product_slug || payload.productSlug;
    if (leaseSlug && leaseSlug !== expectedSlug) {
      throw new Error(`This license file is for "${leaseSlug}", not "${expectedSlug}".`);
    }

    const device = this.getDeviceInfo();
    if (payload.device_id && payload.device_id !== device.deviceId) {
      throw new Error('This license file is assigned to a different device.');
    }

    const blocking = isBlockingReason(String(payload.reason || payload.status || ''));
    if (blocking || payload.valid === false) {
      throw new Error(`This offline license file is not active (${payload.reason || blocking || 'invalid'}).`);
    }

    const cachedAt = new Date(this.nowFn()).toISOString();
    const grace = computeGraceRemainingDays(payload, cachedAt, this.nowFn());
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
      productSlug: expectedSlug,
      keyId: sigResult.keyId,
    });

    return this.buildStatus({
      valid: true,
      readOnly: false,
      mode: 'offline-file',
      reason: 'OK',
      message: `Offline .lic file verified and installed (${grace.daysRemaining} day(s) remaining).`,
      signatureVerified: true,
      lease: payload,
      licenseKey,
      keyId: sigResult.keyId,
      cachedAt,
    });
  }

  async portalLookup(rawKey: string, email: string): Promise<PortalLookupResponse> {
    const cfg = this.getConfig();
    const rawServerUrl = normalizeServerUrl(cfg.serverUrl);
    if (this.requireHttps && rawServerUrl && !isHttpsLicenseServerUrl(rawServerUrl)) {
      throw new Error('License Server URL must use https:// in packaged builds.');
    }
    const serverUrl = this.getValidatedServerUrl(rawServerUrl);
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
          product_slug: cfg.productSlug || DEFAULT_PRODUCT_SLUG,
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
    const rawServerUrl = normalizeServerUrl(cfg.serverUrl);
    if (this.requireHttps && rawServerUrl && !isHttpsLicenseServerUrl(rawServerUrl)) {
      throw new Error('License Server URL must use https:// in packaged builds.');
    }
    const serverUrl = this.getValidatedServerUrl(rawServerUrl);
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
          product_slug: cfg.productSlug || DEFAULT_PRODUCT_SLUG,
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
