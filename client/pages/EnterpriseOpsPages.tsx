import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileText, Play, Plus, Send, X } from 'lucide-react';
import { api, buildSseUrl, downloadCsv, downloadPdf, formatCurrency } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Badge, Button } from '../components/ui/Primitives';
import { ConfirmDialog, PermissionGate, TableSkeleton } from '../components/ui/StateComponents';
import { ErpListReport, type ErpColumn } from '../components/erp/ErpListReport';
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
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Partial<AssetItem>>({
    category: 'IT Infrastructure',
    depreciationMethod: 'Straight-Line',
    usefulLifeMonths: 48,
    purchaseCost: 10000,
    status: 'Active',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setAssets(await api<AssetItem[]>('/api/assets'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/assets', {
      method: 'POST',
      body: JSON.stringify({ ...form, purchaseDate: new Date().toISOString().slice(0, 10) }),
    });
    showToast('Asset registered', 'success');
    setOpen(false);
    await load();
  };

  const columns: ErpColumn<AssetItem>[] = [
    {
      key: 'name',
      label: 'Asset',
      sortValue: (a) => a.name,
      render: (a) => <span className="font-medium text-[#F3F4F6]">{a.name}</span>,
    },
    {
      key: 'serialNumber',
      label: 'Serial #',
      sortValue: (a) => a.serialNumber,
      render: (a) => <span className="font-mono text-xs text-[#9CA3AF]">{a.serialNumber}</span>,
    },
    {
      key: 'category',
      label: 'Category',
      sortValue: (a) => a.category,
      render: (a) => <span className="text-[#9CA3AF]">{a.category}</span>,
    },
    {
      key: 'location',
      label: 'Location',
      sortValue: (a) => a.location,
      render: (a) => <span className="text-[#9CA3AF]">{a.location}</span>,
    },
    {
      key: 'purchaseCost',
      label: 'Cost',
      align: 'right',
      sortValue: (a) => a.purchaseCost,
      render: (a) => <span className="font-semibold text-[#F3F4F6] tabular-nums">{formatCurrency(a.purchaseCost)}</span>,
    },
    {
      key: 'dep',
      label: 'Monthly Dep.',
      align: 'right',
      sortValue: (a) => a.purchaseCost / Math.max(1, a.usefulLifeMonths),
      render: (a) => (
        <span className="font-mono text-xs text-[#9CA3AF] tabular-nums">
          {formatCurrency(a.purchaseCost / Math.max(1, a.usefulLifeMonths))}/mo
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortValue: (a) => a.status,
      render: (a) => <Badge status={a.status}>{a.status}</Badge>,
    },
  ];

  return (
    <div>
      <ErpListReport
        title="Asset Management"
        subtitle="Monitor company equipment, vehicles, and depreciation schedules."
        rows={assets}
        rowKey={(a) => a.id}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search asset, serial, or location..."
        primaryAction={{ label: 'Register Asset', onClick: () => setOpen(true) }}
      />

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={save} className="glass-tier-2 max-w-md w-full rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Register Asset</h3>
              <button type="button" onClick={() => setOpen(false)} className="text-[#9CA3AF] hover:text-[#F3F4F6]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <input required placeholder="Asset Name" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <input placeholder="Serial Number" value={form.serialNumber || ''} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} />
              <input placeholder="Location" value={form.location || ''} onChange={(e) => setForm({ ...form, location: e.target.value })} />
              <input
                type="number"
                placeholder="Purchase Cost"
                value={form.purchaseCost ?? 10000}
                onChange={(e) => setForm({ ...form, purchaseCost: Number(e.target.value) })}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Save
              </Button>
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
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, c] = await Promise.all([api<SlaRecord[]>('/api/slas'), api<Client[]>('/api/clients')]);
      setSlas(s);
      setClients(c);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const resolve = async (id: number) => {
    await api(`/api/slas/${id}`, { method: 'PUT', body: JSON.stringify({ status: 'Resolved' }) });
    showToast('SLA ticket resolved', 'success');
    await load();
  };

  const columns: ErpColumn<SlaRecord>[] = [
    {
      key: 'ticketNumber',
      label: 'Ticket',
      sortValue: (s) => s.ticketNumber,
      render: (s) => <span className="font-mono text-xs font-semibold text-[#F3F4F6]">{s.ticketNumber}</span>,
    },
    {
      key: 'client',
      label: 'Client',
      sortValue: (s) => clients.find((c) => c.id === s.clientId)?.companyName || '',
      render: (s) => <span className="text-[#9CA3AF]">{clients.find((c) => c.id === s.clientId)?.companyName || 'Client'}</span>,
    },
    {
      key: 'subject',
      label: 'Subject',
      sortValue: (s) => s.subject,
      render: (s) => <span className="font-medium text-[#F3F4F6]">{s.subject}</span>,
    },
    {
      key: 'priority',
      label: 'Priority',
      sortValue: (s) => s.priority,
      render: (s) => <Badge status={s.priority}>{s.priority}</Badge>,
    },
    {
      key: 'elapsed',
      label: 'Elapsed / Target',
      align: 'right',
      sortValue: (s) => s.elapsedHours,
      render: (s) => (
        <span className="font-mono text-xs text-[#9CA3AF] tabular-nums">
          {s.elapsedHours}h / {s.responseTargetHours}h
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortValue: (s) => s.status,
      render: (s) => <Badge status={s.status}>{s.status}</Badge>,
    },
    {
      key: 'action',
      label: 'Action',
      align: 'right',
      render: (s) =>
        s.status !== 'Resolved' ? (
          <Button variant="secondary" size="xs" onClick={() => resolve(s.id)}>
            Resolve
          </Button>
        ) : (
          <span className="text-xs text-[#6B7280]">Closed</span>
        ),
    },
  ];

  return (
    <ErpListReport
      title="SLA Tracking"
      subtitle="Monitor response and resolution times against client agreements."
      rows={slas}
      rowKey={(s) => s.id}
      columns={columns}
      loading={loading}
      searchPlaceholder="Search ticket, subject, or client..."
      savedViews={[
        { id: 'all', label: 'All', predicate: () => true },
        { id: 'open', label: 'Open / At Risk', predicate: (s) => s.status !== 'Resolved' },
        { id: 'resolved', label: 'Resolved', predicate: (s) => s.status === 'Resolved' },
      ]}
    />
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
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Schedule Calendar</h1>
        <p className="text-[13px] text-[#9CA3AF] mt-0.5">
          Aggregated view of project milestones, scheduled tasks, and contract renewals.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {events.map((ev, i) => (
          <div key={i} className="glass-tier-1 rounded-[10px] p-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="font-mono text-xs font-medium text-[#60A5FA] tabular-nums">{ev.date}</div>
              <div className="text-[13px] font-medium text-[#F3F4F6] mt-1 truncate">{ev.title}</div>
            </div>
            <Badge tone={ev.type === 'Milestone' ? 'info' : ev.type === 'Contract' ? 'warning' : 'neutral'}>
              {ev.type}
            </Badge>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ReportsPage: React.FC = () => {
  const { showToast, companyName, hasPermission } = useApp();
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
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Executive Reports</h1>
          <p className="text-[13px] text-[#9CA3AF] mt-0.5">
            Financial, operational, and inventory performance exports.
          </p>
        </div>
        {hasPermission('exportData') && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={exportSummaryCsv} disabled={!summary}>
              <Download className="w-3.5 h-3.5" /> Export Summary CSV
            </Button>
            <Button variant="primary" onClick={exportSummaryPdf} disabled={!summary}>
              <FileText className="w-3.5 h-3.5" /> Export Summary PDF
            </Button>
          </div>
        )}
      </div>

      {summary && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-tier-1 rounded-[10px] p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#9CA3AF]">Total Revenue</span>
                <Badge tone="info">{summary.stats.totalSales} sales</Badge>
              </div>
              <div className="text-[24px] font-semibold text-[#F3F4F6] tabular-nums">
                {formatCurrency(summary.stats.totalRevenue)}
              </div>
            </div>
            <div className="glass-tier-1 rounded-[10px] p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#9CA3AF]">Net Profit</span>
                <Badge tone={summary.stats.netProfit >= 0 ? 'success' : 'danger'}>Net</Badge>
              </div>
              <div className="text-[24px] font-semibold text-[#F3F4F6] tabular-nums">
                {formatCurrency(summary.stats.netProfit)}
              </div>
            </div>
            <div className="glass-tier-1 rounded-[10px] p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#9CA3AF]">Active Projects</span>
                <Badge tone="neutral">{summary.stats.totalProjects} total</Badge>
              </div>
              <div className="text-[24px] font-semibold text-[#F3F4F6] tabular-nums">
                {summary.stats.activeProjects ?? 0}
              </div>
            </div>
            <div className="glass-tier-1 rounded-[10px] p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#9CA3AF]">Inventory Valuation</span>
                <Badge tone={summary.stats.lowStockItems > 0 ? 'warning' : 'success'}>
                  {summary.stats.lowStockItems} low
                </Badge>
              </div>
              <div className="text-[24px] font-semibold text-[#F3F4F6] tabular-nums">
                {formatCurrency(summary.stats.inventoryValue)}
              </div>
            </div>
          </div>

          <div className="glass-tier-1 rounded-[10px] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.07]">
              <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Exportable Metric Breakdown</h3>
            </div>
            <div className="overflow-x-auto">
              <table>
                <thead>
                  <tr>
                    <th>Metric</th>
                    <th className="text-right">Current Value</th>
                  </tr>
                </thead>
                <tbody>
                  {buildRows().map(([label, val]) => (
                    <tr key={String(label)}>
                      <td className="text-[#9CA3AF]">{label}</td>
                      <td className="text-right font-mono font-medium text-[#F3F4F6] tabular-nums">{val}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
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

export const OperationsPage: React.FC<{
  section:
    | 'workflows'
    | 'approvals'
    | 'scheduled-tasks'
    | 'complaints'
    | 'activity-feed'
    | 'messages'
    | 'notifications'
    | 'integrations'
    | 'help'
    | 'feedback';
}> = ({ section }) => {
  const { showToast, user } = useApp();
  const [ops, setOps] = useState<OperationsPayload | null>(null);
  const [msgForm, setMsgForm] = useState({ recipient: 'Anita Sharma', subject: '', body: '' });
  const [complaintText, setComplaintText] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [rejectApprovalTarget, setRejectApprovalTarget] = useState<ApprovalItem | null>(null);
  const [rejectApprovalLoading, setRejectApprovalLoading] = useState(false);

  // Live Activity Feed state
  const [liveLogs, setLiveLogs] = useState<AuditLogItem[]>([]);
  const [streamConnected, setStreamConnected] = useState(false);
  const [activityCategory, setActivityCategory] = useState<string>('All');
  const [noteText, setNoteText] = useState('');
  const [noteCategory, setNoteCategory] = useState('Workspace');

  const load = useCallback(async () => {
    const data = await api<OperationsPayload>('/api/operations');
    setOps(data);
    setLiveLogs(data.auditLogs);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (section !== 'activity-feed') return;
    const es = new EventSource(buildSseUrl('/api/activity/stream'));
    es.onopen = () => setStreamConnected(true);
    es.onerror = () => setStreamConnected(false);
    es.addEventListener('init', (ev) => {
      try {
        const items = JSON.parse((ev as MessageEvent).data) as AuditLogItem[];
        setLiveLogs((prev) => {
          const seen = new Set(items.map((i) => i.id));
          return [...items, ...prev.filter((p) => !seen.has(p.id))];
        });
        setStreamConnected(true);
      } catch {
        // ignore parse errors
      }
    });
    es.addEventListener('activity', (ev) => {
      try {
        const entry = JSON.parse((ev as MessageEvent).data) as AuditLogItem;
        setLiveLogs((prev) => (prev.some((p) => p.id === entry.id) ? prev : [entry, ...prev]));
      } catch {
        // ignore parse errors
      }
    });
    return () => {
      es.close();
      setStreamConnected(false);
    };
  }, [section]);

  const activityCategories = useMemo(() => {
    const set = new Set<string>(['All']);
    liveLogs.forEach((l) => {
      if (l.category) set.add(l.category);
    });
    return Array.from(set);
  }, [liveLogs]);

  const filteredActivity = useMemo(() => {
    if (activityCategory === 'All') return liveLogs;
    return liveLogs.filter((l) => l.category === activityCategory);
  }, [liveLogs, activityCategory]);

  if (!ops && section !== 'help' && section !== 'feedback') {
    return <TableSkeleton rows={6} cols={5} />;
  }

  if (section === 'workflows' && ops) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Workflows</h1>
          <p className="text-[13px] text-[#9CA3AF] mt-0.5">Automate procurement, invoice reminders, and SLA alerts.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {ops.workflows.map((w) => (
            <div key={w.id} className="glass-tier-1 rounded-[10px] p-5 space-y-3">
              <div className="flex justify-between items-start gap-2">
                <h3 className="text-[14px] font-semibold text-[#F3F4F6]">{w.name}</h3>
                <Badge tone={w.isActive ? 'success' : 'neutral'}>{w.isActive ? 'Active' : 'Paused'}</Badge>
              </div>
              <div className="space-y-1 text-xs text-[#9CA3AF]">
                <div>
                  Trigger: <code className="font-mono text-[#F3F4F6]">{w.trigger}</code>
                </div>
                <div>
                  Action: <code className="font-mono text-[#F3F4F6]">{w.action}</code>
                </div>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-white/[0.07]">
                <span className="font-mono text-xs text-[#6B7280] tabular-nums">{w.executions} runs</span>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={async () => {
                      await api(`/api/workflows/${w.id}/toggle`, { method: 'PUT' });
                      load();
                    }}
                  >
                    {w.isActive ? 'Pause' : 'Enable'}
                  </Button>
                  <Button
                    variant="primary"
                    size="xs"
                    onClick={async () => {
                      await api(`/api/workflows/${w.id}/run`, { method: 'POST' });
                      showToast(`Ran ${w.name}`, 'success');
                      load();
                    }}
                  >
                    <Play className="w-3 h-3" /> Run
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'approvals' && ops) {
    const approvalColumns: ErpColumn<ApprovalItem>[] = [
      { key: 'title', label: 'Request', sortValue: (a) => a.title, render: (a) => <span className="font-medium text-[#F3F4F6]">{a.title}</span> },
      { key: 'requester', label: 'Requester', sortValue: (a) => a.requester, render: (a) => <span className="text-[#9CA3AF]">{a.requester}</span> },
      { key: 'category', label: 'Category', sortValue: (a) => a.category, render: (a) => <Badge tone="neutral">{a.category}</Badge> },
      { key: 'amount', label: 'Amount', align: 'right', sortValue: (a) => a.amount, render: (a) => <span className="font-semibold text-[#F3F4F6] tabular-nums">{formatCurrency(a.amount)}</span> },
      { key: 'status', label: 'Status', sortValue: (a) => a.status, render: (a) => <Badge status={a.status}>{a.status}</Badge> },
      {
        key: 'action',
        label: 'Action',
        align: 'right',
        render: (a) =>
          a.status === 'Pending' ? (
            <PermissionGate permission="approveRecords" fallback={<span className="text-xs text-[#6B7280]">Restricted</span>}>
              <div className="inline-flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={async () => {
                    await api(`/api/approvals/${a.id}`, { method: 'PUT', body: JSON.stringify({ status: 'Approved' }) });
                    showToast('Approved', 'success');
                    load();
                  }}
                >
                  Approve
                </Button>
                <Button
                  variant="danger"
                  size="xs"
                  onClick={() => setRejectApprovalTarget(a)}
                >
                  Reject
                </Button>
              </div>
            </PermissionGate>
          ) : (
            <span className="text-xs text-[#6B7280]">Reviewed</span>
          ),
      },
    ];
    return (
      <>
        <ErpListReport
          title="Approvals"
          subtitle="Review pending procurement and expense requests."
          rows={ops.approvals}
          rowKey={(a) => a.id}
          columns={approvalColumns}
          searchPlaceholder="Search approvals..."
        />
        <ConfirmDialog
          open={Boolean(rejectApprovalTarget)}
          title="Reject Approval Request?"
          description={
            rejectApprovalTarget
              ? `Reject "${rejectApprovalTarget.title}" requested by ${rejectApprovalTarget.requester} (${formatCurrency(rejectApprovalTarget.amount)})?`
              : ''
          }
          confirmLabel="Reject Request"
          loading={rejectApprovalLoading}
          onCancel={() => setRejectApprovalTarget(null)}
          onConfirm={async () => {
            if (!rejectApprovalTarget) return;
            setRejectApprovalLoading(true);
            try {
              await api(`/api/approvals/${rejectApprovalTarget.id}`, {
                method: 'PUT',
                body: JSON.stringify({ status: 'Rejected' }),
              });
              showToast('Approval rejected', 'info');
              setRejectApprovalTarget(null);
              await load();
            } finally {
              setRejectApprovalLoading(false);
            }
          }}
        />
      </>
    );
  }

  if (section === 'scheduled-tasks' && ops) {
    const cronColumns: ErpColumn<ScheduledTaskItem>[] = [
      { key: 'name', label: 'Job Name', sortValue: (st) => st.name, render: (st) => <span className="font-medium text-[#F3F4F6]">{st.name}</span> },
      { key: 'cron', label: 'Cron', sortValue: (st) => st.cron, render: (st) => <span className="font-mono text-xs text-[#60A5FA]">{st.cron}</span> },
      { key: 'lastRun', label: 'Last Run', sortValue: (st) => st.lastRun, render: (st) => <span className="font-mono text-xs text-[#9CA3AF] tabular-nums">{st.lastRun}</span> },
      { key: 'nextRun', label: 'Next Run', sortValue: (st) => st.nextRun, render: (st) => <span className="font-mono text-xs text-[#9CA3AF] tabular-nums">{st.nextRun}</span> },
      { key: 'status', label: 'Status', sortValue: (st) => st.status, render: (st) => <Badge status={st.status}>{st.status}</Badge> },
    ];
    return (
      <ErpListReport
        title="Scheduled Tasks"
        subtitle="Automated background jobs and recurring schedules."
        rows={ops.scheduledTasks}
        rowKey={(st) => st.id}
        columns={cronColumns}
        searchPlaceholder="Search scheduled jobs..."
      />
    );
  }

  if (section === 'complaints' && ops) {
    const complaintColumns: ErpColumn<ComplaintItem>[] = [
      { key: 'subject', label: 'Subject', sortValue: (c) => c.subject, render: (c) => <span className="font-medium text-[#F3F4F6]">{c.subject}</span> },
      { key: 'submittedBy', label: 'Submitted By', sortValue: (c) => c.submittedBy, render: (c) => <span className="text-[#9CA3AF]">{c.submittedBy}</span> },
      { key: 'priority', label: 'Priority', sortValue: (c) => c.priority, render: (c) => <Badge status={c.priority}>{c.priority}</Badge> },
      { key: 'createdAt', label: 'Date', sortValue: (c) => c.createdAt, render: (c) => <span className="font-mono text-xs text-[#9CA3AF] tabular-nums">{c.createdAt}</span> },
      { key: 'status', label: 'Status', sortValue: (c) => c.status, render: (c) => <Badge status={c.status}>{c.status}</Badge> },
      {
        key: 'action',
        label: 'Action',
        align: 'right',
        render: (c) =>
          c.status !== 'Resolved' ? (
            <Button
              variant="secondary"
              size="xs"
              onClick={async () => {
                await api(`/api/complaints/${c.id}`, { method: 'PUT', body: JSON.stringify({ status: 'Resolved' }) });
                load();
              }}
            >
              Resolve
            </Button>
          ) : (
            <span className="text-xs text-[#6B7280]">Resolved</span>
          ),
      },
    ];
    return (
      <div className="space-y-5">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!complaintText.trim()) return;
            await api('/api/complaints', {
              method: 'POST',
              body: JSON.stringify({
                subject: complaintText,
                submittedBy: user?.fullName || 'CEO',
                category: 'Operations',
                priority: 'Medium',
                status: 'Open',
              }),
            });
            setComplaintText('');
            showToast('Complaint submitted', 'success');
            load();
          }}
          className="glass-tier-1 rounded-[10px] p-3 flex gap-2.5"
        >
          <input placeholder="Log an operational issue or complaint..." value={complaintText} onChange={(e) => setComplaintText(e.target.value)} />
          <Button type="submit" variant="primary" className="shrink-0">
            <Plus className="w-3.5 h-3.5" /> Submit
          </Button>
        </form>
        <ErpListReport
          title="Complaints & Issues"
          subtitle="Log and resolve internal operational issues."
          rows={ops.complaints}
          rowKey={(c) => c.id}
          columns={complaintColumns}
          searchPlaceholder="Search issues..."
        />
      </div>
    );
  }

  if (section === 'activity-feed' && ops) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Activity Feed</h1>
            <p className="text-[13px] text-[#9CA3AF] mt-0.5">Real-time workspace audit and collaboration stream.</p>
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/[0.08] bg-[#141820] text-xs font-medium text-[#9CA3AF]">
            <span className={`w-2 h-2 rounded-full ${streamConnected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {streamConnected ? 'Live Stream Connected' : 'Connecting...'}
          </div>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!noteText.trim()) return;
            await api('/api/activity', {
              method: 'POST',
              body: JSON.stringify({
                userName: user?.fullName || 'Team Member',
                action: 'NOTE',
                category: noteCategory,
                entity: 'Team Update',
                details: noteText.trim(),
              }),
            });
            setNoteText('');
            showToast('Activity note posted', 'success');
          }}
          className="glass-tier-1 rounded-[10px] p-3 flex flex-wrap sm:flex-nowrap items-center gap-2.5"
        >
          <select
            value={noteCategory}
            onChange={(e) => setNoteCategory(e.target.value)}
            className="w-full sm:w-40"
          >
            <option value="Workspace">Workspace</option>
            <option value="Inventory">Inventory</option>
            <option value="Finance">Finance</option>
            <option value="Sales Orders">Sales Orders</option>
            <option value="Projects">Projects</option>
          </select>
          <input
            placeholder="Post a real-time team update or shift handoff note..."
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            className="flex-1 min-w-0"
          />
          <Button type="submit" variant="primary" className="shrink-0">
            <Send className="w-3.5 h-3.5" /> Post Update
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          {activityCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActivityCategory(cat)}
              className={`h-7 px-2.5 rounded-md text-xs font-medium border transition-colors ${
                activityCategory === cat
                  ? 'border-[#3B82F6]/60 bg-[#3B82F6]/15 text-[#F3F4F6]'
                  : 'border-white/[0.08] bg-[#141820] text-[#9CA3AF] hover:text-[#F3F4F6]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="glass-tier-1 rounded-[10px] divide-y divide-white/[0.06]">
          {filteredActivity.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[#9CA3AF]">
              No activity entries in this category.
            </div>
          ) : (
            filteredActivity.map((l) => (
              <div key={l.id} className="px-4 py-3 flex justify-between items-center gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-[13px] font-medium text-[#F3F4F6]">
                    <span>{l.userName}</span>
                    <Badge tone="info">{l.action}</Badge>
                    <span className="font-mono text-xs text-[#9CA3AF]">{l.entity}</span>
                    <Badge tone="neutral">{l.category}</Badge>
                  </div>
                  <div className="text-xs text-[#9CA3AF] truncate mt-0.5">{l.details}</div>
                </div>
                <span className="font-mono text-xs text-[#6B7280] tabular-nums shrink-0">{l.createdAt}</span>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (section === 'messages' && ops) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Messages</h1>
          <p className="text-[13px] text-[#9CA3AF] mt-0.5">Internal team communication log.</p>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api('/api/messages', {
              method: 'POST',
              body: JSON.stringify({ ...msgForm, sender: user?.fullName || 'Workspace User' }),
            });
            setMsgForm({ recipient: '', subject: '', body: '' });
            showToast('Message sent', 'success');
            load();
          }}
          className="glass-tier-1 rounded-[10px] p-4 grid grid-cols-1 md:grid-cols-4 gap-3"
        >
          <input placeholder="Recipient" value={msgForm.recipient} onChange={(e) => setMsgForm({ ...msgForm, recipient: e.target.value })} />
          <input required placeholder="Subject" value={msgForm.subject} onChange={(e) => setMsgForm({ ...msgForm, subject: e.target.value })} />
          <input required placeholder="Message..." value={msgForm.body} onChange={(e) => setMsgForm({ ...msgForm, body: e.target.value })} />
          <Button type="submit" variant="primary">
            Send Message
          </Button>
        </form>
        <div className="space-y-2.5">
          {ops.messages.map((m) => (
            <div key={m.id} className="glass-tier-1 rounded-[10px] p-4 space-y-1">
              <div className="flex justify-between gap-2">
                <h4 className="text-[13px] font-semibold text-[#F3F4F6]">{m.subject}</h4>
                <span className="font-mono text-xs text-[#6B7280] tabular-nums">{m.timestamp}</span>
              </div>
              <p className="text-xs text-[#9CA3AF]">
                From: {m.sender} &rarr; {m.recipient}
              </p>
              <p className="text-[13px] text-[#F3F4F6] pt-1">{m.body}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'notifications' && ops) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Notifications</h1>
          <p className="text-[13px] text-[#9CA3AF] mt-0.5">System alerts for stock, contracts, and SLAs.</p>
        </div>
        <div className="glass-tier-1 rounded-[10px] divide-y divide-white/[0.06]">
          {ops.notifications.map((n) => (
            <div key={n.id} className={`px-4 py-3 flex justify-between items-center gap-3 ${n.read ? 'opacity-55' : ''}`}>
              <div>
                <div className="text-[13px] font-medium text-[#F3F4F6]">{n.title}</div>
                <div className="text-xs text-[#9CA3AF] mt-0.5">{n.message}</div>
              </div>
              {!n.read && (
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={async () => {
                    await api(`/api/notifications/${n.id}/read`, { method: 'PUT' });
                    load();
                  }}
                >
                  Mark Read
                </Button>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'integrations' && ops) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Integrations</h1>
          <p className="text-[13px] text-[#9CA3AF] mt-0.5">Connect external messaging, email, and payment providers.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {ops.integrations.map((i) => (
            <div key={i.id} className="glass-tier-1 rounded-[10px] p-5 flex justify-between items-start gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <h3 className="text-[14px] font-semibold text-[#F3F4F6]">{i.name}</h3>
                  <Badge tone="neutral">{i.category}</Badge>
                </div>
                <p className="text-xs text-[#9CA3AF]">{i.description}</p>
              </div>
              <Button
                variant={i.connected ? 'secondary' : 'primary'}
                size="xs"
                onClick={async () => {
                  await api(`/api/integrations/${i.id}/toggle`, { method: 'PUT' });
                  showToast(`${i.name} updated`, 'success');
                  load();
                }}
              >
                {i.connected ? 'Connected' : 'Connect'}
              </Button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'help') {
    return (
      <div className="max-w-3xl space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Help &amp; Documentation</h1>
          <p className="text-[13px] text-[#9CA3AF] mt-0.5">Guides for inventory, document workflows, finance safeguards, and workspace administration.</p>
        </div>
        <div className="glass-tier-1 rounded-[10px] p-5 space-y-4 text-[13px] text-[#9CA3AF]">
          <p>
            <strong className="text-[#F3F4F6]">Inventory, BOM &amp; Quick Scan:</strong> Track stock levels, inspect parent-child Bill of Materials trees with rolled-up costs, or trigger{' '}
            <strong className="text-[#F3F4F6]">Quick Stock Adjust / Barcode Scan</strong> from Inventory or the Command Palette to update quantities with instant audit logging.
          </p>
          <p>
            <strong className="text-[#F3F4F6]">Document Flow &amp; Printable A4 PDFs:</strong> Convert Quotes to Sales Orders, generate Invoices in one click, and follow smart chip links across Quote &harr; Order &harr; Client &harr; Invoice. Click <strong className="text-[#F3F4F6]">Print / PDF</strong> on any Quote, Purchase Order, or Invoice to preview a clean A4 layout using your Company Legal Profile.
          </p>
          <p>
            <strong className="text-[#F3F4F6]">Immutable Posted Safeguards &amp; General Ledger:</strong> Posted, Paid, Received, and Invoiced records lock fields against silent edits—use <strong className="text-[#F3F4F6]">Reopen</strong>, <strong className="text-[#F3F4F6]">Issue Credit Note</strong>, or balanced multi-line GL <strong className="text-[#F3F4F6]">Reversals</strong> for full audit traceability.
          </p>
          <p>
            <strong className="text-[#F3F4F6]">Projects, Capacity &amp; CRM:</strong> Manage project Gantt schedules and dependencies, spot &gt;100% staff overbooking on the 14-day Resource Planning timeline, and drag deals across CRM Pipeline stages.
          </p>
          <p>
            <strong className="text-[#F3F4F6]">Fiscal, RBAC &amp; Display Themes:</strong> Configure Company Legal Profile, currency/locale formatting, and the Role Permissions Matrix under <strong className="text-[#F3F4F6]">Settings</strong>. Switch between <strong className="text-[#F3F4F6]">Obsidian Dark</strong> and <strong className="text-[#F3F4F6]">Daylight</strong> modes from the top-right User Profile menu.
          </p>
          <p>
            <strong className="text-[#F3F4F6]">Keyboard Shortcuts:</strong> Press{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-[#141820] border border-white/[0.12] font-mono text-xs text-[#F3F4F6]">
              Ctrl / Cmd + K
            </kbd>{' '}
            anywhere to open the Command Palette,{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-[#141820] border border-white/[0.12] font-mono text-xs text-[#F3F4F6]">
              Tab / Enter
            </kbd>{' '}
            to add lines in order/journal grids, or{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-[#141820] border border-white/[0.12] font-mono text-xs text-[#F3F4F6]">
              [
            </kbd>{' '}
            to toggle the navigation rail.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Feedback</h1>
        <p className="text-[13px] text-[#9CA3AF] mt-0.5">Share feature requests or report operational issues.</p>
      </div>
      <div className="glass-tier-1 rounded-[10px] p-5 space-y-4">
        {feedbackSent ? (
          <div className="text-[13px] text-[#34D399] font-medium">Thank you! Your feedback has been recorded.</div>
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
            <Button type="submit" variant="primary">
              Send Feedback
            </Button>
          </form>
        )}
      </div>
    </div>
  );
};
