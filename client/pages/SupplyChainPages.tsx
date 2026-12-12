import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Edit3, Plus, Search, ShieldAlert, TrendingUp } from 'lucide-react';
import { api, formatCurrency } from '../lib/api';
import { useApp } from '../context/AppContext';
import type { Client, Product, PurchaseOrder, SalesOrder, Supplier } from '../../server/types';

function computeReliability(s: Partial<Supplier>): number {
  if (typeof s.reliabilityScore === 'number') return s.reliabilityScore;
  const onTime = Number(s.onTimeDeliveryRate ?? 90);
  const quality = Number(s.qualityPassRate ?? 93);
  const response = Number(s.responseRate ?? 90);
  const cost = Number(s.costCompetitiveness ?? 85);
  return Number((onTime * 0.4 + quality * 0.3 + response * 0.15 + cost * 0.15).toFixed(1));
}

function getReliabilityTier(score: number): { label: string; colorClass: string; barClass: string } {
  if (score >= 92) {
    return {
      label: 'Preferred Partner',
      colorClass: 'text-emerald-600 dark:text-emerald-400',
      barClass: 'bg-emerald-500',
    };
  }
  if (score >= 85) {
    return {
      label: 'Reliable Vendor',
      colorClass: 'text-blue-600 dark:text-blue-400',
      barClass: 'bg-blue-500',
    };
  }
  return {
    label: 'Watchlist',
    colorClass: 'text-amber-600 dark:text-amber-400',
    barClass: 'bg-amber-500',
  };
}

export const SuppliersPage: React.FC = () => {
  const { showToast } = useApp();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [chartMode, setChartMode] = useState<'comparison' | 'trend'>('comparison');
  const [searchTerm, setSearchTerm] = useState('');
  const [hoveredSupplierId, setHoveredSupplierId] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Partial<Supplier>>({});

  const load = useCallback(async () => {
    const [sup, pos] = await Promise.all([
      api<Supplier[]>('/api/suppliers'),
      api<PurchaseOrder[]>('/api/purchase-orders'),
    ]);
    setSuppliers(sup);
    setPurchaseOrders(pos);
    setSelectedId((prev) => (prev && sup.some((s) => s.id === prev) ? prev : sup[0]?.id ?? null));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.id) {
      await api(`/api/suppliers/${form.id}`, { method: 'PUT', body: JSON.stringify(form) });
      showToast('Supplier & reliability metrics updated', 'success');
    } else {
      const created = await api<Supplier>('/api/suppliers', { method: 'POST', body: JSON.stringify(form) });
      setSelectedId(created.id);
      showToast('Supplier added', 'success');
    }
    setOpen(false);
    setForm({});
    await load();
  };

  const filteredSuppliers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.category || '').toLowerCase().includes(q) ||
        s.contactPerson.toLowerCase().includes(q)
    );
  }, [suppliers, searchTerm]);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === selectedId) || suppliers[0] || null,
    [suppliers, selectedId]
  );

  const fleetStats = useMemo(() => {
    if (suppliers.length === 0) {
      return { avgReliability: 0, avgOnTime: 0, avgLeadTime: 0, totalPoSpend: 0 };
    }
    const avgReliability =
      suppliers.reduce((sum, s) => sum + computeReliability(s), 0) / suppliers.length;
    const avgOnTime =
      suppliers.reduce((sum, s) => sum + (s.onTimeDeliveryRate ?? 90), 0) / suppliers.length;
    const avgLeadTime =
      suppliers.reduce((sum, s) => sum + (s.leadTimeDays ?? 5), 0) / suppliers.length;
    const totalPoSpend = purchaseOrders.reduce((sum, po) => sum + po.totalAmount, 0);
    return { avgReliability, avgOnTime, avgLeadTime, totalPoSpend };
  }, [suppliers, purchaseOrders]);

  const selectedMetrics = useMemo(() => {
    if (!selectedSupplier) return null;
    const onTime = selectedSupplier.onTimeDeliveryRate ?? 90;
    const quality = selectedSupplier.qualityPassRate ?? 93;
    const response = selectedSupplier.responseRate ?? 90;
    const cost = selectedSupplier.costCompetitiveness ?? 85;
    const score = computeReliability(selectedSupplier);
    const tier = getReliabilityTier(score);
    const vendorPos = purchaseOrders.filter((po) => po.supplierId === selectedSupplier.id);
    const receivedPos = vendorPos.filter((po) => po.status === 'Received').length;
    const totalSpend = vendorPos.reduce((sum, po) => sum + po.totalAmount, 0);
    const trend = selectedSupplier.monthlyPerformance || [
      { month: 'Jul', onTime: Math.max(60, onTime - 3), quality: Math.max(70, quality - 2) },
      { month: 'Aug', onTime: Math.max(60, onTime - 2), quality: Math.max(70, quality - 1) },
      { month: 'Sep', onTime: Math.max(60, onTime - 1), quality },
      { month: 'Oct', onTime, quality },
      { month: 'Nov', onTime: Math.min(100, onTime + 1), quality },
      { month: 'Dec', onTime, quality },
    ];
    return {
      score,
      tier,
      breakdown: [
        { label: 'On-Time Delivery', weight: '40%', value: onTime, barClass: 'bg-indigo-500' },
        { label: 'Quality & Defect-Free Rate', weight: '30%', value: quality, barClass: 'bg-emerald-500' },
        { label: 'Fulfillment & Response Speed', weight: '15%', value: response, barClass: 'bg-blue-500' },
        { label: 'Cost Competitiveness', weight: '15%', value: cost, barClass: 'bg-amber-500' },
      ],
      poCount: vendorPos.length,
      receivedPos,
      totalSpend,
      trend,
    };
  }, [selectedSupplier, purchaseOrders]);

  // SVG Trend chart path builder (for 6-month trend mode)
  const trendGeometry = useMemo(() => {
    if (!selectedMetrics) return null;
    const pts = selectedMetrics.trend;
    const w = 520;
    const h = 190;
    const padL = 34;
    const padR = 16;
    const padT = 18;
    const padB = 28;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const minY = 65;
    const maxY = 100;

    const mapPoint = (idx: number, val: number) => {
      const x = padL + (pts.length > 1 ? (idx / (pts.length - 1)) * plotW : plotW / 2);
      const clamped = Math.max(minY, Math.min(maxY, val));
      const y = padT + ((maxY - clamped) / (maxY - minY)) * plotH;
      return { x, y, val };
    };

    const onTimePts = pts.map((p, i) => ({ ...mapPoint(i, p.onTime), month: p.month }));
    const qualityPts = pts.map((p, i) => ({ ...mapPoint(i, p.quality), month: p.month }));

    const buildLine = (arr: { x: number; y: number }[]) =>
      arr.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

    const buildArea = (arr: { x: number; y: number }[]) =>
      `${buildLine(arr)} L ${arr[arr.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${arr[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

    return {
      w,
      h,
      padL,
      padR,
      padT,
      plotH,
      onTimePts,
      qualityPts,
      onTimeLine: buildLine(onTimePts),
      onTimeArea: buildArea(onTimePts),
      qualityLine: buildLine(qualityPts),
      targetY: padT + ((maxY - 90) / (maxY - minY)) * plotH,
    };
  }, [selectedMetrics]);

  return (
    <div className="space-y-6">
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Suppliers &amp; Vendor Reliability</h1>
          <p className="app-page-subtitle">
            Track delivery SLA adherence, inspection quality, lead times, and vendor scorecards.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-app-foreground-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter suppliers..."
              className="app-input app-input-search"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setForm({
                leadTimeDays: 5,
                onTimeDeliveryRate: 90,
                qualityPassRate: 94,
                responseRate: 90,
                costCompetitiveness: 86,
                category: 'Hardware & Components',
              });
              setOpen(true);
            }}
            className="app-button-primary text-sm whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> Add Supplier
          </button>
        </div>
      </div>

      {/* Performance Chart Widget + Reliability Breakdown */}
      {suppliers.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Supplier Performance Chart Widget */}
          <div className="lg:col-span-7 app-card p-6 flex flex-col justify-between space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="app-section-title">Supplier Performance Overview</h2>
                <p className="text-xs text-app-foreground-muted">
                  {chartMode === 'comparison'
                    ? 'Compare vendor on-time delivery, quality pass rate, and composite reliability. Click any vendor to inspect.'
                    : `6-month delivery and quality trend for ${selectedSupplier?.name || 'selected vendor'}.`}
                </p>
              </div>
              <div className="inline-flex rounded-xl overflow-hidden border border-app-border bg-app-surface-muted p-0.5">
                <button
                  type="button"
                  onClick={() => setChartMode('comparison')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition whitespace-nowrap ${
                    chartMode === 'comparison'
                      ? 'bg-app-surface text-app-primary shadow-sm'
                      : 'text-app-foreground-muted hover:text-app-foreground'
                  }`}
                >
                  Vendor Comparison
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('trend')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition whitespace-nowrap ${
                    chartMode === 'trend'
                      ? 'bg-app-surface text-app-primary shadow-sm'
                      : 'text-app-foreground-muted hover:text-app-foreground'
                  }`}
                >
                  6-Month Trend
                </button>
              </div>
            </div>

            {/* Fleet Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-y border-app-border">
              <div>
                <div className="text-xs text-app-foreground-muted">Fleet Reliability</div>
                <div className="text-xl font-semibold tabular-nums text-app-primary">
                  {fleetStats.avgReliability.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-xs text-app-foreground-muted">Avg On-Time Rate</div>
                <div className="text-xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {fleetStats.avgOnTime.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-xs text-app-foreground-muted">Avg Lead Time</div>
                <div className="text-xl font-semibold tabular-nums">{fleetStats.avgLeadTime.toFixed(1)}d</div>
              </div>
              <div>
                <div className="text-xs text-app-foreground-muted">Active PO Spend</div>
                <div className="text-xl font-semibold tabular-nums">{formatCurrency(fleetStats.totalPoSpend)}</div>
              </div>
            </div>

            {chartMode === 'comparison' ? (
              <div className="space-y-3 flex-1 flex flex-col justify-center">
                <div className="flex items-center justify-end gap-4 text-[11px] text-app-foreground-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500 inline-block" /> Reliability Score
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" /> On-Time Delivery
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-blue-400 inline-block" /> Quality Pass
                  </span>
                </div>

                <div className="space-y-3">
                  {suppliers.map((s) => {
                    const rel = computeReliability(s);
                    const onTime = s.onTimeDeliveryRate ?? 90;
                    const quality = s.qualityPassRate ?? 93;
                    const isSelected = selectedSupplier?.id === s.id;
                    const isHovered = hoveredSupplierId === s.id;

                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedId(s.id)}
                        onMouseEnter={() => setHoveredSupplierId(s.id)}
                        onMouseLeave={() => setHoveredSupplierId(null)}
                        className={`w-full text-left p-2.5 rounded-xl border transition ${
                          isSelected
                            ? 'border-app-primary/50 bg-app-primary/[0.06]'
                            : isHovered
                              ? 'border-app-border bg-app-surface-muted/50'
                              : 'border-transparent hover:bg-app-surface-muted/35'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="font-semibold text-app-foreground truncate">{s.name}</span>
                          <span className="font-mono tabular-nums text-app-foreground-muted shrink-0 ml-2">
                            Score {rel.toFixed(1)}% · On-Time {onTime}% · Quality {quality}%
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="w-full h-2 rounded-full bg-app-surface-muted overflow-hidden">
                            <div
                              className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                              style={{ width: `${Math.min(100, rel)}%` }}
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <div className="w-full h-1.5 rounded-full bg-app-surface-muted overflow-hidden">
                              <div
                                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                                style={{ width: `${Math.min(100, onTime)}%` }}
                              />
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-app-surface-muted overflow-hidden">
                              <div
                                className="h-full rounded-full bg-blue-400 transition-all duration-300"
                                style={{ width: `${Math.min(100, quality)}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              trendGeometry && (
                <div className="space-y-3 flex-1 flex flex-col justify-center">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-app-foreground inline-flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5 text-app-primary" />
                      {selectedSupplier?.name} — Monthly SLA Trajectory
                    </span>
                    <div className="flex items-center gap-4 text-[11px] text-app-foreground-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-0.5 bg-indigo-500 inline-block" /> On-Time %
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-0.5 bg-emerald-500 inline-block" /> Quality %
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-0.5 border-t border-dashed border-amber-500 inline-block" /> 90% Target
                      </span>
                    </div>
                  </div>

                  <svg
                    viewBox={`0 0 ${trendGeometry.w} ${trendGeometry.h}`}
                    className="w-full h-52 overflow-visible"
                    role="img"
                    aria-label="Supplier 6-month delivery and quality performance chart"
                  >
                    <defs>
                      <linearGradient id="sup-ontime-grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#6366f1" stopOpacity="0.22" />
                        <stop offset="100%" stopColor="#6366f1" stopOpacity="0.01" />
                      </linearGradient>
                    </defs>

                    {[70, 80, 90, 100].map((val) => {
                      const y =
                        trendGeometry.padT +
                        ((100 - val) / (100 - 65)) * trendGeometry.plotH;
                      return (
                        <g key={val}>
                          <line
                            x1={trendGeometry.padL}
                            y1={y}
                            x2={trendGeometry.w - trendGeometry.padR}
                            y2={y}
                            stroke="currentColor"
                            strokeOpacity={0.1}
                          />
                          <text
                            x={trendGeometry.padL - 6}
                            y={y + 3}
                            textAnchor="end"
                            fontSize="9"
                            fill="currentColor"
                            opacity={0.55}
                          >
                            {val}%
                          </text>
                        </g>
                      );
                    })}

                    {/* 90% SLA target line */}
                    <line
                      x1={trendGeometry.padL}
                      y1={trendGeometry.targetY}
                      x2={trendGeometry.w - trendGeometry.padR}
                      y2={trendGeometry.targetY}
                      stroke="#f59e0b"
                      strokeWidth="1.2"
                      strokeDasharray="4 3"
                    />

                    <path d={trendGeometry.onTimeArea} fill="url(#sup-ontime-grad)" />
                    <path d={trendGeometry.onTimeLine} fill="none" stroke="#6366f1" strokeWidth="2.4" />
                    <path d={trendGeometry.qualityLine} fill="none" stroke="#10b981" strokeWidth="2.2" />

                    {trendGeometry.onTimePts.map((pt, i) => (
                      <g key={pt.month}>
                        <circle cx={pt.x} cy={pt.y} r="4" fill="#6366f1" stroke="#ffffff" strokeWidth="1.5">
                          <title>{`${pt.month} On-Time: ${pt.val}%`}</title>
                        </circle>
                        <circle
                          cx={trendGeometry.qualityPts[i].x}
                          cy={trendGeometry.qualityPts[i].y}
                          r="3.5"
                          fill="#10b981"
                          stroke="#ffffff"
                          strokeWidth="1.5"
                        >
                          <title>{`${pt.month} Quality: ${trendGeometry.qualityPts[i].val}%`}</title>
                        </circle>
                        <text
                          x={pt.x}
                          y={trendGeometry.h - 6}
                          textAnchor="middle"
                          fontSize="10"
                          fill="currentColor"
                          opacity={0.7}
                        >
                          {pt.month}
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>
              )
            )}
          </div>

          {/* Reliability Rating Breakdown Panel */}
          {selectedSupplier && selectedMetrics && (
            <div className="lg:col-span-5 app-card p-6 flex flex-col justify-between space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-app-foreground-muted">Reliability Rating Breakdown</div>
                  <h2 className="text-lg font-semibold truncate mt-0.5">{selectedSupplier.name}</h2>
                  <div className="text-xs text-app-foreground-muted flex items-center gap-1.5 mt-0.5">
                    <span>{selectedSupplier.category || 'General Supply'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{selectedSupplier.leadTimeDays ?? 5}d avg lead time</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setForm(selectedSupplier);
                    setOpen(true);
                  }}
                  className="app-button-secondary py-1.5 px-3 text-xs shrink-0"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Update Rating
                </button>
              </div>

              {/* Overall Composite Score */}
              <div className="flex items-center justify-between py-3.5 border-y border-app-border">
                <div>
                  <div className="text-xs text-app-foreground-muted">Composite Reliability Score</div>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-3xl font-bold tabular-nums text-app-foreground">
                      {selectedMetrics.score.toFixed(1)}
                    </span>
                    <span className="text-xs text-app-foreground-muted tabular-nums">/ 100</span>
                  </div>
                </div>
                <div className={`text-right text-xs font-semibold inline-flex items-center gap-1.5 ${selectedMetrics.tier.colorClass}`}>
                  {selectedMetrics.score >= 92 ? (
                    <Award className="w-4 h-4" />
                  ) : selectedMetrics.score >= 85 ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <ShieldAlert className="w-4 h-4" />
                  )}
                  <span>{selectedMetrics.tier.label}</span>
                </div>
              </div>

              {/* Weighted Sub-Score Breakdown */}
              <div className="space-y-3.5">
                {selectedMetrics.breakdown.map((item) => (
                  <div key={item.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-app-foreground font-medium">
                        {item.label}{' '}
                        <span className="text-app-foreground-muted font-normal tabular-nums">({item.weight})</span>
                      </span>
                      <span className="font-mono font-semibold tabular-nums">{item.value}%</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-app-surface-muted overflow-hidden">
                      <div
                        className={`h-full rounded-full ${item.barClass} transition-all duration-300`}
                        style={{ width: `${Math.min(100, item.value)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Linked PO Volume */}
              <div className="grid grid-cols-3 gap-3 pt-3 border-t border-app-border text-xs">
                <div>
                  <div className="text-app-foreground-muted">Orders Placed</div>
                  <div className="font-semibold text-sm tabular-nums mt-0.5">{selectedMetrics.poCount}</div>
                </div>
                <div>
                  <div className="text-app-foreground-muted">Received</div>
                  <div className="font-semibold text-sm tabular-nums mt-0.5">{selectedMetrics.receivedPos}</div>
                </div>
                <div>
                  <div className="text-app-foreground-muted">Total Spend</div>
                  <div className="font-semibold text-sm tabular-nums mt-0.5">
                    {formatCurrency(selectedMetrics.totalSpend)}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Supplier Directory */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredSuppliers.map((s) => {
          const score = computeReliability(s);
          const tier = getReliabilityTier(score);
          const vendorPos = purchaseOrders.filter((po) => po.supplierId === s.id);
          const isSelected = selectedSupplier?.id === s.id;

          return (
            <div
              key={s.id}
              onClick={() => setSelectedId(s.id)}
              className={`app-card p-6 space-y-3 cursor-pointer transition ${
                isSelected ? 'ring-2 ring-app-primary/60' : 'hover:shadow-card-hover'
              }`}
            >
              <div className="flex justify-between items-start gap-2">
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold truncate">{s.name}</h3>
                  <p className="text-xs text-app-foreground-muted truncate">
                    {s.category || 'General Supply'} · {s.leadTimeDays ?? 5}d lead time
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-base font-bold tabular-nums">{score.toFixed(1)}%</div>
                  <div className={`text-[11px] font-medium ${tier.colorClass}`}>{tier.label}</div>
                </div>
              </div>

              <div className="space-y-1 text-xs text-app-foreground-muted pt-1">
                <p className="text-sm text-app-foreground">Contact: {s.contactPerson}</p>
                <p>Email: {s.email}</p>
                <p>Order Email: {s.orderEmail}</p>
                <p>Phone: {s.phone}</p>
                <p>{s.address}</p>
              </div>

              <div className="pt-3 border-t border-app-border flex items-center justify-between text-xs text-app-foreground-muted tabular-nums">
                <span>On-Time: {s.onTimeDeliveryRate ?? 90}%</span>
                <span>Quality: {s.qualityPassRate ?? 93}%</span>
                <span>{vendorPos.length} PO{vendorPos.length === 1 ? '' : 's'}</span>
              </div>
            </div>
          );
        })}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={save} className="app-card max-w-md w-full p-6 space-y-3 max-h-[90vh] overflow-y-auto">
            <h3 className="app-section-title">{form.id ? 'Edit Supplier & Reliability Rating' : 'New Supplier'}</h3>
            <input
              required
              placeholder="Vendor Name"
              value={form.name || ''}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <input
              placeholder="Category (e.g., Networking Hardware)"
              value={form.category || ''}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            />
            <input
              placeholder="Contact Person"
              value={form.contactPerson || ''}
              onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
            />
            <input
              type="email"
              placeholder="Order Email"
              value={form.orderEmail || ''}
              onChange={(e) => setForm({ ...form, orderEmail: e.target.value, email: form.email || e.target.value })}
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="Phone"
                value={form.phone || ''}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
              <input
                type="number"
                min={1}
                placeholder="Lead Time (days)"
                value={form.leadTimeDays ?? 5}
                onChange={(e) => setForm({ ...form, leadTimeDays: Number(e.target.value) })}
              />
            </div>
            <input
              placeholder="Address"
              value={form.address || ''}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />

            <div className="pt-2 border-t border-app-border space-y-2">
              <div className="text-xs font-semibold">Reliability Scorecard Metrics (%)</div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] mb-1">On-Time Delivery %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={form.onTimeDeliveryRate ?? 90}
                    onChange={(e) => setForm({ ...form, onTimeDeliveryRate: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] mb-1">Quality Pass %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={form.qualityPassRate ?? 94}
                    onChange={(e) => setForm({ ...form, qualityPassRate: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] mb-1">Response Speed %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={form.responseRate ?? 90}
                    onChange={(e) => setForm({ ...form, responseRate: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] mb-1">Cost Score %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={form.costCompetitiveness ?? 85}
                    onChange={(e) => setForm({ ...form, costCompetitiveness: Number(e.target.value) })}
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpen(false)} className="app-button-secondary text-sm">
                Cancel
              </button>
              <button type="submit" className="app-button-primary text-sm">
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const PurchaseOrdersPage: React.FC = () => {
  const { showToast } = useApp();
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ supplierId: 1, productId: 1, quantity: 10, notes: '' });

  const load = useCallback(async () => {
    const [po, sup, prod] = await Promise.all([
      api<PurchaseOrder[]>('/api/purchase-orders'),
      api<Supplier[]>('/api/suppliers'),
      api<Product[]>('/api/products'),
    ]);
    setOrders(po);
    setSuppliers(sup);
    setProducts(prod);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const receivePo = async (id: number) => {
    await api(`/api/purchase-orders/${id}/receive`, { method: 'POST' });
    showToast('Purchase order received & inventory updated!', 'success');
    await load();
  };

  const createPo = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find((p) => p.id === form.productId);
    const totalAmount = (prod?.costPrice || 100) * form.quantity;
    await api('/api/purchase-orders', {
      method: 'POST',
      body: JSON.stringify({ ...form, totalAmount, status: 'Ordered' }),
    });
    showToast('Purchase Order created', 'success');
    setOpen(false);
    await load();
  };

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Purchase Orders</h1>
          <p className="app-page-subtitle">Streamlined procurement with automatic inventory updates on receipt.</p>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="app-button-primary text-sm">
          <Plus className="w-4 h-4" /> New Purchase Order
        </button>
      </div>

      <div className="app-card overflow-x-auto">
        <table className="app-table">
          <thead className="app-table-head">
            <tr>
              <th>PO #</th>
              <th>Supplier</th>
              <th>Product</th>
              <th>Qty</th>
              <th>Total</th>
              <th>Date</th>
              <th>Status</th>
              <th className="text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((po) => {
              const sup = suppliers.find((s) => s.id === po.supplierId);
              const prod = products.find((p) => p.id === po.productId);
              return (
                <tr key={po.id} className="app-table-row">
                  <td className="font-mono text-xs font-semibold">{po.poNumber}</td>
                  <td>{sup?.name || 'Supplier'}</td>
                  <td>{prod?.name || `Product #${po.productId}`}</td>
                  <td>{po.quantity}</td>
                  <td className="font-semibold">{formatCurrency(po.totalAmount)}</td>
                  <td>{po.orderDate}</td>
                  <td><span className="app-badge">{po.status}</span></td>
                  <td className="text-right">
                    {po.status !== 'Received' && (
                      <button type="button" onClick={() => receivePo(po.id)} className="app-button-secondary py-1 px-3 text-xs">
                        Receive Stock
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={createPo} className="app-card max-w-md w-full p-6 space-y-4">
            <h3 className="app-section-title">New Purchase Order</h3>
            <div>
              <label className="block mb-1">Supplier</label>
              <select value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: Number(e.target.value) })}>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block mb-1">Product</label>
              <select value={form.productId} onChange={(e) => setForm({ ...form, productId: Number(e.target.value) })}>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} (Stock: {p.currentQuantity})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block mb-1">Quantity</label>
              <input type="number" min={1} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })} />
            </div>
            <div>
              <label className="block mb-1">Notes</label>
              <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Create PO</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const SalesOrdersPage: React.FC = () => {
  const { showToast } = useApp();
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ clientId: 1, totalAmount: 15000, notes: '' });

  const load = useCallback(async () => {
    const [so, cl] = await Promise.all([api<SalesOrder[]>('/api/sales-orders'), api<Client[]>('/api/clients')]);
    setOrders(so);
    setClients(cl);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const updateStatus = async (so: SalesOrder, status: SalesOrder['status']) => {
    await api(`/api/sales-orders/${so.id}`, { method: 'PUT', body: JSON.stringify({ status }) });
    showToast(`${so.soNumber} marked ${status}`, 'success');
    await load();
  };

  const createSo = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/sales-orders', {
      method: 'POST',
      body: JSON.stringify({ ...form, projectId: null, status: 'Draft' }),
    });
    showToast('Sales Order created', 'success');
    setOpen(false);
    await load();
  };

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Sales Orders</h1>
          <p className="app-page-subtitle">Manage quote-to-delivery fulfillment workflows.</p>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="app-button-primary text-sm">
          <Plus className="w-4 h-4" /> New Sales Order
        </button>
      </div>

      <div className="app-card overflow-x-auto">
        <table className="app-table">
          <thead className="app-table-head">
            <tr>
              <th>Order #</th>
              <th>Client</th>
              <th>Date</th>
              <th>Total</th>
              <th>Notes</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((so) => (
              <tr key={so.id} className="app-table-row">
                <td className="font-mono text-xs font-semibold">{so.soNumber}</td>
                <td>{clients.find((c) => c.id === so.clientId)?.companyName || 'Direct'}</td>
                <td>{so.orderDate}</td>
                <td className="font-semibold text-app-success">{formatCurrency(so.totalAmount)}</td>
                <td className="text-xs text-app-foreground-muted">{so.notes}</td>
                <td>
                  <select
                    value={so.status}
                    onChange={(e) => updateStatus(so, e.target.value as SalesOrder['status'])}
                    className="py-1 text-xs max-w-[140px]"
                  >
                    {(['Draft', 'Confirmed', 'Shipped', 'Invoiced', 'Cancelled'] as const).map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={createSo} className="app-card max-w-md w-full p-6 space-y-4">
            <h3 className="app-section-title">New Sales Order</h3>
            <div>
              <label className="block mb-1">Client</label>
              <select value={form.clientId} onChange={(e) => setForm({ ...form, clientId: Number(e.target.value) })}>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.companyName}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block mb-1">Total Amount ($)</label>
              <input type="number" value={form.totalAmount} onChange={(e) => setForm({ ...form, totalAmount: Number(e.target.value) })} />
            </div>
            <div>
              <label className="block mb-1">Notes</label>
              <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Create SO</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
