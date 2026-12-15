import { Printer, X } from 'lucide-react';
import type { InvoiceData } from '../../types';
import { formatZmw } from '../../types';
import { QrCodeBox } from '../QrCodeBox';

interface InvoiceModalProps {
  invoice: InvoiceData;
  onClose: () => void;
}

export function InvoiceModal({ invoice, onClose }: InvoiceModalProps) {
  const balanceDue = Math.max(0, invoice.totalAmount - invoice.amountPaid);
  const netExclVat = Math.round((invoice.totalAmount / 1.16) * 100) / 100;
  const vatAmount = Math.round((invoice.totalAmount - netExclVat) * 100) / 100;

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="bg-white border border-[#E2E5E9] max-w-2xl w-full p-6 space-y-5 rounded-sm max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between border-b border-[#E2E5E9] pb-4 gap-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#C8102E]">
              COMMERCIAL TAX INVOICE
            </div>
            <div className="font-display text-xl font-bold text-[#111317]">
              INNOWEAR FASHION COLLECTION
            </div>
            <div className="text-xs text-[#5C6470]">
              {invoice.branchName} · {invoice.branchCity}
              {invoice.branchAddress ? ` · ${invoice.branchAddress}` : ''}
            </div>
          </div>
          <div className="flex items-start gap-3">
            <div className="text-right">
              <div className="font-mono text-sm font-bold text-[#C8102E]">{invoice.invoiceNumber}</div>
              <div className="text-[11px] text-[#5C6470]">Order {invoice.orderNumber}</div>
              <div className="text-[11px] font-mono text-[#5C6470]">
                {new Date(invoice.createdAt).toLocaleDateString('en-ZM')}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="no-print p-1 text-[#5C6470] hover:text-[#111317]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#F8F9FA] border border-[#E2E5E9] p-4 rounded-sm text-xs">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#5C6470] mb-1">
              Billed To
            </div>
            <div className="font-bold text-[#111317]">{invoice.customerName}</div>
            <div className="text-[#5C6470]">{invoice.customerPhone}</div>
            {invoice.customerCity && <div className="text-[#5C6470]">{invoice.customerCity}</div>}
          </div>
          <div className="sm:text-right">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#5C6470] mb-1">
              Settlement Status
            </div>
            <div className="font-semibold text-[#111317]">{invoice.paymentMethod}</div>
            <div
              className={`font-bold mt-0.5 ${
                balanceDue > 0 ? 'text-[#B45309]' : 'text-[#15803D]'
              }`}
            >
              {balanceDue > 0 ? `PARTIAL · DUE ${formatZmw(balanceDue)}` : 'SETTLED IN FULL'}
            </div>
          </div>
        </div>

        <div className="border border-[#E2E5E9] rounded-sm overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8F9FA] border-b border-[#E2E5E9] text-[#5C6470] text-left">
                <th className="py-2.5 px-3 font-semibold">Item &amp; SKU</th>
                <th className="py-2.5 px-3 font-semibold text-right">Qty</th>
                <th className="py-2.5 px-3 font-semibold text-right">Unit Price</th>
                <th className="py-2.5 px-3 font-semibold text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E5E9]">
              {invoice.items.map((item, idx) => (
                <tr key={idx}>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-[#111317]">{item.productName}</div>
                    <div className="font-mono text-[11px] text-[#5C6470]">
                      {item.sku}
                      {item.size ? ` · Size ${item.size}` : ''}
                      {item.colour ? ` · ${item.colour}` : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{item.quantity}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {formatZmw(item.unitPrice)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#111317]">
                    {formatZmw(item.subtotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 border-t border-[#E2E5E9] pt-4">
          <QrCodeBox
            value={`${invoice.invoiceNumber}|${invoice.orderNumber}|${invoice.totalAmount.toFixed(2)}`}
            label="INNOWEAR VERIFIED INVOICE"
            size={96}
          />
          <div className="w-full sm:w-64 space-y-1.5 text-xs">
            <div className="flex justify-between text-[#5C6470]">
              <span>Taxable Value (Excl. VAT)</span>
              <span className="font-mono tabular-nums">{formatZmw(netExclVat)}</span>
            </div>
            <div className="flex justify-between text-[#5C6470]">
              <span>ZRA VAT (16% Included)</span>
              <span className="font-mono tabular-nums">{formatZmw(vatAmount)}</span>
            </div>
            {invoice.discountAmount > 0 && (
              <div className="flex justify-between text-[#15803D]">
                <span>Approved Discount</span>
                <span className="font-mono tabular-nums">-{formatZmw(invoice.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between pt-1.5 border-t border-[#E2E5E9] font-bold text-sm text-[#111317]">
              <span>Invoice Total (ZMW)</span>
              <span className="font-mono tabular-nums">{formatZmw(invoice.totalAmount)}</span>
            </div>
            <div className="flex justify-between text-[#15803D]">
              <span>Confirmed Paid</span>
              <span className="font-mono tabular-nums font-semibold">
                {formatZmw(invoice.amountPaid)}
              </span>
            </div>
            <div className="flex justify-between font-bold text-[#C8102E]">
              <span>Balance Outstanding</span>
              <span className="font-mono tabular-nums">{formatZmw(balanceDue)}</span>
            </div>
          </div>
        </div>

        <div className="no-print flex justify-end gap-3 pt-2 border-t border-[#E2E5E9]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-[#E2E5E9] text-xs font-semibold text-[#111317] rounded-sm"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Invoice PDF
          </button>
        </div>
      </div>
    </div>
  );
}
