import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ClipboardList,
  Clock,
  DollarSign,
  Download,
  ExternalLink,
  Factory,
  FileText,
  FolderKanban,
  HelpCircle,
  Layers,
  LayoutDashboard,
  Link2,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Monitor,
  MonitorCheck,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  ScrollText,
  Search,
  Settings,
  ShieldAlert,
  ShoppingCart,
  SlidersHorizontal,
  Sun,
  Target,
  Timer,
  Users,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { formatFileSize, getDesktopUpdater } from '../lib/desktop';
import { getInitials } from '../lib/utils';
import { CommandPalette } from './erp/CommandPalette';
import { LicenseActivationModal } from './erp/LicenseActivationModal';
import { QuickScanModal } from './erp/QuickScanModal';
import { Badge, Button } from './ui/Primitives';
import { ToastProvider } from './ui/StateComponents';
import type { LicenseStatusResponse, NotificationItem } from '../../server/types';

interface NavEntry {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  end?: boolean;
  show?: boolean;
}

interface NavGroup {
  title: string;
  items: NavEntry[];
}

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/calendar': 'Schedule Calendar',
  '/clients': 'Clients',
  '/crm-pipeline': 'CRM Pipeline',
  '/quotes': 'Quotes',
  '/sales-orders': 'Sales Orders',
  '/contracts': 'Contracts',
  '/inventory': 'Inventory & BOM',
  '/suppliers': 'Suppliers',
  '/purchase-orders': 'Purchase Orders',
  '/tools': 'Tools & Equipment',
  '/assets': 'Asset Management',
  '/projects': 'Projects & Gantt',
  '/project-profitability': 'Project Profitability',
  '/tasks': 'Tasks',
  '/services': 'Services Catalog',
  '/resource-planning': 'Resource Planning',
  '/time-tracking': 'Time Tracking',
  '/employees': 'Employees',
  '/attendance': 'Attendance',
  '/sla-tracking': 'SLA Tracking',
  '/workflows': 'Workflows',
  '/approvals': 'Approvals',
  '/scheduled-tasks': 'Scheduled Tasks',
  '/activity-feed': 'Activity Feed',
  '/messages': 'Messages',
  '/complaints': 'Complaints',
  '/integrations': 'Integrations',
  '/notifications': 'Notifications',
  '/help': 'Help Center',
  '/feedback': 'Feedback',
  '/finance': 'Finance',
  '/finance/general-ledger': 'General Ledger',
  '/reports': 'Reports',
  '/settings': 'Settings & Updates',
};

export const AppShell: React.FC = () => {
  const {
    companyName,
    businessType,
    licenseTier,
    licenseLimits,
    licenseStatus,
    isReadOnly,
    readOnlyReason,
    licenseWarningBanner,
    upgradePrompt,
    clearUpgradePrompt,
    applyLicenseStatus,
    user,
    logout,
    appVersion,
    updateStatus,
    checkingUpdates,
    checkForUpdates,
    showToast,
    theme,
    setTheme,
    syncState,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tpb_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [cmdOpen, setCmdOpen] = useState(false);
  const [quickScanOpen, setQuickScanOpen] = useState(false);
  const [quickNewOpen, setQuickNewOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const [licenseModalOpen, setLicenseModalOpen] = useState(false);
  const [checkingLicense, setCheckingLicense] = useState(false);
  const [installingDesktop, setInstallingDesktop] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const desktopUpdater = getDesktopUpdater();

  const handleCheckLicenseNow = async () => {
    setCheckingLicense(true);
    try {
      const status = await api<LicenseStatusResponse>('/api/license/validate', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      applyLicenseStatus(status);
      showToast(status.message || (status.valid ? 'License verified' : 'License could not be verified'), status.valid ? 'success' : 'warning');
    } catch (err: any) {
      showToast(err?.message || 'Unable to verify license right now', 'error');
    } finally {
      setCheckingLicense(false);
    }
  };

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('tpb_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      } else if (
        e.key === '[' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName || '')
      ) {
        e.preventDefault();
        toggleCollapsed();
      } else if (e.key === 'Escape') {
        setQuickNewOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    const onOpenScan = () => setQuickScanOpen(true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('tpb:open-quick-scan', onOpenScan);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('tpb:open-quick-scan', onOpenScan);
    };
  }, []);

  useEffect(() => {
    if (!notifOpen) return;
    api<{ notifications?: NotificationItem[] }>('/api/operations')
      .then((res) => {
        if (Array.isArray(res.notifications)) setNotifications(res.notifications);
      })
      .catch(() => {});
  }, [notifOpen]);

  const role = user?.role || 'CEO';
  const isCeoOrManager = role === 'CEO' || role === 'Manager';
  const isProduct = businessType === 'product-only' || businessType === 'both';
  const isService = businessType === 'service-only' || businessType === 'both';

  const navGroups: NavGroup[] = useMemo(
    () => [
      {
        title: 'Overview',
        items: [
          { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true, show: licenseLimits.hasDashboard },
          { to: '/calendar', label: 'Calendar', icon: Calendar, show: true },
        ],
      },
      {
        title: 'CRM & Sales',
        items: [
          { to: '/clients', label: 'Clients', icon: Briefcase, show: isCeoOrManager },
          { to: '/crm-pipeline', label: 'CRM Pipeline', icon: Target, show: licenseLimits.hasCrm },
          { to: '/quotes', label: 'Quotes', icon: MessageSquare, show: isService && isCeoOrManager },
          { to: '/sales-orders', label: 'Sales Orders', icon: ClipboardList, show: isProduct },
          { to: '/contracts', label: 'Contracts', icon: ScrollText, show: isService && isCeoOrManager },
        ],
      },
      {
        title: 'Supply Chain',
        items: [
          { to: '/inventory', label: 'Inventory & BOM', icon: Package, show: isProduct },
          { to: '/suppliers', label: 'Suppliers', icon: Factory, show: isProduct && isCeoOrManager },
          { to: '/purchase-orders', label: 'Purchase Orders', icon: ShoppingCart, show: isProduct },
          { to: '/tools', label: 'Tools & Gear', icon: Wrench, show: licenseLimits.hasTools },
          { to: '/assets', label: 'Fixed Assets', icon: Building2, show: licenseLimits.hasAssets },
        ],
      },
      {
        title: 'Operations & HR',
        items: [
          { to: '/projects', label: 'Projects', icon: FolderKanban, show: true },
          { to: '/project-profitability', label: 'Profitability', icon: BarChart3, show: isCeoOrManager },
          { to: '/tasks', label: 'Tasks', icon: CheckSquare, show: true },
          { to: '/services', label: 'Services', icon: SlidersHorizontal, show: isService && isCeoOrManager },
          { to: '/resource-planning', label: 'Resources', icon: Calendar, show: isService && licenseLimits.hasEmployees && isCeoOrManager },
          { to: '/time-tracking', label: 'Time Tracking', icon: Clock, show: isService },
          { to: '/employees', label: 'Employees', icon: Users, show: licenseLimits.hasEmployees && isCeoOrManager },
          { to: '/attendance', label: 'Attendance', icon: MonitorCheck, show: licenseLimits.hasEmployees },
          { to: '/sla-tracking', label: 'SLA Tracking', icon: Timer, show: licenseLimits.hasSlaTracking },
        ],
      },
      {
        title: 'Automation & Comms',
        items: [
          { to: '/workflows', label: 'Workflows', icon: Zap, show: licenseLimits.hasEmployees && isCeoOrManager },
          { to: '/approvals', label: 'Approvals', icon: CheckCircle2, show: licenseLimits.hasEmployees && isCeoOrManager },
          { to: '/scheduled-tasks', label: 'Scheduled Jobs', icon: Timer, show: licenseLimits.hasEmployees && isCeoOrManager },
          { to: '/activity-feed', label: 'Activity Feed', icon: Activity, show: licenseTier !== 'single' },
          { to: '/messages', label: 'Messages', icon: Mail, show: licenseTier !== 'single' },
          { to: '/complaints', label: 'Complaints', icon: ShieldAlert, show: licenseLimits.hasEmployees },
          { to: '/integrations', label: 'Integrations', icon: Link2, show: licenseLimits.hasEmployees },
        ],
      },
      {
        title: 'Finance & System',
        items: [
          { to: '/finance', label: 'Finance', icon: DollarSign, end: true, show: licenseLimits.hasFinance },
          { to: '/finance/general-ledger', label: 'General Ledger', icon: BookOpen, show: licenseLimits.hasFinance },
          { to: '/reports', label: 'Reports', icon: FileText, show: licenseLimits.hasEmployees && isCeoOrManager },
          { to: '/settings', label: 'Settings', icon: Settings, show: true },
        ],
      },
    ],
    [licenseLimits, isCeoOrManager, isProduct, isService, licenseTier]
  );

  const currentTitle = ROUTE_TITLES[location.pathname] || 'Workspace';
  const brandDisplay = companyName?.split(' ')[0] || 'Workspace';

  const handleLogout = () => {
    setProfileOpen(false);
    logout();
    navigate('/login');
  };

  return (
    <div className="app-shell">
      {/* Mobile Sidebar Scrim */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Tier-1 Collapsible Obsidian Sidebar */}
      <aside
        className={`flex-shrink-0 flex flex-col border-r border-white/[0.07] bg-[#0F1218] transition-[width] duration-150 z-40 ${
          mobileOpen ? 'fixed inset-y-0 left-0 w-[240px]' : 'hidden md:flex'
        } ${collapsed && !mobileOpen ? 'md:w-[60px]' : 'md:w-[240px]'}`}
      >
        {/* Brand Header */}
        <div className="h-[52px] flex items-center justify-between px-3 border-b border-white/[0.07] shrink-0">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 min-w-0 text-left"
            title={companyName}
          >
            <div className="h-7 w-7 rounded-md bg-[rgba(59,130,246,0.16)] border border-[rgba(59,130,246,0.35)] flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4 text-[#60A5FA]" strokeWidth={1.75} />
            </div>
            {(!collapsed || mobileOpen) && (
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[14px] font-semibold text-[#F3F4F6] tracking-tight truncate">
                  {brandDisplay}
                </span>
                <span className="rounded bg-white/[0.06] border border-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#9CA3AF]">
                  ERP
                </span>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => (mobileOpen ? setMobileOpen(false) : toggleCollapsed())}
            className="rounded-md p-1 text-[#6B7280] hover:bg-white/[0.06] hover:text-[#F3F4F6] shrink-0"
            title={collapsed ? 'Expand sidebar ([)' : 'Collapse sidebar ([)'}
          >
            {mobileOpen ? (
              <X className="w-4 h-4" />
            ) : collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
          {navGroups.map((group) => {
            const visibleItems = group.items.filter((i) => i.show !== false);
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.title} className="space-y-0.5">
                {(!collapsed || mobileOpen) && (
                  <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    {group.title}
                  </div>
                )}
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileOpen(false)}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        `relative group flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                          collapsed && !mobileOpen ? 'justify-center px-0' : ''
                        } ${
                          isActive
                            ? 'bg-[#1A1F29] text-[#F3F4F6]'
                            : 'text-[#9CA3AF] hover:bg-white/[0.04] hover:text-[#F3F4F6]'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && (
                            <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r bg-[#3B82F6]" />
                          )}
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? 'text-[#60A5FA]' : 'text-[#6B7280] group-hover:text-[#9CA3AF]'
                            }`}
                            strokeWidth={1.75}
                          />
                          {(!collapsed || mobileOpen) && (
                            <span className="truncate">{item.label}</span>
                          )}
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* Quiet Sidebar Footer Workspace Card */}
        <div className="border-t border-white/[0.07] p-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setUpdatesOpen(true)}
            title="Workspace & Software Updates"
            className={`w-full flex items-center rounded-md border border-white/[0.07] bg-[#141820] hover:border-white/[0.14] transition-colors ${
              collapsed && !mobileOpen ? 'justify-center p-2' : 'justify-between px-2.5 py-2'
            }`}
          >
            {collapsed && !mobileOpen ? (
              <div className="relative">
                <Download className="w-4 h-4 text-[#9CA3AF]" />
                {updateStatus?.updateAvailable && (
                  <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-[#3B82F6]" />
                )}
              </div>
            ) : (
              <>
                <div className="text-left min-w-0">
                  <div className="text-xs font-medium text-[#F3F4F6] capitalize truncate">
                    {licenseStatus?.mode === 'trial'
                      ? 'Professional Trial'
                      : `${licenseTier || 'single'} Tier`}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#6B7280] mt-0.5">
                    <span>v{appVersion}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 font-sans">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          syncState === 'synced'
                            ? 'bg-emerald-400'
                            : syncState === 'syncing'
                              ? 'bg-amber-400'
                              : 'bg-rose-400'
                        }`}
                      />
                      <span>
                        {syncState === 'synced'
                          ? 'Synced'
                          : syncState === 'syncing'
                            ? 'Syncing'
                            : 'Offline'}
                      </span>
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {updateStatus?.updateAvailable && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#3B82F6]"
                      title="Update available"
                    />
                  )}
                  <Download className="w-3.5 h-3.5 text-[#6B7280]" />
                </div>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Tier-2 Sticky Blurred Top Bar */}
        <header className="h-[52px] shrink-0 sticky top-0 z-20 border-b border-white/[0.07] bg-[#090B0F]/80 backdrop-blur-md px-4 flex items-center justify-between gap-3">
          {/* Left: Sidebar Toggle + Dynamic Breadcrumb */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#F3F4F6]"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 text-[13px] min-w-0">
              <span className="hidden sm:inline text-[#6B7280] font-medium whitespace-nowrap">
                {brandDisplay}
              </span>
              <span className="hidden sm:inline text-[#6B7280]">/</span>
              <span className="font-semibold text-[#F3F4F6] truncate">{currentTitle}</span>
            </div>
          </div>

          {/* Center: Global Search / Command Palette Trigger */}
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="hidden sm:flex items-center justify-between gap-3 w-[260px] md:w-[320px] lg:w-[400px] h-8 rounded-md border border-white/[0.1] bg-[#141820]/90 px-3 text-[13px] text-[#6B7280] hover:border-white/[0.18] hover:text-[#9CA3AF] transition-colors"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Search records, modules, actions...</span>
            </span>
            <kbd className="rounded border border-white/[0.1] bg-[#0F1218] px-1.5 py-0.5 font-mono text-[10px] text-[#9CA3AF] shrink-0">
              Ctrl+K
            </kbd>
          </button>

          {/* Right: Quick Create, Notifications, Help, Profile Dropdown */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="sm:hidden rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#F3F4F6]"
              title="Search (Ctrl+K)"
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Quick Create Dropdown */}
            <div className="relative">
              <Button
                variant="primary"
                size="xs"
                onClick={() => {
                  setQuickNewOpen((v) => !v);
                  setNotifOpen(false);
                  setProfileOpen(false);
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden md:inline">New</span>
                <ChevronDown className="w-3 h-3 opacity-80" />
              </Button>
              {quickNewOpen && (
                <div className="glass-tier-2 absolute right-0 mt-1.5 w-48 rounded-xl p-1.5 z-50 space-y-0.5">
                  {[
                    { label: 'Sales Order', to: '/sales-orders?new=1' },
                    { label: 'Purchase Order', to: '/purchase-orders?new=1' },
                    { label: 'Client Quote', to: '/quotes?new=1' },
                    { label: 'Client Account', to: '/clients?new=1' },
                    { label: 'Project', to: '/projects?new=1' },
                  ].map((item) => (
                    <button
                      key={item.to}
                      type="button"
                      onClick={() => {
                        setQuickNewOpen(false);
                        navigate(item.to);
                      }}
                      className="w-full flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[#F3F4F6] hover:bg-[#222834]"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#3B82F6]" />
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Notifications Bell Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setQuickNewOpen(false);
                  setProfileOpen(false);
                }}
                className="relative rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#F3F4F6]"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {updateStatus?.updateAvailable && (
                  <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[#3B82F6]" />
                )}
              </button>
              {notifOpen && (
                <div className="glass-tier-2 absolute right-0 mt-1.5 w-80 rounded-xl p-3 z-50 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#F3F4F6]">Notifications</span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        navigate('/notifications');
                      }}
                      className="text-[11px] text-[#3B82F6] hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  {updateStatus?.updateAvailable && updateStatus.latestRelease && (
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        setUpdatesOpen(true);
                      }}
                      className="w-full text-left rounded-md border border-[rgba(59,130,246,0.28)] bg-[rgba(59,130,246,0.1)] p-2 text-xs"
                    >
                      <div className="font-medium text-[#60A5FA]">
                        Release v{updateStatus.latestRelease.version} available
                      </div>
                      <div className="text-[11px] text-[#9CA3AF] mt-0.5">
                        Click to view release notes and install.
                      </div>
                    </button>
                  )}
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <div className="py-4 text-center text-xs text-[#6B7280]">
                        All caught up. No new alerts.
                      </div>
                    ) : (
                      notifications.slice(0, 5).map((n) => (
                        <div
                          key={n.id}
                          className="rounded-md border border-white/[0.06] bg-[#141820] p-2 text-xs"
                        >
                          <div className="font-medium text-[#F3F4F6]">{n.title}</div>
                          <div className="text-[11px] text-[#9CA3AF] mt-0.5 line-clamp-2">
                            {n.message}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Help Trigger */}
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#F3F4F6]"
              title="Keyboard Shortcuts & Help"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            {/* User Profile Chip + Dropdown */}
            <div className="relative pl-1">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setQuickNewOpen(false);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-md border border-white/[0.08] bg-[#141820] px-2 py-1 hover:border-white/[0.16] transition-colors"
              >
                <span className="h-5 w-5 rounded-full bg-[rgba(59,130,246,0.18)] border border-[rgba(59,130,246,0.35)] text-[#60A5FA] text-[10px] font-semibold flex items-center justify-center">
                  {getInitials(user?.fullName)}
                </span>
                <span className="hidden lg:flex items-center gap-1.5 text-xs">
                  <span className="font-medium text-[#F3F4F6]">
                    {user?.fullName || 'Administrator'}
                  </span>
                  <span className="text-[#6B7280] font-mono text-[11px]">
                    {user?.role || 'CEO'}
                  </span>
                </span>
                <ChevronDown className="w-3 h-3 text-[#6B7280]" />
              </button>

              {profileOpen && (
                <div className="glass-tier-2 absolute right-0 mt-1.5 w-56 rounded-xl p-1.5 z-50 space-y-1">
                  <div className="px-2.5 py-2 border-b border-white/[0.07]">
                    <div className="text-xs font-semibold text-[#F3F4F6]">
                      {user?.fullName || 'Administrator'}
                    </div>
                    <div className="text-[11px] text-[#6B7280] truncate">
                      {user?.email || user?.username || 'signed-in user'} · {role}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      navigate('/settings');
                    }}
                    className="w-full flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[#F3F4F6] hover:bg-[#222834]"
                  >
                    <Settings className="w-3.5 h-3.5 text-[#9CA3AF]" />
                    <span>Workspace Settings</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      setUpdatesOpen(true);
                    }}
                    className="w-full flex items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs text-[#F3F4F6] hover:bg-[#222834]"
                  >
                    <span className="flex items-center gap-2">
                      <Download className="w-3.5 h-3.5 text-[#9CA3AF]" />
                      <span>Software Updates</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#6B7280]">v{appVersion}</span>
                  </button>
                  <div className="border-t border-white/[0.07] pt-1.5 px-2 pb-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280] mb-1">
                      Surface Theme
                    </div>
                    <div className="grid grid-cols-3 gap-1 rounded-md border border-white/[0.08] bg-[#141820] p-0.5">
                      {(
                        [
                          { id: 'dark', label: 'Obsidian', Icon: Moon },
                          { id: 'light', label: 'Daylight', Icon: Sun },
                          { id: 'system', label: 'Auto', Icon: Monitor },
                        ] as const
                      ).map(({ id, label, Icon }) => {
                        const active = theme === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setTheme(id)}
                            className={`flex items-center justify-center gap-1 rounded-[5px] py-1 text-[11px] font-medium transition-colors ${
                              active
                                ? 'bg-[#222834] text-[#F3F4F6]'
                                : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                            }`}
                          >
                            <Icon className="w-3 h-3" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="border-t border-white/[0.07] pt-1">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[#F87171] hover:bg-[rgba(239,68,68,0.12)]"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* License Read-Only or Warning Banner */}
        {isReadOnly && (
          <div
            role="status"
            className="shrink-0 border-b border-[rgba(239,68,68,0.3)] bg-[rgba(239,68,68,0.12)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#FECACA]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-[#F87171] shrink-0" />
              <span className="font-medium">
                Read-only mode: {readOnlyReason || licenseStatus?.message || 'An active license is required to edit or create records.'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button variant="secondary" size="xs" disabled={checkingLicense} onClick={handleCheckLicenseNow}>
                <RefreshCw className={`w-3 h-3 ${checkingLicense ? 'animate-spin' : ''}`} />
                {checkingLicense ? 'Checking...' : 'Check license now'}
              </Button>
              <Button variant="primary" size="xs" onClick={() => setLicenseModalOpen(true)}>
                Enter License Key
              </Button>
            </div>
          </div>
        )}
        {!isReadOnly && licenseWarningBanner && (
          <div
            role="status"
            className="shrink-0 border-b border-[rgba(245,158,11,0.3)] bg-[rgba(245,158,11,0.12)] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#FDE68A]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-[#FBBF24] shrink-0" />
              <span>{licenseWarningBanner}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button variant="secondary" size="xs" disabled={checkingLicense} onClick={handleCheckLicenseNow}>
                <RefreshCw className={`w-3 h-3 ${checkingLicense ? 'animate-spin' : ''}`} />
                {checkingLicense ? 'Checking...' : 'Check license now'}
              </Button>
              <Button variant="ghost" size="xs" onClick={() => navigate('/settings?tab=license')}>
                Manage License
              </Button>
            </div>
          </div>
        )}

        {/* Scrollable Workspace Canvas */}
        <main className="app-main">
          <div className="app-content">
            <Outlet />
          </div>
        </main>
      </div>

      {/* License Activation Modal */}
      <LicenseActivationModal open={licenseModalOpen} onClose={() => setLicenseModalOpen(false)} />

      {/* Upgrade / Plan Limit Prompt Modal */}
      {upgradePrompt && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/65 p-4"
          role="dialog"
          aria-modal="true"
          onClick={clearUpgradePrompt}
        >
          <div
            className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[#F3F4F6]">
                  {upgradePrompt.code === 'READ_ONLY_MODE'
                    ? 'Workspace in Read-Only Mode'
                    : upgradePrompt.code === 'LIMIT_REACHED'
                      ? 'Plan Limit Reached'
                      : 'Feature Requires Upgrade'}
                </h3>
                <p className="text-xs text-[#9CA3AF]">{upgradePrompt.message}</p>
              </div>
              <button
                type="button"
                onClick={clearUpgradePrompt}
                aria-label="Close upgrade prompt"
                className="rounded-md p-1 text-[#9CA3AF] hover:text-[#F3F4F6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(upgradePrompt.limit || upgradePrompt.requiredTier || upgradePrompt.feature) && (
              <div className="rounded-lg border border-white/[0.08] bg-[#141820] px-3.5 py-2.5 text-xs space-y-1 text-[#D1D5DB]">
                {upgradePrompt.limit && (
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">Limit</span>
                    <span className="font-mono">{upgradePrompt.limit}</span>
                  </div>
                )}
                {upgradePrompt.current !== undefined && upgradePrompt.max !== undefined && (
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">Current usage</span>
                    <span className="font-mono tabular-nums">
                      {upgradePrompt.current} / {upgradePrompt.max}
                    </span>
                  </div>
                )}
                {upgradePrompt.feature && (
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">Feature</span>
                    <span className="font-mono">{upgradePrompt.feature}</span>
                  </div>
                )}
                {upgradePrompt.requiredTier && (
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">Available on</span>
                    <span className="font-semibold capitalize text-[#60A5FA]">{upgradePrompt.requiredTier}</span>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={clearUpgradePrompt}>
                Dismiss
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  clearUpgradePrompt();
                  navigate('/settings?tab=license');
                }}
              >
                License Settings
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  clearUpgradePrompt();
                  setLicenseModalOpen(true);
                }}
              >
                Enter License Key
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Ctrl+K Command Palette */}
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onToggleSidebar={toggleCollapsed}
        onOpenUpdates={() => setUpdatesOpen(true)}
        onOpenQuickScan={() => setQuickScanOpen(true)}
      />

      {/* Quick Stock Adjust / Barcode Scan Modal */}
      <QuickScanModal open={quickScanOpen} onClose={() => setQuickScanOpen(false)} />

      {/* Bottom-right Toast Stack with Undo support */}
      <ToastProvider />

      {/* Quick Help & Shortcuts Modal */}
      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-semibold text-[#F3F4F6]">
                {brandDisplay} — Keyboard Shortcuts
              </h3>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="rounded-md p-1 text-[#9CA3AF] hover:text-[#F3F4F6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs text-[#9CA3AF]">
              <div className="flex items-center justify-between rounded-md border border-white/[0.07] bg-[#141820] px-3 py-2">
                <span>Open Command Palette</span>
                <kbd className="font-mono text-[#F3F4F6] bg-[#0F1218] px-1.5 py-0.5 rounded border border-white/[0.1]">
                  Ctrl / Cmd + K
                </kbd>
              </div>
              <div className="flex items-center justify-between rounded-md border border-white/[0.07] bg-[#141820] px-3 py-2">
                <span>Collapse / Expand Sidebar</span>
                <kbd className="font-mono text-[#F3F4F6] bg-[#0F1218] px-1.5 py-0.5 rounded border border-white/[0.1]">
                  [
                </kbd>
              </div>
              <div className="flex items-center justify-between rounded-md border border-white/[0.07] bg-[#141820] px-3 py-2">
                <span>Close Drawers &amp; Modals</span>
                <kbd className="font-mono text-[#F3F4F6] bg-[#0F1218] px-1.5 py-0.5 rounded border border-white/[0.1]">
                  Esc
                </kbd>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setHelpOpen(false);
                  navigate('/help');
                }}
              >
                Documentation
              </Button>
              <Button variant="primary" onClick={() => setHelpOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Application Updates Modal */}
      {updatesOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setUpdatesOpen(false)}
        >
          <div
            className="glass-tier-2 max-w-xl w-full rounded-xl p-5 space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2.5">
                <Download className="w-4 h-4 text-[#3B82F6]" />
                <div>
                  <h3 className="text-sm font-semibold text-[#F3F4F6]">Application Updates</h3>
                  <p className="text-xs text-[#9CA3AF] font-mono tabular-nums">
                    Installed version v{appVersion}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUpdatesOpen(false)}
                className="rounded-md p-1 text-[#9CA3AF] hover:text-[#F3F4F6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-[10px] border border-white/[0.08] bg-[#141820] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {updateStatus?.updateAvailable ? (
                    <Badge tone="info">Update Available</Badge>
                  ) : updateStatus?.status === 'error' ? (
                    <Badge tone="warning">
                      <AlertCircle className="w-3 h-3" /> Check Unavailable
                    </Badge>
                  ) : (
                    <Badge tone="success">
                      <CheckCircle2 className="w-3 h-3" />
                      {updateStatus?.status === 'no-releases' ? 'No Releases Yet' : 'Up to Date'}
                    </Badge>
                  )}
                  {updateStatus?.checkedAt && (
                    <span className="text-[11px] text-[#6B7280] font-mono tabular-nums">
                      Checked {new Date(updateStatus.checkedAt).toLocaleTimeString()}
                    </span>
                  )}
                </div>
                <Button
                  variant="secondary"
                  size="xs"
                  disabled={checkingUpdates}
                  onClick={() => checkForUpdates(true)}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdates ? 'animate-spin' : ''}`} />
                  {checkingUpdates ? 'Checking...' : 'Check Now'}
                </Button>
              </div>
              <p className="text-xs text-[#9CA3AF]">
                {updateStatus?.message || 'Click Check Now to fetch the latest release.'}
              </p>
            </div>

            {updateStatus?.latestRelease && (
              <div className="p-3.5 rounded-[10px] border border-white/[0.08] bg-[#141820] space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#F3F4F6]">
                      {updateStatus.latestRelease.name || `Release v${updateStatus.latestRelease.version}`}
                    </div>
                    <div className="text-[11px] text-[#9CA3AF]">
                      Tag <span className="font-mono">{updateStatus.latestRelease.tagName}</span>
                      {updateStatus.latestRelease.publishedAt
                        ? ` · Published ${new Date(updateStatus.latestRelease.publishedAt).toLocaleDateString()}`
                        : ''}
                    </div>
                  </div>
                  {updateStatus.latestRelease.prerelease && (
                    <Badge tone="warning">Pre-release</Badge>
                  )}
                </div>

                {updateStatus.latestRelease.notes && (
                  <pre className="text-xs text-[#9CA3AF] whitespace-pre-wrap font-sans bg-[#0F1218] p-3 rounded-md max-h-40 overflow-y-auto border border-white/[0.07]">
                    {updateStatus.latestRelease.notes}
                  </pre>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {desktopUpdater?.isDesktop && desktopUpdater.downloadAndInstall && updateStatus.updateAvailable && (
                    <Button
                      variant="primary"
                      size="xs"
                      disabled={installingDesktop}
                      onClick={async () => {
                        setInstallingDesktop(true);
                        try {
                          const res = await desktopUpdater.downloadAndInstall?.();
                          if (res?.blocked) {
                            showToast(res.message || 'Activate or renew your license before installing updates.', 'warning');
                          } else {
                            showToast(res?.message || 'Downloading and installing update...', 'info');
                          }
                        } catch (err: any) {
                          showToast(err?.message || 'Desktop auto-install failed', 'error');
                        } finally {
                          setInstallingDesktop(false);
                        }
                      }}
                    >
                      <Download className="w-3.5 h-3.5" />
                      {installingDesktop ? 'Installing...' : 'Install & Restart'}
                    </Button>
                  )}

                  {updateStatus.latestRelease.exeAsset && (
                    <a
                      href={updateStatus.latestRelease.exeAsset.downloadUrl}
                      download={updateStatus.latestRelease.exeAsset.name}
                      className="app-button-primary text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Installer (.exe
                      {formatFileSize(updateStatus.latestRelease.exeAsset.size)
                        ? ` · ${formatFileSize(updateStatus.latestRelease.exeAsset.size)}`
                        : ''})
                    </a>
                  )}

                  {updateStatus.latestRelease.portableAsset && (
                    <a
                      href={updateStatus.latestRelease.portableAsset.downloadUrl}
                      download={updateStatus.latestRelease.portableAsset.name}
                      className="app-button-secondary text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Portable .exe
                    </a>
                  )}

                  <a
                    href={updateStatus.latestRelease.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="app-button-ghost text-xs"
                  >
                    Release Notes <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            )}

            <div className="flex justify-between items-center pt-1">
              <Button
                variant="secondary"
                onClick={() => {
                  setUpdatesOpen(false);
                  navigate('/settings?tab=updates');
                }}
              >
                Update Settings &amp; History
              </Button>
              <Button variant="ghost" onClick={() => setUpdatesOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const Layout = AppShell;
