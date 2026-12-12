import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Briefcase,
  Check,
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
  SlidersHorizontal,
  TrendingUp,
  Users,
  Wrench,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { api, formatCurrency } from '../lib/api';
import type { AuditLogItem, DashboardKpiConfig, MonthlyFinancialPoint, Product } from '../../server/types';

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
  category: 'Finance' | 'Projects' | 'Inventory' | 'Operations';
  scope: 'all' | 'product' | 'service';
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  getValue: (stats: DashboardPayload['stats']) => string;
  getSubmetric: (stats: DashboardPayload['stats']) => string;
  valueClassName?: string;
}

const DEFAULT_KPI_ORDER = [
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
];

const DEFAULT_HIDDEN_KPIS = ['sales', 'turnover', 'services', 'billable', 'contracts', 'outstanding_invoices', 'pipeline'];

const KPI_REGISTRY: KpiDefinition[] = [
  {
    id: 'revenue',
    label: 'Total Revenue',
    category: 'Finance',
    scope: 'all',
    to: '/finance',
    icon: DollarSign,
    getValue: (s) => formatCurrency(s.totalRevenue),
    getSubmetric: (s) => {
      const margin = s.totalRevenue > 0 ? Math.round((s.netProfit / s.totalRevenue) * 100) : 0;
      return `${margin}% net margin · ${s.totalSales} recorded sales`;
    },
    valueClassName: 'text-app-success',
  },
  {
    id: 'active_projects',
    label: 'Active Projects',
    category: 'Projects',
    scope: 'all',
    to: '/projects',
    icon: FolderKanban,
    getValue: (s) => String(s.activeProjects),
    getSubmetric: (s) => `${s.inProgressProjects} in progress · ${s.totalProjects} total`,
    valueClassName: 'text-app-primary',
  },
  {
    id: 'inventory_levels',
    label: 'Inventory Levels',
    category: 'Inventory',
    scope: 'product',
    to: '/inventory',
    icon: Package,
    getValue: (s) => `${s.totalInventoryUnits.toLocaleString()} units`,
    getSubmetric: (s) => `${s.totalProducts} SKUs · ${formatCurrency(s.inventoryValue)} value`,
    valueClassName: 'text-blue-600 dark:text-blue-400',
  },
  {
    id: 'profit',
    label: 'Net Profit',
    category: 'Finance',
    scope: 'all',
    to: '/finance',
    icon: TrendingUp,
    getValue: (s) => formatCurrency(s.netProfit),
    getSubmetric: (s) => `Avg project margin ${(s.averageProjectMargin * 100).toFixed(1)}%`,
    valueClassName: 'text-app-success',
  },
  {
    id: 'lowstock',
    label: 'Low Stock Items',
    category: 'Inventory',
    scope: 'product',
    to: '/inventory',
    icon: AlertTriangle,
    getValue: (s) => String(s.lowStockItems),
    getSubmetric: (s) => (s.lowStockItems > 0 ? 'Reorder attention required' : 'All SKUs above minimum'),
    valueClassName: 'text-app-danger',
  },
  {
    id: 'clients',
    label: 'Total Clients',
    category: 'Operations',
    scope: 'service',
    to: '/clients',
    icon: Briefcase,
    getValue: (s) => String(s.totalClients),
    getSubmetric: (s) => `${formatCurrency(s.pipelineValue)} open CRM pipeline`,
    valueClassName: 'text-blue-600 dark:text-blue-400',
  },
  {
    id: 'employees',
    label: 'Active Employees',
    category: 'Operations',
    scope: 'all',
    to: '/employees',
    icon: Users,
    getValue: (s) => String(s.totalEmployees),
    getSubmetric: (s) => `${Math.round(s.resourceAvailabilityRate * 100)}% resource availability`,
  },
  {
    id: 'utilization',
    label: 'Billable Utilization',
    category: 'Projects',
    scope: 'service',
    to: '/time-tracking',
    icon: Clock,
    getValue: (s) => `${(s.billableUtilization * 100).toFixed(1)}%`,
    getSubmetric: (s) => `${s.billableHours.toFixed(1)} billable hrs logged`,
    valueClassName: 'text-blue-600 dark:text-blue-400',
  },
  {
    id: 'products',
    label: 'Total Product SKUs',
    category: 'Inventory',
    scope: 'product',
    to: '/inventory',
    icon: Layers,
    getValue: (s) => String(s.totalProducts),
    getSubmetric: (s) => `${s.totalInventoryUnits.toLocaleString()} total units stocked`,
  },
  {
    id: 'sales',
    label: 'Total Sales Count',
    category: 'Finance',
    scope: 'all',
    to: '/sales-orders',
    icon: BarChart3,
    getValue: (s) => String(s.totalSales),
    getSubmetric: () => 'Direct sales & sales orders',
    valueClassName: 'text-blue-600 dark:text-blue-400',
  },
  {
    id: 'turnover',
    label: 'Inventory Turnover',
    category: 'Inventory',
    scope: 'product',
    to: '/inventory',
    icon: TrendingUp,
    getValue: (s) => `${s.inventoryTurnover.toFixed(1)}x`,
    getSubmetric: (s) =>
      `${s.turnoverTrend >= 0 ? '▲' : '▼'} ${Math.abs(s.turnoverTrend * 100).toFixed(1)}% vs last month`,
    valueClassName: 'text-blue-600 dark:text-blue-400',
  },
  {
    id: 'services',
    label: 'Active Services',
    category: 'Operations',
    scope: 'service',
    to: '/services',
    icon: Wrench,
    getValue: (s) => String(s.totalServices),
    getSubmetric: () => 'Billable service catalog offerings',
    valueClassName: 'text-blue-600 dark:text-blue-400',
  },
  {
    id: 'billable',
    label: 'Billable Hours',
    category: 'Projects',
    scope: 'service',
    to: '/time-tracking',
    icon: Clock,
    getValue: (s) => s.billableHours.toFixed(1),
    getSubmetric: (s) => `${(s.billableUtilization * 100).toFixed(1)}% utilization rate`,
    valueClassName: 'text-app-warning',
  },
  {
    id: 'contracts',
    label: 'Expiring Contracts',
    category: 'Operations',
    scope: 'service',
    to: '/contracts',
    icon: FileWarning,
    getValue: (s) => String(s.contractsExpiringSoon),
    getSubmetric: () => 'Due for renewal review',
    valueClassName: 'text-app-danger',
  },
  {
    id: 'outstanding_invoices',
    label: 'Outstanding AR',
    category: 'Finance',
    scope: 'all',
    to: '/finance',
    icon: DollarSign,
    getValue: (s) => formatCurrency(s.outstandingInvoices),
    getSubmetric: (s) => `${s.outstandingInvoicesCount} unpaid invoices`,
    valueClassName: 'text-app-warning',
  },
  {
    id: 'pipeline',
    label: 'CRM Pipeline',
    category: 'Finance',
    scope: 'all',
    to: '/crm-pipeline',
    icon: BarChart3,
    getValue: (s) => formatCurrency(s.pipelineValue),
    getSubmetric: () => 'Active open opportunities',
    valueClassName: 'text-app-primary',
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
    <div className="rounded-xl border border-app-border bg-app-surface/95 backdrop-blur-md px-3.5 py-2.5 shadow-lg text-xs space-y-1">
      <div className="font-semibold text-app-foreground">{label} 2026</div>
      {payload.map((entry) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-app-foreground-muted">
            <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: entry.color }} />
            {entry.name}
          </span>
          <span className="font-mono font-semibold tabular-nums text-app-foreground">
            {formatCurrency(entry.value)}
          </span>
        </div>
      ))}
    </div>
  );
};

export const DashboardPage: React.FC = () => {
  const { user, businessType, hiddenDashboardWidgets, dashboardKpiConfig, refreshBootstrap, showToast } = useApp();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hiddenWidgets, setHiddenWidgets] = useState<string[]>(hiddenDashboardWidgets);
  const [kpiOrder, setKpiOrder] = useState<string[]>(() => mergeKpiOrder(dashboardKpiConfig?.order));
  const [showSubmetrics, setShowSubmetrics] = useState<boolean>(dashboardKpiConfig?.showSubmetrics ?? true);

  // Financial Recharts state
  const [chartWindow, setChartWindow] = useState<'6m' | '12m'>('12m');
  const [visibleSeries, setVisibleSeries] = useState({
    revenue: true,
    expenses: true,
    netProfit: true,
  });

  // Real-Time Activity Feed state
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
    api<DashboardPayload>('/api/dashboard')
      .then((res) => {
        setData(res);
        if (Array.isArray(res.recentActivity)) {
          setActivityItems((prev) => (prev.length > 0 ? prev : res.recentActivity));
        }
      })
      .catch((e) => showToast(e.message, 'error'));
  }, [showToast]);

  // Subscribe to real-time SSE activity feed
  useEffect(() => {
    const source = new EventSource('/api/activity/stream');

    const handleInit = (e: MessageEvent) => {
      try {
        const items = JSON.parse(e.data) as AuditLogItem[];
        setActivityItems(items);
        setStreamConnected(true);
      } catch {
        // ignore parse error
      }
    };

    const handleActivity = (e: MessageEvent) => {
      try {
        const entry = JSON.parse(e.data) as AuditLogItem;
        setActivityItems((prev) => {
          if (prev.some((existing) => existing.id === entry.id)) return prev;
          return [entry, ...prev].slice(0, 30);
        });
      } catch {
        // ignore parse error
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
  }, []);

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
    const netProfit = revenue - expenses;
    return { revenue, expenses, netProfit };
  }, [chartData]);

  const filteredActivity = useMemo(() => {
    if (activityCategory === 'all') return activityItems.slice(0, 8);
    return activityItems
      .filter((item) => item.category.toLowerCase() === activityCategory)
      .slice(0, 8);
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
      if (idxA === -1 || idxB === -1) return prev;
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
      const keep = ['revenue', 'profit', 'outstanding_invoices', 'pipeline', 'sales', 'active_projects'];
      setHiddenWidgets(allIds.filter((id) => !keep.includes(id)));
      setKpiOrder(mergeKpiOrder(keep));
      return;
    }
    if (preset === 'operations') {
      const keep = ['inventory_levels', 'lowstock', 'products', 'turnover', 'active_projects', 'employees', 'billable', 'contracts'];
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

  return (
    <div className="space-y-6">
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Dashboard</h1>
          <p className="app-page-subtitle">
            Welcome back, <span className="font-medium text-app-foreground">{user?.fullName || 'Administrator'}</span> ·{' '}
            <span className="font-medium text-app-primary">{user?.role || 'CEO'}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {editMode ? (
            <>
              <button
                type="button"
                onClick={() => applyPreset('executive')}
                className="app-button-secondary inline-flex items-center text-sm"
              >
                <RotateCcw className="w-4 h-4" /> Reset Default
              </button>
              <button
                type="button"
                onClick={saveCustomization}
                disabled={saving}
                className="app-button-primary inline-flex items-center text-sm"
              >
                <Check className="w-4 h-4" /> {saving ? 'Saving...' : 'Save KPI Layout'}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setEditMode(true)}
              className="app-button-secondary inline-flex items-center text-sm"
            >
              <SlidersHorizontal className="w-4 h-4" /> Customize KPIs
            </button>
          )}
          <Link to="/reports" className="app-button-primary inline-flex items-center text-sm">
            View Reports
          </Link>
        </div>
      </div>

      {/* KPI Customization Panel */}
      {editMode && (
        <div className="app-card p-5 space-y-4 border-app-primary/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="app-section-title">Customize KPI Summary Cards</h3>
              <p className="text-xs text-app-foreground-muted">
                Toggle which metrics appear on your dashboard, apply a role preset, or use the arrows on each card to reorder.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => applyPreset('executive')} className="app-button-secondary py-1.5 px-3 text-xs">
                Executive Default
              </button>
              <button type="button" onClick={() => applyPreset('finance')} className="app-button-secondary py-1.5 px-3 text-xs">
                Finance Focus
              </button>
              <button type="button" onClick={() => applyPreset('operations')} className="app-button-secondary py-1.5 px-3 text-xs">
                Operations &amp; Stock
              </button>
              <button type="button" onClick={() => applyPreset('all')} className="app-button-secondary py-1.5 px-3 text-xs">
                Show All ({scopedKpis.length})
              </button>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-app-foreground ml-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSubmetrics}
                  onChange={(e) => setShowSubmetrics(e.target.checked)}
                  className="rounded border-app-border"
                />
                Show sub-metrics
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {scopedKpis.map((kpi) => {
              const active = !hiddenWidgets.includes(kpi.id);
              const Icon = kpi.icon;
              return (
                <button
                  key={kpi.id}
                  type="button"
                  onClick={() => toggleWidget(kpi.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left text-xs transition ${
                    active
                      ? 'bg-app-primary/10 border-app-primary/40 text-app-foreground font-semibold'
                      : 'bg-app-surface-muted/60 border-app-border text-app-foreground-muted opacity-75'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Icon className="w-3.5 h-3.5 flex-shrink-0 text-app-primary" />
                    <span className="truncate">{kpi.label}</span>
                  </span>
                  <span
                    className={`w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 text-[10px] ${
                      active ? 'bg-app-primary text-white' : 'bg-app-surface border border-app-border'
                    }`}
                  >
                    {active ? '✓' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* KPI Grid */}
      {visibleKpis.length === 0 ? (
        <div className="app-card p-8 text-center space-y-3">
          <p className="text-sm text-app-foreground-muted">All KPI summary cards are currently hidden.</p>
          <button type="button" onClick={() => applyPreset('executive')} className="app-button-primary text-sm">
            Restore Default KPI Cards
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {visibleKpis.map((kpi, idx) => {
            const Icon = kpi.icon;
            return (
              <div key={kpi.id} className="app-stat-card relative group flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="app-stat-label truncate">{kpi.label}</div>
                    <Link
                      to={kpi.to}
                      title={`Open ${kpi.label}`}
                      className="p-1.5 rounded-lg bg-app-surface-muted/80 text-app-primary hover:bg-app-primary/15 transition"
                    >
                      <Icon className="w-4 h-4" />
                    </Link>
                  </div>
                  <div className={`mt-1 text-3xl font-semibold tabular-nums ${kpi.valueClassName || 'text-app-foreground'}`}>
                    {stats ? kpi.getValue(stats) : '—'}
                  </div>
                  {showSubmetrics && stats && (
                    <div className="mt-2 text-xs text-app-foreground-muted truncate tabular-nums">
                      {kpi.getSubmetric(stats)}
                    </div>
                  )}
                </div>

                {editMode && (
                  <div className="mt-4 pt-2.5 border-t border-app-border flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveKpi(kpi.id, -1)}
                        disabled={idx === 0}
                        title="Move left"
                        className="p-1 rounded-lg bg-app-surface-muted text-app-foreground disabled:opacity-35 hover:bg-app-primary/15"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveKpi(kpi.id, 1)}
                        disabled={idx === visibleKpis.length - 1}
                        title="Move right"
                        className="p-1 rounded-lg bg-app-surface-muted text-app-foreground disabled:opacity-35 hover:bg-app-primary/15"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleWidget(kpi.id)}
                      className="inline-flex items-center gap-1 text-red-500 text-xs font-medium hover:underline"
                    >
                      <EyeOff className="w-3.5 h-3.5" /> Hide
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Low Stock Alert */}
      {isProduct && data && data.lowStockProducts.length > 0 && (
        <div className="app-card p-4 border border-red-500/30 bg-red-500/[0.04]">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-red-600 dark:text-red-400">
                Low Stock Alerts ({data.lowStockProducts.length})
              </h3>
              <ul className="mt-1.5 space-y-1 text-sm text-red-600 dark:text-red-300">
                {data.lowStockProducts.map((p) => (
                  <li key={p.id}>
                    <strong>{p.name}</strong> ({p.sku}) · {p.currentQuantity} left / Min {p.minimumQuantity}
                    <Link to="/inventory" className="font-semibold underline ml-2">
                      Restock
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Monthly Revenue & Expense Trend (Recharts) + Real-Time Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Recharts Monthly Revenue & Expense Trend Line Chart */}
        <div className="lg:col-span-7 app-card p-6 flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="app-section-title">Monthly Revenue &amp; Expense Trend</h3>
              <p className="text-xs text-app-foreground-muted">
                Interactive monthly revenue, operating expenses, and net profit trajectory.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl overflow-hidden border border-app-border bg-app-surface-muted p-0.5">
                {(['6m', '12m'] as const).map((win) => (
                  <button
                    key={win}
                    type="button"
                    onClick={() => setChartWindow(win)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-lg uppercase transition ${
                      chartWindow === win
                        ? 'bg-app-surface text-app-primary shadow-sm'
                        : 'text-app-foreground-muted hover:text-app-foreground'
                    }`}
                  >
                    {win}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                {([
                  { key: 'revenue', label: 'Revenue', color: '#10b981' },
                  { key: 'expenses', label: 'Expenses', color: '#ef4444' },
                  { key: 'netProfit', label: 'Profit', color: '#6366f1' },
                ] as const).map((series) => (
                  <button
                    key={series.key}
                    type="button"
                    onClick={() =>
                      setVisibleSeries((prev) => ({ ...prev, [series.key]: !prev[series.key] }))
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition ${
                      visibleSeries[series.key]
                        ? 'border-app-border bg-app-surface text-app-foreground shadow-sm'
                        : 'border-transparent bg-app-surface-muted/50 text-app-foreground-muted opacity-60'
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

          <div className="grid grid-cols-3 gap-4 py-3 border-y border-app-border">
            <div>
              <div className="text-xs text-app-foreground-muted">{chartWindow.toUpperCase()} Revenue</div>
              <div className="text-lg font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatCurrency(chartTotals.revenue)}
              </div>
            </div>
            <div>
              <div className="text-xs text-app-foreground-muted">{chartWindow.toUpperCase()} Expenses</div>
              <div className="text-lg font-semibold tabular-nums text-red-500">
                {formatCurrency(chartTotals.expenses)}
              </div>
            </div>
            <div>
              <div className="text-xs text-app-foreground-muted">{chartWindow.toUpperCase()} Net Profit</div>
              <div className="text-lg font-semibold tabular-nums text-app-primary">
                {formatCurrency(chartTotals.netProfit)}
              </div>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 14, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.1} />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 11, fill: 'currentColor', opacity: 0.7 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => `$${Math.round(Number(v) / 1000)}k`}
                  tick={{ fontSize: 11, fill: 'currentColor', opacity: 0.7 }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <Tooltip content={<FinancialTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {visibleSeries.revenue && (
                  <Line
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, strokeWidth: 1.5 }}
                    activeDot={{ r: 6 }}
                  />
                )}
                {visibleSeries.expenses && (
                  <Line
                    type="monotone"
                    dataKey="expenses"
                    name="Expenses"
                    stroke="#ef4444"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, strokeWidth: 1.5 }}
                    activeDot={{ r: 6 }}
                  />
                )}
                {visibleSeries.netProfit && (
                  <Line
                    type="monotone"
                    dataKey="netProfit"
                    name="Net Profit"
                    stroke="#6366f1"
                    strokeWidth={2}
                    strokeDasharray="5 3"
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Real-Time Recent System Activity Feed Widget */}
        <div className="lg:col-span-5 app-card p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="app-section-title flex items-center gap-2">
                  <Activity className="w-4 h-4 text-app-primary" />
                  Recent System Activity
                </h3>
                <p className="text-xs text-app-foreground-muted">
                  Live stream of team actions, inventory moves, and approvals.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                    streamConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-app-foreground-muted'
                  }`}
                  title={streamConnected ? 'Connected to live activity stream' : 'Connecting to stream'}
                >
                  <Radio className="w-3.5 h-3.5" />
                  {streamConnected ? 'Live' : 'Syncing'}
                </span>
                <Link to="/activity-feed" className="text-xs text-app-primary font-medium hover:underline">
                  View all
                </Link>
              </div>
            </div>

            {/* Category filter buttons */}
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'inventory', 'projects', 'finance', 'procurement', 'settings'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActivityCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium capitalize transition ${
                    activityCategory === cat
                      ? 'bg-app-primary text-white'
                      : 'bg-app-surface-muted text-app-foreground-muted hover:text-app-foreground'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Live Feed List */}
          <div className="flex-1 space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {filteredActivity.length === 0 ? (
              <div className="py-8 text-center text-xs text-app-foreground-muted">
                No recent activity in this category yet.
              </div>
            ) : (
              filteredActivity.map((item) => (
                <div
                  key={item.id}
                  className="py-2.5 border-b border-app-border/70 last:border-b-0 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-app-foreground">
                      <span>{item.userName}</span>{' '}
                      <span className="text-app-primary font-semibold">{item.action}</span>{' '}
                      <span className="text-app-foreground-muted">· {item.category} · {item.entity}</span>
                    </div>
                    <div className="text-xs text-app-foreground-muted mt-0.5 truncate">{item.details}</div>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-app-foreground-muted whitespace-nowrap shrink-0">
                    {item.createdAt.slice(5)}
                  </span>
                </div>
              ))
            )}
          </div>

          {/* Post Live Team Update */}
          <form onSubmit={postTeamUpdate} className="pt-2 border-t border-app-border flex gap-2">
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Broadcast a live team update..."
              className="text-xs py-2"
            />
            <button
              type="submit"
              disabled={postingNote || !noteInput.trim()}
              className="app-button-primary py-2 px-3 text-xs whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" /> Post
            </button>
          </form>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="app-card">
        <div className="app-card-header">
          <h3 className="app-section-title">Quick Actions</h3>
        </div>
        <div className="app-card-body">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {isProduct && (
              <Link to="/inventory" className="app-button-primary flex items-center justify-center text-sm">
                Manage Inventory
              </Link>
            )}
            {isService && (
              <Link to="/services" className="flex items-center justify-center px-4 py-2.5 text-sm font-medium rounded-2xl text-white bg-purple-600 hover:bg-purple-700">
                Manage Services
              </Link>
            )}
            <Link to="/tasks" className="flex items-center justify-center px-4 py-2.5 text-sm font-medium rounded-2xl text-white bg-green-600 hover:bg-green-700">
              View Tasks
            </Link>
            <Link to="/clients" className="flex items-center justify-center px-4 py-2.5 text-sm font-medium rounded-2xl text-white bg-cyan-600 hover:bg-cyan-700">
              Manage Clients
            </Link>
            <Link to="/employees" className="flex items-center justify-center px-4 py-2.5 text-sm font-medium rounded-2xl text-white bg-indigo-600 hover:bg-indigo-700">
              Employees
            </Link>
            <Link to="/crm-pipeline" className="flex items-center justify-center px-4 py-2.5 text-sm font-medium rounded-2xl text-white bg-orange-600 hover:bg-orange-700">
              CRM Pipeline
            </Link>
            <Link to="/finance" className="flex items-center justify-center px-4 py-2.5 text-sm font-medium rounded-2xl text-white bg-amber-600 hover:bg-amber-700">
              Finance
            </Link>
            <Link to="/projects" className="app-button-secondary flex items-center justify-center text-sm">
              Projects
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
