# Cloud Deployment & Release Guide

## Overview

**The Planning Bord** runs as a unified Node.js 22+ full-stack application (`server.ts` serving both the Express `/api/*` + SSE backend and the compiled React SPA from `dist/`), and also ships as a Windows desktop `.exe` via Electron Builder.

---

## Web / Cloud Hosting Options

Any Node.js 20/22+ PaaS or container runtime can host the application directly.

### Build & Start Commands
- **Install:** `npm install`
- **Type-check:** `npm run lint` (`tsc --noEmit`)
- **Build frontend bundle:** `npm run build` (`vite build` → outputs to `dist/`)
- **Start production server:** `npm run start` (`NODE_ENV=production tsx server.ts` listening on port `3000` by default)

### Option 1: Render
1. Connect the repository to [render.com](https://render.com) as a **Web Service**.
2. Set **Build Command:** `npm install && npm run build`
3. Set **Start Command:** `npm run start`
4. Set Environment Variables:
   - `NODE_ENV`: `production`
   - `PORT`: `3000` (or let Render inject `PORT`; `server.ts` reads `process.env.PORT || 3000`)
   - `HOST`: `0.0.0.0`

### Option 2: Railway / Fly.io
1. Deploy directly from the GitHub repository using Node.js 22.
2. Configure the build command `npm install && npm run build` and start command `npm run start`.
3. Expose port `3000` (or configure your platform `PORT` environment variable).

### Reverse Proxy / HTTPS Notes
When terminating TLS via Nginx, Caddy, or a cloud load balancer:
- Proxy all HTTP traffic to port `3000`.
- Disable response buffering for Server-Sent Events (`/api/activity/stream`) so real-time activity updates arrive immediately without batching.

Example `Caddyfile`:
```caddy
:80 {
    reverse_proxy localhost:3000
}
```

---

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | HTTP port bound by Express |
| `HOST` | `0.0.0.0` | Network interface to bind |
| `NODE_ENV` | `development` | Set to `production` to serve pre-built `dist/` assets instead of Vite middleware |

---

## Health & Bootstrap Endpoints

- **Health Check:** `GET /api/health`
  ```json
  { "ok": true, "mode": "memory" }
  ```
- **Bootstrap Config:** `GET /api/bootstrap` — returns workspace setup state, company legal profile, fiscal settings, RBAC permissions matrix, feature toggles, and app version.
- **Realtime Stream:** `GET /api/activity/stream` — SSE endpoint pushing `init` and `activity` audit events.

---

## Automated Windows `.exe` Release Pipeline

Desktop releases are automated via `.github/workflows/release.yml` on `windows-latest`:
1. Triggers on pushes to `main` (unless commit message includes `[skip release]`), pushes matching tag `v*`, or manual **workflow_dispatch** (with optional `version_bump`).
2. Installs dependencies, runs `npm run lint`, and builds the frontend (`npm run build`).
3. Bundles `server.ts` with `esbuild` into `dist-server/server.cjs` (marking `vite` external so production Electron runs cleanly without Vite).
4. Packages Windows NSIS installer (`The-Planning-Bord-Setup-<version>.exe`) and portable build (`The-Planning-Bord-<version>-portable.exe`) using `electron-builder.json`.
5. Publishes binaries, blockmaps, `latest.yml`, and `latest.json` directly to **GitHub Releases**, where the in-app **Software Updates** view (`Settings → Software Updates`) detects and downloads new versions.
