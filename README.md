# The Planning Bord

The Planning Bord is a comprehensive, enterprise-grade ERP (Enterprise Resource Planning) desktop application designed for modern businesses. Built with a **Hybrid Desktop Architecture**, it combines the performance and security of **Rust (Tauri)** with the rich, interactive UI of **Blazor WebAssembly (C#)**.

## Key Features

### Inventory & Supply Chain
- **Advanced Inventory Control:** Real-time stock tracking with batch management
- **Bill of Materials (BOM):** Define complex product structures for manufacturing
- **Velocity Reporting:** Intelligent reorder recommendations
- **Purchase Orders:** Streamlined procurement process
- **Tools Management:** Track company equipment and assignments

### Human Resources
- **Employee Management:** Comprehensive staff records and RBAC
- **Time Tracking:** Clock-in/out with late/early detection
- **Attendance Records:** Detailed history of work hours

### Project Management & Services
- **Project Planning:** Timeline visualization and task management
- **Resource Planning:** Allocate staff and tools to projects
- **Project Profitability:** Real-time financial analysis
- **Service Management:** Track service offerings

### Finance & Sales
- **General Ledger:** Double-entry bookkeeping
- **Sales Orders:** Quote to delivery workflow
- **Invoicing:** Automated invoice generation
- **Financial Reporting:** Cash flow and profitability analysis

### CRM & Client Relations
- **Client Management:** Centralized customer database
- **Quotes & Contracts:** Generate quotes and manage contracts
- **CRM Pipeline:** Visual Kanban sales funnel tracking leads from prospect to closed
- **SLA Tracking:** Monitor response and resolution times against service agreements
- **Supplier Management:** Vendor database and purchase orders

### Calendar & Scheduling
- **Calendar View:** Shared schedule aggregating project milestones, attendance, tasks, and contract renewals

### Asset Management
- **Asset Tracking:** Monitor company equipment, vehicles, and IT assets with depreciation
- **Maintenance Schedules:** Link asset upkeep to scheduled tasks

### License System
Three tiers to match your business needs:
- **Single:** For solo users (1 user, 75 products, 5 clients)
- **Professional:** For growing teams (100 users, 250 products, email support)
- **Enterprise:** For large organizations (unlimited users, dashboard, audit logs)

## Tech Stack

| Component | Technology |
|:----------|:-----------|
| Frontend | Blazor WebAssembly (.NET 8) |
| Styling | Tailwind CSS |
| Backend | Rust (Tauri v2) |
| Database | PostgreSQL |
| Auth | JWT + Sessions |
| Desktop | Tauri v2 (Windows, macOS, Linux) |

## Prerequisites

- **Node.js** (v18+)
- **Rust** (Latest Stable)
- **.NET 8.0 SDK**
- **PostgreSQL** (v14+)
- **VS Code** or **Visual Studio 2022**

## Quick Start

### 1. Clone and Install
```bash
git clone <repository-url>
cd The-Planning-Bord
npm install
```

### 2. Run Development
```bash
npm run tauri dev
```

### 3. First Setup
1. Choose your role (CEO/Employee/Single User)
2. Configure database (Embedded/Local/Cloud)
3. Select business type (Products/Services/Both)
4. Create admin account
5. (Optional) Enter license key

### Test License Keys
- Use your own license server or the hosted service at `https://simplelicense.app`
- During setup, enter your license key or skip for single-user mode

### 4. Build Production
```bash
npm run tauri build
```

## Testing

### Rust Tests
```bash
cd src-tauri
cargo test
```

### Blazor Tests
```bash
cd src
dotnet test
```

## Documentation

- **Online Documentation**: [theplanningbord-doc-site.vercel.app](https://theplanningbord-doc-site.vercel.app)
- **User Guide**: `docs/USER_GUIDE.md`
- **Technical Stack**: `docs/TECHNICAL_STACK.md`
- **Installation**: `docs/INSTALL.md`

## Support

For support inquiries: **support@theplanningbord.com**

## License

This software is proprietary. See the [LICENSE](LICENSE) file for details.

---
© 2025 The Planning Bord. All Rights Reserved.

---

## Architecture and Diagrams

### System Architecture

```mermaid
flowchart LR
    User[User]
    Tauri[Tauri Shell\nRust + Tauri]
    Blazor[Blazor WebAssembly UI\nC#]
    Api[Embedded REST API\nAxum]
    DB[(PostgreSQL)]

    User -->|Desktop window| Tauri
    Tauri -->|WebView| Blazor
    Blazor -->|Tauri commands / HTTP| Tauri
    Tauri -->|Commands + HTTP| Api
    Api --> DB
```

### Project Layout

```mermaid
graph TD
    Root[The-Planning-Bord]
    Root --> src_tauri[src-tauri\nRust backend + shell]
    Root --> src[src\nBlazor WASM]
    Root --> docs[docs]
    Root --> seed[seed data]

    src_tauri --> tauriMain[main.rs]
    src_tauri --> tauriLib[lib.rs]
    src_tauri --> commands[commands/*]
    src_tauri --> db[db/*]
    src_tauri --> api_mod[api.rs]

    src --> Pages[Pages/*.razor]
    src --> Services[Services/*.cs]
    src --> Models[Models/*.cs]
    src --> Shared[Shared/*.razor]
```

- src-tauri: Rust Tauri application, security, DB setup, REST API and commands.
- src: Blazor WebAssembly frontend, pages and C# services.
- seed: CSV seed data for products, services, clients, employees.
- docs: Additional documentation (user guide, technical stack, installation).

### Frontend Architecture (Blazor)

```mermaid
graph LR
    UI[Blazor Pages\n*.razor]
    Services[Domain Services\n*.cs]
    Auth[CustomAuthenticationStateProvider]
    Interop[TauriInterop\nITauriInterop]

    UI --> Services
    UI --> Auth
    Services --> Interop
    Interop --> Backend[Tauri + API]
```

Frontend entry point: src/Program.cs

- Registers Blazor root components.
- Configures CustomAuthenticationStateProvider.
- Registers domain services such as InventoryService, FinanceService, TimeTrackingService, ProjectService, TaskService and more.
- Registers TauriInterop, notification and background job services.

Example feature pages:

- Dashboard.razor: executive overview and KPIs with persisted widget layout.
- Inventory.razor: products, tools, velocity reports, BOM, and batch tracking.
- CrmPipeline.razor: visual Kanban sales funnel.
- Assets.razor: equipment tracking with depreciation schedules.
- Calendar.razor: shared schedule aggregating milestones, attendance, and tasks.
- SlaTracking.razor: service level agreement monitoring and breach alerts.
- Projects.razor and ProjectProfitability.razor: project management, Gantt charts, and profitability analysis.
- TimeTracking.razor: time and attendance with late/early detection.
- Finance.razor, GeneralLedger.razor, SalesOrders.razor: finance and sales workflows with GL auto-posting.
- Quotes.razor: quote builder with one-click convert to sales order.
- PurchaseOrders.razor: procurement flow with inventory auto-update on receipt.

### Backend Architecture (Tauri + Rust)

```mermaid
graph TD
    Main[main.rs] --> Lib[lib.rs]
    Lib --> Db[db module]
    Lib --> Models[models module]
    Lib --> Setup[setup module]
    Lib --> Security[security module]
    Lib --> Api[api module\nAxum router]
    Lib --> Commands[commands module]

    Commands --> AuthCmd[auth.rs]
    Commands --> HrCmd[hr.rs]
    Commands --> InvCmd[inventory.rs]
    Commands --> ProjCmd[projects.rs]
    Commands --> FinanceCmd[finance.rs]
    Commands --> TasksCmd[tasks.rs]
    Commands --> ServicesCmd[services.rs]
    Commands --> ReportsCmd[reports.rs]
    Commands --> AssetCmd[asset.rs]
    Commands --> ClientCmd[clients.rs]
    Commands --> CollaborationCmd[collaboration.rs]
    Commands --> AutomationCmd[automation.rs]
    Commands --> SystemCmd[system.rs]
```

Highlights:

- run in lib.rs bootstraps Tauri, initializes security and DB, and registers app state.
- DbConfig and PostgresDatabase decide between embedded Postgres (managed by the app) and external Postgres via DATABASE_URL.
- api.rs builds an Axum router used for the embedded REST API, which can be enabled via the start_api_server Tauri command.
- commands/* contains Tauri commands grouped by domain (auth, HR, inventory, projects, services, clients, assets, collaboration, automation, system, tasks, finance, reports and more).

### Data Flow Example: Inventory

```mermaid
sequenceDiagram
    participant User
    participant UI as Blazor Inventory.razor
    participant Svc as InventoryService (C#)
    participant Interop as TauriInterop
    participant Cmd as inventory.rs
    participant DB as PostgreSQL

    User->>UI: Open Inventory page
    UI->>Svc: LoadProductsAsync()
    Svc->>Interop: Invoke inventory_get_products
    Interop->>Cmd: Tauri command
    Cmd->>DB: SELECT products
    DB-->>Cmd: Rows
    Cmd-->>Interop: Product list
    Interop-->>Svc: Product DTOs
    Svc-->>UI: Bind products
    UI-->>User: Render table and charts
```

Similar flows exist for:

- Projects and project profitability.
- Time tracking and attendance.
- Finance, sales and purchasing.

### Embedded REST API and Mobile

```mermaid
flowchart LR
    Desktop[Planning Bord Desktop]
    ApiServer[Embedded API Server\nAxum]
    Mobile[Planning Bord Mobile\nMAUI]

    Desktop --> start_api_server
    start_api_server --> ApiServer
    Mobile -->|HTTPS JSON| ApiServer
    ApiServer --> DB[(PostgreSQL)]
```

- start_api_server in Rust spins up an Axum server on the configured port (default 5000).
- The API exposes endpoints for auth, inventory, HR and time tracking, tasks, projects, services, clients and more.
