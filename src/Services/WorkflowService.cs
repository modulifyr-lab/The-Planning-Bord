using ThePlanningBord.Models;

namespace ThePlanningBord.Services
{
    public interface IWorkflowService
    {
        Task<List<Workflow>> GetWorkflowsAsync();
        Task<long> AddWorkflowAsync(Workflow workflow);
        Task UpdateWorkflowAsync(Workflow workflow);
        Task DeleteWorkflowAsync(int id);
        
        Task<List<WorkflowTrigger>> GetWorkflowTriggersAsync(int workflowId);
        Task<long> AddWorkflowTriggerAsync(WorkflowTrigger trigger);
        Task UpdateWorkflowTriggerAsync(WorkflowTrigger trigger);
        Task DeleteWorkflowTriggerAsync(int id);
        
        Task<List<WorkflowAction>> GetWorkflowActionsAsync(int workflowId);
        Task<long> AddWorkflowActionAsync(WorkflowAction action);
        Task UpdateWorkflowActionAsync(WorkflowAction action);
        Task DeleteWorkflowActionAsync(int id);
        
        Task<List<WorkflowExecution>> GetWorkflowExecutionsAsync(int workflowId);
    }

    public class WorkflowService : IWorkflowService
    {
        private readonly ITauriInterop _tauri;
        private readonly IUserService _userService;

        public WorkflowService(ITauriInterop tauri, IUserService userService)
        {
            _tauri = tauri;
            _userService = userService;
        }

        public async Task<List<Workflow>> GetWorkflowsAsync()
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<Workflow>>("get_workflows", new { token });
        }

        public async Task<long> AddWorkflowAsync(Workflow workflow)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("add_workflow", new { workflow, token });
        }

        public async Task UpdateWorkflowAsync(Workflow workflow)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("update_workflow", new { workflow, token });
        }

        public async Task DeleteWorkflowAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("delete_workflow", new { id, token });
        }

        public async Task<List<WorkflowTrigger>> GetWorkflowTriggersAsync(int workflowId)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<WorkflowTrigger>>("get_workflow_triggers", new { workflowId, token });
        }

        public async Task<long> AddWorkflowTriggerAsync(WorkflowTrigger trigger)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("add_workflow_trigger", new { trigger, token });
        }

        public async Task UpdateWorkflowTriggerAsync(WorkflowTrigger trigger)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("update_workflow_trigger", new { trigger, token });
        }

        public async Task DeleteWorkflowTriggerAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("delete_workflow_trigger", new { id, token });
        }

        public async Task<List<WorkflowAction>> GetWorkflowActionsAsync(int workflowId)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<WorkflowAction>>("get_workflow_actions", new { workflowId, token });
        }

        public async Task<long> AddWorkflowActionAsync(WorkflowAction action)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("add_workflow_action", new { action, token });
        }

        public async Task UpdateWorkflowActionAsync(WorkflowAction action)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("update_workflow_action", new { action, token });
        }

        public async Task DeleteWorkflowActionAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("delete_workflow_action", new { id, token });
        }

        public async Task<List<WorkflowExecution>> GetWorkflowExecutionsAsync(int workflowId)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<WorkflowExecution>>("get_workflow_executions", new { workflowId, token });
        }
    }
}
