import type { LicenseLimits, LicenseTier } from './types.js';

export type CanonicalFeatureKey =
  | 'calendar'
  | 'dashboard'
  | 'export'
  | 'smtp'
  | 'finance'
  | 'tools'
  | 'employees'
  | 'support'
  | 'mobile'
  | 'crm'
  | 'assets'
  | 'slaTracking'
  | 'auditLogs';

export type NumericLimitKey =
  | 'maxUsers'
  | 'maxEmployees'
  | 'maxItems'
  | 'maxServices'
  | 'maxTools'
  | 'maxClients'
  | 'maxProjects';

export const ALL_CANONICAL_FEATURES: CanonicalFeatureKey[] = [
  'calendar',
  'dashboard',
  'export',
  'smtp',
  'finance',
  'tools',
  'employees',
  'support',
  'mobile',
  'crm',
  'assets',
  'slaTracking',
  'auditLogs',
];

export const TIER_ORDER: LicenseTier[] = ['single', 'professional', 'enterprise'];

/**
 * Exact built-in fallback limits per tier.
 * Never grants more than `professional` when unlicensed or unconfigured.
 */
export function getTierFallbackLimits(tier: LicenseTier): LicenseLimits {
  if (tier === 'single') {
    return {
      maxUsers: 1,
      maxEmployees: 0,
      maxItems: 75,
      maxServices: 10,
      maxTools: 0,
      maxClients: 5,
      maxProjects: 2,
      hasCalendar: true,
      hasDashboard: false,
      hasExport: false,
      hasSmtp: false,
      hasFinance: false,
      hasTools: false,
      hasEmployees: false,
      supportIncluded: false,
      hasMobile: false,
      hasCrm: false,
      hasAssets: false,
      hasSlaTracking: false,
      hasAuditLogs: false,
    };
  }
  if (tier === 'enterprise') {
    return {
      maxUsers: -1,
      maxEmployees: -1,
      maxItems: -1,
      maxServices: -1,
      maxTools: -1,
      maxClients: -1,
      maxProjects: -1,
      hasCalendar: true,
      hasDashboard: true,
      hasExport: true,
      hasSmtp: true,
      hasFinance: true,
      hasTools: true,
      hasEmployees: true,
      supportIncluded: true,
      hasMobile: true,
      hasCrm: true,
      hasAssets: true,
      hasSlaTracking: true,
      hasAuditLogs: true,
    };
  }
  // professional (also used for 14-day trial)
  return {
    maxUsers: 15,
    maxEmployees: 50,
    maxItems: 2000,
    maxServices: 100,
    maxTools: 100,
    maxClients: 500,
    maxProjects: 100,
    hasCalendar: true,
    hasDashboard: true,
    hasExport: true,
    hasSmtp: true,
    hasFinance: true,
    hasTools: true,
    hasEmployees: true,
    supportIncluded: true,
    hasMobile: true,
    hasCrm: true,
    hasAssets: true,
    hasSlaTracking: true,
    hasAuditLogs: false,
  };
}

export function getTierFallbackFeatures(tier: LicenseTier): CanonicalFeatureKey[] {
  if (tier === 'single') {
    return ['calendar'];
  }
  if (tier === 'professional') {
    return ALL_CANONICAL_FEATURES.filter((f) => f !== 'auditLogs');
  }
  return [...ALL_CANONICAL_FEATURES];
}

const FEATURE_TO_LIMIT_FIELD: Record<CanonicalFeatureKey, keyof LicenseLimits> = {
  calendar: 'hasCalendar',
  dashboard: 'hasDashboard',
  export: 'hasExport',
  smtp: 'hasSmtp',
  finance: 'hasFinance',
  tools: 'hasTools',
  employees: 'hasEmployees',
  support: 'supportIncluded',
  mobile: 'hasMobile',
  crm: 'hasCrm',
  assets: 'hasAssets',
  slaTracking: 'hasSlaTracking',
  auditLogs: 'hasAuditLogs',
};

export function findRequiredTierForFeature(feature: CanonicalFeatureKey): LicenseTier {
  const field = FEATURE_TO_LIMIT_FIELD[feature];
  for (const tier of TIER_ORDER) {
    if (getTierFallbackLimits(tier)[field]) return tier;
  }
  return 'enterprise';
}

export function findRequiredTierForLimit(limitKey: NumericLimitKey, neededCount: number): LicenseTier {
  for (const tier of TIER_ORDER) {
    const val = getTierFallbackLimits(tier)[limitKey];
    if (val === -1 || val >= neededCount) return tier;
  }
  return 'enterprise';
}

export function checkFeatureEnabled(
  feature: CanonicalFeatureKey,
  effectiveLimits: LicenseLimits
): {
  allowed: boolean;
  code?: 'FEATURE_LOCKED';
  feature?: CanonicalFeatureKey;
  requiredTier?: LicenseTier;
  error?: string;
} {
  const field = FEATURE_TO_LIMIT_FIELD[feature];
  if (effectiveLimits[field]) return { allowed: true };
  const requiredTier = findRequiredTierForFeature(feature);
  return {
    allowed: false,
    code: 'FEATURE_LOCKED',
    feature,
    requiredTier,
    error: `The "${feature}" feature requires the ${requiredTier} plan or higher.`,
  };
}

export function checkNumericLimit(
  limitKey: NumericLimitKey,
  currentCount: number,
  effectiveLimits: LicenseLimits
): {
  allowed: boolean;
  code?: 'LIMIT_REACHED';
  limit?: NumericLimitKey;
  current?: number;
  max?: number;
  requiredTier?: LicenseTier;
  error?: string;
} {
  const max = effectiveLimits[limitKey];
  if (typeof max !== 'number' || max === -1) return { allowed: true };
  if (currentCount < max) return { allowed: true };
  const requiredTier = findRequiredTierForLimit(limitKey, currentCount + 1);
  return {
    allowed: false,
    code: 'LIMIT_REACHED',
    limit: limitKey,
    current: currentCount,
    max,
    requiredTier,
    error: `Plan limit reached for ${limitKey} (${currentCount}/${max}). Upgrade to the ${requiredTier} plan to add more.`,
  };
}

export type RouteAccessPolicyClass =
  | 'public'
  | 'always-allowed-when-readonly'
  | 'write-protected';

export interface RoutePolicyEntry {
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  pattern: string;
  policy: RouteAccessPolicyClass;
}

/**
 * Exhaustive central classification for every mutating /api/* route.
 * Any mutating route NOT matched by this table fails closed at runtime
 * and fails the route-classification automated test.
 */
export const ROUTE_ACCESS_POLICY: RoutePolicyEntry[] = [
  // Public auth & initial setup
  { method: 'POST', pattern: '/auth/login', policy: 'public' },
  { method: 'POST', pattern: '/auth/logout', policy: 'public' },
  { method: 'POST', pattern: '/auth/accept-invite', policy: 'public' },
  { method: 'POST', pattern: '/auth/check-username', policy: 'public' },
  { method: 'POST', pattern: '/invites/preview', policy: 'public' },
  { method: 'POST', pattern: '/setup/complete', policy: 'public' },
  { method: 'POST', pattern: '/setup/load-demo', policy: 'public' },

  // Recovery & automatic/manual backups — always allowed even in read-only mode
  { method: 'POST', pattern: '/recovery/restore', policy: 'public' },
  { method: 'POST', pattern: '/system/backups/create', policy: 'always-allowed-when-readonly' },
  { method: 'POST', pattern: '/system/backups/restore', policy: 'always-allowed-when-readonly' },
  { method: 'POST', pattern: '/system/backup/export', policy: 'always-allowed-when-readonly' },
  { method: 'POST', pattern: '/system/backup/restore', policy: 'always-allowed-when-readonly' },

  // Licensing & update checks — always allowed even in read-only mode so users can enter/renew keys
  { method: 'PUT', pattern: '/license/config', policy: 'always-allowed-when-readonly' },
  { method: 'POST', pattern: '/license/activate', policy: 'public' },
  { method: 'POST', pattern: '/license/validate', policy: 'public' },
  { method: 'POST', pattern: '/license/heartbeat', policy: 'always-allowed-when-readonly' },
  { method: 'POST', pattern: '/license/deactivate', policy: 'always-allowed-when-readonly' },
  { method: 'POST', pattern: '/license/import-offline', policy: 'public' },
  { method: 'POST', pattern: '/license/portal/lookup', policy: 'always-allowed-when-readonly' },
  { method: 'POST', pattern: '/license/portal/deactivate', policy: 'always-allowed-when-readonly' },
  { method: 'POST', pattern: '/system/updates/check', policy: 'always-allowed-when-readonly' },
  { method: 'PUT', pattern: '/network/config', policy: 'always-allowed-when-readonly' },
  { method: 'POST', pattern: '/network/test', policy: 'public' },

  // Write-protected system & user management
  { method: 'POST', pattern: '/system/reset', policy: 'write-protected' },
  { method: 'POST', pattern: '/system/load-demo', policy: 'write-protected' },
  { method: 'PUT', pattern: '/system/settings', policy: 'write-protected' },
  { method: 'POST', pattern: '/users', policy: 'write-protected' },
  { method: 'PUT', pattern: '/users/:id', policy: 'write-protected' },
  { method: 'DELETE', pattern: '/users/:id', policy: 'write-protected' },

  // Activity
  { method: 'POST', pattern: '/activity', policy: 'write-protected' },

  // Inventory & Products
  { method: 'POST', pattern: '/products', policy: 'write-protected' },
  { method: 'PUT', pattern: '/products/:id', policy: 'write-protected' },
  { method: 'DELETE', pattern: '/products/:id', policy: 'write-protected' },
  { method: 'POST', pattern: '/products/restore', policy: 'write-protected' },
  { method: 'POST', pattern: '/products/:id/adjust', policy: 'write-protected' },
  { method: 'POST', pattern: '/products/:id/sell', policy: 'write-protected' },

  // Tools
  { method: 'POST', pattern: '/tools', policy: 'write-protected' },
  { method: 'PUT', pattern: '/tools/:id', policy: 'write-protected' },

  // Clients
  { method: 'POST', pattern: '/clients', policy: 'write-protected' },
  { method: 'PUT', pattern: '/clients/:id', policy: 'write-protected' },
  { method: 'DELETE', pattern: '/clients/:id', policy: 'write-protected' },

  // Employees, Invites, Leave, Attendance
  { method: 'POST', pattern: '/employees', policy: 'write-protected' },
  { method: 'PUT', pattern: '/employees/:id', policy: 'write-protected' },
  { method: 'DELETE', pattern: '/employees/:id', policy: 'write-protected' },
  { method: 'POST', pattern: '/invites', policy: 'write-protected' },
  { method: 'DELETE', pattern: '/invites/:id', policy: 'write-protected' },
  { method: 'PUT', pattern: '/leave-requests/:id', policy: 'write-protected' },
  { method: 'POST', pattern: '/attendance/clock-in', policy: 'write-protected' },

  // Services, Quotes, Contracts
  { method: 'POST', pattern: '/services', policy: 'write-protected' },
  { method: 'PUT', pattern: '/services/:id', policy: 'write-protected' },
  { method: 'POST', pattern: '/quotes', policy: 'write-protected' },
  { method: 'PUT', pattern: '/quotes/:id', policy: 'write-protected' },
  { method: 'POST', pattern: '/quotes/:id/reopen', policy: 'write-protected' },
  { method: 'POST', pattern: '/quotes/:id/convert', policy: 'write-protected' },
  { method: 'POST', pattern: '/contracts', policy: 'write-protected' },

  // Projects, Tasks, Time Entries
  { method: 'POST', pattern: '/projects', policy: 'write-protected' },
  { method: 'PUT', pattern: '/projects/:id', policy: 'write-protected' },
  { method: 'DELETE', pattern: '/projects/:id', policy: 'write-protected' },
  { method: 'POST', pattern: '/projects/:id/phases', policy: 'write-protected' },
  { method: 'POST', pattern: '/projects/:id/milestones', policy: 'write-protected' },
  { method: 'PUT', pattern: '/projects/:id/milestones/:mid', policy: 'write-protected' },
  { method: 'POST', pattern: '/tasks', policy: 'write-protected' },
  { method: 'PUT', pattern: '/tasks/:id', policy: 'write-protected' },
  { method: 'DELETE', pattern: '/tasks/:id', policy: 'write-protected' },
  { method: 'POST', pattern: '/time-entries', policy: 'write-protected' },

  // CRM
  { method: 'POST', pattern: '/crm/deals', policy: 'write-protected' },
  { method: 'PUT', pattern: '/crm/deals/:id', policy: 'write-protected' },
  { method: 'DELETE', pattern: '/crm/deals/:id', policy: 'write-protected' },

  // Suppliers, POs, SOs
  { method: 'POST', pattern: '/suppliers', policy: 'write-protected' },
  { method: 'PUT', pattern: '/suppliers/:id', policy: 'write-protected' },
  { method: 'POST', pattern: '/purchase-orders', policy: 'write-protected' },
  { method: 'PUT', pattern: '/purchase-orders/:id', policy: 'write-protected' },
  { method: 'POST', pattern: '/purchase-orders/:id/reopen', policy: 'write-protected' },
  { method: 'POST', pattern: '/purchase-orders/:id/receive', policy: 'write-protected' },
  { method: 'POST', pattern: '/sales-orders', policy: 'write-protected' },
  { method: 'PUT', pattern: '/sales-orders/:id', policy: 'write-protected' },
  { method: 'POST', pattern: '/sales-orders/:id/reopen', policy: 'write-protected' },
  { method: 'POST', pattern: '/sales-orders/:id/create-invoice', policy: 'write-protected' },

  // Finance & GL
  { method: 'POST', pattern: '/finance/invoices', policy: 'write-protected' },
  { method: 'PUT', pattern: '/finance/invoices/:id', policy: 'write-protected' },
  { method: 'POST', pattern: '/finance/invoices/:id/pay', policy: 'write-protected' },
  { method: 'POST', pattern: '/finance/invoices/:id/reopen', policy: 'write-protected' },
  { method: 'POST', pattern: '/finance/invoices/:id/credit-note', policy: 'write-protected' },
  { method: 'POST', pattern: '/finance/expenses', policy: 'write-protected' },
  { method: 'POST', pattern: '/finance/journal-entries', policy: 'write-protected' },
  { method: 'POST', pattern: '/finance/journal-entries/:id/reverse', policy: 'write-protected' },

  // Assets & SLA
  { method: 'POST', pattern: '/assets', policy: 'write-protected' },
  { method: 'POST', pattern: '/slas', policy: 'write-protected' },
  { method: 'PUT', pattern: '/slas/:id', policy: 'write-protected' },

  // Operations, Automation, Collaboration
  { method: 'PUT', pattern: '/workflows/:id/toggle', policy: 'write-protected' },
  { method: 'POST', pattern: '/workflows/:id/run', policy: 'write-protected' },
  { method: 'PUT', pattern: '/approvals/:id', policy: 'write-protected' },
  { method: 'POST', pattern: '/complaints', policy: 'write-protected' },
  { method: 'PUT', pattern: '/complaints/:id', policy: 'write-protected' },
  { method: 'POST', pattern: '/messages', policy: 'write-protected' },
  { method: 'PUT', pattern: '/notifications/:id/read', policy: 'write-protected' },
  { method: 'PUT', pattern: '/integrations/:id/toggle', policy: 'write-protected' },
];

function matchPattern(pattern: string, path: string): boolean {
  const cleanPattern = pattern.replace(/\/+$/, '') || '/';
  const cleanPath = path.replace(/\/+$/, '') || '/';
  const pParts = cleanPattern.split('/');
  const rParts = cleanPath.split('/');
  if (pParts.length !== rParts.length) return false;
  for (let i = 0; i < pParts.length; i++) {
    if (pParts[i].startsWith(':')) {
      if (!rParts[i]) return false;
      continue;
    }
    if (pParts[i] !== rParts[i]) return false;
  }
  return true;
}

export function classifyMutatingRoute(
  method: string,
  apiSubPath: string
): RouteAccessPolicyClass | null {
  const upper = method.toUpperCase();
  const normalized = apiSubPath.startsWith('/api/')
    ? apiSubPath.slice(4)
    : apiSubPath === '/api'
      ? '/'
      : apiSubPath;
  for (const entry of ROUTE_ACCESS_POLICY) {
    if (entry.method === upper && matchPattern(entry.pattern, normalized)) {
      return entry.policy;
    }
  }
  return null;
}
