import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { api, formatCurrency } from '../lib/api';
import { useApp } from '../context/AppContext';
import type { Client, CrmDeal } from '../../server/types';

export const ClientsPage: React.FC = () => {
  const { showToast } = useApp();
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState('');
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.companyName.toLowerCase().includes(q) ||
        c.industry.toLowerCase().includes(q) ||
        c.contactName.toLowerCase().includes(q)
    );
  }, [clients, search]);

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
    await load();
  };

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Clients</h1>
          <p className="app-page-subtitle">Manage customer accounts, contracts, and annual contract value.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-app-foreground-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search clients..."
              className="app-input app-input-search"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setEditing({ companyName: '', industry: 'Technology', contactName: '', contactEmail: '', annualContractValue: 25000 });
              setModalOpen(true);
            }}
            className="app-button-primary text-sm"
          >
            <Plus className="w-4 h-4" /> New Client
          </button>
        </div>
      </div>

      <div className="app-card overflow-x-auto">
        <table className="app-table">
          <thead className="app-table-head">
            <tr>
              <th>Code</th>
              <th>Company</th>
              <th>Industry</th>
              <th>Contact</th>
              <th>Annual Value</th>
              <th>Subscribed Services</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => (
              <tr key={c.id} className="app-table-row">
                <td className="font-mono text-xs">{c.clientCode}</td>
                <td className="font-semibold">{c.companyName}</td>
                <td><span className="app-badge">{c.industry}</span></td>
                <td>
                  <div>{c.contactName}</div>
                  <div className="text-xs text-app-foreground-muted">{c.contactEmail}</div>
                </td>
                <td className="font-semibold text-app-success">{formatCurrency(c.annualContractValue)}</td>
                <td className="text-xs text-app-foreground-muted max-w-xs truncate">{c.servicesSubscribed || '-'}</td>
                <td className="text-right space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(c);
                      setModalOpen(true);
                    }}
                    className="text-app-primary text-xs font-medium hover:underline"
                  >
                    Edit
                  </button>
                  <button type="button" onClick={() => deleteClient(c.id)} className="text-red-500 text-xs">
                    <Trash2 className="w-3.5 h-3.5 inline" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={saveClient} className="app-card max-w-lg w-full p-6 space-y-4">
            <h3 className="app-section-title">{editing.id ? 'Edit Client' : 'New Client'}</h3>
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
              <button type="button" onClick={() => setModalOpen(false)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Save Client</button>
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
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">CRM Pipeline</h1>
          <p className="app-page-subtitle">Track deals from lead to won/lost.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingDeal({ title: '', clientId: clients[0]?.id ?? null, amount: 25000, probability: 0.4, stage: 'lead', expectedCloseDate: '2027-01-30', notes: '' });
            setModalOpen(true);
          }}
          className="app-button-primary text-sm"
        >
          <Plus className="w-4 h-4" /> New Deal
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {STAGES.map((stage) => {
          const stageDeals = deals.filter((d) => d.stage === stage.value);
          const total = stageDeals.reduce((s, d) => s + d.amount, 0);
          return (
            <div key={stage.value} className="app-card flex flex-col max-h-[72vh] overflow-hidden">
              <div className="px-3 py-3 border-b border-app-border flex justify-between items-center bg-app-surface-muted/40">
                <div>
                  <div className="text-xs font-semibold uppercase text-app-foreground-muted">{stage.key}</div>
                  <div className="text-xs text-app-foreground-muted">{stageDeals.length} deal(s)</div>
                </div>
                {total > 0 && <div className="text-xs font-semibold">{formatCurrency(total)}</div>}
              </div>
              <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
                {stageDeals.length === 0 ? (
                  <div className="text-xs text-app-foreground-muted italic py-6 text-center">No deals</div>
                ) : (
                  stageDeals.map((deal) => (
                    <div key={deal.id} className="p-3 rounded-2xl border border-app-border bg-app-surface/70 space-y-1.5">
                      <div className="flex justify-between items-start gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{deal.title}</div>
                          <div className="text-xs text-app-foreground-muted truncate">{getClientName(deal.clientId)}</div>
                        </div>
                        <div className="text-xs font-bold text-app-success">{formatCurrency(deal.amount)}</div>
                      </div>
                      <div className="flex justify-between text-[11px] text-app-foreground-muted">
                        <span>Prob: {Math.round(deal.probability * 100)}%</span>
                        <span>{deal.expectedCloseDate}</span>
                      </div>
                      <div className="flex justify-between items-center pt-1 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDeal(deal);
                            setModalOpen(true);
                          }}
                          className="text-xs text-app-primary hover:underline"
                        >
                          Edit
                        </button>
                        <select
                          value={deal.stage}
                          onChange={(e) => changeStage(deal, e.target.value as CrmDeal['stage'])}
                          className="text-xs py-1 px-2"
                        >
                          {STAGES.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.key}
                            </option>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={saveDeal} className="app-card max-w-lg w-full p-6 space-y-4">
            <h3 className="app-section-title">{editingDeal.id ? 'Edit Deal' : 'New Deal'}</h3>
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
              <button type="button" onClick={() => setModalOpen(false)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Save Deal</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
