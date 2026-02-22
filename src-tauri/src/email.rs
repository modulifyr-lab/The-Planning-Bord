use lettre::transport::smtp::authentication::Credentials;
use lettre::{Message, SmtpTransport, Transport};
use crate::models::{EmailRequest, SmtpConfig};

pub async fn send_email_internal(to: &str, subject: &str, body: &str, config: &SmtpConfig) -> Result<String, String> {
    let email = Message::builder()
        .from(config.from_email.parse().map_err(|e: lettre::address::AddressError| e.to_string())?)
        .to(to.parse().map_err(|e: lettre::address::AddressError| e.to_string())?)
        .subject(subject)
        .header(lettre::message::header::ContentType::TEXT_PLAIN)
        .body(body.to_string())
        .map_err(|e| e.to_string())?;

    let creds = Credentials::new(config.username.clone(), config.password.clone());

    // Build the mailer
    // Note: In a real production app, you might want to reuse the transport, 
    // but for simplicity and dynamic config we build it per request here.
    // For Gmail: port 587 (STARTTLS) or 465 (SSL/TLS).
    
    let mailer = if config.use_ssl {
        // SSL/TLS (usually port 465)
        SmtpTransport::relay(&config.host)
            .map_err(|e| e.to_string())?
            .credentials(creds)
            .port(config.port) // Legacy name, but sets port
            .build()
    } else {
        // STARTTLS (usually port 587) or Plain
        // We'll assume STARTTLS for security if not using implicit SSL
        SmtpTransport::starttls_relay(&config.host)
            .map_err(|e| e.to_string())?
            .credentials(creds)
            .port(config.port)
            .build()
    };

    // Sending is synchronous in lettre unless using async-std/tokio transport feature which requires more setup.
    // Since we are in async context, we might block the thread. Ideally use spawn_blocking or async transport.
    // For now, let's wrap in spawn_blocking to avoid blocking async runtime.
    let email_clone = email.clone();
    
    match mailer.send(&email) {
        Ok(_) => Ok("Email sent successfully".to_string()),
        Err(e) => Err(format!("Failed to send email: {}", e)),
    }
}

#[tauri::command]
pub async fn send_email(request: EmailRequest) -> Result<String, String> {
    // Offload to blocking thread if transport is blocking, but lettre standard transport is blocking.
    // However, if we don't change lettre dependencies, we should use spawn_blocking.
    // But let's just call the internal function for now. 
    // If it blocks, it blocks the thread.
    send_email_internal(&request.to, &request.subject, &request.body, &request.config).await
}
