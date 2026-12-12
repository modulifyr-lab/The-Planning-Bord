import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Barcode, Package, Plus, Minus, Equal, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import type { Product } from '../../../server/types';
import { Badge, Button } from '../ui/Primitives';

interface QuickScanModalProps {
  open: boolean;
  onClose: () => void;
  onAdjusted?: (updated: Product) => void;
}

export const QuickScanModal: React.FC<QuickScanModalProps> = ({
  open,
  onClose,
  onAdjusted,
}) => {
  const { showToast } = useApp();
  const [products, setProducts] = useState<Product[]>([]);
  const [scanInput, setScanInput] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [mode, setMode] = useState<'set' | 'add' | 'deduct'>('add');
  const [qty, setQty] = useState(1);
  const [reason, setReason] = useState('Barcode cycle scan');
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setScanInput('');
    setQty(1);
    setReason('Barcode cycle scan');
    api<Product[]>('/api/products')
      .then((list) => {
        setProducts(list);
        if (list.length > 0 && selectedId === null) setSelectedId(list[0].id);
      })
      .catch(() => {});
    setTimeout(() => inputRef.current?.focus(), 30);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const matches = useMemo(() => {
    const q = scanInput.trim().toLowerCase();
    if (!q) return products.slice(0, 6);
    return products
      .filter((p) => p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q))
      .slice(0, 6);
  }, [products, scanInput]);

  const activeProduct = useMemo(
    () => products.find((p) => p.id === selectedId) || matches[0] || null,
    [products, selectedId, matches]
  );

  if (!open) return null;

  const previewQuantity = activeProduct
    ? mode === 'set'
      ? Math.max(0, qty)
      : mode === 'add'
        ? activeProduct.currentQuantity + qty
        : Math.max(0, activeProduct.currentQuantity - qty)
    : 0;

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct) return;
    setSubmitting(true);
    try {
      const payload =
        mode === 'set'
          ? { exactQuantity: qty, reason }
          : { delta: mode === 'add' ? qty : -qty, reason };
      const res = await api<{ product: Product; previousQuantity: number; delta: number }>(
        `/api/products/${activeProduct.id}/adjust`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      setProducts((prev) => prev.map((p) => (p.id === res.product.id ? res.product : p)));
      onAdjusted?.(res.product);
      window.dispatchEvent(new CustomEvent('tpb:inventory-updated', { detail: res.product }));
      showToast(
        `${res.product.sku} adjusted to ${res.product.currentQuantity} units`,
        'success',
        {
          actionLabel: 'Undo',
          onAction: async () => {
            const reverted = await api<{ product: Product }>(
              `/api/products/${res.product.id}/adjust`,
              {
                method: 'POST',
                body: JSON.stringify({
                  exactQuantity: res.previousQuantity,
                  reason: 'Undo stock adjustment',
                }),
              }
            );
            onAdjusted?.(reverted.product);
            window.dispatchEvent(
              new CustomEvent('tpb:inventory-updated', { detail: reverted.product })
            );
            showToast(`Reverted ${reverted.product.sku} to ${res.previousQuantity} units`, 'info');
          },
        }
      );
      onClose();
    } catch (err: any) {
      showToast(err.message || 'Stock adjustment failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleApply}
        onClick={(e) => e.stopPropagation()}
        className="glass-tier-2 max-w-lg w-full rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-md border border-blue-500/30 bg-blue-500/15 flex items-center justify-center text-blue-400">
              <Barcode className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#F3F4F6]">
                Quick Stock Adjust / Barcode Scan
              </h3>
              <p className="text-[11px] text-[#9CA3AF]">
                Scan SKU barcode or search item for immediate cycle adjustment
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[#9CA3AF] hover:text-[#F3F4F6]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div>
          <label className="block mb-1">Scan Barcode or Search SKU</label>
          <input
            ref={inputRef}
            type="text"
            value={scanInput}
            onChange={(e) => {
              const v = e.target.value;
              setScanInput(v);
              const exact = products.find((p) => p.sku.toLowerCase() === v.trim().toLowerCase());
              if (exact) setSelectedId(exact.id);
            }}
            placeholder="e.g. APX-PLC-900 or Hydraulic..."
            className="font-mono text-xs"
          />
          {matches.length > 0 && (
            <div className="mt-2 grid grid-cols-1 gap-1 max-h-32 overflow-y-auto">
              {matches.map((p) => {
                const selected = activeProduct?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
                      selected
                        ? 'border-app-primary bg-blue-500/12 text-[#F3F4F6]'
                        : 'border-white/[0.07] bg-[#141820] text-[#9CA3AF] hover:border-white/[0.14]'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Package className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                      <span className="font-mono text-[#F3F4F6]">{p.sku}</span>
                      <span className="truncate">{p.name}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[#F3F4F6] shrink-0">
                      {p.currentQuantity} on hand
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {activeProduct && (
          <div className="rounded-[10px] border border-white/[0.08] bg-[#141820] p-3 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <div>
                <div className="font-semibold text-[#F3F4F6]">{activeProduct.name}</div>
                <div className="font-mono text-[11px] text-[#9CA3AF]">{activeProduct.sku}</div>
              </div>
              <div className="text-right tabular-nums">
                <div className="text-[11px] text-[#9CA3AF]">Current → New</div>
                <div className="font-mono text-sm font-semibold text-[#F3F4F6]">
                  {activeProduct.currentQuantity} → {previewQuantity}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setMode('add')}
                className={`flex items-center justify-center gap-1 rounded-md border py-1.5 text-xs font-medium ${
                  mode === 'add'
                    ? 'border-app-primary bg-blue-500/15 text-blue-400'
                    : 'border-white/[0.08] text-[#9CA3AF]'
                }`}
              >
                <Plus className="w-3.5 h-3.5" /> Restock (+)
              </button>
              <button
                type="button"
                onClick={() => setMode('deduct')}
                className={`flex items-center justify-center gap-1 rounded-md border py-1.5 text-xs font-medium ${
                  mode === 'deduct'
                    ? 'border-app-primary bg-blue-500/15 text-blue-400'
                    : 'border-white/[0.08] text-[#9CA3AF]'
                }`}
              >
                <Minus className="w-3.5 h-3.5" /> Deduct (-)
              </button>
              <button
                type="button"
                onClick={() => setMode('set')}
                className={`flex items-center justify-center gap-1 rounded-md border py-1.5 text-xs font-medium ${
                  mode === 'set'
                    ? 'border-app-primary bg-blue-500/15 text-blue-400'
                    : 'border-white/[0.08] text-[#9CA3AF]'
                }`}
              >
                <Equal className="w-3.5 h-3.5" /> Cycle Set (=)
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block mb-1">Quantity</label>
                <input
                  type="number"
                  min={0}
                  value={qty}
                  onChange={(e) => setQty(Math.max(0, Number(e.target.value)))}
                  className="font-mono"
                />
              </div>
              <div>
                <label className="block mb-1">Audit Reason</label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <Badge tone="neutral">Audit logged · Undo supported</Badge>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!activeProduct || submitting}>
              {submitting ? 'Applying...' : 'Apply Adjustment'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
};
