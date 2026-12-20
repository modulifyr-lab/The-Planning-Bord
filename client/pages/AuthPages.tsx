import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, CheckCircle2, Cloud, Laptop, Lock, Network, UserPlus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api, apiAt, localApi, setSessionToken } from '../lib/api';
import { normalizeUrlInput, parseInviteCode } from '../lib/inviteCode';
import { Button } from '../components/ui/Primitives';
import type {
  BusinessType,
  InvitePreviewResponse,
  NetworkMode,
  User,
} from '../../server/types';

export const LoginPage: React.FC = () => {
  const { companyName, setUser, saveNetworkConfig, refreshBootstrap, showToast } = useApp();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'signin' | 'invite'>('signin');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [serverOverride, setServerOverride] = useState('');
  const [preview, setPreview] = useState<InvitePreviewResponse | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [inviteFullName, setInviteFullName] = useState('');
  const [inviteUsername, setInviteUsername] = useState('');
  const [invitePassword, setInvitePassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await api<{ user: User; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setSessionToken(res.token);
      sessionStorage.removeItem('tpb_logged_out');
      setUser(res.user);
      showToast(`Welcome back, ${res.user.fullName}`, 'success');
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  const handleCheckInvite = async () => {
    const parsed = parseInviteCode(inviteCode);
    const targetUrl = parsed.serverUrl || normalizeUrlInput(serverOverride);
    if (!parsed.token) {
      setError('Paste your invite code first.');
      return;
    }
    setPreviewing(true);
    setError('');
    try {
      const data = await apiAt<InvitePreviewResponse>(targetUrl, '/api/invites/preview', {
        method: 'POST',
        body: JSON.stringify({ token: parsed.token }),
      });
      setPreview(data);
      if (!inviteFullName && data.name) {
        setInviteFullName(data.name);
      }
      if (parsed.serverUrl) {
        setServerOverride(parsed.serverUrl);
      }
    } catch (err: any) {
      setPreview(null);
      setError(err.message || 'Could not verify invite code.');
    } finally {
      setPreviewing(false);
    }
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInviteCode(inviteCode);
    const targetUrl = parsed.serverUrl || normalizeUrlInput(serverOverride);
    if (!parsed.token) {
      setError('Invite code is required.');
      return;
    }
    if (invitePassword.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiAt<{ user: User; token: string }>(targetUrl, '/api/auth/accept-invite', {
        method: 'POST',
        body: JSON.stringify({
          token: parsed.token,
          fullName: inviteFullName.trim() || undefined,
          username: inviteUsername.trim(),
          password: invitePassword,
        }),
      });
      if (targetUrl) {
        await saveNetworkConfig({ mode: 'remote', remoteServerUrl: targetUrl });
      }
      setSessionToken(res.token);
      sessionStorage.removeItem('tpb_logged_out');
      setUser(res.user);
      await refreshBootstrap();
      showToast(`Connected and signed in as ${res.user.fullName}`, 'success');
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'Unable to redeem invite code');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090B0F] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full glass-tier-1 rounded-[10px] p-7 space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="w-10 h-10 rounded-lg border border-white/[0.1] bg-[#141820] flex items-center justify-center mb-3">
            <Building2 className="w-5 h-5 text-[#3B82F6]" />
          </div>
          <h2 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">
            {mode === 'signin' ? 'Sign in to workspace' : 'Join with Invite'}
          </h2>
          <p className="mt-1 text-[13px] text-[#9CA3AF]">{companyName || 'The Planning Bord'}</p>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0F1218] border border-white/[0.07]">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError('');
            }}
            className={`py-1.5 px-3 rounded-md text-xs font-medium transition-colors ${
              mode === 'signin'
                ? 'bg-[#1A1F29] text-[#F3F4F6]'
                : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('invite');
              setError('');
            }}
            className={`py-1.5 px-3 rounded-md text-xs font-medium transition-colors ${
              mode === 'invite'
                ? 'bg-[#1A1F29] text-[#F3F4F6]'
                : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
            }`}
          >
            Join with Invite
          </button>
        </div>

        {mode === 'signin' ? (
          <form className="space-y-4" onSubmit={handleSignIn}>
            <div>
              <label htmlFor="username" className="block mb-1">Username</label>
              <input
                id="username"
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter your username"
              />
            </div>
            <div>
              <label htmlFor="password" className="block mb-1">Password</label>
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
              />
            </div>

            {error && (
              <div className="rounded-md border border-[rgba(239,68,68,0.25)] bg-[rgba(239,68,68,0.12)] px-3 py-2 text-xs text-[#F87171] text-center">
                {error}
              </div>
            )}

            <Button type="submit" variant="primary" size="md" disabled={loading} className="w-full">
              <Lock className="w-3.5 h-3.5" />
              <span>{loading ? 'Signing in...' : 'Sign in'}</span>
            </Button>
          </form>
        ) : (
          <form className="space-y-3.5" onSubmit={handleAcceptInvite}>
            <div>
              <label htmlFor="invite-code" className="block mb-1">Invite Code</label>
              <div className="flex gap-2">
                <input
                  id="invite-code"
                  type="text"
                  required
                  className="font-mono flex-1"
                  value={inviteCode}
                  onChange={(e) => {
                    setInviteCode(e.target.value);
                    setPreview(null);
                  }}
                  placeholder="Paste invite code from manager"
                  autoComplete="off"
                  spellCheck={false}
                />
                <Button type="button" variant="secondary" size="sm" disabled={previewing} onClick={handleCheckInvite}>
                  {previewing ? 'Checking...' : 'Check'}
                </Button>
              </div>
            </div>

            {!parseInviteCode(inviteCode).serverUrl && (
              <div>
                <label htmlFor="invite-server" className="block mb-1">Server URL (optional for LAN / Cloud)</label>
                <input
                  id="invite-server"
                  type="text"
                  className="font-mono"
                  value={serverOverride}
                  onChange={(e) => {
                    setServerOverride(e.target.value);
                    setPreview(null);
                  }}
                  placeholder="e.g. http://192.168.1.25:3000 or https://..."
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            )}

            {preview && (
              <div className="rounded-lg border border-[rgba(16,185,129,0.3)] bg-[rgba(16,185,129,0.08)] px-3 py-2.5 text-xs text-[#A7F3D0] flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#34D399]" />
                <div>
                  <div className="font-semibold text-[#F3F4F6]">{preview.companyName}</div>
                  <div>Role: <span className="font-medium text-[#34D399]">{preview.role}</span>{preview.name ? ` · For ${preview.name}` : ''}</div>
                </div>
              </div>
            )}

            <div>
              <label htmlFor="invite-fullname" className="block mb-1">Full Name</label>
              <input
                id="invite-fullname"
                type="text"
                value={inviteFullName}
                onChange={(e) => setInviteFullName(e.target.value)}
                placeholder="Your full name"
              />
            </div>
            <div>
              <label htmlFor="invite-username" className="block mb-1">Username</label>
              <input
                id="invite-username"
                type="text"
                required
                autoComplete="username"
                value={inviteUsername}
                onChange={(e) => setInviteUsername(e.target.value)}
                placeholder="Choose a username"
              />
            </div>
            <div>
              <label htmlFor="invite-password" className="block mb-1">Password</label>
              <input
                id="invite-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={invitePassword}
                onChange={(e) => setInvitePassword(e.target.value)}
                placeholder="Minimum 8 characters"
              />
            </div>

            {error && (
              <div className="rounded-md border border-[rgba(239,68,68,0.25)] bg-[rgba(239,68,68,0.12)] px-3 py-2 text-xs text-[#F87171] text-center">
                {error}
              </div>
            )}

            <Button type="submit" variant="primary" size="md" disabled={loading} className="w-full">
              <UserPlus className="w-3.5 h-3.5" />
              <span>{loading ? 'Connecting...' : 'Create Account & Join'}</span>
            </Button>
          </form>
        )}

        <div className="pt-4 border-t border-white/[0.07] text-xs text-[#9CA3AF] flex justify-end items-center">
          <Link to="/setup" className="text-[#60A5FA] hover:underline font-medium">
            Setup Wizard &rarr;
          </Link>
        </div>
      </div>
    </div>
  );
};

export const SetupPage: React.FC = () => {
  const { setUser, refreshBootstrap, saveNetworkConfig, showToast } = useApp();
  const navigate = useNavigate();
  const [step, setStep] = useState(0); // 0=who, 1=network mode, 2=business type, 4=admin, 5=join invite
  const [role, setRole] = useState<'CEO' | 'Single' | 'Employee'>('CEO');
  const [networkMode, setNetworkMode] = useState<NetworkMode>('standalone');
  const [remoteUrl, setRemoteUrl] = useState('');
  const [remoteTested, setRemoteTested] = useState<string | null>(null);
  const [testingRemote, setTestingRemote] = useState(false);

  const [businessType, setBusinessType] = useState<BusinessType>('both');
  const [licenseKey, setLicenseKey] = useState('');
  const [loadDemoData, setLoadDemoData] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  // Join with Invite state
  const [joinCode, setJoinCode] = useState('');
  const [joinServerOverride, setJoinServerOverride] = useState('');
  const [joinPreview, setJoinPreview] = useState<InvitePreviewResponse | null>(null);
  const [joinChecking, setJoinChecking] = useState(false);
  const [joinFullName, setJoinFullName] = useState('');
  const [joinUsername, setJoinUsername] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [joinError, setJoinError] = useState('');

  const handleTestRemote = async () => {
    const clean = normalizeUrlInput(remoteUrl);
    if (!clean) {
      showToast('Enter a valid http:// or https:// server URL', 'error');
      return;
    }
    setTestingRemote(true);
    setRemoteTested(null);
    try {
      const res = await localApi<{ ok: boolean; companyName: string; serverUrl: string }>('/api/network/test', {
        method: 'POST',
        body: JSON.stringify({ serverUrl: clean }),
      });
      setRemoteUrl(res.serverUrl);
      setRemoteTested(res.companyName || res.serverUrl);
      showToast('Connected to server successfully', 'success');
    } catch (err: any) {
      showToast(err.message || 'Could not reach server', 'error');
    } finally {
      setTestingRemote(false);
    }
  };

  const handleConnectRemoteExisting = async () => {
    const clean = normalizeUrlInput(remoteUrl);
    if (!clean) {
      showToast('Enter a valid server URL first', 'error');
      return;
    }
    setSaving(true);
    try {
      await localApi('/api/network/test', {
        method: 'POST',
        body: JSON.stringify({ serverUrl: clean }),
      });
      await saveNetworkConfig({ mode: 'remote', remoteServerUrl: clean });
      setUser(null);
      await refreshBootstrap();
      showToast('Connected to remote workspace', 'success');
      navigate('/login');
    } catch (err: any) {
      showToast(err.message || 'Could not connect to server', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleFinish = async () => {
    if (!companyName.trim()) {
      showToast('Company name is required', 'error');
      return;
    }
    if (!adminUsername.trim() || !adminName.trim() || !adminEmail.trim()) {
      showToast('Complete all administrator account fields', 'error');
      return;
    }
    if (adminPassword.length < 8) {
      showToast('Password must be at least 8 characters', 'error');
      return;
    }
    if (adminPassword !== confirmPassword) {
      showToast('Passwords do not match', 'error');
      return;
    }
    setSaving(true);
    try {
      const netStatus = await saveNetworkConfig({
        mode: networkMode === 'host' ? 'host' : 'standalone',
      });
      const res = await api<{ user: User; token: string; activationWarning?: string }>('/api/setup/complete', {
        method: 'POST',
        body: JSON.stringify({
          companyName,
          adminName,
          adminEmail,
          adminPassword,
          adminUsername,
          businessType,
          licenseKey: licenseKey.trim() || undefined,
          loadDemoData,
        }),
      });
      setSessionToken(res.token);
      sessionStorage.removeItem('tpb_logged_out');
      setUser(res.user);
      await refreshBootstrap();
      if (netStatus.needsRestart) {
        showToast('Workspace ready. Restart the app from Settings → Network & Team to open LAN hosting.', 'info', {
          durationMs: 7000,
        });
      } else if (res.activationWarning) {
        showToast(`Workspace ready, but online activation warned: ${res.activationWarning}`, 'warning', {
          durationMs: 6000,
        });
      } else {
        showToast('Workspace configured!', 'success');
      }
      navigate('/');
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyJoinInvite = async () => {
    const parsed = parseInviteCode(joinCode);
    const targetUrl = parsed.serverUrl || normalizeUrlInput(joinServerOverride);
    if (!parsed.token) {
      setJoinError('Paste the invite code your manager sent you.');
      return;
    }
    setJoinChecking(true);
    setJoinError('');
    try {
      const data = await apiAt<InvitePreviewResponse>(targetUrl, '/api/invites/preview', {
        method: 'POST',
        body: JSON.stringify({ token: parsed.token }),
      });
      setJoinPreview(data);
      if (!joinFullName && data.name) {
        setJoinFullName(data.name);
      }
      if (parsed.serverUrl) {
        setJoinServerOverride(parsed.serverUrl);
      }
    } catch (err: any) {
      setJoinPreview(null);
      setJoinError(err.message || 'Could not reach server or verify invite code.');
    } finally {
      setJoinChecking(false);
    }
  };

  const handleCompleteJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInviteCode(joinCode);
    const targetUrl = parsed.serverUrl || normalizeUrlInput(joinServerOverride);
    if (!parsed.token) {
      setJoinError('Invite code is required.');
      return;
    }
    if (!joinUsername.trim() || joinPassword.length < 8) {
      setJoinError('Choose a username and password (at least 8 characters).');
      return;
    }
    setSaving(true);
    setJoinError('');
    try {
      const res = await apiAt<{ user: User; token: string }>(targetUrl, '/api/auth/accept-invite', {
        method: 'POST',
        body: JSON.stringify({
          token: parsed.token,
          fullName: joinFullName.trim() || undefined,
          username: joinUsername.trim(),
          password: joinPassword,
        }),
      });
      if (targetUrl) {
        await saveNetworkConfig({ mode: 'remote', remoteServerUrl: targetUrl });
      }
      setSessionToken(res.token);
      sessionStorage.removeItem('tpb_logged_out');
      setUser(res.user);
      await refreshBootstrap();
      showToast(`Welcome to ${joinPreview?.companyName || 'the workspace'}, ${res.user.fullName}!`, 'success');
      navigate('/');
    } catch (err: any) {
      setJoinError(err.message || 'Could not join workspace.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090B0F] flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center mb-5">
        <h2 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">System Setup</h2>
        <p className="mt-1 text-[13px] text-[#9CA3AF]">
          {step === 5
            ? 'Enter your invite code to connect straight into your team workspace.'
            : 'Configure your ERP workspace mode and administrator account.'}
        </p>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md glass-tier-1 rounded-[10px] p-6">
        {step === 0 && (
          <div className="space-y-3">
            <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Who are you?</h3>
            <button
              type="button"
              onClick={() => {
                setRole('CEO');
                setStep(1);
              }}
              className="w-full text-left p-3.5 rounded-lg border border-white/[0.08] bg-[#141820] hover:border-[#3B82F6]/60 transition-colors"
            >
              <div className="text-[13px] font-medium text-[#F3F4F6]">CEO / Business Owner</div>
              <div className="text-xs text-[#9CA3AF] mt-0.5">Create a new workspace for your company (standalone, LAN host, or cloud).</div>
            </button>
            <button
              type="button"
              onClick={() => {
                setRole('Single');
                setNetworkMode('standalone');
                setStep(1);
              }}
              className="w-full text-left p-3.5 rounded-lg border border-white/[0.08] bg-[#141820] hover:border-[#3B82F6]/60 transition-colors"
            >
              <div className="text-[13px] font-medium text-[#F3F4F6]">Single User</div>
              <div className="text-xs text-[#9CA3AF] mt-0.5">Private local workspace for a freelancer or solo operator.</div>
            </button>
            <button
              type="button"
              onClick={() => {
                setRole('Employee');
                setJoinError('');
                setStep(5);
              }}
              className="w-full text-left p-3.5 rounded-lg border border-[#3B82F6]/40 bg-[#3B82F6]/10 hover:border-[#3B82F6]/80 transition-colors"
            >
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#F3F4F6]">
                <UserPlus className="w-4 h-4 text-[#60A5FA]" />
                <span>Join Team with Invite Code</span>
              </div>
              <div className="text-xs text-[#9CA3AF] mt-0.5">Already invited by your manager? Paste your code and connect right away.</div>
            </button>
            <div className="pt-2 text-center">
              <Link to="/login" className="text-xs text-[#60A5FA] hover:underline">
                Already have an account? Sign in
              </Link>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Step 1: How Will Your Team Connect?</h3>
            <div className="space-y-2.5">
              {([
                {
                  id: 'standalone' as const,
                  Icon: Laptop,
                  title: 'Standalone (This PC Only)',
                  desc: 'Data stays private on this computer. Switch to LAN Host or Cloud anytime later.',
                },
                {
                  id: 'host' as const,
                  Icon: Network,
                  title: 'Office LAN Host (Shared on Wi-Fi)',
                  desc: 'Use this PC as the host so managers and employees on your network can join by invite.',
                },
                {
                  id: 'remote' as const,
                  Icon: Cloud,
                  title: 'Connect to Cloud / Existing Host',
                  desc: 'Link this desktop app to your company’s hosted server URL (best for remote teams).',
                },
              ]).map(({ id, Icon, title, desc }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setNetworkMode(id)}
                  className={`w-full text-left p-3.5 rounded-lg border transition-colors flex items-start gap-3 ${
                    networkMode === id ? 'border-[#3B82F6]/60 bg-[#3B82F6]/10' : 'border-white/[0.08] bg-[#141820]'
                  }`}
                >
                  <Icon className="w-4 h-4 text-[#60A5FA] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[13px] font-semibold text-[#F3F4F6]">{title}</div>
                    <div className="text-xs text-[#9CA3AF] mt-0.5">{desc}</div>
                  </div>
                </button>
              ))}
            </div>

            {networkMode === 'remote' && (
              <div className="space-y-2 pt-1">
                <label className="block mb-1">Company Server URL</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    className="font-mono flex-1"
                    value={remoteUrl}
                    onChange={(e) => {
                      setRemoteUrl(e.target.value);
                      setRemoteTested(null);
                    }}
                    placeholder="https://erp.company.com or http://192.168.1.25:3000"
                  />
                  <Button type="button" variant="secondary" size="sm" disabled={testingRemote} onClick={handleTestRemote}>
                    {testingRemote ? 'Testing...' : 'Test'}
                  </Button>
                </div>
                {remoteTested && (
                  <p className="text-xs text-[#34D399]">Server reachable: {remoteTested}</p>
                )}
              </div>
            )}

            <div className="space-y-2">
              {networkMode === 'remote' ? (
                <Button variant="primary" size="md" disabled={saving || !remoteUrl.trim()} onClick={handleConnectRemoteExisting} className="w-full">
                  {saving ? 'Connecting...' : 'Connect & Sign In'}
                </Button>
              ) : (
                <Button variant="primary" size="md" onClick={() => setStep(role === 'Single' ? 4 : 2)} className="w-full">
                  Save &amp; Continue
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => setStep(0)} className="w-full">
                Back
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Step 2: Business Type</h3>
            {([
              { id: 'product-only', title: 'Product-Based Only', desc: 'Inventory, suppliers, POs, and sales orders.' },
              { id: 'service-only', title: 'Service-Based Only', desc: 'Services, billable time, contracts, and quotes.' },
              { id: 'both', title: 'Both Product & Service', desc: 'Full ERP suite for products and services.' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBusinessType(opt.id)}
                className={`w-full text-left p-3.5 rounded-lg border transition-colors ${
                  businessType === opt.id ? 'border-[#3B82F6]/60 bg-[#3B82F6]/10' : 'border-white/[0.08] bg-[#141820]'
                }`}
              >
                <div className="text-[13px] font-semibold text-[#F3F4F6]">{opt.title}</div>
                <div className="text-xs text-[#9CA3AF] mt-0.5">{opt.desc}</div>
              </button>
            ))}
            <div className="space-y-2 pt-1">
              <Button variant="primary" size="md" onClick={() => setStep(4)} className="w-full">
                Continue
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setStep(1)} className="w-full">
                Back
              </Button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Create Administrator Account</h3>
            <div className="rounded-lg border border-[rgba(59,130,246,0.28)] bg-[rgba(59,130,246,0.08)] px-3 py-2 text-xs text-[#BFDBFE]">
              New workspaces start empty with a 14-day Professional trial. Enter a license key below now or activate later in Settings.
            </div>
            <div>
              <label className="block mb-1">Company Name</label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Your company or organization name"
              />
            </div>
            <div>
              <label className="block mb-1">Username</label>
              <input
                type="text"
                autoComplete="username"
                value={adminUsername}
                onChange={(e) => setAdminUsername(e.target.value)}
                placeholder="e.g. alex.admin"
              />
            </div>
            <div>
              <label className="block mb-1">Full Name</label>
              <input
                type="text"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="Full name"
              />
            </div>
            <div>
              <label className="block mb-1">Email</label>
              <input
                type="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="name@company.com"
              />
            </div>
            <div>
              <label className="block mb-1">Password</label>
              <input
                type="password"
                autoComplete="new-password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="Minimum 8 characters"
              />
            </div>
            <div>
              <label className="block mb-1">Confirm Password</label>
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
              />
            </div>
            <div>
              <label className="block mb-1">License Key (optional)</label>
              <input
                type="text"
                className="font-mono"
                value={licenseKey}
                onChange={(e) => setLicenseKey(e.target.value.toUpperCase())}
                placeholder="Leave blank to start 14-day Professional trial"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <label className="flex items-start gap-2.5 rounded-lg border border-white/[0.08] bg-[#141820] px-3 py-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={loadDemoData}
                onChange={(e) => setLoadDemoData(e.target.checked)}
                className="mt-0.5 rounded border-white/20 bg-[#0F1218] text-[#3B82F6] focus:ring-[#3B82F6]"
              />
              <span className="text-xs text-[#D1D5DB]">
                Load sample demo data (for evaluation)
                <span className="block text-[11px] text-[#6B7280] mt-0.5">
                  Leave unchecked to start with a clean, empty production workspace.
                </span>
              </span>
            </label>
            <div className="space-y-2 pt-1">
              <Button variant="primary" size="md" disabled={saving} onClick={handleFinish} className="w-full">
                {saving ? 'Launching...' : 'Create Account & Launch'}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setStep(role === 'Single' ? 1 : 2)} className="w-full">
                Back
              </Button>
            </div>
          </div>
        )}

        {step === 5 && (
          <form onSubmit={handleCompleteJoin} className="space-y-3.5">
            <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Join Company with Invite</h3>
            <div>
              <label className="block mb-1">Invite Code</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  className="font-mono flex-1"
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(e.target.value);
                    setJoinPreview(null);
                  }}
                  placeholder="Paste invite code"
                  autoComplete="off"
                  spellCheck={false}
                />
                <Button type="button" variant="secondary" size="sm" disabled={joinChecking} onClick={handleVerifyJoinInvite}>
                  {joinChecking ? 'Checking...' : 'Verify'}
                </Button>
              </div>
              <p className="text-[11px] text-[#6B7280] mt-1">
                Accepts office LAN invite codes, cloud invite codes, or direct tokens.
              </p>
            </div>

            {!parseInviteCode(joinCode).serverUrl && (
              <div>
                <label className="block mb-1">Company Server URL (if not in code)</label>
                <input
                  type="text"
                  className="font-mono"
                  value={joinServerOverride}
                  onChange={(e) => {
                    setJoinServerOverride(e.target.value);
                    setJoinPreview(null);
                  }}
                  placeholder="e.g. http://192.168.1.25:3000 or https://erp.company.com"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            )}

            {joinPreview && (
              <div className="rounded-lg border border-[rgba(16,185,129,0.3)] bg-[rgba(16,185,129,0.08)] px-3.5 py-2.5 text-xs flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#34D399]" />
                <div>
                  <div className="font-semibold text-[#F3F4F6]">{joinPreview.companyName}</div>
                  <div className="text-[#A7F3D0] mt-0.5">
                    Assigned role: <span className="font-semibold">{joinPreview.role}</span>
                    {joinPreview.expiresAt ? ` · Valid until ${new Date(joinPreview.expiresAt).toLocaleDateString()}` : ''}
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="block mb-1">Your Full Name</label>
              <input
                type="text"
                value={joinFullName}
                onChange={(e) => setJoinFullName(e.target.value)}
                placeholder="Full name"
              />
            </div>
            <div>
              <label className="block mb-1">Choose a Username</label>
              <input
                type="text"
                required
                autoComplete="username"
                value={joinUsername}
                onChange={(e) => setJoinUsername(e.target.value)}
                placeholder="e.g. sarah.k"
              />
            </div>
            <div>
              <label className="block mb-1">Set Your Password</label>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={joinPassword}
                onChange={(e) => setJoinPassword(e.target.value)}
                placeholder="Minimum 8 characters"
              />
            </div>

            {joinError && (
              <div className="rounded-md border border-[rgba(239,68,68,0.25)] bg-[rgba(239,68,68,0.12)] px-3 py-2 text-xs text-[#F87171] text-center">
                {joinError}
              </div>
            )}

            <div className="space-y-2 pt-1">
              <Button type="submit" variant="primary" size="md" disabled={saving} className="w-full">
                <UserPlus className="w-3.5 h-3.5" />
                <span>{saving ? 'Connecting...' : 'Connect & Join Workspace'}</span>
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setStep(0)} className="w-full">
                Back
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
