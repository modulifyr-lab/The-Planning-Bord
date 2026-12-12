import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { Button } from '../ui/Primitives';

export interface ErpTreeNode<T> {
  id: string | number;
  data: T;
  children?: ErpTreeNode<T>[];
}

export interface ErpTreeColumn<T> {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  width?: string;
  render: (node: ErpTreeNode<T>, depth: number, hasChildren: boolean) => React.ReactNode;
}

interface ErpTreeTableProps<T> {
  nodes: ErpTreeNode<T>[];
  columns: ErpTreeColumn<T>[];
  title?: string;
  subtitle?: string;
  headerExtra?: React.ReactNode;
  defaultExpandedIds?: (string | number)[];
  onRowClick?: (node: ErpTreeNode<T>) => void;
  emptyMessage?: string;
  footerSummary?: React.ReactNode;
}

function collectExpandableIds<T>(nodes: ErpTreeNode<T>[]): Set<string | number> {
  const ids = new Set<string | number>();
  const walk = (list: ErpTreeNode<T>[]) => {
    for (const n of list) {
      if (n.children && n.children.length > 0) {
        ids.add(n.id);
        walk(n.children);
      }
    }
  };
  walk(nodes);
  return ids;
}

export function ErpTreeTable<T>({
  nodes,
  columns,
  title,
  subtitle,
  headerExtra,
  defaultExpandedIds,
  onRowClick,
  emptyMessage = 'No hierarchical records found.',
  footerSummary,
}: ErpTreeTableProps<T>) {
  const allExpandable = useMemo(() => collectExpandableIds(nodes), [nodes]);
  const [expanded, setExpanded] = useState<Set<string | number>>(() => {
    if (defaultExpandedIds) return new Set(defaultExpandedIds);
    return collectExpandableIds(nodes);
  });

  const toggleNode = (id: string | number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => setExpanded(new Set(allExpandable));
  const collapseAll = () => setExpanded(new Set());

  const flatRows = useMemo(() => {
    const out: { node: ErpTreeNode<T>; depth: number; isLastSibling: boolean; ancestorContinuations: boolean[] }[] = [];
    const walk = (list: ErpTreeNode<T>[], depth: number, ancestorContinuations: boolean[]) => {
      list.forEach((node, idx) => {
        const isLast = idx === list.length - 1;
        out.push({ node, depth, isLastSibling: isLast, ancestorContinuations });
        if (node.children && node.children.length > 0 && expanded.has(node.id)) {
          walk(node.children, depth + 1, [...ancestorContinuations, !isLast]);
        }
      });
    };
    walk(nodes, 0, []);
    return out;
  }, [nodes, expanded]);

  return (
    <div className="glass-tier-1 rounded-[10px] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-[#141820] px-4 py-2.5">
        <div>
          {title && <h3 className="text-sm font-semibold text-[#F3F4F6]">{title}</h3>}
          {subtitle && <p className="text-[11px] text-[#9CA3AF]">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-1.5">
          {headerExtra}
          {allExpandable.size > 0 && (
            <>
              <Button variant="ghost" size="xs" onClick={expandAll}>
                <ChevronsUpDown className="w-3.5 h-3.5" />
                Expand All
              </Button>
              <Button variant="ghost" size="xs" onClick={collapseAll}>
                <ChevronsDownUp className="w-3.5 h-3.5" />
                Collapse All
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr>
              {columns.map((col) => (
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
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {flatRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-10 text-center text-xs text-[#6B7280]">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              flatRows.map(({ node, depth, isLastSibling, ancestorContinuations }) => {
                const hasChildren = Boolean(node.children && node.children.length > 0);
                const isOpen = expanded.has(node.id);
                return (
                  <tr
                    key={node.id}
                    onClick={() => onRowClick?.(node)}
                    className={`transition-colors ${
                      onRowClick ? 'cursor-pointer' : ''
                    } ${
                      depth === 0 && hasChildren
                        ? 'bg-[#141820]/60 font-medium'
                        : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    {columns.map((col, colIdx) => (
                      <td
                        key={col.key}
                        className={`px-3 py-2 text-[13px] ${
                          col.align === 'right'
                            ? 'text-right tabular-nums'
                            : col.align === 'center'
                              ? 'text-center'
                              : 'text-left'
                        }`}
                      >
                        {colIdx === 0 ? (
                          <div className="flex items-center min-w-0">
                            {/* Indent guide lines */}
                            {depth > 0 && (
                              <div className="flex items-center shrink-0 self-stretch">
                                {ancestorContinuations.slice(0, -1).map((hasLine, idx) => (
                                  <span
                                    key={idx}
                                    className="w-5 inline-block self-stretch relative"
                                  >
                                    {hasLine && (
                                      <span className="absolute left-2.5 top-0 bottom-0 w-px bg-slate-300 dark:bg-white/[0.1]" />
                                    )}
                                  </span>
                                ))}
                                <span className="w-5 h-5 inline-block relative shrink-0">
                                  <span
                                    className={`absolute left-2.5 top-0 w-px bg-slate-300 dark:bg-white/[0.12] ${
                                      isLastSibling ? 'h-1/2' : 'bottom-0'
                                    }`}
                                  />
                                  <span className="absolute left-2.5 top-1/2 w-2.5 h-px bg-slate-300 dark:bg-white/[0.12]" />
                                </span>
                              </div>
                            )}

                            {hasChildren ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleNode(node.id);
                                }}
                                className="mr-1.5 rounded p-0.5 text-[#9CA3AF] hover:bg-white/[0.08] hover:text-[#F3F4F6] shrink-0"
                                aria-label={isOpen ? 'Collapse group' : 'Expand group'}
                              >
                                {isOpen ? (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5" />
                                )}
                              </button>
                            ) : (
                              <span className="w-5 shrink-0" />
                            )}

                            <div className="min-w-0 flex-1">{col.render(node, depth, hasChildren)}</div>
                          </div>
                        ) : (
                          col.render(node, depth, hasChildren)
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {footerSummary && (
        <div className="border-t border-white/[0.07] bg-[#141820]/70 px-4 py-2.5 text-xs text-[#9CA3AF]">
          {footerSummary}
        </div>
      )}
    </div>
  );
}
