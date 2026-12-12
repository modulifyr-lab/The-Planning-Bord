import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  Edit3,
  FileText,
  Package,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { api, formatCurrency } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Badge, Button, Tabs } from '../components/ui/Primitives';
import { ConfirmDialog, PermissionGate } from '../components/ui/StateComponents';
import { ErpListReport, type ErpColumn } from '../components/erp/ErpListReport';
import { ErpObjectPage } from '../components/erp/ErpObjectPage';
import {
  ErpLineItemGrid,
  computeLineItemTotals,
  createBlankLineItem,
} from '../components/erp/ErpLineItemGrid';
import { DocumentPrintModal, type PrintableDocumentData } from '../components/erp/DocumentPrintModal';
import type {
  Client,
  DocumentLineItem,
  Product,
  PurchaseOrder,
  SalesOrder,
  ServiceItem,
  Supplier,
} from '../../server/types';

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

function buildPoLines(po: PurchaseOrder, products: Product[]): DocumentLineItem[] {
  if (po.lineItems && po.lineItems.length > 0) return po.lineItems;
  const prod = products.find((p) => p.id === po.productId);
  const unitPrice = po.quantity > 0 ? po.totalAmount / po.quantity : prod?.costPrice || 100;
  return [
    {
      id: `po-${po.id}-1`,
      productId: po.productId,
      sku: prod?.sku || `PROD-${po.productId}`,
      description: prod?.name || `Product #${po.productId}`,
      quantity: po.quantity,
      unitPrice: Math.round(unitPrice * 100) / 100,
      discountPct: 0,
      taxPct: 0,
    },
  ];
}

export const PurchaseOrdersPage: React.FC = () => {
  const { showToast, fiscalConfig } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedPo, setSelectedPo] = useState<PurchaseOrder | null>(null);
  const [poLines, setPoLines] = useState<DocumentLineItem[]>([]);
  const [poNotes, setPoNotes] = useState('');
  const [poSaveState, setPoSaveState] = useState<'saved' | 'unsaved' | 'saving'>('saved');
  const [printDoc, setPrintDoc] = useState<PrintableDocumentData | null>(null);
  const [pendingAction, setPendingAction] = useState<{
    type: 'receive' | 'reopen';
    po: PurchaseOrder;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ supplierId: 1, notes: '' });
  const [newPoLines, setNewPoLines] = useState<DocumentLineItem[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [po, sup, prod] = await Promise.all([
        api<PurchaseOrder[]>('/api/purchase-orders'),
        api<Supplier[]>('/api/suppliers'),
        api<Product[]>('/api/products'),
      ]);
      setOrders(po);
      setSuppliers(sup);
      setProducts(prod);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      const pid = Number(searchParams.get('productId'));
      const prod = products.find((p) => p.id === pid) || products[0];
      if (prod) {
        setNewPoLines([
          {
            id: `po-new-${Date.now()}`,
            productId: prod.id,
            sku: prod.sku,
            description: prod.name,
            quantity: Math.max(10, prod.reorderQuantity || 10),
            unitPrice: prod.costPrice,
            discountPct: 0,
            taxPct: 0,
          },
        ]);
      } else {
        setNewPoLines([createBlankLineItem(0)]);
      }
      setOpen(true);
      setSearchParams({}, { replace: true });
      return;
    }

    const qId = Number(searchParams.get('id'));
    if (qId && orders.length > 0) {
      const match = orders.find((p) => p.id === qId);
      if (match) {
        setSelectedPo(match);
        setPoLines(buildPoLines(match, products));
        setPoNotes(match.notes || '');
        setPoSaveState('saved');
        setSearchParams({}, { replace: true });
      }
    }
  }, [searchParams, setSearchParams, orders, products]);

  const openPoObject = (po: PurchaseOrder) => {
    setSelectedPo(po);
    setPoLines(buildPoLines(po, products));
    setPoNotes(po.notes || '');
    setPoSaveState('saved');
  };

  const executePendingPoAction = async () => {
    if (!pendingAction) return;
    setActionBusy(true);
    try {
      if (pendingAction.type === 'receive') {
        const updated = await api<PurchaseOrder>(`/api/purchase-orders/${pendingAction.po.id}/receive`, {
          method: 'POST',
        });
        showToast('Purchase order received & inventory updated!', 'success');
        if (selectedPo?.id === updated.id) setSelectedPo(updated);
      } else {
        const updated = await api<PurchaseOrder>(`/api/purchase-orders/${pendingAction.po.id}/reopen`, {
          method: 'POST',
        });
        showToast(`${updated.poNumber} reopened to Draft`, 'info');
        if (selectedPo?.id === updated.id) setSelectedPo(updated);
      }
      setPendingAction(null);
      await load();
    } catch (err: any) {
      showToast(err.message || 'Action failed', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const savePoEdits = async () => {
    if (!selectedPo) return;
    setPoSaveState('saving');
    try {
      const totals = computeLineItemTotals(poLines);
      const primary = poLines[0];
      const totalQty = poLines.reduce((s, li) => s + (Number(li.quantity) || 0), 0);
      const updated = await api<PurchaseOrder>(`/api/purchase-orders/${selectedPo.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          lineItems: poLines,
          notes: poNotes,
          quantity: totalQty || selectedPo.quantity,
          productId: primary?.productId || selectedPo.productId,
          totalAmount: totals.grandTotal,
        }),
      });
      setSelectedPo(updated);
      setPoSaveState('saved');
      showToast(`Saved ${updated.poNumber}`, 'success');
      await load();
    } catch (err: any) {
      setPoSaveState('unsaved');
      showToast(err.message || 'Failed to update PO', 'error');
    }
  };

  const createPo = async (e: React.FormEvent) => {
    e.preventDefault();
    const totals = computeLineItemTotals(newPoLines);
    const totalQty = newPoLines.reduce((s, li) => s + (Number(li.quantity) || 0), 0);
    const firstProdId = newPoLines.find((li) => li.productId)?.productId || products[0]?.id || 1;
    await api('/api/purchase-orders', {
      method: 'POST',
      body: JSON.stringify({
        supplierId: form.supplierId,
        productId: firstProdId,
        quantity: totalQty || 1,
        totalAmount: totals.grandTotal,
        notes: form.notes,
        lineItems: newPoLines,
        status: 'Ordered',
      }),
    });
    showToast('Purchase Order created', 'success');
    setOpen(false);
    await load();
  };

  const openPrintPo = (po: PurchaseOrder) => {
    const sup = suppliers.find((s) => s.id === po.supplierId);
    setPrintDoc({
      documentType: 'Purchase Order',
      documentNumber: po.poNumber,
      status: po.status,
      issueDate: po.orderDate,
      counterpartyLabel: 'Vendor / Supplier',
      counterpartyName: sup?.name || 'Supplier',
      counterpartyEmail: sup?.orderEmail || sup?.email,
      counterpartyAddress: sup?.address,
      notes: po.notes,
      lineItems: selectedPo?.id === po.id ? poLines : buildPoLines(po, products),
      totalAmountOverride: po.totalAmount,
    });
  };

  if (selectedPo) {
    const sup = suppliers.find((s) => s.id === selectedPo.supplierId);
    const prod = products.find((p) => p.id === selectedPo.productId);
    const isLocked = selectedPo.status === 'Received';
    const totals = computeLineItemTotals(poLines);

    return (
      <>
        <ErpObjectPage
          documentId={selectedPo.poNumber}
          title={`${sup?.name || 'Supplier'} — ${prod?.name || `Product #${selectedPo.productId}`}`}
          status={selectedPo.status}
          onBack={() => setSelectedPo(null)}
          lifecycleStages={['Draft', 'Ordered', 'Received']}
          currentStage={selectedPo.status}
          saveState={poSaveState}
          smartButtons={[
            {
              id: 'vendor',
              label: sup?.name || 'Supplier Profile',
              icon: <Users className="w-3.5 h-3.5" />,
              onClick: () => navigate('/suppliers'),
            },
            {
              id: 'inv',
              label: 'Catalog SKUs',
              count: poLines.length,
              icon: <Package className="w-3.5 h-3.5" />,
              onClick: () => navigate('/inventory'),
            },
          ]}
          lockedBanner={
            isLocked
              ? {
                  title: `${selectedPo.poNumber} Received & Posted to Inventory`,
                  subtitle: 'Goods receipt has already updated stock on hand. Reopen the PO if corrective line edits are required.',
                  actions: (
                    <PermissionGate permission="reversePosted">
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => setPendingAction({ type: 'reopen', po: selectedPo })}
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Reopen PO
                      </Button>
                    </PermissionGate>
                  ),
                }
              : undefined
          }
          facts={[
            { label: 'Vendor', value: sup?.name || 'Supplier' },
            { label: 'Order Date', value: selectedPo.orderDate },
            { label: 'Units', value: `${poLines.reduce((s, l) => s + (Number(l.quantity) || 0), 0)} units` },
            { label: 'Total Amount', value: formatCurrency(poLines.length > 0 ? totals.grandTotal : selectedPo.totalAmount) },
          ]}
          actions={
            <>
              <Button variant="secondary" size="sm" onClick={() => openPrintPo(selectedPo)}>
                <Printer className="w-3.5 h-3.5" /> Print / PDF
              </Button>
              {!isLocked && poSaveState === 'unsaved' && (
                <Button variant="secondary" size="sm" onClick={savePoEdits}>
                  Save Lines
                </Button>
              )}
              {!isLocked && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setPendingAction({ type: 'receive', po: selectedPo })}
                >
                  Receive Stock into Inventory
                </Button>
              )}
            </>
          }
          tabs={[
            {
              id: 'lines',
              label: 'Line Items',
              content: (
                <ErpLineItemGrid
                  items={poLines}
                  onChange={(next) => {
                    setPoLines(next);
                    setPoSaveState('unsaved');
                  }}
                  products={products}
                  defaultTaxPct={fiscalConfig.taxRatePct}
                  readOnly={isLocked}
                />
              ),
            },
            {
              id: 'notes',
              label: 'Receiving Notes',
              content: (
                <div className="space-y-2">
                  <label className="block text-xs text-[#9CA3AF]">Dock / Receiving Instructions</label>
                  <textarea
                    rows={3}
                    disabled={isLocked}
                    value={poNotes}
                    onChange={(e) => {
                      setPoNotes(e.target.value);
                      setPoSaveState('unsaved');
                    }}
                    placeholder="No receiving instructions logged."
                  />
                </div>
              ),
            },
          ]}
          chatterEntries={[
            {
              id: 'po-init',
              type: 'audit',
              author: 'Procurement System',
              timestamp: selectedPo.postedAt || selectedPo.orderDate,
              message: `Purchase Order ${selectedPo.poNumber} status is ${selectedPo.status}.`,
            },
          ]}
        />

        <DocumentPrintModal
          open={Boolean(printDoc)}
          onClose={() => setPrintDoc(null)}
          documentData={printDoc}
        />

        <ConfirmDialog
          open={Boolean(pendingAction)}
          title={
            pendingAction?.type === 'receive'
              ? `Receive stock for ${pendingAction.po.poNumber}?`
              : `Reopen Purchase Order ${pendingAction?.po.poNumber}?`
          }
          description={
            pendingAction?.type === 'receive'
              ? 'Receiving this PO increments inventory on-hand counts for all linked SKU lines and locks the purchase order.'
              : 'Reopening returns this Purchase Order to Draft status for revision.'
          }
          confirmLabel={pendingAction?.type === 'receive' ? 'Confirm Receipt' : 'Reopen PO'}
          variant="primary"
          loading={actionBusy}
          onConfirm={executePendingPoAction}
          onCancel={() => setPendingAction(null)}
        />
      </>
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
      render: (po) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="xs" onClick={() => openPrintPo(po)} title="Print / PDF">
            <Printer className="w-3.5 h-3.5" />
          </Button>
          {po.status !== 'Received' ? (
            <Button
              variant="secondary"
              size="xs"
              onClick={() => setPendingAction({ type: 'receive', po })}
            >
              Receive Stock
            </Button>
          ) : (
            <span className="text-xs text-[#6B7280] pl-1">Completed</span>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <ErpListReport
        title="Purchase Orders"
        subtitle="Procurement orders with automatic inventory stock updates on receipt"
        rows={orders}
        loading={loading}
        rowKey={(po) => po.id}
        columns={columns}
        searchPlaceholder="Filter PO #, supplier, or product..."
        savedViews={[
          { id: 'all', label: 'All POs', predicate: () => true },
          { id: 'open', label: 'Open / Ordered', predicate: (po) => po.status !== 'Received' },
          { id: 'received', label: 'Received', predicate: (po) => po.status === 'Received' },
        ]}
        primaryAction={{
          label: 'New Purchase Order',
          onClick: () => {
            const p = products[0];
            setNewPoLines(
              p
                ? [
                    {
                      id: `po-new-${Date.now()}`,
                      productId: p.id,
                      sku: p.sku,
                      description: p.name,
                      quantity: 10,
                      unitPrice: p.costPrice,
                      discountPct: 0,
                      taxPct: 0,
                    },
                  ]
                : [createBlankLineItem(0)]
            );
            setOpen(true);
          },
        }}
        onRowClick={openPoObject}
      />

      <DocumentPrintModal
        open={Boolean(printDoc)}
        onClose={() => setPrintDoc(null)}
        documentData={printDoc}
      />

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction?.type === 'receive'
            ? `Receive stock for ${pendingAction.po.poNumber}?`
            : `Reopen Purchase Order ${pendingAction?.po.poNumber}?`
        }
        description="Receiving this Purchase Order increments inventory stock quantities and locks the order."
        confirmLabel="Confirm Receipt"
        variant="primary"
        loading={actionBusy}
        onConfirm={executePendingPoAction}
        onCancel={() => setPendingAction(null)}
      />

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={createPo} className="glass-tier-2 max-w-3xl w-full max-h-[90vh] overflow-y-auto rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-sm font-semibold text-[#F3F4F6]">New Purchase Order</h3>
              <button type="button" onClick={() => setOpen(false)} className="text-[#9CA3AF] hover:text-[#F3F4F6]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block mb-1">Supplier</label>
                <select value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: Number(e.target.value) })}>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block mb-1">Receiving Notes</label>
                <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Dock or batch reference..." />
              </div>
            </div>
            <ErpLineItemGrid
              items={newPoLines}
              onChange={setNewPoLines}
              products={products}
              defaultTaxPct={0}
            />
            <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Create PO</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

function buildSoLines(so: SalesOrder): DocumentLineItem[] {
  if (so.lineItems && so.lineItems.length > 0) return so.lineItems;
  return [
    {
      id: `so-${so.id}-1`,
      sku: so.soNumber,
      description: so.notes || `Order Fulfillment (${so.soNumber})`,
      quantity: 1,
      unitPrice: so.totalAmount,
      discountPct: 0,
      taxPct: 0,
    },
  ];
}

export const SalesOrdersPage: React.FC = () => {
  const { showToast, fiscalConfig } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedSo, setSelectedSo] = useState<SalesOrder | null>(null);
  const [soLines, setSoLines] = useState<DocumentLineItem[]>([]);
  const [soNotes, setSoNotes] = useState('');
  const [soSaveState, setSoSaveState] = useState<'saved' | 'unsaved' | 'saving'>('saved');
  const [printDoc, setPrintDoc] = useState<PrintableDocumentData | null>(null);
  const [confirmReopen, setConfirmReopen] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ clientId: 1, notes: '' });
  const [newSoLines, setNewSoLines] = useState<DocumentLineItem[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [so, cl, pr, sv] = await Promise.all([
        api<SalesOrder[]>('/api/sales-orders'),
        api<Client[]>('/api/clients'),
        api<Product[]>('/api/products'),
        api<ServiceItem[]>('/api/services'),
      ]);
      setOrders(so);
      setClients(cl);
      setProducts(pr);
      setServices(sv);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setNewSoLines([createBlankLineItem(fiscalConfig.taxRatePct)]);
      setOpen(true);
      setSearchParams({}, { replace: true });
      return;
    }

    const qId = Number(searchParams.get('id'));
    if (qId && orders.length > 0) {
      const match = orders.find((o) => o.id === qId);
      if (match) {
        setSelectedSo(match);
        setSoLines(buildSoLines(match));
        setSoNotes(match.notes || '');
        setSoSaveState('saved');
        setSearchParams({}, { replace: true });
      }
    }
  }, [searchParams, setSearchParams, orders, fiscalConfig.taxRatePct]);

  const openSoObject = (so: SalesOrder) => {
    setSelectedSo(so);
    setSoLines(buildSoLines(so));
    setSoNotes(so.notes || '');
    setSoSaveState('saved');
  };

  const updateStatus = async (so: SalesOrder, status: SalesOrder['status']) => {
    try {
      const updated = await api<SalesOrder>(`/api/sales-orders/${so.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      showToast(`${so.soNumber} marked ${status}`, 'success');
      if (selectedSo?.id === so.id) setSelectedSo(updated);
      await load();
    } catch (err: any) {
      showToast(err.message || 'Status update failed', 'error');
    }
  };

  const saveSoEdits = async () => {
    if (!selectedSo) return;
    setSoSaveState('saving');
    try {
      const totals = computeLineItemTotals(soLines);
      const updated = await api<SalesOrder>(`/api/sales-orders/${selectedSo.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          lineItems: soLines,
          notes: soNotes,
          totalAmount: totals.grandTotal,
        }),
      });
      setSelectedSo(updated);
      setSoSaveState('saved');
      showToast(`Saved ${updated.soNumber}`, 'success');
      await load();
    } catch (err: any) {
      setSoSaveState('unsaved');
      showToast(err.message || 'Save failed', 'error');
    }
  };

  const createLinkedInvoice = async (so: SalesOrder) => {
    const res = await api<{ salesOrder: SalesOrder; invoice: { id: number; invoiceNumber: string } }>(
      `/api/sales-orders/${so.id}/create-invoice`,
      { method: 'POST' }
    );
    setSelectedSo(res.salesOrder);
    await load();
    showToast(`Generated Invoice ${res.invoice.invoiceNumber}`, 'success', {
      actionLabel: 'View Invoice',
      onAction: () => navigate(`/finance?tab=invoices&invoiceId=${res.invoice.id}`),
    });
  };

  const handleReopenSo = async () => {
    if (!selectedSo) return;
    setActionBusy(true);
    try {
      const updated = await api<SalesOrder>(`/api/sales-orders/${selectedSo.id}/reopen`, {
        method: 'POST',
      });
      setSelectedSo(updated);
      setConfirmReopen(false);
      showToast(`${updated.soNumber} reopened to Confirmed`, 'info');
      await load();
    } catch (err: any) {
      showToast(err.message || 'Reopen failed', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const createSo = async (e: React.FormEvent) => {
    e.preventDefault();
    const totals = computeLineItemTotals(newSoLines);
    await api('/api/sales-orders', {
      method: 'POST',
      body: JSON.stringify({
        clientId: form.clientId,
        notes: form.notes,
        lineItems: newSoLines,
        totalAmount: totals.grandTotal,
        projectId: null,
        status: 'Draft',
      }),
    });
    showToast('Sales Order created', 'success');
    setOpen(false);
    await load();
  };

  const openPrintSo = (so: SalesOrder) => {
    const client = clients.find((c) => c.id === so.clientId);
    setPrintDoc({
      documentType: 'Sales Order',
      documentNumber: so.soNumber,
      status: so.status,
      issueDate: so.orderDate,
      counterpartyLabel: 'Customer',
      counterpartyName: client?.companyName || 'Direct Customer',
      counterpartyEmail: client?.contactEmail,
      notes: so.notes,
      lineItems: selectedSo?.id === so.id ? soLines : buildSoLines(so),
      totalAmountOverride: so.totalAmount,
    });
  };

  if (selectedSo) {
    const client = clients.find((c) => c.id === selectedSo.clientId);
    const isLocked = selectedSo.status === 'Invoiced';
    const totals = computeLineItemTotals(soLines);

    return (
      <>
        <ErpObjectPage
          documentId={selectedSo.soNumber}
          title={`${client?.companyName || 'Direct Sale'} — ${selectedSo.soNumber}`}
          status={selectedSo.status}
          onBack={() => setSelectedSo(null)}
          lifecycleStages={['Draft', 'Confirmed', 'Shipped', 'Invoiced']}
          currentStage={selectedSo.status}
          saveState={soSaveState}
          smartButtons={[
            ...(selectedSo.sourceQuoteId
              ? [
                  {
                    id: 'quote',
                    label: 'Source Quote',
                    count: `#${selectedSo.sourceQuoteId}`,
                    icon: <FileText className="w-3.5 h-3.5" />,
                    onClick: () => navigate(`/quotes?id=${selectedSo.sourceQuoteId}`),
                  },
                ]
              : []),
            ...(selectedSo.linkedInvoiceId
              ? [
                  {
                    id: 'inv',
                    label: 'Linked Invoice',
                    count: `#${selectedSo.linkedInvoiceId}`,
                    icon: <FileText className="w-3.5 h-3.5" />,
                    onClick: () =>
                      navigate(`/finance?tab=invoices&invoiceId=${selectedSo.linkedInvoiceId}`),
                  },
                ]
              : []),
            {
              id: 'client',
              label: client?.companyName || 'Client Account',
              icon: <Users className="w-3.5 h-3.5" />,
              onClick: () => navigate('/clients'),
            },
          ]}
          lockedBanner={
            isLocked
              ? {
                  title: `${selectedSo.soNumber} is Invoiced & Locked`,
                  subtitle: 'Fulfilled and invoiced orders are read-only to keep billing synchronized. Reopen to edit order lines.',
                  actions: (
                    <PermissionGate permission="reversePosted">
                      <Button variant="secondary" size="xs" onClick={() => setConfirmReopen(true)}>
                        <RotateCcw className="w-3.5 h-3.5" /> Reopen Order
                      </Button>
                    </PermissionGate>
                  ),
                }
              : undefined
          }
          facts={[
            { label: 'Client', value: client?.companyName || 'Direct Sale' },
            { label: 'Order Date', value: selectedSo.orderDate },
            { label: 'Stage', value: selectedSo.status },
            {
              label: 'Order Total',
              value: formatCurrency(soLines.length > 0 ? totals.grandTotal : selectedSo.totalAmount),
            },
          ]}
          actions={
            <>
              <Button variant="secondary" size="sm" onClick={() => openPrintSo(selectedSo)}>
                <Printer className="w-3.5 h-3.5" /> Print / PDF
              </Button>
              {!isLocked && soSaveState === 'unsaved' && (
                <Button variant="secondary" size="sm" onClick={saveSoEdits}>
                  Save Lines
                </Button>
              )}
              {selectedSo.status === 'Draft' && (
                <Button variant="primary" size="sm" onClick={() => updateStatus(selectedSo, 'Confirmed')}>
                  Confirm Order
                </Button>
              )}
              {selectedSo.status === 'Confirmed' && (
                <Button variant="primary" size="sm" onClick={() => updateStatus(selectedSo, 'Shipped')}>
                  Mark Shipped
                </Button>
              )}
              {(selectedSo.status === 'Confirmed' || selectedSo.status === 'Shipped') && (
                <Button variant="primary" size="sm" onClick={() => createLinkedInvoice(selectedSo)}>
                  Create Invoice
                </Button>
              )}
            </>
          }
          tabs={[
            {
              id: 'lines',
              label: 'Order Lines',
              content: (
                <ErpLineItemGrid
                  items={soLines}
                  onChange={(next) => {
                    setSoLines(next);
                    setSoSaveState('unsaved');
                  }}
                  products={products}
                  services={services}
                  defaultTaxPct={fiscalConfig.taxRatePct}
                  readOnly={isLocked}
                />
              ),
            },
            {
              id: 'notes',
              label: 'Fulfillment Notes',
              content: (
                <div className="space-y-2">
                  <label className="block text-xs text-[#9CA3AF]">Delivery &amp; Commercial Notes</label>
                  <textarea
                    rows={3}
                    disabled={isLocked}
                    value={soNotes}
                    onChange={(e) => {
                      setSoNotes(e.target.value);
                      setSoSaveState('unsaved');
                    }}
                  />
                </div>
              ),
            },
          ]}
          chatterEntries={[
            {
              id: `so-${selectedSo.id}`,
              type: 'audit',
              author: 'Order Desk',
              timestamp: selectedSo.postedAt || selectedSo.orderDate,
              message: `Sales Order ${selectedSo.soNumber} is in ${selectedSo.status} stage.`,
            },
          ]}
        />

        <DocumentPrintModal
          open={Boolean(printDoc)}
          onClose={() => setPrintDoc(null)}
          documentData={printDoc}
        />

        <ConfirmDialog
          open={confirmReopen}
          title={`Reopen Sales Order ${selectedSo.soNumber}?`}
          description="Reopening moves this Sales Order back to Confirmed so lines can be modified."
          confirmLabel="Reopen Order"
          variant="primary"
          loading={actionBusy}
          onConfirm={handleReopenSo}
          onCancel={() => setConfirmReopen(false)}
        />
      </>
    );
  }

  const columns: ErpColumn<SalesOrder>[] = [
    { key: 'so', label: 'Order #', sortValue: (so) => so.soNumber, render: (so) => <span className="font-mono text-xs font-semibold text-[#F3F4F6]">{so.soNumber}</span> },
    { key: 'client', label: 'Client', render: (so) => <span>{clients.find((c) => c.id === so.clientId)?.companyName || 'Direct'}</span> },
    { key: 'date', label: 'Date', sortValue: (so) => so.orderDate, render: (so) => <span className="font-mono text-xs text-[#9CA3AF]">{so.orderDate}</span> },
    { key: 'total', label: 'Amount', align: 'right', sortValue: (so) => so.totalAmount, render: (so) => <span className="font-mono font-medium text-[#F3F4F6]">{formatCurrency(so.totalAmount)}</span> },
    { key: 'notes', label: 'Notes', render: (so) => <span className="text-xs text-[#9CA3AF] truncate max-w-[200px] inline-block">{so.notes || '—'}</span> },
    {
      key: 'status',
      label: 'Status',
      render: (so) =>
        so.status === 'Invoiced' ? (
          <Badge status="Invoiced">Invoiced (Locked)</Badge>
        ) : (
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
    {
      key: 'print',
      label: '',
      align: 'right',
      render: (so) => (
        <div onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="xs" onClick={() => openPrintSo(so)} title="Print / PDF">
            <Printer className="w-3.5 h-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <ErpListReport
        title="Sales Orders"
        subtitle="Manage quote-to-delivery fulfillment, line items, and linked invoicing"
        rows={orders}
        loading={loading}
        rowKey={(so) => so.id}
        columns={columns}
        searchPlaceholder="Filter SO #, client, notes..."
        savedViews={[
          { id: 'all', label: 'All Orders', predicate: () => true },
          { id: 'open', label: 'Active', predicate: (so) => so.status !== 'Invoiced' && so.status !== 'Cancelled' },
          { id: 'invoiced', label: 'Invoiced', predicate: (so) => so.status === 'Invoiced' },
        ]}
        primaryAction={{
          label: 'New Sales Order',
          onClick: () => {
            setNewSoLines([createBlankLineItem(fiscalConfig.taxRatePct)]);
            setOpen(true);
          },
        }}
        onRowClick={openSoObject}
      />

      <DocumentPrintModal
        open={Boolean(printDoc)}
        onClose={() => setPrintDoc(null)}
        documentData={printDoc}
      />

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={createSo} className="glass-tier-2 max-w-3xl w-full max-h-[90vh] overflow-y-auto rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-sm font-semibold text-[#F3F4F6]">New Sales Order</h3>
              <button type="button" onClick={() => setOpen(false)} className="text-[#9CA3AF] hover:text-[#F3F4F6]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block mb-1">Client</label>
                <select value={form.clientId} onChange={(e) => setForm({ ...form, clientId: Number(e.target.value) })}>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.companyName}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block mb-1">Notes</label>
                <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Delivery or PO reference..." />
              </div>
            </div>
            <ErpLineItemGrid
              items={newSoLines}
              onChange={setNewSoLines}
              products={products}
              services={services}
              defaultTaxPct={fiscalConfig.taxRatePct}
            />
            <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Create SO</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
