import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CalendarRange,
  ClipboardList,
  List,
  Printer,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import { api, formatCurrency } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Badge, Button } from '../components/ui/Primitives';
import { ConfirmDialog, PermissionGate } from '../components/ui/StateComponents';
import { ErpListReport, type ErpColumn } from '../components/erp/ErpListReport';
import { ErpObjectPage } from '../components/erp/ErpObjectPage';
import {
  ErpLineItemGrid,
  computeLineItemTotals,
  createBlankLineItem,
} from '../components/erp/ErpLineItemGrid';
import { ErpTimelineGrid, type TimelineRow } from '../components/erp/ErpTimelineGrid';
import { DocumentPrintModal, type PrintableDocumentData } from '../components/erp/DocumentPrintModal';
import type {
  Client,
  Contract,
  DocumentLineItem,
  Employee,
  Product,
  Project,
  Quote,
  ServiceItem,
  TimeEntry,
} from '../../server/types';

export const ServicesPage: React.FC = () => {
  const { showToast } = useApp();
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Partial<ServiceItem>>({
    category: 'Consulting',
    ratePerHour: 120,
    typicalDurationDays: '5-10',
    sla: 'Standard SLA',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setServices(await api<ServiceItem[]>('/api/services'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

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
        loading={loading}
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

function buildQuoteLines(q: Quote): DocumentLineItem[] {
  if (q.lineItems && q.lineItems.length > 0) return q.lineItems;
  return [
    {
      id: `qt-${q.id}-1`,
      sku: q.quoteNumber,
      description: q.title,
      quantity: 1,
      unitPrice: q.amount,
      discountPct: 0,
      taxPct: 0,
    },
  ];
}

export const QuotesPage: React.FC = () => {
  const { showToast, fiscalConfig } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedQuote, setSelectedQuote] = useState<Quote | null>(null);
  const [quoteLines, setQuoteLines] = useState<DocumentLineItem[]>([]);
  const [quoteNotes, setQuoteNotes] = useState('');
  const [quoteSaveState, setQuoteSaveState] = useState<'saved' | 'unsaved' | 'saving'>('saved');
  const [printDoc, setPrintDoc] = useState<PrintableDocumentData | null>(null);
  const [confirmReopen, setConfirmReopen] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ clientId: 1, title: '', validUntil: '2027-01-31', notes: '' });
  const [newQuoteLines, setNewQuoteLines] = useState<DocumentLineItem[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [q, c, p, s] = await Promise.all([
        api<Quote[]>('/api/quotes'),
        api<Client[]>('/api/clients'),
        api<Product[]>('/api/products'),
        api<ServiceItem[]>('/api/services'),
      ]);
      setQuotes(q);
      setClients(c);
      setProducts(p);
      setServices(s);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setNewQuoteLines([createBlankLineItem(fiscalConfig.taxRatePct)]);
      setOpen(true);
      setSearchParams({}, { replace: true });
      return;
    }

    const qId = Number(searchParams.get('id'));
    if (qId && quotes.length > 0) {
      const match = quotes.find((q) => q.id === qId);
      if (match) {
        setSelectedQuote(match);
        setQuoteLines(buildQuoteLines(match));
        setQuoteNotes(match.notes || '');
        setQuoteSaveState('saved');
        setSearchParams({}, { replace: true });
      }
    }
  }, [searchParams, setSearchParams, quotes, fiscalConfig.taxRatePct]);

  const openQuoteObject = (q: Quote) => {
    setSelectedQuote(q);
    setQuoteLines(buildQuoteLines(q));
    setQuoteNotes(q.notes || '');
    setQuoteSaveState('saved');
  };

  const convert = async (id: number) => {
    const res = await api<{ quote: Quote; salesOrder: { id: number; soNumber: string } }>(
      `/api/quotes/${id}/convert`,
      { method: 'POST' }
    );
    if (selectedQuote?.id === id) setSelectedQuote(res.quote);
    await load();
    showToast(`Converted to Sales Order ${res.salesOrder.soNumber}`, 'success', {
      actionLabel: 'Open Order',
      onAction: () => navigate(`/sales-orders?id=${res.salesOrder.id}`),
    });
  };

  const saveQuoteEdits = async () => {
    if (!selectedQuote) return;
    setQuoteSaveState('saving');
    try {
      const totals = computeLineItemTotals(quoteLines);
      const updated = await api<Quote>(`/api/quotes/${selectedQuote.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          lineItems: quoteLines,
          notes: quoteNotes,
          amount: totals.grandTotal,
        }),
      });
      setSelectedQuote(updated);
      setQuoteSaveState('saved');
      showToast(`Saved ${updated.quoteNumber}`, 'success');
      await load();
    } catch (err: any) {
      setQuoteSaveState('unsaved');
      showToast(err.message || 'Save failed', 'error');
    }
  };

  const handleReopenQuote = async () => {
    if (!selectedQuote) return;
    setActionBusy(true);
    try {
      const updated = await api<Quote>(`/api/quotes/${selectedQuote.id}/reopen`, {
        method: 'POST',
      });
      setSelectedQuote(updated);
      setConfirmReopen(false);
      showToast(`${updated.quoteNumber} reopened to Draft`, 'info');
      await load();
    } catch (err: any) {
      showToast(err.message || 'Reopen failed', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const totals = computeLineItemTotals(newQuoteLines);
    await api('/api/quotes', {
      method: 'POST',
      body: JSON.stringify({
        clientId: form.clientId,
        title: form.title,
        validUntil: form.validUntil,
        notes: form.notes,
        lineItems: newQuoteLines,
        amount: totals.grandTotal,
        status: 'Sent',
      }),
    });
    showToast('Quote created', 'success');
    setOpen(false);
    await load();
  };

  const openPrintQuote = (q: Quote) => {
    const client = clients.find((c) => c.id === q.clientId);
    setPrintDoc({
      documentType: 'Quote',
      documentNumber: q.quoteNumber,
      status: q.status,
      issueDate: new Date().toISOString().slice(0, 10),
      dueDate: q.validUntil,
      counterpartyLabel: 'Prepared For',
      counterpartyName: client?.companyName || 'Client',
      counterpartyEmail: client?.contactEmail,
      notes: q.notes,
      lineItems: selectedQuote?.id === q.id ? quoteLines : buildQuoteLines(q),
      totalAmountOverride: q.amount,
    });
  };

  if (selectedQuote) {
    const client = clients.find((c) => c.id === selectedQuote.clientId);
    const isLocked = selectedQuote.status === 'Converted' || selectedQuote.status === 'Accepted';
    const totals = computeLineItemTotals(quoteLines);

    return (
      <>
        <ErpObjectPage
          documentId={selectedQuote.quoteNumber}
          title={selectedQuote.title}
          status={selectedQuote.status}
          onBack={() => setSelectedQuote(null)}
          lifecycleStages={['Draft', 'Sent', 'Accepted', 'Converted']}
          currentStage={selectedQuote.status}
          saveState={quoteSaveState}
          smartButtons={[
            ...(selectedQuote.convertedSalesOrderId
              ? [
                  {
                    id: 'so',
                    label: 'Sales Order',
                    count: `#${selectedQuote.convertedSalesOrderId}`,
                    icon: <ClipboardList className="w-3.5 h-3.5" />,
                    onClick: () =>
                      navigate(`/sales-orders?id=${selectedQuote.convertedSalesOrderId}`),
                  },
                ]
              : []),
            {
              id: 'client',
              label: client?.companyName || 'Client Account',
              icon: <Users className="w-3.5 h-3.5" />,
              onClick: () => navigate('/clients'),
            },
          ]}
          lockedBanner={
            isLocked
              ? {
                  title: `${selectedQuote.quoteNumber} is ${selectedQuote.status} (Read-Only)`,
                  subtitle: 'Accepted or converted quotes are locked for commercial consistency. Reopen to revise.',
                  actions: (
                    <PermissionGate permission="reversePosted">
                      <Button variant="secondary" size="xs" onClick={() => setConfirmReopen(true)}>
                        <RotateCcw className="w-3.5 h-3.5" /> Reopen Quote
                      </Button>
                    </PermissionGate>
                  ),
                }
              : undefined
          }
          facts={[
            { label: 'Client Account', value: client?.companyName || 'Client' },
            {
              label: 'Quote Total',
              value: formatCurrency(quoteLines.length > 0 ? totals.grandTotal : selectedQuote.amount),
            },
            { label: 'Valid Until', value: selectedQuote.validUntil },
            { label: 'Contact', value: client?.contactEmail || '—' },
          ]}
          actions={
            <>
              <Button variant="secondary" size="sm" onClick={() => openPrintQuote(selectedQuote)}>
                <Printer className="w-3.5 h-3.5" /> Print / PDF
              </Button>
              {!isLocked && quoteSaveState === 'unsaved' && (
                <Button variant="secondary" size="sm" onClick={saveQuoteEdits}>
                  Save Lines
                </Button>
              )}
              {selectedQuote.status !== 'Converted' && (
                <Button variant="primary" size="sm" onClick={() => convert(selectedQuote.id)}>
                  Convert to Sales Order <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              )}
            </>
          }
          tabs={[
            {
              id: 'lines',
              label: 'Line Items',
              content: (
                <ErpLineItemGrid
                  items={quoteLines}
                  onChange={(next) => {
                    setQuoteLines(next);
                    setQuoteSaveState('unsaved');
                  }}
                  products={products}
                  services={services}
                  defaultTaxPct={fiscalConfig.taxRatePct}
                  readOnly={isLocked}
                />
              ),
            },
            {
              id: 'summary',
              label: 'Commercial Terms',
              content: (
                <div className="space-y-2">
                  <label className="block text-xs text-[#9CA3AF]">Commercial Terms &amp; Notes</label>
                  <textarea
                    rows={3}
                    disabled={isLocked}
                    value={quoteNotes}
                    onChange={(e) => {
                      setQuoteNotes(e.target.value);
                      setQuoteSaveState('unsaved');
                    }}
                    placeholder="Standard ApexTek commercial terms and net-30 payment schedule."
                  />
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

        <DocumentPrintModal
          open={Boolean(printDoc)}
          onClose={() => setPrintDoc(null)}
          documentData={printDoc}
        />

        <ConfirmDialog
          open={confirmReopen}
          title={`Reopen Quote ${selectedQuote.quoteNumber}?`}
          description="Reopening sets the quote back to Draft so proposal line items and pricing can be edited."
          confirmLabel="Reopen Quote"
          variant="primary"
          loading={actionBusy}
          onConfirm={handleReopenQuote}
          onCancel={() => setConfirmReopen(false)}
        />
      </>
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
      render: (q) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="xs" onClick={() => openPrintQuote(q)} title="Print / PDF">
            <Printer className="w-3.5 h-3.5" />
          </Button>
          {q.status !== 'Converted' ? (
            <Button variant="secondary" size="xs" onClick={() => convert(q.id)}>
              Convert to SO <ArrowRight className="w-3 h-3" />
            </Button>
          ) : (
            <span className="text-xs text-[#6B7280] pl-1">Converted</span>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <ErpListReport
        title="Quotes"
        subtitle="Create client proposals, edit itemized lines, and convert to sales orders"
        rows={quotes}
        loading={loading}
        rowKey={(q) => q.id}
        columns={columns}
        searchPlaceholder="Search quote #, title, client..."
        savedViews={[
          { id: 'all', label: 'All Quotes', predicate: () => true },
          { id: 'open', label: 'Open', predicate: (q) => q.status !== 'Converted' && q.status !== 'Declined' },
          { id: 'converted', label: 'Converted', predicate: (q) => q.status === 'Converted' },
        ]}
        primaryAction={{
          label: 'New Quote',
          onClick: () => {
            setNewQuoteLines([createBlankLineItem(fiscalConfig.taxRatePct)]);
            setOpen(true);
          },
        }}
        onRowClick={openQuoteObject}
      />

      <DocumentPrintModal
        open={Boolean(printDoc)}
        onClose={() => setPrintDoc(null)}
        documentData={printDoc}
      />

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={save} className="glass-tier-2 max-w-3xl w-full max-h-[90vh] overflow-y-auto rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-sm font-semibold text-[#F3F4F6]">New Commercial Quote</h3>
              <button type="button" onClick={() => setOpen(false)} className="text-[#9CA3AF] hover:text-[#F3F4F6]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block mb-1">Client</label>
                <select value={form.clientId} onChange={(e) => setForm({ ...form, clientId: Number(e.target.value) })}>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
                </select>
              </div>
              <div>
                <label className="block mb-1">Quote Title</label>
                <input required placeholder="Proposal Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div>
                <label className="block mb-1">Valid Until</label>
                <input type="date" value={form.validUntil} onChange={(e) => setForm({ ...form, validUntil: e.target.value })} />
              </div>
            </div>
            <ErpLineItemGrid
              items={newQuoteLines}
              onChange={setNewQuoteLines}
              products={products}
              services={services}
              defaultTaxPct={fiscalConfig.taxRatePct}
            />
            <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.08]">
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
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ clientId: 1, title: '', value: 50000, startDate: '2026-12-01', endDate: '2027-12-01' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ct, cl] = await Promise.all([api<Contract[]>('/api/contracts'), api<Client[]>('/api/clients')]);
      setContracts(ct);
      setClients(cl);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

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
        loading={loading}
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
  useEffect(() => {
    load();
  }, [load]);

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
  const navigate = useNavigate();
  const [viewMode, setViewMode] = useState<'timeline' | 'table'>('timeline');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);

  useEffect(() => {
    Promise.all([api<Employee[]>('/api/employees'), api<{ projects: Project[] }>('/api/projects')]).then(([e, p]) => {
      setEmployees(e.slice(0, 14));
      setProjects(p.projects);
    });
  }, []);

  const timelineRows = useMemo<TimelineRow[]>(
    () =>
      employees.map((emp) => {
        const assigned = projects.filter((p) => p.assignedEmployeeIds.includes(emp.id));
        const util = assigned.length * 45 + (assigned.length > 0 ? 25 : 0);
        return {
          id: emp.id,
          title: emp.fullName,
          subtitle: `${emp.position} · ${emp.department}`,
          utilizationPct: util,
          bars: assigned.map((proj) => ({
            id: `${emp.id}-${proj.id}`,
            label: proj.name,
            startDate: proj.startDate,
            endDate: proj.endDate,
            utilizationPct: Math.round(util / Math.max(1, assigned.length)),
            tone: util > 100 ? 'danger' : util > 85 ? 'warning' : 'info',
          })),
        };
      }),
    [employees, projects]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Resource Planning</h1>
          <p className="text-[13px] text-[#9CA3AF] mt-0.5">
            Allocate engineering and consulting capacity across active project timelines.
          </p>
        </div>
        <div className="inline-flex rounded-md border border-white/[0.08] bg-[#141820] p-0.5 self-start">
          <button
            type="button"
            onClick={() => setViewMode('timeline')}
            className={`inline-flex items-center gap-1.5 rounded-[5px] px-2.5 py-1 text-xs font-medium ${
              viewMode === 'timeline' ? 'bg-[#222834] text-[#F3F4F6]' : 'text-[#9CA3AF]'
            }`}
          >
            <CalendarRange className="w-3.5 h-3.5" /> Capacity Timeline
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 rounded-[5px] px-2.5 py-1 text-xs font-medium ${
              viewMode === 'table' ? 'bg-[#222834] text-[#F3F4F6]' : 'text-[#9CA3AF]'
            }`}
          >
            <List className="w-3.5 h-3.5" /> Matrix
          </button>
        </div>
      </div>

      {viewMode === 'timeline' ? (
        <ErpTimelineGrid
          title="Staff Allocation & Capacity Schedule"
          subtitle="14-day rolling resource schedule · Overbooked (>100%) staff are highlighted"
          rows={timelineRows}
          onBarClick={() => navigate('/projects')}
        />
      ) : (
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
                const util = Math.min(125, assigned.length * 45 + (assigned.length > 0 ? 25 : 0));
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
                          <div
                            className={`h-full ${util > 100 ? 'bg-[#EF4444]' : util > 85 ? 'bg-[#FBBF24]' : 'bg-[#34D399]'}`}
                            style={{ width: `${Math.min(100, util)}%` }}
                          />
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
      )}
    </div>
  );
};
