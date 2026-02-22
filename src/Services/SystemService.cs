using Microsoft.JSInterop;
using ThePlanningBord.Models;

namespace ThePlanningBord.Services
{
    public interface ISystemService
    {
        // Setup
        Task<bool> GetSetupStatusAsync();
        Task<string?> GetCompanyNameAsync();
        Task<bool> CheckUsernameExistsAsync(string username);
        Task CompleteSetupAsync(string companyName, string adminName, string adminEmail, string adminPassword, string adminUsername, string? licenseKey = null, string? licenseTier = null);
        Task<LicenseCheckResult> CheckLicenseTierAsync(string licenseKey, string machineId);
        Task<string> GreetAsync(string name);
        Task SaveDbConfigAsync(DbConfig config);
        Task<string> EnsureLocalDbAsync(string? connectionString = null);
        Task<bool> VerifyConnectionAsync(string connectionString);
        Task CleanupLocalDbAsync();
        Task<bool> CheckEmbeddedPostgresAsync();
        Task<bool> CheckPostgresInstalledAsync();
        Task ExitAppAsync();

        // License Management
        Task<LicenseInfo> GetLicenseInfoAsync();
        Task UpdateLicenseInfoAsync(LicenseInfo licenseInfo);
        Task<LicenseLimits> GetLicenseLimitsAsync();
        Task<LimitCheckResult> CheckUserLimitAsync();
        Task<LimitCheckResult> CheckEmployeeLimitAsync();
        Task<LimitCheckResult> CheckInventoryLimitAsync();
        Task<LimitCheckResult> CheckServiceLimitAsync();
        Task<LimitCheckResult> CheckToolLimitAsync();
        Task<LimitCheckResult> CheckClientLimitAsync();
        Task<LimitCheckResult> CheckProjectLimitAsync();
        
        // RBAC
        Task<List<Role>> GetRolesAsync();
        Task<long> AddRoleAsync(string name, string? description);
        Task<List<Permission>> GetPermissionsAsync();
        Task<List<int>> GetRolePermissionsAsync(int roleId);
        Task UpdateRolePermissionsAsync(int roleId, List<int> permissionIds);
        
        // Feature Toggles
        Task<List<FeatureToggle>> GetFeatureTogglesAsync();
        Task SetFeatureToggleAsync(string key, bool isEnabled);

        // Audit Logs
        Task<List<AuditLog>> GetAuditLogsAsync(int page = 1, int pageSize = 50, int? userId = null, string? action = null, string? category = null, string? dateFrom = null, string? dateTo = null);
        Task<string> ExportAuditLogsAsync();
        Task UpdateClientInfoAsync(string ipAddress, string userAgent);

        // Dashboard Configs
        Task<List<DashboardConfig>> GetDashboardConfigsAsync(int userId);
        Task<long> SaveDashboardConfigAsync(DashboardConfig config);
        
        // Demo Data
        Task SeedDemoDataAsync();
        
        // Maintenance
        Task ResetDatabaseAsync();
        
        // Backup & Restore
        Task<BackupResult> CreateBackupAsync();
        Task<BackupResult> RestoreBackupAsync(string filePath);
        
        // Feedback
        Task SubmitFeedbackAsync(FeedbackSubmission feedback);

        // Mobile Pairing
        Task<MobilePairingResult?> GenerateMobilePairingCodeAsync();
    }

    public class FeedbackSubmission
    {
        public string Type { get; set; } = "";
        public string Title { get; set; } = "";
        public string Description { get; set; } = "";
        public string? StepsToReproduce { get; set; }
        public bool IncludeScreenshot { get; set; }
        public bool IncludeEmail { get; set; }
        public string? UserEmail { get; set; }
    }

    public class BackupResult
    {
        public bool Success { get; set; }
        public string Message { get; set; } = "";
        public string? FilePath { get; set; }
    }

    public class MobilePairingResult
    {
        public string Code { get; set; } = "";
        public string QrCodeImage { get; set; } = "";
    }

    public class SystemService : ISystemService
    {
        private readonly ITauriInterop _tauri;
        private readonly IUserService _userService;

        public SystemService(ITauriInterop tauri, IUserService userService)
        {
            _tauri = tauri;
            _userService = userService;
        }

        public async Task<string> GreetAsync(string name)
        {
            return await _tauri.InvokeAsync<string>("greet", new { name });
        }

        public async Task<bool> GetSetupStatusAsync()
        {
            return await _tauri.InvokeAsync<bool>("get_setup_status", new { });
        }

        public async Task<string?> GetCompanyNameAsync()
        {
            try
            {
                return await _tauri.InvokeAsync<string?>("get_company_name", new { });
            }
            catch
            {
                return null;
            }
        }

        public async Task<bool> CheckUsernameExistsAsync(string username)
        {
            return await _tauri.InvokeAsync<bool>("check_username", new { username });
        }

        public async Task CompleteSetupAsync(string companyName, string adminName, string adminEmail, string adminPassword, string adminUsername, string? licenseKey = null, string? licenseTier = null)
        {
            await _tauri.InvokeVoidAsync("complete_setup", new { companyName, adminName, adminEmail, adminPassword, adminUsername, licenseKey, licenseTier });
        }

        public async Task<LicenseCheckResult> CheckLicenseTierAsync(string licenseKey, string machineId)
        {
            // Use camelCase argument names as enforced by Tauri 2.0
            return await _tauri.InvokeAsync<LicenseCheckResult>("check_license_tier", new { 
                licenseKey, 
                machineId 
            });
        }

        public async Task<LicenseInfo> GetLicenseInfoAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<LicenseInfo>("get_license_info", new { token });
        }

        public async Task UpdateLicenseInfoAsync(LicenseInfo licenseInfo)
        {
            var token = await _userService.GetTokenAsync() ?? "";
            
            // Explicitly map properties to ensure correct serialization
            // and use camelCase argument name as enforced by Tauri 2.0
            await _tauri.InvokeVoidAsync("update_license_info", new { 
                licenseInfo = new {
                    tier = licenseInfo.Tier,
                    license_key = licenseInfo.LicenseKey,
                    activation_id = licenseInfo.ActivationId,
                    expires_at = licenseInfo.ExpiresAt,
                    activated_at = licenseInfo.ActivatedAt
                },
                token
            });
        }

        public async Task<LicenseLimits> GetLicenseLimitsAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<LicenseLimits>("get_license_limits", new { token });
        }

        public async Task<LimitCheckResult> CheckUserLimitAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<LimitCheckResult>("check_user_limit", new { token });
        }

        public async Task<LimitCheckResult> CheckEmployeeLimitAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<LimitCheckResult>("check_employee_limit", new { token });
        }

        public async Task<LimitCheckResult> CheckInventoryLimitAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<LimitCheckResult>("check_inventory_limit", new { token });
        }

        public async Task<LimitCheckResult> CheckServiceLimitAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<LimitCheckResult>("check_service_limit", new { token });
        }

        public async Task<LimitCheckResult> CheckToolLimitAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<LimitCheckResult>("check_tool_limit", new { token });
        }

        public async Task<LimitCheckResult> CheckClientLimitAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<LimitCheckResult>("check_client_limit", new { token });
        }

        public async Task<LimitCheckResult> CheckProjectLimitAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<LimitCheckResult>("check_project_limit", new { token });
        }

        public async Task SaveDbConfigAsync(DbConfig config)
        {
            await _tauri.InvokeVoidAsync("save_db_config", new { config });
        }
        
        public async Task<string> EnsureLocalDbAsync(string? connectionString = null)
        {
            return await _tauri.InvokeAsync<string>("ensure_local_db", new { connectionString });
        }

        public async Task<bool> VerifyConnectionAsync(string connectionString)
        {
            try
            {
                return await _tauri.InvokeAsync<bool>("verify_connection", new { connectionString });
            }
            catch
            {
                return false;
            }
        }
        
        public async Task CleanupLocalDbAsync()
        {
            await _tauri.InvokeVoidAsync("cleanup_local_db", new { });
        }
        
        public async Task<bool> CheckEmbeddedPostgresAsync()
        {
            return await _tauri.InvokeAsync<bool>("check_embedded_pg_available", new { });
        }
        
        public async Task<bool> CheckPostgresInstalledAsync()
        {
            return await _tauri.InvokeAsync<bool>("check_postgres_installed", new { });
        }
        
        public async Task ExitAppAsync()
        {
            await _tauri.InvokeVoidAsync("exit_app", new { });
        }

        public async Task<List<Role>> GetRolesAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<List<Role>>("get_roles", new { token });
        }

        public async Task<long> AddRoleAsync(string name, string? description)
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<long>("add_role", new { name, description, token });
        }

        public async Task<List<Permission>> GetPermissionsAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<List<Permission>>("get_permissions", new { token });
        }

        public async Task<List<int>> GetRolePermissionsAsync(int roleId)
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<List<int>>("get_role_permissions", new { roleId, token });
        }

        public async Task UpdateRolePermissionsAsync(int roleId, List<int> permissionIds)
        {
            var token = await _userService.GetTokenAsync() ?? "";
            await _tauri.InvokeVoidAsync("update_role_permissions", new { roleId, permissionIds, token });
        }

        public async Task<List<FeatureToggle>> GetFeatureTogglesAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<List<FeatureToggle>>("get_feature_toggles", new { token });
        }

        public async Task SetFeatureToggleAsync(string key, bool isEnabled)
        {
            var token = await _userService.GetTokenAsync() ?? "";           
            await _tauri.InvokeVoidAsync("set_feature_toggle", new { key, isEnabled, token });
        }

        public async Task<List<AuditLog>> GetAuditLogsAsync(int page = 1, int pageSize = 50, int? userId = null, string? action = null, string? category = null, string? dateFrom = null, string? dateTo = null)
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<List<AuditLog>>("get_audit_logs", new { page, pageSize, userId, action, category, dateFrom, dateTo, token });
        }

        public async Task<string> ExportAuditLogsAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<string>("export_audit_logs", new { token });
        }

        public async Task UpdateClientInfoAsync(string ipAddress, string userAgent)
        {
            var token = await _userService.GetTokenAsync() ?? "";
            // This might fail if user is not logged in (token is empty), so check token
            if (!string.IsNullOrEmpty(token))
            {
                await _tauri.InvokeVoidAsync("update_client_info", new { ipAddress, userAgent, token });
            }
        }

        public async Task<List<DashboardConfig>> GetDashboardConfigsAsync(int userId)
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<List<DashboardConfig>>("get_dashboard_configs", new { userId, token });
        }

        public async Task<long> SaveDashboardConfigAsync(DashboardConfig config)
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<long>("save_dashboard_config", new { config, token });
        }

        public async Task SeedDemoDataAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            await _tauri.InvokeVoidAsync("seed_demo_data", new { token });
        }

        public async Task ResetDatabaseAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            await _tauri.InvokeVoidAsync("reset_database", new { token });
        }

        public async Task<BackupResult> CreateBackupAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<BackupResult>("create_backup", new { token });
        }

        public async Task<BackupResult> RestoreBackupAsync(string filePath)
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<BackupResult>("restore_backup", new { filePath, token });
        }

        public async Task SubmitFeedbackAsync(FeedbackSubmission feedback)
        {
            var token = await _userService.GetTokenAsync() ?? "";
            await _tauri.InvokeVoidAsync("submit_feedback", new { feedback, token });
        }

        public async Task<MobilePairingResult?> GenerateMobilePairingCodeAsync()
        {
            var token = await _userService.GetTokenAsync() ?? "";
            return await _tauri.InvokeAsync<MobilePairingResult?>("generate_mobile_pairing", new { token });
        }
    }
}
