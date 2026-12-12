import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DollarSign, Plus, Trash2 } from 'lucide-react';
import { api, formatCurrency } from '../lib/api';
import { useApp } from '../context/AppContext';
import { GanttTimeline } from '../components/GanttTimeline';
import type { Client, Employee, Project, ProjectMilestone, ProjectPhase, TaskItem } from '../../server/types';

export const ProjectsPage: React.FC = () => {
  const { showToast } = useApp();
  const [tab, setTab] = useState<'overview' | 'timeline' | 'tasks' | 'team'>('overview');
  const [projects, setProjects] = useState<Project[]>([]);
  const [phases, setPhases] = useState<ProjectPhase[]>([]);
  const [milestones, setMilestones] = useState<ProjectMilestone[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedId, setSelectedId] = useState<number | 'all'>(1);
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

  const deleteProject = async (id: number) => {
    await api(`/api/projects/${id}`, { method: 'DELETE' });
    showToast('Project deleted', 'success');
    await load();
  };

  const selectedProject = (selectedId === 'all' ? projects[0] : projects.find((p) => p.id === selectedId)) || projects[0];
  const projectTasks = tasks.filter((t) => selectedId === 'all' || t.projectId === selectedProject?.id);

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Projects</h1>
          <p className="app-page-subtitle">Track delivery, Gantt timelines, tasks, and team assignments.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl overflow-hidden border border-app-border">
            {(['overview', 'timeline', 'tasks', 'team'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3 py-2 text-xs font-medium capitalize ${tab === t ? 'bg-app-primary text-white' : 'bg-app-surface text-app-foreground-muted'}`}
              >
                {t}
              </button>
            ))}
          </div>
          <Link to="/project-profitability" className="app-button-secondary text-sm">
            <DollarSign className="w-4 h-4" /> Profitability
          </Link>
          <button
            type="button"
            onClick={() => {
              setForm({ name: '', description: '', clientId: clients[0]?.id ?? null, status: 'Planning', startDate: '2026-12-15', endDate: '2027-02-28', budget: 50000 });
              setModalOpen(true);
            }}
            className="app-button-primary text-sm"
          >
            <Plus className="w-4 h-4" /> New Project
          </button>
        </div>
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {projects.map((p) => (
            <div
              key={p.id}
              onClick={() => {
                setSelectedId(p.id);
                setTab('timeline');
              }}
              className="app-card p-6 cursor-pointer hover:shadow-card-hover transition-shadow flex flex-col"
            >
              <div className="flex justify-between items-start gap-2 mb-3">
                <h3 className="text-lg font-semibold">{p.name}</h3>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteProject(p.id);
                  }}
                  className="text-app-foreground-muted hover:text-red-500 p-1"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-app-foreground-muted flex-1 mb-4">{p.description}</p>
              <div className="flex justify-between text-xs text-app-foreground-muted mb-3">
                <span>Status: <strong className="text-app-primary">{p.status}</strong></span>
                <span>{p.startDate} &rarr; {p.endDate}</span>
              </div>
              <div className="flex justify-between items-center pt-3 border-t border-app-border">
                <div className="flex -space-x-2">
                  {p.assignedEmployeeIds.slice(0, 4).map((eid) => {
                    const emp = employees.find((e) => e.id === eid);
                    const initials = emp ? `${emp.firstName[0] || ''}${emp.lastName[0] || ''}` : 'TM';
                    return (
                      <div key={eid} title={emp?.fullName} className="h-7 w-7 rounded-full bg-indigo-500/20 border border-white/40 flex items-center justify-center text-[10px] font-bold">
                        {initials}
                      </div>
                    );
                  })}
                </div>
                <span className="text-xs font-semibold">{formatCurrency(p.budget)}</span>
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
        <div className="app-card overflow-x-auto">
          <table className="app-table">
            <thead className="app-table-head">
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
                <tr key={t.id} className="app-table-row">
                  <td className="font-medium">{t.title}</td>
                  <td>{employees.find((e) => e.id === t.employeeId)?.fullName || 'Unassigned'}</td>
                  <td>{t.dueDate}</td>
                  <td><span className="app-badge capitalize">{t.priority}</span></td>
                  <td><span className="app-badge capitalize">{t.status.replace('_', ' ')}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'team' && selectedProject && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {selectedProject.assignedEmployeeIds.map((eid) => {
            const emp = employees.find((e) => e.id === eid);
            if (!emp) return null;
            return (
              <div key={eid} className="app-card p-5">
                <h4 className="font-semibold">{emp.fullName}</h4>
                <p className="text-xs text-app-foreground-muted">{emp.position} &bull; {emp.department}</p>
                <p className="text-xs text-app-foreground-muted mt-2">{emp.email}</p>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={saveProject} className="app-card max-w-md w-full p-6 space-y-3">
            <h3 className="app-section-title">New Project</h3>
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
              <button type="button" onClick={() => setModalOpen(false)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Save Project</button>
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

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Project Profitability</h1>
          <p className="app-page-subtitle">Real-time margin analysis comparing budget vs. incurred cost.</p>
        </div>
      </div>

      <div className="app-card overflow-x-auto">
        <table className="app-table">
          <thead className="app-table-head">
            <tr>
              <th>Project</th>
              <th>Status</th>
              <th>Budget</th>
              <th>Spent</th>
              <th>Remaining</th>
              <th>Margin</th>
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => {
              const margin = p.budget > 0 ? ((p.budget - p.spent) / p.budget) * 100 : 0;
              return (
                <tr key={p.id} className="app-table-row">
                  <td className="font-semibold">{p.name}</td>
                  <td><span className="app-badge">{p.status}</span></td>
                  <td>{formatCurrency(p.budget)}</td>
                  <td>{formatCurrency(p.spent)}</td>
                  <td className="font-semibold text-app-success">{formatCurrency(p.budget - p.spent)}</td>
                  <td className="font-bold">{margin.toFixed(1)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const TasksPage: React.FC = () => {
  const { showToast } = useApp();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Partial<TaskItem>>({ priority: 'medium', status: 'pending', dueDate: '2026-12-20' });

  const load = useCallback(async () => {
    const [t, e] = await Promise.all([api<TaskItem[]>('/api/tasks'), api<Employee[]>('/api/employees')]);
    setTasks(t);
    setEmployees(e);
  }, []);
  useEffect(() => { load(); }, [load]);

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

  const deleteTask = async (id: number) => {
    await api(`/api/tasks/${id}`, { method: 'DELETE' });
    showToast('Task deleted', 'success');
    await load();
  };

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h3 className="app-page-title">Task Management</h3>
          <p className="app-page-subtitle">Stay on top of assignments and priorities.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm({ title: '', description: '', employeeId: employees[0]?.id ?? null, priority: 'medium', status: 'pending', dueDate: '2026-12-20' });
            setOpen(true);
          }}
          className="app-button-primary text-sm"
        >
          <Plus className="w-4 h-4" /> New Task
        </button>
      </div>

      <div className="app-card overflow-x-auto">
        <table className="app-table">
          <thead className="app-table-head">
            <tr>
              <th>Title</th>
              <th>Assignee</th>
              <th>Due Date</th>
              <th>Priority</th>
              <th>Status</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => (
              <tr key={t.id} className="app-table-row">
                <td>
                  <div className="flex items-center gap-3">
                    <input type="checkbox" checked={t.status === 'completed'} onChange={() => toggleStatus(t)} className="h-4 w-4 cursor-pointer" />
                    <span className={`font-medium ${t.status === 'completed' ? 'line-through text-app-foreground-muted' : ''}`}>{t.title}</span>
                  </div>
                </td>
                <td>{employees.find((e) => e.id === t.employeeId)?.fullName || 'Unassigned'}</td>
                <td>{t.dueDate}</td>
                <td><span className="app-badge capitalize">{t.priority}</span></td>
                <td><span className="app-badge capitalize">{t.status.replace('_', ' ')}</span></td>
                <td className="text-right space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      setForm(t);
                      setOpen(true);
                    }}
                    className="text-xs text-app-primary hover:underline"
                  >
                    Edit
                  </button>
                  <button type="button" onClick={() => deleteTask(t.id)} className="text-xs text-red-500">
                    <Trash2 className="w-3.5 h-3.5 inline" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={saveTask} className="app-card max-w-md w-full p-6 space-y-3">
            <h3 className="app-section-title">{form.id ? 'Edit Task' : 'New Task'}</h3>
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
              <button type="button" onClick={() => setOpen(false)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Save Task</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
