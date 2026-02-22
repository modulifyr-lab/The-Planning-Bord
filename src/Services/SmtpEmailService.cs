using System.Text.Json;
using Microsoft.JSInterop;
using ThePlanningBord.Models;

namespace ThePlanningBord.Services
{
    public class SmtpEmailService
    {
        private readonly ITauriInterop _tauriInterop;
        private readonly IJSRuntime _jsRuntime;
        private readonly NotificationService _notificationService;
        private readonly IUserService _userService;

        public SmtpEmailService(ITauriInterop tauriInterop, IJSRuntime jsRuntime, NotificationService notificationService, IUserService userService)
        {
            _tauriInterop = tauriInterop;
            _jsRuntime = jsRuntime;
            _notificationService = notificationService;
            _userService = userService;
        }

        public async Task<SmtpConfig?> GetConfigAsync()
        {
            try
            {
                var token = await _userService.GetTokenAsync();
                if (string.IsNullOrEmpty(token))
                {
                    // If no token, we can't fetch settings (RBAC protected)
                    return null;
                }
                var settings = await _tauriInterop.InvokeAsync<SystemSettings>("get_system_settings", new { token = token });
                return settings?.SmtpConfig;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error fetching SMTP config: {ex.Message}");
                return null;
            }
        }

        public async Task SaveConfigAsync(SmtpConfig config)
        {
            var token = await _userService.GetTokenAsync();
            if (string.IsNullOrEmpty(token))
            {
                _notificationService.ShowError("You must be logged in to save settings.");
                return;
            }

            var settings = new SystemSettings
            {
                SmtpConfig = config
            };
            
            // Invoke Tauri command
            // Command: save_system_settings(token: String, settings: SystemSettings)
            await _tauriInterop.InvokeAsync<object>("save_system_settings", new { token = token, settings = settings });
        }

        public async Task<bool> SendEmailAsync(string to, string subject, string body)
        {
            try
            {
                var config = await GetConfigAsync();
                if (config == null || string.IsNullOrEmpty(config.Host) || string.IsNullOrEmpty(config.FromEmail))
                {
                    _notificationService.ShowError("SMTP Configuration missing. Please configure in Settings.");
                    return false;
                }

                var request = new EmailRequest
                {
                    To = to,
                    Subject = subject,
                    Body = body,
                    Config = config
                };

                // Invoke Tauri command
                // Command: send_email(request: EmailRequest)
                // In Tauri 2.0 / InvokeAsync, we pass object directly as 'args'
                // The args object must have properties matching the command arguments names.
                // Command arg name is 'request'.
                
                var args = new { request = request };
                
                await _tauriInterop.InvokeAsync<string>("send_email", args);
                
                _notificationService.ShowSuccess($"Email sent to {to}");
                return true;
            }
            catch (Exception ex)
            {
                _notificationService.ShowError($"Failed to send email: {ex.Message}");
                return false;
            }
        }
    }
}
