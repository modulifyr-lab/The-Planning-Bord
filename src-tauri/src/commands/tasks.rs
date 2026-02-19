use tauri::State;
use crate::{AppState, models::Task};
use super::auth::check_auth;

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
    println!("tasks.add_task: Adding task '{}' with priority '{}' and status '{}'", task.title, task.priority, task.status);
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    println!("tasks.add_task: User {:?} authenticated successfully", user.id);
    let db = state.db.read().await;
    let id = db.add_task(task.clone()).await.map_err(|e| {
        println!("tasks.add_task: Database error - {}", e);
        e
    })?;
    println!("tasks.add_task: Successfully added task with ID: {}", id);
    let _ = db.log_activity(user.id, "create".to_string(), "TaskManagement".to_string(), Some("Task".to_string()), Some(id as i32), Some(format!("Added task: {}", task.title)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_task(state: State<'_, AppState>, task: Task, token: String) -> Result<(), String> {
    println!("tasks.update_task: Updating task '{}' (ID: {:?})", task.title, task.id);
    let user = check_auth(&state, &token, vec![]).await?;
    println!("tasks.update_task: User {:?} authenticated successfully", user.id);
    
    if user.role == "CEO" || user.role == "Manager" {
        println!("tasks.update_task: User {:?} is {}, allowing full update", user.id, user.role);
        let db = state.db.read().await;
        db.update_task(task.clone()).await.map_err(|e| {
            println!("tasks.update_task: Database error - {}", e);
            e
        })?;
        println!("tasks.update_task: Successfully updated task");
        let _ = db.log_activity(user.id, "update".to_string(), "TaskManagement".to_string(), Some("Task".to_string()), task.id.map(|i| i as i32), Some(format!("Updated task: {}", task.title)), None, None).await;
        return Ok(());
    }

    let db = state.db.read().await;
    if let Some(employee) = db.get_employee_by_email(user.email.clone()).await? {
        if let Some(emp_id) = employee.id {
             let tasks = db.get_tasks_by_employee(emp_id).await?;
             if let Some(existing_task) = tasks.iter().find(|t| t.id == task.id) {
                 let mut task_to_update = existing_task.clone();
                 task_to_update.status = task.status.clone();
                 
                 db.update_task(task_to_update).await?;
                 let _ = db.log_activity(user.id, "update_status".to_string(), "TaskManagement".to_string(), Some("Task".to_string()), task.id.map(|i| i as i32), Some(format!("Updated task status: {}", task.status)), None, None).await;
                 return Ok(());
             }
        }
    }
    
    Err("Insufficient permissions to update this task".to_string())
}

#[tauri::command]
pub async fn delete_task(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_task(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "TaskManagement".to_string(), Some("Task".to_string()), Some(id), Some("Deleted task".to_string()), None, None).await;
    Ok(())
}
