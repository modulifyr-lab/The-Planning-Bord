using System.Text.Json.Serialization;

namespace ThePlanningBord.Models
{
    /// <summary>
    /// Returned by /api/validate on the license server.
    /// Extended to carry subscription fields introduced in v2.
    /// </summary>
    public class LicenseCheckResult
    {
        [JsonPropertyName("valid")]
        public bool Valid { get; set; }

        [JsonPropertyName("tier")]
        public string Tier { get; set; } = "single";

        [JsonPropertyName("billing_cycle")]
        public string? BillingCycle { get; set; }

        [JsonPropertyName("subscription_status")]
        public string? SubscriptionStatus { get; set; }

        [JsonPropertyName("next_billing_date")]
        public string? NextBillingDate { get; set; }

        [JsonPropertyName("expires_at")]
        public string? ExpiresAt { get; set; }

        [JsonPropertyName("max_activations")]
        public int? MaxActivations { get; set; }

        [JsonPropertyName("activation_count")]
        public int? ActivationCount { get; set; }

        [JsonPropertyName("message")]
        public string? Message { get; set; }

        [JsonPropertyName("error")]
        public string? Error { get; set; }

        [JsonPropertyName("error_code")]
        public string? ErrorCode { get; set; }
    }

    public class LicenseInfo
    {
        [JsonPropertyName("license_key")]
        public string? LicenseKey { get; set; }

        [JsonPropertyName("tier")]
        public string Tier { get; set; } = "single";

        [JsonPropertyName("activation_id")]
        public string? ActivationId { get; set; }

        [JsonPropertyName("expires_at")]
        public string? ExpiresAt { get; set; }

        [JsonPropertyName("activated_at")]
        public string? ActivatedAt { get; set; }

        [JsonPropertyName("billing_cycle")]
        public string? BillingCycle { get; set; }

        [JsonPropertyName("next_billing_date")]
        public string? NextBillingDate { get; set; }
    }

    public class LicenseLimits
    {
        [JsonPropertyName("max_users")]
        public int MaxUsers { get; set; } = 1;

        [JsonPropertyName("max_employees")]
        public int MaxEmployees { get; set; } = 0;

        [JsonPropertyName("max_items")]
        public int MaxItems { get; set; } = 75;

        [JsonPropertyName("max_services")]
        public int MaxServices { get; set; } = 10;

        [JsonPropertyName("max_tools")]
        public int MaxTools { get; set; } = 0;

        [JsonPropertyName("max_clients")]
        public int MaxClients { get; set; } = 5;

        [JsonPropertyName("max_projects")]
        public int MaxProjects { get; set; } = 2;

        [JsonPropertyName("has_dashboard")]
        public bool HasDashboard { get; set; }

        [JsonPropertyName("has_audit_logs")]
        public bool HasAuditLogs { get; set; }

        [JsonPropertyName("has_export")]
        public bool HasExport { get; set; }

        [JsonPropertyName("has_smtp")]
        public bool HasSmtp { get; set; }

        [JsonPropertyName("has_finance")]
        public bool HasFinance { get; set; }

        [JsonPropertyName("has_tools")]
        public bool HasTools { get; set; }

        [JsonPropertyName("has_employees")]
        public bool HasEmployees { get; set; }

        [JsonPropertyName("support_included")]
        public bool SupportIncluded { get; set; }

        [JsonPropertyName("has_mobile")]
        public bool HasMobile { get; set; }

        [JsonPropertyName("has_crm")]
        public bool HasCrm { get; set; }

        [JsonPropertyName("has_calendar")]
        public bool HasCalendar { get; set; }

        [JsonPropertyName("has_assets")]
        public bool HasAssets { get; set; }

        [JsonPropertyName("has_sla_tracking")]
        public bool HasSlaTracking { get; set; }
    }

    public class LimitCheckResult
    {
        [JsonPropertyName("allowed")]
        public bool Allowed { get; set; }

        [JsonPropertyName("current")]
        public int Current { get; set; }

        [JsonPropertyName("limit")]
        public int Limit { get; set; }

        [JsonPropertyName("message")]
        public string Message { get; set; } = "";
    }
}
