using ThePlanningBord.Models;

namespace ThePlanningBord.Services
{
    public interface ICollaborationService
    {
        Task<List<Comment>> GetCommentsAsync(string entityType, int entityId);
        Task<long> AddCommentAsync(Comment comment);
        Task UpdateCommentAsync(Comment comment);
        Task DeleteCommentAsync(int id, string entityType, int entityId);
        
        Task<List<ActivityFeedItem>> GetActivityFeedAsync(string? entityType = null, int limit = 50);
        
        Task<List<InternalMessage>> GetMessagesAsync();
        Task<long> SendMessageAsync(InternalMessage message);
        Task MarkMessageReadAsync(int id);
        Task DeleteMessageAsync(int id);
    }

    public class CollaborationService : ICollaborationService
    {
        private readonly ITauriInterop _tauri;
        private readonly IUserService _userService;

        public CollaborationService(ITauriInterop tauri, IUserService userService)
        {
            _tauri = tauri;
            _userService = userService;
        }

        public async Task<List<Comment>> GetCommentsAsync(string entityType, int entityId)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<Comment>>("get_comments", new { entityType, entityId, token });
        }

        public async Task<long> AddCommentAsync(Comment comment)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("add_comment", new { comment, token });
        }

        public async Task UpdateCommentAsync(Comment comment)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("update_comment", new { comment, token });
        }

        public async Task DeleteCommentAsync(int id, string entityType, int entityId)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("delete_comment", new { id, entityType, entityId, token });
        }

        public async Task<List<ActivityFeedItem>> GetActivityFeedAsync(string? entityType = null, int limit = 50)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<ActivityFeedItem>>("get_activity_feed", new { entityType, limit, token });
        }

        public async Task<List<InternalMessage>> GetMessagesAsync()
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<InternalMessage>>("get_messages", new { token });
        }

        public async Task<long> SendMessageAsync(InternalMessage message)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("send_message", new { message, token });
        }

        public async Task MarkMessageReadAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("mark_message_read", new { id, token });
        }

        public async Task DeleteMessageAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("delete_message", new { id, token });
        }
    }
}
