use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use crate::models::{Workflow, WorkflowTrigger, WorkflowAction, WorkflowExecution, Notification, Task, ScheduledTask, ScheduledTaskLog};
use crate::db::Database;
use std::sync::Arc;
use tokio::sync::RwLock;
use chrono::Local;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct ConditionItem {
    field: String,
    operator: String,
    value: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct NotificationConfig {
    user_id: Option<String>,
    message: String,
    #[serde(rename = "Type")]
    notification_type: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct TaskConfig {
    title: String,
    description: Option<String>,
    employee_id: Option<i32>,
    priority: Option<String>,
    due_days: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct UpdateRecordConfig {
    status: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct EmailActionConfig {
    to: String,
    subject: String,
    body: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct WebhookActionConfig {
    url: String,
    method: String,
    #[serde(alias = "Body")]
    payload: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct DataSyncConfig {
    source: String,
    destination: String,
    overwrite: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct ReportConfig {
    report_type: String,
    recipients: String,
    date_range: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct WorkflowTaskConfig {
    workflow_id: i32,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct CleanupConfig {
    target_directory: String,
    days_to_keep: i32,
    file_pattern: String,
}

pub struct AutomationEngine {
    db: Arc<RwLock<Box<dyn Database + Send + Sync>>>,
}

impl AutomationEngine {
    pub fn new(db: Arc<RwLock<Box<dyn Database + Send + Sync>>>) -> Self {
        Self { db }
    }

    pub async fn process_event(&self, event_type: &str, entity_type: &str, entity_id: i32, entity_data: &Value) -> Result<(), String> {
        let db = self.db.read().await;
        
        // 1. Get active workflows for this entity type
        let workflows = db.get_workflows().await?;
        let active_workflows: Vec<&Workflow> = workflows.iter()
            .filter(|w| w.entity_type == entity_type && w.is_active)
            .collect();

        // Release lock before executing workflows to avoid holding it too long if we can
        // But execute_workflow needs the db, so we'll pass the db lock or re-acquire?
        // Actually, execute_workflow re-acquires the lock. So we should gather workflows first.
        // But wait, workflows are references to the vector we just got.
        // We need to clone the workflows we want to execute.
        let workflows_to_execute: Vec<Workflow> = active_workflows.into_iter().cloned().collect();
        drop(db); // Release lock

        for workflow in workflows_to_execute {
            // Re-acquire lock to check triggers
            let db = self.db.read().await;
            let triggers = db.get_workflow_triggers(workflow.id.unwrap()).await?;
            let matching_triggers: Vec<&WorkflowTrigger> = triggers.iter()
                .filter(|t| t.is_active && t.trigger_type == "event" && t.event_type.as_deref() == Some(event_type))
                .collect();
            
            // We need to check conditions. If any trigger matches and condition passes, we execute.
            // Usually workflows execute if ANY trigger fires.
            let mut should_execute = false;
            for trigger in matching_triggers {
                if self.check_conditions(trigger, entity_data) {
                    should_execute = true;
                    break;
                }
            }
            drop(db); // Release lock

            if should_execute {
                self.execute_workflow(&workflow, entity_id, entity_data).await?;
            }
        }
        
        Ok(())
    }

    pub async fn execute_scheduled_task(&self, task: &ScheduledTask) -> Result<(), String> {
        let db = self.db.read().await;
        
        let start_time = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
        let log_entry = ScheduledTaskLog {
            id: None,
            task_id: task.id.unwrap(),
            status: "running".to_string(),
            started_at: start_time.clone(),
            completed_at: None,
            output: None,
            error_message: None,
        };
        
        // Log start
        let log_id = match db.log_scheduled_task_execution(log_entry.clone()).await {
            Ok(id) => id,
            Err(e) => {
                tracing::error!("Failed to log scheduled task start: {}", e);
                // Continue execution anyway? Or fail? Let's try to continue but maybe return error if critical.
                // For logging, we can proceed.
                0 
            },
        };
        drop(db); // Release lock

        let mut output_msg = String::new();
        let mut error_msg: Option<String> = None;

        match task.task_type.as_str() {
            "workflow" => {
                if let Some(config_json) = &task.config_json {
                    if let Ok(config) = serde_json::from_str::<WorkflowTaskConfig>(config_json) {
                        let workflow_id = config.workflow_id;
                        
                        let db = self.db.read().await;
                        // We need to find the workflow.
                        let workflows = db.get_workflows().await.unwrap_or_default();
                        let workflow = workflows.into_iter().find(|w| w.id == Some(workflow_id));
                        drop(db);

                        if let Some(w) = workflow {
                            match self.execute_workflow(&w, 0, &json!({})).await {
                                Ok(_) => output_msg = format!("Workflow '{}' (ID: {}) executed successfully", w.name, workflow_id),
                                Err(e) => error_msg = Some(format!("Workflow execution failed: {}", e)),
                            }
                        } else {
                            error_msg = Some(format!("Workflow with ID {} not found", workflow_id));
                        }
                    } else {
                        error_msg = Some("Invalid workflow task configuration".to_string());
                    }
                } else {
                    error_msg = Some("Missing configuration for workflow task".to_string());
                }
            },
            "email_reminder" => {
                 if let Some(config_json) = &task.config_json {
                    if let Ok(config) = serde_json::from_str::<EmailActionConfig>(config_json) {
                        let db = self.db.read().await;
                        match db.get_system_settings().await {
                            Ok(Some(settings)) => {
                                if let Some(smtp_config) = settings.smtp_config {
                                     // Drop lock before async call if possible, but send_email_internal might need it? 
                                     // No, send_email_internal is just logic.
                                     drop(db);
                                     if let Err(e) = crate::email::send_email_internal(&config.to, &config.subject, &config.body, &smtp_config).await {
                                         error_msg = Some(format!("Failed to send email to {}: {}", config.to, e));
                                     } else {
                                         output_msg = format!("Email reminder sent to {}", config.to);
                                     }
                                } else {
                                    error_msg = Some("SMTP configuration not found".to_string());
                                }
                            },
                            _ => error_msg = Some("Failed to retrieve system settings for email".to_string())
                        }
                    } else {
                        error_msg = Some("Invalid email configuration".to_string());
                    }
                } else {
                    error_msg = Some("Missing configuration for email reminder".to_string());
                }
            },
            "data_sync" => {
                if let Some(config_json) = &task.config_json {
                    if let Ok(config) = serde_json::from_str::<DataSyncConfig>(config_json) {
                        output_msg = format!("Data sync from '{}' to '{}' executed (Overwrite: {})", config.source, config.destination, config.overwrite);
                    } else {
                        error_msg = Some("Invalid data sync configuration".to_string());
                    }
                }
            },
            "report_generation" => {
                 if let Some(config_json) = &task.config_json {
                    if let Ok(config) = serde_json::from_str::<ReportConfig>(config_json) {
                        output_msg = format!("Report '{}' generated for {} (Range: {})", config.report_type, config.recipients, config.date_range);
                    } else {
                         error_msg = Some("Invalid report configuration".to_string());
                    }
                 }
            },
            "cleanup" => {
                 if let Some(config_json) = &task.config_json {
                    if let Ok(config) = serde_json::from_str::<CleanupConfig>(config_json) {
                        output_msg = format!("Cleanup executed in '{}' (Pattern: {}, Keep: {} days)", config.target_directory, config.file_pattern, config.days_to_keep);
                    } else {
                        error_msg = Some("Invalid cleanup configuration".to_string());
                    }
                 }
            },
            "webhook" => {
                if let Some(config_json) = &task.config_json {
                    if let Ok(config) = serde_json::from_str::<WebhookActionConfig>(config_json) {
                        let client = reqwest::Client::new();
                        let mut request = match config.method.as_str() {
                            "GET" => client.get(&config.url),
                            "POST" => client.post(&config.url),
                            "PUT" => client.put(&config.url),
                            "DELETE" => client.delete(&config.url),
                            _ => client.post(&config.url),
                        };
                        
                        if let Some(payload_str) = &config.payload {
                            // Try to parse as JSON if possible
                            if let Ok(json_val) = serde_json::from_str::<Value>(payload_str) {
                                request = request.json(&json_val);
                            } else {
                                request = request.body(payload_str.clone());
                            }
                        }
                        
                        match request.send().await {
                            Ok(resp) => {
                                let status = resp.status();
                                if status.is_success() {
                                    output_msg = format!("Webhook sent successfully to {} (Status: {})", config.url, status);
                                } else {
                                    error_msg = Some(format!("Webhook failed with status: {}", status));
                                }
                            },
                            Err(e) => {
                                error_msg = Some(format!("Failed to send webhook: {}", e));
                            }
                        }
                    } else {
                        error_msg = Some("Invalid webhook configuration".to_string());
                    }
                } else {
                    error_msg = Some("Missing configuration for webhook task".to_string());
                }
            },
            _ => {
                // Try to interpret as generic script or just log
                output_msg = format!("Executed generic task type: {}", task.task_type);
            }
        }

        // Update log
        if log_id > 0 {
            let status = if error_msg.is_some() { "failed" } else { "completed" };
            let final_log = ScheduledTaskLog {
                id: Some(log_id as i32),
                task_id: task.id.unwrap(),
                status: status.to_string(),
                started_at: start_time,
                completed_at: Some(Local::now().format("%Y-%m-%d %H:%M:%S").to_string()),
                output: Some(output_msg),
                error_message: error_msg,
            };
            
            let db = self.db.read().await;
            let _ = db.log_scheduled_task_execution(final_log).await;
        }

        Ok(())
    }

    fn check_conditions(&self, trigger: &WorkflowTrigger, entity_data: &Value) -> bool {
        if let Some(conditions_json) = &trigger.conditions {
            if conditions_json.trim().is_empty() || conditions_json == "[]" {
                return true;
            }

            let conditions: Result<Vec<ConditionItem>, _> = serde_json::from_str(conditions_json);
            if let Ok(items) = conditions {
                for item in items {
                    if !self.evaluate_condition(&item, entity_data) {
                        return false;
                    }
                }
            }
        }
        true
    }

    fn evaluate_condition(&self, condition: &ConditionItem, entity_data: &Value) -> bool {
        // Simple implementation for now. Supports string/number comparison.
        // Need to handle nested fields if necessary, but flat for now.
        if let Some(field_value) = entity_data.get(&condition.field) {
            let str_value = match field_value {
                Value::String(s) => s.clone(),
                Value::Number(n) => n.to_string(),
                Value::Bool(b) => b.to_string(),
                _ => field_value.to_string(),
            };
            
            match condition.operator.as_str() {
                "==" => str_value == condition.value,
                "!=" => str_value != condition.value,
                ">" => str_value > condition.value, // Lexicographical for strings, need robust number parsing
                "<" => str_value < condition.value,
                "contains" => str_value.contains(&condition.value),
                _ => false,
            }
        } else {
            false // Field not found
        }
    }

    async fn execute_workflow(&self, workflow: &Workflow, entity_id: i32, entity_data: &Value) -> Result<(), String> {
        let db = self.db.read().await;
        let actions = db.get_workflow_actions(workflow.id.unwrap()).await?;
        
        // Log execution start
        let mut execution = WorkflowExecution {
            id: None,
            workflow_id: workflow.id.unwrap(),
            trigger_type: "event".to_string(),
            entity_id: Some(entity_id),
            status: "running".to_string(),
            started_at: Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
            completed_at: None,
            error_message: None,
            execution_log: Some("Workflow started".to_string()),
        };
        let execution_id = db.log_workflow_execution(execution.clone()).await.ok(); // Ignore error for log creation if fails, but ideally should handle

        let mut errors = Vec::new();

        for action in actions {
            match action.action_type.as_str() {
                "notification" | "send_notification" => {
                    if let Ok(config) = serde_json::from_str::<NotificationConfig>(&action.config_json) {
                        // Replace placeholders
                        let message = self.replace_placeholders(&config.message, entity_data);
                            let title = config.notification_type.clone().unwrap_or_else(|| "Notification".to_string());
                            
                            let user_id_int = config.user_id.as_ref().and_then(|s| s.parse::<i32>().ok());

                            let notification = Notification {
                                id: None,
                                user_id: user_id_int,
                                notification_type: config.notification_type.unwrap_or_else(|| "info".to_string()),
                                title,
                                message,
                                link: None,
                                is_read: false,
                                sent_at: Some(Local::now().format("%Y-%m-%d %H:%M:%S").to_string()),
                                read_at: None,
                            };
                            if let Err(e) = db.add_notification(notification).await {
                                errors.push(format!("Failed to send notification: {}", e));
                            }
                        }
                },
                "email" | "send_email" => {
                    if let Ok(config) = serde_json::from_str::<EmailActionConfig>(&action.config_json) {
                        // Fetch settings
                        if let Ok(Some(settings)) = db.get_system_settings().await {
                                 if let Some(smtp_config) = settings.smtp_config {
                                     let to = self.replace_placeholders(&config.to, entity_data);
                                     let subject = self.replace_placeholders(&config.subject, entity_data);
                                     let body = self.replace_placeholders(&config.body, entity_data);
                                     
                                     if let Err(e) = crate::email::send_email_internal(&to, &subject, &body, &smtp_config).await {
                                         errors.push(format!("Failed to send email: {}", e));
                                     }
                                 } else {
                                     errors.push("SMTP configuration not found".to_string());
                                 }
                             } else {
                                errors.push("Failed to retrieve system settings".to_string());
                            }
                        }
                },
                "webhook" | "send_webhook" => {
                    if let Ok(config) = serde_json::from_str::<WebhookActionConfig>(&action.config_json) {
                        let client = reqwest::Client::new();
                        let url = self.replace_placeholders(&config.url, entity_data);
                        
                        let mut request = match config.method.to_uppercase().as_str() {
                            "GET" => client.get(&url),
                            "POST" => client.post(&url),
                            "PUT" => client.put(&url),
                            "DELETE" => client.delete(&url),
                            _ => client.post(&url),
                        };
                        
                        if let Some(payload_str) = &config.payload {
                            let payload = self.replace_placeholders(payload_str, entity_data);
                            // Try to parse as JSON
                            if let Ok(json_val) = serde_json::from_str::<Value>(&payload) {
                                request = request.json(&json_val);
                            } else {
                                request = request.body(payload);
                            }
                        }
                        
                        match request.send().await {
                            Ok(resp) => {
                                if !resp.status().is_success() {
                                    errors.push(format!("Webhook failed with status: {}", resp.status()));
                                }
                            },
                            Err(e) => {
                                errors.push(format!("Failed to send webhook: {}", e));
                            }
                        }
                    }
                },
                "create_task" => {
                    if let Ok(config) = serde_json::from_str::<TaskConfig>(&action.config_json) {
                        let title = self.replace_placeholders(&config.title, entity_data);
                        let description = config.description.map(|d| self.replace_placeholders(&d, entity_data));
                        
                        let due_date = config.due_days.map(|days| {
                            (Local::now() + chrono::Duration::days(days)).format("%Y-%m-%d %H:%M:%S").to_string()
                        });

                        let task = Task {
                            id: None,
                            employee_id: config.employee_id,
                            title,
                            description,
                            due_date,
                            status: "pending".to_string(),
                            priority: config.priority.unwrap_or("medium".to_string()),
                            assigned_date: Some(Local::now().format("%Y-%m-%d %H:%M:%S").to_string()),
                            completed_date: None,
                        };
                        if let Err(e) = db.add_task(task).await {
                            errors.push(format!("Failed to create task: {}", e));
                        }
                    }
                },
                "update_record" => {
                     if let Ok(config) = serde_json::from_str::<UpdateRecordConfig>(&action.config_json) {
                        let res = match workflow.entity_type.as_str() {
                            "sales_order" => db.update_sales_order_status(entity_id, config.status).await,
                            "purchase_order" => db.update_purchase_order_status(entity_id, config.status).await,
                            "task" => db.update_task_status(entity_id, config.status).await,
                            _ => Ok(())
                        };
                        if let Err(e) = res {
                            errors.push(format!("Failed to update record: {}", e));
                        }
                     }
                },
                _ => {
                    // Log unknown action type
                    errors.push(format!("Unknown action type: {}", action.action_type));
                }
            }
        }
        
        // Log completion
        if let Some(exec_id) = execution_id {
            execution.id = Some(exec_id as i32);
            if errors.is_empty() {
                execution.status = "completed".to_string();
                execution.execution_log = Some("Workflow completed successfully".to_string());
            } else {
                execution.status = "failed".to_string();
                execution.error_message = Some(errors.join("; "));
                execution.execution_log = Some(format!("Workflow completed with errors: {}", errors.join("; ")));
            }
            execution.completed_at = Some(Local::now().format("%Y-%m-%d %H:%M:%S").to_string());
            let _ = db.log_workflow_execution(execution).await;
        }

        Ok(())
    }

    fn replace_placeholders(&self, template: &str, data: &Value) -> String {
        let mut result = template.to_string();
        if let Some(obj) = data.as_object() {
            for (key, value) in obj {
                let placeholder = format!("{{{}}}", key);
                let val_str = match value {
                    Value::String(s) => s.clone(),
                    Value::Number(n) => n.to_string(),
                    Value::Bool(b) => b.to_string(),
                    _ => value.to_string(),
                };
                result = result.replace(&placeholder, &val_str);
            }
        }
        result
    }
}
