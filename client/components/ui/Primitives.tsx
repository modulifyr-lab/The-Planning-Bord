import React from 'react';
import { cn } from '../../lib/utils';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
export type ButtonSize = 'xs' | 'sm' | 'md';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    'bg-app-primary text-white border border-white/15 hover:bg-[#2563EB] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]',
  secondary:
    'bg-white text-slate-900 border border-slate-300 hover:bg-slate-50 dark:bg-[#141820] dark:text-[#F3F4F6] dark:border-white/[0.1] dark:hover:bg-[#1A1F29] dark:hover:border-white/[0.16]',
  outline:
    'bg-transparent text-slate-900 border border-slate-300 hover:bg-slate-100 dark:text-[#F3F4F6] dark:border-white/[0.12] dark:hover:bg-[#1A1F29]',
  ghost:
    'bg-transparent text-slate-600 border border-transparent hover:text-slate-900 hover:bg-slate-100 dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6] dark:hover:bg-[#1A1F29]',
  danger:
    'bg-rose-500/10 text-rose-600 border border-rose-500/25 hover:bg-rose-500/20 dark:bg-[rgba(239,68,68,0.12)] dark:text-[#F87171] dark:border-[rgba(239,68,68,0.25)] dark:hover:bg-[rgba(239,68,68,0.2)]',
};

const buttonSizes: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-xs',
  sm: 'h-8 px-3 text-[13px]',
  md: 'h-9 px-3.5 text-[13px]',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'secondary', size = 'sm', type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-app-primary/50 disabled:opacity-45 disabled:pointer-events-none whitespace-nowrap',
        buttonVariants[variant],
        buttonSizes[size],
        className
      )}
      {...props}
    />
  )
);
Button.displayName = 'Button';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

const badgeTones: Record<BadgeTone, string> = {
  neutral: 'text-slate-600 bg-slate-100 border-slate-200 dark:text-[#9CA3AF] dark:bg-white/[0.05] dark:border-white/[0.1]',
  success: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-[#34D399] dark:bg-[rgba(16,185,129,0.12)] dark:border-[rgba(16,185,129,0.25)]',
  warning: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-[#FBBF24] dark:bg-[rgba(245,158,11,0.12)] dark:border-[rgba(245,158,11,0.25)]',
  danger: 'text-rose-700 bg-rose-50 border-rose-200 dark:text-[#F87171] dark:bg-[rgba(239,68,68,0.12)] dark:border-[rgba(239,68,68,0.25)]',
  info: 'text-blue-700 bg-blue-50 border-blue-200 dark:text-[#60A5FA] dark:bg-[rgba(59,130,246,0.12)] dark:border-[rgba(59,130,246,0.25)]',
};

export function inferBadgeTone(status: string): BadgeTone {
  const s = (status || '').toLowerCase();
  if (
    s.includes('paid') ||
    s.includes('approved') ||
    s.includes('active') ||
    s.includes('completed') ||
    s.includes('received') ||
    s.includes('resolved') ||
    s.includes('on track') ||
    s.includes('converted') ||
    s.includes('won') ||
    s.includes('present') ||
    s.includes('available') ||
    s.includes('invoiced') ||
    s.includes('renewed') ||
    s.includes('healthy') ||
    s.includes('in stock') ||
    s.includes('posted')
  ) {
    return 'success';
  }
  if (
    s.includes('overdue') ||
    s.includes('breached') ||
    s.includes('critical') ||
    s.includes('out of stock') ||
    s.includes('declined') ||
    s.includes('cancelled') ||
    s.includes('rejected') ||
    s.includes('expired') ||
    s.includes('lost') ||
    s.includes('absent') ||
    s.includes('reversed') ||
    s.includes('credit note') ||
    s.includes('high')
  ) {
    return 'danger';
  }
  if (
    s.includes('pending') ||
    s.includes('low') ||
    s.includes('at risk') ||
    s.includes('hold') ||
    s.includes('expiring') ||
    s.includes('late') ||
    s.includes('maintenance') ||
    s.includes('draft') ||
    s.includes('medium') ||
    s.includes('on_leave')
  ) {
    return 'warning';
  }
  if (
    s.includes('progress') ||
    s.includes('ordered') ||
    s.includes('confirmed') ||
    s.includes('shipped') ||
    s.includes('sent') ||
    s.includes('planning') ||
    s.includes('assigned') ||
    s.includes('qualified') ||
    s.includes('proposal') ||
    s.includes('negotiation') ||
    s.includes('investigating')
  ) {
    return 'info';
  }
  return 'neutral';
}

export const Badge: React.FC<{
  children: React.ReactNode;
  tone?: BadgeTone;
  status?: string;
  className?: string;
}> = ({ children, tone, status, className }) => {
  const resolved = tone || (status ? inferBadgeTone(status) : 'neutral');
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium leading-tight tabular-nums whitespace-nowrap',
        badgeTones[resolved],
        className
      )}
    >
      {children}
    </span>
  );
};

export const GlassCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  elevated?: boolean;
  onClick?: () => void;
}> = ({ children, className, elevated = false, onClick }) => (
  <div
    onClick={onClick}
    className={cn(
      elevated ? 'glass-tier-1-elevated' : 'glass-tier-1',
      'rounded-[10px]',
      onClick && 'cursor-pointer transition-colors hover:border-slate-300 dark:hover:border-white/[0.14]',
      className
    )}
  >
    {children}
  </div>
);

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-app-primary focus:outline-none focus:ring-2 focus:ring-app-primary/20 dark:border-white/[0.12] dark:bg-[#141820] dark:text-[#F3F4F6] dark:placeholder:text-[#6B7280]',
        className
      )}
      {...props}
    />
  )
);
Input.displayName = 'Input';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-slate-900 focus:border-app-primary focus:outline-none focus:ring-2 focus:ring-app-primary/20 dark:border-white/[0.12] dark:bg-[#141820] dark:text-[#F3F4F6]',
        className
      )}
      {...props}
    />
  )
);
Select.displayName = 'Select';

export const Tabs: React.FC<{
  items: { id: string; label: string; count?: number }[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}> = ({ items, value, onChange, className }) => (
  <div
    className={cn(
      'inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-white/[0.08] dark:bg-[#141820]',
      className
    )}
  >
    {items.map((item) => {
      const active = item.id === value;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => onChange(item.id)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-[5px] px-2.5 py-1 text-xs font-medium transition-colors',
            active
              ? 'bg-white text-slate-900 shadow-sm dark:bg-[#222834] dark:text-[#F3F4F6] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
              : 'text-slate-600 hover:text-slate-900 dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6]'
          )}
        >
          <span>{item.label}</span>
          {typeof item.count === 'number' && (
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#6B7280]">
              {item.count}
            </span>
          )}
        </button>
      );
    })}
  </div>
);

export const Tooltip: React.FC<{
  label: string;
  children: React.ReactNode;
}> = ({ label, children }) => (
  <span className="relative group inline-flex items-center">
    {children}
    <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 hidden group-hover:block whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 shadow-lg z-50 dark:border-white/[0.12] dark:bg-[#222834] dark:text-[#F3F4F6]">
      {label}
    </span>
  </span>
);
