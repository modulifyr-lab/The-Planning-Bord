# ApexTek ERP — Sleek Obsidian Glass Design System

## 1. Philosophy & Architecture
ApexTek ERP (`The Planning Bord`) is an industrial, high-density B2B enterprise workspace built for long operational sessions across Finance, Supply Chain, Inventory, Projects, CRM, and HR. It follows a **Sleek Dark Obsidian Glass** aesthetic inspired by Linear, Raycast, and SAP Fiori Horizon.

### 2-Tier Glass Performance Rule (WebView2 / WKWebView / WebKitGTK)
Because this app ships inside desktop WebViews (Tauri v2 / Electron) as well as modern browsers:
- **Tier 1 (Scrolling Surfaces — Cards, Tables, Sidebar, List Rows):**
  Never apply `backdrop-filter: blur()` to scrolling containers or repeated cards. Use **Engineered Glass**:
  - Subtle stepped translucent surface (`rgba(255, 255, 255, 0.025)` or `#0F1218` / `#141820`)
  - Hairline `1px` border (`rgba(255, 255, 255, 0.07)`)
  - Top inner rim highlight (`inset 0 1px 0 rgba(255, 255, 255, 0.06)`)
- **Tier 2 (Floating / Stationary Layers — Sticky Top Bar, `Ctrl+K` Command Palette, Modals, Slide-Over Drawers, Popovers):**
  Apply real frosted glass (`backdrop-filter: blur(12px)`, `rgba(17, 21, 29, 0.85)`, `1px solid rgba(255, 255, 255, 0.12)`).

---

## 2. Color Tokens
| Token | Value | Usage |
| :--- | :--- | :--- |
| `canvas` | `#090B0F` | Primary obsidian viewport canvas |
| `surface-1` | `#0F1218` | Sidebar, base cards, list panels |
| `surface-2` | `#141820` | Elevated cards, sticky table headers |
| `surface-3` | `#1A1F29` | Hover rows, active nav background, segmented controls |
| `surface-4` | `#222834` | Dropdown menus, popovers, command palette selection |
| `border-subtle` | `rgba(255, 255, 255, 0.07)` | Default hairline card & row dividers |
| `border-strong` | `rgba(255, 255, 255, 0.14)` | Active inputs, floating panels, buttons |
| `text-primary` | `#F3F4F6` | KPI figures, headings, primary table cells |
| `text-secondary` | `#9CA3AF` | Labels, column headers, secondary metadata |
| `text-muted` | `#6B7280` | Timestamps, placeholders, section captions |
| `accent` | `#3B82F6` (hover `#2563EB`) | Primary CTAs, active nav indicator bar, focus rings, chart strokes |

### Muted Semantic Status Tokens (Status Badges & Deltas Only)
- **Success / Approved / Paid / In Stock:** Text `#34D399`, Bg `rgba(16, 185, 129, 0.12)`, Border `rgba(16, 185, 129, 0.25)`
- **Warning / Pending / Low Stock / At Risk:** Text `#FBBF24`, Bg `rgba(245, 158, 11, 0.12)`, Border `rgba(245, 158, 11, 0.25)`
- **Danger / Overdue / Critical / Breached:** Text `#F87171`, Bg `rgba(239, 68, 68, 0.12)`, Border `rgba(239, 68, 68, 0.25)`
- **Info / In Progress / Ordered:** Text `#60A5FA`, Bg `rgba(59, 130, 246, 0.12)`, Border `rgba(59, 130, 246, 0.25)`

---

## 3. Typography & Radii
- **UI Font:** `Plus Jakarta Sans`, system sans fallback (`-webkit-font-smoothing: antialiased`)
- **Monospace / Telemetry:** `JetBrains Mono` for SKU codes, document IDs, shortcut hints
- **Numeric Discipline:** All currency values, percentages, table figures, and KPI numbers use `font-variant-numeric: tabular-nums` and `#F3F4F6` color.
- **Border Radius Ladder:**
  - `6px` (`rounded-md`): Buttons, inputs, search bars, segmented tabs, checkboxes, status badges
  - `10px` (`rounded-[10px]`): Cards, KPI tiles, tables, drawers, modals
  - `12px` (`rounded-xl`): Floating command palette & primary popovers
  - *Full pills (`rounded-full`) are strictly reserved for tiny `6px` status dots and user avatar initials.*

---

## 4. Anti-Slop Rules
1. Zero native OS emojis anywhere in navigation, buttons, cards, or tables — 100% crisp `lucide-react` icons (`size={16}`, `strokeWidth={1.75}`).
2. Zero purple-navy gradients, glowing magenta borders, or bright pink promotional buttons.
3. Zero neon rainbow KPI numbers — KPI figures remain `#F3F4F6` while semantic color lives only in compact delta/status badges.
4. Zero exposed bright red `Logout` button in the header — authentication actions live inside the User Profile dropdown.
5. Zero clipped header strings (`"Ap..."`) — breadcrumbs and dynamic titles truncate cleanly with generous horizontal room.

---

## 5. Standard ERP Floorplans
1. **Operational Workspace (`DashboardPage`)**: Compact header strip + 4 clickable KPI tiles + 12-col split (*Revenue & Margin Overview* chart + *Needs Attention* action queue) + tabbed operational feed & live activity stream.
2. **List Report + Control Panel (`<ErpListReport />`)**: Module header + count, primary CTA, search, stackable filter chips, Saved Views, View Switcher, Compact (`34px`) / Comfortable (`44px`) row density toggle, Column Visibility picker, Bulk Action bar, Engineered Glass sticky-header table.
3. **Object Page (`<ErpObjectPage />`)**: Sticky header with key facts + explicit Save state, horizontal lifecycle stepper (`#3B82F6`), tabbed line-item/details grid, collapsible `320px` right-side *Chatter & Audit Trail* rail.
4. **Slide-Over Detail Drawer (`<ErpDrawer />`)**: `500px–560px` Tier-2 blurred drawer with summary, quick edit controls, status transitions, and `↑ / ↓` previous/next record stepping.
