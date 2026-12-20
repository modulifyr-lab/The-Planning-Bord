import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  api,
  ApiError,
  buildSseUrl,
  clearSessionToken,
  getSessionToken,
  localApi,
  resolveApiUrl,
  setApiBaseUrl,
  setLicenseBlockHandler,
  setSessionToken,
  setUnauthorizedHandler,
} from '../lib/api';
import { setRuntimeFiscalFormat } from '../lib/utils';
import type {
  AppUpdateStatus,
  BusinessType,
  CompanyProfile,
  DashboardKpiConfig,
  FiscalConfig,
  LicenseLimits,
  LicenseServerConfig,
  LicenseStatusResponse,
  LicenseTier,
  NetworkConfig,
  NetworkStatusResponse,
  PermissionKey,
  RecoveryStatusResponse,
  RolePermissionsMatrix,
  UpdaterConfig,
  User,
} from '../../server/types';

export type ThemeMode = 'light' | 'dark' | 'system';
export type AccentTheme = 'default' | 'ocean' | 'forest' | 'sunset' | 'midnight' | 'rose';
export type SyncState = 'synced' | 'syncing' | 'offline';

export interface ToastActionOptions {
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
  durationMs?: number;
}

export interface Toast {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
}

export interface UpgradePromptState {
  code: 'LIMIT_REACHED' | 'FEATURE_LOCKED' | 'READ_ONLY_MODE';
  message: string;
  limit?: string;
  current?: number;
  max?: number;
  feature?: string;
  requiredTier?: string;
}

interface BootstrapResponse {
  setupComplete: boolean;
  companyName: string;
  businessType: BusinessType;
  licenseTier: LicenseTier;
  licenseKey: string;
  licenseLimits: LicenseLimits;
  licenseConfig?: LicenseServerConfig;
  licenseStatus?: LicenseStatusResponse;
  globalOrderEmail: string;
  smtpConfig: {
    host: string;
    port: number;
    username: string;
    password: string;
    fromEmail: string;
    useSsl: boolean;
  };
  featureToggles: Record<string, boolean>;
  hiddenDashboardWidgets: string[];
  dashboardKpiConfig?: DashboardKpiConfig;
  updaterConfig?: UpdaterConfig;
  companyProfile?: CompanyProfile;
  fiscalConfig?: FiscalConfig;
  rolePermissions?: RolePermissionsMatrix;
  appVersion?: string;
  defaultUser: User | null;
  defaultToken?: string | null;
}

interface AppContextValue {
  loading: boolean;
  setupComplete: boolean;
  recoveryStatus: RecoveryStatusResponse | null;
  user: User | null;
  companyName: string;
  businessType: BusinessType;
  licenseTier: LicenseTier;
  licenseLimits: LicenseLimits;
  licenseConfig: LicenseServerConfig;
  licenseStatus: LicenseStatusResponse | null;
  isReadOnly: boolean;
  readOnlyReason: string | null;
  licenseWarningBanner: string | null;
  upgradePrompt: UpgradePromptState | null;
  clearUpgradePrompt: () => void;
  hasLicenseFeature: (feature: string) => boolean;
  getLicenseLimit: (key: string) => number | string | boolean | null | undefined;
  refreshLicenseStatus: () => Promise<LicenseStatusResponse | null>;
  applyLicenseStatus: (status: LicenseStatusResponse, config?: LicenseServerConfig) => void;
  globalOrderEmail: string;
  smtpConfig: BootstrapResponse['smtpConfig'];
  featureToggles: Record<string, boolean>;
  hiddenDashboardWidgets: string[];
  dashboardKpiConfig: DashboardKpiConfig;
  updaterConfig: UpdaterConfig;
  companyProfile: CompanyProfile;
  fiscalConfig: FiscalConfig;
  rolePermissions: RolePermissionsMatrix;
  hasPermission: (key: PermissionKey) => boolean;
  syncState: SyncState;
  appVersion: string;
  updateStatus: AppUpdateStatus | null;
  checkingUpdates: boolean;
  theme: ThemeMode;
  accent: AccentTheme;
  toasts: Toast[];
  setTheme: (mode: ThemeMode) => void;
  setAccent: (accent: AccentTheme) => void;
  showToast: (message: string, type?: Toast['type'], options?: ToastActionOptions) => void;
  dismissToast: (id: number) => void;
  refreshBootstrap: () => Promise<void>;
  networkStatus: NetworkStatusResponse | null;
  refreshNetworkStatus: () => Promise<NetworkStatusResponse | null>;
  saveNetworkConfig: (patch: Partial<NetworkConfig>) => Promise<NetworkStatusResponse>;
  dataVersion: number;
  checkForUpdates: (notifyIfLatest?: boolean) => Promise<AppUpdateStatus | null>;
  setUser: (u: User | null) => void;
  logout: () => void;
}

const defaultLimits: LicenseLimits = {
  maxUsers: 1,
  maxEmployees: 0,
  maxItems: 75,
  maxServices: 10,
  maxTools: 0,
  maxClients: 5,
  maxProjects: 2,
  hasDashboard: false,
  hasAuditLogs: false,
  hasExport: false,
  hasSmtp: false,
  hasFinance: false,
  hasTools: false,
  hasEmployees: false,
  supportIncluded: false,
  hasMobile: false,
  hasCrm: false,
  hasCalendar: true,
  hasAssets: false,
  hasSlaTracking: false,
};

const defaultLicenseConfig: LicenseServerConfig = {
  serverUrl: '',
  productSlug: 'planning-bord',
  ed25519PublicKeyBase64: '',
  hasClientApiKey: false,
  autoValidateOnStartup: true,
  heartbeatIntervalMinutes: 30,
};

const defaultKpiConfig: DashboardKpiConfig = {
  order: [
    'revenue',
    'active_projects',
    'inventory_levels',
    'profit',
    'lowstock',
    'clients',
    'employees',
    'utilization',
    'products',
    'sales',
    'turnover',
    'services',
    'billable',
    'contracts',
    'outstanding_invoices',
    'pipeline',
  ],
  showSubmetrics: true,
};

const defaultCompanyProfile: CompanyProfile = {
  legalName: '',
  address: '',
  email: '',
  phone: '',
  taxId: '',
  website: '',
  invoiceTerms: 'Net 30 days.',
};

const defaultFiscalConfig: FiscalConfig = {
  currency: 'USD',
  locale: 'en-US',
  taxRatePct: 8.5,
  fiscalYearStart: 'January',
};

const defaultRolePermissions: RolePermissionsMatrix = {
  CEO: {
    viewMargins: true,
    approveRecords: true,
    postFinancials: true,
    reversePosted: true,
    manageInventory: true,
    manageUsers: true,
    exportData: true,
    manageSettings: true,
  },
  Manager: {
    viewMargins: true,
    approveRecords: true,
    postFinancials: true,
    reversePosted: false,
    manageInventory: true,
    manageUsers: false,
    exportData: true,
    manageSettings: false,
  },
  Finance: {
    viewMargins: true,
    approveRecords: true,
    postFinancials: true,
    reversePosted: true,
    manageInventory: false,
    manageUsers: false,
    exportData: true,
    manageSettings: false,
  },
  Employee: {
    viewMargins: false,
    approveRecords: false,
    postFinancials: false,
    reversePosted: false,
    manageInventory: true,
    manageUsers: false,
    exportData: false,
    manageSettings: false,
  },
};

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [setupComplete, setSetupComplete] = useState(true);
  const [recoveryStatus, setRecoveryStatus] = useState<RecoveryStatusResponse | null>(null);
  const [upgradePrompt, setUpgradePrompt] = useState<UpgradePromptState | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [companyName, setCompanyName] = useState('');
  const [businessType, setBusinessType] = useState<BusinessType>('both');
  const [licenseTier, setLicenseTier] = useState<LicenseTier>('single');
  const [licenseLimits, setLicenseLimits] = useState<LicenseLimits>(defaultLimits);
  const [licenseConfig, setLicenseConfig] = useState<LicenseServerConfig>(defaultLicenseConfig);
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatusResponse | null>(null);
  const [globalOrderEmail, setGlobalOrderEmail] = useState('');
  const [smtpConfig, setSmtpConfig] = useState<BootstrapResponse['smtpConfig']>({
    host: 'smtp.gmail.com',
    port: 587,
    username: '',
    password: '',
    fromEmail: '',
    useSsl: false,
  });
  const [featureToggles, setFeatureToggles] = useState<Record<string, boolean>>({});
  const [hiddenDashboardWidgets, setHiddenDashboardWidgets] = useState<string[]>([]);
  const [dashboardKpiConfig, setDashboardKpiConfig] = useState<DashboardKpiConfig>(defaultKpiConfig);
  const [updaterConfig, setUpdaterConfig] = useState<UpdaterConfig>({
    feedUrl: '',
    autoCheck: true,
    channel: 'stable',
  });
  const [companyProfile, setCompanyProfile] = useState<CompanyProfile>(defaultCompanyProfile);
  const [fiscalConfig, setFiscalConfig] = useState<FiscalConfig>(defaultFiscalConfig);
  const [rolePermissions, setRolePermissions] = useState<RolePermissionsMatrix>(defaultRolePermissions);
  const [syncState, setSyncState] = useState<SyncState>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'synced'
  );
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [networkStatus, setNetworkStatus] = useState<NetworkStatusResponse | null>(null);
  const [updateStatus, setUpdateStatus] = useState<AppUpdateStatus | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    return (localStorage.getItem('theme_preference') as ThemeMode) || 'dark';
  });
  const [accent, setAccentState] = useState<AccentTheme>(() => {
    return (localStorage.getItem('theme_accent') as AccentTheme) || 'default';
  });

  const applyTheme = useCallback((mode: ThemeMode) => {
    const root = document.documentElement;
    const isDark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    root.classList.toggle('dark', isDark);
    localStorage.setItem('theme_preference', mode);
  }, []);

  const applyAccent = useCallback((acc: AccentTheme) => {
    const root = document.documentElement;
    if (acc && acc !== 'default') {
      root.setAttribute('data-theme', acc);
      localStorage.setItem('theme_accent', acc);
    } else {
      root.removeAttribute('data-theme');
      localStorage.setItem('theme_accent', 'default');
    }
  }, []);

  const setTheme = useCallback(
    (mode: ThemeMode) => {
      setThemeState(mode);
      applyTheme(mode);
    },
    [applyTheme]
  );

  const setAccent = useCallback(
    (acc: AccentTheme) => {
      setAccentState(acc);
      applyAccent(acc);
    },
    [applyAccent]
  );

  useEffect(() => {
    applyTheme(theme);
    applyAccent(accent);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      if (theme === 'system') applyTheme('system');
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [theme, accent, applyTheme, applyAccent]);

  useEffect(() => {
    const goOffline = () => setSyncState('offline');
    const checkHealth = () => {
      if (!navigator.onLine) {
        setSyncState('offline');
        return;
      }
      fetch(resolveApiUrl('/api/health'))
        .then((res) => setSyncState(res.ok ? 'synced' : 'offline'))
        .catch(() => setSyncState('offline'));
    };
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', checkHealth);
    const timer = setInterval(checkHealth, 30000);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', checkHealth);
      clearInterval(timer);
    };
  }, []);

  const showToast = useCallback(
    (message: string, type: Toast['type'] = 'info', options?: ToastActionOptions) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      const timeout = options?.durationMs ?? (options?.actionLabel ? 5500 : 3500);
      setToasts((prev) => [
        ...prev,
        { id, message, type, actionLabel: options?.actionLabel, onAction: options?.onAction },
      ]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, timeout);
    },
    []
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const checkForUpdates = useCallback(
    async (notifyIfLatest = false): Promise<AppUpdateStatus | null> => {
      setCheckingUpdates(true);
      try {
        const res = await api<AppUpdateStatus>('/api/system/updates/check', { method: 'POST' });
        setUpdateStatus(res);
        if (res.updateAvailable && res.latestRelease) {
          showToast(`New release v${res.latestRelease.version} is available!`, 'info');
        } else if (notifyIfLatest) {
          showToast(res.message || 'Checked for updates', res.status === 'error' ? 'warning' : 'success');
        }
        return res;
      } catch (err: any) {
        if (notifyIfLatest) showToast(err.message || 'Update check failed', 'error');
        return null;
      } finally {
        setCheckingUpdates(false);
      }
    },
    [showToast]
  );

  const applyLicenseStatus = useCallback((status: LicenseStatusResponse, nextConfig?: LicenseServerConfig) => {
    setLicenseStatus(status);
    if (nextConfig) {
      setLicenseConfig(nextConfig);
    }
    if (status.effectiveLimits) {
      setLicenseLimits(status.effectiveLimits);
    }
    if (status.valid && status.signatureVerified && status.tier) {
      setLicenseTier(status.tier);
    }
  }, []);

  const refreshLicenseStatus = useCallback(async (): Promise<LicenseStatusResponse | null> => {
    try {
      const res = await api<{ status: LicenseStatusResponse; config: LicenseServerConfig }>('/api/license/status');
      applyLicenseStatus(res.status, res.config);
      return res.status;
    } catch {
      return null;
    }
  }, [applyLicenseStatus]);

  const hasLicenseFeature = useCallback(
    (feature: string): boolean => {
      const target = String(feature || '').trim().toLowerCase();
      if (!target) return false;
      if (licenseStatus) {
        if (licenseStatus.readOnly) return false;
        if (Array.isArray(licenseStatus.features) && licenseStatus.features.length > 0) {
          const normalized = licenseStatus.features.map((f) => f.toLowerCase());
          if (normalized.includes('*') || normalized.includes('all')) return true;
          if (normalized.includes(target)) return true;
        }
        const eff = licenseStatus.effectiveLimits;
        if (eff) {
          const map: Record<string, boolean> = {
            calendar: eff.hasCalendar,
            dashboard: eff.hasDashboard,
            export: eff.hasExport,
            smtp: eff.hasSmtp,
            finance: eff.hasFinance,
            tools: eff.hasTools,
            employees: eff.hasEmployees,
            support: eff.supportIncluded,
            mobile: eff.hasMobile,
            crm: eff.hasCrm,
            assets: eff.hasAssets,
            slatracking: eff.hasSlaTracking,
            auditlogs: eff.hasAuditLogs,
          };
          if (target in map) return Boolean(map[target]);
        }
        return false;
      }
      const fallbackMap: Record<string, boolean> = {
        calendar: defaultLimits.hasCalendar,
        dashboard: defaultLimits.hasDashboard,
        export: defaultLimits.hasExport,
        smtp: defaultLimits.hasSmtp,
        finance: defaultLimits.hasFinance,
        tools: defaultLimits.hasTools,
        employees: defaultLimits.hasEmployees,
        support: defaultLimits.supportIncluded,
        mobile: defaultLimits.hasMobile,
        crm: defaultLimits.hasCrm,
        assets: defaultLimits.hasAssets,
        slatracking: defaultLimits.hasSlaTracking,
        auditlogs: defaultLimits.hasAuditLogs,
      };
      return Boolean(fallbackMap[target]);
    },
    [licenseStatus]
  );

  const getLicenseLimit = useCallback(
    (key: string): number | string | boolean | null | undefined => {
      if (!licenseStatus?.limits) return undefined;
      return licenseStatus.limits[key];
    },
    [licenseStatus]
  );

  const refreshNetworkStatus = useCallback(async (): Promise<NetworkStatusResponse | null> => {
    try {
      const status = await localApi<NetworkStatusResponse>('/api/network/config');
      setNetworkStatus(status);
      setApiBaseUrl(status.config.mode === 'remote' ? status.config.remoteServerUrl : '');
      return status;
    } catch {
      return null;
    }
  }, []);

  const saveNetworkConfig = useCallback(async (patch: Partial<NetworkConfig>): Promise<NetworkStatusResponse> => {
    const updated = await localApi<NetworkStatusResponse>('/api/network/config', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    setNetworkStatus(updated);
    setApiBaseUrl(updated.config.mode === 'remote' ? updated.config.remoteServerUrl : '');
    return updated;
  }, []);

  const refreshBootstrap = useCallback(async () => {
    setSyncState('syncing');
    try {
      const net = await refreshNetworkStatus();
      if (net?.config.mode === 'remote' && net.config.remoteServerUrl) {
        setApiBaseUrl(net.config.remoteServerUrl);
      } else {
        setApiBaseUrl('');
      }
      const data = await api<BootstrapResponse>('/api/bootstrap');
      setRecoveryStatus(null);
      setSetupComplete(data.setupComplete);
      setCompanyName(data.companyName);
      setBusinessType(data.businessType);
      setLicenseTier(data.licenseTier);
      setLicenseLimits(data.licenseLimits);
      if (data.licenseConfig) {
        setLicenseConfig(data.licenseConfig);
      }
      if (data.licenseStatus) {
        setLicenseStatus(data.licenseStatus);
      }
      setGlobalOrderEmail(data.globalOrderEmail);
      setSmtpConfig(data.smtpConfig);
      setFeatureToggles(data.featureToggles);
      setHiddenDashboardWidgets(data.hiddenDashboardWidgets || []);
      if (data.dashboardKpiConfig) {
        setDashboardKpiConfig(data.dashboardKpiConfig);
      }
      if (data.updaterConfig) {
        setUpdaterConfig(data.updaterConfig);
      }
      if (data.companyProfile) {
        setCompanyProfile(data.companyProfile);
      }
      if (data.fiscalConfig) {
        setFiscalConfig(data.fiscalConfig);
        setRuntimeFiscalFormat(data.fiscalConfig.locale, data.fiscalConfig.currency);
      }
      if (data.rolePermissions) {
        setRolePermissions(data.rolePermissions);
      }
      if (data.appVersion) {
        setAppVersion(data.appVersion);
      }

      const loggedOut = sessionStorage.getItem('tpb_logged_out') === '1';
      const existingToken = getSessionToken();
      if (!loggedOut && existingToken) {
        try {
          const me = await api<{ user: User }>('/api/auth/me');
          setUser(me.user);
        } catch {
          clearSessionToken();
          setUser(null);
        }
      } else {
        setUser(null);
      }

      if (data.updaterConfig?.autoCheck !== false) {
        api<AppUpdateStatus>('/api/system/updates')
          .then(setUpdateStatus)
          .catch(() => {});
      }

      if (data.licenseConfig?.autoValidateOnStartup !== false && data.licenseStatus?.configured && data.licenseStatus?.licenseKey) {
        api<LicenseStatusResponse>('/api/license/validate', { method: 'POST', body: JSON.stringify({}) })
          .then((res) => applyLicenseStatus(res))
          .catch(() => {});
      }
      setSyncState('synced');
    } catch (e: any) {
      if (
        e instanceof ApiError &&
        (e.code === 'DB_RECOVERY_REQUIRED' ||
          e.code === 'NEWER_SCHEMA_VERSION' ||
          (e.status === 503 && Boolean(e.recovery)))
      ) {
        try {
          const rec = await localApi<RecoveryStatusResponse>('/api/recovery/status');
          setRecoveryStatus(rec);
        } catch {
          setRecoveryStatus({
            recoveryRequired: true,
            newerSchemaVersion: e.code === 'NEWER_SCHEMA_VERSION',
            errorMessage: e.message || 'Database recovery is required.',
            dbPath: '',
            backupDir: '',
            backups: [],
          });
        }
        setSyncState('offline');
        return;
      }
      console.error(e);
      setSyncState('offline');
    } finally {
      setLoading(false);
    }
  }, [applyLicenseStatus, refreshNetworkStatus]);

  useEffect(() => {
    refreshBootstrap();
  }, [refreshBootstrap]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      showToast('Your session expired. Please sign in again.', 'warning');
    });
    setLicenseBlockHandler((err) => {
      const code =
        err.code === 'LIMIT_REACHED' || err.code === 'FEATURE_LOCKED' || err.code === 'READ_ONLY_MODE'
          ? err.code
          : 'FEATURE_LOCKED';
      setUpgradePrompt({
        code,
        message: err.message || 'This action is unavailable on your current plan.',
        limit: err.limit,
        current: err.current,
        max: err.max,
        feature: err.feature,
        requiredTier: err.requiredTier,
      });
    });
    return () => {
      setUnauthorizedHandler(null);
      setLicenseBlockHandler(null);
    };
  }, [showToast]);

  // Global real-time SSE listener for multi-user LAN/Cloud refresh
  useEffect(() => {
    if (!user) return;
    const token = getSessionToken();
    if (!token) return;
    const source = new EventSource(buildSseUrl('/api/activity/stream'));
    const onDataChanged = (e: MessageEvent) => {
      try {
        const detail = JSON.parse(e.data || '{}') as { resource?: string; actorId?: number | null };
        setDataVersion((v) => v + 1);
        window.dispatchEvent(new CustomEvent('tpb:data-changed', { detail }));
      } catch {
        setDataVersion((v) => v + 1);
      }
    };
    source.addEventListener('data-changed', onDataChanged as EventListener);
    return () => {
      source.removeEventListener('data-changed', onDataChanged as EventListener);
      source.close();
    };
  }, [user?.id, networkStatus?.config.mode, networkStatus?.config.remoteServerUrl]);

  useEffect(() => {
    if (
      !licenseStatus ||
      licenseStatus.mode !== 'online' ||
      !licenseStatus.configured ||
      !licenseConfig.heartbeatIntervalMinutes ||
      licenseConfig.heartbeatIntervalMinutes <= 0
    ) {
      return;
    }
    const intervalMs = Math.max(5, licenseConfig.heartbeatIntervalMinutes) * 60 * 1000;
    const timer = setInterval(() => {
      api<LicenseStatusResponse>('/api/license/heartbeat', { method: 'POST' })
        .then((res) => applyLicenseStatus(res))
        .catch(() => {});
    }, intervalMs);
    return () => clearInterval(timer);
  }, [licenseStatus?.mode, licenseStatus?.configured, licenseConfig.heartbeatIntervalMinutes, applyLicenseStatus]);

  const hasPermission = useCallback(
    (key: PermissionKey): boolean => {
      if (!user) return false;
      const role = user.role;
      const perms = rolePermissions[role];
      if (!perms) return role === 'CEO';
      return Boolean(perms[key]);
    },
    [user, rolePermissions]
  );

  const logout = useCallback(() => {
    sessionStorage.setItem('tpb_logged_out', '1');
    clearSessionToken();
    setUser(null);
  }, []);

  const clearUpgradePrompt = useCallback(() => setUpgradePrompt(null), []);
  const isReadOnly = Boolean(licenseStatus?.readOnly);
  const readOnlyReason = licenseStatus?.readOnlyReason ?? null;
  const licenseWarningBanner = licenseStatus?.warningBanner ?? null;

  return (
    <AppContext.Provider
      value={{
        loading,
        setupComplete,
        recoveryStatus,
        user,
        companyName,
        businessType,
        licenseTier,
        licenseLimits,
        licenseConfig,
        licenseStatus,
        isReadOnly,
        readOnlyReason,
        licenseWarningBanner,
        upgradePrompt,
        clearUpgradePrompt,
        hasLicenseFeature,
        getLicenseLimit,
        refreshLicenseStatus,
        applyLicenseStatus,
        globalOrderEmail,
        smtpConfig,
        featureToggles,
        hiddenDashboardWidgets,
        dashboardKpiConfig,
        updaterConfig,
        companyProfile,
        fiscalConfig,
        rolePermissions,
        hasPermission,
        syncState,
        appVersion,
        updateStatus,
        checkingUpdates,
        theme,
        accent,
        toasts,
        setTheme,
        setAccent,
        showToast,
        dismissToast,
        refreshBootstrap,
        networkStatus,
        refreshNetworkStatus,
        saveNetworkConfig,
        dataVersion,
        checkForUpdates,
        setUser,
        logout,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
