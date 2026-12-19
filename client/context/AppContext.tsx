import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api';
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
  PermissionKey,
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
}

interface AppContextValue {
  loading: boolean;
  setupComplete: boolean;
  user: User | null;
  companyName: string;
  businessType: BusinessType;
  licenseTier: LicenseTier;
  licenseLimits: LicenseLimits;
  licenseConfig: LicenseServerConfig;
  licenseStatus: LicenseStatusResponse | null;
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
  checkForUpdates: (notifyIfLatest?: boolean) => Promise<AppUpdateStatus | null>;
  setUser: (u: User | null) => void;
  logout: () => void;
}

const defaultLimits: LicenseLimits = {
  maxUsers: -1,
  maxEmployees: -1,
  maxItems: -1,
  maxServices: -1,
  maxTools: -1,
  maxClients: -1,
  maxProjects: -1,
  hasDashboard: true,
  hasAuditLogs: true,
  hasExport: true,
  hasSmtp: true,
  hasFinance: true,
  hasTools: true,
  hasEmployees: true,
  supportIncluded: true,
  hasMobile: true,
  hasCrm: true,
  hasCalendar: true,
  hasAssets: true,
  hasSlaTracking: true,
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
  legalName: 'ApexTek Solutions Inc.',
  address: '450 Mission Street, Suite 1400, San Francisco, CA 94105',
  email: 'billing@apextek-erp.local',
  phone: '+1 (415) 555-0192',
  taxId: 'US-EIN 84-3920148',
  website: 'https://apextek.local',
  invoiceTerms: 'Net 30 days. Wire transfer or ACH preferred. Please reference document number on remittance.',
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
  const [user, setUser] = useState<User | null>(null);
  const [companyName, setCompanyName] = useState('ApexTek Solutions');
  const [businessType, setBusinessType] = useState<BusinessType>('both');
  const [licenseTier, setLicenseTier] = useState<LicenseTier>('enterprise');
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
    repo: 'modulifyr-lab/The-Planning-Bord',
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
  const [updateStatus, setUpdateStatus] = useState<AppUpdateStatus | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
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
      fetch('/api/health')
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
      if (!licenseStatus || licenseStatus.mode === 'unconfigured') return true;
      if (!licenseStatus.valid) return false;
      const normalized = (licenseStatus.features || []).map((f) => f.toLowerCase());
      if (normalized.includes('*') || normalized.includes('all')) return true;
      return normalized.includes(target);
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

  const refreshBootstrap = useCallback(async () => {
    setSyncState('syncing');
    try {
      const data = await api<BootstrapResponse>('/api/bootstrap');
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
      if (!loggedOut && data.defaultUser) {
        setUser((prev) => prev ?? data.defaultUser);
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
    } catch (e) {
      console.error(e);
      setSyncState('offline');
    } finally {
      setLoading(false);
    }
  }, [applyLicenseStatus]);

  useEffect(() => {
    refreshBootstrap();
  }, [refreshBootstrap]);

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
      const role = user?.role || 'CEO';
      const perms = rolePermissions[role];
      if (!perms) return role === 'CEO';
      return Boolean(perms[key]);
    },
    [user?.role, rolePermissions]
  );

  const logout = useCallback(() => {
    sessionStorage.setItem('tpb_logged_out', '1');
    setUser(null);
  }, []);

  return (
    <AppContext.Provider
      value={{
        loading,
        setupComplete,
        user,
        companyName,
        businessType,
        licenseTier,
        licenseLimits,
        licenseConfig,
        licenseStatus,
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
