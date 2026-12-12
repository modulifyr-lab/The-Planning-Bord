import React, { useState } from 'react';
import { GripVertical } from 'lucide-react';
import { formatCurrency } from '../../lib/utils';

export interface KanbanStage {
  id: string;
  label: string;
  accentClass?: string;
}

export interface KanbanCardField {
  primary: string;
  secondary?: string;
  metric?: string;
  meta?: string;
}

interface ErpKanbanBoardProps<T> {
  stages: KanbanStage[];
  items: T[];
  getItemId: (item: T) => string | number;
  getItemStage: (item: T) => string;
  getItemValue: (item: T) => number;
  renderCardFields: (item: T) => KanbanCardField;
  onMoveItem: (item: T, nextStageId: string) => void | Promise<void>;
  onCardClick?: (item: T) => void;
  cardFooter?: (item: T) => React.ReactNode;
}

export function ErpKanbanBoard<T>({
  stages,
  items,
  getItemId,
  getItemStage,
  getItemValue,
  renderCardFields,
  onMoveItem,
  onCardClick,
  cardFooter,
}: ErpKanbanBoardProps<T>) {
  const [draggedId, setDraggedId] = useState<string | number | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);

  const handleDrop = (stageId: string) => {
    setDragOverStage(null);
    if (draggedId === null) return;
    const item = items.find((i) => String(getItemId(i)) === String(draggedId));
    setDraggedId(null);
    if (!item || getItemStage(item) === stageId) return;
    onMoveItem(item, stageId);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 items-start">
      {stages.map((stage) => {
        const colItems = items.filter((item) => getItemStage(item) === stage.id);
        const totalValue = colItems.reduce((sum, item) => sum + (Number(getItemValue(item)) || 0), 0);
        const isOver = dragOverStage === stage.id;

        return (
          <div
            key={stage.id}
            onDragOver={(e) => {
              e.preventDefault();
              if (dragOverStage !== stage.id) setDragOverStage(stage.id);
            }}
            onDragLeave={() => {
              if (dragOverStage === stage.id) setDragOverStage(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              handleDrop(stage.id);
            }}
            className={`glass-tier-1 rounded-[10px] p-2.5 space-y-2.5 min-h-[280px] transition-colors ${
              isOver ? 'border-app-primary bg-blue-500/[0.06]' : ''
            }`}
          >
            {/* Stage Column Header: Count + Pipeline Value */}
            <div className="rounded-md border border-white/[0.07] bg-[#141820] px-2.5 py-2 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      stage.accentClass || 'bg-[#3B82F6]'
                    }`}
                  />
                  <span className="text-xs font-semibold text-[#F3F4F6] truncate">
                    {stage.label}
                  </span>
                </div>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#9CA3AF]">
                  {colItems.length}
                </span>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#9CA3AF]">
                {formatCurrency(totalValue)}
              </div>
            </div>

            {/* Compact 3-Field Cards */}
            <div className="space-y-2">
              {colItems.length === 0 ? (
                <div
                  className={`rounded-md border border-dashed py-8 px-3 text-center text-[11px] ${
                    isOver
                      ? 'border-app-primary text-[#60A5FA]'
                      : 'border-white/[0.08] text-[#6B7280]'
                  }`}
                >
                  Drop deal here
                </div>
              ) : (
                colItems.map((item) => {
                  const id = getItemId(item);
                  const fields = renderCardFields(item);
                  const isDragging = String(draggedId) === String(id);
                  return (
                    <div
                      key={id}
                      draggable
                      onDragStart={() => setDraggedId(id)}
                      onDragEnd={() => {
                        setDraggedId(null);
                        setDragOverStage(null);
                      }}
                      onClick={() => onCardClick?.(item)}
                      className={`group rounded-md border border-white/[0.08] bg-[#141820] p-2.5 space-y-1.5 transition-colors cursor-grab active:cursor-grabbing hover:border-white/[0.16] ${
                        isDragging ? 'opacity-45' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="text-[13px] font-medium text-[#F3F4F6] leading-snug line-clamp-2">
                          {fields.primary}
                        </div>
                        <GripVertical className="w-3.5 h-3.5 text-[#6B7280] shrink-0 opacity-60 group-hover:opacity-100 mt-0.5" />
                      </div>

                      {fields.secondary && (
                        <div className="text-[11px] text-[#9CA3AF] truncate">
                          {fields.secondary}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1 text-[11px] tabular-nums">
                        {fields.metric && (
                          <span className="font-mono font-semibold text-[#F3F4F6]">
                            {fields.metric}
                          </span>
                        )}
                        {fields.meta && (
                          <span className="font-mono text-[#6B7280] truncate">{fields.meta}</span>
                        )}
                      </div>

                      {cardFooter && (
                        <div
                          className="pt-1.5 border-t border-white/[0.06]"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {cardFooter(item)}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
