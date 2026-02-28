using Microsoft.JSInterop;
using System.Threading.Tasks;

namespace ThePlanningBord.Services
{
    public interface IPdfService
    {
        Task GeneratePdfAsync(string elementId, string filename);
    }

    public class PdfService : IPdfService
    {
        private readonly IJSRuntime _jsRuntime;

        public PdfService(IJSRuntime jsRuntime)
        {
            _jsRuntime = jsRuntime;
        }

        public async Task GeneratePdfAsync(string elementId, string filename)
        {
            await _jsRuntime.InvokeVoidAsync("pdfGenerator.generatePdf", elementId, filename);
        }
    }
}
