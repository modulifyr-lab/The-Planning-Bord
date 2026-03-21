using Microsoft.JSInterop;

namespace ThePlanningBord.Services
{
    public interface IThemeService : IDisposable
    {
        Task InitializeAsync();
        Task SetThemeAsync(string theme);
        Task<string> GetThemePreferenceAsync();
        Task SetAccentThemeAsync(string accentTheme);
        Task<string> GetAccentThemePreferenceAsync();
        string CurrentTheme { get; }
        string CurrentAccentTheme { get; }
        event Action<string>? ThemeChanged;
        event Action<string>? AccentThemeChanged;
        event Action<bool>? SystemThemeChanged;
    }

    public class ThemeService : IThemeService, IDisposable
    {
        private readonly IJSRuntime _js;
        private DotNetObjectReference<ThemeService>? _dotNetRef;
        private string _currentTheme = "light";
        private string _currentAccentTheme = "default";

        public string CurrentTheme => _currentTheme;
        public string CurrentAccentTheme => _currentAccentTheme;
        public event Action<string>? ThemeChanged;
        public event Action<string>? AccentThemeChanged;
        public event Action<bool>? SystemThemeChanged;

        public ThemeService(IJSRuntime js)
        {
            _js = js;
        }

        public async Task InitializeAsync()
        {
            _currentTheme = await GetThemePreferenceAsync();
            _currentAccentTheme = await GetAccentThemePreferenceAsync();
            _dotNetRef = DotNetObjectReference.Create(this);
            await _js.InvokeVoidAsync("appInterop.theme.init", _dotNetRef);
        }

        public async Task SetThemeAsync(string theme)
        {
            _currentTheme = theme;
            await _js.InvokeVoidAsync("appInterop.theme.apply", theme);
            ThemeChanged?.Invoke(theme);
        }

        public async Task SetAccentThemeAsync(string accentTheme)
        {
            _currentAccentTheme = accentTheme;
            await _js.InvokeVoidAsync("appInterop.theme.applyAccent", accentTheme);
            AccentThemeChanged?.Invoke(accentTheme);
        }

        public async Task<string> GetThemePreferenceAsync()
        {
            try
            {
                return await _js.InvokeAsync<string>("appInterop.theme.getPreference");
            }
            catch (JSException)
            {
                return "system";
            }
        }

        public async Task<string> GetAccentThemePreferenceAsync()
        {
            try
            {
                return await _js.InvokeAsync<string>("appInterop.theme.getAccentPreference");
            }
            catch (JSException)
            {
                return "default";
            }
        }

        [JSInvokable]
        public void OnSystemThemeChanged(bool isDark)
        {
            SystemThemeChanged?.Invoke(isDark);
        }

        public void Dispose()
        {
            _dotNetRef?.Dispose();
            _dotNetRef = null;
        }
    }
}
