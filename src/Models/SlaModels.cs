using System.Text.Json.Serialization;

namespace ThePlanningBord.Models
{
    public static class SlaStatuses
    {
        public const string Active = "active";
        public const string Inactive = "inactive";
    }

    public static class SlaLogStatuses
    {
        public const string Open = "open";
        public const string Met = "met";
        public const string Breached = "breached";
    }

    public class SlaDefinition
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("name")]
        public string Name { get; set; } = string.Empty;

        [JsonPropertyName("contract_id")]
        public int? ContractId { get; set; }

        [JsonPropertyName("response_minutes")]
        public int ResponseMinutes { get; set; } = 60;

        [JsonPropertyName("resolution_minutes")]
        public int ResolutionMinutes { get; set; } = 240;

        [JsonPropertyName("status")]
        public string Status { get; set; } = SlaStatuses.Active;

        [JsonPropertyName("notes")]
        public string? Notes { get; set; }
    }

    public class SlaLog
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("definition_id")]
        public int DefinitionId { get; set; }

        [JsonPropertyName("contract_id")]
        public int? ContractId { get; set; }

        [JsonPropertyName("complaint_id")]
        public int? ComplaintId { get; set; }

        [JsonPropertyName("opened_at")]
        public string OpenedAt { get; set; } = string.Empty;

        [JsonPropertyName("responded_at")]
        public string? RespondedAt { get; set; }

        [JsonPropertyName("resolved_at")]
        public string? ResolvedAt { get; set; }

        [JsonPropertyName("status")]
        public string Status { get; set; } = SlaLogStatuses.Open;

        [JsonPropertyName("notes")]
        public string? Notes { get; set; }
    }
}

