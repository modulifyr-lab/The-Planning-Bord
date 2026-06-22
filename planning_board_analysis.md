# 🗂️ The Planning Bord — Full Application Analysis

> **Updated:** This document reflects the current state of the codebase as of the latest commit. Module counts, integration status, and roadmap items have been verified against the actual source.

## Overview

**The Planning Bord** is an enterprise-grade ERP desktop application built on **Blazor WebAssembly (C#)** + **Rust (Tauri v2)** + **PostgreSQL**. It currently has **37 pages**, **38 services**, **18 model files**, and **57 database tables** covering a wide range of business needs. The architecture is well-structured, with clear service-interface separation and role-based access control (RBAC).

---

## 🗂️ Current Module Inventory

| Module | Status | Tier |
|---|---|---|
| Dashboard | ✅ Customizable widgets (persisted) | Enterprise |
| Clients | ✅ CRM basics | All |
| CRM Pipeline | ✅ Visual Kanban sales funnel | Professional+ |
| Inventory | ✅ Products, BOM, velocity, batches | Product |
| Suppliers | ✅ Vendor DB | Product |
| Purchase Orders | ✅ Procurement flow with GL posting | Product |
| Sales Orders | ✅ Quote-to-order with shipment GL | Product |
| Quotes | ✅ Quote builder with one-click convert | Service |
| Services | ✅ Service catalog | Service |
| Contracts | ✅ Contract lifecycle | Service |
| Time Tracking | ✅ Clock in/out with late/early detection | Service |
| Resource Planning | ✅ Staff allocation | Service |
| Tools | ✅ Equipment tracking | All |
| Assets | ✅ Asset tracking with depreciation | All |
| Calendar | ✅ Shared schedule view | All |
| SLA Tracking | ✅ SLA monitoring & breach alerts | Professional+ |
| Employees | ✅ HR records + RBAC | Multi-user |
| Finance | ✅ GL, invoices, payments, aging | Professional+ |
| General Ledger | ✅ Double-entry with auto-posting | Professional+ |
| Projects | ✅ Gantt, phases, milestones | All |
| Project Profitability | ✅ Revenue vs cost (time tracking fed) | All |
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

### 1. Finance ↔ Other Modules: Partially Wired
- ✅ **Invoices** are now linked to `ClientId` (dropdown in UI) and the `invoices` table has a `client_id` foreign key. Invoice creation auto-posts Dr AR (1100) / Cr Revenue (4000) to the GL.
- ✅ **Sales Order shipment** auto-posts COGS (5000) + Inventory (1200) + AR (1100) + Revenue (4000) to the GL.
- ⚠️ **Purchase Order receive** has GL posting logic but uses **buggy column names** (`entry_date` instead of `transaction_date`, `reference` instead of `reference_type`/`reference_id`) — **Phase 1 fix in progress**.
- **Payments** have no link to invoices, sales orders, or purchase orders — they're standalone.
- **Project Profitability** pulls revenue and cost separately but doesn't link to actual GL accounts.

### 2. Time Tracking ↔ Projects / Payroll: Partially Connected
- ✅ Time tracking entries now feed into project cost calculations via `get_project_profitability`.
- No payroll calculation from time tracking + employee salary rates.
- Attendance is tracked separately from time tracking — **two separate systems for overlapping data**.

### 3. Inventory ↔ Finance: Shipment Auto-Costing Done
- ✅ Sales order **shipment** decrements inventory and posts COGS to the GL.
- ⚠️ Purchase order receipts increase inventory quantity but the GL posting has buggy column names (see #1).

### 4. Complaints ↔ Projects / Clients: Isolated
- Complaints are standalone — **no link to a specific Client, Project, or Contract**.
- Cannot escalate a complaint into a task or project.

### 5. Dashboard: Persistence Done, Intelligence Still Limited
- ✅ Dashboard widget visibility preferences are **persisted to `dashboard_configs` table** and survive page reloads.
- The hardcoded `▲ 12% vs last month` trend indicator on some widgets is still a **static placeholder**.
- Missing real-time data refresh.

### 6. Workflows: Limited Entity Coverage
- Workflow entity types (`task`, `project`, `quote`, `purchase_order`, `sales_order`, `employee`) are missing: **invoice**, **contract**, **complaint**, **attendance**.
- The "update_record" action only supports setting a `status` field — too limited.

### 7. Reports: Very Thin
- [Reports.razor](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Pages/Reports.razor) exists but is notably small (12KB). It likely shows mostly placeholder/summary data.
- No drill-down reports, no date range filtering, no export.

### 8. Quotes ↔ Sales Orders: Auto-Conversion Done
- ✅ Quotes can be converted to sales orders in one click via `ConvertQuoteToOrder` in [Quotes.razor](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Pages/Quotes.razor).

---

## 🚀 Enhancements for Existing Modules

### Finance Module
- ✅ **Link invoices to Client records** — `client_id` dropdown is wired in the UI and DB.
- ✅ **Auto-post GL entries for invoices** — Dr AR (1100) / Cr Revenue (4000) posted on invoice creation.
- ✅ **Auto-post GL entries for SO shipments** — COGS (5000) + Inventory (1200) + AR (1100) + Revenue (4000) posted on shipment.
- ✅ **Invoice aging** — categorized into 0-30, 30-60, 60-90, 90+ day buckets in Finance.razor.
- ⚠️ **Fix PO receive GL posting** — uses wrong column names (`entry_date` vs `transaction_date`, `reference` vs `reference_type`/`reference_id`). **Phase 1 in progress.**
- **Budget vs Actual tracking** per GL account.
- **Multi-currency support** (model has `Currency` field but UI doesn't use it fully).
- **Tax management** — configurable tax rates by region/type.

### Projects Module
- ✅ **Estimated vs Actual Hours** — project profitability now feeds from time tracking entries.
- **Project budget tracking** — set a budget on the project, track spend from time entries + expenses.
- **Client portal view** — read-only project status for clients.
- **Sub-tasks** — `ParentTaskId` exists in the model but there's no UI for it.
- **File attachments** on tasks and projects.

### Inventory Module
- **Batch/Lot tracking** — model has `inventory_batches`, UI should expose it better.
- **Inventory valuation methods** (FIFO, LIFO, Weighted Average).
- **Multi-warehouse/location** support.
- **Product bundles/kits** — auto-explode BOM when selling.

### HR Module
- ✅ **Leave management** — `leave_requests` table exists with status tracking; UI is in TimeTracking/HR. **Standalone page is Phase 1.**
- ✅ **Expense management** — `expenses` table exists with approval status. **Standalone page is Phase 1.**
- **Employee performance reviews** — KPI tracking.
- **Payroll processing** — calculate gross pay from attendance + salary rates.
- **Org chart visualization** — manager-subordinate relationships.

### Workflows Module
- Add entity types: `invoice`, `contract`, `complaint`, `attendance`.
- Add action types: `create_task`, `assign_employee`, `slack_message`, `update_inventory`.
- **Visual workflow builder** — drag-and-drop flow diagram instead of list-based triggers/actions.
- **Workflow run history** — log each execution with status and results.

### Dashboard Module
- ✅ **Persist widget layout** to database via `DashboardConfig` model.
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

### ✅ Implemented (formerly listed as future)
- **📋 CRM Pipeline** — `CrmPipeline.razor` with Kanban funnel, linked to Clients, Quotes, and Contracts.
- **📦 Asset Management** — `Assets.razor` with depreciation calculation and GL auto-posting.
- **🔔 SLA Tracking** — `SlaTracking.razor` with breach monitoring and contract linkage.
- **📅 Calendar / Schedule View** — `Calendar.razor` aggregating milestones, attendance, tasks, and contract renewals.

### Still Recommended

### 1. 💬 Client Portal (Self-Service)
Give clients read-only access to their projects, invoices, and quotes.
- View project status and tasks.
- Download/approve invoices.
- Accept/reject quotes digitally.
- Requires a separate authentication route.

### 2. 📊 Business Intelligence (Analytics)
A richer analytics page beyond the current Reports.
- Revenue breakdown by client, project, product, employee.
- Trend charts (monthly/quarterly/yearly).
- **Forecast** — project future revenue from existing contracts.
- Heat maps for employee utilization.

### 3. 🤖 AI Assistant (Business Insights)
Leverage an LLM API (e.g., OpenAI/Gemini) to provide:
- Natural language querying of business data ("What are my top 5 clients by revenue?").
- Automatic anomaly detection (unusual expense, sudden drop in sales).
- Smart reorder recommendations (enhance existing velocity reporting).
- Invoice drafting from project time logs.

---

## 🔗 Cross-Module Integration Improvements

| From | To | Status | Notes |
|---|---|---|---|
| Sales Order (shipped) | Finance GL | ✅ Done | Auto-posts COGS + Inventory + AR + Revenue |
| Invoice (created) | Finance GL | ✅ Done | Auto-posts Dr AR (1100) / Cr Revenue (4000) |
| Purchase Order (received) | Finance GL | ⚠️ Buggy | GL entry created but uses wrong column names — Phase 1 fix |
| Purchase Order (received) | Inventory | ✅ Done | Auto-increases stock quantity |
| Quote (accepted) | Sales Order | ✅ Done | One-click `ConvertQuoteToOrder` |
| Time Tracking entry | Project Profitability | ✅ Done | `get_project_profitability` includes labor cost |
| Invoice → Client | CRM | ✅ Done | `client_id` FK on invoices table |
| Dashboard widgets | DB | ✅ Done | Persisted via `DashboardConfig` model |
| Complaint (escalated) | Task/Project | ❌ Open | Create linked task automatically |
| Contract (near expiry) | Notification + Workflow | ❌ Open | Trigger renewal reminder |
| Invoice (overdue) | Notification | ❌ Open | Auto-remind client (via email/workflow) |
| Payroll run | Finance GL | ❌ Open | Post salary expense automatically |
| Expense (approved) | Finance GL + Project | ❌ Open | Post to ledger and project cost |

---

## 🏗️ Technical Improvements

1. **Shared `AppState` service** — a global state container (like Blazor StateContainer pattern) to broadcast cross-module changes (e.g., new invoice → Dashboard refresh).
2. **Search service enhancement** — the `SearchService` likely needs to search across entities. Implement a unified global search bar in the nav.
3. ✅ **Persist Dashboard widget settings** — the [DashboardConfig](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Models/EnterpriseModels.cs#41-58) model is now fully wired via `get_dashboard_configs` / `save_dashboard_config`.
4. **Component extraction** — large page files ([Projects.razor](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Pages/Projects.razor) at 109KB, [Inventory.razor](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Pages/Inventory.razor) at 52KB, [Settings.razor](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Pages/Settings.razor) at 74KB) should extract modals and tabs into Blazor components to improve maintainability.
5. **Optimistic UI updates** — instead of re-fetching all data after every mutation, update the local list in-memory first.
6. **Offline mode** — since it's a desktop app, add a SQLite fallback when PostgreSQL is unreachable.
7. **Real-time notifications** — use WebSocket or SSE (via the embedded Axum API) for live notifications instead of polling.

---

## 📋 Priority Roadmap Suggestion

### Phase 1 — Integration Fixes & Core Enhancements (In Progress)
- [✅] Link Finance invoices to actual Client records
- [✅] Quote → Sales Order one-click conversion
- [✅] Time tracking → Project profitability feed
- [✅] Persist Dashboard widget layout to DB
- [✅] Invoice aging UI (buckets in Finance.razor)
- [🔄] Fix PO receive GL posting (buggy column names: `entry_date` vs `transaction_date`, `reference` vs `reference_type`/`reference_id`)
- [🔄] Add standalone Expense Management page
- [🔄] Add standalone Leave Management page

### Phase 2 — Module Enhancements (Planned)
- [ ] Budget vs Actual tracking per GL account
- [ ] Reports with export (CSV/PDF) and date range filtering
- [ ] Visual workflow builder
- [ ] Client Portal (external access)

### Phase 3 — Advanced Analytics (Future)
- [ ] Business Intelligence dashboards
- [ ] AI Business Assistant
- [ ] Forecasting from existing contracts
- [ ] Mobile app improvements via embedded API
