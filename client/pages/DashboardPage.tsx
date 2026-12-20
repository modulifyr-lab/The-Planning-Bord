import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  DollarSign,
  EyeOff,
  FileWarning,
  FolderKanban,
  Layers,
  Package,
  Radio,
  RotateCcw,
  Send,
  ShoppingCart,
  SlidersHorizontal,
  TrendingUp,
  Users,
  Wrench,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { api, buildSseUrl, formatCurrency } from '../lib/api';
import { Badge, Button, Tabs } from '../components/ui/Primitives';
import { ErpDrawer } from '../components/erp/ErpDrawer';
import { EmployeeHomeView } from '../components/erp/EmployeeHomeView';
import type {
  AuditLogItem,
  DashboardKpiConfig,
  MonthlyFinancialPoint,
  Product,
  Project,
  SalesOrder,
} from '../../server/types';

interface DashboardPayload {
  stats: {
    totalProducts: number;
    totalInventoryUnits: number;
    inventoryValue: number;
    lowStockItems: number;
    activeProjects: number;
    inProgressProjects: number;
    totalProjects: number;
    totalEmployees: number;
    totalRevenue: number;
    netProfit: number;
    totalSales: number;
    inventoryTurnover: number;
    turnoverTrend: number;
    totalServices: number;
    totalClients: number;
    billableHours: number;
    billableUtilization: number;
    averageProjectMargin: number;
    resourceAvailabilityRate: number;
    contractsExpiringSoon: number;
    outstandingInvoices: number;
    outstandingInvoicesCount: number;
    pipelineValue: number;
  };
  lowStockProducts: Product[];
  cashflow: { label: string; value: number }[];
  monthlyFinancials: MonthlyFinancialPoint[];
  recentActivity: AuditLogItem[];
}

interface KpiDefinition {
  id: string;
  label: string;
  scope: 'all' | 'product' | 'service';
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  getValue: (stats: DashboardPayload['stats']) => string;
  getDelta: (stats: DashboardPayload['stats']) => { label: string; tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral' };
  getSubmetric: (stats: DashboardPayload['stats']) => string;
}

const DEFAULT_KPI_ORDER = [
  'revenue',
  'profit',
  'inventory_levels',
  'pipeline',
  'active_projects',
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
];

const DEFAULT_HIDDEN_KPIS = [
  'active_projects',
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
];

const KPI_REGISTRY: KpiDefinition[] = [
  {
    id: 'revenue',
    label: 'Total Revenue',
    scope: 'all',
    to: '/finance',
    icon: DollarSign,
    getValue: (s) => formatCurrency(s.totalRevenue),
    getDelta: (s) => {
      const margin = s.totalRevenue > 0 ? Math.round((s.netProfit / s.totalRevenue) * 100) : 0;
      return { label: `${margin}% margin`, tone: 'success' };
    },
    getSubmetric: (s) => `${s.totalSales} recorded sales`,
  },
  {
    id: 'profit',
    label: 'Net Profit',
    scope: 'all',
    to: '/finance',
    icon: TrendingUp,
    getValue: (s) => formatCurrency(s.netProfit),
    getDelta: (s) => ({ label: `${(s.averageProjectMargin * 100).toFixed(1)}% avg`, tone: s.netProfit >= 0 ? 'success' : 'danger' }),
    getSubmetric: () => 'After operating expenses',
  },
  {
    id: 'inventory_levels',
    label: 'Inventory Value',
    scope: 'product',
    to: '/inventory',
    icon: Package,
    getValue: (s) => formatCurrency(s.inventoryValue),
    getDelta: (s) => ({
      label: s.lowStockItems > 0 ? `${s.lowStockItems} low` : 'Healthy',
      tone: s.lowStockItems > 0 ? 'warning' : 'success',
    }),
    getSubmetric: (s) => `${s.totalInventoryUnits.toLocaleString()} units · ${s.totalProducts} SKUs`,
  },
  {
    id: 'pipeline',
    label: 'Open CRM Pipeline',
    scope: 'all',
    to: '/crm-pipeline',
    icon: BarChart3,
    getValue: (s) => formatCurrency(s.pipelineValue),
    getDelta: (s) => ({ label: `${s.totalClients} clients`, tone: 'info' }),
    getSubmetric: () => 'Weighted deal opportunities',
  },
  {
    id: 'active_projects',
    label: 'Active Projects',
    scope: 'all',
    to: '/projects',
    icon: FolderKanban,
    getValue: (s) => String(s.activeProjects),
    getDelta: (s) => ({ label: `${s.inProgressProjects} active`, tone: 'info' }),
    getSubmetric: (s) => `${s.totalProjects} total projects`,
  },
  {
    id: 'lowstock',
    label: 'Low Stock Alerts',
    scope: 'product',
    to: '/inventory',
    icon: AlertTriangle,
    getValue: (s) => String(s.lowStockItems),
    getDelta: (s) => ({ label: s.lowStockItems > 0 ? 'Action needed' : 'Nominal', tone: s.lowStockItems > 0 ? 'danger' : 'success' }),
    getSubmetric: () => 'SKUs at or below minimum',
  },
  {
    id: 'clients',
    label: 'Total Clients',
    scope: 'service',
    to: '/clients',
    icon: Briefcase,
    getValue: (s) => String(s.totalClients),
    getDelta: () => ({ label: 'Active', tone: 'neutral' }),
    getSubmetric: (s) => `${formatCurrency(s.pipelineValue)} open pipeline`,
  },
  {
    id: 'employees',
    label: 'Active Employees',
    scope: 'all',
    to: '/employees',
    icon: Users,
    getValue: (s) => String(s.totalEmployees),
    getDelta: (s) => ({ label: `${Math.round(s.resourceAvailabilityRate * 100)}% avail`, tone: 'success' }),
    getSubmetric: () => 'Headcount capacity',
  },
  {
    id: 'utilization',
    label: 'Billable Utilization',
    scope: 'service',
    to: '/time-tracking',
    icon: Clock,
    getValue: (s) => `${(s.billableUtilization * 100).toFixed(1)}%`,
    getDelta: (s) => ({ label: `${s.billableHours.toFixed(0)}h`, tone: 'info' }),
    getSubmetric: () => 'Team logged billable ratio',
  },
  {
    id: 'products',
    label: 'Product SKUs',
    scope: 'product',
    to: '/inventory',
    icon: Layers,
    getValue: (s) => String(s.totalProducts),
    getDelta: (s) => ({ label: `${s.totalInventoryUnits} units`, tone: 'neutral' }),
    getSubmetric: () => 'Catalog stock items',
  },
  {
    id: 'sales',
    label: 'Sales Count',
    scope: 'all',
    to: '/sales-orders',
    icon: BarChart3,
    getValue: (s) => String(s.totalSales),
    getDelta: () => ({ label: 'Orders', tone: 'info' }),
    getSubmetric: () => 'Direct sales & orders',
  },
  {
    id: 'turnover',
    label: 'Inventory Turnover',
    scope: 'product',
    to: '/inventory',
    icon: TrendingUp,
    getValue: (s) => `${s.inventoryTurnover.toFixed(1)}x`,
    getDelta: (s) => ({
      label: `${s.turnoverTrend >= 0 ? '+' : '-'}${Math.abs(s.turnoverTrend * 100).toFixed(1)}%`,
      tone: s.turnoverTrend >= 0 ? 'success' : 'warning',
    }),
    getSubmetric: () => 'Monthly stock velocity',
  },
  {
    id: 'services',
    label: 'Active Services',
    scope: 'service',
    to: '/services',
    icon: Wrench,
    getValue: (s) => String(s.totalServices),
    getDelta: () => ({ label: 'Catalog', tone: 'neutral' }),
    getSubmetric: () => 'Billable offerings',
  },
  {
    id: 'billable',
    label: 'Billable Hours',
    scope: 'service',
    to: '/time-tracking',
    icon: Clock,
    getValue: (s) => s.billableHours.toFixed(1),
    getDelta: (s) => ({ label: `${(s.billableUtilization * 100).toFixed(0)}%`, tone: 'info' }),
    getSubmetric: () => 'Logged client hours',
  },
  {
    id: 'contracts',
    label: 'Expiring Contracts',
    scope: 'service',
    to: '/contracts',
    icon: FileWarning,
    getValue: (s) => String(s.contractsExpiringSoon),
    getDelta: (s) => ({ label: s.contractsExpiringSoon > 0 ? 'Review' : 'Clear', tone: s.contractsExpiringSoon > 0 ? 'warning' : 'success' }),
    getSubmetric: () => 'Renewal window',
  },
  {
    id: 'outstanding_invoices',
    label: 'Outstanding AR',
    scope: 'all',
    to: '/finance',
    icon: DollarSign,
    getValue: (s) => formatCurrency(s.outstandingInvoices),
    getDelta: (s) => ({ label: `${s.outstandingInvoicesCount} open`, tone: s.outstandingInvoicesCount > 0 ? 'warning' : 'success' }),
    getSubmetric: () => 'Unpaid client invoices',
  },
];

function mergeKpiOrder(savedOrder?: string[]): string[] {
  const base = Array.isArray(savedOrder) ? savedOrder.filter((id) => KPI_REGISTRY.some((k) => k.id === id)) : [];
  for (const kpi of KPI_REGISTRY) {
    if (!base.includes(kpi.id)) base.push(kpi.id);
  }
  return base;
}

const FinancialTooltip: React.FC<{ active?: boolean; payload?: any[]; label?: string }> = ({
  active,
  payload,
  label,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="glass-tier-2 rounded-[10px] px-3 py-2 text-xs space-y-1">
      <div className="font-semibold text-[#F3F4F6]">{label} 2026</div>
      {payload.map((entry) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[#9CA3AF]">
            <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: entry.color }} />
            {entry.name}
          </span>
          <span className="font-mono font-semibold tabular-nums text-[#F3F4F6]">
            {formatCurrency(entry.value)}
          </span>
        </div>
      ))}
    </div>
  );
};

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    user,
    businessType,
    companyProfile,
    networkStatus,
    dataVersion,
    hasPermission,
    hiddenDashboardWidgets,
    dashboardKpiConfig,
    refreshBootstrap,
    showToast,
  } = useApp();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [salesOrders, setSalesOrders] = useState<SalesOrder[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [editMode, setEditMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hiddenWidgets, setHiddenWidgets] = useState<string[]>(hiddenDashboardWidgets);
  const [kpiOrder, setKpiOrder] = useState<string[]>(() => mergeKpiOrder(dashboardKpiConfig?.order));
  const [showSubmetrics, setShowSubmetrics] = useState<boolean>(dashboardKpiConfig?.showSubmetrics ?? true);

  const [chartWindow, setChartWindow] = useState<'6m' | '12m'>('12m');
  const [visibleSeries, setVisibleSeries] = useState({
    revenue: true,
    expenses: true,
    netProfit: true,
  });

  const [feedTab, setFeedTab] = useState<'orders' | 'projects' | 'alerts'>('orders');
  const [drawerItem, setDrawerItem] = useState<{
    type: 'order' | 'project' | 'product';
    title: string;
    subtitle: string;
    status: string;
    fields: { label: string; value: string }[];
    to: string;
  } | null>(null);

  const [activityItems, setActivityItems] = useState<AuditLogItem[]>([]);
  const [activityCategory, setActivityCategory] = useState<string>('all');
  const [streamConnected, setStreamConnected] = useState<boolean>(false);
  const [noteInput, setNoteInput] = useState<string>('');
  const [postingNote, setPostingNote] = useState<boolean>(false);

  useEffect(() => {
    try {
      const cached = localStorage.getItem('tpb_dashboard_kpi_state');
      if (cached) {
        const parsed = JSON.parse(cached) as { hidden?: string[]; config?: DashboardKpiConfig };
        if (Array.isArray(parsed.hidden)) setHiddenWidgets(parsed.hidden);
        if (parsed.config?.order) setKpiOrder(mergeKpiOrder(parsed.config.order));
        if (typeof parsed.config?.showSubmetrics === 'boolean') setShowSubmetrics(parsed.config.showSubmetrics);
        return;
      }
    } catch {
      // ignore malformed localStorage
    }
    setHiddenWidgets(hiddenDashboardWidgets);
    setKpiOrder(mergeKpiOrder(dashboardKpiConfig?.order));
    setShowSubmetrics(dashboardKpiConfig?.showSubmetrics ?? true);
  }, [hiddenDashboardWidgets, dashboardKpiConfig]);

  useEffect(() => {
    Promise.all([
      api<DashboardPayload>('/api/dashboard'),
      api<SalesOrder[]>('/api/sales-orders').catch(() => []),
      api<Project[]>('/api/projects').catch(() => []),
    ])
      .then(([dash, soList, projList]) => {
        setData(dash);
        setSalesOrders(soList);
        setProjects(projList);
        if (Array.isArray(dash.recentActivity)) {
          setActivityItems((prev) => (prev.length > 0 ? prev : dash.recentActivity));
        }
      })
      .catch((e) => showToast(e.message, 'error'));
  }, [showToast, dataVersion]);

  useEffect(() => {
    const sseUrl = buildSseUrl('/api/activity/stream');
    const source = new EventSource(sseUrl);
    const handleInit = (e: MessageEvent) => {
      try {
        setActivityItems(JSON.parse(e.data) as AuditLogItem[]);
        setStreamConnected(true);
      } catch {
        // ignore
      }
    };
    const handleActivity = (e: MessageEvent) => {
      try {
        const entry = JSON.parse(e.data) as AuditLogItem;
        setActivityItems((prev) => (prev.some((x) => x.id === entry.id) ? prev : [entry, ...prev].slice(0, 30)));
      } catch {
        // ignore
      }
    };
    source.onopen = () => setStreamConnected(true);
    source.onerror = () => setStreamConnected(false);
    source.addEventListener('init', handleInit as EventListener);
    source.addEventListener('activity', handleActivity as EventListener);
    return () => {
      source.removeEventListener('init', handleInit as EventListener);
      source.removeEventListener('activity', handleActivity as EventListener);
      source.close();
    };
  }, [user?.id, networkStatus?.config.mode, networkStatus?.config.remoteServerUrl]);

  const isProduct = businessType === 'product-only' || businessType === 'both';
  const isService = businessType === 'service-only' || businessType === 'both';

  const scopedKpis = useMemo(() => {
    const map = new Map(KPI_REGISTRY.map((k) => [k.id, k]));
    return kpiOrder
      .map((id) => map.get(id))
      .filter((k): k is KpiDefinition => {
        if (!k) return false;
        if (k.scope === 'product' && !isProduct) return false;
        if (k.scope === 'service' && !isService) return false;
        return true;
      });
  }, [kpiOrder, isProduct, isService]);

  const visibleKpis = useMemo(
    () => scopedKpis.filter((k) => !hiddenWidgets.includes(k.id)),
    [scopedKpis, hiddenWidgets]
  );

  const chartData = useMemo(() => {
    const all = data?.monthlyFinancials || [];
    return chartWindow === '6m' ? all.slice(-6) : all;
  }, [data?.monthlyFinancials, chartWindow]);

  const chartTotals = useMemo(() => {
    const revenue = chartData.reduce((sum, pt) => sum + pt.revenue, 0);
    const expenses = chartData.reduce((sum, pt) => sum + pt.expenses, 0);
    return { revenue, expenses, netProfit: revenue - expenses };
  }, [chartData]);

  const filteredActivity = useMemo(() => {
    if (activityCategory === 'all') return activityItems.slice(0, 7);
    return activityItems
      .filter((item) => item.category.toLowerCase() === activityCategory)
      .slice(0, 7);
  }, [activityItems, activityCategory]);

  const toggleWidget = (id: string) => {
    setHiddenWidgets((prev) => (prev.includes(id) ? prev.filter((w) => w !== id) : [...prev, id]));
  };

  const moveKpi = (id: string, direction: -1 | 1) => {
    setKpiOrder((prev) => {
      const visibleIds = prev.filter((item) => {
        const def = KPI_REGISTRY.find((k) => k.id === item);
        if (!def) return false;
        if (def.scope === 'product' && !isProduct) return false;
        if (def.scope === 'service' && !isService) return false;
        return !hiddenWidgets.includes(item);
      });
      const visIdx = visibleIds.indexOf(id);
      const targetVisIdx = visIdx + direction;
      if (visIdx === -1 || targetVisIdx < 0 || targetVisIdx >= visibleIds.length) return prev;
      const swapId = visibleIds[targetVisIdx];
      const next = [...prev];
      const idxA = next.indexOf(id);
      const idxB = next.indexOf(swapId);
      [next[idxA], next[idxB]] = [next[idxB], next[idxA]];
      return next;
    });
  };

  const applyPreset = (preset: 'executive' | 'finance' | 'operations' | 'all') => {
    const allIds = KPI_REGISTRY.map((k) => k.id);
    if (preset === 'all') {
      setHiddenWidgets([]);
      setKpiOrder(mergeKpiOrder(DEFAULT_KPI_ORDER));
      return;
    }
    if (preset === 'finance') {
      const keep = ['revenue', 'profit', 'outstanding_invoices', 'pipeline'];
      setHiddenWidgets(allIds.filter((id) => !keep.includes(id)));
      setKpiOrder(mergeKpiOrder(keep));
      return;
    }
    if (preset === 'operations') {
      const keep = ['inventory_levels', 'lowstock', 'active_projects', 'employees'];
      setHiddenWidgets(allIds.filter((id) => !keep.includes(id)));
      setKpiOrder(mergeKpiOrder(keep));
      return;
    }
    setHiddenWidgets(DEFAULT_HIDDEN_KPIS);
    setKpiOrder(mergeKpiOrder(DEFAULT_KPI_ORDER));
  };

  const saveCustomization = async () => {
    setSaving(true);
    const config: DashboardKpiConfig = { order: kpiOrder, showSubmetrics };
    try {
      localStorage.setItem('tpb_dashboard_kpi_state', JSON.stringify({ hidden: hiddenWidgets, config }));
      await api('/api/system/settings', {
        method: 'PUT',
        body: JSON.stringify({ hiddenDashboardWidgets: hiddenWidgets, dashboardKpiConfig: config }),
      });
      await refreshBootstrap();
      showToast('Dashboard KPI layout saved', 'success');
      setEditMode(false);
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const postTeamUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = noteInput.trim();
    if (!text) return;
    setPostingNote(true);
    try {
      await api('/api/activity', {
        method: 'POST',
        body: JSON.stringify({
          userName: user?.fullName || 'Team Member',
          action: 'NOTE',
          category: 'Projects',
          entity: 'Team Feed',
          details: text,
        }),
      });
      setNoteInput('');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setPostingNote(false);
    }
  };

  const stats = data?.stats;

  if (user?.role === 'Employee' && !hasPermission('viewMargins')) {
    return <EmployeeHomeView />;
  }

  const isBrandNewWorkspace = Boolean(
    stats &&
      stats.totalProducts === 0 &&
      stats.totalServices === 0 &&
      stats.totalClients === 0 &&
      stats.totalSales === 0
  );

  const quickStartSteps = [
    {
      done: Boolean(companyProfile?.taxId || companyProfile?.address),
      label: 'Complete company legal profile',
      desc: 'Add address, phone, and tax ID for printable quotes and invoices.',
      to: '/settings?tab=general',
    },
    {
      done: Boolean(stats && (stats.totalProducts > 0 || stats.totalServices > 0)),
      label: 'Add your first product or service',
      desc: 'Seed your catalog so sales orders and quotes are ready.',
      to: isProduct ? '/inventory' : '/services',
    },
    {
      done: Boolean(stats && stats.totalClients > 0),
      label: 'Add your first client',
      desc: 'Start tracking accounts, deals, and invoices.',
      to: '/clients',
    },
    {
      done: Boolean(networkStatus && networkStatus.config.mode !== 'standalone'),
      label: 'Choose team connection mode',
      desc: 'Switch to Office LAN Host or Cloud URL when ready for teammates.',
      to: '/settings?tab=network',
    },
    {
      done: Boolean(stats && stats.totalEmployees > 0),
      label: 'Invite your team',
      desc: 'Generate one-time invite codes under Employees → Invites.',
      to: '/employees',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Compact Header Strip */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Dashboard</h1>
          <p className="text-[13px] text-[#9CA3AF] mt-0.5">
            {user?.fullName || 'Administrator'} · <span className="font-mono text-xs">{user?.role || 'CEO'}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editMode ? (
            <>
              <Button variant="secondary" size="sm" onClick={() => applyPreset('executive')}>
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </Button>
              <Button variant="primary" size="sm" onClick={saveCustomization} disabled={saving}>
                <Check className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Layout'}
              </Button>
            </>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setEditMode(true)}>
              <SlidersHorizontal className="w-3.5 h-3.5" /> Customize KPIs
            </Button>
          )}
          <Link to="/reports" className="app-button-primary">
            View Reports
          </Link>
        </div>
      </div>

      {/* Empty-State Quick-Start Checklist for New Workspaces */}
      {isBrandNewWorkspace && (
        <section className="glass-tier-1 rounded-[10px] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-[#F3F4F6]">Quick-Start Checklist</h2>
              <p className="text-xs text-[#9CA3AF] mt-0.5">
                Your workspace is clean and ready. Complete these steps to launch your operations.
              </p>
            </div>
            <Badge tone="info">
              {quickStartSteps.filter((s) => s.done).length} / {quickStartSteps.length} complete
            </Badge>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {quickStartSteps.map((step) => (
              <Link
                key={step.label}
                to={step.to}
                className="flex items-start gap-3 p-3 rounded-lg border border-white/[0.08] bg-[#141820] hover:border-[#3B82F6]/50 transition-colors"
              >
                {step.done ? (
                  <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-4 h-4 text-[#6B7280] shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className={`text-[13px] font-medium ${step.done ? 'text-[#9CA3AF] line-through' : 'text-[#F3F4F6]'}`}>
                    {step.label}
                  </div>
                  <div className="text-[11px] text-[#6B7280] mt-0.5">{step.desc}</div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* KPI Customization Panel */}
      {editMode && (
        <div className="glass-tier-1 rounded-[10px] p-4 space-y-3 border-app-primary/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
                Customize KPI Tiles
              </h3>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Toggle cards, pick a preset, or reorder tiles below.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button variant="secondary" size="xs" onClick={() => applyPreset('executive')}>Executive (4)</Button>
              <Button variant="secondary" size="xs" onClick={() => applyPreset('finance')}>Finance</Button>
              <Button variant="secondary" size="xs" onClick={() => applyPreset('operations')}>Operations</Button>
              <Button variant="secondary" size="xs" onClick={() => applyPreset('all')}>All ({scopedKpis.length})</Button>
              <label className="inline-flex items-center gap-1.5 text-xs text-[#F3F4F6] ml-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSubmetrics}
                  onChange={(e) => setShowSubmetrics(e.target.checked)}
                />
                Sub-metrics
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
            {scopedKpis.map((kpi) => {
              const active = !hiddenWidgets.includes(kpi.id);
              const Icon = kpi.icon;
              return (
                <button
                  key={kpi.id}
                  type="button"
                  onClick={() => toggleWidget(kpi.id)}
                  className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
                    active
                      ? 'border-app-primary/50 bg-[rgba(59,130,246,0.12)] text-[#F3F4F6]'
                      : 'border-white/[0.07] bg-[#141820] text-[#6B7280]'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <Icon className="w-3.5 h-3.5 shrink-0 text-[#60A5FA]" />
                    <span className="truncate">{kpi.label}</span>
                  </span>
                  {active && <Check className="w-3 h-3 text-[#60A5FA] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Row 1: Summary KPI Tiles (Crisp #F3F4F6 tabular-nums, muted semantic delta pills) */}
      {visibleKpis.length === 0 ? (
        <div className="glass-tier-1 rounded-[10px] p-6 text-center space-y-2">
          <p className="text-xs text-[#9CA3AF]">All KPI summary cards are currently hidden.</p>
          <Button variant="primary" size="xs" onClick={() => applyPreset('executive')}>
            Restore Executive 4-Tile Layout
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {visibleKpis.map((kpi, idx) => {
            const delta = stats ? kpi.getDelta(stats) : { label: '—', tone: 'neutral' as const };
            return (
              <div
                key={kpi.id}
                onClick={() => !editMode && navigate(kpi.to)}
                className={`glass-tier-1 rounded-[10px] p-4 flex flex-col justify-between transition-colors ${
                  !editMode ? 'cursor-pointer hover:border-white/[0.15] hover:bg-[#141820]' : ''
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#9CA3AF] truncate">{kpi.label}</span>
                    <Badge tone={delta.tone}>{delta.label}</Badge>
                  </div>
                  <div className="text-2xl font-semibold text-[#F3F4F6] tabular-nums tracking-tight">
                    {stats ? kpi.getValue(stats) : '—'}
                  </div>
                  {showSubmetrics && stats && (
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B7280] tabular-nums">
                      <span className="truncate">{kpi.getSubmetric(stats)}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
                    </div>
                  )}
                </div>

                {editMode && (
                  <div className="mt-3 pt-2 border-t border-white/[0.07] flex items-center justify-between">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveKpi(kpi.id, -1)}
                        disabled={idx === 0}
                        className="rounded border border-white/[0.08] p-1 text-[#9CA3AF] hover:text-[#F3F4F6] disabled:opacity-30"
                      >
                        <ArrowLeft className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveKpi(kpi.id, 1)}
                        disabled={idx === visibleKpis.length - 1}
                        className="rounded border border-white/[0.08] p-1 text-[#9CA3AF] hover:text-[#F3F4F6] disabled:opacity-30"
                      >
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleWidget(kpi.id)}
                      className="inline-flex items-center gap-1 text-[#F87171] text-[11px] hover:underline"
                    >
                      <EyeOff className="w-3 h-3" /> Hide
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Row 2: 12-Col Split (8 Cols Revenue & Margin Overview | 4 Cols Needs Attention Queue) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 glass-tier-1 rounded-[10px] p-4 flex flex-col justify-between space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#F3F4F6]">Revenue &amp; Margin Overview</h2>
              <p className="text-xs text-[#6B7280]">
                Monthly revenue, expenses, and net profit trajectory
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Tabs
                value={chartWindow}
                onChange={(v) => setChartWindow(v as '6m' | '12m')}
                items={[
                  { id: '6m', label: '6M' },
                  { id: '12m', label: '12M' },
                ]}
              />
              <div className="flex items-center gap-1">
                {([
                  { key: 'revenue', label: 'Revenue', color: '#3B82F6' },
                  { key: 'expenses', label: 'Expenses', color: '#9CA3AF' },
                  { key: 'netProfit', label: 'Profit', color: '#34D399' },
                ] as const).map((series) => (
                  <button
                    key={series.key}
                    type="button"
                    onClick={() =>
                      setVisibleSeries((prev) => ({ ...prev, [series.key]: !prev[series.key] }))
                    }
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                      visibleSeries[series.key]
                        ? 'border-white/[0.12] bg-[#141820] text-[#F3F4F6]'
                        : 'border-transparent bg-transparent text-[#6B7280]'
                    }`}
                  >
                    <span
                      className="inline-block w-2 h-2 rounded-full mr-1.5"
                      style={{ backgroundColor: series.color }}
                    />
                    {series.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 border-y border-white/[0.07] py-2.5">
            <div>
              <div className="text-[11px] text-[#6B7280] uppercase tracking-wider">
                {chartWindow.toUpperCase()} Revenue
              </div>
              <div className="text-base font-semibold tabular-nums text-[#F3F4F6] mt-0.5">
                {formatCurrency(chartTotals.revenue)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#6B7280] uppercase tracking-wider">
                {chartWindow.toUpperCase()} Expenses
              </div>
              <div className="text-base font-semibold tabular-nums text-[#F3F4F6] mt-0.5">
                {formatCurrency(chartTotals.expenses)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#6B7280] uppercase tracking-wider">
                {chartWindow.toUpperCase()} Net Profit
              </div>
              <div className="text-base font-semibold tabular-nums text-[#F3F4F6] mt-0.5">
                {formatCurrency(chartTotals.netProfit)}
              </div>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="obsidianRevFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 11, fill: '#9CA3AF' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => `$${Math.round(Number(v) / 1000)}k`}
                  tick={{ fontSize: 11, fill: '#9CA3AF' }}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                />
                <Tooltip content={<FinancialTooltip />} />
                {visibleSeries.revenue && (
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke="#3B82F6"
                    strokeWidth={1.75}
                    fill="url(#obsidianRevFill)"
                    activeDot={{ r: 4, fill: '#3B82F6' }}
                  />
                )}
                {visibleSeries.expenses && (
                  <Line
                    type="monotone"
                    dataKey="expenses"
                    name="Expenses"
                    stroke="#9CA3AF"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    dot={false}
                  />
                )}
                {visibleSeries.netProfit && (
                  <Line
                    type="monotone"
                    dataKey="netProfit"
                    name="Net Profit"
                    stroke="#34D399"
                    strokeWidth={1.5}
                    dot={false}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right: Needs Attention Action Queue */}
        <div className="lg:col-span-4 glass-tier-1 rounded-[10px] p-4 flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#F3F4F6]">Needs Attention</h2>
              <Badge tone={data && data.lowStockProducts.length > 0 ? 'warning' : 'success'}>
                {data ? `${data.lowStockProducts.length} stock alerts` : 'Syncing'}
              </Badge>
            </div>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Operational queue &amp; immediate actions
            </p>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto max-h-[260px]">
            {isProduct && data && data.lowStockProducts.length > 0 ? (
              data.lowStockProducts.slice(0, 4).map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-white/[0.07] bg-[#141820] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F3F4F6] truncate">{p.name}</div>
                    <div className="text-[11px] font-mono tabular-nums text-[#FBBF24]">
                      {p.currentQuantity} left / min {p.minimumQuantity}
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => navigate(`/purchase-orders?new=1&productId=${p.id}`)}
                  >
                    <ShoppingCart className="w-3 h-3" /> Create PO
                  </Button>
                </div>
              ))
            ) : (
              <div className="rounded-md border border-white/[0.07] bg-[#141820] px-3 py-3 text-xs text-[#9CA3AF]">
                Inventory stock levels are currently above minimum thresholds.
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => navigate('/projects')}
                className="rounded-md border border-white/[0.07] bg-[#141820] p-2.5 text-left hover:border-white/[0.15]"
              >
                <div className="text-[11px] text-[#6B7280]">Active Projects</div>
                <div className="text-base font-semibold tabular-nums text-[#F3F4F6] mt-0.5">
                  {stats ? stats.activeProjects : '—'}
                </div>
              </button>
              <button
                type="button"
                onClick={() => navigate('/employees')}
                className="rounded-md border border-white/[0.07] bg-[#141820] p-2.5 text-left hover:border-white/[0.15]"
              >
                <div className="text-[11px] text-[#6B7280]">Employees</div>
                <div className="text-base font-semibold tabular-nums text-[#F3F4F6] mt-0.5">
                  {stats ? stats.totalEmployees : '—'}
                </div>
              </button>
              <button
                type="button"
                onClick={() => navigate('/time-tracking')}
                className="rounded-md border border-white/[0.07] bg-[#141820] p-2.5 text-left hover:border-white/[0.15]"
              >
                <div className="text-[11px] text-[#6B7280]">Utilization</div>
                <div className="text-base font-semibold tabular-nums text-[#F3F4F6] mt-0.5">
                  {stats ? `${(stats.billableUtilization * 100).toFixed(0)}%` : '—'}
                </div>
              </button>
              <button
                type="button"
                onClick={() => navigate('/finance')}
                className="rounded-md border border-white/[0.07] bg-[#141820] p-2.5 text-left hover:border-white/[0.15]"
              >
                <div className="text-[11px] text-[#6B7280]">Unpaid AR</div>
                <div className="text-base font-semibold tabular-nums text-[#F3F4F6] mt-0.5">
                  {stats ? formatCurrency(stats.outstandingInvoices) : '—'}
                </div>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-white/[0.07] pt-2.5 text-xs">
            <Link to="/purchase-orders" className="text-[#3B82F6] hover:underline">
              Procurement Queue
            </Link>
            <Link to="/projects" className="text-[#9CA3AF] hover:text-[#F3F4F6]">
              Gantt Schedule →
            </Link>
          </div>
        </div>
      </div>

      {/* Row 3: 12-Col Split (8 Cols Tabbed Operational Feed | 4 Cols Live Activity Stream) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 glass-tier-1 rounded-[10px] overflow-hidden flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-[#141820] px-4 py-2.5">
            <Tabs
              value={feedTab}
              onChange={(v) => setFeedTab(v as 'orders' | 'projects' | 'alerts')}
              items={[
                { id: 'orders', label: 'Open Sales Orders', count: salesOrders.length },
                { id: 'projects', label: 'Active Projects', count: projects.length },
                { id: 'alerts', label: 'Low Stock Alerts', count: data?.lowStockProducts.length || 0 },
              ]}
            />
            <Link
              to={
                feedTab === 'orders'
                  ? '/sales-orders'
                  : feedTab === 'projects'
                    ? '/projects'
                    : '/inventory'
              }
              className="text-xs text-[#3B82F6] hover:underline"
            >
              Open Module →
            </Link>
          </div>

          <div className="overflow-x-auto flex-1">
            {feedTab === 'orders' && (
              <table>
                <thead>
                  <tr>
                    <th>Order #</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th className="text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {salesOrders.slice(0, 6).map((so) => (
                    <tr
                      key={so.id}
                      onClick={() =>
                        setDrawerItem({
                          type: 'order',
                          title: so.soNumber,
                          subtitle: `Order date ${so.orderDate}`,
                          status: so.status,
                          fields: [
                            { label: 'Order Number', value: so.soNumber },
                            { label: 'Order Date', value: so.orderDate },
                            { label: 'Total Amount', value: formatCurrency(so.totalAmount) },
                            { label: 'Notes', value: so.notes || '—' },
                          ],
                          to: '/sales-orders',
                        })
                      }
                      className="cursor-pointer hover:bg-white/[0.03]"
                    >
                      <td className="font-mono font-medium text-[#F3F4F6]">{so.soNumber}</td>
                      <td className="text-[#9CA3AF] tabular-nums">{so.orderDate}</td>
                      <td>
                        <Badge status={so.status}>{so.status}</Badge>
                      </td>
                      <td className="text-right font-mono tabular-nums text-[#F3F4F6]">
                        {formatCurrency(so.totalAmount)}
                      </td>
                    </tr>
                  ))}
                  {salesOrders.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-[#6B7280]">
                        No sales orders found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {feedTab === 'projects' && (
              <table>
                <thead>
                  <tr>
                    <th>Project</th>
                    <th>Schedule</th>
                    <th>Status</th>
                    <th className="text-right">Budget</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.slice(0, 6).map((pr) => (
                    <tr
                      key={pr.id}
                      onClick={() =>
                        setDrawerItem({
                          type: 'project',
                          title: pr.name,
                          subtitle: `${pr.startDate} → ${pr.endDate}`,
                          status: pr.status,
                          fields: [
                            { label: 'Project Name', value: pr.name },
                            { label: 'Budget', value: formatCurrency(pr.budget) },
                            { label: 'Spent', value: formatCurrency(pr.spent) },
                            { label: 'Description', value: pr.description || '—' },
                          ],
                          to: '/projects',
                        })
                      }
                      className="cursor-pointer hover:bg-white/[0.03]"
                    >
                      <td className="font-medium text-[#F3F4F6]">{pr.name}</td>
                      <td className="text-[#9CA3AF] font-mono text-xs tabular-nums">
                        {pr.startDate} → {pr.endDate}
                      </td>
                      <td>
                        <Badge status={pr.status}>{pr.status}</Badge>
                      </td>
                      <td className="text-right font-mono tabular-nums text-[#F3F4F6]">
                        {formatCurrency(pr.budget)}
                      </td>
                    </tr>
                  ))}
                  {projects.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-[#6B7280]">
                        No active projects found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {feedTab === 'alerts' && (
              <table>
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Product</th>
                    <th className="text-right">On Hand</th>
                    <th className="text-right">Minimum</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.lowStockProducts || []).map((p) => (
                    <tr
                      key={p.id}
                      onClick={() =>
                        setDrawerItem({
                          type: 'product',
                          title: p.name,
                          subtitle: `SKU ${p.sku} · ${p.supplierName || 'Internal'}`,
                          status: 'Low Stock',
                          fields: [
                            { label: 'SKU', value: p.sku },
                            { label: 'On Hand', value: `${p.currentQuantity} units` },
                            { label: 'Minimum Threshold', value: `${p.minimumQuantity} units` },
                            { label: 'Unit Price', value: formatCurrency(p.unitPrice) },
                          ],
                          to: '/inventory',
                        })
                      }
                      className="cursor-pointer hover:bg-white/[0.03]"
                    >
                      <td className="font-mono text-xs text-[#9CA3AF]">{p.sku}</td>
                      <td className="font-medium text-[#F3F4F6]">{p.name}</td>
                      <td className="text-right font-mono tabular-nums text-[#FBBF24]">
                        {p.currentQuantity}
                      </td>
                      <td className="text-right font-mono tabular-nums text-[#9CA3AF]">
                        {p.minimumQuantity}
                      </td>
                    </tr>
                  ))}
                  {(!data?.lowStockProducts || data.lowStockProducts.length === 0) && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-[#6B7280]">
                        No low stock alerts right now.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right: Real-Time Activity Stream */}
        <div className="lg:col-span-4 glass-tier-1 rounded-[10px] p-4 flex flex-col justify-between space-y-3">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#F3F4F6] flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[#3B82F6]" />
                Recent Activity
              </h2>
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                    streamConnected ? 'text-[#34D399]' : 'text-[#6B7280]'
                  }`}
                >
                  <Radio className="w-3 h-3" />
                  {streamConnected ? 'Live' : 'Sync'}
                </span>
                <Link to="/activity-feed" className="text-[11px] text-[#3B82F6] hover:underline">
                  All
                </Link>
              </div>
            </div>

            <div className="flex flex-wrap gap-1">
              {(['all', 'inventory', 'projects', 'finance', 'procurement'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActivityCategory(cat)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium capitalize transition-colors ${
                    activityCategory === cat
                      ? 'bg-[#222834] text-[#F3F4F6]'
                      : 'text-[#6B7280] hover:text-[#F3F4F6]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 space-y-2 max-h-56 overflow-y-auto pr-1">
            {filteredActivity.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#6B7280]">
                No recent activity in this category.
              </div>
            ) : (
              filteredActivity.map((item) => (
                <div
                  key={item.id}
                  className="border-b border-white/[0.06] pb-2 last:border-b-0 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs text-[#F3F4F6]">
                      <span className="font-medium">{item.userName}</span>{' '}
                      <span className="font-mono text-[11px] text-[#60A5FA]">{item.action}</span>{' '}
                      <span className="text-[#6B7280]">· {item.entity}</span>
                    </div>
                    <div className="text-[11px] text-[#9CA3AF] truncate">{item.details}</div>
                  </div>
                  <span className="font-mono text-[10px] tabular-nums text-[#6B7280] shrink-0">
                    {item.createdAt.slice(5)}
                  </span>
                </div>
              ))
            )}
          </div>

          <form onSubmit={postTeamUpdate} className="pt-2 border-t border-white/[0.07] flex gap-1.5">
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Post team note..."
              className="h-8 text-xs"
            />
            <Button type="submit" variant="primary" size="xs" disabled={postingNote || !noteInput.trim()}>
              <Send className="w-3 h-3" /> Post
            </Button>
          </form>
        </div>
      </div>

      {/* Quick Inspection Drawer */}
      <ErpDrawer
        open={Boolean(drawerItem)}
        onClose={() => setDrawerItem(null)}
        title={drawerItem?.title || ''}
        subtitle={drawerItem?.subtitle}
        status={drawerItem?.status}
        footer={
          drawerItem && (
            <>
              <Button variant="ghost" size="sm" onClick={() => setDrawerItem(null)}>
                Close
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const target = drawerItem.to;
                  setDrawerItem(null);
                  navigate(target);
                }}
              >
                Open in Module <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </>
          )
        }
      >
        {drawerItem && (
          <div className="space-y-3">
            {drawerItem.fields.map((f) => (
              <div
                key={f.label}
                className="rounded-md border border-white/[0.07] bg-[#141820] px-3.5 py-2.5"
              >
                <div className="text-[11px] uppercase tracking-wider text-[#6B7280]">{f.label}</div>
                <div className="mt-0.5 text-[13px] font-medium text-[#F3F4F6] tabular-nums">
                  {f.value}
                </div>
              </div>
            ))}
          </div>
        )}
      </ErpDrawer>
    </div>
  );
};
