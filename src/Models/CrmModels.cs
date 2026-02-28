using System.Text.Json.Serialization;

namespace ThePlanningBord.Models
{
    public static class DealStages
    {
        public const string Lead = "lead";
        public const string Qualified = "qualified";
        public const string Proposal = "proposal";
        public const string Negotiation = "negotiation";
        public const string Won = "won";
        public const string Lost = "lost";
    }

    public class Deal
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("title")]
        public string Title { get; set; } = string.Empty;

        [JsonPropertyName("client_id")]
        public int? ClientId { get; set; }

        [JsonPropertyName("amount")]
        public double Amount { get; set; }

        /// <summary>Probability of closing, from 0.0 to 1.0.</summary>
        [JsonPropertyName("probability")]
        public double Probability { get; set; } = 0.5;

        [JsonPropertyName("stage")]
        public string Stage { get; set; } = DealStages.Lead;

        [JsonPropertyName("expected_close_date")]
        public string? ExpectedCloseDate { get; set; }

        [JsonPropertyName("owner_user_id")]
        public int? OwnerUserId { get; set; }

        [JsonPropertyName("notes")]
        public string? Notes { get; set; }

        [JsonPropertyName("created_at")]
        public string? CreatedAt { get; set; }
    }
}

