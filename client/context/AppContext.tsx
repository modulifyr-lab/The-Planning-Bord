import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { AppUpdateStatus, BusinessType, DashboardKpiConfig, LicenseLimits, LicenseTier, UpdaterConfig, User } from '../../server/types';

export type ThemeMode = 'light' | 'dark' | 'system';
export type AccentTheme = 'default' | 'ocean' | 'forest' | 'sunset' | 'midnight' | 'rose';

interface Toast {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
}

interface BootstrapResponse {
  setupComplete: boolean;
  companyName: string;
  businessType: BusinessType;
  licenseTier: LicenseTier;
  licenseKey: string;
  licenseLimits: LicenseLimits;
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
  globalOrderEmail: string;
  smtpConfig: BootstrapResponse['smtpConfig'];
  featureToggles: Record<string, boolean>;
  hiddenDashboardWidgets: string[];
  dashboardKpiConfig: DashboardKpiConfig;
  updaterConfig: UpdaterConfig;
  appVersion: string;
  updateStatus: AppUpdateStatus | null;
  checkingUpdates: boolean;
  theme: ThemeMode;
  accent: AccentTheme;
  toasts: Toast[];
  setTheme: (mode: ThemeMode) => void;
  setAccent: (accent: AccentTheme) => void;
  showToast: (message: string, type?: Toast['type']) => void;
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

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [setupComplete, setSetupComplete] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [companyName, setCompanyName] = useState('ApexTek Solutions');
  const [businessType, setBusinessType] = useState<BusinessType>('both');
  const [licenseTier, setLicenseTier] = useState<LicenseTier>('enterprise');
  const [licenseLimits, setLicenseLimits] = useState<LicenseLimits>(defaultLimits);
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
    repo: 'Mainali1/The-Planning-Bord',
    autoCheck: true,
    channel: 'stable',
  });
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [updateStatus, setUpdateStatus] = useState<AppUpdateStatus | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    return (localStorage.getItem('theme_preference') as ThemeMode) || 'system';
  });
  const [accent, setAccentState] = useState<AccentTheme>(() => {
    return (localStorage.getItem('theme_accent') as AccentTheme) || 'default';
  });

  const applyTheme = useCallback((mode: ThemeMode) => {
    const root = document.documentElement;
    const isDark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    root.classList.toggle('dark', isDark);
    if (mode === 'system') localStorage.removeItem('theme_preference');
    else localStorage.setItem('theme_preference', mode);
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

  const showToast = useCallback((message: string, type: Toast['type'] = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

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

  const refreshBootstrap = useCallback(async () => {
    try {
      const data = await api<BootstrapResponse>('/api/bootstrap');
      setSetupComplete(data.setupComplete);
      setCompanyName(data.companyName);
      setBusinessType(data.businessType);
      setLicenseTier(data.licenseTier);
      setLicenseLimits(data.licenseLimits);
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
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshBootstrap();
  }, [refreshBootstrap]);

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
        globalOrderEmail,
        smtpConfig,
        featureToggles,
        hiddenDashboardWidgets,
        dashboardKpiConfig,
        updaterConfig,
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
