import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  KeyRound,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import { validateLicenseKeyFormatClient } from '../../lib/license';
import { Badge, Button } from '../ui/Primitives';
import { ConfirmDialog, PermissionGate } from '../ui/StateComponents';
import { LicenseActivationModal } from './LicenseActivationModal';
import type {
  LicenseServerConfig,
  LicenseStatusResponse,
  LicenseVerificationMode,
} from '../../../server/types';

function getModeBadge(mode: LicenseVerificationMode | undefined): {
  label: string;
  tone: 'success' | 'info' | 'warning' | 'danger' | 'neutral';
} {
  switch (mode) {
    case 'online':
      return { label: 'ACTIVE', tone: 'success' };
    case 'trial':
      return { label: 'TRIAL', tone: 'info' };
    case 'offline-grace':
      return { label: 'OFFLINE GRACE', tone: 'warning' };
    case 'offline-file':
      return { label: 'OFFLINE LICENSE', tone: 'info' };
    case 'trial-expired':
      return { label: 'TRIAL EXPIRED', tone: 'danger' };
    case 'revoked':
      return { label: 'REVOKED', tone: 'danger' };
    case 'suspended':
      return { label: 'SUSPENDED', tone: 'danger' };
    case 'unknown':
      return { label: 'CHECK NEEDED', tone: 'warning' };
    case 'expired':
      return { label: 'EXPIRED', tone: 'danger' };
    case 'invalid':
      return { label: 'INVALID', tone: 'danger' };
    case 'unlicensed':
      return { label: 'UNLICENSED', tone: 'warning' };
    case 'unconfigured':
    default:
      return { label: 'UNCONFIGURED', tone: 'neutral' };
  }
}

export const LicenseSettingsSection: React.FC = () => {
  const { licenseConfig, licenseStatus, applyLicenseStatus, refreshLicenseStatus, showToast } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cfg, setCfg] = useState<LicenseServerConfig>(licenseConfig);
  const [activationKey, setActivationKey] = useState('');
  const [serverConfigOpen, setServerConfigOpen] = useState(false);
  const [offlineOpen, setOfflineOpen] = useState(false);
  const [offlineContent, setOfflineContent] = useState('');
  const [offlineFileName, setOfflineFileName] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [deactivateConfirmOpen, setDeactivateConfirmOpen] = useState(false);
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);

  useEffect(() => {
    setCfg(licenseConfig);
  }, [licenseConfig]);

  useEffect(() => {
    refreshLicenseStatus();
  }, [refreshLicenseStatus]);

  const badge = getModeBadge(licenseStatus?.mode);
  const shortDeviceId = licenseStatus?.deviceId
    ? `tpb-${licenseStatus.deviceId.slice(0, 12)}`
    : '—';

  const statusMessage = (() => {
    if (!licenseStatus || licenseStatus.mode === 'unconfigured') {
      return licenseConfig.serverConfigLocked
        ? 'No built-in license server is configured in this build. Import a signed offline license (.lic) if provided.'
        : 'No license server is configured yet. Import a signed offline license (.lic) or configure your license server below.';
    }
    return licenseStatus.message;
  })();

  const copyDeviceId = async () => {
    if (!licenseStatus?.deviceId) return;
    try {
      await navigator.clipboard.writeText(licenseStatus.deviceId);
      showToast('Device ID copied', 'success');
    } catch {
      showToast('Unable to copy Device ID', 'warning');
    }
  };

  const handleSaveConfig = async () => {
    setBusyAction('config');
    try {
      const payload: Record<string, unknown> = {
        productSlug: cfg.productSlug,
        autoValidateOnStartup: cfg.autoValidateOnStartup,
      };
      if (!licenseConfig.serverConfigLocked) {
        payload.serverUrl = cfg.serverUrl;
        payload.ed25519PublicKeyBase64 = cfg.ed25519PublicKeyBase64;
      }
      const res = await api<{ ok: boolean; config: LicenseServerConfig; status: LicenseStatusResponse }>(
        '/api/license/config',
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        }
      );
      applyLicenseStatus(res.status, res.config);
      showToast('License settings saved', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save license settings', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleActivate = async () => {
    const check = validateLicenseKeyFormatClient(activationKey);
    if (!check.valid) {
      showToast(check.error || 'Please enter a valid license key.', 'error');
      return;
    }
    setBusyAction('activate');
    try {
      const status = await api<LicenseStatusResponse>('/api/license/activate', {
        method: 'POST',
        body: JSON.stringify({ licenseKey: check.normalized }),
      });
      applyLicenseStatus(status);
      setActivationKey('');
      showToast('License activated', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Activation failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleValidate = async () => {
    setBusyAction('validate');
    try {
      const status = await api<LicenseStatusResponse>('/api/license/validate', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      applyLicenseStatus(status);
      showToast(status.valid ? 'License is valid' : status.message || 'License check failed', status.valid ? 'success' : 'error');
    } catch (err: any) {
      showToast(err?.message || 'License check failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeactivate = async () => {
    setBusyAction('deactivate');
    try {
      const res = await api<{ ok: boolean; message: string; status: LicenseStatusResponse }>(
        '/api/license/deactivate',
        { method: 'POST', body: JSON.stringify({}) }
      );
      applyLicenseStatus(res.status);
      setDeactivateConfirmOpen(false);
      showToast('Device deactivated', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Deactivation failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleOfflineFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOfflineFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setOfflineContent(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file);
  };

  const handleImportOffline = async () => {
    if (!offlineContent.trim()) {
      showToast('Select a license file first', 'warning');
      return;
    }
    setBusyAction('import');
    try {
      const status = await api<LicenseStatusResponse>('/api/license/import-offline', {
        method: 'POST',
        body: JSON.stringify({ fileContent: offlineContent }),
      });
      applyLicenseStatus(status);
      setOfflineContent('');
      setOfflineFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      showToast('Offline license imported', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Offline license import failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const hasActiveLicense = Boolean(
    licenseStatus?.valid && licenseStatus.mode !== 'unconfigured'
  );

  return (
    <section className="glass-tier-1 rounded-[10px] overflow-hidden max-w-3xl">
      <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between gap-3">
        <h3 className="text-[17px] font-semibold text-[#F3F4F6] tracking-tight">License &amp; activation</h3>
        <Badge tone={badge.tone}>
          <span className="font-mono tracking-wider">{badge.label}</span>
        </Badge>
      </div>

      <div className="p-5 space-y-4">
        {/* Status message */}
        <div className="px-4 py-3 rounded-lg border border-white/[0.08] bg-[#141820] text-[13px] text-[#D1D5DB] space-y-1.5">
          <div>
            {statusMessage}
            {licenseStatus?.mode === 'offline-grace' &&
              licenseStatus.graceDaysRemaining !== null &&
              licenseStatus.graceDaysRemaining !== undefined && (
                <span className="ml-1.5 text-[#FBBF24] tabular-nums">
                  ({licenseStatus.graceDaysRemaining} day(s) remaining offline)
                </span>
              )}
            {licenseStatus?.mode === 'trial' &&
              licenseStatus.trialDaysRemaining !== null &&
              licenseStatus.trialDaysRemaining !== undefined && (
                <span className="ml-1.5 text-[#60A5FA] tabular-nums">
                  ({licenseStatus.trialDaysRemaining} day(s) remaining in trial)
                </span>
              )}
          </div>
          {(licenseStatus?.readOnly || licenseStatus?.keyId) && (
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#9CA3AF]">
              {licenseStatus?.readOnly && (
                <span className="text-[#F87171] font-medium">
                  Read-only mode active{licenseStatus.readOnlyReason ? `: ${licenseStatus.readOnlyReason}` : ''}
                </span>
              )}
              {licenseStatus?.keyId && (
                <span className="font-mono">Key ID: {licenseStatus.keyId}</span>
              )}
            </div>
          )}
        </div>

        {/* Device ID */}
        <div className="px-4 py-3 rounded-lg border border-white/[0.08] bg-[#141820]">
          <div className="text-[11px] uppercase tracking-wider text-[#6B7280] mb-1.5">Device ID</div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-[13px] font-semibold text-[#F3F4F6]">{shortDeviceId}</span>
            <Button variant="secondary" size="xs" onClick={copyDeviceId} disabled={!licenseStatus?.deviceId}>
              <Copy className="w-3 h-3" />
              Copy ID
            </Button>
            <Button variant="secondary" size="xs" disabled={busyAction !== null} onClick={handleValidate}>
              <RefreshCw className={`w-3 h-3 ${busyAction === 'validate' ? 'animate-spin' : ''}`} />
              {busyAction === 'validate' ? 'Checking...' : 'Check license now'}
            </Button>
            <Button variant="primary" size="xs" onClick={() => setVerifyModalOpen(true)}>
              <KeyRound className="w-3 h-3" />
              Verify / Activate
            </Button>
          </div>
        </div>

        {/* Activate / manage key (only show when configured or already active) */}
        {(licenseStatus?.configured || hasActiveLicense) && (
          <div className="px-4 py-3.5 rounded-lg border border-white/[0.08] bg-[#141820] space-y-3">
            {hasActiveLicense ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-[13px] text-[#D1D5DB]">
                  Plan:{' '}
                  <span className="font-semibold text-[#F3F4F6] capitalize">
                    {licenseStatus?.plan || licenseStatus?.tier}
                  </span>
                  {licenseStatus?.licenseExpiresAt && (
                    <span className="text-[#9CA3AF] ml-2 tabular-nums">
                      · Expires {new Date(licenseStatus.licenseExpiresAt).toLocaleDateString()}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="xs" disabled={busyAction !== null} onClick={handleValidate}>
                    <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'validate' ? 'animate-spin' : ''}`} />
                    Check
                  </Button>
                  <Button
                    variant="danger"
                    size="xs"
                    disabled={busyAction !== null}
                    onClick={() => setDeactivateConfirmOpen(true)}
                  >
                    Deactivate
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={activationKey}
                  onChange={(e) => setActivationKey(e.target.value.toUpperCase())}
                  placeholder="Enter your license key"
                  className="font-mono flex-1"
                  autoComplete="off"
                  spellCheck={false}
                />
                <Button
                  variant="primary"
                  disabled={busyAction !== null || !activationKey.trim()}
                  onClick={handleActivate}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {busyAction === 'activate' ? 'Activating...' : 'Activate'}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Collapsible License server configuration */}
        <PermissionGate permission="manageSettings">
          <div className="pt-1 space-y-3">
            <button
              type="button"
              onClick={() => setServerConfigOpen((o) => !o)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-white/[0.1] bg-[#141820] hover:bg-[#1A1F29] text-[13px] font-medium text-[#F3F4F6] transition-colors"
            >
              {serverConfigOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-[#9CA3AF]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-[#9CA3AF]" />
              )}
              License server configuration
            </button>

            {serverConfigOpen && (
              <div className="space-y-4 pt-2">
                {!licenseConfig.serverConfigLocked && (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="md:col-span-2">
                        <label className="block text-[11px] uppercase tracking-wider text-[#9CA3AF] mb-1.5">
                          License Server URL
                        </label>
                        <input
                          type="url"
                          value={cfg.serverUrl}
                          onChange={(e) => setCfg({ ...cfg, serverUrl: e.target.value })}
                          placeholder="https://license.yourcompany.com"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] uppercase tracking-wider text-[#9CA3AF] mb-1.5">
                          Product Slug
                        </label>
                        <input
                          type="text"
                          value={cfg.productSlug}
                          onChange={(e) => setCfg({ ...cfg, productSlug: e.target.value })}
                          placeholder="planning-bord"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] uppercase tracking-wider text-[#9CA3AF] mb-1.5">
                        Ed25519 Public Key (Base64)
                      </label>
                      <textarea
                        rows={3}
                        value={cfg.ed25519PublicKeyBase64}
                        onChange={(e) => setCfg({ ...cfg, ed25519PublicKeyBase64: e.target.value })}
                        placeholder="Base64 32-byte Ed25519 public key"
                        className="font-mono text-xs"
                      />
                      <p className="text-[11px] text-[#9CA3AF] mt-1">
                        Paste only the 32-byte public key from Products &amp; Keys. Never enter a private key or admin API key.
                      </p>
                    </div>
                  </>
                )}

                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={cfg.autoValidateOnStartup}
                    onChange={(e) => setCfg({ ...cfg, autoValidateOnStartup: e.target.checked })}
                    className="rounded border-white/20 bg-[#141820] text-[#3B82F6] focus:ring-[#3B82F6]"
                  />
                  <span className="text-[13px] text-[#F3F4F6]">Require an active license on app startup</span>
                </label>

                <div className="pt-1 flex flex-wrap items-center gap-3">
                  <Button variant="primary" disabled={busyAction !== null} onClick={handleSaveConfig}>
                    {busyAction === 'config' ? 'Saving...' : 'Save license settings'}
                  </Button>
                </div>

                {/* Secondary minimal offline .lic import */}
                <div className="pt-2 border-t border-white/[0.07]">
                  <button
                    type="button"
                    onClick={() => setOfflineOpen((o) => !o)}
                    className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors"
                  >
                    {offlineOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    Import offline license file (.lic)
                  </button>

                  {offlineOpen && (
                    <div className="mt-3 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".lic,.json"
                          onChange={handleOfflineFileSelect}
                          className="hidden"
                        />
                        <Button variant="secondary" size="xs" onClick={() => fileInputRef.current?.click()}>
                          <Upload className="w-3.5 h-3.5" />
                          {offlineFileName || 'Choose .lic file'}
                        </Button>
                        <Button
                          variant="primary"
                          size="xs"
                          disabled={busyAction !== null || !offlineContent.trim()}
                          onClick={handleImportOffline}
                        >
                          {busyAction === 'import' ? 'Importing...' : 'Import'}
                        </Button>
                      </div>
                      <textarea
                        rows={2}
                        value={offlineContent}
                        onChange={(e) => setOfflineContent(e.target.value)}
                        placeholder="Or paste license file contents"
                        className="font-mono text-xs"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </PermissionGate>
      </div>

      <ConfirmDialog
        open={deactivateConfirmOpen}
        title="Deactivate This Device?"
        description="This releases your license seat on this computer. You can activate again later with your license key."
        confirmLabel="Deactivate"
        loading={busyAction === 'deactivate'}
        onCancel={() => setDeactivateConfirmOpen(false)}
        onConfirm={handleDeactivate}
      />

      <LicenseActivationModal open={verifyModalOpen} onClose={() => setVerifyModalOpen(false)} />
    </section>
  );
};
