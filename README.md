# The Planning Bord (ApexTek ERP)

**The Planning Bord** is an enterprise-grade ERP (Enterprise Resource Planning) web and desktop application designed for modern product, service, and hybrid organizations. Built with a **TypeScript Full-Stack & Electron Desktop Architecture**, it pairs a high-density **React 19 + Vite + Tailwind CSS** interface (**Sleek Obsidian Glass** & **Crisp Daylight** themes) with an **Express REST + SSE backend** (`server.ts`) and automated Windows `.exe` desktop packaging via **Electron Builder** and **GitHub Releases**.

---

## Key Features

### Executive Dashboard & Business Intelligence
- **Customizable KPI Cards:** Reorderable KPI summary grid tracking Total Revenue, Active Projects, Inventory Valuation/Levels, Net Profit, Low Stock alerts, Utilization, and Sales Pipeline.
- **Financial Trend Analytics:** Interactive monthly Revenue, Expense, and Net Profit trend charts powered by Recharts.
- **Needs Attention Queue & Live Activity Stream:** Real-time action queue and live operational event stream (`/api/activity/stream` via SSE).

### Inventory, Manufacturing & Supply Chain
- **Inventory & Velocity Control:** Real-time stock tracking, reorder alerts, 30-day velocity calculations, and cost/margin visibility gated by RBAC (`viewMargins`).
- **Quick Stock Adjust / Barcode Scan (`Ctrl/Cmd + K`):** Instant SKU/barcode lookup and stock-in/out adjustment modal with audit logging and Undo support.
- **Bill of Materials (BOM) Tree (`<ErpTreeTable />`):** Expandable parent-child assembly hierarchy with rolled-up BOM costs.
- **Suppliers & Performance Scorecard:** Vendor directory with monthly on-time delivery vs. quality trend charts and composite reliability scoring.
- **Purchase Orders (`<ErpObjectPage />` + `<ErpLineItemGrid />`):** Multi-line PO editor, A4 Printable PDF preview, receipt workflow with automatic stock replenishment, and locked `Received` state with controlled `Reopen`.
- **Sales Orders:** Linked Quote → Sales Order → Invoice document flow chips, line-item editing, and one-click invoice generation.

### Finance & General Ledger
- **Invoices & Credit Notes:** Full `<ErpObjectPage />` lifecycle (`Draft → Pending → Paid / Credit Note`), immutable posted lock banner, `Reopen` and `Issue Credit Note` reversal workflows, aging buckets, and A4 PDF print layout.
- **Chart of Accounts (`<ErpTreeTable />`):** Expandable GL account hierarchy grouped by Asset, Liability, Equity, Revenue, and Expense.
- **General Ledger & Balanced Journal Entries (`ErpJournalLineGrid`):** Multi-line debit/credit editor enforcing balanced totals before posting, plus one-click audited `Reverse` entries.
- **Offline CSV & PDF Exports:** Client-side CSV and formatted `jsPDF` tabular reports across Executive Reports, Finance, and Inventory.

### Projects, Services & Resource Management
- **Projects & Interactive Gantt Timeline:** Project cards, interactive Gantt schedule with task dependencies (`dependsOnTaskIds`) and critical-path indicators, plus Project Profitability analysis (margin-gated).
- **Resource Planning (`<ErpTimelineGrid />`):** 14-day horizontal staff capacity allocation grid highlighting >100% overbooked team members alongside an editable matrix view.
- **Quotes, Contracts & Services:** Service catalog, SLA tracking, contract renewal tracking, and multi-line Quote builder with one-click conversion to Sales Order.
- **CRM Pipeline (`<ErpKanbanBoard />`):** Drag-and-drop deal stages (`Lead → Qualified → Proposal → Negotiation → Won / Lost`) with stage counts and pipeline value rollups.

### HR, Operations & Administration
- **Employees, Invites & Leave Approvals:** Directory (list & card grid), onboarding invite tokens, leave request approvals with `ConfirmDialog` safeguards, and attendance clock-in/out.
- **Enterprise Operations:** Workflows, Approvals queue, Scheduled Tasks, Complaints, Internal Messages, Notifications, Integrations, and a live SSE Activity Feed with category filters and inline notes.
- **Settings & RBAC Matrix:** Company Legal Profile (printed on A4 PDFs), Fiscal & Currency localization (`Intl.NumberFormat`), interactive Role Permissions Matrix (`CEO`, `Manager`, `Finance`, `Employee` × 8 capabilities), Feature Toggles, Audit Logs, and Software Auto-Updater.

### Ergonomics, Safety & Desktop Packaging
- **Display Themes:** Instant switching between **Obsidian Dark** (`#090B0F`), **Crisp Daylight** light mode, and **System** polarity, plus 6 accent palettes.
- **Command Palette (`Ctrl/Cmd + K`):** Fast module navigation, Quick Stock Scan trigger, and workspace actions.
- **State Safeguards:** `<ConfirmDialog />` for destructive actions, bottom-right `<ToastProvider />` with one-click Undo restoration, `<PermissionGate />` RBAC boundaries, and a sidebar workspace sync indicator (`Synced` / `Syncing` / `Offline`).
- **Automated Windows Releases & In-App Updater:** Pushing to `main` or tagging `v*` runs `.github/workflows/release.yml` to build both an NSIS `.exe` installer and a portable `.exe`, with built-in update checking (`electron-updater` + GitHub Releases API) inside **Settings → Software Updates**.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend UI** | React 19, TypeScript, React Router DOM v7, Vite 8 |
| **Styling & Design** | Tailwind CSS v3 + CSS Custom Properties (`DESIGN.md`) |
| **Charts & Icons** | Recharts, Lucide React |
| **PDF / Export** | `jsPDF` + `jspdf-autotable`, CSV exporter, A4 `<DocumentPrintModal />` |
| **Backend Server** | Node.js 22+, Express 5 (`tsx server.ts` in dev, `esbuild` bundle in desktop) |
| **Realtime Stream** | Server-Sent Events (`/api/activity/stream`) |
| **Desktop Shell** | Electron + `electron-builder` + `electron-updater` |

---

## Project Layout

```text
The-Planning-Bord/
├── client/
│   ├── components/
│   │   ├── erp/              # ErpListReport, ErpObjectPage, ErpDrawer, ErpTreeTable,
│   │   │                     # ErpKanbanBoard, ErpTimelineGrid, ErpLineItemGrid,
│   │   │                     # CommandPalette, DocumentPrintModal, QuickScanModal
│   │   ├── ui/               # Primitives, StateComponents (ConfirmDialog, PermissionGate, Toast)
│   │   └── Layout.tsx        # App shell, navigation rail, sync status, profile menu
│   ├── context/
│   │   └── AppContext.tsx    # Auth, RBAC, fiscal format, theme/accent, toasts, updater
│   ├── lib/                  # api.ts, utils.ts, desktop.ts
│   ├── pages/                # 11 modular domain page files (Dashboard, Inventory, Finance, etc.)
│   └── styles.css            # Light/dark CSS variables, 2-tier glass utilities
├── server/
│   ├── store.ts              # Seeded in-memory ERP state & default RBAC/fiscal profiles
│   └── types.ts              # Shared TypeScript interfaces across client & server
├── electron/
│   ├── main.cjs              # Desktop window, dynamic local port, embedded server, auto-updater
│   └── preload.cjs           # Context-isolated IPC bridge for desktopUpdater
├── .github/workflows/
│   └── release.yml           # Windows NSIS + portable .exe automated GitHub Release pipeline
├── seed/                     # CSV seed assets
├── resources/                # Desktop app icons
├── server.ts                 # Express API + SSE + Vite dev middleware / prod static host
├── DESIGN.md                 # Sleek Obsidian Glass & Daylight design system spec
├── CLOUD_DEPLOY.md           # Cloud & container hosting guide
├── CONTRIBUTING.md           # Development & contribution guidelines
└── planning_board_analysis.md # Detailed module & architecture audit
```

---

## Quick Start

### Prerequisites
- **Node.js** v20+ (v22 recommended)
- **npm** v10+

### 1. Install Dependencies
```bash
git clone https://github.com/modulifyr-lab/The-Planning-Bord.git
cd The-Planning-Bord
npm install
```

### 2. Run in Development
```bash
npm run dev
```
This starts the Express backend with Vite middleware attached on `http://localhost:3000`.

### 3. Type-Check & Build Production Bundle
```bash
npm run lint
npm run build
npm run start
```

### 4. First-Time Workspace Setup
Visit `/setup` (or click **Open Setup Wizard** under **Settings → Maintenance**) to configure:
1. Company name & business mode (`Product-Only`, `Service-Only`, or `Both Product & Service`)
2. License tier (`Single`, `Professional`, or `Enterprise`)
3. Administrator account credentials

---

## Desktop Build & Auto-Release Workflow

Windows desktop binaries are built automatically by `.github/workflows/release.yml` on every push to `main` (unless the commit message contains `[skip release]`) or any `v*` tag push:
- Produces `The-Planning-Bord-Setup-<version>.exe` (NSIS installer) and `The-Planning-Bord-<version>-portable.exe`.
- Generates `latest.yml` and `latest.json` release metadata and publishes a GitHub Release.
- Inside the app, navigate to **Settings → Software Updates** to check for releases, view release notes, download `.exe` installers, or trigger an in-place desktop update when running the packaged Electron app.

---

## Documentation Index

- **[Design System (`DESIGN.md`)](DESIGN.md):** Color tokens, 2-tier glass architecture, typography, and ERP floorplan rules.
- **[Architecture & Module Analysis (`planning_board_analysis.md`)](planning_board_analysis.md):** Complete audit of implemented modules, document flows, and RBAC safeguards.
- **[Cloud Deployment (`CLOUD_DEPLOY.md`)](CLOUD_DEPLOY.md):** Deploying the Node.js + Express full-stack app to Render, Railway, Fly.io, or Docker.
- **[Contributing Guide (`CONTRIBUTING.md`)](CONTRIBUTING.md):** Coding standards, PR checklist, and release workflow notes.

---

## License

This software is proprietary. See the [LICENSE](LICENSE) file for details.
