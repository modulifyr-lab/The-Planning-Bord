import React, { useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react';
import { Badge, Button } from '../ui/Primitives';

export interface TimelineAllocationBar {
  id: string | number;
  label: string;
  startDate: string;
  endDate: string;
  utilizationPct?: number;
  tone?: 'info' | 'success' | 'warning' | 'danger' | 'neutral';
}

export interface TimelineRow {
  id: string | number;
  title: string;
  subtitle?: string;
  utilizationPct: number;
  bars: TimelineAllocationBar[];
}

interface ErpTimelineGridProps {
  title: string;
  subtitle?: string;
  rows: TimelineRow[];
  initialStartDate?: string;
  daysCount?: number;
  onRowClick?: (row: TimelineRow) => void;
  onBarClick?: (bar: TimelineAllocationBar, row: TimelineRow) => void;
  emptyMessage?: string;
}

function parseDay(str: string): Date {
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

function diffDays(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

const toneBarClasses: Record<NonNullable<TimelineAllocationBar['tone']>, string> = {
  info: 'bg-blue-500/20 border-blue-500/40 text-blue-300 dark:text-blue-300 text-blue-700',
  success: 'bg-emerald-500/20 border-emerald-500/40 text-emerald-700 dark:text-emerald-300',
  warning: 'bg-amber-500/20 border-amber-500/40 text-amber-700 dark:text-amber-300',
  danger: 'bg-rose-500/20 border-rose-500/45 text-rose-700 dark:text-rose-300',
  neutral: 'bg-slate-500/15 border-slate-500/30 text-slate-700 dark:text-[#9CA3AF]',
};

export const ErpTimelineGrid: React.FC<ErpTimelineGridProps> = ({
  title,
  subtitle,
  rows,
  initialStartDate,
  daysCount = 14,
  onRowClick,
  onBarClick,
  emptyMessage = 'No scheduled allocations in this window.',
}) => {
  const [windowStart, setWindowStart] = useState<Date>(() => {
    if (initialStartDate) return parseDay(initialStartDate);
    const earliest = rows
      .flatMap((r) => r.bars.map((b) => parseDay(b.startDate)))
      .sort((a, b) => a.getTime() - b.getTime())[0];
    if (earliest) return addDays(earliest, -1);
    const now = new Date();
    return addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), -2);
  });

  const days = useMemo(
    () => Array.from({ length: daysCount }, (_, i) => addDays(windowStart, i)),
    [windowStart, daysCount]
  );

  const windowEnd = days[days.length - 1];
  const overbookedCount = rows.filter((r) => r.utilizationPct > 100).length;

  return (
    <div className="glass-tier-1 rounded-[10px] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] bg-[#141820] px-4 py-2.5">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-[#F3F4F6]">{title}</h3>
            {overbookedCount > 0 && (
              <Badge tone="danger">
                <AlertTriangle className="w-3 h-3" />
                {overbookedCount} Overbooked
              </Badge>
            )}
          </div>
          {subtitle && <p className="text-[11px] text-[#9CA3AF]">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="xs"
            onClick={() => setWindowStart((d) => addDays(d, -7))}
            title="Previous 7 days"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </Button>
          <span className="font-mono text-[11px] tabular-nums text-[#9CA3AF] px-2">
            {windowStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} –{' '}
            {windowEnd.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
          </span>
          <Button
            variant="secondary"
            size="xs"
            onClick={() => setWindowStart((d) => addDays(d, 7))}
            title="Next 7 days"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[820px]">
          {/* Date Columns Header */}
          <div
            className="grid border-b border-white/[0.08] bg-[#141820]/70 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]"
            style={{ gridTemplateColumns: `240px 84px repeat(${daysCount}, minmax(36px, 1fr))` }}
          >
            <div className="px-3 py-2 border-r border-white/[0.07]">Resource / Item</div>
            <div className="px-2 py-2 border-r border-white/[0.07] text-right">Util.</div>
            {days.map((day, idx) => {
              const isWeekend = day.getDay() === 0 || day.getDay() === 6;
              return (
                <div
                  key={idx}
                  className={`py-1.5 text-center border-r border-white/[0.05] font-mono tabular-nums ${
                    isWeekend ? 'bg-black/[0.03] dark:bg-white/[0.02] text-[#6B7280]' : ''
                  }`}
                >
                  <div className="text-[10px]">
                    {day.toLocaleDateString('en-US', { weekday: 'narrow' })}
                  </div>
                  <div className="text-[11px] text-[#F3F4F6]">{day.getDate()}</div>
                </div>
              );
            })}
          </div>

          {/* Allocation Rows */}
          {rows.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#6B7280]">{emptyMessage}</div>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {rows.map((row) => {
                const isOverbooked = row.utilizationPct > 100;
                const isHigh = row.utilizationPct > 85 && row.utilizationPct <= 100;
                return (
                  <div
                    key={row.id}
                    onClick={() => onRowClick?.(row)}
                    className={`grid items-center min-h-[48px] transition-colors ${
                      onRowClick ? 'cursor-pointer hover:bg-white/[0.03]' : ''
                    }`}
                    style={{ gridTemplateColumns: `240px 84px repeat(${daysCount}, minmax(36px, 1fr))` }}
                  >
                    <div className="px-3 py-2 border-r border-white/[0.07] min-w-0">
                      <div className="text-[13px] font-medium text-[#F3F4F6] truncate">
                        {row.title}
                      </div>
                      {row.subtitle && (
                        <div className="text-[11px] text-[#9CA3AF] truncate">{row.subtitle}</div>
                      )}
                    </div>

                    <div className="px-2 py-2 border-r border-white/[0.07] flex items-center justify-end gap-1">
                      <Badge tone={isOverbooked ? 'danger' : isHigh ? 'warning' : 'success'}>
                        {isOverbooked && <AlertTriangle className="w-3 h-3" />}
                        {Math.round(row.utilizationPct)}%
                      </Badge>
                    </div>

                    <div
                      className="relative col-span-full col-start-3 h-full flex flex-col justify-center gap-1 py-1.5"
                      style={{ gridColumn: `3 / span ${daysCount}` }}
                    >
                      {/* Subtle day grid lines */}
                      <div
                        className="absolute inset-0 grid pointer-events-none"
                        style={{ gridTemplateColumns: `repeat(${daysCount}, minmax(0, 1fr))` }}
                      >
                        {days.map((d, i) => (
                          <div
                            key={i}
                            className={`border-r border-white/[0.04] h-full ${
                              d.getDay() === 0 || d.getDay() === 6
                                ? 'bg-black/[0.02] dark:bg-white/[0.015]'
                                : ''
                            }`}
                          />
                        ))}
                      </div>

                      {row.bars.length === 0 ? (
                        <span className="relative z-10 px-3 text-[11px] text-[#6B7280]">
                          Unallocated
                        </span>
                      ) : (
                        row.bars.map((bar) => {
                          const s = parseDay(bar.startDate);
                          const e = parseDay(bar.endDate);
                          const startOffset = diffDays(windowStart, s);
                          const endOffset = diffDays(windowStart, e);
                          if (endOffset < 0 || startOffset >= daysCount) return null;

                          const clampedStart = Math.max(0, startOffset);
                          const clampedEnd = Math.min(daysCount - 1, Math.max(clampedStart, endOffset));
                          const leftPct = (clampedStart / daysCount) * 100;
                          const widthPct = ((clampedEnd - clampedStart + 1) / daysCount) * 100;

                          const tone =
                            bar.tone ||
                            (isOverbooked ? 'danger' : isHigh ? 'warning' : 'info');

                          return (
                            <div key={bar.id} className="relative z-10 h-6 w-full px-0.5">
                              <button
                                type="button"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  onBarClick?.(bar, row);
                                }}
                                title={`${bar.label} (${bar.startDate} → ${bar.endDate})`}
                                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                className={`absolute top-0 bottom-0 rounded-[5px] border px-2 text-left text-[11px] font-medium truncate transition-opacity hover:opacity-90 ${toneBarClasses[tone]}`}
                              >
                                {bar.label}
                                {typeof bar.utilizationPct === 'number'
                                  ? ` · ${bar.utilizationPct}%`
                                  : ''}
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
