use super::Database;
use crate::models::*;
use async_trait::async_trait;

pub struct NoOpDatabase;

#[async_trait]
impl Database for NoOpDatabase {
    // Products
    async fn get_products(&self, _search: Option<String>, _page: Option<i32>, _page_size: Option<i32>) -> Result<serde_json::Value, String> { Err("DB not configured".into()) }
    async fn add_product(&self, _product: Product) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_product(&self, _product: Product) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_product(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn record_sale(&self, _sale: Sale) -> Result<i64, String> { Err("DB not configured".into()) }

    // Employees
    async fn get_employees(&self) -> Result<Vec<Employee>, String> { Err("DB not configured".into()) }
    async fn get_employee_by_email(&self, _email: String) -> Result<Option<Employee>, String> { Err("DB not configured".into()) }
    async fn add_employee(&self, _employee: Employee) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_employee(&self, _employee: Employee) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_employee(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Payments
    async fn get_payments(&self) -> Result<Vec<Payment>, String> { Err("DB not configured".into()) }
    async fn add_payment(&self, _payment: Payment) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_payment(&self, _payment: Payment) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_payment(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Tasks (Generic)
    async fn get_tasks(&self) -> Result<Vec<Task>, String> { Err("DB not configured".into()) }
    async fn get_tasks_by_employee(&self, _employee_id: i32) -> Result<Vec<Task>, String> { Err("DB not configured".into()) }
    async fn add_task(&self, _task: Task) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_task(&self, _task: Task) -> Result<(), String> { Err("DB not configured".into()) }
    async fn update_task_status(&self, _id: i32, _status: String) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_task(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Attendance
    async fn get_attendances(&self) -> Result<Vec<Attendance>, String> { Err("DB not configured".into()) }
    async fn clock_in(&self, _attendance: Attendance) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn clock_out(&self, _attendance: Attendance) -> Result<(), String> { Err("DB not configured".into()) }

    // Dashboard & Reports
    async fn get_dashboard_stats(&self) -> Result<DashboardStats, String> { Err("DB not configured".into()) }
    async fn get_finance_overview(&self) -> Result<FinanceOverview, String> { Err("DB not configured".into()) }
    async fn get_report_summary(&self) -> Result<ReportSummary, String> { Err("DB not configured".into()) }
    async fn get_monthly_cashflow(&self) -> Result<Vec<ChartDataPoint>, String> { Err("DB not configured".into()) }

    // Complaints
    async fn get_complaints(&self) -> Result<Vec<Complaint>, String> { Err("DB not configured".into()) }
    async fn submit_complaint(&self, _complaint: Complaint) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn resolve_complaint(&self, _id: i32, _status: String, _resolution: String, _resolved_by: String, _admin_notes: Option<String>) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_complaint(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Tools
    async fn get_tools(&self, _search: Option<String>, _page: Option<i32>, _page_size: Option<i32>) -> Result<serde_json::Value, String> { Err("DB not configured".into()) }
    async fn add_tool(&self, _tool: Tool) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_tool(&self, _tool: Tool) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_tool(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn assign_tool(&self, _assignment: ToolAssignment) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn return_tool(&self, _tool_id: i32, _user_id: i32, _return_condition: String) -> Result<(), String> { Err("DB not configured".into()) }

    // Assets (Fixed Assets / Financial Items)
    async fn get_assets(&self) -> Result<Vec<Asset>, String> { Err("DB not configured".into()) }
    async fn add_asset(&self, _asset: Asset) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_asset(&self, _asset: Asset) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_asset(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Roles & Permissions
    async fn get_roles(&self) -> Result<Vec<Role>, String> { Err("DB not configured".into()) }
    async fn add_role(&self, _role: Role) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn get_permissions(&self) -> Result<Vec<Permission>, String> { Err("DB not configured".into()) }
    async fn get_role_permissions(&self, _role_id: i32) -> Result<Vec<Permission>, String> { Err("DB not configured".into()) }
    async fn update_role_permissions(&self, _role_id: i32, _permission_ids: Vec<i32>) -> Result<(), String> { Err("DB not configured".into()) }

    // Feature Toggles
    async fn get_feature_toggles(&self) -> Result<Vec<FeatureToggle>, String> { Err("DB not configured".into()) }
    async fn set_feature_toggle(&self, _name: String, _is_enabled: bool) -> Result<(), String> { Err("DB not configured".into()) }

    // Setup
    async fn get_setup_status(&self) -> Result<bool, String> { Ok(false) } // Return false so Wizard starts
    fn get_type(&self) -> String { "noop".to_string() }
    async fn complete_setup(&self, _company_name: String, _admin_name: String, _admin_email: String, _admin_password: String, _admin_username: String, _license_key: Option<String>, _license_tier: Option<String>) -> Result<(), String> { Err("DB not configured".into()) }
    async fn set_company_name(&self, _company_name: String) -> Result<(), String> { Err("DB not configured".into()) }
    async fn get_company_name(&self) -> Result<Option<String>, String> { Err("DB not configured".into()) }

    // Users & Auth
    async fn check_username_exists(&self, _username: String) -> Result<bool, String> { Ok(false) }
    async fn get_users(&self) -> Result<Vec<User>, String> { Ok(Vec::new()) }
    async fn get_user_by_username(&self, _username: String) -> Result<Option<User>, String> { Ok(None) }
    async fn create_user(&self, _user: User) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn get_user_by_api_key(&self, _api_key: String) -> Result<Option<User>, String> { Ok(None) }
    async fn update_user(&self, _user: User) -> Result<(), String> { Err("DB not configured".into()) }
    async fn update_user_last_login(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn create_session(&self, _token: String, _user_id: i32, _exp: i64) -> Result<(), String> { Err("DB not configured".into()) }
    async fn get_session_user(&self, _token: String) -> Result<Option<User>, String> { Err("DB not configured".into()) }
    async fn revoke_session(&self, _token: String) -> Result<(), String> { Err("DB not configured".into()) }
    async fn cleanup_sessions(&self) -> Result<(), String> { Err("DB not configured".into()) }

    // Invites
    async fn create_invite(&self, _i: Invite) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn get_invite(&self, _t: String) -> Result<Option<Invite>, String> { Err("DB not configured".into()) }
    async fn mark_invite_used(&self, _t: String) -> Result<(), String> { Err("DB not configured".into()) }
    async fn get_invites(&self) -> Result<Vec<Invite>, String> { Err("DB not configured".into()) }
    async fn toggle_invite_status(&self, _id: i32, _is_active: bool) -> Result<(), String> { Err("DB not configured".into()) }

    // Audit Logs
    async fn get_audit_logs(&self, _page: Option<i32>, _page_size: Option<i32>, _user_id: Option<i32>, _action: Option<String>, _category: Option<String>, _date_from: Option<String>, _date_to: Option<String>) -> Result<Vec<AuditLog>, String> { Err("DB not configured".into()) }
    async fn log_activity(&self, _user_id: Option<i32>, _action: String, _category: String, _entity: Option<String>, _entity_id: Option<i32>, _details: Option<String>, _ip_address: Option<String>, _user_agent: Option<String>) -> Result<(), String> { Err("DB not configured".into()) }

    // Dashboard Config
    async fn get_dashboard_configs(&self) -> Result<Vec<DashboardConfig>, String> { Err("DB not configured".into()) }
    async fn save_dashboard_config(&self, _config: DashboardConfig) -> Result<(), String> { Err("DB not configured".into()) }

    // Tool History
    async fn get_tool_history(&self, _tool_id: i32) -> Result<Vec<ToolAssignment>, String> { Err("DB not configured".into()) }
    
    // Projects
    async fn get_projects(&self) -> Result<Vec<Project>, String> { Err("DB not configured".into()) }
    async fn add_project(&self, _project: Project) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_project(&self, _project: Project) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_project(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn get_project_tasks(&self, _project_id: i32) -> Result<Vec<ProjectTask>, String> { Err("DB not configured".into()) }
    async fn add_project_task(&self, _task: ProjectTask) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_project_task(&self, _task: ProjectTask) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_project_task(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn assign_project_employee(&self, _project_id: i32, _employee_id: i32, _role: String) -> Result<(), String> { Err("DB not configured".into()) }
    async fn get_project_assignments(&self, _project_id: i32) -> Result<Vec<ProjectAssignment>, String> { Err("DB not configured".into()) }
    async fn get_all_project_assignments(&self) -> Result<Vec<ProjectAssignment>, String> { Err("DB not configured".into()) }
    async fn remove_project_assignment(&self, _project_id: i32, _employee_id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    
    // Integrations
    async fn get_integrations(&self) -> Result<Vec<Integration>, String> { Err("DB not configured".into()) }
    async fn toggle_integration(&self, _id: i32, _is_connected: bool) -> Result<(), String> { Err("DB not configured".into()) }
    async fn configure_integration(&self, _id: i32, _api_key: Option<String>, _config_json: Option<String>) -> Result<(), String> { Err("DB not configured".into()) }

    // Finance (Accounts & Invoices)
    async fn get_accounts(&self) -> Result<Vec<Account>, String> { Err("DB not configured".into()) }
    async fn add_account(&self, _account: Account) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn get_invoices(&self) -> Result<Vec<Invoice>, String> { Err("DB not configured".into()) }
    async fn create_invoice(&self, _invoice: Invoice) -> Result<i64, String> { Err("DB not configured".into()) }
    
    // Demo Data
    async fn seed_demo_data(&self) -> Result<(), String> { Err("DB not configured".into()) }

    // System
    async fn reset_database(&self) -> Result<(), String> { Err("DB not configured".into()) }

    // Supply Chain (BOM, Batches, Velocity)
    async fn get_product_bom(&self, _product_id: i32) -> Result<(Option<BomHeader>, Vec<BomLine>), String> { Err("DB not configured".into()) }
    async fn save_bom(&self, _header: BomHeader, _lines: Vec<BomLine>) -> Result<(), String> { Err("DB not configured".into()) }
    async fn get_batches(&self, _product_id: i32) -> Result<Vec<InventoryBatch>, String> { Err("DB not configured".into()) }
    async fn add_batch(&self, _batch: InventoryBatch) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_batch(&self, _batch: InventoryBatch) -> Result<(), String> { Err("DB not configured".into()) }
    async fn get_velocity_report(&self) -> Result<Vec<VelocityReport>, String> { Err("DB not configured".into()) }

    // Suppliers
    async fn get_suppliers(&self) -> Result<Vec<Supplier>, String> { Err("DB not configured".into()) }
    async fn add_supplier(&self, _supplier: Supplier) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_supplier(&self, _supplier: Supplier) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_supplier(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    
    // Supplier Orders
    async fn get_supplier_orders(&self) -> Result<Vec<SupplierOrder>, String> { Err("DB not configured".into()) }
    async fn add_supplier_order(&self, _order: SupplierOrder) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_supplier_order(&self, _order: SupplierOrder) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_supplier_order(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Business Config
    async fn get_business_configuration(&self) -> Result<Option<BusinessConfiguration>, String> { Err("DB not configured".into()) }
    async fn save_business_configuration(&self, _config: BusinessConfiguration) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_business_configuration(&self, _config: BusinessConfiguration) -> Result<(), String> { Err("DB not configured".into()) }

    // System Settings
    async fn get_system_settings(&self) -> Result<Option<SystemSettings>, String> { Err("DB not configured".into()) }
    async fn save_system_settings(&self, _settings: SystemSettings, _user_id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Services
    async fn get_services(&self) -> Result<Vec<Service>, String> { Err("DB not configured".into()) }
    async fn add_service(&self, _service: Service) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_service(&self, _service: Service) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_service(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Clients
    async fn get_clients(&self) -> Result<Vec<Client>, String> { Err("DB not configured".into()) }
    async fn get_client_by_id(&self, _id: i32) -> Result<Option<Client>, String> { Err("DB not configured".into()) }
    async fn add_client(&self, _client: Client) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_client(&self, _client: Client) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_client(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Sales Orders
    async fn get_sales_orders(&self) -> Result<Vec<SalesOrder>, String> { Err("DB not configured".into()) }
    async fn get_sales_order(&self, _id: i32) -> Result<Option<SalesOrder>, String> { Err("DB not configured".into()) }
    async fn create_sales_order(&self, _order: SalesOrder) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_sales_order_status(&self, _id: i32, _status: String) -> Result<(), String> { Err("DB not configured".into()) }
    async fn ship_sales_order(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn create_sales_return(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Time Entries
    async fn get_time_entries(&self, _employee_id: Option<i32>, _client_id: Option<i32>, _project_id: Option<i32>) -> Result<Vec<TimeEntry>, String> { Err("DB not configured".into()) }
    async fn add_time_entry(&self, _time_entry: TimeEntry) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_time_entry(&self, _time_entry: TimeEntry) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_time_entry(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Service Contracts
    async fn get_service_contracts(&self, _client_id: Option<i32>) -> Result<Vec<ServiceContract>, String> { Err("DB not configured".into()) }

    async fn get_project_profitability(&self, _project_id: i32) -> Result<ProjectProfitability, String> { Err("DB not configured".into()) }

    async fn add_service_contract(&self, _contract: ServiceContract) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_service_contract(&self, _contract: ServiceContract) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_service_contract(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Quotes
    async fn get_quotes(&self, _client_id: Option<i32>) -> Result<Vec<Quote>, String> { Err("DB not configured".into()) }
    async fn add_quote(&self, _quote: Quote) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_quote(&self, _quote: Quote) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_quote(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn get_quote_items(&self, _quote_id: i32) -> Result<Vec<QuoteItem>, String> { Err("DB not configured".into()) }
    async fn add_quote_item(&self, _item: QuoteItem) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_quote_item(&self, _item: QuoteItem) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_quote_item(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // ERP - General Ledger
    async fn get_gl_accounts(&self) -> Result<Vec<GlAccount>, String> { Err("DB not configured".into()) }
    async fn add_gl_account(&self, _account: GlAccount) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn get_gl_entries(&self, _start_date: Option<String>, _end_date: Option<String>) -> Result<Vec<GlEntry>, String> { Err("DB not configured".into()) }
    async fn add_gl_entry(&self, _entry: GlEntry) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn get_invoice_aging(&self) -> Result<Vec<InvoiceAgingBucket>, String> { Err("DB not configured".into()) }

    // ERP - Purchase Orders
    async fn get_purchase_orders(&self) -> Result<Vec<PurchaseOrder>, String> { Err("DB not configured".into()) }
    async fn get_purchase_order(&self, _id: i32) -> Result<Option<PurchaseOrder>, String> { Err("DB not configured".into()) }
    async fn create_purchase_order(&self, _po: PurchaseOrder) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_purchase_order_status(&self, _id: i32, _status: String) -> Result<(), String> { Err("DB not configured".into()) }
    async fn receive_purchase_order(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn create_purchase_return(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Project Timeline
    async fn get_project_timeline(&self, _project_id: i32) -> Result<ProjectTimeline, String> { Err("DB not configured".into()) }
    async fn add_project_phase(&self, _phase: ProjectPhase) -> Result<i32, String> { Err("DB not configured".into()) }
    async fn update_project_phase(&self, _phase: ProjectPhase) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_project_phase(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn add_project_milestone(&self, _milestone: ProjectMilestone) -> Result<i32, String> { Err("DB not configured".into()) }
    async fn update_project_milestone(&self, _milestone: ProjectMilestone) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_project_milestone(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Leave Management
    async fn get_leave_requests(&self, _employee_id: Option<i32>) -> Result<Vec<LeaveRequest>, String> { Err("DB not configured".into()) }
    async fn submit_leave_request(&self, _req: LeaveRequest) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_leave_request_status(&self, _id: i32, _status: String, _notes: Option<String>, _approver_id: Option<i32>) -> Result<(), String> { Err("DB not configured".into()) }

    // Expense Management
    async fn get_expenses(&self, _employee_id: Option<i32>) -> Result<Vec<Expense>, String> { Err("DB not configured".into()) }
    async fn submit_expense(&self, _exp: Expense) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_expense_status(&self, _id: i32, _status: String, _approver_id: Option<i32>) -> Result<(), String> { Err("DB not configured".into()) }

    // License Management
    async fn get_license_info(&self) -> Result<LicenseInfo, String> { Ok(LicenseInfo { license_key: None, tier: "single".to_string(), activation_id: None, expires_at: None, activated_at: None }) }
    async fn update_license_info(&self, _license_info: LicenseInfo) -> Result<(), String> { Err("DB not configured".into()) }
    async fn get_user_count(&self) -> Result<i32, String> { Ok(0) }
    async fn get_employee_count(&self) -> Result<i32, String> { Ok(0) }
    async fn get_product_count(&self) -> Result<i32, String> { Ok(0) }
    async fn get_service_count(&self) -> Result<i32, String> { Ok(0) }
    async fn get_tool_count(&self) -> Result<i32, String> { Ok(0) }
    async fn get_client_count(&self) -> Result<i32, String> { Ok(0) }
    async fn get_project_count(&self) -> Result<i32, String> { Ok(0) }

    // Workflows
    async fn get_workflows(&self) -> Result<Vec<Workflow>, String> { Ok(Vec::new()) }
    async fn add_workflow(&self, _workflow: Workflow) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_workflow(&self, _workflow: Workflow) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_workflow(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn get_workflow_triggers(&self, _workflow_id: i32) -> Result<Vec<WorkflowTrigger>, String> { Ok(Vec::new()) }
    async fn add_workflow_trigger(&self, _trigger: WorkflowTrigger) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_workflow_trigger(&self, _trigger: WorkflowTrigger) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_workflow_trigger(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn get_workflow_actions(&self, _workflow_id: i32) -> Result<Vec<WorkflowAction>, String> { Ok(Vec::new()) }
    async fn add_workflow_action(&self, _action: WorkflowAction) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_workflow_action(&self, _action: WorkflowAction) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_workflow_action(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn log_workflow_execution(&self, _execution: WorkflowExecution) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn get_workflow_executions(&self, _workflow_id: Option<i32>) -> Result<Vec<WorkflowExecution>, String> { Ok(Vec::new()) }

    // Approval Chains
    async fn get_approval_chains(&self) -> Result<Vec<ApprovalChain>, String> { Ok(Vec::new()) }
    async fn add_approval_chain(&self, _chain: ApprovalChain) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_approval_chain(&self, _chain: ApprovalChain) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_approval_chain(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn get_approval_steps(&self, _chain_id: i32) -> Result<Vec<ApprovalStep>, String> { Ok(Vec::new()) }
    async fn add_approval_step(&self, _step: ApprovalStep) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_approval_step(&self, _step: ApprovalStep) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_approval_step(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn get_approval_requests(&self, _entity_type: Option<String>, _entity_id: Option<i32>, _status: Option<String>) -> Result<Vec<ApprovalRequest>, String> { Ok(Vec::new()) }
    async fn create_approval_request(&self, _request: ApprovalRequest) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_approval_request(&self, _request: ApprovalRequest) -> Result<(), String> { Err("DB not configured".into()) }
    async fn add_approval_action(&self, _action: ApprovalAction) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn get_pending_approvals(&self, _user_id: Option<i32>, _role: Option<String>) -> Result<Vec<ApprovalRequest>, String> { Ok(Vec::new()) }

    // Scheduled Tasks
    async fn get_scheduled_tasks(&self) -> Result<Vec<ScheduledTask>, String> { Ok(Vec::new()) }
    async fn add_scheduled_task(&self, _task: ScheduledTask) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_scheduled_task(&self, _task: ScheduledTask) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_scheduled_task(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn log_scheduled_task_execution(&self, _log: ScheduledTaskLog) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn get_scheduled_task_logs(&self, _task_id: i32) -> Result<Vec<ScheduledTaskLog>, String> { Ok(Vec::new()) }

    // Notification Templates & Notifications
    async fn get_notification_templates(&self) -> Result<Vec<NotificationTemplate>, String> { Err("DB not configured".into()) }
    async fn add_notification_template(&self, _template: NotificationTemplate) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_notification_template(&self, _template: NotificationTemplate) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_notification_template(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn get_notifications(&self, _user_id: Option<i32>, _is_read: Option<bool>) -> Result<Vec<Notification>, String> { Err("DB not configured".into()) }
    async fn add_notification(&self, _notification: Notification) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn mark_notification_read(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn get_notification_preferences(&self, _user_id: i32) -> Result<Option<NotificationPreference>, String> { Err("DB not configured".into()) }
    async fn save_notification_preferences(&self, _prefs: NotificationPreference) -> Result<i64, String> { Err("DB not configured".into()) }

    // Comments
    async fn get_comments(&self, _entity_type: String, _entity_id: i32) -> Result<Vec<Comment>, String> { Err("DB not configured".into()) }
    async fn add_comment(&self, _comment: Comment) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn update_comment(&self, _comment: Comment) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_comment(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Activity Feed
    async fn get_activity_feed(&self, _limit: Option<i32>) -> Result<Vec<ActivityFeedItem>, String> { Err("DB not configured".into()) }
    async fn add_activity_feed_item(&self, _item: ActivityFeedItem) -> Result<i64, String> { Err("DB not configured".into()) }

    // Internal Messages
    async fn get_messages(&self, _user_id: Option<i32>, _folder: Option<String>) -> Result<Vec<InternalMessage>, String> { Err("DB not configured".into()) }
    async fn send_message(&self, _message: InternalMessage) -> Result<i64, String> { Err("DB not configured".into()) }
    async fn mark_message_read(&self, _id: i32) -> Result<(), String> { Err("DB not configured".into()) }
    async fn delete_message(&self, _id: i32, _user_id: i32) -> Result<(), String> { Err("DB not configured".into()) }

    // Backup & Restore
    async fn export_all_data(&self) -> Result<String, String> { Err("DB not configured".into()) }
    async fn import_all_data(&self, _data: String) -> Result<(), String> { Err("DB not configured".into()) }
}
