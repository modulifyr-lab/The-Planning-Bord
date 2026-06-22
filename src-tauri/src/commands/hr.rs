use tauri::State;
use crate::{AppState, models::{Employee, Attendance, Complaint, Task, LeaveRequest}};
use super::auth::check_auth;

#[tauri::command]
pub async fn update_leave_request_status(state: State<'_, AppState>, id: i32, status: String, notes: Option<String>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    let db = state.db.read().await;
    
    db.update_leave_request_status(id, status.clone(), notes, user.id).await?;
    let _ = db.log_activity(user.id, "update_leave".to_string(), "HR".to_string(), Some("LeaveRequest".to_string()), Some(id), Some(format!("Updated leave status to {}", status)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn submit_leave_request(state: State<'_, AppState>, mut req: LeaveRequest, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;

    if let Some(emp) = db.get_employee_by_email(user.email.clone()).await? {
        req.employee_id = emp.id.ok_or("Employee ID missing")?;
        let id = db.submit_leave_request(req).await?;
        let _ = db.log_activity(user.id, "submit_leave".to_string(), "HR".to_string(), Some("LeaveRequest".to_string()), Some(id as i32), Some("Submitted leave request".to_string()), None, None).await;
        Ok(id)
    } else {
        Err("No employee record found for this user.".to_string())
    }
}

#[tauri::command]
pub async fn get_leave_requests(state: State<'_, AppState>, token: String) -> Result<Vec<LeaveRequest>, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    
    if user.role == "CEO" || user.role == "Manager" || user.role == "HR" {
        db.get_leave_requests(None).await
    } else {
        if let Some(emp) = db.get_employee_by_email(user.email.clone()).await? {
            db.get_leave_requests(emp.id).await
        } else {
            Err("No employee record found for this user.".to_string())
        }
    }
}

#[tauri::command]
pub async fn get_employees(state: State<'_, AppState>, token: String) -> Result<Vec<Employee>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    state.db.read().await.get_employees().await
}

#[tauri::command]
pub async fn add_employee(state: State<'_, AppState>, employee: Employee, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    let db = state.db.read().await;
    let id = db.add_employee(employee.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "UserManagement".to_string(), Some("Employee".to_string()), Some(id as i32), Some(format!("Added employee: {} {}", employee.first_name, employee.last_name)), None, None).await;
    drop(db);
    state.cache.invalidate_dashboard_cache().await;
    Ok(id)
}

#[tauri::command]
pub async fn update_employee(state: State<'_, AppState>, employee: Employee, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    let db = state.db.read().await;
    db.update_employee(employee.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "UserManagement".to_string(), Some("Employee".to_string()), employee.id.map(|i| i as i32), Some(format!("Updated employee: {} {}", employee.first_name, employee.last_name)), None, None).await;
    drop(db);
    state.cache.invalidate_dashboard_cache().await;
    Ok(())
}

#[tauri::command]
pub async fn delete_employee(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    let db = state.db.read().await;
    db.delete_employee(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "UserManagement".to_string(), Some("Employee".to_string()), Some(id), Some("Deleted employee".to_string()), None, None).await;
    drop(db);
    state.cache.invalidate_dashboard_cache().await;
    Ok(())
}

#[tauri::command]
pub async fn get_attendances(state: State<'_, AppState>, token: String) -> Result<Vec<Attendance>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    state.db.read().await.get_attendances().await
}

#[tauri::command]
pub async fn clock_in(state: State<'_, AppState>, mut attendance: Attendance, token: String) -> Result<i64, String> {
    tracing::debug!("hr.clock_in: Attempting to clock in user with token");
    let user = check_auth(&state, &token, vec![]).await?;
    tracing::info!("hr.clock_in: User {:?} authenticated successfully", user.id);
    let db = state.db.read().await;
    
    if let Some(emp) = db.get_employee_by_email(user.email.clone()).await? {
        attendance.employee_id = emp.id;
        tracing::debug!("hr.clock_in: Found employee {} for user {:?}", emp.id.unwrap_or(0), user.id);
    } else {
        tracing::debug!("hr.clock_in: Error - No employee record found for user {:?}", user.id);
        return Err("No employee record found for this user.".to_string());
    }
    
    let id = db.clock_in(attendance.clone()).await.map_err(|e| {
        tracing::debug!("hr.clock_in: Database error - {}", e);
        e
    })?;
    tracing::debug!("hr.clock_in: Successfully clocked in with ID: {}", id);
    let _ = db.log_activity(user.id, "clock_in".to_string(), "Attendance".to_string(), Some("Attendance".to_string()), Some(id as i32), Some(format!("Clocked in: {}", attendance.check_in)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn clock_out(state: State<'_, AppState>, mut attendance: Attendance, token: String) -> Result<(), String> {
    tracing::debug!("hr.clock_out: Attempting to clock out user with token");
    let user = check_auth(&state, &token, vec![]).await?;
    tracing::info!("hr.clock_out: User {:?} authenticated successfully", user.id);
    let db = state.db.read().await;
    
    if let Some(emp) = db.get_employee_by_email(user.email.clone()).await? {
        attendance.employee_id = emp.id;
        tracing::debug!("hr.clock_out: Found employee {} for user {:?}", emp.id.unwrap_or(0), user.id);
    } else {
        tracing::debug!("hr.clock_out: Error - No employee record found for user {:?}", user.id);
        return Err("No employee record found for this user.".to_string());
    }
    
    db.clock_out(attendance.clone()).await.map_err(|e| {
        tracing::debug!("hr.clock_out: Database error - {}", e);
        e
    })?;
    tracing::debug!("hr.clock_out: Successfully clocked out");
    let _ = db.log_activity(user.id, "clock_out".to_string(), "Attendance".to_string(), Some("Attendance".to_string()), None, Some(format!("Clocked out: {}", attendance.check_out.unwrap_or_default())), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_complaints(state: State<'_, AppState>, token: String) -> Result<Vec<Complaint>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    state.db.read().await.get_complaints().await
}

#[tauri::command]
pub async fn submit_complaint(state: State<'_, AppState>, content: String, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let submitted_at = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    
    let lines: Vec<&str> = content.lines().collect();
    let title = if lines.is_empty() { "Untitled Complaint" } else { lines[0] };
    let description = if lines.len() <= 1 { "" } else { &lines[1..].join("\n") };
    
    let complaint = Complaint {
        id: None,
        title: title.to_string(),
        description: description.to_string(),
        submitted_by_employee_id: None,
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
pub async fn resolve_complaint(state: State<'_, AppState>, id: i32, status: String, resolution: String, resolved_by: String, admin_notes: Option<String>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    let db = state.db.read().await;
    db.resolve_complaint(id, status.clone(), resolution, resolved_by, admin_notes).await?;
    let _ = db.log_activity(user.id, "resolve".to_string(), "HR".to_string(), Some("Complaint".to_string()), Some(id), Some(format!("Resolved complaint status: {}", status)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn delete_complaint(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "HR"]).await?;
    let db = state.db.read().await;
    db.delete_complaint(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "HR".to_string(), Some("Complaint".to_string()), Some(id), Some("Deleted complaint".to_string()), None, None).await;
    Ok(())
}
