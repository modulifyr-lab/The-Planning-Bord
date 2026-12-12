import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Inbox,
  Info,
  Lock,
  RotateCcw,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { PermissionKey } from '../../../server/types';
import { Button } from './Primitives';

export const TableSkeleton: React.FC<{ rows?: number; cols?: number }> = ({
  rows = 6,
  cols = 5,
}) => (
  <div className="glass-tier-1 rounded-[10px] overflow-hidden">
    <div className="border-b border-white/[0.08] bg-[#141820] px-4 py-3 grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {Array.from({ length: cols }).map((_, idx) => (
        <div key={idx} className="h-3 rounded bg-slate-200 dark:bg-white/[0.08] animate-pulse" />
      ))}
    </div>
    <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
      {Array.from({ length: rows }).map((_, r) => (
        <div
          key={r}
          className="px-4 py-3 grid gap-3 items-center"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: cols }).map((__, c) => (
            <div
              key={c}
              className="h-3.5 rounded bg-slate-100 dark:bg-white/[0.05] animate-pulse"
              style={{ width: c === 0 ? '75%' : c === cols - 1 ? '55%' : '88%' }}
            />
          ))}
        </div>
      ))}
    </div>
  </div>
);

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
}> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
}) => (
  <div className="py-12 px-6 flex flex-col items-center justify-center text-center">
    <div className="h-10 w-10 rounded-[10px] border border-white/[0.08] bg-[#141820] flex items-center justify-center text-[#9CA3AF] mb-3">
      {icon || <Inbox className="w-5 h-5" />}
    </div>
    <h3 className="text-sm font-semibold text-[#F3F4F6]">{title}</h3>
    {description && (
      <p className="mt-1 text-xs text-[#9CA3AF] max-w-md">{description}</p>
    )}
    {(actionLabel || secondaryActionLabel) && (
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {secondaryActionLabel && onSecondaryAction && (
          <Button variant="secondary" size="xs" onClick={onSecondaryAction}>
            {secondaryActionLabel}
          </Button>
        )}
        {actionLabel && onAction && (
          <Button variant="primary" size="xs" onClick={onAction}>
            {actionLabel}
          </Button>
        )}
      </div>
    )}
  </div>
);

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={() => !loading && onCancel()}
    >
      <div
        className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div
            className={`h-9 w-9 rounded-md border flex items-center justify-center shrink-0 ${
              variant === 'danger'
                ? 'border-rose-500/30 bg-rose-500/12 text-rose-400'
                : 'border-blue-500/30 bg-blue-500/12 text-blue-400'
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#F3F4F6]">{title}</h3>
            <p className="mt-1 text-xs text-[#9CA3AF] leading-relaxed">{description}</p>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" size="sm" disabled={loading} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant === 'danger' ? 'danger' : 'primary'}
            size="sm"
            disabled={loading}
            onClick={onConfirm}
          >
            {loading ? 'Processing...' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};

export const PermissionGate: React.FC<{
  permission: PermissionKey;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}> = ({ permission, children, fallback = null }) => {
  const { hasPermission } = useApp();
  if (hasPermission(permission)) return <>{children}</>;
  return <>{fallback}</>;
};

export const RestrictedNotice: React.FC<{
  title?: string;
  description?: string;
}> = ({
  title = 'Permission Restricted',
  description = 'Your current role does not have access to this financial or administrative control. Contact an administrator or adjust Role Permissions in Settings.',
}) => (
  <div className="glass-tier-1 rounded-[10px] p-8 flex flex-col items-center justify-center text-center space-y-2">
    <div className="h-10 w-10 rounded-md border border-white/[0.1] bg-[#141820] flex items-center justify-center text-[#9CA3AF]">
      <Lock className="w-4 h-4" />
    </div>
    <div className="text-sm font-semibold text-[#F3F4F6]">{title}</div>
    <p className="text-xs text-[#9CA3AF] max-w-md">{description}</p>
  </div>
);

export const ToastProvider: React.FC = () => {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm w-full pointer-events-none">
      {toasts.map((t) => {
        const icon =
          t.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : t.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : t.type === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-blue-400 shrink-0" />
          );

        return (
          <div
            key={t.id}
            className="pointer-events-auto glass-tier-2 rounded-[10px] px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-xs font-medium text-[#F3F4F6]"
          >
            <div className="flex items-center gap-2 min-w-0">
              {icon}
              <span className="truncate">{t.message}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {t.actionLabel && t.onAction && (
                <button
                  type="button"
                  onClick={async () => {
                    dismissToast(t.id);
                    await t.onAction?.();
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-blue-500/35 bg-blue-500/15 px-2 py-1 text-[11px] font-semibold text-blue-400 hover:bg-blue-500/25 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  {t.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="rounded-md p-1 text-[#9CA3AF] hover:text-[#F3F4F6]"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export function useUnsavedChangesGuard(isDirty: boolean) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const guardNavigation = (proceed: () => void) => {
    if (!isDirty) {
      proceed();
      return;
    }
    setPendingAction(() => proceed);
    setConfirmOpen(true);
  };

  const confirmLeave = () => {
    setConfirmOpen(false);
    const fn = pendingAction;
    setPendingAction(null);
    fn?.();
  };

  const cancelLeave = () => {
    setConfirmOpen(false);
    setPendingAction(null);
  };

  return {
    confirmOpen,
    guardNavigation,
    confirmLeave,
    cancelLeave,
  };
}
