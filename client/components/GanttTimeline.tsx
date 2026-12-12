import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Diamond,
  GitBranch,
  Layers,
  Link2,
  Plus,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Employee, Project, ProjectMilestone, ProjectPhase, TaskItem } from '../../server/types';

interface GanttTimelineProps {
  projects: Project[];
  selectedProjectId: number | 'all';
  onSelectProjectId: (id: number | 'all') => void;
  phases: ProjectPhase[];
  milestones: ProjectMilestone[];
  tasks: TaskItem[];
  employees: Employee[];
  onReload: () => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

type ZoomScale = 'day' | 'week' | 'month';

type TimelineRow =
  | { kind: 'project'; key: string; project: Project }
  | { kind: 'phase'; key: string; project: Project; phase: ProjectPhase }
  | { kind: 'task'; key: string; project: Project; task: TaskItem }
  | { kind: 'milestone'; key: string; project: Project; milestone: ProjectMilestone };

interface DragState {
  taskId: number;
  mode: 'move' | 'resize-start' | 'resize-end';
  originX: number;
  origStart: string;
  origEnd: string;
  deltaDays: number;
  hasMoved: boolean;
}

const ROW_HEIGHT = 46;
const TODAY_ISO = '2026-12-11';

function parseUtcDate(iso: string): Date {
  const [y, m, d] = (iso || TODAY_ISO).split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 12) - 1, d || 1));
}

function formatUtcIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDaysIso(iso: string, days: number): string {
  const dt = parseUtcDate(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUtcIso(dt);
}

function diffDays(startIso: string, endIso: string): number {
  const ms = parseUtcDate(endIso).getTime() - parseUtcDate(startIso).getTime();
  return Math.round(ms / 86_400_000);
}

function formatAxisLabel(iso: string, scale: ZoomScale): string {
  const dt = parseUtcDate(iso);
  if (scale === 'month') {
    return dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
  }
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function getDefaultProgress(task: TaskItem): number {
  if (typeof task.progress === 'number') return Math.max(0, Math.min(100, task.progress));
  if (task.status === 'completed') return 100;
  if (task.status === 'in_progress') return 55;
  return 10;
}

export const GanttTimeline: React.FC<GanttTimelineProps> = ({
  projects,
  selectedProjectId,
  onSelectProjectId,
  phases,
  milestones,
  tasks,
  employees,
  onReload,
  showToast,
}) => {
  const [scale, setScale] = useState<ZoomScale>('week');
  const [showDependencies, setShowDependencies] = useState(true);
  const [criticalOnly, setCriticalOnly] = useState(false);
  const [hoveredTaskId, setHoveredTaskId] = useState<number | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const [inspectTask, setInspectTask] = useState<TaskItem | null>(null);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [phaseModalOpen, setPhaseModalOpen] = useState(false);
  const [milestoneModalOpen, setMilestoneModalOpen] = useState(false);

  const defaultProjId =
    selectedProjectId === 'all' ? projects[0]?.id ?? 1 : selectedProjectId;

  const [newTask, setNewTask] = useState<Partial<TaskItem>>({
    projectId: defaultProjId,
    title: '',
    description: '',
    startDate: '2026-12-12',
    dueDate: '2026-12-22',
    priority: 'medium',
    status: 'pending',
    isCritical: false,
    dependsOnTaskIds: [],
    progress: 0,
  });

  const [newPhase, setNewPhase] = useState<Partial<ProjectPhase>>({
    projectId: defaultProjId,
    name: '',
    startDate: '2026-12-15',
    endDate: '2027-01-10',
    color: '#6366f1',
  });

  const [newMilestone, setNewMilestone] = useState<Partial<ProjectMilestone>>({
    projectId: defaultProjId,
    title: '',
    dueDate: '2027-01-15',
    completed: false,
  });

  const pxPerDay = scale === 'day' ? 34 : scale === 'week' ? 16 : 8;

  const visibleProjects = useMemo(
    () =>
      selectedProjectId === 'all'
        ? projects
        : projects.filter((p) => p.id === selectedProjectId),
    [projects, selectedProjectId]
  );

  const rows: TimelineRow[] = useMemo(() => {
    const list: TimelineRow[] = [];
    visibleProjects.forEach((project) => {
      if (selectedProjectId === 'all') {
        list.push({ kind: 'project', key: `proj-${project.id}`, project });
      }
      const pPhases = phases
        .filter((ph) => ph.projectId === project.id)
        .sort((a, b) => a.startDate.localeCompare(b.startDate));
      const pTasks = tasks
        .filter((t) => t.projectId === project.id)
        .filter((t) => !criticalOnly || t.isCritical)
        .sort((a, b) => a.startDate.localeCompare(b.startDate));
      const pMilestones = milestones
        .filter((m) => m.projectId === project.id)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

      if (!criticalOnly) {
        pPhases.forEach((phase) => list.push({ kind: 'phase', key: `phase-${phase.id}`, project, phase }));
      }
      pTasks.forEach((task) => list.push({ kind: 'task', key: `task-${task.id}`, project, task }));
      if (!criticalOnly) {
        pMilestones.forEach((milestone) =>
          list.push({ kind: 'milestone', key: `ms-${milestone.id}`, project, milestone })
        );
      }
    });
    return list;
  }, [visibleProjects, selectedProjectId, phases, tasks, milestones, criticalOnly]);

  const { rangeStart, totalDays } = useMemo(() => {
    const dates: string[] = [TODAY_ISO];
    visibleProjects.forEach((p) => {
      if (p.startDate) dates.push(p.startDate);
      if (p.endDate) dates.push(p.endDate);
    });
    rows.forEach((r) => {
      if (r.kind === 'phase') {
        dates.push(r.phase.startDate, r.phase.endDate);
      } else if (r.kind === 'task') {
        dates.push(r.task.startDate, r.task.dueDate);
      } else if (r.kind === 'milestone') {
        dates.push(r.milestone.dueDate);
      }
    });
    dates.sort();
    const minIso = addDaysIso(dates[0] || '2026-11-15', -5);
    const maxIso = addDaysIso(dates[dates.length - 1] || '2027-02-01', 10);
    return {
      rangeStart: minIso,
      totalDays: Math.max(30, diffDays(minIso, maxIso) + 1),
    };
  }, [visibleProjects, rows]);

  const timelineWidth = totalDays * pxPerDay;

  const ticks = useMemo(() => {
    const result: { offsetDays: number; widthDays: number; label: string }[] = [];
    const step = scale === 'day' ? 1 : scale === 'week' ? 7 : 30;
    for (let d = 0; d < totalDays; d += step) {
      const iso = addDaysIso(rangeStart, d);
      result.push({
        offsetDays: d,
        widthDays: Math.min(step, totalDays - d),
        label: formatAxisLabel(iso, scale),
      });
    }
    return result;
  }, [rangeStart, totalDays, scale]);

  const getEffectiveTaskDates = (task: TaskItem): { startDate: string; dueDate: string } => {
    if (!dragState || dragState.taskId !== task.id) {
      return { startDate: task.startDate, dueDate: task.dueDate };
    }
    const { mode, origStart, origEnd, deltaDays } = dragState;
    if (mode === 'move') {
      return {
        startDate: addDaysIso(origStart, deltaDays),
        dueDate: addDaysIso(origEnd, deltaDays),
      };
    }
    if (mode === 'resize-start') {
      const candidate = addDaysIso(origStart, deltaDays);
      return {
        startDate: candidate > origEnd ? origEnd : candidate,
        dueDate: origEnd,
      };
    }
    const candidate = addDaysIso(origEnd, deltaDays);
    return {
      startDate: origStart,
      dueDate: candidate < origStart ? origStart : candidate,
    };
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const active = dragRef.current;
      if (!active) return;
      const dx = e.clientX - active.originX;
      const deltaDays = Math.round(dx / pxPerDay);
      const updated: DragState = {
        ...active,
        deltaDays,
        hasMoved: active.hasMoved || Math.abs(dx) > 4,
      };
      dragRef.current = updated;
      setDragState(updated);
    };

    const handleMouseUp = async () => {
      const active = dragRef.current;
      if (!active) return;
      dragRef.current = null;
      setDragState(null);

      const task = tasks.find((t) => t.id === active.taskId);
      if (!task) return;

      if (!active.hasMoved || active.deltaDays === 0) {
        setInspectTask({ ...task, dependsOnTaskIds: task.dependsOnTaskIds || [] });
        return;
      }

      let nextStart = active.origStart;
      let nextEnd = active.origEnd;
      if (active.mode === 'move') {
        nextStart = addDaysIso(active.origStart, active.deltaDays);
        nextEnd = addDaysIso(active.origEnd, active.deltaDays);
      } else if (active.mode === 'resize-start') {
        const candidate = addDaysIso(active.origStart, active.deltaDays);
        nextStart = candidate > active.origEnd ? active.origEnd : candidate;
      } else {
        const candidate = addDaysIso(active.origEnd, active.deltaDays);
        nextEnd = candidate < active.origStart ? active.origStart : candidate;
      }

      try {
        await api(`/api/tasks/${task.id}`, {
          method: 'PUT',
          body: JSON.stringify({ startDate: nextStart, dueDate: nextEnd }),
        });
        showToast(`Rescheduled "${task.title}" (${nextStart} → ${nextEnd})`, 'success');
        await onReload();
      } catch (err: any) {
        showToast(err.message, 'error');
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [pxPerDay, tasks, onReload, showToast]);

  const startDrag = (e: React.MouseEvent, task: TaskItem, mode: DragState['mode']) => {
    e.stopPropagation();
    const initial: DragState = {
      taskId: task.id,
      mode,
      originX: e.clientX,
      origStart: task.startDate,
      origEnd: task.dueDate,
      deltaDays: 0,
      hasMoved: false,
    };
    dragRef.current = initial;
    setDragState(initial);
  };

  // Map task coordinates for SVG dependency arrows
  const taskCoords = useMemo(() => {
    const map = new Map<
      number,
      { rowIndex: number; leftX: number; rightX: number; centerY: number; startDate: string; dueDate: string }
    >();
    rows.forEach((row, index) => {
      if (row.kind !== 'task') return;
      const { startDate, dueDate } = getEffectiveTaskDates(row.task);
      const startOffset = diffDays(rangeStart, startDate);
      const duration = Math.max(1, diffDays(startDate, dueDate) + 1);
      const leftX = startOffset * pxPerDay;
      const rightX = leftX + duration * pxPerDay;
      const centerY = index * ROW_HEIGHT + ROW_HEIGHT / 2;
      map.set(row.task.id, { rowIndex: index, leftX, rightX, centerY, startDate, dueDate });
    });
    return map;
  }, [rows, rangeStart, pxPerDay, dragState]);

  const dependencyLines = useMemo(() => {
    if (!showDependencies) return [];
    const lines: {
      key: string;
      fromId: number;
      toId: number;
      path: string;
      conflict: boolean;
      highlighted: boolean;
    }[] = [];

    rows.forEach((row) => {
      if (row.kind !== 'task') return;
      const succCoord = taskCoords.get(row.task.id);
      if (!succCoord) return;
      const deps = row.task.dependsOnTaskIds || [];

      deps.forEach((predId) => {
        const predCoord = taskCoords.get(predId);
        if (!predCoord) return;
        const conflict = parseUtcDate(succCoord.startDate) < parseUtcDate(predCoord.dueDate);
        const x1 = predCoord.rightX;
        const y1 = predCoord.centerY;
        const x2 = succCoord.leftX;
        const y2 = succCoord.centerY;
        const midX = x2 >= x1 + 14 ? x1 + (x2 - x1) / 2 : x1 + 14;
        const path =
          x2 >= x1 + 14
            ? `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2 - 2} ${y2}`
            : `M ${x1} ${y1} L ${x1 + 12} ${y1} L ${x1 + 12} ${y1 + (y2 >= y1 ? 18 : -18)} L ${x2 - 14} ${y1 + (y2 >= y1 ? 18 : -18)} L ${x2 - 14} ${y2} L ${x2 - 2} ${y2}`;

        const highlighted = hoveredTaskId === row.task.id || hoveredTaskId === predId;
        lines.push({ key: `${predId}->${row.task.id}`, fromId: predId, toId: row.task.id, path, conflict, highlighted });
      });
    });

    return lines;
  }, [rows, taskCoords, showDependencies, hoveredTaskId]);

  const conflictCount = dependencyLines.filter((l) => l.conflict).length;

  const toggleMilestone = async (m: ProjectMilestone) => {
    try {
      await api(`/api/projects/${m.projectId}/milestones/${m.id}`, {
        method: 'PUT',
        body: JSON.stringify({ completed: !m.completed }),
      });
      showToast(`Milestone "${m.title}" marked ${!m.completed ? 'completed' : 'pending'}`, 'success');
      await onReload();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const saveInspectedTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectTask) return;
    const safeEnd = inspectTask.dueDate < inspectTask.startDate ? inspectTask.startDate : inspectTask.dueDate;
    try {
      await api(`/api/tasks/${inspectTask.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...inspectTask, dueDate: safeEnd }),
      });
      showToast('Task schedule & dependencies updated', 'success');
      setInspectTask(null);
      await onReload();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const autoAlignTaskToPredecessors = () => {
    if (!inspectTask || !inspectTask.dependsOnTaskIds?.length) return;
    const predTasks = tasks.filter((t) => inspectTask.dependsOnTaskIds?.includes(t.id));
    if (predTasks.length === 0) return;
    const latestEnd = predTasks.map((p) => p.dueDate).sort().slice(-1)[0];
    const duration = Math.max(1, diffDays(inspectTask.startDate, inspectTask.dueDate));
    const alignedStart = addDaysIso(latestEnd, 1);
    const alignedEnd = addDaysIso(alignedStart, duration);
    setInspectTask({ ...inspectTask, startDate: alignedStart, dueDate: alignedEnd });
  };

  const deleteInspectedTask = async () => {
    if (!inspectTask) return;
    try {
      await api(`/api/tasks/${inspectTask.id}`, { method: 'DELETE' });
      showToast('Task removed from schedule', 'success');
      setInspectTask(null);
      await onReload();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const createTask = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/tasks', { method: 'POST', body: JSON.stringify(newTask) });
      showToast('Task added to timeline', 'success');
      setTaskModalOpen(false);
      await onReload();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const createPhase = async (e: React.FormEvent) => {
    e.preventDefault();
    const pid = newPhase.projectId || defaultProjId;
    try {
      await api(`/api/projects/${pid}/phases`, { method: 'POST', body: JSON.stringify(newPhase) });
      showToast('Project phase added', 'success');
      setPhaseModalOpen(false);
      await onReload();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const createMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    const pid = newMilestone.projectId || defaultProjId;
    try {
      await api(`/api/projects/${pid}/milestones`, { method: 'POST', body: JSON.stringify(newMilestone) });
      showToast('Milestone added', 'success');
      setMilestoneModalOpen(false);
      await onReload();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const todayOffsetPx = diffDays(rangeStart, TODAY_ISO) * pxPerDay;

  return (
    <div className="glass-tier-1 rounded-[10px] p-4 space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedProjectId === 'all' ? 'all' : String(selectedProjectId)}
            onChange={(e) => onSelectProjectId(e.target.value === 'all' ? 'all' : Number(e.target.value))}
            className="max-w-xs h-8 text-xs"
          >
            <option value="all">All Projects ({projects.length})</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-md border border-white/[0.08] bg-[#141820] p-0.5">
            {(['day', 'week', 'month'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScale(s)}
                className={`px-2.5 py-1 text-xs font-medium rounded-[5px] capitalize transition-colors whitespace-nowrap ${
                  scale === s ? 'bg-[#222834] text-[#F3F4F6]' : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowDependencies((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
              showDependencies
                ? 'bg-[rgba(59,130,246,0.14)] border-[rgba(59,130,246,0.35)] text-[#60A5FA]'
                : 'bg-[#141820] border-white/[0.08] text-[#9CA3AF]'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" /> Dependencies
          </button>

          <button
            type="button"
            onClick={() => setCriticalOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
              criticalOnly
                ? 'bg-[rgba(245,158,11,0.14)] border-[rgba(245,158,11,0.35)] text-[#FBBF24]'
                : 'bg-[#141820] border-white/[0.08] text-[#9CA3AF]'
            }`}
          >
            Critical Path
          </button>

          {conflictCount > 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F87171]">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span className="tabular-nums">{conflictCount} dependency overlap{conflictCount > 1 ? 's' : ''}</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setNewPhase({ ...newPhase, projectId: defaultProjId });
              setPhaseModalOpen(true);
            }}
            className="app-button-secondary py-1 px-2.5 text-xs whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5" /> Add Phase
          </button>
          <button
            type="button"
            onClick={() => {
              setNewMilestone({ ...newMilestone, projectId: defaultProjId });
              setMilestoneModalOpen(true);
            }}
            className="app-button-secondary py-1 px-2.5 text-xs whitespace-nowrap"
          >
            <Diamond className="w-3.5 h-3.5" /> Add Milestone
          </button>
          <button
            type="button"
            onClick={() => {
              setNewTask({
                projectId: defaultProjId,
                title: '',
                description: '',
                employeeId: employees[0]?.id ?? null,
                startDate: '2026-12-12',
                dueDate: '2026-12-22',
                priority: 'medium',
                status: 'pending',
                isCritical: false,
                dependsOnTaskIds: [],
                progress: 0,
              });
              setTaskModalOpen(true);
            }}
            className="app-button-primary py-1 px-2.5 text-xs whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Add Task
          </button>
        </div>
      </div>

      {/* Legend & Interaction Hint */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2 rounded-sm bg-[#6366f1] inline-block" /> Phase
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2 rounded-sm bg-[#3B82F6] inline-block" /> Scheduled Task
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2 rounded-sm bg-[#10B981] inline-block" /> Completed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2 rounded-sm ring-1 ring-[#FBBF24] bg-[#3B82F6] inline-block" /> Critical Path
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rotate-45 bg-[#FBBF24] inline-block" /> Milestone
          </span>
        </div>
        <span>Drag bars to reschedule, drag edges to resize, or click any task to edit dependencies.</span>
      </div>

      {/* Gantt Grid */}
      {rows.length === 0 ? (
        <div className="p-10 text-center text-xs text-[#6B7280] border border-dashed border-white/[0.1] rounded-[10px]">
          No scheduled phases, tasks, or milestones match the current filter.
        </div>
      ) : (
        <div className="border border-white/[0.08] rounded-[10px] overflow-hidden bg-[#0F1218]">
          <div className="flex overflow-x-auto">
            {/* Left Task/Phase Labels Column */}
            <div className="w-[280px] shrink-0 border-r border-white/[0.08] bg-[#0F1218] sticky left-0 z-20">
              <div className="h-9 px-3.5 flex items-center justify-between border-b border-white/[0.08] bg-[#141820] text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                <span>Schedule Item</span>
                <span>Dates / Deps</span>
              </div>
              {rows.map((row) => {
                if (row.kind === 'project') {
                  return (
                    <div
                      key={row.key}
                      style={{ height: ROW_HEIGHT }}
                      className="px-3.5 flex items-center justify-between border-b border-white/[0.07] bg-[#141820] font-semibold text-xs text-[#F3F4F6]"
                    >
                      <span className="truncate">{row.project.name}</span>
                      <span className="text-[11px] text-[#9CA3AF] tabular-nums">{row.project.status}</span>
                    </div>
                  );
                }

                if (row.kind === 'phase') {
                  return (
                    <div
                      key={row.key}
                      style={{ height: ROW_HEIGHT }}
                      className="px-3.5 flex items-center justify-between gap-2 border-b border-white/[0.06] bg-[#3B82F6]/[0.05]"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate text-[#F3F4F6]">{row.phase.name}</div>
                        <div className="text-[11px] text-[#6B7280]">Phase</div>
                      </div>
                      <span className="text-[11px] text-[#9CA3AF] font-mono tabular-nums whitespace-nowrap">
                        {row.phase.startDate.slice(5)}
                      </span>
                    </div>
                  );
                }

                if (row.kind === 'milestone') {
                  return (
                    <div
                      key={row.key}
                      style={{ height: ROW_HEIGHT }}
                      className="px-3.5 flex items-center justify-between gap-2 border-b border-white/[0.06] cursor-pointer hover:bg-white/[0.03]"
                      onClick={() => toggleMilestone(row.milestone)}
                      title="Click to toggle milestone completion"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Diamond
                          className={`w-3.5 h-3.5 flex-shrink-0 ${
                            row.milestone.completed ? 'text-[#34D399] fill-[#34D399]' : 'text-[#FBBF24] fill-[#FBBF24]/30'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[#F3F4F6] truncate">{row.milestone.title}</div>
                          <div className="text-[11px] text-[#6B7280]">
                            {row.milestone.completed ? 'Completed' : 'Milestone'}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] text-[#9CA3AF] font-mono tabular-nums">
                        {row.milestone.dueDate.slice(5)}
                      </span>
                    </div>
                  );
                }

                const t = row.task;
                const emp = employees.find((e) => e.id === t.employeeId);
                const deps = t.dependsOnTaskIds || [];
                const hasOverlap = deps.some((pid) => {
                  const p = tasks.find((pt) => pt.id === pid);
                  return p ? parseUtcDate(t.startDate) < parseUtcDate(p.dueDate) : false;
                });

                return (
                  <div
                    key={row.key}
                    style={{ height: ROW_HEIGHT }}
                    onMouseEnter={() => setHoveredTaskId(t.id)}
                    onMouseLeave={() => setHoveredTaskId(null)}
                    onClick={() => setInspectTask({ ...t, dependsOnTaskIds: t.dependsOnTaskIds || [] })}
                    className={`px-3.5 flex items-center justify-between gap-2 border-b border-white/[0.06] cursor-pointer transition-colors ${
                      hoveredTaskId === t.id ? 'bg-[#3B82F6]/10' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {t.status === 'completed' && <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399] flex-shrink-0" />}
                        <span className={`text-xs font-medium truncate ${t.status === 'completed' ? 'text-[#6B7280] line-through' : 'text-[#F3F4F6]'}`}>
                          {t.title}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#6B7280] flex items-center gap-1.5 truncate">
                        <span>{emp ? emp.fullName : 'Unassigned'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{t.priority}</span>
                        {deps.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className={hasOverlap ? 'text-[#F87171] font-semibold' : 'text-[#60A5FA]'}>
                              {deps.length} dep{deps.length > 1 ? 's' : ''}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <Link2 className="w-3.5 h-3.5 text-[#6B7280] flex-shrink-0" />
                  </div>
                );
              })}
            </div>

            {/* Right Interactive Timeline Canvas */}
            <div className="relative flex-1 bg-[#090B0F]" style={{ minWidth: timelineWidth }}>
              {/* Date Scale Header */}
              <div className="h-9 relative border-b border-white/[0.08] bg-[#141820] flex">
                {ticks.map((tick) => (
                  <div
                    key={tick.offsetDays}
                    style={{ width: tick.widthDays * pxPerDay }}
                    className="shrink-0 border-r border-white/[0.06] px-2 flex items-center text-[11px] font-medium text-[#9CA3AF] tabular-nums"
                  >
                    {tick.label}
                  </div>
                ))}
                {todayOffsetPx >= 0 && todayOffsetPx <= timelineWidth && (
                  <div
                    style={{ left: todayOffsetPx }}
                    className="absolute top-0 bottom-0 z-10 flex items-center pointer-events-none"
                  >
                    <span className="px-1.5 py-0.5 rounded bg-[#EF4444] text-white text-[9px] font-bold -translate-x-1/2">
                      Today
                    </span>
                  </div>
                )}
              </div>

              {/* Rows + SVG Dependency Arrows */}
              <div className="relative select-none" style={{ height: rows.length * ROW_HEIGHT, width: timelineWidth }}>
                {/* Vertical Gridlines */}
                <div className="absolute inset-0 flex pointer-events-none">
                  {ticks.map((tick) => (
                    <div
                      key={tick.offsetDays}
                      style={{ width: tick.widthDays * pxPerDay }}
                      className="shrink-0 h-full border-r border-white/[0.04]"
                    />
                  ))}
                </div>

                {/* Today Marker Line */}
                {todayOffsetPx >= 0 && todayOffsetPx <= timelineWidth && (
                  <div
                    style={{ left: todayOffsetPx }}
                    className="absolute top-0 bottom-0 w-px bg-[#EF4444]/60 pointer-events-none z-10"
                  />
                )}

                {/* SVG Dependency Connectors */}
                {showDependencies && dependencyLines.length > 0 && (
                  <svg
                    className="absolute inset-0 pointer-events-none z-10"
                    width={timelineWidth}
                    height={rows.length * ROW_HEIGHT}
                  >
                    <defs>
                      <marker id="gantt-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                        <path d="M 0 1 L 7 4 L 0 7 z" fill="#3B82F6" />
                      </marker>
                      <marker id="gantt-arrow-conflict" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                        <path d="M 0 1 L 7 4 L 0 7 z" fill="#EF4444" />
                      </marker>
                    </defs>
                    {dependencyLines.map((line) => (
                      <path
                        key={line.key}
                        d={line.path}
                        fill="none"
                        stroke={line.conflict ? '#EF4444' : '#3B82F6'}
                        strokeWidth={line.highlighted ? 2.2 : 1.4}
                        strokeOpacity={line.highlighted ? 1 : 0.7}
                        strokeDasharray={line.conflict ? '4 2' : undefined}
                        markerEnd={line.conflict ? 'url(#gantt-arrow-conflict)' : 'url(#gantt-arrow)'}
                      />
                    ))}
                  </svg>
                )}

                {/* Timeline Bars */}
                {rows.map((row, index) => {
                  if (row.kind === 'project') {
                    const pStart = diffDays(rangeStart, row.project.startDate);
                    const pDur = Math.max(1, diffDays(row.project.startDate, row.project.endDate) + 1);
                    return (
                      <div
                        key={row.key}
                        style={{ height: ROW_HEIGHT }}
                        className="relative border-b border-white/[0.07] bg-[#141820]/60 flex items-center"
                      >
                        <div
                          style={{ left: pStart * pxPerDay, width: Math.max(24, pDur * pxPerDay) }}
                          className="absolute h-1.5 rounded-[3px] bg-white/20"
                        />
                      </div>
                    );
                  }

                  if (row.kind === 'phase') {
                    const phStart = diffDays(rangeStart, row.phase.startDate);
                    const phDur = Math.max(1, diffDays(row.phase.startDate, row.phase.endDate) + 1);
                    return (
                      <div
                        key={row.key}
                        style={{ height: ROW_HEIGHT }}
                        className="relative border-b border-white/[0.06] flex items-center"
                      >
                        <div
                          style={{
                            left: phStart * pxPerDay,
                            width: Math.max(28, phDur * pxPerDay),
                            backgroundColor: row.phase.color || '#3B82F6',
                          }}
                          className="absolute h-5 rounded-md opacity-85 text-white text-[10px] font-semibold px-2 flex items-center truncate"
                        >
                          {row.phase.name}
                        </div>
                      </div>
                    );
                  }

                  if (row.kind === 'milestone') {
                    const mOffset = diffDays(rangeStart, row.milestone.dueDate) * pxPerDay;
                    return (
                      <div
                        key={row.key}
                        style={{ height: ROW_HEIGHT }}
                        className="relative border-b border-white/[0.06] flex items-center"
                      >
                        <button
                          type="button"
                          onClick={() => toggleMilestone(row.milestone)}
                          style={{ left: mOffset }}
                          title={`${row.milestone.title} (${row.milestone.dueDate})`}
                          className="absolute -translate-x-1/2 z-20 flex items-center gap-1.5 group"
                        >
                          <span
                            className={`w-3.5 h-3.5 rotate-45 rounded-[3px] border transition ${
                              row.milestone.completed
                                ? 'bg-[#10B981] border-[#6EE7B7]'
                                : 'bg-[#F59E0B] border-[#FDE68A] group-hover:scale-110'
                            }`}
                          />
                          <span className="text-[11px] font-medium text-[#F3F4F6] whitespace-nowrap bg-[#141820] px-1.5 py-0.5 rounded border border-white/[0.1]">
                            {row.milestone.title}
                          </span>
                        </button>
                      </div>
                    );
                  }

                  const t = row.task;
                  const { startDate, dueDate } = getEffectiveTaskDates(t);
                  const leftX = diffDays(rangeStart, startDate) * pxPerDay;
                  const widthPx = Math.max(pxPerDay, (diffDays(startDate, dueDate) + 1) * pxPerDay);
                  const progress = getDefaultProgress(t);
                  const isDraggingThis = dragState?.taskId === t.id && dragState.hasMoved;
                  const hasConflict = (t.dependsOnTaskIds || []).some((pid) => {
                    const pred = tasks.find((pt) => pt.id === pid);
                    return pred ? parseUtcDate(startDate) < parseUtcDate(pred.dueDate) : false;
                  });

                  const barColor =
                    t.status === 'completed'
                      ? 'bg-[#10B981]/85'
                      : hasConflict
                        ? 'bg-[#EF4444]/85'
                        : 'bg-[#3B82F6]/85';

                  return (
                    <div
                      key={`${row.key}-${index}`}
                      style={{ height: ROW_HEIGHT }}
                      onMouseEnter={() => setHoveredTaskId(t.id)}
                      onMouseLeave={() => setHoveredTaskId(null)}
                      className="relative border-b border-white/[0.06] flex items-center"
                    >
                      <div
                        style={{ left: leftX, width: widthPx }}
                        onMouseDown={(e) => startDrag(e, t, 'move')}
                        title={`${t.title} (${startDate} → ${dueDate})`}
                        className={`absolute h-7 rounded-md ${barColor} border border-white/15 text-white flex items-center overflow-hidden cursor-grab active:cursor-grabbing z-20 transition-shadow ${
                          t.isCritical ? 'ring-1 ring-[#FBBF24]' : ''
                        } ${isDraggingThis ? 'shadow-lg opacity-95' : 'hover:brightness-110'}`}
                      >
                        <div
                          style={{ width: `${progress}%` }}
                          className="absolute inset-y-0 left-0 bg-black/25 pointer-events-none"
                        />

                        <div
                          onMouseDown={(e) => startDrag(e, t, 'resize-start')}
                          className="w-2 h-full cursor-ew-resize hover:bg-white/30 z-10 shrink-0"
                        />

                        <span className="relative z-10 px-1.5 text-[11px] font-medium truncate flex-1">
                          {t.title}
                        </span>

                        {widthPx >= 84 && (
                          <span className="relative z-10 pr-1.5 text-[10px] opacity-90 tabular-nums shrink-0">
                            {progress}%
                          </span>
                        )}

                        <div
                          onMouseDown={(e) => startDrag(e, t, 'resize-end')}
                          className="w-2 h-full cursor-ew-resize hover:bg-white/30 z-10 shrink-0"
                        />
                      </div>

                      {isDraggingThis && (
                        <div
                          style={{ left: leftX, top: -6 }}
                          className="absolute z-30 px-2 py-0.5 rounded bg-[#141820] border border-white/[0.14] text-[#F3F4F6] text-[10px] font-mono tabular-nums whitespace-nowrap pointer-events-none"
                        >
                          {startDate} → {dueDate}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Task Schedule & Dependency Inspector Modal */}
      {inspectTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={saveInspectedTask} className="glass-tier-2 max-w-lg w-full rounded-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
              <div>
                <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Edit Task Schedule &amp; Dependencies</h3>
                <p className="text-xs text-[#9CA3AF] mt-0.5">
                  Adjust dates, completion progress, and predecessor task links.
                </p>
              </div>
              <button
                type="button"
                onClick={deleteInspectedTask}
                className="text-[#F87171] hover:bg-[rgba(239,68,68,0.12)] p-1.5 rounded-md"
                title="Delete task"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block mb-1 text-xs">Task Title</label>
              <input
                required
                value={inspectTask.title}
                onChange={(e) => setInspectTask({ ...inspectTask, title: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block mb-1 text-xs">Start Date</label>
                <input
                  type="date"
                  value={inspectTask.startDate}
                  onChange={(e) => setInspectTask({ ...inspectTask, startDate: e.target.value })}
                />
              </div>
              <div>
                <label className="block mb-1 text-xs">Due Date</label>
                <input
                  type="date"
                  value={inspectTask.dueDate}
                  onChange={(e) => setInspectTask({ ...inspectTask, dueDate: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block mb-1 text-xs">Status</label>
                <select
                  value={inspectTask.status}
                  onChange={(e) => {
                    const nextStatus = e.target.value as TaskItem['status'];
                    setInspectTask({
                      ...inspectTask,
                      status: nextStatus,
                      progress: nextStatus === 'completed' ? 100 : inspectTask.progress ?? 40,
                    });
                  }}
                >
                  <option value="pending">Pending</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              <div>
                <label className="block mb-1 text-xs">Priority</label>
                <select
                  value={inspectTask.priority}
                  onChange={(e) => setInspectTask({ ...inspectTask, priority: e.target.value as TaskItem['priority'] })}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div>
                <label className="block mb-1 text-xs">Progress ({getDefaultProgress(inspectTask)}%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={getDefaultProgress(inspectTask)}
                  onChange={(e) => setInspectTask({ ...inspectTask, progress: Number(e.target.value) })}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex-1">
                <label className="block mb-1 text-xs">Assignee</label>
                <select
                  value={inspectTask.employeeId ?? ''}
                  onChange={(e) =>
                    setInspectTask({ ...inspectTask, employeeId: e.target.value ? Number(e.target.value) : null })
                  }
                >
                  <option value="">Unassigned</option>
                  {employees.slice(0, 30).map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#F3F4F6] pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(inspectTask.isCritical)}
                  onChange={(e) => setInspectTask({ ...inspectTask, isCritical: e.target.checked })}
                />
                Critical Path
              </label>
            </div>

            {/* Predecessor Dependencies */}
            <div className="space-y-2 pt-2 border-t border-white/[0.08]">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold">Predecessor Dependencies (must finish before start)</label>
                {Boolean(inspectTask.dependsOnTaskIds?.length) && (
                  <button
                    type="button"
                    onClick={autoAlignTaskToPredecessors}
                    className="text-xs text-[#60A5FA] font-medium hover:underline inline-flex items-center gap-1"
                  >
                    <Calendar className="w-3 h-3" /> Auto-align dates
                  </button>
                )}
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                {tasks
                  .filter((candidate) => candidate.id !== inspectTask.id && candidate.projectId === inspectTask.projectId)
                  .map((candidate) => {
                    const checked = (inspectTask.dependsOnTaskIds || []).includes(candidate.id);
                    const createsOverlap = checked && parseUtcDate(inspectTask.startDate) < parseUtcDate(candidate.dueDate);
                    return (
                      <label
                        key={candidate.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-md border border-white/[0.08] bg-[#141820] text-xs cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const current = inspectTask.dependsOnTaskIds || [];
                              const next = e.target.checked
                                ? [...current, candidate.id]
                                : current.filter((id) => id !== candidate.id);
                              setInspectTask({ ...inspectTask, dependsOnTaskIds: next });
                            }}
                          />
                          <span className="truncate font-medium text-[#F3F4F6]">{candidate.title}</span>
                        </span>
                        <span className={`font-mono text-[11px] shrink-0 ${createsOverlap ? 'text-[#F87171] font-semibold' : 'text-[#9CA3AF]'}`}>
                          ends {candidate.dueDate}
                        </span>
                      </label>
                    );
                  })}
                {tasks.filter((c) => c.id !== inspectTask.id && c.projectId === inspectTask.projectId).length === 0 && (
                  <p className="text-xs text-[#6B7280]">No other tasks in this project to link.</p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <button type="button" onClick={() => setInspectTask(null)} className="app-button-secondary text-xs">
                Cancel
              </button>
              <button type="submit" className="app-button-primary text-xs">
                Save Schedule
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Task Modal */}
      {taskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={createTask} className="glass-tier-2 max-w-md w-full rounded-xl p-6 space-y-3">
            <h3 className="text-[15px] font-semibold text-[#F3F4F6] border-b border-white/[0.08] pb-2.5">Schedule New Task</h3>
            <select
              value={newTask.projectId ?? defaultProjId}
              onChange={(e) => setNewTask({ ...newTask, projectId: Number(e.target.value), dependsOnTaskIds: [] })}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Task Title"
              value={newTask.title || ''}
              onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={newTask.startDate || ''}
                onChange={(e) => setNewTask({ ...newTask, startDate: e.target.value })}
              />
              <input
                type="date"
                value={newTask.dueDate || ''}
                onChange={(e) => setNewTask({ ...newTask, dueDate: e.target.value })}
              />
            </div>
            <select
              value={newTask.employeeId ?? ''}
              onChange={(e) => setNewTask({ ...newTask, employeeId: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">Unassigned</option>
              {employees.slice(0, 30).map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.fullName}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#F3F4F6] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(newTask.isCritical)}
                onChange={(e) => setNewTask({ ...newTask, isCritical: e.target.checked })}
              />
              Mark as Critical Path
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <button type="button" onClick={() => setTaskModalOpen(false)} className="app-button-secondary text-xs">
                Cancel
              </button>
              <button type="submit" className="app-button-primary text-xs">
                Add Task
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Phase Modal */}
      {phaseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={createPhase} className="glass-tier-2 max-w-md w-full rounded-xl p-6 space-y-3">
            <h3 className="text-[15px] font-semibold text-[#F3F4F6] border-b border-white/[0.08] pb-2.5">Add Project Phase</h3>
            <select
              value={newPhase.projectId ?? defaultProjId}
              onChange={(e) => setNewPhase({ ...newPhase, projectId: Number(e.target.value) })}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Phase Name"
              value={newPhase.name || ''}
              onChange={(e) => setNewPhase({ ...newPhase, name: e.target.value })}
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={newPhase.startDate || ''}
                onChange={(e) => setNewPhase({ ...newPhase, startDate: e.target.value })}
              />
              <input
                type="date"
                value={newPhase.endDate || ''}
                onChange={(e) => setNewPhase({ ...newPhase, endDate: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <button type="button" onClick={() => setPhaseModalOpen(false)} className="app-button-secondary text-xs">
                Cancel
              </button>
              <button type="submit" className="app-button-primary text-xs">
                Save Phase
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Milestone Modal */}
      {milestoneModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={createMilestone} className="glass-tier-2 max-w-md w-full rounded-xl p-6 space-y-3">
            <h3 className="text-[15px] font-semibold text-[#F3F4F6] border-b border-white/[0.08] pb-2.5">Add Milestone</h3>
            <select
              value={newMilestone.projectId ?? defaultProjId}
              onChange={(e) => setNewMilestone({ ...newMilestone, projectId: Number(e.target.value) })}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Milestone Title"
              value={newMilestone.title || ''}
              onChange={(e) => setNewMilestone({ ...newMilestone, title: e.target.value })}
            />
            <input
              type="date"
              value={newMilestone.dueDate || ''}
              onChange={(e) => setNewMilestone({ ...newMilestone, dueDate: e.target.value })}
            />
            <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <button type="button" onClick={() => setMilestoneModalOpen(false)} className="app-button-secondary text-xs">
                Cancel
              </button>
              <button type="submit" className="app-button-primary text-xs">
                Save Milestone
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
