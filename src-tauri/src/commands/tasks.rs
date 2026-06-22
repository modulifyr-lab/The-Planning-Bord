use tauri::State;
use crate::{AppState, models::Task};
use super::auth::check_auth;
use serde_json::json;

#[tauri::command]
pub async fn get_tasks(state: State<'_, AppState>, token: String) -> Result<Vec<Task>, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    
    if user.role != "CEO" && user.role != "Manager" {
        if let Some(employee) = db.get_employee_by_email(user.email.clone()).await? {
             if let Some(emp_id) = employee.id {
                 return db.get_tasks_by_employee(emp_id as i32).await;
             }
        }
        return Ok(vec![]);
    }
    
    db.get_tasks().await
}

#[tauri::command]
pub async fn add_task(state: State<'_, AppState>, task: Task, token: String) -> Result<i64, String> {
    tracing::debug!("tasks.add_task: Adding task '{}' with priority '{}' and status '{}'", task.title, task.priority, task.status);
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    tracing::info!("tasks.add_task: User {:?} authenticated successfully", user.id);
    
    let id = {
        let db = state.db.read().await;
        let id = db.add_task(task.clone()).await.map_err(|e| {
            tracing::debug!("tasks.add_task: Database error - {}", e);
            e
        })?;
        tracing::debug!("tasks.add_task: Successfully added task with ID: {}", id);
        let _ = db.log_activity(user.id, "create".to_string(), "TaskManagement".to_string(), Some("Task".to_string()), Some(id as i32), Some(format!("Added task: {}", task.title)), None, None).await;
        id
    };

    // Trigger automation
    if let Err(e) = state.automation.process_event("task_created", "task", id as i32, &json!(task)).await {
        tracing::debug!("Automation error: {}", e);
    }

    Ok(id)
}

#[tauri::command]
pub async fn update_task(state: State<'_, AppState>, task: Task, token: String) -> Result<(), String> {
    tracing::debug!("tasks.update_task: Updating task '{}' (ID: {:?})", task.title, task.id);
    let user = check_auth(&state, &token, vec![]).await?;
    tracing::info!("tasks.update_task: User {:?} authenticated successfully", user.id);
    
    let task_id = task.id.unwrap_or(0);

    if user.role == "CEO" || user.role == "Manager" {
        tracing::info!("tasks.update_task: User {:?} is {}, allowing full update", user.id, user.role);
        {
            let db = state.db.read().await;
            db.update_task(task.clone()).await.map_err(|e| {
                tracing::debug!("tasks.update_task: Database error - {}", e);
                e
            })?;
            tracing::debug!("tasks.update_task: Successfully updated task");
            let _ = db.log_activity(user.id, "update".to_string(), "TaskManagement".to_string(), Some("Task".to_string()), task.id.map(|i| i as i32), Some(format!("Updated task: {}", task.title)), None, None).await;
        }

        // Trigger automation
        if let Err(e) = state.automation.process_event("task_updated", "task", task_id, &json!(task)).await {
            tracing::debug!("Automation error: {}", e);
        }

        return Ok(());
    }

    let (success, updated_task_data) = {
        let db = state.db.read().await;
        if let Some(employee) = db.get_employee_by_email(user.email.clone()).await? {
            if let Some(emp_id) = employee.id {
                 let tasks = db.get_tasks_by_employee(emp_id).await?;
                 if let Some(existing_task) = tasks.iter().find(|t| t.id == task.id) {
                     let mut task_to_update = existing_task.clone();
                     task_to_update.status = task.status.clone();
                     
                     db.update_task(task_to_update.clone()).await?;
                     let _ = db.log_activity(user.id, "update_status".to_string(), "TaskManagement".to_string(), Some("Task".to_string()), task.id.map(|i| i as i32), Some(format!("Updated task status: {}", task.status)), None, None).await;
                     (true, Some(task_to_update))
                 } else {
                     (false, None)
                 }
            } else { (false, None) }
        } else { (false, None) }
    };

    if success {
        if let Some(t) = updated_task_data {
            if let Err(e) = state.automation.process_event("task_updated", "task", task_id, &json!(t)).await {
                tracing::debug!("Automation error: {}", e);
            }
        }
        Ok(())
    } else {
        Err("Insufficient permissions to update this task".to_string())
    }
}

#[tauri::command]
pub async fn delete_task(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_task(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "TaskManagement".to_string(), Some("Task".to_string()), Some(id), Some("Deleted task".to_string()), None, None).await;
    Ok(())
}
