using System.Text.Json.Serialization;

namespace ThePlanningBord.Models
{
    public class Workflow
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("name")]
        public string Name { get; set; } = string.Empty;

        [JsonPropertyName("description")]
        public string? Description { get; set; }

        [JsonPropertyName("entity_type")]
        public string EntityType { get; set; } = string.Empty;

        [JsonPropertyName("is_active")]
        public bool IsActive { get; set; }

        [JsonPropertyName("created_by")]
        public int? CreatedBy { get; set; }

        [JsonPropertyName("created_at")]
        public string? CreatedAt { get; set; }

        [JsonPropertyName("updated_at")]
        public string? UpdatedAt { get; set; }
    }

    public class WorkflowTrigger
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("workflow_id")]
        public int WorkflowId { get; set; }

        [JsonPropertyName("trigger_type")]
        public string TriggerType { get; set; } = string.Empty;

        [JsonPropertyName("event_type")]
        public string? EventType { get; set; }

        [JsonPropertyName("schedule_cron")]
        public string? ScheduleCron { get; set; }

        [JsonPropertyName("conditions")]
        public string? Conditions { get; set; }

        [JsonPropertyName("is_active")]
        public bool IsActive { get; set; }
    }

    public class WorkflowAction
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("workflow_id")]
        public int WorkflowId { get; set; }

        [JsonPropertyName("action_order")]
        public int ActionOrder { get; set; }

        [JsonPropertyName("action_type")]
        public string ActionType { get; set; } = string.Empty;

        [JsonPropertyName("config_json")]
        public string ConfigJson { get; set; } = string.Empty;

        [JsonPropertyName("retry_count")]
        public int RetryCount { get; set; }

        [JsonPropertyName("timeout_seconds")]
        public int TimeoutSeconds { get; set; }
    }

    public class WorkflowExecution
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("workflow_id")]
        public int WorkflowId { get; set; }

        [JsonPropertyName("trigger_type")]
        public string TriggerType { get; set; } = string.Empty;

        [JsonPropertyName("entity_id")]
        public int? EntityId { get; set; }

        [JsonPropertyName("status")]
        public string Status { get; set; } = string.Empty;

        [JsonPropertyName("started_at")]
        public string StartedAt { get; set; } = string.Empty;

        [JsonPropertyName("completed_at")]
        public string? CompletedAt { get; set; }

        [JsonPropertyName("error_message")]
        public string? ErrorMessage { get; set; }

        [JsonPropertyName("execution_log")]
        public string? ExecutionLog { get; set; }
    }

    public class ApprovalChain
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("name")]
        public string Name { get; set; } = string.Empty;

        [JsonPropertyName("description")]
        public string? Description { get; set; }

        [JsonPropertyName("entity_type")]
        public string EntityType { get; set; } = string.Empty;

        [JsonPropertyName("is_active")]
        public bool IsActive { get; set; }

        [JsonPropertyName("created_at")]
        public string? CreatedAt { get; set; }
    }

    public class ApprovalStep
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("chain_id")]
        public int ChainId { get; set; }

        [JsonPropertyName("step_order")]
        public int StepOrder { get; set; }

        [JsonPropertyName("name")]
        public string Name { get; set; } = string.Empty;

        [JsonPropertyName("approver_role")]
        public string ApproverRole { get; set; } = string.Empty;

        [JsonPropertyName("approver_user_id")]
        public int? ApproverUserId { get; set; }

        [JsonPropertyName("condition_json")]
        public string? ConditionJson { get; set; }

        [JsonPropertyName("timeout_hours")]
        public int TimeoutHours { get; set; }
    }

    public class ApprovalRequest
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("chain_id")]
        public int ChainId { get; set; }

        [JsonPropertyName("entity_type")]
        public string EntityType { get; set; } = string.Empty;

        [JsonPropertyName("entity_id")]
        public int EntityId { get; set; }

        [JsonPropertyName("current_step")]
        public int CurrentStep { get; set; }

        [JsonPropertyName("status")]
        public string Status { get; set; } = string.Empty;

        [JsonPropertyName("requested_by")]
        public int? RequestedBy { get; set; }

        [JsonPropertyName("requested_at")]
        public string RequestedAt { get; set; } = string.Empty;

        [JsonPropertyName("completed_at")]
        public string? CompletedAt { get; set; }

        [JsonPropertyName("notes")]
        public string? Notes { get; set; }
    }

    public class ApprovalAction
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("request_id")]
        public int RequestId { get; set; }

        [JsonPropertyName("step_id")]
        public int StepId { get; set; }

        [JsonPropertyName("approver_id")]
        public int? ApproverId { get; set; }

        [JsonPropertyName("action")]
        public string Action { get; set; } = string.Empty;

        [JsonPropertyName("comments")]
        public string? Comments { get; set; }

        [JsonPropertyName("acted_at")]
        public string ActedAt { get; set; } = string.Empty;
    }

    public class ScheduledTask
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("name")]
        public string Name { get; set; } = string.Empty;

        [JsonPropertyName("description")]
        public string? Description { get; set; }

        [JsonPropertyName("task_type")]
        public string TaskType { get; set; } = string.Empty;

        [JsonPropertyName("cron_expression")]
        public string CronExpression { get; set; } = string.Empty;

        [JsonPropertyName("config_json")]
        public string? ConfigJson { get; set; }

        [JsonPropertyName("is_active")]
        public bool IsActive { get; set; }

        [JsonPropertyName("last_run")]
        public string? LastRun { get; set; }

        [JsonPropertyName("next_run")]
        public string? NextRun { get; set; }

        [JsonPropertyName("timezone")]
        public string Timezone { get; set; } = string.Empty;

        [JsonPropertyName("created_by")]
        public int? CreatedBy { get; set; }

        [JsonPropertyName("created_at")]
        public string? CreatedAt { get; set; }
    }

    public class ScheduledTaskLog
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("task_id")]
        public int TaskId { get; set; }

        [JsonPropertyName("status")]
        public string Status { get; set; } = string.Empty;

        [JsonPropertyName("started_at")]
        public string StartedAt { get; set; } = string.Empty;

        [JsonPropertyName("completed_at")]
        public string? CompletedAt { get; set; }

        [JsonPropertyName("output")]
        public string? Output { get; set; }

        [JsonPropertyName("error_message")]
        public string? ErrorMessage { get; set; }
    }

    public class NotificationTemplate
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("name")]
        public string Name { get; set; } = string.Empty;

        [JsonPropertyName("template_type")]
        public string TemplateType { get; set; } = string.Empty;

        [JsonPropertyName("subject")]
        public string? Subject { get; set; }

        [JsonPropertyName("body_template")]
        public string BodyTemplate { get; set; } = string.Empty;

        [JsonPropertyName("is_active")]
        public bool IsActive { get; set; }

        [JsonPropertyName("created_at")]
        public string? CreatedAt { get; set; }
    }

    public class Notification
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("user_id")]
        public int? UserId { get; set; }

        [JsonPropertyName("notification_type")]
        public string NotificationType { get; set; } = string.Empty;

        [JsonPropertyName("title")]
        public string Title { get; set; } = string.Empty;

        [JsonPropertyName("message")]
        public string Message { get; set; } = string.Empty;

        [JsonPropertyName("link")]
        public string? Link { get; set; }

        [JsonPropertyName("is_read")]
        public bool IsRead { get; set; }

        [JsonPropertyName("sent_at")]
        public string? SentAt { get; set; }

        [JsonPropertyName("read_at")]
        public string? ReadAt { get; set; }
    }

    public class NotificationPreference
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("user_id")]
        public int UserId { get; set; }

        [JsonPropertyName("notify_email")]
        public bool NotifyEmail { get; set; }

        [JsonPropertyName("notify_sms")]
        public bool NotifySms { get; set; }

        [JsonPropertyName("notify_push")]
        public bool NotifyPush { get; set; }

        [JsonPropertyName("notify_in_app")]
        public bool NotifyInApp { get; set; }

        [JsonPropertyName("email_digest")]
        public string EmailDigest { get; set; } = string.Empty;
    }

    public class Comment
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("entity_type")]
        public string EntityType { get; set; } = string.Empty;

        [JsonPropertyName("entity_id")]
        public int EntityId { get; set; }

        [JsonPropertyName("author_id")]
        public int? AuthorId { get; set; }

        [JsonPropertyName("content")]
        public string Content { get; set; } = string.Empty;

        [JsonPropertyName("parent_id")]
        public int? ParentId { get; set; }

        [JsonPropertyName("mentions")]
        public string? Mentions { get; set; }

        [JsonPropertyName("is_edited")]
        public bool IsEdited { get; set; }

        [JsonPropertyName("created_at")]
        public string? CreatedAt { get; set; }

        [JsonPropertyName("updated_at")]
        public string? UpdatedAt { get; set; }
    }

    public class ActivityFeedItem
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("user_id")]
        public int? UserId { get; set; }

        [JsonPropertyName("user_name")]
        public string? UserName { get; set; }

        [JsonPropertyName("action")]
        public string Action { get; set; } = string.Empty;

        [JsonPropertyName("entity_type")]
        public string EntityType { get; set; } = string.Empty;

        [JsonPropertyName("entity_id")]
        public int? EntityId { get; set; }

        [JsonPropertyName("entity_name")]
        public string? EntityName { get; set; }

        [JsonPropertyName("details")]
        public string? Details { get; set; }

        [JsonPropertyName("ip_address")]
        public string? IpAddress { get; set; }

        [JsonPropertyName("created_at")]
        public string? CreatedAt { get; set; }
    }

    public class InternalMessage
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("sender_id")]
        public int? SenderId { get; set; }

        [JsonPropertyName("recipient_id")]
        public int? RecipientId { get; set; }

        [JsonPropertyName("subject")]
        public string Subject { get; set; } = string.Empty;

        [JsonPropertyName("body")]
        public string Body { get; set; } = string.Empty;

        [JsonPropertyName("is_read")]
        public bool IsRead { get; set; }

        [JsonPropertyName("read_at")]
        public string? ReadAt { get; set; }

        [JsonPropertyName("sender_deleted")]
        public bool SenderDeleted { get; set; }

        [JsonPropertyName("recipient_deleted")]
        public bool RecipientDeleted { get; set; }

        [JsonPropertyName("sent_at")]
        public string? SentAt { get; set; }
    }
}
