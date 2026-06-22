use tauri::State;
use crate::{AppState, models::{Project, ProjectTask, ProjectAssignment, ProjectPhase, ProjectMilestone, ProjectTimeline, ProjectProfitability}};
use super::auth::{check_auth, get_client_info};

#[tauri::command]
pub async fn get_projects(state: State<'_, AppState>, token: String) -> Result<Vec<Project>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_projects().await
}

#[tauri::command]
pub async fn get_project_profitability(state: State<'_, AppState>, project_id: i32, token: String) -> Result<ProjectProfitability, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_project_profitability(project_id).await
}

#[tauri::command]
pub async fn add_project(state: State<'_, AppState>, project: Project, token: String) -> Result<i64, String> {
    tracing::debug!("projects.add_project: Attempting to add project '{}' with status '{}'", project.name, project.status);
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    tracing::info!("projects.add_project: User authenticated - ID: {:?}", user.id);
    let db = state.db.read().await;
    tracing::debug!("projects.add_project: Adding project to database...");
    let id = db.add_project(project.clone()).await.map_err(|e| {
        tracing::debug!("projects.add_project: Database error - {}", e);
        e
    })?;
    tracing::info!("projects.add_project: Project added successfully with ID: {}", id);
    let _ = db.log_activity(user.id, "create".to_string(), "ProjectManagement".to_string(), Some("Project".to_string()), Some(id as i32), Some(format!("Added project: {}", project.name)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_project(state: State<'_, AppState>, project: Project, token: String) -> Result<(), String> {
    tracing::debug!("projects.update_project: Attempting to update project '{}' (ID: {:?})", project.name, project.id);
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    tracing::info!("projects.update_project: User authenticated - ID: {:?}", user.id);
    let db = state.db.read().await;
    tracing::debug!("projects.update_project: Updating project in database...");
    db.update_project(project.clone()).await.map_err(|e| {
        tracing::debug!("projects.update_project: Database error - {}", e);
        e
    })?;
    tracing::info!("projects.update_project: Project updated successfully");
    let _ = db.log_activity(user.id, "update".to_string(), "ProjectManagement".to_string(), Some("Project".to_string()), project.id, Some(format!("Updated project: {}", project.name)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn delete_project(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let (ip, ua) = get_client_info(&state, &token).await;
    let db = state.db.read().await;
    db.delete_project(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "ProjectManagement".to_string(), Some("Project".to_string()), Some(id), Some("Deleted project".to_string()), ip, ua).await;
    Ok(())
}

#[tauri::command]
pub async fn get_project_tasks(state: State<'_, AppState>, project_id: i32, token: String) -> Result<Vec<ProjectTask>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_project_tasks(project_id).await
}

#[tauri::command]
pub async fn add_project_task(state: State<'_, AppState>, task: ProjectTask, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec![]).await?;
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
pub async fn update_project_task(state: State<'_, AppState>, task: ProjectTask, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec![]).await?;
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
pub async fn delete_project_task(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    db.delete_project_task(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "ProjectManagement".to_string(), Some("ProjectTask".to_string()), Some(id), Some("Deleted task".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_project_timeline(state: State<'_, AppState>, project_id: i32, token: String) -> Result<ProjectTimeline, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_project_timeline(project_id).await
}

#[tauri::command]
pub async fn add_project_phase(state: State<'_, AppState>, phase: ProjectPhase, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_project_phase(phase.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "ProjectManagement".to_string(), Some("ProjectPhase".to_string()), Some(id as i32), Some(format!("Added phase: {} to project {}", phase.name, phase.project_id)), None, None).await;
    Ok(id.into())
}

#[tauri::command]
pub async fn update_project_phase(state: State<'_, AppState>, phase: ProjectPhase, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_project_phase(phase.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "ProjectManagement".to_string(), Some("ProjectPhase".to_string()), phase.id, Some(format!("Updated phase: {}", phase.name)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn delete_project_phase(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_project_phase(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "ProjectManagement".to_string(), Some("ProjectPhase".to_string()), Some(id), Some("Deleted phase".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn add_project_milestone(state: State<'_, AppState>, milestone: ProjectMilestone, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_project_milestone(milestone.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "ProjectManagement".to_string(), Some("ProjectMilestone".to_string()), Some(id as i32), Some(format!("Added milestone: {} to project {}", milestone.name, milestone.project_id)), None, None).await;
    Ok(id.into())
}

#[tauri::command]
pub async fn update_project_milestone(state: State<'_, AppState>, milestone: ProjectMilestone, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_project_milestone(milestone.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "ProjectManagement".to_string(), Some("ProjectMilestone".to_string()), milestone.id, Some(format!("Updated milestone: {}", milestone.name)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn delete_project_milestone(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_project_milestone(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "ProjectManagement".to_string(), Some("ProjectMilestone".to_string()), Some(id), Some("Deleted milestone".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn assign_project_employee(state: State<'_, AppState>, project_id: i32, employee_id: i32, role: String, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.assign_project_employee(project_id, employee_id, role.clone()).await?;
    let _ = db.log_activity(user.id, "assign".to_string(), "ProjectManagement".to_string(), Some("ProjectAssignment".to_string()), Some(project_id), Some(format!("Assigned emp {} as {}", employee_id, role)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_project_assignments(state: State<'_, AppState>, project_id: i32, token: String) -> Result<Vec<ProjectAssignment>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_project_assignments(project_id).await
}

#[tauri::command]
pub async fn get_all_project_assignments(state: State<'_, AppState>, token: String) -> Result<Vec<ProjectAssignment>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.get_all_project_assignments().await
}

#[tauri::command]
pub async fn remove_project_assignment(state: State<'_, AppState>, project_id: i32, employee_id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.remove_project_assignment(project_id, employee_id).await?;
    let _ = db.log_activity(user.id, "remove_assignment".to_string(), "ProjectManagement".to_string(), Some("ProjectAssignment".to_string()), Some(project_id), Some(format!("Removed emp {} from project", employee_id)), None, None).await;
    Ok(())
}
