using Microsoft.JSInterop;
using ThePlanningBord.Models;

namespace ThePlanningBord.Services
{
    public interface IFinanceService
    {
        Task<List<Payment>> GetPaymentsAsync();
        Task<FinanceOverview> GetFinanceOverviewAsync();
        Task<long> AddPaymentAsync(Payment payment);
        Task UpdatePaymentAsync(Payment payment);
        Task DeletePaymentAsync(int id);

        // Advanced Finance
        Task<List<Account>> GetAccountsAsync();
        Task<long> AddAccountAsync(Account account);
        Task<List<Invoice>> GetInvoicesAsync();
        Task<long> CreateInvoiceAsync(Invoice invoice);

        /// <summary>Marks an invoice as paid and posts the GL entry if accounts are configured.</summary>
        Task MarkInvoicePaidAsync(int invoiceId, double amount, string description);

        /// <summary>Auto-posts a GL entry when a Sales Order is confirmed. Skips gracefully if GL accounts aren't set up.</summary>
        Task PostSalesOrderToGlAsync(int soId, double amount, string label);

        /// <summary>Auto-posts a GL entry when a Purchase Order is received. Skips gracefully if GL accounts aren't set up.</summary>
        Task PostPurchaseOrderToGlAsync(int poId, double amount, string label);

        // General Ledger
        Task<List<GlAccount>> GetGlAccountsAsync();
        Task<List<GlEntry>> GetGlEntriesAsync(string? startDate, string? endDate);
        Task<long> AddGlAccountAsync(GlAccount account);
        Task<long> AddGlEntryAsync(GlEntry entry);

        // Expenses
        Task<List<Expense>> GetExpensesAsync();
        Task<long> SubmitExpenseAsync(Expense expense);
        Task UpdateExpenseStatusAsync(int id, string status);
        Task PostExpenseToGlAsync(Expense expense);
    }

    public class FinanceService : IFinanceService
    {
        private readonly ITauriInterop _tauri;
        private readonly IUserService _userService;

        public FinanceService(ITauriInterop tauri, IUserService userService)
        {
            _tauri = tauri;
            _userService = userService;
        }

        public async Task<List<Payment>> GetPaymentsAsync()
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<Payment>>("get_payments", new { token });
        }

        public async Task<FinanceOverview> GetFinanceOverviewAsync()
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<FinanceOverview>("get_finance_overview", new { token });
        }

        public async Task<long> AddPaymentAsync(Payment payment)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("add_payment", new { payment, token });
        }

        public async Task UpdatePaymentAsync(Payment payment)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("update_payment", new { payment, token });
        }

        public async Task DeletePaymentAsync(int id)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("delete_payment", new { id, token });
        }

        public async Task<List<Account>> GetAccountsAsync()
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<Account>>("get_accounts", new { token });
        }

        public async Task<long> AddAccountAsync(Account account)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("add_account", new { account, token });
        }

        public async Task<List<Invoice>> GetInvoicesAsync()
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<Invoice>>("get_invoices", new { token });
        }

        public async Task<long> CreateInvoiceAsync(Invoice invoice)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("create_invoice", new { invoice, token });
        }

        public async Task<List<Expense>> GetExpensesAsync()
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<Expense>>("get_expenses", new { token });
        }

        public async Task<long> SubmitExpenseAsync(Expense expense)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("submit_expense", new { exp = expense, token });
        }

        public async Task UpdateExpenseStatusAsync(int id, string status)
        {
            var token = await _userService.GetTokenAsync();
            await _tauri.InvokeVoidAsync("update_expense_status", new { id, status, token });
        }

        /// <summary>Marks an invoice as paid and posts the GL entry if accounts are configured.</summary>
        public async Task MarkInvoicePaidAsync(int invoiceId, double amount, string description)
        {
            // Record a completed income payment linked to the invoice
            var payment = new Payment
            {
                PaymentType = PaymentTypes.Income,
                Amount = amount,
                Status = PaymentStatuses.Completed,
                PaymentDate = DateTime.Now.ToString("yyyy-MM-dd"),
                Description = $"Invoice #{invoiceId} payment — {description}",
                PaymentMethod = PaymentMethods.BankTransfer,
                ReferenceNumber = $"INV-{invoiceId}",
                InvoiceId = invoiceId
            };
            await AddPaymentAsync(payment);

            // Auto-post GL: Debit Accounts Receivable (1100), Credit Sales Revenue (4000)
            await TryPostGlEntryAsync(
                referenceType: "Invoice",
                referenceId: invoiceId,
                description: $"Payment received — Invoice #{invoiceId}: {description}",
                debitAccountCode: "1100",
                creditAccountCode: "4000",
                amount: amount
            );
        }

        /// <summary>
        /// Auto-posts a GL entry for an approved expense.
        /// Uses a conventional mapping: Debit Expenses (6000), Credit Cash/Bank (1000).
        /// Skips gracefully if the required accounts are not present.
        /// </summary>
        public async Task PostExpenseToGlAsync(Expense expense)
        {
            if (expense == null || expense.Amount <= 0) return;

            var referenceId = expense.Id ?? 0;
            var label = string.IsNullOrWhiteSpace(expense.Description)
                ? $"Expense #{referenceId}"
                : expense.Description;

            await TryPostGlEntryAsync(
                referenceType: "Expense",
                referenceId: referenceId,
                description: $"Expense recorded — {label}",
                debitAccountCode: "6000",
                creditAccountCode: "1000",
                amount: expense.Amount
            );
        }

        public async Task PostSalesOrderToGlAsync(int soId, double amount, string label)
        {
            // Debit Accounts Receivable (1100), Credit Sales Revenue (4000)
            await TryPostGlEntryAsync(
                referenceType: "SalesOrder",
                referenceId: soId,
                description: $"Sales Order #{soId} confirmed — {label}",
                debitAccountCode: "1100",
                creditAccountCode: "4000",
                amount: amount
            );
        }

        public async Task PostPurchaseOrderToGlAsync(int poId, double amount, string label)
        {
            // Debit Purchases/Inventory (5000), Credit Accounts Payable (2100)
            await TryPostGlEntryAsync(
                referenceType: "PurchaseOrder",
                referenceId: poId,
                description: $"Purchase Order #{poId} received — {label}",
                debitAccountCode: "5000",
                creditAccountCode: "2100",
                amount: amount
            );
        }

        /// <summary>
        /// Looks up GL accounts by code and posts a balanced double-entry journal.
        /// Silently skips if the required accounts are not found (no Chart of Accounts configured yet).
        /// </summary>
        private async Task TryPostGlEntryAsync(
            string referenceType, int referenceId,
            string description,
            string debitAccountCode, string creditAccountCode,
            double amount)
        {
            try
            {
                var accounts = await GetGlAccountsAsync();
                var debitAcc  = accounts.FirstOrDefault(a => a.Code == debitAccountCode);
                var creditAcc = accounts.FirstOrDefault(a => a.Code == creditAccountCode);

                if (debitAcc == null || creditAcc == null)
                {
                    Console.WriteLine($"[Finance] GL auto-post skipped: accounts {debitAccountCode}/{creditAccountCode} not found.");
                    return;
                }

                var entry = new GlEntry
                {
                    TransactionDate = DateTime.Now.ToString("yyyy-MM-dd"),
                    Description     = description,
                    ReferenceType   = referenceType,
                    ReferenceId     = referenceId,
                    Lines = new List<GlEntryLine>
                    {
                        new() { AccountId = debitAcc.Id  ?? 0, Debit = amount, Credit = 0,      Description = description },
                        new() { AccountId = creditAcc.Id ?? 0, Debit = 0,      Credit = amount, Description = description }
                    }
                };

                await AddGlEntryAsync(entry);
                Console.WriteLine($"[Finance] GL auto-posted: {referenceType} #{referenceId} — {amount:C}");
            }
            catch (Exception ex)
            {
                // GL posting failure must NEVER block business operations
                Console.WriteLine($"[Finance] GL auto-post error ({referenceType} #{referenceId}): {ex.Message}");
            }
        }

        public async Task<List<GlAccount>> GetGlAccountsAsync()
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<GlAccount>>("get_gl_accounts", new { token });
        }

        public async Task<long> AddGlAccountAsync(GlAccount account)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("add_gl_account", new { account, token });
        }

        public async Task<List<GlEntry>> GetGlEntriesAsync(string? startDate, string? endDate)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<List<GlEntry>>("get_gl_entries", new { startDate, endDate, token });
        }

        public async Task<long> AddGlEntryAsync(GlEntry entry)
        {
            var token = await _userService.GetTokenAsync();
            return await _tauri.InvokeAsync<long>("add_gl_entry", new { entry, token });
        }
    }
}
