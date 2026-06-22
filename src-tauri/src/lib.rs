pub mod db;
pub mod models;
pub mod setup;
pub mod email;
pub mod security;
pub mod api;
pub mod commands;
pub mod automation_engine;
pub mod error;
pub mod secure_storage;
pub mod rate_limiter;
pub mod anti_debug;
pub mod hardware_id;
pub mod cert_pinning;
pub mod integrity;

use rand::Rng;
use tauri::{State, Manager};
use tokio::sync::RwLock;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};
use db::{Database, DbConfig, PostgresDatabase};
use automation_engine::AutomationEngine;
use serde::{Deserialize, Serialize};
use std::env;
use std::str::FromStr; // For cron parsing
use chrono::TimeZone; // For datetime operations
use cron::Schedule;
use once_cell::sync::Lazy;
use parking_lot::Mutex;
use api::ApiState;

pub use commands::*;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Session {
    pub user: models::User,
    pub exp: i64,
    pub ip: Option<String>,
    pub user_agent: Option<String>,
}

struct CacheEntry<T> {
    value: T,
    expires_at: Instant,
}

pub struct AppCache {
    pub dashboard_stats: RwLock<HashMap<String, CacheEntry<serde_json::Value>>>,
}

impl AppCache {
    pub fn new() -> Self {
        Self {
            dashboard_stats: RwLock::new(HashMap::new()),
        }
    }

    pub async fn get_dashboard_stats(&self, key: &str) -> Option<serde_json::Value> {
        let cache = self.dashboard_stats.read().await;
        cache.get(key).filter(|e| e.expires_at > Instant::now()).map(|e| e.value.clone())
    }

    pub async fn set_dashboard_stats(&self, key: String, value: serde_json::Value, ttl_secs: u64) {
        let mut cache = self.dashboard_stats.write().await;
        cache.insert(key, CacheEntry {
            value,
            expires_at: Instant::now() + Duration::from_secs(ttl_secs),
        });
    }

    pub async fn invalidate_dashboard_cache(&self) {
        let mut cache = self.dashboard_stats.write().await;
        cache.clear();
    }
}

pub struct AppState {
    pub db: Arc<RwLock<Box<dyn Database + Send + Sync>>>,
    pub sessions: RwLock<HashMap<String, Session>>,
    pub jwt_secret: String,
    pub cache: AppCache,
    pub automation: Arc<AutomationEngine>,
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

#[derive(serde::Serialize, Clone)]
struct SearchResult {
    title: String,
    subtitle: Option<String>,
    #[serde(rename = "type")]
    result_type: String,
    icon: String,
    url: Option<String>,
    id: Option<i32>,
}

#[derive(serde::Serialize)]
struct BackupResult {
    success: bool,
    message: String,
    file_path: Option<String>,
}

#[derive(serde::Deserialize)]
struct FeedbackSubmission {
    #[serde(rename = "Type")]
    feedback_type: String,
    title: String,
    description: String,
    #[serde(rename = "StepsToReproduce")]
    steps_to_reproduce: Option<String>,
    #[serde(rename = "IncludeScreenshot")]
    include_screenshot: bool,
    #[serde(rename = "IncludeEmail")]
    include_email: bool,
    #[serde(rename = "UserEmail")]
    user_email: Option<String>,
}

use std::sync::atomic::{AtomicBool, Ordering};
static API_SERVER_RUNNING: AtomicBool = AtomicBool::new(false);
static API_SERVER_HANDLE: Lazy<Mutex<Option<tokio::task::JoinHandle<()>>>> = Lazy::new(|| Mutex::new(None));

#[derive(Serialize)]
struct ApiServerStatus {
    running: bool,
    port: u16,
}

#[tauri::command]
async fn global_search(state: State<'_, AppState>, query: String, token: String) -> Result<Vec<SearchResult>, String> {
    use crate::commands::auth::check_auth;
    check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    let query_lower = query.to_lowercase();
    let mut results = Vec::new();

    let products = db.get_products(Some(query_lower.clone()), Some(1), Some(10)).await?;
    if let Some(items) = products.get("items").and_then(|v| v.as_array()) {
        for p in items {
            if let (Some(name), Some(sku)) = (
                p.get("name").and_then(|v| v.as_str()),
                p.get("sku").and_then(|v| v.as_str())
            ) {
                results.push(SearchResult {
                    title: name.to_string(),
                    subtitle: Some(format!("SKU: {}", sku)),
                    result_type: "Products".to_string(),
                    icon: "📦".to_string(),
                    url: Some("/inventory".to_string()),
                    id: p.get("id").and_then(|v| v.as_i64()).map(|v| v as i32),
                });
            }
        }
    }

    let clients = db.get_clients().await?;
    for c in clients.iter().filter(|c| {
        c.company_name.to_lowercase().contains(&query_lower) || 
        c.email.to_lowercase().contains(&query_lower)
    }).take(10) {
        results.push(SearchResult {
            title: c.company_name.clone(),
            subtitle: Some(c.email.clone()),
            result_type: "Clients".to_string(),
            icon: "👥".to_string(),
            url: Some("/clients".to_string()),
            id: c.id,
        });
    }

    let employees = db.get_employees().await?;
    for e in employees.iter().filter(|emp| {
        emp.full_name.as_ref().map(|n| n.to_lowercase()).unwrap_or_default().contains(&query_lower) ||
        emp.email.as_ref().map(|em| em.to_lowercase()).unwrap_or_default().contains(&query_lower)
    }).take(10) {
        results.push(SearchResult {
            title: e.full_name.clone().unwrap_or_default(),
            subtitle: e.email.clone(),
            result_type: "Employees".to_string(),
            icon: "👤".to_string(),
            url: Some("/employees".to_string()),
            id: e.id,
        });
    }

    let projects = db.get_projects().await?;
    for p in projects.iter().filter(|proj| {
        proj.name.to_lowercase().contains(&query_lower)
    }).take(10) {
        results.push(SearchResult {
            title: p.name.clone(),
            subtitle: Some(p.status.clone()),
            result_type: "Projects".to_string(),
            icon: "📁".to_string(),
            url: Some("/projects".to_string()),
            id: p.id,
        });
    }

    let services = db.get_services().await?;
    for s in services.iter().filter(|srv| {
        srv.name.to_lowercase().contains(&query_lower)
    }).take(10) {
        results.push(SearchResult {
            title: s.name.clone(),
            subtitle: Some(s.category.clone()),
            result_type: "Services".to_string(),
            icon: "🔧".to_string(),
            url: Some("/services".to_string()),
            id: s.id,
        });
    }

    let tools = db.get_tools(Some(query_lower.clone()), Some(1), Some(10)).await?;
    if let Some(items) = tools.get("items").and_then(|v| v.as_array()) {
        for t in items {
            if let Some(name) = t.get("name").and_then(|v| v.as_str()) {
                results.push(SearchResult {
                    title: name.to_string(),
                    subtitle: t.get("type_name").and_then(|v| v.as_str()).map(|s| s.to_string()),
                    result_type: "Tools".to_string(),
                    icon: "🔨".to_string(),
                    url: Some("/tools".to_string()),
                    id: t.get("id").and_then(|v| v.as_i64()).map(|v| v as i32),
                });
            }
        }
    }

    let suppliers = db.get_suppliers().await?;
    for s in suppliers.iter().filter(|sup| {
        sup.name.to_lowercase().contains(&query_lower)
    }).take(10) {
        results.push(SearchResult {
            title: s.name.clone(),
            subtitle: s.email.clone(),
            result_type: "Suppliers".to_string(),
            icon: "🏭".to_string(),
            url: Some("/suppliers".to_string()),
            id: s.id,
        });
    }

    Ok(results)
}

#[tauri::command]
async fn create_backup(state: State<'_, AppState>, token: String) -> Result<BackupResult, String> {
    use crate::commands::auth::check_auth;
    check_auth(&state, &token, vec!["CEO"]).await?;
    
    let db = state.db.read().await;
    let backup_dir = std::path::PathBuf::from("backups");
    
    if !backup_dir.exists() {
        std::fs::create_dir_all(&backup_dir).map_err(|e| e.to_string())?;
    }

    let timestamp = chrono::Local::now().format("%Y%m%d_%H%M%S");
    let backup_file = backup_dir.join(format!("planning_bord_backup_{}.json", timestamp));
    
    let backup_data = db.export_all_data().await.map_err(|e| e.to_string())?;
    
    std::fs::write(&backup_file, &backup_data).map_err(|e| e.to_string())?;
    
    Ok(BackupResult {
        success: true,
        message: "Backup created successfully".to_string(),
        file_path: Some(backup_file.to_string_lossy().to_string()),
    })
}

#[tauri::command]
async fn restore_backup(state: State<'_, AppState>, file_path: String, token: String) -> Result<BackupResult, String> {
    use crate::commands::auth::check_auth;
    check_auth(&state, &token, vec!["CEO"]).await?;
    
    let file_content = std::fs::read_to_string(&file_path).map_err(|e| format!("Failed to read backup file: {}", e))?;
    
    let db = state.db.read().await;
    db.import_all_data(file_content).await.map_err(|e| format!("Failed to restore backup: {}", e))?;
    
    Ok(BackupResult {
        success: true,
        message: "Backup restored successfully. Please restart the application.".to_string(),
        file_path: None,
    })
}

#[tauri::command]
async fn submit_feedback(state: State<'_, AppState>, feedback: FeedbackSubmission, token: String) -> Result<(), String> {
    use crate::commands::auth::check_auth;
    check_auth(&state, &token, vec![]).await?;
    
    let user_email = feedback.user_email.unwrap_or_else(|| "Anonymous".to_string());
    
    let feedback_dir = std::path::PathBuf::from("feedback");
    if !feedback_dir.exists() {
        std::fs::create_dir_all(&feedback_dir).map_err(|e| e.to_string())?;
    }
    
    let timestamp = chrono::Local::now().format("%Y%m%d_%H%M%S");
    let feedback_file = feedback_dir.join(format!("feedback_{}.json", timestamp));
    
    let feedback_json = serde_json::json!({
        "type": feedback.feedback_type,
        "title": feedback.title,
        "description": feedback.description,
        "steps_to_reproduce": feedback.steps_to_reproduce,
        "include_screenshot": feedback.include_screenshot,
        "user_email": user_email,
        "submitted_at": chrono::Utc::now().to_rfc3339(),
    });
    
    let feedback_string = serde_json::to_string_pretty(&feedback_json).map_err(|e| e.to_string())?;
    std::fs::write(&feedback_file, feedback_string).map_err(|e| e.to_string())?;
    
    tracing::info!("Feedback received: {} - {}", feedback.feedback_type, feedback.title);
    
    Ok(())
}

#[tauri::command]
async fn start_api_server(state: State<'_, AppState>, port: Option<u16>) -> Result<ApiServerStatus, String> {
    if API_SERVER_RUNNING.load(Ordering::SeqCst) {
        return Ok(ApiServerStatus { running: true, port: port.unwrap_or(5000) });
    }

    let port = port.unwrap_or(5000);
    let api_state = ApiState {
        db: state.db.clone(),
        jwt_secret: state.jwt_secret.clone(),
    };

    let handle = tokio::spawn(async move {
        let addr = format!("0.0.0.0:{}", port);
        let listener = match tokio::net::TcpListener::bind(&addr).await {
            Ok(l) => l,
            Err(e) => {
                tracing::error!("Failed to bind API server to {}: {}", addr, e);
                API_SERVER_RUNNING.store(false, Ordering::SeqCst);
                return;
            }
        };

        tracing::info!("REST API server started on {}", addr);
        API_SERVER_RUNNING.store(true, Ordering::SeqCst);

        let router = api::create_router(api_state);

        if let Err(e) = axum::serve(listener, router).await {
            tracing::error!("API server error: {}", e);
        }

        API_SERVER_RUNNING.store(false, Ordering::SeqCst);
        tracing::info!("REST API server stopped");
    });

    *API_SERVER_HANDLE.lock() = Some(handle);

    Ok(ApiServerStatus { running: true, port })
}

#[tauri::command]
fn stop_api_server() -> Result<(), String> {
    let mut handle = API_SERVER_HANDLE.lock();
    if let Some(h) = handle.take() {
        h.abort();
        tracing::info!("REST API server stopped");
    }
    API_SERVER_RUNNING.store(false, Ordering::SeqCst);
    Ok(())
}

#[tauri::command]
fn get_api_server_status() -> ApiServerStatus {
    ApiServerStatus {
        running: API_SERVER_RUNNING.load(Ordering::SeqCst),
        port: 5000,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::fmt::init();
    
    dotenv::dotenv().ok();
    
    let release_mode = !cfg!(debug_assertions);
    let developer_key = if release_mode {
        match std::env::var("DEVELOPER_KEY") {
            Ok(key) => key,
            Err(_) => {
                tracing::error!("FATAL: DEVELOPER_KEY environment variable must be set in release builds. Exiting.");
                eprintln!("FATAL: DEVELOPER_KEY environment variable must be set in release builds.");
                std::process::exit(1);
            }
        }
    } else {
        std::env::var("DEVELOPER_KEY").unwrap_or_else(|_| "dev_only_not_for_production".to_string())
    };
    
    if let Err(e) = security::initialize_security(&developer_key, release_mode) {
        tracing::error!("Security initialization failed: {}. Exiting.", e);
        eprintln!("Security initialization failed: {}. Exiting.", e);
        std::process::exit(1);
    }
    
    // Anti-debugging / anti-tampering enforcement
    anti_debug::enforce_anti_debug();
    
    // Code integrity verification
    integrity::verify_code_integrity();
    
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            tracing::debug!("Starting application setup hook...");
            let app_handle = app.handle();
            let app_data_dir = crate::app_data_dir(&app_handle);
            
            if !app_data_dir.exists() {
                std::fs::create_dir_all(&app_data_dir).expect("failed to create app data dir");
            }
            
            let db: Box<dyn Database + Send + Sync>;
            
            // Migrate old plaintext config if present
            let _ = DbConfig::migrate_from_plaintext(&app_data_dir);
            
            if let Some(mut config) = DbConfig::load(&app_data_dir) {
                tracing::info!("Loaded DB config: {:?}", config);
                 
                 let conn = if config.db_type == db::config::DbType::Embedded {
                    tracing::debug!("Starting embedded Postgres...");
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
                            tracing::debug!("Failed to start embedded Postgres: {}", e);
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
                    tracing::debug!("Postgres init error: {:?}", e);
                    tracing::debug!("Critical Error: Failed to initialize Postgres database. Application is in Error State.");
                }

                match PostgresDatabase::new(&conn) {
                    Ok(pg_db) => { 
                        db = Box::new(pg_db); 
                        tracing::info!("Postgres database object created successfully.");
                    }
                    Err(e) => {
                        tracing::error!("Postgres connect error: {}. Failing fast.", e);
                        if !cfg!(debug_assertions) {
                            eprintln!("FATAL: Failed to connect to configured Postgres database: {}. Exiting.", e);
                            std::process::exit(1);
                        } else {
                            tracing::warn!("Debug build: continuing without database connection");
                            db = Box::new(crate::db::NoOpDatabase);
                        }
                    }
                }
            } else if let Ok(pg_url) = std::env::var("DATABASE_URL") {
                tracing::info!("Connecting to PostgreSQL via env var...");
                let conn = add_connect_timeout(&pg_url);
                let conn_clone = conn.clone();
                tauri::async_runtime::block_on(async move {
                    if let Err(e) = db::postgres_init::init_db(&conn_clone).await {
                        tracing::debug!("Postgres init error: {:?}", e);
                        tracing::debug!("Critical Error: Failed to initialize Postgres (env var). Application is in Error State.");
                    }
                });

                match PostgresDatabase::new(&conn) {
                    Ok(pg_db) => { 
                        db = Box::new(pg_db); 
                        tracing::info!("Postgres database object created successfully (env var).");
                    }
                    Err(e) => {
                        tracing::error!("Postgres connect error (env var): {}. Failing fast.", e);
                        if !cfg!(debug_assertions) {
                            eprintln!("FATAL: Failed to connect to Postgres via DATABASE_URL: {}. Exiting.", e);
                            std::process::exit(1);
                        } else {
                            tracing::warn!("Debug build: continuing without database connection");
                            db = Box::new(crate::db::NoOpDatabase);
                        }
                    }
                }
            } else {
                tracing::info!("No DB config found. Starting in first-run Setup Mode.");
                db = Box::new(crate::db::NoOpDatabase);
            }

            // Use SecureStorage for JWT secret — never store in plaintext
            let secure_secret_path = app_data_dir.join("secrets.enc");
            let old_secret_path = app_data_dir.join("secrets.json");
            let jwt_secret = if let Some(json) = crate::secure_storage::SecureStorage::read_json::<serde_json::Value>(&secure_secret_path) {
                json["jwt_secret"].as_str().unwrap_or("").to_string()
            } else if old_secret_path.exists() {
                // Migrate from old plaintext
                let mut secret = String::new();
                if let Ok(content) = std::fs::read_to_string(&old_secret_path) {
                    if let Ok(json) = serde_json::from_str::<serde_json::Value>(&content) {
                        secret = json["jwt_secret"].as_str().unwrap_or("").to_string();
                    }
                }
                if !secret.is_empty() {
                    let _ = crate::secure_storage::SecureStorage::write_json(
                        &secure_secret_path,
                        &serde_json::json!({ "jwt_secret": &secret })
                    );
                    let _ = std::fs::remove_file(&old_secret_path);
                    tracing::info!("Migrated jwt_secret from plaintext to encrypted storage");
                }
                secret
            } else {
                String::new()
            };
            
            let jwt_secret = if jwt_secret.is_empty() {
                let secret: String = (0..32)
                    .map(|_| rand::thread_rng().r#gen::<u8>())
                    .map(|b| format!("{:02x}", b))
                    .collect();
                let json = serde_json::json!({ "jwt_secret": &secret });
                let _ = crate::secure_storage::SecureStorage::write_json(&secure_secret_path, &json);
                secret
            } else {
                jwt_secret
            };

            let db_arc = Arc::new(RwLock::new(db));
            let automation = Arc::new(AutomationEngine::new(db_arc.clone()));

            app.manage(AppState { 
                db: db_arc,
                sessions: RwLock::new(HashMap::new()),
                jwt_secret,
                cache: AppCache::new(),
                automation,
            });

            #[cfg(debug_assertions)]
            if let Some(main_window) = app.get_webview_window("main") {
                main_window.open_devtools();
            }

            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    tokio::time::sleep(tokio::time::Duration::from_secs(3600)).await;
                    
                    let state = handle.state::<AppState>();
                    
                    {
                        let mut sessions = state.sessions.write().await;
                        let now = chrono::Utc::now().timestamp();
                        sessions.retain(|_, v| v.exp > now);
                    }
                    
                    {
                        let db = state.db.read().await;
                        if let Err(e) = db.cleanup_sessions().await {
                            tracing::error!("Failed to cleanup sessions: {}", e);
                        }
                    }
                }
            });

            // Scheduled Tasks Execution Loop
            let handle_scheduler = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    // Check every 60 seconds
                    tokio::time::sleep(tokio::time::Duration::from_secs(60)).await;
                    
                    let state = handle_scheduler.state::<AppState>();
                    
                    // Fetch tasks
                    let tasks = {
                        let db = state.db.read().await;
                        match db.get_scheduled_tasks().await {
                            Ok(t) => t,
                            Err(e) => {
                                tracing::error!("Failed to fetch scheduled tasks: {}", e);
                                Vec::new()
                            }
                        }
                    };

                    let now = chrono::Local::now();

                    for mut task in tasks {
                        if !task.is_active { continue; }
                        
                        let should_run = if let Ok(schedule) = Schedule::from_str(&task.cron_expression) {
                            if let Some(next_str) = &task.next_run {
                                match chrono::NaiveDateTime::parse_from_str(next_str, "%Y-%m-%d %H:%M:%S") {
                                    Ok(ndt) => {
                                         // Assume local time as we store without timezone
                                         let next_time = chrono::Local.from_local_datetime(&ndt).single().unwrap_or(now);
                                         next_time <= now
                                    },
                                    Err(_) => false
                                }
                            } else {
                                // Initialize next_run if missing
                                if let Some(next) = schedule.after(&now).next() {
                                     task.next_run = Some(next.format("%Y-%m-%d %H:%M:%S").to_string());
                                     let db = state.db.read().await;
                                     let _ = db.update_scheduled_task(task.clone()).await;
                                }
                                false
                            }
                        } else {
                            false
                        };

                        if should_run {
                            tracing::info!("Executing scheduled task: {}", task.name);
                            if let Err(e) = state.automation.execute_scheduled_task(&task).await {
                                tracing::error!("Error executing scheduled task {}: {}", task.id.unwrap_or(0), e);
                            }
                            
                            // Update last_run and next_run
                            task.last_run = Some(now.format("%Y-%m-%d %H:%M:%S").to_string());
                            
                            if let Ok(schedule) = Schedule::from_str(&task.cron_expression) {
                                if let Some(next) = schedule.after(&now).next() {
                                    task.next_run = Some(next.format("%Y-%m-%d %H:%M:%S").to_string());
                                }
                            }
                            
                            let db = state.db.read().await;
                            let _ = db.update_scheduled_task(task).await;
                        }
                    }
                }
            });

            tracing::info!("Tauri setup hook finished. Application starting...");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            greet, ping, 
            commands::auth::login, commands::auth::logout, commands::auth::register_user, commands::auth::verify_connection, commands::auth::generate_invite_token, commands::auth::check_invite_token, commands::auth::accept_invite, commands::auth::get_all_invites, commands::auth::toggle_invite_status, commands::auth::update_client_info,
            commands::auth::get_users,
            commands::asset::get_assets, commands::asset::save_asset, commands::asset::delete_asset,
            commands::inventory::get_products, commands::inventory::add_product, commands::inventory::update_product, commands::inventory::delete_product, commands::inventory::record_sale,
            commands::inventory::get_product_bom, commands::inventory::save_bom, commands::inventory::get_batches, commands::inventory::add_batch, commands::inventory::update_batch, commands::inventory::get_velocity_report,
            commands::inventory::get_suppliers, commands::inventory::add_supplier, commands::inventory::update_supplier, commands::inventory::delete_supplier,
            commands::inventory::get_supplier_orders, commands::inventory::add_supplier_order, commands::inventory::update_supplier_order, commands::inventory::delete_supplier_order,
            commands::inventory::get_tools, commands::inventory::add_tool, commands::inventory::update_tool, commands::inventory::delete_tool,
            commands::inventory::assign_tool, commands::inventory::return_tool, commands::inventory::get_tool_history,
            commands::hr::get_employees, commands::hr::add_employee, commands::hr::update_employee, commands::hr::delete_employee,
            commands::hr::get_attendances, commands::hr::clock_in, commands::hr::clock_out,
            commands::hr::get_complaints, commands::hr::submit_complaint, commands::hr::resolve_complaint, commands::hr::delete_complaint,
            commands::hr::get_leave_requests, commands::hr::submit_leave_request, commands::hr::update_leave_request_status,
            commands::tasks::get_tasks, commands::tasks::add_task, commands::tasks::update_task, commands::tasks::delete_task,
            commands::projects::get_projects, commands::projects::get_project_profitability, commands::projects::add_project, commands::projects::update_project, commands::projects::get_project_tasks, commands::projects::add_project_task, commands::projects::update_project_task, commands::projects::delete_project, commands::projects::assign_project_employee, commands::projects::get_project_assignments, commands::projects::get_all_project_assignments, commands::projects::remove_project_assignment, commands::projects::delete_project_task,
            commands::projects::get_project_timeline, commands::projects::add_project_phase, commands::projects::update_project_phase, commands::projects::delete_project_phase, commands::projects::add_project_milestone, commands::projects::update_project_milestone, commands::projects::delete_project_milestone,
            commands::finance::get_payments, commands::finance::add_payment, commands::finance::update_payment, commands::finance::delete_payment,
            commands::finance::get_finance_overview,
            commands::finance::get_accounts, commands::finance::add_account, commands::finance::get_invoices, commands::finance::create_invoice,
            commands::finance::get_expenses, commands::finance::submit_expense, commands::finance::update_expense_status,
            commands::finance::get_gl_accounts, commands::finance::add_gl_account, commands::finance::get_gl_entries, commands::finance::add_gl_entry, commands::finance::get_invoice_aging,
            commands::finance::get_purchase_orders, commands::finance::get_purchase_order, commands::finance::create_purchase_order, commands::finance::update_purchase_order_status, commands::finance::receive_purchase_order, commands::finance::create_purchase_return,
            commands::reports::get_dashboard_stats, commands::reports::get_report_summary, commands::reports::get_monthly_cashflow,
            commands::reports::get_audit_logs, commands::reports::export_audit_logs,
            commands::reports::get_dashboard_configs, commands::reports::save_dashboard_config,
            commands::services::get_services, commands::services::add_service, commands::services::update_service, commands::services::delete_service,
            commands::services::get_service_contracts, commands::services::add_service_contract, commands::services::update_service_contract, commands::services::delete_service_contract,
            commands::services::get_quotes, commands::services::add_quote, commands::services::update_quote, commands::services::delete_quote, commands::services::get_quote_items, commands::services::add_quote_item, commands::services::update_quote_item, commands::services::delete_quote_item,
            commands::services::get_sales_orders, commands::services::get_sales_order, commands::services::create_sales_order, commands::services::update_sales_order_status, commands::services::ship_sales_order, commands::services::create_sales_return,
            commands::services::get_time_entries, commands::services::add_time_entry, commands::services::update_time_entry, commands::services::delete_time_entry,
            commands::clients::get_clients, commands::clients::add_client, commands::clients::update_client, commands::clients::delete_client, commands::clients::get_client_by_id,
            commands::system::get_setup_status, commands::system::get_company_name, commands::system::complete_setup, commands::system::activate_license, commands::system::validate_license, commands::system::check_license_tier, commands::system::check_username, commands::system::get_active_db_type,
            commands::system::get_license_info, commands::system::update_license_info, commands::system::get_license_limits,
            commands::system::check_user_limit, commands::system::check_employee_limit, commands::system::check_inventory_limit, commands::system::check_service_limit, commands::system::check_tool_limit, commands::system::check_client_limit, commands::system::check_project_limit,
            commands::system::get_business_configuration, commands::system::save_business_configuration, commands::system::update_business_configuration,
            commands::system::get_system_settings, commands::system::save_system_settings,
            commands::system::get_roles, commands::system::add_role, commands::system::get_permissions, commands::system::get_role_permissions, commands::system::update_role_permissions,
            commands::system::get_feature_toggles, commands::system::set_feature_toggle,
            commands::system::get_integrations, commands::system::toggle_integration, commands::system::configure_integration, commands::system::seed_demo_data, commands::system::reset_database,
            commands::system::save_db_config, commands::system::ensure_local_db, commands::system::cleanup_local_db, commands::system::check_embedded_pg_available, commands::system::check_postgres_installed, commands::system::exit_app,
            commands::system::generate_mobile_pairing,
            email::send_email, global_search, create_backup, restore_backup, submit_feedback,
            start_api_server, stop_api_server, get_api_server_status,
            commands::automation::get_workflows, commands::automation::add_workflow, commands::automation::update_workflow, commands::automation::delete_workflow,
            commands::automation::get_workflow_triggers, commands::automation::add_workflow_trigger, commands::automation::update_workflow_trigger, commands::automation::delete_workflow_trigger,
            commands::automation::get_workflow_actions, commands::automation::add_workflow_action, commands::automation::update_workflow_action, commands::automation::delete_workflow_action,
            commands::automation::get_workflow_executions,
            commands::automation::get_approval_chains, commands::automation::add_approval_chain, commands::automation::update_approval_chain, commands::automation::delete_approval_chain,
            commands::automation::get_approval_steps, commands::automation::add_approval_step, commands::automation::update_approval_step, commands::automation::delete_approval_step,
            commands::automation::get_approval_requests, commands::automation::create_approval_request, commands::automation::approve_request,
            commands::automation::get_scheduled_tasks, commands::automation::add_scheduled_task, commands::automation::update_scheduled_task, commands::automation::delete_scheduled_task, commands::automation::get_scheduled_task_logs,
            commands::collaboration::get_notification_templates, commands::collaboration::add_notification_template, commands::collaboration::update_notification_template, commands::collaboration::delete_notification_template,
            commands::collaboration::get_my_notifications, commands::collaboration::mark_notification_read, commands::collaboration::get_notification_preferences, commands::collaboration::save_notification_preferences,
            commands::collaboration::get_comments, commands::collaboration::add_comment, commands::collaboration::update_comment, commands::collaboration::delete_comment,
            commands::collaboration::get_activity_feed,
            commands::collaboration::get_messages, commands::collaboration::send_message, commands::collaboration::mark_message_read, commands::collaboration::delete_message
        ])
        .run(tauri::generate_context!())
        .unwrap_or_else(|e| {
            tracing::error!("Error while running tauri application: {}", e);
            std::process::exit(1);
        });
}
