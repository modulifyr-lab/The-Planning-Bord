import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Download, ExternalLink, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import { useApp, type AccentTheme, type ThemeMode } from '../context/AppContext';
import { formatFileSize, getDesktopUpdater } from '../lib/desktop';
import type { AuditLogItem, BusinessType, LicenseTier, UpdaterConfig } from '../../server/types';

const PALETTES: { id: AccentTheme; label: string; desc: string; dots: [string, string, string] }[] = [
  { id: 'default', label: 'Indigo Frost', desc: 'Soft lavender & sapphire clay', dots: ['#6366f1', '#38bdf8', '#f472b6'] },
  { id: 'ocean', label: 'Ocean Breeze', desc: 'Crisp cyan & teal waters', dots: ['#0ea5e9', '#22d3ee', '#2dd4bf'] },
  { id: 'forest', label: 'Forest Mint', desc: 'Fresh emerald & botanical lime', dots: ['#22c55e', '#10b981', '#84cc16'] },
  { id: 'sunset', label: 'Sunset Glow', desc: 'Warm amber & coral rose', dots: ['#f97316', '#f472b6', '#fbbf24'] },
  { id: 'midnight', label: 'Midnight Violet', desc: 'Deep amethyst & neon iris', dots: ['#a855f7', '#818cf8', '#f472b6'] },
  { id: 'rose', label: 'Rose Quartz', desc: 'Blush petal & soft orchid', dots: ['#ec4899', '#fb7185', '#c084fc'] },
];

type SettingsTab = 'general' | 'access' | 'features' | 'audit' | 'updates' | 'maintenance';

export const SettingsPage: React.FC = () => {
  const {
    companyName,
    businessType,
    licenseTier,
    globalOrderEmail,
    smtpConfig,
    featureToggles,
    updaterConfig,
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
    initialTab === 'updates' || initialTab === 'access' || initialTab === 'features' || initialTab === 'audit' || initialTab === 'maintenance'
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
  const [installingDesktop, setInstallingDesktop] = useState(false);

  useEffect(() => {
    setOrderEmail(globalOrderEmail);
    setSmtp(smtpConfig);
    setToggles(featureToggles);
    setBType(businessType);
    setLTier(licenseTier);
    setCName(companyName);
    setUCfg(updaterConfig);
  }, [globalOrderEmail, smtpConfig, featureToggles, businessType, licenseTier, companyName, updaterConfig]);

  useEffect(() => {
    const qTab = searchParams.get('tab');
    if (qTab === 'updates' || qTab === 'general' || qTab === 'access' || qTab === 'features' || qTab === 'audit' || qTab === 'maintenance') {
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
    await api('/api/system/reset', { method: 'POST' });
    await refreshBootstrap();
    showToast('Workspace reset to default seed data', 'success');
  };

  return (
    <div className="flex flex-col md:flex-row gap-6">
      <div className="w-full md:w-64 app-card p-4 h-fit flex-shrink-0">
        <div className="px-3 pb-4 border-b border-app-border mb-3">
          <h2 className="text-lg font-semibold">Settings</h2>
          <p className="text-xs text-app-foreground-muted">Manage application preferences</p>
        </div>
        <nav className="space-y-1">
          {([
            { id: 'general', label: 'General & Appearance' },
            { id: 'access', label: 'Access Control' },
            { id: 'features', label: 'Features' },
            { id: 'audit', label: 'Audit Logs' },
            { id: 'updates', label: 'Software Updates' },
            { id: 'maintenance', label: 'Maintenance' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`w-full text-left px-4 py-2.5 rounded-xl text-sm font-medium ${
                tab === t.id ? 'bg-app-primary/15 text-app-primary' : 'text-app-foreground-muted hover:text-app-foreground'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      <div className="flex-1 space-y-6 min-w-0">
        {tab === 'general' && (
          <>
            <section className="app-card overflow-hidden">
              <div className="app-card-header">
                <h3 className="app-section-title">Inventory Configuration</h3>
                <p className="app-page-subtitle">Manage global inventory and purchasing settings.</p>
              </div>
              <div className="app-card-body">
                <label className="block mb-1">Global Order Email</label>
                <div className="flex gap-3 max-w-lg">
                  <input type="email" value={orderEmail} onChange={(e) => setOrderEmail(e.target.value)} />
                  <button type="button" onClick={() => saveSettings({ globalOrderEmail: orderEmail }, 'Global Order Email saved')} className="app-button-primary text-sm whitespace-nowrap">
                    Save
                  </button>
                </div>
              </div>
            </section>

            <section className="app-card overflow-hidden">
              <div className="app-card-header">
                <h3 className="app-section-title">Appearance</h3>
                <p className="app-page-subtitle">Switch between soft clay surfaces and choose a color story.</p>
              </div>
              <div className="app-card-body space-y-6">
                <div>
                  <h4 className="text-sm font-medium mb-3">Display Mode</h4>
                  <div className="app-theme-grid">
                    {([
                      { id: 'light', icon: '☀️', title: 'Light', desc: 'Bright frosted panels with gentle highlights.' },
                      { id: 'dark', icon: '🌙', title: 'Dark', desc: 'Moody glass panels with deeper shadows.' },
                      { id: 'system', icon: '🖥️', title: 'System', desc: 'Matches your OS preference.' },
                    ] as { id: ThemeMode; icon: string; title: string; desc: string }[]).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setTheme(m.id)}
                        className={`app-theme-option ${theme === m.id ? 'active' : ''}`}
                      >
                        <span className="app-theme-preview">{m.icon}</span>
                        <span>
                          <span className="block text-sm font-semibold">{m.title}</span>
                          <span className="mt-1 block text-xs text-app-foreground-muted">{m.desc}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="text-sm font-medium mb-3">Color Story</h4>
                  <div className="app-palette-grid">
                    {PALETTES.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setAccent(p.id)}
                        className={`app-palette-option ${accent === p.id ? 'active' : ''}`}
                      >
                        <div className="app-palette-swatch">
                          {p.dots.map((d) => (
                            <span key={d} className="app-palette-dot" style={{ background: d }} />
                          ))}
                        </div>
                        <div className="text-sm font-semibold">{p.label}</div>
                        <div className="text-xs text-app-foreground-muted">{p.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <section className="app-card overflow-hidden">
              <div className="app-card-header">
                <h3 className="app-section-title">Email Configuration (SMTP)</h3>
              </div>
              <div className="app-card-body space-y-4">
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
                <div className="flex justify-end">
                  <button type="button" onClick={() => saveSettings({ smtpConfig: smtp }, 'SMTP settings saved')} className="app-button-primary text-sm">
                    Save SMTP Settings
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        {tab === 'access' && (
          <section className="app-card p-6 space-y-4">
            <h3 className="app-section-title">Roles &amp; Permissions</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { role: 'CEO', perms: 'Full access across Finance, HR, Inventory, Audit Logs, and Settings' },
                { role: 'Manager', perms: 'Manage Clients, Projects, Employees, Tasks, Reports, and CRM' },
                { role: 'Finance', perms: 'Manage General Ledger, Invoices, Payments, and Sales Orders' },
                { role: 'Employee', perms: 'View assigned Tasks, Time Tracking, Attendance, and Calendar' },
              ].map((r) => (
                <div key={r.role} className="p-4 rounded-2xl border border-app-border">
                  <div className="font-semibold text-sm">{r.role}</div>
                  <div className="text-xs text-app-foreground-muted mt-1">{r.perms}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === 'features' && (
          <section className="app-card p-6 space-y-4">
            <h3 className="app-section-title">Feature Toggles</h3>
            <div className="space-y-3">
              {Object.entries(toggles).map(([key, enabled]) => (
                <div key={key} className="flex items-center justify-between p-3 rounded-2xl border border-app-border">
                  <span className="text-sm font-medium capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
                  <button
                    type="button"
                    data-state={enabled ? 'on' : 'off'}
                    onClick={() => {
                      const next = { ...toggles, [key]: !enabled };
                      setToggles(next);
                      saveSettings({ featureToggles: next }, 'Feature toggle updated');
                    }}
                    className="app-toggle"
                  >
                    <span className={`app-toggle-thumb ${enabled ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === 'audit' && (
          <section className="app-card overflow-x-auto">
            <table className="app-table">
              <thead className="app-table-head">
                <tr><th>User</th><th>Action</th><th>Category</th><th>Entity</th><th>Details</th><th>Timestamp</th></tr>
              </thead>
              <tbody>
                {auditLogs.map((l) => (
                  <tr key={l.id} className="app-table-row">
                    <td className="font-medium">{l.userName}</td>
                    <td><span className="app-badge">{l.action}</span></td>
                    <td>{l.category}</td>
                    <td className="font-mono text-xs">{l.entity}</td>
                    <td className="text-xs text-app-foreground-muted">{l.details}</td>
                    <td className="text-xs">{l.createdAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {tab === 'updates' && (
          <div className="space-y-6">
            <section className="app-card overflow-hidden">
              <div className="app-card-header flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="app-section-title">Software Updates</h3>
                  <p className="app-page-subtitle">
                    Installed version <span className="font-mono font-semibold">v{appVersion}</span>
                    {updateStatus?.checkedAt
                      ? ` · Last checked ${new Date(updateStatus.checkedAt).toLocaleString()}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={checkingUpdates}
                  onClick={() => checkForUpdates(true)}
                  className="app-button-primary text-sm inline-flex items-center gap-2"
                >
                  <RefreshCw className={`w-4 h-4 ${checkingUpdates ? 'animate-spin' : ''}`} />
                  {checkingUpdates ? 'Checking...' : 'Check for Updates'}
                </button>
              </div>
              <div className="app-card-body space-y-4">
                <div className="flex flex-wrap items-center gap-3 p-4 rounded-2xl border border-app-border bg-app-surface-muted/40">
                  {updateStatus?.updateAvailable ? (
                    <span className="app-badge bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                      New Release Available
                    </span>
                  ) : updateStatus?.status === 'error' ? (
                    <span className="app-badge bg-amber-500/15 text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" /> Check Unavailable
                    </span>
                  ) : (
                    <span className="app-badge bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {updateStatus?.status === 'no-releases' ? 'No Published Releases' : 'Up to Date'}
                    </span>
                  )}
                  <span className="text-sm text-app-foreground">
                    {updateStatus?.message || 'Click Check for Updates to query GitHub Releases.'}
                  </span>
                </div>

                {updateStatus?.latestRelease && (
                  <div className="p-4 rounded-2xl border border-app-border space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-base">
                          {updateStatus.latestRelease.name || `Release v${updateStatus.latestRelease.version}`}
                        </div>
                        <div className="text-xs text-app-foreground-muted">
                          Tag <span className="font-mono">{updateStatus.latestRelease.tagName}</span>
                          {updateStatus.latestRelease.publishedAt
                            ? ` · Published ${new Date(updateStatus.latestRelease.publishedAt).toLocaleString()}`
                            : ''}
                        </div>
                      </div>
                      {updateStatus.latestRelease.prerelease && <span className="app-badge">Pre-release</span>}
                    </div>

                    {updateStatus.latestRelease.notes && (
                      <pre className="text-xs text-app-foreground-muted whitespace-pre-wrap font-sans bg-app-surface-muted/30 p-3 rounded-xl max-h-48 overflow-y-auto border border-app-border/60">
                        {updateStatus.latestRelease.notes}
                      </pre>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {desktopUpdater?.isDesktop && desktopUpdater.downloadAndInstall && updateStatus.updateAvailable && (
                        <button
                          type="button"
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
                          className="app-button-primary text-xs inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {installingDesktop ? 'Installing...' : 'Install & Restart Desktop App'}
                        </button>
                      )}

                      {updateStatus.latestRelease.exeAsset && (
                        <a
                          href={updateStatus.latestRelease.exeAsset.downloadUrl}
                          download={updateStatus.latestRelease.exeAsset.name}
                          className="app-button-primary text-xs inline-flex items-center gap-1.5"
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
                          className="app-button-secondary text-xs inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download Portable .exe
                        </a>
                      )}

                      <a
                        href={updateStatus.latestRelease.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="app-button-ghost text-xs inline-flex items-center gap-1"
                      >
                        View on GitHub <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                )}
              </div>
            </section>

            <section className="app-card overflow-hidden">
              <div className="app-card-header">
                <h3 className="app-section-title">Auto-Updater Preferences</h3>
                <p className="app-page-subtitle">Configure where release builds and Windows .exe installers are fetched from.</p>
              </div>
              <div className="app-card-body space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block mb-1">GitHub Repository (owner/repo)</label>
                    <input
                      value={uCfg.repo}
                      onChange={(e) => setUCfg({ ...uCfg, repo: e.target.value })}
                      placeholder="Mainali1/The-Planning-Bord"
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
                <div className="flex items-center justify-between p-3 rounded-2xl border border-app-border">
                  <div>
                    <div className="text-sm font-medium">Automatic Update Check</div>
                    <div className="text-xs text-app-foreground-muted">Automatically check for new releases when the application starts.</div>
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
                  <button
                    type="button"
                    onClick={() => saveSettings({ updaterConfig: uCfg }, 'Update settings saved')}
                    className="app-button-primary text-sm"
                  >
                    Save Update Settings
                  </button>
                </div>
              </div>
            </section>

            {updateStatus?.recentReleases && updateStatus.recentReleases.length > 0 && (
              <section className="app-card overflow-hidden">
                <div className="app-card-header">
                  <h3 className="app-section-title">Recent Releases</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="app-table">
                    <thead className="app-table-head">
                      <tr>
                        <th>Version</th>
                        <th>Published</th>
                        <th>Channel</th>
                        <th>Downloads</th>
                      </tr>
                    </thead>
                    <tbody>
                      {updateStatus.recentReleases.map((rel) => (
                        <tr key={rel.tagName} className="app-table-row">
                          <td className="font-mono font-semibold">{rel.tagName}</td>
                          <td className="text-xs tabular-nums">
                            {rel.publishedAt ? new Date(rel.publishedAt).toLocaleDateString() : '—'}
                          </td>
                          <td>
                            <span className="app-badge">{rel.prerelease ? 'Pre-release' : 'Stable'}</span>
                          </td>
                          <td className="space-x-2">
                            {rel.exeAsset && (
                              <a
                                href={rel.exeAsset.downloadUrl}
                                download={rel.exeAsset.name}
                                className="text-xs text-app-primary hover:underline font-medium"
                              >
                                Installer (.exe)
                              </a>
                            )}
                            {rel.portableAsset && (
                              <a
                                href={rel.portableAsset.downloadUrl}
                                download={updateStatus.latestRelease?.portableAsset?.name || rel.portableAsset.name}
                                className="text-xs text-app-primary hover:underline font-medium"
                              >
                                Portable (.exe)
                              </a>
                            )}
                            <a
                              href={rel.htmlUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-app-foreground-muted hover:underline"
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
          <section className="app-card p-6 space-y-5">
            <h3 className="app-section-title">Workspace Configuration &amp; Reset</h3>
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
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => saveSettings({ companyName: cName, businessType: bType, licenseTier: lTier }, 'Workspace profile updated')}
                className="app-button-primary text-sm"
              >
                Save Workspace Profile
              </button>
              <button type="button" onClick={() => navigate('/setup')} className="app-button-secondary text-sm">
                Open Setup Wizard
              </button>
              <button type="button" onClick={resetSeedData} className="app-button-danger text-sm">
                Reset Demo Data
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
