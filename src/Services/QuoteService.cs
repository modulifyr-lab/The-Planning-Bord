using ThePlanningBord.Models;

namespace ThePlanningBord.Services
{
    public interface IQuoteService
    {
        Task<List<Quote>> GetQuotesAsync(int? clientId = null);
        Task<long> AddQuoteAsync(Quote quote);
        Task UpdateQuoteAsync(Quote quote);
        Task DeleteQuoteAsync(int id);
        Task<List<QuoteItem>> GetQuoteItemsAsync(int quoteId);
        Task<long> AddQuoteItemAsync(QuoteItem item);
        Task UpdateQuoteItemAsync(QuoteItem item);
        Task DeleteQuoteItemAsync(int id);

        /// <summary>
        /// Converts an accepted quote into a Sales Order, mapping all line items,
        /// then marks the quote status as 'converted'.
        /// </summary>
        Task<long> ConvertToSalesOrderAsync(Quote quote, List<QuoteItem> items);
    }

    public class QuoteService : IQuoteService
    {
        private readonly ITauriInterop _tauri;
        private readonly IUserService _userService;
        private readonly ISalesService _salesService;

        public QuoteService(ITauriInterop tauri, IUserService userService, ISalesService salesService)
        {
            _tauri = tauri;
            _userService = userService;
            _salesService = salesService;
        }

        public async Task<List<Quote>> GetQuotesAsync(int? clientId = null)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<Quote>>("get_quotes", new { clientId, token });
        }

        public async Task<long> AddQuoteAsync(Quote quote)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("add_quote", new { quote, token });
        }

        public async Task UpdateQuoteAsync(Quote quote)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("update_quote", new { quote, token });
        }

        public async Task DeleteQuoteAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("delete_quote", new { id, token });
        }

        public async Task<List<QuoteItem>> GetQuoteItemsAsync(int quoteId)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<QuoteItem>>("get_quote_items", new { quoteId, token });
        }

        public async Task<long> AddQuoteItemAsync(QuoteItem item)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("add_quote_item", new { item, token });
        }

        public async Task UpdateQuoteItemAsync(QuoteItem item)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("update_quote_item", new { item, token });
        }

        public async Task DeleteQuoteItemAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("delete_quote_item", new { id, token });
        }

        public async Task<long> ConvertToSalesOrderAsync(Quote quote, List<QuoteItem> items)
        {
            // Build Sales Order from the quote
            var salesOrder = new SalesOrder
            {
                ClientId    = quote.ClientId,
                Status      = SalesOrderStatuses.Confirmed,
                Currency    = "USD",
                OrderDate   = DateTime.Now.ToString("yyyy-MM-dd"),
                TotalAmount = quote.TotalAmount,
                Notes       = $"Converted from Quote #{quote.QuoteNumber}",
                Lines = items.Select(i => new SalesOrderLine
                {
                    ServiceId  = i.ServiceId,
                    Quantity   = i.Quantity,
                    UnitPrice  = i.UnitPrice,
                    TotalPrice = i.TotalPrice,
                    Notes      = i.Description
                }).ToList()
            };

            var soId = await _salesService.CreateSalesOrderAsync(salesOrder);

            // Mark the source quote as converted
            quote.Status = QuoteStatuses.Converted;
            await UpdateQuoteAsync(quote);

            return soId;
        }
    }
}
