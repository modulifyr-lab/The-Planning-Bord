import React, { useEffect } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { Badge } from '../ui/Primitives';

interface ErpDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  status?: string;
  onPrev?: () => void;
  onNext?: () => void;
  hasPrev?: boolean;
  hasNext?: boolean;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export const ErpDrawer: React.FC<ErpDrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  status,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
  headerActions,
  footer,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50" onClick={onClose}>
      <aside
        className="glass-tier-2 h-full w-full max-w-[540px] flex flex-col border-l border-white/[0.12]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-5 py-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-semibold text-[#F3F4F6] truncate">{title}</h3>
              {status && <Badge status={status}>{status}</Badge>}
            </div>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#9CA3AF] truncate">{subtitle}</p>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {headerActions}
            {(onPrev || onNext) && (
              <div className="flex items-center rounded-md border border-white/[0.1] bg-[#141820] mr-1">
                <button
                  type="button"
                  disabled={!hasPrev}
                  onClick={onPrev}
                  title="Previous record"
                  className="p-1.5 text-[#9CA3AF] hover:text-[#F3F4F6] disabled:opacity-30"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <div className="h-4 w-px bg-white/[0.08]" />
                <button
                  type="button"
                  disabled={!hasNext}
                  onClick={onNext}
                  title="Next record"
                  className="p-1.5 text-[#9CA3AF] hover:text-[#F3F4F6] disabled:opacity-30"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#F3F4F6]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">{children}</div>

        {footer && (
          <div className="border-t border-white/[0.08] bg-[#0F1218]/90 px-5 py-3 flex items-center justify-between gap-2 shrink-0">
            {footer}
          </div>
        )}
      </aside>
    </div>
  );
};
