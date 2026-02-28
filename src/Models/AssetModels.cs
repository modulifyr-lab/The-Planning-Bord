using System.Text.Json.Serialization;

namespace ThePlanningBord.Models
{
    public static class DepreciationMethods
    {
        public const string StraightLine = "straight_line";
        public const string None = "none";
    }

    public class Asset
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("name")]
        public string Name { get; set; } = string.Empty;

        [JsonPropertyName("category")]
        public string Category { get; set; } = string.Empty;

        [JsonPropertyName("location")]
        public string? Location { get; set; }

        [JsonPropertyName("purchase_date")]
        public DateTime? PurchaseDate { get; set; }

        [JsonPropertyName("purchase_cost")]
        public double PurchaseCost { get; set; }

        [JsonPropertyName("useful_life_months")]
        public int UsefulLifeMonths { get; set; } = 36;

        [JsonPropertyName("depreciation_method")]
        public string DepreciationMethod { get; set; } = DepreciationMethods.StraightLine;

        [JsonPropertyName("serial_number")]
        public string? SerialNumber { get; set; }

        [JsonPropertyName("notes")]
        public string? Notes { get; set; }

        [JsonPropertyName("tool_id")]
        public int? ToolId { get; set; }

        [JsonPropertyName("product_id")]
        public int? ProductId { get; set; }
    }
}

