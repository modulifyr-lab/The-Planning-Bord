pub mod postgres;
pub mod postgres_init;
pub mod config;
pub mod noop;

#[cfg(test)]
pub mod memory;
pub use postgres::PostgresDatabase;
pub use config::DbConfig;
pub use noop::NoOpDatabase;
#[cfg(test)]
pub use memory::InMemoryDatabase;
use crate::models::*;
use async_trait::async_trait;

#[async_trait]
pub trait Database: Send + Sync {
    async fn get_setup_status(&self) -> Result<bool, String>;
    fn get_type(&self) -> String; // Usually just returns a string literal, no IO
    async fn complete_setup(&self, company_name: String, admin_name: String, admin_email: String, admin_password: String, admin_username: String, license_key: Option<String>, license_tier: Option<String>) -> Result<(), String>;
    async fn set_company_name(&self, company_name: String) -> Result<(), String>;
    async fn get_company_name(&self) -> Result<Option<String>, String>;

    // Users & Auth
    async fn check_username_exists(&self, username: String) -> Result<bool, String>;
    async fn get_users(&self) -> Result<Vec<User>, String>;
    async fn get_user_by_username(&self, username: String) -> Result<Option<User>, String>;
    async fn create_user(&self, user: User) -> Result<i64, String>;
    async fn update_user(&self, user: User) -> Result<(), String>;
    async fn update_user_last_login(&self, user_id: i32) -> Result<(), String>;
    async fn create_session(&self, token: String, user_id: i32, exp: i64) -> Result<(), String>;
    async fn get_session_user(&self, token: String) -> Result<Option<User>, String>;
    async fn get_user_by_api_key(&self, api_key: String) -> Result<Option<User>, String>;
    async fn revoke_session(&self, token: String) -> Result<(), String>;
    async fn cleanup_sessions(&self) -> Result<(), String>;

    // Invites
    async fn create_invite(&self, invite: Invite) -> Result<i64, String>;
    async fn get_invite(&self, token: String) -> Result<Option<Invite>, String>;
    async fn mark_invite_used(&self, token: String) -> Result<(), String>;
    async fn get_invites(&self) -> Result<Vec<Invite>, String>;
    async fn toggle_invite_status(&self, id: i32, is_active: bool) -> Result<(), String>;

    // Products
    async fn get_products(&self, search: Option<String>, page: Option<i32>, page_size: Option<i32>) -> Result<serde_json::Value, String>;
    async fn add_product(&self, product: Product) -> Result<i64, String>;
    async fn update_product(&self, product: Product) -> Result<(), String>;
    async fn delete_product(&self, id: i32) -> Result<(), String>;
    async fn record_sale(&self, sale: Sale) -> Result<i64, String>;

    // Employees
    async fn get_employees(&self) -> Result<Vec<Employee>, String>;
    async fn get_employee_by_email(&self, email: String) -> Result<Option<Employee>, String>;
    async fn add_employee(&self, employee: Employee) -> Result<i64, String>;
    async fn update_employee(&self, employee: Employee) -> Result<(), String>;
    async fn delete_employee(&self, id: i32) -> Result<(), String>;

    // Payments
    async fn get_payments(&self) -> Result<Vec<Payment>, String>;
    async fn add_payment(&self, payment: Payment) -> Result<i64, String>;
    async fn update_payment(&self, payment: Payment) -> Result<(), String>;
    async fn delete_payment(&self, id: i32) -> Result<(), String>;

    // Tasks (Generic)
    async fn get_tasks(&self) -> Result<Vec<Task>, String>;
    async fn get_tasks_by_employee(&self, employee_id: i32) -> Result<Vec<Task>, String>;
    async fn add_task(&self, task: Task) -> Result<i64, String>;
    async fn update_task(&self, task: Task) -> Result<(), String>;
    async fn update_task_status(&self, id: i32, status: String) -> Result<(), String>;
    async fn delete_task(&self, id: i32) -> Result<(), String>;

    // Attendance
    async fn get_attendances(&self) -> Result<Vec<Attendance>, String>;
    async fn clock_in(&self, attendance: Attendance) -> Result<i64, String>;
    async fn clock_out(&self, attendance: Attendance) -> Result<(), String>;

    // Dashboard & Reports
    async fn get_dashboard_stats(&self) -> Result<DashboardStats, String>;
    async fn get_finance_overview(&self) -> Result<FinanceOverview, String>;
    async fn get_report_summary(&self) -> Result<ReportSummary, String>;
    async fn get_monthly_cashflow(&self) -> Result<Vec<ChartDataPoint>, String>;

    // Complaints
    async fn get_complaints(&self) -> Result<Vec<Complaint>, String>;
    async fn submit_complaint(&self, complaint: Complaint) -> Result<i64, String>;
    async fn resolve_complaint(&self, id: i32, status: String, resolution: String, resolved_by: String, admin_notes: Option<String>) -> Result<(), String>;
    async fn delete_complaint(&self, id: i32) -> Result<(), String>;

    // Tools
    async fn get_tools(&self, search: Option<String>, page: Option<i32>, page_size: Option<i32>) -> Result<serde_json::Value, String>;
    async fn add_tool(&self, tool: Tool) -> Result<i64, String>;
    async fn update_tool(&self, tool: Tool) -> Result<(), String>;
    async fn delete_tool(&self, id: i32) -> Result<(), String>;
    async fn assign_tool(&self, assignment: ToolAssignment) -> Result<i64, String>;
    async fn return_tool(&self, tool_id: i32, user_id: i32, return_condition: String) -> Result<(), String>;

    // Assets (Fixed Assets / Financial Items)
    async fn get_assets(&self) -> Result<Vec<Asset>, String>;
    async fn add_asset(&self, asset: Asset) -> Result<i64, String>;
    async fn update_asset(&self, asset: Asset) -> Result<(), String>;
    async fn delete_asset(&self, id: i32) -> Result<(), String>;

    // Roles & Permissions
    async fn get_roles(&self) -> Result<Vec<Role>, String>;
    async fn add_role(&self, role: Role) -> Result<i64, String>;
    async fn get_permissions(&self) -> Result<Vec<Permission>, String>;
    async fn get_role_permissions(&self, role_id: i32) -> Result<Vec<Permission>, String>;
    async fn update_role_permissions(&self, role_id: i32, permission_ids: Vec<i32>) -> Result<(), String>;

    // Feature Toggles
    async fn get_feature_toggles(&self) -> Result<Vec<FeatureToggle>, String>;
    async fn set_feature_toggle(&self, name: String, is_enabled: bool) -> Result<(), String>;

    // Audit Logs
    async fn get_audit_logs(&self, page: Option<i32>, page_size: Option<i32>, user_id: Option<i32>, action: Option<String>, category: Option<String>, date_from: Option<String>, date_to: Option<String>) -> Result<Vec<AuditLog>, String>;
    async fn log_activity(&self, user_id: Option<i32>, action: String, category: String, entity: Option<String>, entity_id: Option<i32>, details: Option<String>, ip_address: Option<String>, user_agent: Option<String>) -> Result<(), String>;

    // Dashboard Config
    async fn get_dashboard_configs(&self) -> Result<Vec<DashboardConfig>, String>;
    async fn save_dashboard_config(&self, config: DashboardConfig) -> Result<(), String>;

    // Tool History
    async fn get_tool_history(&self, tool_id: i32) -> Result<Vec<ToolAssignment>, String>;
    
    // Projects
    async fn get_projects(&self) -> Result<Vec<Project>, String>;
    async fn add_project(&self, project: Project) -> Result<i64, String>;
    async fn update_project(&self, project: Project) -> Result<(), String>;
    async fn delete_project(&self, id: i32) -> Result<(), String>;
    async fn get_project_tasks(&self, project_id: i32) -> Result<Vec<ProjectTask>, String>;
    async fn add_project_task(&self, task: ProjectTask) -> Result<i64, String>;
    async fn update_project_task(&self, task: ProjectTask) -> Result<(), String>;
    async fn delete_project_task(&self, id: i32) -> Result<(), String>;
    async fn assign_project_employee(&self, project_id: i32, employee_id: i32, role: String) -> Result<(), String>;
    async fn get_project_assignments(&self, project_id: i32) -> Result<Vec<ProjectAssignment>, String>;
    async fn get_all_project_assignments(&self) -> Result<Vec<ProjectAssignment>, String>;
    async fn remove_project_assignment(&self, project_id: i32, employee_id: i32) -> Result<(), String>;
    async fn get_project_profitability(&self, project_id: i32) -> Result<ProjectProfitability, String>;
    async fn get_project_timeline(&self, project_id: i32) -> Result<ProjectTimeline, String>;
    async fn add_project_phase(&self, phase: ProjectPhase) -> Result<i32, String>;
    async fn update_project_phase(&self, phase: ProjectPhase) -> Result<(), String>;
    async fn delete_project_phase(&self, id: i32) -> Result<(), String>;
    async fn add_project_milestone(&self, milestone: ProjectMilestone) -> Result<i32, String>;
    async fn update_project_milestone(&self, milestone: ProjectMilestone) -> Result<(), String>;
    async fn delete_project_milestone(&self, id: i32) -> Result<(), String>;
    
    // Integrations
    async fn get_integrations(&self) -> Result<Vec<Integration>, String>;
    async fn toggle_integration(&self, id: i32, is_connected: bool) -> Result<(), String>;
    async fn configure_integration(&self, id: i32, api_key: Option<String>, config_json: Option<String>) -> Result<(), String>;

    // Finance (Accounts & Invoices)
    async fn get_accounts(&self) -> Result<Vec<Account>, String>;
    async fn add_account(&self, account: Account) -> Result<i64, String>;
    async fn get_invoices(&self) -> Result<Vec<Invoice>, String>;
    async fn create_invoice(&self, invoice: Invoice) -> Result<i64, String>;
    
    // Demo Data
    async fn seed_demo_data(&self) -> Result<(), String>;
    
    // System
    async fn reset_database(&self) -> Result<(), String>;

    // Supply Chain (BOM, Batches, Velocity)
    async fn get_product_bom(&self, product_id: i32) -> Result<(Option<BomHeader>, Vec<BomLine>), String>;
    async fn save_bom(&self, header: BomHeader, lines: Vec<BomLine>) -> Result<(), String>;
    async fn get_batches(&self, product_id: i32) -> Result<Vec<InventoryBatch>, String>;
    async fn add_batch(&self, batch: InventoryBatch) -> Result<i64, String>;
    async fn update_batch(&self, batch: InventoryBatch) -> Result<(), String>;
    async fn get_velocity_report(&self) -> Result<Vec<VelocityReport>, String>;

    // Suppliers
    async fn get_suppliers(&self) -> Result<Vec<Supplier>, String>;
    async fn add_supplier(&self, supplier: Supplier) -> Result<i64, String>;
    async fn update_supplier(&self, supplier: Supplier) -> Result<(), String>;
    async fn delete_supplier(&self, id: i32) -> Result<(), String>;
    
    // Supplier Orders
    async fn get_supplier_orders(&self) -> Result<Vec<SupplierOrder>, String>;
    async fn add_supplier_order(&self, order: SupplierOrder) -> Result<i64, String>;
    async fn update_supplier_order(&self, order: SupplierOrder) -> Result<(), String>;
    async fn delete_supplier_order(&self, id: i32) -> Result<(), String>;

    // Business Configuration
    async fn get_business_configuration(&self) -> Result<Option<BusinessConfiguration>, String>;
    async fn save_business_configuration(&self, config: BusinessConfiguration) -> Result<i64, String>;
    async fn update_business_configuration(&self, config: BusinessConfiguration) -> Result<(), String>;

    // System Settings (e.g. SMTP)
    async fn get_system_settings(&self) -> Result<Option<SystemSettings>, String>;
    async fn save_system_settings(&self, settings: SystemSettings, user_id: i32) -> Result<(), String>;

    // Services
    async fn get_services(&self) -> Result<Vec<Service>, String>;
    async fn add_service(&self, service: Service) -> Result<i64, String>;
    async fn update_service(&self, service: Service) -> Result<(), String>;
    async fn delete_service(&self, id: i32) -> Result<(), String>;

    // Clients
    async fn get_clients(&self) -> Result<Vec<Client>, String>;
    async fn add_client(&self, client: Client) -> Result<i64, String>;
    async fn update_client(&self, client: Client) -> Result<(), String>;
    async fn delete_client(&self, id: i32) -> Result<(), String>;
    async fn get_client_by_id(&self, id: i32) -> Result<Option<Client>, String>;

    // Sales Orders
    async fn get_sales_orders(&self) -> Result<Vec<SalesOrder>, String>;
    async fn get_sales_order(&self, id: i32) -> Result<Option<SalesOrder>, String>;
    async fn create_sales_order(&self, order: SalesOrder) -> Result<i64, String>;
    async fn update_sales_order_status(&self, id: i32, status: String) -> Result<(), String>;
    async fn ship_sales_order(&self, id: i32) -> Result<(), String>;
    async fn create_sales_return(&self, id: i32) -> Result<(), String>;

    // Time Entries
    async fn get_time_entries(&self, employee_id: Option<i32>, client_id: Option<i32>, project_id: Option<i32>) -> Result<Vec<TimeEntry>, String>;
    async fn add_time_entry(&self, time_entry: TimeEntry) -> Result<i64, String>;
    async fn update_time_entry(&self, time_entry: TimeEntry) -> Result<(), String>;
    async fn delete_time_entry(&self, id: i32) -> Result<(), String>;

    // Service Contracts
    async fn get_service_contracts(&self, client_id: Option<i32>) -> Result<Vec<ServiceContract>, String>;
    async fn add_service_contract(&self, contract: ServiceContract) -> Result<i64, String>;
    async fn update_service_contract(&self, contract: ServiceContract) -> Result<(), String>;
    async fn delete_service_contract(&self, id: i32) -> Result<(), String>;

    // Quotes
    async fn get_quotes(&self, client_id: Option<i32>) -> Result<Vec<Quote>, String>;
    async fn add_quote(&self, quote: Quote) -> Result<i64, String>;
    async fn update_quote(&self, quote: Quote) -> Result<(), String>;
    async fn delete_quote(&self, id: i32) -> Result<(), String>;
    async fn get_quote_items(&self, quote_id: i32) -> Result<Vec<QuoteItem>, String>;
    async fn add_quote_item(&self, item: QuoteItem) -> Result<i64, String>;
    async fn update_quote_item(&self, item: QuoteItem) -> Result<(), String>;
    async fn delete_quote_item(&self, id: i32) -> Result<(), String>;

    // ERP - General Ledger
    async fn get_gl_accounts(&self) -> Result<Vec<GlAccount>, String>;
    async fn add_gl_account(&self, account: GlAccount) -> Result<i64, String>;
    async fn get_gl_entries(&self, start_date: Option<String>, end_date: Option<String>) -> Result<Vec<GlEntry>, String>;
    async fn add_gl_entry(&self, entry: GlEntry) -> Result<i64, String>;
    async fn get_invoice_aging(&self) -> Result<Vec<InvoiceAgingBucket>, String>;

    // ERP - Purchase Orders
    async fn get_purchase_orders(&self) -> Result<Vec<PurchaseOrder>, String>;
    async fn get_purchase_order(&self, id: i32) -> Result<Option<PurchaseOrder>, String>;
    async fn create_purchase_order(&self, po: PurchaseOrder) -> Result<i64, String>;
    async fn update_purchase_order_status(&self, id: i32, status: String) -> Result<(), String>;
    async fn receive_purchase_order(&self, id: i32) -> Result<(), String>;
    async fn create_purchase_return(&self, id: i32) -> Result<(), String>;

    // Leave Management
    async fn get_leave_requests(&self, employee_id: Option<i32>) -> Result<Vec<LeaveRequest>, String>;
    async fn submit_leave_request(&self, req: LeaveRequest) -> Result<i64, String>;
    async fn update_leave_request_status(&self, id: i32, status: String, notes: Option<String>, approver_id: Option<i32>) -> Result<(), String>;

    // Expense Management
    async fn get_expenses(&self, employee_id: Option<i32>) -> Result<Vec<Expense>, String>;
    async fn submit_expense(&self, exp: Expense) -> Result<i64, String>;
    async fn update_expense_status(&self, id: i32, status: String, approver_id: Option<i32>) -> Result<(), String>;

    // License Management
    async fn get_license_info(&self) -> Result<LicenseInfo, String>;
    async fn update_license_info(&self, license_info: LicenseInfo) -> Result<(), String>;
    async fn get_user_count(&self) -> Result<i32, String>;
    async fn get_employee_count(&self) -> Result<i32, String>;
    async fn get_product_count(&self) -> Result<i32, String>;
    async fn get_service_count(&self) -> Result<i32, String>;
    async fn get_tool_count(&self) -> Result<i32, String>;
    async fn get_client_count(&self) -> Result<i32, String>;
    async fn get_project_count(&self) -> Result<i32, String>;

    // Workflows
    async fn get_workflows(&self) -> Result<Vec<Workflow>, String>;
    async fn add_workflow(&self, workflow: Workflow) -> Result<i64, String>;
    async fn update_workflow(&self, workflow: Workflow) -> Result<(), String>;
    async fn delete_workflow(&self, id: i32) -> Result<(), String>;
    async fn get_workflow_triggers(&self, workflow_id: i32) -> Result<Vec<WorkflowTrigger>, String>;
    async fn add_workflow_trigger(&self, trigger: WorkflowTrigger) -> Result<i64, String>;
    async fn update_workflow_trigger(&self, trigger: WorkflowTrigger) -> Result<(), String>;
    async fn delete_workflow_trigger(&self, id: i32) -> Result<(), String>;
    async fn get_workflow_actions(&self, workflow_id: i32) -> Result<Vec<WorkflowAction>, String>;
    async fn add_workflow_action(&self, action: WorkflowAction) -> Result<i64, String>;
    async fn update_workflow_action(&self, action: WorkflowAction) -> Result<(), String>;
    async fn delete_workflow_action(&self, id: i32) -> Result<(), String>;
    async fn log_workflow_execution(&self, execution: WorkflowExecution) -> Result<i64, String>;
    async fn get_workflow_executions(&self, workflow_id: Option<i32>) -> Result<Vec<WorkflowExecution>, String>;

    // Approval Chains
    async fn get_approval_chains(&self) -> Result<Vec<ApprovalChain>, String>;
    async fn add_approval_chain(&self, chain: ApprovalChain) -> Result<i64, String>;
    async fn update_approval_chain(&self, chain: ApprovalChain) -> Result<(), String>;
    async fn delete_approval_chain(&self, id: i32) -> Result<(), String>;
    async fn get_approval_steps(&self, chain_id: i32) -> Result<Vec<ApprovalStep>, String>;
    async fn add_approval_step(&self, step: ApprovalStep) -> Result<i64, String>;
    async fn update_approval_step(&self, step: ApprovalStep) -> Result<(), String>;
    async fn delete_approval_step(&self, id: i32) -> Result<(), String>;
    async fn get_approval_requests(&self, entity_type: Option<String>, entity_id: Option<i32>, status: Option<String>) -> Result<Vec<ApprovalRequest>, String>;
    async fn create_approval_request(&self, request: ApprovalRequest) -> Result<i64, String>;
    async fn update_approval_request(&self, request: ApprovalRequest) -> Result<(), String>;
    async fn add_approval_action(&self, action: ApprovalAction) -> Result<i64, String>;
    async fn get_pending_approvals(&self, user_id: Option<i32>, role: Option<String>) -> Result<Vec<ApprovalRequest>, String>;

    // Scheduled Tasks
    async fn get_scheduled_tasks(&self) -> Result<Vec<ScheduledTask>, String>;
    async fn add_scheduled_task(&self, task: ScheduledTask) -> Result<i64, String>;
    async fn update_scheduled_task(&self, task: ScheduledTask) -> Result<(), String>;
    async fn delete_scheduled_task(&self, id: i32) -> Result<(), String>;
    async fn log_scheduled_task_execution(&self, log: ScheduledTaskLog) -> Result<i64, String>;
    async fn get_scheduled_task_logs(&self, task_id: i32) -> Result<Vec<ScheduledTaskLog>, String>;

    // Notification Templates & Notifications
    async fn get_notification_templates(&self) -> Result<Vec<NotificationTemplate>, String>;
    async fn add_notification_template(&self, template: NotificationTemplate) -> Result<i64, String>;
    async fn update_notification_template(&self, template: NotificationTemplate) -> Result<(), String>;
    async fn delete_notification_template(&self, id: i32) -> Result<(), String>;
    async fn get_notifications(&self, user_id: Option<i32>, is_read: Option<bool>) -> Result<Vec<Notification>, String>;
    async fn add_notification(&self, notification: Notification) -> Result<i64, String>;
    async fn mark_notification_read(&self, id: i32) -> Result<(), String>;
    async fn get_notification_preferences(&self, user_id: i32) -> Result<Option<NotificationPreference>, String>;
    async fn save_notification_preferences(&self, prefs: NotificationPreference) -> Result<i64, String>;

    // Comments
    async fn get_comments(&self, entity_type: String, entity_id: i32) -> Result<Vec<Comment>, String>;
    async fn add_comment(&self, comment: Comment) -> Result<i64, String>;
    async fn update_comment(&self, comment: Comment) -> Result<(), String>;
    async fn delete_comment(&self, id: i32) -> Result<(), String>;

    // Activity Feed
    async fn get_activity_feed(&self, limit: Option<i32>) -> Result<Vec<ActivityFeedItem>, String>;
    async fn add_activity_feed_item(&self, item: ActivityFeedItem) -> Result<i64, String>;

    // Internal Messages
    async fn get_messages(&self, user_id: Option<i32>, folder: Option<String>) -> Result<Vec<InternalMessage>, String>;
    async fn send_message(&self, message: InternalMessage) -> Result<i64, String>;
    async fn mark_message_read(&self, id: i32) -> Result<(), String>;
    async fn delete_message(&self, id: i32, user_id: i32) -> Result<(), String>;

    // Backup & Restore
    async fn export_all_data(&self) -> Result<String, String>;
    async fn import_all_data(&self, data: String) -> Result<(), String>;
}
