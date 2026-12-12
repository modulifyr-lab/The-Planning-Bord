import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Award, CheckCircle2, Edit3, Plus, Search, ShieldAlert, TrendingUp, X } from 'lucide-react';
import { api, formatCurrency } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Badge, Button, Tabs } from '../components/ui/Primitives';
import { ErpListReport, type ErpColumn } from '../components/erp/ErpListReport';
import { ErpObjectPage } from '../components/erp/ErpObjectPage';
import { ErpDrawer } from '../components/erp/ErpDrawer';
import type { Client, Product, PurchaseOrder, SalesOrder, Supplier } from '../../server/types';

function computeReliability(s: Partial<Supplier>): number {
  if (typeof s.reliabilityScore === 'number') return s.reliabilityScore;
  const onTime = Number(s.onTimeDeliveryRate ?? 90);
  const quality = Number(s.qualityPassRate ?? 93);
  const response = Number(s.responseRate ?? 90);
  const cost = Number(s.costCompetitiveness ?? 85);
  return Number((onTime * 0.4 + quality * 0.3 + response * 0.15 + cost * 0.15).toFixed(1));
}

function getReliabilityTier(score: number): { label: string; tone: 'success' | 'info' | 'warning' } {
  if (score >= 92) return { label: 'Preferred Partner', tone: 'success' };
  if (score >= 85) return { label: 'Reliable Vendor', tone: 'info' };
  return { label: 'Watchlist', tone: 'warning' };
}

export const SuppliersPage: React.FC = () => {
  const { showToast } = useApp();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [chartMode, setChartMode] = useState<'comparison' | 'trend'>('comparison');
  const [searchTerm, setSearchTerm] = useState('');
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
    if (suppliers.length === 0) return { avgReliability: 0, avgOnTime: 0, avgLeadTime: 0, totalPoSpend: 0 };
    const avgReliability = suppliers.reduce((sum, s) => sum + computeReliability(s), 0) / suppliers.length;
    const avgOnTime = suppliers.reduce((sum, s) => sum + (s.onTimeDeliveryRate ?? 90), 0) / suppliers.length;
    const avgLeadTime = suppliers.reduce((sum, s) => sum + (s.leadTimeDays ?? 5), 0) / suppliers.length;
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
        { label: 'On-Time Delivery', weight: '40%', value: onTime, barClass: 'bg-[#3B82F6]' },
        { label: 'Quality & Defect-Free Rate', weight: '30%', value: quality, barClass: 'bg-[#34D399]' },
        { label: 'Fulfillment & Response Speed', weight: '15%', value: response, barClass: 'bg-[#60A5FA]' },
        { label: 'Cost Competitiveness', weight: '15%', value: cost, barClass: 'bg-[#FBBF24]' },
      ],
      poCount: vendorPos.length,
      receivedPos,
      totalSpend,
      trend,
    };
  }, [selectedSupplier, purchaseOrders]);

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
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">
            Suppliers &amp; Vendor Reliability
          </h1>
          <p className="text-[13px] text-[#9CA3AF] mt-0.5">
            Track delivery SLA adherence, inspection quality, lead times, and vendor scorecards.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-60">
            <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter suppliers..."
              className="pl-8 h-8 text-[13px]"
            />
          </div>
          <Button
            variant="primary"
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
          >
            <Plus className="w-4 h-4" /> Add Supplier
          </Button>
        </div>
      </div>

      {suppliers.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-7 glass-tier-1 rounded-[10px] p-4 flex flex-col justify-between space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#F3F4F6]">Supplier Performance Overview</h2>
                <p className="text-xs text-[#6B7280]">
                  {chartMode === 'comparison'
                    ? 'Compare vendor delivery, quality, and composite reliability.'
                    : `6-month delivery and quality trend for ${selectedSupplier?.name || 'vendor'}.`}
                </p>
              </div>
              <Tabs
                value={chartMode}
                onChange={(v) => setChartMode(v as 'comparison' | 'trend')}
                items={[
                  { id: 'comparison', label: 'Comparison' },
                  { id: 'trend', label: '6M Trend' },
                ]}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-2.5 border-y border-white/[0.07]">
              <div>
                <div className="text-[11px] text-[#6B7280] uppercase">Fleet Reliability</div>
                <div className="text-lg font-semibold tabular-nums text-[#F3F4F6]">
                  {fleetStats.avgReliability.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#6B7280] uppercase">Avg On-Time</div>
                <div className="text-lg font-semibold tabular-nums text-[#F3F4F6]">
                  {fleetStats.avgOnTime.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#6B7280] uppercase">Avg Lead Time</div>
                <div className="text-lg font-semibold tabular-nums text-[#F3F4F6]">
                  {fleetStats.avgLeadTime.toFixed(1)}d
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#6B7280] uppercase">Active PO Spend</div>
                <div className="text-lg font-semibold tabular-nums text-[#F3F4F6]">
                  {formatCurrency(fleetStats.totalPoSpend)}
                </div>
              </div>
            </div>

            {chartMode === 'comparison' ? (
              <div className="space-y-2.5">
                {suppliers.map((s) => {
                  const rel = computeReliability(s);
                  const onTime = s.onTimeDeliveryRate ?? 90;
                  const quality = s.qualityPassRate ?? 93;
                  const isSelected = selectedSupplier?.id === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedId(s.id)}
                      className={`w-full text-left p-2.5 rounded-md border transition-colors ${
                        isSelected
                          ? 'border-app-primary/50 bg-[rgba(59,130,246,0.08)]'
                          : 'border-white/[0.06] bg-[#141820] hover:border-white/[0.14]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-[#F3F4F6] truncate">{s.name}</span>
                        <span className="font-mono tabular-nums text-[#9CA3AF] shrink-0 ml-2">
                          Score {rel.toFixed(1)}% · OT {onTime}% · Q {quality}%
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="w-full h-1.5 rounded bg-[#090B0F] overflow-hidden">
                          <div className="h-full bg-[#3B82F6]" style={{ width: `${Math.min(100, rel)}%` }} />
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="w-full h-1 rounded bg-[#090B0F] overflow-hidden">
                            <div className="h-full bg-[#34D399]" style={{ width: `${Math.min(100, onTime)}%` }} />
                          </div>
                          <div className="w-full h-1 rounded bg-[#090B0F] overflow-hidden">
                            <div className="h-full bg-[#60A5FA]" style={{ width: `${Math.min(100, quality)}%` }} />
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              trendGeometry && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#F3F4F6] inline-flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5 text-[#3B82F6]" />
                      {selectedSupplier?.name} — Monthly SLA Trajectory
                    </span>
                    <div className="flex items-center gap-3 text-[11px] text-[#9CA3AF]">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-0.5 bg-[#3B82F6] inline-block" /> On-Time
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-0.5 bg-[#34D399] inline-block" /> Quality
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-0.5 border-t border-dashed border-[#FBBF24] inline-block" /> 90% Target
                      </span>
                    </div>
                  </div>
                  <svg viewBox={`0 0 ${trendGeometry.w} ${trendGeometry.h}`} className="w-full h-48 overflow-visible">
                    <defs>
                      <linearGradient id="sup-ontime-grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.24" />
                        <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.01" />
                      </linearGradient>
                    </defs>
                    {[70, 80, 90, 100].map((val) => {
                      const y = trendGeometry.padT + ((100 - val) / (100 - 65)) * trendGeometry.plotH;
                      return (
                        <g key={val}>
                          <line x1={trendGeometry.padL} y1={y} x2={trendGeometry.w - trendGeometry.padR} y2={y} stroke="rgba(255,255,255,0.07)" />
                          <text x={trendGeometry.padL - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#6B7280">
                            {val}%
                          </text>
                        </g>
                      );
                    })}
                    <line x1={trendGeometry.padL} y1={trendGeometry.targetY} x2={trendGeometry.w - trendGeometry.padR} y2={trendGeometry.targetY} stroke="#FBBF24" strokeWidth="1.2" strokeDasharray="4 3" />
                    <path d={trendGeometry.onTimeArea} fill="url(#sup-ontime-grad)" />
                    <path d={trendGeometry.onTimeLine} fill="none" stroke="#3B82F6" strokeWidth="2" />
                    <path d={trendGeometry.qualityLine} fill="none" stroke="#34D399" strokeWidth="1.75" />
                    {trendGeometry.onTimePts.map((pt, i) => (
                      <g key={pt.month}>
                        <circle cx={pt.x} cy={pt.y} r="3.5" fill="#3B82F6" />
                        <circle cx={trendGeometry.qualityPts[i].x} cy={trendGeometry.qualityPts[i].y} r="3" fill="#34D399" />
                        <text x={pt.x} y={trendGeometry.h - 6} textAnchor="middle" fontSize="10" fill="#9CA3AF">
                          {pt.month}
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>
              )
            )}
          </div>

          {selectedSupplier && selectedMetrics && (
            <div className="lg:col-span-5 glass-tier-1 rounded-[10px] p-4 flex flex-col justify-between space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] uppercase tracking-wider text-[#6B7280]">Reliability Breakdown</div>
                  <h2 className="text-base font-semibold text-[#F3F4F6] truncate mt-0.5">{selectedSupplier.name}</h2>
                  <div className="text-xs text-[#9CA3AF] mt-0.5 tabular-nums">
                    {selectedSupplier.category || 'General Supply'} · {selectedSupplier.leadTimeDays ?? 5}d lead time
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => {
                    setForm(selectedSupplier);
                    setOpen(true);
                  }}
                >
                  <Edit3 className="w-3.5 h-3.5" /> Update
                </Button>
              </div>

              <div className="flex items-center justify-between py-3 border-y border-white/[0.07]">
                <div>
                  <div className="text-[11px] text-[#6B7280] uppercase">Composite Score</div>
                  <div className="flex items-baseline gap-1.5 mt-0.5">
                    <span className="text-2xl font-semibold tabular-nums text-[#F3F4F6]">
                      {selectedMetrics.score.toFixed(1)}
                    </span>
                    <span className="text-xs text-[#6B7280]">/ 100</span>
                  </div>
                </div>
                <Badge tone={selectedMetrics.tier.tone}>
                  {selectedMetrics.score >= 92 ? (
                    <Award className="w-3 h-3" />
                  ) : selectedMetrics.score >= 85 ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : (
                    <ShieldAlert className="w-3 h-3" />
                  )}
                  {selectedMetrics.tier.label}
                </Badge>
              </div>

              <div className="space-y-3">
                {selectedMetrics.breakdown.map((item) => (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#F3F4F6]">
                        {item.label} <span className="text-[#6B7280]">({item.weight})</span>
                      </span>
                      <span className="font-mono tabular-nums text-[#F3F4F6]">{item.value}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded bg-[#141820] overflow-hidden">
                      <div className={`h-full ${item.barClass}`} style={{ width: `${Math.min(100, item.value)}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-3 pt-2.5 border-t border-white/[0.07] text-xs">
                <div>
                  <div className="text-[11px] text-[#6B7280]">Orders</div>
                  <div className="font-semibold tabular-nums text-[#F3F4F6]">{selectedMetrics.poCount}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6B7280]">Received</div>
                  <div className="font-semibold tabular-nums text-[#F3F4F6]">{selectedMetrics.receivedPos}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#6B7280]">Spend</div>
                  <div className="font-semibold tabular-nums text-[#F3F4F6]">{formatCurrency(selectedMetrics.totalSpend)}</div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Supplier Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {filteredSuppliers.map((s) => {
          const score = computeReliability(s);
          const tier = getReliabilityTier(score);
          const vendorPos = purchaseOrders.filter((po) => po.supplierId === s.id);
          const isSelected = selectedSupplier?.id === s.id;
          return (
            <div
              key={s.id}
              onClick={() => setSelectedId(s.id)}
              className={`glass-tier-1 rounded-[10px] p-4 space-y-2.5 cursor-pointer transition-colors ${
                isSelected ? 'border-app-primary/60 bg-[#141820]' : 'hover:border-white/[0.15]'
              }`}
            >
              <div className="flex justify-between items-start gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[#F3F4F6] truncate">{s.name}</h3>
                  <p className="text-[11px] text-[#9CA3AF] truncate">
                    {s.category || 'General Supply'} · {s.leadTimeDays ?? 5}d lead
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-semibold font-mono tabular-nums text-[#F3F4F6]">{score.toFixed(1)}%</div>
                  <Badge tone={tier.tone}>{tier.label}</Badge>
                </div>
              </div>
              <div className="space-y-0.5 text-xs text-[#9CA3AF]">
                <div className="text-[#F3F4F6]">{s.contactPerson}</div>
                <div className="truncate">{s.orderEmail || s.email}</div>
                <div>{s.phone}</div>
              </div>
              <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-[11px] font-mono tabular-nums text-[#6B7280]">
                <span>OT: {s.onTimeDeliveryRate ?? 90}%</span>
                <span>Quality: {s.qualityPassRate ?? 93}%</span>
                <span>{vendorPos.length} POs</span>
              </div>
            </div>
          );
        })}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={save} className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F3F4F6]">
                {form.id ? 'Edit Supplier & Scorecard' : 'New Supplier'}
              </h3>
              <button type="button" onClick={() => setOpen(false)} className="text-[#9CA3AF] hover:text-[#F3F4F6]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input required placeholder="Vendor Name" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input placeholder="Category" value={form.category || ''} onChange={(e) => setForm({ ...form, category: e.target.value })} />
            <input placeholder="Contact Person" value={form.contactPerson || ''} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} />
            <input
              type="email"
              placeholder="Order Email"
              value={form.orderEmail || ''}
              onChange={(e) => setForm({ ...form, orderEmail: e.target.value, email: form.email || e.target.value })}
            />
            <div className="grid grid-cols-2 gap-2">
              <input placeholder="Phone" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <input type="number" min={1} placeholder="Lead Time (d)" value={form.leadTimeDays ?? 5} onChange={(e) => setForm({ ...form, leadTimeDays: Number(e.target.value) })} />
            </div>
            <input placeholder="Address" value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            <div className="pt-2 border-t border-white/[0.08] space-y-2">
              <div className="text-xs font-semibold text-[#9CA3AF]">Reliability Metrics (%)</div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block mb-1">On-Time %</label>
                  <input type="number" min={0} max={100} value={form.onTimeDeliveryRate ?? 90} onChange={(e) => setForm({ ...form, onTimeDeliveryRate: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="block mb-1">Quality %</label>
                  <input type="number" min={0} max={100} value={form.qualityPassRate ?? 94} onChange={(e) => setForm({ ...form, qualityPassRate: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="block mb-1">Response %</label>
                  <input type="number" min={0} max={100} value={form.responseRate ?? 90} onChange={(e) => setForm({ ...form, responseRate: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="block mb-1">Cost Score %</label>
                  <input type="number" min={0} max={100} value={form.costCompetitiveness ?? 85} onChange={(e) => setForm({ ...form, costCompetitiveness: Number(e.target.value) })} />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Save</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const PurchaseOrdersPage: React.FC = () => {
  const { showToast } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedPo, setSelectedPo] = useState<PurchaseOrder | null>(null);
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

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      const pid = Number(searchParams.get('productId'));
      if (pid) setForm((prev) => ({ ...prev, productId: pid }));
      setOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const receivePo = async (id: number) => {
    await api(`/api/purchase-orders/${id}/receive`, { method: 'POST' });
    showToast('Purchase order received & inventory updated!', 'success');
    await load();
    setSelectedPo((prev) => (prev && prev.id === id ? { ...prev, status: 'Received' } : prev));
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

  if (selectedPo) {
    const sup = suppliers.find((s) => s.id === selectedPo.supplierId);
    const prod = products.find((p) => p.id === selectedPo.productId);
    return (
      <ErpObjectPage
        documentId={selectedPo.poNumber}
        title={`${sup?.name || 'Supplier'} — ${prod?.name || `Product #${selectedPo.productId}`}`}
        status={selectedPo.status}
        onBack={() => setSelectedPo(null)}
        lifecycleStages={['Draft', 'Ordered', 'Received']}
        currentStage={selectedPo.status}
        facts={[
          { label: 'Vendor', value: sup?.name || 'Supplier' },
          { label: 'Order Date', value: selectedPo.orderDate },
          { label: 'Quantity', value: `${selectedPo.quantity} units` },
          { label: 'Total Amount', value: formatCurrency(selectedPo.totalAmount) },
        ]}
        actions={
          selectedPo.status !== 'Received' && (
            <Button variant="primary" size="sm" onClick={() => receivePo(selectedPo.id)}>
              Receive Stock into Inventory
            </Button>
          )
        }
        tabs={[
          {
            id: 'lines',
            label: 'Line Items',
            content: (
              <div className="overflow-x-auto">
                <table>
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Item</th>
                      <th className="text-right">Qty</th>
                      <th className="text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="font-mono text-xs text-[#9CA3AF]">{prod?.sku || '—'}</td>
                      <td className="font-medium text-[#F3F4F6]">{prod?.name || `Product #${selectedPo.productId}`}</td>
                      <td className="text-right font-mono tabular-nums">{selectedPo.quantity}</td>
                      <td className="text-right font-mono tabular-nums">{formatCurrency(selectedPo.totalAmount)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ),
          },
          {
            id: 'notes',
            label: 'Receiving Notes',
            content: <div className="text-xs text-[#9CA3AF]">{selectedPo.notes || 'No receiving instructions logged.'}</div>,
          },
        ]}
        chatterEntries={[
          {
            id: 'po-init',
            type: 'audit',
            author: 'Procurement System',
            timestamp: selectedPo.orderDate,
            message: `Purchase Order ${selectedPo.poNumber} created with status ${selectedPo.status}.`,
          },
        ]}
      />
    );
  }

  const columns: ErpColumn<PurchaseOrder>[] = [
    { key: 'po', label: 'PO #', sortValue: (po) => po.poNumber, render: (po) => <span className="font-mono text-xs font-semibold text-[#F3F4F6]">{po.poNumber}</span> },
    { key: 'sup', label: 'Supplier', render: (po) => <span>{suppliers.find((s) => s.id === po.supplierId)?.name || 'Supplier'}</span> },
    { key: 'prod', label: 'Product', render: (po) => <span>{products.find((p) => p.id === po.productId)?.name || `Product #${po.productId}`}</span> },
    { key: 'qty', label: 'Qty', align: 'right', sortValue: (po) => po.quantity, render: (po) => <span className="font-mono">{po.quantity}</span> },
    { key: 'total', label: 'Total', align: 'right', sortValue: (po) => po.totalAmount, render: (po) => <span className="font-mono font-medium">{formatCurrency(po.totalAmount)}</span> },
    { key: 'date', label: 'Date', sortValue: (po) => po.orderDate, render: (po) => <span className="font-mono text-xs text-[#9CA3AF]">{po.orderDate}</span> },
    { key: 'status', label: 'Status', render: (po) => <Badge status={po.status}>{po.status}</Badge> },
    {
      key: 'action',
      label: 'Action',
      align: 'right',
      render: (po) =>
        po.status !== 'Received' ? (
          <div onClick={(e) => e.stopPropagation()}>
            <Button variant="secondary" size="xs" onClick={() => receivePo(po.id)}>
              Receive Stock
            </Button>
          </div>
        ) : (
          <span className="text-xs text-[#6B7280]">Completed</span>
        ),
    },
  ];

  return (
    <div>
      <ErpListReport
        title="Purchase Orders"
        subtitle="Procurement orders with automatic inventory stock updates on receipt"
        rows={orders}
        rowKey={(po) => po.id}
        columns={columns}
        searchPlaceholder="Filter PO #, supplier, or product..."
        savedViews={[
          { id: 'all', label: 'All POs', predicate: () => true },
          { id: 'open', label: 'Open / Ordered', predicate: (po) => po.status !== 'Received' },
          { id: 'received', label: 'Received', predicate: (po) => po.status === 'Received' },
        ]}
        primaryAction={{ label: 'New Purchase Order', onClick: () => setOpen(true) }}
        onRowClick={(po) => setSelectedPo(po)}
      />

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={createPo} className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#F3F4F6]">New Purchase Order</h3>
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
              <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Create PO</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const SalesOrdersPage: React.FC = () => {
  const { showToast } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedSo, setSelectedSo] = useState<SalesOrder | null>(null);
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

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const updateStatus = async (so: SalesOrder, status: SalesOrder['status']) => {
    await api(`/api/sales-orders/${so.id}`, { method: 'PUT', body: JSON.stringify({ status }) });
    showToast(`${so.soNumber} marked ${status}`, 'success');
    await load();
    setSelectedSo((prev) => (prev && prev.id === so.id ? { ...prev, status } : prev));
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

  const columns: ErpColumn<SalesOrder>[] = [
    { key: 'so', label: 'Order #', sortValue: (so) => so.soNumber, render: (so) => <span className="font-mono text-xs font-semibold text-[#F3F4F6]">{so.soNumber}</span> },
    { key: 'client', label: 'Client', render: (so) => <span>{clients.find((c) => c.id === so.clientId)?.companyName || 'Direct'}</span> },
    { key: 'date', label: 'Date', sortValue: (so) => so.orderDate, render: (so) => <span className="font-mono text-xs text-[#9CA3AF]">{so.orderDate}</span> },
    { key: 'total', label: 'Amount', align: 'right', sortValue: (so) => so.totalAmount, render: (so) => <span className="font-mono font-medium text-[#F3F4F6]">{formatCurrency(so.totalAmount)}</span> },
    { key: 'notes', label: 'Notes', render: (so) => <span className="text-xs text-[#9CA3AF] truncate max-w-[200px] inline-block">{so.notes || '—'}</span> },
    {
      key: 'status',
      label: 'Status',
      render: (so) => (
        <div onClick={(e) => e.stopPropagation()}>
          <select
            value={so.status}
            onChange={(e) => updateStatus(so, e.target.value as SalesOrder['status'])}
            className="h-7 py-0.5 text-xs max-w-[130px]"
          >
            {(['Draft', 'Confirmed', 'Shipped', 'Invoiced', 'Cancelled'] as const).map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>
      ),
    },
  ];

  return (
    <div>
      <ErpListReport
        title="Sales Orders"
        subtitle="Manage quote-to-delivery fulfillment workflows"
        rows={orders}
        rowKey={(so) => so.id}
        columns={columns}
        searchPlaceholder="Filter SO #, client, notes..."
        savedViews={[
          { id: 'all', label: 'All Orders', predicate: () => true },
          { id: 'open', label: 'Active', predicate: (so) => so.status !== 'Invoiced' && so.status !== 'Cancelled' },
          { id: 'invoiced', label: 'Invoiced', predicate: (so) => so.status === 'Invoiced' },
        ]}
        primaryAction={{ label: 'New Sales Order', onClick: () => setOpen(true) }}
        onRowClick={(so) => setSelectedSo(so)}
      />

      <ErpDrawer
        open={Boolean(selectedSo)}
        onClose={() => setSelectedSo(null)}
        title={selectedSo?.soNumber || ''}
        subtitle={selectedSo ? clients.find((c) => c.id === selectedSo.clientId)?.companyName || 'Direct Sale' : undefined}
        status={selectedSo?.status}
        footer={
          selectedSo && (
            <>
              <Button variant="ghost" onClick={() => setSelectedSo(null)}>Close</Button>
              <div className="flex items-center gap-2">
                {selectedSo.status === 'Draft' && (
                  <Button variant="primary" size="xs" onClick={() => updateStatus(selectedSo, 'Confirmed')}>
                    Confirm Order
                  </Button>
                )}
                {selectedSo.status === 'Confirmed' && (
                  <Button variant="primary" size="xs" onClick={() => updateStatus(selectedSo, 'Shipped')}>
                    Mark Shipped
                  </Button>
                )}
                {selectedSo.status === 'Shipped' && (
                  <Button variant="primary" size="xs" onClick={() => updateStatus(selectedSo, 'Invoiced')}>
                    Mark Invoiced
                  </Button>
                )}
              </div>
            </>
          )
        }
      >
        {selectedSo && (
          <div className="space-y-3">
            <div className="rounded-md border border-white/[0.07] bg-[#141820] p-3">
              <div className="text-[11px] uppercase text-[#6B7280]">Order Total</div>
              <div className="text-xl font-semibold tabular-nums text-[#F3F4F6] mt-0.5">
                {formatCurrency(selectedSo.totalAmount)}
              </div>
            </div>
            <div className="rounded-md border border-white/[0.07] bg-[#141820] p-3 space-y-1">
              <div className="text-[11px] uppercase text-[#6B7280]">Fulfillment Stage</div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(['Draft', 'Confirmed', 'Shipped', 'Invoiced'] as const).map((st) => (
                  <Button
                    key={st}
                    size="xs"
                    variant={selectedSo.status === st ? 'primary' : 'secondary'}
                    onClick={() => updateStatus(selectedSo, st)}
                  >
                    {st}
                  </Button>
                ))}
              </div>
            </div>
            <div className="rounded-md border border-white/[0.07] bg-[#141820] p-3">
              <div className="text-[11px] uppercase text-[#6B7280]">Order Notes</div>
              <div className="text-xs text-[#9CA3AF] mt-1">{selectedSo.notes || 'No notes provided.'}</div>
            </div>
          </div>
        )}
      </ErpDrawer>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={createSo} className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#F3F4F6]">New Sales Order</h3>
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
              <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Create SO</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
