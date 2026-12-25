export type BusinessType = 'product-only' | 'service-only' | 'both';
export type LicenseTier = 'single' | 'professional' | 'enterprise';

export interface User {
  id: number;
  username: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  lastLogin: string;
}

export interface LicenseLimits {
  maxUsers: number;
  maxEmployees: number;
  maxItems: number;
  maxServices: number;
  maxTools: number;
  maxClients: number;
  maxProjects: number;
  hasDashboard: boolean;
  hasAuditLogs: boolean;
  hasExport: boolean;
  hasSmtp: boolean;
  hasFinance: boolean;
  hasTools: boolean;
  hasEmployees: boolean;
  supportIncluded: boolean;
  hasMobile: boolean;
  hasCrm: boolean;
  hasCalendar: boolean;
  hasAssets: boolean;
  hasSlaTracking: boolean;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  description: string;
  category: string;
  currentQuantity: number;
  minimumQuantity: number;
  reorderQuantity: number;
  unitPrice: number;
  costPrice: number;
  itemType: 'goods' | 'ingredients' | 'assets';
  supplierName: string;
  isActive: boolean;
  bomParentId?: number | null;
  bomQuantity?: number;
}

export interface DocumentLineItem {
  id: string;
  productId?: number | null;
  sku?: string;
  description: string;
  quantity: number;
  unitPrice: number;
  discountPct: number;
  taxPct: number;
}

export interface JournalLineItem {
  id: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  memo?: string;
}

export type PermissionKey =
  | 'viewMargins'
  | 'approveRecords'
  | 'postFinancials'
  | 'reversePosted'
  | 'manageInventory'
  | 'manageUsers'
  | 'exportData'
  | 'manageSettings';

export type RolePermissionsMatrix = Record<string, Record<PermissionKey, boolean>>;

export interface CompanyProfile {
  legalName: string;
  address: string;
  email: string;
  phone: string;
  taxId: string;
  website: string;
  invoiceTerms: string;
}

export interface FiscalConfig {
  currency: string;
  locale: string;
  taxRatePct: number;
  fiscalYearStart: string;
}

export interface Sale {
  id: number;
  productId: number;
  productName: string;
  quantity: number;
  totalPrice: number;
  saleDate: string;
  notes: string;
}

export interface Tool {
  id: number;
  name: string;
  typeName: string;
  status: 'available' | 'assigned' | 'maintenance';
  assignedToEmployeeId: number | null;
  purchaseDate: string;
  condition: string;
}

export interface Employee {
  id: number;
  employeeId: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  role: string;
  department: string;
  position: string;
  managerId: string;
  hireDate: string;
  salary: number;
  hourlyCost: number;
  status: 'active' | 'on_leave' | 'inactive';
}

export interface Invite {
  id: number;
  token: string;
  name: string;
  email: string;
  role: string;
  isUsed: boolean;
  createdAt: string;
  expiresAt?: string;
  usedBy?: string;
  usedAt?: string;
}

export interface LeaveRequest {
  id: number;
  employeeId: number;
  employeeName: string;
  type: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
}

export interface AttendanceRecord {
  id: number;
  employeeId: number;
  employeeName: string;
  date: string;
  clockIn: string;
  clockOut: string;
  hoursWorked: number;
  status: 'present' | 'late' | 'early_out' | 'absent';
}

export interface Client {
  id: number;
  clientCode: string;
  companyName: string;
  industry: string;
  contactName: string;
  contactEmail: string;
  annualContractValue: number;
  servicesSubscribed: string;
  primaryProductsPurchased: string;
  status: 'active' | 'prospect' | 'inactive';
}

export interface ServiceItem {
  id: number;
  serviceCode: string;
  name: string;
  category: string;
  ratePerHour: number;
  flatPrice: number | null;
  typicalDurationDays: string;
  sla: string;
  isActive: boolean;
}

export interface Project {
  id: number;
  name: string;
  description: string;
  clientId: number | null;
  status: 'Planning' | 'In Progress' | 'On Hold' | 'Completed';
  startDate: string;
  endDate: string;
  budget: number;
  spent: number;
  assignedEmployeeIds: number[];
}

export interface ProjectPhase {
  id: number;
  projectId: number;
  name: string;
  startDate: string;
  endDate: string;
  color: string;
}

export interface ProjectMilestone {
  id: number;
  projectId: number;
  title: string;
  dueDate: string;
  completed: boolean;
}

export interface TaskItem {
  id: number;
  title: string;
  description: string;
  projectId: number | null;
  employeeId: number | null;
  dueDate: string;
  startDate: string;
  priority: 'low' | 'medium' | 'high';
  status: 'pending' | 'in_progress' | 'completed';
  isCritical?: boolean;
  dependsOnTaskIds?: number[];
  progress?: number;
}

export interface TimeEntry {
  id: number;
  employeeId: number;
  projectId: number | null;
  taskTitle: string;
  date: string;
  hours: number;
  billable: boolean;
  notes: string;
}

export interface CrmDeal {
  id: number;
  title: string;
  clientId: number | null;
  amount: number;
  probability: number;
  stage: 'lead' | 'qualified' | 'proposal' | 'negotiation' | 'won' | 'lost';
  expectedCloseDate: string;
  notes: string;
  createdAt: string;
}

export interface SupplierPerformancePoint {
  month: string;
  onTime: number;
  quality: number;
}

export interface Supplier {
  id: number;
  name: string;
  email: string;
  orderEmail: string;
  phone: string;
  contactPerson: string;
  address: string;
  isActive: boolean;
  category?: string;
  leadTimeDays?: number;
  onTimeDeliveryRate?: number;
  qualityPassRate?: number;
  responseRate?: number;
  costCompetitiveness?: number;
  reliabilityScore?: number;
  monthlyPerformance?: SupplierPerformancePoint[];
}

export interface PurchaseOrder {
  id: number;
  poNumber: string;
  supplierId: number;
  productId: number;
  quantity: number;
  totalAmount: number;
  orderDate: string;
  status: 'Draft' | 'Ordered' | 'Received' | 'Cancelled';
  notes: string;
  lineItems?: DocumentLineItem[];
  postedAt?: string;
}

export interface SalesOrder {
  id: number;
  soNumber: string;
  clientId: number | null;
  projectId: number | null;
  status: 'Draft' | 'Confirmed' | 'Shipped' | 'Invoiced' | 'Cancelled';
  orderDate: string;
  totalAmount: number;
  notes: string;
  lineItems?: DocumentLineItem[];
  sourceQuoteId?: number | null;
  linkedInvoiceId?: number | null;
  postedAt?: string;
}

export interface Quote {
  id: number;
  quoteNumber: string;
  clientId: number | null;
  title: string;
  amount: number;
  validUntil: string;
  status: 'Draft' | 'Sent' | 'Accepted' | 'Converted' | 'Declined';
  notes: string;
  lineItems?: DocumentLineItem[];
  convertedSalesOrderId?: number | null;
}

export interface Contract {
  id: number;
  contractNumber: string;
  clientId: number | null;
  title: string;
  value: number;
  startDate: string;
  endDate: string;
  status: 'Active' | 'Expiring Soon' | 'Expired' | 'Renewed';
}

export interface Invoice {
  id: number;
  invoiceNumber: string;
  clientId: number | null;
  amount: number;
  issueDate: string;
  dueDate: string;
  status: 'Draft' | 'Paid' | 'Pending' | 'Overdue' | 'Credit Note';
  notes?: string;
  lineItems?: DocumentLineItem[];
  sourceSalesOrderId?: number | null;
  creditNoteForId?: number | null;
  postedAt?: string;
}

export interface Payment {
  id: number;
  reference: string;
  clientId: number | null;
  amount: number;
  date: string;
  method: string;
  status: 'Completed' | 'Pending';
}

export interface Expense {
  id: number;
  category: string;
  description: string;
  amount: number;
  date: string;
  status: 'Approved' | 'Pending';
}

export interface GlAccount {
  id: number;
  code: string;
  name: string;
  type: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense';
  balance: number;
  parentCode?: string | null;
}

export interface JournalEntry {
  id: number;
  date: string;
  reference: string;
  description: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  status?: 'Posted' | 'Reversed';
  lines?: JournalLineItem[];
  reversedById?: number | null;
}

export interface AssetItem {
  id: number;
  name: string;
  category: string;
  location: string;
  purchaseDate: string;
  purchaseCost: number;
  usefulLifeMonths: number;
  depreciationMethod: 'Straight-Line' | 'Declining Balance';
  serialNumber: string;
  status: 'Active' | 'Maintenance' | 'Retired';
}

export interface SlaRecord {
  id: number;
  ticketNumber: string;
  clientId: number | null;
  subject: string;
  priority: 'Critical' | 'High' | 'Medium' | 'Low';
  responseTargetHours: number;
  elapsedHours: number;
  status: 'On Track' | 'At Risk' | 'Breached' | 'Resolved';
}

export interface WorkflowItem {
  id: number;
  name: string;
  trigger: string;
  action: string;
  isActive: boolean;
  executions: number;
}

export interface ApprovalItem {
  id: number;
  title: string;
  requester: string;
  category: string;
  amount: number;
  status: 'Pending' | 'Approved' | 'Rejected';
  createdAt: string;
}

export interface ScheduledTaskItem {
  id: number;
  name: string;
  cron: string;
  lastRun: string;
  nextRun: string;
  status: 'Active' | 'Paused';
}

export interface ComplaintItem {
  id: number;
  subject: string;
  submittedBy: string;
  category: string;
  priority: 'Low' | 'Medium' | 'High';
  status: 'Open' | 'Investigating' | 'Resolved';
  createdAt: string;
}

export interface AuditLogItem {
  id: number;
  userName: string;
  action: string;
  category: string;
  entity: string;
  details: string;
  createdAt: string;
}

export interface MessageItem {
  id: number;
  sender: string;
  recipient: string;
  subject: string;
  body: string;
  timestamp: string;
  read: boolean;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'error';
  read: boolean;
  createdAt: string;
}

export interface IntegrationItem {
  id: number;
  name: string;
  category: string;
  description: string;
  connected: boolean;
  apiKeyPreview: string;
}

export interface DashboardKpiConfig {
  order: string[];
  showSubmetrics: boolean;
}

export interface MonthlyFinancialPoint {
  month: string;
  revenue: number;
  expenses: number;
  netProfit: number;
}

export interface UpdaterConfig {
  repo?: string;
  feedUrl?: string;
  autoCheck: boolean;
  channel: 'stable' | 'prerelease';
}

export interface ReleaseAssetInfo {
  name: string;
  downloadUrl: string;
  size: number;
}

export interface ReleaseInfo {
  version: string;
  tagName: string;
  name: string;
  publishedAt: string;
  htmlUrl: string;
  notes: string;
  prerelease: boolean;
  exeAsset: ReleaseAssetInfo | null;
  portableAsset: ReleaseAssetInfo | null;
}

export interface AppUpdateStatus {
  currentVersion: string;
  repo: string;
  feedUrl?: string;
  autoCheck: boolean;
  channel: 'stable' | 'prerelease';
  status: 'up-to-date' | 'update-available' | 'no-releases' | 'error';
  updateAvailable: boolean;
  checkedAt: string;
  latestRelease: ReleaseInfo | null;
  recentReleases: ReleaseInfo[];
  message?: string;
}

export interface LicenseKeyringEntry {
  key_id: string;
  public_key: string;
  revoked?: boolean;
  label?: string;
}

export type LicenseReason =
  | 'OK'
  | 'EXPIRED'
  | 'REVOKED'
  | 'SUSPENDED'
  | 'SEAT_LIMIT'
  | 'UNKNOWN_KEY'
  | 'PRODUCT_MISMATCH'
  | 'KEY_FORMAT'
  | 'DEVICE_NOT_ACTIVATED'
  | 'RATE_LIMITED'
  | 'SERVER_ERROR';

export interface LicenseServerConfig {
  serverUrl: string;
  productSlug: string;
  ed25519PublicKeyBase64: string;
  keyring?: LicenseKeyringEntry[];
  hasClientApiKey?: boolean;
  clientApiKey?: string;
  autoValidateOnStartup: boolean;
  heartbeatIntervalMinutes: number;
  serverConfigLocked?: boolean;
}

export interface LicenseLeasePayload {
  valid?: boolean;
  reason?: LicenseReason | string;
  status?: string;
  license_key?: string;
  licenseKey?: string;
  product_slug?: string;
  productSlug?: string;
  plan?: string;
  plan_slug?: string;
  tier?: string;
  key_id?: string;
  activation_token?: string;
  customer_email?: string;
  customer_name?: string;
  device_id?: string;
  device_name?: string;
  nonce?: string;
  issued_at?: string;
  lease_expires_at?: string;
  license_expires_at?: string | null;
  offline_grace_days?: number;
  offline?: boolean;
  features?: string[] | Record<string, boolean>;
  limits?: Record<string, number | string | boolean | null>;
  message?: string;
  error?: string;
}

export interface CachedSignedLease {
  rawBody: string;
  signature: string;
  licenseKey: string;
  deviceId: string;
  cachedAt: string;
  source: 'online' | 'offline-file';
  serverUrl?: string;
  productSlug?: string;
  keyId?: string;
}

export type LicenseVerificationMode =
  | 'online'
  | 'offline-grace'
  | 'offline-file'
  | 'trial'
  | 'trial-expired'
  | 'revoked'
  | 'suspended'
  | 'unknown'
  | 'unconfigured'
  | 'unlicensed'
  | 'expired'
  | 'invalid';

export interface LicenseStatusResponse {
  configured: boolean;
  valid: boolean;
  readOnly: boolean;
  readOnlyReason?: string | null;
  warningBanner?: string | null;
  mode: LicenseVerificationMode;
  reason?: LicenseReason | string;
  message: string;
  deviceId: string;
  deviceName: string;
  appVersion: string;
  licenseKey: string;
  keyId?: string | null;
  productSlug: string;
  serverUrl: string;
  plan: string;
  tier: LicenseTier;
  customerEmail: string;
  signatureVerified: boolean;
  offlineGraceDays: number;
  graceDaysRemaining: number | null;
  trialStartedAt?: string | null;
  trialEndsAt?: string | null;
  trialDaysRemaining?: number | null;
  leaseExpiresAt: string | null;
  licenseExpiresAt: string | null;
  lastVerifiedAt: string | null;
  features: string[];
  limits: Record<string, number | string | boolean | null>;
  effectiveLimits: LicenseLimits;
  lease: LicenseLeasePayload | null;
}

export interface PortalDeviceRecord {
  id?: string | number;
  device_id: string;
  device_name?: string;
  app_version?: string;
  last_seen_at?: string;
  activated_at?: string;
  is_current_device?: boolean;
}

export interface PortalLookupResponse {
  ok: boolean;
  licenseKey: string;
  plan?: string;
  status?: string;
  maxDevices?: number | null;
  devices: PortalDeviceRecord[];
  message?: string;
}

export interface BackupFileInfo {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  reason: 'daily' | 'pre-update' | 'manual' | 'safety' | 'unknown';
  schemaVersion?: number | null;
}

export interface RecoveryStatusResponse {
  recoveryRequired: boolean;
  errorMessage: string | null;
  dbPath: string;
  backupDir: string;
  backups: BackupFileInfo[];
  schemaVersion?: number | null;
  newerSchemaVersion?: boolean;
}

export type NetworkMode = 'standalone' | 'host' | 'remote';

export interface NetworkConfig {
  mode: NetworkMode;
  hostPort: number;
  publicHostUrl: string;
  remoteServerUrl: string;
}

export interface NetworkStatusResponse {
  config: NetworkConfig;
  activeHost: string;
  activePort: number;
  lanUrls: string[];
  shareUrl: string;
  needsRestart: boolean;
  isDesktopPackaged: boolean;
}

export interface InvitePreviewResponse {
  companyName: string;
  name: string;
  email: string;
  role: string;
  expiresAt?: string;
}
