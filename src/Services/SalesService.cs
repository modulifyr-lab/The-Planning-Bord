using ThePlanningBord.Models;

namespace ThePlanningBord.Services
{
    public interface ISalesService
    {
        Task<List<SalesOrder>> GetSalesOrdersAsync();
        Task<SalesOrder?> GetSalesOrderAsync(int id);
        Task<long> CreateSalesOrderAsync(SalesOrder order);
        Task UpdateSalesOrderStatusAsync(int id, string status);
        Task ShipSalesOrderAsync(int id);
        Task CreateSalesReturnAsync(int id);
    }

    public class SalesService : ISalesService
    {
        private readonly ITauriInterop _tauri;
        private readonly IUserService _userService;

        public SalesService(ITauriInterop tauri, IUserService userService)
        {
            _tauri = tauri;
            _userService = userService;
        }

        public async Task<List<SalesOrder>> GetSalesOrdersAsync()
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<SalesOrder>>("get_sales_orders", new { token });
        }

        public async Task<SalesOrder?> GetSalesOrderAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<SalesOrder?>("get_sales_order", new { id, token });
        }

        public async Task<long> CreateSalesOrderAsync(SalesOrder order)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("create_sales_order", new { order, token });
        }

        public async Task UpdateSalesOrderStatusAsync(int id, string status)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("update_sales_order_status", new { id, status, token });
        }

        public async Task ShipSalesOrderAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("ship_sales_order", new { id, token });
        }

        public async Task CreateSalesReturnAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("create_sales_return", new { id, token });
        }
    }
}
