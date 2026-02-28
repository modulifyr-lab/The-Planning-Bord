using System.Text.Json;
using Microsoft.JSInterop;
using ThePlanningBord.Models;

namespace ThePlanningBord.Services
{
    public interface ISlaService
    {
        Task<List<SlaDefinition>> GetDefinitionsAsync();
        Task SaveDefinitionAsync(SlaDefinition def);
        Task DeleteDefinitionAsync(int id);

        Task<List<SlaLog>> GetLogsAsync();
        Task SaveLogAsync(SlaLog log);
        Task DeleteLogAsync(int id);
    }

    /// <summary>
    /// Local-storage-backed SLA definitions and logs for basic tracking.
    /// </summary>
    public class SlaService : ISlaService
    {
        private readonly IJSRuntime _jsRuntime;
        private const string DefKey = "sla.definitions";
        private const string LogKey = "sla.logs";

        public SlaService(IJSRuntime jsRuntime)
        {
            _jsRuntime = jsRuntime;
        }

        private async Task<List<SlaDefinition>> LoadDefinitionsAsync()
        {
            try
            {
                var json = await _jsRuntime.InvokeAsync<string>("localStorage.getItem", DefKey);
                if (string.IsNullOrWhiteSpace(json)) return new List<SlaDefinition>();
                return JsonSerializer.Deserialize<List<SlaDefinition>>(json) ?? new List<SlaDefinition>();
            }
            catch
            {
                return new List<SlaDefinition>();
            }
        }

        private async Task PersistDefinitionsAsync(List<SlaDefinition> defs)
        {
            var json = JsonSerializer.Serialize(defs);
            await _jsRuntime.InvokeVoidAsync("localStorage.setItem", DefKey, json);
        }

        private async Task<List<SlaLog>> LoadLogsAsync()
        {
            try
            {
                var json = await _jsRuntime.InvokeAsync<string>("localStorage.getItem", LogKey);
                if (string.IsNullOrWhiteSpace(json)) return new List<SlaLog>();
                return JsonSerializer.Deserialize<List<SlaLog>>(json) ?? new List<SlaLog>();
            }
            catch
            {
                return new List<SlaLog>();
            }
        }

        private async Task PersistLogsAsync(List<SlaLog> logs)
        {
            var json = JsonSerializer.Serialize(logs);
            await _jsRuntime.InvokeVoidAsync("localStorage.setItem", LogKey, json);
        }

        public async Task<List<SlaDefinition>> GetDefinitionsAsync() => await LoadDefinitionsAsync();

        public async Task SaveDefinitionAsync(SlaDefinition def)
        {
            var defs = await LoadDefinitionsAsync();
            if (def.Id == null || def.Id == 0)
            {
                var nextId = defs.Any() ? defs.Max(d => d.Id ?? 0) + 1 : 1;
                def.Id = nextId;
                defs.Add(def);
            }
            else
            {
                var existing = defs.FirstOrDefault(d => d.Id == def.Id);
                if (existing != null)
                {
                    var index = defs.IndexOf(existing);
                    defs[index] = def;
                }
                else
                {
                    defs.Add(def);
                }
            }

            await PersistDefinitionsAsync(defs);
        }

        public async Task DeleteDefinitionAsync(int id)
        {
            var defs = await LoadDefinitionsAsync();
            defs.RemoveAll(d => d.Id == id);
            await PersistDefinitionsAsync(defs);
        }

        public async Task<List<SlaLog>> GetLogsAsync() => await LoadLogsAsync();

        public async Task SaveLogAsync(SlaLog log)
        {
            var logs = await LoadLogsAsync();
            if (log.Id == null || log.Id == 0)
            {
                var nextId = logs.Any() ? logs.Max(l => l.Id ?? 0) + 1 : 1;
                log.Id = nextId;
                logs.Add(log);
            }
            else
            {
                var existing = logs.FirstOrDefault(l => l.Id == log.Id);
                if (existing != null)
                {
                    var index = logs.IndexOf(existing);
                    logs[index] = log;
                }
                else
                {
                    logs.Add(log);
                }
            }

            await PersistLogsAsync(logs);
        }

        public async Task DeleteLogAsync(int id)
        {
            var logs = await LoadLogsAsync();
            logs.RemoveAll(l => l.Id == id);
            await PersistLogsAsync(logs);
        }
    }
}

