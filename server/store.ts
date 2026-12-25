import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getTierFallbackLimits } from './licensePolicy.js';
import type {
  AttendanceRecord,
  ApprovalItem,
  AssetItem,
  AuditLogItem,
  BusinessType,
  Client,
  CompanyProfile,
  ComplaintItem,
  Contract,
  CrmDeal,
  DashboardKpiConfig,
  Employee,
  Expense,
  FiscalConfig,
  GlAccount,
  IntegrationItem,
  Invite,
  Invoice,
  JournalEntry,
  LeaveRequest,
  LicenseLimits,
  LicenseServerConfig,
  LicenseTier,
  MessageItem,
  NetworkConfig,
  NetworkMode,
  NotificationItem,
  Payment,
  Product,
  Project,
  ProjectMilestone,
  ProjectPhase,
  PurchaseOrder,
  Quote,
  RolePermissionsMatrix,
  Sale,
  SalesOrder,
  ScheduledTaskItem,
  ServiceItem,
  SlaRecord,
  Supplier,
  TaskItem,
  TimeEntry,
  Tool,
  UpdaterConfig,
  User,
  WorkflowItem,
} from './types.js';

function parseCsvLines(filePath: string): string[][] {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf-8').trim();
  if (!raw) return [];
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(1)
    .map((line) => line.split(',').map((cell) => cell.trim()));
}

function getLicenseConfigPath(): string {
  const baseDir = process.env.USER_DATA_DIR || process.cwd();
  return path.join(baseDir, '.license-config.json');
}

export function loadPersistedLicenseConfig(): Partial<LicenseServerConfig> | null {
  try {
    const filePath = getLicenseConfigPath();
    if (!fs.existsSync(filePath)) return null;
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Partial<LicenseServerConfig>;
    return raw && typeof raw === 'object' ? raw : null;
  } catch {
    return null;
  }
}

export function savePersistedLicenseConfig(cfg: Partial<LicenseServerConfig>): void {
  try {
    const filePath = getLicenseConfigPath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(cfg, null, 2), 'utf-8');
  } catch {
    // ignore local write failures in restricted environments
  }
}

export function isPackagedEnvironment(): boolean {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.USER_DATA_DIR);
}

export function isHttpsUrl(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return false;
  try {
    return new URL(trimmed).protocol === 'https:';
  } catch {
    return false;
  }
}

export function readBuiltInLicenseTrust(requireHttps = false): {
  serverUrl: string;
  ed25519PublicKeyBase64: string;
  keyring?: LicenseServerConfig['keyring'];
} {
  const rawServerUrl = (process.env.LICENSE_SERVER_URL || '').trim().replace(/\/+$/, '');
  const serverUrl = !rawServerUrl || (requireHttps && !isHttpsUrl(rawServerUrl)) ? '' : rawServerUrl;
  const ed25519PublicKeyBase64 = (process.env.LICENSE_PUBLIC_KEY_BASE64 || '').trim();
  let keyring: LicenseServerConfig['keyring'];
  if (process.env.LICENSE_KEYRING_JSON) {
    try {
      const parsed = JSON.parse(process.env.LICENSE_KEYRING_JSON);
      if (Array.isArray(parsed) && parsed.length > 0) keyring = parsed;
    } catch {
      // ignore malformed env JSON
    }
  }
  return { serverUrl, ed25519PublicKeyBase64, keyring };
}

export function normalizeServerUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

export function defaultNetworkConfig(): NetworkConfig {
  return {
    mode: 'standalone',
    hostPort: 3000,
    publicHostUrl: '',
    remoteServerUrl: '',
  };
}

export function getNetworkConfigPath(): string {
  const baseDir = process.env.USER_DATA_DIR || process.cwd();
  return path.join(baseDir, 'network-config.json');
}

export function loadNetworkConfig(): NetworkConfig {
  const fallback = defaultNetworkConfig();
  try {
    const filePath = getNetworkConfigPath();
    if (!fs.existsSync(filePath)) return fallback;
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Partial<NetworkConfig>;
    const mode: NetworkMode =
      raw?.mode === 'host' || raw?.mode === 'remote' || raw?.mode === 'standalone'
        ? raw.mode
        : 'standalone';
    const portNum = Number(raw?.hostPort);
    const hostPort = Number.isInteger(portNum) && portNum >= 1024 && portNum <= 65535 ? portNum : 3000;
    return {
      mode,
      hostPort,
      publicHostUrl: normalizeServerUrl(String(raw?.publicHostUrl || '')),
      remoteServerUrl: normalizeServerUrl(String(raw?.remoteServerUrl || '')),
    };
  } catch {
    return fallback;
  }
}

export function saveNetworkConfig(cfg: NetworkConfig): NetworkConfig {
  const normalized: NetworkConfig = {
    mode: cfg.mode === 'host' || cfg.mode === 'remote' ? cfg.mode : 'standalone',
    hostPort:
      Number.isInteger(cfg.hostPort) && cfg.hostPort >= 1024 && cfg.hostPort <= 65535
        ? cfg.hostPort
        : 3000,
    publicHostUrl: normalizeServerUrl(cfg.publicHostUrl),
    remoteServerUrl: normalizeServerUrl(cfg.remoteServerUrl),
  };
  const filePath = getNetworkConfigPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(normalized, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
  return normalized;
}

export function getLanUrls(port: number): string[] {
  const urls: string[] = [];
  try {
    const ifaces = os.networkInterfaces();
    for (const entries of Object.values(ifaces)) {
      if (!entries) continue;
      for (const info of entries) {
        if (info.family === 'IPv4' && !info.internal && info.address) {
          urls.push(`http://${info.address}:${port}`);
        }
      }
    }
  } catch {
    // ignore interface lookup errors
  }
  return Array.from(new Set(urls));
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password || ''), salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!stored || !stored.startsWith('scrypt:')) return false;
  const parts = stored.split(':');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(String(password || ''), salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function getWorkspaceDataPath(): string {
  const baseDir = process.env.USER_DATA_DIR || process.cwd();
  return path.join(baseDir, 'workspace-data.json');
}

export function hasPersistedWorkspace(): boolean {
  try {
    return fs.existsSync(getWorkspaceDataPath());
  } catch {
    return false;
  }
}

export function loadWorkspaceStore(): AppStoreState | null {
  try {
    const filePath = getWorkspaceDataPath();
    if (!fs.existsSync(filePath)) return null;
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as AppStoreState;
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.users)) return null;
    const persistedLic = loadPersistedLicenseConfig();
    if (persistedLic) {
      if (isPackagedEnvironment()) {
        const { serverUrl: _s, ed25519PublicKeyBase64: _p, keyring: _k, ...safePersisted } = persistedLic;
        raw.licenseConfig = { ...raw.licenseConfig, ...safePersisted };
      } else {
        raw.licenseConfig = { ...raw.licenseConfig, ...persistedLic };
      }
    }
    if (isPackagedEnvironment()) {
      const builtIn = readBuiltInLicenseTrust(true);
      raw.licenseConfig = {
        ...raw.licenseConfig,
        serverUrl: builtIn.serverUrl,
        ed25519PublicKeyBase64: builtIn.ed25519PublicKeyBase64,
        keyring: builtIn.keyring,
      };
    }
    return raw;
  } catch {
    return null;
  }
}

export function saveWorkspaceStore(state: AppStoreState): void {
  try {
    const filePath = getWorkspaceDataPath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state), 'utf-8');
    fs.renameSync(tmpPath, filePath);
  } catch {
    // ignore local write failures in restricted environments
  }
}

export function deleteWorkspaceStore(): void {
  try {
    const filePath = getWorkspaceDataPath();
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore cleanup failures
  }
}

function buildDefaultLicenseConfig(): LicenseServerConfig {
  const persisted = loadPersistedLicenseConfig();
  const packaged = isPackagedEnvironment();
  const builtIn = readBuiltInLicenseTrust(packaged);
  const envProductSlug = (process.env.LICENSE_PRODUCT_SLUG || 'planning-bord').trim();
  const envClientApiKey = (process.env.LICENSE_CLIENT_API_KEY || '').trim();
  return {
    serverUrl: packaged ? builtIn.serverUrl : (persisted?.serverUrl ?? builtIn.serverUrl).trim(),
    productSlug: (persisted?.productSlug ?? envProductSlug).trim() || 'planning-bord',
    ed25519PublicKeyBase64: packaged
      ? builtIn.ed25519PublicKeyBase64
      : (persisted?.ed25519PublicKeyBase64 ?? builtIn.ed25519PublicKeyBase64).trim(),
    keyring: packaged
      ? builtIn.keyring
      : Array.isArray(persisted?.keyring) && persisted.keyring.length > 0
        ? persisted.keyring
        : builtIn.keyring,
    clientApiKey: (persisted?.clientApiKey ?? envClientApiKey).trim(),
    autoValidateOnStartup:
      typeof persisted?.autoValidateOnStartup === 'boolean' ? persisted.autoValidateOnStartup : true,
    heartbeatIntervalMinutes:
      typeof persisted?.heartbeatIntervalMinutes === 'number' && Number.isFinite(persisted.heartbeatIntervalMinutes)
        ? persisted.heartbeatIntervalMinutes
        : 30,
  };
}

export function buildDefaultRolePermissions(): RolePermissionsMatrix {
  return {
    CEO: {
      viewMargins: true,
      approveRecords: true,
      postFinancials: true,
      reversePosted: true,
      manageInventory: true,
      manageUsers: true,
      exportData: true,
      manageSettings: true,
    },
    Manager: {
      viewMargins: true,
      approveRecords: true,
      postFinancials: false,
      reversePosted: false,
      manageInventory: true,
      manageUsers: true,
      exportData: true,
      manageSettings: false,
    },
    Finance: {
      viewMargins: true,
      approveRecords: true,
      postFinancials: true,
      reversePosted: true,
      manageInventory: false,
      manageUsers: false,
      exportData: true,
      manageSettings: false,
    },
    Employee: {
      viewMargins: false,
      approveRecords: false,
      postFinancials: false,
      reversePosted: false,
      manageInventory: false,
      manageUsers: false,
      exportData: false,
      manageSettings: false,
    },
  };
}

export function createEmptyStore(): AppStoreState {
  return {
    setupComplete: false,
    companyName: '',
    businessType: 'both',
    licenseTier: 'single',
    licenseKey: '',
    globalOrderEmail: '',
    smtpConfig: {
      host: '',
      port: 587,
      username: '',
      password: '',
      fromEmail: '',
      useSsl: false,
    },
    featureToggles: {
      autoReorderAlerts: true,
      glAutoPosting: true,
      slaBreachNotifications: true,
      workflowAutomation: true,
      mobileApiAccess: true,
    },
    hiddenDashboardWidgets: ['sales', 'turnover', 'services', 'billable', 'contracts', 'outstanding_invoices', 'pipeline'],
    dashboardKpiConfig: {
      order: [
        'revenue',
        'active_projects',
        'inventory_levels',
        'profit',
        'lowstock',
        'clients',
        'employees',
        'utilization',
        'products',
        'sales',
        'turnover',
        'services',
        'billable',
        'contracts',
        'outstanding_invoices',
        'pipeline',
      ],
      showSubmetrics: true,
    },
    updaterConfig: {
      feedUrl: (process.env.UPDATE_FEED_URL || '').trim(),
      autoCheck: true,
      channel: 'stable',
    },
    licenseConfig: buildDefaultLicenseConfig(),
    companyProfile: {
      legalName: '',
      address: '',
      email: '',
      phone: '',
      taxId: '',
      website: '',
      invoiceTerms: 'Net 30 days.',
    },
    fiscalConfig: {
      currency: 'USD',
      locale: 'en-US',
      taxRatePct: 0,
      fiscalYearStart: 'January',
    },
    rolePermissions: buildDefaultRolePermissions(),
    users: [],
    products: [],
    sales: [],
    tools: [],
    employees: [],
    invites: [],
    leaveRequests: [],
    attendance: [],
    clients: [],
    services: [],
    projects: [],
    projectPhases: [],
    projectMilestones: [],
    tasks: [],
    timeEntries: [],
    crmDeals: [],
    suppliers: [],
    purchaseOrders: [],
    salesOrders: [],
    quotes: [],
    contracts: [],
    invoices: [],
    payments: [],
    expenses: [],
    glAccounts: [],
    journalEntries: [],
    assets: [],
    slas: [],
    workflows: [],
    approvals: [],
    scheduledTasks: [],
    complaints: [],
    auditLogs: [],
    messages: [],
    notifications: [],
    integrations: [],
  };
}

export function getLicenseLimits(tier: LicenseTier): LicenseLimits {
  return getTierFallbackLimits(tier);
}

export interface AppStoreState {
  setupComplete: boolean;
  companyName: string;
  businessType: BusinessType;
  licenseTier: LicenseTier;
  licenseKey: string;
  globalOrderEmail: string;
  smtpConfig: {
    host: string;
    port: number;
    username: string;
    password: string;
    fromEmail: string;
    useSsl: boolean;
  };
  featureToggles: Record<string, boolean>;
  hiddenDashboardWidgets: string[];
  dashboardKpiConfig: DashboardKpiConfig;
  updaterConfig: UpdaterConfig;
  licenseConfig: LicenseServerConfig;
  companyProfile: CompanyProfile;
  fiscalConfig: FiscalConfig;
  rolePermissions: RolePermissionsMatrix;
  users: (User & { password: string })[];
  products: Product[];
  sales: Sale[];
  tools: Tool[];
  employees: Employee[];
  invites: Invite[];
  leaveRequests: LeaveRequest[];
  attendance: AttendanceRecord[];
  clients: Client[];
  services: ServiceItem[];
  projects: Project[];
  projectPhases: ProjectPhase[];
  projectMilestones: ProjectMilestone[];
  tasks: TaskItem[];
  timeEntries: TimeEntry[];
  crmDeals: CrmDeal[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  salesOrders: SalesOrder[];
  quotes: Quote[];
  contracts: Contract[];
  invoices: Invoice[];
  payments: Payment[];
  expenses: Expense[];
  glAccounts: GlAccount[];
  journalEntries: JournalEntry[];
  assets: AssetItem[];
  slas: SlaRecord[];
  workflows: WorkflowItem[];
  approvals: ApprovalItem[];
  scheduledTasks: ScheduledTaskItem[];
  complaints: ComplaintItem[];
  auditLogs: AuditLogItem[];
  messages: MessageItem[];
  notifications: NotificationItem[];
  integrations: IntegrationItem[];
}

export function createSeededStore(): AppStoreState {
  const seedDir = path.resolve(process.cwd(), 'seed');

  const productRows = parseCsvLines(path.join(seedDir, 'products.csv'));
  const products: Product[] = productRows.map((cols, idx) => {
    const sku = cols[0] || `PROD-${String(idx + 1).padStart(4, '0')}`;
    const name = cols[1] || 'Product';
    const category = cols[2] || 'General';
    // Handle CSV rows PROD-0012 / PROD-0013 where qty/reorder appeared before price/cost
    let unitPrice = parseFloat(cols[3] || '0');
    let costPrice = parseFloat(cols[4] || '0');
    let qty = parseInt(cols[5] || '0', 10);
    let reorder = parseInt(cols[6] || '10', 10);
    if (cols[5]?.includes('.') || cols[6]?.includes('.')) {
      qty = parseInt(cols[3] || '0', 10);
      reorder = parseInt(cols[4] || '10', 10);
      unitPrice = parseFloat(cols[5] || '0');
      costPrice = parseFloat(cols[6] || '0');
    }
    return {
      id: idx + 1,
      sku,
      name,
      description: `${category} SKU ${sku}`,
      category,
      currentQuantity: Number.isFinite(qty) ? qty : 25,
      minimumQuantity: Number.isFinite(reorder) ? reorder : 10,
      reorderQuantity: Math.max(10, (Number.isFinite(reorder) ? reorder : 10) * 2),
      unitPrice: Number.isFinite(unitPrice) ? unitPrice : 100,
      costPrice: Number.isFinite(costPrice) ? costPrice : 50,
      itemType: category === 'Parts' || category === 'Consumables' ? 'ingredients' : 'goods',
      supplierName: idx % 2 === 0 ? 'Himalaya Tech Supply' : 'Global Components Co.',
      isActive: true,
    };
  });

  // Ensure a couple items clearly show low-stock alerts on dashboard and wire realistic multi-level BOM links
  if (products.length > 2) {
    const pos = products.find((p) => p.sku === 'PROD-0026');
    if (pos) {
      pos.currentQuantity = 1;
      pos.minimumQuantity = 5;
    }
    const plc = products.find((p) => p.sku === 'PROD-0023');
    if (plc) {
      plc.currentQuantity = 2;
      plc.minimumQuantity = 5;
    }
    const workstation = products[0];
    const ssd = products[3];
    const ram = products[2];
    const router = products[16];
    if (workstation && ssd && ram) {
      ssd.bomParentId = workstation.id;
      ssd.bomQuantity = 2;
      ram.bomParentId = workstation.id;
      ram.bomQuantity = 4;
    }
    if (pos && router) {
      router.bomParentId = pos.id;
      router.bomQuantity = 1;
    }
    const ingredients = products.filter((p) => p.itemType === 'ingredients' && !p.bomParentId);
    const parentGoods = products.filter((p) => p.itemType === 'goods');
    ingredients.forEach((ing, i) => {
      const targetParent = parentGoods[i % Math.max(1, parentGoods.length)];
      if (targetParent && targetParent.id !== ing.id) {
        ing.bomParentId = targetParent.id;
        ing.bomQuantity = (i % 3) + 1;
      }
    });
  }

  const clientRows = parseCsvLines(path.join(seedDir, 'clients.csv'));
  const clients: Client[] = clientRows.map((cols, idx) => ({
    id: idx + 1,
    clientCode: cols[0] || `CL-${String(idx + 1).padStart(4, '0')}`,
    companyName: cols[1] || 'Client',
    industry: cols[2] || 'General',
    contactName: cols[3] || '',
    contactEmail: cols[4] || '',
    annualContractValue: parseFloat(cols[5] || '0') || 0,
    servicesSubscribed: cols[6] || '',
    primaryProductsPurchased: cols[7] || '',
    status: 'active',
  }));

  const employeeRows = parseCsvLines(path.join(seedDir, 'employees.csv'));
  const employees: Employee[] = employeeRows.map((cols, idx) => {
    const fullName = cols[1] || 'Employee';
    const parts = fullName.split(' ');
    const firstName = parts[0] || fullName;
    const lastName = parts.slice(1).join(' ') || '';
    const position = cols[2] || 'Staff';
    const role =
      position === 'CEO'
        ? 'CEO'
        : position.includes('Head') || position.includes('Manager') || position.includes('Lead') || position === 'COO' || position === 'CFO' || position === 'CTO'
          ? 'Manager'
          : 'Employee';
    const salary = parseFloat(cols[7] || '60000') || 60000;
    return {
      id: idx + 1,
      employeeId: cols[0] || `EMP-${String(idx + 1).padStart(4, '0')}`,
      firstName,
      lastName,
      fullName,
      role,
      department: cols[3] || 'General',
      position,
      managerId: cols[4] || '',
      email: cols[5] || '',
      hireDate: cols[6] || '2022-01-01',
      salary,
      hourlyCost: Math.round((salary / 2080) * 100) / 100,
      status: 'active',
    };
  });

  const serviceRows = parseCsvLines(path.join(seedDir, 'services.csv'));
  const services: ServiceItem[] = serviceRows.map((cols, idx) => ({
    id: idx + 1,
    serviceCode: cols[0] || `SVC-${1001 + idx}`,
    name: cols[1] || 'Service',
    category: cols[2] || 'Consulting',
    ratePerHour: parseFloat(cols[3] || '85') || 85,
    flatPrice: cols[4] ? parseFloat(cols[4]) : null,
    typicalDurationDays: cols[5] || '-',
    sla: cols[6] || 'Standard SLA',
    isActive: true,
  }));

  const sales: Sale[] = [
    { id: 1, productId: 1, productName: products[0]?.name || 'ATX-1000 Workstation', quantity: 14, totalPrice: 17500, saleDate: '2026-11-28', notes: 'Enterprise batch order' },
    { id: 2, productId: 4, productName: products[3]?.name || 'APX-SSD 1TB', quantity: 65, totalPrice: 7800, saleDate: '2026-12-01', notes: 'Storage refresh' },
    { id: 3, productId: 6, productName: products[5]?.name || 'APX-NB 15" Laptop', quantity: 22, totalPrice: 20900, saleDate: '2026-12-05', notes: 'Metro Retailers rollout' },
    { id: 4, productId: 17, productName: products[16]?.name || 'Network Router Enterprise', quantity: 9, totalPrice: 8820, saleDate: '2026-12-09', notes: 'Orbit Telecom deployment' },
  ];

  const tools: Tool[] = [
    { id: 1, name: 'Fluke Network Analyzer Pro', typeName: 'Diagnostic', status: 'assigned', assignedToEmployeeId: 16, purchaseDate: '2024-03-10', condition: 'Excellent' },
    { id: 2, name: 'Zebra Mobile Barcode Kit', typeName: 'Logistics', status: 'assigned', assignedToEmployeeId: 27, purchaseDate: '2024-06-18', condition: 'Good' },
    { id: 3, name: 'Thermal Calibration Rig', typeName: 'Hardware', status: 'available', assignedToEmployeeId: null, purchaseDate: '2025-01-12', condition: 'Excellent' },
    { id: 4, name: 'Field Rack Crimper & Tester', typeName: 'Field Gear', status: 'maintenance', assignedToEmployeeId: null, purchaseDate: '2023-09-05', condition: 'Fair' },
  ];

  const projects: Project[] = [
    {
      id: 1,
      name: 'Metro Retailers POS Rollout',
      description: 'Nationwide POS hardware deployment, barcode scanner provisioning, and ERP store sync across 18 retail branches.',
      clientId: 2,
      status: 'In Progress',
      startDate: '2026-11-01',
      endDate: '2027-01-30',
      budget: 185000,
      spent: 112400,
      assignedEmployeeIds: [18, 19, 10, 46],
    },
    {
      id: 2,
      name: 'Himalaya Pharma Cloud Migration',
      description: 'High-availability cloud architecture migration with zero-downtime database cutover and security compliance.',
      clientId: 4,
      status: 'In Progress',
      startDate: '2026-11-15',
      endDate: '2027-02-15',
      budget: 210000,
      spent: 94000,
      assignedEmployeeIds: [4, 12, 36, 38],
    },
    {
      id: 3,
      name: 'CityBank Cybersecurity Audit',
      description: 'Penetration testing, network segmentation audit, and SOC telemetry hardening.',
      clientId: 6,
      status: 'In Progress',
      startDate: '2026-12-01',
      endDate: '2027-01-20',
      budget: 145000,
      spent: 62500,
      assignedEmployeeIds: [36, 45, 16],
    },
    {
      id: 4,
      name: 'Alpha Mfg PLC Automation',
      description: 'Factory floor PLC controller upgrades and sensor telemetry integration.',
      clientId: 9,
      status: 'Planning',
      startDate: '2026-12-18',
      endDate: '2027-03-10',
      budget: 150000,
      spent: 18000,
      assignedEmployeeIds: [11, 34, 35],
    },
  ];

  const projectPhases: ProjectPhase[] = [
    { id: 1, projectId: 1, name: 'Discovery & Staging', startDate: '2026-11-01', endDate: '2026-12-06', color: '#8b5cf6' },
    { id: 2, projectId: 1, name: 'Branch Hardware Rollout', startDate: '2026-12-07', endDate: '2027-01-24', color: '#6366f1' },
    { id: 3, projectId: 2, name: 'Infrastructure Provisioning', startDate: '2026-11-15', endDate: '2026-12-20', color: '#0ea5e9' },
    { id: 4, projectId: 2, name: 'Database Cutover & Validation', startDate: '2026-12-18', endDate: '2027-01-18', color: '#14b8a6' },
    { id: 5, projectId: 3, name: 'Perimeter Audit & Hardening', startDate: '2026-12-01', endDate: '2027-01-15', color: '#6366f1' },
    { id: 6, projectId: 4, name: 'PLC Bench & Line Integration', startDate: '2026-12-18', endDate: '2027-02-05', color: '#8b5cf6' },
  ];

  const projectMilestones: ProjectMilestone[] = [
    { id: 1, projectId: 1, title: 'Pilot Branch Sign-Off', dueDate: '2026-12-18', completed: true },
    { id: 2, projectId: 1, title: 'All 18 Stores Live', dueDate: '2027-01-25', completed: false },
    { id: 3, projectId: 2, title: 'Staging Cutover Dry Run', dueDate: '2026-12-22', completed: false },
    { id: 4, projectId: 3, title: 'SOC Hardening Sign-Off', dueDate: '2027-01-12', completed: false },
    { id: 5, projectId: 4, title: 'Factory Acceptance Test', dueDate: '2027-01-28', completed: false },
  ];

  const tasks: TaskItem[] = [
    { id: 4, title: 'Restock POS Terminals & PLC Controllers', description: 'Approve PO for low-stock electronics', projectId: 1, employeeId: 26, startDate: '2026-12-01', dueDate: '2026-12-08', priority: 'high', status: 'completed', isCritical: true, dependsOnTaskIds: [], progress: 100 },
    { id: 1, title: 'Configure POS terminal batch #4', description: 'Image and test 24 POS terminals before dispatch', projectId: 1, employeeId: 18, startDate: '2026-12-09', dueDate: '2026-12-17', priority: 'high', status: 'in_progress', isCritical: true, dependsOnTaskIds: [4], progress: 65 },
    { id: 5, title: 'Prepare end-user training deck', description: 'Create walkthrough slides for store managers', projectId: 1, employeeId: 47, startDate: '2026-12-18', dueDate: '2026-12-26', priority: 'low', status: 'pending', dependsOnTaskIds: [1], progress: 15 },
    { id: 7, title: 'Deploy POS hardware to 18 branches', description: 'On-site terminal installation and store ERP cutover', projectId: 1, employeeId: 19, startDate: '2026-12-27', dueDate: '2027-01-20', priority: 'high', status: 'pending', isCritical: true, dependsOnTaskIds: [1, 5], progress: 0 },
    { id: 8, title: 'Provision multi-AZ cloud network', description: 'Terraform VPC, NAT gateways, and security groups', projectId: 2, employeeId: 12, startDate: '2026-11-20', dueDate: '2026-12-07', priority: 'high', status: 'completed', isCritical: true, dependsOnTaskIds: [], progress: 100 },
    { id: 2, title: 'Validate staging database replication', description: 'Verify zero lag on HA standby cluster', projectId: 2, employeeId: 38, startDate: '2026-12-08', dueDate: '2026-12-20', priority: 'high', status: 'in_progress', isCritical: true, dependsOnTaskIds: [8], progress: 55 },
    { id: 9, title: 'Execute zero-downtime DB cutover', description: 'Switch production DNS and verify read replicas', projectId: 2, employeeId: 4, startDate: '2026-12-21', dueDate: '2027-01-10', priority: 'high', status: 'pending', isCritical: true, dependsOnTaskIds: [2], progress: 0 },
    { id: 3, title: 'Complete firewall rule review', description: 'Export and audit perimeter ACL policies', projectId: 3, employeeId: 36, startDate: '2026-12-02', dueDate: '2026-12-14', priority: 'medium', status: 'completed', isCritical: true, dependsOnTaskIds: [], progress: 100 },
    { id: 10, title: 'Network segmentation & SOC hardening', description: 'Apply VLAN isolation and SIEM forwarding rules', projectId: 3, employeeId: 45, startDate: '2026-12-15', dueDate: '2027-01-08', priority: 'high', status: 'in_progress', isCritical: true, dependsOnTaskIds: [3], progress: 40 },
    { id: 6, title: 'PLC bench test with Sensor B2', description: 'Verify Modbus telemetry packets', projectId: 4, employeeId: 11, startDate: '2026-12-18', dueDate: '2026-12-29', priority: 'medium', status: 'pending', isCritical: true, dependsOnTaskIds: [], progress: 10 },
    { id: 11, title: 'Install factory floor PLC nodes', description: 'Wire controllers and validate safety interlocks', projectId: 4, employeeId: 34, startDate: '2026-12-30', dueDate: '2027-01-24', priority: 'high', status: 'pending', isCritical: true, dependsOnTaskIds: [6], progress: 0 },
  ];

  const timeEntries: TimeEntry[] = [
    { id: 1, employeeId: 10, projectId: 1, taskTitle: 'POS sync API adapter', date: '2026-12-09', hours: 7.5, billable: true, notes: 'Completed webhook retry logic' },
    { id: 2, employeeId: 12, projectId: 2, taskTitle: 'Terraform VPC modules', date: '2026-12-09', hours: 8.0, billable: true, notes: 'Multi-AZ routing tables' },
    { id: 3, employeeId: 36, projectId: 3, taskTitle: 'Penetration scan & report', date: '2026-12-10', hours: 6.5, billable: true, notes: 'Reviewed TLS cipher suites' },
    { id: 4, employeeId: 46, projectId: 1, taskTitle: 'Weekly stakeholder sync', date: '2026-12-10', hours: 2.0, billable: false, notes: 'Internal PMO review' },
  ];

  const crmDeals: CrmDeal[] = [
    { id: 1, title: 'Orbit Telecom Core Refresh', clientId: 23, amount: 250000, probability: 0.75, stage: 'negotiation', expectedCloseDate: '2026-12-28', notes: 'Finalizing multi-year SLA terms', createdAt: '2026-11-10' },
    { id: 2, title: 'Precision MedTech Security Suite', clientId: 13, amount: 168000, probability: 0.6, stage: 'proposal', expectedCloseDate: '2027-01-15', notes: 'Delivered technical architecture proposal', createdAt: '2026-11-22' },
    { id: 3, title: 'SolarTech Enterprise ERP Expansion', clientId: 5, amount: 120000, probability: 0.9, stage: 'won', expectedCloseDate: '2026-12-05', notes: 'Signed master services agreement', createdAt: '2026-10-18' },
    { id: 4, title: 'Everest Logistics Fleet Scanners', clientId: 3, amount: 76000, probability: 0.45, stage: 'qualified', expectedCloseDate: '2027-01-30', notes: 'Demo unit shipped', createdAt: '2026-12-01' },
    { id: 5, title: 'FreshMart POS Phase 2', clientId: 26, amount: 44000, probability: 0.25, stage: 'lead', expectedCloseDate: '2027-02-14', notes: 'Inbound referral', createdAt: '2026-12-08' },
    { id: 6, title: 'EventWorks AV Infrastructure', clientId: 25, amount: 19000, probability: 0.1, stage: 'lost', expectedCloseDate: '2026-11-30', notes: 'Budget deferred to Q3', createdAt: '2026-10-02' },
  ];

  const suppliers: Supplier[] = [
    {
      id: 1,
      name: 'Himalaya Tech Supply',
      email: 'sales@himalayatech.com',
      orderEmail: 'orders@himalayatech.com',
      phone: '+977-1-4421000',
      contactPerson: 'Suman Shrestha',
      address: 'Durbar Marg, Kathmandu',
      isActive: true,
      category: 'POS & Networking Hardware',
      leadTimeDays: 4,
      onTimeDeliveryRate: 96,
      qualityPassRate: 98,
      responseRate: 94,
      costCompetitiveness: 88,
      reliabilityScore: 95.1,
      monthlyPerformance: [
        { month: 'Jul', onTime: 92, quality: 96 },
        { month: 'Aug', onTime: 94, quality: 97 },
        { month: 'Sep', onTime: 95, quality: 98 },
        { month: 'Oct', onTime: 94, quality: 98 },
        { month: 'Nov', onTime: 97, quality: 99 },
        { month: 'Dec', onTime: 96, quality: 98 },
      ],
    },
    {
      id: 2,
      name: 'Global Components Co.',
      email: 'info@globalcomponents.io',
      orderEmail: 'po@globalcomponents.io',
      phone: '+1-415-555-0192',
      contactPerson: 'Elena Vance',
      address: 'San Jose, CA',
      isActive: true,
      category: 'Storage & Server Components',
      leadTimeDays: 7,
      onTimeDeliveryRate: 91,
      qualityPassRate: 95,
      responseRate: 89,
      costCompetitiveness: 92,
      reliabilityScore: 92.1,
      monthlyPerformance: [
        { month: 'Jul', onTime: 87, quality: 93 },
        { month: 'Aug', onTime: 89, quality: 94 },
        { month: 'Sep', onTime: 90, quality: 95 },
        { month: 'Oct', onTime: 92, quality: 94 },
        { month: 'Nov', onTime: 90, quality: 96 },
        { month: 'Dec', onTime: 91, quality: 95 },
      ],
    },
    {
      id: 3,
      name: 'Apex Industrial Sensors',
      email: 'hello@apexsensors.com',
      orderEmail: 'dispatch@apexsensors.com',
      phone: '+49-89-555014',
      contactPerson: 'Lukas Weber',
      address: 'Munich, Germany',
      isActive: true,
      category: 'Industrial PLC & Sensors',
      leadTimeDays: 11,
      onTimeDeliveryRate: 84,
      qualityPassRate: 97,
      responseRate: 82,
      costCompetitiveness: 79,
      reliabilityScore: 86.9,
      monthlyPerformance: [
        { month: 'Jul', onTime: 80, quality: 95 },
        { month: 'Aug', onTime: 82, quality: 96 },
        { month: 'Sep', onTime: 81, quality: 97 },
        { month: 'Oct', onTime: 85, quality: 96 },
        { month: 'Nov', onTime: 83, quality: 98 },
        { month: 'Dec', onTime: 84, quality: 97 },
      ],
    },
    {
      id: 4,
      name: 'Kathmandu Precision Cables',
      email: 'desk@kpcables.com',
      orderEmail: 'supply@kpcables.com',
      phone: '+977-1-5528840',
      contactPerson: 'Prakash Tamang',
      address: 'Patan Industrial Estate',
      isActive: true,
      category: 'Structured Cabling & Racks',
      leadTimeDays: 3,
      onTimeDeliveryRate: 94,
      qualityPassRate: 92,
      responseRate: 96,
      costCompetitiveness: 95,
      reliabilityScore: 93.9,
      monthlyPerformance: [
        { month: 'Jul', onTime: 90, quality: 90 },
        { month: 'Aug', onTime: 91, quality: 91 },
        { month: 'Sep', onTime: 93, quality: 92 },
        { month: 'Oct', onTime: 92, quality: 91 },
        { month: 'Nov', onTime: 95, quality: 93 },
        { month: 'Dec', onTime: 94, quality: 92 },
      ],
    },
    {
      id: 5,
      name: 'Pacific Cloud Hardware',
      email: 'sales@pacificcloudhw.com',
      orderEmail: 'fulfillment@pacificcloudhw.com',
      phone: '+65-6789-4120',
      contactPerson: 'Mei Lin Tan',
      address: 'Jurong East, Singapore',
      isActive: true,
      category: 'Enterprise Appliances',
      leadTimeDays: 9,
      onTimeDeliveryRate: 76,
      qualityPassRate: 89,
      responseRate: 78,
      costCompetitiveness: 86,
      reliabilityScore: 81.7,
      monthlyPerformance: [
        { month: 'Jul', onTime: 79, quality: 88 },
        { month: 'Aug', onTime: 77, quality: 89 },
        { month: 'Sep', onTime: 74, quality: 87 },
        { month: 'Oct', onTime: 78, quality: 90 },
        { month: 'Nov', onTime: 75, quality: 88 },
        { month: 'Dec', onTime: 76, quality: 89 },
      ],
    },
  ];

  const purchaseOrders: PurchaseOrder[] = [
    {
      id: 1,
      poNumber: 'PO-2026-101',
      supplierId: 1,
      productId: 26,
      quantity: 20,
      totalAmount: 7200,
      orderDate: '2026-12-08',
      status: 'Ordered',
      notes: 'Urgent POS Terminal replenishment',
      lineItems: [
        { id: 'po1-1', productId: 26, sku: 'PROD-0026', description: 'POS Terminal Hardware Unit', quantity: 20, unitPrice: 360, discountPct: 0, taxPct: 0 },
      ],
    },
    {
      id: 2,
      poNumber: 'PO-2026-102',
      supplierId: 3,
      productId: 23,
      quantity: 10,
      totalAmount: 17200,
      orderDate: '2026-12-09',
      status: 'Draft',
      notes: 'PLC Controller restock for Alpha Mfg',
      lineItems: [
        { id: 'po2-1', productId: 23, sku: 'PROD-0023', description: 'Industrial PLC Controller Unit', quantity: 10, unitPrice: 1720, discountPct: 0, taxPct: 0 },
      ],
    },
    {
      id: 3,
      poNumber: 'PO-2026-099',
      supplierId: 2,
      productId: 4,
      quantity: 100,
      totalAmount: 5800,
      orderDate: '2026-11-29',
      status: 'Received',
      postedAt: '2026-12-01',
      notes: 'Received into main warehouse',
      lineItems: [
        { id: 'po3-1', productId: 4, sku: 'PROD-0004', description: 'APX-SSD 1TB NVMe Module', quantity: 100, unitPrice: 58, discountPct: 0, taxPct: 0 },
      ],
    },
    { id: 4, poNumber: 'PO-2026-096', supplierId: 1, productId: 17, quantity: 12, totalAmount: 11760, orderDate: '2026-11-18', status: 'Received', postedAt: '2026-11-21', notes: 'Enterprise routers batch' },
    { id: 5, poNumber: 'PO-2026-095', supplierId: 4, productId: 6, quantity: 60, totalAmount: 3600, orderDate: '2026-11-14', status: 'Received', postedAt: '2026-11-16', notes: 'Cat6 patch cabling & rack trays' },
    { id: 6, poNumber: 'PO-2026-094', supplierId: 5, productId: 11, quantity: 6, totalAmount: 14400, orderDate: '2026-11-09', status: 'Received', postedAt: '2026-11-12', notes: 'Firewall security appliances' },
  ];

  const salesOrders: SalesOrder[] = [
    {
      id: 1,
      soNumber: 'SO-2026-201',
      clientId: 2,
      projectId: 1,
      status: 'Shipped',
      orderDate: '2026-12-01',
      totalAmount: 42500,
      notes: 'POS & scanner shipment wave 1',
      linkedInvoiceId: 2,
      lineItems: [
        { id: 'so1-1', productId: 26, sku: 'PROD-0026', description: 'POS Terminal Bundle', quantity: 25, unitPrice: 1200, discountPct: 0, taxPct: 0 },
        { id: 'so1-2', productId: 6, sku: 'PROD-0006', description: 'Branch Store Workstation Kit', quantity: 10, unitPrice: 1250, discountPct: 0, taxPct: 0 },
      ],
    },
    {
      id: 2,
      soNumber: 'SO-2026-202',
      clientId: 4,
      projectId: 2,
      status: 'Confirmed',
      orderDate: '2026-12-06',
      totalAmount: 68400,
      notes: 'Server racks & enterprise SSDs',
      lineItems: [
        { id: 'so2-1', productId: 4, sku: 'PROD-0004', description: 'APX-SSD 1TB Array Pack', quantity: 120, unitPrice: 120, discountPct: 0, taxPct: 0 },
        { id: 'so2-2', productId: 1, sku: 'PROD-0001', description: 'ATX-1000 Rack Node', quantity: 36, unitPrice: 1500, discountPct: 0, taxPct: 0 },
      ],
    },
    {
      id: 3,
      soNumber: 'SO-2026-203',
      clientId: 6,
      projectId: 3,
      status: 'Invoiced',
      orderDate: '2026-12-08',
      totalAmount: 54000,
      notes: 'Security audit & hardware appliances',
      linkedInvoiceId: 1,
      postedAt: '2026-12-08',
      lineItems: [
        { id: 'so3-1', productId: 17, sku: 'PROD-0017', description: 'Enterprise Security Router', quantity: 30, unitPrice: 1800, discountPct: 0, taxPct: 0 },
      ],
    },
  ];

  const quotes: Quote[] = [
    {
      id: 1,
      quoteNumber: 'QT-2026-041',
      clientId: 23,
      title: 'Orbit Telecom Core Router Bundle',
      amount: 84500,
      validUntil: '2026-12-31',
      status: 'Sent',
      notes: 'Includes 24x7 HA installation',
      lineItems: [
        { id: 'qt1-1', productId: 17, sku: 'PROD-0017', description: 'Network Router Enterprise HA', quantity: 40, unitPrice: 1800, discountPct: 0, taxPct: 0 },
        { id: 'qt1-2', description: '24x7 HA Rack Commissioning & Cutover', quantity: 1, unitPrice: 12500, discountPct: 0, taxPct: 0 },
      ],
    },
    {
      id: 2,
      quoteNumber: 'QT-2026-042',
      clientId: 13,
      title: 'Precision MedTech Security Assessment',
      amount: 42000,
      validUntil: '2027-01-15',
      status: 'Accepted',
      notes: 'Ready to convert to sales order',
      lineItems: [
        { id: 'qt2-1', description: 'SOC Hardening & Penetration Audit', quantity: 240, unitPrice: 175, discountPct: 0, taxPct: 0 },
      ],
    },
  ];

  const contracts: Contract[] = [
    { id: 1, contractNumber: 'CTR-2026-01', clientId: 6, title: 'CityBank Enterprise Managed Security', value: 420000, startDate: '2026-01-01', endDate: '2026-12-28', status: 'Expiring Soon' },
    { id: 2, contractNumber: 'CTR-2026-02', clientId: 4, title: 'Himalaya Pharma Cloud Support', value: 210000, startDate: '2026-06-01', endDate: '2027-05-31', status: 'Active' },
    { id: 3, contractNumber: 'CTR-2026-03', clientId: 1, title: 'GreenFields Annual Managed Services', value: 42000, startDate: '2026-01-15', endDate: '2026-12-30', status: 'Expiring Soon' },
  ];

  const invoices: Invoice[] = [
    {
      id: 1,
      invoiceNumber: 'INV-2026-501',
      clientId: 6,
      amount: 54000,
      issueDate: '2026-12-01',
      dueDate: '2026-12-31',
      status: 'Paid',
      sourceSalesOrderId: 3,
      postedAt: '2026-12-05',
      notes: 'Net-30 security appliance & audit billing',
      lineItems: [
        { id: 'inv1-1', productId: 17, sku: 'PROD-0017', description: 'Enterprise Security Router', quantity: 30, unitPrice: 1800, discountPct: 0, taxPct: 0 },
      ],
    },
    {
      id: 2,
      invoiceNumber: 'INV-2026-502',
      clientId: 2,
      amount: 42500,
      issueDate: '2026-12-03',
      dueDate: '2027-01-02',
      status: 'Pending',
      sourceSalesOrderId: 1,
      notes: 'Metro Retailers Wave 1 hardware shipment',
      lineItems: [
        { id: 'inv2-1', productId: 26, sku: 'PROD-0026', description: 'POS Terminal Bundle', quantity: 25, unitPrice: 1200, discountPct: 0, taxPct: 0 },
        { id: 'inv2-2', productId: 6, sku: 'PROD-0006', description: 'Branch Store Workstation Kit', quantity: 10, unitPrice: 1250, discountPct: 0, taxPct: 0 },
      ],
    },
    {
      id: 3,
      invoiceNumber: 'INV-2026-498',
      clientId: 11,
      amount: 18500,
      issueDate: '2026-10-20',
      dueDate: '2026-11-20',
      status: 'Overdue',
      notes: 'Overdue maintenance retainer',
      lineItems: [
        { id: 'inv3-1', description: 'Quarterly Infrastructure Retainer', quantity: 1, unitPrice: 18500, discountPct: 0, taxPct: 0 },
      ],
    },
    {
      id: 4,
      invoiceNumber: 'INV-2026-503',
      clientId: 5,
      amount: 60000,
      issueDate: '2026-12-06',
      dueDate: '2027-01-06',
      status: 'Paid',
      postedAt: '2026-12-08',
      notes: 'SolarTech ERP milestone settlement',
      lineItems: [
        { id: 'inv4-1', description: 'Enterprise ERP Deployment Milestone', quantity: 1, unitPrice: 60000, discountPct: 0, taxPct: 0 },
      ],
    },
  ];

  const payments: Payment[] = [
    { id: 1, reference: 'PAY-8841', clientId: 6, amount: 54000, date: '2026-12-05', method: 'Wire Transfer', status: 'Completed' },
    { id: 2, reference: 'PAY-8842', clientId: 5, amount: 60000, date: '2026-12-08', method: 'ACH', status: 'Completed' },
    { id: 3, reference: 'PAY-8843', clientId: 2, amount: 21250, date: '2026-12-10', method: 'Bank Transfer', status: 'Pending' },
  ];

  const expenses: Expense[] = [
    { id: 1, category: 'Cloud Infrastructure', description: 'AWS & Kubernetes production clusters', amount: 14200, date: '2026-12-01', status: 'Approved' },
    { id: 2, category: 'Procurement', description: 'SSD & server rack restock', amount: 24800, date: '2026-12-04', status: 'Approved' },
    { id: 3, category: 'Operations', description: 'Field team travel & onsite deployment', amount: 4650, date: '2026-12-09', status: 'Pending' },
  ];

  const glAccounts: GlAccount[] = [
    { id: 1, code: '1000', name: 'Cash & Operating Checking', type: 'Asset', balance: 482500 },
    { id: 2, code: '1200', name: 'Accounts Receivable', type: 'Asset', balance: 61000 },
    { id: 3, code: '1400', name: 'Inventory Asset', type: 'Asset', balance: 394200 },
    { id: 4, code: '2000', name: 'Accounts Payable', type: 'Liability', balance: 24400 },
    { id: 5, code: '3000', name: 'Retained Earnings', type: 'Equity', balance: 620000 },
    { id: 6, code: '4000', name: 'Product & Hardware Revenue', type: 'Revenue', balance: 184500 },
    { id: 7, code: '4100', name: 'Consulting & Managed Services Revenue', type: 'Revenue', balance: 214000 },
    { id: 8, code: '5000', name: 'Cost of Goods Sold', type: 'Expense', balance: 96400 },
    { id: 9, code: '6100', name: 'Payroll & Benefits', type: 'Expense', balance: 148000 },
  ];

  const journalEntries: JournalEntry[] = [
    {
      id: 1,
      date: '2026-12-05',
      reference: 'JE-2026-081',
      description: 'CityBank invoice settlement',
      debitAccount: '1000 Cash & Operating Checking',
      creditAccount: '1200 Accounts Receivable',
      amount: 54000,
      status: 'Posted',
      lines: [
        { id: 'je1-1', accountCode: '1000', accountName: 'Cash & Operating Checking', debit: 54000, credit: 0, memo: 'Wire receipt' },
        { id: 'je1-2', accountCode: '1200', accountName: 'Accounts Receivable', debit: 0, credit: 54000, memo: 'Clear INV-2026-501' },
      ],
    },
    {
      id: 2,
      date: '2026-12-08',
      reference: 'JE-2026-082',
      description: 'SolarTech ERP milestone payment',
      debitAccount: '1000 Cash & Operating Checking',
      creditAccount: '4100 Consulting & Managed Services Revenue',
      amount: 60000,
      status: 'Posted',
      lines: [
        { id: 'je2-1', accountCode: '1000', accountName: 'Cash & Operating Checking', debit: 60000, credit: 0, memo: 'ACH settlement' },
        { id: 'je2-2', accountCode: '4100', accountName: 'Consulting & Managed Services Revenue', debit: 0, credit: 60000, memo: 'Recognize milestone' },
      ],
    },
    {
      id: 3,
      date: '2026-12-09',
      reference: 'JE-2026-083',
      description: 'Warehouse SSD replenishment',
      debitAccount: '1400 Inventory Asset',
      creditAccount: '2000 Accounts Payable',
      amount: 5800,
      status: 'Posted',
      lines: [
        { id: 'je3-1', accountCode: '1400', accountName: 'Inventory Asset', debit: 5800, credit: 0, memo: 'PO-2026-099 stock in' },
        { id: 'je3-2', accountCode: '2000', accountName: 'Accounts Payable', debit: 0, credit: 5800, memo: 'Global Components payable' },
      ],
    },
  ];

  const assets: AssetItem[] = [
    { id: 1, name: 'HQ Core Server Cluster', category: 'IT Infrastructure', location: 'Kathmandu DC-1', purchaseDate: '2024-04-01', purchaseCost: 48000, usefulLifeMonths: 48, depreciationMethod: 'Straight-Line', serialNumber: 'AST-DC-9921', status: 'Active' },
    { id: 2, name: 'Delivery Van #02', category: 'Vehicles', location: 'Logistics Bay', purchaseDate: '2023-08-15', purchaseCost: 34000, usefulLifeMonths: 60, depreciationMethod: 'Straight-Line', serialNumber: 'AST-VH-3012', status: 'Active' },
    { id: 3, name: 'ESD Electronics Lab Bench', category: 'Equipment', location: 'Engineering Lab', purchaseDate: '2025-02-10', purchaseCost: 12500, usefulLifeMonths: 36, depreciationMethod: 'Straight-Line', serialNumber: 'AST-LB-1044', status: 'Maintenance' },
  ];

  const slas: SlaRecord[] = [
    { id: 1, ticketNumber: 'SLA-901', clientId: 6, subject: 'Firewall failover cluster alert', priority: 'Critical', responseTargetHours: 2, elapsedHours: 1.2, status: 'On Track' },
    { id: 2, ticketNumber: 'SLA-902', clientId: 2, subject: 'POS branch sync latency spike', priority: 'High', responseTargetHours: 4, elapsedHours: 3.6, status: 'At Risk' },
    { id: 3, ticketNumber: 'SLA-903', clientId: 4, subject: 'VPN certificate renewal', priority: 'Medium', responseTargetHours: 8, elapsedHours: 9.5, status: 'Breached' },
    { id: 4, ticketNumber: 'SLA-904', clientId: 8, subject: 'Printer driver deployment', priority: 'Low', responseTargetHours: 24, elapsedHours: 4.0, status: 'Resolved' },
  ];

  const attendance: AttendanceRecord[] = employees.slice(0, 8).map((e, i) => ({
    id: i + 1,
    employeeId: e.id,
    employeeName: e.fullName,
    date: '2026-12-11',
    clockIn: i === 4 ? '09:24' : '08:55',
    clockOut: '17:30',
    hoursWorked: i === 4 ? 8.1 : 8.5,
    status: i === 4 ? 'late' : 'present',
  }));

  return {
    setupComplete: true,
    companyName: 'Northwind Demo Co',
    businessType: 'both',
    licenseTier: 'professional',
    licenseKey: '',
    globalOrderEmail: 'procurement@northwind-demo.local',
    smtpConfig: {
      host: '',
      port: 587,
      username: '',
      password: '',
      fromEmail: 'notifications@northwind-demo.local',
      useSsl: false,
    },
    featureToggles: {
      autoReorderAlerts: true,
      glAutoPosting: true,
      slaBreachNotifications: true,
      workflowAutomation: true,
      mobileApiAccess: true,
    },
    hiddenDashboardWidgets: ['sales', 'turnover', 'services', 'billable', 'contracts', 'outstanding_invoices', 'pipeline'],
    dashboardKpiConfig: {
      order: [
        'revenue',
        'active_projects',
        'inventory_levels',
        'profit',
        'lowstock',
        'clients',
        'employees',
        'utilization',
        'products',
        'sales',
        'turnover',
        'services',
        'billable',
        'contracts',
        'outstanding_invoices',
        'pipeline',
      ],
      showSubmetrics: true,
    },
    updaterConfig: {
      feedUrl: (process.env.UPDATE_FEED_URL || '').trim(),
      autoCheck: true,
      channel: 'stable',
    },
    licenseConfig: buildDefaultLicenseConfig(),
    companyProfile: {
      legalName: 'Northwind Demo Co.',
      address: '100 Market Street, Suite 400',
      email: 'billing@northwind-demo.local',
      phone: '+1-555-010-2000',
      taxId: 'DEMO-TAX-001',
      website: 'https://example.com',
      invoiceTerms: 'Net 30 days. Wire or ACH settlement referencing document ID.',
    },
    fiscalConfig: {
      currency: 'USD',
      locale: 'en-US',
      taxRatePct: 0,
      fiscalYearStart: 'January',
    },
    rolePermissions: buildDefaultRolePermissions(),
    users: [
      {
        id: 1,
        username: 'admin',
        password: hashPassword('password123'),
        email: 'ceo@northwind-demo.local',
        fullName: 'Rajan Mainali',
        role: 'CEO',
        isActive: true,
        lastLogin: new Date().toISOString(),
      },
      {
        id: 2,
        username: 'manager',
        password: hashPassword('password123'),
        email: 'anita.sharma@northwind-demo.local',
        fullName: 'Anita Sharma',
        role: 'Manager',
        isActive: true,
        lastLogin: new Date().toISOString(),
      },
      {
        id: 3,
        username: 'finance',
        password: hashPassword('password123'),
        email: 'deepak.khatri@northwind-demo.local',
        fullName: 'Deepak Khatri',
        role: 'Finance',
        isActive: true,
        lastLogin: new Date().toISOString(),
      },
    ],
    products,
    sales,
    tools,
    employees,
    invites: [
      { id: 1, token: 'INV-DEMO-0001', name: 'New Engineer', email: 'hire@northwind-demo.local', role: 'Employee', isUsed: false, createdAt: '2026-12-08' },
    ],
    leaveRequests: [
      { id: 1, employeeId: 13, employeeName: 'Sudip Bhattarai', type: 'Annual Leave', startDate: '2026-12-21', endDate: '2026-12-24', reason: 'Family travel', status: 'pending' },
      { id: 2, employeeId: 14, employeeName: 'Rekha KC', type: 'Sick Leave', startDate: '2026-12-10', endDate: '2026-12-10', reason: 'Medical checkup', status: 'approved' },
    ],
    attendance,
    clients,
    services,
    projects,
    projectPhases,
    projectMilestones,
    tasks,
    timeEntries,
    crmDeals,
    suppliers,
    purchaseOrders,
    salesOrders,
    quotes,
    contracts,
    invoices,
    payments,
    expenses,
    glAccounts,
    journalEntries,
    assets,
    slas,
    workflows: [
      { id: 1, name: 'Low Stock Auto-PO Draft', trigger: 'inventory.below_minimum', action: 'create_purchase_order_draft', isActive: true, executions: 14 },
      { id: 2, name: 'Invoice Overdue Reminder', trigger: 'invoice.overdue_7d', action: 'send_client_email', isActive: true, executions: 8 },
      { id: 3, name: 'SLA Escalation Alert', trigger: 'sla.at_risk', action: 'notify_manager_and_slack', isActive: true, executions: 5 },
    ],
    approvals: [
      { id: 1, title: 'PO-2026-102 PLC Controller Restock', requester: 'Divya K.C.', category: 'Procurement', amount: 17200, status: 'Pending', createdAt: '2026-12-09' },
      { id: 2, title: 'Field Team Q4 Travel Expense', requester: 'Harish Joshi', category: 'Expense', amount: 4650, status: 'Pending', createdAt: '2026-12-09' },
      { id: 3, title: 'Cloud Cluster Reserved Instances', requester: 'Nisha Adhikari', category: 'Infrastructure', amount: 14200, status: 'Approved', createdAt: '2026-12-01' },
    ],
    scheduledTasks: [
      { id: 1, name: 'Nightly Inventory Velocity Sync', cron: '0 2 * * *', lastRun: '2026-12-11 02:00', nextRun: '2026-12-12 02:00', status: 'Active' },
      { id: 2, name: 'Contract Expiry Check', cron: '0 8 * * *', lastRun: '2026-12-11 08:00', nextRun: '2026-12-12 08:00', status: 'Active' },
      { id: 3, name: 'Monthly GL Trial Balance Snapshot', cron: '0 0 1 * *', lastRun: '2026-12-01 00:00', nextRun: '2027-01-01 00:00', status: 'Active' },
    ],
    complaints: [
      { id: 1, subject: 'Warehouse scanner charging dock fault', submittedBy: 'Madan Sharma', category: 'Equipment', priority: 'Medium', status: 'Investigating', createdAt: '2026-12-08' },
      { id: 2, subject: 'Parking badge reader delay at HQ', submittedBy: 'Binita Joshi', category: 'Facilities', priority: 'Low', status: 'Resolved', createdAt: '2026-12-03' },
    ],
    auditLogs: [
      { id: 1, userName: 'Rajan Mainali', action: 'CREATE', category: 'SalesOrder', entity: 'SO-2026-203', details: 'Created sales order for CityBank Finance ($54,000)', createdAt: '2026-12-08 14:22' },
      { id: 2, userName: 'Deepak Khatri', action: 'POST', category: 'Finance', entity: 'JE-2026-082', details: 'Posted journal entry for SolarTech milestone', createdAt: '2026-12-08 16:05' },
      { id: 3, userName: 'Anita Sharma', action: 'UPDATE', category: 'Inventory', entity: 'PROD-0026', details: 'Updated reorder threshold for POS Terminal', createdAt: '2026-12-09 10:15' },
    ],
    messages: [
      { id: 1, sender: 'Anita Sharma', recipient: 'Rajan Mainali', subject: 'Metro Retailers Rollout Status', body: '14 of 18 branches are live. Remaining 4 pending POS Terminal delivery.', timestamp: '2026-12-11 09:10', read: false },
      { id: 2, sender: 'Deepak Khatri', recipient: 'Rajan Mainali', subject: 'Q4 Cashflow Summary', body: 'Net margin is trending 12.5% above forecast following SolarTech settlement.', timestamp: '2026-12-10 17:45', read: true },
    ],
    notifications: [
      { id: 1, title: 'Low Stock Alert', message: 'POS Terminal (PROD-0026) has 1 unit left (Min: 5).', type: 'warning', read: false, createdAt: '2026-12-11 08:30' },
      { id: 2, title: 'Contract Expiring Soon', message: 'CityBank Enterprise Managed Security expires on 2026-12-28.', type: 'info', read: false, createdAt: '2026-12-11 08:00' },
      { id: 3, title: 'SLA Breach Alert', message: 'Ticket SLA-903 (Himalaya Pharma) exceeded 8h target.', type: 'error', read: false, createdAt: '2026-12-10 19:15' },
    ],
    integrations: [
      { id: 1, name: 'Slack Workspace', category: 'Messaging', description: 'Send real-time SLA and approval alerts to team channels.', connected: true, apiKeyPreview: 'xoxb-••••-9812' },
      { id: 2, name: 'Microsoft 365 / Graph', category: 'Productivity', description: 'Sync corporate calendar events and SSO identities.', connected: false, apiKeyPreview: '' },
      { id: 3, name: 'Stripe Billing', category: 'Payments', description: 'Reconcile invoice payments automatically.', connected: true, apiKeyPreview: 'sk_live_••••4401' },
      { id: 4, name: 'SMTP Mail Relay', category: 'Email', description: 'Outbound purchase orders and client invoices.', connected: true, apiKeyPreview: 'smtp.gmail.com:587' },
    ],
  };
}
