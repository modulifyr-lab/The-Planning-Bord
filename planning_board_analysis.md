# The Planning Bord — Desktop Architecture & Module Analysis

> **Updated:** This document reflects the current **strictly desktop** TypeScript codebase (`Electron + React 19 + Vite + embedded Express 5 loopback`), UI architecture (`Sleek Obsidian Glass` & `Crisp Daylight`), specialized ERP views, RBAC safeguards, and automated Windows `.exe` release pipeline.

## Overview

**The Planning Bord** is a **strictly desktop** ERP application packaged for Windows, macOS, and Linux via **Electron Builder**:
- **Desktop Shell (`electron/`):** Launches a native `BrowserWindow`, selects an available loopback port on `127.0.0.1`, starts the bundled Express service (`dist-server/server.cjs`), exposes a context-isolated `desktopUpdater` IPC bridge (`electron/preload.cjs`), and handles in-app updates via `electron-updater`.
- **Desktop UI (`client/`):** 11 modular page suites covering 30+ ERP views, built on shared floorplan engines (`ErpListReport`, `ErpObjectPage`, `ErpDrawer`), specialized interactive ERP views (`ErpTreeTable`, `ErpKanbanBoard`, `ErpTimelineGrid`, `ErpLineItemGrid`), `DocumentPrintModal`, `QuickScanModal`, and `CommandPalette`.
- **Embedded Local Service (`server.ts`, `server/store.ts`, `server/types.ts`):** Local Express 5 loopback server providing domain REST APIs, business-rule validation (balanced journal entries, immutable posted state locks, stock adjustments, document conversions), and Server-Sent Events (`/api/activity/stream`).

---

## Module Inventory

| Module | Route | Specialized View / Floorplan | Key Capabilities |
| :--- | :--- | :--- | :--- |
| **Dashboard** | `/` | Operational Workspace | Customizable KPI tiles, Recharts revenue/expense chart, attention queue, live SSE activity |
| **Inventory** | `/inventory` | `ErpListReport` + `ErpTreeTable` + `ErpDrawer` | SKU list, BOM tree with rolled-up costs, Quick Scan stock adjust, Undo delete, CSV/PDF export, RBAC margins |
| **Suppliers** | `/suppliers` | `ErpListReport` + `ErpDrawer` | Vendor directory, composite reliability score, monthly on-time vs. quality charts |
| **Purchase Orders** | `/purchase-orders` | `ErpObjectPage` + `ErpLineItemGrid` | Multi-line POs, Receive flow (auto stock + GL), `Received` lock + `Reopen`, A4 PDF print |
| **Sales Orders** | `/sales-orders` | `ErpObjectPage` + `ErpLineItemGrid` | Linked Quote & Invoice smart chips, shipment & `Create Invoice` flow, `Invoiced` lock + `Reopen`, A4 PDF |
| **Quotes** | `/quotes` | `ErpObjectPage` + `ErpLineItemGrid` | Multi-line quoting, one-click `Convert to Sales Order`, `Converted`/`Accepted` lock + `Reopen`, A4 PDF |
| **Finance & Invoices** | `/finance` | `ErpListReport` + `ErpObjectPage` + `ErpLineItemGrid` | Invoices, aging metrics, Payments, Expenses, `Paid` lock + `Reopen` + `Issue Credit Note`, A4 PDF, CSV/PDF export |
| **General Ledger** | `/finance/general-ledger` | `ErpTreeTable` + `ErpJournalLineGrid` | Expandable Chart of Accounts tree, balanced multi-line journal posting, audited `Reverse` entry creation |
| **Clients** | `/clients` | `ErpListReport` + `ErpDrawer` | Customer database, ACV & contact details, `ConfirmDialog` + Undo delete |
| **CRM Pipeline** | `/crm-pipeline` | `ErpKanbanBoard` | Drag-and-drop deal stages (`Lead → Won / Lost`), stage totals & probability tracking |
| **Projects** | `/projects` | Cards + Interactive Gantt | Phases, milestones, task dependencies, critical path markers, `ConfirmDialog` + Undo |
| **Project Profitability** | `/project-profitability` | `PermissionGate` (`viewMargins`) | Budget vs. actual labor/expense margins gated by RBAC |
| **Tasks** | `/tasks` | `ErpListReport` | Priority & status tracking, `ConfirmDialog` + Undo delete |
| **Services & Contracts** | `/services`, `/contracts` | `ErpListReport` | Hourly/flat catalog, SLA benchmarks, contract renewal status |
| **Time Tracking** | `/time-tracking` | `ErpListReport` | Billable/non-billable time logs feeding project costs |
| **Resource Planning** | `/resource-planning` | `ErpTimelineGrid` + Matrix | 14-day capacity bars flagging >100% overbooked staff, inline matrix view |
| **Employees & HR** | `/employees` | `ErpListReport` + Grid + `ErpDrawer` | Profiles, onboarding invite tokens, leave approval/rejection (`ConfirmDialog`), RBAC guards |
| **Attendance & Tools** | `/attendance`, `/tools` | `ErpListReport` | Clock-in/out logs, field equipment condition & assignee tracking |
| **Assets & SLAs** | `/assets`, `/sla-tracking` | `ErpListReport` | Straight-line/declining depreciation schedule, SLA elapsed vs. target resolution |
| **Calendar & Reports** | `/calendar`, `/reports` | Schedule Cards + Executive Export | Aggregated milestones/tasks/renewals; offline Executive CSV & PDF summary reports |
| **Operations & Feed** | `/workflows`, `/approvals`, `/activity-feed`, etc. | Cards + `ErpListReport` + Live SSE | Workflow triggers, RBAC approvals (`ConfirmDialog`), scheduled jobs, complaints, messages, notifications, live SSE activity feed with inline notes |
| **Settings** | `/settings` | Multi-tab Config | Company Legal Profile (PDF headers), Fiscal/Currency (`Intl.NumberFormat`), interactive Role Permissions Matrix, Feature Toggles, Audit Logs, Desktop Auto-Updater, Workspace Reset (`ConfirmDialog`) |

---

## Verified Cross-Module Integrations & Safeguards

| Workflow | Status | Behavior |
| :--- | :--- | :--- |
| **Quote → Sales Order → Invoice** | ✅ Implemented | Smart buttons navigate bidirectionally (`?id=`, `?invoiceId=`); conversion prevents duplicate orders; `Create Invoice` links `linkedInvoiceId` & `sourceSalesOrderId`. |
| **Purchase Order Receive → Stock & GL** | ✅ Fixed & Active | Receiving a PO increments product inventory, timestamps `postedAt`, locks line items, and logs an audited GL/inventory event. |
| **Immutable Posted States & Reversals** | ✅ Implemented | `Paid`, `Credit Note`, `Received`, `Invoiced`, and `Converted` records lock editing fields and require explicit `Reopen` or `Issue Credit Note` (`reversePosted` permission) or balanced GL `Reverse`. |
| **Multi-Line Balanced Journal Posting** | ✅ Implemented | Both client (`ErpJournalLineGrid`) and local server (`POST /api/finance/journal-entries`) reject unbalanced or zero-sum entries (`Debits === Credits > 0`). |
| **BOM & Chart of Accounts Hierarchy** | ✅ Implemented | `ErpTreeTable` renders parent-child indent guides with dynamic rolled-up component costs and account balances. |
| **RBAC Permissions Matrix** | ✅ Implemented | `PermissionGate` & `hasPermission()` enforce 8 granular permissions (`viewMargins`, `approveRecords`, `postFinancials`, `reversePosted`, `manageInventory`, `manageUsers`, `exportData`, `manageSettings`) configurable live in Settings. |
| **Real-Time Activity Stream** | ✅ Implemented | Embedded server `logAudit()` pushes events over `GET /api/activity/stream` (`init` + `activity` SSE events), viewable with category filters and inline team notes. |
| **Quick Stock Adjust (`Ctrl+K`)** | ✅ Implemented | Barcode/SKU scan adjusts stock (`POST /api/products/:id/adjust`) with immediate Inventory list refresh (`tpb:inventory-updated`). |
| **A4 Printable Documents & Offline Exports** | ✅ Implemented | `<DocumentPrintModal />` renders a crisp white A4 invoice/PO/quote sheet using `companyProfile` & `fiscalConfig`; CSV & `jsPDF` exports work completely offline. |
| **Windows `.exe` CI & Desktop Updater** | ✅ Implemented | `.github/workflows/release.yml` builds NSIS & portable `.exe` releases; `Settings → Software Updates` + Electron `electron-updater` handle in-app checks & installation. |

---

## Known Boundaries & Recommended Next Enhancements
- **Local Disk Persistence:** `server/store.ts` currently runs an in-memory seeded store inside the desktop process for fast startup. Adding an embedded local disk database (such as local SQLite or encrypted JSON snapshots in Electron `app.getPath('userData')`) will persist user mutations across desktop restarts.
- **Automated Desktop E2E Tests:** Adding Vitest/Playwright suites covering document conversion (`Quote → SO → Invoice`), balanced GL posting, RBAC permission boundaries, and packaged Electron launch smoke checks will strengthen release reliability.
