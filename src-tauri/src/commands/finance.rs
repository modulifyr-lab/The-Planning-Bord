use tauri::State;
use crate::{AppState, models::{Payment, Account, Invoice, FinanceOverview, GlAccount, GlEntry, PurchaseOrder}};
use super::auth::check_auth;

#[tauri::command]
pub async fn get_finance_overview(state: State<'_, AppState>, token: String) -> Result<FinanceOverview, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_finance_overview().await
}

#[tauri::command]
pub async fn get_payments(state: State<'_, AppState>, token: String) -> Result<Vec<Payment>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_payments().await
}

#[tauri::command]
pub async fn add_payment(state: State<'_, AppState>, payment: Payment, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    let db = state.db.read().await;
    let id = db.add_payment(payment.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Finance".to_string(), Some("Payment".to_string()), Some(id as i32), Some(format!("Added payment amount: {}", payment.amount)), None, None).await;
    drop(db);
    state.cache.invalidate_dashboard_cache().await;
    Ok(id)
}

#[tauri::command]
pub async fn update_payment(state: State<'_, AppState>, payment: Payment, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    let db = state.db.read().await;
    db.update_payment(payment.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "Finance".to_string(), Some("Payment".to_string()), payment.id.map(|i| i as i32), Some(format!("Updated payment amount: {}", payment.amount)), None, None).await;
    drop(db);
    state.cache.invalidate_dashboard_cache().await;
    Ok(())
}

#[tauri::command]
pub async fn delete_payment(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    let db = state.db.read().await;
    db.delete_payment(id).await?;
    let _ = db.log_activity(user.id, "delete".to_string(), "Finance".to_string(), Some("Payment".to_string()), Some(id), Some("Deleted payment".to_string()), None, None).await;
    drop(db);
    state.cache.invalidate_dashboard_cache().await;
    Ok(())
}

#[tauri::command]
pub async fn get_finance_overview(state: State<'_, AppState>, token: String) -> Result<FinanceOverview, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_finance_overview().await
}

#[tauri::command]
pub async fn get_accounts(state: State<'_, AppState>, token: String) -> Result<Vec<Account>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_accounts().await
}

#[tauri::command]
pub async fn add_account(state: State<'_, AppState>, account: Account, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    let db = state.db.read().await;
    let id = db.add_account(account.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Finance".to_string(), Some("Account".to_string()), Some(id as i32), Some(format!("Added account: {}", account.name)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn get_invoices(state: State<'_, AppState>, token: String) -> Result<Vec<Invoice>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_invoices().await
}

#[tauri::command]
pub async fn create_invoice(state: State<'_, AppState>, invoice: Invoice, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    let db = state.db.read().await;
    let id = db.create_invoice(invoice.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Finance".to_string(), Some("Invoice".to_string()), Some(id as i32), Some(format!("Created invoice for: {}", invoice.customer_name)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn get_gl_accounts(state: State<'_, AppState>, token: String) -> Result<Vec<GlAccount>, String> {
    check_auth(&state, &token, vec!["CEO", "Finance"]).await?;
    state.db.read().await.get_gl_accounts().await
}

#[tauri::command]
pub async fn add_gl_account(state: State<'_, AppState>, account: GlAccount, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Finance"]).await?;
    let db = state.db.read().await;
    let id = db.add_gl_account(account.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Finance".to_string(), Some("GlAccount".to_string()), Some(id as i32), Some(format!("Added GL Account: {}", account.code)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn get_gl_entries(state: State<'_, AppState>, start_date: Option<String>, end_date: Option<String>, token: String) -> Result<Vec<GlEntry>, String> {
    check_auth(&state, &token, vec!["CEO", "Finance"]).await?;
    state.db.read().await.get_gl_entries(start_date, end_date).await
}

#[tauri::command]
pub async fn add_gl_entry(state: State<'_, AppState>, entry: GlEntry, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Finance"]).await?;
    let db = state.db.read().await;
    let id = db.add_gl_entry(entry.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "Finance".to_string(), Some("GlEntry".to_string()), Some(id as i32), Some(format!("Added Journal Entry: {}", entry.description.clone().unwrap_or_default())), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn get_purchase_orders(state: State<'_, AppState>, token: String) -> Result<Vec<PurchaseOrder>, String> {
    check_auth(&state, &token, vec!["CEO", "Finance", "Inventory"]).await?;
    state.db.read().await.get_purchase_orders().await
}

#[tauri::command]
pub async fn get_purchase_order(state: State<'_, AppState>, id: i32, token: String) -> Result<Option<PurchaseOrder>, String> {
    check_auth(&state, &token, vec!["CEO", "Finance", "Inventory"]).await?;
    state.db.read().await.get_purchase_order(id).await
}

#[tauri::command]
pub async fn create_purchase_order(state: State<'_, AppState>, po: PurchaseOrder, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec!["CEO", "Finance", "Inventory"]).await?;
    let mut po = po;
    po.created_by_user_id = user.id;
    let db = state.db.read().await;
    let id = db.create_purchase_order(po.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "SupplyChain".to_string(), Some("PurchaseOrder".to_string()), Some(id as i32), Some(format!("Created PO for Supplier: {:?}", po.supplier_id)), None, None).await;
    Ok(id)
}

#[tauri::command]
pub async fn update_purchase_order_status(state: State<'_, AppState>, id: i32, status: String, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Finance", "Inventory"]).await?;
    let db = state.db.read().await;
    db.update_purchase_order_status(id, status.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "SupplyChain".to_string(), Some("PurchaseOrder".to_string()), Some(id), Some(format!("Updated Status: {}", status)), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn receive_purchase_order(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Inventory"]).await?;
    let db = state.db.read().await;
    db.receive_purchase_order(id).await?;
    let _ = db.log_activity(user.id, "receive".to_string(), "SupplyChain".to_string(), Some("PurchaseOrder".to_string()), Some(id), Some("Received PO (Goods Receipt)".to_string()), None, None).await;
    Ok(())
}
