import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Plus,
  Rows3,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { Badge, Button } from '../ui/Primitives';
import { EmptyState, TableSkeleton } from '../ui/StateComponents';

export interface ErpColumn<T> {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
  defaultHidden?: boolean;
  width?: string;
}

export interface ErpSavedView<T> {
  id: string;
  label: string;
  predicate: (row: T) => boolean;
}

export interface ErpFilterOption {
  id: string;
  label: string;
  value: string;
}

interface ErpListReportProps<T> {
  title: string;
  subtitle?: string;
  rows: T[];
  rowKey: (row: T) => string | number;
  columns: ErpColumn<T>[];
  searchPlaceholder?: string;
  searchPredicate?: (row: T, query: string) => boolean;
  savedViews?: ErpSavedView<T>[];
  quickFilters?: {
    id: string;
    label: string;
    options: ErpFilterOption[];
    predicate: (row: T, selectedValue: string) => boolean;
  }[];
  primaryAction?: { label: string; onClick: () => void };
  headerExtra?: React.ReactNode;
  viewSwitcher?: React.ReactNode;
  bulkActions?: (selectedRows: T[], clearSelection: () => void) => React.ReactNode;
  onRowClick?: (row: T) => void;
  emptyMessage?: string;
  loading?: boolean;
  emptyState?: {
    title?: string;
    description?: string;
    actionLabel?: string;
    onAction?: () => void;
  };
  pageSize?: number;
  customContent?: React.ReactNode | ((filteredRows: T[]) => React.ReactNode);
}

export function ErpListReport<T>({
  title,
  subtitle,
  rows,
  rowKey,
  columns,
  searchPlaceholder = 'Filter records...',
  searchPredicate,
  savedViews,
  quickFilters,
  primaryAction,
  headerExtra,
  viewSwitcher,
  bulkActions,
  onRowClick,
  emptyMessage = 'No matching records found.',
  loading = false,
  emptyState,
  pageSize = 25,
  customContent,
}: ErpListReportProps<T>) {
  const [search, setSearch] = useState('');
  const [activeViewId, setActiveViewId] = useState<string>(savedViews?.[0]?.id || 'all');
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [density, setDensity] = useState<'compact' | 'comfortable'>('compact');
  const [hiddenCols, setHiddenCols] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    columns.forEach((c) => {
      if (c.defaultHidden) init[c.key] = true;
    });
    return init;
  });
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [selectedIds, setSelectedIds] = useState<Set<string | number>>(new Set());
  const [page, setPage] = useState(1);

  const visibleColumns = useMemo(
    () => columns.filter((c) => !hiddenCols[c.key]),
    [columns, hiddenCols]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const activeView = savedViews?.find((v) => v.id === activeViewId);

    const list = rows.filter((row) => {
      if (activeView && !activeView.predicate(row)) return false;
      if (quickFilters) {
        for (const f of quickFilters) {
          const val = filterValues[f.id];
          if (val && val !== 'all' && !f.predicate(row, val)) return false;
        }
      }
      if (q && searchPredicate && !searchPredicate(row, q)) return false;
      if (q && !searchPredicate) {
        const text = JSON.stringify(row).toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });

    if (sortKey) {
      const col = columns.find((c) => c.key === sortKey);
      if (col?.sortValue) {
        return [...list].sort((a, b) => {
          const av = col.sortValue!(a);
          const bv = col.sortValue!(b);
          if (av === bv) return 0;
          const cmp = av < bv ? -1 : 1;
          return sortDir === 'asc' ? cmp : -cmp;
        });
      }
    }
    return list;
  }, [rows, search, activeViewId, savedViews, quickFilters, filterValues, searchPredicate, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () => filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredRows, safePage, pageSize]
  );

  const activeFilterChips = useMemo(() => {
    const chips: { id: string; label: string; valueLabel: string }[] = [];
    if (quickFilters) {
      quickFilters.forEach((f) => {
        const v = filterValues[f.id];
        if (v && v !== 'all') {
          const opt = f.options.find((o) => o.value === v);
          chips.push({ id: f.id, label: f.label, valueLabel: opt?.label || v });
        }
      });
    }
    return chips;
  }, [quickFilters, filterValues]);

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const toggleSelectAll = () => {
    if (pageRows.length === 0) return;
    const allSelected = pageRows.every((r) => selectedIds.has(rowKey(r)));
    const next = new Set(selectedIds);
    if (allSelected) {
      pageRows.forEach((r) => next.delete(rowKey(r)));
    } else {
      pageRows.forEach((r) => next.add(rowKey(r)));
    }
    setSelectedIds(next);
  };

  const toggleRow = (id: string | number) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const selectedRowObjects = useMemo(
    () => rows.filter((r) => selectedIds.has(rowKey(r))),
    [rows, selectedIds, rowKey]
  );

  const rowPadding = density === 'compact' ? 'py-1.5' : 'py-3';

  return (
    <div className="space-y-4">
      {/* Page Header Strip */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight truncate">
                {title}
              </h1>
              <Badge tone="neutral">{filteredRows.length}</Badge>
            </div>
            {subtitle && (
              <p className="text-[13px] text-[#9CA3AF] mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {viewSwitcher}
          {headerExtra}
          {primaryAction && (
            <Button variant="primary" onClick={primaryAction.onClick}>
              <Plus className="w-4 h-4" />
              {primaryAction.label}
            </Button>
          )}
        </div>
      </div>

      {/* Control Panel */}
      <div className="glass-tier-1 rounded-[10px] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2 justify-between">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
                className="pl-8 h-8 text-[13px]"
              />
            </div>

            {savedViews && savedViews.length > 0 && (
              <div className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#141820] p-0.5">
                <Bookmark className="w-3.5 h-3.5 text-[#6B7280] ml-1.5 mr-0.5" />
                {savedViews.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setActiveViewId(v.id);
                      setPage(1);
                    }}
                    className={`rounded-[5px] px-2 py-1 text-xs font-medium transition-colors ${
                      activeViewId === v.id
                        ? 'bg-[#222834] text-[#F3F4F6]'
                        : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            )}

            {quickFilters &&
              quickFilters.map((f) => (
                <div key={f.id} className="inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#6B7280]" />
                  <select
                    value={filterValues[f.id] || 'all'}
                    onChange={(e) => {
                      setFilterValues((prev) => ({ ...prev, [f.id]: e.target.value }));
                      setPage(1);
                    }}
                    className="h-8 w-auto min-w-[130px] text-xs py-1"
                  >
                    <option value="all">{f.label}: All</option>
                    {f.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
          </div>

          {/* Density + Column Visibility Controls */}
          <div className="flex items-center gap-1.5 relative">
            <button
              type="button"
              onClick={() => setDensity((d) => (d === 'compact' ? 'comfortable' : 'compact'))}
              title={`Row density: ${density}`}
              className="h-8 inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#141820] px-2.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6]"
            >
              <Rows3 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline capitalize">{density}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setColMenuOpen((o) => !o)}
                className="h-8 inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#141820] px-2.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6]"
              >
                <Columns3 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Columns</span>
              </button>

              {colMenuOpen && (
                <div className="glass-tier-2 absolute right-0 mt-1.5 w-52 rounded-xl p-2 z-30 space-y-1">
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    Visible Columns
                  </div>
                  {columns.map((c) => (
                    <label
                      key={c.key}
                      className="flex items-center gap-2 rounded-md px-2 py-1 text-xs text-[#F3F4F6] hover:bg-white/[0.05] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={!hiddenCols[c.key]}
                        onChange={() =>
                          setHiddenCols((prev) => ({ ...prev, [c.key]: !prev[c.key] }))
                        }
                      />
                      <span>{c.label}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Active Filter Chips */}
        {activeFilterChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {activeFilterChips.map((chip) => (
              <span
                key={chip.id}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#1A1F29] px-2 py-0.5 text-xs text-[#F3F4F6]"
              >
                <span className="text-[#9CA3AF]">{chip.label}:</span>
                <span>{chip.valueLabel}</span>
                <button
                  type="button"
                  onClick={() => setFilterValues((prev) => ({ ...prev, [chip.id]: 'all' }))}
                  className="text-[#6B7280] hover:text-[#F3F4F6]"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() => setFilterValues({})}
              className="text-xs text-[#3B82F6] hover:underline ml-1"
            >
              Clear filters
            </button>
          </div>
        )}
      </div>

      {/* Bulk Action Bar */}
      {selectedRowObjects.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-app-primary/35 bg-[rgba(59,130,246,0.1)] px-4 py-2">
          <div className="flex items-center gap-2 text-xs font-medium text-[#F3F4F6]">
            <span className="font-mono tabular-nums">{selectedRowObjects.length}</span>
            <span>selected</span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-[#9CA3AF] hover:text-[#F3F4F6] underline ml-2"
            >
              Clear
            </button>
          </div>
          <div className="flex items-center gap-2">
            {bulkActions?.(selectedRowObjects, () => setSelectedIds(new Set()))}
          </div>
        </div>
      )}

      {/* Custom View (e.g. Grid or Gantt) OR Standard Engineered Glass Table */}
      {loading ? (
        <TableSkeleton rows={6} cols={Math.min(6, Math.max(3, visibleColumns.length))} />
      ) : customContent ? (
        typeof customContent === 'function' ? customContent(filteredRows) : customContent
      ) : (
        <div className="glass-tier-1 rounded-[10px] overflow-hidden">
          <div className="overflow-x-auto">
            <table>
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className="w-10 px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={
                        pageRows.length > 0 &&
                        pageRows.every((r) => selectedIds.has(rowKey(r)))
                      }
                      onChange={toggleSelectAll}
                      aria-label="Select all rows"
                    />
                  </th>
                  {visibleColumns.map((col) => (
                    <th
                      key={col.key}
                      style={col.width ? { width: col.width } : undefined}
                      className={`px-3 py-2.5 ${
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                            ? 'text-center'
                            : 'text-left'
                      }`}
                    >
                      {col.sortValue ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(col.key)}
                          className="inline-flex items-center gap-1 hover:text-[#F3F4F6]"
                        >
                          <span>{col.label}</span>
                          <ArrowUpDown className="w-3 h-3 opacity-60" />
                        </button>
                      ) : (
                        col.label
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={visibleColumns.length + 1} className="p-0">
                      <EmptyState
                        title={emptyState?.title || emptyMessage}
                        description={
                          search || activeFilterChips.length > 0
                            ? 'Try clearing active filters or broadening your search term.'
                            : emptyState?.description || 'Create a new record to get started.'
                        }
                        secondaryActionLabel={
                          search || activeFilterChips.length > 0 ? 'Clear Filters' : undefined
                        }
                        onSecondaryAction={() => {
                          setSearch('');
                          setFilterValues({});
                          setPage(1);
                        }}
                        actionLabel={emptyState?.actionLabel || primaryAction?.label}
                        onAction={emptyState?.onAction || primaryAction?.onClick}
                      />
                    </td>
                  </tr>
                ) : (
                  pageRows.map((row) => {
                    const id = rowKey(row);
                    const checked = selectedIds.has(id);
                    return (
                      <tr
                        key={id}
                        onClick={() => onRowClick?.(row)}
                        className={`transition-colors ${
                          onRowClick ? 'cursor-pointer' : ''
                        } ${checked ? 'bg-[#1A1F29]' : 'hover:bg-white/[0.03]'}`}
                      >
                        <td
                          className={`px-3 ${rowPadding}`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRow(id)}
                            aria-label={`Select row ${id}`}
                          />
                        </td>
                        {visibleColumns.map((col) => (
                          <td
                            key={col.key}
                            className={`px-3 ${rowPadding} text-[13px] ${
                              col.align === 'right'
                                ? 'text-right tabular-nums'
                                : col.align === 'center'
                                  ? 'text-center'
                                  : 'text-left'
                            }`}
                          >
                            {col.render(row)}
                          </td>
                        ))}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-white/[0.07] bg-[#141820]/70 px-4 py-2 text-xs text-[#9CA3AF]">
            <span className="tabular-nums">
              Showing {filteredRows.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
              {Math.min(safePage * pageSize, filteredRows.length)} of {filteredRows.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-white/[0.08] p-1 text-[#9CA3AF] hover:text-[#F3F4F6] disabled:opacity-35"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono tabular-nums px-1.5">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-md border border-white/[0.08] p-1 text-[#9CA3AF] hover:text-[#F3F4F6] disabled:opacity-35"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
