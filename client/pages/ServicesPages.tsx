import React, { useCallback, useEffect, useState } from 'react';
import { Plus, ArrowRight } from 'lucide-react';
import { api, formatCurrency } from '../lib/api';
import { useApp } from '../context/AppContext';
import type { Client, Contract, Employee, Project, Quote, ServiceItem, TimeEntry } from '../../server/types';

export const ServicesPage: React.FC = () => {
  const { showToast } = useApp();
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Partial<ServiceItem>>({ category: 'Consulting', ratePerHour: 120, typicalDurationDays: '5-10', sla: 'Standard SLA' });

  const load = useCallback(async () => setServices(await api<ServiceItem[]>('/api/services')), []);
  useEffect(() => { load(); }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/services', { method: 'POST', body: JSON.stringify(form) });
    showToast('Service created', 'success');
    setOpen(false);
    await load();
  };

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Services Catalog</h1>
          <p className="app-page-subtitle">Manage billable service offerings, hourly rates, and SLAs.</p>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="app-button-primary text-sm">
          <Plus className="w-4 h-4" /> Add Service
        </button>
      </div>

      <div className="app-card overflow-x-auto">
        <table className="app-table">
          <thead className="app-table-head">
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th>Category</th>
              <th>Hourly Rate</th>
              <th>Flat Price</th>
              <th>Duration</th>
              <th>SLA</th>
            </tr>
          </thead>
          <tbody>
            {services.map((s) => (
              <tr key={s.id} className="app-table-row">
                <td className="font-mono text-xs">{s.serviceCode}</td>
                <td className="font-medium">{s.name}</td>
                <td><span className="app-badge">{s.category}</span></td>
                <td>{formatCurrency(s.ratePerHour)}/hr</td>
                <td>{s.flatPrice ? formatCurrency(s.flatPrice) : '-'}</td>
                <td>{s.typicalDurationDays}</td>
                <td className="text-xs text-app-foreground-muted">{s.sla}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={save} className="app-card max-w-md w-full p-6 space-y-3">
            <h3 className="app-section-title">New Service</h3>
            <input required placeholder="Service Code (e.g. SVC-1021)" value={form.serviceCode || ''} onChange={(e) => setForm({ ...form, serviceCode: e.target.value })} />
            <input required placeholder="Service Name" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input placeholder="Category" value={form.category || ''} onChange={(e) => setForm({ ...form, category: e.target.value })} />
            <input type="number" placeholder="Rate Per Hour" value={form.ratePerHour ?? 100} onChange={(e) => setForm({ ...form, ratePerHour: Number(e.target.value) })} />
            <input placeholder="SLA Terms" value={form.sla || ''} onChange={(e) => setForm({ ...form, sla: e.target.value })} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpen(false)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const QuotesPage: React.FC = () => {
  const { showToast } = useApp();
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ clientId: 1, title: '', amount: 20000, validUntil: '2027-01-31', notes: '' });

  const load = useCallback(async () => {
    const [q, c] = await Promise.all([api<Quote[]>('/api/quotes'), api<Client[]>('/api/clients')]);
    setQuotes(q);
    setClients(c);
  }, []);
  useEffect(() => { load(); }, [load]);

  const convert = async (id: number) => {
    await api(`/api/quotes/${id}/convert`, { method: 'POST' });
    showToast('Quote converted to Sales Order!', 'success');
    await load();
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/quotes', { method: 'POST', body: JSON.stringify({ ...form, status: 'Sent' }) });
    showToast('Quote created', 'success');
    setOpen(false);
    await load();
  };

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Quotes</h1>
          <p className="app-page-subtitle">Create client proposals and convert to sales orders in one click.</p>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="app-button-primary text-sm">
          <Plus className="w-4 h-4" /> New Quote
        </button>
      </div>

      <div className="app-card overflow-x-auto">
        <table className="app-table">
          <thead className="app-table-head">
            <tr>
              <th>Quote #</th>
              <th>Title</th>
              <th>Client</th>
              <th>Amount</th>
              <th>Valid Until</th>
              <th>Status</th>
              <th className="text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {quotes.map((q) => (
              <tr key={q.id} className="app-table-row">
                <td className="font-mono text-xs font-semibold">{q.quoteNumber}</td>
                <td className="font-medium">{q.title}</td>
                <td>{clients.find((c) => c.id === q.clientId)?.companyName || 'Client'}</td>
                <td className="font-semibold">{formatCurrency(q.amount)}</td>
                <td>{q.validUntil}</td>
                <td><span className="app-badge">{q.status}</span></td>
                <td className="text-right">
                  {q.status !== 'Converted' && (
                    <button type="button" onClick={() => convert(q.id)} className="app-button-secondary py-1 px-3 text-xs">
                      Convert to SO <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={save} className="app-card max-w-md w-full p-6 space-y-3">
            <h3 className="app-section-title">New Quote</h3>
            <select value={form.clientId} onChange={(e) => setForm({ ...form, clientId: Number(e.target.value) })}>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
            </select>
            <input required placeholder="Quote Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <input type="number" placeholder="Amount" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
            <input type="date" value={form.validUntil} onChange={(e) => setForm({ ...form, validUntil: e.target.value })} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpen(false)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Create Quote</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const ContractsPage: React.FC = () => {
  const { showToast } = useApp();
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ clientId: 1, title: '', value: 50000, startDate: '2026-12-01', endDate: '2027-12-01' });

  const load = useCallback(async () => {
    const [ct, cl] = await Promise.all([api<Contract[]>('/api/contracts'), api<Client[]>('/api/clients')]);
    setContracts(ct);
    setClients(cl);
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/contracts', { method: 'POST', body: JSON.stringify({ ...form, status: 'Active' }) });
    showToast('Contract created', 'success');
    setOpen(false);
    await load();
  };

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Contracts</h1>
          <p className="app-page-subtitle">Monitor active service agreements and upcoming renewals.</p>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="app-button-primary text-sm">
          <Plus className="w-4 h-4" /> New Contract
        </button>
      </div>

      <div className="app-card overflow-x-auto">
        <table className="app-table">
          <thead className="app-table-head">
            <tr>
              <th>Contract #</th>
              <th>Title</th>
              <th>Client</th>
              <th>Value</th>
              <th>Period</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {contracts.map((c) => (
              <tr key={c.id} className="app-table-row">
                <td className="font-mono text-xs font-semibold">{c.contractNumber}</td>
                <td className="font-medium">{c.title}</td>
                <td>{clients.find((cl) => cl.id === c.clientId)?.companyName || 'Client'}</td>
                <td className="font-semibold text-app-success">{formatCurrency(c.value)}</td>
                <td className="text-xs text-app-foreground-muted">{c.startDate} &rarr; {c.endDate}</td>
                <td>
                  <span className={`app-badge ${c.status === 'Expiring Soon' ? '!text-amber-600' : ''}`}>{c.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={save} className="app-card max-w-md w-full p-6 space-y-3">
            <h3 className="app-section-title">New Contract</h3>
            <select value={form.clientId} onChange={(e) => setForm({ ...form, clientId: Number(e.target.value) })}>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
            </select>
            <input required placeholder="Contract Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <input type="number" placeholder="Annual Value" value={form.value} onChange={(e) => setForm({ ...form, value: Number(e.target.value) })} />
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
              <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpen(false)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const TimeTrackingPage: React.FC = () => {
  const { showToast } = useApp();
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [form, setForm] = useState({ employeeId: 10, projectId: 1, taskTitle: '', hours: 4, billable: true, notes: '' });

  const load = useCallback(async () => {
    const [te, emp, pr] = await Promise.all([
      api<TimeEntry[]>('/api/time-entries'),
      api<Employee[]>('/api/employees'),
      api<{ projects: Project[] }>('/api/projects'),
    ]);
    setEntries(te);
    setEmployees(emp);
    setProjects(pr.projects);
  }, []);
  useEffect(() => { load(); }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/time-entries', {
      method: 'POST',
      body: JSON.stringify({ ...form, date: new Date().toISOString().slice(0, 10) }),
    });
    showToast('Time entry logged', 'success');
    setForm({ ...form, taskTitle: '', notes: '' });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Time Tracking</h1>
          <p className="app-page-subtitle">Log billable and internal project hours.</p>
        </div>
      </div>

      <form onSubmit={submit} className="app-card p-6 grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
        <div>
          <label className="block mb-1 text-xs">Employee</label>
          <select value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: Number(e.target.value) })}>
            {employees.slice(0, 20).map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
          </select>
        </div>
        <div>
          <label className="block mb-1 text-xs">Project</label>
          <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: Number(e.target.value) })}>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="md:col-span-2">
          <label className="block mb-1 text-xs">Task Description</label>
          <input required placeholder="What did you work on?" value={form.taskTitle} onChange={(e) => setForm({ ...form, taskTitle: e.target.value })} />
        </div>
        <div>
          <label className="block mb-1 text-xs">Hours</label>
          <input type="number" step="0.5" min="0.5" value={form.hours} onChange={(e) => setForm({ ...form, hours: Number(e.target.value) })} />
        </div>
        <button type="submit" className="app-button-primary text-sm">Log Hours</button>
      </form>

      <div className="app-card overflow-x-auto">
        <table className="app-table">
          <thead className="app-table-head">
            <tr>
              <th>Date</th>
              <th>Employee</th>
              <th>Project</th>
              <th>Task</th>
              <th>Hours</th>
              <th>Billable</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((t) => (
              <tr key={t.id} className="app-table-row">
                <td>{t.date}</td>
                <td className="font-medium">{employees.find((e) => e.id === t.employeeId)?.fullName || 'Staff'}</td>
                <td>{projects.find((p) => p.id === t.projectId)?.name || 'General'}</td>
                <td>{t.taskTitle}</td>
                <td className="font-semibold">{t.hours}h</td>
                <td><span className="app-badge">{t.billable ? 'Billable' : 'Internal'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const ResourcePlanningPage: React.FC = () => {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);

  useEffect(() => {
    Promise.all([api<Employee[]>('/api/employees'), api<{ projects: Project[] }>('/api/projects')]).then(([e, p]) => {
      setEmployees(e.slice(0, 14));
      setProjects(p.projects);
    });
  }, []);

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Resource Planning</h1>
          <p className="app-page-subtitle">Allocate engineering and consulting capacity across active projects.</p>
        </div>
      </div>

      <div className="app-card overflow-x-auto">
        <table className="app-table">
          <thead className="app-table-head">
            <tr>
              <th>Employee</th>
              <th>Department</th>
              <th>Assigned Projects</th>
              <th>Utilization</th>
            </tr>
          </thead>
          <tbody>
            {employees.map((emp) => {
              const assigned = projects.filter((p) => p.assignedEmployeeIds.includes(emp.id));
              const util = Math.min(100, assigned.length * 45 + 30);
              return (
                <tr key={emp.id} className="app-table-row">
                  <td className="font-medium">{emp.fullName}</td>
                  <td>{emp.department}</td>
                  <td>
                    <div className="flex flex-wrap gap-1.5">
                      {assigned.length > 0 ? assigned.map((p) => <span key={p.id} className="app-badge">{p.name}</span>) : <span className="text-xs text-app-foreground-muted">Available</span>}
                    </div>
                  </td>
                  <td className="w-48">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 bg-app-surface-muted rounded-full h-2">
                        <div className={`h-2 rounded-full ${util > 85 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${util}%` }} />
                      </div>
                      <span className="text-xs font-semibold">{util}%</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
