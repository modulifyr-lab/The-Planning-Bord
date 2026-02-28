using System.Text.Json;
using System.Text.Json.Serialization;

namespace ThePlanningBord.Models
{
    public class DateConverter : JsonConverter<DateTime>
    {
        public override DateTime Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        {
            return DateTime.Parse(reader.GetString()!);
        }

        public override void Write(Utf8JsonWriter writer, DateTime value, JsonSerializerOptions options)
        {
            writer.WriteStringValue(value.ToString("yyyy-MM-dd"));
        }
    }

    public class NullableDateConverter : JsonConverter<DateTime?>
    {
        public override DateTime? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        {
            var str = reader.GetString();
            if (string.IsNullOrEmpty(str)) return null;
            return DateTime.Parse(str);
        }

        public override void Write(Utf8JsonWriter writer, DateTime? value, JsonSerializerOptions options)
        {
            if (value.HasValue)
                writer.WriteStringValue(value.Value.ToString("yyyy-MM-dd"));
            else
                writer.WriteNullValue();
        }
    }

    public static class BusinessTypes
    {
        public const string ProductOnly = "product-only";
        public const string ServiceOnly = "service-only";
        public const string Both = "both";
    }

    public static class BillingTypes
    {
        public const string Hourly = "hourly";
        public const string Fixed = "fixed";
        public const string Retainer = "retainer";
    }

    public static class ClientStatuses
    {
        public const string Lead = "lead";
        public const string Prospect = "prospect";
        public const string Active = "active";
        public const string Inactive = "inactive";
    }

    public static class TimeEntryStatuses
    {
        public const string Draft = "draft";
        public const string Submitted = "submitted";
        public const string Approved = "approved";
        public const string Invoiced = "invoiced";
    }

    public static class ContractTypes
    {
        public const string Retainer = "retainer";
        public const string Project = "project";
        public const string Recurring = "recurring";
    }

    public static class ContractStatuses
    {
        public const string Draft = "draft";
        public const string Active = "active";
        public const string Completed = "completed";
        public const string Cancelled = "cancelled";
    }

    public static class QuoteStatuses
    {
        public const string Draft = "draft";
        public const string Sent = "sent";
        public const string Accepted = "accepted";
        public const string Rejected = "rejected";
        public const string Expired = "expired";
        public const string Converted = "converted";
    }

    public class BusinessConfiguration
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("business_type")]
        public string BusinessType { get; set; } = BusinessTypes.ProductOnly;

        [JsonPropertyName("company_name")]
        public string? CompanyName { get; set; }

        [JsonPropertyName("industry")]
        public string? Industry { get; set; }

        [JsonPropertyName("tax_rate")]
        public double? TaxRate { get; set; }

        [JsonPropertyName("is_active")]
        public bool IsActive { get; set; } = true;

        [JsonPropertyName("created_at")]
        public string? CreatedAt { get; set; }

        [JsonPropertyName("updated_at")]
        public string? UpdatedAt { get; set; }

        [JsonPropertyName("created_by_user_id")]
        public int? CreatedByUserId { get; set; }
    }

    public class Service
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("service_code")]
        public string? ServiceCode { get; set; }

        [JsonPropertyName("name")]
        public string Name { get; set; } = string.Empty;

        [JsonPropertyName("description")]
        public string? Description { get; set; }

        [JsonPropertyName("category")]
        public string Category { get; set; } = string.Empty;

        [JsonPropertyName("unit_price")]
        public double UnitPrice { get; set; } = 0.0;

        [JsonPropertyName("flat_price")]
        public double? FlatPrice { get; set; }

        [JsonPropertyName("billing_type")]
        public string BillingType { get; set; } = BillingTypes.Hourly;

        [JsonPropertyName("estimated_hours")]
        public double? EstimatedHours { get; set; }

        [JsonPropertyName("typical_duration")]
        public string? TypicalDuration { get; set; }

        [JsonPropertyName("duration_unit")]
        public string? DurationUnit { get; set; } // 'days' or 'hours'

        [JsonPropertyName("sla_terms")]
        public string? SlaTerms { get; set; }

        [JsonPropertyName("is_active")]
        public bool IsActive { get; set; } = true;

        [JsonPropertyName("created_at")]
        public string? CreatedAt { get; set; }

        [JsonPropertyName("updated_at")]
        public string? UpdatedAt { get; set; }
    }

    public class Client
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("company_name")]
        public string CompanyName { get; set; } = string.Empty;

        [JsonPropertyName("contact_name")]
        public string ContactName { get; set; } = string.Empty;

        [JsonPropertyName("email")]
        public string Email { get; set; } = string.Empty;

        [JsonPropertyName("phone")]
        public string? Phone { get; set; }

        [JsonPropertyName("address")]
        public string? Address { get; set; }

        [JsonPropertyName("industry")]
        public string? Industry { get; set; }

        [JsonPropertyName("status")]
        public string Status { get; set; } = ClientStatuses.Lead;

        [JsonPropertyName("payment_terms")]
        public string? PaymentTerms { get; set; }

        [JsonPropertyName("credit_limit")]
        public double? CreditLimit { get; set; }

        [JsonPropertyName("tax_id")]
        public string? TaxId { get; set; }

        [JsonPropertyName("notes")]
        public string? Notes { get; set; }

        [JsonPropertyName("annual_contract_value")]
        public double? AnnualContractValue { get; set; }

        [JsonPropertyName("primary_products_purchased")]
        public string? PrimaryProductsPurchased { get; set; }

        [JsonPropertyName("primary_product_ids")]
        public List<int>? PrimaryProductIds { get; set; }

        [JsonPropertyName("subscribed_service_ids")]
        public List<int>? SubscribedServiceIds { get; set; }

        [JsonPropertyName("is_active")]
        public bool IsActive { get; set; } = true;

        [JsonPropertyName("created_at")]
        public string? CreatedAt { get; set; }

        [JsonPropertyName("updated_at")]
        public string? UpdatedAt { get; set; }
    }

    public class TimeEntry
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("employee_id")]
        public int? EmployeeId { get; set; }

        [JsonPropertyName("client_id")]
        public int? ClientId { get; set; }

        [JsonPropertyName("project_id")]
        public int? ProjectId { get; set; }

        [JsonPropertyName("service_id")]
        public int? ServiceId { get; set; }

        [JsonPropertyName("description")]
        public string Description { get; set; } = string.Empty;

        [JsonPropertyName("start_time")]
        public DateTime StartTime { get; set; }

        [JsonPropertyName("end_time")]
        public DateTime? EndTime { get; set; }

        [JsonPropertyName("duration_hours")]
        public double DurationHours { get; set; }

        [JsonPropertyName("is_billable")]
        public bool IsBillable { get; set; } = true;

        [JsonPropertyName("hourly_rate")]
        public double HourlyRate { get; set; }

        [JsonPropertyName("status")]
        public string Status { get; set; } = TimeEntryStatuses.Draft;

        [JsonPropertyName("product_id")]
        public int? ProductId { get; set; }

        [JsonPropertyName("created_at")]
        public string? CreatedAt { get; set; }

        [JsonPropertyName("updated_at")]
        public string? UpdatedAt { get; set; }
    }

    public class ServiceContract
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("client_id")]
        public int ClientId { get; set; }

        [JsonPropertyName("contract_number")]
        public string ContractNumber { get; set; } = string.Empty;

        [JsonPropertyName("title")]
        public string Title { get; set; } = string.Empty;

        [JsonPropertyName("contract_type")]
        public string ContractType { get; set; } = ContractTypes.Retainer;

        [JsonPropertyName("start_date")]
        [JsonConverter(typeof(DateConverter))]
        public DateTime StartDate { get; set; }

        [JsonPropertyName("end_date")]
        [JsonConverter(typeof(NullableDateConverter))]
        public DateTime? EndDate { get; set; }

        [JsonPropertyName("total_value")]
        public double TotalValue { get; set; }

        [JsonPropertyName("billing_frequency")]
        public string BillingFrequency { get; set; } = "monthly"; // 'monthly', 'quarterly', 'milestone'

        [JsonPropertyName("status")]
        public string Status { get; set; } = ContractStatuses.Draft; // 'draft', 'active', 'completed', 'cancelled'

        [JsonPropertyName("is_active")]
        public bool IsActive { get; set; } = true;

        [JsonPropertyName("created_at")]
        public string? CreatedAt { get; set; }

        [JsonPropertyName("updated_at")]
        public string? UpdatedAt { get; set; }
    }

    public class Quote
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("client_id")]
        public int ClientId { get; set; }

        [JsonPropertyName("quote_number")]
        public string QuoteNumber { get; set; } = string.Empty;

        [JsonPropertyName("title")]
        public string Title { get; set; } = string.Empty;

        [JsonPropertyName("subtotal")]
        public double Subtotal { get; set; }

        [JsonPropertyName("tax_amount")]
        public double TaxAmount { get; set; }

        [JsonPropertyName("total_amount")]
        public double TotalAmount { get; set; }

        [JsonPropertyName("valid_until")]
        [JsonConverter(typeof(DateConverter))]
        public DateTime ValidUntil { get; set; }

        [JsonPropertyName("status")]
        public string Status { get; set; } = QuoteStatuses.Draft; // 'draft', 'sent', 'accepted', 'rejected', 'expired'

        [JsonPropertyName("is_active")]
        public bool IsActive { get; set; } = true;

        [JsonPropertyName("created_at")]
        public string? CreatedAt { get; set; }

        [JsonPropertyName("updated_at")]
        public string? UpdatedAt { get; set; }
    }

    public class QuoteItem
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("quote_id")]
        public int QuoteId { get; set; }

        [JsonPropertyName("service_id")]
        public int? ServiceId { get; set; }

        [JsonPropertyName("description")]
        public string Description { get; set; } = string.Empty;

        [JsonPropertyName("quantity")]
        public double Quantity { get; set; }

        [JsonPropertyName("unit_price")]
        public double UnitPrice { get; set; }

        [JsonPropertyName("total_price")]
        public double TotalPrice { get; set; }

        [JsonPropertyName("sort_order")]
        public int SortOrder { get; set; }
    }
}
