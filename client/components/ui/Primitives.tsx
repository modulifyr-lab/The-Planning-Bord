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
    'bg-[#141820] text-[#F3F4F6] border border-white/[0.1] hover:bg-[#1A1F29] hover:border-white/[0.16] dark:bg-[#141820] dark:text-[#F3F4F6]',
  outline:
    'bg-transparent text-[#F3F4F6] border border-white/[0.12] hover:bg-[#1A1F29]',
  ghost:
    'bg-transparent text-[#9CA3AF] border border-transparent hover:text-[#F3F4F6] hover:bg-[#1A1F29]',
  danger:
    'bg-[rgba(239,68,68,0.12)] text-[#F87171] border border-[rgba(239,68,68,0.25)] hover:bg-[rgba(239,68,68,0.2)]',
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
  neutral: 'text-[#9CA3AF] bg-white/[0.05] border-white/[0.1]',
  success: 'text-[#34D399] bg-[rgba(16,185,129,0.12)] border-[rgba(16,185,129,0.25)]',
  warning: 'text-[#FBBF24] bg-[rgba(245,158,11,0.12)] border-[rgba(245,158,11,0.25)]',
  danger: 'text-[#F87171] bg-[rgba(239,68,68,0.12)] border-[rgba(239,68,68,0.25)]',
  info: 'text-[#60A5FA] bg-[rgba(59,130,246,0.12)] border-[rgba(59,130,246,0.25)]',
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
    s.includes('in stock')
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
      onClick && 'cursor-pointer transition-colors hover:border-white/[0.14]',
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
        'w-full rounded-md border border-white/[0.12] bg-[#141820] px-3 py-1.5 text-[13px] text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-app-primary focus:outline-none focus:ring-2 focus:ring-app-primary/20',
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
        'w-full rounded-md border border-white/[0.12] bg-[#141820] px-3 py-1.5 text-[13px] text-[#F3F4F6] focus:border-app-primary focus:outline-none focus:ring-2 focus:ring-app-primary/20',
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
      'inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#141820] p-0.5',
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
              ? 'bg-[#222834] text-[#F3F4F6] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
              : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
          )}
        >
          <span>{item.label}</span>
          {typeof item.count === 'number' && (
            <span className="text-[11px] font-mono tabular-nums text-[#6B7280]">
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
    <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 hidden group-hover:block whitespace-nowrap rounded-md border border-white/[0.12] bg-[#222834] px-2 py-1 text-[11px] text-[#F3F4F6] shadow-lg z-50">
      {label}
    </span>
  </span>
);
