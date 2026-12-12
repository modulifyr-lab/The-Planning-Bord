import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Plus } from 'lucide-react';
import { api, downloadCsv, downloadPdf, formatCurrency } from '../lib/api';
import { useApp } from '../context/AppContext';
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

  useEffect(() => { load(); }, [load]);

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
  const maxRev = Math.max(1, ...(ov?.revenueTrend.map((x) => x.value) || [1]));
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

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Finance &amp; Accounting</h1>
          <p className="app-page-subtitle">Cash flow, invoicing, expenses, and double-entry ledger.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={exportFinanceCsv} disabled={!data} className="app-button-secondary text-sm">
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button type="button" onClick={exportFinancePdf} disabled={!data} className="app-button-secondary text-sm">
            <FileText className="w-4 h-4" /> Export PDF
          </button>
          <button type="button" onClick={() => setExpModal(true)} className="app-button-secondary text-sm">
            <Plus className="w-4 h-4" /> Log Expense
          </button>
          <button type="button" onClick={() => setInvModal(true)} className="app-button-primary text-sm">
            <Plus className="w-4 h-4" /> New Invoice
          </button>
        </div>
      </div>

      <div className="mb-6 border-b border-app-border overflow-x-auto">
        <nav className="-mb-px flex space-x-6">
          {([
            { id: 'overview', label: 'Overview' },
            { id: 'payments', label: 'Payments' },
            { id: 'invoices', label: 'Invoices' },
            { id: 'gl_accounts', label: 'Chart of Accounts' },
            { id: 'gl_entries', label: 'Journal Entries' },
            { id: 'expenses', label: 'Expenses' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`whitespace-nowrap py-3 px-1 border-b-2 font-medium text-sm ${
                tab === t.id ? 'border-app-primary text-app-primary' : 'border-transparent text-app-foreground-muted'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      {tab === 'overview' && ov && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="app-stat-card">
              <div className="app-stat-label uppercase text-xs">Net Income</div>
              <div className="app-stat-value text-app-success">{formatCurrency(ov.netIncome)}</div>
            </div>
            <div className="app-stat-card">
              <div className="app-stat-label uppercase text-xs">Total Revenue</div>
              <div className="app-stat-value text-blue-600 dark:text-blue-400">{formatCurrency(ov.totalRevenue)}</div>
            </div>
            <div className="app-stat-card">
              <div className="app-stat-label uppercase text-xs">Outstanding Invoices</div>
              <div className="app-stat-value text-amber-500">{formatCurrency(ov.outstandingInvoices)}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="app-card p-6">
              <h3 className="app-section-title mb-4">Revenue Trend</h3>
              <div className="h-56 flex items-end gap-3 pt-6">
                {ov.revenueTrend.map((pt) => (
                  <div key={pt.label} className="flex-1 h-full flex flex-col justify-end items-center group relative">
                    <div className="opacity-0 group-hover:opacity-100 absolute -top-2 bg-slate-900 text-white text-[10px] py-1 px-2 rounded">{formatCurrency(pt.value)}</div>
                    <div className="w-full bg-blue-500 rounded-t-xl" style={{ height: `${Math.max(10, (pt.value / maxRev) * 100)}%` }} />
                    <span className="text-xs text-app-foreground-muted mt-2">{pt.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="app-card p-6 space-y-4">
              <h3 className="app-section-title">Expense Allocation</h3>
              {ov.expenseAllocation.map((g) => (
                <div key={g.label}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-app-foreground-muted">{g.label}</span>
                    <span className="font-semibold">{formatCurrency(g.value)}</span>
                  </div>
                  <div className="w-full bg-app-surface-muted rounded-full h-2">
                    <div className="bg-indigo-500 h-2 rounded-full" style={{ width: `${(g.value / totalExpAlloc) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="app-card p-6 space-y-4">
            <h3 className="app-section-title">Invoice Aging</h3>
            {ov.invoiceAging.map((b) => (
              <div key={b.label}>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-app-foreground-muted">{b.label}</span>
                  <span className="font-semibold">{formatCurrency(b.value)}</span>
                </div>
                <div className="w-full bg-app-surface-muted rounded-full h-2">
                  <div className="bg-red-500 h-2 rounded-full" style={{ width: `${(b.value / maxAging) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'invoices' && data && (
        <div className="app-card overflow-x-auto">
          <table className="app-table">
            <thead className="app-table-head">
              <tr>
                <th>Invoice #</th>
                <th>Client</th>
                <th>Amount</th>
                <th>Issue Date</th>
                <th>Due Date</th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {data.invoices.map((inv) => (
                <tr key={inv.id} className="app-table-row">
                  <td className="font-mono text-xs font-semibold">{inv.invoiceNumber}</td>
                  <td>{clients.find((c) => c.id === inv.clientId)?.companyName || 'Client'}</td>
                  <td className="font-semibold">{formatCurrency(inv.amount)}</td>
                  <td>{inv.issueDate}</td>
                  <td>{inv.dueDate}</td>
                  <td><span className="app-badge">{inv.status}</span></td>
                  <td className="text-right">
                    {inv.status !== 'Paid' && (
                      <button type="button" onClick={() => markPaid(inv.id)} className="app-button-secondary py-1 px-3 text-xs">
                        Mark Paid
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'payments' && data && (
        <div className="app-card overflow-x-auto">
          <table className="app-table">
            <thead className="app-table-head">
              <tr><th>Reference</th><th>Client</th><th>Amount</th><th>Date</th><th>Method</th><th>Status</th></tr>
            </thead>
            <tbody>
              {data.payments.map((p) => (
                <tr key={p.id} className="app-table-row">
                  <td className="font-mono text-xs font-semibold">{p.reference}</td>
                  <td>{clients.find((c) => c.id === p.clientId)?.companyName || 'Client'}</td>
                  <td className="font-semibold text-app-success">{formatCurrency(p.amount)}</td>
                  <td>{p.date}</td>
                  <td>{p.method}</td>
                  <td><span className="app-badge">{p.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'gl_accounts' && data && <GlAccountsTable accounts={data.glAccounts} />}
      {tab === 'gl_entries' && data && <JournalEntriesTable entries={data.journalEntries} />}

      {tab === 'expenses' && data && (
        <div className="app-card overflow-x-auto">
          <table className="app-table">
            <thead className="app-table-head">
              <tr><th>Date</th><th>Category</th><th>Description</th><th>Amount</th><th>Status</th></tr>
            </thead>
            <tbody>
              {data.expenses.map((ex) => (
                <tr key={ex.id} className="app-table-row">
                  <td>{ex.date}</td>
                  <td><span className="app-badge">{ex.category}</span></td>
                  <td>{ex.description}</td>
                  <td className="font-semibold">{formatCurrency(ex.amount)}</td>
                  <td>{ex.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {invModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={createInvoice} className="app-card max-w-md w-full p-6 space-y-3">
            <h3 className="app-section-title">New Invoice</h3>
            <select value={invForm.clientId} onChange={(e) => setInvForm({ ...invForm, clientId: Number(e.target.value) })}>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
            </select>
            <input type="number" placeholder="Amount" value={invForm.amount} onChange={(e) => setInvForm({ ...invForm, amount: Number(e.target.value) })} />
            <input type="date" value={invForm.dueDate} onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setInvModal(false)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Create Invoice</button>
            </div>
          </form>
        </div>
      )}

      {expModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={createExpense} className="app-card max-w-md w-full p-6 space-y-3">
            <h3 className="app-section-title">Log Expense</h3>
            <input required placeholder="Category" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} />
            <input required placeholder="Description" value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} />
            <input type="number" placeholder="Amount" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: Number(e.target.value) })} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setExpModal(false)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Save Expense</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

const GlAccountsTable: React.FC<{ accounts: GlAccount[] }> = ({ accounts }) => (
  <div className="app-card overflow-x-auto">
    <table className="app-table">
      <thead className="app-table-head">
        <tr><th>Code</th><th>Account Name</th><th>Type</th><th className="text-right">Balance</th></tr>
      </thead>
      <tbody>
        {accounts.map((a) => (
          <tr key={a.id} className="app-table-row">
            <td className="font-mono text-xs font-bold">{a.code}</td>
            <td className="font-medium">{a.name}</td>
            <td><span className="app-badge">{a.type}</span></td>
            <td className="text-right font-semibold">{formatCurrency(a.balance)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const JournalEntriesTable: React.FC<{ entries: JournalEntry[] }> = ({ entries }) => (
  <div className="app-card overflow-x-auto">
    <table className="app-table">
      <thead className="app-table-head">
        <tr><th>Date</th><th>Ref</th><th>Description</th><th>Debit</th><th>Credit</th><th className="text-right">Amount</th></tr>
      </thead>
      <tbody>
        {entries.map((j) => (
          <tr key={j.id} className="app-table-row">
            <td>{j.date}</td>
            <td className="font-mono text-xs font-semibold">{j.reference}</td>
            <td>{j.description}</td>
            <td className="text-xs">{j.debitAccount}</td>
            <td className="text-xs">{j.creditAccount}</td>
            <td className="text-right font-semibold">{formatCurrency(j.amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const GeneralLedgerPage: React.FC = () => {
  const { showToast, companyName } = useApp();
  const [data, setData] = useState<FinanceData | null>(null);
  const [form, setForm] = useState({ description: '', debitAccount: '1000 Cash & Operating Checking', creditAccount: '4000 Product & Hardware Revenue', amount: 5000 });

  const load = useCallback(async () => setData(await api<FinanceData>('/api/finance')), []);
  useEffect(() => { load(); }, [load]);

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
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">General Ledger</h1>
          <p className="app-page-subtitle">Double-entry bookkeeping chart of accounts and journal postings.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={exportLedgerCsv} disabled={!data} className="app-button-secondary text-sm">
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button type="button" onClick={exportLedgerPdf} disabled={!data} className="app-button-secondary text-sm">
            <FileText className="w-4 h-4" /> Export PDF
          </button>
        </div>
      </div>

      <form onSubmit={postEntry} className="app-card p-6 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
        <div className="md:col-span-2">
          <label className="block mb-1 text-xs">Description</label>
          <input required placeholder="Journal memo" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>
        <div>
          <label className="block mb-1 text-xs">Debit Account</label>
          <select value={form.debitAccount} onChange={(e) => setForm({ ...form, debitAccount: e.target.value })}>
            {data?.glAccounts.map((a) => <option key={a.id} value={`${a.code} ${a.name}`}>{a.code} {a.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block mb-1 text-xs">Credit Account</label>
          <select value={form.creditAccount} onChange={(e) => setForm({ ...form, creditAccount: e.target.value })}>
            {data?.glAccounts.map((a) => <option key={a.id} value={`${a.code} ${a.name}`}>{a.code} {a.name}</option>)}
          </select>
        </div>
        <div className="flex gap-2">
          <input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
          <button type="submit" className="app-button-primary text-sm whitespace-nowrap">Post JE</button>
        </div>
      </form>

      {data && <GlAccountsTable accounts={data.glAccounts} />}
      {data && <JournalEntriesTable entries={data.journalEntries} />}
    </div>
  );
};
