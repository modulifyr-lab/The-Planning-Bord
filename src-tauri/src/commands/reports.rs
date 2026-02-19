use tauri::State;
use crate::{AppState, models::{DashboardStats, ReportSummary, ChartDataPoint, AuditLog, DashboardConfig}};
use super::auth::check_auth;

#[tauri::command]
pub async fn get_dashboard_stats(state: State<'_, AppState>, token: String) -> Result<DashboardStats, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    
    let cache_key = format!("dashboard_{}", user.id);
    if let Some(cached) = state.cache.get_dashboard_stats(&cache_key).await {
        return Ok(serde_json::from_value(cached).unwrap_or_else(|_| {
            let cache = state.cache.dashboard_stats.clone();
            tokio::spawn(async move {
                let mut c = cache.write().await;
                c.clear();
            });
            DashboardStats::default()
        }));
    }
    
    let mut stats = state.db.read().await.get_dashboard_stats().await?;

    let role = user.role.as_str();
    if role != "CEO" && role != "Manager" {
        stats.total_employees = 0;
        stats.total_payments_pending = 0;
        stats.total_revenue = 0.0;
    }

    if let Ok(json) = serde_json::to_value(&stats) {
        state.cache.set_dashboard_stats(cache_key, json, 30).await;
    }

    Ok(stats)
}

#[tauri::command]
pub async fn get_report_summary(state: State<'_, AppState>, token: String) -> Result<ReportSummary, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_report_summary().await
}

#[tauri::command]
pub async fn get_monthly_cashflow(state: State<'_, AppState>, token: String) -> Result<Vec<ChartDataPoint>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_monthly_cashflow().await
}

#[tauri::command]
pub async fn get_audit_logs(state: State<'_, AppState>, page: Option<i32>, page_size: Option<i32>, user_id: Option<i32>, action: Option<String>, category: Option<String>, date_from: Option<String>, date_to: Option<String>, token: String) -> Result<Vec<AuditLog>, String> {
    check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    state.db.read().await.get_audit_logs(page, page_size, user_id, action, category, date_from, date_to).await
}

#[tauri::command]
pub async fn export_audit_logs(state: State<'_, AppState>, token: String) -> Result<String, String> {
    check_auth(&state, &token, vec!["CEO", "Technical"]).await?;
    let logs = state.db.read().await.get_audit_logs(None, None, None, None, None, None, None).await?;
    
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

#[tauri::command]
pub async fn get_dashboard_configs(state: State<'_, AppState>, user_id: i32, token: String) -> Result<Vec<DashboardConfig>, String> {
    check_auth(&state, &token, vec![]).await?;
    let configs = state.db.read().await.get_dashboard_configs().await?;
    Ok(configs.into_iter().filter(|c| c.user_id == Some(user_id)).collect())
}

#[tauri::command]
pub async fn save_dashboard_config(state: State<'_, AppState>, config: DashboardConfig, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    db.save_dashboard_config(config.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Dashboard".to_string(), Some("DashboardConfig".to_string()), config.id, Some(format!("Saved config: {}", config.name)), None, None).await;
    Ok(1)
}
