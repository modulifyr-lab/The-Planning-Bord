using Microsoft.JSInterop;
using ThePlanningBord.Models;

namespace ThePlanningBord.Services
{
    /// <summary>
    /// Runs in the background and periodically validates the stored license key
    /// against the remote license server.  For subscriptions this ensures the
    /// app becomes aware of expiry without requiring a restart.
    ///
    /// Validation schedule
    /// -------------------
    ///   • On first call to EnsureValidatedAsync() (i.e. when MainLayout boots)
    ///   • Every 12 hours after that (configurable via CHECK_INTERVAL_HOURS)
    ///   • On demand via ForceCheckAsync()
    ///
    /// Grace period
    /// ------------
    ///   • If the server cannot be reached, up to 3 consecutive failures are
    ///     tolerated before the app is treated as "unverified".  This prevents
    ///     a bad network from locking out legitimate paying users.
    /// </summary>
    public interface ILicenseValidationService
    {
        /// <summary>Current validation state, updated after each check.</summary>
        LicenseValidationState State { get; }

        /// <summary>Fires whenever State changes.</summary>
        event Action<LicenseValidationState>? StateChanged;

        /// <summary>
        /// Called by MainLayout on startup.  Runs the first check immediately if
        /// one hasn't been done yet, then schedules periodic re-checks.
        /// </summary>
        Task EnsureValidatedAsync();

        /// <summary>Manually trigger a re-check right now.</summary>
        Task ForceCheckAsync();
    }

    public enum LicenseValidationStatus
    {
        /// <summary>Not yet checked.</summary>
        Unknown,
        /// <summary>License is valid and subscription is active.</summary>
        Valid,
        /// <summary>License key not found or invalid format.</summary>
        Invalid,
        /// <summary>Subscription has expired — renewal required.</summary>
        Expired,
        /// <summary>License was revoked / cancelled.</summary>
        Revoked,
        /// <summary>Could not reach the server.  Grace period may apply.</summary>
        Unreachable,
        /// <summary>Expired AND grace period used up.</summary>
        Blocked
    }

    public class LicenseValidationState
    {
        public LicenseValidationStatus Status { get; init; } = LicenseValidationStatus.Unknown;
        public string? Tier { get; init; }
        public string? BillingCycle { get; init; }
        public DateTime? NextBillingDate { get; init; }
        public string? ErrorMessage { get; init; }
        public DateTime CheckedAt { get; init; } = DateTime.UtcNow;

        public bool IsUsable =>
            Status == LicenseValidationStatus.Valid ||
            Status == LicenseValidationStatus.Unreachable; // grace period

        public bool ShowRenewalWarning =>
            Status == LicenseValidationStatus.Expired ||
            (Status == LicenseValidationStatus.Valid &&
             NextBillingDate.HasValue &&
             NextBillingDate.Value - DateTime.UtcNow < TimeSpan.FromDays(7));
    }

    public class LicenseValidationService : ILicenseValidationService, IAsyncDisposable
    {
        private readonly ISystemService _system;
        private readonly IJSRuntime _js;

        private static readonly TimeSpan CheckInterval   = TimeSpan.FromHours(12);
        private const            int     MaxNetworkFails = 3;

        private LicenseValidationState _state = new() { Status = LicenseValidationStatus.Unknown };
        private Timer?  _timer;
        private bool    _initialized;
        private int     _networkFailCount;
        private readonly SemaphoreSlim _lock = new(1, 1);

        public LicenseValidationState State => _state;
        public event Action<LicenseValidationState>? StateChanged;

        public LicenseValidationService(ISystemService system, IJSRuntime js)
        {
            _system = system;
            _js     = js;
        }

        public async Task EnsureValidatedAsync()
        {
            if (_initialized) return;
            _initialized = true;

            // First check immediately
            await RunCheckAsync();

            // Schedule periodic re-checks
            _timer = new Timer(
                async _ => await RunCheckAsync(),
                null,
                CheckInterval,
                CheckInterval
            );
        }

        public async Task ForceCheckAsync() => await RunCheckAsync();

        private async Task RunCheckAsync()
        {
            await _lock.WaitAsync();
            try
            {
                var newState = await DoValidateAsync();
                if (newState.Status != _state.Status ||
                    newState.NextBillingDate != _state.NextBillingDate)
                {
                    _state = newState;
                    StateChanged?.Invoke(_state);
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[LicenseValidation] Unexpected error: {ex.Message}");
            }
            finally
            {
                _lock.Release();
            }
        }

        private async Task<LicenseValidationState> DoValidateAsync()
        {
            LicenseInfo? info;
            try
            {
                info = await _system.GetLicenseInfoAsync();
            }
            catch
            {
                // Can't read local license info — treat as unknown
                return _state with { Status = LicenseValidationStatus.Unknown, CheckedAt = DateTime.UtcNow };
            }

            if (info == null || string.IsNullOrWhiteSpace(info.LicenseKey))
            {
                // No license stored locally — this is a fresh/unactivated install
                return new LicenseValidationState { Status = LicenseValidationStatus.Unknown };
            }

            // Call the remote license server through Tauri
            LicenseCheckResult result;
            try
            {
                var machineId = await _js.InvokeAsync<string>("getMachineId");
                result        = await _system.CheckLicenseTierAsync(info.LicenseKey, machineId);
                _networkFailCount = 0; // reset on success
            }
            catch (Exception ex)
            {
                // Network/server unreachable
                _networkFailCount++;
                Console.WriteLine($"[LicenseValidation] Server unreachable (fail #{_networkFailCount}): {ex.Message}");

                if (_networkFailCount <= MaxNetworkFails)
                {
                    // Grace period: keep last known state but mark as unreachable
                    return _state with
                    {
                        Status    = LicenseValidationStatus.Unreachable,
                        CheckedAt = DateTime.UtcNow
                    };
                }

                return new LicenseValidationState
                {
                    Status       = LicenseValidationStatus.Blocked,
                    ErrorMessage = $"License server unreachable after {_networkFailCount} attempts. Please check your connection.",
                    CheckedAt    = DateTime.UtcNow
                };
            }

            if (!result.Valid)
            {
                var status = result.ErrorCode switch
                {
                    "LICENSE_REVOKED"        => LicenseValidationStatus.Revoked,
                    "SUBSCRIPTION_EXPIRED"   => LicenseValidationStatus.Expired,
                    "LICENSE_EXPIRED"        => LicenseValidationStatus.Expired,
                    "KEY_NOT_FOUND"          => LicenseValidationStatus.Invalid,
                    _                        => LicenseValidationStatus.Invalid
                };

                return new LicenseValidationState
                {
                    Status       = status,
                    Tier         = result.Tier,
                    ErrorMessage = result.Message ?? "License validation failed.",
                    CheckedAt    = DateTime.UtcNow
                };
            }

            DateTime? nextBilling = null;
            if (!string.IsNullOrEmpty(result.NextBillingDate) &&
                DateTime.TryParse(result.NextBillingDate, out var nbd))
            {
                nextBilling = nbd;
            }
            else if (!string.IsNullOrEmpty(result.ExpiresAt) &&
                     DateTime.TryParse(result.ExpiresAt, out var exp))
            {
                nextBilling = exp;
            }

            return new LicenseValidationState
            {
                Status         = LicenseValidationStatus.Valid,
                Tier           = result.Tier,
                BillingCycle   = result.BillingCycle,
                NextBillingDate= nextBilling,
                CheckedAt      = DateTime.UtcNow
            };
        }

        public async ValueTask DisposeAsync()
        {
            if (_timer != null)
            {
                await _timer.DisposeAsync();
                _timer = null;
            }
        }
    }
}
