import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ClipboardList,
  Download,
  FileMinus,
  FileText,
  Plus,
  Printer,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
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
import { ConfirmDialog, PermissionGate, RestrictedNotice } from '../components/ui/StateComponents';
import { ErpListReport, type ErpColumn } from '../components/erp/ErpListReport';
import { ErpTreeTable, type ErpTreeColumn, type ErpTreeNode } from '../components/erp/ErpTreeTable';
import { ErpObjectPage } from '../components/erp/ErpObjectPage';
import {
  ErpJournalLineGrid,
  ErpLineItemGrid,
  computeLineItemTotals,
  createBlankJournalLine,
  createBlankLineItem,
} from '../components/erp/ErpLineItemGrid';
import { DocumentPrintModal, type PrintableDocumentData } from '../components/erp/DocumentPrintModal';
import type {
  Client,
  DocumentLineItem,
  Expense,
  GlAccount,
  Invoice,
  JournalEntry,
  JournalLineItem,
  Payment,
  Product,
  ServiceItem,
} from '../../server/types';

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

function buildFallbackInvoiceLines(inv: Invoice, defaultTaxPct: number): DocumentLineItem[] {
  if (inv.lineItems && inv.lineItems.length > 0) return inv.lineItems;
  return [
    {
      id: `inv-${inv.id}-1`,
      sku: inv.invoiceNumber,
      description: inv.notes || `Commercial Billing (${inv.invoiceNumber})`,
      quantity: 1,
      unitPrice: inv.amount,
      discountPct: 0,
      taxPct: 0,
    },
  ];
}

export const FinancePage: React.FC = () => {
  const { showToast, companyName, fiscalConfig } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState<'overview' | 'payments' | 'invoices' | 'gl_accounts' | 'gl_entries' | 'expenses'>(
    initialTab === 'invoices' ||
      initialTab === 'payments' ||
      initialTab === 'gl_accounts' ||
      initialTab === 'gl_entries' ||
      initialTab === 'expenses'
      ? initialTab
      : 'overview'
  );
  const [data, setData] = useState<FinanceData | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [invLines, setInvLines] = useState<DocumentLineItem[]>([]);
  const [invNotes, setInvNotes] = useState('');
  const [invSaveState, setInvSaveState] = useState<'saved' | 'unsaved' | 'saving'>('saved');
  const [printDoc, setPrintDoc] = useState<PrintableDocumentData | null>(null);
  const [pendingInvAction, setPendingInvAction] = useState<{
    type: 'reopen' | 'credit-note';
    invoice: Invoice;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [invModal, setInvModal] = useState(false);
  const [invForm, setInvForm] = useState({ clientId: 1, dueDate: '2027-01-15', notes: '' });
  const [newInvLines, setNewInvLines] = useState<DocumentLineItem[]>(() => [
    createBlankLineItem(fiscalConfig.taxRatePct),
  ]);
  const [expModal, setExpModal] = useState(false);
  const [expForm, setExpForm] = useState({ category: 'Operations', description: '', amount: 1200 });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [fin, cl, pr, sv] = await Promise.all([
        api<FinanceData>('/api/finance'),
        api<Client[]>('/api/clients'),
        api<Product[]>('/api/products'),
        api<ServiceItem[]>('/api/services'),
      ]);
      setData(fin);
      setClients(cl);
      setProducts(pr);
      setServices(sv);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const qTab = searchParams.get('tab');
    const qInvoiceId = Number(searchParams.get('invoiceId'));
    if (
      qTab === 'invoices' ||
      qTab === 'payments' ||
      qTab === 'gl_accounts' ||
      qTab === 'gl_entries' ||
      qTab === 'expenses' ||
      qTab === 'overview'
    ) {
      setTab(qTab);
    }
    if (qInvoiceId && data?.invoices) {
      const match = data.invoices.find((i) => i.id === qInvoiceId);
      if (match) {
        setTab('invoices');
        setSelectedInvoice(match);
        setInvLines(buildFallbackInvoiceLines(match, fiscalConfig.taxRatePct));
        setInvNotes(match.notes || '');
        setInvSaveState('saved');
        setSearchParams({}, { replace: true });
      }
    }
  }, [searchParams, setSearchParams, data?.invoices, fiscalConfig.taxRatePct]);

  const openInvoiceObject = (inv: Invoice) => {
    setSelectedInvoice(inv);
    setInvLines(buildFallbackInvoiceLines(inv, fiscalConfig.taxRatePct));
    setInvNotes(inv.notes || '');
    setInvSaveState('saved');
  };

  const markPaid = async (id: number) => {
    const updated = await api<Invoice>(`/api/finance/invoices/${id}/pay`, { method: 'POST' });
    showToast('Invoice marked as Paid & payment recorded', 'success');
    if (selectedInvoice?.id === id) setSelectedInvoice(updated);
    await load();
  };

  const saveInvoiceDetails = async () => {
    if (!selectedInvoice) return;
    setInvSaveState('saving');
    try {
      const totals = computeLineItemTotals(invLines);
      const updated = await api<Invoice>(`/api/finance/invoices/${selectedInvoice.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          lineItems: invLines,
          notes: invNotes,
          amount: totals.grandTotal,
        }),
      });
      setSelectedInvoice(updated);
      setInvSaveState('saved');
      showToast(`Saved ${updated.invoiceNumber}`, 'success');
      await load();
    } catch (err: any) {
      setInvSaveState('unsaved');
      showToast(err.message || 'Failed to save invoice', 'error');
    }
  };

  const executeInvoiceAction = async () => {
    if (!pendingInvAction) return;
    setActionBusy(true);
    try {
      if (pendingInvAction.type === 'reopen') {
        const updated = await api<Invoice>(
          `/api/finance/invoices/${pendingInvAction.invoice.id}/reopen`,
          { method: 'POST' }
        );
        setSelectedInvoice(updated);
        setInvLines(buildFallbackInvoiceLines(updated, fiscalConfig.taxRatePct));
        setInvSaveState('saved');
        showToast(`${updated.invoiceNumber} reopened to Pending`, 'info');
      } else {
        const res = await api<{ original: Invoice; creditNote: Invoice }>(
          `/api/finance/invoices/${pendingInvAction.invoice.id}/credit-note`,
          { method: 'POST' }
        );
        setSelectedInvoice(res.creditNote);
        setInvLines(buildFallbackInvoiceLines(res.creditNote, fiscalConfig.taxRatePct));
        setInvNotes(res.creditNote.notes || '');
        setInvSaveState('saved');
        showToast(`Issued Credit Note ${res.creditNote.invoiceNumber}`, 'success');
      }
      setPendingInvAction(null);
      await load();
    } catch (err: any) {
      showToast(err.message || 'Action failed', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const createInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const totals = computeLineItemTotals(newInvLines);
    await api('/api/finance/invoices', {
      method: 'POST',
      body: JSON.stringify({
        clientId: invForm.clientId,
        dueDate: invForm.dueDate,
        notes: invForm.notes,
        lineItems: newInvLines,
        amount: totals.grandTotal,
        issueDate: new Date().toISOString().slice(0, 10),
        status: 'Pending',
      }),
    });
    showToast('Invoice created', 'success');
    setInvModal(false);
    setNewInvLines([createBlankLineItem(fiscalConfig.taxRatePct)]);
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

  const openPrintPreview = (inv: Invoice) => {
    const client = clients.find((c) => c.id === inv.clientId);
    setPrintDoc({
      documentType: inv.status === 'Credit Note' ? 'Credit Note' : 'Invoice',
      documentNumber: inv.invoiceNumber,
      status: inv.status,
      issueDate: inv.issueDate,
      dueDate: inv.dueDate,
      counterpartyLabel: 'Bill To',
      counterpartyName: client?.companyName || 'Client Account',
      counterpartyEmail: client?.contactEmail,
      notes: inv.notes,
      lineItems:
        selectedInvoice?.id === inv.id
          ? invLines
          : buildFallbackInvoiceLines(inv, fiscalConfig.taxRatePct),
      totalAmountOverride: inv.amount,
    });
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
        ['Date', 'Reference', 'Description', 'Debit Account', 'Credit Account', 'Amount', 'Status'],
        data.journalEntries.map((j) => [j.date, j.reference, j.description, j.debitAccount, j.creditAccount, j.amount, j.status || 'Posted'])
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
      render: (i) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="xs" onClick={() => openPrintPreview(i)} title="Print / PDF">
            <Printer className="w-3.5 h-3.5" />
          </Button>
          {i.status !== 'Paid' && i.status !== 'Credit Note' ? (
            <PermissionGate permission="postFinancials">
              <Button variant="secondary" size="xs" onClick={() => markPaid(i.id)}>
                Mark Paid
              </Button>
            </PermissionGate>
          ) : (
            <span className="text-xs text-[#6B7280] pl-1">{i.status === 'Credit Note' ? 'Credited' : 'Settled'}</span>
          )}
        </div>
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

  if (selectedInvoice) {
    const client = clients.find((c) => c.id === selectedInvoice.clientId);
    const isLocked = selectedInvoice.status === 'Paid' || selectedInvoice.status === 'Credit Note';
    const currentTotals = computeLineItemTotals(invLines);
    const smartButtons = [
      ...(selectedInvoice.sourceSalesOrderId
        ? [
            {
              id: 'so',
              label: 'Sales Order',
              count: `#${selectedInvoice.sourceSalesOrderId}`,
              icon: <ClipboardList className="w-3.5 h-3.5" />,
              onClick: () => navigate(`/sales-orders?id=${selectedInvoice.sourceSalesOrderId}`),
            },
          ]
        : []),
      {
        id: 'client',
        label: client?.companyName || 'Client Account',
        icon: <Users className="w-3.5 h-3.5" />,
        onClick: () => navigate('/clients'),
      },
    ];

    return (
      <>
        <ErpObjectPage
          documentId={selectedInvoice.invoiceNumber}
          title={`${client?.companyName || 'Client Billing'} — ${selectedInvoice.invoiceNumber}`}
          status={selectedInvoice.status}
          onBack={() => setSelectedInvoice(null)}
          lifecycleStages={
            selectedInvoice.status === 'Credit Note'
              ? ['Issued', 'Credit Note']
              : ['Draft', 'Pending', 'Paid']
          }
          currentStage={selectedInvoice.status}
          saveState={invSaveState}
          smartButtons={smartButtons}
          lockedBanner={
            isLocked
              ? {
                  title: `${selectedInvoice.invoiceNumber} is ${selectedInvoice.status} (Immutable)`,
                  subtitle:
                    selectedInvoice.status === 'Credit Note'
                      ? 'Credit Notes are permanent ledger adjustments and cannot be edited.'
                      : 'Settled financial invoices are locked for audit integrity. Reopen or issue a Credit Note to adjust.',
                  actions: (
                    <PermissionGate permission="reversePosted">
                      <div className="flex items-center gap-2">
                        {selectedInvoice.status === 'Paid' && (
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={() => setPendingInvAction({ type: 'reopen', invoice: selectedInvoice })}
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Reopen to Pending
                          </Button>
                        )}
                        {selectedInvoice.status !== 'Credit Note' && (
                          <Button
                            variant="danger"
                            size="xs"
                            onClick={() => setPendingInvAction({ type: 'credit-note', invoice: selectedInvoice })}
                          >
                            <FileMinus className="w-3.5 h-3.5" /> Issue Credit Note
                          </Button>
                        )}
                      </div>
                    </PermissionGate>
                  ),
                }
              : undefined
          }
          facts={[
            { label: 'Client', value: client?.companyName || 'Client' },
            { label: 'Issue Date', value: selectedInvoice.issueDate },
            { label: 'Due Date', value: selectedInvoice.dueDate },
            {
              label: 'Document Total',
              value: formatCurrency(invLines.length > 0 ? currentTotals.grandTotal : selectedInvoice.amount),
            },
          ]}
          actions={
            <>
              <Button variant="secondary" size="sm" onClick={() => openPrintPreview(selectedInvoice)}>
                <Printer className="w-3.5 h-3.5" /> Print / PDF
              </Button>
              {!isLocked && invSaveState === 'unsaved' && (
                <Button variant="secondary" size="sm" onClick={saveInvoiceDetails}>
                  Save Changes
                </Button>
              )}
              {!isLocked && (
                <PermissionGate permission="postFinancials">
                  <Button variant="primary" size="sm" onClick={() => markPaid(selectedInvoice.id)}>
                    Mark Paid &amp; Post
                  </Button>
                </PermissionGate>
              )}
            </>
          }
          tabs={[
            {
              id: 'lines',
              label: 'Line Items',
              content: (
                <ErpLineItemGrid
                  items={invLines}
                  onChange={(next) => {
                    setInvLines(next);
                    setInvSaveState('unsaved');
                  }}
                  products={products}
                  services={services}
                  defaultTaxPct={fiscalConfig.taxRatePct}
                  readOnly={isLocked}
                />
              ),
            },
            {
              id: 'notes',
              label: 'Remittance & Notes',
              content: (
                <div className="space-y-3">
                  <label className="block text-xs text-[#9CA3AF]">Invoice Memo &amp; Payment Terms</label>
                  <textarea
                    rows={3}
                    disabled={isLocked}
                    value={invNotes}
                    onChange={(e) => {
                      setInvNotes(e.target.value);
                      setInvSaveState('unsaved');
                    }}
                  />
                </div>
              ),
            },
          ]}
          chatterEntries={[
            {
              id: `inv-${selectedInvoice.id}`,
              type: 'audit',
              author: 'Finance Ledger',
              timestamp: selectedInvoice.postedAt || selectedInvoice.issueDate,
              message: `Invoice ${selectedInvoice.invoiceNumber} status is ${selectedInvoice.status} (${formatCurrency(selectedInvoice.amount)}).`,
            },
          ]}
        />

        <DocumentPrintModal
          open={Boolean(printDoc)}
          onClose={() => setPrintDoc(null)}
          documentData={printDoc}
        />

        <ConfirmDialog
          open={Boolean(pendingInvAction)}
          title={
            pendingInvAction?.type === 'credit-note'
              ? `Issue Credit Note for ${pendingInvAction.invoice.invoiceNumber}?`
              : `Reopen ${pendingInvAction?.invoice.invoiceNumber}?`
          }
          description={
            pendingInvAction?.type === 'credit-note'
              ? 'Creates a negative Credit Note reversing the invoice value for audit-compliant accounting.'
              : 'Returns this Paid invoice back to Pending status so line items can be revised.'
          }
          confirmLabel={pendingInvAction?.type === 'credit-note' ? 'Issue Credit Note' : 'Reopen Invoice'}
          variant={pendingInvAction?.type === 'credit-note' ? 'danger' : 'primary'}
          loading={actionBusy}
          onConfirm={executeInvoiceAction}
          onCancel={() => setPendingInvAction(null)}
        />
      </>
    );
  }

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
          <Button
            variant="primary"
            onClick={() => {
              setNewInvLines([createBlankLineItem(fiscalConfig.taxRatePct)]);
              setInvModal(true);
            }}
          >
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
                  {data?.invoices.filter((i) => i.status !== 'Paid' && i.status !== 'Credit Note').length || 0} open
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

      {tab === 'invoices' && (
        <ErpListReport
          title="Invoices"
          subtitle="Click any invoice to inspect line items, lock status, Credit Notes, or Print/PDF."
          rows={data?.invoices || []}
          loading={loading}
          rowKey={(i) => i.id}
          columns={invoiceColumns}
          searchPlaceholder="Search invoice number or client..."
          searchPredicate={(i, q) =>
            i.invoiceNumber.toLowerCase().includes(q) ||
            (clients.find((c) => c.id === i.clientId)?.companyName || '').toLowerCase().includes(q)
          }
          savedViews={[
            { id: 'all', label: 'All', predicate: () => true },
            { id: 'open', label: 'Open', predicate: (i) => i.status !== 'Paid' && i.status !== 'Credit Note' },
            { id: 'paid', label: 'Paid', predicate: (i) => i.status === 'Paid' },
            { id: 'credit', label: 'Credit Notes', predicate: (i) => i.status === 'Credit Note' },
          ]}
          onRowClick={openInvoiceObject}
        />
      )}

      {tab === 'payments' && data && (
        <ErpListReport
          title="Payments Ledger"
          subtitle="Settled inbound client payments and transaction references."
          rows={data.payments}
          loading={loading}
          rowKey={(p) => p.id}
          columns={paymentColumns}
          searchPlaceholder="Search reference, method, or client..."
        />
      )}

      {tab === 'gl_accounts' && data && <GlAccountsTable accounts={data.glAccounts} />}
      {tab === 'gl_entries' && data && (
        <JournalEntriesTable entries={data.journalEntries} onReload={load} />
      )}

      {tab === 'expenses' && data && (
        <ErpListReport
          title="Operating Expenses"
          subtitle="Track operational spend, approvals, and category totals."
          rows={data.expenses}
          loading={loading}
          rowKey={(ex) => ex.id}
          columns={expenseColumns}
          searchPlaceholder="Search category or description..."
        />
      )}

      <DocumentPrintModal
        open={Boolean(printDoc)}
        onClose={() => setPrintDoc(null)}
        documentData={printDoc}
      />

      {invModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={createInvoice} className="glass-tier-2 max-w-3xl w-full max-h-[90vh] overflow-y-auto rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-[15px] font-semibold text-[#F3F4F6]">New Commercial Invoice</h3>
              <button type="button" onClick={() => setInvModal(false)} className="text-[#9CA3AF] hover:text-[#F3F4F6]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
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
                <label className="block mb-1">Due Date</label>
                <input type="date" value={invForm.dueDate} onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })} />
              </div>
              <div>
                <label className="block mb-1">Notes</label>
                <input placeholder="PO ref or terms..." value={invForm.notes} onChange={(e) => setInvForm({ ...invForm, notes: e.target.value })} />
              </div>
            </div>
            <ErpLineItemGrid
              items={newInvLines}
              onChange={setNewInvLines}
              products={products}
              services={services}
              defaultTaxPct={fiscalConfig.taxRatePct}
            />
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

interface CoaTreeRow {
  code: string;
  name: string;
  type: GlAccount['type'] | 'Group';
  balance: number;
  accountCount?: number;
}

const COA_GROUPS: GlAccount['type'][] = ['Asset', 'Liability', 'Equity', 'Revenue', 'Expense'];

const GlAccountsTable: React.FC<{ accounts: GlAccount[] }> = ({ accounts }) => {
  const treeNodes = useMemo<ErpTreeNode<CoaTreeRow>[]>(() => {
    const codeSet = new Set(accounts.map((a) => a.code));

    const buildAccountNode = (acc: GlAccount): ErpTreeNode<CoaTreeRow> => {
      const subs = accounts.filter((c) => c.parentCode === acc.code);
      const children = subs.map(buildAccountNode);
      const rolledBalance =
        children.length > 0
          ? acc.balance + children.reduce((s, c) => s + c.data.balance, 0)
          : acc.balance;
      return {
        id: acc.code,
        data: {
          code: acc.code,
          name: acc.name,
          type: acc.type,
          balance: rolledBalance,
          accountCount: children.length,
        },
        children: children.length > 0 ? children : undefined,
      };
    };

    return COA_GROUPS.map((groupType) => {
      const groupRoots = accounts.filter(
        (a) => a.type === groupType && (!a.parentCode || !codeSet.has(a.parentCode))
      );
      const children = groupRoots.map(buildAccountNode);
      const groupBalance = children.reduce((sum, n) => sum + n.data.balance, 0);
      return {
        id: `grp-${groupType}`,
        data: {
          code: groupType.toUpperCase().slice(0, 3),
          name: `${groupType} Accounts`,
          type: groupType,
          balance: groupBalance,
          accountCount: accounts.filter((a) => a.type === groupType).length,
        },
        children,
      };
    });
  }, [accounts]);

  const columns: ErpTreeColumn<CoaTreeRow>[] = [
    {
      key: 'name',
      label: 'Account Hierarchy',
      render: (node, depth, hasChildren) => (
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-xs text-[#9CA3AF] shrink-0">{node.data.code}</span>
          <span
            className={`truncate ${
              depth === 0 || hasChildren ? 'font-semibold text-[#F3F4F6]' : 'text-[#F3F4F6]'
            }`}
          >
            {node.data.name}
          </span>
          {depth === 0 && (
            <Badge tone="neutral">{node.data.accountCount || 0}</Badge>
          )}
        </div>
      ),
    },
    {
      key: 'type',
      label: 'Class',
      render: (node) => <Badge tone="neutral">{node.data.type}</Badge>,
    },
    {
      key: 'balance',
      label: 'Rolled-Up Balance',
      align: 'right',
      render: (node, depth) => (
        <span
          className={`font-mono tabular-nums ${
            depth === 0 ? 'font-semibold text-[#F3F4F6]' : 'font-medium text-[#F3F4F6]'
          }`}
        >
          {formatCurrency(node.data.balance)}
        </span>
      ),
    },
  ];

  return (
    <ErpTreeTable
      title="Chart of Accounts"
      subtitle="Hierarchical general ledger structure with rolled-up group and sub-account balances."
      nodes={treeNodes}
      columns={columns}
    />
  );
};

const JournalEntriesTable: React.FC<{ entries: JournalEntry[]; onReload?: () => Promise<void> | void }> = ({
  entries,
  onReload,
}) => {
  const { showToast } = useApp();
  const [pendingReverse, setPendingReverse] = useState<JournalEntry | null>(null);
  const [reversing, setReversing] = useState(false);

  const confirmReverse = async () => {
    if (!pendingReverse) return;
    setReversing(true);
    try {
      const res = await api<{ reversal: JournalEntry }>(
        `/api/finance/journal-entries/${pendingReverse.id}/reverse`,
        { method: 'POST' }
      );
      showToast(`Posted reversal ${res.reversal.reference} for ${pendingReverse.reference}`, 'success');
      setPendingReverse(null);
      await onReload?.();
    } catch (err: any) {
      showToast(err.message || 'Reversal failed', 'error');
    } finally {
      setReversing(false);
    }
  };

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
    {
      key: 'status',
      label: 'Status',
      sortValue: (j) => j.status || 'Posted',
      render: (j) => <Badge status={j.status || 'Posted'}>{j.status || 'Posted'}</Badge>,
    },
    {
      key: 'action',
      label: 'Action',
      align: 'right',
      render: (j) =>
        j.status === 'Reversed' ? (
          <span className="text-xs text-[#6B7280]">Reversed</span>
        ) : (
          <PermissionGate permission="reversePosted">
            <Button variant="secondary" size="xs" onClick={() => setPendingReverse(j)}>
              <RotateCcw className="w-3 h-3" /> Reverse
            </Button>
          </PermissionGate>
        ),
    },
  ];

  return (
    <>
      <ErpListReport
        title="Journal Entries"
        subtitle="Immutable double-entry ledger postings with audit-safe reversal entries."
        rows={entries}
        rowKey={(j) => j.id}
        columns={columns}
        searchPlaceholder="Search reference or memo..."
      />

      <ConfirmDialog
        open={Boolean(pendingReverse)}
        title={`Reverse journal entry ${pendingReverse?.reference}?`}
        description="Posted journal entries cannot be edited or deleted. Reversing creates an equal and opposite balancing entry in the ledger."
        confirmLabel="Post Reversal"
        variant="danger"
        loading={reversing}
        onConfirm={confirmReverse}
        onCancel={() => setPendingReverse(null)}
      />
    </>
  );
};

export const GeneralLedgerPage: React.FC = () => {
  const { showToast, companyName } = useApp();
  const [data, setData] = useState<FinanceData | null>(null);
  const [description, setDescription] = useState('');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [lines, setLines] = useState<JournalLineItem[]>(() => [
    createBlankJournalLine(),
    createBlankJournalLine(),
  ]);

  const load = useCallback(async () => setData(await api<FinanceData>('/api/finance')), []);
  useEffect(() => {
    load();
  }, [load]);

  const totalDebit = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const isBalanced = totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 0.01;

  const postEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isBalanced) {
      showToast('Total Debits must equal Total Credits before posting.', 'warning');
      return;
    }
    try {
      await api('/api/finance/journal-entries', {
        method: 'POST',
        body: JSON.stringify({
          description: description.trim(),
          date: entryDate,
          lines,
        }),
      });
      showToast('Balanced journal entry posted', 'success');
      setDescription('');
      setLines([createBlankJournalLine(), createBlankJournalLine()]);
      await load();
    } catch (err: any) {
      showToast(err.message || 'Failed to post entry', 'error');
    }
  };

  const exportLedgerCsv = () => {
    if (!data) return;
    downloadCsv(
      'general_ledger_entries.csv',
      ['Date', 'Reference', 'Description', 'Debit Account', 'Credit Account', 'Amount', 'Status'],
      data.journalEntries.map((j) => [j.date, j.reference, j.description, j.debitAccount, j.creditAccount, j.amount, j.status || 'Posted'])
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
            Double-entry bookkeeping chart of accounts and balanced journal postings.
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

      <PermissionGate
        permission="postFinancials"
        fallback={
          <RestrictedNotice
            title="Journal Posting Restricted"
            description="Only Finance, Manager, or CEO roles can post new General Ledger journal entries."
          />
        }
      >
        <form onSubmit={postEntry} className="space-y-3">
          <div className="glass-tier-1 rounded-[10px] p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block mb-1 text-xs">Journal Description / Memo</label>
              <input
                required
                placeholder="e.g. Monthly depreciation accrual"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div>
              <label className="block mb-1 text-xs">Posting Date</label>
              <input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="primary" disabled={!isBalanced || !description.trim()}>
                Post Journal Entry
              </Button>
            </div>
          </div>

          {data && (
            <ErpJournalLineGrid
              lines={lines}
              onChange={setLines}
              accounts={data.glAccounts}
            />
          )}
        </form>
      </PermissionGate>

      {data && <GlAccountsTable accounts={data.glAccounts} />}
      {data && <JournalEntriesTable entries={data.journalEntries} onReload={load} />}
    </div>
  );
};
