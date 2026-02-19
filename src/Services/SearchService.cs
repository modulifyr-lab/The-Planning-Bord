namespace ThePlanningBord.Services
{
    public class SearchResult
    {
        public string Title { get; set; } = "";
        public string? Subtitle { get; set; }
        public string Type { get; set; } = "";
        public string Icon { get; set; } = "📄";
        public string? Url { get; set; }
        public int? Id { get; set; }
    }

    public interface ISearchService
    {
        Task<List<SearchResult>> GlobalSearchAsync(string query);
    }

    public class SearchService : ISearchService
    {
        private readonly ITauriInterop _tauri;
        private readonly IUserService _userService;

        public SearchService(ITauriInterop tauri, IUserService userService)
        {
            _tauri = tauri;
            _userService = userService;
        }

        public async Task<List<SearchResult>> GlobalSearchAsync(string query)
        {
            var results = new List<SearchResult>();
            var token = await _userService.GetTokenAsync();

            try
            {
                var searchResults = await _tauri.InvokeAsync<List<SearchResult>>("global_search", new { query, token });
                return searchResults ?? new List<SearchResult>();
            }
            catch (Exception ex)
            {
                Console.WriteLine($"SearchService.GlobalSearchAsync error: {ex.Message}");
                return new List<SearchResult>();
            }
        }
    }
}
