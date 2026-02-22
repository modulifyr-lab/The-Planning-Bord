using ThePlanningBord.Models;

namespace ThePlanningBord.Services
{
    public interface IApprovalService
    {
        Task<List<ApprovalChain>> GetApprovalChainsAsync();
        Task<long> AddApprovalChainAsync(ApprovalChain chain);
        Task UpdateApprovalChainAsync(ApprovalChain chain);
        Task DeleteApprovalChainAsync(int id);
        
        Task<List<ApprovalStep>> GetApprovalStepsAsync(int chainId);
        Task<long> AddApprovalStepAsync(ApprovalStep step);
        Task UpdateApprovalStepAsync(ApprovalStep step);
        Task DeleteApprovalStepAsync(int id);
        Task<List<ApprovalRequest>> GetApprovalRequestsAsync(string? entityType = null, string? status = null);
        Task<List<ApprovalRequest>> GetPendingRequestsAsync();
        Task<long> CreateApprovalRequestAsync(ApprovalRequest request);
        Task ApproveRequestAsync(int requestId, string action, string? comments);
    }

    public class ApprovalService : IApprovalService
    {
        private readonly ITauriInterop _tauri;
        private readonly IUserService _userService;

        public ApprovalService(ITauriInterop tauri, IUserService userService)
        {
            _tauri = tauri;
            _userService = userService;
        }

        public async Task<List<ApprovalRequest>> GetPendingRequestsAsync()
        {
            return await GetApprovalRequestsAsync(status: "pending");
        }

        public async Task<List<ApprovalChain>> GetApprovalChainsAsync()
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<ApprovalChain>>("get_approval_chains", new { token });
        }

        public async Task<long> AddApprovalChainAsync(ApprovalChain chain)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("add_approval_chain", new { chain, token });
        }

        public async Task UpdateApprovalChainAsync(ApprovalChain chain)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("update_approval_chain", new { chain, token });
        }

        public async Task DeleteApprovalChainAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("delete_approval_chain", new { id, token });
        }

        public async Task<List<ApprovalStep>> GetApprovalStepsAsync(int chainId)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<ApprovalStep>>("get_approval_steps", new { chainId, token });
        }

        public async Task<long> AddApprovalStepAsync(ApprovalStep step)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("add_approval_step", new { step, token });
        }

        public async Task UpdateApprovalStepAsync(ApprovalStep step)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("update_approval_step", new { step, token });
        }

        public async Task DeleteApprovalStepAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("delete_approval_step", new { id, token });
        }

        public async Task<List<ApprovalRequest>> GetApprovalRequestsAsync(string? entityType = null, string? status = null)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<ApprovalRequest>>("get_approval_requests", new { entityType, status, token });
        }

        public async Task<long> CreateApprovalRequestAsync(ApprovalRequest request)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("create_approval_request", new { request, token });
        }

        public async Task ApproveRequestAsync(int requestId, string action, string? comments)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("approve_request", new { requestId, action, comments, token });
        }
    }
}
