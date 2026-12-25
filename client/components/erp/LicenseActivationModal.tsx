import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  FileKey2,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import { validateLicenseKeyFormatClient } from '../../lib/license';
import { Badge, Button } from '../ui/Primitives';
import type { LicenseServerConfig, LicenseStatusResponse, LicenseVerificationMode } from '../../../server/types';

function getModalBadge(mode: LicenseVerificationMode | undefined): {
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

export interface LicenseActivationModalProps {
  open: boolean;
  blocking?: boolean;
  onClose?: () => void;
}

export const LicenseActivationModal: React.FC<LicenseActivationModalProps> = ({
  open,
  blocking = false,
  onClose,
}) => {
  const { licenseConfig, licenseStatus, applyLicenseStatus, refreshBootstrap, hasPermission, showToast } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [modeTab, setModeTab] = useState<'key' | 'offline'>('key');
  const [licenseKey, setLicenseKey] = useState('');
  const [offlineContent, setOfflineContent] = useState('');
  const [offlineFileName, setOfflineFileName] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState('');
  const [inlineSuccess, setInlineSuccess] = useState('');
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverCfg, setServerCfg] = useState<LicenseServerConfig>(licenseConfig);

  useEffect(() => {
    setServerCfg(licenseConfig);
  }, [licenseConfig]);

  useEffect(() => {
    if (open) {
      setInlineError('');
      setInlineSuccess('');
    }
  }, [open]);

  useEffect(() => {
    if (!open || blocking || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, blocking, onClose]);

  if (!open) return null;

  const badge = getModalBadge(licenseStatus?.mode);
  const shortDeviceId = licenseStatus?.deviceId ? `tpb-${licenseStatus.deviceId.slice(0, 12)}` : '—';

  const copyDeviceId = async () => {
    if (!licenseStatus?.deviceId) return;
    try {
      await navigator.clipboard.writeText(licenseStatus.deviceId);
      showToast('Device ID copied', 'success');
    } catch {
      showToast('Unable to copy Device ID', 'warning');
    }
  };

  const handleActivateKey = async () => {
    setInlineError('');
    setInlineSuccess('');
    const check = validateLicenseKeyFormatClient(licenseKey);
    if (!check.valid) {
      setInlineError(check.error || 'Please enter a valid license key.');
      return;
    }
    setBusyAction('activate');
    try {
      const status = await api<LicenseStatusResponse>('/api/license/activate', {
        method: 'POST',
        body: JSON.stringify({ licenseKey: check.normalized }),
      });
      applyLicenseStatus(status);
      setLicenseKey('');
      setInlineSuccess('License verified and activated.');
      showToast('License activated', 'success');
      if (blocking) {
        await refreshBootstrap();
      }
    } catch (err: any) {
      setInlineError(err?.message || 'License activation failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOfflineFileName(file.name);
    setInlineError('');
    setInlineSuccess('');
    const reader = new FileReader();
    reader.onload = () => {
      setOfflineContent(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file);
  };

  const handleImportOffline = async () => {
    setInlineError('');
    setInlineSuccess('');
    if (!offlineContent.trim()) {
      setInlineError('Choose a license file or paste its contents first.');
      return;
    }
    setBusyAction('offline');
    try {
      const status = await api<LicenseStatusResponse>('/api/license/import-offline', {
        method: 'POST',
        body: JSON.stringify({ fileContent: offlineContent }),
      });
      applyLicenseStatus(status);
      setOfflineContent('');
      setOfflineFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setInlineSuccess('Offline license verified and applied.');
      showToast('Offline license verified', 'success');
      if (blocking) {
        await refreshBootstrap();
      }
    } catch (err: any) {
      setInlineError(err?.message || 'Offline license could not be verified.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRecheck = async () => {
    setInlineError('');
    setInlineSuccess('');
    setBusyAction('check');
    try {
      const status = await api<LicenseStatusResponse>('/api/license/validate', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      applyLicenseStatus(status);
      if (status.valid) {
        setInlineSuccess(status.message || 'License verified.');
        if (blocking) await refreshBootstrap();
      } else {
        setInlineError(status.message || 'No valid license found.');
      }
    } catch (err: any) {
      setInlineError(err?.message || 'Unable to verify license right now.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveServerConfig = async () => {
    setInlineError('');
    setInlineSuccess('');
    setBusyAction('config');
    try {
      const payload: Record<string, unknown> = {
        productSlug: serverCfg.productSlug,
        autoValidateOnStartup: serverCfg.autoValidateOnStartup,
      };
      if (!licenseConfig.serverConfigLocked) {
        payload.serverUrl = serverCfg.serverUrl;
        payload.ed25519PublicKeyBase64 = serverCfg.ed25519PublicKeyBase64;
      }
      const res = await api<{ ok: boolean; config: LicenseServerConfig; status: LicenseStatusResponse }>(
        '/api/license/config',
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        }
      );
      applyLicenseStatus(res.status, res.config);
      setInlineSuccess('License settings updated.');
      showToast('License settings saved', 'success');
    } catch (err: any) {
      setInlineError(err?.message || 'Failed to save license settings.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="license-modal-title"
      onClick={() => {
        if (!blocking && onClose) onClose();
      }}
    >
      <div
        className="w-full max-w-lg glass-tier-2 rounded-[10px] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.1] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md border border-white/[0.1] bg-[#141820] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 text-[#3B82F6]" />
            </div>
            <div className="min-w-0">
              <h2 id="license-modal-title" className="text-[15px] font-semibold text-[#F3F4F6] truncate">
                {blocking ? 'Activate The Planning Bord' : 'Offline License Verification'}
              </h2>
              <p className="text-xs text-[#9CA3AF] truncate">
                {blocking
                  ? 'Enter your license key or import an offline license file to continue.'
                  : 'Verify a license key online or import a signed offline license file.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Badge tone={badge.tone}>
              <span className="font-mono tracking-wider">{badge.label}</span>
            </Badge>
            {!blocking && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="w-7 h-7 rounded-md flex items-center justify-center text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.06] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Device ID strip */}
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-white/[0.08] bg-[#141820]">
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-wider text-[#6B7280]">Device ID</div>
              <div className="font-mono text-xs font-semibold text-[#F3F4F6] truncate mt-0.5">{shortDeviceId}</div>
            </div>
            <Button variant="secondary" size="xs" onClick={copyDeviceId} disabled={!licenseStatus?.deviceId}>
              <Copy className="w-3 h-3" />
              Copy ID
            </Button>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg border border-white/[0.08] bg-[#0F1218]">
            <button
              type="button"
              onClick={() => {
                setModeTab('key');
                setInlineError('');
                setInlineSuccess('');
              }}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-medium transition-colors ${
                modeTab === 'key'
                  ? 'bg-[#1A1F29] text-[#F3F4F6] border border-white/[0.1]'
                  : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              License Key
            </button>
            <button
              type="button"
              onClick={() => {
                setModeTab('offline');
                setInlineError('');
                setInlineSuccess('');
              }}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-medium transition-colors ${
                modeTab === 'offline'
                  ? 'bg-[#1A1F29] text-[#F3F4F6] border border-white/[0.1]'
                  : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
              }`}
            >
              <FileKey2 className="w-3.5 h-3.5" />
              Offline File (.lic)
            </button>
          </div>

          {modeTab === 'key' ? (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-[#9CA3AF] mb-1.5">
                  License Key
                </label>
                <input
                  type="text"
                  value={licenseKey}
                  onChange={(e) => setLicenseKey(e.target.value.toUpperCase())}
                  placeholder="Enter your license key"
                  className="font-mono"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  disabled={busyAction !== null || !licenseKey.trim()}
                  onClick={handleActivateKey}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {busyAction === 'activate' ? 'Verifying...' : 'Activate License'}
                </Button>
                <Button variant="secondary" disabled={busyAction !== null} onClick={handleRecheck}>
                  <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'check' ? 'animate-spin' : ''}`} />
                  Check license now
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".lic,.json"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="w-3.5 h-3.5" />
                  {offlineFileName || 'Choose .lic file'}
                </Button>
                <span className="text-xs text-[#6B7280]">Works completely offline</span>
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-[#9CA3AF] mb-1.5">
                  Or paste license file contents
                </label>
                <textarea
                  rows={4}
                  value={offlineContent}
                  onChange={(e) => setOfflineContent(e.target.value)}
                  placeholder="Paste the contents of your .lic file"
                  className="font-mono text-xs"
                />
              </div>
              <Button
                variant="primary"
                disabled={busyAction !== null || !offlineContent.trim()}
                onClick={handleImportOffline}
              >
                <FileKey2 className="w-3.5 h-3.5" />
                {busyAction === 'offline' ? 'Verifying...' : 'Verify & Import .lic'}
              </Button>
            </div>
          )}

          {/* Feedback banner */}
          {inlineError && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-md border border-[rgba(239,68,68,0.3)] bg-[rgba(239,68,68,0.12)] text-xs text-[#F87171]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{inlineError}</span>
            </div>
          )}
          {inlineSuccess && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-md border border-[rgba(16,185,129,0.3)] bg-[rgba(16,185,129,0.12)] text-xs text-[#34D399]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{inlineSuccess}</span>
            </div>
          )}

          {/* Collapsible server configuration (hidden in packaged builds and when blocking/unauthorized) */}
          {!blocking && !licenseConfig.serverConfigLocked && hasPermission('manageSettings') && (
          <div className="pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => setShowServerConfig((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors"
            >
              {showServerConfig ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              License server settings
            </button>

            {showServerConfig && (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] uppercase tracking-wider text-[#9CA3AF] mb-1">
                      Server URL
                    </label>
                    <input
                      type="url"
                      value={serverCfg.serverUrl}
                      onChange={(e) => setServerCfg({ ...serverCfg, serverUrl: e.target.value })}
                      placeholder="https://license.yourcompany.com"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-wider text-[#9CA3AF] mb-1">
                      Product Slug
                    </label>
                    <input
                      type="text"
                      value={serverCfg.productSlug}
                      onChange={(e) => setServerCfg({ ...serverCfg, productSlug: e.target.value })}
                      placeholder="planning-bord"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-[#9CA3AF] mb-1">
                    Ed25519 Public Key (Base64)
                  </label>
                  <textarea
                    rows={2}
                    value={serverCfg.ed25519PublicKeyBase64}
                    onChange={(e) => setServerCfg({ ...serverCfg, ed25519PublicKeyBase64: e.target.value })}
                    placeholder="Base64 32-byte Ed25519 public key"
                    className="font-mono text-xs"
                  />
                </div>
                <div className="flex justify-end">
                  <Button variant="secondary" size="xs" disabled={busyAction !== null} onClick={handleSaveServerConfig}>
                    {busyAction === 'config' ? 'Saving...' : 'Save settings'}
                  </Button>
                </div>
              </div>
            )}
          </div>
          )}
        </div>
      </div>
    </div>
  );
};
