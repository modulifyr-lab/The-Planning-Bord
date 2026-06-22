use tauri::State;
use argon2::{
    password_hash::{
        rand_core::OsRng,
        PasswordHash, PasswordHasher, PasswordVerifier, SaltString
    },
    Argon2
};
use uuid::Uuid;
use jsonwebtoken::{encode, decode, Header, Validation, EncodingKey, DecodingKey};
use serde::{Deserialize, Serialize};
use crate::{AppState, models::{User, LoginResponse, Invite}};
use crate::db::postgres_init;
use crate::rate_limiter;

#[derive(Debug, Serialize, Deserialize)]
pub struct InviteClaims {
    pub sub: String,
    pub role: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exp: Option<usize>,
}

/// Validate user input to prevent injection and ensure data quality.
fn validate_username(username: &str) -> Result<(), String> {
    if username.len() < 3 || username.len() > 64 {
        return Err("Username must be 3-64 characters".to_string());
    }
    if !username.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '-') {
        return Err("Username contains invalid characters".to_string());
    }
    Ok(())
}

fn validate_password(password: &str) -> Result<(), String> {
    if password.len() < 8 {
        return Err("Password must be at least 8 characters".to_string());
    }
    Ok(())
}

fn validate_email(email: &str) -> Result<(), String> {
    if email.len() > 256 {
        return Err("Email too long".to_string());
    }
    if !email.contains('@') || !email.contains('.') {
        return Err("Invalid email format".to_string());
    }
    Ok(())
}

pub async fn check_auth(state: &State<'_, AppState>, token: &str, allowed_roles: Vec<&str>) -> Result<User, String> {
    let db = state.db.read().await;
    if let Some(user) = db.get_session_user(token.to_string()).await? {
        if allowed_roles.contains(&user.role.as_str()) || user.role == "CEO" || allowed_roles.is_empty() {
            Ok(user)
        } else {
            Err("Insufficient permissions".to_string())
        }
    } else {
        Err("Invalid or expired session".to_string())
    }
}

pub async fn get_client_info(state: &State<'_, AppState>, token: &str) -> (Option<String>, Option<String>) {
    let sessions = state.sessions.read().await;
    if let Some(session) = sessions.get(token) {
        (session.ip.clone(), session.user_agent.clone())
    } else {
        (None, None)
    }
}

#[tauri::command]
pub async fn login(state: State<'_, AppState>, username: String, password_plain: String) -> Result<LoginResponse, String> {
    // Input validation
    validate_username(&username)?;
    validate_password(&password_plain)?;
    
    // Rate limiting / account lockout
    if rate_limiter::is_account_locked(&username) {
        return Err("Account temporarily locked due to too many failed attempts. Try again in 5 minutes.".to_string());
    }
    
    // Cooldown between attempts (1 second)
    if !rate_limiter::check_login_cooldown(&username) {
        return Err("Too many login attempts. Please wait a moment.".to_string());
    }
    
    let db = state.db.read().await;
    let user_opt = db.get_user_by_username(username.clone()).await?;
    
    if let Some(user) = user_opt {
        let parsed_hash = PasswordHash::new(&user.hashed_password).map_err(|e| e.to_string())?;
        if Argon2::default().verify_password(password_plain.as_bytes(), &parsed_hash).is_ok() {
            let _ = db.update_user_last_login(user.id.unwrap()).await;
            
            // Clear failed attempts on success
            rate_limiter::clear_failed_attempts(&username);

            let token = Uuid::new_v4().to_string();
            
            let exp = chrono::Utc::now().timestamp() + 86400;
            state.sessions.write().await.insert(token.clone(), crate::Session { user: user.clone(), exp, ip: None, user_agent: None });
            let _ = db.create_session(token.clone(), user.id.unwrap(), exp).await;
            
            let _ = db.log_activity(user.id, "login".to_string(), "UserManagement".to_string(), Some("Session".to_string()), None, Some("User logged in".to_string()), None, None).await;

            Ok(LoginResponse { user, token })
        } else {
            // Record failed attempt
            let locked = rate_limiter::record_failed_login(&username);
            if locked {
                tracing::warn!("Account locked due to brute force: {}", username);
            }
            Err("Invalid credentials".to_string())
        }
    } else {
        // Record failed attempt even if user doesn't exist (prevents user enumeration)
        let _ = rate_limiter::record_failed_login(&username);
        Err("Invalid credentials".to_string())
    }
}

#[tauri::command]
pub async fn logout(state: State<'_, AppState>, token: String) -> Result<(), String> {
    let mut sessions = state.sessions.write().await;
    let user_id = sessions.get(&token).and_then(|s| s.user.id);
    
    let db = state.db.read().await;
    let _ = db.revoke_session(token.clone()).await;
    
    if let Some(uid) = user_id {
         let _ = db.log_activity(Some(uid), "logout".to_string(), "UserManagement".to_string(), Some("Session".to_string()), None, Some("User logged out".to_string()), None, None).await;
    }
    
    sessions.remove(&token);
    Ok(())
}

#[tauri::command]
pub async fn update_client_info(state: State<'_, AppState>, ip_address: String, user_agent: String, token: String) -> Result<(), String> {
    let mut sessions = state.sessions.write().await;
    if let Some(session) = sessions.get_mut(&token) {
        session.ip = Some(ip_address);
        session.user_agent = Some(user_agent);
    }
    Ok(())
}

#[tauri::command]
pub async fn register_user(state: State<'_, AppState>, mut user: User, password_plain: String) -> Result<i64, String> {
    // Input validation
    validate_username(&user.username)?;
    validate_password(&password_plain)?;
    if let Some(ref email) = user.email {
        validate_email(email)?;
    }
    if let Some(ref full_name) = user.full_name {
        if full_name.len() > 128 {
            return Err("Full name too long".to_string());
        }
    }
    
    let salt = SaltString::generate(&mut OsRng);
    let argon2 = Argon2::default();
    let password_hash = argon2.hash_password(password_plain.as_bytes(), &salt).map_err(|e| e.to_string())?.to_string();
    
    user.hashed_password = password_hash;
    
    let db = state.db.read().await;
    let id = db.create_user(user.clone()).await?;
    let _ = db.log_activity(Some(id as i32), "register".to_string(), "UserManagement".to_string(), Some("User".to_string()), Some(id as i32), Some("User registered".to_string()), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn verify_connection(connection_string: String) -> Result<bool, String> {
    let conn = crate::add_connect_timeout(&connection_string);
    postgres_init::init_db(&conn).await
    .map_err(|e| format!("Connection failed: {:?}", e))?;
    Ok(true)
}

#[tauri::command]
pub async fn generate_invite_token(state: State<'_, AppState>, role: String, name: String, email: String, expiration_hours: u64, token: String) -> Result<String, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;

    let (expiration_ts, expiration_db) = if expiration_hours == 0 {
        (None, None)
    } else {
        let exp_time = chrono::Utc::now()
            .checked_add_signed(chrono::Duration::hours(expiration_hours as i64))
            .ok_or("Invalid expiration time")?;
        let exp_db = chrono::Local::now()
            .checked_add_signed(chrono::Duration::hours(expiration_hours as i64))
            .ok_or("Invalid expiration time")?
            .format("%Y-%m-%d %H:%M:%S")
            .to_string();
        (Some(exp_time.timestamp() as usize), Some(exp_db))
    };

    let claims = InviteClaims {
        sub: email.clone(),
        role: role.clone(),
        name: name.clone(),
        exp: expiration_ts,
    };

    let secret = &state.jwt_secret; 
    let invite_token = encode(&Header::default(), &claims, &EncodingKey::from_secret(secret.as_ref()))
        .map_err(|e| e.to_string())?;

    let invite = Invite {
        id: None,
        token: invite_token.clone(),
        role: role.clone(),
        name,
        email: email.clone(),
        expiration: expiration_db,
        is_used: false,
        is_active: true,
    };
    
    {
        let db = state.db.read().await;
        db.create_invite(invite).await?;
        let _ = db.log_activity(user.id, "generate_invite".to_string(), "UserManagement".to_string(), Some("Invite".to_string()), None, Some(format!("Role: {}, Email: {}", role, email)), None, None).await;
    }

    Ok(invite_token)
}

#[tauri::command]
pub async fn check_invite_token(state: State<'_, AppState>, invite_token: String) -> Result<InviteClaims, String> {
    let secret = &state.jwt_secret;
    let token_data = decode::<InviteClaims>(&invite_token, &DecodingKey::from_secret(secret.as_ref()), &Validation::default())
        .map_err(|_| "Invalid or expired token".to_string())?;

    let claims = token_data.claims;
    let db = state.db.read().await;
    
    let stored_invite = db.get_invite(invite_token.clone()).await?
        .ok_or("Invite not found in database".to_string())?;
        
    if stored_invite.is_used {
        return Err("Invite has already been used".to_string());
    }
    if !stored_invite.is_active {
        return Err("Invite is disabled".to_string());
    }
    
    Ok(claims)
}

#[tauri::command]
pub async fn accept_invite(state: State<'_, AppState>, invite_token: String, password_plain: String, username: String, full_name: String) -> Result<LoginResponse, String> {
    let secret = &state.jwt_secret;
    let token_data = decode::<InviteClaims>(&invite_token, &DecodingKey::from_secret(secret.as_ref()), &Validation::default())
        .map_err(|_| "Invalid or expired token".to_string())?;

    let claims = token_data.claims;
    let db = state.db.read().await;
    
    let stored_invite = db.get_invite(invite_token.clone()).await?
        .ok_or("Invite not found in database".to_string())?;
        
    if stored_invite.is_used {
        return Err("Invite has already been used".to_string());
    }
    if !stored_invite.is_active {
        return Err("Invite is disabled".to_string());
    }

    if db.check_username_exists(username.clone()).await? {
        return Err("Username already taken".to_string());
    }

    let salt = SaltString::generate(&mut OsRng);
    let argon2 = Argon2::default();
    let password_hash = argon2.hash_password(password_plain.as_bytes(), &salt).map_err(|e| e.to_string())?.to_string();

    let new_user = User {
        id: None,
        username: username,
        email: claims.sub.clone(),
        full_name: Some(full_name),
        hashed_password: password_hash,
        role: claims.role,
        is_active: true,
        last_login: Some(chrono::Local::now().to_string()),
        permissions: None,
    };
    let id = db.create_user(new_user.clone()).await?;
    let mut user = new_user;
    user.id = Some(id as i32);

    db.mark_invite_used(invite_token).await?;
    
    let _ = db.log_activity(user.id, "accept_invite".to_string(), "UserManagement".to_string(), Some("User".to_string()), user.id, Some("User joined via invite".to_string()), None, None).await;

    let session_token = Uuid::new_v4().to_string();
    let exp = chrono::Utc::now().timestamp() + 86400;
    state.sessions.write().await.insert(session_token.clone(), crate::Session { user: user.clone(), exp, ip: None, user_agent: None });
    let _ = db.create_session(session_token.clone(), user.id.unwrap(), exp).await;

    Ok(LoginResponse { user, token: session_token })
}

#[tauri::command]
pub async fn get_all_invites(state: State<'_, AppState>, token: String) -> Result<Vec<Invite>, String> {
    let _ = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.get_invites().await
}

#[tauri::command]
pub async fn get_users(state: State<'_, AppState>, token: String) -> Result<Vec<User>, String> {
    let _ = check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    let db = state.db.read().await;
    db.get_users().await
}

#[tauri::command]
pub async fn toggle_invite_status(state: State<'_, AppState>, token: String, invite_id: i32, is_active: bool) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.toggle_invite_status(invite_id, is_active).await?;
    
    let _ = db.log_activity(user.id, "toggle_invite".to_string(), "UserManagement".to_string(), Some("Invite".to_string()), Some(invite_id), Some(format!("New Status: {}", is_active)), None, None).await;
    
    Ok(())
}
