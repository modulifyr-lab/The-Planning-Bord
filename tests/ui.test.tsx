// @vitest-environment jsdom
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LicenseSettingsSection } from '../client/components/erp/LicenseSettingsSection';
import { RecoveryScreen } from '../client/components/RecoveryScreen';
import { SetupPage } from '../client/pages/AuthPages';

const mockRefreshBootstrap = vi.fn().mockResolvedValue(undefined);
const mockRefreshLicenseStatus = vi.fn().mockResolvedValue(null);
const mockApplyLicenseStatus = vi.fn();
const mockShowToast = vi.fn();
const mockSetUser = vi.fn();
const mockSaveNetworkConfig = vi.fn().mockResolvedValue({ needsRestart: false, config: { mode: 'standalone' }, lanUrls: [] });

let mockLicenseConfig = {
  serverUrl: '',
  productSlug: 'planning-bord',
  ed25519PublicKeyBase64: '',
  hasClientApiKey: false,
  autoValidateOnStartup: true,
  heartbeatIntervalMinutes: 30,
  serverConfigLocked: false,
};

vi.mock('../client/context/AppContext', () => ({
  useApp: () => ({
    companyName: 'Test Workspace',
    businessType: 'both',
    licenseTier: 'single',
    licenseConfig: mockLicenseConfig,
    licenseStatus: null,
    isReadOnly: false,
    readOnlyReason: null,
    licenseWarningBanner: null,
    upgradePrompt: null,
    clearUpgradePrompt: vi.fn(),
    refreshBootstrap: mockRefreshBootstrap,
    refreshLicenseStatus: mockRefreshLicenseStatus,
    applyLicenseStatus: mockApplyLicenseStatus,
    saveNetworkConfig: mockSaveNetworkConfig,
    hasPermission: () => true,
    showToast: mockShowToast,
    setUser: mockSetUser,
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('UI Components', () => {
  it('renders Setup Wizard without tier picker and keeps sample demo data opt-in unchecked', async () => {
    render(
      <MemoryRouter>
        <SetupPage />
      </MemoryRouter>
    );

    // Step 0 -> CEO
    fireEvent.click(screen.getByText(/CEO \/ Business Owner/i));
    // Step 1 -> Save & Continue
    fireEvent.click(screen.getByRole('button', { name: /Save & Continue/i }));
    // Step 2 -> Business Type -> Continue straight to Admin Account (no Step 3 tier picker!)
    expect(screen.getByText(/Step 2: Business Type/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

    // Admin account step should be visible directly
    await waitFor(() => {
      expect(screen.getByText(/Create Administrator Account/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Step 3: Business Profile/i)).not.toBeInTheDocument();
    expect(screen.getByText(/14-day Professional trial/i)).toBeInTheDocument();

    const demoCheckbox = screen.getByLabelText(/Load sample demo data/i) as HTMLInputElement;
    expect(demoCheckbox.checked).toBe(false);
  });

  it('renders RecoveryScreen with corrupted database warning and backup restore action', () => {
    render(
      <RecoveryScreen
        recovery={{
          recoveryRequired: true,
          errorMessage: 'Database integrity check failed. Original file was preserved.',
          dbPath: '/tmp/workspace.db',
          backupDir: '/tmp/backups',
          backups: [
            {
              filename: 'workspace-daily-2026-12-19.db',
              reason: 'daily',
              sizeBytes: 102400,
              createdAt: '2026-12-19T10:00:00.000Z',
            },
          ],
        }}
        onRecovered={vi.fn()}
      />
    );

    expect(screen.getByText(/Restore Newest Backup \(workspace-daily-2026-12-19\.db\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Database integrity check failed/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Restore$/i })).toBeInTheDocument();
  });

  it('hides license server URL and public key inputs in packaged builds (serverConfigLocked: true)', () => {
    mockLicenseConfig = {
      ...mockLicenseConfig,
      serverUrl: 'https://licensing.official.example',
      ed25519PublicKeyBase64: 'BASE64KEY',
      serverConfigLocked: true,
    };
    render(<LicenseSettingsSection />);
    fireEvent.click(screen.getByRole('button', { name: /License server configuration/i }));

    expect(screen.queryByPlaceholderText(/https:\/\/license\.yourcompany\.com/i)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Base64 32-byte Ed25519 public key/i)).not.toBeInTheDocument();
  });
});
