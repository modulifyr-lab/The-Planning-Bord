import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Plus, X } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, downloadCsv, downloadPdf, formatCurrency } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Badge, Button, Tabs } from '../components/ui/Primitives';
import { ErpListReport, type ErpColumn } from '../components/erp/ErpListReport';
import type { Client, Expense, GlAccount, Invoice, JournalEntry, Payment } from '../../server/types';

interface FinanceData {
  overview: {
    netIncome: number;
    totalRevenue: number;
    outstandingInvoices: number;
    revenueTrend: { label: string; value: number }[];
    expenseAllocation: { label: string; value: number }[];
    invoiceAging: { label: string; value: number }[];
  };
  invoices: Invoice[];
  payments: Payment[];
  expenses: Expense[];
  glAccounts: GlAccount[];
  journalEntries: JournalEntry[];
}

export const FinancePage: React.FC = () => {
  const { showToast, companyName } = useApp();
  const [tab, setTab] = useState<'overview' | 'payments' | 'invoices' | 'gl_accounts' | 'gl_entries' | 'expenses'>('overview');
  const [data, setData] = useState<FinanceData | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [invModal, setInvModal] = useState(false);
  const [invForm, setInvForm] = useState({ clientId: 1, amount: 12500, dueDate: '2027-01-15' });
  const [expModal, setExpModal] = useState(false);
  const [expForm, setExpForm] = useState({ category: 'Operations', description: '', amount: 1200 });

  const load = useCallback(async () => {
    const [fin, cl] = await Promise.all([api<FinanceData>('/api/finance'), api<Client[]>('/api/clients')]);
    setData(fin);
    setClients(cl);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markPaid = async (id: number) => {
    await api(`/api/finance/invoices/${id}/pay`, { method: 'POST' });
    showToast('Invoice marked as Paid & payment recorded', 'success');
    await load();
  };

  const createInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/finance/invoices', {
      method: 'POST',
      body: JSON.stringify({ ...invForm, issueDate: new Date().toISOString().slice(0, 10), status: 'Pending' }),
    });
    showToast('Invoice created', 'success');
    setInvModal(false);
    await load();
  };

  const createExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/finance/expenses', {
      method: 'POST',
      body: JSON.stringify({ ...expForm, date: new Date().toISOString().slice(0, 10), status: 'Approved' }),
    });
    showToast('Expense logged', 'success');
    setExpModal(false);
    await load();
  };

  const ov = data?.overview;
  const totalExpAlloc = Math.max(1, ov?.expenseAllocation.reduce((s, x) => s + x.value, 0) || 1);
  const maxAging = Math.max(1, ...(ov?.invoiceAging.map((x) => x.value) || [1]));

  const exportFinanceCsv = () => {
    if (!data) return;
    if (tab === 'invoices') {
      downloadCsv(
        'finance_invoices.csv',
        ['Invoice #', 'Client', 'Amount', 'Issue Date', 'Due Date', 'Status'],
        data.invoices.map((inv) => [
          inv.invoiceNumber,
          clients.find((c) => c.id === inv.clientId)?.companyName || 'Client',
          inv.amount,
          inv.issueDate,
          inv.dueDate,
          inv.status,
        ])
      );
      showToast('Invoices exported to CSV', 'success');
      return;
    }
    if (tab === 'payments') {
      downloadCsv(
        'finance_payments.csv',
        ['Reference', 'Client', 'Amount', 'Date', 'Method', 'Status'],
        data.payments.map((p) => [
          p.reference,
          clients.find((c) => c.id === p.clientId)?.companyName || 'Client',
          p.amount,
          p.date,
          p.method,
          p.status,
        ])
      );
      showToast('Payments exported to CSV', 'success');
      return;
    }
    if (tab === 'gl_accounts') {
      downloadCsv(
        'finance_chart_of_accounts.csv',
        ['Code', 'Account Name', 'Type', 'Balance'],
        data.glAccounts.map((a) => [a.code, a.name, a.type, a.balance])
      );
      showToast('Chart of accounts exported to CSV', 'success');
      return;
    }
    if (tab === 'gl_entries') {
      downloadCsv(
        'finance_journal_entries.csv',
        ['Date', 'Reference', 'Description', 'Debit Account', 'Credit Account', 'Amount'],
        data.journalEntries.map((j) => [j.date, j.reference, j.description, j.debitAccount, j.creditAccount, j.amount])
      );
      showToast('Journal entries exported to CSV', 'success');
      return;
    }
    if (tab === 'expenses') {
      downloadCsv(
        'finance_expenses.csv',
        ['Date', 'Category', 'Description', 'Amount', 'Status'],
        data.expenses.map((ex) => [ex.date, ex.category, ex.description, ex.amount, ex.status])
      );
      showToast('Expenses exported to CSV', 'success');
      return;
    }

    const overviewRows: (string | number)[][] = [
      ['Summary', 'Net Income', data.overview.netIncome],
      ['Summary', 'Total Revenue', data.overview.totalRevenue],
      ['Summary', 'Outstanding Invoices', data.overview.outstandingInvoices],
      ...data.overview.revenueTrend.map((pt) => ['Revenue Trend', pt.label, pt.value]),
      ...data.overview.expenseAllocation.map((ex) => ['Expense Allocation', ex.label, ex.value]),
      ...data.overview.invoiceAging.map((ag) => ['Invoice Aging', ag.label, ag.value]),
    ];
    downloadCsv('finance_overview_report.csv', ['Section', 'Label', 'Amount'], overviewRows);
    showToast('Finance overview exported to CSV', 'success');
  };

  const exportFinancePdf = () => {
    if (!data) return;
    if (tab === 'invoices') {
      const paidTotal = data.invoices.filter((i) => i.status === 'Paid').reduce((s, i) => s + i.amount, 0);
      downloadPdf({
        filename: 'finance_invoices_report.pdf',
        companyName,
        title: 'Accounts Receivable & Invoices Report',
        subtitle: `${data.invoices.length} invoices`,
        summaryItems: [
          { label: 'Total Invoices', value: String(data.invoices.length) },
          { label: 'Collected', value: formatCurrency(paidTotal) },
          { label: 'Outstanding', value: formatCurrency(data.overview.outstandingInvoices) },
        ],
        headers: ['Invoice #', 'Client', 'Amount', 'Issue Date', 'Due Date', 'Status'],
        rows: data.invoices.map((inv) => [
          inv.invoiceNumber,
          clients.find((c) => c.id === inv.clientId)?.companyName || 'Client',
          formatCurrency(inv.amount),
          inv.issueDate,
          inv.dueDate,
          inv.status,
        ]),
      });
      showToast('Invoices report exported to PDF', 'success');
      return;
    }
    if (tab === 'payments') {
      const totalCollected = data.payments.reduce((s, p) => s + p.amount, 0);
      downloadPdf({
        filename: 'finance_payments_report.pdf',
        companyName,
        title: 'Payments Ledger Report',
        subtitle: `${data.payments.length} recorded payments`,
        summaryItems: [
          { label: 'Payments Count', value: String(data.payments.length) },
          { label: 'Total Amount', value: formatCurrency(totalCollected) },
        ],
        headers: ['Reference', 'Client', 'Amount', 'Date', 'Method', 'Status'],
        rows: data.payments.map((p) => [
          p.reference,
          clients.find((c) => c.id === p.clientId)?.companyName || 'Client',
          formatCurrency(p.amount),
          p.date,
          p.method,
          p.status,
        ]),
      });
      showToast('Payments report exported to PDF', 'success');
      return;
    }
    if (tab === 'gl_accounts') {
      downloadPdf({
        filename: 'finance_chart_of_accounts.pdf',
        companyName,
        title: 'Chart of Accounts Report',
        subtitle: `${data.glAccounts.length} general ledger accounts`,
        headers: ['Code', 'Account Name', 'Type', 'Balance'],
        rows: data.glAccounts.map((a) => [a.code, a.name, a.type, formatCurrency(a.balance)]),
      });
      showToast('Chart of accounts exported to PDF', 'success');
      return;
    }
    if (tab === 'gl_entries') {
      downloadPdf({
        filename: 'finance_journal_entries.pdf',
        companyName,
        title: 'General Ledger Journal Entries',
        subtitle: `${data.journalEntries.length} posted entries`,
        orientation: 'landscape',
        headers: ['Date', 'Reference', 'Description', 'Debit Account', 'Credit Account', 'Amount'],
        rows: data.journalEntries.map((j) => [
          j.date,
          j.reference,
          j.description,
          j.debitAccount,
          j.creditAccount,
          formatCurrency(j.amount),
        ]),
      });
      showToast('Journal entries exported to PDF', 'success');
      return;
    }
    if (tab === 'expenses') {
      const totalExp = data.expenses.reduce((s, e) => s + e.amount, 0);
      downloadPdf({
        filename: 'finance_expenses_report.pdf',
        companyName,
        title: 'Operating Expenses Report',
        subtitle: `${data.expenses.length} recorded expenses`,
        summaryItems: [
          { label: 'Expense Entries', value: String(data.expenses.length) },
          { label: 'Total Expenses', value: formatCurrency(totalExp) },
        ],
        headers: ['Date', 'Category', 'Description', 'Amount', 'Status'],
        rows: data.expenses.map((ex) => [ex.date, ex.category, ex.description, formatCurrency(ex.amount), ex.status]),
      });
      showToast('Expenses report exported to PDF', 'success');
      return;
    }

    downloadPdf({
      filename: 'finance_executive_report.pdf',
      companyName,
      title: 'Financial Performance & Cash Flow Report',
      subtitle: 'Overview, Revenue Trend, Expense Allocation & Invoice Aging',
      summaryItems: [
        { label: 'Net Income', value: formatCurrency(data.overview.netIncome) },
        { label: 'Total Revenue', value: formatCurrency(data.overview.totalRevenue) },
        { label: 'Outstanding AR', value: formatCurrency(data.overview.outstandingInvoices) },
      ],
      sections: [
        {
          heading: 'Monthly Revenue Trend',
          headers: ['Period', 'Revenue'],
          rows: data.overview.revenueTrend.map((pt) => [pt.label, formatCurrency(pt.value)]),
        },
        {
          heading: 'Expense Allocation',
          headers: ['Category', 'Amount'],
          rows: data.overview.expenseAllocation.map((ex) => [ex.label, formatCurrency(ex.value)]),
        },
        {
          heading: 'Invoice Aging',
          headers: ['Aging Bucket', 'Amount'],
          rows: data.overview.invoiceAging.map((ag) => [ag.label, formatCurrency(ag.value)]),
        },
      ],
    });
    showToast('Finance executive report exported to PDF', 'success');
  };

  const invoiceColumns: ErpColumn<Invoice>[] = [
    {
      key: 'invoiceNumber',
      label: 'Invoice #',
      sortValue: (i) => i.invoiceNumber,
      render: (i) => <span className="font-mono text-xs font-medium text-[#F3F4F6]">{i.invoiceNumber}</span>,
    },
    {
      key: 'client',
      label: 'Client',
      sortValue: (i) => clients.find((c) => c.id === i.clientId)?.companyName || '',
      render: (i) => <span className="text-[#F3F4F6]">{clients.find((c) => c.id === i.clientId)?.companyName || 'Client'}</span>,
    },
    {
      key: 'amount',
      label: 'Amount',
      align: 'right',
      sortValue: (i) => i.amount,
      render: (i) => <span className="font-semibold text-[#F3F4F6] tabular-nums">{formatCurrency(i.amount)}</span>,
    },
    {
      key: 'issueDate',
      label: 'Issued',
      sortValue: (i) => i.issueDate,
      render: (i) => <span className="font-mono text-xs text-[#9CA3AF] tabular-nums">{i.issueDate}</span>,
    },
    {
      key: 'dueDate',
      label: 'Due Date',
      sortValue: (i) => i.dueDate,
      render: (i) => <span className="font-mono text-xs text-[#9CA3AF] tabular-nums">{i.dueDate}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      sortValue: (i) => i.status,
      render: (i) => <Badge status={i.status}>{i.status}</Badge>,
    },
    {
      key: 'action',
      label: 'Action',
      align: 'right',
      render: (i) =>
        i.status !== 'Paid' ? (
          <Button variant="secondary" size="xs" onClick={() => markPaid(i.id)}>
            Mark Paid
          </Button>
        ) : (
          <span className="text-xs text-[#6B7280]">Settled</span>
        ),
    },
  ];

  const paymentColumns: ErpColumn<Payment>[] = [
    {
      key: 'reference',
      label: 'Reference',
      sortValue: (p) => p.reference,
      render: (p) => <span className="font-mono text-xs font-medium text-[#F3F4F6]">{p.reference}</span>,
    },
    {
      key: 'client',
      label: 'Client',
      sortValue: (p) => clients.find((c) => c.id === p.clientId)?.companyName || '',
      render: (p) => <span className="text-[#F3F4F6]">{clients.find((c) => c.id === p.clientId)?.companyName || 'Client'}</span>,
    },
    {
      key: 'amount',
      label: 'Amount',
      align: 'right',
      sortValue: (p) => p.amount,
      render: (p) => <span className="font-semibold text-[#F3F4F6] tabular-nums">{formatCurrency(p.amount)}</span>,
    },
    {
      key: 'date',
      label: 'Date',
      sortValue: (p) => p.date,
      render: (p) => <span className="font-mono text-xs text-[#9CA3AF] tabular-nums">{p.date}</span>,
    },
    {
      key: 'method',
      label: 'Method',
      sortValue: (p) => p.method,
      render: (p) => <span className="text-[#9CA3AF]">{p.method}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      sortValue: (p) => p.status,
      render: (p) => <Badge status={p.status}>{p.status}</Badge>,
    },
  ];

  const expenseColumns: ErpColumn<Expense>[] = [
    {
      key: 'date',
      label: 'Date',
      sortValue: (e) => e.date,
      render: (e) => <span className="font-mono text-xs text-[#9CA3AF] tabular-nums">{e.date}</span>,
    },
    {
      key: 'category',
      label: 'Category',
      sortValue: (e) => e.category,
      render: (e) => <Badge tone="neutral">{e.category}</Badge>,
    },
    {
      key: 'description',
      label: 'Description',
      sortValue: (e) => e.description,
      render: (e) => <span className="text-[#F3F4F6]">{e.description}</span>,
    },
    {
      key: 'amount',
      label: 'Amount',
      align: 'right',
      sortValue: (e) => e.amount,
      render: (e) => <span className="font-semibold text-[#F3F4F6] tabular-nums">{formatCurrency(e.amount)}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      sortValue: (e) => e.status,
      render: (e) => <Badge status={e.status}>{e.status}</Badge>,
    },
  ];

  const netMarginPct = ov && ov.totalRevenue > 0 ? ((ov.netIncome / ov.totalRevenue) * 100).toFixed(1) : '0.0';

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Finance &amp; Accounting</h1>
          <p className="text-[13px] text-[#9CA3AF] mt-0.5">
            Cash flow, invoicing, operating expenses, and double-entry ledger.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={exportFinanceCsv} disabled={!data}>
            <Download className="w-3.5 h-3.5" /> Export CSV
          </Button>
          <Button variant="secondary" onClick={exportFinancePdf} disabled={!data}>
            <FileText className="w-3.5 h-3.5" /> Export PDF
          </Button>
          <Button variant="secondary" onClick={() => setExpModal(true)}>
            <Plus className="w-3.5 h-3.5" /> Log Expense
          </Button>
          <Button variant="primary" onClick={() => setInvModal(true)}>
            <Plus className="w-3.5 h-3.5" /> New Invoice
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <Tabs
          value={tab}
          onChange={(v) => setTab(v as typeof tab)}
          items={[
            { id: 'overview', label: 'Overview' },
            { id: 'invoices', label: 'Invoices', count: data?.invoices.length },
            { id: 'payments', label: 'Payments', count: data?.payments.length },
            { id: 'gl_accounts', label: 'Chart of Accounts', count: data?.glAccounts.length },
            { id: 'gl_entries', label: 'Journal Entries', count: data?.journalEntries.length },
            { id: 'expenses', label: 'Expenses', count: data?.expenses.length },
          ]}
        />
      </div>

      {tab === 'overview' && ov && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="glass-tier-1 rounded-[10px] p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[#9CA3AF]">Net Income</span>
                <Badge tone={ov.netIncome >= 0 ? 'success' : 'danger'}>{netMarginPct}% margin</Badge>
              </div>
              <div className="text-[24px] font-semibold text-[#F3F4F6] tracking-tight tabular-nums">
                {formatCurrency(ov.netIncome)}
              </div>
            </div>

            <div className="glass-tier-1 rounded-[10px] p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[#9CA3AF]">Total Revenue</span>
                <Badge tone="info">{data?.payments.length || 0} settlements</Badge>
              </div>
              <div className="text-[24px] font-semibold text-[#F3F4F6] tracking-tight tabular-nums">
                {formatCurrency(ov.totalRevenue)}
              </div>
            </div>

            <div className="glass-tier-1 rounded-[10px] p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[#9CA3AF]">Outstanding AR</span>
                <Badge tone={ov.outstandingInvoices > 0 ? 'warning' : 'success'}>
                  {data?.invoices.filter((i) => i.status !== 'Paid').length || 0} open
                </Badge>
              </div>
              <div className="text-[24px] font-semibold text-[#F3F4F6] tracking-tight tabular-nums">
                {formatCurrency(ov.outstandingInvoices)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 glass-tier-1 rounded-[10px] p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Revenue Trend</h3>
                  <p className="text-xs text-[#6B7280]">Monthly recognized billing trajectory</p>
                </div>
                <Badge tone="info">6M Trend</Badge>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={ov.revenueTrend} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="finRevFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: '#9CA3AF', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fill: '#9CA3AF', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `$${Math.round(Number(v) / 1000)}k`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141820',
                        borderColor: 'rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#F3F4F6',
                      }}
                      formatter={(val: unknown) => [formatCurrency(Number(val)), 'Revenue']}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="#3B82F6"
                      strokeWidth={2}
                      fill="url(#finRevFill)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 glass-tier-1 rounded-[10px] p-5 space-y-4">
              <div>
                <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Expense Allocation</h3>
                <p className="text-xs text-[#6B7280]">Operating cost distribution by category</p>
              </div>
              <div className="space-y-3">
                {ov.expenseAllocation.map((g) => (
                  <div key={g.label} className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#9CA3AF]">{g.label}</span>
                      <span className="font-mono font-medium text-[#F3F4F6] tabular-nums">{formatCurrency(g.value)}</span>
                    </div>
                    <div className="w-full bg-white/[0.06] rounded-[3px] h-1.5 overflow-hidden">
                      <div
                        className="bg-[#3B82F6] h-full rounded-[3px]"
                        style={{ width: `${Math.max(4, (g.value / totalExpAlloc) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="glass-tier-1 rounded-[10px] p-5 space-y-4">
            <div>
              <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Invoice Aging</h3>
              <p className="text-xs text-[#6B7280]">Accounts receivable aging buckets</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {ov.invoiceAging.map((b) => (
                <div key={b.label} className="rounded-lg border border-white/[0.07] bg-[#141820] p-3.5 space-y-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-[#9CA3AF]">{b.label}</span>
                    <span className="font-mono font-semibold text-[#F3F4F6] tabular-nums">{formatCurrency(b.value)}</span>
                  </div>
                  <div className="w-full bg-white/[0.06] rounded-[3px] h-1.5 overflow-hidden">
                    <div
                      className="bg-[#F59E0B] h-full rounded-[3px]"
                      style={{ width: `${Math.max(3, (b.value / maxAging) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'invoices' && data && (
        <ErpListReport
          title="Invoices"
          subtitle="Manage billing, collection status, and overdue follow-ups."
          rows={data.invoices}
          rowKey={(i) => i.id}
          columns={invoiceColumns}
          searchPlaceholder="Search invoice number or client..."
          searchPredicate={(i, q) =>
            i.invoiceNumber.toLowerCase().includes(q) ||
            (clients.find((c) => c.id === i.clientId)?.companyName || '').toLowerCase().includes(q)
          }
          savedViews={[
            { id: 'all', label: 'All', predicate: () => true },
            { id: 'open', label: 'Open', predicate: (i) => i.status !== 'Paid' },
            { id: 'paid', label: 'Paid', predicate: (i) => i.status === 'Paid' },
          ]}
        />
      )}

      {tab === 'payments' && data && (
        <ErpListReport
          title="Payments Ledger"
          subtitle="Settled inbound client payments and transaction references."
          rows={data.payments}
          rowKey={(p) => p.id}
          columns={paymentColumns}
          searchPlaceholder="Search reference, method, or client..."
        />
      )}

      {tab === 'gl_accounts' && data && <GlAccountsTable accounts={data.glAccounts} />}
      {tab === 'gl_entries' && data && <JournalEntriesTable entries={data.journalEntries} />}

      {tab === 'expenses' && data && (
        <ErpListReport
          title="Operating Expenses"
          subtitle="Track operational spend, approvals, and category totals."
          rows={data.expenses}
          rowKey={(ex) => ex.id}
          columns={expenseColumns}
          searchPlaceholder="Search category or description..."
        />
      )}

      {invModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={createInvoice} className="glass-tier-2 max-w-md w-full rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-[15px] font-semibold text-[#F3F4F6]">New Invoice</h3>
              <button type="button" onClick={() => setInvModal(false)} className="text-[#9CA3AF] hover:text-[#F3F4F6]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block mb-1">Client</label>
                <select value={invForm.clientId} onChange={(e) => setInvForm({ ...invForm, clientId: Number(e.target.value) })}>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block mb-1">Amount</label>
                <input
                  type="number"
                  placeholder="Amount"
                  value={invForm.amount}
                  onChange={(e) => setInvForm({ ...invForm, amount: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="block mb-1">Due Date</label>
                <input type="date" value={invForm.dueDate} onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <Button variant="secondary" onClick={() => setInvModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Create Invoice
              </Button>
            </div>
          </form>
        </div>
      )}

      {expModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={createExpense} className="glass-tier-2 max-w-md w-full rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Log Expense</h3>
              <button type="button" onClick={() => setExpModal(false)} className="text-[#9CA3AF] hover:text-[#F3F4F6]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block mb-1">Category</label>
                <input required placeholder="Category" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} />
              </div>
              <div>
                <label className="block mb-1">Description</label>
                <input required placeholder="Description" value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} />
              </div>
              <div>
                <label className="block mb-1">Amount</label>
                <input type="number" placeholder="Amount" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: Number(e.target.value) })} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <Button variant="secondary" onClick={() => setExpModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Save Expense
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

const GlAccountsTable: React.FC<{ accounts: GlAccount[] }> = ({ accounts }) => {
  const columns: ErpColumn<GlAccount>[] = [
    {
      key: 'code',
      label: 'Code',
      sortValue: (a) => a.code,
      render: (a) => <span className="font-mono text-xs font-semibold text-[#F3F4F6]">{a.code}</span>,
    },
    {
      key: 'name',
      label: 'Account Name',
      sortValue: (a) => a.name,
      render: (a) => <span className="font-medium text-[#F3F4F6]">{a.name}</span>,
    },
    {
      key: 'type',
      label: 'Type',
      sortValue: (a) => a.type,
      render: (a) => <Badge tone="neutral">{a.type}</Badge>,
    },
    {
      key: 'balance',
      label: 'Balance',
      align: 'right',
      sortValue: (a) => a.balance,
      render: (a) => <span className="font-semibold text-[#F3F4F6] tabular-nums">{formatCurrency(a.balance)}</span>,
    },
  ];
  return (
    <ErpListReport
      title="Chart of Accounts"
      subtitle="General ledger account structure and current balances."
      rows={accounts}
      rowKey={(a) => a.id}
      columns={columns}
      searchPlaceholder="Search account code or name..."
    />
  );
};

const JournalEntriesTable: React.FC<{ entries: JournalEntry[] }> = ({ entries }) => {
  const columns: ErpColumn<JournalEntry>[] = [
    {
      key: 'date',
      label: 'Date',
      sortValue: (j) => j.date,
      render: (j) => <span className="font-mono text-xs text-[#9CA3AF] tabular-nums">{j.date}</span>,
    },
    {
      key: 'reference',
      label: 'Reference',
      sortValue: (j) => j.reference,
      render: (j) => <span className="font-mono text-xs font-medium text-[#F3F4F6]">{j.reference}</span>,
    },
    {
      key: 'description',
      label: 'Description',
      sortValue: (j) => j.description,
      render: (j) => <span className="text-[#F3F4F6]">{j.description}</span>,
    },
    {
      key: 'debitAccount',
      label: 'Debit',
      sortValue: (j) => j.debitAccount,
      render: (j) => <span className="text-xs text-[#9CA3AF]">{j.debitAccount}</span>,
    },
    {
      key: 'creditAccount',
      label: 'Credit',
      sortValue: (j) => j.creditAccount,
      render: (j) => <span className="text-xs text-[#9CA3AF]">{j.creditAccount}</span>,
    },
    {
      key: 'amount',
      label: 'Amount',
      align: 'right',
      sortValue: (j) => j.amount,
      render: (j) => <span className="font-semibold text-[#F3F4F6] tabular-nums">{formatCurrency(j.amount)}</span>,
    },
  ];
  return (
    <ErpListReport
      title="Journal Entries"
      subtitle="Double-entry ledger postings and debit/credit offsets."
      rows={entries}
      rowKey={(j) => j.id}
      columns={columns}
      searchPlaceholder="Search reference or memo..."
    />
  );
};

export const GeneralLedgerPage: React.FC = () => {
  const { showToast, companyName } = useApp();
  const [data, setData] = useState<FinanceData | null>(null);
  const [form, setForm] = useState({
    description: '',
    debitAccount: '1000 Cash & Operating Checking',
    creditAccount: '4000 Product & Hardware Revenue',
    amount: 5000,
  });

  const load = useCallback(async () => setData(await api<FinanceData>('/api/finance')), []);
  useEffect(() => {
    load();
  }, [load]);

  const postEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/finance/journal-entries', {
      method: 'POST',
      body: JSON.stringify({ ...form, date: new Date().toISOString().slice(0, 10) }),
    });
    showToast('Journal entry posted', 'success');
    setForm({ ...form, description: '' });
    await load();
  };

  const exportLedgerCsv = () => {
    if (!data) return;
    downloadCsv(
      'general_ledger_entries.csv',
      ['Date', 'Reference', 'Description', 'Debit Account', 'Credit Account', 'Amount'],
      data.journalEntries.map((j) => [j.date, j.reference, j.description, j.debitAccount, j.creditAccount, j.amount])
    );
    showToast('General ledger exported to CSV', 'success');
  };

  const exportLedgerPdf = () => {
    if (!data) return;
    downloadPdf({
      filename: 'general_ledger_report.pdf',
      companyName,
      title: 'General Ledger & Trial Balance Report',
      subtitle: `${data.glAccounts.length} accounts & ${data.journalEntries.length} journal entries`,
      orientation: 'landscape',
      sections: [
        {
          heading: 'Chart of Accounts',
          headers: ['Code', 'Account Name', 'Type', 'Balance'],
          rows: data.glAccounts.map((a) => [a.code, a.name, a.type, formatCurrency(a.balance)]),
        },
        {
          heading: 'Journal Entries',
          headers: ['Date', 'Reference', 'Description', 'Debit', 'Credit', 'Amount'],
          rows: data.journalEntries.map((j) => [
            j.date,
            j.reference,
            j.description,
            j.debitAccount,
            j.creditAccount,
            formatCurrency(j.amount),
          ]),
        },
      ],
    });
    showToast('General ledger exported to PDF', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">General Ledger</h1>
          <p className="text-[13px] text-[#9CA3AF] mt-0.5">
            Double-entry bookkeeping chart of accounts and journal postings.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={exportLedgerCsv} disabled={!data}>
            <Download className="w-3.5 h-3.5" /> Export CSV
          </Button>
          <Button variant="secondary" onClick={exportLedgerPdf} disabled={!data}>
            <FileText className="w-3.5 h-3.5" /> Export PDF
          </Button>
        </div>
      </div>

      <form onSubmit={postEntry} className="glass-tier-1 rounded-[10px] p-4 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
        <div className="md:col-span-2">
          <label className="block mb-1 text-xs">Description</label>
          <input
            required
            placeholder="Journal memo"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>
        <div>
          <label className="block mb-1 text-xs">Debit Account</label>
          <select value={form.debitAccount} onChange={(e) => setForm({ ...form, debitAccount: e.target.value })}>
            {data?.glAccounts.map((a) => (
              <option key={a.id} value={`${a.code} ${a.name}`}>
                {a.code} {a.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block mb-1 text-xs">Credit Account</label>
          <select value={form.creditAccount} onChange={(e) => setForm({ ...form, creditAccount: e.target.value })}>
            {data?.glAccounts.map((a) => (
              <option key={a.id} value={`${a.code} ${a.name}`}>
                {a.code} {a.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
          <Button type="submit" variant="primary" className="shrink-0">
            Post JE
          </Button>
        </div>
      </form>

      {data && <GlAccountsTable accounts={data.glAccounts} />}
      {data && <JournalEntriesTable entries={data.journalEntries} />}
    </div>
  );
};
