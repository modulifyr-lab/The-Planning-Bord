#[cfg(test)]
mod tests {
    use the_planning_bord_lib::db::{Database, PostgresDatabase, postgres_init};
    use the_planning_bord_lib::models::{
        Workflow, WorkflowTrigger, WorkflowAction, WorkflowExecution,
        ApprovalChain, ApprovalStep, ApprovalRequest,
        ScheduledTask, NotificationTemplate, Comment, ActivityFeedItem
    };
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
    async fn test_workflow_crud() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_workflow_crud: DATABASE_URL not set");
                return;
            }
        };

        let workflow = Workflow {
            id: None,
            name: "Test Workflow".to_string(),
            description: Some("Test workflow description".to_string()),
            entity_type: "task".to_string(),
            is_active: true,
            created_by: None,
            created_at: None,
            updated_at: None,
        };

        let id = db.add_workflow(workflow).await.expect("Failed to create workflow");
        assert!(id > 0);

        let workflows = db.get_workflows().await.expect("Failed to get workflows");
        assert!(!workflows.is_empty());

        let mut workflow_to_update = workflows.into_iter().find(|w| w.id == Some(id as i32)).unwrap();
        workflow_to_update.is_active = false;
        db.update_workflow(workflow_to_update).await.expect("Failed to update workflow");

        db.delete_workflow(id as i32).await.expect("Failed to delete workflow");
    }

    #[tokio::test]
    async fn test_workflow_trigger_action() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_workflow_trigger_action: DATABASE_URL not set");
                return;
            }
        };

        let workflow = Workflow {
            id: None,
            name: "Trigger Test Workflow".to_string(),
            description: None,
            entity_type: "task".to_string(),
            is_active: true,
            created_by: None,
            created_at: None,
            updated_at: None,
        };
        let workflow_id = db.add_workflow(workflow).await.expect("Failed to create workflow");

        let trigger = WorkflowTrigger {
            id: None,
            workflow_id: workflow_id as i32,
            trigger_type: "event".to_string(),
            event_type: Some("task_created".to_string()),
            schedule_cron: None,
            conditions: None,
            is_active: true,
        };
        let trigger_id = db.add_workflow_trigger(trigger).await.expect("Failed to add trigger");
        assert!(trigger_id > 0);

        let triggers = db.get_workflow_triggers(workflow_id as i32).await.expect("Failed to get triggers");
        assert!(!triggers.is_empty());

        let action = WorkflowAction {
            id: None,
            workflow_id: workflow_id as i32,
            action_order: 1,
            action_type: "send_notification".to_string(),
            config_json: r#"{"title": "New Task", "message": "A task was created"}"#.to_string(),
            retry_count: 3,
            timeout_seconds: 30,
        };
        let action_id = db.add_workflow_action(action).await.expect("Failed to add action");
        assert!(action_id > 0);

        let actions = db.get_workflow_actions(workflow_id as i32).await.expect("Failed to get actions");
        assert!(!actions.is_empty());

        db.delete_workflow_trigger(trigger_id as i32).await.expect("Failed to delete trigger");
        db.delete_workflow_action(action_id as i32).await.expect("Failed to delete action");
        db.delete_workflow(workflow_id as i32).await.expect("Failed to delete workflow");
    }

    #[tokio::test]
    async fn test_approval_chain() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_approval_chain: DATABASE_URL not set");
                return;
            }
        };

        let chain = ApprovalChain {
            id: None,
            name: "Purchase Approval Chain".to_string(),
            description: Some("Approval for purchases over $1000".to_string()),
            entity_type: "purchase_order".to_string(),
            is_active: true,
            created_at: None,
        };
        let chain_id = db.add_approval_chain(chain).await.expect("Failed to create chain");
        assert!(chain_id > 0);

        let step1 = ApprovalStep {
            id: None,
            chain_id: chain_id as i32,
            step_order: 1,
            name: "Manager Approval".to_string(),
            approver_role: "Manager".to_string(),
            approver_user_id: None,
            condition_json: None,
            timeout_hours: 24,
        };
        let step1_id = db.add_approval_step(step1).await.expect("Failed to add step 1");
        
        let step2 = ApprovalStep {
            id: None,
            chain_id: chain_id as i32,
            step_order: 2,
            name: "Finance Approval".to_string(),
            approver_role: "Finance".to_string(),
            approver_user_id: None,
            condition_json: Some(r#"{"amount": {"gt": 5000}}"#.to_string()),
            timeout_hours: 48,
        };
        let step2_id = db.add_approval_step(step2).await.expect("Failed to add step 2");

        let steps = db.get_approval_steps(chain_id as i32).await.expect("Failed to get steps");
        assert_eq!(steps.len(), 2);

        db.delete_approval_step(step1_id as i32).await.expect("Failed to delete step 1");
        db.delete_approval_step(step2_id as i32).await.expect("Failed to delete step 2");
        db.delete_approval_chain(chain_id as i32).await.expect("Failed to delete chain");
    }

    #[tokio::test]
    async fn test_scheduled_task() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_scheduled_task: DATABASE_URL not set");
                return;
            }
        };

        let task = ScheduledTask {
            id: None,
            name: "Daily Backup".to_string(),
            description: Some("Backup database daily".to_string()),
            task_type: "backup".to_string(),
            cron_expression: "0 2 * * *".to_string(),
            config_json: Some(r#"{"database": "primary", "retention_days": 30}"#.to_string()),
            is_active: true,
            last_run: None,
            next_run: Some("2026-02-20 02:00:00".to_string()),
            timezone: "UTC".to_string(),
            created_by: None,
            created_at: None,
        };

        let id = db.add_scheduled_task(task).await.expect("Failed to create scheduled task");
        assert!(id > 0);

        let tasks = db.get_scheduled_tasks().await.expect("Failed to get tasks");
        assert!(!tasks.is_empty());

        let logs = db.get_scheduled_task_logs(id as i32).await.expect("Failed to get logs");

        let mut task_to_update = tasks.into_iter().find(|t| t.id == Some(id as i32)).unwrap();
        task_to_update.is_active = false;
        db.update_scheduled_task(task_to_update).await.expect("Failed to update task");

        db.delete_scheduled_task(id as i32).await.expect("Failed to delete task");
    }

    #[tokio::test]
    async fn test_notification_template() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_notification_template: DATABASE_URL not set");
                return;
            }
        };

        let template = NotificationTemplate {
            id: None,
            name: "Task Assigned".to_string(),
            template_type: "email".to_string(),
            subject: Some("New Task Assigned: {{task_title}}".to_string()),
            body_template: "Hello {{assignee_name}}, you have been assigned a new task: {{task_title}}".to_string(),
            is_active: true,
            created_at: None,
        };

        let id = db.add_notification_template(template).await.expect("Failed to create template");
        assert!(id > 0);

        let templates = db.get_notification_templates().await.expect("Failed to get templates");
        assert!(!templates.is_empty());

        db.delete_notification_template(id as i32).await.expect("Failed to delete template");
    }

    #[tokio::test]
    async fn test_comments() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_comments: DATABASE_URL not set");
                return;
            }
        };

        let comment = Comment {
            id: None,
            entity_type: "task".to_string(),
            entity_id: 1,
            author_id: Some(1),
            content: "This is a test comment".to_string(),
            parent_id: None,
            mentions: Some("[2,3]".to_string()),
            is_edited: false,
            created_at: None,
            updated_at: None,
        };

        let id = db.add_comment(comment).await.expect("Failed to add comment");
        assert!(id > 0);

        let comments = db.get_comments("task".to_string(), 1).await.expect("Failed to get comments");
        assert!(!comments.is_empty());

        let mut comment_to_update = comments.into_iter().find(|c| c.id == Some(id as i32)).unwrap();
        comment_to_update.content = "Updated comment".to_string();
        comment_to_update.is_edited = true;
        db.update_comment(comment_to_update).await.expect("Failed to update comment");

        db.delete_comment(id as i32).await.expect("Failed to delete comment");
    }

    #[tokio::test]
    async fn test_activity_feed() {
        let db = match get_db().await {
            Some(db) => db,
            None => {
                println!("Skipping test_activity_feed: DATABASE_URL not set");
                return;
            }
        };

        let activity = ActivityFeedItem {
            id: None,
            user_id: Some(1),
            user_name: Some("Admin User".to_string()),
            action: "created".to_string(),
            entity_type: "task".to_string(),
            entity_id: Some(1),
            entity_name: Some("Test Task".to_string()),
            details: None,
            ip_address: None,
            created_at: None,
        };

        db.add_activity_feed_item(activity).await.expect("Failed to add activity");

        let feed = db.get_activity_feed(None, 10).await.expect("Failed to get feed");
    }
}
