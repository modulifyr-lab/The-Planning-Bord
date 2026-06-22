use tauri::State;
use crate::{AppState, models::{Product, Supplier, SupplierOrder, Sale, Tool, ToolAssignment, BomHeader, BomLine, BomData, InventoryBatch, VelocityReport}};
use super::auth::check_auth;

#[tauri::command]
pub async fn get_products(state: State<'_, AppState>, search: Option<String>, page: Option<i32>, page_size: Option<i32>, token: String) -> Result<serde_json::Value, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_products(search, page, page_size).await
}

#[tauri::command]
pub async fn add_product(state: State<'_, AppState>, product: Product, token: String) -> Result<i64, String> {
    tracing::debug!("inventory.add_product: Attempting to add product '{:?}' with SKU '{:?}'", product.name, product.sku);
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    tracing::info!("inventory.add_product: User authenticated - ID: {:?}", user.id);
    let db = state.db.read().await;
    tracing::debug!("inventory.add_product: Adding product to database...");
    let id = db.add_product(product.clone()).await.map_err(|e| {
        tracing::debug!("inventory.add_product: Database error - {}", e);
        e
    })?;
    tracing::info!("inventory.add_product: Product added successfully with ID: {}", id);
    let _ = db.log_activity(user.id, "create".to_string(), "Inventory".to_string(), Some("Product".to_string()), Some(id as i32), Some(format!("Added product: {}", product.name)), None, None).await;
    drop(db);
    state.cache.invalidate_dashboard_cache().await;
    Ok(id)
}

#[tauri::command]
pub async fn update_product(state: State<'_, AppState>, product: Product, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_product(product.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Inventory".to_string(), Some("Product".to_string()), product.id.map(|i| i as i32), Some(format!("Updated product: {}", product.name)), None, None).await;
    drop(db);
    state.cache.invalidate_dashboard_cache().await;
    Ok(())
}

#[tauri::command]
pub async fn delete_product(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_product(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "Inventory".to_string(), Some("Product".to_string()), Some(id), Some("Deleted product".to_string()), None, None).await;
    drop(db);
    state.cache.invalidate_dashboard_cache().await;
    Ok(())
}

#[tauri::command]
pub async fn record_sale(state: State<'_, AppState>, sale: Sale, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    let id = db.record_sale(sale.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Inventory".to_string(), Some("Sale".to_string()), Some(id as i32), Some(format!("Recorded sale of {} units for product {}", sale.quantity, sale.product_id)), None, None).await;
    drop(db);
    state.cache.invalidate_dashboard_cache().await;
    Ok(id)
}

#[tauri::command]
pub async fn get_suppliers(state: State<'_, AppState>, token: String) -> Result<Vec<Supplier>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    state.db.read().await.get_suppliers().await
}

#[tauri::command]
pub async fn add_supplier(state: State<'_, AppState>, supplier: Supplier, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    let id = db.add_supplier(supplier.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "SupplyChain".to_string(), Some("Supplier".to_string()), Some(id as i32), Some(format!("Added supplier: {}", supplier.name)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_supplier(state: State<'_, AppState>, supplier: Supplier, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    db.update_supplier(supplier.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "SupplyChain".to_string(), Some("Supplier".to_string()), supplier.id.map(|i| i as i32), Some(format!("Updated supplier: {}", supplier.name)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn delete_supplier(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_supplier(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "SupplyChain".to_string(), Some("Supplier".to_string()), Some(id), Some("Deleted supplier".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_supplier_orders(state: State<'_, AppState>, token: String) -> Result<Vec<SupplierOrder>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    state.db.read().await.get_supplier_orders().await
}

#[tauri::command]
pub async fn add_supplier_order(state: State<'_, AppState>, order: SupplierOrder, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    let id = db.add_supplier_order(order.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "SupplyChain".to_string(), Some("SupplierOrder".to_string()), Some(id as i32), Some(format!("Added order for supplier: {}", order.supplier_id)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_supplier_order(state: State<'_, AppState>, order: SupplierOrder, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    db.update_supplier_order(order.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "SupplyChain".to_string(), Some("SupplierOrder".to_string()), order.id.map(|i| i as i32), Some(format!("Updated order for supplier: {}", order.supplier_id)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn delete_supplier_order(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    db.delete_supplier_order(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "SupplyChain".to_string(), Some("SupplierOrder".to_string()), Some(id), Some("Deleted order".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_product_bom(state: State<'_, AppState>, product_id: i32, token: String) -> Result<BomData, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let (header, lines) = state.db.read().await.get_product_bom(product_id).await?;
    Ok(BomData { header, lines })
}

#[tauri::command]
pub async fn save_bom(state: State<'_, AppState>, header: BomHeader, lines: Vec<BomLine>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    db.save_bom(header.clone(), lines.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "SupplyChain".to_string(), Some("BOM".to_string()), header.id, Some(format!("Saved BOM for product: {}", header.product_id)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_batches(state: State<'_, AppState>, product_id: i32, token: String) -> Result<Vec<InventoryBatch>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    state.db.read().await.get_batches(product_id).await
}

#[tauri::command]
pub async fn add_batch(state: State<'_, AppState>, batch: InventoryBatch, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    let id = db.add_batch(batch.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Inventory".to_string(), Some("Batch".to_string()), Some(id as i32), Some(format!("Added batch: {}", batch.batch_number)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_batch(state: State<'_, AppState>, batch: InventoryBatch, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Inventory"]).await?;
    let db = state.db.read().await;
    db.update_batch(batch.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Inventory".to_string(), Some("Batch".to_string()), batch.id.map(|i| i as i32), Some(format!("Updated batch: {}", batch.batch_number)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_velocity_report(state: State<'_, AppState>, token: String) -> Result<Vec<VelocityReport>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Inventory", "Finance"]).await?;
    state.db.read().await.get_velocity_report().await
}

#[tauri::command]
pub async fn get_tools(state: State<'_, AppState>, search: Option<String>, page: Option<i32>, page_size: Option<i32>, token: String) -> Result<serde_json::Value, String> {
    check_auth(&state, &token, vec![]).await?;
    state.db.read().await.get_tools(search, page, page_size).await
}

#[tauri::command]
pub async fn add_tool(state: State<'_, AppState>, tool: Tool, token: String) -> Result<i64, String> {
    tracing::debug!("inventory.add_tool: Attempting to add tool '{}' of type '{}'", tool.name, tool.type_name);
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    tracing::info!("inventory.add_tool: User authenticated - ID: {:?}", user.id);
    let db = state.db.read().await;
    tracing::debug!("inventory.add_tool: Adding tool to database...");
    let id = db.add_tool(tool.clone()).await.map_err(|e| {
        tracing::debug!("inventory.add_tool: Database error - {}", e);
        e
    })?;
    tracing::info!("inventory.add_tool: Tool added successfully with ID: {}", id);
    let _ = db.log_activity(user.id, "create".to_string(), "ResourceManagement".to_string(), Some("Tool".to_string()), Some(id as i32), Some(format!("Added tool: {}", tool.name)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_tool(state: State<'_, AppState>, tool: Tool, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.update_tool(tool.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "ResourceManagement".to_string(), Some("Tool".to_string()), tool.id, Some(format!("Updated tool: {}", tool.name)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn delete_tool(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.delete_tool(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "ResourceManagement".to_string(), Some("Tool".to_string()), Some(id), Some("Deleted tool".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn assign_tool(state: State<'_, AppState>, tool_id: i32, employee_id: i32, condition: String, notes: Option<String>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let assignment = ToolAssignment {
        id: None,
        tool_id: Some(tool_id),
        employee_id: Some(employee_id),
        assigned_at: Some(chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string()),
        returned_at: None,
        condition_on_assignment: Some(condition.clone()),
        condition_on_return: None,
        notes,
    };
    let db = state.db.read().await;
    db.assign_tool(assignment).await.map(|_| ())?;
    let _ = db.log_activity(user.id, "assign".to_string(), "ResourceManagement".to_string(), Some("Tool".to_string()), Some(tool_id), Some(format!("Assigned to emp: {}", employee_id)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn return_tool(state: State<'_, AppState>, tool_id: i32, condition: String, notes: Option<String>, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    let db = state.db.read().await;
    db.return_tool(tool_id, user.id.unwrap(), condition.clone()).await?;
    let _ = db.log_activity(user.id, "return".to_string(), "ResourceManagement".to_string(), Some("Tool".to_string()), Some(tool_id), Some(format!("Returned tool, condition: {}", condition)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_tool_history(state: State<'_, AppState>, tool_id: i32, token: String) -> Result<Vec<ToolAssignment>, String> {
    tracing::info!("inventory.get_tool_history: Fetching tool history for tool {} with token", tool_id);
    let user = check_auth(&state, &token, vec!["CEO", "Manager"]).await?;
    tracing::info!("inventory.get_tool_history: User {:?} authenticated successfully", user.id);
    let result = state.db.read().await.get_tool_history(tool_id).await;
    match &result {
        Ok(history) => tracing::debug!("inventory.get_tool_history: Successfully fetched {} history entries", history.len()),
        Err(e) => tracing::debug!("inventory.get_tool_history: Error fetching tool history - {}", e),
    }
    result
}
