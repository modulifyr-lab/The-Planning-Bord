# Release Guide — Static Generic Update Feed

The Planning Bord uses Electron Builder's `generic` update provider so end users never pull installers from a private source-code repository.

## Build-Time Configuration Values (No Secrets / No Private Keys)
- `UPDATE_FEED_URL`: HTTPS base URL hosting `latest.yml`, `latest-mac.yml`, `latest-linux.yml`, installers, `.blockmap` files, and `SHA256SUMS.txt` (e.g., `https://updates.example.com/planning-bord/`).
- `LICENSE_SERVER_URL`: Public HTTPS endpoint of your licensing server.
- `LICENSE_PRODUCT_SLUG`: Product identifier (default: `planning-bord`).
- `LICENSE_PUBLIC_KEY_BASE64`: Public 32-byte Ed25519 verification key (Base64).
- `LICENSE_KEYRING_JSON`: Optional JSON array of `{ "key_id": "...", "public_key": "...", "revoked": false }` entries for key rotation.

## Publishing a Release
1. Push a semver tag (`v1.2.3`) to trigger `.github/workflows/release.yml`.
2. Download the `static-update-feed` workflow artifact containing installers, YAML manifests, blockmaps, and `SHA256SUMS.txt` (plus optional `SHA256SUMS.txt.asc`).
3. Upload the contents of `static-update-feed` to your static CDN or S3/R2 bucket at `UPDATE_FEED_URL`.
4. Never upload source code, `.env` files, or private signing keys to the feed bucket.

## Code Signing & Electron Fuses
- Electron fuses are applied automatically in `scripts/apply-fuses.cjs` via `afterPack` (`RunAsNode: false`, `EnableCookieEncryption: true`, `EnableNodeOptionsEnvironmentVariable: false`, `EnableNodeCliInspectArguments: false`, `EnableEmbeddedAsarIntegrityValidation: true`, `OnlyLoadAppFromAsar: true`).
- Windows OV/EV signing, macOS Developer ID (`CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_*`), and Linux GPG checksum signing (`GPG_PRIVATE_KEY`, `GPG_PASSPHRASE`) run via GitHub Actions Secrets during tagged releases.
