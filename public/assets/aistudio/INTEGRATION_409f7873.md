# Client Integration Guide (Company Applications)

Every product in the License Server has its own **32-byte Base64 Ed25519 Public Key** (visible in the Admin Dashboard under **Products & Keys -> Copy PubKey**). Embed that public key inside your client app—never embed private keys or `ADMIN_API_KEY`.

---

## 1. Security & Offline-First Model

1. **Client-Side Checksum Check:** All SDKs validate `<PREFIX>-<PLAN>-<XXXX>-<XXXX>-<CHECKSUM4>` locally before making an HTTP request.
2. **Signed Responses & Nonce Anti-Replay:** Every `/api/v1/validate`, `/api/v1/activate`, and `/api/v1/heartbeat` request sends a random UUID `nonce`. The server echoes `nonce` inside the JSON body and signs the exact raw JSON body using the product's Ed25519 private key in `X-License-Signature`.
3. **Offline Grace Period:** SDKs cache the last valid signed response locally. On startup, if the server is offline or waking up from a Render cold start, the SDK verifies the cached Ed25519 signature + `lease_expires_at` and lets the user keep working during the plan's `offline_grace_days` (default 14 days).
4. **Air-Gapped `.lic` Files:** Admins can export a device-bound `.lic` file from the dashboard (`Devices / .lic` modal) and import it via `import_offline_file` / `ImportOfflineFileAsync` / `importOfflineFile`.

---

## 2. Rust / Tauri Desktop Apps (`/sdks/rust`)

Add to your Tauri `src-tauri/Cargo.toml`:

```toml
company-license-client = { path = "../path/to/Custom-license-server-/sdks/rust" }
```

Use in startup / Tauri commands (see `/sdks/rust/src/tauri_commands_example.rs`):

```rust
let client = LicenseClient::new(LicenseClientConfig {
    server_url: "https://your-license-server.onrender.com".into(),
    product_slug: "planning-bord".into(),
    ed25519_public_key_base64: "PASTE_PUBLIC_KEY_BASE64".into(),
    cache_file_path: app_data_dir.join("license-lease.json"),
    client_api_key: None,
    app_version: env!("CARGO_PKG_VERSION").into(),
});

let lease = client.validate_on_startup(saved_key.as_deref()).await?;
if lease.has_feature("m365_sync") {
    // unlock M365 sync
}
```

---

## 3. C# / .NET 8/9 MAUI & Desktop Apps (`/sdks/dotnet`)

Reference `/sdks/dotnet/CompanyLicenseClient.csproj` (`NSec.Cryptography`):

```csharp
var service = new LicenseService(
    new LicenseClientOptions(
        ServerUrl: "https://your-license-server.onrender.com",
        ProductSlug: "mobile-erp",
        Ed25519PublicKeyBase64: "PASTE_PUBLIC_KEY_BASE64",
        AppVersion: "1.2.0"
    ),
    new FileLeaseStore(Path.Combine(FileSystem.AppDataDirectory, "license-lease.json"))
);

var lease = await service.ActivateAsync("ERP-PRO-9F4K-2M8Q-7C3A", DeviceInfo.Name);
bool canExport = lease.HasFeature("api_export");
int maxUsers = lease.GetLimit<int>("max_users");
```

For Android/iOS MAUI apps, see `MauiSecureStorageStore.cs` for storing the signed lease in OS hardware-backed `SecureStorage.Default`.

---

## 4. TypeScript / Electron / Next.js SaaS (`/sdks/typescript`)

```ts
import { CompanyLicenseClient, FileLeaseStorage, hasFeature, getLimit } from '@company/license-client';

const client = new CompanyLicenseClient({
  serverUrl: 'https://your-license-server.onrender.com',
  productSlug: 'stockbill',
  ed25519PublicKeyBase64: 'PASTE_PUBLIC_KEY_BASE64',
  storage: new FileLeaseStorage('./.license-lease.json'),
  // In Next.js multi-tenant SaaS, pass tenantId as deterministic deviceId:
  // deviceId: crypto.createHash('sha256').update(`stockbill:${tenantId}`).digest('hex'),
});

const lease = await client.validateOnStartup(process.env.COMPANY_LICENSE_KEY);
if (hasFeature(lease, 'api_export')) {
  const seatCap = getLimit(lease, 'max_users') ?? 5;
  console.log('Licensed up to', seatCap, 'users');
}
```

---

## 5. REST API Reference Summary

| Endpoint | Auth | Purpose |
| :--- | :--- | :--- |
| `POST /api/v1/activate` | Public (+ optional `x-api-key`) | Atomically binds `device_id` to a seat and returns Ed25519-signed lease |
| `POST /api/v1/validate` | Public (+ optional `x-api-key`) | Verifies key + device + nonce and refreshes signed lease |
| `POST /api/v1/heartbeat` | Public (+ optional `x-api-key`) | Refreshes floating/concurrent seat TTL |
| `POST /api/v1/deactivate` | Public (+ optional `x-api-key`) | Releases a device seat |
| `POST /api/v1/portal/lookup` | Key + Email | Customer self-service device lookup |
| `POST /api/v1/portal/deactivate` | Key + Email | Customer self-service device removal |
| `GET /api/v1/admin/*` | Bearer `ADMIN_API_KEY` or Supabase Admin JWT | Products, Plans, Customers, Licenses, Offline `.lic`, Audit Logs, Backup Export |
| `POST /api/v1/webhooks/:provider` | HMAC Signature | Stripe, Paddle, Polar billing lifecycle hooks |
| `GET /health` & `GET /ready` | Public | Liveness & DB readiness/keep-alive |
