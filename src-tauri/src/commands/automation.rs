use tauri::State;
use crate::{AppState, models::{Workflow, WorkflowTrigger, WorkflowAction, WorkflowExecution, ApprovalChain, ApprovalStep, ApprovalRequest, ApprovalAction, ScheduledTask, ScheduledTaskLog}};
use super::auth::check_auth;

#[tauri::command]
pub async fn get_workflows(state: State<'_, AppState>, token: String) -> Result<Vec<Workflow>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.get_workflows().await
}

#[tauri::command]
pub async fn add_workflow(state: State<'_, AppState>, workflow: Workflow, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let workflow_name = workflow.name.clone();
    let id = db.add_workflow(workflow).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Workflow".to_string(), Some("Workflow".to_string()), Some(id as i32), Some(format!("Created workflow: {}", workflow_name)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_workflow(state: State<'_, AppState>, workflow: Workflow, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_workflow(workflow.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Workflow".to_string(), Some("Workflow".to_string()), workflow.id, Some(format!("Updated workflow: {}", workflow.name)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn delete_workflow(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_workflow(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "Workflow".to_string(), Some("Workflow".to_string()), Some(id), Some("Deleted workflow".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_workflow_triggers(state: State<'_, AppState>, workflow_id: i32, token: String) -> Result<Vec<WorkflowTrigger>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.get_workflow_triggers(workflow_id).await
}

#[tauri::command]
pub async fn add_workflow_trigger(state: State<'_, AppState>, trigger: WorkflowTrigger, token: String) -> Result<i64, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.add_workflow_trigger(trigger).await
}

#[tauri::command]
pub async fn update_workflow_trigger(state: State<'_, AppState>, trigger: WorkflowTrigger, token: String) -> Result<(), String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.update_workflow_trigger(trigger).await
}

#[tauri::command]
pub async fn delete_workflow_trigger(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.delete_workflow_trigger(id).await
}

#[tauri::command]
pub async fn get_workflow_actions(state: State<'_, AppState>, workflow_id: i32, token: String) -> Result<Vec<WorkflowAction>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.get_workflow_actions(workflow_id).await
}

#[tauri::command]
pub async fn add_workflow_action(state: State<'_, AppState>, action: WorkflowAction, token: String) -> Result<i64, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.add_workflow_action(action).await
}

#[tauri::command]
pub async fn update_workflow_action(state: State<'_, AppState>, action: WorkflowAction, token: String) -> Result<(), String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.update_workflow_action(action).await
}

#[tauri::command]
pub async fn delete_workflow_action(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.delete_workflow_action(id).await
}

#[tauri::command]
pub async fn get_workflow_executions(state: State<'_, AppState>, workflow_id: i32, token: String) -> Result<Vec<WorkflowExecution>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.get_workflow_executions(Some(workflow_id)).await
}

#[tauri::command]
pub async fn get_approval_chains(state: State<'_, AppState>, token: String) -> Result<Vec<ApprovalChain>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.get_approval_chains().await
}

#[tauri::command]
pub async fn add_approval_chain(state: State<'_, AppState>, chain: ApprovalChain, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_approval_chain(chain).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "ApprovalChain".to_string(), Some("ApprovalChain".to_string()), Some(id as i32), Some("Created approval chain".to_string()), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_approval_chain(state: State<'_, AppState>, chain: ApprovalChain, token: String) -> Result<(), String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.update_approval_chain(chain).await
}

#[tauri::command]
pub async fn delete_approval_chain(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.delete_approval_chain(id).await
}

#[tauri::command]
pub async fn get_approval_steps(state: State<'_, AppState>, chain_id: i32, token: String) -> Result<Vec<ApprovalStep>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.get_approval_steps(chain_id).await
}

#[tauri::command]
pub async fn add_approval_step(state: State<'_, AppState>, step: ApprovalStep, token: String) -> Result<i64, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.add_approval_step(step).await
}

#[tauri::command]
pub async fn update_approval_step(state: State<'_, AppState>, step: ApprovalStep, token: String) -> Result<(), String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.update_approval_step(step).await
}

#[tauri::command]
pub async fn delete_approval_step(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.delete_approval_step(id).await
}

#[tauri::command]
pub async fn get_approval_requests(state: State<'_, AppState>, entity_type: Option<String>, status: Option<String>, token: String) -> Result<Vec<ApprovalRequest>, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    let requests = db.get_approval_requests(entity_type.clone(), None, status.clone()).await?;
    
    if user.role == "CEO" || user.role == "Manager" {
        Ok(requests)
    } else {
        Ok(requests.into_iter().filter(|r| r.requested_by == user.id).collect())
    }
}

#[tauri::command]
pub async fn create_approval_request(state: State<'_, AppState>, request: ApprovalRequest, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    let id = db.create_approval_request(request).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Approval".to_string(), Some("ApprovalRequest".to_string()), Some(id as i32), Some("Created approval request".to_string()), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn approve_request(state: State<'_, AppState>, request_id: i32, action: String, comments: Option<String>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    
    let requests = db.get_approval_requests(None, None, Some("pending".to_string())).await?;
    let request = requests.into_iter().find(|r| r.id == Some(request_id))
        .ok_or("Approval request not found")?;
    
    let new_status = if action == "approve" { "approved" } else { "rejected" };
    
    let approval_action = ApprovalAction {
        id: None,
        request_id,
        step_id: request.current_step,
        approver_id: user.id,
        action: new_status.to_string(),
        comments,
        acted_at: chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
    };
    
    db.add_approval_action(approval_action).await?;
    let entity_type = request.entity_type.clone();
    db.update_approval_request(ApprovalRequest { 
        id: Some(request_id), 
        chain_id: request.chain_id, 
        entity_type, 
        entity_id: request.entity_id, 
        current_step: request.current_step, 
        status: new_status.to_string(), 
        requested_by: request.requested_by, 
        requested_at: request.requested_at, 
        completed_at: Some(chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string()),
        notes: None 
    }).await?;
    
    let _ = db.log_activity(user.id, new_status.to_string(), "Approval".to_string(), Some("ApprovalRequest".to_string()), Some(request_id), Some(format!("Request {}: {}", new_status, request.entity_type)), None, None).await;
    
    Ok(())
}

#[tauri::command]
pub async fn get_scheduled_tasks(state: State<'_, AppState>, token: String) -> Result<Vec<ScheduledTask>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.get_scheduled_tasks().await
}

#[tauri::command]
pub async fn add_scheduled_task(state: State<'_, AppState>, task: ScheduledTask, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_scheduled_task(task).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "ScheduledTask".to_string(), Some("ScheduledTask".to_string()), Some(id as i32), Some("Created scheduled task".to_string()), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_scheduled_task(state: State<'_, AppState>, task: ScheduledTask, token: String) -> Result<(), String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.update_scheduled_task(task).await
}

#[tauri::command]
pub async fn delete_scheduled_task(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.delete_scheduled_task(id).await
}

#[tauri::command]
pub async fn get_scheduled_task_logs(state: State<'_, AppState>, task_id: i32, token: String) -> Result<Vec<ScheduledTaskLog>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    state.db.read().await.get_scheduled_task_logs(task_id).await
}
