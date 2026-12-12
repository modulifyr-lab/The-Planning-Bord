# Contributing to The Planning Bord

Thank you for contributing to **The Planning Bord**! This is a **strictly desktop** ERP application built with Electron, React, TypeScript, Vite, and an embedded local Express service.

## How to Contribute

### Reporting Bugs
1. Search existing issues before opening a new report.
2. Include clear reproduction steps, expected vs. actual behavior, and your Windows desktop app version (visible under **Settings → Software Updates**).

### Pull Requests
1. Fork the repository and create a feature branch (`git checkout -b feature/your-change`).
2. Keep changes modular and aligned with the desktop Electron + React + TypeScript architecture.
3. Verify type-checking and production bundle compilation (`npm run lint` and `npm run build`) before submitting.
4. Commit using clear present-tense messages (e.g., `Add invoice credit note workflow`).
   - Note: Pushing to `main` automatically runs `.github/workflows/release.yml` to build a new Windows `.exe` installer and portable executable unless `[skip release]` is included in the commit message.

---

## Local Desktop Development Setup

### Prerequisites
- **Node.js** 20+ (v22 recommended)
- **npm** 10+

### Development Commands
```bash
# Clone the repository
git clone https://github.com/modulifyr-lab/The-Planning-Bord.git
cd The-Planning-Bord

# Install dependencies
npm install

# Run the local Express + Vite app on port 3000
npm run dev
```

### Verification Commands
Always ensure both commands pass with zero errors before opening a PR:
```bash
# TypeScript check
npm run lint

# Production Vite build check
npm run build
```

---

## Architecture & Coding Conventions

- **Desktop UI (`client/`):**
  - Functional React components with TypeScript and hooks.
  - Styling strictly uses Tailwind CSS utilities and CSS design tokens in `client/styles.css` (`DESIGN.md` — **Sleek Obsidian Glass** & **Crisp Daylight**).
  - Never use heavy `backdrop-filter: blur()` on scrolling cards/tables (`glass-tier-1` vs. `glass-tier-2`) to preserve smooth 60fps desktop WebView rendering.
  - Do not use native OS emojis in UI chrome; use `lucide-react` icons (`size={16}`, `strokeWidth={1.75}`).
  - Reuse shared ERP floorplans (`ErpListReport`, `ErpObjectPage`, `ErpDrawer`) and specialized views (`ErpTreeTable`, `ErpKanbanBoard`, `ErpTimelineGrid`, `ErpLineItemGrid`, `DocumentPrintModal`, `QuickScanModal`).
  - Gate sensitive actions and margin figures with `<PermissionGate />`, confirm irreversible actions with `<ConfirmDialog />`, and use `showToast(..., { actionLabel: 'Undo', onAction })` where undo makes sense.
- **Embedded Local Service (`server.ts`, `server/`):**
  - Define shared request/response and entity interfaces in `server/types.ts`.
  - Log business mutations via `logAudit(...)` so audit trails and the local `/api/activity/stream` SSE feed stay in sync.
- **Electron Shell (`electron/`):**
  - Keep preload APIs strictly context-isolated (`contextIsolation: true`, `nodeIntegration: false`).
  - Keep local server binding strictly on loopback (`127.0.0.1`).

---

## Commit Message Style
- Use present tense (`Add role permissions matrix`, `Fix invoice line item tax`).
- Keep subject lines concise (≤ 50–72 characters).
- Include `[skip release]` only for documentation-only commits to `main` when a Windows `.exe` release build is not needed.
