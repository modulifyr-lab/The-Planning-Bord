import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Cloud, Copy, Database, Download, ExternalLink, Laptop, Lock, Monitor, Moon, Network, Plus, RefreshCw, ShieldCheck, Sun, Trash2, Upload, Users } from 'lucide-react';
import { api, clearSessionToken, localApi } from '../lib/api';
import { useApp, type AccentTheme, type ThemeMode } from '../context/AppContext';
import { formatFileSize, getDesktopUpdater } from '../lib/desktop';
import { Badge, Button } from '../components/ui/Primitives';
import { ConfirmDialog, PermissionGate, RestrictedNotice } from '../components/ui/StateComponents';
import { LicenseSettingsSection } from '../components/erp/LicenseSettingsSection';
import type {
  AuditLogItem,
  BackupFileInfo,
  BusinessType,
  CompanyProfile,
  FiscalConfig,
  NetworkMode,
  PermissionKey,
  RolePermissionsMatrix,
  UpdaterConfig,
  User,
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

type SettingsTab = 'general' | 'license' | 'network' | 'access' | 'features' | 'audit' | 'updates' | 'maintenance';

export const SettingsPage: React.FC = () => {
  const {
    companyName,
    businessType,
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
    setUser,
    user: currentUser,
    networkStatus,
    refreshNetworkStatus,
    saveNetworkConfig,
    refreshBootstrap,
    showToast,
  } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const desktopUpdater = getDesktopUpdater();

  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState<SettingsTab>(
    initialTab === 'license' || initialTab === 'network' || initialTab === 'updates' || initialTab === 'access' || initialTab === 'features' || initialTab === 'audit' || initialTab === 'maintenance'
      ? initialTab
      : 'general'
  );
  const [orderEmail, setOrderEmail] = useState(globalOrderEmail);
  const [smtp, setSmtp] = useState(smtpConfig);
  const [toggles, setToggles] = useState(featureToggles);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUser, setNewUser] = useState({ username: '', fullName: '', email: '', role: 'Employee', password: '' });
  const [creatingUser, setCreatingUser] = useState(false);
  const [deleteTargetUser, setDeleteTargetUser] = useState<User | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [bType, setBType] = useState<BusinessType>(businessType);
  const [cName, setCName] = useState(companyName);
  const [uCfg, setUCfg] = useState<UpdaterConfig>(updaterConfig);
  const [profile, setProfile] = useState<CompanyProfile>(companyProfile);
  const [fiscal, setFiscal] = useState<FiscalConfig>(fiscalConfig);
  const [permsMatrix, setPermsMatrix] = useState<RolePermissionsMatrix>(rolePermissions);
  const [installingDesktop, setInstallingDesktop] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [loadDemoConfirmOpen, setLoadDemoConfirmOpen] = useState(false);
  const [loadDemoLoading, setLoadDemoLoading] = useState(false);
  const [netMode, setNetMode] = useState<NetworkMode>(networkStatus?.config.mode || 'standalone');
  const [netHostPort, setNetHostPort] = useState<number>(networkStatus?.config.hostPort || 3000);
  const [netPublicUrl, setNetPublicUrl] = useState<string>(networkStatus?.config.publicHostUrl || '');
  const [netRemoteUrl, setNetRemoteUrl] = useState<string>(networkStatus?.config.remoteServerUrl || '');
  const [netSaving, setNetSaving] = useState(false);
  const [netTesting, setNetTesting] = useState(false);
  const [netTestResult, setNetTestResult] = useState<string | null>(null);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [exportingBackup, setExportingBackup] = useState(false);
  const [restoreFileRaw, setRestoreFileRaw] = useState<string | null>(null);
  const [restoreFileName, setRestoreFileName] = useState('');
  const [restoreIsEncrypted, setRestoreIsEncrypted] = useState(false);
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [sqliteBackups, setSqliteBackups] = useState<BackupFileInfo[]>([]);
  const [sqliteBackupDir, setSqliteBackupDir] = useState('');
  const [creatingSqliteBackup, setCreatingSqliteBackup] = useState(false);
  const [restoreSqliteTarget, setRestoreSqliteTarget] = useState<BackupFileInfo | null>(null);
  const [restoringSqliteBackup, setRestoringSqliteBackup] = useState(false);
  const [exportingAllData, setExportingAllData] = useState(false);

  useEffect(() => {
    setOrderEmail(globalOrderEmail);
    setSmtp(smtpConfig);
    setToggles(featureToggles);
    setBType(businessType);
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
    companyName,
    updaterConfig,
    companyProfile,
    fiscalConfig,
    rolePermissions,
  ]);

  useEffect(() => {
    const qTab = searchParams.get('tab');
    if (qTab === 'license' || qTab === 'network' || qTab === 'updates' || qTab === 'general' || qTab === 'access' || qTab === 'features' || qTab === 'audit' || qTab === 'maintenance') {
      setTab(qTab);
    }
  }, [searchParams]);

  useEffect(() => {
    if (networkStatus) {
      setNetMode(networkStatus.config.mode);
      setNetHostPort(networkStatus.config.hostPort);
      setNetPublicUrl(networkStatus.config.publicHostUrl);
      setNetRemoteUrl(networkStatus.config.remoteServerUrl);
    }
  }, [networkStatus]);

  useEffect(() => {
    if (tab === 'network') {
      refreshNetworkStatus();
    }
  }, [tab, refreshNetworkStatus]);

  const loadUsers = async () => {
    setUsersLoading(true);
    try {
      const list = await api<User[]>('/api/users');
      setUsers(Array.isArray(list) ? list : []);
    } catch (err: any) {
      showToast(err.message || 'Unable to load user accounts', 'error');
    } finally {
      setUsersLoading(false);
    }
  };

  const loadSqliteBackups = async () => {
    try {
      const res = await api<{ dbPath: string; backupDir: string; backups: BackupFileInfo[] }>('/api/system/backups');
      setSqliteBackups(Array.isArray(res.backups) ? res.backups : []);
      setSqliteBackupDir(res.backupDir || '');
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (tab === 'audit') {
      api<{ auditLogs: AuditLogItem[] }>('/api/operations').then((r) => setAuditLogs(r.auditLogs));
    } else if (tab === 'access') {
      loadUsers();
    } else if (tab === 'maintenance') {
      loadSqliteBackups();
    }
  }, [tab]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newUser.password.length < 8) {
      showToast('Password must be at least 8 characters', 'error');
      return;
    }
    setCreatingUser(true);
    try {
      await api<User>('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          username: newUser.username.trim(),
          fullName: newUser.fullName.trim(),
          email: newUser.email.trim(),
          role: newUser.role,
          password: newUser.password,
        }),
      });
      setNewUser({ username: '', fullName: '', email: '', role: 'Employee', password: '' });
      setShowAddUser(false);
      await loadUsers();
      showToast('User account created', 'success');
    } catch (err: any) {
      showToast(err.message || 'Could not create user', 'error');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleUpdateUser = async (target: User, patch: Partial<Pick<User, 'role' | 'isActive'>>) => {
    try {
      await api<User>(`/api/users/${target.id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await loadUsers();
      showToast(`Updated ${target.fullName}`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Could not update user', 'error');
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTargetUser) return;
    setDeletingUser(true);
    try {
      await api(`/api/users/${deleteTargetUser.id}`, { method: 'DELETE' });
      setDeleteTargetUser(null);
      await loadUsers();
      showToast('User account deleted', 'success');
    } catch (err: any) {
      showToast(err.message || 'Could not delete user', 'error');
    } finally {
      setDeletingUser(false);
    }
  };

  const saveSettings = async (patch: Record<string, unknown>, msg: string) => {
    await api('/api/system/settings', { method: 'PUT', body: JSON.stringify(patch) });
    await refreshBootstrap();
    showToast(msg, 'success');
  };

  const clearAllData = async () => {
    setResetLoading(true);
    try {
      await api('/api/system/reset', { method: 'POST' });
      sessionStorage.removeItem('tpb_logged_out');
      clearSessionToken();
      setUser(null);
      await refreshBootstrap();
      setResetConfirmOpen(false);
      showToast('All workspace data cleared. Starting fresh.', 'success');
      navigate('/setup');
    } catch (err: any) {
      showToast(err.message || 'Failed to clear workspace data', 'error');
    } finally {
      setResetLoading(false);
    }
  };

  const handleExportBackup = async () => {
    if (backupPassphrase && backupPassphrase.length < 6) {
      showToast('Passphrase must be at least 6 characters (or leave blank for plain JSON).', 'error');
      return;
    }
    setExportingBackup(true);
    try {
      const res = await api<{ filename: string; encrypted: boolean; envelope: Record<string, unknown> }>(
        '/api/system/backup/export',
        {
          method: 'POST',
          body: JSON.stringify({ password: backupPassphrase || undefined }),
        }
      );
      const blob = new Blob([JSON.stringify(res.envelope, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupPassphrase('');
      showToast(res.encrypted ? 'Encrypted backup downloaded' : 'Workspace backup downloaded', 'success');
    } catch (err: any) {
      showToast(err.message || 'Could not export backup', 'error');
    } finally {
      setExportingBackup(false);
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { format?: string; encrypted?: boolean };
      setRestoreFileRaw(text);
      setRestoreFileName(file.name);
      setRestoreIsEncrypted(Boolean(parsed?.format === 'tpb-backup' && parsed?.encrypted === true));
      setRestorePassphrase('');
    } catch {
      setRestoreFileRaw(null);
      setRestoreFileName('');
      setRestoreIsEncrypted(false);
      showToast('Selected file is not a valid JSON or encrypted backup file.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleRestoreBackup = async () => {
    if (!restoreFileRaw) return;
    if (restoreIsEncrypted && !restorePassphrase) {
      showToast('Enter the passphrase for this encrypted backup.', 'error');
      return;
    }
    setRestoringBackup(true);
    try {
      await api('/api/system/backup/restore', {
        method: 'POST',
        body: JSON.stringify({
          backupData: restoreFileRaw,
          password: restorePassphrase || undefined,
        }),
      });
      setRestoreConfirmOpen(false);
      setRestoreFileRaw(null);
      setRestoreFileName('');
      setRestorePassphrase('');
      setRestoreIsEncrypted(false);
      await refreshBootstrap();
      showToast('Workspace restored from backup successfully', 'success');
    } catch (err: any) {
      showToast(err.message || 'Could not restore backup', 'error');
    } finally {
      setRestoringBackup(false);
    }
  };

  const handleCreateSqliteBackup = async () => {
    setCreatingSqliteBackup(true);
    try {
      const res = await api<{ ok: boolean; backup: BackupFileInfo; backups: BackupFileInfo[] }>(
        '/api/system/backups/create',
        { method: 'POST' }
      );
      setSqliteBackups(res.backups || []);
      showToast(`Backup created: ${res.backup.filename}`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not create backup', 'error');
    } finally {
      setCreatingSqliteBackup(false);
    }
  };

  const handleRestoreSqliteBackup = async () => {
    if (!restoreSqliteTarget) return;
    setRestoringSqliteBackup(true);
    try {
      const res = await api<{ ok: boolean; restoredFrom: string; safetyBackup?: string | null; backups: BackupFileInfo[] }>(
        '/api/system/backups/restore',
        { method: 'POST', body: JSON.stringify({ filename: restoreSqliteTarget.filename }) }
      );
      setRestoreSqliteTarget(null);
      setSqliteBackups(res.backups || []);
      await refreshBootstrap();
      showToast(
        res.safetyBackup
          ? `Restored ${res.restoredFrom}. Safety backup saved as ${res.safetyBackup}.`
          : `Restored ${res.restoredFrom}.`,
        'success',
        { durationMs: 6000 }
      );
    } catch (err: any) {
      showToast(err?.message || 'Could not restore backup', 'error');
    } finally {
      setRestoringSqliteBackup(false);
    }
  };

  const handleExportAllData = async () => {
    setExportingAllData(true);
    try {
      const data = await api<Record<string, unknown>>('/api/system/backups/export-all');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(companyName || 'planning-bord').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Full workspace data exported', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not export workspace data', 'error');
    } finally {
      setExportingAllData(false);
    }
  };

  const handleOpenBackupFolder = async () => {
    if (desktopUpdater?.isDesktop && desktopUpdater.openBackupFolder) {
      const res = await desktopUpdater.openBackupFolder();
      if (!res.ok) {
        showToast(res.error || 'Could not open backup folder', 'error');
      }
      return;
    }
    showToast(
      sqliteBackupDir ? `Backups are stored at: ${sqliteBackupDir}` : 'Backup folder opens directly in the desktop app.',
      'info',
      { durationMs: 6000 }
    );
  };

  const loadSampleDemoData = async () => {
    setLoadDemoLoading(true);
    try {
      await api('/api/system/load-demo', { method: 'POST' });
      await refreshBootstrap();
      setLoadDemoConfirmOpen(false);
      showToast('Sample demo data loaded', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to load sample demo data', 'error');
    } finally {
      setLoadDemoLoading(false);
    }
  };

  const handleTestNetworkUrl = async (target: string) => {
    setNetTesting(true);
    setNetTestResult(null);
    try {
      const res = await localApi<{ ok: boolean; companyName: string; serverUrl: string }>('/api/network/test', {
        method: 'POST',
        body: JSON.stringify({ serverUrl: target }),
      });
      setNetTestResult(`Reachable: ${res.companyName || res.serverUrl}`);
      showToast('Server connection verified', 'success');
    } catch (err: any) {
      showToast(err.message || 'Server could not be reached', 'error');
    } finally {
      setNetTesting(false);
    }
  };

  const handleSaveNetwork = async () => {
    setNetSaving(true);
    try {
      const updated = await saveNetworkConfig({
        mode: netMode,
        hostPort: Number(netHostPort) || 3000,
        publicHostUrl: netPublicUrl.trim(),
        remoteServerUrl: netRemoteUrl.trim(),
      });
      await refreshBootstrap();
      if (updated.needsRestart) {
        showToast('Network mode saved. Restart the app to apply LAN host binding.', 'info', { durationMs: 6000 });
      } else {
        showToast('Network & connection settings saved', 'success');
      }
    } catch (err: any) {
      showToast(err.message || 'Could not save network settings', 'error');
    } finally {
      setNetSaving(false);
    }
  };

  const handleDisconnectRemote = async () => {
    setNetSaving(true);
    try {
      await saveNetworkConfig({ mode: 'standalone' });
      setUser(null);
      await refreshBootstrap();
      showToast('Disconnected from remote host. Returned to local workstation.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Could not disconnect', 'error');
    } finally {
      setNetSaving(false);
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
  const canManageUsers = hasPermission('manageUsers');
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
            { id: 'network', label: 'Network & Team' },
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

        {tab === 'network' && (
          <div className="space-y-5">
            {networkStatus?.needsRestart && (
              <div className="rounded-[10px] border border-[rgba(245,158,11,0.35)] bg-[rgba(245,158,11,0.1)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-[#FCD34D]">
                  Restart the desktop app to apply the new network listening mode ({netMode === 'host' ? `0.0.0.0:${netHostPort}` : '127.0.0.1'}).
                </div>
                {desktopUpdater?.relaunch && (
                  <Button variant="primary" size="xs" onClick={() => desktopUpdater.relaunch?.()}>
                    <RefreshCw className="w-3 h-3" />
                    Restart App Now
                  </Button>
                )}
              </div>
            )}

            <section className="glass-tier-1 rounded-[10px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Network className="w-4 h-4 text-[#60A5FA]" />
                  <div>
                    <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Hybrid Connection Mode</h3>
                    <p className="text-xs text-[#9CA3AF] mt-0.5">
                      Choose whether this workstation runs solo, hosts your office LAN team, or connects to a cloud/remote server.
                    </p>
                  </div>
                </div>
                <Badge tone={networkStatus?.config.mode === 'host' ? 'success' : networkStatus?.config.mode === 'remote' ? 'info' : 'neutral'}>
                  {networkStatus?.config.mode === 'host'
                    ? 'LAN Host'
                    : networkStatus?.config.mode === 'remote'
                      ? 'Remote Client'
                      : 'Standalone'}
                </Badge>
              </div>

              <div className="p-5 space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {([
                    { id: 'standalone' as const, Icon: Laptop, title: 'Standalone', desc: 'Private data on this computer only (127.0.0.1).' },
                    { id: 'host' as const, Icon: Network, title: 'Office LAN Host', desc: 'Share workspace with employees on your office Wi-Fi/VPN.' },
                    { id: 'remote' as const, Icon: Cloud, title: 'Cloud / Remote Host', desc: 'Connect this app to another host PC or hosted cloud server.' },
                  ]).map(({ id, Icon, title, desc }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setNetMode(id)}
                      className={`text-left p-3.5 rounded-[10px] border transition-colors ${
                        netMode === id
                          ? 'border-[#3B82F6]/60 bg-[#3B82F6]/10'
                          : 'border-white/[0.08] bg-[#141820] hover:border-white/[0.16]'
                      }`}
                    >
                      <Icon className="w-4 h-4 text-[#60A5FA] mb-2" />
                      <div className="text-[13px] font-semibold text-[#F3F4F6]">{title}</div>
                      <div className="text-xs text-[#9CA3AF] mt-0.5">{desc}</div>
                    </button>
                  ))}
                </div>

                {netMode === 'host' && (
                  <div className="space-y-4 pt-1 border-t border-white/[0.07]">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3">
                      <div>
                        <label className="block mb-1">Host Port</label>
                        <input
                          type="number"
                          min={1024}
                          max={65535}
                          value={netHostPort}
                          onChange={(e) => setNetHostPort(Number(e.target.value))}
                        />
                      </div>
                      <div>
                        <label className="block mb-1">Public / Cloud URL Override (optional)</label>
                        <input
                          type="text"
                          className="font-mono"
                          value={netPublicUrl}
                          onChange={(e) => setNetPublicUrl(e.target.value)}
                          placeholder="e.g. https://erp.yourcompany.com"
                        />
                        <p className="text-[11px] text-[#6B7280] mt-1">
                          Used inside generated invite codes when behind a domain, VPN, or reverse proxy.
                        </p>
                      </div>
                    </div>

                    {networkStatus && networkStatus.lanUrls.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-medium text-[#9CA3AF]">Detected Local Network Addresses</div>
                        <div className="flex flex-wrap gap-2">
                          {networkStatus.lanUrls.map((url) => (
                            <button
                              key={url}
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(url);
                                  showToast(`Copied ${url}`, 'success');
                                } catch {
                                  showToast(url, 'info');
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/[0.1] bg-[#141820] hover:border-[#3B82F6]/60 text-xs font-mono text-[#F3F4F6]"
                            >
                              {url}
                              <Copy className="w-3 h-3 text-[#9CA3AF]" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {netMode === 'remote' && (
                  <div className="space-y-3 pt-4 border-t border-white/[0.07]">
                    <label className="block mb-1">Target Host or Cloud Server URL</label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        className="font-mono flex-1 min-w-[240px]"
                        value={netRemoteUrl}
                        onChange={(e) => {
                          setNetRemoteUrl(e.target.value);
                          setNetTestResult(null);
                        }}
                        placeholder="http://192.168.1.25:3000 or https://erp.yourcompany.com"
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={netTesting || !netRemoteUrl.trim()}
                        onClick={() => handleTestNetworkUrl(netRemoteUrl)}
                      >
                        {netTesting ? 'Testing...' : 'Test Connection'}
                      </Button>
                    </div>
                    {netTestResult && <p className="text-xs text-[#34D399]">{netTestResult}</p>}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.07]">
                  <div>
                    {networkStatus?.config.mode === 'remote' && (
                      <Button type="button" variant="danger" size="sm" disabled={netSaving} onClick={handleDisconnectRemote}>
                        Disconnect &amp; Return to Local
                      </Button>
                    )}
                  </div>
                  <Button type="button" variant="primary" disabled={netSaving} onClick={handleSaveNetwork}>
                    {netSaving ? 'Saving...' : 'Save Network Settings'}
                  </Button>
                </div>
              </div>
            </section>
          </div>
        )}

        {tab === 'access' && (
          <div className="space-y-5">
            <section className="glass-tier-1 rounded-[10px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Users className="w-4 h-4 text-[#60A5FA]" />
                  <div>
                    <h3 className="text-[15px] font-semibold text-[#F3F4F6]">User Accounts</h3>
                    <p className="text-xs text-[#9CA3AF] mt-0.5">
                      Manage local workspace logins and roles across CEO, Manager, Finance, and Employee accounts.
                    </p>
                  </div>
                </div>
                <PermissionGate permission="manageUsers">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setShowAddUser((prev) => !prev)}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {showAddUser ? 'Cancel' : 'Add User'}
                  </Button>
                </PermissionGate>
              </div>

              {showAddUser && canManageUsers && (
                <form onSubmit={handleCreateUser} className="p-5 border-b border-white/[0.07] bg-[#10141C] space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div>
                      <label className="block mb-1">Username</label>
                      <input
                        type="text"
                        required
                        value={newUser.username}
                        onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                        placeholder="jdoe"
                      />
                    </div>
                    <div>
                      <label className="block mb-1">Full Name</label>
                      <input
                        type="text"
                        required
                        value={newUser.fullName}
                        onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
                        placeholder="Jane Doe"
                      />
                    </div>
                    <div>
                      <label className="block mb-1">Email</label>
                      <input
                        type="email"
                        required
                        value={newUser.email}
                        onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                        placeholder="jane@company.com"
                      />
                    </div>
                    <div>
                      <label className="block mb-1">Role</label>
                      <select
                        value={newUser.role}
                        onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                      >
                        {(roles.length > 0 ? roles : ['CEO', 'Manager', 'Finance', 'Employee']).map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block mb-1">Password</label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={newUser.password}
                        onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                        placeholder="Min 8 chars"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setShowAddUser(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" size="sm" disabled={creatingUser}>
                      {creatingUser ? 'Creating...' : 'Create Account'}
                    </Button>
                  </div>
                </form>
              )}

              <div className="overflow-x-auto">
                <table>
                  <thead>
                    <tr>
                      <th>User</th>
                      <th>Username</th>
                      <th>Role</th>
                      <th className="text-center">Active</th>
                      <th>Last Login</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usersLoading ? (
                      <tr>
                        <td colSpan={6} className="text-center text-xs text-[#9CA3AF] py-6">
                          Loading user accounts...
                        </td>
                      </tr>
                    ) : users.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="text-center text-xs text-[#9CA3AF] py-6">
                          No user accounts found.
                        </td>
                      </tr>
                    ) : (
                      users.map((u) => {
                        const isSelf = currentUser?.id === u.id;
                        return (
                          <tr key={u.id}>
                            <td>
                              <div className="text-[13px] font-medium text-[#F3F4F6] flex items-center gap-2">
                                <span>{u.fullName}</span>
                                {isSelf && <Badge tone="info">You</Badge>}
                              </div>
                              <div className="text-[11px] text-[#6B7280]">{u.email}</div>
                            </td>
                            <td className="font-mono text-xs text-[#9CA3AF]">{u.username}</td>
                            <td>
                              <select
                                disabled={!canManageUsers}
                                value={u.role}
                                onChange={(e) => handleUpdateUser(u, { role: e.target.value })}
                                className="h-8 text-xs min-w-[120px]"
                              >
                                {(roles.length > 0 ? roles : ['CEO', 'Manager', 'Finance', 'Employee']).map((r) => (
                                  <option key={r} value={r}>{r}</option>
                                ))}
                              </select>
                            </td>
                            <td className="text-center">
                              <button
                                type="button"
                                disabled={!canManageUsers || isSelf}
                                data-state={u.isActive ? 'on' : 'off'}
                                onClick={() => handleUpdateUser(u, { isActive: !u.isActive })}
                                className={`app-toggle mx-auto ${!canManageUsers || isSelf ? 'opacity-60 cursor-not-allowed' : ''}`}
                                aria-label={`Toggle active status for ${u.username}`}
                              >
                                <span className={`app-toggle-thumb ${u.isActive ? 'translate-x-5' : 'translate-x-0'}`} />
                              </button>
                            </td>
                            <td className="font-mono text-xs text-[#6B7280] tabular-nums">
                              {u.lastLogin || 'Never'}
                            </td>
                            <td className="text-right">
                              <PermissionGate permission="manageUsers">
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  disabled={isSelf}
                                  onClick={() => setDeleteTargetUser(u)}
                                  aria-label={`Delete ${u.username}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-[#F87171]" />
                                </Button>
                              </PermissionGate>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>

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
          </div>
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
                    {updateStatus?.message || 'Click Check for Updates to check your configured update feed.'}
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
                              if (res?.blocked) {
                                showToast(res.message || 'Activate or renew your license before installing updates.', 'warning');
                              } else {
                                showToast(res?.message || 'Downloading and installing update...', 'info');
                              }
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
                        Release Notes <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                )}
              </div>
            </section>

            <section className="glass-tier-1 rounded-[10px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.07]">
                <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Auto-Updater Preferences</h3>
                <p className="text-xs text-[#9CA3AF] mt-0.5">Configure the static release feed URL used to check and download desktop updates.</p>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block mb-1">Update Feed URL</label>
                    <input
                      type="url"
                      value={uCfg.feedUrl || ''}
                      onChange={(e) => setUCfg({ ...uCfg, feedUrl: e.target.value })}
                      placeholder="https://updates.yourcompany.com/planning-bord/"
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
                              Details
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
            <div className="space-y-5">
              <section className="glass-tier-1 rounded-[10px] p-5 space-y-5">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Backup &amp; Restore Workspace</h3>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">
                    Export a full snapshot to move between PCs or recover data. Add an optional passphrase to encrypt it with AES-256-GCM.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="rounded-lg border border-white/[0.08] bg-[#141820] p-4 space-y-3">
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-[#F3F4F6]">
                      <Download className="w-4 h-4 text-[#60A5FA]" />
                      <span>Export Backup</span>
                    </div>
                    <div>
                      <label className="block mb-1 text-xs">Encryption Passphrase (optional)</label>
                      <input
                        type="password"
                        value={backupPassphrase}
                        onChange={(e) => setBackupPassphrase(e.target.value)}
                        placeholder="Leave blank for plain JSON"
                        autoComplete="new-password"
                      />
                      <p className="text-[11px] text-[#6B7280] mt-1">
                        {backupPassphrase ? 'Will download as encrypted .tpbbackup file.' : 'Will download as portable .json backup file.'}
                      </p>
                    </div>
                    <Button variant="primary" size="sm" disabled={exportingBackup} onClick={handleExportBackup}>
                      {backupPassphrase ? <Lock className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                      {exportingBackup ? 'Exporting...' : backupPassphrase ? 'Download Encrypted Backup' : 'Download JSON Backup'}
                    </Button>
                  </div>

                  <div className="rounded-lg border border-white/[0.08] bg-[#141820] p-4 space-y-3">
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-[#F3F4F6]">
                      <Upload className="w-4 h-4 text-[#34D399]" />
                      <span>Restore Backup</span>
                    </div>
                    <div>
                      <label className="block mb-1 text-xs">Select Backup File (.tpbbackup or .json)</label>
                      <input
                        type="file"
                        accept=".tpbbackup,.json,application/json"
                        onChange={handleSelectRestoreFile}
                        className="text-xs text-[#9CA3AF] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-[#1A1F29] file:text-[#F3F4F6] hover:file:bg-[#222834]"
                      />
                      {restoreFileName && (
                        <p className="text-[11px] text-[#9CA3AF] mt-1 font-mono">
                          Selected: {restoreFileName} {restoreIsEncrypted ? '(Encrypted)' : '(Plain JSON)'}
                        </p>
                      )}
                    </div>
                    {restoreIsEncrypted && (
                      <div>
                        <label className="block mb-1 text-xs">Backup Passphrase</label>
                        <input
                          type="password"
                          value={restorePassphrase}
                          onChange={(e) => setRestorePassphrase(e.target.value)}
                          placeholder="Enter decryption passphrase"
                        />
                      </div>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!restoreFileRaw || (restoreIsEncrypted && !restorePassphrase)}
                      onClick={() => setRestoreConfirmOpen(true)}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Restore Workspace
                    </Button>
                  </div>
                </div>
              </section>

              <section className="glass-tier-1 rounded-[10px] p-5 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Automatic Database Snapshots</h3>
                    <p className="text-xs text-[#9CA3AF] mt-0.5">
                      Consistent SQLite backups are taken daily on startup and before every app update (newest 14 retained).
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="primary" size="sm" disabled={creatingSqliteBackup} onClick={handleCreateSqliteBackup}>
                      <Database className="w-3.5 h-3.5" />
                      {creatingSqliteBackup ? 'Backing up...' : 'Back up now'}
                    </Button>
                    <Button variant="secondary" size="sm" disabled={exportingAllData} onClick={handleExportAllData}>
                      <Download className="w-3.5 h-3.5" />
                      {exportingAllData ? 'Exporting...' : 'Export all data'}
                    </Button>
                    <Button variant="secondary" size="sm" onClick={handleOpenBackupFolder}>
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open backup folder
                    </Button>
                  </div>
                </div>
                {sqliteBackups.length === 0 ? (
                  <div className="rounded-lg border border-white/[0.08] bg-[#141820] px-4 py-5 text-center text-xs text-[#9CA3AF]">
                    No database snapshots yet. Click &ldquo;Back up now&rdquo; to create your first snapshot.
                  </div>
                ) : (
                  <div className="rounded-lg border border-white/[0.08] overflow-x-auto">
                    <table>
                      <thead>
                        <tr>
                          <th>Snapshot File</th>
                          <th>Reason</th>
                          <th>Size</th>
                          <th>Created</th>
                          <th className="text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sqliteBackups.map((b) => (
                          <tr key={b.filename}>
                            <td className="font-mono text-xs text-[#F3F4F6]">{b.filename}</td>
                            <td className="text-xs capitalize text-[#9CA3AF]">{b.reason}</td>
                            <td className="font-mono text-xs text-[#9CA3AF] tabular-nums">{formatFileSize(b.sizeBytes) || `${b.sizeBytes} B`}</td>
                            <td className="font-mono text-xs text-[#6B7280] tabular-nums">{new Date(b.createdAt).toLocaleString()}</td>
                            <td className="text-right">
                              <Button variant="secondary" size="xs" onClick={() => setRestoreSqliteTarget(b)}>
                                Restore from backup
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="glass-tier-1 rounded-[10px] p-5 space-y-5">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Workspace Configuration &amp; Reset</h3>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">Adjust organization metadata or reset workspace records. Subscription tiers are managed exclusively under License &amp; Activation.</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                </div>
                <div className="flex flex-wrap gap-2.5 pt-2">
                  <Button
                    variant="primary"
                    onClick={() => saveSettings({ companyName: cName, businessType: bType }, 'Workspace profile updated')}
                  >
                    Save Workspace Profile
                  </Button>
                  <Button variant="secondary" onClick={() => navigate('/setup')}>
                    Open Setup Wizard
                  </Button>
                  <Button variant="secondary" onClick={() => setLoadDemoConfirmOpen(true)}>
                    <Database className="w-3.5 h-3.5" />
                    Load Sample Demo Data
                  </Button>
                  <Button variant="danger" onClick={() => setResetConfirmOpen(true)}>
                    Clear All Data (Start Fresh)
                  </Button>
                </div>
              </section>
            </div>
          </PermissionGate>
        )}
      </div>

      <ConfirmDialog
        open={resetConfirmOpen}
        title="Clear All Data and Start Fresh?"
        description="This permanently deletes all saved company records, users, invoices, inventory, and settings from this workstation and returns to the Setup Wizard."
        confirmLabel="Clear All Data"
        loading={resetLoading}
        onCancel={() => setResetConfirmOpen(false)}
        onConfirm={clearAllData}
      />

      <ConfirmDialog
        open={restoreConfirmOpen}
        title={`Restore backup "${restoreFileName}"?`}
        description="This replaces all current workspace records, users, and settings with the snapshot from the backup file. Make sure you have a current backup first."
        confirmLabel="Restore Workspace"
        loading={restoringBackup}
        onCancel={() => setRestoreConfirmOpen(false)}
        onConfirm={handleRestoreBackup}
      />

      <ConfirmDialog
        open={loadDemoConfirmOpen}
        title="Load Sample Demo Data?"
        description="This replaces the current workspace data with sample demonstration records so you can preview reports, inventory, and operations."
        confirmLabel="Load Sample Data"
        loading={loadDemoLoading}
        onCancel={() => setLoadDemoConfirmOpen(false)}
        onConfirm={loadSampleDemoData}
      />

      <ConfirmDialog
        open={Boolean(deleteTargetUser)}
        title={`Delete user "${deleteTargetUser?.username ?? ''}"?`}
        description="This removes their local workspace login immediately. This action cannot be undone."
        confirmLabel="Delete User"
        loading={deletingUser}
        onCancel={() => setDeleteTargetUser(null)}
        onConfirm={handleDeleteUser}
      />

      <ConfirmDialog
        open={Boolean(restoreSqliteTarget)}
        title={`Restore database from "${restoreSqliteTarget?.filename ?? ''}"?`}
        description={`This replaces your current workspace records in "${companyName || 'this workspace'}" with the snapshot "${restoreSqliteTarget?.filename ?? ''}". An automatic safety backup of your current database will be taken first.`}
        confirmLabel="Restore from backup"
        loading={restoringSqliteBackup}
        onCancel={() => setRestoreSqliteTarget(null)}
        onConfirm={handleRestoreSqliteBackup}
      />
    </div>
  );
};
