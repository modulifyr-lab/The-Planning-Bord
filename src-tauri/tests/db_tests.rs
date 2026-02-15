
#[cfg(test)]
mod tests {
    use the_planning_bord_lib::db::{Database, PostgresDatabase, postgres_init};
    use the_planning_bord_lib::models::{Tool, Project, ProjectTask};
    use std::env;

    async fn get_db() -> Option<PostgresDatabase> {
        let connection_string = env::var("DATABASE_URL").ok()?;
        if let Err(e) = postgres_init::init_db(&connection_string).await {
            println!("Failed to init DB: {}", e);
            return None;
        }
        PostgresDatabase::new(&connection_string).ok()
    }

    #[tokio::test]
    async fn test_seed_demo_data() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_seed_demo_data: DATABASE_URL not set");
                return;
            }
        };

        // We can't easily wipe the DB here without potentially destroying user data if they run this on prod.
        // So we will just run seed_demo_data and check if it succeeds and counts are > 0.
        // Real integration tests usually use a separate DB.
        
        let result = db.seed_demo_data().await;
        assert!(result.is_ok(), "Failed to seed demo data: {:?}", result.err());

        // Verify Employees
        let employees = db.get_employees().await.expect("Failed to get employees");
        assert!(!employees.is_empty(), "Employees should not be empty after seeding");

        // Verify Projects
        let projects = db.get_projects().await.expect("Failed to get projects");
        assert!(!projects.is_empty(), "Projects should not be empty after seeding");
        
        // Verify Tools (ensure at least one page of tools exists)
        let tools_json = db.get_tools(None, Some(1), Some(50)).await.expect("Failed to get tools");
        let total = tools_json.get("total").and_then(|v| v.as_i64()).unwrap_or(0);
        assert!(total > 0, "Tools should not be empty after seeding");
    }

    #[tokio::test]
    async fn test_tool_management() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_tool_management: DATABASE_URL not set");
                return;
            }
        };

        // Create a unique tool name to avoid collisions
        let tool_name = format!("Test Tool {}", chrono::Utc::now().timestamp());
        
        let new_tool = Tool {
            id: None,
            product_id: None,
            name: tool_name.clone(),
            type_name: "Testing Equipment".to_string(),
            status: "available".to_string(),
            assigned_to_employee_id: None,
            purchase_date: Some("2025-01-01".to_string()),
            condition: Some("new".to_string()),
        };

        let id = db.add_tool(new_tool).await.expect("Failed to add tool");
        assert!(id > 0);

        let tools_json = db.get_tools(None, Some(1), Some(100)).await.expect("Failed to get tools");
        let items = tools_json.get("items").and_then(|v| v.as_array()).cloned().unwrap_or_default();
        let added_tool = items.iter().find_map(|t| {
            let tid = t.get("id").and_then(|v| v.as_i64())?;
            if tid == id {
                Some(t.clone())
            } else {
                None
            }
        });
        assert!(added_tool.is_some());
        assert_eq!(added_tool.as_ref().unwrap().get("name").and_then(|v| v.as_str()).unwrap_or_default(), tool_name);

        // Update
        let mut tool_to_update = Tool {
            id: Some(id as i32),
            product_id: None,
            name: added_tool.as_ref().unwrap().get("name").and_then(|v| v.as_str()).unwrap_or_default().to_string(),
            type_name: added_tool.as_ref().unwrap().get("type_name").and_then(|v| v.as_str()).unwrap_or_default().to_string(),
            status: added_tool.as_ref().unwrap().get("status").and_then(|v| v.as_str()).unwrap_or_default().to_string(),
            assigned_to_employee_id: added_tool.as_ref().unwrap().get("assigned_to_employee_id").and_then(|v| v.as_i64()).map(|v| v as i32),
            purchase_date: added_tool.as_ref().unwrap().get("purchase_date").and_then(|v| v.as_str()).map(|s| s.to_string()),
            condition: Some("used".to_string()),
        };
        db.update_tool(tool_to_update).await.expect("Failed to update tool");

        // Delete
        db.delete_tool(id as i32).await.expect("Failed to delete tool");
        
        let tools_after = db.get_tools(None, Some(1), Some(100)).await.expect("Failed to get tools");
        let items_after = tools_after.get("items").and_then(|v| v.as_array()).cloned().unwrap_or_default();
        assert!(items_after.iter().find(|t| t.get("id").and_then(|v| v.as_i64()) == Some(id)).is_none());
    }

    #[tokio::test]
    async fn test_project_management() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_project_management: DATABASE_URL not set");
                return;
            }
        };

        let project_name = format!("Test Project {}", chrono::Utc::now().timestamp());
        
        let new_project = Project {
            id: None,
            name: project_name.clone(),
            description: Some("Test Desc".to_string()),
            start_date: Some("2025-01-01".to_string()),
            end_date: Some("2025-12-31".to_string()),
            status: "planning".to_string(),
            manager_id: None,
            client_id: None,
        };

        let pid = db.add_project(new_project).await.expect("Failed to add project");
        
        // Add Task
        let task_name = format!("Test Task {}", chrono::Utc::now().timestamp());
        let new_task = ProjectTask {
            id: None,
            project_id: Some(pid as i32),
            name: task_name,
            description: Some("Desc".to_string()),
            assigned_to: None,
            status: "todo".to_string(),
            priority: "medium".to_string(),
            start_date: None,
            due_date: None,
            parent_task_id: None,
            dependencies_json: None,
        };

        let tid = db.add_project_task(new_task).await.expect("Failed to add project task");
        assert!(tid > 0);

        // Assign Employee (Need an employee first)
        let employees = db.get_employees().await.expect("Failed to get employees");
        if let Some(emp) = employees.first() {
            let eid = emp.id.unwrap();
            db.assign_project_employee(pid as i32, eid, "Member".to_string()).await.expect("Failed to assign employee");
            
            let assignments = db.get_project_assignments(pid as i32).await.expect("Failed to get assignments");
            assert!(assignments.iter().any(|a| a.employee_id == eid));
        }

        // Clean up
        db.delete_project(pid as i32).await.expect("Failed to delete project");
    }
}
