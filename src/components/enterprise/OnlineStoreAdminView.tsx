import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Mail,
  MessageCircle,
  PackageCheck,
  Receipt,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { QrCodeBox } from '../QrCodeBox';
import type { AdminPaymentOrderRow } from './PaymentsHubView';
import { formatZmw } from '../../types';
import {
  buildOrderWhatsAppUrl,
  buildWhatsAppUrl,
  CUSTOMER_SUPPORT_EMAIL,
  CUSTOMER_SUPPORT_WHATSAPP_DISPLAY,
} from '../../lib/whatsapp';

interface OnlineStoreAdminViewProps {
  orders: AdminPaymentOrderRow[];
  loading: boolean;
  customerStoreOpen24h: boolean;
  onOpenStorefront: () => void;
  onUpdateOrderStatus: (orderId: string, orderStatus: string, deliveryStatus: string) => void;
  onOpenInvoice: (order: AdminPaymentOrderRow) => void;
  onOpenReceipt: (order: AdminPaymentOrderRow) => void;
}

export function OnlineStoreAdminView({
  orders,
  loading,
  customerStoreOpen24h,
  onOpenStorefront,
  onUpdateOrderStatus,
  onOpenInvoice,
  onOpenReceipt,
}: OnlineStoreAdminViewProps) {
  const [copiedLink, setCopiedLink] = useState(false);

  const storefrontUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://innowear.zm';
    return window.location.origin;
  }, []);

  const onlineOrders = useMemo(
    () => orders.filter((o) => o.channel === 'online'),
    [orders]
  );

  const metrics = useMemo(() => {
    const totalSalesZmw = onlineOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
    const pendingDeliveryCount = onlineOrders.filter(
      (o) => (o.deliveryStatus || 'pending') !== 'delivered'
    ).length;
    const deliveredCount = onlineOrders.filter(
      (o) => (o.deliveryStatus || 'pending') === 'delivered'
    ).length;
    return {
      totalOrders: onlineOrders.length,
      totalSalesZmw,
      pendingDeliveryCount,
      deliveredCount,
    };
  }, [onlineOrders]);

  const handleCopyStoreLink = async () => {
    try {
      await navigator.clipboard.writeText(storefrontUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const whatsappShareUrl = buildWhatsAppUrl(
    `Shop INNOWEAR Fashion Collection online for clothes, shoes, bags, shorts, and T-shirts! Order directly here: ${storefrontUrl}`
  );

  return (
    <div className="space-y-6">
      {/* Shareable Customer Storefront Link & QR Panel */}
      <div className="bg-white border border-[#E2E5E9] p-6 rounded-sm grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#C8102E]">
              <Globe className="w-3.5 h-3.5" />
              CUSTOMER SHOPPING WEBSITE
            </span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-sm border border-[#A7F3D0] bg-[#ECFDF5] text-[#15803D]">
              {customerStoreOpen24h ? 'Open 24 Hours Online' : 'Store Hours Only'}
            </span>
          </div>

          <div>
            <h2 className="font-display text-xl font-bold text-[#111317]">
              INNOWEAR Shareable Customer Ordering Link
            </h2>
            <p className="text-xs text-[#5C6470] mt-1 leading-relaxed">
              Share this live link on WhatsApp, Facebook, or printed receipts so customers can browse
              men&apos;s &amp; women&apos;s fashion, pick sizes, pay via Airtel Money, MTN MoMo, Zamtel
              Money, or Bank Transfer, and track deliveries in real time.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              readOnly
              value={storefrontUrl}
              aria-label="Shareable customer ordering link"
              className="flex-1 border border-[#E2E5E9] bg-[#F8F9FA] px-3 py-2.5 text-xs font-mono text-[#111317] rounded-sm"
            />
            <button
              type="button"
              onClick={handleCopyStoreLink}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#1C1F24] hover:bg-[#313640] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink ? 'Link Copied' : 'Copy Ordering Link'}
            </button>
            <button
              type="button"
              onClick={onOpenStorefront}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Live Storefront
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[#5C6470]">
            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-[#15803D] hover:underline"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Share Storefront on WhatsApp ({CUSTOMER_SUPPORT_WHATSAPP_DISPLAY})
            </a>
            <span className="inline-flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#C8102E]" />
              Support Email: {CUSTOMER_SUPPORT_EMAIL}
            </span>
          </div>
        </div>

        <div className="lg:col-span-4 flex flex-col items-center justify-center p-4 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
          <QrCodeBox
            value={storefrontUrl}
            size={132}
            label="Scan to Order Online"
          />
          <p className="text-[11px] text-[#5C6470] text-center mt-2">
            Customers scan with any phone camera to open the store
          </p>
        </div>
      </div>

      {/* Online Store KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="flex items-center justify-between text-xs font-medium text-[#5C6470]">
            <span>Online Orders</span>
            <ShoppingBag className="w-4 h-4 text-[#C8102E]" />
          </div>
          <div className="font-mono text-2xl font-bold text-[#111317] tabular-nums mt-1">
            {metrics.totalOrders}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">Placed through customer web store</div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="flex items-center justify-between text-xs font-medium text-[#5C6470]">
            <span>Online Store Revenue</span>
            <Globe className="w-4 h-4 text-[#15803D]" />
          </div>
          <div className="font-mono text-2xl font-bold text-[#C8102E] tabular-nums mt-1">
            {formatZmw(metrics.totalSalesZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">Total ZMW online checkouts</div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="flex items-center justify-between text-xs font-medium text-[#5C6470]">
            <span>Active Deliveries</span>
            <Truck className="w-4 h-4 text-[#B45309]" />
          </div>
          <div className="font-mono text-2xl font-bold text-[#B45309] tabular-nums mt-1">
            {metrics.pendingDeliveryCount}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">Pending, packed, or in transit</div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="flex items-center justify-between text-xs font-medium text-[#5C6470]">
            <span>Completed Deliveries</span>
            <PackageCheck className="w-4 h-4 text-[#15803D]" />
          </div>
          <div className="font-mono text-2xl font-bold text-[#15803D] tabular-nums mt-1">
            {metrics.deliveredCount}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">Handed over to customers</div>
        </div>
      </div>

      {/* Live Online Orders Table */}
      <div className="bg-white border border-[#E2E5E9] rounded-sm">
        <div className="p-5 border-b border-[#E2E5E9] flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[#111317]">
              Online Customer Orders &amp; Dispatch Queue
            </h2>
            <p className="text-xs text-[#5C6470]">
              {loading
                ? 'Refreshing online orders...'
                : 'Update packing and courier status so customers see live updates in Track Order.'}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E5E9] bg-[#F8F9FA] text-xs text-[#5C6470] text-left">
                <th className="py-3 px-4 font-semibold">Order &amp; Tracking</th>
                <th className="py-3 px-4 font-semibold">Customer &amp; City</th>
                <th className="py-3 px-4 font-semibold">Items</th>
                <th className="py-3 px-4 font-semibold text-right">Total</th>
                <th className="py-3 px-4 font-semibold">Order Status</th>
                <th className="py-3 px-4 font-semibold">Delivery</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E5E9]">
              {onlineOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-xs text-[#5C6470]">
                    No online storefront orders recorded yet. Share the ordering link above to start receiving online orders.
                  </td>
                </tr>
              ) : (
                onlineOrders.map((o) => {
                  const primaryPayment = o.payments?.[0];
                  return (
                    <tr key={o.id} className="hover:bg-[#F8F9FA]">
                      <td className="py-3 px-4">
                        <div className="font-mono text-xs font-bold text-[#C8102E]">
                          {o.orderNumber}
                        </div>
                        <div className="font-mono text-[11px] text-[#5C6470]">
                          {o.trackingNumber || 'Pending tracking'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="font-semibold text-[#111317]">{o.customerName}</div>
                        <div className="text-[#5C6470]">
                          {o.customerPhone} · {o.customerCity || o.branchName}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#5C6470]">
                        {o.items.length} item(s) · {primaryPayment?.paymentMethod || 'Mobile Money'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#111317]">
                        {formatZmw(o.totalAmount)}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={o.orderStatus}
                          onChange={(e) =>
                            onUpdateOrderStatus(
                              o.id,
                              e.target.value,
                              o.deliveryStatus || 'pending'
                            )
                          }
                          className="border border-[#E2E5E9] px-2 py-1 text-xs bg-white text-[#111317] rounded-sm"
                        >
                          <option value="pending">Pending</option>
                          <option value="confirmed">Confirmed</option>
                          <option value="dispatched">Dispatched</option>
                          <option value="delivered">Delivered</option>
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={o.deliveryStatus || 'pending'}
                          onChange={(e) =>
                            onUpdateOrderStatus(o.id, o.orderStatus, e.target.value)
                          }
                          className="border border-[#E2E5E9] px-2 py-1 text-xs bg-white text-[#111317] rounded-sm"
                        >
                          <option value="pending">Pending</option>
                          <option value="packed">Packed</option>
                          <option value="in_transit">In Transit</option>
                          <option value="delivered">Delivered</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <a
                            href={buildOrderWhatsAppUrl({
                              orderNumber: o.orderNumber,
                              trackingNumber: o.trackingNumber,
                              totalAmount: o.totalAmount,
                              paymentMethod: primaryPayment?.paymentMethod,
                              branchName: o.branchName,
                            })}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 border border-[#A7F3D0] bg-[#ECFDF5] text-[#15803D] text-[11px] font-semibold rounded-sm whitespace-nowrap"
                          >
                            <MessageCircle className="w-3 h-3" />
                            WhatsApp
                          </a>
                          <button
                            type="button"
                            onClick={() => onOpenInvoice(o)}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-[#E2E5E9] hover:border-[#C8102E] text-[11px] font-semibold text-[#111317] rounded-sm whitespace-nowrap"
                          >
                            <FileText className="w-3 h-3 text-[#C8102E]" />
                            Invoice
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(o)}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-[#E2E5E9] hover:border-[#C8102E] text-[11px] font-semibold text-[#111317] rounded-sm whitespace-nowrap"
                          >
                            <Receipt className="w-3 h-3 text-[#C8102E]" />
                            Receipt
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
