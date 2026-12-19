import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, Lock } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { Button } from '../components/ui/Primitives';
import type { BusinessType, LicenseTier, User } from '../../server/types';

export const LoginPage: React.FC = () => {
  const { companyName, setUser, showToast } = useApp();
  const navigate = useNavigate();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('password123');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await api<{ user: User; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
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

  return (
    <div className="min-h-screen bg-[#090B0F] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full glass-tier-1 rounded-[10px] p-7 space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="w-10 h-10 rounded-lg border border-white/[0.1] bg-[#141820] flex items-center justify-center mb-3">
            <Building2 className="w-5 h-5 text-[#3B82F6]" />
          </div>
          <h2 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Sign in to workspace</h2>
          <p className="mt-1 text-[13px] text-[#9CA3AF]">{companyName}</p>
        </div>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="username" className="block mb-1">Username</label>
            <input
              id="username"
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username"
            />
          </div>
          <div>
            <label htmlFor="password" className="block mb-1">Password</label>
            <input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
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

        <div className="pt-4 border-t border-white/[0.07] text-xs text-[#9CA3AF] flex justify-between items-center">
          <span className="font-mono">Demo: admin / password123</span>
          <Link to="/setup" className="text-[#60A5FA] hover:underline font-medium">
            Setup Wizard &rarr;
          </Link>
        </div>
      </div>
    </div>
  );
};

export const SetupPage: React.FC = () => {
  const { setUser, refreshBootstrap, showToast } = useApp();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [role, setRole] = useState<'CEO' | 'Single' | 'Employee'>('CEO');
  const [dbMode, setDbMode] = useState<'memory' | 'local'>('memory');
  const [businessType, setBusinessType] = useState<BusinessType>('both');
  const [licenseTier, setLicenseTier] = useState<LicenseTier>('enterprise');
  const [licenseKey, setLicenseKey] = useState('');
  const [companyName, setCompanyName] = useState('ApexTek Solutions');
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminName, setAdminName] = useState('Rajan Mainali');
  const [adminEmail, setAdminEmail] = useState('rijan.d.devil@apextek.com');
  const [adminPassword, setAdminPassword] = useState('password123');
  const [confirmPassword, setConfirmPassword] = useState('password123');
  const [saving, setSaving] = useState(false);

  const handleFinish = async () => {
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
      const res = await api<{ user: User; activationWarning?: string }>('/api/setup/complete', {
        method: 'POST',
        body: JSON.stringify({
          companyName,
          adminName,
          adminEmail,
          adminPassword,
          adminUsername,
          businessType,
          licenseTier: role === 'Single' ? 'single' : licenseTier,
          licenseKey,
        }),
      });
      sessionStorage.removeItem('tpb_logged_out');
      setUser(res.user);
      await refreshBootstrap();
      if (res.activationWarning) {
        showToast(`Workspace ready, but online activation warned: ${res.activationWarning}`, 'warning', { durationMs: 6000 });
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

  return (
    <div className="min-h-screen bg-[#090B0F] flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center mb-5">
        <h2 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">System Setup</h2>
        <p className="mt-1 text-[13px] text-[#9CA3AF]">Configure your ERP workspace profile and administrator account.</p>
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
              <div className="text-xs text-[#9CA3AF] mt-0.5">Set up a new ERP workspace for my company.</div>
            </button>
            <button
              type="button"
              onClick={() => {
                setRole('Single');
                setLicenseTier('single');
                setStep(1);
              }}
              className="w-full text-left p-3.5 rounded-lg border border-white/[0.08] bg-[#141820] hover:border-[#3B82F6]/60 transition-colors"
            >
              <div className="text-[13px] font-medium text-[#F3F4F6]">Single User</div>
              <div className="text-xs text-[#9CA3AF] mt-0.5">Freelancer or solo operator mode.</div>
            </button>
            <div className="pt-2 text-center">
              <Link to="/" className="text-xs text-[#60A5FA] hover:underline">
                Return to Workspace
              </Link>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Step 1: Local Desktop Data Store</h3>
            <div className="space-y-2">
              {(['memory', 'local'] as const).map((m) => (
                <label
                  key={m}
                  className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer ${
                    dbMode === m ? 'border-[#3B82F6]/60 bg-[#3B82F6]/10' : 'border-white/[0.08] bg-[#141820]'
                  }`}
                >
                  <input type="radio" checked={dbMode === m} onChange={() => setDbMode(m)} />
                  <div className="text-[13px] font-medium text-[#F3F4F6]">
                    {m === 'memory' ? 'Embedded Desktop Workspace (Active)' : 'Local Workstation Store'}
                  </div>
                </label>
              ))}
            </div>
            <div className="space-y-2">
              <Button variant="primary" size="md" onClick={() => setStep(role === 'Single' ? 4 : 2)} className="w-full">
                Save &amp; Continue
              </Button>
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
              <Button variant="primary" size="md" onClick={() => setStep(3)} className="w-full">
                Continue
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setStep(1)} className="w-full">
                Back
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Step 3: Business Profile</h3>
            {([
              { id: 'single', title: 'Single User', desc: 'Solo workspace' },
              { id: 'professional', title: 'Medium Business (2-100)', desc: 'Team, finance, HR, and CRM' },
              { id: 'enterprise', title: 'Enterprise (100+)', desc: 'Full analytics, audit logs, and unlimited users' },
            ] as const).map((tier) => (
              <button
                key={tier.id}
                type="button"
                onClick={() => setLicenseTier(tier.id)}
                className={`w-full text-left p-3.5 rounded-lg border transition-colors ${
                  licenseTier === tier.id ? 'border-[#3B82F6]/60 bg-[#3B82F6]/10' : 'border-white/[0.08] bg-[#141820]'
                }`}
              >
                <div className="text-[13px] font-semibold text-[#F3F4F6]">{tier.title}</div>
                <div className="text-xs text-[#9CA3AF] mt-0.5">{tier.desc}</div>
              </button>
            ))}
            {licenseTier !== 'single' && (
              <div>
                <label className="block mb-1">License Key</label>
                <input
                  type="text"
                  className="font-mono"
                  value={licenseKey}
                  onChange={(e) => setLicenseKey(e.target.value.toUpperCase())}
                  placeholder="Enter your license key"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            )}
            <div className="space-y-2 pt-1">
              <Button variant="primary" size="md" onClick={() => setStep(4)} className="w-full">
                Continue
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setStep(2)} className="w-full">
                Back
              </Button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <h3 className="text-[15px] font-semibold text-[#F3F4F6]">Create Administrator Account</h3>
            <div>
              <label className="block mb-1">Company Name</label>
              <input type="text" value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
            </div>
            <div>
              <label className="block mb-1">Username</label>
              <input type="text" value={adminUsername} onChange={(e) => setAdminUsername(e.target.value)} />
            </div>
            <div>
              <label className="block mb-1">Full Name</label>
              <input type="text" value={adminName} onChange={(e) => setAdminName(e.target.value)} />
            </div>
            <div>
              <label className="block mb-1">Email</label>
              <input type="email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} />
            </div>
            <div>
              <label className="block mb-1">Password</label>
              <input type="password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} />
            </div>
            <div>
              <label className="block mb-1">Confirm Password</label>
              <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            </div>
            <div className="space-y-2 pt-1">
              <Button variant="primary" size="md" disabled={saving} onClick={handleFinish} className="w-full">
                {saving ? 'Launching...' : 'Create Account & Launch'}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setStep(role === 'Single' ? 1 : 3)} className="w-full">
                Back
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
