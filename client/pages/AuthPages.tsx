import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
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
    <div className="min-h-screen flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full app-card p-8 space-y-6">
        <div className="text-center">
          <h2 className="text-3xl font-bold text-app-foreground">Sign in to your account</h2>
          <p className="mt-2 text-sm text-app-foreground-muted">{companyName}</p>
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

          {error && <div className="text-red-500 text-sm text-center">{error}</div>}

          <button type="submit" disabled={loading} className="app-button-primary w-full">
            <Lock className="w-4 h-4" />
            <span>{loading ? 'Signing in...' : 'Sign in'}</span>
          </button>
        </form>

        <div className="pt-4 border-t border-app-border text-xs text-app-foreground-muted flex justify-between items-center">
          <span>Demo: admin / password123</span>
          <Link to="/setup" className="text-app-primary hover:underline font-medium">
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
  const [dbMode, setDbMode] = useState<'memory' | 'local' | 'cloud'>('memory');
  const [businessType, setBusinessType] = useState<BusinessType>('both');
  const [licenseTier, setLicenseTier] = useState<LicenseTier>('enterprise');
  const [licenseKey, setLicenseKey] = useState('TPB-ENT-2026-APEXTEK');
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
      const res = await api<{ user: User }>('/api/setup/complete', {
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
      showToast('Workspace configured!', 'success');
      navigate('/');
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center mb-6">
        <h2 className="text-3xl font-bold text-app-foreground">System Setup</h2>
        <p className="mt-2 text-sm text-app-foreground-muted">Welcome to The Planning Bord. Let&apos;s get you set up.</p>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md app-card p-8">
        {step === 0 && (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-app-foreground">Who are you?</h3>
            <button
              type="button"
              onClick={() => { setRole('CEO'); setStep(1); }}
              className="w-full text-left p-4 rounded-2xl border border-app-border hover:border-app-primary transition-colors"
            >
              <div className="font-medium text-app-foreground">CEO / Business Owner</div>
              <div className="text-xs text-app-foreground-muted">Set up a new ERP workspace for my company.</div>
            </button>
            <button
              type="button"
              onClick={() => { setRole('Single'); setLicenseTier('single'); setStep(1); }}
              className="w-full text-left p-4 rounded-2xl border border-app-border hover:border-app-primary transition-colors"
            >
              <div className="font-medium text-app-foreground">Single User</div>
              <div className="text-xs text-app-foreground-muted">Freelancer or solo operator mode.</div>
            </button>
            <div className="pt-2 text-center">
              <Link to="/" className="text-xs text-app-primary hover:underline">
                Return to Workspace
              </Link>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-app-foreground">Step 1: Data Store</h3>
            <div className="space-y-2">
              {(['memory', 'local', 'cloud'] as const).map((m) => (
                <label key={m} className="flex items-center gap-3 p-3 rounded-2xl border border-app-border cursor-pointer">
                  <input type="radio" checked={dbMode === m} onChange={() => setDbMode(m)} />
                  <div>
                    <div className="text-sm font-medium text-app-foreground capitalize">
                      {m === 'memory' ? 'In-Memory Workspace (Active)' : m === 'local' ? 'Local Storage' : 'Cloud SQL (Configurable)'}
                    </div>
                  </div>
                </label>
              ))}
            </div>
            <button type="button" onClick={() => setStep(role === 'Single' ? 4 : 2)} className="app-button-primary w-full">
              Save &amp; Continue
            </button>
            <button type="button" onClick={() => setStep(0)} className="app-button-ghost w-full text-sm">
              Back
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-app-foreground">Step 2: Business Type</h3>
            {([
              { id: 'product-only', title: 'Product-Based Only', desc: 'Inventory, suppliers, POs, and sales orders.' },
              { id: 'service-only', title: 'Service-Based Only', desc: 'Services, billable time, contracts, and quotes.' },
              { id: 'both', title: 'Both Product & Service', desc: 'Full ERP suite for products and services.' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBusinessType(opt.id)}
                className={`w-full text-left p-4 rounded-2xl border transition-colors ${
                  businessType === opt.id ? 'border-app-primary bg-app-primary/10' : 'border-app-border'
                }`}
              >
                <div className="text-sm font-semibold text-app-foreground">{opt.title}</div>
                <div className="text-xs text-app-foreground-muted">{opt.desc}</div>
              </button>
            ))}
            <button type="button" onClick={() => setStep(3)} className="app-button-primary w-full">
              Continue
            </button>
            <button type="button" onClick={() => setStep(1)} className="app-button-ghost w-full text-sm">
              Back
            </button>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-app-foreground">Step 3: Business Profile</h3>
            {([
              { id: 'single', title: 'Single User', desc: 'Solo workspace' },
              { id: 'professional', title: 'Medium Business (2-100)', desc: 'Team, finance, HR, and CRM' },
              { id: 'enterprise', title: 'Enterprise (100+)', desc: 'Full analytics, audit logs, and unlimited users' },
            ] as const).map((tier) => (
              <button
                key={tier.id}
                type="button"
                onClick={() => setLicenseTier(tier.id)}
                className={`w-full text-left p-4 rounded-2xl border transition-colors ${
                  licenseTier === tier.id ? 'border-app-primary bg-app-primary/10' : 'border-app-border'
                }`}
              >
                <div className="text-sm font-semibold text-app-foreground">{tier.title}</div>
                <div className="text-xs text-app-foreground-muted">{tier.desc}</div>
              </button>
            ))}
            {licenseTier !== 'single' && (
              <div>
                <label className="block mb-1">License Key</label>
                <input type="text" value={licenseKey} onChange={(e) => setLicenseKey(e.target.value)} />
              </div>
            )}
            <button type="button" onClick={() => setStep(4)} className="app-button-primary w-full">
              Continue
            </button>
            <button type="button" onClick={() => setStep(2)} className="app-button-ghost w-full text-sm">
              Back
            </button>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-app-foreground">Create Administrator Account</h3>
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
            <button type="button" disabled={saving} onClick={handleFinish} className="app-button-primary w-full">
              {saving ? 'Launching...' : 'Create Account & Launch'}
            </button>
            <button type="button" onClick={() => setStep(role === 'Single' ? 1 : 3)} className="app-button-ghost w-full text-sm">
              Back
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
