import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Play, Plus } from 'lucide-react';
import { api, downloadCsv, downloadPdf, formatCurrency } from '../lib/api';
import { useApp } from '../context/AppContext';
import type {
  ApprovalItem,
  AssetItem,
  AuditLogItem,
  Client,
  ComplaintItem,
  Contract,
  IntegrationItem,
  MessageItem,
  NotificationItem,
  ProjectMilestone,
  ScheduledTaskItem,
  SlaRecord,
  TaskItem,
  WorkflowItem,
} from '../../server/types';

export const AssetsPage: React.FC = () => {
  const { showToast } = useApp();
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Partial<AssetItem>>({ category: 'IT Infrastructure', depreciationMethod: 'Straight-Line', usefulLifeMonths: 48, purchaseCost: 10000, status: 'Active' });

  const load = useCallback(async () => setAssets(await api<AssetItem[]>('/api/assets')), []);
  useEffect(() => { load(); }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/assets', { method: 'POST', body: JSON.stringify({ ...form, purchaseDate: new Date().toISOString().slice(0, 10) }) });
    showToast('Asset registered', 'success');
    setOpen(false);
    await load();
  };

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Asset Management</h1>
          <p className="app-page-subtitle">Monitor company equipment, vehicles, and depreciation schedules.</p>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="app-button-primary text-sm">
          <Plus className="w-4 h-4" /> Register Asset
        </button>
      </div>

      <div className="app-card overflow-x-auto">
        <table className="app-table">
          <thead className="app-table-head">
            <tr><th>Asset</th><th>Serial #</th><th>Category</th><th>Location</th><th>Cost</th><th>Monthly Dep.</th><th>Status</th></tr>
          </thead>
          <tbody>
            {assets.map((a) => (
              <tr key={a.id} className="app-table-row">
                <td className="font-semibold">{a.name}</td>
                <td className="font-mono text-xs">{a.serialNumber}</td>
                <td>{a.category}</td>
                <td>{a.location}</td>
                <td>{formatCurrency(a.purchaseCost)}</td>
                <td>{formatCurrency(a.purchaseCost / Math.max(1, a.usefulLifeMonths))}/mo</td>
                <td><span className="app-badge">{a.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={save} className="app-card max-w-md w-full p-6 space-y-3">
            <h3 className="app-section-title">Register Asset</h3>
            <input required placeholder="Asset Name" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input placeholder="Serial Number" value={form.serialNumber || ''} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} />
            <input placeholder="Location" value={form.location || ''} onChange={(e) => setForm({ ...form, location: e.target.value })} />
            <input type="number" placeholder="Purchase Cost" value={form.purchaseCost ?? 10000} onChange={(e) => setForm({ ...form, purchaseCost: Number(e.target.value) })} />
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

export const SlaTrackingPage: React.FC = () => {
  const { showToast } = useApp();
  const [slas, setSlas] = useState<SlaRecord[]>([]);
  const [clients, setClients] = useState<Client[]>([]);

  const load = useCallback(async () => {
    const [s, c] = await Promise.all([api<SlaRecord[]>('/api/slas'), api<Client[]>('/api/clients')]);
    setSlas(s);
    setClients(c);
  }, []);
  useEffect(() => { load(); }, [load]);

  const resolve = async (id: number) => {
    await api(`/api/slas/${id}`, { method: 'PUT', body: JSON.stringify({ status: 'Resolved' }) });
    showToast('SLA ticket resolved', 'success');
    await load();
  };

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">SLA Tracking</h1>
          <p className="app-page-subtitle">Monitor response and resolution times against client agreements.</p>
        </div>
      </div>
      <div className="app-card overflow-x-auto">
        <table className="app-table">
          <thead className="app-table-head">
            <tr><th>Ticket</th><th>Client</th><th>Subject</th><th>Priority</th><th>Target / Elapsed</th><th>Status</th><th className="text-right">Action</th></tr>
          </thead>
          <tbody>
            {slas.map((s) => (
              <tr key={s.id} className="app-table-row">
                <td className="font-mono text-xs font-semibold">{s.ticketNumber}</td>
                <td>{clients.find((c) => c.id === s.clientId)?.companyName || 'Client'}</td>
                <td className="font-medium">{s.subject}</td>
                <td><span className="app-badge">{s.priority}</span></td>
                <td>{s.elapsedHours}h / {s.responseTargetHours}h</td>
                <td>
                  <span className={`app-badge ${s.status === 'Breached' ? '!text-red-600' : s.status === 'At Risk' ? '!text-amber-600' : ''}`}>
                    {s.status}
                  </span>
                </td>
                <td className="text-right">
                  {s.status !== 'Resolved' && (
                    <button type="button" onClick={() => resolve(s.id)} className="app-button-secondary py-1 px-3 text-xs">
                      Resolve
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const CalendarPage: React.FC = () => {
  const [events, setEvents] = useState<{ date: string; title: string; type: string }[]>([]);

  useEffect(() => {
    Promise.all([
      api<{ milestones: ProjectMilestone[] }>('/api/projects'),
      api<TaskItem[]>('/api/tasks'),
      api<Contract[]>('/api/contracts'),
    ]).then(([pr, tk, ct]) => {
      const list = [
        ...pr.milestones.map((m) => ({ date: m.dueDate, title: m.title, type: 'Milestone' })),
        ...tk.map((t) => ({ date: t.dueDate, title: t.title, type: 'Task' })),
        ...ct.map((c) => ({ date: c.endDate, title: `Renewal: ${c.title}`, type: 'Contract' })),
      ].sort((a, b) => a.date.localeCompare(b.date));
      setEvents(list);
    });
  }, []);

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Schedule Calendar</h1>
          <p className="app-page-subtitle">Aggregated view of project milestones, tasks, and contract renewals.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {events.map((ev, i) => (
          <div key={i} className="app-card p-5 flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-app-primary">{ev.date}</div>
              <div className="text-sm font-semibold mt-1">{ev.title}</div>
            </div>
            <span className="app-badge">{ev.type}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ReportsPage: React.FC = () => {
  const { showToast, companyName } = useApp();
  const [summary, setSummary] = useState<any>(null);

  useEffect(() => {
    api('/api/dashboard').then(setSummary);
  }, []);

  const buildRows = () => {
    if (!summary) return [];
    const s = summary.stats;
    return [
      ['Total Revenue', formatCurrency(s.totalRevenue)],
      ['Net Profit', formatCurrency(s.netProfit)],
      ['Outstanding Receivables', formatCurrency(s.outstandingInvoices)],
      ['Active Projects', `${s.activeProjects ?? 0} (${s.totalProjects ?? 0} total)`],
      ['Inventory Units on Hand', s.totalInventoryUnits ?? 0],
      ['Inventory Valuation', formatCurrency(s.inventoryValue)],
      ['Total Product SKUs', s.totalProducts],
      ['Low Stock Items', s.lowStockItems],
      ['Active Employees', s.totalEmployees],
      ['Total Clients', s.totalClients],
      ['Billable Hours', s.billableHours],
      ['Billable Utilization', `${(s.billableUtilization * 100).toFixed(1)}%`],
    ];
  };

  const exportSummaryCsv = () => {
    if (!summary) return;
    downloadCsv('executive_summary.csv', ['Metric', 'Value'], buildRows());
    showToast('Executive summary exported to CSV', 'success');
  };

  const exportSummaryPdf = () => {
    if (!summary) return;
    const s = summary.stats;
    downloadPdf({
      filename: 'executive_summary_report.pdf',
      companyName,
      title: 'Executive Business & Financial Summary',
      subtitle: 'Offline financial, project, and inventory snapshot',
      summaryItems: [
        { label: 'Total Revenue', value: formatCurrency(s.totalRevenue) },
        { label: 'Net Profit', value: formatCurrency(s.netProfit) },
        { label: 'Active Projects', value: String(s.activeProjects ?? 0) },
        { label: 'Inventory Units', value: String(s.totalInventoryUnits ?? 0) },
      ],
      sections: [
        {
          heading: 'Key Performance Indicators',
          headers: ['Metric', 'Current Value'],
          rows: buildRows(),
        },
        ...(summary.cashflow?.length
          ? [
              {
                heading: 'Monthly Cashflow Trend',
                headers: ['Month', 'Cashflow'],
                rows: summary.cashflow.map((c: { label: string; value: number }) => [c.label, formatCurrency(c.value)]),
              },
            ]
          : []),
      ],
    });
    showToast('Executive summary exported to PDF', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Executive Reports</h1>
          <p className="app-page-subtitle">Financial, operational, and inventory performance exports.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={exportSummaryCsv} disabled={!summary} className="app-button-secondary text-sm">
            <Download className="w-4 h-4" /> Export Summary CSV
          </button>
          <button type="button" onClick={exportSummaryPdf} disabled={!summary} className="app-button-primary text-sm">
            <FileText className="w-4 h-4" /> Export Summary PDF
          </button>
        </div>
      </div>

      {summary && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="app-stat-card">
            <div className="app-stat-label">Total Revenue</div>
            <div className="app-stat-value text-app-success">{formatCurrency(summary.stats.totalRevenue)}</div>
          </div>
          <div className="app-stat-card">
            <div className="app-stat-label">Net Profit</div>
            <div className="app-stat-value text-app-primary">{formatCurrency(summary.stats.netProfit)}</div>
          </div>
          <div className="app-stat-card">
            <div className="app-stat-label">Active Projects</div>
            <div className="app-stat-value">{summary.stats.activeProjects ?? 0}</div>
          </div>
          <div className="app-stat-card">
            <div className="app-stat-label">Inventory Valuation</div>
            <div className="app-stat-value">{formatCurrency(summary.stats.inventoryValue)}</div>
          </div>
        </div>
      )}
    </div>
  );
};

interface OperationsPayload {
  workflows: WorkflowItem[];
  approvals: ApprovalItem[];
  scheduledTasks: ScheduledTaskItem[];
  complaints: ComplaintItem[];
  auditLogs: AuditLogItem[];
  messages: MessageItem[];
  notifications: NotificationItem[];
  integrations: IntegrationItem[];
}

export const OperationsPage: React.FC<{ section: 'workflows' | 'approvals' | 'scheduled-tasks' | 'complaints' | 'activity-feed' | 'messages' | 'notifications' | 'integrations' | 'help' | 'feedback' }> = ({ section }) => {
  const { showToast, user } = useApp();
  const [ops, setOps] = useState<OperationsPayload | null>(null);
  const [msgForm, setMsgForm] = useState({ recipient: 'Anita Sharma', subject: '', body: '' });
  const [complaintText, setComplaintText] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);

  const load = useCallback(async () => {
    setOps(await api<OperationsPayload>('/api/operations'));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (!ops && section !== 'help' && section !== 'feedback') {
    return <div className="app-card p-8 text-center text-app-foreground-muted">Loading...</div>;
  }

  if (section === 'workflows' && ops) {
    return (
      <div>
        <div className="app-page-header">
          <div>
            <h1 className="app-page-title">Workflows</h1>
            <p className="app-page-subtitle">Automate procurement, invoice reminders, and SLA alerts.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {ops.workflows.map((w) => (
            <div key={w.id} className="app-card p-6 space-y-3">
              <div className="flex justify-between items-start">
                <h3 className="font-semibold">{w.name}</h3>
                <span className="app-badge">{w.isActive ? 'Active' : 'Paused'}</span>
              </div>
              <p className="text-xs text-app-foreground-muted">Trigger: <code>{w.trigger}</code></p>
              <p className="text-xs text-app-foreground-muted">Action: <code>{w.action}</code></p>
              <div className="flex justify-between items-center pt-2">
                <span className="text-xs text-app-foreground-muted">{w.executions} runs</span>
                <div className="flex gap-2">
                  <button type="button" onClick={async () => { await api(`/api/workflows/${w.id}/toggle`, { method: 'PUT' }); load(); }} className="app-button-secondary py-1 px-3 text-xs">
                    {w.isActive ? 'Pause' : 'Enable'}
                  </button>
                  <button type="button" onClick={async () => { await api(`/api/workflows/${w.id}/run`, { method: 'POST' }); showToast(`Ran ${w.name}`, 'success'); load(); }} className="app-button-primary py-1 px-3 text-xs">
                    <Play className="w-3 h-3" /> Run
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'approvals' && ops) {
    return (
      <div>
        <div className="app-page-header">
          <div><h1 className="app-page-title">Approvals</h1><p className="app-page-subtitle">Review pending procurement and expense requests.</p></div>
        </div>
        <div className="app-card overflow-x-auto">
          <table className="app-table">
            <thead className="app-table-head"><tr><th>Request</th><th>Requester</th><th>Category</th><th>Amount</th><th>Status</th><th className="text-right">Action</th></tr></thead>
            <tbody>
              {ops.approvals.map((a) => (
                <tr key={a.id} className="app-table-row">
                  <td className="font-medium">{a.title}</td>
                  <td>{a.requester}</td>
                  <td>{a.category}</td>
                  <td className="font-semibold">{formatCurrency(a.amount)}</td>
                  <td><span className="app-badge">{a.status}</span></td>
                  <td className="text-right space-x-2">
                    {a.status === 'Pending' && (
                      <>
                        <button type="button" onClick={async () => { await api(`/api/approvals/${a.id}`, { method: 'PUT', body: JSON.stringify({ status: 'Approved' }) }); showToast('Approved', 'success'); load(); }} className="text-xs text-green-600 font-medium hover:underline">Approve</button>
                        <button type="button" onClick={async () => { await api(`/api/approvals/${a.id}`, { method: 'PUT', body: JSON.stringify({ status: 'Rejected' }) }); showToast('Rejected', 'info'); load(); }} className="text-xs text-red-500 font-medium hover:underline">Reject</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (section === 'scheduled-tasks' && ops) {
    return (
      <div>
        <div className="app-page-header"><div><h1 className="app-page-title">Scheduled Tasks</h1><p className="app-page-subtitle">Automated background jobs and recurring schedules.</p></div></div>
        <div className="app-card overflow-x-auto">
          <table className="app-table">
            <thead className="app-table-head"><tr><th>Job Name</th><th>Cron</th><th>Last Run</th><th>Next Run</th><th>Status</th></tr></thead>
            <tbody>
              {ops.scheduledTasks.map((st) => (
                <tr key={st.id} className="app-table-row">
                  <td className="font-medium">{st.name}</td>
                  <td className="font-mono text-xs">{st.cron}</td>
                  <td>{st.lastRun}</td>
                  <td>{st.nextRun}</td>
                  <td><span className="app-badge">{st.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (section === 'complaints' && ops) {
    return (
      <div className="space-y-6">
        <div className="app-page-header"><div><h1 className="app-page-title">Complaints &amp; Issues</h1><p className="app-page-subtitle">Log and resolve internal operational issues.</p></div></div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!complaintText.trim()) return;
            await api('/api/complaints', { method: 'POST', body: JSON.stringify({ subject: complaintText, submittedBy: user?.fullName || 'CEO', category: 'Operations', priority: 'Medium', status: 'Open' }) });
            setComplaintText('');
            showToast('Complaint submitted', 'success');
            load();
          }}
          className="app-card p-4 flex gap-3"
        >
          <input placeholder="Describe an issue or complaint..." value={complaintText} onChange={(e) => setComplaintText(e.target.value)} />
          <button type="submit" className="app-button-primary text-sm whitespace-nowrap">Submit</button>
        </form>
        <div className="app-card overflow-x-auto">
          <table className="app-table">
            <thead className="app-table-head"><tr><th>Subject</th><th>Submitted By</th><th>Priority</th><th>Date</th><th>Status</th><th className="text-right">Action</th></tr></thead>
            <tbody>
              {ops.complaints.map((c) => (
                <tr key={c.id} className="app-table-row">
                  <td className="font-medium">{c.subject}</td>
                  <td>{c.submittedBy}</td>
                  <td><span className="app-badge">{c.priority}</span></td>
                  <td>{c.createdAt}</td>
                  <td><span className="app-badge">{c.status}</span></td>
                  <td className="text-right">
                    {c.status !== 'Resolved' && (
                      <button type="button" onClick={async () => { await api(`/api/complaints/${c.id}`, { method: 'PUT', body: JSON.stringify({ status: 'Resolved' }) }); load(); }} className="text-xs text-app-primary hover:underline">
                        Resolve
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (section === 'activity-feed' && ops) {
    return (
      <div>
        <div className="app-page-header"><div><h1 className="app-page-title">Activity Feed</h1><p className="app-page-subtitle">Real-time workspace audit and collaboration stream.</p></div></div>
        <div className="space-y-3">
          {ops.auditLogs.map((l) => (
            <div key={l.id} className="app-card p-4 flex justify-between items-center">
              <div>
                <div className="text-sm font-semibold">{l.userName} &bull; <span className="text-app-primary">{l.action}</span> {l.entity}</div>
                <div className="text-xs text-app-foreground-muted">{l.details}</div>
              </div>
              <span className="text-xs text-app-foreground-muted">{l.createdAt}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'messages' && ops) {
    return (
      <div className="space-y-6">
        <div className="app-page-header"><div><h1 className="app-page-title">Messages</h1><p className="app-page-subtitle">Internal team communication.</p></div></div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api('/api/messages', { method: 'POST', body: JSON.stringify({ ...msgForm, sender: user?.fullName || 'Rajan Mainali' }) });
            setMsgForm({ recipient: 'Anita Sharma', subject: '', body: '' });
            showToast('Message sent', 'success');
            load();
          }}
          className="app-card p-6 grid grid-cols-1 md:grid-cols-4 gap-3"
        >
          <input placeholder="Recipient" value={msgForm.recipient} onChange={(e) => setMsgForm({ ...msgForm, recipient: e.target.value })} />
          <input required placeholder="Subject" value={msgForm.subject} onChange={(e) => setMsgForm({ ...msgForm, subject: e.target.value })} />
          <input required placeholder="Message..." value={msgForm.body} onChange={(e) => setMsgForm({ ...msgForm, body: e.target.value })} />
          <button type="submit" className="app-button-primary text-sm">Send Message</button>
        </form>
        <div className="space-y-3">
          {ops.messages.map((m) => (
            <div key={m.id} className="app-card p-5 space-y-1">
              <div className="flex justify-between">
                <h4 className="font-semibold">{m.subject}</h4>
                <span className="text-xs text-app-foreground-muted">{m.timestamp}</span>
              </div>
              <p className="text-xs text-app-foreground-muted">From: {m.sender} &rarr; {m.recipient}</p>
              <p className="text-sm pt-1">{m.body}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'notifications' && ops) {
    return (
      <div>
        <div className="app-page-header"><div><h1 className="app-page-title">Notifications</h1><p className="app-page-subtitle">System alerts for stock, contracts, and SLAs.</p></div></div>
        <div className="space-y-3">
          {ops.notifications.map((n) => (
            <div key={n.id} className={`app-card p-4 flex justify-between items-center ${n.read ? 'opacity-65' : ''}`}>
              <div>
                <div className="font-semibold text-sm">{n.title}</div>
                <div className="text-xs text-app-foreground-muted">{n.message}</div>
              </div>
              {!n.read && (
                <button type="button" onClick={async () => { await api(`/api/notifications/${n.id}/read`, { method: 'PUT' }); load(); }} className="app-button-secondary py-1 px-3 text-xs">
                  Mark Read
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'integrations' && ops) {
    return (
      <div>
        <div className="app-page-header"><div><h1 className="app-page-title">Integrations</h1><p className="app-page-subtitle">Connect external messaging, email, and payment providers.</p></div></div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {ops.integrations.map((i) => (
            <div key={i.id} className="app-card p-6 flex justify-between items-start gap-4">
              <div>
                <h3 className="font-semibold">{i.name}</h3>
                <span className="app-badge my-1">{i.category}</span>
                <p className="text-xs text-app-foreground-muted mt-1">{i.description}</p>
              </div>
              <button type="button" onClick={async () => { await api(`/api/integrations/${i.id}/toggle`, { method: 'PUT' }); showToast(`${i.name} updated`, 'success'); load(); }} className={i.connected ? 'app-button-secondary text-xs' : 'app-button-primary text-xs'}>
                {i.connected ? 'Connected' : 'Connect'}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'help') {
    return (
      <div className="max-w-3xl space-y-6">
        <div className="app-page-header"><div><h1 className="app-page-title">Help &amp; Documentation</h1><p className="app-page-subtitle">Guides for inventory, projects, finance, and administration.</p></div></div>
        <div className="app-card p-6 space-y-4 text-sm text-app-foreground-muted">
          <p><strong className="text-app-foreground">Inventory &amp; Procurement:</strong> Track stock levels, sell items directly from the Inventory grid, review 30-day velocity recommendations, and receive Purchase Orders to replenish stock automatically.</p>
          <p><strong className="text-app-foreground">Projects &amp; Profitability:</strong> Switch between card overview, Gantt timeline, tasks, and team views, or inspect budget-vs-spent margins.</p>
          <p><strong className="text-app-foreground">Keyboard Shortcuts:</strong> Press <kbd className="px-2 py-0.5 rounded bg-app-surface-muted border">Ctrl/Cmd + K</kbd> anywhere to search across the ERP.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl">
      <div className="app-page-header"><div><h1 className="app-page-title">Feedback</h1><p className="app-page-subtitle">Share feature requests or report issues.</p></div></div>
      <div className="app-card p-6 space-y-4">
        {feedbackSent ? (
          <div className="text-sm text-app-success font-medium">Thank you! Your feedback has been recorded.</div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setFeedbackSent(true);
              showToast('Feedback submitted', 'success');
            }}
            className="space-y-3"
          >
            <textarea required rows={4} placeholder="Tell us what would improve your workflow..." />
            <button type="submit" className="app-button-primary text-sm">Send Feedback</button>
          </form>
        )}
      </div>
    </div>
  );
};
