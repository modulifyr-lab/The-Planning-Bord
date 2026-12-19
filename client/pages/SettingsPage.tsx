import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Download, ExternalLink, Monitor, Moon, RefreshCw, ShieldCheck, Sun } from 'lucide-react';
import { api } from '../lib/api';
import { useApp, type AccentTheme, type ThemeMode } from '../context/AppContext';
import { formatFileSize, getDesktopUpdater } from '../lib/desktop';
import { Badge, Button } from '../components/ui/Primitives';
import { ConfirmDialog, PermissionGate, RestrictedNotice } from '../components/ui/StateComponents';
import { LicenseSettingsSection } from '../components/erp/LicenseSettingsSection';
import type {
  AuditLogItem,
  BusinessType,
  CompanyProfile,
  FiscalConfig,
  LicenseTier,
  PermissionKey,
  RolePermissionsMatrix,
  UpdaterConfig,
} from '../../server/types';

const PALETTES: { id: AccentTheme; label: string; desc: string; dots: [string, string, string] }[] = [
  { id: 'default', label: 'Steel Obsidian', desc: 'Crisp steel blue & cool slate', dots: ['#3B82F6', '#60A5FA', '#9CA3AF'] },
  { id: 'ocean', label: 'Ocean Slate', desc: 'Deep cyan & steel teal', dots: ['#0EA5E9', '#38BDF8', '#2DD4BF'] },
  { id: 'forest', label: 'Emerald Slate', desc: 'Subdued pine & muted mint', dots: ['#10B981', '#34D399', '#6EE7B7'] },
  { id: 'sunset', label: 'Amber Bronze', desc: 'Warm bronze & industrial amber', dots: ['#F59E0B', '#D97706', '#9CA3AF'] },
  { id: 'midnight', label: 'Cobalt Indigo', desc: 'Deep cobalt & graphite blue', dots: ['#6366F1', '#3B82F6', '#94A3B8'] },
  { id: 'rose', label: 'Crimson Steel', desc: 'Muted coral & cool iron', dots: ['#EF4444', '#F87171', '#9CA3AF'] },
];

const PERMISSION_META: { key: PermissionKey; label: string; desc: string }[] = [
  { key: 'viewMargins', label: 'View Cost & Margins', desc: 'Cost prices, gross margin %, project budgets' },
  { key: 'approveRecords', label: 'Approve Requests', desc: 'Leave requests and procurement approvals' },
  { key: 'postFinancials', label: 'Post Financials', desc: 'Create/post invoices and journal entries' },
  { key: 'reversePosted', label: 'Reopen & Credit Notes', desc: 'Reopen locked docs or issue credit notes' },
  { key: 'manageInventory', label: 'Manage Inventory', desc: 'Stock adjustments, barcode scan, PO receipts' },
  { key: 'manageUsers', label: 'Manage Team & Invites', desc: 'Edit employees and generate invite tokens' },
  { key: 'exportData', label: 'Export & Print PDF', desc: 'CSV exports and A4 document printing' },
  { key: 'manageSettings', label: 'Admin & Fiscal Config', desc: 'Role matrix, fiscal format, system reset' },
];

const CURRENCY_OPTIONS = [
  { code: 'USD', label: 'USD — US Dollar ($)' },
  { code: 'EUR', label: 'EUR — Euro (€)' },
  { code: 'GBP', label: 'GBP — British Pound (£)' },
  { code: 'CAD', label: 'CAD — Canadian Dollar (C$)' },
  { code: 'AUD', label: 'AUD — Australian Dollar (A$)' },
  { code: 'JPY', label: 'JPY — Japanese Yen (¥)' },
  { code: 'INR', label: 'INR — Indian Rupee (₹)' },
  { code: 'NPR', label: 'NPR — Nepalese Rupee (NPR)' },
];

const LOCALE_OPTIONS = [
  { code: 'en-US', label: 'en-US (1,234.56)' },
  { code: 'en-GB', label: 'en-GB (1,234.56)' },
  { code: 'de-DE', label: 'de-DE (1.234,56)' },
  { code: 'fr-FR', label: 'fr-FR (1 234,56)' },
  { code: 'ja-JP', label: 'ja-JP (1,235)' },
];

const FISCAL_MONTHS = ['January', 'April', 'July', 'October'];

type SettingsTab = 'general' | 'license' | 'access' | 'features' | 'audit' | 'updates' | 'maintenance';

export const SettingsPage: React.FC = () => {
  const {
    companyName,
    businessType,
    licenseTier,
    globalOrderEmail,
    smtpConfig,
    featureToggles,
    updaterConfig,
    companyProfile,
    fiscalConfig,
    rolePermissions,
    hasPermission,
    appVersion,
    updateStatus,
    checkingUpdates,
    checkForUpdates,
    theme,
    accent,
    setTheme,
    setAccent,
    refreshBootstrap,
    showToast,
  } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const desktopUpdater = getDesktopUpdater();

  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState<SettingsTab>(
    initialTab === 'license' || initialTab === 'updates' || initialTab === 'access' || initialTab === 'features' || initialTab === 'audit' || initialTab === 'maintenance'
      ? initialTab
      : 'general'
  );
  const [orderEmail, setOrderEmail] = useState(globalOrderEmail);
  const [smtp, setSmtp] = useState(smtpConfig);
  const [toggles, setToggles] = useState(featureToggles);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [bType, setBType] = useState<BusinessType>(businessType);
  const [lTier, setLTier] = useState<LicenseTier>(licenseTier);
  const [cName, setCName] = useState(companyName);
  const [uCfg, setUCfg] = useState<UpdaterConfig>(updaterConfig);
  const [profile, setProfile] = useState<CompanyProfile>(companyProfile);
  const [fiscal, setFiscal] = useState<FiscalConfig>(fiscalConfig);
  const [permsMatrix, setPermsMatrix] = useState<RolePermissionsMatrix>(rolePermissions);
  const [installingDesktop, setInstallingDesktop] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);

  useEffect(() => {
    setOrderEmail(globalOrderEmail);
    setSmtp(smtpConfig);
    setToggles(featureToggles);
    setBType(businessType);
    setLTier(licenseTier);
    setCName(companyName);
    setUCfg(updaterConfig);
    setProfile(companyProfile);
    setFiscal(fiscalConfig);
    setPermsMatrix(rolePermissions);
  }, [
    globalOrderEmail,
    smtpConfig,
    featureToggles,
    businessType,
    licenseTier,
    companyName,
    updaterConfig,
    companyProfile,
    fiscalConfig,
    rolePermissions,
  ]);

  useEffect(() => {
    const qTab = searchParams.get('tab');
    if (qTab === 'license' || qTab === 'updates' || qTab === 'general' || qTab === 'access' || qTab === 'features' || qTab === 'audit' || qTab === 'maintenance') {
      setTab(qTab);
    }
  }, [searchParams]);

  useEffect(() => {
    if (tab === 'audit') {
      api<{ auditLogs: AuditLogItem[] }>('/api/operations').then((r) => setAuditLogs(r.auditLogs));
    }
  }, [tab]);

  const saveSettings = async (patch: Record<string, unknown>, msg: string) => {
    await api('/api/system/settings', { method: 'PUT', body: JSON.stringify(patch) });
    await refreshBootstrap();
    showToast(msg, 'success');
  };

  const resetSeedData = async () => {
    setResetLoading(true);
    try {
      await api('/api/system/reset', { method: 'POST' });
      await refreshBootstrap();
      setResetConfirmOpen(false);
      showToast('Workspace reset to default seed data', 'success');
    } finally {
      setResetLoading(false);
    }
  };

  const toggleRolePermission = (role: string, key: PermissionKey) => {
    if (role === 'CEO' && key === 'manageSettings') {
      showToast('CEO settings access remains enabled to prevent lockout.', 'warning');
      return;
    }
    setPermsMatrix((prev) => ({
      ...prev,
      [role]: {
        ...(prev[role] || ({} as Record<PermissionKey, boolean>)),
        [key]: !prev[role]?.[key],
      },
    }));
  };

  const displayModes: { id: ThemeMode; Icon: React.ComponentType<{ className?: string }>; title: string; desc: string }[] = [
    { id: 'dark', Icon: Moon, title: 'Obsidian Dark', desc: 'Cool obsidian slate with hairline borders.' },
    { id: 'light', Icon: Sun, title: 'Daylight', desc: 'Clean high-contrast light surface theme.' },
    { id: 'system', Icon: Monitor, title: 'System', desc: 'Synchronizes with your operating system.' },
  ];

  const canManageSettings = hasPermission('manageSettings');
  const roles = Object.keys(permsMatrix);

  return (
    <div className="flex flex-col md:flex-row gap-5">
      <div className="w-full md:w-60 glass-tier-1 rounded-[10px] p-3 h-fit shrink-0">
        <div className="px-2.5 pb-3 border-b border-white/[0.07] mb-2">
          <h2 className="text-[15px] font-semibold text-[#F3F4F6]">Settings</h2>
          <p className="text-xs text-[#6B7280] mt-0.5">System &amp; workspace configuration</p>
        </div>
        <nav className="space-y-0.5">
          {([
            { id: 'general', label: 'General & Fiscal' },
            { id: 'license', label: 'License & Activation' },
            { id: 'access', label: 'Roles & Permissions' },
            { id: 'features', label: 'Features' },
            { id: 'audit', label: 'Audit Logs' },
            { id: 'updates', label: 'Software Updates' },
            { id: 'maintenance', label: 'Maintenance' },
          ] as const).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`relative w-full text-left px-3 py-2 rounded-md text-[13px] font-medium transition-colors ${
                  active
                    ? 'bg-[#1A1F29] text-[#F3F4F6]'
                    : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.03]'
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r bg-[#3B82F6]" />
                )}
                {t.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex-1 space-y-5 min-w-0">
        {tab === 'general' && (
          <>
            <section className="glass-tier-1 rounded-[10px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.07]">
                <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Company Legal Profile (Printable PDFs)</h3>
                <p className="text-xs text-[#9CA3AF] mt-0.5">Appears on Quotes, Purchase Orders, Invoices, and Financial PDFs.</p>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block mb-1">Legal Entity Name</label>
                    <input value={profile.legalName} onChange={(e) => setProfile({ ...profile, legalName: e.target.value })} />
                  </div>
                  <div>
                    <label className="block mb-1">Tax ID / EIN / VAT</label>
                    <input value={profile.taxId} onChange={(e) => setProfile({ ...profile, taxId: e.target.value })} />
                  </div>
                  <div>
                    <label className="block mb-1">Billing Email</label>
                    <input type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} />
                  </div>
                  <div>
                    <label className="block mb-1">Phone</label>
                    <input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
                  </div>
                  <div>
                    <label className="block mb-1">Website</label>
                    <input value={profile.website} onChange={(e) => setProfile({ ...profile, website: e.target.value })} />
                  </div>
                  <div>
                    <label className="block mb-1">Registered Address</label>
                    <input value={profile.address} onChange={(e) => setProfile({ ...profile, address: e.target.value })} />
                  </div>
                </div>
                <div>
                  <label className="block mb-1">Default Invoice &amp; PO Terms</label>
                  <textarea
                    rows={2}
                    value={profile.invoiceTerms}
                    onChange={(e) => setProfile({ ...profile, invoiceTerms: e.target.value })}
                  />
                </div>
                <PermissionGate permission="manageSettings">
                  <div className="flex justify-end">
                    <Button variant="primary" onClick={() => saveSettings({ companyProfile: profile }, 'Company legal profile saved')}>
                      Save Company Profile
                    </Button>
                  </div>
                </PermissionGate>
              </div>
            </section>

            <section className="glass-tier-1 rounded-[10px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.07]">
                <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Fiscal &amp; Currency Format</h3>
                <p className="text-xs text-[#9CA3AF] mt-0.5">Controls Intl.NumberFormat currency display, default tax rate, and fiscal year cycle.</p>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block mb-1">Currency</label>
                    <select value={fiscal.currency} onChange={(e) => setFiscal({ ...fiscal, currency: e.target.value })}>
                      {CURRENCY_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>{c.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block mb-1">Number Locale</label>
                    <select value={fiscal.locale} onChange={(e) => setFiscal({ ...fiscal, locale: e.target.value })}>
                      {LOCALE_OPTIONS.map((l) => (
                        <option key={l.code} value={l.code}>{l.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block mb-1">Default Tax Rate (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={fiscal.taxRatePct}
                      onChange={(e) => setFiscal({ ...fiscal, taxRatePct: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="block mb-1">Fiscal Year Start</label>
                    <select value={fiscal.fiscalYearStart} onChange={(e) => setFiscal({ ...fiscal, fiscalYearStart: e.target.value })}>
                      {FISCAL_MONTHS.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <PermissionGate permission="manageSettings">
                  <div className="flex justify-end">
                    <Button variant="primary" onClick={() => saveSettings({ fiscalConfig: fiscal }, 'Fiscal & currency format saved')}>
                      Save Fiscal Settings
                    </Button>
                  </div>
                </PermissionGate>
              </div>
            </section>

            <section className="glass-tier-1 rounded-[10px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.07]">
                <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Inventory Configuration</h3>
                <p className="text-xs text-[#9CA3AF] mt-0.5">Manage global inventory and purchasing notifications.</p>
              </div>
              <div className="p-5">
                <label className="block mb-1.5">Global Order Email</label>
                <div className="flex gap-2.5 max-w-lg">
                  <input type="email" value={orderEmail} onChange={(e) => setOrderEmail(e.target.value)} />
                  <PermissionGate permission="manageSettings">
                    <Button
                      variant="primary"
                      onClick={() => saveSettings({ globalOrderEmail: orderEmail }, 'Global Order Email saved')}
                    >
                      Save
                    </Button>
                  </PermissionGate>
                </div>
              </div>
            </section>

            <section className="glass-tier-1 rounded-[10px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.07]">
                <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Appearance</h3>
                <p className="text-xs text-[#9CA3AF] mt-0.5">Configure surface polarity and accent calibration.</p>
              </div>
              <div className="p-5 space-y-5">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF] mb-2.5">Display Mode</h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {displayModes.map(({ id, Icon, title, desc }) => {
                      const active = theme === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setTheme(id)}
                          className={`flex items-start gap-3 text-left p-3.5 rounded-[10px] border transition-colors ${
                            active
                              ? 'border-[#3B82F6]/60 bg-[#3B82F6]/10'
                              : 'border-white/[0.08] bg-[#141820] hover:border-white/[0.16]'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-md border border-white/[0.1] bg-[#0F1218] flex items-center justify-center shrink-0">
                            <Icon className="w-4 h-4 text-[#F3F4F6]" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold text-[#F3F4F6]">{title}</div>
                            <div className="text-xs text-[#9CA3AF] mt-0.5">{desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF] mb-2.5">Accent Profile</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {PALETTES.map((p) => {
                      const active = accent === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setAccent(p.id)}
                          className={`text-left p-3.5 rounded-[10px] border transition-colors ${
                            active
                              ? 'border-[#3B82F6]/60 bg-[#3B82F6]/10'
                              : 'border-white/[0.08] bg-[#141820] hover:border-white/[0.16]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 mb-2">
                            {p.dots.map((d) => (
                              <span key={d} className="w-3 h-3 rounded-full border border-white/15" style={{ background: d }} />
                            ))}
                          </div>
                          <div className="text-[13px] font-semibold text-[#F3F4F6]">{p.label}</div>
                          <div className="text-xs text-[#9CA3AF] mt-0.5">{p.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            <section className="glass-tier-1 rounded-[10px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.07]">
                <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Email Configuration (SMTP)</h3>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block mb-1">SMTP Host</label>
                    <input value={smtp.host} onChange={(e) => setSmtp({ ...smtp, host: e.target.value })} />
                  </div>
                  <div>
                    <label className="block mb-1">Port</label>
                    <input type="number" value={smtp.port} onChange={(e) => setSmtp({ ...smtp, port: Number(e.target.value) })} />
                  </div>
                  <div>
                    <label className="block mb-1">Username</label>
                    <input value={smtp.username} onChange={(e) => setSmtp({ ...smtp, username: e.target.value })} />
                  </div>
                  <div>
                    <label className="block mb-1">From Email</label>
                    <input value={smtp.fromEmail} onChange={(e) => setSmtp({ ...smtp, fromEmail: e.target.value })} />
                  </div>
                </div>
                <PermissionGate permission="manageSettings">
                  <div className="flex justify-end">
                    <Button variant="primary" onClick={() => saveSettings({ smtpConfig: smtp }, 'SMTP settings saved')}>
                      Save SMTP Settings
                    </Button>
                  </div>
                </PermissionGate>
              </div>
            </section>
          </>
        )}

        {tab === 'license' && <LicenseSettingsSection />}

        {tab === 'access' && (
          <section className="glass-tier-1 rounded-[10px] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#60A5FA]" />
                <div>
                  <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Role Permissions Matrix</h3>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">
                    Configure RBAC capabilities per role across Finance, Inventory, HR, and Admin modules.
                  </p>
                </div>
              </div>
              <PermissionGate permission="manageSettings">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => saveSettings({ rolePermissions: permsMatrix }, 'Role permissions matrix saved')}
                >
                  Save Permissions Matrix
                </Button>
              </PermissionGate>
            </div>
            {!canManageSettings && (
              <div className="px-5 pt-4">
                <RestrictedNotice
                  title="Read-Only Permissions View"
                  description="Only roles with Admin & Fiscal Config permission can modify RBAC toggles."
                />
              </div>
            )}
            <div className="overflow-x-auto">
              <table>
                <thead>
                  <tr>
                    <th>Capability</th>
                    {roles.map((role) => (
                      <th key={role} className="text-center">{role}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PERMISSION_META.map((perm) => (
                    <tr key={perm.key}>
                      <td>
                        <div className="text-[13px] font-medium text-[#F3F4F6]">{perm.label}</div>
                        <div className="text-[11px] text-[#6B7280]">{perm.desc}</div>
                      </td>
                      {roles.map((role) => {
                        const enabled = Boolean(permsMatrix[role]?.[perm.key]);
                        const locked = !canManageSettings || (role === 'CEO' && perm.key === 'manageSettings');
                        return (
                          <td key={`${role}-${perm.key}`} className="text-center">
                            <button
                              type="button"
                              disabled={locked}
                              data-state={enabled ? 'on' : 'off'}
                              onClick={() => toggleRolePermission(role, perm.key)}
                              className={`app-toggle mx-auto ${locked ? 'opacity-60 cursor-not-allowed' : ''}`}
                              aria-label={`${role} ${perm.label}`}
                            >
                              <span className={`app-toggle-thumb ${enabled ? 'translate-x-5' : 'translate-x-0'}`} />
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === 'features' && (
          <section className="glass-tier-1 rounded-[10px] p-5 space-y-4">
            <div>
              <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Feature Toggles</h3>
              <p className="text-xs text-[#9CA3AF] mt-0.5">Enable or disable operational modules in the sidebar.</p>
            </div>
            <div className="space-y-2.5">
              {Object.entries(toggles).map(([key, enabled]) => (
                <div key={key} className="flex items-center justify-between px-4 py-3 rounded-lg border border-white/[0.08] bg-[#141820]">
                  <span className="text-[13px] font-medium text-[#F3F4F6] capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
                  <button
                    type="button"
                    disabled={!canManageSettings}
                    data-state={enabled ? 'on' : 'off'}
                    onClick={() => {
                      const next = { ...toggles, [key]: !enabled };
                      setToggles(next);
                      saveSettings({ featureToggles: next }, 'Feature toggle updated');
                    }}
                    className={`app-toggle ${!canManageSettings ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    <span className={`app-toggle-thumb ${enabled ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === 'audit' && (
          <section className="glass-tier-1 rounded-[10px] overflow-hidden">
            <div className="overflow-x-auto">
              <table>
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Action</th>
                    <th>Category</th>
                    <th>Entity</th>
                    <th>Details</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="font-medium text-[#F3F4F6]">{l.userName}</td>
                      <td><Badge status={l.action}>{l.action}</Badge></td>
                      <td className="text-[#9CA3AF]">{l.category}</td>
                      <td className="font-mono text-xs text-[#9CA3AF]">{l.entity}</td>
                      <td className="text-xs text-[#9CA3AF]">{l.details}</td>
                      <td className="font-mono text-xs text-[#6B7280] tabular-nums">{l.createdAt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === 'updates' && (
          <div className="space-y-5">
            <section className="glass-tier-1 rounded-[10px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Software Updates</h3>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">
                    Installed version <span className="font-mono font-semibold text-[#F3F4F6]">v{appVersion}</span>
                    {updateStatus?.checkedAt
                      ? ` · Last checked ${new Date(updateStatus.checkedAt).toLocaleString()}`
                      : ''}
                  </p>
                </div>
                <Button
                  variant="primary"
                  disabled={checkingUpdates}
                  onClick={() => checkForUpdates(true)}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdates ? 'animate-spin' : ''}`} />
                  {checkingUpdates ? 'Checking...' : 'Check for Updates'}
                </Button>
              </div>
              <div className="p-5 space-y-4">
                <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-lg border border-white/[0.08] bg-[#141820]">
                  {updateStatus?.updateAvailable ? (
                    <Badge tone="info">New Release Available</Badge>
                  ) : updateStatus?.status === 'error' ? (
                    <Badge tone="warning">
                      <AlertCircle className="w-3.5 h-3.5" /> Check Unavailable
                    </Badge>
                  ) : (
                    <Badge tone="success">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {updateStatus?.status === 'no-releases' ? 'No Published Releases' : 'Up to Date'}
                    </Badge>
                  )}
                  <span className="text-[13px] text-[#F3F4F6]">
                    {updateStatus?.message || 'Click Check for Updates to query GitHub Releases.'}
                  </span>
                </div>

                {updateStatus?.latestRelease && (
                  <div className="p-4 rounded-lg border border-white/[0.08] bg-[#141820] space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-[14px] text-[#F3F4F6]">
                          {updateStatus.latestRelease.name || `Release v${updateStatus.latestRelease.version}`}
                        </div>
                        <div className="text-xs text-[#9CA3AF] mt-0.5">
                          Tag <span className="font-mono">{updateStatus.latestRelease.tagName}</span>
                          {updateStatus.latestRelease.publishedAt
                            ? ` · Published ${new Date(updateStatus.latestRelease.publishedAt).toLocaleString()}`
                            : ''}
                        </div>
                      </div>
                      {updateStatus.latestRelease.prerelease && <Badge tone="warning">Pre-release</Badge>}
                    </div>

                    {updateStatus.latestRelease.notes && (
                      <pre className="text-xs text-[#9CA3AF] whitespace-pre-wrap font-sans bg-[#0F1218] p-3 rounded-md max-h-48 overflow-y-auto border border-white/[0.07]">
                        {updateStatus.latestRelease.notes}
                      </pre>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {desktopUpdater?.isDesktop && desktopUpdater.downloadAndInstall && updateStatus.updateAvailable && (
                        <Button
                          variant="primary"
                          size="xs"
                          disabled={installingDesktop}
                          onClick={async () => {
                            setInstallingDesktop(true);
                            try {
                              const res = await desktopUpdater.downloadAndInstall?.();
                              showToast(res?.message || 'Downloading and installing update...', 'info');
                            } catch (err: any) {
                              showToast(err?.message || 'Desktop auto-install failed', 'error');
                            } finally {
                              setInstallingDesktop(false);
                            }
                          }}
                        >
                          <Download className="w-3.5 h-3.5" />
                          {installingDesktop ? 'Installing...' : 'Install & Restart Desktop App'}
                        </Button>
                      )}

                      {updateStatus.latestRelease.exeAsset && (
                        <a
                          href={updateStatus.latestRelease.exeAsset.downloadUrl}
                          download={updateStatus.latestRelease.exeAsset.name}
                          className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-medium bg-[#3B82F6] text-white hover:bg-[#2563EB]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download Windows Installer (.exe
                          {formatFileSize(updateStatus.latestRelease.exeAsset.size)
                            ? ` · ${formatFileSize(updateStatus.latestRelease.exeAsset.size)}`
                            : ''})
                        </a>
                      )}

                      {updateStatus.latestRelease.portableAsset && (
                        <a
                          href={updateStatus.latestRelease.portableAsset.downloadUrl}
                          download={updateStatus.latestRelease.portableAsset.name}
                          className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-medium bg-[#1A1F29] text-[#F3F4F6] border border-white/[0.1] hover:bg-[#222834]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download Portable .exe
                        </a>
                      )}

                      <a
                        href={updateStatus.latestRelease.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-medium text-[#9CA3AF] hover:text-[#F3F4F6]"
                      >
                        View on GitHub <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                )}
              </div>
            </section>

            <section className="glass-tier-1 rounded-[10px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.07]">
                <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Auto-Updater Preferences</h3>
                <p className="text-xs text-[#9CA3AF] mt-0.5">Configure where release builds and Windows .exe installers are fetched from.</p>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block mb-1">GitHub Repository (owner/repo)</label>
                    <input
                      value={uCfg.repo}
                      onChange={(e) => setUCfg({ ...uCfg, repo: e.target.value })}
                      placeholder="modulifyr-lab/The-Planning-Bord"
                    />
                  </div>
                  <div>
                    <label className="block mb-1">Release Channel</label>
                    <select
                      value={uCfg.channel}
                      onChange={(e) => setUCfg({ ...uCfg, channel: e.target.value as UpdaterConfig['channel'] })}
                    >
                      <option value="stable">Stable Releases</option>
                      <option value="prerelease">Include Pre-releases</option>
                    </select>
                  </div>
                </div>
                <div className="flex items-center justify-between px-4 py-3 rounded-lg border border-white/[0.08] bg-[#141820]">
                  <div>
                    <div className="text-[13px] font-medium text-[#F3F4F6]">Automatic Update Check</div>
                    <div className="text-xs text-[#9CA3AF]">Automatically check for new releases when the application starts.</div>
                  </div>
                  <button
                    type="button"
                    data-state={uCfg.autoCheck ? 'on' : 'off'}
                    onClick={() => setUCfg({ ...uCfg, autoCheck: !uCfg.autoCheck })}
                    className="app-toggle"
                  >
                    <span className={`app-toggle-thumb ${uCfg.autoCheck ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>
                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    onClick={() => saveSettings({ updaterConfig: uCfg }, 'Update settings saved')}
                  >
                    Save Update Settings
                  </Button>
                </div>
              </div>
            </section>

            {updateStatus?.recentReleases && updateStatus.recentReleases.length > 0 && (
              <section className="glass-tier-1 rounded-[10px] overflow-hidden">
                <div className="px-5 py-3.5 border-b border-white/[0.07]">
                  <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Recent Releases</h3>
                </div>
                <div className="overflow-x-auto">
                  <table>
                    <thead>
                      <tr>
                        <th>Version</th>
                        <th>Published</th>
                        <th>Channel</th>
                        <th>Downloads</th>
                      </tr>
                    </thead>
                    <tbody>
                      {updateStatus.recentReleases.map((rel) => (
                        <tr key={rel.tagName}>
                          <td className="font-mono font-semibold text-[#F3F4F6]">{rel.tagName}</td>
                          <td className="font-mono text-xs text-[#9CA3AF] tabular-nums">
                            {rel.publishedAt ? new Date(rel.publishedAt).toLocaleDateString() : '—'}
                          </td>
                          <td>
                            <Badge tone={rel.prerelease ? 'warning' : 'success'}>
                              {rel.prerelease ? 'Pre-release' : 'Stable'}
                            </Badge>
                          </td>
                          <td className="space-x-3">
                            {rel.exeAsset && (
                              <a
                                href={rel.exeAsset.downloadUrl}
                                download={rel.exeAsset.name}
                                className="text-xs text-[#60A5FA] hover:underline font-medium"
                              >
                                Installer (.exe)
                              </a>
                            )}
                            {rel.portableAsset && (
                              <a
                                href={rel.portableAsset.downloadUrl}
                                download={updateStatus.latestRelease?.portableAsset?.name || rel.portableAsset.name}
                                className="text-xs text-[#60A5FA] hover:underline font-medium"
                              >
                                Portable (.exe)
                              </a>
                            )}
                            <a
                              href={rel.htmlUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-[#9CA3AF] hover:text-[#F3F4F6] hover:underline"
                            >
                              GitHub
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}

        {tab === 'maintenance' && (
          <PermissionGate
            permission="manageSettings"
            fallback={
              <RestrictedNotice
                title="Maintenance Access Restricted"
                description="Administrative settings permissions are required to change workspace tier or reset seed data."
              />
            }
          >
            <section className="glass-tier-1 rounded-[10px] p-5 space-y-5">
              <div>
                <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Workspace Configuration &amp; Reset</h3>
                <p className="text-xs text-[#9CA3AF] mt-0.5">Adjust organization metadata, license tier, or restore seed records.</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block mb-1">Company Name</label>
                  <input value={cName} onChange={(e) => setCName(e.target.value)} />
                </div>
                <div>
                  <label className="block mb-1">Business Type</label>
                  <select value={bType} onChange={(e) => setBType(e.target.value as BusinessType)}>
                    <option value="both">Both Product &amp; Service</option>
                    <option value="product-only">Product-Based Only</option>
                    <option value="service-only">Service-Based Only</option>
                  </select>
                </div>
                <div>
                  <label className="block mb-1">License Tier</label>
                  <select value={lTier} onChange={(e) => setLTier(e.target.value as LicenseTier)}>
                    <option value="single">Single User</option>
                    <option value="professional">Professional</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap gap-2.5 pt-2">
                <Button
                  variant="primary"
                  onClick={() => saveSettings({ companyName: cName, businessType: bType, licenseTier: lTier }, 'Workspace profile updated')}
                >
                  Save Workspace Profile
                </Button>
                <Button variant="secondary" onClick={() => navigate('/setup')}>
                  Open Setup Wizard
                </Button>
                <Button variant="danger" onClick={() => setResetConfirmOpen(true)}>
                  Reset Demo Data
                </Button>
              </div>
            </section>
          </PermissionGate>
        )}
      </div>

      <ConfirmDialog
        open={resetConfirmOpen}
        title="Reset Workspace Demo Data?"
        description="All in-memory invoices, orders, stock adjustments, and settings changes will be restored to default seed records."
        confirmLabel="Reset Workspace"
        loading={resetLoading}
        onCancel={() => setResetConfirmOpen(false)}
        onConfirm={resetSeedData}
      />
    </div>
  );
};
