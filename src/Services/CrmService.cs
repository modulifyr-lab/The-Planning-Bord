using System.Text.Json;
using Microsoft.JSInterop;
using ThePlanningBord.Models;

namespace ThePlanningBord.Services
{
    public interface ICrmService
    {
        Task<List<Deal>> GetDealsAsync();
        Task SaveDealAsync(Deal deal);
        Task DeleteDealAsync(int id);
    }

    /// <summary>
    /// Lightweight CRM storage using browser localStorage.
    /// This avoids requiring new backend endpoints while providing a functional sales pipeline.
    /// </summary>
    public class CrmService : ICrmService
    {
        private readonly IJSRuntime _jsRuntime;
        private readonly IUserService _userService;
        private const string StorageKey = "crm.deals";

        public CrmService(IJSRuntime jsRuntime, IUserService userService)
        {
            _jsRuntime = jsRuntime;
            _userService = userService;
        }

        private async Task<List<Deal>> LoadAllAsync()
        {
            try
            {
                var json = await _jsRuntime.InvokeAsync<string>("localStorage.getItem", StorageKey);
                if (string.IsNullOrWhiteSpace(json)) return new List<Deal>();
                return JsonSerializer.Deserialize<List<Deal>>(json) ?? new List<Deal>();
            }
            catch
            {
                return new List<Deal>();
            }
        }

        private async Task PersistAsync(List<Deal> deals)
        {
            var json = JsonSerializer.Serialize(deals);
            await _jsRuntime.InvokeVoidAsync("localStorage.setItem", StorageKey, json);
        }

        public async Task<List<Deal>> GetDealsAsync()
        {
            return await LoadAllAsync();
        }

        public async Task SaveDealAsync(Deal deal)
        {
            var deals = await LoadAllAsync();

            if (deal.Id == null || deal.Id == 0)
            {
                var nextId = deals.Any() ? deals.Max(d => d.Id ?? 0) + 1 : 1;
                deal.Id = nextId;
                if (string.IsNullOrWhiteSpace(deal.CreatedAt))
                {
                    deal.CreatedAt = DateTime.Now.ToString("yyyy-MM-dd");
                }

                if (deal.OwnerUserId == null)
                {
                    var user = await _userService.GetCurrentUserAsync();
                    if (user?.Id != null)
                    {
                        deal.OwnerUserId = user.Id;
                    }
                }

                deals.Add(deal);
            }
            else
            {
                var existing = deals.FirstOrDefault(d => d.Id == deal.Id);
                if (existing != null)
                {
                    var index = deals.IndexOf(existing);
                    deals[index] = deal;
                }
                else
                {
                    deals.Add(deal);
                }
            }

            await PersistAsync(deals);
        }

        public async Task DeleteDealAsync(int id)
        {
            var deals = await LoadAllAsync();
            deals.RemoveAll(d => d.Id == id);
            await PersistAsync(deals);
        }
    }
}

