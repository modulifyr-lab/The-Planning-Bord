import React, { useMemo, useState } from 'react';
import { CheckCircle2, Plus, Trash2, AlertTriangle } from 'lucide-react';
import { formatCurrency } from '../../lib/utils';
import type { DocumentLineItem, GlAccount, JournalLineItem, Product, ServiceItem } from '../../../server/types';
import { Badge, Button } from '../ui/Primitives';

export interface LineItemTotals {
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
}

export function computeLineItemTotals(items: DocumentLineItem[]): LineItemTotals {
  let subtotal = 0;
  let discountTotal = 0;
  let taxTotal = 0;

  for (const item of items) {
    const qty = Number(item.quantity) || 0;
    const price = Number(item.unitPrice) || 0;
    const discPct = Math.max(0, Math.min(100, Number(item.discountPct) || 0));
    const taxPct = Math.max(0, Math.min(100, Number(item.taxPct) || 0));

    const gross = qty * price;
    const disc = gross * (discPct / 100);
    const taxable = gross - disc;
    const tax = taxable * (taxPct / 100);

    subtotal += gross;
    discountTotal += disc;
    taxTotal += tax;
  }

  return {
    subtotal: Math.round(subtotal * 100) / 100,
    discountTotal: Math.round(discountTotal * 100) / 100,
    taxTotal: Math.round(taxTotal * 100) / 100,
    grandTotal: Math.round((subtotal - discountTotal + taxTotal) * 100) / 100,
  };
}

export function createBlankLineItem(defaultTaxPct = 8.5): DocumentLineItem {
  return {
    id: `li-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    productId: null,
    sku: '',
    description: '',
    quantity: 1,
    unitPrice: 0,
    discountPct: 0,
    taxPct: defaultTaxPct,
  };
}

interface CatalogSuggestion {
  id: string;
  productId?: number | null;
  sku: string;
  label: string;
  unitPrice: number;
}

interface ErpLineItemGridProps {
  items: DocumentLineItem[];
  onChange: (next: DocumentLineItem[]) => void;
  products?: Product[];
  services?: ServiceItem[];
  defaultTaxPct?: number;
  readOnly?: boolean;
}

export const ErpLineItemGrid: React.FC<ErpLineItemGridProps> = ({
  items,
  onChange,
  products = [],
  services = [],
  defaultTaxPct = 8.5,
  readOnly = false,
}) => {
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null);

  const catalog = useMemo<CatalogSuggestion[]>(() => {
    const prodItems = products.map((p) => ({
      id: `p-${p.id}`,
      productId: p.id,
      sku: p.sku,
      label: p.name,
      unitPrice: p.unitPrice,
    }));
    const svcItems = services.map((s) => ({
      id: `s-${s.id}`,
      productId: null,
      sku: s.serviceCode,
      label: s.name,
      unitPrice: s.flatPrice ?? s.ratePerHour,
    }));
    return [...prodItems, ...svcItems];
  }, [products, services]);

  const totals = useMemo(() => computeLineItemTotals(items), [items]);

  const updateRow = (id: string, patch: Partial<DocumentLineItem>) => {
    if (readOnly) return;
    onChange(items.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const addRow = () => {
    if (readOnly) return;
    onChange([...items, createBlankLineItem(defaultTaxPct)]);
  };

  const removeRow = (id: string) => {
    if (readOnly) return;
    const remaining = items.filter((r) => r.id !== id);
    onChange(remaining.length > 0 ? remaining : [createBlankLineItem(defaultTaxPct)]);
  };

  const handleLastCellKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (readOnly) return;
    if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey && idx === items.length - 1)) {
      if (e.key === 'Enter') e.preventDefault();
      addRow();
    }
  };

  return (
    <div className="glass-tier-1 rounded-[10px] overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#141820] px-3.5 py-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
          Line Items ({items.length})
        </span>
        {!readOnly && (
          <Button variant="secondary" size="xs" onClick={addRow}>
            <Plus className="w-3.5 h-3.5" />
            Add Line
          </Button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr>
              <th className="px-3 py-2 w-28">SKU / Code</th>
              <th className="px-3 py-2">Description</th>
              <th className="px-3 py-2 w-20 text-right">Qty</th>
              <th className="px-3 py-2 w-28 text-right">Unit Price</th>
              <th className="px-3 py-2 w-20 text-right">Disc %</th>
              <th className="px-3 py-2 w-20 text-right">Tax %</th>
              <th className="px-3 py-2 w-28 text-right">Line Total</th>
              {!readOnly && <th className="px-2 py-2 w-10" />}
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => {
              const gross = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
              const disc = gross * ((Number(item.discountPct) || 0) / 100);
              const taxable = gross - disc;
              const lineTotal = taxable * (1 + (Number(item.taxPct) || 0) / 100);
              const q = `${item.sku || ''} ${item.description || ''}`.trim().toLowerCase();
              const matches =
                focusedRowId === item.id && !readOnly && catalog.length > 0
                  ? catalog
                      .filter(
                        (c) =>
                          !q ||
                          c.sku.toLowerCase().includes(q) ||
                          c.label.toLowerCase().includes(q)
                      )
                      .slice(0, 6)
                  : [];

              return (
                <tr key={item.id} className="align-top">
                  <td className="px-2 py-1.5 relative">
                    <input
                      type="text"
                      value={item.sku || ''}
                      disabled={readOnly}
                      onFocus={() => setFocusedRowId(item.id)}
                      onBlur={() => setTimeout(() => setFocusedRowId((cur) => (cur === item.id ? null : cur)), 160)}
                      onChange={(e) => updateRow(item.id, { sku: e.target.value })}
                      placeholder="SKU..."
                      className="h-7 text-xs font-mono"
                    />
                  </td>
                  <td className="px-2 py-1.5 relative">
                    <input
                      type="text"
                      value={item.description}
                      disabled={readOnly}
                      onFocus={() => setFocusedRowId(item.id)}
                      onBlur={() => setTimeout(() => setFocusedRowId((cur) => (cur === item.id ? null : cur)), 160)}
                      onChange={(e) => updateRow(item.id, { description: e.target.value })}
                      placeholder="Search item or enter description..."
                      className="h-7 text-xs"
                    />
                    {matches.length > 0 && (
                      <div className="glass-tier-2 absolute left-2 right-2 top-9 z-30 rounded-md p-1 max-h-44 overflow-y-auto space-y-0.5">
                        {matches.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              updateRow(item.id, {
                                productId: m.productId ?? null,
                                sku: m.sku,
                                description: m.label,
                                unitPrice: m.unitPrice,
                              });
                              setFocusedRowId(null);
                            }}
                            className="w-full flex items-center justify-between gap-2 rounded px-2 py-1 text-left text-xs hover:bg-white/[0.06]"
                          >
                            <span className="truncate text-[#F3F4F6]">
                              <span className="font-mono text-[#60A5FA] mr-1.5">{m.sku}</span>
                              {m.label}
                            </span>
                            <span className="font-mono tabular-nums text-[#9CA3AF] shrink-0">
                              {formatCurrency(m.unitPrice)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={item.quantity}
                      disabled={readOnly}
                      onChange={(e) => updateRow(item.id, { quantity: Number(e.target.value) })}
                      className="h-7 text-xs text-right font-mono"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={item.unitPrice}
                      disabled={readOnly}
                      onChange={(e) => updateRow(item.id, { unitPrice: Number(e.target.value) })}
                      className="h-7 text-xs text-right font-mono"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      value={item.discountPct}
                      disabled={readOnly}
                      onChange={(e) => updateRow(item.id, { discountPct: Number(e.target.value) })}
                      className="h-7 text-xs text-right font-mono"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      value={item.taxPct}
                      disabled={readOnly}
                      onKeyDown={(e) => handleLastCellKeyDown(e, idx)}
                      onChange={(e) => updateRow(item.id, { taxPct: Number(e.target.value) })}
                      className="h-7 text-xs text-right font-mono"
                    />
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-xs font-medium text-[#F3F4F6] tabular-nums">
                    {formatCurrency(lineTotal)}
                  </td>
                  {!readOnly && (
                    <td className="px-2 py-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => removeRow(item.id)}
                        className="rounded p-1 text-[#6B7280] hover:text-rose-400"
                        title="Remove line item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Sticky Subtotal / Discount / Tax / Total Footer */}
      <div className="border-t border-white/[0.08] bg-[#141820]/90 px-4 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="text-[11px] text-[#6B7280]">
          {readOnly ? 'Posted document lines are locked.' : 'Press Tab or Enter on last cell to append row.'}
        </div>
        <div className="flex flex-wrap items-center gap-5 tabular-nums">
          <div>
            <span className="text-[#9CA3AF] mr-1.5">Subtotal:</span>
            <span className="font-mono text-[#F3F4F6]">{formatCurrency(totals.subtotal)}</span>
          </div>
          {totals.discountTotal > 0 && (
            <div>
              <span className="text-[#9CA3AF] mr-1.5">Discount:</span>
              <span className="font-mono text-amber-400">-{formatCurrency(totals.discountTotal)}</span>
            </div>
          )}
          <div>
            <span className="text-[#9CA3AF] mr-1.5">Tax:</span>
            <span className="font-mono text-[#F3F4F6]">{formatCurrency(totals.taxTotal)}</span>
          </div>
          <div className="border-l border-white/[0.1] pl-4 text-sm font-semibold">
            <span className="text-[#9CA3AF] mr-2">Total:</span>
            <span className="font-mono text-[#F3F4F6]">{formatCurrency(totals.grandTotal)}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export function createBlankJournalLine(): JournalLineItem {
  return {
    id: `jl-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    accountCode: '',
    accountName: '',
    debit: 0,
    credit: 0,
    memo: '',
  };
}

interface ErpJournalLineGridProps {
  lines: JournalLineItem[];
  onChange: (next: JournalLineItem[]) => void;
  accounts: GlAccount[];
  readOnly?: boolean;
}

export const ErpJournalLineGrid: React.FC<ErpJournalLineGridProps> = ({
  lines,
  onChange,
  accounts,
  readOnly = false,
}) => {
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null);

  const totalDebit = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const balanced = totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 0.01;

  const updateRow = (id: string, patch: Partial<JournalLineItem>) => {
    if (readOnly) return;
    onChange(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const addRow = () => {
    if (readOnly) return;
    onChange([...lines, createBlankJournalLine()]);
  };

  const removeRow = (id: string) => {
    if (readOnly) return;
    const rem = lines.filter((l) => l.id !== id);
    onChange(rem.length >= 2 ? rem : [...rem, createBlankJournalLine()]);
  };

  return (
    <div className="glass-tier-1 rounded-[10px] overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#141820] px-3.5 py-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
            Journal Lines ({lines.length})
          </span>
          <Badge tone={balanced ? 'success' : 'warning'}>
            {balanced ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
            {balanced ? 'Balanced' : `Diff ${formatCurrency(Math.abs(totalDebit - totalCredit))}`}
          </Badge>
        </div>
        {!readOnly && (
          <Button variant="secondary" size="xs" onClick={addRow}>
            <Plus className="w-3.5 h-3.5" />
            Add Line
          </Button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr>
              <th className="px-3 py-2 w-28">Account Code</th>
              <th className="px-3 py-2">GL Account</th>
              <th className="px-3 py-2">Memo</th>
              <th className="px-3 py-2 w-28 text-right">Debit</th>
              <th className="px-3 py-2 w-28 text-right">Credit</th>
              {!readOnly && <th className="px-2 py-2 w-10" />}
            </tr>
          </thead>
          <tbody>
            {lines.map((line, idx) => {
              const q = `${line.accountCode} ${line.accountName}`.trim().toLowerCase();
              const matches =
                focusedRowId === line.id && !readOnly
                  ? accounts
                      .filter(
                        (a) =>
                          !q ||
                          a.code.toLowerCase().includes(q) ||
                          a.name.toLowerCase().includes(q)
                      )
                      .slice(0, 6)
                  : [];

              return (
                <tr key={line.id}>
                  <td className="px-2 py-1.5 relative">
                    <input
                      type="text"
                      value={line.accountCode}
                      disabled={readOnly}
                      onFocus={() => setFocusedRowId(line.id)}
                      onBlur={() => setTimeout(() => setFocusedRowId((cur) => (cur === line.id ? null : cur)), 160)}
                      onChange={(e) => updateRow(line.id, { accountCode: e.target.value })}
                      placeholder="1000"
                      className="h-7 text-xs font-mono"
                    />
                  </td>
                  <td className="px-2 py-1.5 relative">
                    <input
                      type="text"
                      value={line.accountName}
                      disabled={readOnly}
                      onFocus={() => setFocusedRowId(line.id)}
                      onBlur={() => setTimeout(() => setFocusedRowId((cur) => (cur === line.id ? null : cur)), 160)}
                      onChange={(e) => updateRow(line.id, { accountName: e.target.value })}
                      placeholder="Select GL account..."
                      className="h-7 text-xs"
                    />
                    {matches.length > 0 && (
                      <div className="glass-tier-2 absolute left-2 right-2 top-9 z-30 rounded-md p-1 max-h-40 overflow-y-auto space-y-0.5">
                        {matches.map((acc) => (
                          <button
                            key={acc.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              updateRow(line.id, {
                                accountCode: acc.code,
                                accountName: acc.name,
                              });
                              setFocusedRowId(null);
                            }}
                            className="w-full flex items-center justify-between gap-2 rounded px-2 py-1 text-left text-xs hover:bg-white/[0.06]"
                          >
                            <span className="truncate text-[#F3F4F6]">
                              <span className="font-mono text-[#60A5FA] mr-1.5">{acc.code}</span>
                              {acc.name}
                            </span>
                            <span className="text-[11px] text-[#9CA3AF]">{acc.type}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="text"
                      value={line.memo || ''}
                      disabled={readOnly}
                      onChange={(e) => updateRow(line.id, { memo: e.target.value })}
                      placeholder="Line memo..."
                      className="h-7 text-xs"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={line.debit}
                      disabled={readOnly}
                      onChange={(e) =>
                        updateRow(line.id, {
                          debit: Number(e.target.value),
                          credit: Number(e.target.value) > 0 ? 0 : line.credit,
                        })
                      }
                      className="h-7 text-xs text-right font-mono"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={line.credit}
                      disabled={readOnly}
                      onKeyDown={(e) => {
                        if (
                          !readOnly &&
                          (e.key === 'Enter' ||
                            (e.key === 'Tab' && !e.shiftKey && idx === lines.length - 1))
                        ) {
                          if (e.key === 'Enter') e.preventDefault();
                          addRow();
                        }
                      }}
                      onChange={(e) =>
                        updateRow(line.id, {
                          credit: Number(e.target.value),
                          debit: Number(e.target.value) > 0 ? 0 : line.debit,
                        })
                      }
                      className="h-7 text-xs text-right font-mono"
                    />
                  </td>
                  {!readOnly && (
                    <td className="px-2 py-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => removeRow(line.id)}
                        className="rounded p-1 text-[#6B7280] hover:text-rose-400"
                        title="Remove journal line"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="border-t border-white/[0.08] bg-[#141820]/90 px-4 py-2.5 flex items-center justify-end gap-6 text-xs tabular-nums">
        <div>
          <span className="text-[#9CA3AF] mr-2">Total Debits:</span>
          <span className="font-mono font-semibold text-[#F3F4F6]">{formatCurrency(totalDebit)}</span>
        </div>
        <div>
          <span className="text-[#9CA3AF] mr-2">Total Credits:</span>
          <span className="font-mono font-semibold text-[#F3F4F6]">{formatCurrency(totalCredit)}</span>
        </div>
      </div>
    </div>
  );
};
