import { Printer, X } from 'lucide-react';
import type { PosReceiptData } from '../../types';
import { formatZmw } from '../../types';
import { QrCodeBox } from '../QrCodeBox';

interface PosReceiptModalProps {
  receipt: PosReceiptData;
  onClose: () => void;
}

export function PosReceiptModal({ receipt, onClose }: PosReceiptModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="bg-white border border-[#E2E5E9] max-w-md w-full p-6 space-y-5 rounded-sm">
        <div className="flex items-start justify-between border-b border-[#E2E5E9] pb-4">
          <div>
            <div className="font-display text-lg font-bold text-[#C8102E]">
              INNOWEAR FASHION COLLECTION
            </div>
            <div className="text-xs font-medium text-[#111317]">
              {receipt.branchName} · {receipt.branchCity}
            </div>
            {receipt.branchAddress && (
              <div className="text-[11px] text-[#5C6470]">{receipt.branchAddress}</div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="no-print text-[#5C6470] hover:text-[#111317]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="text-xs space-y-1.5">
          <div className="flex justify-between">
            <span className="text-[#5C6470]">Receipt / Order</span>
            <span className="font-mono font-bold text-[#C8102E]">
              {receipt.orderNumber}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#5C6470]">Customer</span>
            <span className="text-[#111317] font-medium">
              {receipt.customerName} · {receipt.customerPhone}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#5C6470]">Payment Rail</span>
            <span className="text-[#111317] font-medium">
              {receipt.paymentMethod} ({receipt.providerStatus || receipt.paymentStatus})
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#5C6470]">Date (CAT)</span>
            <span className="font-mono text-[#5C6470]">
              {new Date(receipt.createdAt).toLocaleString()}
            </span>
          </div>
        </div>

        <div className="border-y border-[#E2E5E9] py-3 space-y-2">
          {receipt.items.map((item, idx) => (
            <div key={idx} className="flex items-center justify-between text-xs">
              <div>
                <div className="text-[#111317] font-semibold">{item.productName}</div>
                <div className="font-mono text-[11px] text-[#5C6470]">
                  {item.sku} · {item.quantity} x {formatZmw(item.unitPrice)}
                </div>
              </div>
              <span className="font-mono tabular-nums font-semibold text-[#111317]">
                {formatZmw(item.unitPrice * item.quantity)}
              </span>
            </div>
          ))}
        </div>

        <div className="space-y-1 text-sm">
          {receipt.discountAmount && receipt.discountAmount > 0 ? (
            <div className="flex justify-between text-xs text-[#5C6470]">
              <span>Manager Discount</span>
              <span className="font-mono tabular-nums text-[#C8102E]">
                -{formatZmw(receipt.discountAmount)}
              </span>
            </div>
          ) : null}
          <div className="flex justify-between font-bold text-[#111317]">
            <span>Total Due (ZMW)</span>
            <span className="font-mono tabular-nums text-[#111317]">
              {formatZmw(receipt.totalAmount)}
            </span>
          </div>
          <div className="flex justify-between text-xs text-[#5C6470]">
            <span>Confirmed Paid</span>
            <span
              className={`font-mono tabular-nums font-semibold ${
                receipt.amountPaid >= receipt.totalAmount
                  ? 'text-[#15803D]'
                  : 'text-[#B45309]'
              }`}
            >
              {formatZmw(receipt.amountPaid)}
            </span>
          </div>
        </div>

        <div className="flex flex-col items-center gap-2 pt-1">
          <QrCodeBox
            value={receipt.orderNumber}
            label="INNOWEAR ZAMBIA · VERIFIED POS RECEIPT"
            size={110}
          />
          <p className="text-[10px] text-[#5C6470] text-center">
            Customer Support: WhatsApp 0777042907 · innocentlombe727@gmail.com
          </p>
        </div>

        <div className="no-print flex justify-end gap-3 pt-2">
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
            Print Receipt
          </button>
        </div>
      </div>
    </div>
  );
}
