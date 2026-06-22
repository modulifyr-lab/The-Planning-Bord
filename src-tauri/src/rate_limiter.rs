use parking_lot::Mutex;
use std::collections::HashMap;
use std::time::{Duration, Instant};
use once_cell::sync::Lazy;

/// Simple in-memory rate limiter: tracks login attempts per username.
/// Primary defense: account lockout after 5 failed attempts.
/// Secondary: IP-based cooldown (simplified, no external crates needed).

const MAX_FAILED_ATTEMPTS: u32 = 5;
const LOCKOUT_DURATION: Duration = Duration::from_secs(300); // 5 minutes
const LOGIN_COOLDOWN: Duration = Duration::from_secs(1); // 1 second between attempts

/// Track failed login attempts per username.
static FAILED_ATTEMPTS: Lazy<Mutex<HashMap<String, (u32, Instant)>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

/// Track last login attempt timestamp per username (cooldown).
static LAST_ATTEMPT: Lazy<Mutex<HashMap<String, Instant>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

/// Check if an account is currently locked out due to too many failed attempts.
pub fn is_account_locked(username: &str) -> bool {
    let mut attempts = FAILED_ATTEMPTS.lock();
    if let Some((count, last_attempt)) = attempts.get(username) {
        if *count >= MAX_FAILED_ATTEMPTS {
            if last_attempt.elapsed() < LOCKOUT_DURATION {
                tracing::warn!("Account {} is locked ({} failed attempts)", username, count);
                return true;
            } else {
                // Lockout expired, reset
                attempts.remove(username);
                return false;
            }
        }
    }
    false
}

/// Record a failed login attempt. Returns true if account is now locked.
pub fn record_failed_login(username: &str) -> bool {
    let mut attempts = FAILED_ATTEMPTS.lock();
    let entry = attempts.entry(username.to_string()).or_insert((0, Instant::now()));
    entry.0 += 1;
    entry.1 = Instant::now();

    let locked = entry.0 >= MAX_FAILED_ATTEMPTS;
    if locked {
        tracing::warn!("Account {} locked after {} failed attempts", username, entry.0);
    }
    locked
}

/// Clear failed attempts on successful login.
pub fn clear_failed_attempts(username: &str) {
    let mut attempts = FAILED_ATTEMPTS.lock();
    attempts.remove(username);
    let mut last = LAST_ATTEMPT.lock();
    last.remove(username);
}

/// Enforce a cooldown between login attempts (1 second).
/// Returns true if the attempt is allowed, false if too soon.
pub fn check_login_cooldown(username: &str) -> bool {
    let mut last = LAST_ATTEMPT.lock();
    if let Some(last_time) = last.get(username) {
        if last_time.elapsed() < LOGIN_COOLDOWN {
            return false;
        }
    }
    last.insert(username.to_string(), Instant::now());
    true
}

/// Periodic cleanup of stale entries (call every hour or on startup).
pub fn cleanup_stale_entries() {
    let cutoff = Duration::from_secs(3600); // 1 hour
    let mut attempts = FAILED_ATTEMPTS.lock();
    attempts.retain(|_, (_, last_attempt)| last_attempt.elapsed() < cutoff);
    drop(attempts);

    let mut last = LAST_ATTEMPT.lock();
    last.retain(|_, last_attempt| last_attempt.elapsed() < cutoff);
}
