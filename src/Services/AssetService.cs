using System.Text.Json;
using Microsoft.JSInterop;
using ThePlanningBord.Models;

namespace ThePlanningBord.Services
{
    public interface IAssetService
    {
        Task<List<Asset>> GetAssetsAsync();
        Task SaveAssetAsync(Asset asset);
        Task DeleteAssetAsync(int id);
    }

    /// <summary>
    /// Local-storage-backed asset catalogue for desktop use.
    /// </summary>
    public class AssetService : IAssetService
    {
        private readonly ITauriInterop _tauri;
        private readonly IUserService _userService;

        public AssetService(ITauriInterop tauri, IUserService userService)
        {
            _tauri = tauri;
            _userService = userService;
        }

        public async Task<List<Asset>> GetAssetsAsync()
        {
            Console.WriteLine("AssetService.GetAssetsAsync: Fetching assets from DB");
            var token = await _userService.GetTokenAsync();
            try
            {
                var result = await _tauri.InvokeAsync<List<Asset>>("get_assets", new { token });
                Console.WriteLine($"AssetService.GetAssetsAsync: Successfully fetched {result?.Count ?? 0} assets");
                return result ?? new List<Asset>();
            }
            catch (Exception ex)
            {
                Console.WriteLine($"AssetService.GetAssetsAsync: Error fetching assets - {ex.Message}");
                throw;
            }
        }

        public async Task SaveAssetAsync(Asset asset)
        {
            Console.WriteLine($"AssetService.SaveAssetAsync: Saving asset '{asset.Name}'");
            var token = await _userService.GetTokenAsync();
            try
            {
                await _tauri.InvokeAsync<long>("save_asset", new { asset, token });
                Console.WriteLine($"AssetService.SaveAssetAsync: Successfully saved asset '{asset.Name}'");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"AssetService.SaveAssetAsync: Error saving asset - {ex.Message}");
                throw;
            }
        }

        public async Task DeleteAssetAsync(int id)
        {
            Console.WriteLine($"AssetService.DeleteAssetAsync: Deleting asset with ID {id}");
            var token = await _userService.GetTokenAsync();
            try
            {
                await _tauri.InvokeVoidAsync("delete_asset", new { id, token });
                Console.WriteLine($"AssetService.DeleteAssetAsync: Successfully deleted asset with ID {id}");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"AssetService.DeleteAssetAsync: Error deleting asset - {ex.Message}");
                throw;
            }
        }
    }
}

