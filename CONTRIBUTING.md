# Contributing to The Planning Bord

Thank you for contributing to **The Planning Bord**!

## How to Contribute

### Reporting Bugs
1. Search existing issues before opening a new report.
2. Include clear reproduction steps, expected vs. actual behavior, and whether you are running in Web mode or packaged Electron desktop mode.

### Pull Requests
1. Fork the repository and create a feature branch (`git checkout -b feature/your-change`).
2. Keep changes modular and aligned with the TypeScript + React + Express architecture.
3. Verify compilation and type-checking (`npm run lint` and `npm run build`) before submitting.
4. Commit using clear present-tense messages (e.g., `Add invoice credit note workflow`).
   - Note: Pushing to `main` triggers the Windows `.exe` release workflow automatically unless `[skip release]` is included in the commit message.

---

## Development Setup

### Prerequisites
- **Node.js** 20+ (v22 recommended)
- **npm** 10+

### Local Development
```bash
# Clone the repository
git clone https://github.com/modulifyr-lab/The-Planning-Bord.git
cd The-Planning-Bord

# Install dependencies
npm install

# Run Express + Vite development server on http://localhost:3000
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

- **Frontend (`client/`):**
  - Functional React components with TypeScript and hooks.
  - Styling strictly uses Tailwind CSS utilities and CSS design tokens in `client/styles.css` (`DESIGN.md` — **Sleek Obsidian Glass** & **Crisp Daylight**).
  - Do not use native OS emojis in UI chrome; use `lucide-react` icons (`size={16}`, `strokeWidth={1.75}`).
  - Reuse shared ERP floorplans (`ErpListReport`, `ErpObjectPage`, `ErpDrawer`) and specialized views (`ErpTreeTable`, `ErpKanbanBoard`, `ErpTimelineGrid`, `ErpLineItemGrid`, `DocumentPrintModal`, `QuickScanModal`).
  - Gate sensitive actions and margin figures with `<PermissionGate />`, confirm irreversible actions with `<ConfirmDialog />`, and use `showToast(..., { actionLabel: 'Undo', onAction })` where undo makes sense.
- **Backend (`server.ts`, `server/`):**
  - Define shared request/response and entity interfaces in `server/types.ts`.
  - Log business mutations via `logAudit(...)` so audit trails and the `/api/activity/stream` SSE feed stay in sync.
- **Desktop (`electron/`):**
  - Keep preload APIs strictly context-isolated (`contextIsolation: true`, `nodeIntegration: false`).

---

## Commit Message Style
- Use present tense (`Add role permissions matrix`, `Fix invoice line item tax`).
- Keep subject lines concise (≤ 50–72 characters).
- Include `[skip release]` only for documentation-only or CI housekeeping commits to `main` when a Windows `.exe` build is not needed.
