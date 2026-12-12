import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Trash2, X } from 'lucide-react';
import { api, formatCurrency } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Badge, Button } from '../components/ui/Primitives';
import { ErpListReport, type ErpColumn } from '../components/erp/ErpListReport';
import { ErpDrawer } from '../components/erp/ErpDrawer';
import type { Client, CrmDeal } from '../../server/types';

export const ClientsPage: React.FC = () => {
  const { showToast } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Client>>({});

  const load = useCallback(async () => {
    try {
      setClients(await api<Client[]>('/api/clients'));
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setEditing({ companyName: '', industry: 'Technology', contactName: '', contactEmail: '', annualContractValue: 25000 });
      setModalOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const saveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing.id) {
        await api(`/api/clients/${editing.id}`, { method: 'PUT', body: JSON.stringify(editing) });
        showToast('Client updated', 'success');
      } else {
        await api('/api/clients', { method: 'POST', body: JSON.stringify(editing) });
        showToast('Client added', 'success');
      }
      setModalOpen(false);
      await load();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const deleteClient = async (id: number) => {
    await api(`/api/clients/${id}`, { method: 'DELETE' });
    showToast('Client removed', 'success');
    if (selectedClient?.id === id) setSelectedClient(null);
    await load();
  };

  const columns: ErpColumn<Client>[] = [
    { key: 'code', label: 'Code', sortValue: (c) => c.clientCode, render: (c) => <span className="font-mono text-xs text-[#9CA3AF]">{c.clientCode}</span> },
    { key: 'company', label: 'Company', sortValue: (c) => c.companyName, render: (c) => <span className="font-semibold text-[#F3F4F6]">{c.companyName}</span> },
    { key: 'industry', label: 'Industry', render: (c) => <Badge tone="neutral">{c.industry}</Badge> },
    {
      key: 'contact',
      label: 'Primary Contact',
      render: (c) => (
        <div>
          <div className="text-[13px] text-[#F3F4F6]">{c.contactName}</div>
          <div className="text-[11px] text-[#6B7280]">{c.contactEmail}</div>
        </div>
      ),
    },
    {
      key: 'acv',
      label: 'Annual Value',
      align: 'right',
      sortValue: (c) => c.annualContractValue,
      render: (c) => <span className="font-mono font-medium text-[#F3F4F6]">{formatCurrency(c.annualContractValue)}</span>,
    },
    { key: 'status', label: 'Status', render: (c) => <Badge status={c.status}>{c.status}</Badge> },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (c) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setEditing(c);
              setModalOpen(true);
            }}
          >
            Edit
          </Button>
          <Button variant="ghost" size="xs" onClick={() => deleteClient(c.id)} className="text-[#F87171]">
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const drawerIndex = selectedClient ? clients.findIndex((c) => c.id === selectedClient.id) : -1;

  return (
    <div>
      <ErpListReport
        title="Clients"
        subtitle="Manage customer accounts, primary contacts, and annual contract value"
        rows={clients}
        rowKey={(c) => c.id}
        columns={columns}
        searchPlaceholder="Search company, industry, contact..."
        savedViews={[
          { id: 'all', label: 'All Accounts', predicate: () => true },
          { id: 'active', label: 'Active', predicate: (c) => c.status === 'active' },
          { id: 'prospect', label: 'Prospects', predicate: (c) => c.status === 'prospect' },
        ]}
        primaryAction={{
          label: 'New Client',
          onClick: () => {
            setEditing({ companyName: '', industry: 'Technology', contactName: '', contactEmail: '', annualContractValue: 25000 });
            setModalOpen(true);
          },
        }}
        onRowClick={(c) => setSelectedClient(c)}
      />

      <ErpDrawer
        open={Boolean(selectedClient)}
        onClose={() => setSelectedClient(null)}
        title={selectedClient?.companyName || ''}
        subtitle={selectedClient ? `${selectedClient.clientCode} · ${selectedClient.industry}` : undefined}
        status={selectedClient?.status}
        hasPrev={drawerIndex > 0}
        hasNext={drawerIndex >= 0 && drawerIndex < clients.length - 1}
        onPrev={() => drawerIndex > 0 && setSelectedClient(clients[drawerIndex - 1])}
        onNext={() => drawerIndex < clients.length - 1 && setSelectedClient(clients[drawerIndex + 1])}
        footer={
          selectedClient && (
            <>
              <Button variant="danger" size="sm" onClick={() => deleteClient(selectedClient.id)}>
                <Trash2 className="w-3.5 h-3.5" /> Remove
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setEditing(selectedClient);
                  setModalOpen(true);
                }}
              >
                Edit Account
              </Button>
            </>
          )
        }
      >
        {selectedClient && (
          <div className="space-y-3">
            <div className="rounded-md border border-white/[0.07] bg-[#141820] p-3">
              <div className="text-[11px] uppercase text-[#6B7280]">Annual Contract Value</div>
              <div className="text-xl font-semibold tabular-nums text-[#F3F4F6] mt-0.5">
                {formatCurrency(selectedClient.annualContractValue)}
              </div>
            </div>
            <div className="rounded-md border border-white/[0.07] bg-[#141820] p-3 space-y-1">
              <div className="text-[11px] uppercase text-[#6B7280]">Contact Details</div>
              <div className="text-xs font-medium text-[#F3F4F6]">{selectedClient.contactName}</div>
              <div className="text-xs text-[#9CA3AF]">{selectedClient.contactEmail}</div>
            </div>
            <div className="rounded-md border border-white/[0.07] bg-[#141820] p-3 space-y-1">
              <div className="text-[11px] uppercase text-[#6B7280]">Subscribed Services &amp; Products</div>
              <div className="text-xs text-[#9CA3AF]">{selectedClient.servicesSubscribed || 'None listed'}</div>
              <div className="text-xs text-[#9CA3AF]">{selectedClient.primaryProductsPurchased || ''}</div>
            </div>
          </div>
        )}
      </ErpDrawer>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={saveClient} className="glass-tier-2 max-w-lg w-full rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F3F4F6]">{editing.id ? 'Edit Client' : 'New Client'}</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-[#9CA3AF] hover:text-[#F3F4F6]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block mb-1">Company Name</label>
                <input required value={editing.companyName || ''} onChange={(e) => setEditing({ ...editing, companyName: e.target.value })} />
              </div>
              <div>
                <label className="block mb-1">Industry</label>
                <input value={editing.industry || ''} onChange={(e) => setEditing({ ...editing, industry: e.target.value })} />
              </div>
              <div>
                <label className="block mb-1">Annual Contract Value ($)</label>
                <input type="number" value={editing.annualContractValue ?? 0} onChange={(e) => setEditing({ ...editing, annualContractValue: Number(e.target.value) })} />
              </div>
              <div>
                <label className="block mb-1">Contact Name</label>
                <input value={editing.contactName || ''} onChange={(e) => setEditing({ ...editing, contactName: e.target.value })} />
              </div>
              <div>
                <label className="block mb-1">Contact Email</label>
                <input type="email" value={editing.contactEmail || ''} onChange={(e) => setEditing({ ...editing, contactEmail: e.target.value })} />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Save Client</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

const STAGES: { key: string; value: CrmDeal['stage'] }[] = [
  { key: 'Lead', value: 'lead' },
  { key: 'Qualified', value: 'qualified' },
  { key: 'Proposal', value: 'proposal' },
  { key: 'Negotiation', value: 'negotiation' },
  { key: 'Won', value: 'won' },
  { key: 'Lost', value: 'lost' },
];

export const CrmPipelinePage: React.FC = () => {
  const { showToast } = useApp();
  const [deals, setDeals] = useState<CrmDeal[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<Partial<CrmDeal>>({});

  const load = useCallback(async () => {
    try {
      const [d, c] = await Promise.all([api<CrmDeal[]>('/api/crm/deals'), api<Client[]>('/api/clients')]);
      setDeals(d);
      setClients(c);
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const getClientName = (id: number | null) => clients.find((c) => c.id === id)?.companyName || 'Unassigned';

  const changeStage = async (deal: CrmDeal, stage: CrmDeal['stage']) => {
    await api(`/api/crm/deals/${deal.id}`, { method: 'PUT', body: JSON.stringify({ stage }) });
    showToast(`Moved "${deal.title}" to ${stage}`, 'success');
    await load();
  };

  const saveDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingDeal.id) {
      await api(`/api/crm/deals/${editingDeal.id}`, { method: 'PUT', body: JSON.stringify(editingDeal) });
      showToast('Deal updated', 'success');
    } else {
      await api('/api/crm/deals', { method: 'POST', body: JSON.stringify(editingDeal) });
      showToast('Deal created', 'success');
    }
    setModalOpen(false);
    await load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">CRM Pipeline</h1>
          <p className="text-[13px] text-[#9CA3AF] mt-0.5">Track opportunities from lead qualification to close.</p>
        </div>
        <Button
          variant="primary"
          onClick={() => {
            setEditingDeal({ title: '', clientId: clients[0]?.id ?? null, amount: 25000, probability: 0.4, stage: 'lead', expectedCloseDate: '2027-01-30', notes: '' });
            setModalOpen(true);
          }}
        >
          <Plus className="w-4 h-4" /> New Deal
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {STAGES.map((stage) => {
          const stageDeals = deals.filter((d) => d.stage === stage.value);
          const total = stageDeals.reduce((s, d) => s + d.amount, 0);
          return (
            <div key={stage.value} className="glass-tier-1 rounded-[10px] flex flex-col max-h-[72vh] overflow-hidden">
              <div className="px-3 py-2.5 border-b border-white/[0.07] flex justify-between items-center bg-[#141820]">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">{stage.key}</div>
                  <div className="text-[11px] font-mono text-[#6B7280]">{stageDeals.length} deal(s)</div>
                </div>
                {total > 0 && <div className="text-xs font-mono font-semibold tabular-nums text-[#F3F4F6]">{formatCurrency(total)}</div>}
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-2">
                {stageDeals.length === 0 ? (
                  <div className="text-xs text-[#6B7280] py-6 text-center">No deals</div>
                ) : (
                  stageDeals.map((deal) => (
                    <div key={deal.id} className="p-2.5 rounded-md border border-white/[0.07] bg-[#141820] space-y-1.5 hover:border-white/[0.15]">
                      <div className="flex justify-between items-start gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#F3F4F6] truncate">{deal.title}</div>
                          <div className="text-[11px] text-[#9CA3AF] truncate">{getClientName(deal.clientId)}</div>
                        </div>
                        <div className="text-xs font-mono font-semibold tabular-nums text-[#F3F4F6] shrink-0">
                          {formatCurrency(deal.amount)}
                        </div>
                      </div>
                      <div className="flex justify-between text-[11px] font-mono text-[#6B7280]">
                        <span>{Math.round(deal.probability * 100)}%</span>
                        <span>{deal.expectedCloseDate}</span>
                      </div>
                      <div className="flex justify-between items-center pt-1 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDeal(deal);
                            setModalOpen(true);
                          }}
                          className="text-[11px] text-[#3B82F6] hover:underline"
                        >
                          Edit
                        </button>
                        <select
                          value={deal.stage}
                          onChange={(e) => changeStage(deal, e.target.value as CrmDeal['stage'])}
                          className="h-6 text-[11px] py-0 px-1.5 w-auto"
                        >
                          {STAGES.map((s) => (
                            <option key={s.value} value={s.value}>{s.key}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={saveDeal} className="glass-tier-2 max-w-lg w-full rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#F3F4F6]">{editingDeal.id ? 'Edit Deal' : 'New Deal'}</h3>
            <div>
              <label className="block mb-1">Title</label>
              <input required value={editingDeal.title || ''} onChange={(e) => setEditingDeal({ ...editingDeal, title: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block mb-1">Client</label>
                <select value={editingDeal.clientId ?? ''} onChange={(e) => setEditingDeal({ ...editingDeal, clientId: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">Select client...</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.companyName}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block mb-1">Stage</label>
                <select value={editingDeal.stage || 'lead'} onChange={(e) => setEditingDeal({ ...editingDeal, stage: e.target.value as CrmDeal['stage'] })}>
                  {STAGES.map((s) => (
                    <option key={s.value} value={s.value}>{s.key}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block mb-1">Amount ($)</label>
                <input type="number" value={editingDeal.amount ?? 0} onChange={(e) => setEditingDeal({ ...editingDeal, amount: Number(e.target.value) })} />
              </div>
              <div>
                <label className="block mb-1">Probability (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={Math.round((editingDeal.probability ?? 0.5) * 100)}
                  onChange={(e) => setEditingDeal({ ...editingDeal, probability: Number(e.target.value) / 100 })}
                />
              </div>
            </div>
            <div>
              <label className="block mb-1">Notes</label>
              <textarea rows={2} value={editingDeal.notes || ''} onChange={(e) => setEditingDeal({ ...editingDeal, notes: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Save Deal</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
