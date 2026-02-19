using ThePlanningBord.Models;

namespace ThePlanningBord.Services
{
    public interface IScheduledTaskService
    {
        Task<List<ScheduledTask>> GetScheduledTasksAsync();
        Task<long> AddScheduledTaskAsync(ScheduledTask task);
        Task UpdateScheduledTaskAsync(ScheduledTask task);
        Task DeleteScheduledTaskAsync(int id);
        Task<List<ScheduledTaskLog>> GetScheduledTaskLogsAsync(int taskId);
    }

    public class ScheduledTaskService : IScheduledTaskService
    {
        private readonly ITauriInterop _tauri;
        private readonly IUserService _userService;

        public ScheduledTaskService(ITauriInterop tauri, IUserService userService)
        {
            _tauri = tauri;
            _userService = userService;
        }

        public async Task<List<ScheduledTask>> GetScheduledTasksAsync()
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<ScheduledTask>>("get_scheduled_tasks", new { token });
        }

        public async Task<long> AddScheduledTaskAsync(ScheduledTask task)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("add_scheduled_task", new { task, token });
        }

        public async Task UpdateScheduledTaskAsync(ScheduledTask task)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("update_scheduled_task", new { task, token });
        }

        public async Task DeleteScheduledTaskAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("delete_scheduled_task", new { id, token });
        }

        public async Task<List<ScheduledTaskLog>> GetScheduledTaskLogsAsync(int taskId)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<ScheduledTaskLog>>("get_scheduled_task_logs", new { taskId, token });
        }
    }
}
