pub mod db;
pub mod models;
pub mod setup;
pub mod email;
pub mod security;

use tauri::{State, Manager};
use tokio::sync::RwLock;
use std::collections::HashMap;
use std::path::PathBuf;
use models::{Product, Employee, Payment, DashboardStats, Task, Attendance, ReportSummary, ChartDataPoint, Complaint, Tool, Role, Permission, FeatureToggle, ToolAssignment, AuditLog, DashboardConfig, Project, ProjectProfitability, ProjectTask, ProjectAssignment, ProjectPhase, ProjectMilestone, ProjectTimeline, Account, Invoice, Integration, User, LoginResponse, Invite, BomHeader, BomLine, InventoryBatch, VelocityReport, BomData, Supplier, SupplierOrder, Sale, BusinessConfiguration, Service, Client, TimeEntry, ServiceContract, Quote, QuoteItem, GlAccount, GlEntry, PurchaseOrder, SalesOrder, FinanceOverview, LicenseInfo, LicenseLimits};
use db::{Database, DbConfig, PostgresDatabase};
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
use rand::Rng;
use serde_json::Value;

const SIMPLE_LICENSE_BASE_URL: &str = "https://simplelicense.app/api/public/";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Session {
    user: User,
    exp: i64,
    ip: Option<String>,
    user_agent: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
struct InviteClaims {
    sub: String, // email
    role: String,
    name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    exp: Option<usize>,
}

#[derive(Debug, Serialize)]
struct SimpleLicenseRequest {
    license_key: String,
    machine_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct SimpleLicenseActivationResponse {
    success: bool,
    message: Option<String>,
    activation_id: Option<String>,
    license_data: Option<Value>,
    error: Option<String>,
    error_code: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
struct SimpleLicenseValidationResponse {
    valid: bool,
    status: Option<String>,
    message: Option<String>,
    license_data: Option<Value>,
    error: Option<String>,
    error_code: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
struct LicenseCheckResult {
    tier: String,
    valid: bool,
    message: Option<String>,
    error_code: Option<String>,
}

async fn simple_license_post<TRes>(path: &str, body: &SimpleLicenseRequest) -> Result<TRes, String>
where
    TRes: for<'de> serde::Deserialize<'de>,
{
    let client = reqwest::Client::new();
    let url = format!("{}{}", SIMPLE_LICENSE_BASE_URL, path);
    let response = client
        .post(url)
        .json(body)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    response.json::<TRes>().await.map_err(|e| e.to_string())
}

pub struct AppState {
    pub db: RwLock<Box<dyn Database + Send + Sync>>,
    pub sessions: RwLock<HashMap<String, Session>>,
    pub jwt_secret: String,
}

pub fn app_data_dir(app: &tauri::AppHandle) -> PathBuf {
    let base = app.path().app_local_data_dir().expect("failed to get app data dir");
    if cfg!(debug_assertions) {
        base.join("dev")
    } else {
        base
    }
}

fn add_connect_timeout(url: &str) -> String {
    if url.contains("connect_timeout=") {
        url.to_string()
    } else if url.contains('?') {
        format!("{}&connect_timeout=2", url)
    } else {
        format!("{}?connect_timeout=2", url)
    }
}

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[tauri::command]
fn ping() -> String {
    "pong".to_string()
}

// --- User & Auth Commands ---

#[tauri::command]
async fn login(state: State<'_, AppState>, username: String, password_plain: String) -> Result<LoginResponse, String> {
    let db = state.db.read().await;
    let user_opt = db.get_user_by_username(username.clone()).await?;
    
    if let Some(user) = user_opt {
        // Verify password
        let parsed_hash = PasswordHash::new(&user.hashed_password).map_err(|e| e.to_string())?;
        if Argon2::default().verify_password(password_plain.as_bytes(), &parsed_hash).is_ok() {
            // Update last login
            let _ = db.update_user_last_login(user.id.unwrap()).await;

            // Generate Token
            let token = Uuid::new_v4().to_string();
            
            // Store Session
            let exp = chrono::Utc::now().timestamp() + 86400;
            state.sessions.write().await.insert(token.clone(), Session { user: user.clone(), exp, ip: None, user_agent: None });
            let _ = db.create_session(token.clone(), user.id.unwrap(), exp).await;
            
            let _ = db.log_activity(user.id, "login".to_string(), "UserManagement".to_string(), Some("Session".to_string()), None, Some("User logged in".to_string()), None, None).await;

            Ok(LoginResponse {
                user,
                token
            })
        } else {
            Err("Invalid credentials".to_string())
        }
    } else {
        Err("Invalid credentials".to_string())
    }
}

#[tauri::command]
async fn verify_connection(connection_string: String) -> Result<bool, String> {
    let conn = add_connect_timeout(&connection_string);
    // Attempt to connect/init. init_db handles basic connection check.
    db::postgres_init::init_db(&conn).await
    .map_err(|e| format!("Connection failed: {:?}", e))?;
    
    Ok(true)
}



#[tauri::command]
async fn generate_invite_token(state: State<'_, AppState>, role: String, name: String, email: String, expiration_hours: u64, token: String) -> Result<String, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;

    // 1. Generate JWT as the invite token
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

    // Use secret from state (loaded from secrets.json or generated)
    let secret = &state.jwt_secret; 
    let invite_token = encode(&Header::default(), &claims, &EncodingKey::from_secret(secret.as_ref()))
        .map_err(|e| e.to_string())?;

    // 2. Store in Database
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
        // Log activity
        let _ = db.log_activity(user.id, "generate_invite".to_string(), "UserManagement".to_string(), Some("Invite".to_string()), None, Some(format!("Role: {}, Email: {}", role, email)), None, None).await;
    }

    Ok(invite_token)
}

#[tauri::command]
async fn check_invite_token(state: State<'_, AppState>, invite_token: String) -> Result<InviteClaims, String> {
    // 1. Validate JWT structure and expiration
    let secret = &state.jwt_secret;
    let token_data = decode::<InviteClaims>(&invite_token, &DecodingKey::from_secret(secret.as_ref()), &Validation::default())
        .map_err(|_| "Invalid or expired token".to_string())?;

    let claims = token_data.claims;
    let db = state.db.read().await;
    
    // 2. Verify against Database (check if used or revoked)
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
async fn accept_invite(state: State<'_, AppState>, invite_token: String, password_plain: String, username: String, full_name: String) -> Result<LoginResponse, String> {
    // 1. Validate JWT structure and expiration
    let secret = &state.jwt_secret;
    let token_data = decode::<InviteClaims>(&invite_token, &DecodingKey::from_secret(secret.as_ref()), &Validation::default())
        .map_err(|_| "Invalid or expired token".to_string())?;

    let claims = token_data.claims;
    let db = state.db.read().await;
    
    // 2. Verify against Database
    let stored_invite = db.get_invite(invite_token.clone()).await?
        .ok_or("Invite not found in database".to_string())?;
        
    if stored_invite.is_used {
        return Err("Invite has already been used".to_string());
    }
    if !stored_invite.is_active {
        return Err("Invite is disabled".to_string());
    }

    // Check if username taken
    if db.check_username_exists(username.clone()).await? {
        return Err("Username already taken".to_string());
    }

    // 3. Create User
    // Hash password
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

    // 4. Mark invite as used
    db.mark_invite_used(invite_token).await?;
    
    // Log activity
    let _ = db.log_activity(user.id, "accept_invite".to_string(), "UserManagement".to_string(), Some("User".to_string()), user.id, Some("User joined via invite".to_string()), None, None).await;

    // 5. Create session
    let session_token = Uuid::new_v4().to_string();
    let exp = chrono::Utc::now().timestamp() + 86400;
    state.sessions.write().await.insert(session_token.clone(), Session { user: user.clone(), exp, ip: None, user_agent: None });
    let _ = db.create_session(session_token.clone(), user.id.unwrap(), exp).await;

    Ok(LoginResponse {
        user,
        token: session_token
    })
}

// Helper for verifying auth
async fn check_auth(state: &State<'_, AppState>, token: &str, allowed_roles: Vec<&str>) -> Result<User, String> {
    let db = state.db.read().await;
    if let Some(user) = db.get_session_user(token.to_string()).await? {
        if allowed_roles.contains(&user.role.as_str()) || allowed_roles.contains(&"CEO") || allowed_roles.is_empty() {
            Ok(user)
        } else {
            Err("Insufficient permissions".to_string())
        }
    } else {
        Err("Invalid or expired session".to_string())
    }
}

async fn get_client_info(state: &State<'_, AppState>, token: &str) -> (Option<String>, Option<String>) {
    let sessions = state.sessions.read().await;
    if let Some(session) = sessions.get(token) {
        (session.ip.clone(), session.user_agent.clone())
    } else {
        (None, None)
    }
}

#[tauri::command]
async fn logout(state: State<'_, AppState>, token: String) -> Result<(), String> {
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
async fn update_client_info(state: State<'_, AppState>, ip_address: String, user_agent: String, token: String) -> Result<(), String> {
    let mut sessions = state.sessions.write().await;
    if let Some(session) = sessions.get_mut(&token) {
        session.ip = Some(ip_address);
        session.user_agent = Some(user_agent);
    }
    Ok(())
}

#[tauri::command]
async fn register_user(state: State<'_, AppState>, mut user: User, password_plain: String) -> Result<i64, String> {
    // Hash password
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
async fn get_finance_overview(state: State<'_, AppState>, token: String) -> Result<FinanceOverview, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_finance_overview().await
}

// --- Product Commands ---

#[tauri::command]
async fn get_products(state: State<'_, AppState>, search: Option<String>, page: Option<i32>, page_size: Option<i32>, token: String) -> Result<serde_json::Value, String> {
    check_auth(&state, &token, vec![]).await?; // Any authenticated
    state.db.read().await.get_products(search, page, page_size).await
}

#[tauri::command]
async fn add_product(state: State<'_, AppState>, product: Product, token: String) -> Result<i64, String> {
    println!("lib.add_product: Attempting to add product '{:?}' with SKU '{:?}'", product.name, product.sku);
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    println!("lib.add_product: User authenticated - ID: {:?}", user.id);
    let db = state.db.read().await;
    println!("lib.add_product: Adding product to database...");
    let id = db.add_product(product.clone()).await.map_err(|e| {
        println!("lib.add_product: Database error - {}", e);
        e
    })?;
    println!("lib.add_product: Product added successfully with ID: {}", id);
    let _ = db.log_activity(user.id, "create".to_string(), "Inventory".to_string(), Some("Product".to_string()), Some(id as i32), Some(format!("Added product: {}", product.name)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_product(state: State<'_, AppState>, product: Product, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_product(product.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Inventory".to_string(), Some("Product".to_string()), product.id.map(|i| i as i32), Some(format!("Updated product: {}", product.name)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_product(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_product(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "Inventory".to_string(), Some("Product".to_string()), Some(id), Some("Deleted product".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
async fn record_sale(state: State<'_, AppState>, sale: Sale, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.record_sale(sale.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Inventory".to_string(), Some("Sale".to_string()), Some(id as i32), Some(format!("Recorded sale of {} units for product {}", sale.quantity, sale.product_id)), None, None).await;
    Ok(id)
}

// --- Supply Chain Commands ---

#[tauri::command]
async fn get_suppliers(state: State<'_, AppState>, token: String) -> Result<Vec<Supplier>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    state.db.read().await.get_suppliers().await
}

#[tauri::command]
async fn add_supplier(state: State<'_, AppState>, supplier: Supplier, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    let id = db.add_supplier(supplier.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "SupplyChain".to_string(), Some("Supplier".to_string()), Some(id as i32), Some(format!("Added supplier: {}", supplier.name)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_supplier(state: State<'_, AppState>, supplier: Supplier, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    db.update_supplier(supplier.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "SupplyChain".to_string(), Some("Supplier".to_string()), supplier.id.map(|i| i as i32), Some(format!("Updated supplier: {}", supplier.name)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_supplier(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_supplier(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "SupplyChain".to_string(), Some("Supplier".to_string()), Some(id), Some("Deleted supplier".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
async fn get_supplier_orders(state: State<'_, AppState>, token: String) -> Result<Vec<SupplierOrder>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    state.db.read().await.get_supplier_orders().await
}

#[tauri::command]
async fn add_supplier_order(state: State<'_, AppState>, order: SupplierOrder, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    let id = db.add_supplier_order(order.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "SupplyChain".to_string(), Some("SupplierOrder".to_string()), Some(id as i32), Some(format!("Added order for supplier: {}", order.supplier_id)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_supplier_order(state: State<'_, AppState>, order: SupplierOrder, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    db.update_supplier_order(order.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "SupplyChain".to_string(), Some("SupplierOrder".to_string()), order.id.map(|i| i as i32), Some(format!("Updated order for supplier: {}", order.supplier_id)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_supplier_order(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    db.delete_supplier_order(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "SupplyChain".to_string(), Some("SupplierOrder".to_string()), Some(id), Some("Deleted order".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
async fn get_product_bom(state: State<'_, AppState>, product_id: i32, token: String) -> Result<BomData, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let (header, lines) = state.db.read().await.get_product_bom(product_id).await?;
    Ok(BomData { header, lines })
}

#[tauri::command]
async fn save_bom(state: State<'_, AppState>, header: BomHeader, lines: Vec<BomLine>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    db.save_bom(header.clone(), lines.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "SupplyChain".to_string(), Some("BOM".to_string()), header.id, Some(format!("Saved BOM for product: {}", header.product_id)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn get_batches(state: State<'_, AppState>, product_id: i32, token: String) -> Result<Vec<InventoryBatch>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    state.db.read().await.get_batches(product_id).await
}

#[tauri::command]
async fn add_batch(state: State<'_, AppState>, batch: InventoryBatch, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    let id = db.add_batch(batch.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Inventory".to_string(), Some("Batch".to_string()), Some(id as i32), Some(format!("Added batch: {}", batch.batch_number)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_batch(state: State<'_, AppState>, batch: InventoryBatch, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    db.update_batch(batch.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Inventory".to_string(), Some("Batch".to_string()), batch.id.map(|i| i as i32), Some(format!("Updated batch: {}", batch.batch_number)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn get_velocity_report(state: State<'_, AppState>, token: String) -> Result<Vec<VelocityReport>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Inventory", "Finance"]).await?;
    state.db.read().await.get_velocity_report().await
}

// --- Employee Commands ---

#[tauri::command]
async fn get_employees(state: State<'_, AppState>, token: String) -> Result<Vec<Employee>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    state.db.read().await.get_employees().await
}

#[tauri::command]
async fn add_employee(state: State<'_, AppState>, employee: Employee, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    let db = state.db.read().await;
    let id = db.add_employee(employee.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "UserManagement".to_string(), Some("Employee".to_string()), Some(id as i32), Some(format!("Added employee: {} {}", employee.first_name, employee.last_name)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_employee(state: State<'_, AppState>, employee: Employee, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    let db = state.db.read().await;
    db.update_employee(employee.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "UserManagement".to_string(), Some("Employee".to_string()), employee.id.map(|i| i as i32), Some(format!("Updated employee: {} {}", employee.first_name, employee.last_name)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_employee(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    let db = state.db.read().await;
    db.delete_employee(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "UserManagement".to_string(), Some("Employee".to_string()), Some(id), Some("Deleted employee".to_string()), None, None).await;
    Ok(())
}

// --- Payment Commands ---

#[tauri::command]
async fn get_payments(state: State<'_, AppState>, token: String) -> Result<Vec<Payment>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_payments().await
}

#[tauri::command]
async fn add_payment(state: State<'_, AppState>, payment: Payment, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    let db = state.db.read().await;
    let id = db.add_payment(payment.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Finance".to_string(), Some("Payment".to_string()), Some(id as i32), Some(format!("Added payment amount: {}", payment.amount)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_payment(state: State<'_, AppState>, payment: Payment, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    let db = state.db.read().await;
    db.update_payment(payment.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Finance".to_string(), Some("Payment".to_string()), payment.id.map(|i| i as i32), Some(format!("Updated payment amount: {}", payment.amount)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_payment(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    let db = state.db.read().await;
    db.delete_payment(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "Finance".to_string(), Some("Payment".to_string()), Some(id), Some("Deleted payment".to_string()), None, None).await;
    Ok(())
}

// --- Task Commands ---

#[tauri::command]
async fn get_tasks(state: State<'_, AppState>, token: String) -> Result<Vec<Task>, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    
    // Check if user is an employee (and not a Manager/CEO)
    if user.role != "CEO" && user.role != "Manager" {
        // If user is an employee, try to find their employee record to get ID
        if let Some(employee) = db.get_employee_by_email(user.email.clone()).await? {
             if let Some(emp_id) = employee.id {
                 return db.get_tasks_by_employee(emp_id as i32).await;
             }
        }
        // If employee record not found or has no ID, return empty list
        return Ok(vec![]);
    }
    
    // CEO/Manager see all tasks
    db.get_tasks().await
}

#[tauri::command]
async fn add_task(state: State<'_, AppState>, task: Task, token: String) -> Result<i64, String> {
    println!("lib.add_task: Adding task '{}' with priority '{}' and status '{}'", task.title, task.priority, task.status);
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    println!("lib.add_task: User {:?} authenticated successfully", user.id);
    let db = state.db.read().await;
    let id = db.add_task(task.clone()).await.map_err(|e| {
        println!("lib.add_task: Database error - {}", e);
        e
    })?;
    println!("lib.add_task: Successfully added task with ID: {}", id);
    let _ = db.log_activity(user.id, "create".to_string(), "TaskManagement".to_string(), Some("Task".to_string()), Some(id as i32), Some(format!("Added task: {}", task.title)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_task(state: State<'_, AppState>, task: Task, token: String) -> Result<(), String> {
    println!("lib.update_task: Updating task '{}' (ID: {:?})", task.title, task.id);
    let user = check_auth(&state, &token, vec![]).await?; // Allow all to call, but we check permission inside
    println!("lib.update_task: User {:?} authenticated successfully", user.id);
    
    // If Manager/CEO, allow full update
    if user.role == "CEO" || user.role == "Manager" {
        println!("lib.update_task: User {:?} is {}, allowing full update", user.id, user.role);
        let db = state.db.read().await;
        db.update_task(task.clone()).await.map_err(|e| {
            println!("lib.update_task: Database error - {}", e);
            e
        })?;
        println!("lib.update_task: Successfully updated task");
        let _ = db.log_activity(user.id, "update".to_string(), "TaskManagement".to_string(), Some("Task".to_string()), task.id.map(|i| i as i32), Some(format!("Updated task: {}", task.title)), None, None).await;
        return Ok(());
    }

    // If Employee, only allow updating status of assigned tasks
    let db = state.db.read().await;
    if let Some(employee) = db.get_employee_by_email(user.email.clone()).await? {
        if let Some(emp_id) = employee.id {
             // Fetch existing task to verify assignment
             let tasks = db.get_tasks_by_employee(emp_id).await?;
             if let Some(existing_task) = tasks.iter().find(|t| t.id == task.id) {
                 // Verify that only status changed, or just allow status update. 
                 let mut task_to_update = existing_task.clone();
                 task_to_update.status = task.status.clone(); // Only allow status change
                 
                 db.update_task(task_to_update).await?;
                 let _ = db.log_activity(user.id, "update_status".to_string(), "TaskManagement".to_string(), Some("Task".to_string()), task.id.map(|i| i as i32), Some(format!("Updated task status: {}", task.status)), None, None).await;
                 return Ok(());
             }
        }
    }
    
    Err("Insufficient permissions to update this task".to_string())
}

#[tauri::command]
async fn delete_task(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_task(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "TaskManagement".to_string(), Some("Task".to_string()), Some(id), Some("Deleted task".to_string()), None, None).await;
    Ok(())
}

// --- Attendance Commands ---

#[tauri::command]
async fn get_attendances(state: State<'_, AppState>, token: String) -> Result<Vec<Attendance>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    state.db.read().await.get_attendances().await
}

#[tauri::command]
async fn clock_in(state: State<'_, AppState>, mut attendance: Attendance, token: String) -> Result<i64, String> {
    println!("lib.clock_in: Attempting to clock in user with token");
    let user = check_auth(&state, &token, vec![]).await?; // Any authenticated user
    println!("lib.clock_in: User {:?} authenticated successfully", user.id);
    let db = state.db.read().await;
    
    if let Some(emp) = db.get_employee_by_email(user.email.clone()).await? {
        attendance.employee_id = emp.id;
        println!("lib.clock_in: Found employee {} for user {:?}", emp.id.unwrap_or(0), user.id);
    } else {
        println!("lib.clock_in: Error - No employee record found for user {:?}", user.id);
        return Err("No employee record found for this user.".to_string());
    }
    
    let id = db.clock_in(attendance.clone()).await.map_err(|e| {
        println!("lib.clock_in: Database error - {}", e);
        e
    })?;
    println!("lib.clock_in: Successfully clocked in with ID: {}", id);
    let _ = db.log_activity(user.id, "clock_in".to_string(), "Attendance".to_string(), Some("Attendance".to_string()), Some(id as i32), Some(format!("Clocked in: {}", attendance.check_in)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn clock_out(state: State<'_, AppState>, mut attendance: Attendance, token: String) -> Result<(), String> {
    println!("lib.clock_out: Attempting to clock out user with token");
    let user = check_auth(&state, &token, vec![]).await?; // Any authenticated user
    println!("lib.clock_out: User {:?} authenticated successfully", user.id);
    let db = state.db.read().await;
    
    if let Some(emp) = db.get_employee_by_email(user.email.clone()).await? {
        attendance.employee_id = emp.id;
        println!("lib.clock_out: Found employee {} for user {:?}", emp.id.unwrap_or(0), user.id);
    } else {
        println!("lib.clock_out: Error - No employee record found for user {:?}", user.id);
        return Err("No employee record found for this user.".to_string());
    }
    
    db.clock_out(attendance.clone()).await.map_err(|e| {
        println!("lib.clock_out: Database error - {}", e);
        e
    })?;
    println!("lib.clock_out: Successfully clocked out");
    let _ = db.log_activity(user.id, "clock_out".to_string(), "Attendance".to_string(), Some("Attendance".to_string()), None, Some(format!("Clocked out: {}", attendance.check_out.unwrap_or_default())), None, None).await;
    Ok(())
}

// --- Dashboard Commands ---

#[tauri::command]
async fn get_dashboard_stats(state: State<'_, AppState>, token: String) -> Result<DashboardStats, String> {
    let user = check_auth(&state, &token, vec![]).await?; // Check auth, get user
    let mut stats = state.db.read().await.get_dashboard_stats().await?;

    // Filter sensitive data based on role
    let role = user.role.as_str();
    if role != "CEO" && role != "Manager" {
        stats.total_employees = 0;
        stats.total_payments_pending = 0;
        stats.total_revenue = 0.0;
    }

    Ok(stats)
}

// --- Reports Commands ---

#[tauri::command]
async fn get_report_summary(state: State<'_, AppState>, token: String) -> Result<ReportSummary, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_report_summary().await
}

#[tauri::command]
async fn get_monthly_cashflow(state: State<'_, AppState>, token: String) -> Result<Vec<ChartDataPoint>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_monthly_cashflow().await
}

// --- Complaint Commands ---

#[tauri::command]
async fn get_complaints(state: State<'_, AppState>, token: String) -> Result<Vec<Complaint>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    state.db.read().await.get_complaints().await
}

#[tauri::command]
async fn submit_complaint(state: State<'_, AppState>, content: String, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec![]).await?; // Authenticated
    let submitted_at = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    
    // Parse content to extract title and description (simple approach)
    let lines: Vec<&str> = content.lines().collect();
    let title = if lines.is_empty() { "Untitled Complaint" } else { lines[0] };
    let description = if lines.len() <= 1 { "" } else { &lines[1..].join("\n") };
    
    let complaint = Complaint {
        id: None,
        title: title.to_string(),
        description: description.to_string(),
        submitted_by_employee_id: None, // Will need to be linked to employee later
        status: "open".to_string(),
        submitted_at: Some(submitted_at),
        resolved_at: None,
        resolution: None,
        resolved_by_user_id: None,
        admin_notes: None,
        is_anonymous: false,
    };
    let db = state.db.read().await;
    let id = db.submit_complaint(complaint).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "HR".to_string(), Some("Complaint".to_string()), Some(id as i32), Some("Submitted complaint".to_string()), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn resolve_complaint(state: State<'_, AppState>, id: i32, status: String, resolution: String, resolved_by: String, admin_notes: Option<String>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    let db = state.db.read().await;
    db.resolve_complaint(id, status.clone(), resolution, resolved_by, admin_notes).await?;
    let _ = db.log_activity(user.id, "resolve".to_string(), "HR".to_string(), Some("Complaint".to_string()), Some(id), Some(format!("Resolved complaint status: {}", status)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_complaint(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    let db = state.db.read().await;
    db.delete_complaint(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "HR".to_string(), Some("Complaint".to_string()), Some(id), Some("Deleted complaint".to_string()), None, None).await;
    Ok(())
}

// --- Tool Commands ---

#[tauri::command]
async fn get_tools(state: State<'_, AppState>, search: Option<String>, page: Option<i32>, page_size: Option<i32>, token: String) -> Result<serde_json::Value, String> {
    check_auth(&state, &token, vec![]).await?; // Any authenticated
    state.db.read().await.get_tools(search, page, page_size).await
}

#[tauri::command]
async fn add_tool(state: State<'_, AppState>, tool: Tool, token: String) -> Result<i64, String> {
    println!("add_tool: Attempting to add tool '{}' of type '{}'", tool.name, tool.type_name);
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    println!("add_tool: User authenticated - ID: {:?}", user.id);
    let db = state.db.read().await;
    println!("add_tool: Adding tool to database...");
    let id = db.add_tool(tool.clone()).await.map_err(|e| {
        println!("add_tool: Database error - {}", e);
        e
    })?;
    println!("add_tool: Tool added successfully with ID: {}", id);
    let _ = db.log_activity(user.id, "create".to_string(), "ResourceManagement".to_string(), Some("Tool".to_string()), Some(id as i32), Some(format!("Added tool: {}", tool.name)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_tool(state: State<'_, AppState>, tool: Tool, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_tool(tool.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "ResourceManagement".to_string(), Some("Tool".to_string()), tool.id, Some(format!("Updated tool: {}", tool.name)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_tool(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_tool(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "ResourceManagement".to_string(), Some("Tool".to_string()), Some(id), Some("Deleted tool".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
async fn assign_tool(state: State<'_, AppState>, tool_id: i32, employee_id: i32, condition: String, notes: Option<String>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let assignment = ToolAssignment {
        id: None,
        tool_id: Some(tool_id),
        employee_id: Some(employee_id),
        assigned_at: Some(chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string()),
        returned_at: None,
        condition_on_assignment: Some(condition.clone()),
        condition_on_return: None,
        notes,
    };
    let db = state.db.read().await;
    db.assign_tool(assignment).await.map(|_| ())?;
    let _ = db.log_activity(user.id, "assign".to_string(), "ResourceManagement".to_string(), Some("Tool".to_string()), Some(tool_id), Some(format!("Assigned to emp: {}", employee_id)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn return_tool(state: State<'_, AppState>, tool_id: i32, condition: String, _notes: Option<String>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.return_tool(tool_id, user.id.unwrap(), condition.clone()).await?;
    let _ = db.log_activity(user.id, "return".to_string(), "ResourceManagement".to_string(), Some("Tool".to_string()), Some(tool_id), Some(format!("Returned tool, condition: {}", condition)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn get_tool_history(state: State<'_, AppState>, tool_id: i32, token: String) -> Result<Vec<ToolAssignment>, String> {
    println!("lib.get_tool_history: Fetching tool history for tool {} with token", tool_id);
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    println!("lib.get_tool_history: User {:?} authenticated successfully", user.id);
    let result = state.db.read().await.get_tool_history(tool_id).await;
    match &result {
        Ok(history) => println!("lib.get_tool_history: Successfully fetched {} history entries", history.len()),
        Err(e) => println!("lib.get_tool_history: Error fetching tool history - {}", e),
    }
    result
}

// --- RBAC & Feature Toggle Commands ---

#[tauri::command]
async fn get_roles(state: State<'_, AppState>, token: String) -> Result<Vec<Role>, String> {
    check_auth(&state, &token, vec![]).await?; // Any authenticated
    state.db.read().await.get_roles().await
}

#[tauri::command]
async fn add_role(state: State<'_, AppState>, name: String, description: Option<String>, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let role = Role {
        id: None,
        name: name.clone(),
        description,
        is_custom: true,
    };
    let db = state.db.read().await;
    let id = db.add_role(role).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "RoleManagement".to_string(), Some("Role".to_string()), Some(id as i32), Some(format!("Added role: {}", name)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn get_permissions(state: State<'_, AppState>, token: String) -> Result<Vec<Permission>, String> {
    check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    state.db.read().await.get_permissions().await
}

#[tauri::command]
async fn get_role_permissions(state: State<'_, AppState>, role_id: i32, token: String) -> Result<Vec<i32>, String> {
    check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let perms = state.db.read().await.get_role_permissions(role_id).await?;
    Ok(perms.into_iter().map(|p| p.id).collect())
}

#[tauri::command]
async fn update_role_permissions(state: State<'_, AppState>, role_id: i32, permission_ids: Vec<i32>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let db = state.db.read().await;
    db.update_role_permissions(role_id, permission_ids.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "RoleManagement".to_string(), Some("RolePermissions".to_string()), Some(role_id), Some(format!("Updated permissions: {:?}", permission_ids)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn get_feature_toggles(state: State<'_, AppState>, token: String) -> Result<Vec<FeatureToggle>, String> {
    check_auth(&state, &token, vec![]).await?; // Any authenticated
    state.db.read().await.get_feature_toggles().await
}

#[tauri::command]
async fn set_feature_toggle(state: State<'_, AppState>, key: String, is_enabled: bool, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let db = state.db.read().await;
    db.set_feature_toggle(key.clone(), is_enabled).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "SystemConfig".to_string(), Some("FeatureToggle".to_string()), None, Some(format!("Set {} to {}", key, is_enabled)), None, None).await;
    Ok(())
}

// --- Setup Commands ---

#[tauri::command]
async fn get_setup_status(state: State<'_, AppState>) -> Result<bool, String> {
    state.db.read().await.get_setup_status().await
}

#[tauri::command]
async fn get_company_name(state: State<'_, AppState>) -> Result<Option<String>, String> {
    state.db.read().await.get_company_name().await
}

#[tauri::command]
async fn check_username(state: State<'_, AppState>, username: String) -> Result<bool, String> {
    state.db.read().await.check_username_exists(username).await
}

#[tauri::command]
async fn complete_setup(state: State<'_, AppState>, company_name: String, admin_name: String, admin_email: String, admin_password: String, admin_username: String, license_key: Option<String>, license_tier: Option<String>) -> Result<(), String> {
    let db = state.db.read().await;
    db.complete_setup(company_name.clone(), admin_name, admin_email, admin_password, admin_username, license_key, license_tier).await?;
    let _ = db.log_activity(None, "setup".to_string(), "SystemConfig".to_string(), Some("System".to_string()), None, Some(format!("Setup completed for {}", company_name)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn activate_simple_license(license_key: String, machine_id: String) -> Result<SimpleLicenseActivationResponse, String> {
    let body = SimpleLicenseRequest { license_key, machine_id };
    simple_license_post("activate/", &body).await
}

#[tauri::command]
async fn validate_simple_license(license_key: String, machine_id: String) -> Result<SimpleLicenseValidationResponse, String> {
    let body = SimpleLicenseRequest { license_key, machine_id };
    simple_license_post("validate/", &body).await
}

#[tauri::command]
async fn check_license_tier(license_key: String, machine_id: String) -> Result<LicenseCheckResult, String> {
    let trimmed = license_key.trim();

    if trimmed.is_empty() {
        return Ok(LicenseCheckResult {
            tier: "single".to_string(),
            valid: true,
            message: Some("Single user mode (no license key required)".to_string()),
            error_code: None,
        });
    }

    if trimmed == "0002" {
        return Ok(LicenseCheckResult {
            tier: "professional".to_string(),
            valid: true,
            message: Some("Test Professional license key".to_string()),
            error_code: None,
        });
    }

    if trimmed == "0004" {
        return Ok(LicenseCheckResult {
            tier: "enterprise".to_string(),
            valid: true,
            message: Some("Test Enterprise license key".to_string()),
            error_code: None,
        });
    }

    let body = SimpleLicenseRequest {
        license_key: trimmed.to_string(),
        machine_id: machine_id.clone(),
    };

    let activation_res = simple_license_post::<SimpleLicenseActivationResponse>("activate/", &body).await;

    match activation_res {
        Ok(act_res) => {
            if !act_res.success {
                let error_code = act_res.error_code.clone();
                if error_code.as_deref() == Some("ALREADY_ACTIVATED") {
                } else {
                    return Ok(LicenseCheckResult {
                        tier: "single".to_string(),
                        valid: false,
                        message: act_res.error.or(Some("Activation failed".to_string())),
                        error_code,
                    });
                }
            }
        }
        Err(_) => {
        }
    }

    let validate_body = SimpleLicenseRequest {
        license_key: trimmed.to_string(),
        machine_id,
    };
    
    let res = simple_license_post::<SimpleLicenseValidationResponse>("validate/", &validate_body).await?;

    if res.valid {
        let tier = res
            .license_data
            .as_ref()
            .and_then(|d| d.get("product_name"))
            .and_then(|v| v.as_str())
            .map(|name| {
                let lower = name.to_lowercase();
                if lower.contains("enterprise") {
                    "enterprise".to_string()
                } else {
                    "professional".to_string()
                }
            })
            .unwrap_or_else(|| "professional".to_string());

        Ok(LicenseCheckResult {
            tier,
            valid: true,
            message: res.message.or(Some("License is valid".to_string())),
            error_code: None,
        })
    } else {
        Ok(LicenseCheckResult {
            tier: "single".to_string(),
            valid: false,
            message: res.message.or(res.error).or(Some("License validation failed".to_string())),
            error_code: res.error_code,
        })
    }
}

#[tauri::command]
async fn get_active_db_type(state: State<'_, AppState>) -> Result<String, String> {
    Ok(state.db.read().await.get_type())
}

// --- License Management Commands ---

#[tauri::command]
async fn get_license_info(state: State<'_, AppState>, token: String) -> Result<LicenseInfo, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_license_info().await
}

#[tauri::command]
async fn update_license_info(state: State<'_, AppState>, license_info: LicenseInfo, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO"]).await?;
    state.db.read().await.update_license_info(license_info.clone()).await?;
    let _ = state.db.read().await.log_activity(user.id, "update".to_string(), "License".to_string(), Some("LicenseInfo".to_string()), None, Some(format!("Updated license to tier: {}", license_info.tier)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn get_license_limits(state: State<'_, AppState>, token: String) -> Result<LicenseLimits, String> {
    check_auth(&state, &token, vec![]).await?;
    let license_info = state.db.read().await.get_license_info().await?;
    Ok(LicenseLimits::from_tier(&license_info.tier))
}

#[derive(Serialize, Deserialize)]
struct LimitCheckResult {
    allowed: bool,
    current: i32,
    limit: i32,
    message: String,
}

#[tauri::command]
async fn check_user_limit(state: State<'_, AppState>, token: String) -> Result<LimitCheckResult, String> {
    check_auth(&state, &token, vec![]).await?;
    let license_info = state.db.read().await.get_license_info().await?;
    let limits = LicenseLimits::from_tier(&license_info.tier);
    let current = state.db.read().await.get_user_count().await?;
    
    if limits.max_users == -1 {
        return Ok(LimitCheckResult { allowed: true, current, limit: -1, message: "Unlimited".to_string() });
    }
    
    let allowed = current < limits.max_users;
    let message = if !allowed {
        format!("User limit ({}) reached. Please upgrade your license.", limits.max_users)
    } else {
        format!("{} of {} users", current, limits.max_users)
    };
    
    Ok(LimitCheckResult { allowed, current, limit: limits.max_users, message })
}

#[tauri::command]
async fn check_employee_limit(state: State<'_, AppState>, token: String) -> Result<LimitCheckResult, String> {
    check_auth(&state, &token, vec![]).await?;
    let license_info = state.db.read().await.get_license_info().await?;
    let limits = LicenseLimits::from_tier(&license_info.tier);
    let current = state.db.read().await.get_employee_count().await?;
    
    if limits.max_employees == 0 {
        return Ok(LimitCheckResult { allowed: false, current, limit: 0, message: "Employees not available in your tier".to_string() });
    }
    
    if limits.max_employees == -1 {
        return Ok(LimitCheckResult { allowed: true, current, limit: -1, message: "Unlimited".to_string() });
    }
    
    let allowed = current < limits.max_employees;
    let message = if !allowed {
        format!("Employee limit ({}) reached. Please upgrade your license.", limits.max_employees)
    } else {
        format!("{} of {} employees", current, limits.max_employees)
    };
    
    Ok(LimitCheckResult { allowed, current, limit: limits.max_employees, message })
}

#[tauri::command]
async fn check_inventory_limit(state: State<'_, AppState>, token: String) -> Result<LimitCheckResult, String> {
    check_auth(&state, &token, vec![]).await?;
    let license_info = state.db.read().await.get_license_info().await?;
    let limits = LicenseLimits::from_tier(&license_info.tier);
    let current = state.db.read().await.get_product_count().await?;
    
    if limits.max_items == -1 {
        return Ok(LimitCheckResult { allowed: true, current, limit: -1, message: "Unlimited".to_string() });
    }
    
    let allowed = current < limits.max_items;
    let message = if !allowed {
        format!("Inventory limit ({}) reached. Please upgrade your license.", limits.max_items)
    } else {
        format!("{} of {} items", current, limits.max_items)
    };
    
    Ok(LimitCheckResult { allowed, current, limit: limits.max_items, message })
}

#[tauri::command]
async fn check_service_limit(state: State<'_, AppState>, token: String) -> Result<LimitCheckResult, String> {
    check_auth(&state, &token, vec![]).await?;
    let license_info = state.db.read().await.get_license_info().await?;
    let limits = LicenseLimits::from_tier(&license_info.tier);
    let current = state.db.read().await.get_service_count().await?;
    
    if limits.max_services == -1 {
        return Ok(LimitCheckResult { allowed: true, current, limit: -1, message: "Unlimited".to_string() });
    }
    
    let allowed = current < limits.max_services;
    let message = if !allowed {
        format!("Service limit ({}) reached. Please upgrade your license.", limits.max_services)
    } else {
        format!("{} of {} services", current, limits.max_services)
    };
    
    Ok(LimitCheckResult { allowed, current, limit: limits.max_services, message })
}

#[tauri::command]
async fn check_tool_limit(state: State<'_, AppState>, token: String) -> Result<LimitCheckResult, String> {
    check_auth(&state, &token, vec![]).await?;
    let license_info = state.db.read().await.get_license_info().await?;
    let limits = LicenseLimits::from_tier(&license_info.tier);
    let current = state.db.read().await.get_tool_count().await?;
    
    if limits.max_tools == 0 {
        return Ok(LimitCheckResult { allowed: false, current, limit: 0, message: "Tools not available in your tier".to_string() });
    }
    
    if limits.max_tools == -1 {
        return Ok(LimitCheckResult { allowed: true, current, limit: -1, message: "Unlimited".to_string() });
    }
    
    let allowed = current < limits.max_tools;
    let message = if !allowed {
        format!("Tool limit ({}) reached. Please upgrade your license.", limits.max_tools)
    } else {
        format!("{} of {} tools", current, limits.max_tools)
    };
    
    Ok(LimitCheckResult { allowed, current, limit: limits.max_tools, message })
}

#[tauri::command]
async fn check_client_limit(state: State<'_, AppState>, token: String) -> Result<LimitCheckResult, String> {
    check_auth(&state, &token, vec![]).await?;
    let license_info = state.db.read().await.get_license_info().await?;
    let limits = LicenseLimits::from_tier(&license_info.tier);
    let current = state.db.read().await.get_client_count().await?;
    
    if limits.max_clients == -1 {
        return Ok(LimitCheckResult { allowed: true, current, limit: -1, message: "Unlimited".to_string() });
    }
    
    let allowed = current < limits.max_clients;
    let message = if !allowed {
        format!("Client limit ({}) reached. Please upgrade your license.", limits.max_clients)
    } else {
        format!("{} of {} clients", current, limits.max_clients)
    };
    
    Ok(LimitCheckResult { allowed, current, limit: limits.max_clients, message })
}

#[tauri::command]
async fn check_project_limit(state: State<'_, AppState>, token: String) -> Result<LimitCheckResult, String> {
    check_auth(&state, &token, vec![]).await?;
    let license_info = state.db.read().await.get_license_info().await?;
    let limits = LicenseLimits::from_tier(&license_info.tier);
    let current = state.db.read().await.get_project_count().await?;
    
    if limits.max_projects == -1 {
        return Ok(LimitCheckResult { allowed: true, current, limit: -1, message: "Unlimited".to_string() });
    }
    
    let allowed = current < limits.max_projects;
    let message = if !allowed {
        format!("Project limit ({}) reached. Please upgrade your license.", limits.max_projects)
    } else {
        format!("{} of {} projects", current, limits.max_projects)
    };
    
    Ok(LimitCheckResult { allowed, current, limit: limits.max_projects, message })
}

// --- Business Configuration Commands ---

#[tauri::command]
async fn get_business_configuration(state: State<'_, AppState>, token: String) -> Result<Option<BusinessConfiguration>, String> {
    check_auth(&state, &token, vec![]).await?; // Any authenticated user can read
    state.db.read().await.get_business_configuration().await
}

#[tauri::command]
async fn save_business_configuration(state: State<'_, AppState>, config: BusinessConfiguration, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.save_business_configuration(config.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "BusinessConfig".to_string(), Some("BusinessConfiguration".to_string()), Some(id as i32), Some(format!("Saved business configuration: {} - {}", config.business_type, config.company_name.clone().unwrap_or_default())), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_business_configuration(state: State<'_, AppState>, config: BusinessConfiguration, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_business_configuration(config.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "BusinessConfig".to_string(), Some("BusinessConfiguration".to_string()), config.id, Some(format!("Updated business configuration: {} - {}", config.business_type, config.company_name.clone().unwrap_or_default())), None, None).await;
    Ok(())
}

// --- Service Management Commands ---

#[tauri::command]
async fn get_services(state: State<'_, AppState>, token: String) -> Result<Vec<Service>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_services().await
}

#[tauri::command]
async fn add_service(state: State<'_, AppState>, service: Service, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_service(service.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Services".to_string(), Some("Service".to_string()), Some(id as i32), Some(format!("Added service: {}", service.name)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_service(state: State<'_, AppState>, service: Service, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_service(service.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Services".to_string(), Some("Service".to_string()), service.id, Some(format!("Updated service: {}", service.name)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_service(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_service(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "Services".to_string(), Some("Service".to_string()), Some(id), Some("Deleted service".to_string()), None, None).await;
    Ok(())
}

// --- Client Management Commands ---

#[tauri::command]
async fn get_clients(state: State<'_, AppState>, token: String) -> Result<Vec<Client>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_clients().await
}

#[tauri::command]
async fn add_client(state: State<'_, AppState>, client: Client, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_client(client.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Clients".to_string(), Some("Client".to_string()), Some(id as i32), Some(format!("Added client: {}", client.company_name)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_client(state: State<'_, AppState>, client: Client, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_client(client.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Clients".to_string(), Some("Client".to_string()), client.id, Some(format!("Updated client: {}", client.company_name)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_client(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_client(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "Clients".to_string(), Some("Client".to_string()), Some(id), Some("Deleted client".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
async fn get_client_by_id(state: State<'_, AppState>, id: i32, token: String) -> Result<Option<Client>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_client_by_id(id).await
}

// --- Sales Order Commands ---

#[tauri::command]
async fn get_sales_orders(state: State<'_, AppState>, token: String) -> Result<Vec<SalesOrder>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance", "Inventory"]).await?;
    state.db.read().await.get_sales_orders().await
}

#[tauri::command]
async fn get_sales_order(state: State<'_, AppState>, id: i32, token: String) -> Result<Option<SalesOrder>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance", "Inventory"]).await?;
    state.db.read().await.get_sales_order(id).await
}

#[tauri::command]
async fn create_sales_order(state: State<'_, AppState>, mut order: SalesOrder, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    // Always stamp creator on backend for integrity.
    order.created_by_user_id = user.id;

    let db = state.db.read().await;
    let id = db.create_sales_order(order.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Sales".to_string(), Some("SalesOrder".to_string()), Some(id as i32), Some(format!("Created Sales Order for Client: {:?}", order.client_id)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn ship_sales_order(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    db.ship_sales_order(id).await?;
    let _ = db.log_activity(user.id, "ship".to_string(), "Sales".to_string(), Some("SalesOrder".to_string()), Some(id), Some("Shipped Sales Order".to_string()), None, None).await;
    Ok(())
}

// --- Time Tracking Commands ---

#[tauri::command]
async fn get_time_entries(state: State<'_, AppState>, employee_id: Option<i32>, client_id: Option<i32>, project_id: Option<i32>, token: String) -> Result<Vec<TimeEntry>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_time_entries(employee_id, client_id, project_id).await
}

#[tauri::command]
async fn add_time_entry(state: State<'_, AppState>, entry: TimeEntry, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    let id = db.add_time_entry(entry.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "TimeTracking".to_string(), Some("TimeEntry".to_string()), Some(id as i32), Some(format!("Added time entry for client {:?} on {}", entry.client_id, entry.start_time)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_time_entry(state: State<'_, AppState>, entry: TimeEntry, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    db.update_time_entry(entry.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "TimeTracking".to_string(), Some("TimeEntry".to_string()), entry.id, Some("Updated time entry".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_time_entry(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    db.delete_time_entry(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "TimeTracking".to_string(), Some("TimeEntry".to_string()), Some(id), Some("Deleted time entry".to_string()), None, None).await;
    Ok(())
}

// --- Service Contract Commands ---

#[tauri::command]
async fn get_service_contracts(state: State<'_, AppState>, client_id: Option<i32>, token: String) -> Result<Vec<ServiceContract>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_service_contracts(client_id).await
}

#[tauri::command]
async fn add_service_contract(state: State<'_, AppState>, contract: ServiceContract, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_service_contract(contract.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "ServiceContracts".to_string(), Some("ServiceContract".to_string()), Some(id as i32), Some(format!("Added contract: {}", contract.title)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_service_contract(state: State<'_, AppState>, contract: ServiceContract, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_service_contract(contract.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "ServiceContracts".to_string(), Some("ServiceContract".to_string()), contract.id, Some(format!("Updated contract: {}", contract.title)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_service_contract(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_service_contract(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "ServiceContracts".to_string(), Some("ServiceContract".to_string()), Some(id), Some("Deleted contract".to_string()), None, None).await;
    Ok(())
}

// --- Quote Commands ---

#[tauri::command]
async fn get_quotes(state: State<'_, AppState>, client_id: Option<i32>, token: String) -> Result<Vec<Quote>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_quotes(client_id).await
}

#[tauri::command]
async fn add_quote(state: State<'_, AppState>, quote: Quote, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_quote(quote.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Quotes".to_string(), Some("Quote".to_string()), Some(id as i32), Some(format!("Added quote: {}", quote.quote_number)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_quote(state: State<'_, AppState>, quote: Quote, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_quote(quote.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Quotes".to_string(), Some("Quote".to_string()), quote.id, Some(format!("Updated quote: {}", quote.quote_number)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_quote(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_quote(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "Quotes".to_string(), Some("Quote".to_string()), Some(id), Some("Deleted quote".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
async fn get_quote_items(state: State<'_, AppState>, quote_id: i32, token: String) -> Result<Vec<QuoteItem>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_quote_items(quote_id).await
}

#[tauri::command]
async fn add_quote_item(state: State<'_, AppState>, item: QuoteItem, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_quote_item(item.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Quotes".to_string(), Some("QuoteItem".to_string()), Some(id as i32), Some(format!("Added quote item: {}", item.description)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_quote_item(state: State<'_, AppState>, item: QuoteItem, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_quote_item(item.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Quotes".to_string(), Some("QuoteItem".to_string()), item.id, Some(format!("Updated quote item: {}", item.description)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_quote_item(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_quote_item(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "Quotes".to_string(), Some("QuoteItem".to_string()), Some(id), Some("Deleted quote item".to_string()), None, None).await;
    Ok(())
}

// --- Audit Log Commands ---

#[tauri::command]
async fn get_audit_logs(state: State<'_, AppState>, page: Option<i32>, page_size: Option<i32>, user_id: Option<i32>, action: Option<String>, category: Option<String>, date_from: Option<String>, date_to: Option<String>, token: String) -> Result<Vec<AuditLog>, String> {
    check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    state.db.read().await.get_audit_logs(page, page_size, user_id, action, category, date_from, date_to).await
}

#[tauri::command]
async fn export_audit_logs(state: State<'_, AppState>, token: String) -> Result<String, String> {
    check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let logs = state.db.read().await.get_audit_logs(None, None, None, None, None, None, None).await?;
    
    // Generate CSV
    let mut wtr = csv::Writer::from_writer(vec![]);
    wtr.write_record(&["ID", "User ID", "User Name", "Action", "Category", "Entity", "Entity ID", "Details", "IP Address", "User Agent", "Timestamp"]).map_err(|e| e.to_string())?;
    
    for log in logs {
        wtr.write_record(&[
            log.id.map(|i| i.to_string()).unwrap_or_default(),
            log.user_id.map(|i| i.to_string()).unwrap_or_default(),
            log.user_name.unwrap_or_default(),
            log.action,
            log.category.unwrap_or_default(),
            log.entity,
            log.entity_id.map(|i| i.to_string()).unwrap_or_default(),
            log.details.unwrap_or_default(),
            log.ip_address.unwrap_or_default(),
            log.user_agent.unwrap_or_default(),
            log.created_at.unwrap_or_default(),
        ]).map_err(|e| e.to_string())?;
    }
    
    let data = String::from_utf8(wtr.into_inner().map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    Ok(data)
}

// --- Dashboard Config Commands ---

#[tauri::command]
async fn get_dashboard_configs(state: State<'_, AppState>, user_id: i32, token: String) -> Result<Vec<DashboardConfig>, String> {
    check_auth(&state, &token, vec![]).await?; // Any authenticated
    let configs = state.db.read().await.get_dashboard_configs().await?;
    Ok(configs.into_iter().filter(|c| c.user_id == Some(user_id)).collect())
}

#[tauri::command]
async fn save_dashboard_config(state: State<'_, AppState>, config: DashboardConfig, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec![]).await?; // Any authenticated
    let db = state.db.read().await;
    db.save_dashboard_config(config.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Dashboard".to_string(), Some("DashboardConfig".to_string()), config.id, Some(format!("Saved config: {}", config.name)), None, None).await;
    Ok(1)
}

// --- Project Management Commands ---

#[tauri::command]
async fn get_projects(state: State<'_, AppState>, token: String) -> Result<Vec<Project>, String> {
    check_auth(&state, &token, vec![]).await?; // Any authenticated
    state.db.read().await.get_projects().await
}

#[tauri::command]
async fn get_project_profitability(state: State<'_, AppState>, project_id: i32, token: String) -> Result<ProjectProfitability, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_project_profitability(project_id).await
}

#[tauri::command]
async fn add_project(state: State<'_, AppState>, project: Project, token: String) -> Result<i64, String> {
    println!("add_project: Attempting to add project '{}' with status '{}'", project.name, project.status);
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    println!("add_project: User authenticated - ID: {:?}", user.id);
    let db = state.db.read().await;
    println!("add_project: Adding project to database...");
    let id = db.add_project(project.clone()).await.map_err(|e| {
        println!("add_project: Database error - {}", e);
        e
    })?;
    println!("add_project: Project added successfully with ID: {}", id);
    let _ = db.log_activity(user.id, "create".to_string(), "ProjectManagement".to_string(), Some("Project".to_string()), Some(id as i32), Some(format!("Added project: {}", project.name)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_project(state: State<'_, AppState>, project: Project, token: String) -> Result<(), String> {
    println!("update_project: Attempting to update project '{}' (ID: {:?})", project.name, project.id);
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    println!("update_project: User authenticated - ID: {:?}", user.id);
    let db = state.db.read().await;
    println!("update_project: Updating project in database...");
    db.update_project(project.clone()).await.map_err(|e| {
        println!("update_project: Database error - {}", e);
        e
    })?;
    println!("update_project: Project updated successfully");
    let _ = db.log_activity(user.id, "update".to_string(), "ProjectManagement".to_string(), Some("Project".to_string()), project.id, Some(format!("Updated project: {}", project.name)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn get_project_tasks(state: State<'_, AppState>, project_id: i32, token: String) -> Result<Vec<ProjectTask>, String> {
    check_auth(&state, &token, vec![]).await?; // Any authenticated
    state.db.read().await.get_project_tasks(project_id).await
}

#[tauri::command]
async fn add_project_task(state: State<'_, AppState>, task: ProjectTask, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec![]).await?; // Any authenticated
    let db = state.db.read().await;
    if let (Some(pid), Some(emp_id)) = (task.project_id, task.assigned_to) {
        let assigns = db.get_project_assignments(pid).await?;
        let allowed = assigns.iter().any(|a| a.employee_id == emp_id);
        if !allowed {
            return Err("Assigned employee is not part of this project".into());
        }
    }
    let id = db.add_project_task(task.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "ProjectManagement".to_string(), Some("ProjectTask".to_string()), Some(id as i32), Some(format!("Added task: {}", task.name)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_project_task(state: State<'_, AppState>, task: ProjectTask, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec![]).await?; // Any authenticated
    let db = state.db.read().await;
    if let (Some(pid), Some(emp_id)) = (task.project_id, task.assigned_to) {
        let assigns = db.get_project_assignments(pid).await?;
        let allowed = assigns.iter().any(|a| a.employee_id == emp_id);
        if !allowed {
            return Err("Assigned employee is not part of this project".into());
        }
    }
    db.update_project_task(task.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "ProjectManagement".to_string(), Some("ProjectTask".to_string()), task.id, Some(format!("Updated task: {}", task.name)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_project_task(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec![]).await?; // Any authenticated
    let db = state.db.read().await;
    db.delete_project_task(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "ProjectManagement".to_string(), Some("ProjectTask".to_string()), Some(id), Some("Deleted task".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_project(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let (ip, ua) = get_client_info(&state, &token).await;
    let db = state.db.read().await;
    db.delete_project(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "ProjectManagement".to_string(), Some("Project".to_string()), Some(id), Some("Deleted project".to_string()), ip, ua).await;
    Ok(())
}

// --- Project Timeline Commands ---

#[tauri::command]
async fn get_project_timeline(state: State<'_, AppState>, project_id: i32, token: String) -> Result<ProjectTimeline, String> {
    check_auth(&state, &token, vec![]).await?; // Any authenticated
    state.db.read().await.get_project_timeline(project_id).await
}

#[tauri::command]
async fn add_project_phase(state: State<'_, AppState>, phase: ProjectPhase, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_project_phase(phase.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "ProjectManagement".to_string(), Some("ProjectPhase".to_string()), Some(id as i32), Some(format!("Added phase: {} to project {}", phase.name, phase.project_id)), None, None).await;
    Ok(id.into())
}

#[tauri::command]
async fn update_project_phase(state: State<'_, AppState>, phase: ProjectPhase, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_project_phase(phase.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "ProjectManagement".to_string(), Some("ProjectPhase".to_string()), phase.id, Some(format!("Updated phase: {}", phase.name)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_project_phase(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_project_phase(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "ProjectManagement".to_string(), Some("ProjectPhase".to_string()), Some(id), Some("Deleted phase".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
async fn add_project_milestone(state: State<'_, AppState>, milestone: ProjectMilestone, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_project_milestone(milestone.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "ProjectManagement".to_string(), Some("ProjectMilestone".to_string()), Some(id as i32), Some(format!("Added milestone: {} to project {}", milestone.name, milestone.project_id)), None, None).await;
    Ok(id.into())
}

#[tauri::command]
async fn update_project_milestone(state: State<'_, AppState>, milestone: ProjectMilestone, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_project_milestone(milestone.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "ProjectManagement".to_string(), Some("ProjectMilestone".to_string()), milestone.id, Some(format!("Updated milestone: {}", milestone.name)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn delete_project_milestone(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_project_milestone(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "ProjectManagement".to_string(), Some("ProjectMilestone".to_string()), Some(id), Some("Deleted milestone".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
async fn assign_project_employee(state: State<'_, AppState>, project_id: i32, employee_id: i32, role: String, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.assign_project_employee(project_id, employee_id, role.clone()).await?;
    let _ = db.log_activity(user.id, "assign".to_string(), "ProjectManagement".to_string(), Some("ProjectAssignment".to_string()), Some(project_id), Some(format!("Assigned emp {} as {}", employee_id, role)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn get_project_assignments(state: State<'_, AppState>, project_id: i32, token: String) -> Result<Vec<ProjectAssignment>, String> {
    check_auth(&state, &token, vec![]).await?; // Any authenticated
    state.db.read().await.get_project_assignments(project_id).await
}

#[tauri::command]
async fn get_all_project_assignments(state: State<'_, AppState>, token: String) -> Result<Vec<ProjectAssignment>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.get_all_project_assignments().await
}

#[tauri::command]
async fn remove_project_assignment(state: State<'_, AppState>, project_id: i32, employee_id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.remove_project_assignment(project_id, employee_id).await?;
    let _ = db.log_activity(user.id, "remove_assignment".to_string(), "ProjectManagement".to_string(), Some("ProjectAssignment".to_string()), Some(project_id), Some(format!("Removed emp {} from project", employee_id)), None, None).await;
    Ok(())
}

// --- Finance Commands ---

#[tauri::command]
async fn get_accounts(state: State<'_, AppState>, token: String) -> Result<Vec<Account>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_accounts().await
}

#[tauri::command]
async fn add_account(state: State<'_, AppState>, account: Account, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    let db = state.db.read().await;
    let id = db.add_account(account.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Finance".to_string(), Some("Account".to_string()), Some(id as i32), Some(format!("Added account: {}", account.name)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn get_invoices(state: State<'_, AppState>, token: String) -> Result<Vec<Invoice>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_invoices().await
}

#[tauri::command]
async fn create_invoice(state: State<'_, AppState>, invoice: Invoice, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    let db = state.db.read().await;
    let id = db.create_invoice(invoice.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Finance".to_string(), Some("Invoice".to_string()), Some(id as i32), Some(format!("Created invoice for: {}", invoice.customer_name)), None, None).await;
    Ok(id)
}

// --- Integration Commands ---

#[tauri::command]
async fn get_integrations(state: State<'_, AppState>, token: String) -> Result<Vec<Integration>, String> {
    check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    state.db.read().await.get_integrations().await
}

#[tauri::command]
async fn toggle_integration(state: State<'_, AppState>, id: i32, is_connected: bool, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let db = state.db.read().await;
    db.toggle_integration(id, is_connected).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "SystemConfig".to_string(), Some("Integration".to_string()), Some(id), Some(format!("Toggled integration: {}", is_connected)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn configure_integration(state: State<'_, AppState>, id: i32, api_key: Option<String>, config_json: Option<String>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let db = state.db.read().await;
    db.configure_integration(id, api_key, config_json).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "SystemConfig".to_string(), Some("Integration".to_string()), Some(id), Some("Configured integration".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
async fn seed_demo_data(state: State<'_, AppState>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let db = state.db.read().await;
    db.seed_demo_data().await?;
    let _ = db.log_activity(user.id, "create".to_string(), "SystemConfig".to_string(), Some("DemoData".to_string()), None, Some("Seeded demo data".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
async fn save_db_config(app: tauri::AppHandle, state: State<'_, AppState>, config: DbConfig) -> Result<(), String> {
    let app_dir = crate::app_data_dir(&app);
    let mut cfg = config.clone();
    if let db::config::DbType::Local = cfg.db_type {
        let input = if cfg.connection_string.trim().is_empty() { None } else { Some(cfg.connection_string.clone()) };
        let conn = setup::local::ensure_local_db(&app, input).await
            .map_err(|e| e.to_string())?;
        cfg.connection_string = conn;
    }
    cfg.connection_string = add_connect_timeout(&cfg.connection_string);
    cfg.save(&app_dir)?;

    let new_db: Box<dyn Database + Send + Sync> = match cfg.db_type {
        db::config::DbType::Embedded => {
            println!("Initializing Embedded DB...");
            let conn = setup::embedded::start_embedded_postgres(&app).await.map_err(|e| e.to_string())?;
            cfg.connection_string = conn.clone();
            
            let conn_clone = conn.clone();
            db::postgres_init::init_db(&conn_clone).await
            .map_err(|e| format!("Init DB failed: {:?}", e))?;

            let pg_db = PostgresDatabase::new(&conn).map_err(|e| e.to_string())?;
            Box::new(pg_db)
        }
        db::config::DbType::Local | db::config::DbType::Cloud => {
             let conn = add_connect_timeout(&cfg.connection_string);
             println!("Initializing DB connection to: {}", conn);
             
             let conn_clone = conn.clone();
             db::postgres_init::init_db(&conn_clone).await
             .map_err(|e| format!("Init DB failed: {:?}", e))?;

             let pg_db = PostgresDatabase::new(&conn).map_err(|e| e.to_string())?;
             Box::new(pg_db)
        }
    };
    
    *state.db.write().await = new_db;
    
    Ok(())
}

#[tauri::command]
async fn ensure_local_db(app: tauri::AppHandle, connection_string: Option<String>) -> Result<String, String> {
    setup::local::ensure_local_db(&app, connection_string).await
}

#[tauri::command]
async fn cleanup_local_db(app: tauri::AppHandle) -> Result<(), String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || setup::local::cleanup_local_db(&handle))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn check_embedded_pg_available(app: tauri::AppHandle) -> Result<bool, String> {
    Ok(setup::embedded::embedded_available(&app))
}

#[tauri::command]
fn check_postgres_installed() -> Result<bool, String> {
    Ok(setup::local::postgres_installed())
}

#[tauri::command]
fn exit_app(app: tauri::AppHandle) -> Result<(), String> {
    app.exit(0);
    Ok(())
}

#[tauri::command]
async fn get_all_invites(state: State<'_, AppState>, token: String) -> Result<Vec<Invite>, String> {
    let _ = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.get_invites().await
}

#[tauri::command]
async fn toggle_invite_status(state: State<'_, AppState>, token: String, invite_id: i32, is_active: bool) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.toggle_invite_status(invite_id, is_active).await?;
    
    // Log activity
    let _ = db.log_activity(user.id, "toggle_invite".to_string(), "UserManagement".to_string(), Some("Invite".to_string()), Some(invite_id), Some(format!("New Status: {}", is_active)), None, None).await;
    
    Ok(())
}

#[tauri::command]
async fn reset_database(state: State<'_, AppState>, token: String) -> Result<(), String> {
    let _ = check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let db = state.db.read().await;
    db.reset_database().await?;
    
    // Clear all sessions to invalidate current tokens
    let mut sessions = state.sessions.write().await;
    sessions.clear();
    
    Ok(())
}

// ERP - General Ledger
#[tauri::command]
async fn get_gl_accounts(state: State<'_, AppState>, token: String) -> Result<Vec<GlAccount>, String> {
    check_auth(&state, &token, vec!["CEO", "Finance"]).await?;
    state.db.read().await.get_gl_accounts().await
}

#[tauri::command]
async fn add_gl_account(state: State<'_, AppState>, account: GlAccount, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Finance"]).await?;
    let db = state.db.read().await;
    let id = db.add_gl_account(account.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Finance".to_string(), Some("GlAccount".to_string()), Some(id as i32), Some(format!("Added GL Account: {}", account.code)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn get_gl_entries(state: State<'_, AppState>, start_date: Option<String>, end_date: Option<String>, token: String) -> Result<Vec<GlEntry>, String> {
    check_auth(&state, &token, vec!["CEO", "Finance"]).await?;
    state.db.read().await.get_gl_entries(start_date, end_date).await
}

#[tauri::command]
async fn add_gl_entry(state: State<'_, AppState>, entry: GlEntry, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Finance"]).await?;
    let db = state.db.read().await;
    let id = db.add_gl_entry(entry.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Finance".to_string(), Some("GlEntry".to_string()), Some(id as i32), Some(format!("Added Journal Entry: {}", entry.description.clone().unwrap_or_default())), None, None).await;
    Ok(id)
}

// ERP - Purchase Orders
#[tauri::command]
async fn get_purchase_orders(state: State<'_, AppState>, token: String) -> Result<Vec<PurchaseOrder>, String> {
    check_auth(&state, &token, vec!["CEO", "Finance", "Inventory"]).await?;
    state.db.read().await.get_purchase_orders().await
}

#[tauri::command]
async fn get_purchase_order(state: State<'_, AppState>, id: i32, token: String) -> Result<Option<PurchaseOrder>, String> {
    check_auth(&state, &token, vec!["CEO", "Finance", "Inventory"]).await?;
    state.db.read().await.get_purchase_order(id).await
}

#[tauri::command]
async fn create_purchase_order(state: State<'_, AppState>, po: PurchaseOrder, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Finance", "Inventory"]).await?;
    let mut po = po;
    po.created_by_user_id = user.id; // Enforce current user
    let db = state.db.read().await;
    let id = db.create_purchase_order(po.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "SupplyChain".to_string(), Some("PurchaseOrder".to_string()), Some(id as i32), Some(format!("Created PO for Supplier: {:?}", po.supplier_id)), None, None).await;
    Ok(id)
}

#[tauri::command]
async fn update_purchase_order_status(state: State<'_, AppState>, id: i32, status: String, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Finance", "Inventory"]).await?;
    let db = state.db.read().await;
    db.update_purchase_order_status(id, status.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "SupplyChain".to_string(), Some("PurchaseOrder".to_string()), Some(id), Some(format!("Updated Status: {}", status)), None, None).await;
    Ok(())
}

#[tauri::command]
async fn receive_purchase_order(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Inventory"]).await?;
    let db = state.db.read().await;
    db.receive_purchase_order(id).await?;
    let _ = db.log_activity(user.id, "receive".to_string(), "SupplyChain".to_string(), Some("PurchaseOrder".to_string()), Some(id), Some("Received PO (Goods Receipt)".to_string()), None, None).await;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    dotenv::dotenv().ok();
    
    // Initialize security system
    // In release builds, use the developer key from environment or generate secure mode
    let release_mode = !cfg!(debug_assertions);
    let developer_key = std::env::var("DEVELOPER_KEY")
        .unwrap_or_else(|_| "default_dev_key_change_in_production".to_string());
    
    if let Err(e) = security::initialize_security(&developer_key, release_mode) {
        eprintln!("Security initialization warning: {}", e);
    }
    
    // In release mode, enable additional protections
    if release_mode {
        // In release builds, panic messages are already minimized
        // The binary is compiled without debug info for security
    }
    
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            println!("Starting application setup hook...");
            let app_handle = app.handle();
            let app_data_dir = crate::app_data_dir(&app_handle);
            
            if !app_data_dir.exists() {
                std::fs::create_dir_all(&app_data_dir).expect("failed to create app data dir");
            }
            
            let db: Box<dyn Database + Send + Sync>;
            
            // Check if config exists
            if let Some(mut config) = DbConfig::load(&app_data_dir) {
                println!("Loaded DB config: {:?}", config);
                 
                 let conn = if config.db_type == db::config::DbType::Embedded {
                    println!("Starting embedded Postgres...");
                    let handle = app.handle().clone();
                    match tauri::async_runtime::block_on(async move {
                        setup::embedded::start_embedded_postgres(&handle).await
                    }) {
                        Ok(c) => {
                            config.connection_string = c.clone();
                            let _ = config.save(&app_data_dir);
                            c
                        }
                        Err(e) => {
                            println!("Failed to start embedded Postgres: {}", e);
                            add_connect_timeout(&config.connection_string)
                        }
                    }
                 } else {
                    add_connect_timeout(&config.connection_string)
                 };

                let conn_clone = conn.clone();
                if let Err(e) = tauri::async_runtime::block_on(async move {
                    db::postgres_init::init_db(&conn_clone).await
                }) {
                    println!("Postgres init error: {:?}", e);
                    println!("Critical Error: Failed to initialize Postgres database. Application is in Error State.");
                }

                match PostgresDatabase::new(&conn) {
                    Ok(pg_db) => { 
                        db = Box::new(pg_db); 
                        println!("Postgres database object created successfully.");
                    }
                    Err(e) => {
                        println!("Postgres connect error: {}", e);
                        println!("Critical Error: Failed to connect to configured Postgres database. Application is in Error State.");
                        db = Box::new(crate::db::NoOpDatabase);
                    }
                }
            } else if let Ok(pg_url) = std::env::var("DATABASE_URL") {
                println!("Connecting to PostgreSQL via env var...");
                let conn = add_connect_timeout(&pg_url);
                let conn_clone = conn.clone();
                tauri::async_runtime::block_on(async move {
                    if let Err(e) = db::postgres_init::init_db(&conn_clone).await {
                        println!("Postgres init error: {:?}", e);
                        println!("Critical Error: Failed to initialize Postgres (env var). Application is in Error State.");
                    }
                });

                match PostgresDatabase::new(&conn) {
                    Ok(pg_db) => { 
                        db = Box::new(pg_db); 
                        println!("Postgres database object created successfully (env var).");
                    }
                    Err(e) => {
                        println!("Postgres connect error: {:?}", e);
                        println!("Critical Error: Failed to connect to Postgres (env var). Application is in Error State.");
                        db = Box::new(crate::db::NoOpDatabase);
                    }
                }
            } else {
                println!("No DB config found. Starting in Setup Mode (NoOpDatabase).");
                db = Box::new(crate::db::NoOpDatabase);
            }

            // Load or Generate JWT Secret
            let secret_path = app_data_dir.join("secrets.json");
            let jwt_secret = if secret_path.exists() {
                if let Ok(content) = std::fs::read_to_string(&secret_path) {
                    // Simple JSON: {"jwt_secret": "..."}
                    if let Ok(json) = serde_json::from_str::<serde_json::Value>(&content) {
                        json["jwt_secret"].as_str().unwrap_or("default_fallback_secret").to_string()
                    } else {
                        "default_fallback_secret".to_string()
                    }
                } else {
                    "default_fallback_secret".to_string()
                }
            } else {
                // Generate a secure 32-byte hex secret (256 bits of entropy) using CSPRNG
                let secret: String = (0..32)
                    .map(|_| rand::thread_rng().r#gen::<u8>())
                    .map(|b| format!("{:02x}", b))
                    .collect();
                let db_pwd: String = (0..16)
                    .map(|_| rand::thread_rng().r#gen::<u8>())
                    .map(|b| format!("{:02x}", b))
                    .collect();
                let json = serde_json::json!({ "jwt_secret": secret, "db_password": db_pwd });
                if let Ok(content) = serde_json::to_string_pretty(&json) {
                    let _ = std::fs::write(&secret_path, content);
                }
                secret
            };

            app.manage(AppState { 
                db: RwLock::new(db),
                sessions: RwLock::new(HashMap::new()),
                jwt_secret
            });

            #[cfg(debug_assertions)]
            if let Some(main_window) = app.get_webview_window("main") {
                main_window.open_devtools();
            }

            // Start background session cleanup task
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    // Run every hour
                    tokio::time::sleep(tokio::time::Duration::from_secs(3600)).await;
                    
                    let state = handle.state::<AppState>();
                    
                    // Cleanup in-memory sessions
                    {
                        let mut sessions = state.sessions.write().await;
                        let now = chrono::Utc::now().timestamp();
                        sessions.retain(|_, v| v.exp > now);
                    }
                    
                    // Cleanup DB sessions
                    {
                        let db = state.db.read().await;
                        if let Err(e) = db.cleanup_sessions().await {
                            eprintln!("Failed to cleanup sessions: {}", e);
                        }
                    }
                }
            });

            println!("Tauri setup hook finished. Application starting...");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            greet, ping, login, logout, register_user, verify_connection, generate_invite_token, check_invite_token, accept_invite, get_all_invites, toggle_invite_status,
            get_products, add_product, update_product, delete_product, record_sale,
            get_product_bom, save_bom, get_batches, add_batch, update_batch, get_velocity_report,
            get_suppliers, add_supplier, update_supplier, delete_supplier,
            get_supplier_orders, add_supplier_order, update_supplier_order, delete_supplier_order,
            get_employees, add_employee, update_employee, delete_employee,
            get_payments, add_payment, update_payment, delete_payment,
            get_tasks, add_task, update_task, delete_task,
            get_attendances, clock_in, clock_out,
            get_dashboard_stats, get_finance_overview,
            get_report_summary, get_monthly_cashflow,
            get_complaints, submit_complaint, resolve_complaint, delete_complaint,
            get_tools, add_tool, update_tool, delete_tool,
            assign_tool, return_tool, get_tool_history,
            get_roles, add_role, get_permissions, get_role_permissions, update_role_permissions,
            get_feature_toggles, set_feature_toggle,
            get_setup_status, get_company_name, complete_setup, activate_simple_license, validate_simple_license, check_license_tier, check_username, get_active_db_type,
            get_license_info, update_license_info, get_license_limits,
            check_user_limit, check_employee_limit, check_inventory_limit, check_service_limit, check_tool_limit, check_client_limit, check_project_limit,
            get_business_configuration, save_business_configuration, update_business_configuration,
            get_services, add_service, update_service, delete_service,
            get_clients, add_client, update_client, delete_client, get_client_by_id,
            get_sales_orders, get_sales_order, create_sales_order, ship_sales_order,
            get_time_entries, add_time_entry, update_time_entry, delete_time_entry,
            get_service_contracts, add_service_contract, update_service_contract, delete_service_contract,
            get_quotes, add_quote, update_quote, delete_quote, get_quote_items, add_quote_item, update_quote_item, delete_quote_item,
            get_audit_logs, export_audit_logs, update_client_info,
            get_dashboard_configs, save_dashboard_config,
            get_projects, get_project_profitability, add_project, update_project, get_project_tasks, add_project_task, update_project_task, delete_project, assign_project_employee, get_project_assignments, get_all_project_assignments, remove_project_assignment, delete_project_task,
            get_project_timeline, add_project_phase, update_project_phase, delete_project_phase, add_project_milestone, update_project_milestone, delete_project_milestone,
            get_accounts, add_account, get_invoices, create_invoice,
            get_gl_accounts, add_gl_account, get_gl_entries, add_gl_entry,
            get_purchase_orders, get_purchase_order, create_purchase_order, update_purchase_order_status, receive_purchase_order,
            get_integrations, toggle_integration, configure_integration, seed_demo_data, reset_database,
            save_db_config, ensure_local_db, cleanup_local_db, check_embedded_pg_available, check_postgres_installed, exit_app,
            email::send_email
        ])
        .run(tauri::generate_context!())
        .unwrap_or_else(|e| {
            eprintln!("Error while running tauri application: {}", e);
            std::process::exit(1);
        });
}
