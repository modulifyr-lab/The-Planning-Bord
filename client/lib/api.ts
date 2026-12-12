import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function formatCurrency(val: number | undefined | null): string {
  const n = Number(val ?? 0);
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: n % 1 === 0 ? 0 : 2,
  }).format(n);
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const escape = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface PdfTableSection {
  heading?: string;
  headers: string[];
  rows: (string | number | null | undefined)[][];
}

export interface PdfExportOptions {
  filename: string;
  title: string;
  subtitle?: string;
  companyName?: string;
  orientation?: 'portrait' | 'landscape';
  summaryItems?: { label: string; value: string }[];
  headers?: string[];
  rows?: (string | number | null | undefined)[][];
  sections?: PdfTableSection[];
}

export function downloadPdf(options: PdfExportOptions) {
  const orientation = options.orientation ?? 'portrait';
  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  let cursorY = 42;

  // Header band
  doc.setFillColor(79, 70, 229);
  doc.rect(0, 0, pageWidth, 8, 'F');

  if (options.companyName) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(79, 70, 229);
    doc.text(options.companyName.toUpperCase(), margin, cursorY);
    cursorY += 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(23, 37, 84);
  doc.text(options.title, margin, cursorY);
  cursorY += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  const generatedText = `Generated ${new Date().toLocaleString()}${options.subtitle ? `  •  ${options.subtitle}` : ''}`;
  doc.text(generatedText, margin, cursorY);
  cursorY += 18;

  // Summary strip
  if (options.summaryItems && options.summaryItems.length > 0) {
    const items = options.summaryItems.slice(0, 4);
    const gap = 10;
    const boxW = (pageWidth - margin * 2 - gap * (items.length - 1)) / items.length;
    const boxH = 44;

    items.forEach((item, idx) => {
      const x = margin + idx * (boxW + gap);
      doc.setFillColor(244, 247, 255);
      doc.setDrawColor(214, 222, 245);
      doc.roundedRect(x, cursorY, boxW, boxH, 6, 6, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(96, 113, 155);
      doc.text(item.label.toUpperCase(), x + 10, cursorY + 15);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(23, 37, 84);
      doc.text(String(item.value), x + 10, cursorY + 33);
    });

    cursorY += boxH + 18;
  }

  const sections: PdfTableSection[] =
    options.sections && options.sections.length > 0
      ? options.sections
      : options.headers && options.rows
        ? [{ headers: options.headers, rows: options.rows }]
        : [];

  sections.forEach((section, index) => {
    if (section.heading) {
      if (index > 0) cursorY += 8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(23, 37, 84);
      doc.text(section.heading, margin, cursorY);
      cursorY += 8;
    }

    autoTable(doc, {
      startY: cursorY,
      head: [section.headers],
      body: section.rows.map((row) => row.map((cell) => String(cell ?? ''))),
      margin: { left: margin, right: margin },
      theme: 'striped',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 6,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.25,
      },
      headStyles: {
        fillColor: [79, 70, 229],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 255],
      },
    });

    const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
    cursorY = (finalY ?? cursorY + 40) + 18;
  });

  // Footer with page numbers
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    const pageH = doc.internal.pageSize.getHeight();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text('Offline Report Export', margin, pageH - 20);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, pageH - 20, { align: 'right' });
  }

  doc.save(options.filename);
}

