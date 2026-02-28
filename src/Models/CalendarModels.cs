using System.Text.Json.Serialization;

namespace ThePlanningBord.Models
{
    public static class CalendarEventTypes
    {
        public const string Leave = "leave";
        public const string ScheduledTask = "scheduled_task";
        public const string Contract = "contract";
        public const string Quote = "quote";
    }

    public class CalendarEvent
    {
        [JsonPropertyName("date")]
        public DateTime Date { get; set; }

        [JsonPropertyName("title")]
        public string Title { get; set; } = string.Empty;

        [JsonPropertyName("event_type")]
        public string EventType { get; set; } = string.Empty;

        [JsonPropertyName("source_entity")]
        public string? SourceEntity { get; set; }

        [JsonPropertyName("source_id")]
        public int? SourceId { get; set; }

        [JsonPropertyName("details")]
        public string? Details { get; set; }
    }
}

