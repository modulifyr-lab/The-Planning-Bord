use tauri::{State, Manager};
use crate::{AppState, models::{BusinessConfiguration, LicenseInfo, LicenseLimits, Role, Permission, FeatureToggle, Integration, DbConfig, SystemSettings}, db::Database};
use crate::db;

#[derive(Debug, Serialize, Deserialize)]
pub struct LicenseRequest {
    key: String,
    device_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct LicenseActivationResponse {
    success: bool,
    message: Option<String>,
    activation_count: Option<i32>,
    error: Option<String>,
    error_code: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct LicenseValidationResponse {
    valid: bool,
    tier: Option<String>,
    expires_at: Option<String>,
    max_activations: Option<i32>,
    activation_count: Option<i32>,
    error: Option<String>,
    error_code: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct LicenseCheckResult {
    tier: String,
    valid: bool,
    message: Option<String>,
    error_code: Option<String>,
}

#[derive(Serialize, Deserialize)]
pub struct LimitCheckResult {
    allowed: bool,
    current: i32,
    limit: i32,
    message: String,
}

use crate::hardware_id;
use crate::cert_pinning;

fn get_license_server_url() -> String {
    "https://theplanningbord-license-server.onrender.com".to_string()
}

async fn license_server_post<TRes>(path: &str, body: &LicenseRequest) -> Result<TRes, String>
where
    TRes: for<'de> serde::Deserialize<'de>,
{
    let client = cert_pinning::build_pinned_client();
    let url = format!("{}{}", get_license_server_url(), path);
    let response = client
        .post(&url)
        .json(body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    
    // Verify server identity
    if !cert_pinning::verify_server_identity(&response) {
        return Err("License server identity verification failed".to_string());
    }

    response.json::<TRes>().await.map_err(|e| e.to_string())
}

/// Get the hardware-bound machine ID for license activation.
#[tauri::command]
pub fn get_machine_id() -> String {
    hardware_id::get_machine_fingerprint()
}

use serde::{Deserialize, Serialize};
use super::auth::check_auth;

#[tauri::command]
pub async fn get_setup_status(state: State<'_, AppState>) -> Result<bool, String> {
    state.db.read().await.get_setup_status().await
}

#[tauri::command]
pub async fn get_company_name(state: State<'_, AppState>) -> Result<Option<String>, String> {
    state.db.read().await.get_company_name().await
}

#[tauri::command]
pub async fn check_username(state: State<'_, AppState>, username: String) -> Result<bool, String> {
    state.db.read().await.check_username_exists(username).await
}

#[tauri::command]
pub async fn complete_setup(state: State<'_, AppState>, company_name: String, admin_name: String, admin_email: String, admin_password: String, admin_username: String, license_key: Option<String>, license_tier: Option<String>) -> Result<(), String> {
    let db = state.db.read().await;
    db.complete_setup(company_name.clone(), admin_name, admin_email, admin_password, admin_username, license_key, license_tier).await?;
    let _ = db.log_activity(None, "setup".to_string(), "SystemConfig".to_string(), Some("System".to_string()), None, Some(format!("Setup completed for {}", company_name)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn activate_license(license_key: String, machine_id: String) -> Result<LicenseActivationResponse, String> {
    let body = LicenseRequest {
        key: license_key,
        device_id: machine_id,
    };
    license_server_post("/api/activate", &body).await
}

#[tauri::command]
pub async fn validate_license(license_key: String, machine_id: String) -> Result<LicenseValidationResponse, String> {
    let body = LicenseRequest { key: license_key, device_id: machine_id };
    license_server_post("/api/validate", &body).await
}

#[tauri::command]
pub async fn check_license_tier(license_key: String, machine_id: String) -> Result<LicenseCheckResult, String> {
    let trimmed = license_key.trim();

    if trimmed.is_empty() {
        return Ok(LicenseCheckResult {
            tier: "single".to_string(),
            valid: true,
            message: Some("Single user mode (no license key required)".to_string()),
            error_code: None,
        });
    }

    let body = LicenseRequest {
        key: trimmed.to_string(),
        device_id: machine_id.clone(),
    };

    let activation_res = license_server_post::<LicenseActivationResponse>("/api/activate", &body).await;

    match activation_res {
        Ok(act_res) => {
            if !act_res.success {
                let error_code = act_res.error_code.clone();
                if error_code.as_deref() != Some("ALREADY_ACTIVATED") {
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

    let validate_body = LicenseRequest {
        key: trimmed.to_string(),
        device_id: machine_id,
    };
    
    let res = license_server_post::<LicenseValidationResponse>("/api/validate", &validate_body).await?;

    if res.valid {
        let tier = res.tier.unwrap_or_else(|| "professional".to_string());

        Ok(LicenseCheckResult {
            tier,
            valid: true,
            message: Some("License is valid".to_string()),
            error_code: None,
        })
    } else {
        Ok(LicenseCheckResult {
            tier: "single".to_string(),
            valid: false,
            message: res.error.or(Some("License validation failed".to_string())),
            error_code: res.error_code,
        })
    }
}

#[tauri::command]
pub async fn get_active_db_type(state: State<'_, AppState>) -> Result<String, String> {
    Ok(state.db.read().await.get_type())
}

#[tauri::command]
pub async fn get_license_info(state: State<'_, AppState>, token: String) -> Result<LicenseInfo, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_license_info().await
}

#[tauri::command]
pub async fn update_license_info(state: State<'_, AppState>, license_info: LicenseInfo, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO"]).await?;
    state.db.read().await.update_license_info(license_info.clone()).await?;
    let _ = state.db.read().await.log_activity(user.id, "update".to_string(), "License".to_string(), Some("LicenseInfo".to_string()), None, Some(format!("Updated license to tier: {}", license_info.tier)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_license_limits(state: State<'_, AppState>, token: String) -> Result<LicenseLimits, String> {
    check_auth(&state, &token, vec![]).await?;
    let license_info = state.db.read().await.get_license_info().await?;
    Ok(LicenseLimits::from_tier(&license_info.tier))
}

#[tauri::command]
pub async fn check_user_limit(state: State<'_, AppState>, token: String) -> Result<LimitCheckResult, String> {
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
pub async fn check_employee_limit(state: State<'_, AppState>, token: String) -> Result<LimitCheckResult, String> {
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
pub async fn check_inventory_limit(state: State<'_, AppState>, token: String) -> Result<LimitCheckResult, String> {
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
pub async fn check_service_limit(state: State<'_, AppState>, token: String) -> Result<LimitCheckResult, String> {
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
pub async fn check_tool_limit(state: State<'_, AppState>, token: String) -> Result<LimitCheckResult, String> {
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
pub async fn check_client_limit(state: State<'_, AppState>, token: String) -> Result<LimitCheckResult, String> {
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
pub async fn check_project_limit(state: State<'_, AppState>, token: String) -> Result<LimitCheckResult, String> {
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

#[tauri::command]
pub async fn get_system_settings(state: State<'_, AppState>, token: String) -> Result<Option<SystemSettings>, String> {
    check_auth(&state, &token, vec!["MANAGE_SETTINGS"]).await?;
    state.db.read().await.get_system_settings().await
}

#[tauri::command]
pub async fn save_system_settings(state: State<'_, AppState>, token: String, settings: SystemSettings) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["MANAGE_SETTINGS"]).await?;
    state.db.read().await.save_system_settings(settings, user.id.unwrap_or(0)).await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MobilePairingResult {
    code: String,
    qr_code_image: String,
}

#[tauri::command]
pub async fn generate_mobile_pairing(state: State<'_, AppState>, token: String) -> Result<MobilePairingResult, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    
    let license_info = state.db.read().await.get_license_info().await?;
    let limits = LicenseLimits::from_tier(&license_info.tier);
    
    if !limits.has_mobile {
        return Err("Mobile app is not available in your license tier. Please upgrade to Professional or Enterprise.".to_string());
    }
    
    let code: String = (0..8)
        .map(|_| {
            let idx = rand::random::<u8>() % 36;
            if idx < 10 {
                (b'0' + idx) as char
            } else {
                (b'A' + idx - 10) as char
            }
        })
        .collect();
    
    let pairing_data = format!("PB:{}:{}", code, license_info.tier);
    
    // Generate real QR code
    let code_qr = qrcode::QrCode::new(pairing_data.as_bytes())
        .map_err(|e| format!("Failed to create QR code: {}", e))?;
    
    // Render as image
    let image = code_qr.render::<image::Luma<u8>>().build();
    let mut buffer = std::io::Cursor::new(Vec::new());
    
    // Create dynamic image from Luma buffer
    let dynamic_image = image::DynamicImage::ImageLuma8(image);
    dynamic_image.write_to(&mut buffer, image::ImageFormat::Png)
        .map_err(|e| format!("Failed to write QR image: {}", e))?;
    
    let base64_image = base64::Engine::encode(&base64::prelude::BASE64_STANDARD, buffer.get_ref());
    let qr_code_image = format!("data:image/png;base64,{}", base64_image);
    
    Ok(MobilePairingResult {
        code,
        qr_code_image,
    })
}

#[tauri::command]
pub async fn get_business_configuration(state: State<'_, AppState>, token: String) -> Result<Option<BusinessConfiguration>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_business_configuration().await
}

#[tauri::command]
pub async fn save_business_configuration(state: State<'_, AppState>, config: BusinessConfiguration, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.save_business_configuration(config.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "BusinessConfig".to_string(), Some("BusinessConfiguration".to_string()), Some(id as i32), Some(format!("Saved business configuration: {} - {}", config.business_type, config.company_name.clone().unwrap_or_default())), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_business_configuration(state: State<'_, AppState>, config: BusinessConfiguration, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_business_configuration(config.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "BusinessConfig".to_string(), Some("BusinessConfiguration".to_string()), config.id, Some(format!("Updated business configuration: {} - {}", config.business_type, config.company_name.clone().unwrap_or_default())), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_roles(state: State<'_, AppState>, token: String) -> Result<Vec<Role>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_roles().await
}

#[tauri::command]
pub async fn add_role(state: State<'_, AppState>, name: String, description: Option<String>, token: String) -> Result<i64, String> {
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
pub async fn get_permissions(state: State<'_, AppState>, token: String) -> Result<Vec<Permission>, String> {
    check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    state.db.read().await.get_permissions().await
}

#[tauri::command]
pub async fn get_role_permissions(state: State<'_, AppState>, role_id: i32, token: String) -> Result<Vec<i32>, String> {
    check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let perms = state.db.read().await.get_role_permissions(role_id).await?;
    Ok(perms.into_iter().map(|p| p.id).collect())
}

#[tauri::command]
pub async fn update_role_permissions(state: State<'_, AppState>, role_id: i32, permission_ids: Vec<i32>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let db = state.db.read().await;
    db.update_role_permissions(role_id, permission_ids.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "RoleManagement".to_string(), Some("RolePermissions".to_string()), Some(role_id), Some(format!("Updated permissions: {:?}", permission_ids)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_feature_toggles(state: State<'_, AppState>, token: String) -> Result<Vec<FeatureToggle>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_feature_toggles().await
}

#[tauri::command]
pub async fn set_feature_toggle(state: State<'_, AppState>, key: String, is_enabled: bool, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let db = state.db.read().await;
    db.set_feature_toggle(key.clone(), is_enabled).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "SystemConfig".to_string(), Some("FeatureToggle".to_string()), None, Some(format!("Set {} to {}", key, is_enabled)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_integrations(state: State<'_, AppState>, token: String) -> Result<Vec<Integration>, String> {
    check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    state.db.read().await.get_integrations().await
}

#[tauri::command]
pub async fn toggle_integration(state: State<'_, AppState>, id: i32, is_connected: bool, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let db = state.db.read().await;
    db.toggle_integration(id, is_connected).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "SystemConfig".to_string(), Some("Integration".to_string()), Some(id), Some(format!("Toggled integration: {}", is_connected)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn configure_integration(state: State<'_, AppState>, id: i32, api_key: Option<String>, config_json: Option<String>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let db = state.db.read().await;
    db.configure_integration(id, api_key, config_json).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "SystemConfig".to_string(), Some("Integration".to_string()), Some(id), Some("Configured integration".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn seed_demo_data(state: State<'_, AppState>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let db = state.db.read().await;
    db.seed_demo_data().await?;
    let _ = db.log_activity(user.id, "create".to_string(), "SystemConfig".to_string(), Some("DemoData".to_string()), None, Some("Seeded demo data".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn reset_database(state: State<'_, AppState>, token: String) -> Result<(), String> {
    let _ = check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let db = state.db.read().await;
    db.reset_database().await?;
    
    let mut sessions = state.sessions.write().await;
    sessions.clear();
    
    Ok(())
}

#[tauri::command]
pub async fn save_db_config(app: tauri::AppHandle, state: State<'_, AppState>, config: DbConfig) -> Result<(), String> {
    let app_dir = crate::app_data_dir(&app);
    let mut cfg = config.clone();
    if cfg.db_type == "Local" {
        let input = if cfg.connection_string.trim().is_empty() { None } else { Some(cfg.connection_string.clone()) };
        let conn = crate::setup::local::ensure_local_db(&app, input).await
            .map_err(|e| e.to_string())?;
        cfg.connection_string = conn;
    }
    cfg.connection_string = crate::add_connect_timeout(&cfg.connection_string);
    cfg.save(&app_dir)?;

    let new_db: Box<dyn Database + Send + Sync> = match cfg.db_type.as_str() {
        "Embedded" => {
            tracing::info!("Initializing Embedded DB...");
            let conn = crate::setup::embedded::start_embedded_postgres(&app).await.map_err(|e| e.to_string())?;
            cfg.connection_string = conn.clone();
            
            let conn_clone = conn.clone();
            db::postgres_init::init_db(&conn_clone).await
            .map_err(|e| format!("Init DB failed: {:?}", e))?;

            let pg_db = crate::db::PostgresDatabase::new(&conn).map_err(|e| e.to_string())?;
            Box::new(pg_db)
        }
        "Local" | "Cloud" => {
             let conn = crate::add_connect_timeout(&cfg.connection_string);
             tracing::info!("Initializing DB connection to: {}", conn);
              
             let conn_clone = conn.clone();
             db::postgres_init::init_db(&conn_clone).await
             .map_err(|e| format!("Init DB failed: {:?}", e))?;

             let pg_db = crate::db::PostgresDatabase::new(&conn).map_err(|e| e.to_string())?;
              Box::new(pg_db)
        }
        _ => return Err("Invalid database type".to_string()),
    };
    
    *state.db.write().await = new_db;
    
    Ok(())
}

#[tauri::command]
pub async fn ensure_local_db(app: tauri::AppHandle, connection_string: Option<String>) -> Result<String, String> {
    crate::setup::local::ensure_local_db(&app, connection_string).await
}

#[tauri::command]
pub async fn cleanup_local_db(app: tauri::AppHandle) -> Result<(), String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || crate::setup::local::cleanup_local_db(&handle))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn check_embedded_pg_available(app: tauri::AppHandle) -> Result<bool, String> {
    Ok(crate::setup::embedded::embedded_available(&app))
}

#[tauri::command]
pub fn check_postgres_installed() -> Result<bool, String> {
    Ok(crate::setup::local::postgres_installed())
}

#[tauri::command]
pub fn exit_app(app: tauri::AppHandle) -> Result<(), String> {
    app.exit(0);
    Ok(())
}
