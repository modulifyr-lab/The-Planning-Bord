using ThePlanningBord.Models;

namespace ThePlanningBord.Services
{
    public interface IBackendNotificationService
    {
        Task<List<NotificationTemplate>> GetNotificationTemplatesAsync();
        Task<long> AddNotificationTemplateAsync(NotificationTemplate template);
        Task UpdateNotificationTemplateAsync(NotificationTemplate template);
        Task DeleteNotificationTemplateAsync(int id);
        
        Task<List<Notification>> GetMyNotificationsAsync();
        Task MarkNotificationReadAsync(int id);
        
        Task<NotificationPreference> GetNotificationPreferencesAsync();
        Task SaveNotificationPreferencesAsync(NotificationPreference prefs);
    }

    public class BackendNotificationService : IBackendNotificationService
    {
        private readonly ITauriInterop _tauri;
        private readonly IUserService _userService;

        public BackendNotificationService(ITauriInterop tauri, IUserService userService)
        {
            _tauri = tauri;
            _userService = userService;
        }

        public async Task<List<NotificationTemplate>> GetNotificationTemplatesAsync()
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<NotificationTemplate>>("get_notification_templates", new { token });
        }

        public async Task<long> AddNotificationTemplateAsync(NotificationTemplate template)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("add_notification_template", new { template, token });
        }

        public async Task UpdateNotificationTemplateAsync(NotificationTemplate template)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("update_notification_template", new { template, token });
        }

        public async Task DeleteNotificationTemplateAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("delete_notification_template", new { id, token });
        }

        public async Task<List<Notification>> GetMyNotificationsAsync()
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<Notification>>("get_my_notifications", new { token });
        }

        public async Task MarkNotificationReadAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("mark_notification_read", new { id, token });
        }

        public async Task<NotificationPreference> GetNotificationPreferencesAsync()
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<NotificationPreference>("get_notification_preferences", new { token });
        }

        public async Task SaveNotificationPreferencesAsync(NotificationPreference prefs)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("save_notification_preferences", new { prefs, token });
        }
    }
}
