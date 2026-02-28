using System.Text.Json.Serialization;

namespace ThePlanningBord.Models
{
    public static class EmployeeStatuses
    {
        public const string Active = "active";
        public const string Inactive = "inactive";
        public const string OnLeave = "on_leave";
    }

    public static class AttendanceStatuses
    {
        public const string Present = "present";
        public const string Absent = "absent";
        public const string Late = "late";
    }

    public class Employee
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("employee_id")]
        public string? EmployeeId { get; set; }

        [JsonPropertyName("first_name")]
        public string FirstName { get; set; } = string.Empty;

        [JsonPropertyName("last_name")]
        public string LastName { get; set; } = string.Empty;

        [JsonPropertyName("full_name")]
        public string? FullName { get; set; }

        [JsonPropertyName("email")]
        public string? Email { get; set; }

        [JsonPropertyName("phone")]
        public string? Phone { get; set; }

        [JsonPropertyName("role")]
        public string Role { get; set; } = "Employee";

        [JsonPropertyName("department")]
        public string? Department { get; set; }

        [JsonPropertyName("position")]
        public string? Position { get; set; }

        [JsonPropertyName("manager_id")]
        public int? ManagerId { get; set; }

        [JsonPropertyName("hire_date")]
        public string? HireDate { get; set; }

        [JsonPropertyName("salary")]
        public double? Salary { get; set; }

        [JsonPropertyName("hourly_cost")]
        public double? HourlyCost { get; set; }

        [JsonPropertyName("status")]
        public string Status { get; set; } = EmployeeStatuses.Active;

        [JsonPropertyName("created_at")]
        public string? CreatedAt { get; set; }

        [JsonPropertyName("updated_at")]
        public string? UpdatedAt { get; set; }
    }

    public class AttendanceModel
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("employee_id")]
        public int? EmployeeId { get; set; }

        [JsonPropertyName("check_in")]
        public string CheckIn { get; set; } = string.Empty;

        [JsonPropertyName("check_out")]
        public string? CheckOut { get; set; }

        [JsonPropertyName("status")]
        public string Status { get; set; } = AttendanceStatuses.Present;

        [JsonPropertyName("notes")]
        public string? Notes { get; set; }

        [JsonPropertyName("location")]
        public string? Location { get; set; }
    }

    public class Invite
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }
        // ... (rest of Invite class if needed, but I'll just append after the file content)


        [JsonPropertyName("token")]
        public string Token { get; set; } = string.Empty;

        [JsonPropertyName("role")]
        public string Role { get; set; } = string.Empty;

        [JsonPropertyName("name")]
        public string Name { get; set; } = string.Empty;

        [JsonPropertyName("email")]
        public string Email { get; set; } = string.Empty;

        [JsonPropertyName("expiration")]
        public string Expiration { get; set; } = string.Empty;

        [JsonPropertyName("is_used")]
        public bool IsUsed { get; set; }

        [JsonPropertyName("is_active")]
        public bool IsActive { get; set; }
    }

    public static class LeaveStatuses
    {
        public const string Pending = "pending";
        public const string Approved = "approved";
        public const string Rejected = "rejected";
        public const string Cancelled = "cancelled";
    }

    public static class LeaveTypes
    {
        public const string Vacation = "vacation";
        public const string Sick = "sick";
        public const string Unpaid = "unpaid";
        public const string Maternity = "maternity";
        public const string Paternity = "paternity";
        public const string Other = "other";
    }

    public class LeaveRequest
    {
        [JsonPropertyName("id")]
        public int? Id { get; set; }

        [JsonPropertyName("employee_id")]
        public int EmployeeId { get; set; }

        [JsonPropertyName("leave_type")]
        public string LeaveType { get; set; } = LeaveTypes.Vacation;

        [JsonPropertyName("start_date")]
        public string StartDate { get; set; } = string.Empty;

        [JsonPropertyName("end_date")]
        public string EndDate { get; set; } = string.Empty;

        [JsonPropertyName("status")]
        public string Status { get; set; } = LeaveStatuses.Pending;

        [JsonPropertyName("reason")]
        public string? Reason { get; set; }

        [JsonPropertyName("manager_notes")]
        public string? ManagerNotes { get; set; }

        [JsonPropertyName("approved_by_user_id")]
        public int? ApprovedByUserId { get; set; }

        [JsonPropertyName("created_at")]
        public string? CreatedAt { get; set; }

        [JsonPropertyName("updated_at")]
        public string? UpdatedAt { get; set; }
    }
}
