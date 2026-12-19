import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createSeededStore, getLicenseLimits, savePersistedLicenseConfig, type AppStoreState } from './server/store.js';
import { CompanyLicenseClient, validateLicenseKeyFormat } from './server/licenseClient.js';
import type { AppUpdateStatus, BusinessType, LicenseServerConfig, LicenseStatusResponse, LicenseTier, ReleaseInfo } from './server/types.js';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

let store: AppStoreState = createSeededStore();
const activityClients = new Set<express.Response>();

function readPackageMeta(): { version: string; repo: string } {
  try {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    const raw = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
    const version = String(raw.version || '1.0.0');
    const url = String(raw.repository?.url || '');
    const match = url.match(/github\.com[/:]([^/]+\/[^/.]+)(?:\.git)?/i);
    return { version, repo: match ? match[1] : 'modulifyr-lab/The-Planning-Bord' };
  } catch {
    return { version: '1.0.0', repo: 'modulifyr-lab/The-Planning-Bord' };
  }
}

const PKG_META = readPackageMeta();
if (PKG_META.repo) {
  store.updaterConfig.repo = PKG_META.repo;
}

const licenseClient = new CompanyLicenseClient(
  () => store.licenseConfig,
  () => ({
    licenseTier: store.licenseTier,
    licenseKey: store.licenseKey,
    appVersion: PKG_META.version,
    getBaseLimits: getLicenseLimits,
  })
);

function publicLicenseConfig(cfg: LicenseServerConfig): LicenseServerConfig {
  return {
    serverUrl: cfg.serverUrl,
    productSlug: cfg.productSlug,
    ed25519PublicKeyBase64: cfg.ed25519PublicKeyBase64,
    hasClientApiKey: Boolean(cfg.clientApiKey && cfg.clientApiKey.trim()),
    autoValidateOnStartup: cfg.autoValidateOnStartup,
    heartbeatIntervalMinutes: cfg.heartbeatIntervalMinutes,
  };
}

function syncLicenseStatusToStore(status: LicenseStatusResponse) {
  if (status.valid && status.signatureVerified && status.licenseKey) {
    store.licenseKey = status.licenseKey;
    store.licenseTier = status.tier;
  }
}

function nextId(items: { id: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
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

function logAudit(userName: string, action: string, category: string, entity: string, details: string) {
  const entry = {
    id: nextId(store.auditLogs),
    userName,
    action,
    category,
    entity,
    details,
    createdAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
  };
  store.auditLogs.unshift(entry);
  broadcastActivity(entry);
  return entry;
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

async function fetchGitHubUpdates(): Promise<AppUpdateStatus> {
  const repo = (store.updaterConfig.repo || PKG_META.repo).trim();
  const currentVersion = PKG_META.version;
  const checkedAt = new Date().toISOString();
  const base: Omit<AppUpdateStatus, 'status' | 'updateAvailable' | 'latestRelease' | 'recentReleases'> = {
    currentVersion,
    repo,
    autoCheck: store.updaterConfig.autoCheck,
    channel: store.updaterConfig.channel,
    checkedAt,
  };

  if (!/^[^/]+\/[^/]+$/.test(repo)) {
    return {
      ...base,
      status: 'error',
      updateAvailable: false,
      latestRelease: null,
      recentReleases: [],
      message: 'Invalid GitHub repository format. Expected owner/repository.',
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=8`, {
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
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
        message: `Repository ${repo} has no published GitHub releases yet. Push to main to trigger the Auto Release (.exe) workflow.`,
      };
    }

    if (!res.ok) {
      return {
        ...base,
        status: 'error',
        updateAvailable: false,
        latestRelease: null,
        recentReleases: [],
        message: `GitHub Releases check returned HTTP ${res.status}.`,
      };
    }

    const rawList = (await res.json()) as any[];
    const mapped: ReleaseInfo[] = (Array.isArray(rawList) ? rawList : [])
      .filter((r) => !r.draft)
      .filter((r) => store.updaterConfig.channel === 'prerelease' || !r.prerelease)
      .map((r) => {
        const assets: any[] = Array.isArray(r.assets) ? r.assets : [];
        const exeAssets = assets.filter((a) => String(a.name || '').toLowerCase().endsWith('.exe'));
        const installer =
          exeAssets.find((a) => !String(a.name).toLowerCase().includes('portable')) || exeAssets[0] || null;
        const portable =
          exeAssets.find((a) => String(a.name).toLowerCase().includes('portable')) || null;

        return {
          version: String(r.tag_name || r.name || '0.0.0').replace(/^v/i, ''),
          tagName: String(r.tag_name || ''),
          name: String(r.name || r.tag_name || 'Release'),
          publishedAt: String(r.published_at || r.created_at || ''),
          htmlUrl: String(r.html_url || ''),
          notes: String(r.body || ''),
          prerelease: Boolean(r.prerelease),
          exeAsset: installer
            ? {
                name: String(installer.name),
                downloadUrl: String(installer.browser_download_url),
                size: Number(installer.size || 0),
              }
            : null,
          portableAsset: portable
            ? {
                name: String(portable.name),
                downloadUrl: String(portable.browser_download_url),
                size: Number(portable.size || 0),
              }
            : null,
        };
      });

    if (mapped.length === 0) {
      return {
        ...base,
        status: 'no-releases',
        updateAvailable: false,
        latestRelease: null,
        recentReleases: [],
        message: `No published releases found on ${repo}. Push to main to build and publish the first .exe release.`,
      };
    }

    const latestRelease = mapped[0];
    const updateAvailable = compareSemver(latestRelease.version, currentVersion) > 0;

    return {
      ...base,
      status: updateAvailable ? 'update-available' : 'up-to-date',
      updateAvailable,
      latestRelease,
      recentReleases: mapped.slice(0, 5),
      message: updateAvailable
        ? `Version ${latestRelease.version} is available for download.`
        : `You are running the latest version (v${currentVersion}).`,
    };
  } catch (err: any) {
    return {
      ...base,
      status: 'error',
      updateAvailable: false,
      latestRelease: null,
      recentReleases: [],
      message: err?.name === 'AbortError' ? 'Update check timed out.' : 'Unable to reach GitHub Releases API.',
    };
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: 'memory' });
  });

  // Bootstrap / System State
  app.get('/api/bootstrap', (_req, res) => {
    const licenseStatus = licenseClient.getStatus();
    syncLicenseStatusToStore(licenseStatus);
    const limits = licenseStatus.effectiveLimits || getLicenseLimits(store.licenseTier);
    res.json({
      setupComplete: store.setupComplete,
      companyName: store.companyName,
      businessType: store.businessType,
      licenseTier: store.licenseTier,
      licenseKey: store.licenseKey,
      licenseLimits: limits,
      licenseConfig: publicLicenseConfig(store.licenseConfig),
      licenseStatus,
      globalOrderEmail: store.globalOrderEmail,
      smtpConfig: store.smtpConfig,
      featureToggles: store.featureToggles,
      hiddenDashboardWidgets: store.hiddenDashboardWidgets,
      dashboardKpiConfig: store.dashboardKpiConfig,
      updaterConfig: store.updaterConfig,
      companyProfile: store.companyProfile,
      fiscalConfig: store.fiscalConfig,
      rolePermissions: store.rolePermissions,
      appVersion: PKG_META.version,
      defaultUser: store.users[0]
        ? {
            id: store.users[0].id,
            username: store.users[0].username,
            email: store.users[0].email,
            fullName: store.users[0].fullName,
            role: store.users[0].role,
            isActive: store.users[0].isActive,
            lastLogin: store.users[0].lastLogin,
          }
        : null,
    });
  });

  // Auth
  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body || {};
    const found = store.users.find(
      (u) => u.username.toLowerCase() === String(username || '').trim().toLowerCase() && u.password === password
    );
    if (!found) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    found.lastLogin = new Date().toISOString();
    logAudit(found.fullName, 'LOGIN', 'Auth', found.username, 'User signed in');
    return res.json({
      user: {
        id: found.id,
        username: found.username,
        email: found.email,
        fullName: found.fullName,
        role: found.role,
        isActive: found.isActive,
        lastLogin: found.lastLogin,
      },
      token: `tpb-session-${found.id}-${Date.now()}`,
    });
  });

  app.post('/api/auth/check-username', (req, res) => {
    const { username } = req.body || {};
    const exists = store.users.some((u) => u.username.toLowerCase() === String(username || '').trim().toLowerCase());
    res.json({ exists });
  });

  app.post('/api/setup/complete', async (req, res) => {
    const { companyName, adminName, adminEmail, adminPassword, adminUsername, businessType, licenseTier, licenseKey } = req.body || {};
    if (!adminUsername || !adminPassword) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }
    store.companyName = companyName || 'My Workspace';
    store.businessType = (businessType as BusinessType) || 'both';
    store.licenseTier = (licenseTier as LicenseTier) || 'enterprise';

    const trimmedKey = String(licenseKey || '').trim();
    let activationWarning: string | undefined;
    if (trimmedKey && licenseClient.isConfigured() && validateLicenseKeyFormat(trimmedKey).valid) {
      try {
        const status = await licenseClient.activate(trimmedKey);
        syncLicenseStatusToStore(status);
      } catch (err: any) {
        activationWarning = err?.message || 'License activation could not complete online.';
        store.licenseKey = trimmedKey;
      }
    } else {
      store.licenseKey = trimmedKey || (store.licenseTier === 'single' ? '' : `TPB-${store.licenseTier.toUpperCase()}-ACTIVE`);
    }

    store.setupComplete = true;

    const existing = store.users.find((u) => u.username === adminUsername);
    const user = existing || {
      id: nextId(store.users),
      username: adminUsername,
      password: adminPassword,
      email: adminEmail || 'admin@workspace.local',
      fullName: adminName || adminUsername,
      role: 'CEO',
      isActive: true,
      lastLogin: new Date().toISOString(),
    };
    if (!existing) store.users.unshift(user);
    logAudit(user.fullName, 'SETUP', 'System', store.companyName, `Completed workspace setup (${store.businessType}, ${store.licenseTier})`);
    res.json({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        isActive: user.isActive,
        lastLogin: user.lastLogin,
      },
      activationWarning,
    });
  });

  app.post('/api/system/reset', (_req, res) => {
    store = createSeededStore();
    res.json({ ok: true });
  });

  app.put('/api/system/settings', (req, res) => {
    const {
      companyName,
      businessType,
      licenseTier,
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
    if (companyName !== undefined) store.companyName = companyName;
    if (businessType !== undefined) store.businessType = businessType;
    if (licenseTier !== undefined) store.licenseTier = licenseTier;
    if (globalOrderEmail !== undefined) store.globalOrderEmail = globalOrderEmail;
    if (smtpConfig !== undefined) store.smtpConfig = smtpConfig;
    if (featureToggles !== undefined) store.featureToggles = featureToggles;
    if (hiddenDashboardWidgets !== undefined) store.hiddenDashboardWidgets = hiddenDashboardWidgets;
    if (dashboardKpiConfig !== undefined) store.dashboardKpiConfig = dashboardKpiConfig;
    if (updaterConfig !== undefined) store.updaterConfig = { ...store.updaterConfig, ...updaterConfig };
    if (companyProfile !== undefined) store.companyProfile = { ...store.companyProfile, ...companyProfile };
    if (fiscalConfig !== undefined) store.fiscalConfig = { ...store.fiscalConfig, ...fiscalConfig };
    if (rolePermissions !== undefined) store.rolePermissions = rolePermissions;
    logAudit('System', 'UPDATE', 'Settings', 'Configuration', 'Updated workspace settings');
    res.json({
      ok: true,
      licenseLimits: getLicenseLimits(store.licenseTier),
      companyProfile: store.companyProfile,
      fiscalConfig: store.fiscalConfig,
      rolePermissions: store.rolePermissions,
    });
  });

  // Auto-Updater (GitHub Releases)
  app.get('/api/system/updates', async (_req, res) => {
    const status = await fetchGitHubUpdates();
    res.json(status);
  });

  app.post('/api/system/updates/check', async (_req, res) => {
    const status = await fetchGitHubUpdates();
    if (status.updateAvailable && status.latestRelease) {
      logAudit('Updater', 'RELEASE', 'System', status.latestRelease.tagName, `New release v${status.latestRelease.version} detected`);
    }
    res.json(status);
  });

  // License Server Client (Ed25519 Signed Offline-First SDK)
  app.get('/api/license/status', (_req, res) => {
    const status = licenseClient.getStatus();
    syncLicenseStatusToStore(status);
    res.json({
      status,
      config: publicLicenseConfig(store.licenseConfig),
    });
  });

  app.put('/api/license/config', (req, res) => {
    const {
      serverUrl,
      productSlug,
      ed25519PublicKeyBase64,
      clientApiKey,
      clearClientApiKey,
      autoValidateOnStartup,
      heartbeatIntervalMinutes,
    } = req.body || {};

    if (serverUrl !== undefined) {
      const cleaned = String(serverUrl || '').trim();
      if (cleaned && !/^https?:\/\//i.test(cleaned)) {
        return res.status(400).json({ error: 'License Server URL must start with http:// or https://' });
      }
      store.licenseConfig.serverUrl = cleaned.replace(/\/+$/, '');
    }
    if (productSlug !== undefined) {
      store.licenseConfig.productSlug = String(productSlug || 'planning-bord').trim() || 'planning-bord';
    }
    if (ed25519PublicKeyBase64 !== undefined) {
      store.licenseConfig.ed25519PublicKeyBase64 = String(ed25519PublicKeyBase64 || '').trim();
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

    savePersistedLicenseConfig(store.licenseConfig);
    logAudit('System', 'UPDATE', 'License', store.licenseConfig.productSlug, 'Updated License Server configuration');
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

  // Enforce license gate on business API routes when configured and required on startup
  app.use('/api', (req, res, next) => {
    const p = req.path || '';
    if (
      p === '/health' ||
      p === '/bootstrap' ||
      p === '/auth/login' ||
      p.startsWith('/license') ||
      p.startsWith('/system/updates') ||
      p.startsWith('/activity/stream')
    ) {
      return next();
    }
    if (store.licenseConfig.autoValidateOnStartup && licenseClient.isConfigured()) {
      const status = licenseClient.getStatus();
      if (!status.valid) {
        return res.status(402).json({
          error: status.message || 'An active license is required to use this workspace.',
          code: 'LICENSE_REQUIRED',
          mode: status.mode,
        });
      }
    }
    return next();
  });

  // Real-time Activity Feed & SSE Stream
  app.get('/api/activity', (req, res) => {
    const category = String(req.query.category || '').trim().toLowerCase();
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const filtered = category && category !== 'all'
      ? store.auditLogs.filter((l) => l.category.toLowerCase() === category)
      : store.auditLogs;
    res.json(filtered.slice(0, limit));
  });

  app.post('/api/activity', (req, res) => {
    const { userName, action, category, entity, details } = req.body || {};
    if (!details || !String(details).trim()) {
      return res.status(400).json({ error: 'Activity details are required.' });
    }
    const entry = logAudit(
      String(userName || 'Team Member'),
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

  // Dashboard stats
  app.get('/api/dashboard', (_req, res) => {
    const lowStockProducts = store.products.filter((p) => p.currentQuantity <= p.minimumQuantity);
    const totalInventoryUnits = store.products.reduce((sum, p) => sum + p.currentQuantity, 0);
    const inventoryValue = store.products.reduce((sum, p) => sum + p.currentQuantity * p.unitPrice, 0);
    const activeProjectsList = store.projects.filter((p) => p.status !== 'Completed');
    const inProgressProjects = store.projects.filter((p) => p.status === 'In Progress').length;
    const totalSalesRevenue = store.sales.reduce((sum, s) => sum + s.totalPrice, 0);
    const invoiceRevenue = store.invoices.filter((i) => i.status === 'Paid').reduce((sum, i) => sum + i.amount, 0);
    const totalRevenue = totalSalesRevenue + invoiceRevenue + 245000;
    const totalExpenses = store.expenses.reduce((sum, e) => sum + e.amount, 0) + 110000;
    const netProfit = totalRevenue - totalExpenses;
    const outstandingInvoices = store.invoices.filter((i) => i.status !== 'Paid').reduce((sum, i) => sum + i.amount, 0);
    const outstandingInvoicesCount = store.invoices.filter((i) => i.status !== 'Paid').length;
    const pipelineValue = store.crmDeals.filter((d) => d.stage !== 'won' && d.stage !== 'lost').reduce((sum, d) => sum + d.amount, 0);
    const billableHours = store.timeEntries.filter((t) => t.billable).reduce((sum, t) => sum + t.hours, 0) + 142.5;
    const totalHours = store.timeEntries.reduce((sum, t) => sum + t.hours, 0) + 175.0;
    const expiringContracts = store.contracts.filter((c) => c.status === 'Expiring Soon').length;

    const decLiveRevenue = Math.round(totalSalesRevenue + invoiceRevenue);
    const decLiveExpenses = Math.round(store.expenses.reduce((sum, e) => sum + e.amount, 0));
    const baseMonthly = [
      { month: 'Jan', revenue: 32400, expenses: 21800 },
      { month: 'Feb', revenue: 35800, expenses: 22400 },
      { month: 'Mar', revenue: 39200, expenses: 24100 },
      { month: 'Apr', revenue: 41600, expenses: 25300 },
      { month: 'May', revenue: 44900, expenses: 26700 },
      { month: 'Jun', revenue: 46500, expenses: 27900 },
      { month: 'Jul', revenue: 48200, expenses: 28600 },
      { month: 'Aug', revenue: 53900, expenses: 30400 },
      { month: 'Sep', revenue: 61400, expenses: 33200 },
      { month: 'Oct', revenue: 58700, expenses: 31900 },
      { month: 'Nov', revenue: 74200, expenses: 38500 },
      { month: 'Dec', revenue: Math.max(89600, Math.round(decLiveRevenue * 0.65)), expenses: Math.max(41200, decLiveExpenses) },
    ];
    const monthlyFinancials = baseMonthly.map((m) => ({
      ...m,
      netProfit: m.revenue - m.expenses,
    }));

    res.json({
      stats: {
        totalProducts: store.products.length,
        totalInventoryUnits,
        inventoryValue,
        lowStockItems: lowStockProducts.length,
        activeProjects: activeProjectsList.length,
        inProgressProjects,
        totalProjects: store.projects.length,
        totalEmployees: store.employees.filter((e) => e.status === 'active').length,
        totalRevenue,
        netProfit,
        totalSales: store.sales.length + store.salesOrders.length,
        inventoryTurnover: 4.6,
        turnoverTrend: 0.084,
        totalServices: store.services.length,
        totalClients: store.clients.length,
        billableHours,
        billableUtilization: totalHours > 0 ? billableHours / totalHours : 0.81,
        averageProjectMargin: 0.342,
        resourceAvailabilityRate: 0.78,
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
  app.get('/api/products', (_req, res) => res.json(store.products));
  app.post('/api/products', (req, res) => {
    const p = { ...req.body, id: nextId(store.products), isActive: true };
    store.products.unshift(p);
    logAudit('CEO', 'CREATE', 'Inventory', p.sku || p.name, `Added product ${p.name}`);
    res.json(p);
  });
  app.put('/api/products/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = store.products.findIndex((p) => p.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Product not found' });
    store.products[idx] = { ...store.products[idx], ...req.body, id };
    logAudit('CEO', 'UPDATE', 'Inventory', store.products[idx].sku, `Updated product ${store.products[idx].name}`);
    res.json(store.products[idx]);
  });
  app.delete('/api/products/:id', (req, res) => {
    const id = Number(req.params.id);
    const removed = store.products.find((p) => p.id === id);
    store.products = store.products.filter((p) => p.id !== id);
    if (removed) {
      logAudit('CEO', 'DELETE', 'Inventory', removed.sku, `Removed SKU ${removed.name}`);
    }
    res.json({ ok: true, removed });
  });

  app.post('/api/products/restore', (req, res) => {
    const item = req.body;
    if (!item || !item.name) return res.status(400).json({ error: 'Invalid product payload' });
    const existing = store.products.find((p) => p.id === item.id);
    if (existing) return res.json(existing);
    const restored = { ...item, id: Number(item.id) || nextId(store.products), isActive: true };
    store.products.unshift(restored);
    logAudit('CEO', 'RESTORE', 'Inventory', restored.sku, `Restored SKU ${restored.name}`);
    res.json(restored);
  });

  app.post('/api/products/:id/adjust', (req, res) => {
    const id = Number(req.params.id);
    const prod = store.products.find((p) => p.id === id);
    if (!prod) return res.status(404).json({ error: 'Product not found' });
    const previousQuantity = prod.currentQuantity;
    const hasExact = req.body?.exactQuantity !== undefined && req.body?.exactQuantity !== null;
    const nextQty = hasExact
      ? Number(req.body.exactQuantity)
      : previousQuantity + Number(req.body?.delta || 0);
    if (!Number.isFinite(nextQty) || nextQty < 0) {
      return res.status(400).json({ error: 'Adjusted stock quantity cannot be negative.' });
    }
    prod.currentQuantity = Math.round(nextQty);
    const delta = prod.currentQuantity - previousQuantity;
    const reason = String(req.body?.reason || 'Quick scan stock adjustment');
    logAudit('Warehouse', 'ADJUST', 'Inventory', prod.sku, `${reason} (${delta >= 0 ? `+${delta}` : delta} → ${prod.currentQuantity})`);
    res.json({ product: prod, previousQuantity, delta });
  });

  app.post('/api/products/:id/sell', (req, res) => {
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
      saleDate: new Date().toISOString().slice(0, 10),
      notes,
    };
    store.sales.unshift(sale);
    logAudit('CEO', 'SELL', 'Inventory', prod.sku, `Sold ${qty} x ${prod.name}`);
    res.json({ product: prod, sale });
  });

  app.get('/api/velocity', (_req, res) => {
    const report = store.products.slice(0, 15).map((p, idx) => {
      const salesQty = store.sales.filter((s) => s.productId === p.id).reduce((sum, s) => sum + s.quantity, 0);
      const sold30d = salesQty + ((idx * 7 + 12) % 45);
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

  // Tools
  app.get('/api/tools', (_req, res) => res.json(store.tools));
  app.post('/api/tools', (req, res) => {
    const item = { ...req.body, id: nextId(store.tools) };
    store.tools.unshift(item);
    res.json(item);
  });
  app.put('/api/tools/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = store.tools.findIndex((t) => t.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Tool not found' });
    store.tools[idx] = { ...store.tools[idx], ...req.body, id };
    res.json(store.tools[idx]);
  });

  // Clients
  app.get('/api/clients', (_req, res) => res.json(store.clients));
  app.post('/api/clients', (req, res) => {
    const c = {
      ...req.body,
      id: nextId(store.clients),
      clientCode: req.body.clientCode || `CL-${String(store.clients.length + 1).padStart(4, '0')}`,
      status: req.body.status || 'active',
    };
    store.clients.unshift(c);
    logAudit('CEO', 'CREATE', 'Clients', c.clientCode, `Added client ${c.companyName}`);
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

  // Employees, Invites, Leave, Attendance
  app.get('/api/employees', (_req, res) => res.json(store.employees));
  app.post('/api/employees', (req, res) => {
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
    const id = Number(req.params.id);
    const idx = store.employees.findIndex((e) => e.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Employee not found' });
    const updated = { ...store.employees[idx], ...req.body, id };
    updated.fullName = `${updated.firstName} ${updated.lastName}`.trim();
    store.employees[idx] = updated;
    res.json(updated);
  });
  app.delete('/api/employees/:id', (req, res) => {
    const id = Number(req.params.id);
    store.employees = store.employees.filter((e) => e.id !== id);
    res.json({ ok: true });
  });

  app.get('/api/invites', (_req, res) => res.json(store.invites));
  app.post('/api/invites', (req, res) => {
    const inv = {
      id: nextId(store.invites),
      token: `INV-APX-${Math.floor(10000 + Math.random() * 90000)}`,
      name: req.body.name || 'Team Member',
      email: req.body.email || '',
      role: req.body.role || 'Employee',
      isUsed: false,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    store.invites.unshift(inv);
    res.json(inv);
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
  app.post('/api/attendance/clock-in', (req, res) => {
    const now = new Date();
    const time = now.toTimeString().slice(0, 5);
    const rec = {
      id: nextId(store.attendance),
      employeeId: Number(req.body.employeeId || 1),
      employeeName: String(req.body.employeeName || 'Rajan Mainali'),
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
    const q = { ...req.body, id: nextId(store.quotes), quoteNumber: `QT-2026-${String(43 + store.quotes.length).padStart(3, '0')}` };
    store.quotes.unshift(q);
    res.json(q);
  });
  app.put('/api/quotes/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = store.quotes.findIndex((item) => item.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Quote not found' });
    const existing = store.quotes[idx];
    if (existing.status === 'Converted' || existing.status === 'Accepted') {
      return res.status(400).json({ error: `Quote ${existing.quoteNumber} is locked (${existing.status}). Reopen to edit.` });
    }
    store.quotes[idx] = { ...existing, ...req.body, id };
    logAudit('Sales', 'UPDATE', 'Quotes', existing.quoteNumber, `Updated quote ${existing.quoteNumber}`);
    res.json(store.quotes[idx]);
  });
  app.post('/api/quotes/:id/reopen', (req, res) => {
    const id = Number(req.params.id);
    const q = store.quotes.find((item) => item.id === id);
    if (!q) return res.status(404).json({ error: 'Quote not found' });
    q.status = 'Draft';
    logAudit('Sales', 'REOPEN', 'Quotes', q.quoteNumber, `Reopened quote ${q.quoteNumber} to Draft`);
    res.json(q);
  });
  app.post('/api/quotes/:id/convert', (req, res) => {
    const id = Number(req.params.id);
    const q = store.quotes.find((item) => item.id === id);
    if (!q) return res.status(404).json({ error: 'Quote not found' });
    q.status = 'Converted';
    const so = {
      id: nextId(store.salesOrders),
      soNumber: `SO-2026-${204 + store.salesOrders.length}`,
      clientId: q.clientId,
      projectId: null,
      status: 'Confirmed' as const,
      orderDate: new Date().toISOString().slice(0, 10),
      totalAmount: q.amount,
      notes: `Converted from ${q.quoteNumber}: ${q.title}`,
      lineItems: q.lineItems ? q.lineItems.map((li) => ({ ...li })) : undefined,
      sourceQuoteId: q.id,
    };
    q.convertedSalesOrderId = so.id;
    store.salesOrders.unshift(so);
    logAudit('Sales', 'CONVERT', 'Quotes', q.quoteNumber, `Converted ${q.quoteNumber} to ${so.soNumber}`);
    res.json({ quote: q, salesOrder: so });
  });

  app.get('/api/contracts', (_req, res) => res.json(store.contracts));
  app.post('/api/contracts', (req, res) => {
    const c = { ...req.body, id: nextId(store.contracts), contractNumber: `CTR-2026-${String(store.contracts.length + 1).padStart(2, '0')}` };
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
  app.post('/api/projects', (req, res) => {
    const p = { ...req.body, id: nextId(store.projects), assignedEmployeeIds: req.body.assignedEmployeeIds || [] };
    store.projects.unshift(p);
    logAudit('Project Lead', 'CREATE', 'Projects', p.name, `Created project ${p.name}`);
    res.json(p);
  });
  app.put('/api/projects/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = store.projects.findIndex((p) => p.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    store.projects[idx] = { ...store.projects[idx], ...req.body, id };
    logAudit('Project Lead', 'UPDATE', 'Projects', store.projects[idx].name, `Updated project ${store.projects[idx].name}`);
    res.json(store.projects[idx]);
  });
  app.delete('/api/projects/:id', (req, res) => {
    const id = Number(req.params.id);
    store.projects = store.projects.filter((p) => p.id !== id);
    res.json({ ok: true });
  });
  app.post('/api/projects/:id/phases', (req, res) => {
    const phase = { ...req.body, id: nextId(store.projectPhases), projectId: Number(req.params.id) };
    store.projectPhases.push(phase);
    logAudit('Project Lead', 'CREATE', 'Projects', phase.name, `Added schedule phase ${phase.name}`);
    res.json(phase);
  });
  app.post('/api/projects/:id/milestones', (req, res) => {
    const ms = { ...req.body, id: nextId(store.projectMilestones), projectId: Number(req.params.id) };
    store.projectMilestones.push(ms);
    logAudit('Project Lead', 'CREATE', 'Projects', ms.title, `Added milestone ${ms.title}`);
    res.json(ms);
  });
  app.put('/api/projects/:id/milestones/:mid', (req, res) => {
    const mid = Number(req.params.mid);
    const idx = store.projectMilestones.findIndex((m) => m.id === mid);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    store.projectMilestones[idx] = { ...store.projectMilestones[idx], ...req.body, id: mid };
    logAudit('Project Lead', 'UPDATE', 'Projects', store.projectMilestones[idx].title, `Milestone marked ${store.projectMilestones[idx].completed ? 'Completed' : 'Pending'}`);
    res.json(store.projectMilestones[idx]);
  });

  app.get('/api/tasks', (_req, res) => res.json(store.tasks));
  app.post('/api/tasks', (req, res) => {
    const t = { ...req.body, id: nextId(store.tasks) };
    store.tasks.unshift(t);
    logAudit('Team', 'CREATE', 'Projects', t.title, `Scheduled task ${t.title}`);
    res.json(t);
  });
  app.put('/api/tasks/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = store.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    store.tasks[idx] = { ...store.tasks[idx], ...req.body, id };
    logAudit('Team', 'UPDATE', 'Projects', store.tasks[idx].title, `Updated schedule/status for ${store.tasks[idx].title}`);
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

  // CRM Deals
  app.get('/api/crm/deals', (_req, res) => res.json(store.crmDeals));
  app.post('/api/crm/deals', (req, res) => {
    const deal = { ...req.body, id: nextId(store.crmDeals), createdAt: new Date().toISOString().slice(0, 10) };
    store.crmDeals.unshift(deal);
    res.json(deal);
  });
  app.put('/api/crm/deals/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = store.crmDeals.findIndex((d) => d.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    store.crmDeals[idx] = { ...store.crmDeals[idx], ...req.body, id };
    res.json(store.crmDeals[idx]);
  });
  app.delete('/api/crm/deals/:id', (req, res) => {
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
      monthlyPerformance: req.body.monthlyPerformance || [
        { month: 'Jul', onTime: Math.max(60, onTime - 3), quality: Math.max(70, quality - 2) },
        { month: 'Aug', onTime: Math.max(60, onTime - 2), quality: Math.max(70, quality - 1) },
        { month: 'Sep', onTime: Math.max(60, onTime - 1), quality },
        { month: 'Oct', onTime, quality: Math.max(70, quality - 1) },
        { month: 'Nov', onTime: Math.min(100, onTime + 1), quality },
        { month: 'Dec', onTime, quality },
      ],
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
      poNumber: `PO-2026-${103 + store.purchaseOrders.length}`,
      orderDate: new Date().toISOString().slice(0, 10),
    };
    store.purchaseOrders.unshift(po);
    res.json(po);
  });
  app.put('/api/purchase-orders/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = store.purchaseOrders.findIndex((p) => p.id === id);
    if (idx === -1) return res.status(404).json({ error: 'PO not found' });
    const existing = store.purchaseOrders[idx];
    if (existing.status === 'Received') {
      return res.status(400).json({ error: `Purchase Order ${existing.poNumber} is Received and locked. Reopen to adjust.` });
    }
    store.purchaseOrders[idx] = { ...existing, ...req.body, id };
    logAudit('Procurement', 'UPDATE', 'Procurement', existing.poNumber, `Updated ${existing.poNumber}`);
    res.json(store.purchaseOrders[idx]);
  });
  app.post('/api/purchase-orders/:id/reopen', (req, res) => {
    const id = Number(req.params.id);
    const po = store.purchaseOrders.find((p) => p.id === id);
    if (!po) return res.status(404).json({ error: 'PO not found' });
    po.status = 'Draft';
    po.postedAt = undefined;
    logAudit('Procurement', 'REOPEN', 'Procurement', po.poNumber, `Reopened ${po.poNumber} to Draft`);
    res.json(po);
  });
  app.post('/api/purchase-orders/:id/receive', (req, res) => {
    const id = Number(req.params.id);
    const po = store.purchaseOrders.find((p) => p.id === id);
    if (!po) return res.status(404).json({ error: 'PO not found' });
    if (po.status !== 'Received') {
      po.status = 'Received';
      po.postedAt = new Date().toISOString().slice(0, 10);
      if (po.lineItems && po.lineItems.length > 0) {
        po.lineItems.forEach((li) => {
          if (li.productId) {
            const p = store.products.find((pr) => pr.id === li.productId);
            if (p) p.currentQuantity += li.quantity;
          }
        });
      } else {
        const prod = store.products.find((pr) => pr.id === po.productId);
        if (prod) prod.currentQuantity += po.quantity;
      }
      logAudit('CEO', 'RECEIVE', 'Procurement', po.poNumber, `Received ${po.quantity} units into inventory`);
    }
    res.json(po);
  });

  app.get('/api/sales-orders', (_req, res) => res.json(store.salesOrders));
  app.post('/api/sales-orders', (req, res) => {
    const so = {
      ...req.body,
      id: nextId(store.salesOrders),
      soNumber: `SO-2026-${204 + store.salesOrders.length}`,
      orderDate: new Date().toISOString().slice(0, 10),
    };
    store.salesOrders.unshift(so);
    res.json(so);
  });
  app.put('/api/sales-orders/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = store.salesOrders.findIndex((s) => s.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    const existing = store.salesOrders[idx];
    if (existing.status === 'Invoiced') {
      return res.status(400).json({ error: `Sales Order ${existing.soNumber} is Invoiced and locked. Reopen to modify.` });
    }
    const nextStatus = req.body.status ?? existing.status;
    store.salesOrders[idx] = {
      ...existing,
      ...req.body,
      id,
      postedAt: nextStatus === 'Invoiced' ? new Date().toISOString().slice(0, 10) : existing.postedAt,
    };
    logAudit('Sales', 'UPDATE', 'Sales Orders', existing.soNumber, `Updated ${existing.soNumber}`);
    res.json(store.salesOrders[idx]);
  });
  app.post('/api/sales-orders/:id/reopen', (req, res) => {
    const id = Number(req.params.id);
    const so = store.salesOrders.find((s) => s.id === id);
    if (!so) return res.status(404).json({ error: 'Sales order not found' });
    so.status = 'Confirmed';
    so.postedAt = undefined;
    logAudit('Sales', 'REOPEN', 'Sales Orders', so.soNumber, `Reopened ${so.soNumber} to Confirmed`);
    res.json(so);
  });
  app.post('/api/sales-orders/:id/create-invoice', (req, res) => {
    const id = Number(req.params.id);
    const so = store.salesOrders.find((s) => s.id === id);
    if (!so) return res.status(404).json({ error: 'Sales order not found' });
    const today = new Date().toISOString().slice(0, 10);
    const due = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const inv = {
      id: nextId(store.invoices),
      invoiceNumber: `INV-2026-${504 + store.invoices.length}`,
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
    logAudit('Finance', 'INVOICE', 'Sales Orders', so.soNumber, `Created invoice ${inv.invoiceNumber} from ${so.soNumber}`);
    res.json({ salesOrder: so, invoice: inv });
  });

  // Finance & GL
  app.get('/api/finance', (_req, res) => {
    const totalRevenue = store.invoices.filter((i) => i.status === 'Paid').reduce((s, i) => s + i.amount, 0) + 284500;
    const totalExpenses = store.expenses.reduce((s, e) => s + e.amount, 0) + 148000;
    const outstandingInvoices = store.invoices.filter((i) => i.status !== 'Paid').reduce((s, i) => s + i.amount, 0);
    res.json({
      overview: {
        netIncome: totalRevenue - totalExpenses,
        totalRevenue,
        outstandingInvoices,
        revenueTrend: [
          { label: 'Jul', value: 48200 },
          { label: 'Aug', value: 53900 },
          { label: 'Sep', value: 61400 },
          { label: 'Oct', value: 58700 },
          { label: 'Nov', value: 74200 },
          { label: 'Dec', value: 89600 },
        ],
        expenseAllocation: [
          { label: 'Payroll & Benefits', value: 148000 },
          { label: 'Procurement', value: 24800 },
          { label: 'Cloud Infrastructure', value: 14200 },
          { label: 'Operations', value: 4650 },
        ],
        invoiceAging: [
          { label: 'Current (0-30 days)', value: 42500 },
          { label: '31-60 days', value: 18500 },
          { label: '61+ days', value: 0 },
        ],
      },
      invoices: store.invoices,
      payments: store.payments,
      expenses: store.expenses,
      glAccounts: store.glAccounts,
      journalEntries: store.journalEntries,
    });
  });

  app.post('/api/finance/invoices', (req, res) => {
    const inv = { ...req.body, id: nextId(store.invoices), invoiceNumber: `INV-2026-${504 + store.invoices.length}` };
    store.invoices.unshift(inv);
    logAudit('Finance', 'CREATE', 'Invoices', inv.invoiceNumber, `Issued invoice ${inv.invoiceNumber}`);
    res.json(inv);
  });
  app.put('/api/finance/invoices/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = store.invoices.findIndex((i) => i.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Invoice not found' });
    const existing = store.invoices[idx];
    if (existing.status === 'Paid' || existing.status === 'Credit Note') {
      return res.status(400).json({ error: `Invoice ${existing.invoiceNumber} is ${existing.status} and immutable. Issue a Credit Note or Reopen.` });
    }
    store.invoices[idx] = { ...existing, ...req.body, id };
    logAudit('Finance', 'UPDATE', 'Invoices', existing.invoiceNumber, `Updated invoice ${existing.invoiceNumber}`);
    res.json(store.invoices[idx]);
  });
  app.post('/api/finance/invoices/:id/pay', (req, res) => {
    const id = Number(req.params.id);
    const inv = store.invoices.find((i) => i.id === id);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    inv.status = 'Paid';
    inv.postedAt = new Date().toISOString().slice(0, 10);
    store.payments.unshift({
      id: nextId(store.payments),
      reference: `PAY-${8844 + store.payments.length}`,
      clientId: inv.clientId,
      amount: inv.amount,
      date: inv.postedAt,
      method: 'Bank Transfer',
      status: 'Completed',
    });
    logAudit('Finance', 'POST', 'Invoices', inv.invoiceNumber, `Recorded payment for ${inv.invoiceNumber}`);
    res.json(inv);
  });
  app.post('/api/finance/invoices/:id/reopen', (req, res) => {
    const id = Number(req.params.id);
    const inv = store.invoices.find((i) => i.id === id);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    if (inv.status === 'Credit Note') {
      return res.status(400).json({ error: 'Credit Notes cannot be reopened.' });
    }
    inv.status = 'Pending';
    inv.postedAt = undefined;
    logAudit('Finance', 'REOPEN', 'Invoices', inv.invoiceNumber, `Reopened ${inv.invoiceNumber} to Pending`);
    res.json(inv);
  });
  app.post('/api/finance/invoices/:id/credit-note', (req, res) => {
    const id = Number(req.params.id);
    const inv = store.invoices.find((i) => i.id === id);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    if (inv.status === 'Credit Note') {
      return res.status(400).json({ error: 'Cannot issue a Credit Note for a Credit Note.' });
    }
    const today = new Date().toISOString().slice(0, 10);
    const cn = {
      id: nextId(store.invoices),
      invoiceNumber: `CN-2026-${504 + store.invoices.length}`,
      clientId: inv.clientId,
      amount: -Math.abs(inv.amount),
      issueDate: today,
      dueDate: today,
      status: 'Credit Note' as const,
      notes: `Credit Note reversing ${inv.invoiceNumber}`,
      lineItems: inv.lineItems
        ? inv.lineItems.map((li) => ({ ...li, unitPrice: -Math.abs(li.unitPrice) }))
        : undefined,
      creditNoteForId: inv.id,
      postedAt: today,
    };
    store.invoices.unshift(cn);
    logAudit('Finance', 'CREDIT_NOTE', 'Invoices', cn.invoiceNumber, `Issued ${cn.invoiceNumber} against ${inv.invoiceNumber}`);
    res.json({ original: inv, creditNote: cn });
  });
  app.post('/api/finance/expenses', (req, res) => {
    const exp = { ...req.body, id: nextId(store.expenses) };
    store.expenses.unshift(exp);
    res.json(exp);
  });
  app.post('/api/finance/journal-entries', (req, res) => {
    const { lines, date, description, debitAccount, creditAccount, amount } = req.body || {};
    if (Array.isArray(lines) && lines.length > 0) {
      const sumDebit = lines.reduce((s: number, l: any) => s + (Number(l.debit) || 0), 0);
      const sumCredit = lines.reduce((s: number, l: any) => s + (Number(l.credit) || 0), 0);
      if (sumDebit <= 0 || Math.abs(sumDebit - sumCredit) > 0.01) {
        return res.status(400).json({ error: 'Journal entry must have positive, balanced Debits and Credits.' });
      }
      const firstDebit = lines.find((l: any) => Number(l.debit) > 0);
      const firstCredit = lines.find((l: any) => Number(l.credit) > 0);
      const je = {
        id: nextId(store.journalEntries),
        date: date || new Date().toISOString().slice(0, 10),
        reference: `JE-2026-${84 + store.journalEntries.length}`,
        description: description || 'Multi-line Journal Entry',
        debitAccount: firstDebit ? `${firstDebit.accountCode} ${firstDebit.accountName}` : 'Multiple Debit Accounts',
        creditAccount: firstCredit ? `${firstCredit.accountCode} ${firstCredit.accountName}` : 'Multiple Credit Accounts',
        amount: Math.round(sumDebit * 100) / 100,
        status: 'Posted' as const,
        lines,
      };
      store.journalEntries.unshift(je);
      logAudit('Finance', 'POST', 'General Ledger', je.reference, `Posted balanced entry ${je.reference}`);
      return res.json(je);
    }
    const je = {
      ...req.body,
      id: nextId(store.journalEntries),
      reference: `JE-2026-${84 + store.journalEntries.length}`,
      status: 'Posted' as const,
    };
    store.journalEntries.unshift(je);
    logAudit('Finance', 'POST', 'General Ledger', je.reference, `Posted journal entry ${je.reference}`);
    res.json(je);
  });
  app.post('/api/finance/journal-entries/:id/reverse', (req, res) => {
    const id = Number(req.params.id);
    const je = store.journalEntries.find((j) => j.id === id);
    if (!je) return res.status(404).json({ error: 'Journal entry not found' });
    if (je.status === 'Reversed') {
      return res.status(400).json({ error: `Journal entry ${je.reference} has already been reversed.` });
    }
    const revId = nextId(store.journalEntries);
    const reversal = {
      id: revId,
      date: new Date().toISOString().slice(0, 10),
      reference: `REV-2026-${84 + store.journalEntries.length}`,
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
    logAudit('Finance', 'REVERSE', 'General Ledger', je.reference, `Reversed ${je.reference} via ${reversal.reference}`);
    res.json({ original: je, reversal });
  });

  // Assets & SLA
  app.get('/api/assets', (_req, res) => res.json(store.assets));
  app.post('/api/assets', (req, res) => {
    const a = { ...req.body, id: nextId(store.assets) };
    store.assets.unshift(a);
    res.json(a);
  });

  app.get('/api/slas', (_req, res) => res.json(store.slas));
  app.post('/api/slas', (req, res) => {
    const s = { ...req.body, id: nextId(store.slas), ticketNumber: `SLA-${905 + store.slas.length}` };
    store.slas.unshift(s);
    res.json(s);
  });
  app.put('/api/slas/:id', (req, res) => {
    const id = Number(req.params.id);
    const idx = store.slas.findIndex((s) => s.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Not found' });
    store.slas[idx] = { ...store.slas[idx], ...req.body, id };
    res.json(store.slas[idx]);
  });

  // Operations, Automation, Collaboration
  app.get('/api/operations', (_req, res) => {
    res.json({
      workflows: store.workflows,
      approvals: store.approvals,
      scheduledTasks: store.scheduledTasks,
      complaints: store.complaints,
      auditLogs: store.auditLogs,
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
  app.put('/api/approvals/:id', (req, res) => {
    const ap = store.approvals.find((a) => a.id === Number(req.params.id));
    if (!ap) return res.status(404).json({ error: 'Not found' });
    ap.status = req.body.status;
    logAudit('CEO', ap.status.toUpperCase(), 'Approval', ap.title, `Marked approval as ${ap.status}`);
    res.json(ap);
  });
  app.post('/api/complaints', (req, res) => {
    const c = { ...req.body, id: nextId(store.complaints), createdAt: new Date().toISOString().slice(0, 10) };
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
    const m = { ...req.body, id: nextId(store.messages), timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '), read: true };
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

  // Vite or static serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`The Planning Bord server running at http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
