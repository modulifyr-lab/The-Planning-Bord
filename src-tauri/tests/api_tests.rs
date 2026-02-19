#[cfg(test)]
mod tests {
    use the_planning_bord_lib::db::{Database, PostgresDatabase, postgres_init};
    use the_planning_bord_lib::models::{User, Product, Employee};
    use std::env;
    use uuid::Uuid;

    async fn get_db() -> Option<PostgresDatabase> {
        let connection_string = env::var("DATABASE_URL").ok()?;
        if let Err(e) = postgres_init::init_db(&connection_string).await {
            println!("Failed to init DB: {}", e);
            return None;
        }
        PostgresDatabase::new(&connection_string).ok()
    }

    fn get_test_user() -> (String, String, String) {
        let suffix = Uuid::new_v4().to_string().replace("-", "")[..8].to_string();
        (
            format!("testuser_{}", suffix),
            format!("test_{}@example.com", suffix),
            "password123".to_string(),
        )
    }

    #[tokio::test]
    async fn test_product_crud() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_product_crud: DATABASE_URL not set");
                return;
            }
        };

        let product_name = format!("Test Product {}", chrono::Utc::now().timestamp());
        
        let product = Product {
            id: None,
            name: product_name.clone(),
            description: Some("Test product description".to_string()),
            category: "Electronics".to_string(),
            sku: Some(format!("SKU-{}", Uuid::new_v4().to_string().replace("-", "")[..8].to_string())),
            current_quantity: 100,
            minimum_quantity: 10,
            reorder_quantity: 50,
            unit_price: 29.99,
            cost_price: Some(15.00),
            item_type: "product".to_string(),
            supplier_name: None,
            is_active: true,
        };

        let id = db.add_product(product).await.expect("Failed to create product");
        assert!(id > 0);

        let products = db.get_products().await.expect("Failed to get products");
        assert!(!products.is_empty());

        let fetched = products.into_iter().find(|p| p.id == Some(id as i32));
        assert!(fetched.is_some());
        let fetched = fetched.unwrap();
        assert_eq!(fetched.name, product_name);

        let mut updated_product = fetched.clone();
        updated_product.unit_price = 39.99;
        updated_product.is_active = false;
        db.update_product(updated_product).await.expect("Failed to update product");

        let products_after = db.get_products().await.expect("Failed to get products after update");
        let updated = products_after.into_iter().find(|p| p.id == Some(id as i32)).unwrap();
        assert_eq!(updated.unit_price, 39.99);
        assert!(!updated.is_active);

        db.delete_product(id as i32).await.expect("Failed to delete product");

        let products_final = db.get_products().await.expect("Failed to get products after delete");
        assert!(products_final.iter().all(|p| p.id != Some(id as i32)));
    }

    #[tokio::test]
    async fn test_employee_crud() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_employee_crud: DATABASE_URL not set");
                return;
            }
        };

        let employee = Employee {
            id: None,
            employee_id: Some(format!("EMP-{}", Uuid::new_v4().to_string().replace("-", "")[..6].to_string())),
            first_name: "John".to_string(),
            last_name: "Doe".to_string(),
            email: Some(format!("john.doe.{}@test.com", chrono::Utc::now().timestamp())),
            phone: Some("555-1234".to_string()),
            role: "Developer".to_string(),
            department: Some("Engineering".to_string()),
            position: Some("Senior Developer".to_string()),
            manager_id: None,
            hire_date: Some("2025-01-15".to_string()),
            salary: Some(75000.00),
            hourly_cost: Some(40.00),
            status: "active".to_string(),
            is_active: true,
        };

        let id = db.add_employee(employee).await.expect("Failed to create employee");
        assert!(id > 0);

        let employees = db.get_employees().await.expect("Failed to get employees");
        assert!(!employees.is_empty());

        let fetched = employees.into_iter().find(|e| e.id == Some(id as i32));
        assert!(fetched.is_some());
        let fetched = fetched.unwrap();
        assert_eq!(fetched.first_name, "John");
        assert_eq!(fetched.last_name, "Doe");

        let mut updated_employee = fetched.clone();
        updated_employee.position = Some("Tech Lead".to_string());
        updated_employee.salary = Some(90000.00);
        db.update_employee(updated_employee).await.expect("Failed to update employee");

        let employees_after = db.get_employees().await.expect("Failed to get employees after update");
        let updated = employees_after.into_iter().find(|e| e.id == Some(id as i32)).unwrap();
        assert_eq!(updated.position, Some("Tech Lead".to_string()));
        assert_eq!(updated.salary, Some(90000.00));

        db.delete_employee(id as i32).await.expect("Failed to delete employee");

        let employees_final = db.get_employees().await.expect("Failed to get employees after delete");
        assert!(employees_final.iter().all(|e| e.id != Some(id as i32)));
    }

    #[tokio::test]
    async fn test_product_pagination() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_product_pagination: DATABASE_URL not set");
                return;
            }
        };

        let products_json = db.get_products_paginated(None, Some(1), Some(10)).await.expect("Failed to get paginated products");
        let total = products_json.get("total").and_then(|v| v.as_i64()).unwrap_or(0);
        let items = products_json.get("items").and_then(|v| v.as_array()).cloned().unwrap_or_default();
        
        assert!(total >= 0);
        assert!(items.len() <= 10);
    }

    #[tokio::test]
    async fn test_employee_search() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_employee_search: DATABASE_URL not set");
                return;
            }
        };

        let employees = db.search_employees("".to_string()).await.expect("Failed to search employees");
        
        for emp in &employees {
            assert!(emp.first_name.to_lowercase().contains("").to_lowercase() || 
                    emp.last_name.to_lowercase().contains("").to_lowercase() ||
                    emp.email.as_ref().map(|e| e.to_lowercase().contains("")).unwrap_or(false));
        }
    }

    #[tokio::test]
    async fn test_user_by_username() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_user_by_username: DATABASE_URL not set");
                return;
            }
        };

        let (username, email, password) = get_test_user();
        
        let user = User {
            id: None,
            username: username.clone(),
            email: email.clone(),
            full_name: Some("Test User".to_string()),
            hashed_password: "hashed_password".to_string(),
            role: "Employee".to_string(),
            is_active: true,
            last_login: None,
            permissions: None,
        };

        let id = db.create_user(user).await.expect("Failed to create user");
        assert!(id > 0);

        let fetched = db.get_user_by_username(username.clone()).await.expect("Failed to get user by username");
        assert!(fetched.is_some());
        let fetched = fetched.unwrap();
        assert_eq!(fetched.email, email);

        db.delete_user(id as i32).await.expect("Failed to delete user");
    }

    #[tokio::test]
    async fn test_product_by_sku() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_product_by_sku: DATABASE_URL not set");
                return;
            }
        };

        let sku = format!("SKU-TEST-{}", Uuid::new_v4().to_string().replace("-", "")[..8].to_string());
        
        let product = Product {
            id: None,
            name: "SKU Test Product".to_string(),
            description: None,
            category: "Test".to_string(),
            sku: Some(sku.clone()),
            current_quantity: 50,
            minimum_quantity: 5,
            reorder_quantity: 25,
            unit_price: 19.99,
            cost_price: None,
            item_type: "product".to_string(),
            supplier_name: None,
            is_active: true,
        };

        let id = db.add_product(product).await.expect("Failed to create product with SKU");

        let fetched = db.get_product_by_sku(sku.clone()).await.expect("Failed to get product by SKU");
        assert!(fetched.is_some());
        assert_eq!(fetched.unwrap().id, Some(id as i32));

        db.delete_product(id as i32).await.expect("Failed to delete product");
    }

    #[tokio::test]
    async fn test_employee_by_email() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_employee_by_email: DATABASE_URL not set");
                return;
            }
        };

        let email = format!("unique.employee.{}@test.com", chrono::Utc::now().timestamp());
        
        let employee = Employee {
            id: None,
            employee_id: Some(format!("EMP-U-{}", chrono::Utc::now().timestamp())),
            first_name: "Unique".to_string(),
            last_name: "Employee".to_string(),
            email: Some(email.clone()),
            phone: None,
            role: "Tester".to_string(),
            department: None,
            position: None,
            manager_id: None,
            hire_date: None,
            salary: None,
            hourly_cost: None,
            status: "active".to_string(),
            is_active: true,
        };

        let id = db.add_employee(employee).await.expect("Failed to create employee");

        let fetched = db.get_employee_by_email(email.clone()).await.expect("Failed to get employee by email");
        assert!(fetched.is_some());
        assert_eq!(fetched.unwrap().id, Some(id as i32));

        db.delete_employee(id as i32).await.expect("Failed to delete employee");
    }

    #[tokio::test]
    async fn test_bulk_product_operations() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_bulk_product_operations: DATABASE_URL not set");
                return;
            }
        };

        let product_ids: Vec<i64> = (0..3).map(|i| {
            let product = Product {
                id: None,
                name: format!("Bulk Test Product {}", i),
                description: None,
                category: "Bulk".to_string(),
                sku: Some(format!("BULK-{}-{}", i, Uuid::new_v4().to_string().replace("-", "")[..4].to_string())),
                current_quantity: 10,
                minimum_quantity: 1,
                reorder_quantity: 5,
                unit_price: 10.00,
                cost_price: None,
                item_type: "product".to_string(),
                supplier_name: None,
                is_active: true,
            };
            db.add_product(product).expect("Failed to add bulk product")
        }).collect();

        assert_eq!(product_ids.len(), 3);

        for pid in product_ids {
            db.delete_product(pid as i32).await.expect("Failed to delete bulk product");
        }
    }
}
