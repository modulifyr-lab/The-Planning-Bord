import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DollarSign, Plus, Trash2, X } from 'lucide-react';
import { api, formatCurrency } from '../lib/api';
import { getInitials } from '../lib/utils';
import { useApp } from '../context/AppContext';
import { Badge, Button, Tabs } from '../components/ui/Primitives';
import { ConfirmDialog, PermissionGate, RestrictedNotice } from '../components/ui/StateComponents';
import { ErpListReport, type ErpColumn } from '../components/erp/ErpListReport';
import { GanttTimeline } from '../components/GanttTimeline';
import type { Client, Employee, Project, ProjectMilestone, ProjectPhase, TaskItem } from '../../server/types';

export const ProjectsPage: React.FC = () => {
  const { showToast } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<'overview' | 'timeline' | 'tasks' | 'team'>('overview');
  const [projects, setProjects] = useState<Project[]>([]);
  const [phases, setPhases] = useState<ProjectPhase[]>([]);
  const [milestones, setMilestones] = useState<ProjectMilestone[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedId, setSelectedId] = useState<number | 'all'>(1);
  const [pendingDeleteProject, setPendingDeleteProject] = useState<Project | null>(null);
  const [deletingProject, setDeletingProject] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<Partial<Project>>({ status: 'Planning', startDate: '2026-12-15', endDate: '2027-02-28', budget: 50000 });

  const load = useCallback(async () => {
    const [pr, tk, emp, cl] = await Promise.all([
      api<{ projects: Project[]; phases: ProjectPhase[]; milestones: ProjectMilestone[] }>('/api/projects'),
      api<TaskItem[]>('/api/tasks'),
      api<Employee[]>('/api/employees'),
      api<Client[]>('/api/clients'),
    ]);
    setProjects(pr.projects);
    setPhases(pr.phases);
    setMilestones(pr.milestones);
    setTasks(tk);
    setEmployees(emp);
    setClients(cl);
    if (pr.projects.length > 0 && selectedId !== 'all' && !pr.projects.some((p) => p.id === selectedId)) {
      setSelectedId(pr.projects[0].id);
    }
  }, [selectedId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setForm({ name: '', description: '', clientId: clients[0]?.id ?? null, status: 'Planning', startDate: '2026-12-15', endDate: '2027-02-28', budget: 50000 });
      setModalOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, clients]);

  const saveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.id) {
      await api(`/api/projects/${form.id}`, { method: 'PUT', body: JSON.stringify(form) });
      showToast('Project updated', 'success');
    } else {
      await api('/api/projects', { method: 'POST', body: JSON.stringify({ ...form, spent: 0, assignedEmployeeIds: [1, 10] }) });
      showToast('Project created', 'success');
    }
    setModalOpen(false);
    await load();
  };

  const confirmDeleteProject = async () => {
    if (!pendingDeleteProject) return;
    const snapshot = { ...pendingDeleteProject };
    setDeletingProject(true);
    try {
      await api(`/api/projects/${snapshot.id}`, { method: 'DELETE' });
      setPendingDeleteProject(null);
      await load();
      showToast(`Deleted project "${snapshot.name}"`, 'info', {
        actionLabel: 'Undo',
        onAction: async () => {
          await api('/api/projects', { method: 'POST', body: JSON.stringify(snapshot) });
          showToast(`Restored project "${snapshot.name}"`, 'success');
          await load();
        },
      });
    } finally {
      setDeletingProject(false);
    }
  };

  const selectedProject = (selectedId === 'all' ? projects[0] : projects.find((p) => p.id === selectedId)) || projects[0];
  const projectTasks = tasks.filter((t) => selectedId === 'all' || t.projectId === selectedProject?.id);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Projects &amp; Scheduling</h1>
          <p className="text-[13px] text-[#9CA3AF] mt-0.5">Track delivery, interactive Gantt timelines, tasks, and staffing.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs
            value={tab}
            onChange={(v) => setTab(v as 'overview' | 'timeline' | 'tasks' | 'team')}
            items={[
              { id: 'overview', label: 'Overview', count: projects.length },
              { id: 'timeline', label: 'Gantt Timeline' },
              { id: 'tasks', label: 'Tasks', count: projectTasks.length },
              { id: 'team', label: 'Team' },
            ]}
          />
          <PermissionGate permission="viewMargins">
            <Link to="/project-profitability" className="app-button-secondary">
              <DollarSign className="w-3.5 h-3.5" /> Profitability
            </Link>
          </PermissionGate>
          <Button
            variant="primary"
            onClick={() => {
              setForm({ name: '', description: '', clientId: clients[0]?.id ?? null, status: 'Planning', startDate: '2026-12-15', endDate: '2027-02-28', budget: 50000 });
              setModalOpen(true);
            }}
          >
            <Plus className="w-4 h-4" /> New Project
          </Button>
        </div>
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {projects.map((p) => (
            <div
              key={p.id}
              onClick={() => {
                setSelectedId(p.id);
                setTab('timeline');
              }}
              className="glass-tier-1 rounded-[10px] p-4 cursor-pointer hover:border-white/[0.15] transition-colors flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex justify-between items-start gap-2 mb-1.5">
                  <h3 className="text-sm font-semibold text-[#F3F4F6]">{p.name}</h3>
                  <div className="flex items-center gap-1.5">
                    <Badge status={p.status}>{p.status}</Badge>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPendingDeleteProject(p);
                      }}
                      className="text-[#6B7280] hover:text-[#F87171] p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-[#9CA3AF] line-clamp-2">{p.description}</p>
              </div>

              <div className="flex justify-between items-center pt-2.5 border-t border-white/[0.06]">
                <div className="flex -space-x-1.5">
                  {p.assignedEmployeeIds.slice(0, 4).map((eid) => {
                    const emp = employees.find((e) => e.id === eid);
                    return (
                      <div
                        key={eid}
                        title={emp?.fullName}
                        className="h-6 w-6 rounded-full bg-[#1A1F29] border border-white/[0.15] flex items-center justify-center text-[10px] font-semibold text-[#F3F4F6]"
                      >
                        {getInitials(emp?.fullName)}
                      </div>
                    );
                  })}
                </div>
                <div className="text-right">
                  <PermissionGate permission="viewMargins">
                    <div className="text-xs font-mono font-semibold tabular-nums text-[#F3F4F6]">{formatCurrency(p.budget)}</div>
                  </PermissionGate>
                  <div className="text-[10px] font-mono text-[#6B7280]">{p.startDate} → {p.endDate}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'timeline' && (
        <GanttTimeline
          projects={projects}
          selectedProjectId={selectedId}
          onSelectProjectId={setSelectedId}
          phases={phases}
          milestones={milestones}
          tasks={tasks}
          employees={employees}
          onReload={load}
          showToast={showToast}
        />
      )}

      {tab === 'tasks' && (
        <div className="glass-tier-1 rounded-[10px] overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th>Task</th>
                <th>Assignee</th>
                <th>Due Date</th>
                <th>Priority</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {projectTasks.map((t) => (
                <tr key={t.id} className="hover:bg-white/[0.03]">
                  <td className="font-medium text-[#F3F4F6]">{t.title}</td>
                  <td className="text-[#9CA3AF]">{employees.find((e) => e.id === t.employeeId)?.fullName || 'Unassigned'}</td>
                  <td className="font-mono text-xs text-[#9CA3AF]">{t.dueDate}</td>
                  <td><Badge status={t.priority}>{t.priority}</Badge></td>
                  <td><Badge status={t.status}>{t.status.replace('_', ' ')}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'team' && selectedProject && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {selectedProject.assignedEmployeeIds.map((eid) => {
            const emp = employees.find((e) => e.id === eid);
            if (!emp) return null;
            return (
              <div key={eid} className="glass-tier-1 rounded-[10px] p-4">
                <h4 className="text-sm font-semibold text-[#F3F4F6]">{emp.fullName}</h4>
                <p className="text-xs text-[#9CA3AF]">{emp.position} · {emp.department}</p>
                <p className="text-xs text-[#6B7280] mt-1.5">{emp.email}</p>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteProject)}
        title={`Delete project "${pendingDeleteProject?.name}"?`}
        description="Deleting this project removes it from active schedules. You can undo immediately via the notification toast."
        confirmLabel="Delete Project"
        variant="danger"
        loading={deletingProject}
        onConfirm={confirmDeleteProject}
        onCancel={() => setPendingDeleteProject(null)}
      />

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={saveProject} className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F3F4F6]">New Project</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-[#9CA3AF] hover:text-[#F3F4F6]"><X className="w-4 h-4" /></button>
            </div>
            <input required placeholder="Project Name" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <textarea rows={2} placeholder="Description" value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <select value={form.clientId ?? ''} onChange={(e) => setForm({ ...form, clientId: Number(e.target.value) })}>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
            </select>
            <input type="number" placeholder="Budget" value={form.budget ?? 50000} onChange={(e) => setForm({ ...form, budget: Number(e.target.value) })} />
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={form.startDate || ''} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
              <input type="date" value={form.endDate || ''} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Save Project</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const ProjectProfitabilityPage: React.FC = () => {
  const [projects, setProjects] = useState<Project[]>([]);

  useEffect(() => {
    api<{ projects: Project[] }>('/api/projects').then((r) => setProjects(r.projects));
  }, []);

  const columns: ErpColumn<Project>[] = [
    { key: 'name', label: 'Project', sortValue: (p) => p.name, render: (p) => <span className="font-semibold text-[#F3F4F6]">{p.name}</span> },
    { key: 'status', label: 'Status', render: (p) => <Badge status={p.status}>{p.status}</Badge> },
    { key: 'budget', label: 'Budget', align: 'right', sortValue: (p) => p.budget, render: (p) => <span className="font-mono">{formatCurrency(p.budget)}</span> },
    { key: 'spent', label: 'Spent', align: 'right', sortValue: (p) => p.spent, render: (p) => <span className="font-mono text-[#9CA3AF]">{formatCurrency(p.spent)}</span> },
    { key: 'rem', label: 'Remaining', align: 'right', render: (p) => <span className="font-mono text-[#F3F4F6]">{formatCurrency(p.budget - p.spent)}</span> },
    {
      key: 'margin',
      label: 'Margin',
      align: 'right',
      render: (p) => {
        const margin = p.budget > 0 ? ((p.budget - p.spent) / p.budget) * 100 : 0;
        return <Badge tone={margin >= 25 ? 'success' : margin >= 10 ? 'warning' : 'danger'}>{margin.toFixed(1)}%</Badge>;
      },
    },
  ];

  return (
    <PermissionGate
      permission="viewMargins"
      fallback={
        <RestrictedNotice
          title="Financial Margins Restricted"
          description="Project budgets, cost burn, and gross margin analysis require financial margin access."
        />
      }
    >
      <ErpListReport
        title="Project Profitability"
        subtitle="Real-time margin analysis comparing budget vs. incurred cost"
        rows={projects}
        rowKey={(p) => p.id}
        columns={columns}
      />
    </PermissionGate>
  );
};

export const TasksPage: React.FC = () => {
  const { showToast } = useApp();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingDeleteTask, setPendingDeleteTask] = useState<TaskItem | null>(null);
  const [deletingTask, setDeletingTask] = useState(false);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Partial<TaskItem>>({ priority: 'medium', status: 'pending', dueDate: '2026-12-20' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [t, e] = await Promise.all([api<TaskItem[]>('/api/tasks'), api<Employee[]>('/api/employees')]);
      setTasks(t);
      setEmployees(e);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const toggleStatus = async (t: TaskItem) => {
    const next = t.status === 'completed' ? 'pending' : 'completed';
    await api(`/api/tasks/${t.id}`, { method: 'PUT', body: JSON.stringify({ status: next }) });
    showToast(`Task marked ${next}`, 'success');
    await load();
  };

  const saveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.id) {
      await api(`/api/tasks/${form.id}`, { method: 'PUT', body: JSON.stringify(form) });
    } else {
      await api('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({ ...form, startDate: new Date().toISOString().slice(0, 10) }),
      });
    }
    showToast('Task saved', 'success');
    setOpen(false);
    await load();
  };

  const confirmDeleteTask = async () => {
    if (!pendingDeleteTask) return;
    const snapshot = { ...pendingDeleteTask };
    setDeletingTask(true);
    try {
      await api(`/api/tasks/${snapshot.id}`, { method: 'DELETE' });
      setPendingDeleteTask(null);
      await load();
      showToast(`Deleted task "${snapshot.title}"`, 'info', {
        actionLabel: 'Undo',
        onAction: async () => {
          await api('/api/tasks', { method: 'POST', body: JSON.stringify(snapshot) });
          showToast(`Restored "${snapshot.title}"`, 'success');
          await load();
        },
      });
    } finally {
      setDeletingTask(false);
    }
  };

  const columns: ErpColumn<TaskItem>[] = [
    {
      key: 'title',
      label: 'Task',
      sortValue: (t) => t.title,
      render: (t) => (
        <div className="flex items-center gap-2.5" onClick={(e) => e.stopPropagation()}>
          <input type="checkbox" checked={t.status === 'completed'} onChange={() => toggleStatus(t)} />
          <span className={`font-medium ${t.status === 'completed' ? 'line-through text-[#6B7280]' : 'text-[#F3F4F6]'}`}>{t.title}</span>
        </div>
      ),
    },
    { key: 'assignee', label: 'Assignee', render: (t) => <span className="text-[#9CA3AF]">{employees.find((e) => e.id === t.employeeId)?.fullName || 'Unassigned'}</span> },
    { key: 'due', label: 'Due Date', sortValue: (t) => t.dueDate, render: (t) => <span className="font-mono text-xs text-[#9CA3AF]">{t.dueDate}</span> },
    { key: 'priority', label: 'Priority', render: (t) => <Badge status={t.priority}>{t.priority}</Badge> },
    { key: 'status', label: 'Status', render: (t) => <Badge status={t.status}>{t.status.replace('_', ' ')}</Badge> },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (t) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setForm(t);
              setOpen(true);
            }}
          >
            Edit
          </Button>
          <Button variant="ghost" size="xs" onClick={() => setPendingDeleteTask(t)} className="text-[#F87171]">
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <ErpListReport
        title="Task Management"
        subtitle="Stay on top of assignments, deadlines, and team priorities"
        rows={tasks}
        loading={loading}
        rowKey={(t) => t.id}
        columns={columns}
        searchPlaceholder="Search tasks..."
        savedViews={[
          { id: 'all', label: 'All Tasks', predicate: () => true },
          { id: 'open', label: 'Open', predicate: (t) => t.status !== 'completed' },
          { id: 'completed', label: 'Completed', predicate: (t) => t.status === 'completed' },
        ]}
        primaryAction={{
          label: 'New Task',
          onClick: () => {
            setForm({ title: '', description: '', employeeId: employees[0]?.id ?? null, priority: 'medium', status: 'pending', dueDate: '2026-12-20' });
            setOpen(true);
          },
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteTask)}
        title={`Delete task "${pendingDeleteTask?.title}"?`}
        description="This removes the task from project schedules. You can undo immediately via the notification toast."
        confirmLabel="Delete Task"
        variant="danger"
        loading={deletingTask}
        onConfirm={confirmDeleteTask}
        onCancel={() => setPendingDeleteTask(null)}
      />

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={saveTask} className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#F3F4F6]">{form.id ? 'Edit Task' : 'New Task'}</h3>
            <input required placeholder="Task Title" value={form.title || ''} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <textarea rows={2} placeholder="Description" value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <select value={form.employeeId ?? ''} onChange={(e) => setForm({ ...form, employeeId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Unassigned</option>
              {employees.slice(0, 25).map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select value={form.priority || 'medium'} onChange={(e) => setForm({ ...form, priority: e.target.value as TaskItem['priority'] })}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
              <select value={form.status || 'pending'} onChange={(e) => setForm({ ...form, status: e.target.value as TaskItem['status'] })}>
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <input type="date" value={form.dueDate || ''} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Save Task</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
