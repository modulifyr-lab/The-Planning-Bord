# Architecture — The Planning Bord

## Runtime Topology
- **Desktop Shell (`electron/main.cjs`, `electron/preload.cjs`)**:
  - Creates a sandboxed `BrowserWindow` (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`).
  - Applies strict Content Security Policy headers and blocks external navigation / `window.open`.
  - Runs the embedded Express 5 backend in-process so Electron `RunAsNode: false` fuses remain enforced.
  - Binds to `127.0.0.1` on an ephemeral port (`0`) and generates a per-launch random `TPB_LAUNCH_SECRET` delivered only to the main frame via IPC (`X-TPB-Secret` header / SSE query param).
- **Persistence Layer (`server/db.ts`)**:
  - Uses `better-sqlite3` with `WAL` journal mode, `synchronous = NORMAL`, and `foreign_keys = ON`.
  - Loads all workspace collections on boot into the domain store.
  - After mutating requests, diffs collection SHA-256 hashes and persists changed collections inside a **single SQLite transaction** (debounced ≤250 ms; flushed synchronously on quit, signals, and uncaught exceptions).
  - Forward-only numbered migrations tracked in `schema_version`; refuses to open databases created by a newer schema version.
  - Runs `PRAGMA integrity_check` on boot; corrupted files are never deleted or overwritten and trigger the Recovery Screen.
  - Uses SQLite's online backup API (`db.backup()`) daily on first boot and before update installs, retaining the newest 14 snapshots in `backups/` next to the database.
- **Licensing & Policy (`server/licenseClient.ts`, `server/licensePolicy.ts`)**:
  - Three subscription tiers: `single`, `professional`, `enterprise`.
  - Ed25519 signature verification against a public keyring (`{ key_id, public_key, revoked? }[]`), strict nonce matching, unknown/revoked `key_id` rejection.
  - 14-day `professional` trial stored monotonically in SQLite `trial_state`, transitioning to **read-only mode** upon expiry.
  - 30-day `offline_grace_days` with a 7-day warning banner; network/5xx/`SERVER_ERROR`/`RATE_LIMITED` responses are treated as unknown and preserve grace.
  - Central `ROUTE_ACCESS_POLICY` classifies every mutating `/api/*` route; unclassified routes fail closed and fail the automated route-classification test.
- **Security & Auth (`server/auth.ts`, `server/app.ts`)**:
  - Password hashing with per-user scrypt salt.
  - Login lockout after 5 consecutive failures for 15 minutes (`429`).
  - No permissive CORS; loopback `Host` validation and cross-origin `Origin` rejection in strict local mode.
  - Session signing secret stored inside SQLite metadata (no `auth-secret.key` in the repo root).
