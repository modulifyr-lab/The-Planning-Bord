# Technical Stack & Architecture

## 1. System Architecture

The Planning Bord follows a **Hybrid Desktop Architecture**, leveraging WebAssembly for the UI and Rust for system-level operations, creating a high-performance, offline-first ERP solution.

```
┌─────────────────────────────────────────────────────────────┐
│                    Frontend (Blazor WASM)                   │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐ │
│  │  Pages   │  │  Shared  │  │ Services │  │  Models  │ │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘ │
└─────────────────────────────────────────────────────────────┘
                           │ Tauri Commands (IPC)
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                    Backend (Rust/Tauri)                     │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐ │
│  │   lib    │  │  models  │  │    db    │  │  setup   │ │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘ │
└─────────────────────────────────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                 Database (PostgreSQL)                        │
│  Tables: users, employees, products, clients, projects,    │
│          invoices, tools, services, contracts, etc.        │
└─────────────────────────────────────────────────────────────┘
```

### Technology Stack

| Layer | Technology | Version |
|-------|------------|---------|
| Frontend UI | Blazor WebAssembly | .NET 8 |
| Styling | TailwindCSS | 3.x |
| Backend | Rust | 1.70+ |
| Desktop Framework | Tauri | 2.x |
| Database | PostgreSQL | 14+ |
| Authentication | JWT + Sessions | - |

### Components

#### Frontend (UI)
- **Blazor WebAssembly (.NET 8)** - Handles all user interaction, state management, and view rendering
- **Tailwind CSS** - Utility-first styling with dark/light mode support
- **State Management** - In-memory state via Scoped Services

#### Backend (Core)
- **Rust (Tauri v2)** - Handles data persistence, file system access, and computations
- **Database** - PostgreSQL via `tokio-postgres` and `sqlx` crate
- **Concurrency** - Asynchronous runtime via `tokio`
- **Commands** - Exposed via `#[tauri::command]` macros

---

## 2. Project Structure

```
The-Planning-Bord/
├── src/                              # Blazor Frontend
│   ├── Pages/                        # Route pages
│   │   ├── Index.razor              # Dashboard (Enterprise)
│   │   ├── Inventory.razor          # Products & Tools
│   │   ├── Employees.razor          # HR Management
│   │   ├── Clients.razor            # Client CRM
│   │   ├── Projects.razor           # Project Management
│   │   ├── Services.razor           # Service Offerings
│   │   ├── Contracts.razor          # Service Contracts
│   │   ├── Quotes.razor             # Quotes
│   │   ├── SalesOrders.razor        # Sales Orders
│   │   ├── PurchaseOrders.razor     # Purchase Orders
│   │   ├── Suppliers.razor           # Supplier Management
│   │   ├── Tools.razor               # Tool Management
│   │   ├── TimeTracking.razor        # Time & Attendance
│   │   ├── ResourcePlanning.razor    # Resource Allocation
│   │   ├── Invoices.razor           # Invoicing
│   │   ├── Accounts.razor           # Chart of Accounts
│   │   ├── Setup.razor              # Initial Setup Wizard
│   │   └── Settings.razor           # System Settings
│   ├── Shared/
│   │   ├── NavMenu.razor            # Navigation sidebar
│   │   ├── MainLayout.razor         # Main layout wrapper
│   │   ├── EmptyLayout.razor        # Layout without nav (setup)
│   │   └── *.razor                  # Reusable components
│   ├── Services/
│   │   ├── SystemService.cs         # System & license operations
│   │   ├── UserService.cs           # Authentication
│   │   ├── InventoryService.cs      # Product/Tool operations
│   │   ├── HrService.cs             # Employee operations
│   │   ├── ClientService.cs         # Client operations
│   │   ├── ProjectService.cs        # Project operations
│   │   ├── BusinessConfigurationService.cs # Services, contracts
│   │   └── ...
│   ├── Models/
│   │   ├── UserModels.cs            # User & auth models
│   │   ├── LicenseModels.cs         # License models
│   │   ├── InventoryModels.cs      # Product & tool models
│   │   ├── HrModels.cs             # Employee models
│   │   ├── SalesModels.cs          # Sales & quote models
│   │   ├── FinanceModels.cs        # GL & invoice models
│   │   └── ...
│   └── wwwroot/                     # Static assets
│
├── src-tauri/                       # Rust Backend
│   ├── src/
│   │   ├── lib.rs                  # Main Tauri commands (~2200 lines)
│   │   ├── main.rs                 # Application entry point
│   │   ├── models.rs               # Rust data structures
│   │   ├── email.rs                # Email functionality
│   │   ├── db/
│   │   │   ├── mod.rs             # Database trait definition
│   │   │   ├── postgres.rs        # PostgreSQL implementation (~4500 lines)
│   │   │   ├── noop.rs            # No-op implementation
│   │   │   └── postgres_init.rs   # DB initialization & migrations
│   │   └── setup/
│   ├── Cargo.toml
│   └── tauri.conf.json
│
├── seed/                            # Demo data CSV files
├── docs/                            # Documentation
└── PROGRAMMING_DOCUMENTATION.ipynb  # Developer documentation
```

---

## 3. Frontend Services (C#)

All services are registered in `Program.cs` as `Scoped` services.

| Service | Responsibility |
|:--------|:----------------|
| **SystemService** | Setup, License management, Feature toggles, Audit logs |
| **UserService** | Authentication, Login, Session management |
| **InventoryService** | Product management, Stock levels, BOM, Velocity Reports |
| **HrService** | Employee records, Attendance, Roles |
| **TimeTrackingService** | Clock-in/out logic, Time entries |
| **ProjectService** | Project lifecycle, Tasks, Timeline, Profitability |
| **ResourcePlanningService** | Allocation of employees and tools to projects |
| **FinanceService** | General Ledger, Accounts, Journal Entries |
| **SalesService** | Sales Orders, Invoices, Quotes |
| **PurchaseOrderService** | Procurement, Supplier orders |
| **ClientService** | CRM, Client database |
| **BusinessConfigurationService** | Services, Contracts |
| **IntegrationService** | External integrations (Microsoft, Slack) |
| **NotificationService** | Toast notifications and alerts |

---

## 4. Backend Commands (Rust)

All API endpoints are defined as Tauri commands in `lib.rs`. Key categories:

| Category | Commands (Examples) |
|:---------|:-------------------|
| **Auth** | `login`, `logout`, `register_user`, `generate_invite_token`, `check_invite_token` |
| **Setup** | `get_setup_status`, `complete_setup`, `save_db_config` |
| **License** | `activate_simple_license`, `validate_simple_license`, `check_license_tier`, `get_license_info`, `get_license_limits`, `check_user_limit`, `check_inventory_limit`, etc. |
| **Inventory** | `get_products`, `add_product`, `update_product`, `delete_product`, `get_velocity_report`, `get_product_bom`, `save_bom` |
| **Supply Chain** | `get_suppliers`, `add_supplier`, `get_supplier_orders`, `create_purchase_order`, `receive_purchase_order` |
| **HR** | `get_employees`, `add_employee`, `clock_in`, `clock_out`, `get_attendances` |
| **Projects** | `get_projects`, `add_project`, `get_project_tasks`, `assign_project_employee`, `get_project_profitability`, `get_project_timeline` |
| **Services** | `get_services`, `add_service`, `get_service_contracts`, `add_service_contract` |
| **Clients** | `get_clients`, `add_client`, `update_client` |
| **Sales** | `get_sales_orders`, `create_sales_order`, `ship_sales_order`, `get_quotes`, `add_quote` |
| **Finance** | `get_gl_accounts`, `add_gl_account`, `get_invoices`, `create_invoice`, `get_gl_entries`, `add_gl_entry` |
| **System** | `get_audit_logs`, `export_audit_logs`, `seed_demo_data`, `reset_database` |

---

## 5. Data Models

### Core Entities

| Entity | Description | Key Fields |
|:-------|:------------|:-----------|
| **User** | System user accounts | username, email, role, hashed_password |
| **Employee** | HR employee records | employee_id, name, role, position, status |
| **Product** | Inventory items | sku, name, price, quantity, category |
| **Tool** | Company equipment | name, type, status, assigned_to |
| **Client** | Customer records | company_name, contact, email, phone |
| **Project** | Project management | name, status, budget, client_id |
| **Service** | Service offerings | name, price, description |
| **Contract** | Service agreements | client_id, service_id, start_date, end_date |
| **Invoice** | Billing documents | customer, amount, status, due_date |
| **Account** | GL accounts | code, name, type, balance |
| **Supplier** | Vendor records | name, contact, email |

### License Models

```rust
// License tier information
pub struct LicenseInfo {
    pub license_key: Option<String>,
    pub tier: String,           // "single", "professional", "enterprise"
    pub activation_id: Option<String>,
    pub expires_at: Option<String>,
    pub activated_at: Option<String>,
}

// Limits based on tier
pub struct LicenseLimits {
    pub max_users: i32,
    pub max_employees: i32,
    pub max_items: i32,
    pub max_services: i32,
    pub max_tools: i32,
    pub max_clients: i32,
    pub max_projects: i32,
    pub has_dashboard: bool,
    pub has_audit_logs: bool,
    pub has_export: bool,
    pub has_smtp: bool,
    pub has_finance: bool,
    pub has_tools: bool,
    pub has_employees: bool,
    pub support_included: bool,
}
```

---

## 6. Database Schema

### Key Tables

| Table | Purpose |
|:------|:--------|
| **users** | Authentication and access control |
| **employees** | HR employee records |
| **products** | Inventory items |
| **tools** | Equipment tracking |
| **clients** | Customer database |
| **projects** | Project management |
| **project_tasks** | Tasks within projects |
| **services** | Service offerings |
| **contracts** | Service agreements |
| **quotes** | Sales quotes |
| **sales_orders** | Customer orders |
| **purchase_orders** | Supplier orders |
| **invoices** | Billing |
| **accounts** | Chart of accounts |
| **gl_entries** | General ledger entries |
| **suppliers** | Vendor management |
| **setup_config** | System configuration and license info |
| **audit_logs** | Action tracking |

### Database Initialization

All tables are created in `src-tauri/src/db/postgres_init.rs`. The application automatically:
1. Creates all required tables on first run
2. Runs migrations for existing databases
3. Seeds default data (GL accounts, roles, etc.)

---

## 7. Authentication System

### Flow
1. User enters username/password
2. Backend validates credentials against `users` table
3. Creates JWT token and session record
4. Token stored in frontend localStorage
5. All subsequent requests include token in header

### Authorization
- **Roles**: CEO, Manager, Employee, Finance, Inventory, Technical
- **Permissions**: Checked per-command using `check_auth()` middleware
- **License**: Tier-based feature access

---

## 8. License System Implementation

### Backend (Rust)
- License info stored in `setup_config` table
- `LicenseLimits` struct defines tier capabilities
- Limit check commands for each entity type

### Frontend (C#)
- License info loaded on app startup
- NavMenu hides unavailable features
- Each "Add" operation checks limits before saving

### Test Keys
- **0002** → Professional tier
- **0004** → Enterprise tier

---

## 9. Build & Deployment

### Development
```powershell
npm install
npm run tauri dev
```

### Production Build
```powershell
npm run tauri build
```
- Frontend: Blazor published to `dist/`
- Backend: Rust compiled and bundled with Tauri
- Output: `src-tauri/target/release/bundle/`

### Version Control
- **Git:** Source code management
- **Ignored:** `bin/`, `obj/`, `dist/`, `target/`, `node_modules/`

---

## 10. Maintenance Guidelines

### Adding Features
1. Add model to `models.rs`
2. Add database method to `db/mod.rs`
3. Implement in `db/postgres.rs`
4. Add table creation in `db/postgres_init.rs`
5. Add Tauri command in `lib.rs`
6. Register in invoke_handler
7. Add C# service and models
8. Create Blazor page

### Database Migrations
- Use `ALTER TABLE ADD COLUMN IF NOT EXISTS` for safety
- Check column existence before renaming
- Migrations run automatically on startup

### Dependencies
- **.NET:** `dotnet add package <PackageName>`
- **Rust:** `cargo update`
- **NPM:** `npm update`
