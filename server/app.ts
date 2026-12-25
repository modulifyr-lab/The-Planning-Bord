import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  createEmptyStore,
  createSeededStore,
  getLanUrls,
  getLicenseLimits,
  hashPassword,
  isHttpsUrl,
  loadNetworkConfig,
  normalizeServerUrl,
  readBuiltInLicenseTrust,
  saveNetworkConfig,
  savePersistedLicenseConfig,
  verifyPassword,
  type AppStoreState,
} from './store.js';
import {
  hasUserPermission,
  setAuthSecret,
  signSessionToken,
  verifySessionToken,
} from './auth.js';
import { createBackupEnvelope, parseAndDecryptBackup } from './backup.js';
import {
  WorkspaceDatabase,
  type WorkspaceDbOptions,
} from './db.js';
import {
  CompanyLicenseClient,
  SqliteLeaseStorage,
  validateLicenseKeyFormat,
  type LeaseStorage,
} from './licenseClient.js';
import {
  checkFeatureEnabled,
  checkNumericLimit,
  classifyMutatingRoute,
  type CanonicalFeatureKey,
  type NumericLimitKey,
} from './licensePolicy.js';
import type {
  AppUpdateStatus,
  BusinessType,
  LicenseServerConfig,
  LicenseStatusResponse,
  NetworkConfig,
  NetworkMode,
  NetworkStatusResponse,
  PermissionKey,
  ReleaseInfo,
} from './types.js';

interface AuthenticatedRequest extends express.Request {
  authUser?: AppStoreState['users'][number];
}

export interface CreateAppOptions {
  dbPath?: string;
  dbOptions?: WorkspaceDbOptions;
  launchSecret?: string;
  strictLocalSecurity?: boolean;
  isDesktopPackaged?: boolean;
  licenseConfigOverride?: Partial<LicenseServerConfig>;
  leaseStorage?: LeaseStorage;
  nowFn?: () => number;
  disableDailyBackup?: boolean;
  appVersion?: string;
  updateFeedUrl?: string;
}

export interface RegisteredRoute {
  method: string;
  path: string;
}

export interface PlanningBordAppHandle {
  app: express.Express;
  db: WorkspaceDatabase;
  getStore: () => AppStoreState;
  setStore: (next: AppStoreState) => void;
  licenseClient: CompanyLicenseClient;
  flushNow: () => string[];
  createPreUpdateBackup: () => Promise<string | null>;
  close: () => void;
  getRegisteredMutatingRoutes: () => RegisteredRoute[];
  getNetworkConfig: () => NetworkConfig;
}

const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

function isLoopbackAddress(remoteAddress?: string): boolean {
  const addr = String(remoteAddress || '');
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function isLoopbackHostHeader(hostHeader: string): boolean {
  const raw = String(hostHeader || '').trim().toLowerCase();
  if (!raw) return false;
  // IPv6 bracketed form: [::1]:3000 or [::1]
  if (raw.startsWith('[')) {
    const end = raw.indexOf(']');
    if (end === -1) return false;
    const ip = raw.slice(1, end);
    return ip === '::1';
  }
  const hostname = raw.split(':')[0];
  return hostname === '127.0.0.1' || hostname === 'localhost';
}

function isLoopbackOrigin(originHeader: string): boolean {
  try {
    const parsed = new URL(originHeader);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const h = parsed.hostname.toLowerCase();
    return h === '127.0.0.1' || h === 'localhost' || h === '[::1]' || h === '::1';
  } catch {
    return false;
  }
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function extractSessionToken(req: express.Request): string {
  const header = String(req.headers.authorization || '');
  if (/^Bearer\s+/i.test(header)) {
    return header.replace(/^Bearer\s+/i, '').trim();
  }
  if (req.path === '/activity/stream' || req.path === '/api/activity/stream') {
    return String(req.query?.token || '').trim();
  }
  return '';
}

function toSafeUser(u: AppStoreState['users'][number]) {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    fullName: u.fullName,
    role: u.role,
    isActive: u.isActive,
    lastLogin: u.lastLogin,
  };
}

function readPackageVersion(): string {
  try {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    const raw = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
    return String(raw.version || '1.0.0');
  } catch {
    return '1.0.0';
  }
}

function nextId(items: { id: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function validateSafeExternalUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const h = parsed.hostname.toLowerCase();
    if (
      h === '169.254.169.254' ||
      h === 'metadata.google.internal' ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function collectMutatingRoutes(app: express.Express): RegisteredRoute[] {
  const routes: RegisteredRoute[] = [];
  const stack = (app as any).router?.stack || (app as any)._router?.stack || [];
  for (const layer of stack) {
    if (layer?.route?.path && layer?.route?.methods) {
      const routePath = String(layer.route.path);
      if (!routePath.startsWith('/api/')) continue;
      for (const [m, enabled] of Object.entries(layer.route.methods)) {
        if (!enabled) continue;
        const upper = m.toUpperCase();
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(upper)) {
          routes.push({ method: upper, path: routePath });
        }
      }
    }
  }
  return routes;
}

function ensureGlAccount(
  store: AppStoreState,
  code: string,
  name: string,
  type: AppStoreState['glAccounts'][number]['type']
) {
  let acc = store.glAccounts.find((a) => a.code === code);
  if (!acc) {
    acc = {
      id: nextId(store.glAccounts),
      code,
      name,
      type,
      balance: 0,
      parentCode: null,
    };
    store.glAccounts.push(acc);
  }
  return acc;
}

export function createApp(options: CreateAppOptions = {}): PlanningBordAppHandle {
  const appVersion = options.appVersion || readPackageVersion();
  const isDesktopPackaged =
    options.isDesktopPackaged ?? (process.env.NODE_ENV === 'production' || Boolean(process.env.USER_DATA_DIR));
  const launchSecret = options.launchSecret ?? (process.env.TPB_LAUNCH_SECRET || '');
  const strictLocalSecurity = options.strictLocalSecurity ?? Boolean(launchSecret);
  const nowFn = options.nowFn || (() => Date.now());
  const defaultFeedUrl = (options.updateFeedUrl ?? process.env.UPDATE_FEED_URL ?? '').trim();

  // Initialize SQLite durable storage (runs PRAGMA integrity_check & forward-only migrations)
  const db = new WorkspaceDatabase({
    dbPath: options.dbPath,
    ...(options.dbOptions || {}),
  });
  let schemaTooNew = false;
  try {
    db.open();
  } catch {
    schemaTooNew = true;
  }

  // Persist session signing key in SQLite meta so desktop restarts keep valid sessions
  if (db.isOpen() && !process.env.SESSION_SECRET) {
    const existingSecret = db.getMeta('session_signing_secret');
    if (existingSecret && existingSecret.length >= 32) {
      setAuthSecret(existingSecret);
    } else {
      const generated = crypto.randomBytes(48).toString('base64url');
      db.setMeta('session_signing_secret', generated);
      setAuthSecret(generated);
    }
  }

  let networkConfig: NetworkConfig = loadNetworkConfig();

  const envBuiltInTrust = readBuiltInLicenseTrust(isDesktopPackaged);
  const rawOverrideUrl = options.licenseConfigOverride?.serverUrl;
  const sanitizedOverrideUrl =
    rawOverrideUrl === undefined
      ? undefined
      : (() => {
          const cleaned = String(rawOverrideUrl || '').trim().replace(/\/+$/, '');
          if (!cleaned) return '';
          if (isDesktopPackaged && !isHttpsUrl(cleaned)) return '';
          return cleaned;
        })();

  const builtInLicenseTrust = {
    serverUrl: sanitizedOverrideUrl !== undefined ? sanitizedOverrideUrl : envBuiltInTrust.serverUrl,
    ed25519PublicKeyBase64:
      options.licenseConfigOverride?.ed25519PublicKeyBase64 !== undefined
        ? String(options.licenseConfigOverride.ed25519PublicKeyBase64 || '').trim()
        : envBuiltInTrust.ed25519PublicKeyBase64,
    keyring:
      options.licenseConfigOverride && 'keyring' in options.licenseConfigOverride
        ? Array.isArray(options.licenseConfigOverride.keyring) && options.licenseConfigOverride.keyring.length > 0
          ? options.licenseConfigOverride.keyring.map((k) => ({ ...k }))
          : undefined
        : envBuiltInTrust.keyring
          ? envBuiltInTrust.keyring.map((k) => ({ ...k }))
          : undefined,
  };

  function applyLicenseTrustPolicy(cfg: LicenseServerConfig): LicenseServerConfig {
    if (!isDesktopPackaged) return cfg;
    return {
      ...cfg,
      serverUrl: builtInLicenseTrust.serverUrl,
      ed25519PublicKeyBase64: builtInLicenseTrust.ed25519PublicKeyBase64,
      keyring: builtInLicenseTrust.keyring ? builtInLicenseTrust.keyring.map((k) => ({ ...k })) : undefined,
    };
  }

  // Fresh install ALWAYS starts with an empty workspace — never silently loads demo data
  let store: AppStoreState = (() => {
    const empty = createEmptyStore();
    if (defaultFeedUrl) {
      empty.updaterConfig.feedUrl = defaultFeedUrl;
    }
    if (db.isOpen()) {
      const loaded = db.loadState(empty);
      if (loaded) {
        if (defaultFeedUrl && !loaded.updaterConfig.feedUrl) {
          loaded.updaterConfig.feedUrl = defaultFeedUrl;
        }
        loaded.licenseConfig = applyLicenseTrustPolicy(loaded.licenseConfig);
        return loaded;
      }
      // First start on an empty database: persist empty schema state once
      empty.licenseConfig = applyLicenseTrustPolicy(empty.licenseConfig);
      db.persistDirtyCollections(empty);
    }
    empty.licenseConfig = applyLicenseTrustPolicy(empty.licenseConfig);
    return empty;
  })();

  if (options.licenseConfigOverride) {
    store.licenseConfig = applyLicenseTrustPolicy({
      ...store.licenseConfig,
      ...options.licenseConfigOverride,
    });
  } else {
    store.licenseConfig = applyLicenseTrustPolicy(store.licenseConfig);
  }

  // Run daily automatic backup on boot when DB is healthy
  if (db.isOpen() && !options.disableDailyBackup) {
    void db.maybeRunDailyBackup(new Date(nowFn())).catch((err) => {
      console.error('[Backup] Daily automatic backup failed:', err);
    });
  }

  const leaseStorage: LeaseStorage = options.leaseStorage || new SqliteLeaseStorage(db);
  const licenseClient = new CompanyLicenseClient(
    () => applyLicenseTrustPolicy(store.licenseConfig),
    () => ({
      licenseKey: store.licenseKey,
      appVersion,
    }),
    leaseStorage,
    {
      trialClock: db.isOpen() ? db : undefined,
      nowFn,
      requireHttps: isDesktopPackaged,
    }
  );

  // Per-username login rate limiting with lockout
  const loginFailures = new Map<string, { count: number; lockUntil: number }>();

  const activityClients = new Set<express.Response>();

  function getActivePort(): number {
    return Number(process.env.PORT || 3000);
  }

  function getActiveHost(): string {
    return process.env.HOST || '127.0.0.1';
  }

  function buildNetworkStatus(): NetworkStatusResponse {
    const port = getActivePort();
    const host = getActiveHost();
    const lanUrls = getLanUrls(port);
    const shareUrl =
      networkConfig.publicHostUrl || (host === '0.0.0.0' ? lanUrls[0] || `http://127.0.0.1:${port}` : '');
    const expectedHost = networkConfig.mode === 'host' ? '0.0.0.0' : '127.0.0.1';
    const needsRestart =
      isDesktopPackaged && networkConfig.mode !== 'remote' && (host !== expectedHost || (networkConfig.mode === 'host' && port !== networkConfig.hostPort));
    return {
      config: networkConfig,
      activeHost: host,
      activePort: port,
      lanUrls,
      shareUrl,
      needsRestart,
      isDesktopPackaged,
    };
  }

  function publicLicenseConfig(cfg: LicenseServerConfig): LicenseServerConfig {
    const effective = applyLicenseTrustPolicy(cfg);
    return {
      serverUrl: effective.serverUrl,
      productSlug: effective.productSlug,
      ed25519PublicKeyBase64: effective.ed25519PublicKeyBase64,
      keyring: effective.keyring,
      hasClientApiKey: Boolean(effective.clientApiKey && effective.clientApiKey.trim()),
      autoValidateOnStartup: effective.autoValidateOnStartup,
      heartbeatIntervalMinutes: effective.heartbeatIntervalMinutes,
      serverConfigLocked: isDesktopPackaged,
    };
  }

  function syncLicenseStatusToStore(status: LicenseStatusResponse) {
    if (status.valid && status.signatureVerified && status.licenseKey) {
      store.licenseKey = status.licenseKey;
      store.licenseTier = status.tier;
    } else if (!status.valid) {
      store.licenseTier = 'single';
    }
  }

  function resolveAuthenticatedUser(req: express.Request): AppStoreState['users'][number] | null {
    const token = extractSessionToken(req);
    if (!token) return null;
    const payload = verifySessionToken(token);
    if (!payload) return null;
    const user = store.users.find((u) => u.id === payload.sub);
    if (!user || !user.isActive) return null;
    return user;
  }

  function broadcastActivity(entry: AppStoreState['auditLogs'][number]) {
    const payload = `event: activity\ndata: ${JSON.stringify(entry)}\n\n`;
    for (const client of activityClients) {
      try {
        client.write(payload);
      } catch {
        activityClients.delete(client);
      }
    }
  }

  function broadcastDataChanged(resource: string, actorId?: number) {
    const payload = `event: data-changed\ndata: ${JSON.stringify({ resource, actorId: actorId ?? null, ts: nowFn() })}\n\n`;
    for (const client of activityClients) {
      try {
        client.write(payload);
      } catch {
        activityClients.delete(client);
      }
    }
  }

  function logAudit(userName: string, action: string, category: string, entity: string, details: string) {
    const entry = {
      id: nextId(store.auditLogs),
      userName,
      action,
      category,
      entity,
      details,
      createdAt: new Date(nowFn()).toISOString().slice(0, 16).replace('T', ' '),
    };
    store.auditLogs.unshift(entry);
    broadcastActivity(entry);
    return entry;
  }

  function requireFeature(feature: CanonicalFeatureKey, res: express.Response): boolean {
    const status = licenseClient.getStatus();
    const check = checkFeatureEnabled(feature, status.effectiveLimits);
    if (!check.allowed) {
      res.status(403).json({
        error: check.error,
        code: check.code,
        feature: check.feature,
        requiredTier: check.requiredTier,
      });
      return false;
    }
    return true;
  }

  function requireLimit(limitKey: NumericLimitKey, currentCount: number, res: express.Response): boolean {
    const status = licenseClient.getStatus();
    const check = checkNumericLimit(limitKey, currentCount, status.effectiveLimits);
    if (!check.allowed) {
      res.status(403).json({
        error: check.error,
        code: check.code,
        limit: check.limit,
        current: check.current,
        max: check.max,
        requiredTier: check.requiredTier,
      });
      return false;
    }
    return true;
  }

  function requirePermission(req: AuthenticatedRequest, key: PermissionKey, res: express.Response, message?: string): boolean {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return false;
    }
    if (!hasUserPermission(store.rolePermissions, user.role, key)) {
      res.status(403).json({ error: message || `Permission "${key}" is required for this action.` });
      return false;
    }
    return true;
  }

  function postBalancedGlEntry(params: {
    date: string;
    description: string;
    debitCode: string;
    debitName: string;
    debitType: AppStoreState['glAccounts'][number]['type'];
    creditCode: string;
    creditName: string;
    creditType: AppStoreState['glAccounts'][number]['type'];
    amount: number;
    referencePrefix?: string;
  }) {
    const amt = Math.round(Number(params.amount) * 100) / 100;
    if (!Number.isFinite(amt) || amt <= 0) return null;
    const debitAcc = ensureGlAccount(store, params.debitCode, params.debitName, params.debitType);
    const creditAcc = ensureGlAccount(store, params.creditCode, params.creditName, params.creditType);
    debitAcc.balance = Math.round((debitAcc.balance + amt) * 100) / 100;
    creditAcc.balance = Math.round((creditAcc.balance + amt) * 100) / 100;
    const je = {
      id: nextId(store.journalEntries),
      date: params.date,
      reference: `${params.referencePrefix || 'JE'}-${new Date(nowFn()).getUTCFullYear()}-${84 + store.journalEntries.length}`,
      description: params.description,
      debitAccount: `${debitAcc.code} ${debitAcc.name}`,
      creditAccount: `${creditAcc.code} ${creditAcc.name}`,
      amount: amt,
      status: 'Posted' as const,
      lines: [
        {
          id: `je-d-${Date.now()}`,
          accountCode: debitAcc.code,
          accountName: debitAcc.name,
          debit: amt,
          credit: 0,
          memo: params.description,
        },
        {
          id: `je-c-${Date.now()}`,
          accountCode: creditAcc.code,
          accountName: creditAcc.name,
          debit: 0,
          credit: amt,
          memo: params.description,
        },
      ],
    };
    store.journalEntries.unshift(je);
    return je;
  }

  async function fetchGenericUpdates(): Promise<AppUpdateStatus> {
    const feedUrl = (store.updaterConfig.feedUrl || defaultFeedUrl || '').trim().replace(/\/+$/, '');
    const checkedAt = new Date(nowFn()).toISOString();
    const base: Omit<AppUpdateStatus, 'status' | 'updateAvailable' | 'latestRelease' | 'recentReleases'> = {
      currentVersion: appVersion,
      repo: '',
      feedUrl,
      autoCheck: store.updaterConfig.autoCheck,
      channel: store.updaterConfig.channel,
      checkedAt,
    };

    if (!feedUrl) {
      return {
        ...base,
        status: 'no-releases',
        updateAvailable: false,
        latestRelease: null,
        recentReleases: [],
        message: 'No update feed URL is configured for this build.',
      };
    }

    const safeBase = validateSafeExternalUrl(feedUrl);
    if (!safeBase) {
      return {
        ...base,
        status: 'error',
        updateAvailable: false,
        latestRelease: null,
        recentReleases: [],
        message: 'Configured update feed URL is invalid or blocked.',
      };
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const manifestUrl = safeBase.endsWith('.json') ? safeBase : `${safeBase}/latest.json`;
      const res = await fetch(manifestUrl, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'The-Planning-Bord-AutoUpdater',
        },
      });
      clearTimeout(timer);

      if (res.status === 404) {
        return {
          ...base,
          status: 'no-releases',
          updateAvailable: false,
          latestRelease: null,
          recentReleases: [],
          message: 'No published update manifest was found at the configured release feed.',
        };
      }
      if (!res.ok) {
        return {
          ...base,
          status: 'error',
          updateAvailable: false,
          latestRelease: null,
          recentReleases: [],
          message: `Update feed returned HTTP ${res.status}.`,
        };
      }

      const data = (await res.json()) as Record<string, any>;
      const version = String(data.version || '').replace(/^v/i, '').trim();
      if (!version) {
        return {
          ...base,
          status: 'error',
          updateAvailable: false,
          latestRelease: null,
          recentReleases: [],
          message: 'Update manifest is missing a version field.',
        };
      }

      const release: ReleaseInfo = {
        version,
        tagName: `v${version}`,
        name: String(data.name || `The Planning Bord v${version}`),
        publishedAt: String(data.publishedAt || data.releaseDate || ''),
        htmlUrl: String(data.releaseNotesUrl || feedUrl),
        notes: String(data.notes || ''),
        prerelease: Boolean(data.prerelease),
        exeAsset: data.url
          ? {
              name: String(data.filename || path.basename(String(data.url))),
              downloadUrl: String(data.url),
              size: Number(data.size || 0),
            }
          : null,
        portableAsset: null,
      };
      const updateAvailable = compareSemver(version, appVersion) > 0;
      return {
        ...base,
        status: updateAvailable ? 'update-available' : 'up-to-date',
        updateAvailable,
        latestRelease: release,
        recentReleases: [release],
        message: updateAvailable
          ? `Version ${version} is available from the release feed.`
          : `You are running the latest version (v${appVersion}).`,
      };
    } catch (err: any) {
      return {
        ...base,
        status: 'error',
        updateAvailable: false,
        latestRelease: null,
        recentReleases: [],
        message: err?.name === 'AbortError' ? 'Update feed check timed out.' : 'Unable to reach the configured update feed.',
      };
    }
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

  // 1. Strict local API security middleware (no permissive CORS; Host/Origin validation; X-TPB-Secret)
  app.use('/api', (req, res, next) => {
    if (req.method === 'OPTIONS') {
      return res.sendStatus(403);
    }

    if (strictLocalSecurity) {
      const hostHeader = String(req.headers.host || '');
      if (!isLoopbackHostHeader(hostHeader)) {
        return res.status(403).json({
          error: 'Forbidden: non-loopback Host header rejected.',
          code: 'INVALID_HOST',
        });
      }

      const originHeader = String(req.headers.origin || '');
      if (originHeader && !isLoopbackOrigin(originHeader)) {
        return res.status(403).json({
          error: 'Forbidden: cross-origin request rejected.',
          code: 'CROSS_ORIGIN_REJECTED',
        });
      }
    }

    if (launchSecret) {
      const isStream = req.path === '/activity/stream' || req.path === '/api/activity/stream';
      const provided = String(
        req.headers['x-tpb-secret'] || (isStream ? req.query?.secret || '' : '')
      );
      if (!provided || !safeEqualStrings(provided, launchSecret)) {
        return res.status(401).json({
          error: 'Missing or invalid desktop launch secret.',
          code: 'INVALID_LAUNCH_SECRET',
        });
      }
    }

    next();
  });

  // 2. Recovery gate when database failed integrity check or was written by newer app version
  app.use('/api', (req, res, next) => {
    const p = req.path || '';
    const isRecoveryAllowed =
      p === '/health' ||
      p === '/recovery/status' ||
      p === '/recovery/restore';
    if ((db.recoveryRequired || schemaTooNew) && !isRecoveryAllowed) {
      return res.status(503).json({
        error: db.recoveryError || 'Database requires recovery before the workspace can be opened.',
        code: db.newerSchemaVersion ? 'NEWER_SCHEMA_VERSION' : 'DB_RECOVERY_REQUIRED',
        recovery: db.getRecoveryStatus(),
      });
    }
    next();
  });

  // 3. Auto-persist dirty SQLite collections (debounced <= 250ms) and SSE refresh after successful mutations
  app.use('/api', (req: AuthenticatedRequest, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
      const p = req.path || '';
      const skip =
        p === '/auth/check-username' ||
        p === '/auth/logout' ||
        p === '/system/updates/check' ||
        p === '/invites/preview' ||
        p === '/recovery/restore' ||
        p.startsWith('/network');
      if (!skip) {
        res.on('finish', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            if (db.isOpen()) {
              db.schedulePersist(() => store);
            }
            const resource = p.split('/').filter(Boolean)[0] || 'workspace';
            broadcastDataChanged(resource, req.authUser?.id);
          }
        });
      }
    }
    next();
  });

  // 4. Central Mutating Route Classification & Read-Only Gate (fails closed on unclassified routes)
  app.use('/api', (req, res, next) => {
    const method = req.method.toUpperCase();
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return next();

    const p = req.path || '';
    if (p.startsWith('/network')) return next();

    const classification = classifyMutatingRoute(method, p);
    if (!classification) {
      return res.status(403).json({
        error: `Route ${method} ${p} is not classified in ROUTE_ACCESS_POLICY and was blocked.`,
        code: 'UNCLASSIFIED_ROUTE',
      });
    }

    if (classification === 'write-protected' && db.isOpen()) {
      const licStatus = licenseClient.getStatus();
      if (licStatus.readOnly) {
        return res.status(403).json({
          error:
            licStatus.readOnlyReason ||
            'Workspace is in read-only mode. Enter a valid license key to resume editing. View, search, export, and backups remain available.',
          code: 'READ_ONLY_MODE',
          mode: licStatus.mode,
          reason: licStatus.reason,
        });
      }
    }
    return next();
  });

  // 5. Server-side signed session authentication & RBAC enforcement
  app.use('/api', (req: AuthenticatedRequest, res, next) => {
    const p = req.path || '';
    const method = req.method.toUpperCase();
    const user = resolveAuthenticatedUser(req);
    if (user) {
      req.authUser = user;
    }

    // Network config endpoints are local-workstation only (loopback) unless admin authenticated
    if (p.startsWith('/network')) {
      if (isLoopbackAddress(req.socket.remoteAddress)) return next();
      if (user && hasUserPermission(store.rolePermissions, user.role, 'manageSettings')) return next();
      return res.status(403).json({ error: 'Network configuration can only be modified locally or by an administrator.' });
    }

    // Public endpoints that do not require an active session
    const isPublic =
      p === '/health' ||
      p === '/recovery/status' ||
      p === '/recovery/restore' ||
      p === '/bootstrap' ||
      p === '/auth/login' ||
      p === '/auth/accept-invite' ||
      p === '/auth/check-username' ||
      p === '/auth/logout' ||
      p === '/invites/preview' ||
      p === '/system/updates' ||
      p === '/system/updates/check' ||
      p === '/license/status' ||
      p === '/license/validate' ||
      p === '/license/activate' ||
      p === '/license/import-offline' ||
      ((p === '/setup/complete' || p === '/setup/load-demo') && !store.setupComplete);

    if (isPublic) return next();

    if (!user) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }

    const can = (key: PermissionKey) => hasUserPermission(store.rolePermissions, user.role, key);
    const isWrite = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

    if (
      p === '/system/settings' ||
      p === '/system/reset' ||
      p === '/system/load-demo' ||
      p.startsWith('/system/backup') ||
      p === '/license/config' ||
      p === '/license/deactivate' ||
      p.startsWith('/license/portal')
    ) {
      if ((isWrite || p.startsWith('/system/backups')) && !can('manageSettings') && !can('exportData')) {
        return res.status(403).json({ error: 'Administrator settings permission is required.' });
      }
      if (isWrite && p !== '/system/backups/create' && p !== '/system/backup/export' && !can('manageSettings')) {
        return res.status(403).json({ error: 'Administrator settings permission is required.' });
      }
    }

    if (p.startsWith('/users')) {
      if (isWrite && !can('manageUsers')) {
        return res.status(403).json({ error: 'User management permission is required.' });
      }
      if (!isWrite && !can('manageUsers') && !can('manageSettings')) {
        return res.status(403).json({ error: 'User management permission is required.' });
      }
    }

    if (p.startsWith('/invites') && p !== '/invites/preview') {
      if (!can('manageUsers')) {
        return res.status(403).json({ error: 'Team & invite management permission is required.' });
      }
    }

    if (
      isWrite &&
      (p.startsWith('/finance/invoices') ||
        p.startsWith('/finance/journal-entries') ||
        p.startsWith('/finance/expenses') ||
        p.startsWith('/invoices') ||
        p.startsWith('/payments') ||
        p.startsWith('/journal-entries') ||
        p.startsWith('/expenses') ||
        p.startsWith('/gl-accounts'))
    ) {
      if (
        p.endsWith('/reopen') ||
        p.endsWith('/credit-note') ||
        p.endsWith('/reverse')
      ) {
        if (!can('reversePosted')) {
          return res.status(403).json({ error: 'Permission to reverse or reopen posted documents is required.' });
        }
      } else if (!can('postFinancials')) {
        return res.status(403).json({ error: 'Financial posting permission is required.' });
      }
    }

    if (
      isWrite &&
      (p.endsWith('/reopen') &&
        (p.startsWith('/quotes/') || p.startsWith('/purchase-orders/') || p.startsWith('/sales-orders/')))
    ) {
      if (!can('reversePosted')) {
        return res.status(403).json({ error: 'Permission to reopen posted documents is required.' });
      }
    }

    if (
      !isWrite &&
      (p.startsWith('/finance') || p.startsWith('/general-ledger') || p.startsWith('/project-profitability'))
    ) {
      if (!can('viewMargins') && !can('postFinancials')) {
        return res.status(403).json({ error: 'Financial visibility permission is required.' });
      }
    }

    if (
      isWrite &&
      (p.startsWith('/products') || p.startsWith('/suppliers') || p.startsWith('/purchase-orders'))
    ) {
      if (!p.endsWith('/reopen') && !can('manageInventory')) {
        return res.status(403).json({ error: 'Inventory management permission is required.' });
      }
    }

    if (isWrite && (p.startsWith('/leave-requests/') || p.startsWith('/approvals/'))) {
      if (!can('approveRecords')) {
        return res.status(403).json({ error: 'Approval permission is required.' });
      }
    }

    return next();
  });

  // Health & Recovery
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mode: networkConfig.mode,
      companyName: store.companyName || '',
      setupComplete: store.setupComplete,
      version: appVersion,
      recoveryRequired: db.recoveryRequired,
    });
  });

  app.get('/api/recovery/status', (_req, res) => {
    res.json(db.getRecoveryStatus());
  });

  app.post('/api/recovery/restore', async (req, res) => {
    try {
      const { filename } = req.body || {};
      const result = await db.restoreFromBackup(filename ? String(filename) : undefined);
      schemaTooNew = false;
      const empty = createEmptyStore();
      const loaded = db.loadState(empty);
      store = loaded || empty;
      store.licenseConfig = applyLicenseTrustPolicy(store.licenseConfig);
      res.json({
        ok: true,
        ...result,
        recovery: db.getRecoveryStatus(),
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to restore database backup.' });
    }
  });

  // Network config
  app.get('/api/network/config', (_req, res) => {
    res.json(buildNetworkStatus());
  });

  app.put('/api/network/config', (req, res) => {
    const body = req.body || {};
    const mode: NetworkMode =
      body.mode === 'host' || body.mode === 'remote' || body.mode === 'standalone'
        ? body.mode
        : networkConfig.mode;
    const rawPort = body.hostPort !== undefined ? Number(body.hostPort) : networkConfig.hostPort;
    if (!Number.isInteger(rawPort) || rawPort < 1024 || rawPort > 65535) {
      return res.status(400).json({ error: 'Host port must be a number between 1024 and 65535.' });
    }
    const rawPublic =
      body.publicHostUrl !== undefined ? String(body.publicHostUrl || '').trim() : networkConfig.publicHostUrl;
    const publicHostUrl = rawPublic ? normalizeServerUrl(rawPublic) : '';
    if (rawPublic && !publicHostUrl) {
      return res.status(400).json({ error: 'Public server URL must be a valid http:// or https:// address.' });
    }
    const rawRemote =
      body.remoteServerUrl !== undefined ? String(body.remoteServerUrl || '').trim() : networkConfig.remoteServerUrl;
    const remoteServerUrl = rawRemote ? normalizeServerUrl(rawRemote) : '';
    if (mode === 'remote' && !remoteServerUrl) {
      return res.status(400).json({ error: 'Enter a valid http:// or https:// server URL for Remote mode.' });
    }
    if (rawRemote && !remoteServerUrl) {
      return res.status(400).json({ error: 'Remote server URL must be a valid http:// or https:// address.' });
    }

    networkConfig = saveNetworkConfig({
      mode,
      hostPort: rawPort,
      publicHostUrl,
      remoteServerUrl,
    });
    res.json(buildNetworkStatus());
  });

  app.post('/api/network/test', async (req, res) => {
    const cleanUrl = normalizeServerUrl(String(req.body?.serverUrl || ''));
    if (!cleanUrl) {
      return res.status(400).json({ error: 'Please provide a valid http:// or https:// server URL.' });
    }
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const response = await fetch(`${cleanUrl}/api/health`, { signal: controller.signal });
      clearTimeout(timeout);
      if (!response.ok) {
        return res.status(502).json({ error: `Server responded with HTTP ${response.status}.` });
      }
      const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!data.ok) {
        return res.status(502).json({ error: 'Endpoint did not respond as a valid Planning Bord server.' });
      }
      return res.json({
        ok: true,
        serverUrl: cleanUrl,
        companyName: String(data.companyName || ''),
        setupComplete: Boolean(data.setupComplete),
        version: String(data.version || ''),
      });
    } catch (err: any) {
      return res.status(502).json({
        error:
          err?.name === 'AbortError'
            ? 'Connection timed out. Check the server address, firewall, and Wi-Fi network.'
            : 'Could not reach server. Confirm the host is running and on the same network.',
      });
    }
  });

  // Bootstrap (never auto-logs into demo data)
  app.get('/api/bootstrap', (req: AuthenticatedRequest, res) => {
    const licenseStatus = licenseClient.getStatus();
    syncLicenseStatusToStore(licenseStatus);
    const limits = licenseStatus.effectiveLimits || getLicenseLimits(licenseStatus.tier);
    const isAuthed = Boolean(req.authUser);
    res.json({
      setupComplete: store.setupComplete,
      companyName: store.companyName,
      businessType: store.businessType,
      licenseTier: licenseStatus.tier,
      licenseKey: isAuthed ? store.licenseKey : '',
      licenseLimits: limits,
      licenseConfig: publicLicenseConfig(store.licenseConfig),
      licenseStatus,
      globalOrderEmail: isAuthed ? store.globalOrderEmail : '',
      smtpConfig: isAuthed
        ? store.smtpConfig
        : { host: '', port: 587, username: '', password: '', fromEmail: '', useSsl: false },
      featureToggles: store.featureToggles,
      hiddenDashboardWidgets: store.hiddenDashboardWidgets,
      dashboardKpiConfig: store.dashboardKpiConfig,
      updaterConfig: store.updaterConfig,
      companyProfile: store.companyProfile,
      fiscalConfig: store.fiscalConfig,
      rolePermissions: store.rolePermissions,
      appVersion,
      defaultUser: null,
      defaultToken: null,
    });
  });

  // Auth with rate limiting & lockout per username
  app.get('/api/auth/me', (req: AuthenticatedRequest, res) => {
    if (!req.authUser) {
      return res.status(401).json({ error: 'Not signed in.' });
    }
    return res.json({ user: toSafeUser(req.authUser) });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body || {};
    const uname = String(username || '').trim().toLowerCase();
    const nowMs = nowFn();

    if (uname) {
      const rec = loginFailures.get(uname);
      if (rec && rec.lockUntil > nowMs) {
        const retryAfterSec = Math.max(1, Math.ceil((rec.lockUntil - nowMs) / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));
        return res.status(429).json({
          error: `Too many failed sign-in attempts. Try again in ${Math.ceil(retryAfterSec / 60)} minute(s).`,
          code: 'LOGIN_LOCKED',
          retryAfterSeconds: retryAfterSec,
        });
      }
    }

    const found = store.users.find(
      (u) => u.username.toLowerCase() === uname && verifyPassword(String(password || ''), u.password)
    );
    if (!found) {
      if (uname) {
        const prev = loginFailures.get(uname) || { count: 0, lockUntil: 0 };
        const nextCount = prev.count + 1;
        if (nextCount >= LOGIN_MAX_ATTEMPTS) {
          loginFailures.set(uname, { count: nextCount, lockUntil: nowMs + LOGIN_LOCKOUT_MS });
          const retryAfterSec = Math.ceil(LOGIN_LOCKOUT_MS / 1000);
          res.setHeader('Retry-After', String(retryAfterSec));
          return res.status(429).json({
            error: 'Account temporarily locked after repeated failed attempts. Try again in 15 minutes.',
            code: 'LOGIN_LOCKED',
            retryAfterSeconds: retryAfterSec,
          });
        }
        loginFailures.set(uname, { count: nextCount, lockUntil: 0 });
      }
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    if (!found.isActive) {
      return res.status(403).json({ error: 'This account has been deactivated. Contact your administrator.' });
    }

    if (uname) loginFailures.delete(uname);
    found.lastLogin = new Date(nowMs).toISOString();
    logAudit(found.fullName, 'LOGIN', 'Auth', found.username, 'User signed in');
    return res.json({
      user: toSafeUser(found),
      token: signSessionToken(found),
    });
  });

  app.post('/api/auth/accept-invite', (req, res) => {
    const { token, username, password, fullName } = req.body || {};
    const cleanToken = String(token || '').trim().toUpperCase();
    const cleanUser = String(username || '').trim();
    const cleanPass = String(password || '');
    if (!cleanToken || !cleanUser || cleanPass.length < 8) {
      return res.status(400).json({ error: 'Invite token, username, and password (8+ chars) are required.' });
    }
    const invite = store.invites.find((inv) => inv.token.toUpperCase() === cleanToken && !inv.isUsed);
    if (!invite) {
      return res.status(404).json({ error: 'Invite code is invalid or has already been used.' });
    }
    if (invite.expiresAt && new Date(invite.expiresAt).getTime() < nowFn()) {
      return res.status(410).json({ error: 'This invite code has expired. Ask your manager for a new one.' });
    }
    if (store.users.some((u) => u.username.toLowerCase() === cleanUser.toLowerCase())) {
      return res.status(409).json({ error: 'That username is already taken.' });
    }
    if (!requireLimit('maxUsers', store.users.length, res)) return;

    const nowIso = new Date(nowFn()).toISOString();
    const user = {
      id: nextId(store.users),
      username: cleanUser,
      password: hashPassword(cleanPass),
      email: invite.email || `${cleanUser}@workspace.local`,
      fullName: String(fullName || invite.name || cleanUser).trim(),
      role: invite.role || 'Employee',
      isActive: true,
      lastLogin: nowIso,
    };
    store.users.push(user);
    invite.isUsed = true;
    invite.usedBy = user.username;
    invite.usedAt = nowIso;
    logAudit(user.fullName, 'CREATE', 'Users', user.username, `Joined workspace via invite (${user.role})`);
    return res.json({
      user: toSafeUser(user),
      token: signSessionToken(user),
    });
  });

  app.post('/api/auth/check-username', (req, res) => {
    const { username } = req.body || {};
    const exists = store.users.some((u) => u.username.toLowerCase() === String(username || '').trim().toLowerCase());
    res.json({ exists });
  });

  // Multi-user account management
  app.get('/api/users', (_req, res) => {
    res.json(store.users.map(toSafeUser));
  });

  app.post('/api/users', (req: AuthenticatedRequest, res) => {
    if (!requireLimit('maxUsers', store.users.length, res)) return;
    const { username, password, fullName, email, role } = req.body || {};
    const cleanUser = String(username || '').trim();
    const cleanPass = String(password || '');
    if (!cleanUser || cleanPass.length < 8) {
      return res.status(400).json({ error: 'Username and password (at least 8 characters) are required.' });
    }
    if (store.users.some((u) => u.username.toLowerCase() === cleanUser.toLowerCase())) {
      return res.status(409).json({ error: 'Username already exists.' });
    }
    const user = {
      id: nextId(store.users),
      username: cleanUser,
      password: hashPassword(cleanPass),
      email: String(email || '').trim(),
      fullName: String(fullName || cleanUser).trim(),
      role: String(role || 'Employee').trim(),
      isActive: true,
      lastLogin: '',
    };
    store.users.push(user);
    logAudit(req.authUser?.fullName || 'Admin', 'CREATE', 'Users', user.username, `Created user account (${user.role})`);
    res.json(toSafeUser(user));
  });

  app.put('/api/users/:id', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const user = store.users.find((u) => u.id === id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    const { role, isActive, fullName, email, password } = req.body || {};
    if (isActive === false && user.role === 'CEO') {
      const activeCeos = store.users.filter((u) => u.role === 'CEO' && u.isActive);
      if (activeCeos.length <= 1) {
        return res.status(400).json({ error: 'Cannot deactivate the last active CEO account.' });
      }
    }
    if (role !== undefined && user.role === 'CEO' && role !== 'CEO') {
      const activeCeos = store.users.filter((u) => u.role === 'CEO' && u.isActive);
      if (activeCeos.length <= 1) {
        return res.status(400).json({ error: 'Cannot demote the last active CEO account.' });
      }
    }
    if (role !== undefined) user.role = String(role);
    if (isActive !== undefined) user.isActive = Boolean(isActive);
    if (fullName !== undefined) user.fullName = String(fullName).trim();
    if (email !== undefined) user.email = String(email).trim();
    if (password !== undefined && String(password).length > 0) {
      if (String(password).length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters.' });
      }
      user.password = hashPassword(String(password));
    }
    logAudit(req.authUser?.fullName || 'Admin', 'UPDATE', 'Users', user.username, `Updated user account (${user.role}, ${user.isActive ? 'active' : 'inactive'})`);
    res.json(toSafeUser(user));
  });

  app.delete('/api/users/:id', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const user = store.users.find((u) => u.id === id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (user.role === 'CEO') {
      const activeCeos = store.users.filter((u) => u.role === 'CEO' && u.isActive);
      if (activeCeos.length <= 1) {
        return res.status(400).json({ error: 'Cannot remove the last active CEO account.' });
      }
    }
    store.users = store.users.filter((u) => u.id !== id);
    logAudit(req.authUser?.fullName || 'Admin', 'DELETE', 'Users', user.username, 'Removed user account');
    res.json({ ok: true });
  });

  // Setup Wizard (NO tier picker / NO fake key bypass — tier comes ONLY from signed lease or 14-day trial)
  app.post('/api/setup/complete', async (req, res) => {
    if (store.setupComplete) {
      return res.status(403).json({ error: 'Workspace setup is already complete.' });
    }
    const { companyName, adminName, adminEmail, adminPassword, adminUsername, businessType, licenseKey, loadDemoData } = req.body || {};
    if (!adminUsername || !adminPassword) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }
    if (String(adminPassword).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    const preservedLicenseConfig = applyLicenseTrustPolicy({ ...store.licenseConfig });
    const preservedUpdaterConfig = { ...store.updaterConfig };
    store = loadDemoData === true ? createSeededStore() : createEmptyStore();
    store.licenseConfig = applyLicenseTrustPolicy(preservedLicenseConfig);
    store.updaterConfig = preservedUpdaterConfig;

    const cleanCompany = String(companyName || '').trim() || 'My Workspace';
    const cleanAdminEmail = String(adminEmail || '').trim();
    store.companyName = cleanCompany;
    store.businessType = (businessType as BusinessType) || 'both';
    store.companyProfile.legalName = cleanCompany;
    store.companyProfile.email = cleanAdminEmail;
    store.globalOrderEmail = cleanAdminEmail;

    const trimmedKey = String(licenseKey || '').trim();
    let activationWarning: string | undefined;
    if (trimmedKey) {
      if (licenseClient.isConfigured() && validateLicenseKeyFormat(trimmedKey).valid) {
        try {
          const status = await licenseClient.activate(trimmedKey);
          syncLicenseStatusToStore(status);
        } catch (err: any) {
          activationWarning = err?.message || 'License activation could not complete online. Starting 14-day trial instead.';
        }
      } else {
        activationWarning = 'License server not configured for online activation; starting 14-day Professional trial.';
      }
    }

    const licStatus = licenseClient.getStatus();
    store.licenseTier = licStatus.tier;
    store.setupComplete = true;

    const user = {
      id: 1,
      username: String(adminUsername).trim(),
      password: hashPassword(String(adminPassword)),
      email: cleanAdminEmail,
      fullName: String(adminName || adminUsername).trim(),
      role: 'CEO',
      isActive: true,
      lastLogin: new Date(nowFn()).toISOString(),
    };
    if (loadDemoData === true) {
      const remaining = store.users.filter(
        (u) => u.id !== 1 && u.username.toLowerCase() !== user.username.toLowerCase()
      );
      store.users = [user, ...remaining];
    } else {
      store.users = [user];
    }
    logAudit(
      user.fullName,
      'SETUP',
      'System',
      store.companyName,
      loadDemoData === true
        ? `Created workspace with sample demo data (${store.businessType})`
        : `Created clean workspace (${store.businessType})`
    );
    if (db.isOpen()) {
      db.flushNow(store);
    }

    res.json({
      user: toSafeUser(user),
      token: signSessionToken(user),
      licenseStatus: licStatus,
      activationWarning,
    });
  });

  // Explicit opt-in demo data loader ONLY allowed during initial setup
  app.post('/api/setup/load-demo', (_req, res) => {
    if (store.setupComplete) {
      return res.status(403).json({ error: 'Demo data can only be loaded during initial setup.' });
    }
    const preservedLicenseConfig = { ...store.licenseConfig };
    const preservedUpdaterConfig = { ...store.updaterConfig };
    store = createSeededStore();
    store.licenseConfig = preservedLicenseConfig;
    store.updaterConfig = preservedUpdaterConfig;
    store.licenseTier = licenseClient.getStatus().tier;
    if (db.isOpen()) {
      db.flushNow(store);
    }
    res.json({
      ok: true,
      companyName: store.companyName,
      usersCount: store.users.length,
      productsCount: store.products.length,
      clientsCount: store.clients.length,
    });
  });

  // SQLite Native Backups & Export All Data (always allowed even in read-only mode)
  app.get('/api/system/backups', (_req, res) => {
    res.json({
      dbPath: db.dbPath,
      backupDir: db.backupDir,
      backups: db.listBackups(),
    });
  });

  app.post('/api/system/backups/create', async (req: AuthenticatedRequest, res) => {
    try {
      const info = await db.createBackup('manual', store);
      logAudit(req.authUser?.fullName || 'Admin', 'BACKUP', 'Backup', info.filename, 'Created manual SQLite snapshot backup');
      res.json({ ok: true, backup: info, backups: db.listBackups() });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to create SQLite backup.' });
    }
  });

  app.post('/api/system/backups/restore', async (req: AuthenticatedRequest, res) => {
    try {
      const { filename } = req.body || {};
      if (!filename) {
        return res.status(400).json({ error: 'Backup filename is required.' });
      }
      const result = await db.restoreFromBackup(String(filename));
      const empty = createEmptyStore();
      const loaded = db.loadState(empty);
      store = loaded || empty;
      store.licenseConfig = applyLicenseTrustPolicy(store.licenseConfig);
      logAudit(req.authUser?.fullName || 'Admin', 'RESTORE', 'Backup', result.restoredFrom, `Restored SQLite backup (safety backup: ${result.safetyBackup || 'none'})`);
      res.json({
        ok: true,
        ...result,
        companyName: store.companyName,
        usersCount: store.users.length,
        productsCount: store.products.length,
        clientsCount: store.clients.length,
        backups: db.listBackups(),
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to restore backup.' });
    }
  });

  app.get('/api/system/backups/export-all', (req: AuthenticatedRequest, res) => {
    const filename = `${(store.companyName || 'planning-bord').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-export-${new Date(nowFn()).toISOString().slice(0, 10)}.json`;
    logAudit(req.authUser?.fullName || 'Admin', 'EXPORT', 'Backup', filename, 'Exported full workspace JSON archive');
    const safeExport = {
      ...store,
      users: store.users.map(toSafeUser),
      smtpConfig: { ...store.smtpConfig, password: '' },
    };
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.json({
      format: 'tpb-full-export',
      exportedAt: new Date(nowFn()).toISOString(),
      appVersion,
      schemaVersion: db.getSchemaVersion(),
      data: safeExport,
    });
  });

  // Portable encrypted/JSON backup envelope endpoints (always allowed in read-only mode)
  app.post('/api/system/backup/export', (req: AuthenticatedRequest, res) => {
    const password = String(req.body?.password || '');
    if (password && password.length < 6) {
      return res.status(400).json({ error: 'Encryption passphrase must be at least 6 characters.' });
    }
    const envelope = createBackupEnvelope(store, password || undefined);
    logAudit(
      req.authUser?.fullName || 'Admin',
      'EXPORT',
      'Backup',
      store.companyName || 'Workspace',
      password ? 'Exported encrypted workspace backup' : 'Exported JSON workspace backup'
    );
    res.json({
      filename: `${(store.companyName || 'workspace').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${new Date(nowFn()).toISOString().slice(0, 10)}.${password ? 'tpbbackup' : 'json'}`,
      encrypted: envelope.encrypted,
      envelope,
    });
  });

  app.post('/api/system/backup/restore', async (req: AuthenticatedRequest, res) => {
    try {
      const { backupData, password } = req.body || {};
      if (!backupData) {
        return res.status(400).json({ error: 'Backup file content is required.' });
      }
      // Always take a safety SQLite backup before replacing workspace data
      if (db.isOpen()) {
        await db.createBackup('safety', store);
      }
      const restored = parseAndDecryptBackup(backupData, password);
      const preservedLicenseConfig = applyLicenseTrustPolicy({ ...store.licenseConfig });
      const preservedUpdaterConfig = { ...store.updaterConfig };
      store = restored;
      store.licenseConfig = applyLicenseTrustPolicy(preservedLicenseConfig);
      store.updaterConfig = preservedUpdaterConfig;
      store.licenseTier = licenseClient.getStatus().tier;
      if (db.isOpen()) {
        db.flushNow(store);
      }
      logAudit(
        req.authUser?.fullName || 'Admin',
        'RESTORE',
        'Backup',
        store.companyName || 'Workspace',
        'Restored workspace from backup file'
      );
      return res.json({
        ok: true,
        companyName: store.companyName,
        usersCount: store.users.length,
        productsCount: store.products.length,
        clientsCount: store.clients.length,
      });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Failed to restore backup.' });
    }
  });

  app.post('/api/system/reset', (_req, res) => {
    const preservedLicenseConfig = applyLicenseTrustPolicy({ ...store.licenseConfig });
    const preservedUpdaterConfig = { ...store.updaterConfig };
    if (db.isOpen()) {
      db.clearCollectionsForReset(true); // Preserve trial_state across workspace resets!
    }
    store = createEmptyStore();
    store.licenseConfig = applyLicenseTrustPolicy(preservedLicenseConfig);
    store.updaterConfig = preservedUpdaterConfig;
    store.licenseTier = licenseClient.getStatus().tier;
    if (db.isOpen()) {
      db.flushNow(store);
    }
    res.json({ ok: true });
  });

  app.post('/api/system/load-demo', (_req, res) => {
    const preservedLicenseConfig = applyLicenseTrustPolicy({ ...store.licenseConfig });
    const preservedUpdaterConfig = { ...store.updaterConfig };
    store = createSeededStore();
    store.licenseConfig = applyLicenseTrustPolicy(preservedLicenseConfig);
    store.updaterConfig = preservedUpdaterConfig;
    store.licenseTier = licenseClient.getStatus().tier;
    if (db.isOpen()) {
      db.flushNow(store);
    }
    res.json({ ok: true });
  });

  // Settings (NEVER accepts licenseTier from client!)
  app.put('/api/system/settings', (req: AuthenticatedRequest, res) => {
    const {
      companyName,
      businessType,
      globalOrderEmail,
      smtpConfig,
      featureToggles,
      hiddenDashboardWidgets,
      dashboardKpiConfig,
      updaterConfig,
      companyProfile,
      fiscalConfig,
      rolePermissions,
    } = req.body || {};

    if (smtpConfig !== undefined && !requireFeature('smtp', res)) return;

    if (companyName !== undefined) store.companyName = companyName;
    if (businessType !== undefined) store.businessType = businessType;
    if (globalOrderEmail !== undefined) store.globalOrderEmail = globalOrderEmail;
    if (smtpConfig !== undefined) store.smtpConfig = smtpConfig;
    if (featureToggles !== undefined) store.featureToggles = featureToggles;
    if (hiddenDashboardWidgets !== undefined) store.hiddenDashboardWidgets = hiddenDashboardWidgets;
    if (dashboardKpiConfig !== undefined) store.dashboardKpiConfig = dashboardKpiConfig;
    if (updaterConfig !== undefined) {
      store.updaterConfig = {
        ...store.updaterConfig,
        autoCheck: updaterConfig.autoCheck ?? store.updaterConfig.autoCheck,
        channel: updaterConfig.channel === 'prerelease' ? 'prerelease' : 'stable',
        feedUrl: updaterConfig.feedUrl !== undefined ? String(updaterConfig.feedUrl).trim() : store.updaterConfig.feedUrl,
      };
    }
    if (companyProfile !== undefined) store.companyProfile = { ...store.companyProfile, ...companyProfile };
    if (fiscalConfig !== undefined) store.fiscalConfig = { ...store.fiscalConfig, ...fiscalConfig };
    if (rolePermissions !== undefined) store.rolePermissions = rolePermissions;
    logAudit(req.authUser?.fullName || 'System', 'UPDATE', 'Settings', 'Configuration', 'Updated workspace settings');
    const licStatus = licenseClient.getStatus();
    res.json({
      ok: true,
      licenseLimits: licStatus.effectiveLimits,
      companyProfile: store.companyProfile,
      fiscalConfig: store.fiscalConfig,
      rolePermissions: store.rolePermissions,
    });
  });

  // Generic Auto-Updater
  app.get('/api/system/updates', async (_req, res) => {
    const status = await fetchGenericUpdates();
    res.json(status);
  });

  app.post('/api/system/updates/check', async (_req, res) => {
    const status = await fetchGenericUpdates();
    if (status.updateAvailable && status.latestRelease) {
      logAudit('Updater', 'RELEASE', 'System', status.latestRelease.tagName, `New release v${status.latestRelease.version} detected`);
    }
    res.json(status);
  });

  // Licensing endpoints (always allowed in read-only mode)
  app.get('/api/license/status', (_req, res) => {
    const status = licenseClient.getStatus();
    syncLicenseStatusToStore(status);
    res.json({
      status,
      config: publicLicenseConfig(store.licenseConfig),
    });
  });

  app.put('/api/license/config', (req: AuthenticatedRequest, res) => {
    const body = req.body || {};
    const {
      serverUrl,
      productSlug,
      ed25519PublicKeyBase64,
      keyring,
      clientApiKey,
      clearClientApiKey,
      autoValidateOnStartup,
      heartbeatIntervalMinutes,
    } = body;

    if (
      isDesktopPackaged &&
      (Object.prototype.hasOwnProperty.call(body, 'serverUrl') ||
        Object.prototype.hasOwnProperty.call(body, 'ed25519PublicKeyBase64') ||
        Object.prototype.hasOwnProperty.call(body, 'keyring'))
    ) {
      return res.status(403).json({
        error: 'License server URL, public key, and keyring are built into the app and cannot be changed in packaged builds.',
      });
    }

    if (!isDesktopPackaged) {
      if (serverUrl !== undefined) {
        const cleaned = String(serverUrl || '').trim();
        if (cleaned && !/^https?:\/\//i.test(cleaned)) {
          return res.status(400).json({ error: 'License Server URL must start with http:// or https://' });
        }
        store.licenseConfig.serverUrl = cleaned.replace(/\/+$/, '');
      }
      if (ed25519PublicKeyBase64 !== undefined) {
        store.licenseConfig.ed25519PublicKeyBase64 = String(ed25519PublicKeyBase64 || '').trim();
      }
      if (Array.isArray(keyring)) {
        store.licenseConfig.keyring = keyring;
      }
    }
    if (productSlug !== undefined) {
      store.licenseConfig.productSlug = String(productSlug || 'planning-bord').trim() || 'planning-bord';
    }
    if (clearClientApiKey) {
      store.licenseConfig.clientApiKey = '';
    } else if (clientApiKey !== undefined && String(clientApiKey).trim() !== '') {
      store.licenseConfig.clientApiKey = String(clientApiKey).trim();
    }
    if (autoValidateOnStartup !== undefined) {
      store.licenseConfig.autoValidateOnStartup = Boolean(autoValidateOnStartup);
    }
    if (heartbeatIntervalMinutes !== undefined) {
      const n = Number(heartbeatIntervalMinutes);
      store.licenseConfig.heartbeatIntervalMinutes = Number.isFinite(n) ? Math.max(5, Math.min(1440, Math.round(n))) : 30;
    }

    store.licenseConfig = applyLicenseTrustPolicy(store.licenseConfig);
    if (isDesktopPackaged) {
      // Never persist trust fields to disk in packaged builds
      savePersistedLicenseConfig({
        productSlug: store.licenseConfig.productSlug,
        clientApiKey: store.licenseConfig.clientApiKey,
        autoValidateOnStartup: store.licenseConfig.autoValidateOnStartup,
        heartbeatIntervalMinutes: store.licenseConfig.heartbeatIntervalMinutes,
      });
    } else {
      savePersistedLicenseConfig(store.licenseConfig);
    }
    logAudit(req.authUser?.fullName || 'System', 'UPDATE', 'License', store.licenseConfig.productSlug, 'Updated License Server configuration');
    const status = licenseClient.getStatus();
    res.json({
      ok: true,
      config: publicLicenseConfig(store.licenseConfig),
      status,
    });
  });

  app.post('/api/license/activate', async (req, res) => {
    try {
      const { licenseKey, deviceName } = req.body || {};
      const status = await licenseClient.activate(String(licenseKey || ''), deviceName ? String(deviceName) : undefined);
      syncLicenseStatusToStore(status);
      logAudit('System', 'ACTIVATE', 'License', status.licenseKey || store.licenseConfig.productSlug, `Activated license (${status.plan}, Ed25519 verified)`);
      res.json(status);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'License activation failed.' });
    }
  });

  app.post('/api/license/validate', async (req, res) => {
    try {
      const { licenseKey } = req.body || {};
      const status = await licenseClient.validateOnStartup(licenseKey ? String(licenseKey) : undefined);
      syncLicenseStatusToStore(status);
      logAudit('System', 'VALIDATE', 'License', status.licenseKey || store.licenseConfig.productSlug, `License check result: ${status.mode}`);
      res.json(status);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'License validation failed.' });
    }
  });

  app.post('/api/license/heartbeat', async (_req, res) => {
    try {
      const status = await licenseClient.heartbeat();
      syncLicenseStatusToStore(status);
      res.json(status);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'License heartbeat failed.' });
    }
  });

  app.post('/api/license/deactivate', async (req, res) => {
    try {
      const { licenseKey } = req.body || {};
      const result = await licenseClient.deactivate(licenseKey ? String(licenseKey) : undefined);
      store.licenseKey = '';
      store.licenseTier = licenseClient.getStatus().tier;
      logAudit('System', 'DEACTIVATE', 'License', String(licenseKey || store.licenseConfig.productSlug), result.message);
      res.json({
        ...result,
        status: licenseClient.getStatus(),
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'License deactivation failed.' });
    }
  });

  app.post('/api/license/import-offline', (req, res) => {
    try {
      const { fileContent } = req.body || {};
      const status = licenseClient.importOfflineFile(String(fileContent || ''));
      syncLicenseStatusToStore(status);
      logAudit('System', 'IMPORT_LIC', 'License', status.licenseKey || 'Offline .lic', 'Imported and verified air-gapped .lic file');
      res.json(status);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Offline .lic import failed.' });
    }
  });

  app.post('/api/license/portal/lookup', async (req, res) => {
    try {
      const { licenseKey, email } = req.body || {};
      const result = await licenseClient.portalLookup(String(licenseKey || ''), String(email || ''));
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Device portal lookup failed.' });
    }
  });

  app.post('/api/license/portal/deactivate', async (req, res) => {
    try {
      const { licenseKey, email, deviceId } = req.body || {};
      const result = await licenseClient.portalDeactivate(String(licenseKey || ''), String(email || ''), String(deviceId || ''));
      logAudit('System', 'DEACTIVATE', 'License', String(licenseKey || ''), `Released device ${String(deviceId || '').slice(0, 12)} via portal`);
      res.json({
        ...result,
        status: licenseClient.getStatus(),
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Device removal failed.' });
    }
  });

  // Real-time Activity Feed & SSE Stream
  app.get('/api/activity', (req, res) => {
    const category = String(req.query.category || '').trim().toLowerCase();
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const filtered =
      category && category !== 'all'
        ? store.auditLogs.filter((l) => l.category.toLowerCase() === category)
        : store.auditLogs;
    res.json(filtered.slice(0, limit));
  });

  app.post('/api/activity', (req: AuthenticatedRequest, res) => {
    const { userName, action, category, entity, details } = req.body || {};
    if (!details || !String(details).trim()) {
      return res.status(400).json({ error: 'Activity details are required.' });
    }
    const entry = logAudit(
      String(userName || req.authUser?.fullName || 'Team Member'),
      String(action || 'UPDATE').toUpperCase(),
      String(category || 'Workspace'),
      String(entity || 'Update'),
      String(details).trim()
    );
    res.json(entry);
  });

  app.get('/api/activity/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`event: init\ndata: ${JSON.stringify(store.auditLogs.slice(0, 20))}\n\n`);
    activityClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        activityClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      activityClients.delete(res);
    });
  });

  // Dashboard (computed purely from actual workspace records)
  app.get('/api/dashboard', (_req, res) => {
    const lowStockProducts = store.products.filter((p) => p.currentQuantity <= p.minimumQuantity);
    const totalInventoryUnits = store.products.reduce((sum, p) => sum + p.currentQuantity, 0);
    const inventoryValue = store.products.reduce((sum, p) => sum + p.currentQuantity * p.unitPrice, 0);
    const activeProjectsList = store.projects.filter((p) => p.status !== 'Completed');
    const inProgressProjects = store.projects.filter((p) => p.status === 'In Progress').length;
    const totalSalesRevenue = store.sales.reduce((sum, s) => sum + s.totalPrice, 0);
    const invoiceRevenue = store.invoices.filter((i) => i.status === 'Paid').reduce((sum, i) => sum + i.amount, 0);
    const totalRevenue = totalSalesRevenue + invoiceRevenue;
    const totalExpenses = store.expenses.reduce((sum, e) => sum + e.amount, 0);
    const netProfit = totalRevenue - totalExpenses;
    const outstandingInvoices = store.invoices
      .filter((i) => i.status !== 'Paid' && i.status !== 'Credit Note')
      .reduce((sum, i) => sum + i.amount, 0);
    const outstandingInvoicesCount = store.invoices.filter(
      (i) => i.status !== 'Paid' && i.status !== 'Credit Note'
    ).length;
    const pipelineValue = store.crmDeals
      .filter((d) => d.stage !== 'won' && d.stage !== 'lost')
      .reduce((sum, d) => sum + d.amount, 0);
    const billableHours = store.timeEntries.filter((t) => t.billable).reduce((sum, t) => sum + t.hours, 0);
    const totalHours = store.timeEntries.reduce((sum, t) => sum + t.hours, 0);
    const expiringContracts = store.contracts.filter((c) => c.status === 'Expiring Soon').length;

    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const buckets = months.map((month) => ({ month, revenue: 0, expenses: 0 }));
    const monthIndex = (dateStr: string): number => {
      const m = Number(String(dateStr || '').slice(5, 7));
      return m >= 1 && m <= 12 ? m - 1 : -1;
    };
    for (const s of store.sales) {
      const idx = monthIndex(s.saleDate);
      if (idx >= 0) buckets[idx].revenue += s.totalPrice;
    }
    for (const inv of store.invoices) {
      if (inv.status === 'Paid') {
        const idx = monthIndex(inv.issueDate);
        if (idx >= 0) buckets[idx].revenue += inv.amount;
      }
    }
    for (const exp of store.expenses) {
      const idx = monthIndex(exp.date);
      if (idx >= 0) buckets[idx].expenses += exp.amount;
    }
    const monthlyFinancials = buckets.map((m) => ({
      month: m.month,
      revenue: Math.round(m.revenue),
      expenses: Math.round(m.expenses),
      netProfit: Math.round(m.revenue - m.expenses),
    }));

    const activeEmployeesCount = store.employees.filter((e) => e.status === 'active').length;
    const totalBudget = store.projects.reduce((sum, p) => sum + (p.budget || 0), 0);
    const totalSpent = store.projects.reduce((sum, p) => sum + (p.spent || 0), 0);
    const avgProjectMargin = totalBudget > 0 ? (totalBudget - totalSpent) / totalBudget : 0;
    const inventoryTurnover = inventoryValue > 0 ? Number((totalSalesRevenue / inventoryValue).toFixed(2)) : 0;

    res.json({
      stats: {
        totalProducts: store.products.length,
        totalInventoryUnits,
        inventoryValue,
        lowStockItems: lowStockProducts.length,
        activeProjects: activeProjectsList.length,
        inProgressProjects,
        totalProjects: store.projects.length,
        totalEmployees: activeEmployeesCount,
        totalRevenue,
        netProfit,
        totalSales: store.sales.length + store.salesOrders.length,
        inventoryTurnover,
        turnoverTrend: 0,
        totalServices: store.services.length,
        totalClients: store.clients.length,
        billableHours,
        billableUtilization: totalHours > 0 ? billableHours / totalHours : 0,
        averageProjectMargin: avgProjectMargin,
        resourceAvailabilityRate: activeEmployeesCount > 0 ? 1 : 0,
        contractsExpiringSoon: expiringContracts,
        outstandingInvoices,
        outstandingInvoicesCount,
        pipelineValue,
      },
      lowStockProducts,
      cashflow: monthlyFinancials.slice(-6).map((m) => ({ label: m.month, value: m.revenue })),
      monthlyFinancials,
      recentActivity: store.auditLogs.slice(0, 15),
    });
  });

  // Global search
  app.get('/api/search', (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (!q) return res.json({ products: [], clients: [], employees: [], projects: [], tasks: [] });
    res.json({
      products: store.products.filter((p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)).slice(0, 5),
      clients: store.clients.filter((c) => c.companyName.toLowerCase().includes(q) || c.contactName.toLowerCase().includes(q)).slice(0, 5),
      employees: store.employees.filter((e) => e.fullName.toLowerCase().includes(q) || e.position.toLowerCase().includes(q)).slice(0, 5),
      projects: store.projects.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 5),
      tasks: store.tasks.filter((t) => t.title.toLowerCase().includes(q)).slice(0, 5),
    });
  });

  // Products & Inventory & Sales & Velocity
  app.get('/api/products', (req: AuthenticatedRequest, res) => {
    const canViewMargins = req.authUser
      ? hasUserPermission(store.rolePermissions, req.authUser.role, 'viewMargins')
      : false;
    if (canViewMargins) return res.json(store.products);
    return res.json(store.products.map(({ costPrice: _omit, ...rest }) => rest));
  });
  app.post('/api/products', (req: AuthenticatedRequest, res) => {
    if (!requireLimit('maxItems', store.products.length, res)) return;
    const p = { ...req.body, id: nextId(store.products), isActive: true };
    store.products.unshift(p);
    logAudit(req.authUser?.fullName || 'System', 'CREATE', 'Inventory', p.sku || p.name, `Added product ${p.name}`);
    res.json(p);
  });
  app.put('/api/products/:id', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const idx = store.products.findIndex((p) => p.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Product not found' });
    store.products[idx] = { ...store.products[idx], ...req.body, id };
    logAudit(req.authUser?.fullName || 'System', 'UPDATE', 'Inventory', store.products[idx].sku, `Updated product ${store.products[idx].name}`);
    res.json(store.products[idx]);
  });
  app.delete('/api/products/:id', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const removed = store.products.find((p) => p.id === id);
    store.products = store.products.filter((p) => p.id !== id);
    if (removed) {
      logAudit(req.authUser?.fullName || 'System', 'DELETE', 'Inventory', removed.sku, `Removed SKU ${removed.name}`);
    }
    res.json({ ok: true, removed });
  });
  app.post('/api/products/restore', (req: AuthenticatedRequest, res) => {
    const item = req.body;
    if (!item || !item.name) return res.status(400).json({ error: 'Invalid product payload' });
    const existing = store.products.find((p) => p.id === item.id);
    if (existing) return res.json(existing);
    if (!requireLimit('maxItems', store.products.length, res)) return;
    const restored = { ...item, id: Number(item.id) || nextId(store.products), isActive: true };
    store.products.unshift(restored);
    logAudit(req.authUser?.fullName || 'System', 'RESTORE', 'Inventory', restored.sku, `Restored SKU ${restored.name}`);
    res.json(restored);
  });
  app.post('/api/products/:id/adjust', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const prod = store.products.find((p) => p.id === id);
    if (!prod) return res.status(404).json({ error: 'Product not found' });
    const previousQuantity = prod.currentQuantity;
    const hasExact = req.body?.exactQuantity !== undefined && req.body?.exactQuantity !== null;
    const nextQty = hasExact ? Number(req.body.exactQuantity) : previousQuantity + Number(req.body?.delta || 0);
    if (!Number.isFinite(nextQty) || nextQty < 0) {
      return res.status(400).json({ error: 'Adjusted stock quantity cannot be negative.' });
    }
    prod.currentQuantity = Math.round(nextQty);
    const delta = prod.currentQuantity - previousQuantity;
    const reason = String(req.body?.reason || 'Stock adjustment');
    logAudit(req.authUser?.fullName || 'Warehouse', 'ADJUST', 'Inventory', prod.sku, `${reason} (${delta >= 0 ? `+${delta}` : delta} → ${prod.currentQuantity})`);
    res.json({ product: prod, previousQuantity, delta });
  });
  app.post('/api/products/:id/sell', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const qty = Math.max(1, Number(req.body?.quantity || 1));
    const notes = String(req.body?.notes || 'Direct sale');
    const prod = store.products.find((p) => p.id === id);
    if (!prod) return res.status(404).json({ error: 'Product not found' });
    if (prod.currentQuantity < qty) return res.status(400).json({ error: 'Insufficient stock available' });
    prod.currentQuantity -= qty;
    const sale = {
      id: nextId(store.sales),
      productId: prod.id,
      productName: prod.name,
      quantity: qty,
      totalPrice: Math.round(qty * prod.unitPrice * 100) / 100,
      saleDate: new Date(nowFn()).toISOString().slice(0, 10),
      notes,
    };
    store.sales.unshift(sale);
    logAudit(req.authUser?.fullName || 'System', 'SELL', 'Inventory', prod.sku, `Sold ${qty} x ${prod.name}`);
    res.json({ product: prod, sale });
  });

  app.get('/api/velocity', (_req, res) => {
    const report = store.products.slice(0, 15).map((p) => {
      const sold30d = store.sales.filter((s) => s.productId === p.id).reduce((sum, s) => sum + s.quantity, 0);
      const avgDaily = Math.round((sold30d / 30) * 100) / 100;
      const daysStock = avgDaily > 0 ? Math.round((p.currentQuantity / avgDaily) * 10) / 10 : 999;
      const recommended = daysStock < 21 ? Math.max(p.reorderQuantity, Math.ceil(avgDaily * 30 - p.currentQuantity)) : 0;
      return {
        productId: p.id,
        productName: p.name,
        sku: p.sku,
        currentQuantity: p.currentQuantity,
        totalSoldLast30Days: sold30d,
        avgDailySales: avgDaily,
        estimatedDaysStock: daysStock,
        recommendedReorderQty: recommended,
      };
    });
    res.json(report);
  });

  // Tools (feature-gated + numeric limit)
  app.get('/api/tools', (_req, res) => {
    if (!requireFeature('tools', res)) return;
    res.json(store.tools);
  });
  app.post('/api/tools', (_req, res) => {
    if (!requireFeature('tools', res)) return;
    if (!requireLimit('maxTools', store.tools.length, res)) return;
    const item = { ..._req.body, id: nextId(store.tools) };
    store.tools.unshift(item);
    res.json(item);
  });
  app.put('/api/tools/:id', (req, res) => {
    if (!requireFeature('tools', res)) return;
    const id = Number(req.params.id);
    const idx = store.tools.findIndex((t) => t.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Tool not found' });
    store.tools[idx] = { ...store.tools[idx], ...req.body, id };
    res.json(store.tools[idx]);
  });

  // Clients
  app.get('/api/clients', (_req, res) => res.json(store.clients));
  app.post('/api/clients', (req: AuthenticatedRequest, res) => {
    if (!requireLimit('maxClients', store.clients.length, res)) return;
    const c = {
      ...req.body,
      id: nextId(store.clients),
      clientCode: req.body.clientCode || `CL-${String(store.clients.length + 1).padStart(4, '0')}`,
      status: req.body.status || 'active',
    };
    store.clients.unshift(c);
    logAudit(req.authUser?.fullName || 'System', 'CREATE', 'Clients', c.clientCode, `Added client ${c.companyName}`);
    res.json(c);
  });
  app.put('/api/clients/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = store.clients.findIndex((c) => c.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Client not found' });
    store.clients[idx] = { ...store.clients[idx], ...req.body, id };
    res.json(store.clients[idx]);
  });
  app.delete('/api/clients/:id', (req, res) => {
    const id = Number(req.params.id);
    store.clients = store.clients.filter((c) => c.id !== id);
    res.json({ ok: true });
  });

  // Employees (feature-gated + numeric limit), Invites, Leave, Attendance
  app.get('/api/employees', (_req, res) => {
    if (!requireFeature('employees', res)) return;
    res.json(store.employees);
  });
  app.post('/api/employees', (req, res) => {
    if (!requireFeature('employees', res)) return;
    if (!requireLimit('maxEmployees', store.employees.length, res)) return;
    const first = req.body.firstName || 'New';
    const last = req.body.lastName || 'Employee';
    const e = {
      ...req.body,
      id: nextId(store.employees),
      employeeId: req.body.employeeId || `EMP-${String(store.employees.length + 1).padStart(4, '0')}`,
      fullName: `${first} ${last}`.trim(),
      status: req.body.status || 'active',
    };
    store.employees.unshift(e);
    res.json(e);
  });
  app.put('/api/employees/:id', (req, res) => {
    if (!requireFeature('employees', res)) return;
    const id = Number(req.params.id);
    const idx = store.employees.findIndex((e) => e.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Employee not found' });
    const updated = { ...store.employees[idx], ...req.body, id };
    updated.fullName = `${updated.firstName} ${updated.lastName}`.trim();
    store.employees[idx] = updated;
    res.json(updated);
  });
  app.delete('/api/employees/:id', (req, res) => {
    if (!requireFeature('employees', res)) return;
    const id = Number(req.params.id);
    store.employees = store.employees.filter((e) => e.id !== id);
    res.json({ ok: true });
  });

  app.get('/api/invites', (_req, res) => res.json(store.invites));
  app.post('/api/invites/preview', (req, res) => {
    const cleanToken = String(req.body?.token || '').trim().toUpperCase();
    if (!cleanToken) {
      return res.status(400).json({ error: 'Invite code is required.' });
    }
    const invite = store.invites.find((inv) => inv.token.toUpperCase() === cleanToken);
    if (!invite) {
      return res.status(404).json({ error: 'Invite code was not found on this server.' });
    }
    if (invite.isUsed) {
      return res.status(409).json({ error: 'This invite code has already been used.' });
    }
    if (invite.expiresAt && new Date(invite.expiresAt).getTime() < nowFn()) {
      return res.status(410).json({ error: 'This invite code has expired. Ask your manager for a new one.' });
    }
    return res.json({
      companyName: store.companyName || 'Workspace',
      name: invite.name,
      email: invite.email,
      role: invite.role,
      expiresAt: invite.expiresAt,
    });
  });
  app.post('/api/invites', (req, res) => {
    const randomHex = crypto.randomBytes(4).toString('hex').toUpperCase();
    const expiresDays = Math.min(30, Math.max(1, Number(req.body?.expiresDays || 7)));
    const expiresAt = new Date(nowFn() + expiresDays * 24 * 60 * 60 * 1000).toISOString();
    const inv = {
      id: nextId(store.invites),
      token: `INV-${randomHex.slice(0, 4)}-${randomHex.slice(4, 8)}`,
      name: String(req.body?.name || 'Team Member').trim(),
      email: String(req.body?.email || '').trim(),
      role: String(req.body?.role || 'Employee').trim(),
      isUsed: false,
      createdAt: new Date(nowFn()).toISOString().slice(0, 10),
      expiresAt,
    };
    store.invites.unshift(inv);
    res.json(inv);
  });
  app.delete('/api/invites/:id', (req, res) => {
    const id = Number(req.params.id);
    const exists = store.invites.some((inv) => inv.id === id);
    if (!exists) return res.status(404).json({ error: 'Invite not found' });
    store.invites = store.invites.filter((inv) => inv.id !== id);
    res.json({ ok: true });
  });

  app.get('/api/leave-requests', (_req, res) => res.json(store.leaveRequests));
  app.put('/api/leave-requests/:id', (req, res) => {
    const id = Number(req.params.id);
    const item = store.leaveRequests.find((l) => l.id === id);
    if (!item) return res.status(404).json({ error: 'Not found' });
    item.status = req.body.status || item.status;
    res.json(item);
  });

  app.get('/api/attendance', (_req, res) => res.json(store.attendance));
  app.post('/api/attendance/clock-in', (req: AuthenticatedRequest, res) => {
    const now = new Date(nowFn());
    const time = now.toTimeString().slice(0, 5);
    const rec = {
      id: nextId(store.attendance),
      employeeId: Number(req.body?.employeeId || req.authUser?.id || 0),
      employeeName: String(req.body?.employeeName || req.authUser?.fullName || 'Team Member'),
      date: now.toISOString().slice(0, 10),
      clockIn: time,
      clockOut: '-',
      hoursWorked: 0,
      status: now.getHours() >= 9 && now.getMinutes() > 10 ? ('late' as const) : ('present' as const),
    };
    store.attendance.unshift(rec);
    res.json(rec);
  });

  // Services, Quotes, Contracts
  app.get('/api/services', (_req, res) => res.json(store.services));
  app.post('/api/services', (req, res) => {
    if (!requireLimit('maxServices', store.services.length, res)) return;
    const s = { ...req.body, id: nextId(store.services), isActive: true };
    store.services.unshift(s);
    res.json(s);
  });
  app.put('/api/services/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = store.services.findIndex((s) => s.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    store.services[idx] = { ...store.services[idx], ...req.body, id };
    res.json(store.services[idx]);
  });

  app.get('/api/quotes', (_req, res) => res.json(store.quotes));
  app.post('/api/quotes', (req, res) => {
    const q = {
      ...req.body,
      id: nextId(store.quotes),
      quoteNumber: `QT-${new Date(nowFn()).getUTCFullYear()}-${String(43 + store.quotes.length).padStart(3, '0')}`,
      status: req.body?.status || 'Draft',
    };
    store.quotes.unshift(q);
    res.json(q);
  });
  app.put('/api/quotes/:id', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const idx = store.quotes.findIndex((item) => item.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Quote not found' });
    const existing = store.quotes[idx];
    if (existing.status === 'Converted' || existing.status === 'Accepted') {
      return res.status(400).json({ error: `Quote ${existing.quoteNumber} is locked (${existing.status}). Reopen to edit.` });
    }
    store.quotes[idx] = { ...existing, ...req.body, id };
    logAudit(req.authUser?.fullName || 'Sales', 'UPDATE', 'Quotes', existing.quoteNumber, `Updated quote ${existing.quoteNumber}`);
    res.json(store.quotes[idx]);
  });
  app.post('/api/quotes/:id/reopen', (req: AuthenticatedRequest, res) => {
    if (!requirePermission(req, 'reversePosted', res, 'Permission to reopen posted quotes is required.')) return;
    const id = Number(req.params.id);
    const q = store.quotes.find((item) => item.id === id);
    if (!q) return res.status(404).json({ error: 'Quote not found' });
    q.status = 'Draft';
    logAudit(req.authUser?.fullName || 'Sales', 'REOPEN', 'Quotes', q.quoteNumber, `Reopened quote ${q.quoteNumber} to Draft`);
    res.json(q);
  });
  app.post('/api/quotes/:id/convert', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const q = store.quotes.find((item) => item.id === id);
    if (!q) return res.status(404).json({ error: 'Quote not found' });
    if (q.status === 'Converted' || q.convertedSalesOrderId) {
      return res.status(409).json({
        error: `Quote ${q.quoteNumber} has already been converted to Sales Order #${q.convertedSalesOrderId}.`,
        code: 'DUPLICATE_CONVERSION',
      });
    }
    const so = {
      id: nextId(store.salesOrders),
      soNumber: `SO-${new Date(nowFn()).getUTCFullYear()}-${204 + store.salesOrders.length}`,
      clientId: q.clientId,
      projectId: null,
      status: 'Confirmed' as const,
      orderDate: new Date(nowFn()).toISOString().slice(0, 10),
      totalAmount: q.amount,
      notes: `Converted from ${q.quoteNumber}: ${q.title}`,
      lineItems: q.lineItems ? q.lineItems.map((li) => ({ ...li })) : undefined,
      sourceQuoteId: q.id,
    };
    q.status = 'Converted';
    q.convertedSalesOrderId = so.id;
    store.salesOrders.unshift(so);
    logAudit(req.authUser?.fullName || 'Sales', 'CONVERT', 'Quotes', q.quoteNumber, `Converted ${q.quoteNumber} to ${so.soNumber}`);
    res.json({ quote: q, salesOrder: so });
  });

  app.get('/api/contracts', (_req, res) => res.json(store.contracts));
  app.post('/api/contracts', (req, res) => {
    const c = {
      ...req.body,
      id: nextId(store.contracts),
      contractNumber: `CTR-${new Date(nowFn()).getUTCFullYear()}-${String(store.contracts.length + 1).padStart(2, '0')}`,
    };
    store.contracts.unshift(c);
    res.json(c);
  });

  // Projects, Phases, Milestones, Tasks, Time Entries
  app.get('/api/projects', (_req, res) => {
    res.json({
      projects: store.projects,
      phases: store.projectPhases,
      milestones: store.projectMilestones,
    });
  });
  app.post('/api/projects', (req: AuthenticatedRequest, res) => {
    if (!requireLimit('maxProjects', store.projects.length, res)) return;
    const p = { ...req.body, id: nextId(store.projects), assignedEmployeeIds: req.body.assignedEmployeeIds || [] };
    store.projects.unshift(p);
    logAudit(req.authUser?.fullName || 'Project Lead', 'CREATE', 'Projects', p.name, `Created project ${p.name}`);
    res.json(p);
  });
  app.put('/api/projects/:id', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const idx = store.projects.findIndex((p) => p.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    store.projects[idx] = { ...store.projects[idx], ...req.body, id };
    logAudit(req.authUser?.fullName || 'Project Lead', 'UPDATE', 'Projects', store.projects[idx].name, `Updated project ${store.projects[idx].name}`);
    res.json(store.projects[idx]);
  });
  app.delete('/api/projects/:id', (req, res) => {
    const id = Number(req.params.id);
    store.projects = store.projects.filter((p) => p.id !== id);
    res.json({ ok: true });
  });
  app.post('/api/projects/:id/phases', (req: AuthenticatedRequest, res) => {
    const phase = { ...req.body, id: nextId(store.projectPhases), projectId: Number(req.params.id) };
    store.projectPhases.push(phase);
    logAudit(req.authUser?.fullName || 'Project Lead', 'CREATE', 'Projects', phase.name, `Added schedule phase ${phase.name}`);
    res.json(phase);
  });
  app.post('/api/projects/:id/milestones', (req: AuthenticatedRequest, res) => {
    const ms = { ...req.body, id: nextId(store.projectMilestones), projectId: Number(req.params.id) };
    store.projectMilestones.push(ms);
    logAudit(req.authUser?.fullName || 'Project Lead', 'CREATE', 'Projects', ms.title, `Added milestone ${ms.title}`);
    res.json(ms);
  });
  app.put('/api/projects/:id/milestones/:mid', (req: AuthenticatedRequest, res) => {
    const mid = Number(req.params.mid);
    const idx = store.projectMilestones.findIndex((m) => m.id === mid);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    store.projectMilestones[idx] = { ...store.projectMilestones[idx], ...req.body, id: mid };
    logAudit(req.authUser?.fullName || 'Project Lead', 'UPDATE', 'Projects', store.projectMilestones[idx].title, `Milestone marked ${store.projectMilestones[idx].completed ? 'Completed' : 'Pending'}`);
    res.json(store.projectMilestones[idx]);
  });

  app.get('/api/tasks', (_req, res) => res.json(store.tasks));
  app.post('/api/tasks', (req: AuthenticatedRequest, res) => {
    const t = { ...req.body, id: nextId(store.tasks) };
    store.tasks.unshift(t);
    logAudit(req.authUser?.fullName || 'Team', 'CREATE', 'Projects', t.title, `Scheduled task ${t.title}`);
    res.json(t);
  });
  app.put('/api/tasks/:id', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const idx = store.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    store.tasks[idx] = { ...store.tasks[idx], ...req.body, id };
    logAudit(req.authUser?.fullName || 'Team', 'UPDATE', 'Projects', store.tasks[idx].title, `Updated schedule/status for ${store.tasks[idx].title}`);
    res.json(store.tasks[idx]);
  });
  app.delete('/api/tasks/:id', (req, res) => {
    const id = Number(req.params.id);
    store.tasks = store.tasks.filter((t) => t.id !== id);
    res.json({ ok: true });
  });

  app.get('/api/time-entries', (_req, res) => res.json(store.timeEntries));
  app.post('/api/time-entries', (req, res) => {
    const entry = { ...req.body, id: nextId(store.timeEntries) };
    store.timeEntries.unshift(entry);
    res.json(entry);
  });

  // CRM Deals (feature-gated)
  app.get('/api/crm/deals', (_req, res) => {
    if (!requireFeature('crm', res)) return;
    res.json(store.crmDeals);
  });
  app.post('/api/crm/deals', (req, res) => {
    if (!requireFeature('crm', res)) return;
    const deal = { ...req.body, id: nextId(store.crmDeals), createdAt: new Date(nowFn()).toISOString().slice(0, 10) };
    store.crmDeals.unshift(deal);
    res.json(deal);
  });
  app.put('/api/crm/deals/:id', (req, res) => {
    if (!requireFeature('crm', res)) return;
    const id = Number(req.params.id);
    const idx = store.crmDeals.findIndex((d) => d.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    store.crmDeals[idx] = { ...store.crmDeals[idx], ...req.body, id };
    res.json(store.crmDeals[idx]);
  });
  app.delete('/api/crm/deals/:id', (req, res) => {
    if (!requireFeature('crm', res)) return;
    const id = Number(req.params.id);
    store.crmDeals = store.crmDeals.filter((d) => d.id !== id);
    res.json({ ok: true });
  });

  // Suppliers, Purchase Orders, Sales Orders
  app.get('/api/suppliers', (_req, res) => res.json(store.suppliers));
  app.post('/api/suppliers', (req, res) => {
    const onTime = Number(req.body.onTimeDeliveryRate ?? 90);
    const quality = Number(req.body.qualityPassRate ?? 93);
    const response = Number(req.body.responseRate ?? 90);
    const cost = Number(req.body.costCompetitiveness ?? 85);
    const reliabilityScore = Number((onTime * 0.4 + quality * 0.3 + response * 0.15 + cost * 0.15).toFixed(1));
    const s = {
      ...req.body,
      id: nextId(store.suppliers),
      isActive: true,
      leadTimeDays: Number(req.body.leadTimeDays ?? 5),
      onTimeDeliveryRate: onTime,
      qualityPassRate: quality,
      responseRate: response,
      costCompetitiveness: cost,
      reliabilityScore,
      monthlyPerformance: req.body.monthlyPerformance || [],
    };
    store.suppliers.unshift(s);
    res.json(s);
  });
  app.put('/api/suppliers/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = store.suppliers.findIndex((s) => s.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    const merged = { ...store.suppliers[idx], ...req.body, id };
    const onTime = Number(merged.onTimeDeliveryRate ?? 90);
    const quality = Number(merged.qualityPassRate ?? 93);
    const response = Number(merged.responseRate ?? 90);
    const cost = Number(merged.costCompetitiveness ?? 85);
    merged.reliabilityScore = Number((onTime * 0.4 + quality * 0.3 + response * 0.15 + cost * 0.15).toFixed(1));
    store.suppliers[idx] = merged;
    res.json(merged);
  });

  app.get('/api/purchase-orders', (_req, res) => res.json(store.purchaseOrders));
  app.post('/api/purchase-orders', (req, res) => {
    const po = {
      ...req.body,
      id: nextId(store.purchaseOrders),
      poNumber: `PO-${new Date(nowFn()).getUTCFullYear()}-${103 + store.purchaseOrders.length}`,
      orderDate: new Date(nowFn()).toISOString().slice(0, 10),
      status: req.body?.status === 'Received' ? 'Ordered' : (req.body?.status || 'Draft'),
    };
    store.purchaseOrders.unshift(po);
    res.json(po);
  });
  app.put('/api/purchase-orders/:id', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const idx = store.purchaseOrders.findIndex((p) => p.id === id);
    if (idx === -1) return res.status(404).json({ error: 'PO not found' });
    const existing = store.purchaseOrders[idx];
    if (existing.status === 'Received') {
      return res.status(400).json({ error: `Purchase Order ${existing.poNumber} is Received and locked. Reopen to adjust.` });
    }
    const nextStatus = req.body.status === 'Received' ? existing.status : (req.body.status ?? existing.status);
    store.purchaseOrders[idx] = { ...existing, ...req.body, id, status: nextStatus };
    logAudit(req.authUser?.fullName || 'Procurement', 'UPDATE', 'Procurement', existing.poNumber, `Updated ${existing.poNumber}`);
    res.json(store.purchaseOrders[idx]);
  });
  app.post('/api/purchase-orders/:id/reopen', (req: AuthenticatedRequest, res) => {
    if (!requirePermission(req, 'reversePosted', res, 'Permission to reopen posted purchase orders is required.')) return;
    const id = Number(req.params.id);
    const po = store.purchaseOrders.find((p) => p.id === id);
    if (!po) return res.status(404).json({ error: 'PO not found' });
    po.status = 'Draft';
    po.postedAt = undefined;
    logAudit(req.authUser?.fullName || 'Procurement', 'REOPEN', 'Procurement', po.poNumber, `Reopened ${po.poNumber} to Draft`);
    res.json(po);
  });
  app.post('/api/purchase-orders/:id/receive', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const po = store.purchaseOrders.find((p) => p.id === id);
    if (!po) return res.status(404).json({ error: 'PO not found' });
    if (po.status === 'Received') {
      return res.status(409).json({ error: `Purchase Order ${po.poNumber} has already been received.`, code: 'ALREADY_RECEIVED' });
    }
    const today = new Date(nowFn()).toISOString().slice(0, 10);
    po.status = 'Received';
    po.postedAt = today;

    let computedTotal = Number(po.totalAmount || 0);
    if (po.lineItems && po.lineItems.length > 0) {
      let liSum = 0;
      po.lineItems.forEach((li) => {
        if (li.productId) {
          const p = store.products.find((pr) => pr.id === li.productId);
          if (p) p.currentQuantity += li.quantity;
        }
        liSum += Number(li.quantity || 0) * Number(li.unitPrice || 0);
      });
      if (computedTotal <= 0) computedTotal = liSum;
    } else {
      const prod = store.products.find((pr) => pr.id === po.productId);
      if (prod) {
        prod.currentQuantity += po.quantity;
        if (computedTotal <= 0) {
          computedTotal = Number(po.quantity || 0) * Number(prod.costPrice || prod.unitPrice || 0);
        }
      }
    }

    // Post balanced GL journal entry: Debit 1400 Inventory / Credit 2000 Accounts Payable
    const glEntry =
      computedTotal > 0
        ? postBalancedGlEntry({
            date: today,
            description: `Receipt of ${po.poNumber}`,
            debitCode: '1400',
            debitName: 'Inventory',
            debitType: 'Asset',
            creditCode: '2000',
            creditName: 'Accounts Payable',
            creditType: 'Liability',
            amount: computedTotal,
            referencePrefix: 'JE-PO',
          })
        : null;

    logAudit(req.authUser?.fullName || 'Warehouse', 'RECEIVE', 'Procurement', po.poNumber, `Received ${po.quantity} units into inventory${glEntry ? ` (GL ${glEntry.reference})` : ''}`);
    res.json({ ...po, journalEntry: glEntry });
  });

  app.get('/api/sales-orders', (_req, res) => res.json(store.salesOrders));
  app.post('/api/sales-orders', (req, res) => {
    const so = {
      ...req.body,
      id: nextId(store.salesOrders),
      soNumber: `SO-${new Date(nowFn()).getUTCFullYear()}-${204 + store.salesOrders.length}`,
      orderDate: new Date(nowFn()).toISOString().slice(0, 10),
      status: req.body?.status === 'Invoiced' ? 'Confirmed' : (req.body?.status || 'Draft'),
    };
    store.salesOrders.unshift(so);
    res.json(so);
  });
  app.put('/api/sales-orders/:id', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const idx = store.salesOrders.findIndex((s) => s.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    const existing = store.salesOrders[idx];
    if (existing.status === 'Invoiced') {
      return res.status(400).json({ error: `Sales Order ${existing.soNumber} is Invoiced and locked. Reopen to modify.` });
    }
    const nextStatus = req.body.status === 'Invoiced' ? existing.status : (req.body.status ?? existing.status);
    store.salesOrders[idx] = { ...existing, ...req.body, id, status: nextStatus };
    logAudit(req.authUser?.fullName || 'Sales', 'UPDATE', 'Sales Orders', existing.soNumber, `Updated ${existing.soNumber}`);
    res.json(store.salesOrders[idx]);
  });
  app.post('/api/sales-orders/:id/reopen', (req: AuthenticatedRequest, res) => {
    if (!requirePermission(req, 'reversePosted', res, 'Permission to reopen invoiced sales orders is required.')) return;
    const id = Number(req.params.id);
    const so = store.salesOrders.find((s) => s.id === id);
    if (!so) return res.status(404).json({ error: 'Sales order not found' });
    so.status = 'Confirmed';
    so.postedAt = undefined;
    logAudit(req.authUser?.fullName || 'Sales', 'REOPEN', 'Sales Orders', so.soNumber, `Reopened ${so.soNumber} to Confirmed`);
    res.json(so);
  });
  app.post('/api/sales-orders/:id/create-invoice', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const so = store.salesOrders.find((s) => s.id === id);
    if (!so) return res.status(404).json({ error: 'Sales order not found' });
    if (so.status === 'Invoiced' || so.linkedInvoiceId) {
      return res.status(409).json({
        error: `Sales Order ${so.soNumber} has already been invoiced (Invoice #${so.linkedInvoiceId}).`,
        code: 'DUPLICATE_INVOICE',
      });
    }
    const today = new Date(nowFn()).toISOString().slice(0, 10);
    const due = new Date(nowFn() + 30 * 86400000).toISOString().slice(0, 10);
    const inv = {
      id: nextId(store.invoices),
      invoiceNumber: `INV-${new Date(nowFn()).getUTCFullYear()}-${504 + store.invoices.length}`,
      clientId: so.clientId,
      amount: so.totalAmount,
      issueDate: today,
      dueDate: due,
      status: 'Pending' as const,
      notes: `Generated from Sales Order ${so.soNumber}`,
      lineItems: so.lineItems ? so.lineItems.map((li) => ({ ...li })) : undefined,
      sourceSalesOrderId: so.id,
    };
    store.invoices.unshift(inv);
    so.status = 'Invoiced';
    so.linkedInvoiceId = inv.id;
    so.postedAt = today;
    logAudit(req.authUser?.fullName || 'Finance', 'INVOICE', 'Sales Orders', so.soNumber, `Created invoice ${inv.invoiceNumber} from ${so.soNumber}`);
    res.json({ salesOrder: so, invoice: inv });
  });

  // Finance & GL (feature-gated, zero hardcoded revenue/expense offsets)
  app.get('/api/finance', (_req, res) => {
    if (!requireFeature('finance', res)) return;
    const paidInvoices = store.invoices.filter((i) => i.status === 'Paid');
    const totalRevenue = paidInvoices.reduce((s, i) => s + i.amount, 0) + store.sales.reduce((s, sale) => s + sale.totalPrice, 0);
    const totalExpenses = store.expenses.reduce((s, e) => s + e.amount, 0);
    const outstandingInvoices = store.invoices
      .filter((i) => i.status !== 'Paid' && i.status !== 'Credit Note')
      .reduce((s, i) => s + i.amount, 0);

    const monthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const revenueByMonth = new Map<string, number>();
    for (const inv of paidInvoices) {
      const m = Number(String(inv.issueDate || '').slice(5, 7));
      if (m >= 1 && m <= 12) {
        const lbl = monthLabels[m - 1];
        revenueByMonth.set(lbl, (revenueByMonth.get(lbl) || 0) + inv.amount);
      }
    }
    const expenseByCat = new Map<string, number>();
    for (const exp of store.expenses) {
      const cat = exp.category || 'Operations';
      expenseByCat.set(cat, (expenseByCat.get(cat) || 0) + exp.amount);
    }

    const nowMs = nowFn();
    let age0 = 0;
    let age31 = 0;
    let age61 = 0;
    for (const inv of store.invoices) {
      if (inv.status === 'Paid' || inv.status === 'Credit Note') continue;
      const issueMs = Date.parse(inv.issueDate || '');
      const ageDays = Number.isNaN(issueMs) ? 0 : Math.floor((nowMs - issueMs) / 86400000);
      if (ageDays > 60) age61 += inv.amount;
      else if (ageDays > 30) age31 += inv.amount;
      else age0 += inv.amount;
    }

    res.json({
      overview: {
        netIncome: totalRevenue - totalExpenses,
        totalRevenue,
        outstandingInvoices,
        revenueTrend: Array.from(revenueByMonth.entries()).map(([label, value]) => ({ label, value })),
        expenseAllocation: Array.from(expenseByCat.entries()).map(([label, value]) => ({ label, value })),
        invoiceAging: [
          { label: 'Current (0-30 days)', value: age0 },
          { label: '31-60 days', value: age31 },
          { label: '61+ days', value: age61 },
        ],
      },
      invoices: store.invoices,
      payments: store.payments,
      expenses: store.expenses,
      glAccounts: store.glAccounts,
      journalEntries: store.journalEntries,
    });
  });

  app.post('/api/finance/invoices', (req: AuthenticatedRequest, res) => {
    if (!requireFeature('finance', res)) return;
    const inv = {
      ...req.body,
      id: nextId(store.invoices),
      invoiceNumber: `INV-${new Date(nowFn()).getUTCFullYear()}-${504 + store.invoices.length}`,
      status: req.body?.status === 'Paid' ? 'Pending' : (req.body?.status || 'Draft'),
    };
    store.invoices.unshift(inv);
    logAudit(req.authUser?.fullName || 'Finance', 'CREATE', 'Invoices', inv.invoiceNumber, `Issued invoice ${inv.invoiceNumber}`);
    res.json(inv);
  });
  app.put('/api/finance/invoices/:id', (req: AuthenticatedRequest, res) => {
    if (!requireFeature('finance', res)) return;
    const id = Number(req.params.id);
    const idx = store.invoices.findIndex((i) => i.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Invoice not found' });
    const existing = store.invoices[idx];
    if (existing.status === 'Paid' || existing.status === 'Credit Note') {
      return res.status(400).json({ error: `Invoice ${existing.invoiceNumber} is ${existing.status} and immutable. Issue a Credit Note or Reopen.` });
    }
    const nextStatus = req.body.status === 'Paid' || req.body.status === 'Credit Note' ? existing.status : (req.body.status ?? existing.status);
    store.invoices[idx] = { ...existing, ...req.body, id, status: nextStatus };
    logAudit(req.authUser?.fullName || 'Finance', 'UPDATE', 'Invoices', existing.invoiceNumber, `Updated invoice ${existing.invoiceNumber}`);
    res.json(store.invoices[idx]);
  });
  app.post('/api/finance/invoices/:id/pay', (req: AuthenticatedRequest, res) => {
    if (!requireFeature('finance', res)) return;
    const id = Number(req.params.id);
    const inv = store.invoices.find((i) => i.id === id);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    if (inv.status === 'Paid') return res.status(409).json({ error: `Invoice ${inv.invoiceNumber} is already paid.` });
    inv.status = 'Paid';
    inv.postedAt = new Date(nowFn()).toISOString().slice(0, 10);
    store.payments.unshift({
      id: nextId(store.payments),
      reference: `PAY-${8844 + store.payments.length}`,
      clientId: inv.clientId,
      amount: inv.amount,
      date: inv.postedAt,
      method: 'Bank Transfer',
      status: 'Completed',
    });
    logAudit(req.authUser?.fullName || 'Finance', 'POST', 'Invoices', inv.invoiceNumber, `Recorded payment for ${inv.invoiceNumber}`);
    res.json(inv);
  });
  app.post('/api/finance/invoices/:id/reopen', (req: AuthenticatedRequest, res) => {
    if (!requireFeature('finance', res)) return;
    if (!requirePermission(req, 'reversePosted', res, 'Permission to reopen posted invoices is required.')) return;
    const id = Number(req.params.id);
    const inv = store.invoices.find((i) => i.id === id);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    if (inv.status === 'Credit Note') {
      return res.status(400).json({ error: 'Credit Notes cannot be reopened.' });
    }
    inv.status = 'Pending';
    inv.postedAt = undefined;
    logAudit(req.authUser?.fullName || 'Finance', 'REOPEN', 'Invoices', inv.invoiceNumber, `Reopened ${inv.invoiceNumber} to Pending`);
    res.json(inv);
  });
  app.post('/api/finance/invoices/:id/credit-note', (req: AuthenticatedRequest, res) => {
    if (!requireFeature('finance', res)) return;
    if (!requirePermission(req, 'reversePosted', res, 'Permission to issue credit notes is required.')) return;
    const id = Number(req.params.id);
    const inv = store.invoices.find((i) => i.id === id);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    if (inv.status === 'Credit Note') {
      return res.status(400).json({ error: 'Cannot issue a Credit Note for a Credit Note.' });
    }
    const today = new Date(nowFn()).toISOString().slice(0, 10);
    const cn = {
      id: nextId(store.invoices),
      invoiceNumber: `CN-${new Date(nowFn()).getUTCFullYear()}-${504 + store.invoices.length}`,
      clientId: inv.clientId,
      amount: -Math.abs(inv.amount),
      issueDate: today,
      dueDate: today,
      status: 'Credit Note' as const,
      notes: `Credit Note reversing ${inv.invoiceNumber}`,
      lineItems: inv.lineItems ? inv.lineItems.map((li) => ({ ...li, unitPrice: -Math.abs(li.unitPrice) })) : undefined,
      creditNoteForId: inv.id,
      postedAt: today,
    };
    store.invoices.unshift(cn);
    logAudit(req.authUser?.fullName || 'Finance', 'CREDIT_NOTE', 'Invoices', cn.invoiceNumber, `Issued ${cn.invoiceNumber} against ${inv.invoiceNumber}`);
    res.json({ original: inv, creditNote: cn });
  });
  app.post('/api/finance/expenses', (req, res) => {
    if (!requireFeature('finance', res)) return;
    const exp = { ...req.body, id: nextId(store.expenses) };
    store.expenses.unshift(exp);
    res.json(exp);
  });
  app.post('/api/finance/journal-entries', (req: AuthenticatedRequest, res) => {
    if (!requireFeature('finance', res)) return;
    const { lines, date, description, debitAccount, creditAccount, amount } = req.body || {};
    if (Array.isArray(lines) && lines.length > 0) {
      let sumDebit = 0;
      let sumCredit = 0;
      for (const l of lines) {
        const d = Number(l.debit) || 0;
        const c = Number(l.credit) || 0;
        if (d < 0 || c < 0) {
          return res.status(400).json({ error: 'Journal entry debit and credit amounts must be non-negative.' });
        }
        sumDebit += d;
        sumCredit += c;
      }
      if (sumDebit <= 0 || sumCredit <= 0 || Math.abs(sumDebit - sumCredit) > 0.01) {
        return res.status(400).json({ error: 'Journal entry must have positive, balanced Debits and Credits.' });
      }
      const firstDebit = lines.find((l: any) => Number(l.debit) > 0);
      const firstCredit = lines.find((l: any) => Number(l.credit) > 0);
      const je = {
        id: nextId(store.journalEntries),
        date: date || new Date(nowFn()).toISOString().slice(0, 10),
        reference: `JE-${new Date(nowFn()).getUTCFullYear()}-${84 + store.journalEntries.length}`,
        description: description || 'Multi-line Journal Entry',
        debitAccount: firstDebit ? `${firstDebit.accountCode} ${firstDebit.accountName}` : 'Multiple Debit Accounts',
        creditAccount: firstCredit ? `${firstCredit.accountCode} ${firstCredit.accountName}` : 'Multiple Credit Accounts',
        amount: Math.round(sumDebit * 100) / 100,
        status: 'Posted' as const,
        lines,
      };
      store.journalEntries.unshift(je);
      logAudit(req.authUser?.fullName || 'Finance', 'POST', 'General Ledger', je.reference, `Posted balanced entry ${je.reference}`);
      return res.json(je);
    }

    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0 || !String(debitAccount || '').trim() || !String(creditAccount || '').trim()) {
      return res.status(400).json({ error: 'Journal entry requires a positive amount, a debit account, and a credit account.' });
    }
    const je = {
      id: nextId(store.journalEntries),
      date: date || new Date(nowFn()).toISOString().slice(0, 10),
      reference: `JE-${new Date(nowFn()).getUTCFullYear()}-${84 + store.journalEntries.length}`,
      description: description || 'Journal Entry',
      debitAccount: String(debitAccount).trim(),
      creditAccount: String(creditAccount).trim(),
      amount: Math.round(amt * 100) / 100,
      status: 'Posted' as const,
      lines: [
        { id: `d-${Date.now()}`, accountCode: '', accountName: String(debitAccount).trim(), debit: Math.round(amt * 100) / 100, credit: 0 },
        { id: `c-${Date.now()}`, accountCode: '', accountName: String(creditAccount).trim(), debit: 0, credit: Math.round(amt * 100) / 100 },
      ],
    };
    store.journalEntries.unshift(je);
    logAudit(req.authUser?.fullName || 'Finance', 'POST', 'General Ledger', je.reference, `Posted journal entry ${je.reference}`);
    res.json(je);
  });
  app.post('/api/finance/journal-entries/:id/reverse', (req: AuthenticatedRequest, res) => {
    if (!requireFeature('finance', res)) return;
    if (!requirePermission(req, 'reversePosted', res, 'Permission to reverse posted journal entries is required.')) return;
    const id = Number(req.params.id);
    const je = store.journalEntries.find((j) => j.id === id);
    if (!je) return res.status(404).json({ error: 'Journal entry not found' });
    if (je.status === 'Reversed') {
      return res.status(400).json({ error: `Journal entry ${je.reference} has already been reversed.` });
    }
    const revId = nextId(store.journalEntries);
    const reversal = {
      id: revId,
      date: new Date(nowFn()).toISOString().slice(0, 10),
      reference: `REV-${new Date(nowFn()).getUTCFullYear()}-${84 + store.journalEntries.length}`,
      description: `Reversal of ${je.reference}: ${je.description}`,
      debitAccount: je.creditAccount,
      creditAccount: je.debitAccount,
      amount: je.amount,
      status: 'Posted' as const,
      lines: je.lines
        ? je.lines.map((l) => ({ ...l, id: `rev-${l.id}`, debit: l.credit, credit: l.debit }))
        : undefined,
    };
    je.status = 'Reversed';
    je.reversedById = revId;
    store.journalEntries.unshift(reversal);
    logAudit(req.authUser?.fullName || 'Finance', 'REVERSE', 'General Ledger', je.reference, `Reversed ${je.reference} via ${reversal.reference}`);
    res.json({ original: je, reversal });
  });

  // Assets & SLA (feature-gated)
  app.get('/api/assets', (_req, res) => {
    if (!requireFeature('assets', res)) return;
    res.json(store.assets);
  });
  app.post('/api/assets', (req, res) => {
    if (!requireFeature('assets', res)) return;
    const a = { ...req.body, id: nextId(store.assets) };
    store.assets.unshift(a);
    res.json(a);
  });

  app.get('/api/slas', (_req, res) => {
    if (!requireFeature('slaTracking', res)) return;
    res.json(store.slas);
  });
  app.post('/api/slas', (req, res) => {
    if (!requireFeature('slaTracking', res)) return;
    const s = { ...req.body, id: nextId(store.slas), ticketNumber: `SLA-${905 + store.slas.length}` };
    store.slas.unshift(s);
    res.json(s);
  });
  app.put('/api/slas/:id', (req, res) => {
    if (!requireFeature('slaTracking', res)) return;
    const id = Number(req.params.id);
    const idx = store.slas.findIndex((s) => s.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    store.slas[idx] = { ...store.slas[idx], ...req.body, id };
    res.json(store.slas[idx]);
  });

  // Operations, Automation, Collaboration
  app.get('/api/operations', (_req, res) => {
    const licStatus = licenseClient.getStatus();
    const auditLogsAllowed = Boolean(licStatus.effectiveLimits.hasAuditLogs);
    res.json({
      workflows: store.workflows,
      approvals: store.approvals,
      scheduledTasks: store.scheduledTasks,
      complaints: store.complaints,
      auditLogs: auditLogsAllowed ? store.auditLogs : [],
      messages: store.messages,
      notifications: store.notifications,
      integrations: store.integrations,
    });
  });

  app.put('/api/workflows/:id/toggle', (req, res) => {
    const wf = store.workflows.find((w) => w.id === Number(req.params.id));
    if (!wf) return res.status(404).json({ error: 'Not found' });
    wf.isActive = !wf.isActive;
    res.json(wf);
  });
  app.post('/api/workflows/:id/run', (req, res) => {
    const wf = store.workflows.find((w) => w.id === Number(req.params.id));
    if (!wf) return res.status(404).json({ error: 'Not found' });
    wf.executions += 1;
    logAudit('Automation', 'EXECUTE', 'Workflow', wf.name, `Executed workflow ${wf.name}`);
    res.json(wf);
  });
  app.put('/api/approvals/:id', (req: AuthenticatedRequest, res) => {
    const ap = store.approvals.find((a) => a.id === Number(req.params.id));
    if (!ap) return res.status(404).json({ error: 'Not found' });
    ap.status = req.body.status;
    logAudit(req.authUser?.fullName || 'Manager', ap.status.toUpperCase(), 'Approval', ap.title, `Marked approval as ${ap.status}`);
    res.json(ap);
  });
  app.post('/api/complaints', (req, res) => {
    const c = { ...req.body, id: nextId(store.complaints), createdAt: new Date(nowFn()).toISOString().slice(0, 10) };
    store.complaints.unshift(c);
    res.json(c);
  });
  app.put('/api/complaints/:id', (req, res) => {
    const c = store.complaints.find((item) => item.id === Number(req.params.id));
    if (!c) return res.status(404).json({ error: 'Not found' });
    c.status = req.body.status || c.status;
    res.json(c);
  });
  app.post('/api/messages', (req, res) => {
    const m = {
      ...req.body,
      id: nextId(store.messages),
      timestamp: new Date(nowFn()).toISOString().slice(0, 16).replace('T', ' '),
      read: true,
    };
    store.messages.unshift(m);
    res.json(m);
  });
  app.put('/api/notifications/:id/read', (req, res) => {
    const n = store.notifications.find((item) => item.id === Number(req.params.id));
    if (n) n.read = true;
    res.json({ ok: true });
  });
  app.put('/api/integrations/:id/toggle', (req, res) => {
    const item = store.integrations.find((i) => i.id === Number(req.params.id));
    if (!item) return res.status(404).json({ error: 'Not found' });
    item.connected = !item.connected;
    res.json(item);
  });

  const handle: PlanningBordAppHandle = {
    app,
    db,
    getStore: () => store,
    setStore: (next: AppStoreState) => {
      store = next;
    },
    licenseClient,
    flushNow: () => db.flushNow(store),
    createPreUpdateBackup: async () => {
      if (!db.isOpen()) return null;
      const info = await db.createBackup('pre-update', store);
      return info.filename;
    },
    close: () => {
      try {
        db.flushNow(store);
      } catch {
        // ignore flush errors during shutdown
      }
      for (const client of activityClients) {
        try {
          client.end();
        } catch {
          // ignore
        }
      }
      activityClients.clear();
      db.close();
    },
    getRegisteredMutatingRoutes: () => collectMutatingRoutes(app),
    getNetworkConfig: () => networkConfig,
  };

  return handle;
}
