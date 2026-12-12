import React, { useEffect } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { downloadPdf } from '../../lib/api';
import { formatCurrency } from '../../lib/utils';
import type { DocumentLineItem } from '../../../server/types';
import { Button } from '../ui/Primitives';
import { computeLineItemTotals } from './ErpLineItemGrid';

export interface PrintableDocumentData {
  documentType: 'Quote' | 'Purchase Order' | 'Sales Order' | 'Invoice' | 'Credit Note';
  documentNumber: string;
  status: string;
  issueDate: string;
  dueDate?: string;
  counterpartyLabel: string;
  counterpartyName: string;
  counterpartyEmail?: string;
  counterpartyAddress?: string;
  notes?: string;
  lineItems: DocumentLineItem[];
  totalAmountOverride?: number;
}

interface DocumentPrintModalProps {
  open: boolean;
  onClose: () => void;
  documentData: PrintableDocumentData | null;
}

export const DocumentPrintModal: React.FC<DocumentPrintModalProps> = ({
  open,
  onClose,
  documentData,
}) => {
  const { companyName, companyProfile } = useApp();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !documentData) return null;

  const totals = computeLineItemTotals(documentData.lineItems);
  const grandTotal =
    documentData.lineItems.length > 0
      ? totals.grandTotal
      : Number(documentData.totalAmountOverride ?? 0);

  const handleDownloadPdf = () => {
    downloadPdf({
      filename: `${documentData.documentNumber}.pdf`,
      title: `${documentData.documentType} ${documentData.documentNumber}`,
      subtitle: `Status: ${documentData.status} · Issued ${documentData.issueDate}`,
      companyName: companyProfile.legalName || companyName,
      summaryItems: [
        { label: documentData.counterpartyLabel, value: documentData.counterpartyName },
        { label: 'Issue Date', value: documentData.issueDate },
        { label: documentData.dueDate ? 'Due / Valid' : 'Status', value: documentData.dueDate || documentData.status },
        { label: 'Total Amount', value: formatCurrency(grandTotal) },
      ],
      headers: ['SKU', 'Description', 'Qty', 'Unit Price', 'Discount %', 'Tax %', 'Line Total'],
      rows: documentData.lineItems.map((li) => {
        const gross = li.quantity * li.unitPrice;
        const taxable = gross * (1 - (li.discountPct || 0) / 100);
        const lineTotal = taxable * (1 + (li.taxPct || 0) / 100);
        return [
          li.sku || '—',
          li.description,
          li.quantity,
          formatCurrency(li.unitPrice),
          `${li.discountPct || 0}%`,
          `${li.taxPct || 0}%`,
          formatCurrency(lineTotal),
        ];
      }),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="glass-tier-2 max-w-4xl w-full max-h-[92vh] rounded-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Preview Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.1] px-5 py-3 shrink-0">
          <div>
            <h3 className="text-sm font-semibold text-[#F3F4F6]">
              Print Preview — {documentData.documentType} {documentData.documentNumber}
            </h3>
            <p className="text-[11px] text-[#9CA3AF]">
              A4 Standardized Business Document · Company details pulled from Settings
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="xs" onClick={handleDownloadPdf}>
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </Button>
            <Button variant="primary" size="xs" onClick={() => window.print()}>
              <Printer className="w-3.5 h-3.5" />
              Print A4
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#F3F4F6]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Clean White A4 Sheet */}
        <div className="flex-1 overflow-y-auto bg-slate-900/50 p-4 sm:p-8 flex justify-center">
          <div className="print-a4-only w-full max-w-[780px] bg-white text-slate-900 rounded-md shadow-2xl p-8 sm:p-10 space-y-6">
            {/* Top Bar */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-5">
              <div className="space-y-1">
                <div className="text-lg font-bold tracking-tight text-slate-900">
                  {companyProfile.legalName || companyName}
                </div>
                <div className="text-xs text-slate-600 max-w-xs">{companyProfile.address}</div>
                <div className="text-xs text-slate-600">
                  {companyProfile.email} · {companyProfile.phone}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  Tax ID: {companyProfile.taxId}
                </div>
              </div>

              <div className="text-right space-y-1">
                <div className="text-xs font-semibold uppercase tracking-widest text-blue-600">
                  {documentData.documentType}
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {documentData.documentNumber}
                </div>
                <div className="text-xs text-slate-600">
                  Status: <span className="font-semibold text-slate-900">{documentData.status}</span>
                </div>
              </div>
            </div>

            {/* Counterparty & Document Metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {documentData.counterpartyLabel}
                </div>
                <div className="text-sm font-semibold text-slate-900">
                  {documentData.counterpartyName}
                </div>
                {documentData.counterpartyEmail && (
                  <div className="text-slate-600">{documentData.counterpartyEmail}</div>
                )}
                {documentData.counterpartyAddress && (
                  <div className="text-slate-600">{documentData.counterpartyAddress}</div>
                )}
              </div>

              <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Issue Date</span>
                  <span className="font-mono font-medium text-slate-900">{documentData.issueDate}</span>
                </div>
                {documentData.dueDate && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Due / Valid Until</span>
                    <span className="font-mono font-medium text-slate-900">{documentData.dueDate}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Prepared By</span>
                  <span className="font-medium text-slate-900">{companyProfile.legalName || companyName}</span>
                </div>
              </div>
            </div>

            {/* Itemized Table */}
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-white text-[11px] uppercase tracking-wider">
                    <th className="px-3 py-2 border-none">SKU</th>
                    <th className="px-3 py-2 border-none">Description</th>
                    <th className="px-3 py-2 border-none text-right">Qty</th>
                    <th className="px-3 py-2 border-none text-right">Unit Price</th>
                    <th className="px-3 py-2 border-none text-right">Tax</th>
                    <th className="px-3 py-2 border-none text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs text-slate-800">
                  {documentData.lineItems.map((li) => {
                    const gross = li.quantity * li.unitPrice;
                    const taxable = gross * (1 - (li.discountPct || 0) / 100);
                    const total = taxable * (1 + (li.taxPct || 0) / 100);
                    return (
                      <tr key={li.id}>
                        <td className="px-3 py-2 font-mono text-slate-600 border-none">
                          {li.sku || '—'}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900 border-none">
                          {li.description}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums border-none">
                          {li.quantity}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums border-none">
                          {formatCurrency(li.unitPrice)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums border-none">
                          {li.taxPct || 0}%
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900 border-none">
                          {formatCurrency(total)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Totals & Terms */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-start">
              <div className="text-xs text-slate-600 space-y-2">
                {documentData.notes && (
                  <div>
                    <div className="font-semibold text-slate-800 mb-0.5">Document Notes</div>
                    <p>{documentData.notes}</p>
                  </div>
                )}
                <div>
                  <div className="font-semibold text-slate-800 mb-0.5">Terms &amp; Remittance</div>
                  <p>{companyProfile.invoiceTerms}</p>
                </div>
              </div>

              <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-1.5 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">Subtotal</span>
                  <span className="font-mono text-slate-900">
                    {formatCurrency(documentData.lineItems.length > 0 ? totals.subtotal : grandTotal)}
                  </span>
                </div>
                {totals.discountTotal > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Discounts</span>
                    <span className="font-mono text-slate-900">-{formatCurrency(totals.discountTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Estimated Tax</span>
                  <span className="font-mono text-slate-900">{formatCurrency(totals.taxTotal)}</span>
                </div>
                <div className="border-t border-slate-300 pt-2 flex justify-between text-sm font-bold text-slate-900">
                  <span>Grand Total</span>
                  <span className="font-mono">{formatCurrency(grandTotal)}</span>
                </div>
              </div>
            </div>

            {/* Signature Line */}
            <div className="pt-8 border-t border-slate-200 grid grid-cols-2 gap-8 text-xs text-slate-500">
              <div>
                <div className="border-b border-slate-300 h-6 mb-1" />
                <span>Authorized Signature ({companyProfile.legalName || companyName})</span>
              </div>
              <div>
                <div className="border-b border-slate-300 h-6 mb-1" />
                <span>Acceptance Signature ({documentData.counterpartyName})</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
