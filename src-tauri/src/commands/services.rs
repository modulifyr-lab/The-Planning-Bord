use tauri::State;
use crate::{AppState, models::{Service, ServiceContract, Quote, QuoteItem, SalesOrder, TimeEntry, ApprovalRequest}};
use super::auth::check_auth;
use serde_json::json;

#[tauri::command]
pub async fn get_services(state: State<'_, AppState>, token: String) -> Result<Vec<Service>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_services().await
}

#[tauri::command]
pub async fn add_service(state: State<'_, AppState>, service: Service, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_service(service.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Services".to_string(), Some("Service".to_string()), Some(id as i32), Some(format!("Added service: {}", service.name)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_service(state: State<'_, AppState>, service: Service, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_service(service.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Services".to_string(), Some("Service".to_string()), service.id, Some(format!("Updated service: {}", service.name)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn delete_service(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_service(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "Services".to_string(), Some("Service".to_string()), Some(id), Some("Deleted service".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_service_contracts(state: State<'_, AppState>, client_id: Option<i32>, token: String) -> Result<Vec<ServiceContract>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_service_contracts(client_id).await
}

#[tauri::command]
pub async fn add_service_contract(state: State<'_, AppState>, contract: ServiceContract, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_service_contract(contract.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "ServiceContracts".to_string(), Some("ServiceContract".to_string()), Some(id as i32), Some(format!("Added contract: {}", contract.title)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_service_contract(state: State<'_, AppState>, contract: ServiceContract, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_service_contract(contract.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "ServiceContracts".to_string(), Some("ServiceContract".to_string()), contract.id, Some(format!("Updated contract: {}", contract.title)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn delete_service_contract(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_service_contract(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "ServiceContracts".to_string(), Some("ServiceContract".to_string()), Some(id), Some("Deleted contract".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_quotes(state: State<'_, AppState>, client_id: Option<i32>, token: String) -> Result<Vec<Quote>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_quotes(client_id).await
}

#[tauri::command]
pub async fn add_quote(state: State<'_, AppState>, quote: Quote, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_quote(quote.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Quotes".to_string(), Some("Quote".to_string()), Some(id as i32), Some(format!("Added quote: {}", quote.quote_number)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_quote(state: State<'_, AppState>, quote: Quote, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_quote(quote.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Quotes".to_string(), Some("Quote".to_string()), quote.id, Some(format!("Updated quote: {}", quote.quote_number)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn delete_quote(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_quote(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "Quotes".to_string(), Some("Quote".to_string()), Some(id), Some("Deleted quote".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_quote_items(state: State<'_, AppState>, quote_id: i32, token: String) -> Result<Vec<QuoteItem>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_quote_items(quote_id).await
}

#[tauri::command]
pub async fn add_quote_item(state: State<'_, AppState>, item: QuoteItem, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.add_quote_item(item.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Quotes".to_string(), Some("QuoteItem".to_string()), Some(id as i32), Some(format!("Added quote item: {}", item.description)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_quote_item(state: State<'_, AppState>, item: QuoteItem, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_quote_item(item.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Quotes".to_string(), Some("QuoteItem".to_string()), item.id, Some(format!("Updated quote item: {}", item.description)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn delete_quote_item(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_quote_item(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "Quotes".to_string(), Some("QuoteItem".to_string()), Some(id), Some("Deleted quote item".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_sales_orders(state: State<'_, AppState>, token: String) -> Result<Vec<SalesOrder>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance", "Inventory"]).await?;
    state.db.read().await.get_sales_orders().await
}

#[tauri::command]
pub async fn get_sales_order(state: State<'_, AppState>, id: i32, token: String) -> Result<Option<SalesOrder>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance", "Inventory"]).await?;
    state.db.read().await.get_sales_order(id).await
}

#[tauri::command]
pub async fn create_sales_order(state: State<'_, AppState>, mut order: SalesOrder, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    order.created_by_user_id = user.id;

    let db = state.db.read().await;

    // Check for active approval chain for SalesOrder
    let chains = db.get_approval_chains().await?;
    let so_chain = chains.iter().find(|c| c.entity_type == "SalesOrder" && c.is_active);

    if let Some(_) = so_chain {
        order.status = "Pending Approval".to_string();
    }

    let id = db.create_sales_order(order.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Sales".to_string(), Some("SalesOrder".to_string()), Some(id as i32), Some(format!("Created Sales Order for Client: {:?}", order.client_id)), None, None).await;

    if let Some(chain) = so_chain {
        let request = ApprovalRequest {
            id: None,
            chain_id: chain.id.unwrap_or(0),
            entity_type: "SalesOrder".to_string(),
            entity_id: id as i32,
            current_step: 1,
            status: "pending".to_string(),
            requested_by: user.id,
            requested_at: chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
            completed_at: None,
            notes: None,
        };
        db.create_approval_request(request).await?;
        
        let _ = db.log_activity(user.id, "create".to_string(), "Approval".to_string(), Some("ApprovalRequest".to_string()), None, Some(format!("Created approval request for SalesOrder #{}", id)), None, None).await;
    }

    // Trigger automation
    if let Err(e) = state.automation.process_event("sales_order_created", "sales_order", id as i32, &json!(order)).await {
        tracing::debug!("Automation error: {}", e);
    }

    Ok(id)
}

#[tauri::command]
pub async fn ship_sales_order(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    db.ship_sales_order(id).await?;
    let _ = db.log_activity(user.id, "ship".to_string(), "Sales".to_string(), Some("SalesOrder".to_string()), Some(id), Some("Shipped Sales Order".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn update_sales_order_status(state: State<'_, AppState>, id: i32, status: String, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_sales_order_status(id, status.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Sales".to_string(), Some("SalesOrder".to_string()), Some(id), Some(format!("Updated Sales Order status to {}", status)), None, None).await;
    
    // Trigger automation
    // Construct minimal object or fetch fresh? Fetching is safer for conditions.
    if let Ok(Some(order)) = db.get_sales_order(id).await {
         if let Err(e) = state.automation.process_event("sales_order_updated", "sales_order", id, &json!(order)).await {
            tracing::debug!("Automation error: {}", e);
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn create_sales_return(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    db.create_sales_return(id).await?;
    let _ = db.log_activity(user.id, "return".to_string(), "Sales".to_string(), Some("SalesOrder".to_string()), Some(id), Some("Created Sales Return".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_time_entries(state: State<'_, AppState>, employee_id: Option<i32>, client_id: Option<i32>, project_id: Option<i32>, token: String) -> Result<Vec<TimeEntry>, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_time_entries(employee_id, client_id, project_id).await
}

#[tauri::command]
pub async fn add_time_entry(state: State<'_, AppState>, entry: TimeEntry, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    let id = db.add_time_entry(entry.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "TimeTracking".to_string(), Some("TimeEntry".to_string()), Some(id as i32), Some(format!("Added time entry for client {:?} on {}", entry.client_id, entry.start_time)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_time_entry(state: State<'_, AppState>, entry: TimeEntry, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    db.update_time_entry(entry.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "TimeTracking".to_string(), Some("TimeEntry".to_string()), entry.id, Some("Updated time entry".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn delete_time_entry(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    db.delete_time_entry(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "TimeTracking".to_string(), Some("TimeEntry".to_string()), Some(id), Some("Deleted time entry".to_string()), None, None).await;
    Ok(())
}
