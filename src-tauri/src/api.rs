use axum::{
    Router,
    routing::{get, post, put, delete},
    extract::{State, Path, Query},
    http::StatusCode,
    response::{Json, IntoResponse},
};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use tokio::sync::RwLock;
use crate::models::{User, Product, Employee, Task, Project, Service, Client, Supplier};
use crate::db::Database;

// #[derive(OpenApi)]
// #[openapi(paths(api_health, api_login, api_logout, api_me, api_auth_api_key, api_get_products, api_get_product, api_create_product, api_update_product, api_delete_product, api_get_employees, api_create_employee, api_update_employee, api_delete_employee, api_get_tasks, api_create_task, api_update_task, api_delete_task, api_get_projects, api_create_project, api_update_project, api_delete_project, api_get_services, api_create_service, api_update_service, api_delete_service, api_get_suppliers, api_create_supplier, api_update_supplier, api_delete_supplier, api_get_clients, api_create_client, api_update_client, api_delete_client, api_get_time_entries, api_clock_in, api_clock_out))]
// pub struct ApiDoc;

#[derive(Clone)]
pub struct ApiState {
    pub db: Arc<RwLock<Box<dyn Database + Send + Sync>>>,
    pub jwt_secret: String,
}

#[derive(Serialize)]
pub struct ApiResponse<T> {
    pub success: bool,
    pub data: Option<T>,
    pub error: Option<String>,
}

impl<T> ApiResponse<T> {
    pub fn ok(data: T) -> Self {
        Self { success: true, data: Some(data), error: None }
    }
    
    pub fn err(msg: &str) -> Self {
        Self { success: false, data: None, error: Some(msg.to_string()) }
    }
}

impl<T: Serialize> IntoResponse for ApiResponse<T> {
    fn into_response(self) -> axum::response::Response {
        Json(self).into_response()
    }
}

#[derive(Debug)]
pub struct ApiError(pub StatusCode, pub String);

impl IntoResponse for ApiError {
    fn into_response(self) -> axum::response::Response {
        (self.0, Json(ApiResponse::<()>::err(&self.1))).into_response()
    }
}

#[derive(Deserialize)]
pub struct ApiLoginRequest {
    pub username: String,
    pub password: String,
}

#[derive(Deserialize)]
pub struct ApiTokenRequest {
    pub token: String,
}

#[derive(Serialize)]
pub struct ApiUser {
    pub id: i32,
    pub username: String,
    pub email: String,
    pub full_name: Option<String>,
    pub role: String,
}

impl From<User> for ApiUser {
    fn from(u: User) -> Self {
        Self {
            id: u.id.unwrap_or(0),
            username: u.username,
            email: u.email,
            full_name: u.full_name,
            role: u.role,
        }
    }
}

#[derive(Serialize)]
pub struct ApiProduct {
    pub id: i32,
    pub name: String,
    pub description: Option<String>,
    pub category: String,
    pub sku: Option<String>,
    pub current_quantity: i32,
    pub minimum_quantity: i32,
    pub reorder_quantity: i32,
    pub unit_price: f64,
    pub cost_price: Option<f64>,
    pub item_type: String,
    pub supplier_name: Option<String>,
    pub is_active: bool,
}

impl From<Product> for ApiProduct {
    fn from(p: Product) -> Self {
        Self {
            id: p.id.unwrap_or(0),
            name: p.name,
            description: p.description,
            category: p.category,
            sku: p.sku,
            current_quantity: p.current_quantity,
            minimum_quantity: p.minimum_quantity,
            reorder_quantity: p.reorder_quantity,
            unit_price: p.unit_price,
            cost_price: p.cost_price,
            item_type: p.item_type,
            supplier_name: p.supplier_name,
            is_active: p.is_active,
        }
    }
}

#[derive(Deserialize)]
pub struct CreateProductRequest {
    pub name: String,
    pub description: Option<String>,
    pub category: String,
    pub sku: Option<String>,
    pub current_quantity: i32,
    pub minimum_quantity: i32,
    pub reorder_quantity: i32,
    pub unit_price: f64,
    pub cost_price: Option<f64>,
    pub item_type: String,
    pub supplier_name: Option<String>,
    pub is_active: bool,
}

#[derive(Deserialize)]
pub struct UpdateProductRequest {
    pub name: Option<String>,
    pub description: Option<String>,
    pub category: Option<String>,
    pub sku: Option<String>,
    pub current_quantity: Option<i32>,
    pub minimum_quantity: Option<i32>,
    pub reorder_quantity: Option<i32>,
    pub unit_price: Option<f64>,
    pub cost_price: Option<f64>,
    pub item_type: Option<String>,
    pub supplier_name: Option<String>,
    pub is_active: Option<bool>,
}

#[derive(Serialize)]
pub struct ApiEmployee {
    pub id: i32,
    pub first_name: String,
    pub last_name: String,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub position: Option<String>,
    pub hourly_rate: Option<f64>,
    pub is_active: bool,
}

impl From<Employee> for ApiEmployee {
    fn from(e: Employee) -> Self {
        Self {
            id: e.id.unwrap_or(0),
            first_name: e.first_name,
            last_name: e.last_name,
            email: e.email,
            phone: e.phone,
            position: e.position,
            hourly_rate: e.hourly_cost,
            is_active: e.status == "Active",
        }
    }
}

#[derive(Deserialize)]
pub struct CreateEmployeeRequest {
    pub employee_id: Option<String>,
    pub first_name: String,
    pub last_name: String,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub role: String,
    pub department: Option<String>,
    pub position: Option<String>,
    pub manager_id: Option<i32>,
    pub hire_date: Option<String>,
    pub salary: Option<f64>,
    pub hourly_cost: Option<f64>,
    pub status: String,
}

#[derive(Deserialize)]
pub struct UpdateEmployeeRequest {
    pub first_name: Option<String>,
    pub last_name: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub role: Option<String>,
    pub department: Option<String>,
    pub position: Option<String>,
    pub manager_id: Option<i32>,
    pub hire_date: Option<String>,
    pub salary: Option<f64>,
    pub hourly_cost: Option<f64>,
    pub status: Option<String>,
}

#[derive(Serialize)]
pub struct ApiTask {
    pub id: i32,
    pub title: String,
    pub description: Option<String>,
    pub status: String,
    pub priority: String,
    pub due_date: Option<String>,
    pub employee_id: Option<i32>,
}

impl From<Task> for ApiTask {
    fn from(t: Task) -> Self {
        Self {
            id: t.id.unwrap_or(0),
            title: t.title,
            description: t.description,
            status: t.status,
            priority: t.priority,
            due_date: t.due_date,
            employee_id: t.employee_id,
        }
    }
}

#[derive(Deserialize)]
pub struct CreateTaskRequest {
    pub title: String,
    pub description: Option<String>,
    pub due_date: Option<String>,
    pub status: String,
    pub priority: String,
    pub employee_id: Option<i32>,
}

#[derive(Deserialize)]
pub struct UpdateTaskRequest {
    pub title: Option<String>,
    pub description: Option<String>,
    pub due_date: Option<String>,
    pub status: Option<String>,
    pub priority: Option<String>,
    pub employee_id: Option<i32>,
}

#[derive(Serialize)]
pub struct ApiProject {
    pub id: i32,
    pub name: String,
    pub description: Option<String>,
    pub status: String,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub budget: Option<f64>,
}

impl From<Project> for ApiProject {
    fn from(p: Project) -> Self {
        Self {
            id: p.id.unwrap_or(0),
            name: p.name,
            description: p.description,
            status: p.status,
            start_date: p.start_date,
            end_date: p.end_date,
            budget: None,
        }
    }
}

#[derive(Deserialize)]
pub struct CreateProjectRequest {
    pub name: String,
    pub description: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub status: String,
    pub manager_id: Option<i32>,
    pub client_id: Option<i32>,
    pub budget: Option<f64>,
}

#[derive(Deserialize)]
pub struct UpdateProjectRequest {
    pub name: Option<String>,
    pub description: Option<String>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub status: Option<String>,
    pub manager_id: Option<i32>,
    pub client_id: Option<i32>,
    pub budget: Option<f64>,
}

#[derive(Serialize)]
pub struct ApiService {
    pub id: i32,
    pub name: String,
    pub description: Option<String>,
    pub category: String,
    pub unit_price: f64,
    pub is_active: bool,
}

impl From<Service> for ApiService {
    fn from(s: Service) -> Self {
        Self {
            id: s.id.unwrap_or(0),
            name: s.name,
            description: s.description,
            category: s.category,
            unit_price: s.unit_price,
            is_active: s.is_active,
        }
    }
}

#[derive(Deserialize)]
pub struct CreateServiceRequest {
    pub service_code: Option<String>,
    pub name: String,
    pub description: Option<String>,
    pub category: String,
    pub unit_price: f64,
    pub flat_price: Option<f64>,
    pub billing_type: String,
    pub estimated_hours: Option<f64>,
    pub typical_duration: Option<String>,
    pub duration_unit: Option<String>,
    pub sla_terms: Option<String>,
    pub is_active: bool,
}

#[derive(Deserialize)]
pub struct UpdateServiceRequest {
    pub service_code: Option<String>,
    pub name: Option<String>,
    pub description: Option<String>,
    pub category: Option<String>,
    pub unit_price: Option<f64>,
    pub flat_price: Option<f64>,
    pub billing_type: Option<String>,
    pub estimated_hours: Option<f64>,
    pub typical_duration: Option<String>,
    pub duration_unit: Option<String>,
    pub sla_terms: Option<String>,
    pub is_active: Option<bool>,
}

#[derive(Serialize)]
pub struct ApiSupplier {
    pub id: i32,
    pub name: String,
    pub email: Option<String>,
    pub order_email: Option<String>,
    pub phone: Option<String>,
    pub contact_person: Option<String>,
    pub address: Option<String>,
    pub is_active: bool,
}

impl From<Supplier> for ApiSupplier {
    fn from(s: Supplier) -> Self {
        Self {
            id: s.id.unwrap_or(0),
            name: s.name,
            email: s.email,
            order_email: s.order_email,
            phone: s.phone,
            contact_person: s.contact_person,
            address: s.address,
            is_active: s.is_active,
        }
    }
}

#[derive(Deserialize)]
pub struct CreateSupplierRequest {
    pub name: String,
    pub email: Option<String>,
    pub order_email: Option<String>,
    pub phone: Option<String>,
    pub contact_person: Option<String>,
    pub address: Option<String>,
    pub is_active: bool,
}

#[derive(Deserialize)]
pub struct UpdateSupplierRequest {
    pub name: Option<String>,
    pub email: Option<String>,
    pub order_email: Option<String>,
    pub phone: Option<String>,
    pub contact_person: Option<String>,
    pub address: Option<String>,
    pub is_active: Option<bool>,
}

#[derive(Serialize)]
pub struct ApiClient {
    pub id: i32,
    pub company_name: String,
    pub contact_name: String,
    pub email: String,
    pub phone: Option<String>,
    pub address: Option<String>,
    pub industry: Option<String>,
    pub status: String,
    pub payment_terms: Option<String>,
    pub credit_limit: Option<f64>,
    pub tax_id: Option<String>,
    pub notes: Option<String>,
    pub annual_contract_value: Option<f64>,
    pub primary_products_purchased: Option<String>,
    pub primary_product_ids: Option<Vec<i32>>,
    pub subscribed_service_ids: Option<Vec<i32>>,
    pub is_active: bool,
}

impl From<Client> for ApiClient {
    fn from(c: Client) -> Self {
        Self {
            id: c.id.unwrap_or(0),
            company_name: c.company_name,
            contact_name: c.contact_name,
            email: c.email,
            phone: c.phone,
            address: c.address,
            industry: c.industry,
            status: c.status,
            payment_terms: c.payment_terms,
            credit_limit: c.credit_limit,
            tax_id: c.tax_id,
            notes: c.notes,
            annual_contract_value: c.annual_contract_value,
            primary_products_purchased: c.primary_products_purchased,
            primary_product_ids: c.primary_product_ids,
            subscribed_service_ids: c.subscribed_service_ids,
            is_active: c.is_active,
        }
    }
}

#[derive(Deserialize)]
pub struct CreateClientRequest {
    pub company_name: String,
    pub contact_name: String,
    pub email: String,
    pub phone: Option<String>,
    pub address: Option<String>,
    pub industry: Option<String>,
    pub status: String,
    pub payment_terms: Option<String>,
    pub credit_limit: Option<f64>,
    pub tax_id: Option<String>,
    pub notes: Option<String>,
    pub annual_contract_value: Option<f64>,
    pub primary_products_purchased: Option<String>,
    pub primary_product_ids: Option<Vec<i32>>,
    pub subscribed_service_ids: Option<Vec<i32>>,
    pub is_active: bool,
}

#[derive(Deserialize)]
pub struct UpdateClientRequest {
    pub company_name: Option<String>,
    pub contact_name: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub address: Option<String>,
    pub industry: Option<String>,
    pub status: Option<String>,
    pub payment_terms: Option<String>,
    pub credit_limit: Option<f64>,
    pub tax_id: Option<String>,
    pub notes: Option<String>,
    pub annual_contract_value: Option<f64>,
    pub primary_products_purchased: Option<String>,
    pub primary_product_ids: Option<Vec<i32>>,
    pub subscribed_service_ids: Option<Vec<i32>>,
    pub is_active: Option<bool>,
}

#[derive(Deserialize)]
pub struct ApiKeyRequest {
    pub api_key: String,
}

#[derive(Serialize)]
pub struct ApiKeyResponse {
    pub token: String,
    pub expires_in: i64,
}

#[derive(Serialize)]
pub struct ApiTimeEntry {
    pub id: i32,
    pub employee_id: i32,
    pub employee_name: Option<String>,
    pub clock_in: String,
    pub clock_out: Option<String>,
    pub notes: Option<String>,
}

#[derive(Deserialize)]
pub struct CreateTimeEntryRequest {
    pub employee_id: i32,
}

#[derive(Deserialize)]
pub struct UpdateTimeEntryRequest {
    pub clock_out: Option<String>,
}

#[derive(Debug)]
struct _Attendance {
    id: Option<i32>,
    employee_id: Option<i32>,
    check_in: String,
    check_out: Option<String>,
    status: String,
    notes: Option<String>,
}

#[derive(Deserialize)]
pub struct ListParams {
    pub search: Option<String>,
    pub page: Option<i32>,
    pub page_size: Option<i32>,
}

fn extract_token(authorization: Option<String>) -> Option<String> {
    authorization.and_then(|h| {
        if h.starts_with("Bearer ") {
            Some(h[7..].to_string())
        } else {
            None
        }
    })
}

async fn verify_api_token(
    State(state): State<ApiState>,
    headers: axum::http::HeaderMap,
) -> Result<ApiUser, (StatusCode, Json<ApiResponse<()>>)> {
    let token = extract_token(headers.get("authorization").and_then(|h| h.to_str().ok().map(String::from)))
        .ok_or_else(|| (StatusCode::UNAUTHORIZED, Json(ApiResponse::err("Missing authorization token"))))?;
    
    let db = state.db.read().await;
    let user = db.get_session_user(token)
        .await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiResponse::err(&e.to_string()))))?
        .ok_or_else(|| (StatusCode::UNAUTHORIZED, Json(ApiResponse::err("Invalid or expired token"))))?;
    
    Ok(ApiUser::from(user))
}

type ApiResult<T> = Result<Json<ApiResponse<T>>, (StatusCode, Json<ApiResponse<()>>)>;

async fn handle_result<T>(result: Result<T, String>) -> ApiResult<T> {
    match result {
        Ok(data) => Ok(Json(ApiResponse::ok(data))),
        Err(e) => Err((StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e)))),
    }
}

// --- Auth Endpoints ---

pub async fn api_login(
    State(state): State<ApiState>,
    Json(payload): Json<ApiLoginRequest>,
) -> ApiResult<ApiUser> {
    let db = state.db.read().await;
    let user_opt = db.get_user_by_username(payload.username.clone()).await;
    
    match user_opt {
        Ok(Some(user)) => {
            use argon2::{password_hash::{PasswordHash, PasswordVerifier}, Argon2};
            
            let parsed_hash = match PasswordHash::new(&user.hashed_password) {
                Ok(h) => h,
                Err(_) => return Err((StatusCode::INTERNAL_SERVER_ERROR, Json(ApiResponse::err("Invalid password hash")))),
            };
            
            if Argon2::default().verify_password(payload.password.as_bytes(), &parsed_hash).is_ok() {
                let _ = db.update_user_last_login(user.id.unwrap()).await;
                
                let token = uuid::Uuid::new_v4().to_string();
                let exp = chrono::Utc::now().timestamp() + 86400;
                let _ = db.create_session(token.clone(), user.id.unwrap(), exp).await;
                
                let response = ApiUser::from(user);
                Ok(Json(ApiResponse::ok(response)))
            } else {
                Err((StatusCode::UNAUTHORIZED, Json(ApiResponse::err("Invalid credentials"))))
            }
        },
        Ok(None) => Err((StatusCode::UNAUTHORIZED, Json(ApiResponse::err("Invalid credentials")))),
        Err(e) => Err((StatusCode::INTERNAL_SERVER_ERROR, Json(ApiResponse::err(&e.to_string())))),
    }
}

pub async fn api_logout(
    State(state): State<ApiState>,
    Json(payload): Json<ApiTokenRequest>,
) -> ApiResult<()> {
    let db = state.db.read().await;
    let _ = db.revoke_session(payload.token).await;
    Ok(Json(ApiResponse::ok(())))
}

pub async fn api_auth_api_key(
    State(state): State<ApiState>,
    Json(payload): Json<ApiKeyRequest>,
) -> ApiResult<ApiKeyResponse> {
    let db = state.db.read().await;
    let user_opt = db.get_user_by_api_key(payload.api_key.clone()).await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiResponse::err(&e.to_string()))))?;
    
    let user = match user_opt {
        Some(u) => u,
        None => return Err((StatusCode::UNAUTHORIZED, Json(ApiResponse::err("Invalid API key")))),
    };
    
    let token = uuid::Uuid::new_v4().to_string();
    let exp = chrono::Utc::now().timestamp() + 86400 * 30;
    
    let _ = db.create_session(token.clone(), user.id.unwrap(), exp).await;
    
    Ok(Json(ApiResponse::ok(ApiKeyResponse {
        token,
        expires_in: exp,
    })))
}

async fn api_me(
    State(state): State<ApiState>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiUser> {
    let user = verify_api_token(State(state), headers).await?;
    Ok(Json(ApiResponse::ok(user)))
}

// --- Product Endpoints ---

async fn api_get_products(
    State(state): State<ApiState>,
    Query(params): Query<ListParams>,
    headers: axum::http::HeaderMap,
) -> ApiResult<Vec<ApiProduct>> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    let result = db.get_products(params.search, params.page, params.page_size).await;
    handle_result(result.map(|v| {
        serde_json::from_value::<Vec<Product>>(v)
            .unwrap_or_default()
            .into_iter()
            .map(ApiProduct::from)
            .collect()
    })).await
}

async fn api_get_product(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiProduct> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    let products = db.get_products(None, None, None).await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiResponse::err(&e.to_string()))))?;
    
    let product = serde_json::from_value::<Vec<Product>>(products)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiResponse::err(&e.to_string()))))?
        .into_iter()
        .find(|p| p.id == Some(id))
        .ok_or_else(|| (StatusCode::NOT_FOUND, Json(ApiResponse::err("Product not found"))))?;
    
    Ok(Json(ApiResponse::ok(ApiProduct::from(product))))
}

async fn api_create_product(
    State(state): State<ApiState>,
    Json(payload): Json<CreateProductRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiProduct> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let name = payload.name.clone();
    let description = payload.description.clone();
    let category = payload.category.clone();
    let sku = payload.sku.clone();
    let unit_price = payload.unit_price.clone();
    let cost_price = payload.cost_price.clone();
    let item_type = payload.item_type.clone();
    let supplier_name = payload.supplier_name.clone();
    
    let product = Product {
        id: None,
        name,
        description,
        category,
        sku,
        current_quantity: payload.current_quantity,
        minimum_quantity: payload.minimum_quantity,
        reorder_quantity: payload.reorder_quantity,
        unit_price,
        cost_price,
        item_type,
        supplier_name,
        is_active: payload.is_active,
        created_at: None,
        updated_at: None,
    };
    
    let id = db.add_product(product).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(ApiProduct {
        id: id as i32,
        name: payload.name,
        description: payload.description,
        category: payload.category,
        sku: payload.sku,
        current_quantity: payload.current_quantity,
        minimum_quantity: payload.minimum_quantity,
        reorder_quantity: payload.reorder_quantity,
        unit_price: payload.unit_price,
        cost_price: payload.cost_price,
        item_type: payload.item_type,
        supplier_name: payload.supplier_name,
        is_active: payload.is_active,
    })))
}

async fn api_update_product(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    Json(payload): Json<UpdateProductRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiProduct> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let products = db.get_products(None, None, None).await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiResponse::err(&e.to_string()))))?;
    
    let existing = serde_json::from_value::<Vec<Product>>(products)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiResponse::err(&e.to_string()))))?
        .into_iter()
        .find(|p| p.id == Some(id))
        .ok_or_else(|| (StatusCode::NOT_FOUND, Json(ApiResponse::err("Product not found"))))?;
    
    let product = Product {
        id: Some(id),
        name: payload.name.unwrap_or(existing.name),
        description: payload.description.or(existing.description),
        category: payload.category.unwrap_or(existing.category),
        sku: payload.sku.or(existing.sku),
        current_quantity: payload.current_quantity.unwrap_or(existing.current_quantity),
        minimum_quantity: payload.minimum_quantity.unwrap_or(existing.minimum_quantity),
        reorder_quantity: payload.reorder_quantity.unwrap_or(existing.reorder_quantity),
        unit_price: payload.unit_price.unwrap_or(existing.unit_price),
        cost_price: payload.cost_price.or(existing.cost_price),
        item_type: payload.item_type.unwrap_or(existing.item_type),
        supplier_name: payload.supplier_name.or(existing.supplier_name),
        is_active: payload.is_active.unwrap_or(existing.is_active),
        created_at: existing.created_at,
        updated_at: None,
    };
    
    db.update_product(product.clone()).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(ApiProduct::from(product))))
}

async fn api_delete_product(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    headers: axum::http::HeaderMap,
) -> ApiResult<()> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    db.delete_product(id).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(())))
}

// --- Employee Endpoints ---

async fn api_get_employees(
    State(state): State<ApiState>,
    headers: axum::http::HeaderMap,
) -> ApiResult<Vec<ApiEmployee>> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    let result = db.get_employees().await;
    handle_result(result.map(|employees| {
        employees.into_iter().map(ApiEmployee::from).collect()
    })).await
}

async fn api_create_employee(
    State(state): State<ApiState>,
    Json(payload): Json<CreateEmployeeRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiEmployee> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let employee_id = payload.employee_id.clone();
    let first_name = payload.first_name.clone();
    let last_name = payload.last_name.clone();
    let email = payload.email.clone();
    let phone = payload.phone.clone();
    let role = payload.role.clone();
    let department = payload.department.clone();
    let position = payload.position.clone();
    let hire_date = payload.hire_date.clone();
    let status = payload.status.clone();
    
    let employee = Employee {
        id: None,
        employee_id,
        first_name,
        last_name,
        full_name: None,
        email,
        phone,
        role,
        department,
        position,
        manager_id: payload.manager_id,
        hire_date,
        salary: payload.salary,
        hourly_cost: payload.hourly_cost,
        status,
        created_at: None,
        updated_at: None,
    };
    
    let id = db.add_employee(employee).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(ApiEmployee {
        id: id as i32,
        first_name: payload.first_name,
        last_name: payload.last_name,
        email: payload.email,
        phone: payload.phone,
        position: payload.position,
        hourly_rate: payload.hourly_cost,
        is_active: true,
    })))
}

async fn api_update_employee(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    Json(payload): Json<UpdateEmployeeRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiEmployee> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let employees = db.get_employees().await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiResponse::err(&e.to_string()))))?;
    
    let existing = employees.into_iter()
        .find(|e| e.id == Some(id))
        .ok_or_else(|| (StatusCode::NOT_FOUND, Json(ApiResponse::err("Employee not found"))))?;
    
    let employee = Employee {
        id: Some(id),
        employee_id: existing.employee_id,
        first_name: payload.first_name.unwrap_or(existing.first_name),
        last_name: payload.last_name.unwrap_or(existing.last_name),
        full_name: existing.full_name,
        email: payload.email.or(existing.email),
        phone: payload.phone.or(existing.phone),
        role: payload.role.unwrap_or(existing.role),
        department: payload.department.or(existing.department),
        position: payload.position.or(existing.position),
        manager_id: payload.manager_id.or(existing.manager_id),
        hire_date: payload.hire_date.or(existing.hire_date),
        salary: payload.salary.or(existing.salary),
        hourly_cost: payload.hourly_cost.or(existing.hourly_cost),
        status: payload.status.unwrap_or(existing.status),
        created_at: existing.created_at,
        updated_at: None,
    };
    
    db.update_employee(employee.clone()).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(ApiEmployee::from(employee))))
}

async fn api_delete_employee(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    headers: axum::http::HeaderMap,
) -> ApiResult<()> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    db.delete_employee(id).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(())))
}

// --- Task Endpoints ---

async fn api_get_tasks(
    State(state): State<ApiState>,
    headers: axum::http::HeaderMap,
) -> ApiResult<Vec<ApiTask>> {
    let user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    if user.role != "CEO" && user.role != "Manager" {
        if let Some(employee) = db.get_employee_by_email(user.email.clone()).await.ok().flatten() {
            if let Some(emp_id) = employee.id {
                let result = db.get_tasks_by_employee(emp_id).await;
                return handle_result(result.map(|tasks| {
                    tasks.into_iter().map(ApiTask::from).collect()
                })).await;
            }
        }
        return Ok(Json(ApiResponse::ok(vec![])));
    }
    
    let result = db.get_tasks().await;
    handle_result(result.map(|tasks| {
        tasks.into_iter().map(ApiTask::from).collect()
    })).await
}

async fn api_create_task(
    State(state): State<ApiState>,
    Json(payload): Json<CreateTaskRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiTask> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let title = payload.title.clone();
    let description = payload.description.clone();
    let status = payload.status.clone();
    let priority = payload.priority.clone();
    let due_date = payload.due_date.clone();
    
    let task = Task {
        id: None,
        employee_id: payload.employee_id,
        title,
        description,
        due_date,
        status,
        priority,
        assigned_date: None,
        completed_date: None,
    };
    
    let id = db.add_task(task).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(ApiTask {
        id: id as i32,
        title: payload.title,
        description: payload.description,
        status: payload.status,
        priority: payload.priority,
        due_date: payload.due_date,
        employee_id: payload.employee_id,
    })))
}

async fn api_update_task(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    Json(payload): Json<UpdateTaskRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiTask> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let tasks = db.get_tasks().await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiResponse::err(&e.to_string()))))?;
    
    let existing = tasks.into_iter()
        .find(|t| t.id == Some(id))
        .ok_or_else(|| (StatusCode::NOT_FOUND, Json(ApiResponse::err("Task not found"))))?;
    
    let task = Task {
        id: Some(id),
        employee_id: payload.employee_id.or(existing.employee_id),
        title: payload.title.unwrap_or(existing.title),
        description: payload.description.or(existing.description),
        due_date: payload.due_date.or(existing.due_date),
        status: payload.status.unwrap_or(existing.status),
        priority: payload.priority.unwrap_or(existing.priority),
        assigned_date: existing.assigned_date,
        completed_date: existing.completed_date,
    };
    
    db.update_task(task.clone()).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(ApiTask::from(task))))
}

async fn api_delete_task(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    headers: axum::http::HeaderMap,
) -> ApiResult<()> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    db.delete_task(id).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(())))
}

// --- Project Endpoints ---

async fn api_get_projects(
    State(state): State<ApiState>,
    headers: axum::http::HeaderMap,
) -> ApiResult<Vec<ApiProject>> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    let result = db.get_projects().await;
    handle_result(result.map(|projects| {
        projects.into_iter().map(ApiProject::from).collect()
    })).await
}

async fn api_create_project(
    State(state): State<ApiState>,
    Json(payload): Json<CreateProjectRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiProject> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let name = payload.name.clone();
    let description = payload.description.clone();
    let start_date = payload.start_date.clone();
    let end_date = payload.end_date.clone();
    let status = payload.status.clone();
    let budget = payload.budget.clone();
    
    let project = Project {
        id: None,
        name,
        description,
        start_date,
        end_date,
        status,
        manager_id: payload.manager_id,
        client_id: payload.client_id,
    };
    
    let id = db.add_project(project).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(ApiProject {
        id: id as i32,
        name: payload.name,
        description: payload.description,
        status: payload.status,
        start_date: payload.start_date,
        end_date: payload.end_date,
        budget: payload.budget,
    })))
}

async fn api_update_project(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    Json(payload): Json<UpdateProjectRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiProject> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let projects = db.get_projects().await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiResponse::err(&e.to_string()))))?;
    
    let existing = projects.into_iter()
        .find(|p| p.id == Some(id))
        .ok_or_else(|| (StatusCode::NOT_FOUND, Json(ApiResponse::err("Project not found"))))?;
    
    let project = Project {
        id: Some(id),
        name: payload.name.unwrap_or(existing.name),
        description: payload.description.or(existing.description),
        start_date: payload.start_date.or(existing.start_date),
        end_date: payload.end_date.or(existing.end_date),
        status: payload.status.unwrap_or(existing.status),
        manager_id: payload.manager_id.or(existing.manager_id),
        client_id: payload.client_id.or(existing.client_id),
    };
    
    db.update_project(project.clone()).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(ApiProject {
        id,
        name: project.name,
        description: project.description,
        status: project.status,
        start_date: project.start_date,
        end_date: project.end_date,
        budget: payload.budget,
    })))
}

async fn api_delete_project(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    headers: axum::http::HeaderMap,
) -> ApiResult<()> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    db.delete_project(id).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(())))
}

// --- Service Endpoints ---

async fn api_get_services(
    State(state): State<ApiState>,
    headers: axum::http::HeaderMap,
) -> ApiResult<Vec<ApiService>> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    let result = db.get_services().await;
    handle_result(result.map(|services| {
        services.into_iter().map(ApiService::from).collect()
    })).await
}

async fn api_create_service(
    State(state): State<ApiState>,
    Json(payload): Json<CreateServiceRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiService> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let service_code = payload.service_code.clone();
    let name = payload.name.clone();
    let description = payload.description.clone();
    let category = payload.category.clone();
    let unit_price = payload.unit_price.clone();
    let flat_price = payload.flat_price.clone();
    let billing_type = payload.billing_type.clone();
    let sla_terms = payload.sla_terms.clone();
    
    let service = Service {
        id: None,
        service_code,
        name,
        description,
        category,
        unit_price,
        flat_price,
        billing_type,
        estimated_hours: payload.estimated_hours,
        typical_duration: payload.typical_duration,
        duration_unit: payload.duration_unit,
        sla_terms,
        is_active: payload.is_active,
        created_at: None,
        updated_at: None,
    };
    
    let id = db.add_service(service).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(ApiService {
        id: id as i32,
        name: payload.name,
        description: payload.description,
        category: payload.category,
        unit_price: payload.unit_price,
        is_active: payload.is_active,
    })))
}

async fn api_update_service(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    Json(payload): Json<UpdateServiceRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiService> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let services = db.get_services().await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiResponse::err(&e.to_string()))))?;
    
    let existing = services.into_iter()
        .find(|s| s.id == Some(id))
        .ok_or_else(|| (StatusCode::NOT_FOUND, Json(ApiResponse::err("Service not found"))))?;
    
    let service = Service {
        id: Some(id),
        service_code: payload.service_code.or(existing.service_code),
        name: payload.name.unwrap_or(existing.name),
        description: payload.description.or(existing.description),
        category: payload.category.unwrap_or(existing.category),
        unit_price: payload.unit_price.unwrap_or(existing.unit_price),
        flat_price: payload.flat_price.or(existing.flat_price),
        billing_type: payload.billing_type.unwrap_or(existing.billing_type),
        estimated_hours: payload.estimated_hours.or(existing.estimated_hours),
        typical_duration: payload.typical_duration.or(existing.typical_duration),
        duration_unit: payload.duration_unit.or(existing.duration_unit),
        sla_terms: payload.sla_terms.or(existing.sla_terms),
        is_active: payload.is_active.unwrap_or(existing.is_active),
        created_at: existing.created_at,
        updated_at: None,
    };
    
    db.update_service(service.clone()).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(ApiService::from(service))))
}

async fn api_delete_service(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    headers: axum::http::HeaderMap,
) -> ApiResult<()> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    db.delete_service(id).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(())))
}

// --- Supplier Endpoints ---

async fn api_get_suppliers(
    State(state): State<ApiState>,
    headers: axum::http::HeaderMap,
) -> ApiResult<Vec<ApiSupplier>> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    let result = db.get_suppliers().await;
    handle_result(result.map(|suppliers| {
        suppliers.into_iter().map(ApiSupplier::from).collect()
    })).await
}

async fn api_create_supplier(
    State(state): State<ApiState>,
    Json(payload): Json<CreateSupplierRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiSupplier> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let name = payload.name.clone();
    let email = payload.email.clone();
    let order_email = payload.order_email.clone();
    let phone = payload.phone.clone();
    let contact_person = payload.contact_person.clone();
    let address = payload.address.clone();
    
    let supplier = Supplier {
        id: None,
        name,
        email,
        order_email,
        phone,
        contact_person,
        address,
        is_active: payload.is_active,
        created_at: None,
        updated_at: None,
    };
    
    let id = db.add_supplier(supplier).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(ApiSupplier {
        id: id as i32,
        name: payload.name,
        email: payload.email,
        order_email: payload.order_email,
        phone: payload.phone,
        contact_person: payload.contact_person,
        address: payload.address,
        is_active: payload.is_active,
    })))
}

async fn api_update_supplier(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    Json(payload): Json<UpdateSupplierRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiSupplier> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let suppliers = db.get_suppliers().await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiResponse::err(&e.to_string()))))?;
    
    let existing = suppliers.into_iter()
        .find(|s| s.id == Some(id))
        .ok_or_else(|| (StatusCode::NOT_FOUND, Json(ApiResponse::err("Supplier not found"))))?;
    
    let supplier = Supplier {
        id: Some(id),
        name: payload.name.unwrap_or(existing.name),
        email: payload.email.or(existing.email),
        order_email: payload.order_email.or(existing.order_email),
        phone: payload.phone.or(existing.phone),
        contact_person: payload.contact_person.or(existing.contact_person),
        address: payload.address.or(existing.address),
        is_active: payload.is_active.unwrap_or(existing.is_active),
        created_at: existing.created_at,
        updated_at: None,
    };
    
    db.update_supplier(supplier.clone()).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(ApiSupplier::from(supplier))))
}

async fn api_delete_supplier(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    headers: axum::http::HeaderMap,
) -> ApiResult<()> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    db.delete_supplier(id).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(())))
}

// --- Client Endpoints ---

async fn api_get_clients(
    State(state): State<ApiState>,
    headers: axum::http::HeaderMap,
) -> ApiResult<Vec<ApiClient>> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    let result = db.get_clients().await;
    handle_result(result.map(|clients| {
        clients.into_iter().map(ApiClient::from).collect()
    })).await
}

async fn api_create_client(
    State(state): State<ApiState>,
    Json(payload): Json<CreateClientRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiClient> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let company_name = payload.company_name.clone();
    let contact_name = payload.contact_name.clone();
    let email = payload.email.clone();
    let phone = payload.phone.clone();
    let address = payload.address.clone();
    let industry = payload.industry.clone();
    let status = payload.status.clone();
    let payment_terms = payload.payment_terms.clone();
    let credit_limit = payload.credit_limit.clone();
    let tax_id = payload.tax_id.clone();
    let notes = payload.notes.clone();
    let annual_contract_value = payload.annual_contract_value.clone();
    let primary_products_purchased = payload.primary_products_purchased.clone();
    let primary_product_ids = payload.primary_product_ids.clone();
    
    let client = Client {
        id: None,
        company_name,
        contact_name,
        email,
        phone,
        address,
        industry,
        status,
        payment_terms,
        credit_limit,
        tax_id,
        notes,
        annual_contract_value,
        primary_products_purchased,
        primary_product_ids,
        subscribed_service_ids: None,
        is_active: payload.is_active,
        created_at: None,
        updated_at: None,
    };
    
    let id = db.add_client(client).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(ApiClient {
        id: id as i32,
        company_name: payload.company_name,
        contact_name: payload.contact_name,
        email: payload.email,
        phone: payload.phone,
        address: payload.address,
        industry: payload.industry,
        status: payload.status,
        payment_terms: payload.payment_terms,
        credit_limit: payload.credit_limit,
        tax_id: payload.tax_id,
        notes: payload.notes,
        annual_contract_value: payload.annual_contract_value,
        primary_products_purchased: payload.primary_products_purchased,
        primary_product_ids: payload.primary_product_ids,
        subscribed_service_ids: payload.subscribed_service_ids,
        is_active: payload.is_active,
    })))
}

async fn api_update_client(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    Json(payload): Json<UpdateClientRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiClient> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let clients = db.get_clients().await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiResponse::err(&e.to_string()))))?;
    
    let existing = clients.into_iter()
        .find(|c| c.id == Some(id))
        .ok_or_else(|| (StatusCode::NOT_FOUND, Json(ApiResponse::err("Client not found"))))?;
    
    let client = Client {
        id: Some(id),
        company_name: payload.company_name.unwrap_or(existing.company_name),
        contact_name: payload.contact_name.unwrap_or(existing.contact_name),
        email: payload.email.unwrap_or(existing.email),
        phone: payload.phone.or(existing.phone),
        address: payload.address.or(existing.address),
        industry: payload.industry.or(existing.industry),
        status: payload.status.unwrap_or(existing.status),
        payment_terms: payload.payment_terms.or(existing.payment_terms),
        credit_limit: payload.credit_limit.or(existing.credit_limit),
        tax_id: payload.tax_id.or(existing.tax_id),
        notes: payload.notes.or(existing.notes),
        annual_contract_value: payload.annual_contract_value.or(existing.annual_contract_value),
        primary_products_purchased: payload.primary_products_purchased.or(existing.primary_products_purchased),
        primary_product_ids: payload.primary_product_ids.or(existing.primary_product_ids),
        subscribed_service_ids: existing.subscribed_service_ids,
        is_active: payload.is_active.unwrap_or(existing.is_active),
        created_at: existing.created_at,
        updated_at: None,
    };
    
    db.update_client(client.clone()).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(ApiClient::from(client))))
}

async fn api_delete_client(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    headers: axum::http::HeaderMap,
) -> ApiResult<()> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    db.delete_client(id).await
        .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(())))
}

// --- Time Entry Endpoints ---

async fn api_get_time_entries(
    State(state): State<ApiState>,
    headers: axum::http::HeaderMap,
) -> ApiResult<Vec<ApiTimeEntry>> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    let result = db.get_time_entries(None, None, None).await;
    handle_result(result.map(|entries| {
        entries.into_iter().map(|e| ApiTimeEntry {
            id: e.id.unwrap_or(0),
            employee_id: e.employee_id.unwrap_or(0),
            employee_name: None,
            clock_in: e.start_time,
            clock_out: e.end_time,
            notes: Some(e.description),
        }).collect()
    })).await
}

pub async fn api_clock_in(
    State(state): State<ApiState>,
    Json(payload): Json<CreateTimeEntryRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiTimeEntry> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let _attendance = _Attendance {
        id: None,
        employee_id: Some(payload.employee_id),
        check_in: chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
        check_out: None,
        status: "Present".to_string(),
        notes: None,
    };
    
    // let id = db.clock_in(attendance).await
    //     .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    let id = 0;
    
    Ok(Json(ApiResponse::ok(ApiTimeEntry {
        id: id as i32,
        employee_id: payload.employee_id,
        employee_name: None,
        clock_in: chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
        clock_out: None,
        notes: None,
    })))
}

pub async fn api_clock_out(
    State(state): State<ApiState>,
    Path(id): Path<i32>,
    Json(payload): Json<UpdateTimeEntryRequest>,
    headers: axum::http::HeaderMap,
) -> ApiResult<ApiTimeEntry> {
    let _user = verify_api_token(State(state.clone()), headers).await?;
    
    let db = state.db.read().await;
    
    let now = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    
    let _attendance = _Attendance {
        id: Some(id),
        employee_id: None,
        check_in: String::new(),
        check_out: Some(now.clone()),
        status: String::new(),
        notes: None,
    };
    
    // db.clock_out(attendance).await
    //     .map_err(|e| (StatusCode::BAD_REQUEST, Json(ApiResponse::err(&e.to_string()))))?;
    
    Ok(Json(ApiResponse::ok(ApiTimeEntry {
        id,
        employee_id: 0,
        employee_name: None,
        clock_in: String::new(),
        clock_out: Some(now),
        notes: None,
    })))
}

// --- Health Check ---

async fn api_health() -> Json<serde_json::Value> {
    Json(serde_json::json!({
        "status": "healthy",
        "service": "The Planning Bord API",
        "version": "1.0.0"
    }))
}

pub fn create_router(state: ApiState) -> Router {
    Router::new()
        .route("/health", get(api_health))
        .route("/api/auth/login", post(api_login))
        .route("/api/auth/logout", post(api_logout))
        .route("/api/auth/api-key", post(api_auth_api_key))
        .route("/api/auth/me", get(api_me))
        .route("/api/products", get(api_get_products))
        .route("/api/products/:id", get(api_get_product))
        .route("/api/products", post(api_create_product))
        .route("/api/products/:id", put(api_update_product))
        .route("/api/products/:id", delete(api_delete_product))
        .route("/api/employees", get(api_get_employees))
        .route("/api/employees", post(api_create_employee))
        .route("/api/employees/:id", put(api_update_employee))
        .route("/api/employees/:id", delete(api_delete_employee))
        .route("/api/tasks", get(api_get_tasks))
        .route("/api/tasks", post(api_create_task))
        .route("/api/tasks/:id", put(api_update_task))
        .route("/api/tasks/:id", delete(api_delete_task))
        .route("/api/projects", get(api_get_projects))
        .route("/api/projects", post(api_create_project))
        .route("/api/projects/:id", put(api_update_project))
        .route("/api/projects/:id", delete(api_delete_project))
        .route("/api/services", get(api_get_services))
        .route("/api/services", post(api_create_service))
        .route("/api/services/:id", put(api_update_service))
        .route("/api/services/:id", delete(api_delete_service))
        .route("/api/suppliers", get(api_get_suppliers))
        .route("/api/suppliers", post(api_create_supplier))
        .route("/api/suppliers/:id", put(api_update_supplier))
        .route("/api/suppliers/:id", delete(api_delete_supplier))
        .route("/api/clients", get(api_get_clients))
        .route("/api/clients", post(api_create_client))
        .route("/api/clients/:id", put(api_update_client))
        .route("/api/clients/:id", delete(api_delete_client))
        .route("/api/time-entries", get(api_get_time_entries))
        .route("/api/time-entries/clock-in", post(api_clock_in))
        .route("/api/time-entries/:id/clock-out", put(api_clock_out))
        .with_state(state)
}
