# ApexTek ERP — Sleek Obsidian Glass Design System

## 1. Philosophy & Architecture
ApexTek ERP (`The Planning Bord`) is a **strictly desktop**, high-density B2B enterprise workspace built for long operational sessions across Finance, Supply Chain, Inventory, Projects, CRM, and HR. It defaults to a **Sleek Dark Obsidian Glass** aesthetic inspired by Linear, Raycast, and SAP Fiori Horizon, and includes a **Crisp Daylight** light-mode polarity for bright warehouse and office environments.

### 2-Tier Glass Performance Rule (Electron / Chromium Desktop Shell)
Because this desktop application ships inside Electron (`electron/main.cjs` + Chromium/WebView):
- **Tier 1 (Scrolling Surfaces — Cards, Tables, Sidebar, List Rows):**
  Never apply `backdrop-filter: blur()` to scrolling containers or repeated cards. Use **Engineered Glass** (`.glass-tier-1`):
  - Subtle stepped surface fill (`rgba(255, 255, 255, 0.025)` / `#0F1218` / `#141820` in Obsidian; `#FFFFFF` in Daylight)
  - Hairline `1px` border (`rgba(255, 255, 255, 0.07)` in Obsidian; `#E2E8F0` in Daylight)
  - Top inner rim highlight (`inset 0 1px 0 rgba(255, 255, 255, 0.06)`)
- **Tier 2 (Floating / Stationary Layers — Sticky Top Bar, `Ctrl+K` Command Palette, Modals, Slide-Over Drawers, Toast Notifications, Popovers):**
  Apply real frosted glass (`.glass-tier-2`: `backdrop-filter: blur(12px)`, translucent obsidian `#11151D`/85% or crisp daylight frosted white, and `border-strong`).

---

## 2. Color Tokens

### Dark Obsidian Polarity (Default — `.dark`)
| Token | Value | Usage |
| :--- | :--- | :--- |
| `canvas` (`--app-bg`) | `#090B0F` | Primary obsidian viewport canvas |
| `surface-1` (`--app-surface`) | `#0F1218` | Sidebar, base cards, list panels |
| `surface-2` (`--app-surface-muted`) | `#141820` | Elevated cards, sticky table headers |
| `surface-3` (`--app-surface-strong`) | `#1A1F29` | Hover rows, active nav background, segmented controls |
| `surface-4` | `#222834` | Dropdown menus, popovers, command palette selection |
| `border-subtle` | `rgba(255, 255, 255, 0.07)` | Default hairline card & row dividers |
| `border-strong` | `rgba(255, 255, 255, 0.14)` | Active inputs, floating panels, buttons |
| `text-primary` | `#F3F4F6` | KPI figures, headings, primary table cells |
| `text-secondary` | `#9CA3AF` | Labels, column headers, secondary metadata |
| `text-muted` | `#6B7280` | Timestamps, placeholders, section captions |
| `accent` (`--app-primary`) | `#3B82F6` (customizable via `data-theme`) | Primary CTAs, active nav indicator bar, focus rings, chart strokes |

### Crisp Daylight Polarity (`:root` without `.dark`)
Toggleable from the top-right User Profile menu or **Settings → General & Fiscal → Appearance** (`Obsidian Dark`, `Daylight`, or `System`):
- Canvas `#F4F6FA`, elevated white `#FFFFFF` surfaces, subtle slate `#E2E8F0` hairlines, and high-contrast slate `#0F172A` / `#64748B` typography for zero-glare warehouse and daytime use.
- **Printable A4 Modals (`<DocumentPrintModal />`)** always render on a clean white A4 sheet regardless of active UI theme.

### Accent Profiles (`data-theme`)
`default` (Steel Obsidian `#3B82F6`), `ocean` (`#0EA5E9`), `forest` (`#10B981`), `sunset` (`#F59E0B`), `midnight` (`#6366F1`), and `rose` (`#E11D48`).

### Muted Semantic Status Tokens (Status Badges & Deltas Only)
- **Success / Approved / Paid / In Stock:** Text `#34D399`, Bg `rgba(16, 185, 129, 0.12)`, Border `rgba(16, 185, 129, 0.25)`
- **Warning / Pending / Low Stock / At Risk:** Text `#FBBF24`, Bg `rgba(245, 158, 11, 0.12)`, Border `rgba(245, 158, 11, 0.25)`
- **Danger / Overdue / Critical / Breached:** Text `#F87171`, Bg `rgba(239, 68, 68, 0.12)`, Border `rgba(239, 68, 68, 0.25)`
- **Info / In Progress / Ordered:** Text `#60A5FA`, Bg `rgba(59, 130, 246, 0.12)`, Border `rgba(59, 130, 246, 0.25)`

---

## 3. Typography & Radii
- **UI Font:** `Plus Jakarta Sans`, system sans fallback (`-webkit-font-smoothing: antialiased`)
- **Monospace / Telemetry:** `JetBrains Mono` for SKU codes, document IDs, shortcut hints, timestamps
- **Numeric Discipline:** All currency values (`Intl.NumberFormat` via Fiscal Config), percentages, table figures, and KPI numbers use `font-variant-numeric: tabular-nums` and `#F3F4F6` (or `#0F172A` in Daylight).
- **Border Radius Ladder:**
  - `6px` (`rounded-md`): Buttons, inputs, search bars, segmented tabs, checkboxes, status badges
  - `10px` (`rounded-[10px]`): Cards, KPI tiles, tables, drawers, modals
  - `12px` (`rounded-xl`): Floating command palette & primary popovers
  - *Full pills (`rounded-full`) are strictly reserved for tiny `6px` status dots and user avatar initials.*

---

## 4. Anti-Slop Rules
1. Zero native OS emojis anywhere in navigation, buttons, cards, or tables — 100% crisp `lucide-react` icons (`size={16}`, `strokeWidth={1.75}`).
2. Zero purple-navy gradients, glowing magenta borders, or bright pink promotional buttons.
3. Zero neon rainbow KPI numbers — KPI figures remain off-white (`#F3F4F6`) while semantic color lives only in compact delta/status badges.
4. Zero exposed bright red `Logout` button in the header — authentication and theme controls live cleanly inside the User Profile dropdown.
5. Zero clipped header strings — breadcrumbs and dynamic titles truncate cleanly with generous horizontal room.

---

## 5. Standard ERP Floorplans
1. **Operational Workspace (`DashboardPage`)**: Compact header strip + customizable KPI grid + 12-col split (*Revenue & Expense Overview* chart + *Needs Attention* queue) + live SSE operational feed.
2. **List Report + Control Panel (`<ErpListReport />`)**: Module header + count, primary CTA, search, stackable filter chips, Saved Views, View Switcher, Compact (`34px`) / Comfortable (`44px`) row density toggle, Column Visibility picker, Bulk Action bar, `<TableSkeleton />` loading state, `<EmptyState />` fallback, Engineered Glass sticky-header table.
3. **Object Page (`<ErpObjectPage />`)**: Sticky header with key facts, clickable Document Flow smart buttons (`[Source Quote]`, `[Linked Invoice]`, `[Client]`, `[Vendor]`), horizontal lifecycle stepper, immutable posted lock banner with controlled `Reopen` / `Credit Note` actions, tabbed line-item grid, and collapsible right-side *Chatter & Audit Trail* rail.
4. **Slide-Over Detail Drawer (`<ErpDrawer />`)**: Tier-2 blurred drawer with summary, quick edit controls, status transitions, and `↑ / ↓` previous/next record stepping.

---

## 6. Specialized ERP Components & Safeguards (`client/components/`)
- **`<ErpTreeTable />`**: Expandable nested-row tree table with indent guides and rolled-up totals (Inventory BOM assemblies & Finance Chart of Accounts).
- **`<ErpKanbanBoard />`**: Drag-and-drop stage columns with record count and pipeline value headers (CRM Pipeline).
- **`<ErpTimelineGrid />`**: Multi-day capacity allocation grid flagging overbooked (>100%) team resources (Resource Planning).
- **`<ErpLineItemGrid />` & `<ErpJournalLineGrid />`**: Keyboard-navigable (`Tab` / `Enter`) line-item grid with SKU/Account autocomplete, tax/discount math, and balanced debit/credit verification.
- **`<DocumentPrintModal />`**: Tier-2 preview modal hosting a print-ready white A4 layout populated with Company Legal Profile and Fiscal Config.
- **`<QuickScanModal />`**: Barcode / SKU quick stock adjustment modal accessible via `Ctrl/Cmd + K` or Inventory.
- **State & Security Primitives (`StateComponents.tsx`)**: `<PermissionGate />`, `<RestrictedNotice />`, `<ConfirmDialog />`, `<TableSkeleton />`, `<EmptyState />`, `<ToastProvider />` (with Undo restoration), and `useUnsavedChangesGuard()`.
