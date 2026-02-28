# 🗂️ The Planning Bord — Full Application Analysis

## Overview

**The Planning Bord** is an enterprise-grade ERP desktop application built on **Blazor WebAssembly (C#)** + **Rust (Tauri v2)** + **PostgreSQL**. It currently has **33 pages**, **34 services**, and **14 model files** covering a wide range of business needs. The architecture is well-structured, with clear service-interface separation and role-based access control (RBAC).

---

## 🗂️ Current Module Inventory

| Module | Status | Tier |
|---|---|---|
| Dashboard | ✅ Customizable widgets | Enterprise |
| Clients | ✅ CRM basics | All |
| Inventory | ✅ Products, BOM, velocity | Product |
| Suppliers | ✅ Vendor DB | Product |
| Purchase Orders | ✅ Procurement flow | Product |
| Sales Orders | ✅ Quote-to-order | Product |
| Services | ✅ Service catalog | Service |
| Contracts | ✅ Contract lifecycle | Service |
| Quotes | ✅ Quote builder | Service |
| Time Tracking | ✅ Clock in/out | Service |
| Resource Planning | ✅ Staff allocation | Service |
| Tools | ✅ Equipment tracking | All |
| Employees | ✅ HR records + RBAC | Multi-user |
| Finance | ✅ GL, invoices, payments | Professional+ |
| General Ledger | ✅ Double-entry | Professional+ |
| Projects | ✅ Gantt, phases, milestones | All |
| Project Profitability | ✅ Revenue vs cost | All |
| Tasks | ✅ Personal tasks | All |
| Attendance | ✅ Work hour records | Multi-user |
| Reports | ✅ Basic reporting | Multi-user |
| Workflows | ✅ Automation engine | Professional+ |
| Approvals | ✅ Approval chains | Professional+ |
| Scheduled Tasks | ✅ Cron-based automation | Professional+ |
| Complaints | ✅ Issue tracking | Multi-user |
| Activity Feed | ✅ Collaboration feed | Multi-user |
| Messages | ✅ Internal messaging | Multi-user |
| Notifications | ✅ Alert system | All |
| Integrations | ✅ Slack, MS Graph, SMTP | Professional+ |
| Settings | ✅ System configuration | CEO/Technical |

---

## 🔍 Key Strengths

1. **Architecture is clean** — Service interfaces (`IXxxService`) are consistently used, making the code testable and swappable.
2. **License-gated features** — The tiered license system (`HasDashboard`, `HasFinance`, etc.) allows monetization and feature control elegantly.
3. **Business type awareness** — Product-only, service-only, and "both" modes gate the entire nav and dashboard.
4. **Gantt chart with drag-and-drop** in [Projects.razor](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Pages/Projects.razor) is a sophisticated UI component.
5. **Workflow automation engine** already has trigger types (event/schedule/manual) and action types (email/notification/webhook/update_record).
6. **Tauri embedded REST API** enables mobile companion app connectivity.

---

## ⚠️ Integration Gaps & Issues Found

### 1. Finance ↔ Other Modules: Weak Coupling
- **Invoices** in [Finance.razor](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Pages/Finance.razor) use free-text `CustomerName` (string) instead of a linked `ClientId`. This means **invoices are not tied to actual client records**.
- **Payments** have no link to invoices, sales orders, or purchase orders — they're standalone.
- **Sales Orders** and **Quotes** create revenue but don't auto-post to the **General Ledger**.
- **Purchase Orders** don't auto-trigger expense entries in the GL.
- **Project Profitability** pulls revenue and cost separately but doesn't link to actual GL accounts.

### 2. Time Tracking ↔ Projects / Payroll: Disconnected
- Time tracking entries exist but **don't feed back into project cost calculations** in [ProjectProfitability](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Models/EnterpriseModels.cs#131-160).
- No payroll calculation from time tracking + employee salary rates.
- Attendance is tracked separately from time tracking — **two separate systems for overlapping data**.

### 3. Inventory ↔ Finance: No Automatic Costing
- Creating a sales order depletes inventory conceptually, but **no COGS (Cost of Goods Sold) journal entry is posted**.
- Purchase order receipts don't increase inventory asset value in the GL.

### 4. Complaints ↔ Projects / Clients: Isolated
- Complaints are standalone — **no link to a specific Client, Project, or Contract**.
- Cannot escalate a complaint into a task or project.

### 5. Dashboard: Limited Intelligence
- The hardcoded `▲ 12% vs last month` trend indicator on the Inventory Turnover widget is a **static placeholder**.
- Dashboard widget visibility preferences are **not persisted** (reset on page reload).
- Missing real-time data refresh.

### 6. Workflows: Limited Entity Coverage
- Workflow entity types (`task`, `project`, `quote`, `purchase_order`, `sales_order`, `employee`) are missing: **invoice**, **contract**, **complaint**, **attendance**.
- The "update_record" action only supports setting a `status` field — too limited.

### 7. Reports: Very Thin
- [Reports.razor](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Pages/Reports.razor) exists but is notably small (12KB). It likely shows mostly placeholder/summary data.
- No drill-down reports, no date range filtering, no export.

### 8. Quotes ↔ Sales Orders: No Auto-Conversion
- Quotes are built but **converting a quote to a sales order is manual** — no one-click "Accept Quote → Create Order" flow.

---

## 🚀 Enhancements for Existing Modules

### Finance Module
- **Link invoices to Client records** — replace `CustomerName` free-text with a `ClientId` dropdown.
- **Auto-post GL entries** when payments, invoices, sales orders, and purchase orders are created/updated.
- **Invoice aging** — categorize unpaid invoices into 0-30, 30-60, 60-90, 90+ day buckets.
- **Budget vs Actual tracking** per GL account.
- **Multi-currency support** (model has `Currency` field but UI doesn't use it fully).
- **Tax management** — configurable tax rates by region/type.

### Projects Module
- **Estimated vs Actual Hours** on project tasks (hooking into time tracking).
- **Project budget tracking** — set a budget on the project, track spend from time entries + expenses.
- **Client portal view** — read-only project status for clients.
- **Sub-tasks** — `ParentTaskId` exists in the model but there's no UI for it.
- **File attachments** on tasks and projects.

### Inventory Module
- **Batch/Lot tracking** — model likely has this, UI should expose it better.
- **Inventory valuation methods** (FIFO, LIFO, Weighted Average).
- **Multi-warehouse/location** support.
- **Product bundles/kits** — auto-explode BOM when selling.

### HR Module
- **Leave management** — vacation, sick leave requests and approvals.
- **Employee performance reviews** — KPI tracking.
- **Payroll processing** — calculate gross pay from attendance + salary rates.
- **Org chart visualization** — manager-subordinate relationships.

### Workflows Module
- Add entity types: `invoice`, `contract`, `complaint`, `attendance`.
- Add action types: `create_task`, `assign_employee`, `slack_message`, `update_inventory`.
- **Visual workflow builder** — drag-and-drop flow diagram instead of list-based triggers/actions.
- **Workflow run history** — log each execution with status and results.

### Dashboard Module
- **Persist widget layout** to database (use the existing [DashboardConfig](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Models/EnterpriseModels.cs#41-58) model in [EnterpriseModels.cs](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Models/EnterpriseModels.cs)).
- **Real dynamic trend calculations** — compare current period to prior period.
- **Drill-down** on any widget card (click a number → navigate to filtered list).
- **Role-specific default dashboards** — CEO sees revenue/employees, Manager sees projects/tasks.

### Reports Module
- **Date range filtering** on all reports.
- **Export to CSV/PDF/Excel** (`PdfService` exists but seems stub-level).
- **Scheduled reports** — email a report PDF on a cron schedule using the existing email infrastructure.
- **Custom report builder** — let users pick fields, filters, and groupings.

---

## 🆕 Recommended New Modules

### 1. 📋 CRM Pipeline (Sales Pipeline)
A visual Kanban-style sales funnel to track leads from prospect → qualified → negotiation → won/lost.
- Stages: Lead, Qualified, Proposal, Negotiation, Won, Lost.
- Link to existing Clients, Quotes, and Contracts.
- **Win rate** and **average deal size** metrics for the Dashboard.

### 2. 📦 Asset Management
Track company physical assets beyond just "tools" — equipment, vehicles, IT assets.
- **Depreciation calculation** — post depreciation expense to GL automatically.
- **Maintenance schedules** — integrated with Scheduled Tasks.
- **Asset history** — who used it, when, and for how long.

### 3. 🔔 SLA / Service Level Agreement Tracking
For service businesses, track response/resolution times for client issues.
- Define SLAs per service tier or contract.
- Auto-escalate overdue complaints using the Workflows engine.
- **SLA breach dashboard** widget.

### 4. 💬 Client Portal (Self-Service)
Give clients read-only access to their projects, invoices, and quotes.
- View project status and tasks.
- Download/approve invoices.
- Accept/reject quotes digitally.
- Requires a separate authentication route.

### 5. 📊 Business Intelligence (Analytics)
A richer analytics page beyond the current Reports.
- Revenue breakdown by client, project, product, employee.
- Trend charts (monthly/quarterly/yearly).
- **Forecast** — project future revenue from existing contracts.
- Heat maps for employee utilization.

### 6. 🧾 Expense Management
For employees to submit expenses for approval and reimbursement.
- Submit expense with receipt photo.
- Approval workflow (use existing Approvals module).
- Auto-post approved expenses to GL.
- Link expenses to Projects for cost tracking.

### 7. 📅 Calendar / Schedule View
A shared calendar aggregating:
- Project milestones and deadlines.
- Employee attendance/leave.
- Scheduled tasks (cron events).
- Contract renewal dates.
- Quote expiry dates.

### 8. 🤖 AI Assistant (Business Insights)
Leverage an LLM API (e.g., OpenAI/Gemini) to provide:
- Natural language querying of business data ("What are my top 5 clients by revenue?").
- Automatic anomaly detection (unusual expense, sudden drop in sales).
- Smart reorder recommendations (enhance existing velocity reporting).
- Invoice drafting from project time logs.

---

## 🔗 Cross-Module Integration Improvements

| From | To | Integration Needed |
|---|---|---|
| Sales Order (confirmed) | Finance GL | Auto-post revenue journal entry |
| Purchase Order (received) | Finance GL | Auto-post inventory/expense entry |
| Purchase Order (received) | Inventory | Auto-increase stock quantity |
| Quote (accepted) | Sales Order | One-click conversion |
| Time Tracking entry | Project Profitability | Add actual labor cost to project |
| Complaint (escalated) | Task/Project | Create linked task automatically |
| Contract (near expiry) | Notification + Workflow | Trigger renewal reminder |
| Invoice (overdue) | Notification | Auto-remind client (via email/workflow) |
| Payroll run | Finance GL | Post salary expense automatically |
| Expense (approved) | Finance GL + Project | Post to ledger and project cost |

---

## 🏗️ Technical Improvements

1. **Shared `AppState` service** — a global state container (like Blazor StateContainer pattern) to broadcast cross-module changes (e.g., new invoice → Dashboard refresh).
2. **Search service enhancement** — the `SearchService` likely needs to search across entities. Implement a unified global search bar in the nav.
3. **Persist Dashboard widget settings** — the [DashboardConfig](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Models/EnterpriseModels.cs#41-58) model in [EnterpriseModels.cs](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Models/EnterpriseModels.cs) already exists but is not wired up.
4. **Component extraction** — large page files ([Projects.razor](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Pages/Projects.razor) at 109KB, [Inventory.razor](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Pages/Inventory.razor) at 52KB, [Settings.razor](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Pages/Settings.razor) at 74KB) should extract modals and tabs into Blazor components to improve maintainability.
5. **Optimistic UI updates** — instead of re-fetching all data after every mutation, update the local list in-memory first.
6. **Offline mode** — since it's a desktop app, add a SQLite fallback when PostgreSQL is unreachable.
7. **Real-time notifications** — use WebSocket or SSE (via the embedded Axum API) for live notifications instead of polling.

---

## 📋 Priority Roadmap Suggestion

### Phase 1 — Integration Fixes (High ROI, Low Effort)
- [✔️] Link Finance invoices to actual Client records
- [✔️] Quote → Sales Order one-click conversion
- [✔️] Time tracking → Project profitability feed
- [✔️] Persist Dashboard widget layout to DB

### Phase 2 — Module Enhancements (Medium Effort)
- [✔️] Leave Management (HR)
- [✔️] Expense Management with approval flow
- [✔️] Invoice aging + automated reminders
- [✔️] Reports with export (CSV/PDF)

### Phase 3 — New Modules (High Value)
- [✔️] CRM Pipeline / Sales Funnel
- [✔️] Calendar / Schedule view
- [✔️] Asset Management with depreciation
- [✔️] SLA Tracking for service contracts

### Phase 4 — Advanced (Future)
- [ ] Client Portal (external access)
- [ ] AI Business Assistant
- [ ] Business Intelligence dashboards
- [ ] Mobile app improvements via embedded API
