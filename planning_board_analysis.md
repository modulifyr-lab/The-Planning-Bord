# The Planning Bord — Architecture & Module Analysis

> **Updated:** This document reflects the current TypeScript full-stack codebase (`React 19 + Vite + Express 5 + Electron`), UI architecture (`Sleek Obsidian Glass` & `Crisp Daylight`), specialized ERP views, RBAC safeguards, and automated Windows release pipeline.

## Overview

**The Planning Bord (ApexTek ERP)** is an enterprise ERP application implemented on a unified **TypeScript + React + Express + Electron** stack:
- **Client SPA (`client/`):** 11 modular page suites covering 30+ ERP routes, powered by shared floorplan engines (`ErpListReport`, `ErpObjectPage`, `ErpDrawer`), specialized interactive ERP views (`ErpTreeTable`, `ErpKanbanBoard`, `ErpTimelineGrid`, `ErpLineItemGrid`), `DocumentPrintModal`, `QuickScanModal`, and `CommandPalette`.
- **Backend API & SSE (`server.ts`, `server/store.ts`, `server/types.ts`):** Express 5 server exposing REST endpoints under `/api/*`, business-rule safeguards (balanced journal validation, immutable posted state enforcement, stock adjustments, document flow conversions), and Server-Sent Events (`/api/activity/stream`).
- **Desktop Shell (`electron/`, `.github/workflows/release.yml`):** Packages the compiled Vite bundle (`dist/`) and `esbuild`-bundled backend (`dist-server/server.cjs`) into signed/unsigned Windows NSIS installers and portable `.exe` binaries with GitHub Releases auto-update integration.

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
| **Settings** | `/settings` | Multi-tab Config | Company Legal Profile (PDF headers), Fiscal/Currency (`Intl.NumberFormat`), interactive Role Permissions Matrix, Feature Toggles, Audit Logs, Auto-Updater, Workspace Reset (`ConfirmDialog`) |

---

## Verified Cross-Module Integrations & Safeguards

| Workflow | Status | Behavior |
| :--- | :--- | :--- |
| **Quote → Sales Order → Invoice** | ✅ Implemented | Smart buttons navigate bidirectionally (`?id=`, `?invoiceId=`); conversion prevents duplicate orders; `Create Invoice` links `linkedInvoiceId` & `sourceSalesOrderId`. |
| **Purchase Order Receive → Stock & GL** | ✅ Fixed & Active | Receiving a PO increments product inventory, timestamps `postedAt`, locks line items, and logs an audited GL/inventory event. |
| **Immutable Posted States & Reversals** | ✅ Implemented | `Paid`, `Credit Note`, `Received`, `Invoiced`, and `Converted` records lock editing fields and require explicit `Reopen` or `Issue Credit Note` (`reversePosted` permission) or balanced GL `Reverse`. |
| **Multi-Line Balanced Journal Posting** | ✅ Implemented | Both client (`ErpJournalLineGrid`) and server (`POST /api/finance/journal-entries`) reject unbalanced or zero-sum entries (`Debits === Credits > 0`). |
| **BOM & Chart of Accounts Hierarchy** | ✅ Implemented | `ErpTreeTable` renders parent-child indent guides with dynamic rolled-up component costs and account balances. |
| **RBAC Permissions Matrix** | ✅ Implemented | `PermissionGate` & `hasPermission()` enforce 8 granular permissions (`viewMargins`, `approveRecords`, `postFinancials`, `reversePosted`, `manageInventory`, `manageUsers`, `exportData`, `manageSettings`) configurable live in Settings. |
| **Real-Time Activity Stream** | ✅ Implemented | Server `logAudit()` pushes events to connected clients over `GET /api/activity/stream` (`init` + `activity` SSE events), viewable with category filters and inline team notes. |
| **Quick Stock Adjust (`Ctrl+K`)** | ✅ Implemented | Barcode/SKU scan adjusts stock (`POST /api/products/:id/adjust`) with immediate Inventory list refresh (`tpb:inventory-updated`). |
| **A4 Printable Documents & Offline Exports** | ✅ Implemented | `<DocumentPrintModal />` renders a crisp white A4 invoice/PO/quote sheet using `companyProfile` & `fiscalConfig`; CSV & `jsPDF` exports work offline. |
| **Windows `.exe` CI & Auto-Updater** | ✅ Implemented | `.github/workflows/release.yml` builds NSIS & portable `.exe` releases; `Settings → Software Updates` + Electron `electron-updater` handle in-app checks & updates. |

---

## Known Boundaries & Recommended Next Enhancements
- **Storage Persistence:** `server/store.ts` currently runs an in-memory seeded store for instant startup and zero-config portability. Adding an optional SQLite/PostgreSQL persistence adapter is the primary path for multi-tenant server deployments.
- **Automated End-to-End Tests:** Adding Playwright or Vitest suites covering document conversion (`Quote → SO → Invoice`), balanced GL posting, and RBAC permission boundaries will strengthen regression coverage.
