use tauri::State;
use crate::{AppState, models::{NotificationTemplate, Notification, NotificationPreference, Comment, ActivityFeedItem, InternalMessage}};
use super::auth::check_auth;

#[tauri::command]
pub async fn get_notification_templates(state: State<'_, AppState>, token: String) -> Result<Vec<NotificationTemplate>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.get_notification_templates().await
}

#[tauri::command]
pub async fn add_notification_template(state: State<'_, AppState>, template: NotificationTemplate, token: String) -> Result<i64, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.add_notification_template(template).await
}

#[tauri::command]
pub async fn update_notification_template(state: State<'_, AppState>, template: NotificationTemplate, token: String) -> Result<(), String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.update_notification_template(template).await
}

#[tauri::command]
pub async fn delete_notification_template(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.delete_notification_template(id).await
}

#[tauri::command]
pub async fn get_my_notifications(state: State<'_, AppState>, token: String) -> Result<Vec<Notification>, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_notifications(user.id, None).await
}

#[tauri::command]
pub async fn mark_notification_read(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec![]).await?;
    state.db.read().await.mark_notification_read(id).await
}

#[tauri::command]
pub async fn get_notification_preferences(state: State<'_, AppState>, token: String) -> Result<NotificationPreference, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    Ok(state.db.read().await.get_notification_preferences(user.id.unwrap_or(0)).await?.unwrap_or(NotificationPreference { id: None, user_id: 0, notify_email: true, notify_sms: true, notify_push: true, notify_in_app: true, email_digest: "none".to_string() }))
}

#[tauri::command]
pub async fn save_notification_preferences(state: State<'_, AppState>, prefs: NotificationPreference, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let mut prefs = prefs;
    prefs.user_id = user.id.unwrap_or(0);
    let _id = state.db.read().await.save_notification_preferences(prefs).await?;
    Ok(())
}

#[tauri::command]
pub async fn get_comments(state: State<'_, AppState>, entity_type: String, entity_id: i32, token: String) -> Result<Vec<Comment>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_comments(entity_type, entity_id).await
}

#[tauri::command]
pub async fn add_comment(state: State<'_, AppState>, comment: Comment, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let mut comment = comment;
    comment.author_id = user.id;
    let db = state.db.read().await;
    let id = db.add_comment(comment).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Comment".to_string(), Some("Comment".to_string()), Some(id as i32), Some("Added comment".to_string()), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_comment(state: State<'_, AppState>, comment: Comment, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    let comments = db.get_comments(comment.entity_type.clone(), comment.entity_id).await?;
    let existing = comments.into_iter().find(|c| c.id == comment.id && c.author_id == user.id)
        .ok_or("Comment not found or you don't have permission to edit it")?;
    let mut comment = comment;
    comment.author_id = existing.author_id;
    comment.is_edited = true;
    db.update_comment(comment).await
}

#[tauri::command]
pub async fn delete_comment(state: State<'_, AppState>, id: i32, entity_type: String, entity_id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    let comments = db.get_comments(entity_type.clone(), entity_id).await?;
    let existing = comments.into_iter().find(|c| c.id == Some(id))
        .ok_or("Comment not found")?;
    
    if existing.author_id != user.id && user.role != "CEO" && user.role != "Manager" {
        return Err("You don't have permission to delete this comment".to_string());
    }
    
    db.delete_comment(id).await
}

#[tauri::command]
pub async fn get_activity_feed(state: State<'_, AppState>, entity_type: Option<String>, limit: Option<i32>, token: String) -> Result<Vec<ActivityFeedItem>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_activity_feed(Some(limit.unwrap_or(50))).await
}

#[tauri::command]
pub async fn get_messages(state: State<'_, AppState>, token: String) -> Result<Vec<InternalMessage>, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_messages(user.id, None).await
}

#[tauri::command]
pub async fn send_message(state: State<'_, AppState>, message: InternalMessage, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let mut message = message;
    message.sender_id = user.id;
    message.sent_at = Some(chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string());
    let db = state.db.read().await;
    let id = db.send_message(message).await?;
    let _ = db.log_activity(user.id, "send".to_string(), "Message".to_string(), Some("InternalMessage".to_string()), Some(id as i32), Some("Sent internal message".to_string()), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn mark_message_read(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec![]).await?;
    state.db.read().await.mark_message_read(id).await
}

#[tauri::command]
pub async fn delete_message(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec![]).await?;
    state.db.read().await.delete_message(id, user.id.unwrap_or(0)).await
}
