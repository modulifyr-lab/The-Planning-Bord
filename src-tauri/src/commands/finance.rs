use tauri::State;
use crate::{AppState, models::{Payment, Account, Invoice, FinanceOverview, GlAccount, GlEntry, PurchaseOrder, ApprovalRequest, Expense, InvoiceAgingBucket}};
use super::auth::check_auth;
use serde_json::json;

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

    // Trigger automation
    if let Err(e) = state.automation.process_event("payment_received", "payment", id as i32, &json!(payment)).await {
        tracing::error!("Automation error: {}", e);
    }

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
    
    // Trigger automation
    if let Err(e) = state.automation.process_event("invoice_created", "invoice", id as i32, &json!(invoice)).await {
        tracing::error!("Automation error: {}", e);
    }

    Ok(id)
}

#[tauri::command]
pub async fn get_expenses(state: State<'_, AppState>, token: String) -> Result<Vec<Expense>, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    
    // If finance/manager, get all. Else get own.
    if user.role == "CEO" || user.role == "Manager" || user.role == "Finance" {
        db.get_expenses(None).await
    } else {
        if let Some(emp) = db.get_employee_by_email(user.email.clone()).await? {
            db.get_expenses(emp.id).await
        } else {
            Err("No employee record found for this user.".to_string())
        }
    }
}

#[tauri::command]
pub async fn submit_expense(state: State<'_, AppState>, mut exp: Expense, token: String) -> Result<i64, String> {
    let user = check_auth(&state, &token, vec![]).await?;
    let db = state.db.read().await;
    
    if let Some(emp) = db.get_employee_by_email(user.email.clone()).await? {
        exp.employee_id = emp.id.ok_or("Employee ID missing")?;
        let id = db.submit_expense(exp).await?;
        let _ = db.log_activity(user.id, "submit_expense".to_string(), "Finance".to_string(), Some("Expense".to_string()), Some(id as i32), Some("Submitted expense".to_string()), None, None).await;
        Ok(id)
    } else {
        Err("No employee record found for this user.".to_string())
    }
}

#[tauri::command]
pub async fn update_expense_status(state: State<'_, AppState>, id: i32, status: String, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    let db = state.db.read().await;
    
    db.update_expense_status(id, status.clone(), user.id).await?;
    let _ = db.log_activity(user.id, "update_expense".to_string(), "Finance".to_string(), Some("Expense".to_string()), Some(id), Some(format!("Updated expense status to {}", status)), None, None).await;
    Ok(())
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

    // Check for active approval chain for PurchaseOrder
    let chains = db.get_approval_chains().await?;
    let po_chain = chains.iter().find(|c| c.entity_type == "PurchaseOrder" && c.is_active);

    if let Some(_) = po_chain {
        po.status = "Pending Approval".to_string();
    }

    let id = db.create_purchase_order(po.clone()).await?;
    let _ = db.log_activity(user.id, "create".to_string(), "SupplyChain".to_string(), Some("PurchaseOrder".to_string()), Some(id as i32), Some(format!("Created PO for Supplier: {:?}", po.supplier_id)), None, None).await;

    if let Some(chain) = po_chain {
        let request = ApprovalRequest {
            id: None,
            chain_id: chain.id.unwrap_or(0),
            entity_type: "PurchaseOrder".to_string(),
            entity_id: id as i32,
            current_step: 1,
            status: "pending".to_string(),
            requested_by: user.id,
            requested_at: chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
            completed_at: None,
            notes: None,
        };
        db.create_approval_request(request).await?;
        
        let _ = db.log_activity(user.id, "create".to_string(), "Approval".to_string(), Some("ApprovalRequest".to_string()), None, Some(format!("Created approval request for PurchaseOrder #{}", id)), None, None).await;
    }

    // Trigger automation
    if let Err(e) = state.automation.process_event("purchase_order_created", "purchase_order", id as i32, &json!(po)).await {
        tracing::error!("Automation error: {}", e);
    }

    Ok(id)
}

#[tauri::command]
pub async fn update_purchase_order_status(state: State<'_, AppState>, id: i32, status: String, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Finance", "Inventory"]).await?;
    let db = state.db.read().await;
    db.update_purchase_order_status(id, status.clone()).await?;
    let _ = db.log_activity(user.id, "update".to_string(), "SupplyChain".to_string(), Some("PurchaseOrder".to_string()), Some(id), Some(format!("Updated Status: {}", status)), None, None).await;
    
    // Trigger automation
    if let Ok(Some(po)) = db.get_purchase_order(id).await {
         if let Err(e) = state.automation.process_event("purchase_order_updated", "purchase_order", id, &json!(po)).await {
            tracing::error!("Automation error: {}", e);
        }
    }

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

#[tauri::command]
pub async fn create_purchase_return(state: State<'_, AppState>, id: i32, token: String) -> Result<(), String> {
    let user = check_auth(&state, &token, vec!["CEO", "Inventory"]).await?;
    let db = state.db.read().await;
    db.create_purchase_return(id).await?;
    let _ = db.log_activity(user.id, "return".to_string(), "SupplyChain".to_string(), Some("PurchaseOrder".to_string()), Some(id), Some("Purchase Return Created".to_string()), None, None).await;
    Ok(())
}

#[tauri::command]
pub async fn get_invoice_aging(state: State<'_, AppState>, token: String) -> Result<Vec<InvoiceAgingBucket>, String> {
    check_auth(&state, &token, vec!["CEO", "Manager", "Finance"]).await?;
    state.db.read().await.get_invoice_aging().await
}
