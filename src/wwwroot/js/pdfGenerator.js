window.pdfGenerator = {
    generatePdf: function (elementId, filename) {
        return new Promise((resolve, reject) => {
            const element = document.getElementById(elementId);
            if (!element) {
                reject("Element not found: " + elementId);
                return;
            }

            // Add a class to temporarily hide buttons or UI elements during print
            element.classList.add('pdf-render-mode');

            var opt = {
                margin: 0.5,
                filename: filename || 'document.pdf',
                image: { type: 'jpeg', quality: 0.98 },
                html2canvas: { scale: 2, useCORS: true },
                jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' }
            };

            // Wait for any images to load naturally, then generate
            setTimeout(() => {
                html2pdf().set(opt).from(element).save().then(() => {
                    element.classList.remove('pdf-render-mode');
                    resolve();
                }).catch(err => {
                    element.classList.remove('pdf-render-mode');
                    reject(err.toString());
                });
            }, 100);
        });
    }
};
