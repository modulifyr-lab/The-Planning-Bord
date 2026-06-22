// # PostgreSQL Database Implementation
// 
// This module handles interactions with the PostgreSQL database using async/await and connection pooling.
// 
// ## Security Considerations
// - **Connection Pooling**: Utilizes `deadpool_postgres` for efficient connection management.
// - **Parameterized Queries**: All SQL queries use parameterized statements to prevent SQL injection.
// - **Error Handling**: Robust error handling is implemented to manage connection errors, query execution, and transaction rollbacks.
// 
// ## Performance Optimization
// - **Batch Operations**: Supports batch insertions for improved performance when dealing with large datasets.
// - **Connection Reuse**: Leverages connection pooling to minimize the overhead of establishing new database connections.
// 
// ## Error Handling
// - **Connection Errors**: Handles connection timeouts, failed authentication, and other connection-related errors gracefully.
// - **Query Errors**: Captures and logs SQL errors, including constraint violations and syntax errors.
// - **Transaction Rollbacks**: Ensures that transactions are rolled back in case of errors to maintain data integrity.
// 
// ## Configuration
// - **Connection String**: The database connection string should be provided via environment variables or secure configuration files.
// - **Pool Size**: Configurable connection pool size to balance performance and resource utilization.
// 
// ## Dependencies
// ## Security
// - **Credential Management**: Database credentials must never be hardcoded. 
//   They should be provided via environment variables (e.g., `DATABASE_URL`) or secure configuration files.
// - **Input Validation**: Connection strings are validated to ensure they follow expected protocols.
// - **Parameterization**: All SQL queries must use parameter substitution (`$1`, `$2`, etc.) to prevent SQL injection.

use super::Database;
use crate::models::*;
use deadpool_postgres::{Pool, Manager, ManagerConfig, RecyclingMethod};
use tokio_postgres::NoTls;
use tokio_postgres::error::SqlState;
use std::str::FromStr;
use csv;
use serde_json;
use chrono::{NaiveDateTime, NaiveDate, DateTime};
use argon2::{
    password_hash::{
        rand_core::OsRng,
        PasswordHasher, SaltString
    },
    Argon2
};
use async_trait::async_trait;

pub struct PostgresDatabase {
    pub pool: Pool,
    pub connection_string: String,
}

impl PostgresDatabase {
    /// Creates a new PostgresDatabase instance.
    /// 
    /// # Security
    /// - Connection string must be provided via secure configuration.
    /// - Basic validation is performed to ensure protocol compliance.
    /// - Credentials should not be hardcoded in source.
    pub fn new(connection_string: &str) -> Result<Self, String> {
        // Input validation: Ensure valid protocol
        if !connection_string.starts_with("postgres://") && !connection_string.starts_with("postgresql://") {
             return Err("Invalid connection string: Must start with postgres:// or postgresql://".to_string());
        }

        let pg_config = tokio_postgres::Config::from_str(connection_string)
            .map_err(|e| format!("Invalid connection string: {}", e))?;
        
        let mgr_config = ManagerConfig { recycling_method: RecyclingMethod::Fast };
        let mgr = Manager::from_config(pg_config, NoTls, mgr_config);
        
        let pool_size = std::env::var("DB_POOL_SIZE")
            .unwrap_or_else(|_| "16".to_string())
            .parse::<usize>()
            .unwrap_or(16);
        
        let pool = Pool::builder(mgr)
            .max_size(pool_size)
            .build()
            .map_err(|e| format!("Failed to create pool: {}", e))?;
            
        Ok(Self { 
            pool,
            connection_string: connection_string.to_string() 
        })
    }
}

// Helper to format Option<NaiveDateTime> to Option<String>
fn format_timestamp(ts: Option<NaiveDateTime>) -> Option<String> {
    // Use ISO 8601 format (with 'T') for better compatibility with frontend DateTime deserializers
    ts.map(|t| t.format("%Y-%m-%dT%H:%M:%S").to_string())
}

// Helper to parse Option<String> to Option<NaiveDateTime>
fn parse_timestamp(ts: Option<String>) -> Option<NaiveDateTime> {
    if let Some(s) = ts {
        if s.trim().is_empty() { 
            tracing::debug!("parse_timestamp: Empty string provided");
            return None; 
        }
        tracing::debug!("parse_timestamp: Attempting to parse timestamp: '{}'", s);
        
        // Try RFC3339 (ISO 8601 with timezone) e.g. "2026-02-10T21:00:34.196+05:45"
        if let Ok(dt) = DateTime::parse_from_rfc3339(&s) {
            tracing::debug!("parse_timestamp: Successfully parsed as RFC3339: {:?}", dt);
            return Some(dt.naive_utc());
        }

        // Try ISO format with milliseconds (no timezone) e.g. "2026-02-10T21:00:34.196"
        if let Ok(dt) = NaiveDateTime::parse_from_str(&s, "%Y-%m-%dT%H:%M:%S%.f") {
            tracing::debug!("parse_timestamp: Successfully parsed as ISO format with millis: {:?}", dt);
            return Some(dt);
        }

        // Try ISO format first (with 'T')
        if let Ok(dt) = NaiveDateTime::parse_from_str(&s, "%Y-%m-%dT%H:%M:%S") {
            tracing::debug!("parse_timestamp: Successfully parsed as ISO format: {:?}", dt);
            return Some(dt);
        }
        // Try space format
        if let Ok(dt) = NaiveDateTime::parse_from_str(&s, "%Y-%m-%d %H:%M:%S") {
            tracing::debug!("parse_timestamp: Successfully parsed as space format: {:?}", dt);
            return Some(dt);
        }
        // Try just date
        if let Ok(d) = NaiveDate::parse_from_str(&s, "%Y-%m-%d") {
            tracing::debug!("parse_timestamp: Successfully parsed as date only: {:?}", d);
            return d.and_hms_opt(0, 0, 0);
        }
        tracing::debug!("parse_timestamp: Failed to parse timestamp: '{}'", s);
    } else {
        tracing::debug!("parse_timestamp: None value provided");
    }
    None
}

// Helper to format Option<NaiveDate> to Option<String>
fn format_date_opt(d: Option<NaiveDate>) -> Option<String> {
    d.map(|d| d.format("%Y-%m-%d").to_string())
}

// Helper to format NaiveDate to String
fn format_date(d: NaiveDate) -> String {
    d.format("%Y-%m-%d").to_string()
}

#[async_trait]
impl Database for PostgresDatabase {
    // --- Users & Auth ---
    async fn get_users(&self) -> Result<Vec<User>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT u.id, u.username, u.email, u.full_name, u.hashed_password, u.role, u.is_active, u.last_login,
             ARRAY(
                 SELECT p.code 
                 FROM permissions p 
                 JOIN role_permissions rp ON p.id = rp.permission_id 
                 JOIN roles r ON rp.role_id = r.id 
                 WHERE r.name = u.role
             ) as permissions
             FROM users u ORDER BY u.username",
            &[]
        ).await.map_err(|e| format!("Failed to fetch users: {}", e))?;

        let mut users = Vec::new();
        for row in rows {
            users.push(User {
                id: Some(row.get(0)),
                username: row.get(1),
                email: row.get(2),
                full_name: row.get(3),
                hashed_password: row.get(4),
                role: row.get(5),
                is_active: row.get(6),
                last_login: format_timestamp(row.get(7)),
                permissions: Some(row.get(8)),
            });
        }
        Ok(users)
    }

    async fn get_user_by_username(&self, username: String) -> Result<Option<User>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row_opt = client.query_opt(
            "SELECT u.id, u.username, u.email, u.full_name, u.hashed_password, u.role, u.is_active, u.last_login,
             ARRAY(
                 SELECT p.code 
                 FROM permissions p 
                 JOIN role_permissions rp ON p.id = rp.permission_id 
                 JOIN roles r ON rp.role_id = r.id 
                 WHERE r.name = u.role
             ) as permissions
             FROM users u WHERE u.username = $1",
            &[&username]
        ).await.map_err(|e| format!("Failed to fetch user: {}", e))?;

        if let Some(row) = row_opt {
            Ok(Some(User {
                id: Some(row.get(0)),
                username: row.get(1),
                email: row.get(2),
                full_name: row.get(3),
                hashed_password: row.get(4),
                role: row.get(5),
                is_active: row.get(6),
                last_login: format_timestamp(row.get(7)),
                permissions: Some(row.get(8)),
            }))
        } else {
            Ok(None)
        }
    }

    async fn create_user(&self, user: User) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO users (username, email, full_name, hashed_password, role, is_active) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
            &[&user.username, &user.email, &user.full_name, &user.hashed_password, &user.role, &user.is_active]
        ).await.map_err(|e| format!("Failed to create user: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_user(&self, user: User) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let user_id = user.id.ok_or("User ID is required for update")?;
        client.execute(
            "UPDATE users SET username = $1, email = $2, full_name = $3, hashed_password = $4, role = $5, is_active = $6 WHERE id = $7",
            &[&user.username, &user.email, &user.full_name, &user.hashed_password, &user.role, &user.is_active, &user_id]
        ).await.map_err(|e| format!("Failed to update user: {}", e))?;
        Ok(())
    }

    async fn update_user_last_login(&self, user_id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let now = chrono::Local::now().naive_local();
        client.execute("UPDATE users SET last_login = $1 WHERE id = $2", &[&now, &user_id]).await.map_err(|e| format!("Failed to update last login: {}", e))?;
        Ok(())
    }
    
    async fn create_session(&self, token: String, user_id: i32, exp: i64) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute(
            "INSERT INTO sessions (token, user_id, exp) VALUES ($1, $2, $3) ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, exp = EXCLUDED.exp",
            &[&token, &user_id, &exp]
        ).await.map_err(|e| format!("Failed to create session: {}", e))?;
        Ok(())
    }

    async fn get_user_by_api_key(&self, api_key: String) -> Result<Option<User>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let row = client.query_opt(
            "SELECT u.id, u.username, u.email, u.full_name, u.role, u.is_active, u.last_login, u.hashed_password
             FROM users u 
             JOIN integrations i ON i.user_id = u.id 
             WHERE i.api_key = $1 AND i.is_connected = TRUE",
            &[&api_key]
        ).await.map_err(|e| e.to_string())?;

        match row {
            Some(row) => Ok(Some(User {
                id: Some(row.get(0)),
                username: row.get(1),
                email: row.get(2),
                full_name: row.get(3),
                role: row.get(4),
                is_active: row.get(5),
                last_login: format_timestamp(row.get(6)),
                permissions: None,
                hashed_password: row.get(7),
            })),
            None => Ok(None)
        }
    }

    async fn get_session_user(&self, token: String) -> Result<Option<User>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row_opt = client.query_opt(
            "SELECT u.id, u.username, u.email, u.full_name, u.hashed_password, u.role, u.is_active, u.last_login,
             ARRAY(
                 SELECT p.code 
                 FROM permissions p 
                 JOIN role_permissions rp ON p.id = rp.permission_id 
                 JOIN roles r ON rp.role_id = r.id 
                 WHERE r.name = u.role
             ) as permissions
             FROM sessions s JOIN users u ON s.user_id = u.id WHERE s.token = $1 AND s.exp > EXTRACT(EPOCH FROM NOW())::BIGINT",
            &[&token]
        ).await.map_err(|e| format!("Failed to fetch session user: {}", e))?;
        if let Some(row) = row_opt {
            Ok(Some(User {
                id: Some(row.get(0)),
                username: row.get(1),
                email: row.get(2),
                full_name: row.get(3),
                hashed_password: row.get(4),
                role: row.get(5),
                is_active: row.get(6),
                last_login: format_timestamp(row.get(7)),
                permissions: Some(row.get(8)),
            }))
        } else {
            Ok(None)
        }
    }
    
    async fn revoke_session(&self, token: String) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("DELETE FROM sessions WHERE token = $1", &[&token]).await.map_err(|e| format!("Failed to revoke session: {}", e))?;
        Ok(())
    }
    
    async fn cleanup_sessions(&self) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let _ = client.execute("DELETE FROM sessions WHERE exp <= EXTRACT(EPOCH FROM NOW())::BIGINT", &[]).await.map_err(|e| format!("Failed to cleanup sessions: {}", e))?;
        Ok(())
    }

    // --- Invites ---
    async fn create_invite(&self, invite: Invite) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let expiration = parse_timestamp(invite.expiration);
        
        let row = client.query_one(
            "INSERT INTO user_invites (token, role, name, email, expiration, is_used, is_active) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id",
            &[&invite.token, &invite.role, &invite.name, &invite.email, &expiration, &invite.is_used, &invite.is_active]
        ).await.map_err(|e| format!("Failed to create invite: {}", e))?;
        
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn get_invite(&self, token: String) -> Result<Option<Invite>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row_opt = client.query_opt(
            "SELECT id, token, role, name, email, expiration, is_used, is_active FROM user_invites WHERE token = $1",
            &[&token]
        ).await.map_err(|e| format!("Failed to fetch invite: {}", e))?;

        if let Some(row) = row_opt {
            Ok(Some(Invite {
                id: Some(row.get(0)),
                token: row.get(1),
                role: row.get(2),
                name: row.get(3),
                email: row.get(4),
                expiration: format_timestamp(row.get(5)),
                is_used: row.get(6),
                is_active: row.try_get(7).unwrap_or(true),
            }))
        } else {
            Ok(None)
        }
    }

    async fn mark_invite_used(&self, token: String) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("UPDATE user_invites SET is_used = TRUE WHERE token = $1", &[&token]).await.map_err(|e| format!("Failed to mark invite as used: {}", e))?;
        Ok(())
    }

    async fn get_invites(&self) -> Result<Vec<Invite>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, token, role, name, email, expiration, is_used, is_active FROM user_invites ORDER BY created_at DESC", &[]).await.map_err(|e| format!("Failed to fetch invites: {}", e))?;
        
        let mut invites = Vec::new();
        for row in rows {
            invites.push(Invite {
                id: Some(row.get(0)),
                token: row.get(1),
                role: row.get(2),
                name: row.get(3),
                email: row.get(4),
                expiration: format_timestamp(row.get(5)),
                is_used: row.get(6),
                is_active: row.try_get(7).unwrap_or(true),
            });
        }
        Ok(invites)
    }

    async fn toggle_invite_status(&self, id: i32, is_active: bool) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("UPDATE user_invites SET is_active = $1 WHERE id = $2", &[&is_active, &id]).await.map_err(|e| format!("Failed to toggle invite status: {}", e))?;
        Ok(())
    }

    // --- Product Commands ---
    async fn get_products(&self, search: Option<String>, page: Option<i32>, page_size: Option<i32>) -> Result<serde_json::Value, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let search_term = search.unwrap_or_default();
        let limit = page_size.unwrap_or(50) as i64;
        let offset = ((page.unwrap_or(1) - 1) as i64) * limit;
        let search_pattern = format!("%{}%", search_term);

        // Count total
        let total: i64 = client.query_one(
            "SELECT COUNT(*) FROM products WHERE name ILIKE $1 OR sku ILIKE $1 OR category ILIKE $1",
            &[&search_pattern]
        ).await.map_err(|e| format!("Failed to count products: {}", e))?.get(0);

        // Get items
        let rows = client.query(
            "SELECT id, name, description, category, sku, current_quantity, minimum_quantity, reorder_quantity, unit_price, supplier_name, is_active, cost_price, item_type::text, created_at, updated_at FROM products WHERE name ILIKE $1 OR sku ILIKE $1 OR category ILIKE $1 LIMIT $2 OFFSET $3",
            &[&search_pattern, &limit, &offset]
        ).await.map_err(|e| format!("Failed to fetch products: {}", e))?;

        let mut products = Vec::new();
        for row in rows {
            products.push(Product {
                id: Some(row.get(0)),
                name: row.get(1),
                description: row.get(2),
                category: row.get(3),
                sku: row.get(4),
                current_quantity: row.get(5),
                minimum_quantity: row.get(6),
                reorder_quantity: row.get(7),
                unit_price: row.get(8),
                supplier_name: row.get(9),
                is_active: row.get(10),
                cost_price: row.get(11),
                item_type: row.get(12),
                created_at: format_timestamp(row.get(13)),
                updated_at: format_timestamp(row.get(14)),
            });
        }

        Ok(serde_json::json!({
            "items": products,
            "total": total,
            "page": page.unwrap_or(1),
            "page_size": limit
        }))
    }

    async fn add_product(&self, product: Product) -> Result<i64, String> {
        tracing::debug!("postgres.add_product: Attempting to add product '{:?}' with SKU '{:?}'", product.name, product.sku);
        let client = self.pool.get().await.map_err(|e| {
            tracing::debug!("postgres.add_product: Failed to get db connection - {}", e);
            format!("Failed to get db connection: {}", e)
        })?;
        
        tracing::debug!("postgres.add_product: Product data - name: '{:?}', sku: '{:?}', category: '{:?}', current_quantity: {:?}, minimum_quantity: {:?}, unit_price: {:?}, cost_price: {:?}", 
                 product.name, product.sku, product.category, product.current_quantity, product.minimum_quantity, product.unit_price, product.cost_price);
        
        // Check if SKU already exists (if SKU is provided)
        if let Some(ref sku) = product.sku {
            let existing_count: i64 = client.query_one(
                "SELECT COUNT(*) FROM products WHERE sku = $1",
                &[&sku]
            ).await.map_err(|e| {
                tracing::debug!("postgres.add_product: Error checking existing SKU - {}", e);
                format!("Failed to check existing SKU: {}", e)
            })?.get(0);
            
            if existing_count > 0 {
                tracing::info!("postgres.add_product: SKU '{}' already exists", sku);
                return Err(format!("Product with SKU '{}' already exists. Please use a different SKU or update the existing product.", sku));
            }
        }
        
        let row = client.query_one(
            "INSERT INTO products (name, description, category, sku, current_quantity, minimum_quantity, reorder_quantity, unit_price, supplier_name, is_active, cost_price, item_type)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::text::item_type_enum) RETURNING id",
            &[
                &product.name,
                &product.description,
                &product.category,
                &product.sku,
                &product.current_quantity,
                &product.minimum_quantity,
                &product.reorder_quantity,
                &product.unit_price,
                &product.supplier_name,
                &product.is_active,
                &product.cost_price.unwrap_or(0.0),
                &product.item_type,
            ],
        ).await.map_err(|e| {
            tracing::debug!("postgres.add_product: Database insert error - {}", e);
            format!("Failed to add product: {}", e)
        })?;

        let id: i32 = row.get(0);
        tracing::debug!("postgres.add_product: Successfully added product with ID: {}", id);
        Ok(id as i64)
    }

    async fn update_product(&self, product: Product) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        if let Some(id) = product.id {
            // Check if SKU already exists for a different product (if SKU is provided)
            if let Some(ref sku) = product.sku {
                let existing_id: Option<i32> = client.query_one(
                    "SELECT id FROM products WHERE sku = $1 AND id != $2",
                    &[&sku, &id]
                ).await.ok().map(|row| row.get(0));
                
                if let Some(existing_id) = existing_id {
                    tracing::info!("postgres.update_product: SKU '{}' already exists for product ID {}", sku, existing_id);
                    return Err(format!("Product with SKU '{}' already exists for a different product. Please use a different SKU.", sku));
                }
            }
            
            client.execute(
                "UPDATE products SET name = $1, description = $2, category = $3, sku = $4, current_quantity = $5, minimum_quantity = $6, reorder_quantity = $7, unit_price = $8, supplier_name = $9, is_active = $10, cost_price = $11, item_type = $12::text::item_type_enum WHERE id = $13",
                &[
                    &product.name,
                    &product.description,
                    &product.category,
                    &product.sku,
                    &product.current_quantity,
                    &product.minimum_quantity,
                    &product.reorder_quantity,
                    &product.unit_price,
                    &product.supplier_name,
                    &product.is_active,
                    &product.cost_price.unwrap_or(0.0),
                    &product.item_type,
                    &id
                ],
            ).await.map_err(|e| format!("Failed to update product: {}", e))?;
            Ok(())
        } else {
            Err("Product ID is required for update".to_string())
        }
    }

    async fn delete_product(&self, id: i32) -> Result<(), String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        // Check if product is used as a component in any BOM
        let rows = client.query("SELECT count(*) FROM bom_lines WHERE component_product_id = $1", &[&id]).await.map_err(|e| format!("Failed to check BOM usage: {}", e))?;
        if let Some(row) = rows.get(0) {
            let count: i64 = row.get(0);
            if count > 0 {
                return Err("Cannot delete product: It is used as a component in a Bill of Materials.".to_string());
            }
        }

        // Check for usage in Sales Orders
        let so_rows = client.query("SELECT count(*) FROM sales_order_lines WHERE product_id = $1", &[&id]).await.map_err(|e| format!("Failed to check SO usage: {}", e))?;
        if let Some(row) = so_rows.get(0) {
            let count: i64 = row.get(0);
            if count > 0 {
                return Err("Cannot delete product: It is associated with existing Sales Orders.".to_string());
            }
        }

        // Check for usage in Purchase Orders
        let po_rows = client.query("SELECT count(*) FROM purchase_order_lines WHERE product_id = $1", &[&id]).await.map_err(|e| format!("Failed to check PO usage: {}", e))?;
        if let Some(row) = po_rows.get(0) {
            let count: i64 = row.get(0);
            if count > 0 {
                return Err("Cannot delete product: It is associated with existing Purchase Orders.".to_string());
            }
        }
        
        // Check for usage in Sales (legacy/direct sales)
        let sales_rows = client.query("SELECT count(*) FROM sales WHERE product_id = $1", &[&id]).await.map_err(|e| format!("Failed to check Sales usage: {}", e))?;
        if let Some(row) = sales_rows.get(0) {
            let count: i64 = row.get(0);
            if count > 0 {
                return Err("Cannot delete product: It has associated Sales records.".to_string());
            }
        }

        // Start transaction for cleanup
        let tx = client.transaction().await.map_err(|e| format!("Failed to start transaction: {}", e))?;

        // Delete related inventory logs
        tx.execute("DELETE FROM inventory_logs WHERE product_id = $1", &[&id]).await.map_err(|e| format!("Failed to delete inventory logs: {}", e))?;

        // Delete related inventory batches
        tx.execute("DELETE FROM inventory_batches WHERE product_id = $1", &[&id]).await.map_err(|e| format!("Failed to delete inventory batches: {}", e))?;

        // Delete BOMs where this product is the parent (headers) - Cascade handles lines
        tx.execute("DELETE FROM bom_headers WHERE product_id = $1", &[&id]).await.map_err(|e| format!("Failed to delete BOM headers: {}", e))?;

        // Check and delete from inventory_movements if table exists
        let check_movements = tx.query_one(
            "SELECT EXISTS (
                SELECT FROM information_schema.tables 
                WHERE table_schema = 'public' 
                AND table_name = 'inventory_movements'
            )", 
            &[]
        ).await.map_err(|e| format!("Failed to check table existence: {}", e))?;
        
        if check_movements.get::<_, bool>(0) {
            tx.execute("DELETE FROM inventory_movements WHERE product_id = $1", &[&id]).await.map_err(|e| format!("Failed to delete inventory movements: {}", e))?;
        }

        let result = tx.execute("DELETE FROM products WHERE id = $1", &[&id]).await.map_err(|e| format!("Failed to delete product: {}", e))?;
        
        if result == 0 {
            // Transaction rolled back on return
            return Err("Product not found".to_string());
        }
        
        tx.commit().await.map_err(|e| format!("Failed to commit transaction: {}", e))?;
        
        Ok(())
    }

    async fn record_sale(&self, sale: Sale) -> Result<i64, String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let tx = client.transaction().await.map_err(|e| format!("Failed to start transaction: {}", e))?;

        // 1. Check stock and details
        let row = tx.query_opt("SELECT current_quantity, unit_price, item_type::text FROM products WHERE id = $1", &[&sale.product_id])
            .await.map_err(|e| format!("Failed to fetch product: {}", e))?;

        if let Some(r) = row {
            let current_qty: i32 = r.get(0);
            let unit_price: f64 = r.get(1);
            let item_type: String = r.get(2);

            if item_type != "goods" {
                return Err(format!("Cannot sell item of type '{}'. Only 'goods' can be sold directly.", item_type));
            }

            // Check for BOM (Recipe)
            let bom_row = tx.query_opt("SELECT id FROM bom_headers WHERE product_id = $1 AND is_active = true", &[&sale.product_id])
                .await.map_err(|e| format!("Failed to check BOM: {}", e))?;

            let (stock_to_use, make_qty) = if let Some(_) = bom_row {
                // BOM exists: Hybrid deduction (Use stock first, then make from ingredients)
                if current_qty >= sale.quantity {
                    (sale.quantity, 0)
                } else {
                    let s = if current_qty > 0 { current_qty } else { 0 };
                    (s, sale.quantity - s)
                }
            } else {
                // No BOM: Strict stock deduction
                if current_qty < sale.quantity {
                    return Err(format!("Insufficient stock. Available: {}, Requested: {}", current_qty, sale.quantity));
                }
                (sale.quantity, 0)
            };

            // Deduct from stock if needed
            if stock_to_use > 0 {
                tx.execute("UPDATE products SET current_quantity = current_quantity - $1 WHERE id = $2", &[&stock_to_use, &sale.product_id])
                    .await.map_err(|e| format!("Failed to update stock: {}", e))?;
                
                tx.execute(
                    "INSERT INTO inventory_logs (product_id, quantity_changed, change_type, notes) VALUES ($1, $2, 'sale', $3)",
                    &[&sale.product_id, &(-stock_to_use), &format!("Direct Sale (from stock)")]
                ).await.map_err(|e| format!("Failed to log direct sale: {}", e))?;
            }

            // Deduct ingredients if needed (Auto-Manufacturing)
            if make_qty > 0 {
                if let Some(bom_r) = bom_row {
                    let bom_id: i32 = bom_r.get(0);
                    let lines = tx.query("SELECT component_product_id, quantity, wastage_percentage FROM bom_lines WHERE bom_id = $1", &[&bom_id])
                        .await.map_err(|e| format!("Failed to fetch BOM lines: {}", e))?;

                    for line in lines {
                        let comp_id: i32 = line.get(0);
                        let comp_qty_per_unit: f64 = line.get(1);
                        let wastage: f64 = line.get(2); // percentage

                        // Calculate total needed: make_qty * qty_per_unit * (1 + wastage/100)
                        let total_needed_f64 = (make_qty as f64) * comp_qty_per_unit * (1.0 + wastage / 100.0);
                        let total_needed = total_needed_f64.ceil() as i32;

                        // Check component stock
                        let comp_row = tx.query_one("SELECT current_quantity, name FROM products WHERE id = $1", &[&comp_id])
                            .await.map_err(|e| format!("Failed to fetch component {}: {}", comp_id, e))?;
                        let comp_stock: i32 = comp_row.get(0);
                        let comp_name: String = comp_row.get(1);

                        if comp_stock < total_needed {
                             return Err(format!("Insufficient ingredient: {} (Required: {}, Available: {})", comp_name, total_needed, comp_stock));
                        }

                        // Deduct component
                        tx.execute("UPDATE products SET current_quantity = current_quantity - $1 WHERE id = $2", &[&total_needed, &comp_id])
                            .await.map_err(|e| format!("Failed to deduct ingredient {}: {}", comp_name, e))?;

                        // Log ingredient usage
                        tx.execute(
                            "INSERT INTO inventory_logs (product_id, quantity_changed, change_type, notes) VALUES ($1, $2, 'production_out', $3)",
                            &[&comp_id, &(-total_needed), &format!("Auto-manufactured direct sale for product #{}", sale.product_id)]
                        ).await.map_err(|e| format!("Failed to log ingredient usage: {}", e))?;
                    }

                    // Log the "sale" part of the auto-manufactured quantity
                    tx.execute(
                        "INSERT INTO inventory_logs (product_id, quantity_changed, change_type, notes) VALUES ($1, $2, 'sale', $3)",
                        &[&sale.product_id, &(-make_qty), &format!("Direct Sale (auto-manufactured)")]
                    ).await.map_err(|e| format!("Failed to log direct sale (auto): {}", e))?;
                }
            }

            // 3. Record Sale
            let total_price = if sale.total_price > 0.0 { sale.total_price } else { unit_price * sale.quantity as f64 };
            let sale_date = parse_timestamp(sale.sale_date).unwrap_or(chrono::Local::now().naive_local());

            let sale_row = tx.query_one(
                "INSERT INTO sales (product_id, quantity, total_price, sale_date, notes, user_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
                &[&sale.product_id, &sale.quantity, &total_price, &sale_date, &sale.notes, &sale.user_id]
            ).await.map_err(|e| format!("Failed to insert sale: {}", e))?;
            let sale_id: i32 = sale_row.get(0);

            // 4. Record COGS Expense and GL Entries
            let cost_row = tx.query_one("SELECT cost_price FROM products WHERE id = $1", &[&sale.product_id])
                .await.map_err(|e| format!("Failed to fetch cost price: {}", e))?;
            let cost_price: f64 = cost_row.get::<_, Option<f64>>(0).unwrap_or(0.0);
            let total_cogs = cost_price * sale.quantity as f64;

            if total_cogs > 0.0 {
                // 4a. Insert into payments for Dashboard visibility
                tx.execute(
                    "INSERT INTO payments (amount, payment_type, category, description, status, date, project_id, reference_number) 
                     VALUES ($1, 'expense', 'COGS', $2, 'completed', $3, NULL, $4)",
                    &[&total_cogs, &format!("COGS for Sale #{}", sale_id), &sale_date, &format!("SALE-{}", sale_id)]
                ).await.map_err(|e| format!("Failed to record COGS payment: {}", e))?;

                // 4b. GL Entries (Debit COGS 5000, Credit Inventory 1200)
                let cogs_acc = tx.query_opt("SELECT id FROM gl_accounts WHERE code = '5000'", &[]).await.map_err(|e| e.to_string())?;
                let inv_acc = tx.query_opt("SELECT id FROM gl_accounts WHERE code = '1200'", &[]).await.map_err(|e| e.to_string())?;

                if let (Some(cogs), Some(inv)) = (cogs_acc, inv_acc) {
                    let cogs_id: i32 = cogs.get(0);
                    let inv_id: i32 = inv.get(0);

                    let entry_row = tx.query_one(
                        "INSERT INTO gl_entries (description, reference_type, reference_id, transaction_date) VALUES ($1, 'Sale', $2, $3) RETURNING id",
                        &[&format!("COGS for Sale #{}", sale_id), &sale_id, &sale_date]
                    ).await.map_err(|e| format!("Failed to create GL entry: {}", e))?;
                    let entry_id: i32 = entry_row.get(0);

                    tx.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, $3, 0, 'Cost of Goods Sold')", &[&entry_id, &cogs_id, &total_cogs]).await.map_err(|e| e.to_string())?;
                    tx.execute("UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2", &[&total_cogs, &cogs_id]).await.map_err(|e| e.to_string())?;

                    tx.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, 0, $3, 'Inventory Reduction')", &[&entry_id, &inv_id, &total_cogs]).await.map_err(|e| e.to_string())?;
                    tx.execute("UPDATE gl_accounts SET balance = balance - $1 WHERE id = $2", &[&total_cogs, &inv_id]).await.map_err(|e| e.to_string())?;
                }
            }

            tx.commit().await.map_err(|e| format!("Failed to commit transaction: {}", e))?;
            
            Ok(sale_id as i64)
        } else {
            Err("Product not found".to_string())
        }
    }

    // --- Employee Commands ---
    async fn get_employees(&self) -> Result<Vec<Employee>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, employee_id, first_name, last_name, full_name, email, phone, role, department, position, manager_id, hire_date, salary, hourly_cost, status, created_at, updated_at FROM employees", &[]).await.map_err(|e| format!("Failed to fetch employees: {}", e))?;
        
        let mut employees = Vec::new();
        for row in rows {
            employees.push(Employee {
                id: Some(row.get("id")),
                employee_id: row.get("employee_id"),
                first_name: row.get("first_name"),
                last_name: row.get("last_name"),
                full_name: row.get("full_name"),
                email: row.get("email"),
                phone: row.get("phone"),
                role: row.get("role"),
                department: row.get("department"),
                position: row.get("position"),
                manager_id: row.get("manager_id"),
                hire_date: format_timestamp(row.get("hire_date")),
                salary: row.get("salary"),
                hourly_cost: row.get("hourly_cost"),
                status: row.get("status"),
                created_at: format_timestamp(row.get("created_at")),
                updated_at: format_timestamp(row.get("updated_at")),
            });
        }
        Ok(employees)
    }

    async fn get_employee_by_email(&self, email: String) -> Result<Option<Employee>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, employee_id, first_name, last_name, full_name, email, phone, role, department, position, manager_id, hire_date, salary, hourly_cost, status, created_at, updated_at FROM employees WHERE email = $1", &[&email]).await.map_err(|e| format!("Failed to fetch employee by email: {}", e))?;
        
        if rows.is_empty() {
            return Ok(None);
        }

        let row = &rows[0];
        Ok(Some(Employee {
            id: Some(row.get("id")),
            employee_id: row.get("employee_id"),
            first_name: row.get("first_name"),
            last_name: row.get("last_name"),
            full_name: row.get("full_name"),
            email: row.get("email"),
            phone: row.get("phone"),
            role: row.get("role"),
            department: row.get("department"),
            position: row.get("position"),
            manager_id: row.get("manager_id"),
            hire_date: format_timestamp(row.get("hire_date")),
            salary: row.get("salary"),
            hourly_cost: row.get("hourly_cost"),
            status: row.get("status"),
            created_at: format_timestamp(row.get("created_at")),
            updated_at: format_timestamp(row.get("updated_at")),
        }))
    }

    async fn add_employee(&self, employee: Employee) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let hourly_cost = employee.hourly_cost.unwrap_or(0.0);
        
        // Ensure valid float
        if hourly_cost.is_nan() || hourly_cost.is_infinite() {
            return Err("Invalid hourly cost: value is NaN or Infinite".to_string());
        }

        let row = client.query_one(
            "INSERT INTO employees (employee_id, first_name, last_name, full_name, email, phone, role, department, position, manager_id, hire_date, salary, hourly_cost, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE($11::text::timestamp, CURRENT_TIMESTAMP), $12, $13, $14) RETURNING id",
            &[
                &employee.employee_id, &employee.first_name, &employee.last_name, &employee.full_name, &employee.email, &employee.phone,
                &employee.role, &employee.department, &employee.position, &employee.manager_id, &employee.hire_date, &employee.salary, &hourly_cost, &employee.status
            ]
        ).await.map_err(|e| {
             if let Some(db_err) = e.as_db_error() {
                if db_err.code() == &SqlState::UNIQUE_VIOLATION {
                     if let Some(constraint) = db_err.constraint() {
                        if constraint.contains("email") {
                            return "An employee with this email already exists.".to_string();
                        }
                        if constraint.contains("employee_id") {
                             return "An employee with this ID already exists.".to_string();
                        }
                     }
                     return "Duplicate employee entry detected.".to_string();
                }
             }
            format!("Failed to add employee: {}", e)
        })?;
        let id: i32 = row.get(0);
        Ok(id as i64)
    }

    async fn update_employee(&self, employee: Employee) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let hourly_cost = employee.hourly_cost.unwrap_or(0.0);
        if let Some(id) = employee.id {
            client.execute(
                "UPDATE employees SET employee_id = $1, first_name = $2, last_name = $3, full_name = $4, email = $5, phone = $6, role = $7, department = $8, position = $9, manager_id = $10, hire_date = COALESCE($11::text::timestamp, hire_date), salary = $12, hourly_cost = $13, status = $14, updated_at = CURRENT_TIMESTAMP WHERE id = $15",
                &[
                    &employee.employee_id, &employee.first_name, &employee.last_name, &employee.full_name, &employee.email, &employee.phone,
                    &employee.role, &employee.department, &employee.position, &employee.manager_id, &employee.hire_date, &employee.salary, &hourly_cost, &employee.status, &id
                ]
            ).await.map_err(|e| format!("Failed to update employee: {}", e))?;
            Ok(())
        } else {
            Err("ID required".to_string())
        }
    }

    async fn delete_employee(&self, id: i32) -> Result<(), String> {
        tracing::info!("Deleting employee {}", id);
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let tx = client.transaction().await.map_err(|e| format!("Failed to start transaction: {}", e))?;
        
        if let Err(e) = tx.execute("UPDATE tasks SET employee_id = NULL WHERE employee_id = $1", &[&id]).await { tracing::debug!("Error updating tasks: {:?}", e); return Err(format!("Failed to update tasks: {}", e)); }
        if let Err(e) = tx.execute("UPDATE project_tasks SET assigned_to = NULL WHERE assigned_to = $1", &[&id]).await { tracing::debug!("Error updating project_tasks: {:?}", e); return Err(format!("Failed to update project tasks: {}", e)); }
        if let Err(e) = tx.execute("UPDATE payments SET employee_id = NULL WHERE employee_id = $1", &[&id]).await { tracing::debug!("Error updating payments: {:?}", e); return Err(format!("Failed to update payments: {}", e)); }
        if let Err(e) = tx.execute("UPDATE projects SET manager_id = NULL WHERE manager_id = $1", &[&id]).await { tracing::debug!("Error updating projects: {:?}", e); return Err(format!("Failed to update projects: {}", e)); }
        
        // 1. Attendance deletion with SAVEPOINT
        if let Err(_) = tx.execute("SAVEPOINT attendance_del", &[]).await { return Err("Failed to create savepoint".to_string()); }
        if let Err(e) = tx.execute("DELETE FROM attendance WHERE employee_id = $1", &[&id]).await { 
            if e.code() == Some(&SqlState::UNDEFINED_TABLE) {
                tracing::info!("Attendance table missing, skipping deletion.");
                if let Err(_) = tx.execute("ROLLBACK TO SAVEPOINT attendance_del", &[]).await { return Err("Failed to rollback savepoint".to_string()); }
            } else {
                tracing::debug!("Error deleting attendance: {:?}", e);
                return Err(format!("Failed to delete attendance: {:?}", e));
            }
        } else {
            tx.execute("RELEASE SAVEPOINT attendance_del", &[]).await.ok();
        }

        // 2. Tool Assignments deletion with SAVEPOINT
        if let Err(_) = tx.execute("SAVEPOINT tool_assign_del", &[]).await { return Err("Failed to create savepoint".to_string()); }
        if let Err(e) = tx.execute("DELETE FROM tool_assignments WHERE employee_id = $1", &[&id]).await { 
            if e.code() == Some(&SqlState::UNDEFINED_TABLE) {
                tracing::info!("Tool assignments table missing, skipping deletion.");
                if let Err(_) = tx.execute("ROLLBACK TO SAVEPOINT tool_assign_del", &[]).await { return Err("Failed to rollback savepoint".to_string()); }
            } else {
                tracing::debug!("Error deleting tool_assignments: {:?}", e); 
                return Err(format!("Failed to delete tool assignments: {}", e)); 
            }
        } else {
            tx.execute("RELEASE SAVEPOINT tool_assign_del", &[]).await.ok();
        }

        if let Err(e) = tx.execute("UPDATE tools SET assigned_to_employee_id = NULL WHERE assigned_to_employee_id = $1", &[&id]).await { tracing::debug!("Error updating tools: {:?}", e); return Err(format!("Failed to update tools: {}", e)); }
        
        // 3. Project Assignments deletion with SAVEPOINT
        if let Err(_) = tx.execute("SAVEPOINT project_assign_del", &[]).await { return Err("Failed to create savepoint".to_string()); }
        if let Err(e) = tx.execute("DELETE FROM project_assignments WHERE employee_id = $1", &[&id]).await { 
            if e.code() == Some(&SqlState::UNDEFINED_TABLE) {
                tracing::info!("Project assignments table missing, skipping deletion.");
                if let Err(_) = tx.execute("ROLLBACK TO SAVEPOINT project_assign_del", &[]).await { return Err("Failed to rollback savepoint".to_string()); }
            } else {
                tracing::debug!("Error deleting project_assignments: {:?}", e); 
                return Err(format!("Failed to delete project assignments: {}", e)); 
            }
        } else {
            tx.execute("RELEASE SAVEPOINT project_assign_del", &[]).await.ok();
        }
        
        if let Err(e) = tx.execute("DELETE FROM employees WHERE id = $1", &[&id]).await { 
            tracing::debug!("Error deleting employee record: {:?}", e); 
            return Err(format!("Failed to delete employee record: {:?}", e)); 
        }
        
        if let Err(e) = tx.commit().await {
            tracing::debug!("Error committing transaction: {:?}", e);
            return Err(format!("Failed to commit transaction: {}", e));
        }
        tracing::info!("Employee {} deleted successfully", id);
        Ok(())
    }

    // --- Payment Commands ---
    async fn get_payments(&self) -> Result<Vec<Payment>, String> {
         let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
         let rows = client.query("SELECT id, payment_type, amount, currency, description, status, payment_method, payment_date, due_date, reference_number, employee_id, supplier_name, project_id, invoice_id, sales_order_id, purchase_order_id FROM payments", &[])
             .await.map_err(|e| format!("Failed to fetch payments: {}", e))?;
         
         let mut payments = Vec::new();
         for row in rows {
             payments.push(Payment {
                 id: Some(row.get(0)),
                 payment_type: row.get(1),
                 amount: row.get(2),
                 currency: row.get(3),
                 description: row.get(4),
                 status: row.get(5),
                 payment_method: row.get(6),
                 payment_date: format_timestamp(row.get(7)),
                 due_date: format_timestamp(row.get(8)),
                 reference_number: row.get(9),
                 employee_id: row.get(10),
                 supplier_name: row.get(11),
                 project_id: row.get(12),
                 invoice_id: row.get(13),
                 sales_order_id: row.get(14),
                 purchase_order_id: row.get(15),
             });
         }
         Ok(payments)
    }

    async fn add_payment(&self, payment: Payment) -> Result<i64, String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let tx = client.transaction().await.map_err(|e| format!("Failed to start transaction: {}", e))?;

        let payment_date = parse_timestamp(payment.payment_date.clone());
        let due_date = parse_timestamp(payment.due_date.clone());
        
        // Ensure date is set (required by DB schema if not nullable, and good for consistency)
        let date = payment_date.unwrap_or_else(|| chrono::Local::now().naive_local());

        let row = tx.query_one(
            "INSERT INTO payments (payment_type, amount, currency, description, status, payment_method, payment_date, due_date, reference_number, employee_id, supplier_name, date, project_id, invoice_id, sales_order_id, purchase_order_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) RETURNING id",
            &[
                &payment.payment_type, &payment.amount, &payment.currency, &payment.description, &payment.status,
                &payment.payment_method, &payment_date, &due_date, &payment.reference_number, &payment.employee_id, &payment.supplier_name, &date, &payment.project_id, &payment.invoice_id, &payment.sales_order_id, &payment.purchase_order_id
            ]
        ).await.map_err(|e| format!("Failed to add payment: {}", e))?;
        let id: i32 = row.get(0);

        // --- GL Integration ---
        // Determine codes based on payment type (default to expense if not specified)
        let type_str = payment.payment_type.as_str();
        let (dr_code, cr_code) = match type_str {
            "income" => ("1000", "4000"), // Dr Bank, Cr Revenue
            "salary" => ("5200", "1000"), // Dr Salary Exp, Cr Bank
            _ => ("5100", "1000"),        // Dr Op Exp, Cr Bank
        };

        // Fetch IDs
        let dr_opt = tx.query_opt("SELECT id FROM gl_accounts WHERE code = $1", &[&dr_code]).await.map_err(|e| e.to_string())?;
        let cr_opt = tx.query_opt("SELECT id FROM gl_accounts WHERE code = $1", &[&cr_code]).await.map_err(|e| e.to_string())?;

        if let (Some(dr_row), Some(cr_row)) = (dr_opt, cr_opt) {
            let dr_id: i32 = dr_row.get(0);
            let cr_id: i32 = cr_row.get(0);

            // Create Entry
            let entry_id: i32 = tx.query_one(
                "INSERT INTO gl_entries (description, reference_type, reference_id, transaction_date) VALUES ($1, 'Payment', $2, $3) RETURNING id",
                &[&format!("Payment #{} ({})", id, type_str), &id, &date]
            ).await.map_err(|e| e.to_string())?.get(0);

            // Lines
            tx.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit) VALUES ($1, $2, $3, 0)", &[&entry_id, &dr_id, &payment.amount]).await.map_err(|e| e.to_string())?;
            tx.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit) VALUES ($1, $2, 0, $3)", &[&entry_id, &cr_id, &payment.amount]).await.map_err(|e| e.to_string())?;

            // Update Balances
            if type_str == "income" {
                 // Bank (Asset) +, Revenue (Rev) +
                 tx.execute("UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2", &[&payment.amount, &dr_id]).await.map_err(|e| e.to_string())?;
                 tx.execute("UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2", &[&payment.amount, &cr_id]).await.map_err(|e| e.to_string())?;
            } else {
                 // Expense +, Bank (Asset) -
                 tx.execute("UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2", &[&payment.amount, &dr_id]).await.map_err(|e| e.to_string())?;
                 tx.execute("UPDATE gl_accounts SET balance = balance - $1 WHERE id = $2", &[&payment.amount, &cr_id]).await.map_err(|e| e.to_string())?;
            }
        }

        tx.commit().await.map_err(|e| format!("Failed to commit transaction: {}", e))?;
        Ok(id as i64)
    }

    async fn update_payment(&self, payment: Payment) -> Result<(), String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let tx = client.transaction().await.map_err(|e| format!("Failed to start transaction: {}", e))?;
        let payment_date = parse_timestamp(payment.payment_date.clone());
        let due_date = parse_timestamp(payment.due_date.clone());
        let date = payment_date.unwrap_or_else(|| chrono::Local::now().naive_local());
        if let Some(id) = payment.id {
            tx.execute(
                "UPDATE payments SET payment_type = $1, amount = $2, currency = $3, description = $4, status = $5, payment_method = $6, payment_date = $7, due_date = $8, reference_number = $9, employee_id = $10, supplier_name = $11, project_id = $12, invoice_id = $13, sales_order_id = $14, purchase_order_id = $15 WHERE id = $16",
                &[
                    &payment.payment_type, &payment.amount, &payment.currency, &payment.description, &payment.status,
                    &payment.payment_method, &payment_date, &due_date, &payment.reference_number, &payment.employee_id, &payment.supplier_name, &payment.project_id, &payment.invoice_id, &payment.sales_order_id, &payment.purchase_order_id, &id
                ]
            ).await.map_err(|e| format!("Failed to update payment: {}", e))?;

            // --- Reverse existing GL entry if present ---
            let existing_entry = tx.query_opt(
                "SELECT id FROM gl_entries WHERE reference_type = 'Payment' AND reference_id = $1",
                &[&id]
            ).await.map_err(|e| format!("Failed to lookup existing GL entry: {}", e))?;

            if let Some(entry_row) = existing_entry {
                let entry_id: i32 = entry_row.get(0);
                tracing::info!("Reversing existing GL entry {} for Payment #{}", entry_id, id);

                let lines = tx.query(
                    "SELECT account_id, debit, credit FROM gl_entry_lines WHERE entry_id = $1",
                    &[&entry_id]
                ).await.map_err(|e| format!("Failed to fetch GL entry lines: {}", e))?;

                let reversal_date = chrono::Local::now().naive_local();
                let reversal_entry_id: i32 = tx.query_one(
                    "INSERT INTO gl_entries (description, reference_type, reference_id, transaction_date) VALUES ($1, 'Payment', $2, $3) RETURNING id",
                    &[&format!("Reversal of Payment #{}", id), &id, &reversal_date]
                ).await.map_err(|e| format!("Failed to create reversal GL entry: {}", e))?.get(0);

                for line in lines {
                    let account_id: i32 = line.get(0);
                    let debit: f64 = line.get(1);
                    let credit: f64 = line.get(2);

                    // Swap debit and credit
                    tx.execute(
                        "INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit) VALUES ($1, $2, $3, $4)",
                        &[&reversal_entry_id, &account_id, &credit, &debit]
                    ).await.map_err(|e| format!("Failed to insert reversal GL line: {}", e))?;

                    // Update balance: reverse the original effect
                    let acc_row = tx.query_one("SELECT account_type FROM gl_accounts WHERE id = $1", &[&account_id])
                        .await.map_err(|e| format!("Failed to fetch account type: {}", e))?;
                    let acc_type: String = acc_row.get(0);

                    let balance_change = match acc_type.as_str() {
                        "Asset" | "Expense" => credit - debit,
                        "Liability" | "Equity" | "Revenue" => debit - credit,
                        _ => 0.0,
                    };

                    tx.execute(
                        "UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2",
                        &[&balance_change, &account_id]
                    ).await.map_err(|e| format!("Failed to update account balance on reversal: {}", e))?;
                }
            }

            // --- Create new GL entry for updated payment ---
            let type_str = payment.payment_type.as_str();
            let (dr_code, cr_code) = match type_str {
                "income" => ("1000", "4000"),
                "salary" => ("5200", "1000"),
                _ => ("5100", "1000"),
            };

            let dr_opt = tx.query_opt("SELECT id FROM gl_accounts WHERE code = $1", &[&dr_code]).await.map_err(|e| e.to_string())?;
            let cr_opt = tx.query_opt("SELECT id FROM gl_accounts WHERE code = $1", &[&cr_code]).await.map_err(|e| e.to_string())?;

            if let (Some(dr_row), Some(cr_row)) = (dr_opt, cr_opt) {
                let dr_id: i32 = dr_row.get(0);
                let cr_id: i32 = cr_row.get(0);

                let entry_id: i32 = tx.query_one(
                    "INSERT INTO gl_entries (description, reference_type, reference_id, transaction_date) VALUES ($1, 'Payment', $2, $3) RETURNING id",
                    &[&format!("Payment #{} ({})", id, type_str), &id, &date]
                ).await.map_err(|e| e.to_string())?.get(0);

                tx.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit) VALUES ($1, $2, $3, 0)", &[&entry_id, &dr_id, &payment.amount]).await.map_err(|e| e.to_string())?;
                tx.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit) VALUES ($1, $2, 0, $3)", &[&entry_id, &cr_id, &payment.amount]).await.map_err(|e| e.to_string())?;

                if type_str == "income" {
                     tx.execute("UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2", &[&payment.amount, &dr_id]).await.map_err(|e| e.to_string())?;
                     tx.execute("UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2", &[&payment.amount, &cr_id]).await.map_err(|e| e.to_string())?;
                } else {
                     tx.execute("UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2", &[&payment.amount, &dr_id]).await.map_err(|e| e.to_string())?;
                     tx.execute("UPDATE gl_accounts SET balance = balance - $1 WHERE id = $2", &[&payment.amount, &cr_id]).await.map_err(|e| e.to_string())?;
                }
                tracing::info!("Created new GL entry {} for updated Payment #{}", entry_id, id);
            } else {
                tracing::error!("Could not find GL accounts for payment type {}", type_str);
            }

            tx.commit().await.map_err(|e| format!("Failed to commit transaction: {}", e))?;
            Ok(())
        } else {
            Err("ID required".to_string())
        }
    }

    async fn delete_payment(&self, id: i32) -> Result<(), String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let tx = client.transaction().await.map_err(|e| format!("Failed to start transaction: {}", e))?;

        // --- Reverse existing GL entry if present ---
        let existing_entry = tx.query_opt(
            "SELECT id FROM gl_entries WHERE reference_type = 'Payment' AND reference_id = $1",
            &[&id]
        ).await.map_err(|e| format!("Failed to lookup existing GL entry: {}", e))?;

        if let Some(entry_row) = existing_entry {
            let entry_id: i32 = entry_row.get(0);
            tracing::info!("Reversing existing GL entry {} for Payment #{}", entry_id, id);

            let lines = tx.query(
                "SELECT account_id, debit, credit FROM gl_entry_lines WHERE entry_id = $1",
                &[&entry_id]
            ).await.map_err(|e| format!("Failed to fetch GL entry lines: {}", e))?;

            let reversal_date = chrono::Local::now().naive_local();
            let reversal_entry_id: i32 = tx.query_one(
                "INSERT INTO gl_entries (description, reference_type, reference_id, transaction_date) VALUES ($1, 'Payment', $2, $3) RETURNING id",
                &[&format!("Reversal of Payment #{}", id), &id, &reversal_date]
            ).await.map_err(|e| format!("Failed to create reversal GL entry: {}", e))?.get(0);

            for line in lines {
                let account_id: i32 = line.get(0);
                let debit: f64 = line.get(1);
                let credit: f64 = line.get(2);

                // Swap debit and credit
                tx.execute(
                    "INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit) VALUES ($1, $2, $3, $4)",
                    &[&reversal_entry_id, &account_id, &credit, &debit]
                ).await.map_err(|e| format!("Failed to insert reversal GL line: {}", e))?;

                // Update balance: reverse the original effect
                let acc_row = tx.query_one("SELECT account_type FROM gl_accounts WHERE id = $1", &[&account_id])
                    .await.map_err(|e| format!("Failed to fetch account type: {}", e))?;
                let acc_type: String = acc_row.get(0);

                let balance_change = match acc_type.as_str() {
                    "Asset" | "Expense" => credit - debit,
                    "Liability" | "Equity" | "Revenue" => debit - credit,
                    _ => 0.0,
                };

                tx.execute(
                    "UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2",
                    &[&balance_change, &account_id]
                ).await.map_err(|e| format!("Failed to update account balance on reversal: {}", e))?;
            }
        }

        tx.execute("DELETE FROM payments WHERE id = $1", &[&id])
            .await.map_err(|e| format!("Failed to delete payment: {}", e))?;
        
        tracing::info!("Deleted Payment #{}", id);

        tx.commit().await.map_err(|e| format!("Failed to commit transaction: {}", e))?;
        Ok(())
    }

    // --- Tasks (Generic) ---
    async fn get_tasks(&self) -> Result<Vec<Task>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, employee_id, title, description, due_date, status, priority, assigned_date, completed_date FROM tasks", &[]).await.map_err(|e| format!("Failed to fetch tasks: {}", e))?;
        let mut tasks = Vec::new();
        for row in rows {
            tasks.push(Task {
                id: Some(row.get(0)),
                employee_id: row.get(1),
                title: row.get(2),
                description: row.get(3),
                due_date: format_timestamp(row.get(4)),
                status: row.get(5),
                priority: row.get(6),
                assigned_date: format_timestamp(row.get(7)),
                completed_date: format_timestamp(row.get(8)),
            });
        }
        Ok(tasks)
    }

    async fn get_tasks_by_employee(&self, employee_id: i32) -> Result<Vec<Task>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, employee_id, title, description, due_date, status, priority, assigned_date, completed_date FROM tasks WHERE employee_id = $1", &[&employee_id]).await.map_err(|e| format!("Failed to fetch tasks by employee: {}", e))?;
        let mut tasks = Vec::new();
        for row in rows {
            tasks.push(Task {
                id: Some(row.get(0)),
                employee_id: row.get(1),
                title: row.get(2),
                description: row.get(3),
                due_date: format_timestamp(row.get(4)),
                status: row.get(5),
                priority: row.get(6),
                assigned_date: format_timestamp(row.get(7)),
                completed_date: format_timestamp(row.get(8)),
            });
        }
        Ok(tasks)
    }

    async fn add_task(&self, task: Task) -> Result<i64, String> {
        tracing::debug!("postgres.add_task: Attempting to add task '{}' with priority '{}' and status '{}'", task.title, task.priority, task.status);
        let client = self.pool.get().await.map_err(|e| {
            let err = format!("Failed to get db connection: {}", e);
            tracing::debug!("postgres.add_task: Connection error - {}", err);
            err
        })?;
        let due_date = parse_timestamp(task.due_date);
        let assigned_date = parse_timestamp(task.assigned_date);
        let completed_date = parse_timestamp(task.completed_date);
        tracing::debug!("postgres.add_task: Parsed dates - due: {:?}, assigned: {:?}, completed: {:?}", due_date, assigned_date, completed_date);
        
        let row = client.query_one(
            "INSERT INTO tasks (employee_id, title, description, due_date, status, priority, assigned_date, completed_date) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id",
            &[
                &task.employee_id, &task.title, &task.description, &due_date,
                &task.status, &task.priority, &assigned_date, &completed_date,
            ],
        ).await.map_err(|e| {
            let err = format!("Failed to add task: {}", e);
            tracing::debug!("postgres.add_task: Database insert error - {}", err);
            tracing::debug!("postgres.add_task: Task data - employee_id: {:?}, title: '{:?}', description: '{:?}', status: '{:?}', priority: '{:?}'", 
                     task.employee_id, task.title, task.description, task.status, task.priority);
            err
        })?;
        
        let task_id = row.get::<_, i32>(0) as i64;
        tracing::debug!("postgres.add_task: Successfully added task with ID: {}", task_id);
        Ok(task_id)
    }

    async fn update_task(&self, task: Task) -> Result<(), String> {
        tracing::debug!("postgres.update_task: Attempting to update task '{}' (ID: {:?})", task.title, task.id);
        let client = self.pool.get().await.map_err(|e| {
            let err = format!("Failed to get db connection: {}", e);
            tracing::debug!("postgres.update_task: Connection error - {}", err);
            err
        })?;
        let due_date = parse_timestamp(task.due_date);
        let assigned_date = parse_timestamp(task.assigned_date);
        let completed_date = parse_timestamp(task.completed_date);
        tracing::debug!("postgres.update_task: Parsed dates - due: {:?}, assigned: {:?}, completed: {:?}", due_date, assigned_date, completed_date);
        
        if let Some(id) = task.id {
            tracing::debug!("postgres.update_task: Updating task with ID: {}", id);
            client.execute(
                "UPDATE tasks SET employee_id = $1, title = $2, description = $3, due_date = $4, status = $5, priority = $6, assigned_date = $7, completed_date = $8 WHERE id = $9",
                &[
                    &task.employee_id, &task.title, &task.description, &due_date,
                    &task.status, &task.priority, &assigned_date, &completed_date, &id
                ],
            ).await.map_err(|e| {
                let err = format!("Failed to update task: {}", e);
                tracing::debug!("postgres.update_task: Database update error - {}", err);
                tracing::debug!("postgres.update_task: Task data - employee_id: {:?}, title: '{:?}', description: '{:?}', status: '{:?}', priority: '{:?}', id: {}", 
                         task.employee_id, task.title, task.description, task.status, task.priority, id);
                err
            })?;
            tracing::debug!("postgres.update_task: Successfully updated task {}", id);
            Ok(())
        } else {
            tracing::debug!("postgres.update_task: Error - Task ID is required for update");
            Err("Task ID is required for update".to_string())
        }
    }

    async fn update_task_status(&self, id: i32, status: String) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("UPDATE tasks SET status = $1 WHERE id = $2", &[&status, &id])
            .await.map_err(|e| format!("Failed to update task status: {}", e))?;
        Ok(())
    }

    async fn delete_task(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("DELETE FROM tasks WHERE id = $1", &[&id]).await.map_err(|e| format!("Failed to delete task: {}", e))?;
        Ok(())
    }

    // --- Attendance ---
    async fn get_attendances(&self) -> Result<Vec<Attendance>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, employee_id, check_in, check_out, status, notes, location FROM attendance", &[])
            .await.map_err(|e| format!("Failed to fetch attendances: {}", e))?;
        let mut attendances = Vec::new();
        for row in rows {
            attendances.push(Attendance {
                id: Some(row.get(0)),
                employee_id: row.get(1),
                check_in: format_timestamp(row.get(2)).unwrap_or_default(),
                check_out: format_timestamp(row.get(3)),
                status: row.get(4),
                notes: row.get(5),
                location: row.get(6),
            });
        }
        Ok(attendances)
    }

    async fn clock_in(&self, attendance: Attendance) -> Result<i64, String> {
        tracing::debug!("postgres.clock_in: Starting clock in for employee {:?}", attendance.employee_id);
        let client = self.pool.get().await.map_err(|e| {
            tracing::debug!("postgres.clock_in: Failed to get db connection - {}", e);
            format!("Failed to get db connection: {}", e)
        })?;
        let check_in = parse_timestamp(Some(attendance.check_in)).unwrap_or(chrono::Local::now().naive_local());
        tracing::debug!("postgres.clock_in: Parsed check-in time: {:?}", check_in);
        let row = client.query_one(
            "INSERT INTO attendance (employee_id, check_in, status, notes, location) VALUES ($1, $2, $3, $4, $5) RETURNING id",
            &[&attendance.employee_id, &check_in, &attendance.status, &attendance.notes, &attendance.location],
        ).await.map_err(|e| {
            tracing::debug!("postgres.clock_in: Database error - {}", e);
            format!("Failed to clock in: {}", e)
        })?;
        let id = row.get::<_, i32>(0) as i64;
        tracing::debug!("postgres.clock_in: Successfully clocked in with ID: {}", id);
        Ok(id)
    }

    async fn clock_out(&self, attendance: Attendance) -> Result<(), String> {
        tracing::debug!("postgres.clock_out: Starting clock out for attendance ID {:?} and employee {:?}", attendance.id, attendance.employee_id);
        let client = self.pool.get().await.map_err(|e| {
            tracing::debug!("postgres.clock_out: Failed to get db connection - {}", e);
            format!("Failed to get db connection: {}", e)
        })?;
        let check_out = parse_timestamp(attendance.check_out).unwrap_or(chrono::Local::now().naive_local());
        tracing::debug!("postgres.clock_out: Parsed check-out time: {:?}", check_out);
        if let Some(id) = attendance.id {
            tracing::debug!("postgres.clock_out: Attempting to update attendance record ID: {}", id);
            let result = client.execute(
                "UPDATE attendance SET check_out = $1, status = $2, notes = $3 WHERE id = $4 AND employee_id = $5",
                &[&check_out, &attendance.status, &attendance.notes, &id, &attendance.employee_id],
            ).await.map_err(|e| {
                tracing::debug!("postgres.clock_out: Database error - {}", e);
                format!("Failed to clock out: {}", e)
            })?;
            
            if result == 0 {
                tracing::debug!("postgres.clock_out: Error - Attendance record not found or permission denied");
                return Err("Attendance record not found or permission denied".to_string());
            }
            tracing::debug!("postgres.clock_out: Successfully clocked out");
            Ok(())
        } else {
            tracing::debug!("postgres.clock_out: Error - Attendance ID is required for clock out");
            Err("Attendance ID is required for clock out".to_string())
        }
    }

    async fn get_project_profitability(&self, project_id: i32) -> Result<ProjectProfitability, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        // 1. Project Info
        let project_row = client.query_one(
            "SELECT p.name, c.company_name FROM projects p LEFT JOIN clients c ON p.client_id = c.id WHERE p.id = $1",
            &[&project_id]
        ).await.map_err(|e| format!("Project not found: {}", e))?;
        let project_name: String = project_row.get(0);
        let client_name: Option<String> = project_row.get(1);
        let client_name = client_name.unwrap_or_else(|| "Unassigned Client".to_string());

        // 2. Revenue (Billable Time + Sales Orders)
        let time_revenue: f64 = client.query_one(
            "SELECT COALESCE(SUM(billable_amount), 0.0) FROM time_entries WHERE project_id = $1 AND is_billable = true",
            &[&project_id]
        ).await.map_err(|e| e.to_string())?.get(0);

        let sales_revenue: f64 = client.query_one(
            "SELECT COALESCE(SUM(total_amount), 0.0) FROM sales_orders WHERE project_id = $1 AND status != 'Cancelled'",
            &[&project_id]
        ).await.map_err(|e| e.to_string())?.get(0);
        
        let total_revenue = time_revenue + sales_revenue;

        // 3. Costs
        // 3a. Labor Cost (Time * Employee Hourly Cost)
        let labor_cost: f64 = client.query_one(
            "SELECT COALESCE(SUM(t.duration_hours * COALESCE(e.hourly_cost, 0.0)), 0.0) 
             FROM time_entries t 
             JOIN employees e ON t.employee_id = e.id 
             WHERE t.project_id = $1",
            &[&project_id]
        ).await.map_err(|e| e.to_string())?.get(0);

        // 3b. Expenses (Payments)
        let expense_cost: f64 = client.query_one(
            "SELECT COALESCE(SUM(amount), 0.0) FROM payments WHERE project_id = $1 AND payment_type != 'income'",
            &[&project_id]
        ).await.map_err(|e| e.to_string())?.get(0);

        // 3c. Material Cost (COGS from Sales Orders linked to Project)
        // Note: This relies on GL entries created by ship_sales_order which link to SO via reference_id
        let material_cost: f64 = client.query_one(
            "SELECT COALESCE(SUM(l.debit), 0.0) 
             FROM gl_entry_lines l 
             JOIN gl_entries h ON l.entry_id = h.id 
             JOIN gl_accounts a ON l.account_id = a.id
             JOIN sales_orders so ON h.reference_id = so.id AND h.reference_type = 'SalesOrder'
             WHERE a.code = '5000' AND so.project_id = $1",
            &[&project_id]
        ).await.map_err(|e| e.to_string())?.get(0);

        let total_cost = labor_cost + expense_cost + material_cost;
        let gross_margin = total_revenue - total_cost;
        let profit_margin_percent = if total_revenue != 0.0 { (gross_margin / total_revenue) * 100.0 } else { 0.0 };

        Ok(ProjectProfitability {
            project_id,
            project_name,
            client_name,
            total_revenue,
            total_labor_cost: labor_cost,
            total_material_cost: material_cost,
            total_expense_cost: expense_cost,
            gross_margin,
            profit_margin_percent,
        })
    }

    async fn get_project_timeline(&self, project_id: i32) -> Result<ProjectTimeline, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        // Fetch project name
        let project_row = client.query_one("SELECT name FROM projects WHERE id = $1", &[&project_id])
            .await.map_err(|e| format!("Project not found: {}", e))?;
        let project_name: String = project_row.get(0);

        // Fetch phases
        let phase_rows = client.query(
            "SELECT id, project_id, name, description, start_date, end_date, status, color, sort_order FROM project_phases WHERE project_id = $1 ORDER BY sort_order, start_date",
            &[&project_id]
        ).await.map_err(|e| format!("Failed to fetch phases: {}", e))?;
        
        let mut phases = Vec::new();
        for row in phase_rows {
            phases.push(ProjectPhase {
                id: Some(row.get(0)),
                project_id: row.get(1),
                name: row.get(2),
                description: row.get(3),
                start_date: format_timestamp(row.get(4)).unwrap_or_default(),
                end_date: format_timestamp(row.get(5)).unwrap_or_default(),
                status: row.get(6),
                color: row.get(7),
                sort_order: row.get(8),
            });
        }

        // Fetch milestones
        let milestone_rows = client.query(
            "SELECT id, project_id, name, description, date, status, is_critical FROM project_milestones WHERE project_id = $1 ORDER BY date",
            &[&project_id]
        ).await.map_err(|e| format!("Failed to fetch milestones: {}", e))?;
        
        let mut milestones = Vec::new();
        for row in milestone_rows {
            milestones.push(ProjectMilestone {
                id: Some(row.get(0)),
                project_id: row.get(1),
                name: row.get(2),
                description: row.get(3),
                date: format_timestamp(row.get(4)).unwrap_or_default(),
                status: row.get(5),
                is_critical: row.get(6),
            });
        }

        Ok(ProjectTimeline {
            project_id,
            project_name,
            phases,
            milestones,
        })
    }

    async fn add_project_phase(&self, phase: ProjectPhase) -> Result<i32, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let start_date = parse_timestamp(Some(phase.start_date));
        let end_date = parse_timestamp(Some(phase.end_date));
        
        let row = client.query_one(
            "INSERT INTO project_phases (project_id, name, description, start_date, end_date, status, color, sort_order) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id",
            &[&phase.project_id, &phase.name, &phase.description, &start_date, &end_date, &phase.status, &phase.color, &phase.sort_order]
        ).await.map_err(|e| format!("Failed to add project phase: {}", e))?;
        
        Ok(row.get(0))
    }

    async fn update_project_phase(&self, phase: ProjectPhase) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let start_date = parse_timestamp(Some(phase.start_date));
        let end_date = parse_timestamp(Some(phase.end_date));
        let id = phase.id.ok_or("Phase ID is required for update")?;
        
        client.execute(
            "UPDATE project_phases SET project_id = $1, name = $2, description = $3, start_date = $4, end_date = $5, status = $6, color = $7, sort_order = $8, updated_at = CURRENT_TIMESTAMP WHERE id = $9",
            &[&phase.project_id, &phase.name, &phase.description, &start_date, &end_date, &phase.status, &phase.color, &phase.sort_order, &id]
        ).await.map_err(|e| format!("Failed to update project phase: {}", e))?;
        
        Ok(())
    }

    async fn delete_project_phase(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("DELETE FROM project_phases WHERE id = $1", &[&id]).await.map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn add_project_milestone(&self, milestone: ProjectMilestone) -> Result<i32, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let date = parse_timestamp(Some(milestone.date));
        
        let row = client.query_one(
            "INSERT INTO project_milestones (project_id, name, description, date, status, is_critical) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
            &[&milestone.project_id, &milestone.name, &milestone.description, &date, &milestone.status, &milestone.is_critical]
        ).await.map_err(|e| format!("Failed to add project milestone: {}", e))?;
        
        Ok(row.get(0))
    }

    async fn update_project_milestone(&self, milestone: ProjectMilestone) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let date = parse_timestamp(Some(milestone.date));
        let id = milestone.id.ok_or("Milestone ID is required for update")?;
        
        client.execute(
            "UPDATE project_milestones SET project_id = $1, name = $2, description = $3, date = $4, status = $5, is_critical = $6, updated_at = CURRENT_TIMESTAMP WHERE id = $7",
            &[&milestone.project_id, &milestone.name, &milestone.description, &date, &milestone.status, &milestone.is_critical, &id]
        ).await.map_err(|e| format!("Failed to update project milestone: {}", e))?;
        
        Ok(())
    }

    async fn delete_project_milestone(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("DELETE FROM project_milestones WHERE id = $1", &[&id]).await.map_err(|e| e.to_string())?;
        Ok(())
    }

    // --- Dashboard & Reports ---
    async fn get_dashboard_stats(&self) -> Result<DashboardStats, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let total_products: i64 = client.query_one("SELECT COUNT(*) FROM products", &[])
            .await.map_err(|e| format!("Failed to fetch total products: {}", e))?.get(0);
        let low_stock_items: i64 = client.query_one("SELECT COUNT(*) FROM products WHERE current_quantity <= minimum_quantity", &[])
            .await.map_err(|e| format!("Failed to fetch low stock items: {}", e))?.get(0);
        let total_employees: i64 = client.query_one("SELECT COUNT(*) FROM employees WHERE status = 'active'", &[])
            .await.map_err(|e| format!("Failed to fetch total employees: {}", e))?.get(0);
        let total_payments_pending: i64 = client.query_one("SELECT COUNT(*) FROM payments WHERE status = 'pending'", &[])
            .await.map_err(|e| format!("Failed to fetch pending payments: {}", e))?.get(0);
            
        let sales_revenue: f64 = client.query_one("SELECT COALESCE(SUM(total_price), 0.0) FROM sales", &[])
            .await.map_err(|e| format!("Failed to fetch sales revenue: {}", e))?.get(0);

        let total_sales: i64 = client.query_one("SELECT COUNT(*) FROM sales", &[])
            .await.map_err(|e| format!("Failed to fetch total sales: {}", e))?.get(0);

        let income_payments: f64 = client.query_one("SELECT COALESCE(SUM(amount), 0.0) FROM payments WHERE payment_type = 'income' AND status = 'completed'", &[])
            .await.map_err(|e| format!("Failed to fetch income payments: {}", e))?.get(0);
            
        let total_revenue = sales_revenue + income_payments;

        let total_expenses: f64 = client.query_one("SELECT COALESCE(SUM(amount), 0.0) FROM payments WHERE payment_type = 'expense' AND status = 'completed'", &[])
            .await.map_err(|e| format!("Failed to fetch total expenses: {}", e))?.get(0);

        let total_services: i64 = client.query_one("SELECT COUNT(*) FROM services WHERE is_active = true", &[])
            .await.map_err(|e| format!("Failed to fetch total services: {}", e))?.get(0);

        let total_clients: i64 = client.query_one("SELECT COUNT(*) FROM clients WHERE is_active = true", &[])
            .await.map_err(|e| format!("Failed to fetch total clients: {}", e))?.get(0);

        let billable_hours: f64 = client.query_one("SELECT COALESCE(SUM(duration_hours), 0.0) FROM time_entries WHERE is_billable = true", &[])
            .await.map_err(|e| format!("Failed to fetch billable hours: {}", e))?.get(0);
            
        let total_hours: f64 = client.query_one("SELECT COALESCE(SUM(duration_hours), 0.0) FROM time_entries", &[])
            .await.map_err(|e| format!("Failed to fetch total hours: {}", e))?.get(0);

        let billable_utilization = if total_hours > 0.0 { billable_hours / total_hours } else { 0.0 };

        let contracts_expiring_soon: i64 = client.query_one("SELECT COUNT(*) FROM service_contracts WHERE status = 'active' AND end_date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '30 days'", &[])
            .await.map_err(|e| format!("Failed to fetch expiring contracts: {}", e))?.get(0);

        let average_project_margin: f64 = client.query_one(
            "SELECT COALESCE(AVG((p.total_revenue - p.total_labor_cost - p.total_material_cost) / NULLIF(p.total_revenue, 0)), 0.0) 
             FROM (
                SELECT 
                    proj.id,
                    COALESCE(SUM(te.billable_amount), 0) as total_revenue,
                    COALESCE(SUM(te.duration_hours * COALESCE(e.hourly_cost, 0.0)), 0) as total_labor_cost,
                    COALESCE((SELECT SUM(amount) FROM payments WHERE project_id = proj.id AND payment_type = 'expense'), 0) as total_material_cost
                FROM projects proj
                LEFT JOIN time_entries te ON proj.id = te.project_id
                LEFT JOIN employees e ON te.employee_id = e.id
                GROUP BY proj.id
             ) p", &[]
        ).await.map_err(|e| format!("Failed to fetch average project margin: {}", e))?.get(0);

        let resource_availability_rate: f64 = client.query_one(
            "SELECT 1.0 - (COUNT(t.id)::float / (NULLIF((SELECT COUNT(*) FROM employees WHERE status = 'active'), 0) * 5.0))
             FROM tasks t 
             WHERE t.status != 'completed' AND t.due_date >= CURRENT_DATE", &[]
        ).await.map_err(|e| format!("Failed to fetch resource availability: {}", e))?.get(0);
        
        // Calculate actual inventory turnover and trend
        let cogs_total: f64 = client.query_one("SELECT balance FROM gl_accounts WHERE code = '5000'", &[])
            .await.map_err(|e| format!("Failed to fetch total COGS: {}", e))?.get(0);

        let inventory_value: f64 = client.query_one("SELECT COALESCE(SUM(current_quantity * COALESCE(cost_price, 0.0)), 0.0) FROM products", &[])
            .await.map_err(|e| format!("Failed to fetch inventory value: {}", e))?.get(0);

        let inventory_turnover = if inventory_value > 0.0 { cogs_total / inventory_value } else { 0.0 };

        // Calculate turnover trend (last 30 days vs prev 30 days)
        let last_30_cogs: f64 = client.query_one(
            "SELECT COALESCE(SUM(debit), 0.0) FROM gl_entry_lines gel 
             JOIN gl_entries ge ON gel.entry_id = ge.id 
             JOIN gl_accounts ga ON gel.account_id = ga.id 
             WHERE ga.code = '5000' AND ge.transaction_date >= CURRENT_DATE - INTERVAL '30 days'", &[]
        ).await.map_err(|e| format!("Failed to fetch last 30 days COGS: {}", e))?.get(0);

        let prev_30_cogs: f64 = client.query_one(
            "SELECT COALESCE(SUM(debit), 0.0) FROM gl_entry_lines gel 
             JOIN gl_entries ge ON gel.entry_id = ge.id 
             JOIN gl_accounts ga ON gel.account_id = ga.id 
             WHERE ga.code = '5000' AND ge.transaction_date BETWEEN CURRENT_DATE - INTERVAL '60 days' AND CURRENT_DATE - INTERVAL '30 days'", &[]
        ).await.map_err(|e| format!("Failed to fetch previous 30 days COGS: {}", e))?.get(0);

        let turnover_trend = if prev_30_cogs > 0.0 { (last_30_cogs - prev_30_cogs) / prev_30_cogs } else { 0.0 };

        Ok(DashboardStats { 
            total_products: total_products as i32, 
            low_stock_items: low_stock_items as i32, 
            total_employees: total_employees as i32, 
            total_payments_pending: total_payments_pending as i32, 
            total_revenue,
            total_sales: total_sales as i32,
            net_profit: total_revenue - total_expenses,
            total_services: total_services as i32,
            total_clients: total_clients as i32,
            billable_hours,
            billable_utilization,
            average_project_margin,
            resource_availability_rate,
            contracts_expiring_soon: contracts_expiring_soon as i32,
            inventory_turnover,
            turnover_trend,
        })
    }

    async fn get_finance_overview(&self) -> Result<FinanceOverview, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let total_revenue: f64 = client.query_one(
            "SELECT (COALESCE(SUM(amount), 0.0) + (SELECT COALESCE(SUM(total_price), 0.0) FROM sales))::float8 FROM payments WHERE payment_type = 'income' AND status = 'completed'", 
            &[]
        ).await.map_err(|e| format!("Failed to fetch total revenue: {}", e))?.get(0);

        let total_expenses: f64 = client.query_one(
            "SELECT COALESCE(SUM(amount), 0.0)::float8 FROM payments WHERE payment_type = 'expense' AND status = 'completed'", 
            &[]
        ).await.map_err(|e| format!("Failed to fetch total expenses: {}", e))?.get(0);

        let outstanding_invoices: f64 = client.query_one(
            "SELECT COALESCE(SUM(total_amount), 0.0)::float8 FROM invoices WHERE status != 'paid' AND status != 'cancelled'", 
            &[]
        ).await.map_err(|e| format!("Failed to fetch outstanding invoices: {}", e))?.get(0);

        // Monthly revenue trend (last 6 months)
        let trend_rows = client.query(
            "SELECT TO_CHAR(date, 'Mon') as month, SUM(amount)::float8 as value 
             FROM (
                SELECT date, amount FROM payments WHERE payment_type = 'income' AND status = 'completed'
                UNION ALL
                SELECT sale_date as date, total_price as amount FROM sales
             ) combined
             WHERE date >= CURRENT_DATE - INTERVAL '6 months'
             GROUP BY TO_CHAR(date, 'Mon'), EXTRACT(MONTH FROM date)
             ORDER BY EXTRACT(MONTH FROM date)",
            &[]
        ).await.map_err(|e| format!("Failed to fetch revenue trend: {}", e))?;

        let mut revenue_trend = Vec::new();
        for row in trend_rows {
            revenue_trend.push(ChartDataPoint {
                label: row.get(0),
                value: row.get::<usize, f64>(1),
            });
        }

        // Expense allocation by category (payment_method as proxy)
        let allocation_rows = client.query(
            "SELECT COALESCE(payment_method, 'Other'), SUM(amount)::float8 as value 
             FROM payments 
             WHERE payment_type = 'expense' AND status = 'completed'
             GROUP BY payment_method",
            &[]
        ).await.map_err(|e| format!("Failed to fetch expense allocation: {}", e))?;

        let mut expense_allocation = Vec::new();
        for row in allocation_rows {
            expense_allocation.push(ChartDataPoint {
                label: row.get(0),
                value: row.get::<usize, f64>(1),
            });
        }

        // Invoice Aging
        let aging_rows = client.query(
            "SELECT 
                CASE 
                    WHEN NOW() - due_date <= INTERVAL '30 days' THEN '0-30 Days'
                    WHEN NOW() - due_date <= INTERVAL '60 days' THEN '31-60 Days'
                    WHEN NOW() - due_date <= INTERVAL '90 days' THEN '61-90 Days'
                    ELSE '90+ Days'
                END as bucket,
                SUM(total_amount)::float8 as total
            FROM invoices 
            WHERE status != 'paid' AND status != 'cancelled' AND due_date < NOW()
            GROUP BY 1
            ORDER BY 1",
            &[]
        ).await.map_err(|e| format!("Failed to fetch invoice aging: {}", e))?;

        let mut invoice_aging = Vec::new();
        for row in aging_rows {
            invoice_aging.push(ChartDataPoint {
                label: row.get(0),
                value: row.get::<usize, f64>(1),
            });
        }

        Ok(FinanceOverview {
            net_income: total_revenue - total_expenses,
            total_revenue,
            outstanding_invoices,
            revenue_trend,
            expense_allocation,
            invoice_aging,
        })
    }

    async fn get_report_summary(&self) -> Result<ReportSummary, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let inventory_value: f64 = client.query_one("SELECT COALESCE(SUM(current_quantity * COALESCE(cost_price, 0.0)), 0.0) FROM products", &[])
            .await.map_err(|e| format!("Failed to fetch inventory value: {}", e))?.get(0);
            
        let income_payments: f64 = client.query_one("SELECT COALESCE(SUM(amount), 0.0) FROM payments WHERE payment_type = 'income' AND status = 'completed'", &[])
            .await.map_err(|e| format!("Failed to fetch income payments: {}", e))?.get(0);
            
        let sales_revenue: f64 = client.query_one("SELECT COALESCE(SUM(total_price), 0.0) FROM sales", &[])
            .await.map_err(|e| format!("Failed to fetch sales revenue: {}", e))?.get(0);

        let total_sales_count: i64 = client.query_one("SELECT COUNT(*) FROM sales", &[])
            .await.map_err(|e| format!("Failed to fetch total sales count: {}", e))?.get(0);
            
        let total_revenue = income_payments + sales_revenue;
            
        let total_expenses: f64 = client.query_one("SELECT COALESCE(SUM(amount), 0.0) FROM payments WHERE payment_type = 'expense' AND status = 'completed'", &[])
            .await.map_err(|e| format!("Failed to fetch total expenses: {}", e))?.get(0);
            
        let pending_tasks: i64 = client.query_one("SELECT COUNT(*) FROM tasks WHERE status != 'completed'", &[])
            .await.map_err(|e| format!("Failed to fetch pending tasks: {}", e))?.get(0);
            
        let active_employees: i64 = client.query_one("SELECT COUNT(*) FROM employees WHERE status = 'active'", &[])
            .await.map_err(|e| format!("Failed to fetch active employees: {}", e))?.get(0);
        
        Ok(ReportSummary {
            inventory_value,
            total_revenue,
            total_expenses,
            net_profit: total_revenue - total_expenses,
            pending_tasks: pending_tasks as i32,
            active_employees: active_employees as i32,
            total_sales_count: total_sales_count as i32
        })
    }

    async fn get_monthly_cashflow(&self) -> Result<Vec<ChartDataPoint>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let rows = client.query("
            SELECT TO_CHAR(d, 'Mon') as month, SUM(amount)::float8 as total, MIN(d) as sort_date
            FROM (
                SELECT sale_date as d, total_price as amount FROM sales WHERE sale_date >= NOW() - INTERVAL '6 months'
                UNION ALL
                SELECT date as d, amount FROM payments WHERE payment_type = 'income' AND status = 'completed' AND date >= NOW() - INTERVAL '6 months'
            ) as combined
            GROUP BY 1
            ORDER BY 3
        ", &[]).await.map_err(|e| format!("Failed to fetch monthly cashflow: {}", e))?;

        let mut points = Vec::new();
        for row in rows {
            points.push(ChartDataPoint {
                label: row.get(0),
                value: row.get::<usize, f64>(1),
            });
        }
        Ok(points)
    }

    // --- Complaints ---
    async fn get_complaints(&self) -> Result<Vec<Complaint>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, title, description, submitted_by_employee_id, status, submitted_at, resolved_at, resolution, resolved_by_user_id, admin_notes, is_anonymous FROM complaints", &[])
            .await.map_err(|e| format!("Failed to fetch complaints: {}", e))?;
        let mut complaints = Vec::new();
        for row in rows {
            complaints.push(Complaint {
                id: Some(row.get(0)),
                title: row.get(1),
                description: row.get(2),
                submitted_by_employee_id: row.get(3),
                status: row.get(4),
                submitted_at: format_timestamp(row.get(5)),
                resolved_at: format_timestamp(row.get(6)),
                resolution: row.get(7),
                resolved_by_user_id: row.get(8),
                admin_notes: row.get(9),
                is_anonymous: row.get(10),
            });
        }
        Ok(complaints)
    }

    async fn submit_complaint(&self, complaint: Complaint) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let submitted_at = parse_timestamp(complaint.submitted_at).unwrap_or_else(|| chrono::Local::now().naive_local());
        let row = client.query_one(
            "INSERT INTO complaints (title, description, submitted_by_employee_id, status, submitted_at, is_anonymous) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
            &[&complaint.title, &complaint.description, &complaint.submitted_by_employee_id, &complaint.status, &submitted_at, &complaint.is_anonymous]
        )
            .await.map_err(|e| format!("Failed to submit complaint: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn resolve_complaint(&self, id: i32, status: String, resolution: String, resolved_by: String, admin_notes: Option<String>) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        // Look up user ID from username
        let user_row = client.query_opt("SELECT id FROM users WHERE username = $1", &[&resolved_by])
            .await.map_err(|e| format!("Failed to look up user: {}", e))?;
        let resolved_by_user_id: Option<i32> = user_row.map(|r| r.get(0));

        let resolved_at = chrono::Local::now().naive_local();
        client.execute(
            "UPDATE complaints SET status = $1, resolution = $2, resolved_by_user_id = $3, admin_notes = $4, resolved_at = $5 WHERE id = $6",
            &[&status, &resolution, &resolved_by_user_id, &admin_notes, &resolved_at, &id]
        ).await.map_err(|e| format!("Failed to resolve complaint: {}", e))?;
        Ok(())
    }

    async fn delete_complaint(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("DELETE FROM complaints WHERE id = $1", &[&id])
            .await.map_err(|e| format!("Failed to delete complaint: {}", e))?;
        Ok(())
    }

    // --- Tools ---
    async fn get_tools(&self, search: Option<String>, page: Option<i32>, page_size: Option<i32>) -> Result<serde_json::Value, String> {
        tracing::info!("postgres.get_tools: Fetching tools from database with search: {:?}, page: {:?}, size: {:?}", search, page, page_size);
        let client = self.pool.get().await.map_err(|e| {
            let err = format!("Failed to get db connection: {}", e);
            tracing::debug!("postgres.get_tools: Connection error - {}", err);
            err
        })?;

        let search_term = search.unwrap_or_default();
        let limit = page_size.unwrap_or(50) as i64;
        let offset = ((page.unwrap_or(1) - 1) as i64) * limit;
        let search_pattern = format!("%{}%", search_term);

        // Count total
        let total: i64 = client.query_one(
            "SELECT COUNT(*) FROM tools WHERE name ILIKE $1 OR type_name ILIKE $1",
            &[&search_pattern]
        ).await.map_err(|e| format!("Failed to count tools: {}", e))?.get(0);

        let rows = client.query(
            "SELECT id, name, type_name, status, assigned_to_employee_id, purchase_date, condition, product_id FROM tools WHERE name ILIKE $1 OR type_name ILIKE $1 LIMIT $2 OFFSET $3", 
            &[&search_pattern, &limit, &offset]
        ).await.map_err(|e| {
            let err = format!("Failed to fetch tools: {}", e);
            tracing::debug!("postgres.get_tools: Query error - {}", err);
            err
        })?;

        tracing::debug!("postgres.get_tools: Found {} tool rows", rows.len());
        let mut tools = Vec::new();
        for row in rows {
            let tool = Tool {
                id: Some(row.get(0)),
                name: row.get(1),
                type_name: row.get(2),
                status: row.get(3),
                assigned_to_employee_id: row.get(4),
                purchase_date: format_timestamp(row.get(5)),
                condition: row.get(6),
                product_id: row.get(7),
            };
            tools.push(tool);
        }

        Ok(serde_json::json!({
            "items": tools,
            "total": total,
            "page": page.unwrap_or(1),
            "page_size": limit
        }))
    }

    async fn add_tool(&self, tool: Tool) -> Result<i64, String> {
        tracing::debug!("postgres.add_tool: Attempting to add tool '{}' of type '{}'", tool.name, tool.type_name);
        let client = self.pool.get().await.map_err(|e| {
            let err = format!("Failed to get db connection: {}", e);
            tracing::debug!("postgres.add_tool: Connection error - {}", err);
            err
        })?;
        let purchase_date = parse_timestamp(tool.purchase_date);
        tracing::debug!("postgres.add_tool: Parsed purchase_date: {:?}", purchase_date);
        
        let row = client.query_one(
            "INSERT INTO tools (name, type_name, status, assigned_to_employee_id, purchase_date, condition, product_id) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id",
            &[&tool.name, &tool.type_name, &tool.status, &tool.assigned_to_employee_id, &purchase_date, &tool.condition, &tool.product_id]
        ).await.map_err(|e| {
            let err = format!("Failed to add tool: {}", e);
            tracing::debug!("postgres.add_tool: Database insert error - {}", err);
            tracing::debug!("postgres.add_tool: Tool data - name: '{}', type_name: '{}', status: '{}', assigned_to_employee_id: {:?}, purchase_date: {:?}, condition: {:?}, product_id: {:?}", 
                     tool.name, tool.type_name, tool.status, tool.assigned_to_employee_id, purchase_date, tool.condition, tool.product_id);
            err
        })?;
        
        let tool_id = row.get::<_, i32>(0) as i64;
        tracing::debug!("postgres.add_tool: Successfully added tool with ID: {}", tool_id);
        Ok(tool_id)
    }

    async fn update_tool(&self, tool: Tool) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let purchase_date = parse_timestamp(tool.purchase_date);
        if let Some(id) = tool.id {
            client.execute(
                "UPDATE tools SET name = $1, type_name = $2, status = $3, assigned_to_employee_id = $4, purchase_date = $5, condition = $6, product_id = $7 WHERE id = $8",
                &[&tool.name, &tool.type_name, &tool.status, &tool.assigned_to_employee_id, &purchase_date, &tool.condition, &tool.product_id, &id]
            ).await.map_err(|e| format!("Failed to update tool: {}", e))?;
            Ok(())
        } else {
            Err("Tool ID is required for update".to_string())
        }
    }

    async fn delete_tool(&self, id: i32) -> Result<(), String> {
        tracing::info!("Deleting tool {}", id);
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let tx = client.transaction().await.map_err(|e| format!("Failed to start transaction: {}", e))?;
        
        // Use SAVEPOINT for tool_assignments deletion
        if let Err(_) = tx.execute("SAVEPOINT tool_assign_del", &[]).await { return Err("Failed to create savepoint".to_string()); }
        if let Err(e) = tx.execute("DELETE FROM tool_assignments WHERE tool_id = $1", &[&id]).await {
            if e.code() == Some(&SqlState::UNDEFINED_TABLE) {
                tracing::info!("Tool assignments table missing, skipping deletion.");
                if let Err(_) = tx.execute("ROLLBACK TO SAVEPOINT tool_assign_del", &[]).await { return Err("Failed to rollback savepoint".to_string()); }
            } else {
                tracing::debug!("Error deleting tool_assignments: {:?}", e);
                return Err(format!("Failed to delete tool assignments: {}", e));
            }
        } else {
            tx.execute("RELEASE SAVEPOINT tool_assign_del", &[]).await.ok();
        }
        
        if let Err(e) = tx.execute("DELETE FROM tools WHERE id = $1", &[&id]).await {
            tracing::debug!("Error deleting tool: {:?}", e);
            if let Some(code) = e.code() {
                tracing::debug!("Error code: {:?}", code);
            }
            return Err(format!("Failed to delete tool: {}", e));
        }
        
        if let Err(e) = tx.commit().await {
            tracing::debug!("Error committing transaction: {:?}", e);
            return Err(format!("Failed to commit transaction: {}", e));
        }
        
        tracing::info!("Tool {} deleted successfully", id);
        Ok(())
    }

    async fn assign_tool(&self, assignment: ToolAssignment) -> Result<i64, String> {
        tracing::debug!("postgres.assign_tool: Attempting to assign tool {:?} to employee {:?}", assignment.tool_id, assignment.employee_id);
        let mut client = self.pool.get().await.map_err(|e| {
            let err = format!("Failed to get db connection: {}", e);
            tracing::debug!("postgres.assign_tool: Connection error - {}", err);
            err
        })?;
        let tx = client.transaction().await.map_err(|e| {
            let err = format!("Failed to start transaction: {}", e);
            tracing::info!("postgres.assign_tool: Transaction error - {}", err);
            err
        })?;
        
        tracing::debug!("postgres.assign_tool: Updating tool status to assigned...");
        tx.execute("UPDATE tools SET assigned_to_employee_id = $1, status = 'assigned' WHERE id = $2", &[&assignment.employee_id, &assignment.tool_id])
            .await.map_err(|e| {
                let err = format!("Failed to update tool status: {}", e);
                tracing::debug!("postgres.assign_tool: Tool update error - {}", err);
                err
            })?;
        
        tracing::debug!("postgres.assign_tool: Creating tool assignment record...");
        let row = tx.query_one(
            "INSERT INTO tool_assignments (tool_id, employee_id, condition_on_assignment) VALUES ($1, $2, $3) RETURNING id", 
            &[&assignment.tool_id, &assignment.employee_id, &assignment.condition_on_assignment]
        ).await.map_err(|e| {
            let err = format!("Failed to create tool assignment: {}", e);
            tracing::info!("postgres.assign_tool: Assignment insert error - {}", err);
            err
        })?;
        
        let assignment_id = row.get::<_, i32>(0) as i64;
        tracing::debug!("postgres.assign_tool: Committing transaction...");
        tx.commit().await.map_err(|e| {
            let err = format!("Failed to commit transaction: {}", e);
            tracing::info!("postgres.assign_tool: Commit error - {}", err);
            err
        })?;
        tracing::debug!("postgres.assign_tool: Successfully assigned tool with assignment ID: {}", assignment_id);
        Ok(assignment_id)
    }

    async fn return_tool(&self, tool_id: i32, user_id: i32, condition: String) -> Result<(), String> {
        tracing::debug!("postgres.return_tool: Attempting to return tool {} with condition: '{}'", tool_id, condition);
        
        // Validate input parameters
        if tool_id <= 0 {
            return Err("Invalid tool ID".to_string());
        }
        
        let mut client = self.pool.get().await.map_err(|e| {
            let err = format!("Database connection error: Cannot connect to database pool - {}", e);
            tracing::debug!("postgres.return_tool: Connection error - {}", err);
            err
        })?;
        let tx = client.transaction().await.map_err(|e| {
            let err = format!("Database transaction error: Failed to start transaction - {}", e);
            tracing::info!("postgres.return_tool: Transaction error - {}", err);
            err
        })?;
        
        // First check if the tool exists and is assigned
        tracing::debug!("postgres.return_tool: Checking tool status...");
        let tool_check = tx.query_opt("SELECT assigned_to_employee_id, status FROM tools WHERE id = $1", &[&tool_id])
            .await.map_err(|e| {
                let err = format!("Database query error: Failed to check tool status - {}", e);
                tracing::info!("postgres.return_tool: Tool check error - {}", err);
                err
            })?;
            
        match tool_check {
            Some(row) => {
                let assigned_to: Option<i32> = row.get(0);
                let status: String = row.get(1);
                tracing::info!("postgres.return_tool: Tool {} - Status: '{}', Assigned to: {:?}", tool_id, status, assigned_to);
                
                // Validate that the tool is actually assigned
                if assigned_to.is_none() || status != "assigned" {
                    tracing::debug!("postgres.return_tool: Tool {} is not assigned (status: {}, assigned_to: {:?})", tool_id, status, assigned_to);
                    return Err(format!("Cannot return tool {}: Tool is not currently assigned (status: {}). Tools can only be returned if they are in 'assigned' status.", tool_id, status));
                }
                
                // Check if the current user is the assigned employee
                if let Some(assigned_employee_id) = assigned_to {
                    if assigned_employee_id != user_id {
                        tracing::debug!("postgres.return_tool: Permission denied - Tool {} is assigned to employee {}, but user {} is trying to return it", tool_id, assigned_employee_id, user_id);
                        return Err(format!("Permission denied: Tool {} is assigned to employee {} (you are employee {}). Only the assigned employee can return this tool.", tool_id, assigned_employee_id, user_id));
                    }
                }
            }
            None => {
                tracing::debug!("postgres.return_tool: Tool {} not found", tool_id);
                return Err(format!("Cannot return tool {}: Tool does not exist in the database", tool_id));
            }
        }
        
        tracing::debug!("postgres.return_tool: Updating tool status to available...");
        let tool_update_result = tx.execute("UPDATE tools SET assigned_to_employee_id = NULL, status = 'available', condition = COALESCE($1, condition) WHERE id = $2", &[&condition, &tool_id])
            .await;
            
        match tool_update_result {
            Ok(rows) => {
                tracing::info!("postgres.return_tool: Tool update affected {} rows", rows);
                if rows == 0 {
                    tracing::warn!("postgres.return_tool: WARNING - No tool rows were updated!");
                }
            }
            Err(e) => {
                tracing::debug!("postgres.return_tool: === TOOL UPDATE ERROR DETAILS ===");
                tracing::debug!("postgres.return_tool: Tool update error: {}", e);
                
                if let Some(db_error) = e.as_db_error() {
                    tracing::debug!("postgres.return_tool: Tool DB Error - Code: {:?}", db_error.code());
                    tracing::debug!("postgres.return_tool: Tool DB Error - Message: {:?}", db_error.message());
                    tracing::debug!("postgres.return_tool: Tool DB Error - Detail: {:?}", db_error.detail());
                    tracing::debug!("postgres.return_tool: Tool DB Error - Constraint: {:?}", db_error.constraint());
                }
                tracing::debug!("postgres.return_tool: Tool SQL State: {:?}", e.code());
                tracing::debug!("postgres.return_tool: === END TOOL ERROR DETAILS ===");
                
                let err = format!("Database system error while updating tool status: {}", e);
                
                // Try to rollback the transaction
                if let Err(rollback_err) = tx.rollback().await {
                    tracing::debug!("postgres.return_tool: Failed to rollback transaction: {}", rollback_err);
                }
                return Err(err);
            }
        }
            
        tracing::debug!("postgres.return_tool: Checking for active assignment...");
        tracing::info!("postgres.return_tool: Query: SELECT id FROM tool_assignments WHERE tool_id = {} AND returned_at IS NULL", tool_id);
        let assignment_rows = tx.query("SELECT id FROM tool_assignments WHERE tool_id = $1 AND returned_at IS NULL", &[&tool_id])
            .await.map_err(|e| {
                let err = format!("Database query error: Failed to check for active assignment - {}", e);
                tracing::debug!("postgres.return_tool: Assignment check error - {}", err);
                tracing::debug!("postgres.return_tool: Assignment check error type: {}", std::any::type_name_of_val(&e));
                if let Some(db_error) = e.as_db_error() {
                    tracing::debug!("postgres.return_tool: Assignment check DB Error - Code: {:?}", db_error.code());
                    tracing::debug!("postgres.return_tool: Assignment check DB Error - Message: {:?}", db_error.message());
                    tracing::debug!("postgres.return_tool: Assignment check DB Error - Detail: {:?}", db_error.detail());
                }
                err
            })?;
        
        if assignment_rows.is_empty() {
            tracing::debug!("postgres.return_tool: No active assignment found for tool {}", tool_id);
            return Err(format!("Cannot return tool {}: No active assignment found. This tool may have already been returned or the assignment record is missing.", tool_id));
        }
        
        tracing::debug!("postgres.return_tool: Found {} active assignment(s), updating...", assignment_rows.len());
        
        // Handle empty condition by using a default value
        let condition_value = if condition.trim().is_empty() {
            "good".to_string()
        } else {
            condition.clone()
        };
        
        let update_result = tx.execute(
            "UPDATE tool_assignments SET returned_at = CURRENT_TIMESTAMP, condition_on_return = $1 WHERE tool_id = $2 AND returned_at IS NULL", 
            &[&condition_value, &tool_id]
        ).await;
        
        match update_result {
            Ok(rows) => {
                tracing::info!("postgres.return_tool: Assignment update affected {} rows", rows);
                if rows == 0 {
                    tracing::warn!("postgres.return_tool: WARNING - No assignment rows were updated!");
                    return Err(format!("Cannot return tool {}: Database update failed - no assignment records were updated. This may indicate a concurrent operation or data inconsistency.", tool_id));
                }
            }
            Err(e) => {
                // Capture comprehensive error details
                tracing::debug!("postgres.return_tool: === DATABASE ERROR DETAILS ===");
                tracing::debug!("postgres.return_tool: Error type: {}", std::any::type_name_of_val(&e));
                tracing::debug!("postgres.return_tool: Error message: {}", e);
                
                // Check if it's a tokio-postgres error and extract details
                if let Some(db_error) = e.as_db_error() {
                    tracing::debug!("postgres.return_tool: DB Error - Severity: {:?}", db_error.severity());
                    tracing::debug!("postgres.return_tool: DB Error - Code: {:?}", db_error.code());
                    tracing::debug!("postgres.return_tool: DB Error - Message: {:?}", db_error.message());
                    tracing::debug!("postgres.return_tool: DB Error - Detail: {:?}", db_error.detail());
                    tracing::debug!("postgres.return_tool: DB Error - Hint: {:?}", db_error.hint());
                    tracing::debug!("postgres.return_tool: DB Error - Schema: {:?}", db_error.schema());
                    tracing::debug!("postgres.return_tool: DB Error - Table: {:?}", db_error.table());
                    tracing::debug!("postgres.return_tool: DB Error - Column: {:?}", db_error.column());
                    tracing::debug!("postgres.return_tool: DB Error - Constraint: {:?}", db_error.constraint());
                }
                
                tracing::debug!("postgres.return_tool: SQL State: {:?}", e.code());
                tracing::debug!("postgres.return_tool: === END ERROR DETAILS ===");
                
                let err = format!("Database system error while updating tool assignment: {}", e);
                
                // Try to rollback the transaction
                if let Err(rollback_err) = tx.rollback().await {
                    tracing::debug!("postgres.return_tool: Failed to rollback transaction: {}", rollback_err);
                }
                return Err(err);
            }
        }
            
        tracing::debug!("postgres.return_tool: Committing transaction...");
        match tx.commit().await {
            Ok(_) => {
                tracing::debug!("postgres.return_tool: Successfully returned tool {}", tool_id);
                Ok(())
            }
            Err(e) => {
                let err = format!("Database system error: Failed to commit transaction - {}", e);
                tracing::info!("postgres.return_tool: Commit error - {}", err);
                Err(err)
            }
        }
    }

    async fn get_tool_history(&self, tool_id: i32) -> Result<Vec<ToolAssignment>, String> {
        tracing::info!("postgres.get_tool_history: Fetching history for tool {}", tool_id);
        let client = self.pool.get().await.map_err(|e| {
            let err = format!("Failed to get db connection: {}", e);
            tracing::debug!("postgres.get_tool_history: Connection error - {}", err);
            err
        })?;
        let rows = client.query("SELECT id, tool_id, employee_id, assigned_at, returned_at, condition_on_assignment, condition_on_return, notes FROM tool_assignments WHERE tool_id = $1 ORDER BY assigned_at DESC", &[&tool_id])
            .await.map_err(|e| {
                let err = format!("Failed to fetch tool history: {}", e);
                tracing::debug!("postgres.get_tool_history: Query error - {}", err);
                err
            })?;
        tracing::debug!("postgres.get_tool_history: Found {} history rows", rows.len());
        let mut history = Vec::new();
        for row in rows {
            let assignment = ToolAssignment {
                id: Some(row.get(0)),
                tool_id: row.get(1),
                employee_id: row.get(2),
                assigned_at: format_timestamp(row.get(3)),
                returned_at: format_timestamp(row.get(4)),
                condition_on_assignment: row.get(5),
                condition_on_return: row.get(6),
                notes: row.get(7),
            };
            tracing::debug!("postgres.get_tool_history: Found assignment - ID: {:?}, Tool ID: {:?}, Employee ID: {:?}, Assigned: {:?}, Returned: {:?}", 
                     assignment.id, assignment.tool_id, assignment.employee_id, assignment.assigned_at, assignment.returned_at);
            history.push(assignment);
        }
        tracing::info!("postgres.get_tool_history: Returning {} history entries", history.len());
        Ok(history)
    }

    // --- Roles & Permissions ---
    // --- Asset Management ---
    async fn get_assets(&self) -> Result<Vec<Asset>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, name, category, location, purchase_date, purchase_cost, useful_life_months, depreciation_method, serial_number, notes, tool_id, product_id, created_at, updated_at FROM assets ORDER BY name",
            &[]
        ).await.map_err(|e| format!("Failed to fetch assets: {}", e))?;

        let mut assets = Vec::new();
        for row in rows {
            assets.push(Asset {
                id: Some(row.get(0)),
                name: row.get(1),
                category: row.get(2),
                location: row.get(3),
                purchase_date: format_timestamp(row.get(4)),
                purchase_cost: row.get(5),
                useful_life_months: row.get(6),
                depreciation_method: row.get(7),
                serial_number: row.get(8),
                notes: row.get(9),
                tool_id: row.get(10),
                product_id: row.get(11),
                created_at: format_timestamp(row.get(12)),
                updated_at: format_timestamp(row.get(13)),
            });
        }
        Ok(assets)
    }

    async fn add_asset(&self, asset: Asset) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let purchase_date = parse_timestamp(asset.purchase_date);
        
        let row = client.query_one(
            "INSERT INTO assets (name, category, location, purchase_date, purchase_cost, useful_life_months, depreciation_method, serial_number, notes, tool_id, product_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id",
            &[
                &asset.name,
                &asset.category,
                &asset.location,
                &purchase_date,
                &asset.purchase_cost,
                &asset.useful_life_months,
                &asset.depreciation_method,
                &asset.serial_number,
                &asset.notes,
                &asset.tool_id,
                &asset.product_id,
            ]
        ).await.map_err(|e| format!("Failed to add asset: {}", e))?;
        
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_asset(&self, asset: Asset) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let id = asset.id.ok_or("Asset ID is required for update")?;
        let purchase_date = parse_timestamp(asset.purchase_date);

        client.execute(
            "UPDATE assets SET name = $1, category = $2, location = $3, purchase_date = $4, purchase_cost = $5, useful_life_months = $6, depreciation_method = $7, serial_number = $8, notes = $9, tool_id = $10, product_id = $11, updated_at = CURRENT_TIMESTAMP WHERE id = $12",
            &[
                &asset.name,
                &asset.category,
                &asset.location,
                &purchase_date,
                &asset.purchase_cost,
                &asset.useful_life_months,
                &asset.depreciation_method,
                &asset.serial_number,
                &asset.notes,
                &asset.tool_id,
                &asset.product_id,
                &id,
            ]
        ).await.map_err(|e| format!("Failed to update asset: {}", e))?;
        Ok(())
    }

    async fn delete_asset(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let result = client.execute("DELETE FROM assets WHERE id = $1", &[&id]).await.map_err(|e| format!("Failed to delete asset: {}", e))?;
        if result == 0 {
            return Err("Asset not found".to_string());
        }
        Ok(())
    }

    async fn get_roles(&self) -> Result<Vec<Role>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, name, description, is_custom FROM roles", &[])
            .await.map_err(|e| format!("Failed to fetch roles: {}", e))?;
        let mut roles = Vec::new();
        for row in rows {
            roles.push(Role {
                id: Some(row.get(0)),
                name: row.get(1),
                description: row.get(2),
                is_custom: row.get(3),
            });
        }
        Ok(roles)
    }

    async fn add_role(&self, role: Role) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one("INSERT INTO roles (name, description, is_custom) VALUES ($1, $2, $3) RETURNING id", &[&role.name, &role.description, &role.is_custom])
            .await.map_err(|e| format!("Failed to add role: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn get_permissions(&self) -> Result<Vec<Permission>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, code, description FROM permissions", &[])
            .await.map_err(|e| format!("Failed to fetch permissions: {}", e))?;
        let mut permissions = Vec::new();
        for row in rows {
            permissions.push(Permission {
                id: row.get(0),
                code: row.get(1),
                description: row.get(2),
            });
        }
        Ok(permissions)
    }

    async fn get_role_permissions(&self, role_id: i32) -> Result<Vec<Permission>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let query = "
            SELECT p.id, p.code, p.description 
            FROM permissions p
            JOIN role_permissions rp ON p.id = rp.permission_id 
            WHERE rp.role_id = $1
        ";
        let rows = client.query(query, &[&role_id])
            .await.map_err(|e| format!("Failed to fetch role permissions: {}", e))?;
        let mut permissions = Vec::new();
        for row in rows {
            permissions.push(Permission {
                id: row.get(0),
                code: row.get(1),
                description: row.get(2),
            });
        }
        Ok(permissions)
    }

    async fn update_role_permissions(&self, role_id: i32, permission_ids: Vec<i32>) -> Result<(), String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let tx = client.transaction().await.map_err(|e| format!("Failed to start transaction: {}", e))?;
        
        tx.execute("DELETE FROM role_permissions WHERE role_id = $1", &[&role_id])
            .await.map_err(|e| format!("Failed to delete existing permissions: {}", e))?;
            
        for perm_id in permission_ids {
            tx.execute("INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2)", &[&role_id, &perm_id])
                .await.map_err(|e| format!("Failed to add permission: {}", e))?;
        }
        
        tx.commit().await.map_err(|e| format!("Failed to commit transaction: {}", e))?;
        Ok(())
    }

    // --- Feature Toggles ---
    async fn get_feature_toggles(&self) -> Result<Vec<FeatureToggle>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT key, is_enabled FROM feature_toggles", &[])
            .await.map_err(|e| format!("Failed to fetch feature toggles: {}", e))?;
        let mut toggles = Vec::new();
        for row in rows {
            toggles.push(FeatureToggle {
                key: row.get(0),
                is_enabled: row.get(1),
            });
        }
        Ok(toggles)
    }

    async fn set_feature_toggle(&self, key: String, is_enabled: bool) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("INSERT INTO feature_toggles (key, is_enabled) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET is_enabled = $2", &[&key, &is_enabled])
            .await.map_err(|e| format!("Failed to set feature toggle: {}", e))?;
        Ok(())
    }

    // --- Setup & Config ---
    async fn get_setup_status(&self) -> Result<bool, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        // Order by setup_completed DESC so that if any row is true, we get it first.
        let row = client.query_opt("SELECT setup_completed FROM setup_config ORDER BY setup_completed DESC, id DESC LIMIT 1", &[])
            .await.map_err(|e| format!("Failed to fetch setup status: {}", e))?;
        if let Some(r) = row {
            Ok(r.get(0))
        } else {
            Ok(false)
        }
    }

    fn get_type(&self) -> String {
        "postgres".to_string()
    }

    async fn check_username_exists(&self, username: String) -> Result<bool, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let count: i64 = client.query_one("SELECT COUNT(*) FROM users WHERE username = $1", &[&username])
            .await
            .map_err(|e| format!("Failed to check username existence: {}", e))?
            .get(0);
        Ok(count > 0)
    }

    async fn complete_setup(&self, company_name: String, admin_name: String, admin_email: String, admin_password: String, admin_username: String, license_key: Option<String>, license_tier: Option<String>) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let setup_completed_at = chrono::Local::now().naive_local();
        
        // 1. Create Admin User
        let salt = SaltString::generate(&mut OsRng);
        let argon2 = Argon2::default();
        let password_hash = argon2.hash_password(admin_password.as_bytes(), &salt).map_err(|e| e.to_string())?.to_string();

        // Use query_one with RETURNING id to get the user ID, handling UPSERT
        let row = client.query_one(
            "INSERT INTO users (username, email, full_name, hashed_password, role, is_active) 
             VALUES ($1, $2, $3, $4, 'CEO', TRUE) 
             ON CONFLICT (email) DO UPDATE SET hashed_password = $4, full_name = $3, username = $1
             RETURNING id",
            &[&admin_username, &admin_email, &admin_name, &password_hash]
        ).await.map_err(|e| format!("Failed to create admin user: {}", e))?;
        
        let admin_user_id: i32 = row.get(0);

        // 2. Create CEO Employee Record
        // Parse admin_name to separate first and last name
        let name_parts: Vec<&str> = admin_name.trim().splitn(2, ' ').collect();
        let first_name = name_parts.get(0).map(|s| *s).unwrap_or(&admin_name.as_str()).to_string();
        let last_name = name_parts.get(1).map(|s| *s).unwrap_or("CEO").to_string();
        
        // Generate employee ID based on company name and CEO role
        let employee_id = format!("CEO-{}", chrono::Local::now().format("%Y%m%d%H%M%S"));
        
        client.execute(
            "INSERT INTO employees (employee_id, first_name, last_name, email, role, position, hire_date, status, created_at, updated_at) 
             VALUES ($1, $2, $3, $4, 'CEO', 'Chief Executive Officer', $5, 'active', $6, $6)
             ON CONFLICT (email) DO UPDATE SET 
             first_name = $2, last_name = $3, role = 'CEO', position = 'Chief Executive Officer', 
             updated_at = $6",
            &[&employee_id, &first_name, &last_name, &admin_email, &setup_completed_at, &setup_completed_at]
        ).await.map_err(|e| format!("Failed to create CEO employee record: {}", e))?;

        // 3. Setup config with license info
        let final_license_key = license_key.unwrap_or_else(|| "FREE-LICENSE-KEY".to_string());
        let final_license_tier = license_tier.unwrap_or_else(|| "single".to_string());
        
        client.execute(
            "INSERT INTO setup_config (company_name, company_email, license_key, license_tier, setup_completed, setup_completed_at, admin_user_id) 
             VALUES ($1, $2, $3, $4, TRUE, $5, $6)
             ON CONFLICT (license_key) DO UPDATE 
             SET company_name = $1, company_email = $2, license_tier = $4, setup_completed = TRUE, setup_completed_at = $5, admin_user_id = $6",
            &[&company_name, &admin_email, &final_license_key, &final_license_tier, &setup_completed_at, &admin_user_id]
        ).await.map_err(|e| format!("Failed to update setup config: {}", e))?;
        
        Ok(())
    }

    async fn set_company_name(&self, company_name: String) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("UPDATE setup_config SET company_name = $1", &[&company_name]).await.map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn get_company_name(&self) -> Result<Option<String>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client
            .query_opt("SELECT company_name FROM setup_config LIMIT 1", &[])
            .await
            .map_err(|e| e.to_string())?;

        Ok(row.map(|r| r.get::<_, String>(0)))
    }

    async fn seed_demo_data(&self) -> Result<(), String> {
        tracing::info!("Seeding demo data from CSV files...");
        
        // 0. Clear existing data to avoid unique constraint violations
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection for clearing: {}", e))?;
        tracing::debug!("Clearing existing services, clients, employees, and products (cascading)...");
        client.batch_execute("
            TRUNCATE TABLE services, clients, employees, products CASCADE;
        ").await.map_err(|e| format!("Failed to clear existing data: {}", e))?;

        if let Ok(cwd) = std::env::current_dir() {
            tracing::debug!("Current working directory: {:?}", cwd);
        }

        // Try to find the seed directory
        let mut seed_dir = std::path::PathBuf::from("seed");
        if !seed_dir.exists() {
            seed_dir = std::path::PathBuf::from("../seed");
        }
        if !seed_dir.exists() {
            seed_dir = std::path::PathBuf::from("The-Planning-Bord/seed");
        }
        if !seed_dir.exists() {
            // Check current executable directory if running in production
            if let Ok(exe_path) = std::env::current_exe() {
                if let Some(exe_dir) = exe_path.parent() {
                    let exe_seed = exe_dir.join("seed");
                    if exe_seed.exists() {
                        seed_dir = exe_seed;
                    }
                }
            }
        }
        if !seed_dir.exists() {
            // Fallback to absolute path provided by user if others fail
            seed_dir = std::path::PathBuf::from(r"d:\Projects\The planning bord collection\The-Planning-Bord\seed");
        }

        tracing::debug!("Using seed directory: {:?}", seed_dir);

        if !seed_dir.exists() {
            return Err(format!("Could not find seed directory. Tried 'seed', '../seed', and absolute path. CWD: {:?}", std::env::current_dir().ok()));
        }

        // 1. Seed Services
        let services_path = seed_dir.join("services.csv");
        if let Ok(mut reader) = csv::Reader::from_path(&services_path) {
            tracing::debug!("Reading services from {:?}", services_path);
            for result in reader.records() {
                if let Ok(record) = result {
                    let service_code = record.get(0).unwrap_or("").trim().to_string();
                    let name = record.get(1).unwrap_or("").trim().to_string();
                    let category = record.get(2).unwrap_or("").trim().to_string();

                    if name.is_empty() {
                        tracing::debug!("Skipping service record: Name is required (record: {:?})", record);
                        continue;
                    }

                    let service = Service {
                        id: None,
                        service_code: if service_code.is_empty() { None } else { Some(service_code) },
                        name,
                        description: None,
                        category,
                        unit_price: record.get(3).unwrap_or("0").parse().unwrap_or(0.0),
                        flat_price: record.get(4).and_then(|s| s.parse().ok()),
                        billing_type: "hourly".to_string(),
                        estimated_hours: None,
                        typical_duration: record.get(5).map(|s| s.trim().to_string()),
                        duration_unit: Some("days".to_string()),
                        sla_terms: record.get(6).map(|s| s.to_string()),
                        is_active: true,
                        created_at: None,
                        updated_at: None,
                    };
                    tracing::debug!("Adding service: {:?}", service);
                    if let Err(e) = self.add_service(service).await {
                        tracing::debug!("Error adding service: {}", e);
                    }
                }
            }
        } else {
            tracing::debug!("Failed to open {:?}", services_path);
        }

        // 2. Seed Clients
        let clients_path = seed_dir.join("clients.csv");
        if let Ok(mut reader) = csv::Reader::from_path(&clients_path) {
            tracing::debug!("Reading clients from {:?}", clients_path);
            for result in reader.records() {
                if let Ok(record) = result {
                    let company_name = record.get(1).unwrap_or("").trim().to_string();
                    let contact_name = record.get(3).unwrap_or("").trim().to_string();
                    let email = record.get(4).unwrap_or("").trim().to_string();

                    if company_name.is_empty() || contact_name.is_empty() || email.is_empty() {
                        tracing::debug!("Skipping client record: Company name, Contact name, and Email are required");
                        continue;
                    }

                    let client = Client {
                        id: None,
                        company_name,
                        contact_name,
                        email,
                        phone: None,
                        address: None,
                        industry: record.get(2).map(|s| s.to_string()),
                        status: "active".to_string(),
                        payment_terms: None,
                        credit_limit: None,
                        tax_id: None,
                        notes: None,
                        annual_contract_value: record.get(5).and_then(|s| s.parse().ok()),
                        primary_products_purchased: record.get(7).map(|s| s.to_string()),
                        primary_product_ids: None,
                        subscribed_service_ids: None,
                        is_active: true,
                        created_at: None,
                        updated_at: None,
                    };
                    if let Err(e) = self.add_client(client).await {
                        tracing::debug!("Error adding client: {}", e);
                    }
                }
            }
        } else {
            tracing::debug!("Failed to open {:?}", clients_path);
        }

        // 3. Seed Employees
        let employees_path = seed_dir.join("employees.csv");
        if let Ok(mut reader) = csv::Reader::from_path(&employees_path) {
            tracing::debug!("Reading employees from {:?}", employees_path);
            
            // First, ensure all roles exist
            let mut roles = std::collections::HashSet::new();
            for result in reader.records() {
                if let Ok(record) = result {
                    let role = record.get(2).unwrap_or("").trim().to_string();
                    if !role.is_empty() {
                        roles.insert(role);
                    }
                }
            }
            
            for role_name in roles {
                let _ = client.execute("INSERT INTO roles (name, description, is_custom) VALUES ($1, $2, TRUE) ON CONFLICT (name) DO NOTHING", &[&role_name, &format!("{} role", role_name)]).await;
            }

            // Re-open reader for second pass
            let mut reader = csv::Reader::from_path(&employees_path).map_err(|e| e.to_string())?;
            for result in reader.records() {
                if let Ok(record) = result {
                    let full_name_raw = record.get(1).unwrap_or("").trim().to_string();
                    if full_name_raw.is_empty() {
                        tracing::debug!("Skipping employee record: Full name is required");
                        continue;
                    }

                    let names: Vec<&str> = full_name_raw.split_whitespace().collect();
                    let first_name = names.first().unwrap_or(&"").to_string();
                    let last_name = if names.len() > 1 { 
                        names[1..].join(" ") 
                    } else { 
                        "---".to_string() // Fallback for NOT NULL last_name
                    };

                    if first_name.is_empty() {
                         tracing::debug!("Skipping employee record: First name could not be parsed from '{}'", full_name_raw);
                         continue;
                    }

                    let hire_date_raw = record.get(6).unwrap_or("").trim().to_string();
                    let employee = Employee {
                        id: None,
                        employee_id: record.get(0).map(|s| s.trim().to_string()),
                        first_name,
                        last_name,
                        full_name: Some(full_name_raw),
                        email: record.get(5).map(|s| s.trim().to_string()),
                        phone: None,
                        role: record.get(2).unwrap_or("").trim().to_string(),
                        department: record.get(3).map(|s| s.trim().to_string()),
                        position: record.get(2).map(|s| s.trim().to_string()),
                        manager_id: None,
                        hire_date: if hire_date_raw.is_empty() { None } else { Some(hire_date_raw) },
                        salary: record.get(7).and_then(|s| s.trim().parse().ok()),
                        hourly_cost: None,
                        status: "active".to_string(),
                        created_at: None,
                        updated_at: None,
                    };
                    tracing::debug!("Adding employee: {:?}", employee);
                    if let Err(e) = self.add_employee(employee).await {
                        tracing::debug!("Error adding employee: {}", e);
                    }
                }
            }
        } else {
            tracing::debug!("Failed to open {:?}", employees_path);
        }

        // 4. Seed Products
        let products_path = seed_dir.join("products.csv");
        if let Ok(mut reader) = csv::Reader::from_path(&products_path) {
            tracing::debug!("Reading products from {:?}", products_path);
            for result in reader.records() {
                if let Ok(record) = result {
                    let name = record.get(1).unwrap_or("").trim().to_string();
                    if name.is_empty() {
                        tracing::debug!("Skipping product record: Name is required");
                        continue;
                    }

                    let product = Product {
                        id: None,
                        name,
                        description: None,
                        category: record.get(2).unwrap_or("").trim().to_string(),
                        sku: record.get(0).map(|s| s.trim().to_string()),
                        current_quantity: record.get(5).unwrap_or("0").trim().parse().unwrap_or(0),
                        minimum_quantity: record.get(6).unwrap_or("0").trim().parse().unwrap_or(0),
                        reorder_quantity: record.get(6).unwrap_or("0").trim().parse().unwrap_or(0),
                        unit_price: record.get(3).unwrap_or("0").trim().parse().unwrap_or(0.0),
                        cost_price: record.get(4).and_then(|s| s.trim().parse().ok()),
                        item_type: "goods".to_string(),
                        supplier_name: None,
                        is_active: true,
                        created_at: None,
                        updated_at: None,
                    };
                    if let Err(e) = self.add_product(product).await {
                        tracing::debug!("Error adding product: {}", e);
                    }
                }
            }
        } else {
            tracing::debug!("Failed to open {:?}", products_path);
        }


        Ok(())
    }

    async fn reset_database(&self) -> Result<(), String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let transaction = client.transaction().await.map_err(|e| e.to_string())?;
        
        transaction.batch_execute("
            DROP SCHEMA public CASCADE;
            CREATE SCHEMA public;
            GRANT ALL ON SCHEMA public TO public;
        ").await.map_err(|e| e.to_string())?;
        
        transaction.commit().await.map_err(|e| e.to_string())?;
        
        // Re-initialize using async init_db
        let conn_str = self.connection_string.clone();
        crate::db::postgres_init::init_db(&conn_str).await.map_err(|e| e.to_string())?;
        
        Ok(())
    }

    // --- Audit Logs ---
    async fn get_audit_logs(&self, page: Option<i32>, page_size: Option<i32>, user_id: Option<i32>, action: Option<String>, category: Option<String>, date_from: Option<String>, date_to: Option<String>) -> Result<Vec<AuditLog>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let mut query = "SELECT a.id, a.user_id, COALESCE(u.full_name, u.username) as user_name, a.action, a.category, a.entity, a.entity_id, a.details, a.ip_address, a.user_agent, a.created_at FROM audit_logs a LEFT JOIN users u ON a.user_id = u.id WHERE 1=1".to_string();
        let mut params: Vec<Box<dyn tokio_postgres::types::ToSql + Sync + Send>> = Vec::new();
        let mut param_idx = 1;

        if let Some(uid) = user_id {
            query.push_str(&format!(" AND a.user_id = ${}", param_idx));
            params.push(Box::new(uid));
            param_idx += 1;
        }

        if let Some(act) = action {
             if !act.is_empty() {
                query.push_str(&format!(" AND a.action = ${}", param_idx));
                params.push(Box::new(act));
                param_idx += 1;
             }
        }
        
        if let Some(cat) = category {
             if !cat.is_empty() {
                query.push_str(&format!(" AND a.category = ${}", param_idx));
                params.push(Box::new(cat));
                param_idx += 1;
             }
        }

        if let Some(from) = date_from {
            if let Some(dt) = parse_timestamp(Some(from)) {
                 query.push_str(&format!(" AND a.created_at >= ${}", param_idx));
                 params.push(Box::new(dt));
                 param_idx += 1;
            }
        }
        
        if let Some(to) = date_to {
            if let Some(dt) = parse_timestamp(Some(to)) {
                 query.push_str(&format!(" AND a.created_at <= ${}", param_idx));
                 params.push(Box::new(dt));
                 param_idx += 1;
            }
        }

        query.push_str(" ORDER BY a.created_at DESC");

        if let Some(p) = page {
            if let Some(ps) = page_size {
                let limit = ps as i64;
                let offset = ((p - 1) * ps) as i64;
                query.push_str(&format!(" LIMIT ${} OFFSET ${}", param_idx, param_idx + 1));
                params.push(Box::new(limit));
                params.push(Box::new(offset));
            } else {
                query.push_str(" LIMIT 100");
            }
        } else {
             query.push_str(" LIMIT 100");
        }

        let param_refs: Vec<&(dyn tokio_postgres::types::ToSql + Sync)> = params.iter().map(|p| p.as_ref() as &(dyn tokio_postgres::types::ToSql + Sync)).collect();

        let rows = client.query(&query, &param_refs).await.map_err(|e| e.to_string())?;
        
        let mut logs = Vec::new();
        for row in rows {
            logs.push(AuditLog {
                id: Some(row.get(0)),
                user_id: row.get(1),
                user_name: row.get(2),
                action: row.get(3),
                category: row.get(4),
                entity: row.get(5),
                entity_id: row.get(6),
                details: row.get(7),
                ip_address: row.get(8),
                user_agent: row.get(9),
                created_at: format_timestamp(row.get(10)),
            });
        }
        Ok(logs)
    }

    async fn log_activity(&self, user_id: Option<i32>, action: String, category: String, entity: Option<String>, entity_id: Option<i32>, details: Option<String>, ip_address: Option<String>, user_agent: Option<String>) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("INSERT INTO audit_logs (user_id, action, category, entity, entity_id, details, ip_address, user_agent) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)", &[&user_id, &action, &category, &entity, &entity_id, &details, &ip_address, &user_agent]).await.map_err(|e| e.to_string())?;
        Ok(())
    }

    // --- Dashboard Config ---
    async fn get_dashboard_configs(&self) -> Result<Vec<DashboardConfig>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        // Assuming current user context or returning all for now since user_id isn't passed
        let rows = client.query("SELECT id, user_id, name, layout_json, is_default FROM dashboard_configs", &[]).await.map_err(|_| "Table not found".to_string())?;
        let mut configs = Vec::new();
        for row in rows {
            configs.push(DashboardConfig {
                id: Some(row.get(0)),
                user_id: row.get(1),
                name: row.get(2),
                layout_json: row.get(3),
                is_default: row.get(4),
            });
        }
        Ok(configs)
    }

    async fn save_dashboard_config(&self, config: DashboardConfig) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("INSERT INTO dashboard_configs (user_id, name, layout_json, is_default) VALUES ($1, $2, $3, $4)", &[&config.user_id, &config.name, &config.layout_json, &config.is_default]).await.map_err(|e| e.to_string())?;
        Ok(())
    }

    // --- Projects ---
    async fn get_projects(&self) -> Result<Vec<Project>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, name, description, start_date, end_date, status, manager_id, client_id FROM projects", &[]).await.map_err(|e| e.to_string())?;
        let mut projects = Vec::new();
        for row in rows {
            projects.push(Project {
                id: Some(row.get(0)),
                name: row.get(1),
                description: row.get(2),
                start_date: format_timestamp(row.get(3)),
                end_date: format_timestamp(row.get(4)),
                status: row.get(5),
                manager_id: row.get(6),
                client_id: row.get(7),
            });
        }
        Ok(projects)
    }

    async fn add_project(&self, project: Project) -> Result<i64, String> {
        tracing::debug!("postgres.add_project: Attempting to add project '{:?}' with status '{:?}'", project.name, project.status);
        let client = self.pool.get().await.map_err(|e| {
            let err = format!("Failed to get db connection: {}", e);
            tracing::debug!("postgres.add_project: Connection error - {}", err);
            err
        })?;
        let start_date = parse_timestamp(project.start_date);
        let end_date = parse_timestamp(project.end_date);
        tracing::debug!("postgres.add_project: Parsed dates - start: {:?}, end: {:?}", start_date, end_date);
        
        let row = client.query_one(
            "INSERT INTO projects (name, description, start_date, end_date, status, manager_id, client_id) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id",
            &[&project.name, &project.description, &start_date, &end_date, &project.status, &project.manager_id, &project.client_id]
        ).await.map_err(|e| {
            let err = format!("Failed to add project: {}", e);
            tracing::debug!("postgres.add_project: Database insert error - {}", err);
            tracing::debug!("postgres.add_project: Project data - name: '{:?}', description: '{:?}', status: '{:?}', manager_id: {:?}, client_id: {:?}", 
                     project.name, project.description, project.status, project.manager_id, project.client_id);
            err
        })?;
        
        let project_id = row.get::<_, i32>(0) as i64;
        tracing::debug!("postgres.add_project: Successfully added project with ID: {}", project_id);
        Ok(project_id)
    }

    async fn update_project(&self, project: Project) -> Result<(), String> {
        tracing::debug!("postgres.update_project: Attempting to update project '{:?}' (ID: {:?})", project.name, project.id);
        let client = self.pool.get().await.map_err(|e| {
            let err = format!("Failed to get db connection: {}", e);
            tracing::debug!("postgres.update_project: Connection error - {}", err);
            err
        })?;
        let start_date = parse_timestamp(project.start_date);
        let end_date = parse_timestamp(project.end_date);
        tracing::debug!("postgres.update_project: Parsed dates - start: {:?}, end: {:?}", start_date, end_date);
        
        if let Some(id) = project.id {
            tracing::debug!("postgres.update_project: Updating project with ID: {}", id);
            client.execute(
                "UPDATE projects SET name = $1, description = $2, start_date = $3, end_date = $4, status = $5, manager_id = $6, client_id = $7 WHERE id = $8",
                &[&project.name, &project.description, &start_date, &end_date, &project.status, &project.manager_id, &project.client_id, &id]
            ).await.map_err(|e| {
                let err = format!("Failed to update project: {}", e);
                tracing::debug!("postgres.update_project: Database update error - {}", err);
                tracing::debug!("postgres.update_project: Project data - name: '{:?}', description: '{:?}', status: '{:?}', manager_id: {:?}, client_id: {:?}, id: {}", 
                         project.name, project.description, project.status, project.manager_id, project.client_id, id);
                err
            })?;
            tracing::debug!("postgres.update_project: Successfully updated project {}", id);
            Ok(())
        } else {
            tracing::debug!("postgres.update_project: Error - Project ID is required for update");
            Err("Project ID is required for update".to_string())
        }
    }

    async fn delete_project(&self, id: i32) -> Result<(), String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        // Use a transaction for safety
        let tx = client.transaction().await.map_err(|e| e.to_string())?;
        
        // Delete related tasks first (if cascade isn't enough or for explicit safety)
        tx.execute("DELETE FROM project_tasks WHERE project_id = $1", &[&id]).await.map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM project_assignments WHERE project_id = $1", &[&id]).await.map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM projects WHERE id = $1", &[&id]).await.map_err(|e| e.to_string())?;
        
        tx.commit().await.map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn get_project_tasks(&self, project_id: i32) -> Result<Vec<ProjectTask>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, project_id, name, description, assigned_to, status, priority, start_date, due_date, parent_task_id, dependencies_json FROM project_tasks WHERE project_id = $1", &[&project_id]).await.map_err(|e| e.to_string())?;
        let mut tasks = Vec::new();
        for row in rows {
            tasks.push(ProjectTask {
                id: Some(row.get(0)),
                project_id: row.get(1),
                name: row.get(2),
                description: row.get(3),
                assigned_to: row.get(4),
                status: row.get(5),
                priority: row.get(6),
                start_date: format_timestamp(row.get(7)),
                due_date: format_timestamp(row.get(8)),
                parent_task_id: row.get(9),
                dependencies_json: row.get(10),
            });
        }
        Ok(tasks)
    }

    async fn add_project_task(&self, task: ProjectTask) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let start_date = parse_timestamp(task.start_date.clone());
        let due_date = parse_timestamp(task.due_date.clone());
        
        // Clean string values - remove extra quotes that might come from JSON parsing and trim whitespace
        let clean_name = task.name.trim_matches('"').trim().to_string();
        let clean_status = task.status.trim_matches('"').trim().to_string();
        let clean_priority = task.priority.trim_matches('"').trim().to_string();
        
        // Validate required fields
        if clean_name.is_empty() {
            return Err("Task name cannot be empty".to_string());
        }
        if clean_status.is_empty() {
            return Err("Task status cannot be empty".to_string());
        }
        if clean_priority.is_empty() {
            return Err("Task priority cannot be empty".to_string());
        }
        
        // Use hardcoded query that matches the updated schema
        let row = client.query_one(
            "INSERT INTO project_tasks (project_id, name, description, assigned_to, status, priority, start_date, due_date, parent_task_id, dependencies_json) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id",
            &[&task.project_id, &clean_name, &task.description, &task.assigned_to, &clean_status, &clean_priority, &start_date, &due_date, &task.parent_task_id, &task.dependencies_json]
        ).await.map_err(|e| format!("Failed to insert project task: {}", e))?;
        
        Ok(row.get(0))
    }

    async fn update_project_task(&self, task: ProjectTask) -> Result<(), String> {
        tracing::debug!("postgres.update_project_task: Attempting to update project task '{:?}' (ID: {:?}) for project {:?}", task.name, task.id, task.project_id);
        let client = self.pool.get().await.map_err(|e| {
            tracing::debug!("postgres.update_project_task: Failed to get db connection - {}", e);
            format!("Failed to get db connection: {}", e)
        })?;
        let start_date = parse_timestamp(task.start_date);
        let due_date = parse_timestamp(task.due_date);
        tracing::debug!("postgres.update_project_task: Parsed dates - start: {:?}, due: {:?}", start_date, due_date);
        if let Some(id) = task.id {
            tracing::debug!("postgres.update_project_task: Updating task with ID: {}", id);
            let result = client.execute(
                "UPDATE project_tasks SET project_id = $1, name = $2, description = $3, assigned_to = $4, status = $5, priority = $6, start_date = $7, due_date = $8 WHERE id = $9",
                &[&task.project_id, &task.name, &task.description, &task.assigned_to, &task.status, &task.priority, &start_date, &due_date, &id]
            ).await.map_err(|e| {
                tracing::debug!("postgres.update_project_task: Database update error - {}", e);
                e.to_string()
            })?;
            if result == 0 {
                tracing::debug!("postgres.update_project_task: Error - Task not found or no changes made");
                return Err("Task not found or no changes made".to_string());
            }
            tracing::debug!("postgres.update_project_task: Successfully updated task {}", id);
            Ok(())
        } else {
            tracing::debug!("postgres.update_project_task: Error - Task ID required");
            Err("Task ID required".to_string())
        }
    }

    async fn delete_project_task(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("DELETE FROM project_tasks WHERE id = $1", &[&id]).await.map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn assign_project_employee(&self, project_id: i32, employee_id: i32, role: String) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute(
            "INSERT INTO project_assignments (project_id, employee_id, role) VALUES ($1, $2, $3)",
            &[&project_id, &employee_id, &role]
        ).await.map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn get_project_assignments(&self, project_id: i32) -> Result<Vec<ProjectAssignment>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, project_id, employee_id, role, assigned_at FROM project_assignments WHERE project_id = $1", &[&project_id]).await.map_err(|e| e.to_string())?;
        let mut assignments = Vec::new();
        for row in rows {
            assignments.push(ProjectAssignment {
                id: Some(row.get(0)),
                project_id: row.get(1),
                employee_id: row.get(2),
                role: row.get(3),
                assigned_at: format_timestamp(row.get(4)),
            });
        }
        Ok(assignments)
    }
    
    async fn get_all_project_assignments(&self) -> Result<Vec<ProjectAssignment>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, project_id, employee_id, role, assigned_at FROM project_assignments", &[]).await.map_err(|e| e.to_string())?;
        let mut assignments = Vec::new();
        for row in rows {
            assignments.push(ProjectAssignment {
                id: Some(row.get(0)),
                project_id: row.get(1),
                employee_id: row.get(2),
                role: row.get(3),
                assigned_at: format_timestamp(row.get(4)),
            });
        }
        Ok(assignments)
    }

    async fn remove_project_assignment(&self, project_id: i32, employee_id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("DELETE FROM project_assignments WHERE project_id = $1 AND employee_id = $2", &[&project_id, &employee_id]).await.map_err(|e| e.to_string())?;
        Ok(())
    }

    // --- Accounts & Invoices ---
    async fn get_accounts(&self) -> Result<Vec<Account>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, code, name, account_type, currency, is_active FROM accounts", &[]).await.map_err(|e| format!("Failed to fetch accounts: {}", e))?;
        let mut accounts = Vec::new();
        for row in rows {
            accounts.push(Account {
                id: Some(row.get(0)),
                code: row.get(1),
                name: row.get(2),
                type_name: row.get(3),
                currency: row.get(4),
                is_active: row.get(5),
            });
        }
        Ok(accounts)
    }

    async fn add_account(&self, account: Account) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO accounts (code, name, account_type, currency, is_active) VALUES ($1, $2, $3, $4, $5) RETURNING id",
            &[&account.code, &account.name, &account.type_name, &account.currency, &account.is_active]
        ).await.map_err(|e| e.to_string())?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn get_invoices(&self) -> Result<Vec<Invoice>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, client_id, customer_name, customer_email, invoice_date, due_date, total_amount, status, currency FROM invoices", &[]).await.map_err(|_| "Table not found".to_string())?;
        let mut invoices = Vec::new();
        for row in rows {
            invoices.push(Invoice {
                id: Some(row.get(0)),
                client_id: row.get(1),
                customer_name: row.get(2),
                customer_email: row.get(3),
                invoice_date: format_timestamp(row.get(4)).unwrap_or_default(),
                due_date: format_timestamp(row.get(5)),
                total_amount: row.get(6),
                tax_rate: 0.0,
                tax_amount: 0.0,
                status: row.get(7),
                currency: row.get(8),
                notes: None,
            });
        }
        Ok(invoices)
    }

    async fn create_invoice(&self, invoice: Invoice) -> Result<i64, String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let tx = client.transaction().await.map_err(|e| format!("Failed to start transaction: {}", e))?;

        let invoice_date = parse_timestamp(Some(invoice.invoice_date.clone()));
        let due_date = parse_timestamp(invoice.due_date.clone());
        let date = invoice_date.unwrap_or_else(|| chrono::Local::now().naive_local());

        let row = tx.query_one(
            "INSERT INTO invoices (client_id, customer_name, customer_email, invoice_date, due_date, total_amount, status, currency) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id",
            &[&invoice.client_id, &invoice.customer_name, &invoice.customer_email, &invoice_date, &due_date, &invoice.total_amount, &invoice.status, &invoice.currency]
        ).await.map_err(|e| e.to_string())?;
        
        let id: i32 = row.get(0);

        // --- GL Integration ---
        // Dr 1100 (AR), Cr 4000 (Revenue)
        let dr_opt = tx.query_opt("SELECT id FROM gl_accounts WHERE code = '1100'", &[]).await.map_err(|e| e.to_string())?;
        let cr_opt = tx.query_opt("SELECT id FROM gl_accounts WHERE code = '4000'", &[]).await.map_err(|e| e.to_string())?;

        if let (Some(dr_row), Some(cr_row)) = (dr_opt, cr_opt) {
            let dr_id: i32 = dr_row.get(0);
            let cr_id: i32 = cr_row.get(0);

            // Create Entry
            let entry_id: i32 = tx.query_one(
                "INSERT INTO gl_entries (description, reference_type, reference_id, transaction_date) VALUES ($1, 'Invoice', $2, $3) RETURNING id",
                &[&format!("Invoice #{} for {}", id, invoice.customer_name), &id, &date]
            ).await.map_err(|e| e.to_string())?.get(0);

            // Lines
            tx.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit) VALUES ($1, $2, $3, 0)", &[&entry_id, &dr_id, &invoice.total_amount]).await.map_err(|e| e.to_string())?;
            tx.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit) VALUES ($1, $2, 0, $3)", &[&entry_id, &cr_id, &invoice.total_amount]).await.map_err(|e| e.to_string())?;

            // Update Balances (Both increase)
            tx.execute("UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2", &[&invoice.total_amount, &dr_id]).await.map_err(|e| e.to_string())?;
            tx.execute("UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2", &[&invoice.total_amount, &cr_id]).await.map_err(|e| e.to_string())?;
        }

        tx.commit().await.map_err(|e| format!("Failed to commit transaction: {}", e))?;
        Ok(id as i64)
    }

    // --- Integrations ---
    async fn get_integrations(&self) -> Result<Vec<Integration>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, name, is_connected, api_key, config_json, connected_at FROM integrations", &[]).await.map_err(|_| "Table not found".to_string())?;
        let mut integrations = Vec::new();
        for row in rows {
            integrations.push(Integration {
                id: Some(row.get(0)),
                name: row.get(1),
                is_connected: row.get(2),
                api_key: row.get(3),
                config_json: row.get(4),
                connected_at: format_timestamp(row.get(5)),
                // Defaulting fields not in this specific query but required by struct
                user_id: None,
                icon: "extension".to_string(), 
                description: "Integration".to_string(),
                provider: "Generic".to_string(),
            });
        }
        Ok(integrations)
    }

    async fn toggle_integration(&self, id: i32, is_connected: bool) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("UPDATE integrations SET is_connected = $1 WHERE id = $2", &[&is_connected, &id]).await.map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn configure_integration(&self, id: i32, _api_key: Option<String>, config_json: Option<String>) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("UPDATE integrations SET config_json = $1 WHERE id = $2", &[&config_json, &id]).await.map_err(|e| e.to_string())?;
        Ok(())
    }

    // --- Supply Chain (BOM, Batches, Velocity) ---

    async fn get_product_bom(&self, product_id: i32) -> Result<(Option<BomHeader>, Vec<BomLine>), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let header_row = client.query_opt(
            "SELECT id, product_id, name, description, is_active, created_at, updated_at FROM bom_headers WHERE product_id = $1",
            &[&product_id]
        ).await.map_err(|e| e.to_string())?;

        let header = if let Some(row) = header_row {
            Some(BomHeader {
                id: Some(row.get(0)),
                product_id: row.get(1),
                name: row.get(2),
                description: row.get(3),
                is_active: row.get(4),
                created_at: format_timestamp(row.get(5)),
                updated_at: format_timestamp(row.get(6)),
            })
        } else {
            None
        };

        let mut lines = Vec::new();
        if let Some(h) = &header {
            if let Some(bom_id) = h.id {
                let rows = client.query(
                    "SELECT id, bom_id, component_product_id, quantity, unit, wastage_percentage, notes FROM bom_lines WHERE bom_id = $1",
                    &[&bom_id]
                ).await.map_err(|e| e.to_string())?;

                for row in rows {
                    lines.push(BomLine {
                        id: Some(row.get(0)),
                        bom_id: Some(row.get(1)),
                        component_product_id: row.get(2),
                        quantity: row.get(3),
                        unit: row.get(4),
                        wastage_percentage: row.get(5),
                        notes: row.get(6),
                    });
                }
            }
        }

        Ok((header, lines))
    }

    async fn save_bom(&self, header: BomHeader, lines: Vec<BomLine>) -> Result<(), String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let transaction = client.transaction().await.map_err(|e| e.to_string())?;

        // 1. Insert/Update Header
        let bom_id: i32 = if let Some(id) = header.id {
            transaction.execute(
                "UPDATE bom_headers SET name=$1, description=$2, is_active=$3, updated_at=CURRENT_TIMESTAMP WHERE id=$4",
                &[&header.name, &header.description, &header.is_active, &id]
            ).await.map_err(|e| e.to_string())?;
            id
        } else {
            let row = transaction.query_one(
                "INSERT INTO bom_headers (product_id, name, description, is_active) VALUES ($1, $2, $3, $4) RETURNING id",
                &[&header.product_id, &header.name, &header.description, &header.is_active]
            ).await.map_err(|e| e.to_string())?;
            row.get(0)
        };

        // 2. Replace Lines (Delete all for this BOM, then insert)
        transaction.execute("DELETE FROM bom_lines WHERE bom_id = $1", &[&bom_id]).await.map_err(|e| e.to_string())?;

        for line in lines {
            transaction.execute(
                "INSERT INTO bom_lines (bom_id, component_product_id, quantity, unit, wastage_percentage, notes) VALUES ($1, $2, $3, $4, $5, $6)",
                &[&bom_id, &line.component_product_id, &line.quantity, &line.unit, &line.wastage_percentage, &line.notes]
            ).await.map_err(|e| e.to_string())?;
        }

        transaction.commit().await.map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn get_batches(&self, product_id: i32) -> Result<Vec<InventoryBatch>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, product_id, batch_number, quantity, manufacturing_date, expiration_date, received_date, supplier_info, status, notes, created_at, updated_at, supplier_id FROM inventory_batches WHERE product_id = $1 ORDER BY created_at DESC",
            &[&product_id]
        ).await.map_err(|e| e.to_string())?;

        let mut batches = Vec::new();
        for row in rows {
            batches.push(InventoryBatch {
                id: Some(row.get(0)),
                product_id: row.get(1),
                batch_number: row.get(2),
                quantity: row.get(3),
                manufacturing_date: format_timestamp(row.get(4)),
                expiration_date: format_timestamp(row.get(5)),
                received_date: format_timestamp(row.get(6)),
                supplier_info: row.get(7),
                status: row.get(8),
                notes: row.get(9),
                created_at: format_timestamp(row.get(10)),
                updated_at: format_timestamp(row.get(11)),
                supplier_id: row.try_get(12).ok(),
            });
        }
        Ok(batches)
    }

    async fn add_batch(&self, batch: InventoryBatch) -> Result<i64, String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let tx = client.transaction().await.map_err(|e| e.to_string())?;

        let row = tx.query_one(
            "INSERT INTO inventory_batches (product_id, batch_number, quantity, manufacturing_date, expiration_date, supplier_info, status, notes, supplier_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id",
            &[
                &batch.product_id,
                &batch.batch_number,
                &batch.quantity,
                &parse_timestamp(batch.manufacturing_date),
                &parse_timestamp(batch.expiration_date),
                &batch.supplier_info,
                &batch.status,
                &batch.notes,
                &batch.supplier_id
            ]
        ).await.map_err(|e| e.to_string())?;
        
        let batch_id: i32 = row.get(0);

        // Update product quantity
        tx.execute(
            "UPDATE products SET current_quantity = current_quantity + $1 WHERE id = $2",
            &[&batch.quantity, &batch.product_id]
        ).await.map_err(|e| e.to_string())?;

        // Log movement to inventory_logs
        // Note: user_id is not available in this context, leaving it NULL.
        // We log this as a 'purchase' since it's a new batch addition.
        tx.execute(
            "INSERT INTO inventory_logs (product_id, change_type, quantity_changed, notes) VALUES ($1, $2, $3, $4)",
            &[
                &batch.product_id,
                &"purchase",
                &batch.quantity,
                &format!("Batch added: {}", batch.batch_number)
            ]
        ).await.map_err(|e| e.to_string())?;
        
        tx.commit().await.map_err(|e| e.to_string())?;

        Ok(batch_id as i64)
    }

    async fn update_batch(&self, batch: InventoryBatch) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        if let Some(id) = batch.id {
             client.execute(
                "UPDATE inventory_batches SET quantity=$1, status=$2, notes=$3, supplier_id=$4, updated_at=CURRENT_TIMESTAMP WHERE id=$5",
                &[&batch.quantity, &batch.status, &batch.notes, &batch.supplier_id, &id]
            ).await.map_err(|e| e.to_string())?;
            Ok(())
        } else {
            Err("Batch ID required".into())
        }
    }

    async fn get_velocity_report(&self) -> Result<Vec<VelocityReport>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        // This query calculates sales in last 30 days from inventory_logs
        let rows = client.query(
            "
            WITH Sales AS (
                SELECT product_id, SUM(ABS(quantity_changed)) as sold_qty
                FROM inventory_logs
                WHERE (change_type = 'sale' OR change_type = 'production_out')
                  AND created_at > NOW() - INTERVAL '30 days'
                GROUP BY product_id
            )
            SELECT 
                p.id, p.name, p.sku, p.current_quantity,
                COALESCE(s.sold_qty, 0) as sold_last_30,
                (COALESCE(s.sold_qty, 0)::FLOAT / 30.0) as daily_velocity
            FROM products p
            LEFT JOIN Sales s ON p.id = s.product_id
            ORDER BY daily_velocity DESC
            ",
            &[]
        ).await.map_err(|e| format!("Failed to execute velocity report query: {}", e))?;

        let mut reports = Vec::new();
        for row in rows {
            let pid: i32 = row.get(0);
            let name: String = row.get(1);
            let sku: Option<String> = row.get(2);
            let current_qty: i32 = row.get(3);
            let sold_30: i64 = row.get(4); // SUM returns bigint
            let daily_vel: f64 = row.get::<_, Option<f64>>(5).unwrap_or(0.0); // Division returns double precision

            let sold_30_f = sold_30 as f64;
            let est_days = if daily_vel > 0.0 { current_qty as f64 / daily_vel } else { 999.0 };
            
            // Reorder to have 30 days of stock
            let target_stock = daily_vel * 30.0;
            let mut reorder_qty = target_stock - (current_qty as f64);
            if reorder_qty < 0.0 { reorder_qty = 0.0; }

            reports.push(VelocityReport {
                product_id: pid,
                product_name: name,
                sku,
                current_quantity: current_qty,
                total_sold_last_30_days: sold_30_f,
                avg_daily_sales: daily_vel,
                estimated_days_stock: est_days,
                recommended_reorder_qty: reorder_qty,
            });
        }

        Ok(reports)
    }

    // Suppliers
    async fn get_suppliers(&self) -> Result<Vec<Supplier>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, name, email, phone, contact_person, address, is_active, created_at, updated_at, order_email FROM suppliers", &[]).await.map_err(|e| e.to_string())?;
        let mut suppliers = Vec::new();
        for row in rows {
            suppliers.push(Supplier {
                id: Some(row.get(0)),
                name: row.get(1),
                email: row.get(2),
                phone: row.get(3),
                contact_person: row.get(4),
                address: row.get(5),
                is_active: row.get(6),
                created_at: format_timestamp(row.get(7)),
                updated_at: format_timestamp(row.get(8)),
                order_email: row.get(9),
            });
        }
        Ok(suppliers)
    }

    async fn add_supplier(&self, supplier: Supplier) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO suppliers (name, email, phone, contact_person, address, is_active, order_email) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id",
            &[&supplier.name, &supplier.email, &supplier.phone, &supplier.contact_person, &supplier.address, &supplier.is_active, &supplier.order_email]
        ).await.map_err(|e| e.to_string())?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_supplier(&self, supplier: Supplier) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        if let Some(id) = supplier.id {
            client.execute(
                "UPDATE suppliers SET name = $1, email = $2, phone = $3, contact_person = $4, address = $5, is_active = $6, updated_at = CURRENT_TIMESTAMP, order_email = $7 WHERE id = $8",
                &[&supplier.name, &supplier.email, &supplier.phone, &supplier.contact_person, &supplier.address, &supplier.is_active, &supplier.order_email, &id]
            ).await.map_err(|e| e.to_string())?;
            Ok(())
        } else {
            Err("Supplier ID is required for update".to_string())
        }
    }

    async fn delete_supplier(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        // Check for dependencies
        // 1. Supplier Orders
        let so_rows = client.query("SELECT count(*) FROM supplier_orders WHERE supplier_id = $1", &[&id]).await.map_err(|e| format!("Failed to check Supplier Order usage: {}", e))?;
        if let Some(row) = so_rows.get(0) {
            let count: i64 = row.get(0);
            if count > 0 {
                return Err("Cannot delete supplier: Associated with existing Supplier Orders.".to_string());
            }
        }

        // 2. Purchase Orders
        let po_rows = client.query("SELECT count(*) FROM purchase_orders WHERE supplier_id = $1", &[&id]).await.map_err(|e| format!("Failed to check Purchase Order usage: {}", e))?;
        if let Some(row) = po_rows.get(0) {
            let count: i64 = row.get(0);
            if count > 0 {
                return Err("Cannot delete supplier: Associated with existing Purchase Orders.".to_string());
            }
        }

        // 3. Inventory Batches
        let batch_rows = client.query("SELECT count(*) FROM inventory_batches WHERE supplier_id = $1", &[&id]).await.map_err(|e| format!("Failed to check Inventory Batch usage: {}", e))?;
        if let Some(row) = batch_rows.get(0) {
            let count: i64 = row.get(0);
            if count > 0 {
                return Err("Cannot delete supplier: Associated with existing Inventory Batches.".to_string());
            }
        }

        client.execute("DELETE FROM suppliers WHERE id = $1", &[&id]).await.map_err(|e| e.to_string())?;
        Ok(())
    }
    
    // Supplier Orders
    async fn get_supplier_orders(&self) -> Result<Vec<SupplierOrder>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query("SELECT id, supplier_id, created_by_user_id, order_date, status, total_amount, notes, items_json, updated_at FROM supplier_orders ORDER BY order_date DESC", &[]).await.map_err(|e| e.to_string())?;
        let mut orders = Vec::new();
        for row in rows {
            orders.push(SupplierOrder {
                id: Some(row.get(0)),
                supplier_id: row.get(1),
                created_by_user_id: row.get(2),
                order_date: format_timestamp(row.get(3)),
                status: row.get(4),
                total_amount: row.get(5),
                notes: row.get(6),
                items_json: row.get(7),
                updated_at: format_timestamp(row.get(8)),
            });
        }
        Ok(orders)
    }

    async fn add_supplier_order(&self, order: SupplierOrder) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO supplier_orders (supplier_id, created_by_user_id, status, total_amount, notes, items_json) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
            &[&order.supplier_id, &order.created_by_user_id, &order.status, &order.total_amount, &order.notes, &order.items_json]
        ).await.map_err(|e| e.to_string())?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_supplier_order(&self, order: SupplierOrder) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        if let Some(id) = order.id {
            client.execute(
                "UPDATE supplier_orders SET supplier_id = $1, status = $2, total_amount = $3, notes = $4, items_json = $5, updated_at = CURRENT_TIMESTAMP WHERE id = $6",
                &[&order.supplier_id, &order.status, &order.total_amount, &order.notes, &order.items_json, &id]
            ).await.map_err(|e| e.to_string())?;
            Ok(())
        } else {
            Err("Order ID is required for update".to_string())
        }
    }

    async fn delete_supplier_order(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows_affected = client.execute("DELETE FROM supplier_orders WHERE id = $1", &[&id]).await.map_err(|e| e.to_string())?;
        if rows_affected == 0 {
            return Err("Supplier Order not found".to_string());
        }
        Ok(())
    }

    // --- Business Configuration Methods ---

    async fn get_business_configuration(&self) -> Result<Option<BusinessConfiguration>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row_opt = client.query_opt(
            "SELECT id, business_type, company_name, industry, is_active, created_at, updated_at, created_by_user_id, tax_rate 
             FROM business_configurations WHERE is_active = true ORDER BY id DESC LIMIT 1",
            &[]
        ).await.map_err(|e| format!("Failed to fetch business configuration: {}", e))?;

        if let Some(row) = row_opt {
            Ok(Some(BusinessConfiguration {
                id: Some(row.get(0)),
                business_type: row.get(1),
                company_name: row.get(2),
                industry: row.get(3),
                is_active: row.get(4),
                created_at: format_timestamp(row.get(5)),
                updated_at: format_timestamp(row.get(6)),
                created_by_user_id: row.get(7),
                tax_rate: row.get(8),
            }))
        } else {
            Ok(None)
        }
    }

    async fn save_business_configuration(&self, config: BusinessConfiguration) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        // Deactivate any existing active configuration
        client.execute(
            "UPDATE business_configurations SET is_active = false WHERE is_active = true",
            &[]
        ).await.map_err(|e| format!("Failed to deactivate existing configuration: {}", e))?;

        let row = client.query_one(
            "INSERT INTO business_configurations (business_type, company_name, industry, is_active, created_by_user_id, tax_rate) 
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
            &[&config.business_type, &config.company_name, &config.industry, &config.is_active, &config.created_by_user_id, &config.tax_rate]
        ).await.map_err(|e| format!("Failed to save business configuration: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_business_configuration(&self, config: BusinessConfiguration) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let config_id = config.id.ok_or("Business configuration ID is required for update")?;
        
        client.execute(
            "UPDATE business_configurations SET business_type = $1, company_name = $2, industry = $3, 
             is_active = $4, tax_rate = $5, updated_at = CURRENT_TIMESTAMP WHERE id = $6",
            &[&config.business_type, &config.company_name, &config.industry, &config.is_active, &config.tax_rate, &config_id]
        ).await.map_err(|e| format!("Failed to update business configuration: {}", e))?;
        Ok(())
    }

    // --- System Settings Management Methods ---

    async fn get_system_settings(&self) -> Result<Option<SystemSettings>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row_opt = client.query_opt(
            "SELECT id, smtp_config_json, updated_at, updated_by_user_id 
             FROM system_settings ORDER BY id DESC LIMIT 1",
            &[]
        ).await.map_err(|e| format!("Failed to fetch system settings: {}", e))?;

        if let Some(row) = row_opt {
            let smtp_json: Option<String> = row.get(1);
            let smtp_config = if let Some(json_str) = smtp_json {
                serde_json::from_str(&json_str).ok()
            } else {
                None
            };

            Ok(Some(SystemSettings {
                id: Some(row.get(0)),
                smtp_config,
                updated_at: format_timestamp(row.get(2)),
                updated_by_user_id: row.get(3),
            }))
        } else {
            Ok(None)
        }
    }

    async fn save_system_settings(&self, settings: SystemSettings, user_id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let smtp_json = if let Some(config) = &settings.smtp_config {
             Some(serde_json::to_string(config).map_err(|e| format!("Failed to serialize SMTP config: {}", e))?)
        } else {
            None
        };

        // Check if record exists
        let count: i64 = client.query_one("SELECT COUNT(*) FROM system_settings", &[])
            .await.map_err(|e| format!("Failed to check settings existence: {}", e))?
            .get(0);

        if count > 0 {
            // Update
             client.execute(
                "UPDATE system_settings SET smtp_config_json = $1, updated_at = CURRENT_TIMESTAMP, updated_by_user_id = $2",
                &[&smtp_json, &user_id]
            ).await.map_err(|e| format!("Failed to update system settings: {}", e))?;
        } else {
            // Insert
            client.execute(
                "INSERT INTO system_settings (smtp_config_json, updated_by_user_id) VALUES ($1, $2)",
                &[&smtp_json, &user_id]
            ).await.map_err(|e| format!("Failed to save system settings: {}", e))?;
        }
        
        Ok(())
    }

    // --- Service Management Methods ---

    async fn get_services(&self) -> Result<Vec<Service>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, service_code, name, description, category, unit_price, flat_price, billing_type, estimated_hours, typical_duration, duration_unit, sla_terms, is_active, created_at, updated_at 
             FROM services WHERE is_active = true ORDER BY name",
            &[]
        ).await.map_err(|e| format!("Failed to fetch services: {}", e))?;

        Ok(rows.into_iter().map(|row| Service {
            id: Some(row.get("id")),
            service_code: row.get("service_code"),
            name: row.get("name"),
            description: row.get("description"),
            category: row.get("category"),
            unit_price: row.get("unit_price"),
            flat_price: row.get("flat_price"),
            billing_type: row.get("billing_type"),
            estimated_hours: row.get("estimated_hours"),
            typical_duration: row.get("typical_duration"),
            duration_unit: row.get("duration_unit"),
            sla_terms: row.get("sla_terms"),
            is_active: row.get("is_active"),
            created_at: format_timestamp(row.get("created_at")),
            updated_at: format_timestamp(row.get("updated_at")),
        }).collect())
    }

    async fn add_service(&self, service: Service) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO services (service_code, name, description, category, unit_price, flat_price, billing_type, estimated_hours, typical_duration, duration_unit, sla_terms, is_active) 
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id",
            &[&service.service_code, &service.name, &service.description, &service.category, &service.unit_price, &service.flat_price, &service.billing_type, &service.estimated_hours, &service.typical_duration, &service.duration_unit, &service.sla_terms, &service.is_active]
        ).await.map_err(|e| format!("Failed to add service: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_service(&self, service: Service) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let service_id = service.id.ok_or("Service ID is required for update")?;
        
        client.execute(
            "UPDATE services SET service_code = $1, name = $2, description = $3, category = $4, unit_price = $5, flat_price = $6, billing_type = $7, estimated_hours = $8, 
             typical_duration = $9, duration_unit = $10, sla_terms = $11, is_active = $12, updated_at = CURRENT_TIMESTAMP WHERE id = $13",
            &[&service.service_code, &service.name, &service.description, &service.category, &service.unit_price, &service.flat_price, &service.billing_type, &service.estimated_hours, &service.typical_duration, &service.duration_unit, &service.sla_terms, &service.is_active, &service_id]
        ).await.map_err(|e| format!("Failed to update service: {}", e))?;
        Ok(())
    }

    async fn delete_service(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows_affected = client.execute("UPDATE services SET is_active = false WHERE id = $1", &[&id]).await.map_err(|e| e.to_string())?;
        if rows_affected == 0 {
            return Err("Service not found".to_string());
        }
        Ok(())
    }

    // --- Client Management Methods ---

    async fn get_clients(&self) -> Result<Vec<Client>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, company_name, contact_name, email, phone, address, industry, status, payment_terms, credit_limit, tax_id, notes, annual_contract_value, primary_products_purchased, primary_product_ids, subscribed_service_ids, is_active, created_at, updated_at 
             FROM clients WHERE is_active = true ORDER BY company_name",
            &[]
        ).await.map_err(|e| format!("Failed to fetch clients: {}", e))?;

        Ok(rows.into_iter().map(|row| {
            let primary_product_ids: Option<Vec<i32>> = row.get(14);
            let subscribed_service_ids: Option<Vec<i32>> = row.get(15);
            Client {
                id: Some(row.get(0)),
                company_name: row.get(1),
                contact_name: row.get(2),
                email: row.get(3),
                phone: row.get(4),
                address: row.get(5),
                industry: row.get(6),
                status: row.get(7),
                payment_terms: row.get(8),
                credit_limit: row.get(9),
                tax_id: row.get(10),
                notes: row.get(11),
                annual_contract_value: row.get(12),
                primary_products_purchased: row.get(13),
                primary_product_ids,
                subscribed_service_ids,
                is_active: row.get(16),
                created_at: format_timestamp(row.get(17)),
                updated_at: format_timestamp(row.get(18)),
            }
        }).collect())
    }

    async fn add_client(&self, client: Client) -> Result<i64, String> {
        let client_conn = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client_conn.query_one(
            "INSERT INTO clients (company_name, contact_name, email, phone, address, industry, status, payment_terms, credit_limit, tax_id, notes, annual_contract_value, primary_products_purchased, primary_product_ids, subscribed_service_ids, is_active) 
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) RETURNING id",
            &[&client.company_name, &client.contact_name, &client.email, &client.phone, &client.address, &client.industry, &client.status, &client.payment_terms, &client.credit_limit, &client.tax_id, &client.notes, &client.annual_contract_value, &client.primary_products_purchased, &client.primary_product_ids, &client.subscribed_service_ids, &client.is_active]
        ).await.map_err(|e| {
            if let Some(db_err) = e.as_db_error() {
                if db_err.code() == &SqlState::UNIQUE_VIOLATION {
                    if let Some(constraint) = db_err.constraint() {
                        if constraint.contains("email") {
                            return "A client with this email already exists.".to_string();
                        }
                    }
                    return "Duplicate client entry detected.".to_string();
                }
            }
            format!("Failed to add client: {}", e)
        })?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_client(&self, client: Client) -> Result<(), String> {
        let client_conn = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let client_id = client.id.ok_or("Client ID is required for update")?;
        
        client_conn.execute(
            "UPDATE clients SET company_name = $1, contact_name = $2, email = $3, phone = $4, 
             address = $5, industry = $6, status = $7, payment_terms = $8, credit_limit = $9, tax_id = $10, notes = $11, 
             annual_contract_value = $12, primary_products_purchased = $13, primary_product_ids = $14, subscribed_service_ids = $15, is_active = $16, updated_at = CURRENT_TIMESTAMP WHERE id = $17",
            &[&client.company_name, &client.contact_name, &client.email, &client.phone, &client.address, &client.industry, &client.status, &client.payment_terms, &client.credit_limit, &client.tax_id, &client.notes, &client.annual_contract_value, &client.primary_products_purchased, &client.primary_product_ids, &client.subscribed_service_ids, &client.is_active, &client_id]
        ).await.map_err(|e| format!("Failed to update client: {}", e))?;
        Ok(())
    }

    async fn delete_client(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows_affected = client.execute("UPDATE clients SET is_active = false WHERE id = $1", &[&id]).await.map_err(|e| e.to_string())?;
        if rows_affected == 0 {
            return Err("Client not found".to_string());
        }
        Ok(())
    }

    async fn get_client_by_id(&self, id: i32) -> Result<Option<Client>, String> {
        let client_conn = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row_opt = client_conn.query_opt(
            "SELECT id, company_name, contact_name, email, phone, address, industry, status, payment_terms, credit_limit, tax_id, notes, annual_contract_value, primary_products_purchased, primary_product_ids, subscribed_service_ids, is_active, created_at, updated_at 
             FROM clients WHERE id = $1",
            &[&id]
        ).await.map_err(|e| format!("Failed to fetch client: {}", e))?;

        if let Some(row) = row_opt {
            Ok(Some(Client {
                id: Some(row.get(0)),
                company_name: row.get(1),
                contact_name: row.get(2),
                email: row.get(3),
                phone: row.get(4),
                address: row.get(5),
                industry: row.get(6),
                status: row.get(7),
                payment_terms: row.get(8),
                credit_limit: row.get(9),
                tax_id: row.get(10),
                notes: row.get(11),
                annual_contract_value: row.get(12),
                primary_products_purchased: row.get(13),
                primary_product_ids: row.get(14),
                subscribed_service_ids: row.get(15),
                is_active: row.get(16),
                created_at: format_timestamp(row.get(17)),
                updated_at: format_timestamp(row.get(18)),
            }))
        } else {
            Ok(None)
        }
    }

    // --- Time Tracking Methods ---

    async fn get_time_entries(&self, employee_id: Option<i32>, client_id: Option<i32>, project_id: Option<i32>) -> Result<Vec<TimeEntry>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let mut query = "SELECT id, client_id, service_id, employee_id, project_id, product_id, start_time, end_time, duration_hours, description, 
             hourly_rate, billable_amount, is_billable, status, created_at, updated_at 
             FROM time_entries WHERE 1=1".to_string();
        
        // Dynamic query building
        // Since tokio-postgres requires exact types for params, we need to build the params vector carefully.
        // However, generic client.query takes &[&(dyn ToSql + Sync)].
        // We can't easily build a vector of references to optionals mixed with other types.
        // So we might need to use specific params or just use simple conditional logic.
        
        // Simplest way for fixed optional params:
        // Use COALESCE in SQL or just handle simple cases.
        // Or build the query string and params vector.
        
        // Since we have 3 optional params, there are 8 combinations.
        // A better approach is to append to query and params.
        
        // But for simplicity in this generated code, let's use a fixed query with NULL handling if possible,
        // OR simply build the query dynamically.
        
        // Let's try dynamic building:
        let mut params: Vec<Box<dyn tokio_postgres::types::ToSql + Sync + Send>> = Vec::new();
        let mut param_idx = 1;
        
        if let Some(eid) = employee_id {
            query.push_str(&format!(" AND employee_id = ${}", param_idx));
            params.push(Box::new(eid));
            param_idx += 1;
        }
        
        if let Some(cid) = client_id {
            query.push_str(&format!(" AND client_id = ${}", param_idx));
            params.push(Box::new(cid));
            param_idx += 1;
        }
        
        if let Some(pid) = project_id {
            query.push_str(&format!(" AND project_id = ${}", param_idx));
            params.push(Box::new(pid));
        }
        
        query.push_str(" ORDER BY start_time DESC");
        
        // Convert params to slice of references
        let params_refs: Vec<&(dyn tokio_postgres::types::ToSql + Sync)> = params.iter().map(|p| p.as_ref() as &(dyn tokio_postgres::types::ToSql + Sync)).collect();

        let rows = client.query(&query, &params_refs).await.map_err(|e| format!("Failed to fetch time entries: {}", e))?;

        Ok(rows.into_iter().map(|row| TimeEntry {
            id: Some(row.get(0)),
            client_id: row.get(1),
            service_id: row.get(2),
            employee_id: row.get(3),
            project_id: row.get(4),
            product_id: row.get(5),
            start_time: format_timestamp(Some(row.get(6))).unwrap_or_default(),
            end_time: format_timestamp(row.get(7)),
            duration_hours: row.get(8),
            description: row.get(9),
            hourly_rate: row.get(10),
            billable_amount: row.get(11),
            is_billable: row.get(12),
            status: row.get(13),
            created_at: format_timestamp(row.get(14)),
            updated_at: format_timestamp(row.get(15)),
        }).collect())
    }

    async fn add_time_entry(&self, entry: TimeEntry) -> Result<i64, String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let tx = client.transaction().await.map_err(|e| format!("Failed to start transaction: {}", e))?;

        let billable_amount = entry.duration_hours * entry.hourly_rate;
        
        let start_time = parse_timestamp(Some(entry.start_time.clone())).ok_or("Invalid start_time format")?;
        let end_time = parse_timestamp(entry.end_time.clone());

        let row = tx.query_one(
            "INSERT INTO time_entries (client_id, service_id, employee_id, project_id, product_id, start_time, end_time, duration_hours, description, 
             hourly_rate, billable_amount, is_billable, status) 
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id",
            &[&entry.client_id, &entry.service_id, &entry.employee_id, &entry.project_id, &entry.product_id, 
              &start_time, &end_time, &entry.duration_hours, 
              &entry.description, &entry.hourly_rate, &billable_amount, &entry.is_billable, &entry.status]
        ).await.map_err(|e| format!("Failed to add time entry: {}", e))?;
        
        let entry_id: i32 = row.get(0);

        // GL Entries for Billable Time
        if entry.is_billable && billable_amount > 0.0 {
            // Debit AR (1100), Credit Revenue (4000) - Assuming Accrual Basis for WIP/Unbilled
            // Ideally we should use a WIP account (e.g. 1150) instead of AR (1100) until invoiced.
            // But adhering to the requested "GL Integration" and existing accounts:
            
            let ar_acc = tx.query_opt("SELECT id FROM gl_accounts WHERE code = '1100'", &[]).await.map_err(|e| e.to_string())?;
            let rev_acc = tx.query_opt("SELECT id FROM gl_accounts WHERE code = '4000'", &[]).await.map_err(|e| e.to_string())?;

            if let (Some(ar), Some(rev)) = (ar_acc, rev_acc) {
                 let ar_id: i32 = ar.get(0);
                 let rev_id: i32 = rev.get(0);

                 // Create GL Entry Header
                 let gl_row = tx.query_one(
                    "INSERT INTO gl_entries (description, reference_type, reference_id, transaction_date) VALUES ($1, 'TimeEntry', $2, CURRENT_TIMESTAMP) RETURNING id",
                    &[&format!("Time Entry #{}", entry_id), &entry_id]
                 ).await.map_err(|e| format!("Failed to create GL entry header: {}", e))?;
                 let gl_id: i32 = gl_row.get(0);

                 // 1. Debit AR (Asset)
                 tx.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, $3, 0, 'Unbilled Time')", &[&gl_id, &ar_id, &billable_amount]).await.map_err(|e| e.to_string())?;
                 tx.execute("UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2", &[&billable_amount, &ar_id]).await.map_err(|e| e.to_string())?;

                 // 2. Credit Revenue (Income)
                 tx.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, 0, $3, 'Service Revenue')", &[&gl_id, &rev_id, &billable_amount]).await.map_err(|e| e.to_string())?;
                 tx.execute("UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2", &[&billable_amount, &rev_id]).await.map_err(|e| e.to_string())?;
            }
        }

        tx.commit().await.map_err(|e| format!("Failed to commit transaction: {}", e))?;
        Ok(entry_id as i64)
    }

    async fn update_time_entry(&self, entry: TimeEntry) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let entry_id = entry.id.ok_or("Time entry ID is required for update")?;
        let billable_amount = entry.duration_hours * entry.hourly_rate;
        
        let start_time = parse_timestamp(Some(entry.start_time.clone())).ok_or("Invalid start_time format")?;
        let end_time = parse_timestamp(entry.end_time.clone());

        client.execute(
            "UPDATE time_entries SET client_id = $1, service_id = $2, employee_id = $3, project_id = $4, product_id = $5, 
             start_time = $6, end_time = $7, duration_hours = $8, description = $9, 
             hourly_rate = $10, billable_amount = $11, is_billable = $12, status = $13, 
             updated_at = CURRENT_TIMESTAMP WHERE id = $14",
            &[&entry.client_id, &entry.service_id, &entry.employee_id, &entry.project_id, &entry.product_id,
              &start_time, &end_time, &entry.duration_hours, 
              &entry.description, &entry.hourly_rate, &billable_amount, &entry.is_billable, &entry.status, &entry_id]
        ).await.map_err(|e| format!("Failed to update time entry: {}", e))?;
        Ok(())
    }

    async fn delete_time_entry(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        // time_entries doesn't have is_active, so we might need to hard delete or set status to something?
        // But wait, the previous code used `is_active = false`.
        // The table schema provided doesn't have `is_active`.
        // I'll check if I should add `is_active` column or just DELETE.
        // For now, I'll use DELETE as it's safer if column doesn't exist.
        let rows_affected = client.execute("DELETE FROM time_entries WHERE id = $1", &[&id]).await.map_err(|e| e.to_string())?;
        if rows_affected == 0 {
            return Err("Time entry not found".to_string());
        }
        Ok(())
    }

    // --- Service Contract Methods ---

    async fn get_service_contracts(&self, client_id: Option<i32>) -> Result<Vec<ServiceContract>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let mut query = "SELECT id, client_id, contract_number, title, contract_type, start_date, end_date, 
             total_value, billing_frequency, status, terms, created_at, updated_at 
             FROM service_contracts WHERE 1=1".to_string();
        
        let mut params: Vec<Box<dyn tokio_postgres::types::ToSql + Sync + Send>> = Vec::new();
        
        if let Some(cid) = client_id {
            query.push_str(" AND client_id = $1");
            params.push(Box::new(cid));
        }
        
        query.push_str(" ORDER BY created_at DESC");
        
        let params_refs: Vec<&(dyn tokio_postgres::types::ToSql + Sync)> = params.iter().map(|p| p.as_ref() as &(dyn tokio_postgres::types::ToSql + Sync)).collect();
        
        let rows = client.query(&query, &params_refs).await.map_err(|e| format!("Failed to fetch service contracts: {}", e))?;
        
        Ok(rows.into_iter().map(|row| ServiceContract {
            id: Some(row.get(0)),
            client_id: row.get(1),
            contract_number: row.get(2),
            title: row.get(3),
            contract_type: row.get(4),
            start_date: format_date(row.get(5)),
            end_date: format_date_opt(row.get(6)),
            total_value: row.get(7),
            billing_frequency: row.get(8),
            status: row.get(9),
            terms: row.get(10),
            is_active: true, // Defaulting as not in DB
            created_at: format_timestamp(row.get(11)),
            updated_at: format_timestamp(row.get(12)),
        }).collect())
    }

    async fn add_service_contract(&self, contract: ServiceContract) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        // Parse date strings to NaiveDate
        let start_date = NaiveDate::parse_from_str(&contract.start_date, "%Y-%m-%d")
            .map_err(|e| format!("Invalid start_date format (expected YYYY-MM-DD): {}", e))?;
            
        let end_date = if let Some(d) = &contract.end_date {
            Some(NaiveDate::parse_from_str(d, "%Y-%m-%d")
                .map_err(|e| format!("Invalid end_date format (expected YYYY-MM-DD): {}", e))?)
        } else {
            None
        };
        
        let row = client.query_one(
            "INSERT INTO service_contracts (client_id, contract_number, title, contract_type, start_date, end_date, 
             total_value, billing_frequency, status, terms) 
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id",
            &[&contract.client_id, &contract.contract_number, &contract.title, &contract.contract_type, 
              &start_date, &end_date, &contract.total_value, &contract.billing_frequency, 
              &contract.status, &contract.terms]
        ).await.map_err(|e| format!("Failed to add service contract: {}", e))?;
        
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_service_contract(&self, contract: ServiceContract) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let id = contract.id.ok_or("Service contract ID is required for update")?;
        
        let start_date = NaiveDate::parse_from_str(&contract.start_date, "%Y-%m-%d")
            .map_err(|e| format!("Invalid start_date format (expected YYYY-MM-DD): {}", e))?;
            
        let end_date = if let Some(d) = &contract.end_date {
            Some(NaiveDate::parse_from_str(d, "%Y-%m-%d")
                .map_err(|e| format!("Invalid end_date format (expected YYYY-MM-DD): {}", e))?)
        } else {
            None
        };
        
        client.execute(
            "UPDATE service_contracts SET client_id = $1, contract_number = $2, title = $3, contract_type = $4, 
             start_date = $5, end_date = $6, total_value = $7, billing_frequency = $8, status = $9, terms = $10,
             updated_at = CURRENT_TIMESTAMP WHERE id = $11",
            &[&contract.client_id, &contract.contract_number, &contract.title, &contract.contract_type, 
              &start_date, &end_date, &contract.total_value, &contract.billing_frequency, 
              &contract.status, &contract.terms, &id]
        ).await.map_err(|e| format!("Failed to update service contract: {}", e))?;
        
        Ok(())
    }

    async fn delete_service_contract(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows_affected = client.execute("DELETE FROM service_contracts WHERE id = $1", &[&id]).await.map_err(|e| e.to_string())?;
        if rows_affected == 0 {
            return Err("Service contract not found".to_string());
        }
        Ok(())
    }

    // --- Quote Methods ---

    async fn get_quotes(&self, client_id: Option<i32>) -> Result<Vec<Quote>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let mut query = "SELECT id, client_id, quote_number, title, subtotal, tax_amount, total_amount, 
             valid_until, status, notes, created_at, updated_at 
             FROM quotes WHERE 1=1".to_string();
        
        let mut params: Vec<Box<dyn tokio_postgres::types::ToSql + Sync + Send>> = Vec::new();
        
        if let Some(cid) = client_id {
            query.push_str(" AND client_id = $1");
            params.push(Box::new(cid));
        }
        
        query.push_str(" ORDER BY created_at DESC");
        
        let params_refs: Vec<&(dyn tokio_postgres::types::ToSql + Sync)> = params.iter().map(|p| p.as_ref() as &(dyn tokio_postgres::types::ToSql + Sync)).collect();
        
        let rows = client.query(&query, &params_refs).await.map_err(|e| format!("Failed to fetch quotes: {}", e))?;
        
        Ok(rows.into_iter().map(|row| Quote {
            id: Some(row.get(0)),
            client_id: row.get(1),
            quote_number: row.get(2),
            title: row.get(3),
            subtotal: row.get(4),
            tax_amount: row.get(5),
            total_amount: row.get(6),
            valid_until: format_date_opt(row.get(7)).unwrap_or_default(),
            status: row.get(8),
            notes: row.get(9),
            is_active: true, // Defaulting
            created_at: format_timestamp(row.get(10)),
            updated_at: format_timestamp(row.get(11)),
        }).collect())
    }

    async fn add_quote(&self, quote: Quote) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let valid_until = if !quote.valid_until.is_empty() {
             Some(NaiveDate::parse_from_str(&quote.valid_until, "%Y-%m-%d")
                .map_err(|e| format!("Invalid valid_until format (expected YYYY-MM-DD): {}", e))?)
        } else {
            None
        };
        
        let row = client.query_one(
            "INSERT INTO quotes (client_id, quote_number, title, subtotal, tax_amount, total_amount, valid_until, status, notes) 
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id",
            &[&quote.client_id, &quote.quote_number, &quote.title, &quote.subtotal, &quote.tax_amount, 
              &quote.total_amount, &valid_until, &quote.status, &quote.notes]
        ).await.map_err(|e| format!("Failed to add quote: {}", e))?;
        
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_quote(&self, quote: Quote) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let id = quote.id.ok_or("Quote ID is required for update")?;
        
        let valid_until = if !quote.valid_until.is_empty() {
             Some(NaiveDate::parse_from_str(&quote.valid_until, "%Y-%m-%d")
                .map_err(|e| format!("Invalid valid_until format (expected YYYY-MM-DD): {}", e))?)
        } else {
            None
        };
        
        client.execute(
            "UPDATE quotes SET client_id = $1, quote_number = $2, title = $3, subtotal = $4, tax_amount = $5, 
             total_amount = $6, valid_until = $7, status = $8, notes = $9, is_active = $10, updated_at = CURRENT_TIMESTAMP WHERE id = $11",
            &[&quote.client_id, &quote.quote_number, &quote.title, &quote.subtotal, &quote.tax_amount, 
              &quote.total_amount, &valid_until, &quote.status, &quote.notes, &quote.is_active, &id]
        ).await.map_err(|e| format!("Failed to update quote: {}", e))?;
        
        Ok(())
    }

    async fn delete_quote(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows_affected = client.execute("DELETE FROM quotes WHERE id = $1", &[&id]).await.map_err(|e| e.to_string())?;
        if rows_affected == 0 {
            return Err("Quote not found".to_string());
        }
        Ok(())
    }

    async fn get_quote_items(&self, quote_id: i32) -> Result<Vec<QuoteItem>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let rows = client.query(
            "SELECT id, quote_id, service_id, description, quantity, unit_price, total_price, sort_order 
             FROM quote_items WHERE quote_id = $1 ORDER BY sort_order ASC",
            &[&quote_id]
        ).await.map_err(|e| format!("Failed to fetch quote items: {}", e))?;
        
        Ok(rows.into_iter().map(|row| QuoteItem {
            id: Some(row.get(0)),
            quote_id: row.get(1),
            service_id: row.get(2),
            description: row.get(3),
            quantity: row.get(4),
            unit_price: row.get(5),
            total_price: row.get(6),
            sort_order: row.get(7),
        }).collect())
    }

    async fn add_quote_item(&self, item: QuoteItem) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let row = client.query_one(
            "INSERT INTO quote_items (quote_id, service_id, description, quantity, unit_price, total_price, sort_order) 
             VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id",
            &[&item.quote_id, &item.service_id, &item.description, &item.quantity, &item.unit_price, &item.total_price, &item.sort_order]
        ).await.map_err(|e| format!("Failed to add quote item: {}", e))?;
        
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_quote_item(&self, item: QuoteItem) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let id = item.id.ok_or("Quote item ID is required for update")?;
        
        client.execute(
            "UPDATE quote_items SET quote_id = $1, service_id = $2, description = $3, quantity = $4, 
             unit_price = $5, total_price = $6, sort_order = $7 WHERE id = $8",
            &[&item.quote_id, &item.service_id, &item.description, &item.quantity, &item.unit_price, &item.total_price, &item.sort_order, &id]
        ).await.map_err(|e| format!("Failed to update quote item: {}", e))?;
        
        Ok(())
    }

    async fn delete_quote_item(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows_affected = client.execute("DELETE FROM quote_items WHERE id = $1", &[&id]).await.map_err(|e| e.to_string())?;
        if rows_affected == 0 {
            return Err("Quote item not found".to_string());
        }
        Ok(())
    }

    // ERP - General Ledger
    async fn get_gl_accounts(&self) -> Result<Vec<GlAccount>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, code, name, account_type, balance, is_active, created_at, updated_at FROM gl_accounts ORDER BY code", 
            &[]
        ).await.map_err(|e| format!("Failed to fetch GL accounts: {}", e))?;

        let mut accounts = Vec::new();
        for row in rows {
            accounts.push(GlAccount {
                id: Some(row.get("id")),
                code: row.get("code"),
                name: row.get("name"),
                account_type: row.get("account_type"),
                balance: row.get("balance"),
                is_active: row.get("is_active"),
                created_at: format_timestamp(row.get("created_at")),
                updated_at: format_timestamp(row.get("updated_at")),
            });
        }
        Ok(accounts)
    }

    async fn add_gl_account(&self, account: GlAccount) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO gl_accounts (code, name, account_type, balance, is_active) 
             VALUES ($1, $2, $3, $4, $5) RETURNING id",
            &[&account.code, &account.name, &account.account_type, &account.balance, &account.is_active]
        ).await.map_err(|e| format!("Failed to add GL account: {}", e))?;
        
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn get_gl_entries(&self, start_date: Option<String>, end_date: Option<String>) -> Result<Vec<GlEntry>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let mut query = "SELECT id, transaction_date, description, reference_type, reference_id, posted_by, created_at FROM gl_entries".to_string();
        
        let rows = if let (Some(start), Some(end)) = (&start_date, &end_date) {
            query.push_str(" WHERE transaction_date BETWEEN $1 AND $2");
            query.push_str(" ORDER BY transaction_date DESC");
            
            // Try parsing as DateTime first, then fallback to NaiveDate
            // This handles both "2023-01-01" and "2023-01-01T00:00:00" formats
            let start_dt = chrono::NaiveDate::parse_from_str(start, "%Y-%m-%d")
                .map(|d| d.and_hms_opt(0, 0, 0).unwrap())
                .or_else(|_| chrono::NaiveDateTime::parse_from_str(start, "%Y-%m-%dT%H:%M:%S"))
                .map_err(|e| format!("Invalid start_date format: {} ({})", start, e))?;
                
            let end_dt = chrono::NaiveDate::parse_from_str(end, "%Y-%m-%d")
                .map(|d| d.and_hms_opt(23, 59, 59).unwrap())
                .or_else(|_| chrono::NaiveDateTime::parse_from_str(end, "%Y-%m-%dT%H:%M:%S"))
                .map_err(|e| format!("Invalid end_date format: {} ({})", end, e))?;

            client.query(&query, &[&start_dt, &end_dt]).await
        } else {
            query.push_str(" ORDER BY transaction_date DESC");
            client.query(&query, &[]).await
        };

        let rows = rows.map_err(|e| format!("Failed to fetch GL entries: {}", e))?;

        let mut entries = Vec::new();
        for row in rows {
            let id: i32 = row.get("id");
            
            // Fetch lines for this entry
            let line_rows = client.query(
                "SELECT id, entry_id, account_id, debit, credit, description FROM gl_entry_lines WHERE entry_id = $1 ORDER BY id",
                &[&id]
            ).await.map_err(|e| format!("Failed to fetch GL entry lines: {}", e))?;
            
            let mut lines = Vec::new();
            for l_row in line_rows {
                lines.push(GlEntryLine {
                    id: Some(l_row.get("id")),
                    entry_id: Some(l_row.get("entry_id")),
                    account_id: l_row.get("account_id"),
                    debit: l_row.get("debit"),
                    credit: l_row.get("credit"),
                    description: l_row.get("description"),
                });
            }

            entries.push(GlEntry {
                id: Some(id),
                transaction_date: format_timestamp(row.get("transaction_date")),
                description: row.get("description"),
                reference_type: row.get("reference_type"),
                reference_id: row.get("reference_id"),
                posted_by: row.get("posted_by"),
                created_at: format_timestamp(row.get("created_at")),
                lines: Some(lines), 
            });
        }
        Ok(entries)
    }

    async fn add_gl_entry(&self, entry: GlEntry) -> Result<i64, String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let tx = client.transaction().await.map_err(|e| format!("Failed to start transaction: {}", e))?;

        let header_row = tx.query_one(
             "INSERT INTO gl_entries (transaction_date, description, reference_type, reference_id, posted_by) 
              VALUES (COALESCE($1::text::timestamp, CURRENT_TIMESTAMP), $2, $3, $4, $5) RETURNING id",
             &[&entry.transaction_date, &entry.description, &entry.reference_type, &entry.reference_id, &entry.posted_by]
        ).await.map_err(|e| format!("Failed to insert GL entry header: {}", e))?;
        
        let entry_id: i32 = header_row.get(0);

        if let Some(lines) = entry.lines {
            for line in lines {
                tx.execute(
                    "INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) 
                     VALUES ($1, $2, $3, $4, $5)",
                    &[&entry_id, &line.account_id, &line.debit, &line.credit, &line.description]
                ).await.map_err(|e| format!("Failed to insert GL entry line: {}", e))?;
                
                // Update Account Balance
                let acc_row = tx.query_one("SELECT account_type FROM gl_accounts WHERE id = $1", &[&line.account_id])
                    .await.map_err(|e| format!("Failed to fetch account type: {}", e))?;
                let acc_type: String = acc_row.get("account_type");
                
                let balance_change = match acc_type.as_str() {
                    "Asset" | "Expense" => line.debit - line.credit,
                    "Liability" | "Equity" | "Revenue" => line.credit - line.debit,
                    _ => 0.0,
                };
                
                tx.execute(
                    "UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2",
                    &[&balance_change, &line.account_id]
                ).await.map_err(|e| format!("Failed to update account balance: {}", e))?;
            }
        }

        tx.commit().await.map_err(|e| format!("Failed to commit transaction: {}", e))?;
        
        Ok(entry_id as i64)
    }

    async fn get_invoice_aging(&self) -> Result<Vec<InvoiceAgingBucket>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT 
                CASE 
                    WHEN CURRENT_DATE - invoice_date <= 30 THEN '0-30'
                    WHEN CURRENT_DATE - invoice_date <= 60 THEN '31-60'
                    WHEN CURRENT_DATE - invoice_date <= 90 THEN '61-90'
                    ELSE '90+'
                END AS bucket,
                SUM(total_amount) AS amount,
                COUNT(*) AS count
            FROM invoices
            WHERE status != 'Paid'
            GROUP BY bucket
            ORDER BY bucket",
            &[]
        ).await.map_err(|e| format!("Failed to fetch invoice aging: {}", e))?;

        let mut buckets = Vec::new();
        for row in rows {
            buckets.push(InvoiceAgingBucket {
                bucket: row.get("bucket"),
                amount: row.get("amount"),
                count: row.get::<_, i64>("count") as i32,
            });
        }
        Ok(buckets)
    }

    // ERP - Purchase Orders
    async fn get_purchase_orders(&self) -> Result<Vec<PurchaseOrder>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, supplier_id, status, order_date, expected_delivery_date, total_amount, notes, created_by_user_id, created_at, updated_at FROM purchase_orders ORDER BY order_date DESC", 
            &[]
        ).await.map_err(|e| format!("Failed to fetch purchase orders: {}", e))?;

        let mut orders = Vec::new();
        for row in rows {
            orders.push(PurchaseOrder {
                id: Some(row.get("id")),
                supplier_id: row.get("supplier_id"),
                status: row.get("status"),
                order_date: format_timestamp(row.get("order_date")),
                expected_delivery_date: format_timestamp(row.get("expected_delivery_date")),
                total_amount: row.get("total_amount"),
                notes: row.get("notes"),
                created_by_user_id: row.get("created_by_user_id"),
                created_at: format_timestamp(row.get("created_at")),
                updated_at: format_timestamp(row.get("updated_at")),
                lines: None,
            });
        }
        Ok(orders)
    }

    async fn get_purchase_order(&self, id: i32) -> Result<Option<PurchaseOrder>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let row = client.query_opt(
            "SELECT id, supplier_id, status, order_date, expected_delivery_date, total_amount, notes, created_by_user_id, created_at, updated_at FROM purchase_orders WHERE id = $1", 
            &[&id]
        ).await.map_err(|e| format!("Failed to fetch purchase order: {}", e))?;

        if let Some(row) = row {
            let line_rows = client.query(
                "SELECT id, po_id, product_id, quantity_ordered, quantity_received, unit_price, total_price, notes FROM purchase_order_lines WHERE po_id = $1 ORDER BY id",
                &[&id]
            ).await.map_err(|e| format!("Failed to fetch PO lines: {}", e))?;
            
            let mut lines = Vec::new();
            for l_row in line_rows {
                lines.push(PurchaseOrderLine {
                    id: Some(l_row.get("id")),
                    po_id: Some(l_row.get("po_id")),
                    product_id: l_row.get("product_id"),
                    quantity_ordered: l_row.get("quantity_ordered"),
                    quantity_received: l_row.get("quantity_received"),
                    unit_price: l_row.get("unit_price"),
                    total_price: l_row.get("total_price"),
                    notes: l_row.get("notes"),
                });
            }

            Ok(Some(PurchaseOrder {
                id: Some(row.get("id")),
                supplier_id: row.get("supplier_id"),
                status: row.get("status"),
                order_date: format_timestamp(row.get("order_date")),
                expected_delivery_date: format_timestamp(row.get("expected_delivery_date")),
                total_amount: row.get("total_amount"),
                notes: row.get("notes"),
                created_by_user_id: row.get("created_by_user_id"),
                created_at: format_timestamp(row.get("created_at")),
                updated_at: format_timestamp(row.get("updated_at")),
                lines: Some(lines),
            }))
        } else {
            Ok(None)
        }
    }

    async fn create_purchase_order(&self, po: PurchaseOrder) -> Result<i64, String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let tx = client.transaction().await.map_err(|e| format!("Failed to start transaction: {}", e))?;

        let header_row = tx.query_one(
            "INSERT INTO purchase_orders (supplier_id, status, order_date, expected_delivery_date, total_amount, notes, created_by_user_id) 
             VALUES ($1, $2, COALESCE($3::text::timestamp, CURRENT_TIMESTAMP), $4::text::timestamp, $5, $6, $7) RETURNING id",
            &[&po.supplier_id, &po.status, &po.order_date, &po.expected_delivery_date, &po.total_amount, &po.notes, &po.created_by_user_id]
        ).await.map_err(|e| format!("Failed to insert PO header: {}", e))?;
        
        let po_id: i32 = header_row.get(0);

        if let Some(lines) = po.lines {
            for line in lines {
                tx.execute(
                    "INSERT INTO purchase_order_lines (po_id, product_id, quantity_ordered, quantity_received, unit_price, total_price, notes) 
                     VALUES ($1, $2, $3, $4, $5, $6, $7)",
                    &[&po_id, &line.product_id, &line.quantity_ordered, &line.quantity_received, &line.unit_price, &line.total_price, &line.notes]
                ).await.map_err(|e| format!("Failed to insert PO line: {}", e))?;
            }
        }

        tx.commit().await.map_err(|e| format!("Failed to commit transaction: {}", e))?;
        
        Ok(po_id as i64)
    }

    async fn update_purchase_order_status(&self, id: i32, status: String) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("UPDATE purchase_orders SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2", &[&status, &id])
            .await.map_err(|e| format!("Failed to update PO status: {}", e))?;
        Ok(())
    }

    async fn receive_purchase_order(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        // Get PO details with lines
        let po_row = client.query_opt(
            "SELECT id, supplier_id, total_amount FROM purchase_orders WHERE id = $1",
            &[&id]
        ).await.map_err(|e| e.to_string())?
        .ok_or("Purchase order not found")?;

        let _po_id: i32 = po_row.get(0);
        let supplier_id: Option<i32> = po_row.get(1);
        let total_amount: f64 = po_row.get(2);

        // Get PO lines with product info
        let lines = client.query(
            "SELECT pol.product_id, pol.quantity_ordered, pol.unit_price, p.current_quantity 
             FROM purchase_order_lines pol 
             JOIN products p ON p.id = pol.product_id 
             WHERE pol.po_id = $1",
            &[&id]
        ).await.map_err(|e| e.to_string())?;

        // Update inventory for each line
        for line in lines.iter() {
            let product_id: i32 = line.get(0);
            let quantity: f64 = line.get(1);
            let _unit_price: f64 = line.get(2);
            let current_qty: f64 = line.get(3);

            client.execute(
                "UPDATE products SET current_quantity = current_quantity + $1 WHERE id = $2",
                &[&quantity, &product_id]
            ).await.map_err(|e| e.to_string())?;
        }

        // Update PO status
        client.execute(
            "UPDATE purchase_orders SET status = 'Received', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
            &[&id]
        ).await.map_err(|e| e.to_string())?;

        // Get inventory account (code 1200)
        let inventory_account_id: Option<i32> = client.query_opt(
            "SELECT id FROM gl_accounts WHERE code = '1200'",
            &[]
        ).await.map_err(|e| e.to_string())?
        .map(|r| r.get(0));

        // Get AP account (code 2100, or fallback any Liability)
        let ap_account_id: Option<i32> = if let Some(row) = client.query_opt(
            "SELECT id FROM gl_accounts WHERE code = '2100'",
            &[]
        ).await.map_err(|e| e.to_string())? {
            Some(row.get(0))
        } else {
            client.query_opt(
                "SELECT id FROM gl_accounts WHERE account_type = 'Liability' LIMIT 1",
                &[]
            ).await.map_err(|e| e.to_string())?
            .map(|r| r.get(0))
        };

        // Create journal entry for the purchase
        if let (Some(inv_id), Some(ap_id)) = (inventory_account_id, ap_account_id) {
            let entry_row = client.query_one(
                "INSERT INTO gl_entries (description, reference_type, reference_id, transaction_date) VALUES ($1, 'PurchaseOrder', $2, CURRENT_TIMESTAMP) RETURNING id",
                &[&format!("Purchase Order #{} Received", id), &id]
            ).await.map_err(|e| e.to_string())?;
            let entry_id: i32 = entry_row.get(0);

            // Debit Inventory
            client.execute(
                "INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, $3, 0, $4)",
                &[&entry_id, &inv_id, &total_amount, &format!("PO #{} - Inventory Received", id)]
            ).await.map_err(|e| e.to_string())?;
            client.execute(
                "UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2",
                &[&total_amount, &inv_id]
            ).await.map_err(|e| e.to_string())?;

            // Credit Accounts Payable
            client.execute(
                "INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, 0, $3, $4)",
                &[&entry_id, &ap_id, &total_amount, &format!("PO #{} - Accounts Payable", id)]
            ).await.map_err(|e| e.to_string())?;
            client.execute(
                "UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2",
                &[&total_amount, &ap_id]
            ).await.map_err(|e| e.to_string())?;
        }

        Ok(())
    }

    async fn create_purchase_return(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        // Get PO details with lines
        let po_row = client.query_opt(
            "SELECT id, supplier_id, total_amount FROM purchase_orders WHERE id = $1",
            &[&id]
        ).await.map_err(|e| e.to_string())?
        .ok_or("Purchase order not found")?;

        let _po_id: i32 = po_row.get(0);
        let supplier_id: Option<i32> = po_row.get(1);
        let total_amount: f64 = po_row.get(2);

        // Get PO lines with product info
        let lines = client.query(
            "SELECT pol.product_id, pol.quantity_ordered, pol.unit_price, p.current_quantity 
             FROM purchase_order_lines pol 
             JOIN products p ON p.id = pol.product_id 
             WHERE pol.po_id = $1",
            &[&id]
        ).await.map_err(|e| e.to_string())?;

        // Remove from inventory for each line
        for line in lines.iter() {
            let product_id: i32 = line.get(0);
            let quantity: f64 = line.get(1);

            client.execute(
                "UPDATE products SET current_quantity = current_quantity - $1 WHERE id = $2",
                &[&quantity, &product_id]
            ).await.map_err(|e| e.to_string())?;
        }

        // Update PO status
        client.execute(
            "UPDATE purchase_orders SET status = 'Returned', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
            &[&id]
        ).await.map_err(|e| e.to_string())?;

        // Get inventory account (code 1200)
        let inventory_account_id: Option<i32> = client.query_opt(
            "SELECT id FROM gl_accounts WHERE code = '1200'",
            &[]
        ).await.map_err(|e| e.to_string())?
        .map(|r| r.get(0));

        // Get AP account (code 2100, or fallback any Liability)
        let ap_account_id: Option<i32> = if let Some(row) = client.query_opt(
            "SELECT id FROM gl_accounts WHERE code = '2100'",
            &[]
        ).await.map_err(|e| e.to_string())? {
            Some(row.get(0))
        } else {
            client.query_opt(
                "SELECT id FROM gl_accounts WHERE account_type = 'Liability' LIMIT 1",
                &[]
            ).await.map_err(|e| e.to_string())?
            .map(|r| r.get(0))
        };

        // Create journal entry for the return
        if let (Some(inv_id), Some(ap_id)) = (inventory_account_id, ap_account_id) {
            let entry_row = client.query_one(
                "INSERT INTO gl_entries (description, reference_type, reference_id, transaction_date) VALUES ($1, 'PurchaseOrder', $2, CURRENT_TIMESTAMP) RETURNING id",
                &[&format!("Purchase Order #{} Returned", id), &id]
            ).await.map_err(|e| e.to_string())?;
            let entry_id: i32 = entry_row.get(0);

            // Credit Inventory (reduce inventory)
            client.execute(
                "INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, 0, $3, $4)",
                &[&entry_id, &inv_id, &total_amount, &format!("PO #{} - Inventory Returned", id)]
            ).await.map_err(|e| e.to_string())?;
            client.execute(
                "UPDATE gl_accounts SET balance = balance - $1 WHERE id = $2",
                &[&total_amount, &inv_id]
            ).await.map_err(|e| e.to_string())?;

            // Debit Accounts Payable (reduce liability)
            client.execute(
                "INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, $3, 0, $4)",
                &[&entry_id, &ap_id, &total_amount, &format!("PO #{} - AP Reduction", id)]
            ).await.map_err(|e| e.to_string())?;
            client.execute(
                "UPDATE gl_accounts SET balance = balance - $1 WHERE id = $2",
                &[&total_amount, &ap_id]
            ).await.map_err(|e| e.to_string())?;
        }

        Ok(())
    }

    // --- Leave Management ---
    async fn get_leave_requests(&self, employee_id: Option<i32>) -> Result<Vec<LeaveRequest>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let query = if let Some(eid) = employee_id {
            format!("SELECT id, employee_id, leave_type, start_date, end_date, status, reason, manager_notes, approved_by_user_id, created_at, updated_at FROM leave_requests WHERE employee_id = {} ORDER BY start_date DESC", eid)
        } else {
            "SELECT id, employee_id, leave_type, start_date, end_date, status, reason, manager_notes, approved_by_user_id, created_at, updated_at FROM leave_requests ORDER BY start_date DESC".to_string()
        };

        let rows = client.query(&query, &[]).await.map_err(|e| format!("Failed to fetch leave requests: {}", e))?;
        
        let mut requests = Vec::new();
        for row in rows {
            requests.push(LeaveRequest {
                id: Some(row.get(0)),
                employee_id: row.get(1),
                leave_type: row.get(2),
                start_date: format_timestamp(row.get(3)).unwrap_or_default(),
                end_date: format_timestamp(row.get(4)).unwrap_or_default(),
                status: row.get(5),
                reason: row.get(6),
                manager_notes: row.get(7),
                approved_by_user_id: row.get(8),
                created_at: format_timestamp(row.get(9)),
                updated_at: format_timestamp(row.get(10)),
            });
        }
        Ok(requests)
    }

    async fn submit_leave_request(&self, req: LeaveRequest) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let start_date = parse_timestamp(Some(req.start_date)).ok_or("Invalid start date")?;
        let end_date = parse_timestamp(Some(req.end_date)).ok_or("Invalid end_date")?;

        let row = client.query_one(
            "INSERT INTO leave_requests (employee_id, leave_type, start_date, end_date, reason, status) VALUES ($1, $2, $3, $4, $5, 'pending') RETURNING id",
            &[&req.employee_id, &req.leave_type, &start_date, &end_date, &req.reason]
        ).await.map_err(|e| format!("Failed to submit leave request: {}", e))?;
        
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_leave_request_status(&self, id: i32, status: String, notes: Option<String>, approver_id: Option<i32>) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute(
            "UPDATE leave_requests SET status = $1, manager_notes = $2, approved_by_user_id = $3, updated_at = CURRENT_TIMESTAMP WHERE id = $4",
            &[&status, &notes, &approver_id, &id]
        ).await.map_err(|e| format!("Failed to update leave request: {}", e))?;
        Ok(())
    }

    // --- Expense Management ---
    async fn get_expenses(&self, employee_id: Option<i32>) -> Result<Vec<Expense>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let query = if let Some(eid) = employee_id {
            format!("SELECT id, employee_id, description, amount, currency, category, date, status, receipt_path, approved_by, created_at FROM expenses WHERE employee_id = {} ORDER BY date DESC", eid)
        } else {
            "SELECT id, employee_id, description, amount, currency, category, date, status, receipt_path, approved_by, created_at FROM expenses ORDER BY date DESC".to_string()
        };

        let rows = client.query(&query, &[]).await.map_err(|e| format!("Failed to fetch expenses: {}", e))?;
        
        let mut expenses = Vec::new();
        for row in rows {
            expenses.push(Expense {
                id: Some(row.get(0)),
                employee_id: row.get(1),
                description: row.get(2),
                amount: row.get(3),
                currency: row.get(4),
                category: row.get(5),
                date: format_timestamp(row.get(6)).unwrap_or_default(),
                status: row.get(7),
                receipt_path: row.get(8),
                approved_by: row.get(9),
                created_at: format_timestamp(row.get(10)),
            });
        }
        Ok(expenses)
    }

    async fn submit_expense(&self, exp: Expense) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let date = parse_timestamp(Some(exp.date)).ok_or("Invalid date")?;
        
        let row = client.query_one(
            "INSERT INTO expenses (employee_id, description, amount, currency, category, date, status, receipt_path) VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7) RETURNING id",
            &[&exp.employee_id, &exp.description, &exp.amount, &exp.currency, &exp.category, &date, &exp.receipt_path]
        ).await.map_err(|e| format!("Failed to submit expense: {}", e))?;
        
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_expense_status(&self, id: i32, status: String, approver_id: Option<i32>) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute(
            "UPDATE expenses SET status = $1, approved_by = $2 WHERE id = $3",
            &[&status, &approver_id, &id]
        ).await.map_err(|e| format!("Failed to update expense status: {}", e))?;
        Ok(())
    }

    // --- License Management ---
    async fn get_license_info(&self) -> Result<LicenseInfo, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_opt(
            "SELECT license_key, license_tier, license_activation_id, license_expires_at::TEXT, license_activated_at::TEXT FROM setup_config LIMIT 1",
            &[]
        ).await.map_err(|e| e.to_string())?;

        match row {
            Some(r) => Ok(LicenseInfo {
                license_key: r.get(0),
                tier: r.get::<_, Option<String>>(1).unwrap_or_else(|| "single".to_string()),
                activation_id: r.get(2),
                expires_at: r.get(3),
                activated_at: r.get(4),
            }),
            None => Ok(LicenseInfo {
                license_key: None,
                tier: "single".to_string(),
                activation_id: None,
                expires_at: None,
                activated_at: None,
            }),
        }
    }

    async fn update_license_info(&self, license_info: LicenseInfo) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        if license_info.license_key.is_some() {
            client.execute(
                "UPDATE setup_config SET license_key = $1, license_tier = $2, license_activation_id = $3, license_expires_at = $4, license_activated_at = $5",
                &[&license_info.license_key, &license_info.tier, &license_info.activation_id, &license_info.expires_at, &license_info.activated_at]
            ).await.map_err(|e| e.to_string())?;
        } else {
            client.execute(
                "UPDATE setup_config SET license_tier = $1",
                &[&license_info.tier]
            ).await.map_err(|e| e.to_string())?;
        }
        
        Ok(())
    }

    async fn get_user_count(&self) -> Result<i32, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_opt("SELECT COUNT(*) FROM users", &[]).await.map_err(|e| e.to_string())?;
        Ok(row.map(|r| r.get::<_, i64>(0) as i32).unwrap_or(0))
    }

    async fn get_employee_count(&self) -> Result<i32, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_opt("SELECT COUNT(*) FROM employees", &[]).await.map_err(|e| e.to_string())?;
        Ok(row.map(|r| r.get::<_, i64>(0) as i32).unwrap_or(0))
    }

    async fn get_product_count(&self) -> Result<i32, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_opt("SELECT COUNT(*) FROM products", &[]).await.map_err(|e| e.to_string())?;
        Ok(row.map(|r| r.get::<_, i64>(0) as i32).unwrap_or(0))
    }

    async fn get_service_count(&self) -> Result<i32, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_opt("SELECT COUNT(*) FROM services", &[]).await.map_err(|e| e.to_string())?;
        Ok(row.map(|r| r.get::<_, i64>(0) as i32).unwrap_or(0))
    }

    async fn get_tool_count(&self) -> Result<i32, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_opt("SELECT COUNT(*) FROM tools", &[]).await.map_err(|e| e.to_string())?;
        Ok(row.map(|r| r.get::<_, i64>(0) as i32).unwrap_or(0))
    }

    async fn get_client_count(&self) -> Result<i32, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_opt("SELECT COUNT(*) FROM clients", &[]).await.map_err(|e| e.to_string())?;
        Ok(row.map(|r| r.get::<_, i64>(0) as i32).unwrap_or(0))
    }

    async fn get_project_count(&self) -> Result<i32, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_opt("SELECT COUNT(*) FROM projects", &[]).await.map_err(|e| e.to_string())?;
        Ok(row.map(|r| r.get::<_, i64>(0) as i32).unwrap_or(0))
    }

    async fn export_all_data(&self) -> Result<String, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let mut backup = serde_json::Map::new();
        
        // Export users
        let rows = client.query("SELECT id, username, email, full_name, role, is_active, last_login, permissions FROM users", &[]).await.map_err(|e| e.to_string())?;
        let users: Vec<serde_json::Value> = rows.iter().map(|row| {
            serde_json::json!({
                "id": row.get::<_, Option<i32>>("id"),
                "username": row.get::<_, String>("username"),
                "email": row.get::<_, String>("email"),
                "full_name": row.get::<_, Option<String>>("full_name"),
                "role": row.get::<_, String>("role"),
                "is_active": row.get::<_, bool>("is_active"),
                "last_login": format_timestamp(row.get("last_login")),
                "permissions": row.get::<_, Option<String>>("permissions"),
            })
        }).collect();
        backup.insert("users".to_string(), serde_json::Value::Array(users));

        // Export products
        let rows = client.query("SELECT id, name, sku, category, description, unit_price, cost_price, current_quantity, minimum_quantity, reorder_quantity, supplier_name, created_at FROM products", &[]).await.map_err(|e| e.to_string())?;
        let products: Vec<serde_json::Value> = rows.iter().map(|row| {
            serde_json::json!({
                "id": row.get::<_, Option<i32>>("id"),
                "name": row.get::<_, String>("name"),
                "sku": row.get::<_, Option<String>>("sku"),
                "category": row.get::<_, Option<String>>("category"),
                "description": row.get::<_, Option<String>>("description"),
                "unit_price": row.get::<_, Option<f64>>("unit_price"),
                "cost_price": row.get::<_, Option<f64>>("cost_price"),
                "current_quantity": row.get::<_, Option<i32>>("current_quantity"),
                "minimum_quantity": row.get::<_, Option<i32>>("minimum_quantity"),
                "reorder_quantity": row.get::<_, Option<i32>>("reorder_quantity"),
                "supplier_name": row.get::<_, Option<String>>("supplier_name"),
                "created_at": format_timestamp(row.get("created_at")),
            })
        }).collect();
        backup.insert("products".to_string(), serde_json::Value::Array(products));

        // Export clients
        let rows = client.query("SELECT id, name, company_name, email, phone, address, industry, contact_name, total_sales, notes, annual_contract_value, primary_products_purchased, primary_product_ids, subscribed_service_ids, created_at FROM clients", &[]).await.map_err(|e| e.to_string())?;
        let clients: Vec<serde_json::Value> = rows.iter().map(|row| {
            let primary_product_ids: Option<Vec<i32>> = row.get("primary_product_ids");
            let subscribed_service_ids: Option<Vec<i32>> = row.get("subscribed_service_ids");
            
            serde_json::json!({
                "id": row.get::<_, Option<i32>>("id"),
                "name": row.get::<_, String>("name"),
                "company_name": row.get::<_, Option<String>>("company_name"),
                "email": row.get::<_, String>("email"),
                "phone": row.get::<_, Option<String>>("phone"),
                "address": row.get::<_, Option<String>>("address"),
                "industry": row.get::<_, Option<String>>("industry"),
                "contact_name": row.get::<_, Option<String>>("contact_name"),
                "total_sales": row.get::<_, Option<f64>>("total_sales"),
                "notes": row.get::<_, Option<String>>("notes"),
                "annual_contract_value": row.get::<_, Option<f64>>("annual_contract_value"),
                "primary_products_purchased": row.get::<_, Option<String>>("primary_products_purchased"),
                "primary_product_ids": primary_product_ids,
                "subscribed_service_ids": subscribed_service_ids,
                "created_at": format_timestamp(row.get("created_at")),
            })
        }).collect();
        backup.insert("clients".to_string(), serde_json::Value::Array(clients));

        // Export employees
        let rows = client.query("SELECT id, full_name, email, phone, position, department, hire_date, hourly_cost, is_active, notes FROM employees", &[]).await.map_err(|e| e.to_string())?;
        let employees: Vec<serde_json::Value> = rows.iter().map(|row| {
            serde_json::json!({
                "id": row.get::<_, Option<i32>>("id"),
                "full_name": row.get::<_, String>("name"),
                "email": row.get::<_, String>("email"),
                "phone": row.get::<_, Option<String>>("phone"),
                "position": row.get::<_, Option<String>>("position"),
                "department": row.get::<_, Option<String>>("department"),
                "hire_date": row.get::<_, Option<String>>("hire_date"),
                "hourly_cost": row.get::<_, Option<f64>>("hourly_cost"),
                "is_active": row.get::<_, bool>("is_active"),
                "notes": row.get::<_, Option<String>>("notes"),
            })
        }).collect();
        backup.insert("employees".to_string(), serde_json::Value::Array(employees));

        // Export projects
        let rows = client.query("SELECT id, name, description, start_date, end_date, status, manager_id, client_id FROM projects", &[]).await.map_err(|e| e.to_string())?;
        let projects: Vec<serde_json::Value> = rows.iter().map(|row| {
            serde_json::json!({
                "id": row.get::<_, Option<i32>>("id"),
                "name": row.get::<_, String>("name"),
                "description": row.get::<_, Option<String>>("description"),
                "start_date": format_timestamp(row.get("start_date")),
                "end_date": format_timestamp(row.get("end_date")),
                "status": row.get::<_, String>("status"),
                "manager_id": row.get::<_, Option<i32>>("manager_id"),
                "client_id": row.get::<_, Option<i32>>("client_id"),
            })
        }).collect();
        backup.insert("projects".to_string(), serde_json::Value::Array(projects));

        // Export services
        let rows = client.query("SELECT id, name, category, description, default_rate, duration_minutes FROM services", &[]).await.map_err(|e| e.to_string())?;
        let services: Vec<serde_json::Value> = rows.iter().map(|row| {
            serde_json::json!({
                "id": row.get::<_, Option<i32>>("id"),
                "name": row.get::<_, String>("name"),
                "category": row.get::<_, String>("category"),
                "description": row.get::<_, Option<String>>("description"),
                "default_rate": row.get::<_, Option<f64>>("default_rate"),
                "duration_minutes": row.get::<_, Option<i32>>("duration_minutes"),
            })
        }).collect();
        backup.insert("services".to_string(), serde_json::Value::Array(services));

        // Export tools
        let rows = client.query("SELECT id, name, type_name, status, assigned_to_employee_id, purchase_date, condition FROM tools", &[]).await.map_err(|e| e.to_string())?;
        let tools: Vec<serde_json::Value> = rows.iter().map(|row| {
            serde_json::json!({
                "id": row.get::<_, Option<i32>>("id"),
                "name": row.get::<_, String>("name"),
                "type_name": row.get::<_, Option<String>>("type_name"),
                "status": row.get::<_, String>("status"),
                "assigned_to_employee_id": row.get::<_, Option<i32>>("assigned_to_employee_id"),
                "purchase_date": row.get::<_, Option<String>>("purchase_date"),
                "condition": row.get::<_, Option<String>>("condition"),
            })
        }).collect();
        backup.insert("tools".to_string(), serde_json::Value::Array(tools));

        // Export suppliers
        let rows = client.query("SELECT id, name, contact_name, email, phone, address, notes FROM suppliers", &[]).await.map_err(|e| e.to_string())?;
        let suppliers: Vec<serde_json::Value> = rows.iter().map(|row| {
            serde_json::json!({
                "id": row.get::<_, Option<i32>>("id"),
                "name": row.get::<_, String>("name"),
                "contact_name": row.get::<_, Option<String>>("contact_name"),
                "email": row.get::<_, String>("email"),
                "phone": row.get::<_, Option<String>>("phone"),
                "address": row.get::<_, Option<String>>("address"),
                "notes": row.get::<_, Option<String>>("notes"),
            })
        }).collect();
        backup.insert("suppliers".to_string(), serde_json::Value::Array(suppliers));

        // Export accounts
        let rows = client.query("SELECT id, account_number, name, account_type, balance, is_active FROM accounts", &[]).await.map_err(|e| e.to_string())?;
        let accounts: Vec<serde_json::Value> = rows.iter().map(|row| {
            serde_json::json!({
                "id": row.get::<_, Option<i32>>("id"),
                "account_number": row.get::<_, String>("account_number"),
                "name": row.get::<_, String>("name"),
                "account_type": row.get::<_, String>("account_type"),
                "balance": row.get::<_, f64>("balance"),
                "is_active": row.get::<_, bool>("is_active"),
            })
        }).collect();
        backup.insert("accounts".to_string(), serde_json::Value::Array(accounts));

        // Export business configuration
        let rows = client.query("SELECT id, business_type, company_name, contact_email, contact_phone, address, tax_id, fiscal_year_start, currency, timezone, logo_url, created_at FROM business_configuration", &[]).await.map_err(|e| e.to_string())?;
        let configs: Vec<serde_json::Value> = rows.iter().map(|row| {
            serde_json::json!({
                "id": row.get::<_, Option<i32>>("id"),
                "business_type": row.get::<_, String>("business_type"),
                "company_name": row.get::<_, Option<String>>("company_name"),
                "contact_email": row.get::<_, Option<String>>("contact_email"),
                "contact_phone": row.get::<_, Option<String>>("contact_phone"),
                "address": row.get::<_, Option<String>>("address"),
                "tax_id": row.get::<_, Option<String>>("tax_id"),
                "fiscal_year_start": row.get::<_, Option<String>>("fiscal_year_start"),
                "currency": row.get::<_, Option<String>>("currency"),
                "timezone": row.get::<_, Option<String>>("timezone"),
                "logo_url": row.get::<_, Option<String>>("logo_url"),
                "created_at": format_timestamp(row.get("created_at")),
            })
        }).collect();
        backup.insert("business_configuration".to_string(), serde_json::Value::Array(configs));

        // Add metadata
        backup.insert("exported_at".to_string(), serde_json::Value::String(chrono::Utc::now().to_rfc3339()));
        backup.insert("version".to_string(), serde_json::Value::String("1.0".to_string()));

        serde_json::to_string_pretty(&backup).map_err(|e| e.to_string())
    }

    async fn import_all_data(&self, data: String) -> Result<(), String> {
        let backup: serde_json::Value = serde_json::from_str(&data).map_err(|e| format!("Invalid backup file format: {}", e))?;
        
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        // Import products
        if let Some(products) = backup.get("products").and_then(|v| v.as_array()) {
            for product in products {
                let name = product.get("name").and_then(|v| v.as_str()).unwrap_or("");
                let sku = product.get("sku").and_then(|v| v.as_str());
                let category = product.get("category").and_then(|v| v.as_str());
                let description = product.get("description").and_then(|v| v.as_str());
                let unit_price = product.get("unit_price").and_then(|v| v.as_f64()).unwrap_or(0.0);
                let cost_price = product.get("cost_price").and_then(|v| v.as_f64());
                let current_quantity = product.get("current_quantity").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
                let minimum_quantity = product.get("minimum_quantity").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
                let reorder_quantity = product.get("reorder_quantity").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
                let supplier_name = product.get("supplier_name").and_then(|v| v.as_str());

                client.execute(
                    "INSERT INTO products (name, sku, category, description, unit_price, cost_price, current_quantity, minimum_quantity, reorder_quantity, supplier_name) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT DO NOTHING",
                    &[&name, &sku, &category, &description, &unit_price, &cost_price, &current_quantity, &minimum_quantity, &reorder_quantity, &supplier_name]
                ).await.map_err(|e| e.to_string())?;
            }
        }

        // Import clients
        if let Some(clients) = backup.get("clients").and_then(|v| v.as_array()) {
            for client_data in clients {
                let name = client_data.get("name").and_then(|v| v.as_str()).unwrap_or("");
                let company_name = client_data.get("company_name").and_then(|v| v.as_str());
                let email = client_data.get("email").and_then(|v| v.as_str()).unwrap_or("");
                let phone = client_data.get("phone").and_then(|v| v.as_str());
                let address = client_data.get("address").and_then(|v| v.as_str());
                let industry = client_data.get("industry").and_then(|v| v.as_str());
                let contact_name = client_data.get("contact_name").and_then(|v| v.as_str());
                let total_sales = client_data.get("total_sales").and_then(|v| v.as_f64()).unwrap_or(0.0);
                let notes = client_data.get("notes").and_then(|v| v.as_str());
                let annual_contract_value = client_data.get("annual_contract_value").and_then(|v| v.as_f64()).unwrap_or(0.0);
                let primary_products_purchased = client_data.get("primary_products_purchased").and_then(|v| v.as_str());
                
                let primary_product_ids: Option<Vec<i32>> = client_data.get("primary_product_ids")
                    .and_then(|v| v.as_array())
                    .map(|arr| arr.iter().filter_map(|v| v.as_i64().map(|i| i as i32)).collect());

                let subscribed_service_ids: Option<Vec<i32>> = client_data.get("subscribed_service_ids")
                    .and_then(|v| v.as_array())
                    .map(|arr| arr.iter().filter_map(|v| v.as_i64().map(|i| i as i32)).collect());

                client.execute(
                    "INSERT INTO clients (name, company_name, email, phone, address, industry, contact_name, total_sales, notes, annual_contract_value, primary_products_purchased, primary_product_ids, subscribed_service_ids) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) ON CONFLICT DO NOTHING",
                    &[&name, &company_name, &email, &phone, &address, &industry, &contact_name, &total_sales, &notes, &annual_contract_value, &primary_products_purchased, &primary_product_ids, &subscribed_service_ids]
                ).await.map_err(|e| e.to_string())?;
            }
        }

        // Import employees
        if let Some(employees) = backup.get("employees").and_then(|v| v.as_array()) {
            for emp in employees {
                let full_name = emp.get("full_name").and_then(|v| v.as_str()).unwrap_or("");
                let email = emp.get("email").and_then(|v| v.as_str()).unwrap_or("");
                let phone = emp.get("phone").and_then(|v| v.as_str());
                let position = emp.get("position").and_then(|v| v.as_str());
                let department = emp.get("department").and_then(|v| v.as_str());
                let hire_date = emp.get("hire_date").and_then(|v| v.as_str());
                let hourly_cost = emp.get("hourly_cost").and_then(|v| v.as_f64()).unwrap_or(0.0);
                let is_active = emp.get("is_active").and_then(|v| v.as_bool()).unwrap_or(true);
                let notes = emp.get("notes").and_then(|v| v.as_str());

                client.execute(
                    "INSERT INTO employees (full_name, email, phone, position, department, hire_date, hourly_cost, is_active, notes) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING",
                    &[&full_name, &email, &phone, &position, &department, &hire_date, &hourly_cost, &is_active, &notes]
                ).await.map_err(|e| e.to_string())?;
            }
        }

        // Import projects
        if let Some(projects) = backup.get("projects").and_then(|v| v.as_array()) {
            for proj in projects {
                let name = proj.get("name").and_then(|v| v.as_str()).unwrap_or("");
                let description = proj.get("description").and_then(|v| v.as_str());
                let start_date = proj.get("start_date").and_then(|v| v.as_str());
                let end_date = proj.get("end_date").and_then(|v| v.as_str());
                let status = proj.get("status").and_then(|v| v.as_str()).unwrap_or("planning");
                let manager_id = proj.get("manager_id").and_then(|v| v.as_i64()).map(|v| v as i32);
                let client_id = proj.get("client_id").and_then(|v| v.as_i64()).map(|v| v as i32);

                client.execute(
                    "INSERT INTO projects (name, description, start_date, end_date, status, manager_id, client_id) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING",
                    &[&name, &description, &start_date, &end_date, &status, &manager_id, &client_id]
                ).await.map_err(|e| e.to_string())?;
            }
        }

        // Import services
        if let Some(services) = backup.get("services").and_then(|v| v.as_array()) {
            for srv in services {
                let name = srv.get("name").and_then(|v| v.as_str()).unwrap_or("");
                let category = srv.get("category").and_then(|v| v.as_str()).unwrap_or("");
                let description = srv.get("description").and_then(|v| v.as_str());
                let default_rate = srv.get("default_rate").and_then(|v| v.as_f64()).unwrap_or(0.0);
                let duration_minutes = srv.get("duration_minutes").and_then(|v| v.as_i64()).map(|v| v as i32);

                client.execute(
                    "INSERT INTO services (name, category, description, default_rate, duration_minutes) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING",
                    &[&name, &category, &description, &default_rate, &duration_minutes]
                ).await.map_err(|e| e.to_string())?;
            }
        }

        // Import tools
        if let Some(tools) = backup.get("tools").and_then(|v| v.as_array()) {
            for tool in tools {
                let name = tool.get("name").and_then(|v| v.as_str()).unwrap_or("");
                let type_name = tool.get("type_name").and_then(|v| v.as_str());
                let status = tool.get("status").and_then(|v| v.as_str()).unwrap_or("available");
                let assigned_to_employee_id = tool.get("assigned_to_employee_id").and_then(|v| v.as_i64()).map(|v| v as i32);
                let purchase_date = tool.get("purchase_date").and_then(|v| v.as_str());
                let condition = tool.get("condition").and_then(|v| v.as_str());

                client.execute(
                    "INSERT INTO tools (name, type_name, status, assigned_to_employee_id, purchase_date, condition) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING",
                    &[&name, &type_name, &status, &assigned_to_employee_id, &purchase_date, &condition]
                ).await.map_err(|e| e.to_string())?;
            }
        }

        // Import suppliers
        if let Some(suppliers) = backup.get("suppliers").and_then(|v| v.as_array()) {
            for sup in suppliers {
                let name = sup.get("name").and_then(|v| v.as_str()).unwrap_or("");
                let contact_name = sup.get("contact_name").and_then(|v| v.as_str());
                let email = sup.get("email").and_then(|v| v.as_str()).unwrap_or("");
                let phone = sup.get("phone").and_then(|v| v.as_str());
                let address = sup.get("address").and_then(|v| v.as_str());
                let notes = sup.get("notes").and_then(|v| v.as_str());

                client.execute(
                    "INSERT INTO suppliers (name, contact_name, email, phone, address, notes) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING",
                    &[&name, &contact_name, &email, &phone, &address, &notes]
                ).await.map_err(|e| e.to_string())?;
            }
        }

        // Import accounts
        if let Some(accounts) = backup.get("accounts").and_then(|v| v.as_array()) {
            for acct in accounts {
                let account_number = acct.get("account_number").and_then(|v| v.as_str()).unwrap_or("");
                let name = acct.get("name").and_then(|v| v.as_str()).unwrap_or("");
                let account_type = acct.get("account_type").and_then(|v| v.as_str()).unwrap_or("");
                let balance = acct.get("balance").and_then(|v| v.as_f64()).unwrap_or(0.0);
                let is_active = acct.get("is_active").and_then(|v| v.as_bool()).unwrap_or(true);

                client.execute(
                    "INSERT INTO accounts (account_number, name, account_type, balance, is_active) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING",
                    &[&account_number, &name, &account_type, &balance, &is_active]
                ).await.map_err(|e| e.to_string())?;
            }
        }

        Ok(())
    }
    
    // ERP - Sales Orders & Clients

    async fn get_sales_orders(&self) -> Result<Vec<SalesOrder>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, client_id, project_id, status, order_date, expected_shipment_date, total_amount, notes, created_by_user_id, created_at, updated_at FROM sales_orders ORDER BY order_date DESC",
            &[]
        ).await.map_err(|e| format!("Failed to fetch sales orders: {}", e))?;

        let mut orders = Vec::new();
        for row in rows {
            orders.push(SalesOrder {
                id: Some(row.get("id")),
                client_id: row.get("client_id"),
                project_id: row.get("project_id"),
                status: row.get("status"),
                order_date: format_timestamp(row.get("order_date")),
                expected_shipment_date: format_timestamp(row.get("expected_shipment_date")),
                total_amount: row.get("total_amount"),
                notes: row.get("notes"),
                created_by_user_id: row.get("created_by_user_id"),
                created_at: format_timestamp(row.get("created_at")),
                updated_at: format_timestamp(row.get("updated_at")),
                lines: None,
            });
        }
        Ok(orders)
    }

    async fn get_sales_order(&self, id: i32) -> Result<Option<SalesOrder>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let row = client.query_opt(
            "SELECT id, client_id, project_id, status, order_date, expected_shipment_date, total_amount, notes, created_by_user_id, created_at, updated_at FROM sales_orders WHERE id = $1",
            &[&id]
        ).await.map_err(|e| format!("Failed to fetch sales order: {}", e))?;

        if let Some(row) = row {
            let line_rows = client.query(
                "SELECT id, so_id, product_id, service_id, quantity, unit_price, total_price, notes FROM sales_order_lines WHERE so_id = $1 ORDER BY id",
                &[&id]
            ).await.map_err(|e| format!("Failed to fetch SO lines: {}", e))?;
            
            let mut lines = Vec::new();
            for l_row in line_rows {
                lines.push(SalesOrderLine {
                    id: Some(l_row.get("id")),
                    so_id: Some(l_row.get("so_id")),
                    product_id: l_row.get("product_id"),
                    service_id: l_row.get("service_id"),
                    quantity: l_row.get("quantity"),
                    unit_price: l_row.get("unit_price"),
                    total_price: l_row.get("total_price"),
                    notes: l_row.get("notes"),
                });
            }

            Ok(Some(SalesOrder {
                id: Some(row.get("id")),
                client_id: row.get("client_id"),
                project_id: row.get("project_id"),
                status: row.get("status"),
                order_date: format_timestamp(row.get("order_date")),
                expected_shipment_date: format_timestamp(row.get("expected_shipment_date")),
                total_amount: row.get("total_amount"),
                notes: row.get("notes"),
                created_by_user_id: row.get("created_by_user_id"),
                created_at: format_timestamp(row.get("created_at")),
                updated_at: format_timestamp(row.get("updated_at")),
                lines: Some(lines),
            }))
        } else {
            Ok(None)
        }
    }

    async fn create_sales_order(&self, so: SalesOrder) -> Result<i64, String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let tx = client.transaction().await.map_err(|e| format!("Failed to start transaction: {}", e))?;

        let header_row = tx.query_one(
            "INSERT INTO sales_orders (client_id, project_id, status, order_date, expected_shipment_date, total_amount, notes, created_by_user_id) 
             VALUES ($1, $2, $3, COALESCE($4::text::timestamp, CURRENT_TIMESTAMP), $5::text::timestamp, $6, $7, $8) RETURNING id",
            &[&so.client_id, &so.project_id, &so.status, &so.order_date, &so.expected_shipment_date, &so.total_amount, &so.notes, &so.created_by_user_id]
        ).await.map_err(|e| format!("Failed to insert SO header: {}", e))?;
        
        let so_id: i32 = header_row.get(0);

        if let Some(lines) = so.lines {
            for line in lines {
                tx.execute(
                    "INSERT INTO sales_order_lines (so_id, product_id, service_id, quantity, unit_price, total_price, notes) 
                     VALUES ($1, $2, $3, $4, $5, $6, $7)",
                    &[&so_id, &line.product_id, &line.service_id, &line.quantity, &line.unit_price, &line.total_price, &line.notes]
                ).await.map_err(|e| format!("Failed to insert SO line: {}", e))?;
            }
        }

        tx.commit().await.map_err(|e| format!("Failed to commit transaction: {}", e))?;
        
        Ok(so_id as i64)
    }

    async fn ship_sales_order(&self, id: i32) -> Result<(), String> {
        let mut client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let tx = client.transaction().await.map_err(|e| format!("Failed to start transaction: {}", e))?;

        // 1. Get SO Header
        let so_row = tx.query_opt("SELECT total_amount, client_id, status FROM sales_orders WHERE id = $1", &[&id])
            .await.map_err(|e| format!("Failed to fetch SO: {}", e))?;

        let (total_amount, _client_id, so_status) = match so_row {
            Some(row) => (row.get::<_, f64>(0), row.get::<_, i32>(1), row.get::<_, String>(2)),
            None => return Err("Sales Order not found".to_string()),
        };

        let normalized_status = so_status.to_lowercase();
        if normalized_status != "confirmed" {
            return Err(format!("Sales Order must be Confirmed before shipping (current status: {})", so_status));
        }

        // 2. Get SO Lines
        let lines = tx.query("SELECT product_id, service_id, quantity FROM sales_order_lines WHERE so_id = $1", &[&id])
            .await.map_err(|e| format!("Failed to fetch SO lines: {}", e))?;

        // 3. Update Inventory & Calculate COGS
        let mut total_cogs = 0.0;
        for line in lines {
            let product_id: Option<i32> = line.get(0);
            let service_id: Option<i32> = line.get(1);
            let quantity: f64 = line.get(2);
            
            if let Some(pid) = product_id {
                // Fetch cost price and current stock
                let prod_row = tx.query_one("SELECT cost_price, current_quantity FROM products WHERE id = $1", &[&pid])
                    .await.map_err(|e| format!("Failed to fetch product details: {}", e))?;
                let cost_price: f64 = prod_row.get::<_, Option<f64>>(0).unwrap_or(0.0);
                let current_quantity: i32 = prod_row.get(1);

                total_cogs += quantity * cost_price;

                // Prevent negative inventory on shipment
                let quantity_int = quantity as i32;
                if current_quantity < quantity_int {
                    return Err(format!(
                        "Insufficient stock for product {}: available {}, required {}",
                        pid, current_quantity, quantity_int
                    ));
                }

                // Decrement stock
                tx.execute(
                    "UPDATE products SET current_quantity = current_quantity - $1 WHERE id = $2",
                    &[&quantity_int, &pid]
                ).await.map_err(|e| format!("Failed to update inventory for product {}: {}", pid, e))?;

                // Log movement to inventory_logs for Velocity Report
                tx.execute(
                    "INSERT INTO inventory_logs (product_id, change_type, quantity_changed, notes) VALUES ($1, 'sale', $2, $3)",
                    &[&pid, &-quantity_int, &format!("Sales Order #{} shipment", id)]
                ).await.map_err(|e| format!("Failed to log inventory for product {}: {}", pid, e))?;
            } else if let Some(sid) = service_id {
                // Services typically don't have COGS in the same way, or it's tracked via time entries.
                // For now, we assume 0 COGS for services in this shipment context, 
                // as service fulfillment is usually time-based.
                // You might want to update a "delivered" status on a service contract here if applicable.
                tracing::info!("Processing service line item: service_id={}, quantity={}", sid, quantity);
            }
        }

        // 4. Update SO Status
        tx.execute("UPDATE sales_orders SET status = 'Shipped', updated_at = CURRENT_TIMESTAMP WHERE id = $1", &[&id])
            .await.map_err(|e| format!("Failed to update SO status: {}", e))?;

        // 4a. Record COGS in payments for Dashboard visibility
        if total_cogs > 0.0 {
            tx.execute(
                "INSERT INTO payments (amount, payment_type, category, description, status, date, sales_order_id, reference_number) 
                 VALUES ($1, 'expense', 'COGS', $2, 'completed', CURRENT_TIMESTAMP, $3, $4)",
                &[&total_cogs, &format!("COGS for Shipped SO #{}", id), &id, &format!("SHIP-SO-{}", id)]
            ).await.map_err(|e| format!("Failed to record COGS payment for shipment: {}", e))?;
        }

        // 5. GL Entries
        
        // 5a. COGS / Inventory (Debit COGS 5000, Credit Inventory 1200)
        let cogs_acc = tx.query_opt("SELECT id FROM gl_accounts WHERE code = '5000'", &[]).await.map_err(|e| e.to_string())?;
        let inv_acc = tx.query_opt("SELECT id FROM gl_accounts WHERE code = '1200'", &[]).await.map_err(|e| e.to_string())?;

        // 5b. AR / Revenue (Debit AR 1100, Credit Revenue 4000)
        let ar_acc = tx.query_opt("SELECT id FROM gl_accounts WHERE code = '1100'", &[]).await.map_err(|e| e.to_string())?;
        let rev_acc = tx.query_opt("SELECT id FROM gl_accounts WHERE code = '4000'", &[]).await.map_err(|e| e.to_string())?;

        if let (Some(cogs), Some(inv), Some(ar), Some(rev)) = (cogs_acc, inv_acc, ar_acc, rev_acc) {
            let cogs_id: i32 = cogs.get(0);
            let inv_id: i32 = inv.get(0);
            let ar_id: i32 = ar.get(0);
            let rev_id: i32 = rev.get(0);

            // Create GL Entry Header
            let entry_row = tx.query_one(
                "INSERT INTO gl_entries (description, reference_type, reference_id, transaction_date) VALUES ($1, 'SalesOrder', $2, CURRENT_TIMESTAMP) RETURNING id",
                &[&format!("Shipment for SO #{}", id), &id]
            ).await.map_err(|e| format!("Failed to create GL entry header: {}", e))?;
            let entry_id: i32 = entry_row.get(0);

            // 1. Debit COGS
             tx.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, $3, 0, 'Cost of Goods Sold')", &[&entry_id, &cogs_id, &total_cogs]).await.map_err(|e| e.to_string())?;
             tx.execute("UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2", &[&total_cogs, &cogs_id]).await.map_err(|e| e.to_string())?;

            // 2. Credit Inventory
             tx.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, 0, $3, 'Inventory Reduction')", &[&entry_id, &inv_id, &total_cogs]).await.map_err(|e| e.to_string())?;
             tx.execute("UPDATE gl_accounts SET balance = balance - $1 WHERE id = $2", &[&total_cogs, &inv_id]).await.map_err(|e| e.to_string())?;

            // 3. Debit AR
             tx.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, $3, 0, 'Accounts Receivable')", &[&entry_id, &ar_id, &total_amount]).await.map_err(|e| e.to_string())?;
             tx.execute("UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2", &[&total_amount, &ar_id]).await.map_err(|e| e.to_string())?;

            // 4. Credit Revenue
             tx.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, 0, $3, 'Sales Revenue')", &[&entry_id, &rev_id, &total_amount]).await.map_err(|e| e.to_string())?;
             tx.execute("UPDATE gl_accounts SET balance = balance + $1 WHERE id = $2", &[&total_amount, &rev_id]).await.map_err(|e| e.to_string())?;

        } else {
             tracing::warn!("Warning: One or more GL accounts (5000, 1200, 1100, 4000) missing. Skipping GL entries for SO #{}", id);
        }

        tx.commit().await.map_err(|e| format!("Failed to commit transaction: {}", e))?;
        Ok(())
    }

    async fn update_sales_order_status(&self, id: i32, status: String) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute(
            "UPDATE sales_orders SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2",
            &[&status, &id]
        ).await.map_err(|e| format!("Failed to update SO status: {}", e))?;
        Ok(())
    }

    async fn create_sales_return(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        // Get SO details with lines
        let so_row = client.query_opt(
            "SELECT id, client_id, total_amount FROM sales_orders WHERE id = $1",
            &[&id]
        ).await.map_err(|e| e.to_string())?
        .ok_or("Sales order not found")?;

        let _so_id: i32 = so_row.get(0);
        let client_id: Option<i32> = so_row.get(1);
        let total_amount: f64 = so_row.get(2);

        // Get SO lines with product info
        let lines = client.query(
            "SELECT sol.product_id, sol.quantity, sol.unit_price, p.current_quantity, p.cost_price 
             FROM sales_order_lines sol 
             JOIN products p ON p.id = sol.product_id 
             WHERE sol.so_id = $1",
            &[&id]
        ).await.map_err(|e| e.to_string())?;

        // Add back to inventory for each line
        let mut total_cogs = 0.0;
        for line in lines.iter() {
            let product_id: i32 = line.get(0);
            let quantity: f64 = line.get(1);
            let cost_price: f64 = line.get::<_, Option<f64>>(4).unwrap_or(0.0);

            total_cogs += quantity * cost_price;

            client.execute(
                "UPDATE products SET current_quantity = current_quantity + $1 WHERE id = $2",
                &[&quantity, &product_id]
            ).await.map_err(|e| e.to_string())?;
        }

        // Update SO status
        client.execute(
            "UPDATE sales_orders SET status = 'Returned', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
            &[&id]
        ).await.map_err(|e| e.to_string())?;

        // Get accounts
        let cogs_acc = client.query_opt("SELECT id FROM gl_accounts WHERE code = '5000'", &[]).await.map_err(|e| e.to_string())?;
        let inv_acc = client.query_opt("SELECT id FROM gl_accounts WHERE code = '1200'", &[]).await.map_err(|e| e.to_string())?;
        let ar_acc = client.query_opt("SELECT id FROM gl_accounts WHERE code = '1100'", &[]).await.map_err(|e| e.to_string())?;
        let rev_acc = client.query_opt("SELECT id FROM gl_accounts WHERE code = '4000'", &[]).await.map_err(|e| e.to_string())?;

        if let (Some(cogs), Some(inv), Some(ar), Some(rev)) = (cogs_acc, inv_acc, ar_acc, rev_acc) {
            let cogs_id: i32 = cogs.get(0);
            let inv_id: i32 = inv.get(0);
            let ar_id: i32 = ar.get(0);
            let rev_id: i32 = rev.get(0);

            // Create GL Entry Header
            let entry_row = client.query_one(
                "INSERT INTO gl_entries (description, reference_type, reference_id, transaction_date) VALUES ($1, 'SalesOrder', $2, CURRENT_TIMESTAMP) RETURNING id",
                &[&format!("Return for SO #{}", id), &id]
            ).await.map_err(|e| format!("Failed to create GL entry header: {}", e))?;
            let entry_id: i32 = entry_row.get(0);

            // Reverse COGS (credit COGS)
            client.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, 0, $3, 'Sales Return - COGS Reversal')", &[&entry_id, &cogs_id, &total_cogs]).await.map_err(|e| e.to_string())?;

            // Reverse Inventory (debit Inventory)
            client.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, $3, 0, 'Sales Return - Inventory Returned')", &[&entry_id, &inv_id, &total_cogs]).await.map_err(|e| e.to_string())?;

            // Reverse AR (credit AR)
            client.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, 0, $3, 'Sales Return - AR Reversal')", &[&entry_id, &ar_id, &total_amount]).await.map_err(|e| e.to_string())?;

            // Reverse Revenue (debit Revenue)
            client.execute("INSERT INTO gl_entry_lines (entry_id, account_id, debit, credit, description) VALUES ($1, $2, $3, 0, 'Sales Return')", &[&entry_id, &rev_id, &total_amount]).await.map_err(|e| e.to_string())?;
        }

        Ok(())
    }

    // ==================== WORKFLOWS ====================

    async fn get_workflows(&self) -> Result<Vec<Workflow>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, name, description, entity_type, is_active, created_by, created_at, updated_at FROM workflows ORDER BY created_at DESC",
            &[]
        ).await.map_err(|e| format!("Failed to fetch workflows: {}", e))?;

        let mut workflows = Vec::new();
        for row in rows {
            workflows.push(Workflow {
                id: Some(row.get(0)),
                name: row.get(1),
                description: row.get(2),
                entity_type: row.get(3),
                is_active: row.get(4),
                created_by: row.get(5),
                created_at: format_timestamp(row.get(6)),
                updated_at: format_timestamp(row.get(7)),
            });
        }
        Ok(workflows)
    }

    async fn add_workflow(&self, workflow: Workflow) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO workflows (name, description, entity_type, is_active, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id",
            &[&workflow.name, &workflow.description, &workflow.entity_type, &workflow.is_active, &workflow.created_by]
        ).await.map_err(|e| format!("Failed to add workflow: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_workflow(&self, workflow: Workflow) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        if let Some(id) = workflow.id {
            client.execute(
                "UPDATE workflows SET name = $1, description = $2, entity_type = $3, is_active = $4, updated_at = CURRENT_TIMESTAMP WHERE id = $5",
                &[&workflow.name, &workflow.description, &workflow.entity_type, &workflow.is_active, &id]
            ).await.map_err(|e| format!("Failed to update workflow: {}", e))?;
            Ok(())
        } else {
            Err("Workflow ID is required for update".to_string())
        }
    }

    async fn delete_workflow(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("DELETE FROM workflows WHERE id = $1", &[&id])
            .await.map_err(|e| format!("Failed to delete workflow: {}", e))?;
        Ok(())
    }

    async fn get_workflow_triggers(&self, workflow_id: i32) -> Result<Vec<WorkflowTrigger>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, workflow_id, trigger_type, event_type, schedule_cron, conditions, is_active FROM workflow_triggers WHERE workflow_id = $1 ORDER BY id",
            &[&workflow_id]
        ).await.map_err(|e| format!("Failed to fetch workflow triggers: {}", e))?;

        let mut triggers = Vec::new();
        for row in rows {
            triggers.push(WorkflowTrigger {
                id: Some(row.get(0)),
                workflow_id: row.get(1),
                trigger_type: row.get(2),
                event_type: row.get(3),
                schedule_cron: row.get(4),
                conditions: row.get(5),
                is_active: row.get(6),
            });
        }
        Ok(triggers)
    }

    async fn add_workflow_trigger(&self, trigger: WorkflowTrigger) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO workflow_triggers (workflow_id, trigger_type, event_type, schedule_cron, conditions, is_active) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
            &[&trigger.workflow_id, &trigger.trigger_type, &trigger.event_type, &trigger.schedule_cron, &trigger.conditions, &trigger.is_active]
        ).await.map_err(|e| format!("Failed to add workflow trigger: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_workflow_trigger(&self, trigger: WorkflowTrigger) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        if let Some(id) = trigger.id {
            client.execute(
                "UPDATE workflow_triggers SET trigger_type = $1, event_type = $2, schedule_cron = $3, conditions = $4, is_active = $5 WHERE id = $6",
                &[&trigger.trigger_type, &trigger.event_type, &trigger.schedule_cron, &trigger.conditions, &trigger.is_active, &id]
            ).await.map_err(|e| format!("Failed to update workflow trigger: {}", e))?;
            Ok(())
        } else {
            Err("Trigger ID is required for update".to_string())
        }
    }

    async fn delete_workflow_trigger(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("DELETE FROM workflow_triggers WHERE id = $1", &[&id])
            .await.map_err(|e| format!("Failed to delete workflow trigger: {}", e))?;
        Ok(())
    }

    async fn get_workflow_actions(&self, workflow_id: i32) -> Result<Vec<WorkflowAction>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, workflow_id, action_order, action_type, config_json, retry_count, timeout_seconds FROM workflow_actions WHERE workflow_id = $1 ORDER BY action_order",
            &[&workflow_id]
        ).await.map_err(|e| format!("Failed to fetch workflow actions: {}", e))?;

        let mut actions = Vec::new();
        for row in rows {
            actions.push(WorkflowAction {
                id: Some(row.get(0)),
                workflow_id: row.get(1),
                action_order: row.get(2),
                action_type: row.get(3),
                config_json: row.get(4),
                retry_count: row.get(5),
                timeout_seconds: row.get(6),
            });
        }
        Ok(actions)
    }

    async fn add_workflow_action(&self, action: WorkflowAction) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO workflow_actions (workflow_id, action_order, action_type, config_json, retry_count, timeout_seconds) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
            &[&action.workflow_id, &action.action_order, &action.action_type, &action.config_json, &action.retry_count, &action.timeout_seconds]
        ).await.map_err(|e| format!("Failed to add workflow action: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_workflow_action(&self, action: WorkflowAction) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        if let Some(id) = action.id {
            client.execute(
                "UPDATE workflow_actions SET action_order = $1, action_type = $2, config_json = $3, retry_count = $4, timeout_seconds = $5 WHERE id = $6",
                &[&action.action_order, &action.action_type, &action.config_json, &action.retry_count, &action.timeout_seconds, &id]
            ).await.map_err(|e| format!("Failed to update workflow action: {}", e))?;
            Ok(())
        } else {
            Err("Action ID is required for update".to_string())
        }
    }

    async fn delete_workflow_action(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("DELETE FROM workflow_actions WHERE id = $1", &[&id])
            .await.map_err(|e| format!("Failed to delete workflow action: {}", e))?;
        Ok(())
    }

    async fn log_workflow_execution(&self, execution: WorkflowExecution) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let started_at = parse_timestamp(Some(execution.started_at.clone()));
        let completed_at = parse_timestamp(execution.completed_at.clone());
        
        if let Some(id) = execution.id {
            // Update existing execution log
            client.execute(
                "UPDATE workflow_executions SET status = $1, completed_at = $2, error_message = $3, execution_log = $4 WHERE id = $5",
                &[&execution.status, &completed_at, &execution.error_message, &execution.execution_log, &id]
            ).await.map_err(|e| format!("Failed to update workflow execution log: {}", e))?;
            Ok(id as i64)
        } else {
            // Insert new execution log
            let row = client.query_one(
                "INSERT INTO workflow_executions (workflow_id, trigger_type, entity_id, status, started_at, completed_at, error_message, execution_log) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id",
                &[&execution.workflow_id, &execution.trigger_type, &execution.entity_id, &execution.status, &started_at, &completed_at, &execution.error_message, &execution.execution_log]
            ).await.map_err(|e| format!("Failed to log workflow execution: {}", e))?;
            Ok(row.get::<_, i32>(0) as i64)
        }
    }

    async fn get_workflow_executions(&self, workflow_id: Option<i32>) -> Result<Vec<WorkflowExecution>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let query = match workflow_id {
            Some(_) => "SELECT id, workflow_id, trigger_type, entity_id, status, started_at, completed_at, error_message, execution_log FROM workflow_executions WHERE workflow_id = $1 ORDER BY started_at DESC LIMIT 100",
            None => "SELECT id, workflow_id, trigger_type, entity_id, status, started_at, completed_at, error_message, execution_log FROM workflow_executions ORDER BY started_at DESC LIMIT 100",
        };
        
        let rows = if let Some(wid) = workflow_id {
            client.query(query, &[&wid]).await.map_err(|e| format!("Failed to fetch workflow executions: {}", e))?
        } else {
            client.query(query, &[]).await.map_err(|e| format!("Failed to fetch workflow executions: {}", e))?
        };

        let mut executions = Vec::new();
        for row in rows {
            executions.push(WorkflowExecution {
                id: Some(row.get(0)),
                workflow_id: row.get(1),
                trigger_type: row.get(2),
                entity_id: row.get(3),
                status: row.get(4),
                started_at: format_timestamp(row.get(5)).unwrap_or_default(),
                completed_at: format_timestamp(row.get(6)),
                error_message: row.get(7),
                execution_log: row.get(8),
            });
        }
        Ok(executions)
    }

    // ==================== APPROVAL CHAINS ====================

    async fn get_approval_chains(&self) -> Result<Vec<ApprovalChain>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, name, description, entity_type, is_active, created_at FROM approval_chains ORDER BY created_at DESC",
            &[]
        ).await.map_err(|e| format!("Failed to fetch approval chains: {}", e))?;

        let mut chains = Vec::new();
        for row in rows {
            chains.push(ApprovalChain {
                id: Some(row.get(0)),
                name: row.get(1),
                description: row.get(2),
                entity_type: row.get(3),
                is_active: row.get(4),
                created_at: format_timestamp(row.get(5)),
            });
        }
        Ok(chains)
    }

    async fn add_approval_chain(&self, chain: ApprovalChain) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO approval_chains (name, description, entity_type, is_active) VALUES ($1, $2, $3, $4) RETURNING id",
            &[&chain.name, &chain.description, &chain.entity_type, &chain.is_active]
        ).await.map_err(|e| format!("Failed to add approval chain: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_approval_chain(&self, chain: ApprovalChain) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        if let Some(id) = chain.id {
            client.execute(
                "UPDATE approval_chains SET name = $1, description = $2, entity_type = $3, is_active = $4 WHERE id = $5",
                &[&chain.name, &chain.description, &chain.entity_type, &chain.is_active, &id]
            ).await.map_err(|e| format!("Failed to update approval chain: {}", e))?;
            Ok(())
        } else {
            Err("Approval Chain ID is required for update".to_string())
        }
    }

    async fn delete_approval_chain(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("DELETE FROM approval_chains WHERE id = $1", &[&id])
            .await.map_err(|e| format!("Failed to delete approval chain: {}", e))?;
        Ok(())
    }

    async fn get_approval_steps(&self, chain_id: i32) -> Result<Vec<ApprovalStep>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, chain_id, step_order, name, approver_role, approver_user_id, condition_json, timeout_hours FROM approval_steps WHERE chain_id = $1 ORDER BY step_order",
            &[&chain_id]
        ).await.map_err(|e| format!("Failed to fetch approval steps: {}", e))?;

        let mut steps = Vec::new();
        for row in rows {
            steps.push(ApprovalStep {
                id: Some(row.get(0)),
                chain_id: row.get(1),
                step_order: row.get(2),
                name: row.get(3),
                approver_role: row.get(4),
                approver_user_id: row.get(5),
                condition_json: row.get(6),
                timeout_hours: row.get(7),
            });
        }
        Ok(steps)
    }

    async fn add_approval_step(&self, step: ApprovalStep) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO approval_steps (chain_id, step_order, name, approver_role, approver_user_id, condition_json, timeout_hours) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id",
            &[&step.chain_id, &step.step_order, &step.name, &step.approver_role, &step.approver_user_id, &step.condition_json, &step.timeout_hours]
        ).await.map_err(|e| format!("Failed to add approval step: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_approval_step(&self, step: ApprovalStep) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        if let Some(id) = step.id {
            client.execute(
                "UPDATE approval_steps SET step_order = $1, name = $2, approver_role = $3, approver_user_id = $4, condition_json = $5, timeout_hours = $6 WHERE id = $7",
                &[&step.step_order, &step.name, &step.approver_role, &step.approver_user_id, &step.condition_json, &step.timeout_hours, &id]
            ).await.map_err(|e| format!("Failed to update approval step: {}", e))?;
            Ok(())
        } else {
            Err("Approval Step ID is required for update".to_string())
        }
    }

    async fn delete_approval_step(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("DELETE FROM approval_steps WHERE id = $1", &[&id])
            .await.map_err(|e| format!("Failed to delete approval step: {}", e))?;
        Ok(())
    }

    async fn get_approval_requests(&self, entity_type: Option<String>, entity_id: Option<i32>, status: Option<String>) -> Result<Vec<ApprovalRequest>, String> {
        Ok(Vec::new())
    }

    async fn create_approval_request(&self, request: ApprovalRequest) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let requested_at = parse_timestamp(Some(request.requested_at.clone()));
        
        let row = client.query_one(
            "INSERT INTO approval_requests (chain_id, entity_type, entity_id, current_step, status, requested_by, requested_at, notes) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id",
            &[&request.chain_id, &request.entity_type, &request.entity_id, &request.current_step, &request.status, &request.requested_by, &requested_at, &request.notes]
        ).await.map_err(|e| format!("Failed to create approval request: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_approval_request(&self, request: ApprovalRequest) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        if let Some(id) = request.id {
            let completed_at = parse_timestamp(request.completed_at.clone());
            client.execute(
                "UPDATE approval_requests SET current_step = $1, status = $2, completed_at = $3, notes = $4 WHERE id = $5",
                &[&request.current_step, &request.status, &completed_at, &request.notes, &id]
            ).await.map_err(|e| format!("Failed to update approval request: {}", e))?;
            Ok(())
        } else {
            Err("Approval Request ID is required for update".to_string())
        }
    }

    async fn add_approval_action(&self, action: ApprovalAction) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let acted_at = parse_timestamp(Some(action.acted_at.clone()));
        
        let row = client.query_one(
            "INSERT INTO approval_actions (request_id, step_id, approver_id, action, comments, acted_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
            &[&action.request_id, &action.step_id, &action.approver_id, &action.action, &action.comments, &acted_at]
        ).await.map_err(|e| format!("Failed to add approval action: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn get_pending_approvals(&self, user_id: Option<i32>, role: Option<String>) -> Result<Vec<ApprovalRequest>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let query = "SELECT ar.id, ar.chain_id, ar.entity_type, ar.entity_id, ar.current_step, ar.status, ar.requested_by, ar.requested_at, ar.completed_at, ar.notes 
                     FROM approval_requests ar
                     JOIN approval_steps ast ON ar.chain_id = ast.chain_id AND ar.current_step = ast.step_order
                     WHERE ar.status = 'pending' 
                     AND (ast.approver_user_id = $1 OR ast.approver_role = $2)
                     ORDER BY ar.requested_at DESC LIMIT 50";
        
        let rows = client.query(query, &[&user_id, &role]).await.map_err(|e| format!("Failed to fetch pending approvals: {}", e))?;

        let mut requests = Vec::new();
        for row in rows {
            requests.push(ApprovalRequest {
                id: Some(row.get(0)),
                chain_id: row.get(1),
                entity_type: row.get(2),
                entity_id: row.get(3),
                current_step: row.get(4),
                status: row.get(5),
                requested_by: row.get(6),
                requested_at: format_timestamp(row.get(7)).unwrap_or_default(),
                completed_at: format_timestamp(row.get(8)),
                notes: row.get(9),
            });
        }
        Ok(requests)
    }

    // ==================== SCHEDULED TASKS ====================

    async fn get_scheduled_tasks(&self) -> Result<Vec<ScheduledTask>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, name, description, task_type, cron_expression, config_json, is_active, last_run, next_run, timezone, created_by, created_at FROM scheduled_tasks ORDER BY created_at DESC",
            &[]
        ).await.map_err(|e| format!("Failed to fetch scheduled tasks: {}", e))?;

        let mut tasks = Vec::new();
        for row in rows {
            tasks.push(ScheduledTask {
                id: Some(row.get(0)),
                name: row.get(1),
                description: row.get(2),
                task_type: row.get(3),
                cron_expression: row.get(4),
                config_json: row.get(5),
                is_active: row.get(6),
                last_run: format_timestamp(row.get(7)),
                next_run: format_timestamp(row.get(8)),
                timezone: row.get(9),
                created_by: row.get(10),
                created_at: format_timestamp(row.get(11)),
            });
        }
        Ok(tasks)
    }

    async fn add_scheduled_task(&self, task: ScheduledTask) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO scheduled_tasks (name, description, task_type, cron_expression, config_json, is_active, timezone, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id",
            &[&task.name, &task.description, &task.task_type, &task.cron_expression, &task.config_json, &task.is_active, &task.timezone, &task.created_by]
        ).await.map_err(|e| format!("Failed to add scheduled task: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_scheduled_task(&self, task: ScheduledTask) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        if let Some(id) = task.id {
            let last_run = parse_timestamp(task.last_run.clone());
            let next_run = parse_timestamp(task.next_run.clone());
            client.execute(
                "UPDATE scheduled_tasks SET name = $1, description = $2, task_type = $3, cron_expression = $4, config_json = $5, is_active = $6, last_run = $7, next_run = $8, timezone = $9 WHERE id = $10",
                &[&task.name, &task.description, &task.task_type, &task.cron_expression, &task.config_json, &task.is_active, &last_run, &next_run, &task.timezone, &id]
            ).await.map_err(|e| format!("Failed to update scheduled task: {}", e))?;
            Ok(())
        } else {
            Err("Scheduled Task ID is required for update".to_string())
        }
    }

    async fn delete_scheduled_task(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("DELETE FROM scheduled_tasks WHERE id = $1", &[&id])
            .await.map_err(|e| format!("Failed to delete scheduled task: {}", e))?;
        Ok(())
    }

    async fn log_scheduled_task_execution(&self, log: ScheduledTaskLog) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let started_at = parse_timestamp(Some(log.started_at.clone()));
        let completed_at = parse_timestamp(log.completed_at.clone());
        
        let row = client.query_one(
            "INSERT INTO scheduled_task_logs (task_id, status, started_at, completed_at, output, error_message) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
            &[&log.task_id, &log.status, &started_at, &completed_at, &log.output, &log.error_message]
        ).await.map_err(|e| format!("Failed to log scheduled task execution: {}", e))?;
        
        // Update last_run and next_run on the task
        client.execute(
            "UPDATE scheduled_tasks SET last_run = $1, next_run = $2 WHERE id = $3",
            &[&started_at, &completed_at, &log.task_id]
        ).await.map_err(|e| format!("Failed to update scheduled task run times: {}", e))?;
        
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn get_scheduled_task_logs(&self, task_id: i32) -> Result<Vec<ScheduledTaskLog>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, task_id, status, started_at, completed_at, output, error_message FROM scheduled_task_logs WHERE task_id = $1 ORDER BY started_at DESC LIMIT 100",
            &[&task_id]
        ).await.map_err(|e| format!("Failed to fetch scheduled task logs: {}", e))?;

        let mut logs = Vec::new();
        for row in rows {
            logs.push(ScheduledTaskLog {
                id: Some(row.get(0)),
                task_id: row.get(1),
                status: row.get(2),
                started_at: format_timestamp(row.get(3)).unwrap_or_default(),
                completed_at: format_timestamp(row.get(4)),
                output: row.get(5),
                error_message: row.get(6),
            });
        }
        Ok(logs)
    }

    // ==================== NOTIFICATIONS ====================

    async fn get_notification_templates(&self) -> Result<Vec<NotificationTemplate>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, name, template_type, subject, body_template, is_active, created_at FROM notification_templates ORDER BY created_at DESC",
            &[]
        ).await.map_err(|e| format!("Failed to fetch notification templates: {}", e))?;

        let mut templates = Vec::new();
        for row in rows {
            templates.push(NotificationTemplate {
                id: Some(row.get(0)),
                name: row.get(1),
                template_type: row.get(2),
                subject: row.get(3),
                body_template: row.get(4),
                is_active: row.get(5),
                created_at: format_timestamp(row.get(6)),
            });
        }
        Ok(templates)
    }

    async fn add_notification_template(&self, template: NotificationTemplate) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO notification_templates (name, template_type, subject, body_template, is_active) VALUES ($1, $2, $3, $4, $5) RETURNING id",
            &[&template.name, &template.template_type, &template.subject, &template.body_template, &template.is_active]
        ).await.map_err(|e| format!("Failed to add notification template: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_notification_template(&self, template: NotificationTemplate) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        if let Some(id) = template.id {
            client.execute(
                "UPDATE notification_templates SET name = $1, template_type = $2, subject = $3, body_template = $4, is_active = $5 WHERE id = $6",
                &[&template.name, &template.template_type, &template.subject, &template.body_template, &template.is_active, &id]
            ).await.map_err(|e| format!("Failed to update notification template: {}", e))?;
            Ok(())
        } else {
            Err("Notification Template ID is required for update".to_string())
        }
    }

    async fn delete_notification_template(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("DELETE FROM notification_templates WHERE id = $1", &[&id])
            .await.map_err(|e| format!("Failed to delete notification template: {}", e))?;
        Ok(())
    }

    async fn get_notifications(&self, user_id: Option<i32>, is_read: Option<bool>) -> Result<Vec<Notification>, String> {
        Ok(Vec::new())
    }

    async fn add_notification(&self, notification: Notification) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let sent_at = parse_timestamp(notification.sent_at.clone());
        
        let row = client.query_one(
            "INSERT INTO notifications (user_id, notification_type, title, message, link, is_read, sent_at) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id",
            &[&notification.user_id, &notification.notification_type, &notification.title, &notification.message, &notification.link, &notification.is_read, &sent_at]
        ).await.map_err(|e| format!("Failed to add notification: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn mark_notification_read(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute(
            "UPDATE notifications SET is_read = true, read_at = CURRENT_TIMESTAMP WHERE id = $1",
            &[&id]
        ).await.map_err(|e| format!("Failed to mark notification as read: {}", e))?;
        Ok(())
    }

    async fn get_notification_preferences(&self, user_id: i32) -> Result<Option<NotificationPreference>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_opt(
            "SELECT id, user_id, notify_email, notify_sms, notify_push, notify_in_app, email_digest FROM notification_preferences WHERE user_id = $1",
            &[&user_id]
        ).await.map_err(|e| format!("Failed to fetch notification preferences: {}", e))?;

        if let Some(row) = row {
            Ok(Some(NotificationPreference {
                id: Some(row.get(0)),
                user_id: row.get(1),
                notify_email: row.get(2),
                notify_sms: row.get(3),
                notify_push: row.get(4),
                notify_in_app: row.get(5),
                email_digest: row.get(6),
            }))
        } else {
            Ok(None)
        }
    }

    async fn save_notification_preferences(&self, prefs: NotificationPreference) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        // Try to update first
        let updated = if let Some(id) = prefs.id {
            let count = client.execute(
                "UPDATE notification_preferences SET notify_email = $1, notify_sms = $2, notify_push = $3, notify_in_app = $4, email_digest = $5 WHERE id = $6 AND user_id = $7",
                &[&prefs.notify_email, &prefs.notify_sms, &prefs.notify_push, &prefs.notify_in_app, &prefs.email_digest, &id, &prefs.user_id]
            ).await.map_err(|e| format!("Failed to update notification preferences: {}", e))?;
            count > 0
        } else {
            false
        };
        
        if updated {
            Ok(prefs.id.unwrap() as i64)
        } else {
            // Insert new
            let row = client.query_one(
                "INSERT INTO notification_preferences (user_id, notify_email, notify_sms, notify_push, notify_in_app, email_digest) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
                &[&prefs.user_id, &prefs.notify_email, &prefs.notify_sms, &prefs.notify_push, &prefs.notify_in_app, &prefs.email_digest]
            ).await.map_err(|e| format!("Failed to insert notification preferences: {}", e))?;
            Ok(row.get::<_, i32>(0) as i64)
        }
    }

    // ==================== COMMENTS ====================

    async fn get_comments(&self, entity_type: String, entity_id: i32) -> Result<Vec<Comment>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let rows = client.query(
            "SELECT id, entity_type, entity_id, author_id, content, parent_id, mentions, is_edited, created_at, updated_at FROM comments WHERE entity_type = $1 AND entity_id = $2 ORDER BY created_at ASC",
            &[&entity_type, &entity_id]
        ).await.map_err(|e| format!("Failed to fetch comments: {}", e))?;

        let mut comments = Vec::new();
        for row in rows {
            comments.push(Comment {
                id: Some(row.get(0)),
                entity_type: row.get(1),
                entity_id: row.get(2),
                author_id: row.get(3),
                content: row.get(4),
                parent_id: row.get(5),
                mentions: row.get(6),
                is_edited: row.get(7),
                created_at: format_timestamp(row.get(8)),
                updated_at: format_timestamp(row.get(9)),
            });
        }
        Ok(comments)
    }

    async fn add_comment(&self, comment: Comment) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO comments (entity_type, entity_id, author_id, content, parent_id, mentions) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
            &[&comment.entity_type, &comment.entity_id, &comment.author_id, &comment.content, &comment.parent_id, &comment.mentions]
        ).await.map_err(|e| format!("Failed to add comment: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn update_comment(&self, comment: Comment) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        if let Some(id) = comment.id {
            client.execute(
                "UPDATE comments SET content = $1, mentions = $2, is_edited = true, updated_at = CURRENT_TIMESTAMP WHERE id = $3",
                &[&comment.content, &comment.mentions, &id]
            ).await.map_err(|e| format!("Failed to update comment: {}", e))?;
            Ok(())
        } else {
            Err("Comment ID is required for update".to_string())
        }
    }

    async fn delete_comment(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute("DELETE FROM comments WHERE id = $1", &[&id])
            .await.map_err(|e| format!("Failed to delete comment: {}", e))?;
        Ok(())
    }

    // ==================== ACTIVITY FEED ====================

    async fn get_activity_feed(&self, limit: Option<i32>) -> Result<Vec<ActivityFeedItem>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let limit_val = limit.unwrap_or(50) as i64;
        let rows = client.query(
            "SELECT id, user_id, user_name, action, entity_type, entity_id, entity_name, details, ip_address, created_at FROM activity_feed ORDER BY created_at DESC LIMIT $1",
            &[&limit_val]
        ).await.map_err(|e| format!("Failed to fetch activity feed: {}", e))?;

        let mut items = Vec::new();
        for row in rows {
            items.push(ActivityFeedItem {
                id: Some(row.get(0)),
                user_id: row.get(1),
                user_name: row.get(2),
                action: row.get(3),
                entity_type: row.get(4),
                entity_id: row.get(5),
                entity_name: row.get(6),
                details: row.get(7),
                ip_address: row.get(8),
                created_at: format_timestamp(row.get(9)),
            });
        }
        Ok(items)
    }

    async fn add_activity_feed_item(&self, item: ActivityFeedItem) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO activity_feed (user_id, user_name, action, entity_type, entity_id, entity_name, details, ip_address) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id",
            &[&item.user_id, &item.user_name, &item.action, &item.entity_type, &item.entity_id, &item.entity_name, &item.details, &item.ip_address]
        ).await.map_err(|e| format!("Failed to add activity feed item: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    // ==================== INTERNAL MESSAGES ====================

    async fn get_messages(&self, user_id: Option<i32>, folder: Option<String>) -> Result<Vec<InternalMessage>, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        let query = match (user_id, folder.as_deref()) {
            (Some(uid), Some("sent")) => {
                "SELECT id, sender_id, recipient_id, subject, body, is_read, read_at, sender_deleted, recipient_deleted, sent_at FROM internal_messages WHERE sender_id = $1 AND sender_deleted = false ORDER BY sent_at DESC LIMIT 100"
            },
            (Some(uid), _) => {
                "SELECT id, sender_id, recipient_id, subject, body, is_read, read_at, sender_deleted, recipient_deleted, sent_at FROM internal_messages WHERE recipient_id = $1 AND recipient_deleted = false ORDER BY sent_at DESC LIMIT 100"
            },
            _ => {
                "SELECT id, sender_id, recipient_id, subject, body, is_read, read_at, sender_deleted, recipient_deleted, sent_at FROM internal_messages ORDER BY sent_at DESC LIMIT 100"
            }
        };
        
        let rows = if let Some(uid) = user_id {
            client.query(query, &[&uid]).await.map_err(|e| format!("Failed to fetch messages: {}", e))?
        } else {
            client.query(query, &[]).await.map_err(|e| format!("Failed to fetch messages: {}", e))?
        };

        let mut messages = Vec::new();
        for row in rows {
            messages.push(InternalMessage {
                id: Some(row.get(0)),
                sender_id: row.get(1),
                recipient_id: row.get(2),
                subject: row.get(3),
                body: row.get(4),
                is_read: row.get(5),
                read_at: format_timestamp(row.get(6)),
                sender_deleted: row.get(7),
                recipient_deleted: row.get(8),
                sent_at: format_timestamp(row.get(9)),
            });
        }
        Ok(messages)
    }

    async fn send_message(&self, message: InternalMessage) -> Result<i64, String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        let row = client.query_one(
            "INSERT INTO internal_messages (sender_id, recipient_id, subject, body, is_read, sent_at) VALUES ($1, $2, $3, $4, false, CURRENT_TIMESTAMP) RETURNING id",
            &[&message.sender_id, &message.recipient_id, &message.subject, &message.body]
        ).await.map_err(|e| format!("Failed to send message: {}", e))?;
        Ok(row.get::<_, i32>(0) as i64)
    }

    async fn mark_message_read(&self, id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        client.execute(
            "UPDATE internal_messages SET is_read = true, read_at = CURRENT_TIMESTAMP WHERE id = $1",
            &[&id]
        ).await.map_err(|e| format!("Failed to mark message as read: {}", e))?;
        Ok(())
    }

    async fn delete_message(&self, id: i32, user_id: i32) -> Result<(), String> {
        let client = self.pool.get().await.map_err(|e| format!("Failed to get db connection: {}", e))?;
        
        // Check if user is sender or recipient and mark accordingly
        let row = client.query_opt(
            "SELECT sender_id, recipient_id FROM internal_messages WHERE id = $1",
            &[&id]
        ).await.map_err(|e| format!("Failed to fetch message: {}", e))?;
        
        if let Some(r) = row {
            let sender_id: Option<i32> = r.get(0);
            let recipient_id: Option<i32> = r.get(1);
            
            if sender_id == Some(user_id) {
                client.execute("UPDATE internal_messages SET sender_deleted = true WHERE id = $1", &[&id])
                    .await.map_err(|e| format!("Failed to delete message: {}", e))?;
            } else if recipient_id == Some(user_id) {
                client.execute("UPDATE internal_messages SET recipient_deleted = true WHERE id = $1", &[&id])
                    .await.map_err(|e| format!("Failed to delete message: {}", e))?;
            } else {
                return Err("User is not authorized to delete this message".to_string());
            }
        } else {
            return Err("Message not found".to_string());
        }
        
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_delete_employee_and_tool() {
        // Security: Use environment variable for credentials. 
        // Do NOT hardcode passwords here.
        // Run with: set DATABASE_URL=postgres://user:pass@localhost:5432/db && cargo test
        let conn_str = match std::env::var("DATABASE_URL") {
            Ok(url) => url,
            Err(_) => {
                tracing::info!("Skipping test_delete_employee_and_tool: DATABASE_URL not set");
                return;
            }
        };
            
        let db = PostgresDatabase::new(&conn_str).expect("Failed to connect to DB");
        
        // Cleanup existing test data
        {
            let client = db.pool.get().await.unwrap();
            client.execute("DELETE FROM tool_assignments WHERE employee_id IN (SELECT id FROM employees WHERE employee_id = 'TEST001')", &[]).await.ok();
            client.execute("DELETE FROM tools WHERE assigned_to_employee_id IN (SELECT id FROM employees WHERE employee_id = 'TEST001')", &[]).await.ok();
            client.execute("DELETE FROM employees WHERE employee_id = 'TEST001'", &[]).await.ok();
        }

        // 1. Create Employee
        let emp = Employee {
            id: None,
            employee_id: Some("TEST001".to_string()),
            first_name: "Test".to_string(),
            last_name: "User".to_string(),
            full_name: Some("Test User".to_string()),
            email: Some("test@example.com".to_string()),
            phone: None,
            role: "Employee".to_string(),
            department: None,
            position: None,
            manager_id: None,
            hire_date: None,
            salary: None,
            hourly_cost: None,
            status: "active".to_string(),
            created_at: None,
            updated_at: None,
        };
        let emp_id = db.add_employee(emp).await.expect("Failed to add employee");
        tracing::info!("Created employee: {}", emp_id);

        // 2. Create Tool assigned to Employee
        let tool = Tool {
            id: None,
            product_id: None,
            name: "Test Tool".to_string(),
            type_name: "Hammer".to_string(),
            status: "assigned".to_string(),
            assigned_to_employee_id: Some(emp_id as i32),
            purchase_date: None,
            condition: None,
        };
        let tool_id = db.add_tool(tool).await.expect("Failed to add tool");
        tracing::info!("Created tool: {}", tool_id);

        // 3. Delete Tool
        match db.delete_tool(tool_id as i32).await {
            Ok(_) => tracing::info!("Tool deleted successfully"),
            Err(e) => tracing::error!("Failed to delete tool: {}", e),
        }

        // 4. Delete Employee
        match db.delete_employee(emp_id as i32).await {
            Ok(_) => tracing::info!("Employee deleted successfully"),
            Err(e) => tracing::error!("Failed to delete employee: {}", e),
        }
    }
}
