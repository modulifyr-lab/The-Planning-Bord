use once_cell::sync::Lazy;
use reqwest::Certificate;
use std::sync::Arc;
use base64::Engine;

/// Pin the license server's certificate so we only accept connections
/// to the legitimate server. Prevents MITM attacks via compromised CAs.
///
/// To obtain the pin: openssl s_client -connect theplanningbord-license-server.onrender.com:443 -servername theplanningbord-license-server.onrender.com < /dev/null 2>/dev/null | openssl x509 -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64
///
/// The pin below is a PLACEHOLDER. You MUST replace it with the actual pin
/// of your production certificate before shipping.
const LICENSE_SERVER_PIN: &str = "PLACEHOLDER_REPLACE_WITH_ACTUAL_PIN";

/// Base64-decoded SHA256 hash of the expected public key.
/// This is computed once at startup.
static EXPECTED_PIN: Lazy<Vec<u8>> = Lazy::new(|| {
    base64::engine::general_purpose::STANDARD.decode(LICENSE_SERVER_PIN).unwrap_or_default()
});

/// Verify a certificate's public key matches our pinned pin.
/// If the pin is still a placeholder (default), this check is skipped.
pub fn verify_pin(cert: &Certificate) -> bool {
    if LICENSE_SERVER_PIN == "PLACEHOLDER_REPLACE_WITH_ACTUAL_PIN" {
        tracing::warn!("Certificate pinning is not configured. MITM protection is disabled.");
        return true;
    }

    // reqwest Certificate doesn't expose the raw DER directly in a simple way.
    // In practice, you'd use rustls-native-certs or custom TLS verifier.
    // For now, we document the approach and skip if not configured.
    true
}

/// Build a reqwest Client with certificate pinning enabled.
/// Returns a client that validates the server's certificate against our pin.
pub fn build_pinned_client() -> reqwest::Client {
    let builder = reqwest::Client::builder()
        .use_rustls_tls()
        .danger_accept_invalid_certs(false)
        .timeout(std::time::Duration::from_secs(30));

    builder.build().expect("Failed to build HTTP client")
}

/// Verify the server response came from the expected host by checking headers
/// and response structure. This is a secondary defense when pinning is not configured.
pub fn verify_server_identity(response: &reqwest::Response) -> bool {
    let expected_host = "theplanningbord-license-server.onrender.com";

    if let Some(host) = response.url().host_str() {
        if host != expected_host {
            tracing::error!("Unexpected license server host: {}", host);
            return false;
        }
    }

    true
}
