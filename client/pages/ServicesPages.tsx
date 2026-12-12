import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, X } from 'lucide-react';
import { api, formatCurrency } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Badge, Button } from '../components/ui/Primitives';
import { ErpListReport, type ErpColumn } from '../components/erp/ErpListReport';
import { ErpObjectPage } from '../components/erp/ErpObjectPage';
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

  const columns: ErpColumn<ServiceItem>[] = [
    { key: 'code', label: 'Code', sortValue: (s) => s.serviceCode, render: (s) => <span className="font-mono text-xs text-[#9CA3AF]">{s.serviceCode}</span> },
    { key: 'name', label: 'Service', sortValue: (s) => s.name, render: (s) => <span className="font-medium text-[#F3F4F6]">{s.name}</span> },
    { key: 'cat', label: 'Category', render: (s) => <Badge tone="neutral">{s.category}</Badge> },
    { key: 'rate', label: 'Hourly Rate', align: 'right', sortValue: (s) => s.ratePerHour, render: (s) => <span className="font-mono">{formatCurrency(s.ratePerHour)}/hr</span> },
    { key: 'flat', label: 'Flat Price', align: 'right', render: (s) => <span className="font-mono text-[#9CA3AF]">{s.flatPrice ? formatCurrency(s.flatPrice) : '—'}</span> },
    { key: 'dur', label: 'Duration', render: (s) => <span className="font-mono text-xs text-[#9CA3AF]">{s.typicalDurationDays}</span> },
    { key: 'sla', label: 'SLA', render: (s) => <span className="text-xs text-[#9CA3AF]">{s.sla}</span> },
  ];

  return (
    <div>
      <ErpListReport
        title="Services Catalog"
        subtitle="Manage billable service offerings, hourly rates, and SLA tiers"
        rows={services}
        rowKey={(s) => s.id}
        columns={columns}
        searchPlaceholder="Search services, code, category..."
        primaryAction={{ label: 'Add Service', onClick: () => setOpen(true) }}
      />

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={save} className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F3F4F6]">New Service</h3>
              <button type="button" onClick={() => setOpen(false)} className="text-[#9CA3AF] hover:text-[#F3F4F6]"><X className="w-4 h-4" /></button>
            </div>
            <input required placeholder="Service Code (e.g. SVC-1021)" value={form.serviceCode || ''} onChange={(e) => setForm({ ...form, serviceCode: e.target.value })} />
            <input required placeholder="Service Name" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input placeholder="Category" value={form.category || ''} onChange={(e) => setForm({ ...form, category: e.target.value })} />
            <input type="number" placeholder="Rate Per Hour" value={form.ratePerHour ?? 100} onChange={(e) => setForm({ ...form, ratePerHour: Number(e.target.value) })} />
            <input placeholder="SLA Terms" value={form.sla || ''} onChange={(e) => setForm({ ...form, sla: e.target.value })} />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Save</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const QuotesPage: React.FC = () => {
  const { showToast } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedQuote, setSelectedQuote] = useState<Quote | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ clientId: 1, title: '', amount: 20000, validUntil: '2027-01-31', notes: '' });

  const load = useCallback(async () => {
    const [q, c] = await Promise.all([api<Quote[]>('/api/quotes'), api<Client[]>('/api/clients')]);
    setQuotes(q);
    setClients(c);
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const convert = async (id: number) => {
    await api(`/api/quotes/${id}/convert`, { method: 'POST' });
    showToast('Quote converted to Sales Order!', 'success');
    await load();
    setSelectedQuote((prev) => (prev && prev.id === id ? { ...prev, status: 'Converted' } : prev));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/quotes', { method: 'POST', body: JSON.stringify({ ...form, status: 'Sent' }) });
    showToast('Quote created', 'success');
    setOpen(false);
    await load();
  };

  if (selectedQuote) {
    const client = clients.find((c) => c.id === selectedQuote.clientId);
    return (
      <ErpObjectPage
        documentId={selectedQuote.quoteNumber}
        title={selectedQuote.title}
        status={selectedQuote.status}
        onBack={() => setSelectedQuote(null)}
        lifecycleStages={['Draft', 'Sent', 'Accepted', 'Converted']}
        currentStage={selectedQuote.status}
        facts={[
          { label: 'Client Account', value: client?.companyName || 'Client' },
          { label: 'Quote Total', value: formatCurrency(selectedQuote.amount) },
          { label: 'Valid Until', value: selectedQuote.validUntil },
          { label: 'Contact', value: client?.contactEmail || '—' },
        ]}
        actions={
          selectedQuote.status !== 'Converted' && (
            <Button variant="primary" size="sm" onClick={() => convert(selectedQuote.id)}>
              Convert to Sales Order <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          )
        }
        tabs={[
          {
            id: 'summary',
            label: 'Proposal Details',
            content: (
              <div className="space-y-3 text-xs text-[#9CA3AF]">
                <div className="font-medium text-[#F3F4F6]">Commercial Terms &amp; Notes</div>
                <p>{selectedQuote.notes || 'Standard ApexTek commercial terms and net-30 payment schedule.'}</p>
              </div>
            ),
          },
        ]}
        chatterEntries={[
          {
            id: 'q-audit',
            type: 'audit',
            author: 'Sales Desk',
            timestamp: selectedQuote.validUntil,
            message: `Quote ${selectedQuote.quoteNumber} is currently in ${selectedQuote.status} stage.`,
          },
        ]}
      />
    );
  }

  const columns: ErpColumn<Quote>[] = [
    { key: 'num', label: 'Quote #', sortValue: (q) => q.quoteNumber, render: (q) => <span className="font-mono text-xs font-semibold text-[#F3F4F6]">{q.quoteNumber}</span> },
    { key: 'title', label: 'Title', sortValue: (q) => q.title, render: (q) => <span className="font-medium text-[#F3F4F6]">{q.title}</span> },
    { key: 'client', label: 'Client', render: (q) => <span>{clients.find((c) => c.id === q.clientId)?.companyName || 'Client'}</span> },
    { key: 'amount', label: 'Amount', align: 'right', sortValue: (q) => q.amount, render: (q) => <span className="font-mono font-medium">{formatCurrency(q.amount)}</span> },
    { key: 'valid', label: 'Valid Until', sortValue: (q) => q.validUntil, render: (q) => <span className="font-mono text-xs text-[#9CA3AF]">{q.validUntil}</span> },
    { key: 'status', label: 'Status', render: (q) => <Badge status={q.status}>{q.status}</Badge> },
    {
      key: 'action',
      label: 'Action',
      align: 'right',
      render: (q) =>
        q.status !== 'Converted' ? (
          <div onClick={(e) => e.stopPropagation()}>
            <Button variant="secondary" size="xs" onClick={() => convert(q.id)}>
              Convert to SO <ArrowRight className="w-3 h-3" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-[#6B7280]">Converted</span>
        ),
    },
  ];

  return (
    <div>
      <ErpListReport
        title="Quotes"
        subtitle="Create client proposals and convert accepted quotes into sales orders"
        rows={quotes}
        rowKey={(q) => q.id}
        columns={columns}
        searchPlaceholder="Search quote #, title, client..."
        savedViews={[
          { id: 'all', label: 'All Quotes', predicate: () => true },
          { id: 'open', label: 'Open', predicate: (q) => q.status !== 'Converted' && q.status !== 'Declined' },
          { id: 'converted', label: 'Converted', predicate: (q) => q.status === 'Converted' },
        ]}
        primaryAction={{ label: 'New Quote', onClick: () => setOpen(true) }}
        onRowClick={(q) => setSelectedQuote(q)}
      />

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={save} className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#F3F4F6]">New Quote</h3>
            <select value={form.clientId} onChange={(e) => setForm({ ...form, clientId: Number(e.target.value) })}>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
            </select>
            <input required placeholder="Quote Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <input type="number" placeholder="Amount" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
            <input type="date" value={form.validUntil} onChange={(e) => setForm({ ...form, validUntil: e.target.value })} />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Create Quote</Button>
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

  const columns: ErpColumn<Contract>[] = [
    { key: 'num', label: 'Contract #', sortValue: (c) => c.contractNumber, render: (c) => <span className="font-mono text-xs font-semibold text-[#F3F4F6]">{c.contractNumber}</span> },
    { key: 'title', label: 'Title', sortValue: (c) => c.title, render: (c) => <span className="font-medium text-[#F3F4F6]">{c.title}</span> },
    { key: 'client', label: 'Client', render: (c) => <span>{clients.find((cl) => cl.id === c.clientId)?.companyName || 'Client'}</span> },
    { key: 'val', label: 'Annual Value', align: 'right', sortValue: (c) => c.value, render: (c) => <span className="font-mono font-medium">{formatCurrency(c.value)}</span> },
    { key: 'period', label: 'Term', render: (c) => <span className="font-mono text-xs text-[#9CA3AF]">{c.startDate} → {c.endDate}</span> },
    { key: 'status', label: 'Status', render: (c) => <Badge status={c.status}>{c.status}</Badge> },
  ];

  return (
    <div>
      <ErpListReport
        title="Contracts"
        subtitle="Monitor active service agreements and renewal schedules"
        rows={contracts}
        rowKey={(c) => c.id}
        columns={columns}
        searchPlaceholder="Filter contracts..."
        savedViews={[
          { id: 'all', label: 'All', predicate: () => true },
          { id: 'expiring', label: 'Expiring Soon', predicate: (c) => c.status === 'Expiring Soon' },
        ]}
        primaryAction={{ label: 'New Contract', onClick: () => setOpen(true) }}
      />

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={save} className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#F3F4F6]">New Contract</h3>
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
              <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Save</Button>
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
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Time Tracking</h1>
        <p className="text-[13px] text-[#9CA3AF] mt-0.5">Log billable and internal project hours.</p>
      </div>

      <form onSubmit={submit} className="glass-tier-1 rounded-[10px] p-4 grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
        <div>
          <label className="block mb-1">Employee</label>
          <select value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: Number(e.target.value) })}>
            {employees.slice(0, 20).map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
          </select>
        </div>
        <div>
          <label className="block mb-1">Project</label>
          <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: Number(e.target.value) })}>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="md:col-span-2">
          <label className="block mb-1">Task Description</label>
          <input required placeholder="What did you work on?" value={form.taskTitle} onChange={(e) => setForm({ ...form, taskTitle: e.target.value })} />
        </div>
        <div>
          <label className="block mb-1">Hours</label>
          <input type="number" step="0.5" min="0.5" value={form.hours} onChange={(e) => setForm({ ...form, hours: Number(e.target.value) })} />
        </div>
        <Button type="submit" variant="primary" size="md">Log Hours</Button>
      </form>

      <div className="glass-tier-1 rounded-[10px] overflow-x-auto">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Employee</th>
              <th>Project</th>
              <th>Task</th>
              <th className="text-right">Hours</th>
              <th>Type</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((t) => (
              <tr key={t.id} className="hover:bg-white/[0.03]">
                <td className="font-mono text-xs text-[#9CA3AF]">{t.date}</td>
                <td className="font-medium text-[#F3F4F6]">{employees.find((e) => e.id === t.employeeId)?.fullName || 'Staff'}</td>
                <td className="text-[#9CA3AF]">{projects.find((p) => p.id === t.projectId)?.name || 'General'}</td>
                <td className="text-[#F3F4F6]">{t.taskTitle}</td>
                <td className="text-right font-mono tabular-nums font-medium">{t.hours}h</td>
                <td><Badge tone={t.billable ? 'info' : 'neutral'}>{t.billable ? 'Billable' : 'Internal'}</Badge></td>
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
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Resource Planning</h1>
        <p className="text-[13px] text-[#9CA3AF] mt-0.5">Allocate engineering and consulting capacity across active projects.</p>
      </div>

      <div className="glass-tier-1 rounded-[10px] overflow-x-auto">
        <table>
          <thead>
            <tr>
              <th>Employee</th>
              <th>Department</th>
              <th>Assigned Projects</th>
              <th className="w-52">Utilization</th>
            </tr>
          </thead>
          <tbody>
            {employees.map((emp) => {
              const assigned = projects.filter((p) => p.assignedEmployeeIds.includes(emp.id));
              const util = Math.min(100, assigned.length * 45 + 30);
              return (
                <tr key={emp.id} className="hover:bg-white/[0.03]">
                  <td className="font-medium text-[#F3F4F6]">{emp.fullName}</td>
                  <td className="text-[#9CA3AF]">{emp.department}</td>
                  <td>
                    <div className="flex flex-wrap gap-1.5">
                      {assigned.length > 0 ? assigned.map((p) => <Badge key={p.id} tone="info">{p.name}</Badge>) : <span className="text-xs text-[#6B7280]">Available</span>}
                    </div>
                  </td>
                  <td>
                    <div className="flex items-center gap-2.5">
                      <div className="flex-1 bg-[#141820] rounded h-1.5 overflow-hidden">
                        <div className={`h-full ${util > 85 ? 'bg-[#FBBF24]' : 'bg-[#34D399]'}`} style={{ width: `${util}%` }} />
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[#F3F4F6]">{util}%</span>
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
