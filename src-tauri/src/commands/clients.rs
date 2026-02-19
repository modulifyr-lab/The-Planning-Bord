use tauri::State;
use crate::{AppState, models::Client};
use super::auth::check_auth;

#[tauri::command]
pub async fn get_clients(state: State<'_, AppState>, token: String) -> Result<Vec<Client>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_clients().await
}

#[tauri::command]
pub async fn add_client(state: State<'_, AppState>, client: Client, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_client(client.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Clients".to_string(), Some("Client".to_string()), Some(id as i32), Some(format!("Added client: {}", client.company_name)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_client(state: State<'_, AppState>, client: Client, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_client(client.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Clients".to_string(), Some("Client".to_string()), client.id, Some(format!("Updated client: {}", client.company_name)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn delete_client(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_client(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "Clients".to_string(), Some("Client".to_string()), Some(id), Some("Deleted client".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_client_by_id(state: State<'_, AppState>, id: i32, token: String) -> Result<Option<Client>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_client_by_id(id).await
}
