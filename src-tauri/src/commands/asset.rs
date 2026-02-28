use tauri::State;
use crate::{AppState, models::Asset};
use super::auth::check_auth;

#[tauri::command]
pub async fn get_assets(state: State<'_, AppState>, token: String) -> Result<Vec<Asset>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_assets().await
}

#[tauri::command]
pub async fn save_asset(state: State<'_, AppState>, asset: Asset, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    let db = state.db.read().await;
    
    let id = if let Some(id) = asset.id {
        db.update_asset(asset.clone()).await?;
        id as i64
    } else {
        db.add_asset(asset.clone()).await?
    };

    let _ = db.log_activity(
        user.id,
        if asset.id.is_some() { "update".to_string() } else { "create".to_string() },
        "AssetManagement".to_string(),
        Some("Asset".to_string()),
        Some(id as i32),
        Some(format!("Saved asset: {}", asset.name)),
        None,
        None
    ).await;

    Ok(id)
}

#[tauri::command]
pub async fn delete_asset(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    let db = state.db.read().await;
    db.delete_asset(id).await?;
    
    let _ = db.log_activity(
        user.id,
        "delete".to_string(),
        "AssetManagement".to_string(),
        Some("Asset".to_string()),
        Some(id),
        Some("Deleted asset".to_string()),
        None,
        None
    ).await;

    Ok(())
}
