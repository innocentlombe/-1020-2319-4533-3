import { useEffect, useState } from 'react';
import { Search, Package, Truck, CheckCircle2, MessageCircle, Mail } from 'lucide-react';
import { formatZmw } from '../types';
import { authFetch } from '../lib/firebase';
import {
  CUSTOMER_SUPPORT_EMAIL,
  CUSTOMER_SUPPORT_WHATSAPP_DISPLAY,
  buildOrderWhatsAppUrl,
  buildSupportMailtoUrl,
} from '../lib/whatsapp';

interface TrackOrderViewProps {
  initialOrderNumber?: string;
  isSignedIn: boolean;
}

interface TrackedOrder {
  orderNumber: string;
  orderStatus: string;
  totalAmount: number;
  amountPaid: number;
  createdAt: string;
  branchName: string;
  branchCity: string;
  branchPhone?: string | null;
  deliveryStatus: string | null;
  deliveryCity: string | null;
  deliveryAddress?: string | null;
  trackingNumber: string | null;
  paymentMethod?: string;
  paymentStatus?: string;
  providerStatus?: string;
  paymentReference?: string | null;
}

interface TrackedItem {
  productName: string;
  size: string;
  colour: string;
  quantity: number;
  unitPrice: string;
  subtotal: string;
}

const DELIVERY_STEPS = ['pending', 'packed', 'in_transit', 'delivered'];

export function TrackOrderView({ initialOrderNumber, isSignedIn }: TrackOrderViewProps) {
  const [query, setQuery] = useState(initialOrderNumber || 'REC-1002');
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [items, setItems] = useState<TrackedItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [myOrders, setMyOrders] = useState<TrackedOrder[]>([]);

  const lookupOrder = async (orderNumber: string) => {
    const clean = orderNumber.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(`/api/storefront/track/${encodeURIComponent(clean)}`);
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Receipt or tracking number not found.');
      }
      setOrder(data.order);
      setItems(data.items || []);
    } catch (err) {
      setOrder(null);
      setItems([]);
      setError(err instanceof Error ? err.message : 'Unable to track order.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialOrderNumber) {
      setQuery(initialOrderNumber);
      lookupOrder(initialOrderNumber);
    } else {
      lookupOrder('REC-1002');
    }
  }, [initialOrderNumber]);

  useEffect(() => {
    if (!isSignedIn) {
      setMyOrders([]);
      return;
    }
    authFetch('/api/storefront/my-orders')
      .then((r) => (r.ok ? r.json() : { orders: [] }))
      .then((d) => setMyOrders(d.orders || []))
      .catch(() => setMyOrders([]));
  }, [isSignedIn]);

  const currentStepIdx = order
    ? Math.max(0, DELIVERY_STEPS.indexOf(order.deliveryStatus || 'pending'))
    : 0;

  return (
    <div className="max-w-4xl mx-auto px-6 py-10 space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#C8102E] mb-1">
          INNOWEAR Fashion Collection · Dispatch &amp; Payment Lookup
        </p>
        <h1 className="font-display text-3xl font-bold text-[#111317] tracking-tight">
          Track Order &amp; Delivery Status
        </h1>
        <p className="text-sm text-[#5C6470] mt-1">
          Enter your order or tracking reference (e.g. REC-1001, REC-1002, REC-1004, or TRK-REC-1002) to check Airtel Money / MTN MoMo / Zamtel / Bank confirmation and delivery progress.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          lookupOrder(query);
        }}
        className="flex flex-col sm:flex-row gap-3"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#5C6470] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Order or Tracking Number (e.g. REC-1002 or TRK-REC-1002)"
            className="w-full bg-white border border-[#E2E5E9] focus:border-[#C8102E] outline-none pl-10 pr-4 py-2.5 text-sm font-mono uppercase text-[#111317] rounded-sm"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-2.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-sm font-semibold rounded-sm whitespace-nowrap shrink-0 transition-colors"
        >
          {loading ? 'Searching...' : 'Track Order'}
        </button>
      </form>

      {error && (
        <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#B91C1C] rounded-sm">
          {error}
        </div>
      )}

      {order && (
        <div className="bg-white border border-[#E2E5E9] p-6 space-y-6 rounded-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E2E5E9]">
            <div>
              <div className="text-xs text-[#5C6470]">
                {order.branchName} ({order.branchCity}) · Tracking {order.trackingNumber || 'Branch Pickup'}
              </div>
              <h2 className="font-display text-2xl font-bold text-[#111317] font-mono mt-0.5">
                {order.orderNumber}
              </h2>
              <div className="text-xs text-[#5C6470] mt-1">
                Delivery to: <span className="font-medium text-[#111317]">{order.deliveryAddress || order.deliveryCity || order.branchCity}</span>
              </div>
            </div>
            <div className="text-left sm:text-right">
              <div className="text-xs text-[#5C6470]">
                Payment ({order.paymentMethod || 'Mobile Money'})
              </div>
              <div className="font-mono text-base font-bold tabular-nums text-[#C8102E]">
                Paid {formatZmw(order.amountPaid)} of {formatZmw(order.totalAmount)}
              </div>
              <div className="text-[11px] font-medium mt-0.5 text-[#5C6470]">
                {order.providerStatus === 'PENDING_CONFIRMATION' || order.amountPaid < order.totalAmount
                  ? 'Awaiting payment verification or balance settlement'
                  : 'Payment verified & cleared'}
                {order.paymentReference ? ` · Ref: ${order.paymentReference}` : ''}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {DELIVERY_STEPS.map((step, idx) => {
              const reached = idx <= currentStepIdx;
              const label =
                step === 'pending'
                  ? 'Order Placed'
                  : step === 'packed'
                    ? 'Packed at Boutique'
                    : step === 'in_transit'
                      ? 'Courier In Transit'
                      : 'Delivered / Collected';
              return (
                <div
                  key={step}
                  className={`p-3.5 border rounded-sm ${
                    reached
                      ? 'border-[#C8102E] bg-[#FFF5F6] text-[#111317]'
                      : 'border-[#E2E5E9] bg-[#F8F9FA] text-[#5C6470]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-medium mb-1">
                    {idx === 3 ? (
                      <CheckCircle2 className={`w-3.5 h-3.5 ${reached ? 'text-[#C8102E]' : 'text-[#9CA3AF]'}`} />
                    ) : idx === 2 ? (
                      <Truck className={`w-3.5 h-3.5 ${reached ? 'text-[#C8102E]' : 'text-[#9CA3AF]'}`} />
                    ) : (
                      <Package className={`w-3.5 h-3.5 ${reached ? 'text-[#C8102E]' : 'text-[#9CA3AF]'}`} />
                    )}
                    <span className="tabular-nums font-mono">0{idx + 1}</span>
                  </div>
                  <div className="text-xs font-semibold">{label}</div>
                </div>
              );
            })}
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5C6470] mb-3">
              Itemized Fashion Order
            </h3>
            <div className="border border-[#E2E5E9] divide-y divide-[#E2E5E9] rounded-sm">
              {items.map((item, idx) => (
                <div key={idx} className="px-4 py-3 flex items-center justify-between text-sm">
                  <div>
                    <span className="font-medium text-[#111317]">{item.productName}</span>
                    <span className="text-xs text-[#5C6470] ml-2">
                      Size {item.size} · {item.colour} · Qty {item.quantity}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums font-semibold text-[#111317]">
                    {formatZmw(Number(item.subtotal))}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E5E9]">
            <span className="text-xs text-[#5C6470]">
              Customer Support · WhatsApp {CUSTOMER_SUPPORT_WHATSAPP_DISPLAY} · {CUSTOMER_SUPPORT_EMAIL}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={buildOrderWhatsAppUrl({
                  orderNumber: order.orderNumber,
                  trackingNumber: order.trackingNumber,
                  totalAmount: order.totalAmount,
                  paymentMethod: order.paymentMethod,
                  branchName: order.branchName,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#15803D] text-[#15803D] hover:bg-[#F0FDF4] text-xs font-semibold rounded-sm transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp {CUSTOMER_SUPPORT_WHATSAPP_DISPLAY}
              </a>
              <a
                href={buildSupportMailtoUrl(
                  `Support for Order ${order.orderNumber}`,
                  `Order Number: ${order.orderNumber}\nTracking: ${order.trackingNumber || 'N/A'}\nBranch: ${order.branchName}`
                )}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#E2E5E9] hover:border-[#C8102E] text-[#111317] text-xs font-semibold rounded-sm transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-[#C8102E]" />
                Email Support
              </a>
            </div>
          </div>
        </div>
      )}

      {myOrders.length > 0 && (
        <div className="bg-white border border-[#E2E5E9] p-6 rounded-sm">
          <h3 className="font-display text-lg font-semibold text-[#111317] mb-3">
            Your Recent Account Orders
          </h3>
          <div className="divide-y divide-[#E2E5E9]">
            {myOrders.map((mo) => (
              <button
                key={mo.orderNumber}
                type="button"
                onClick={() => {
                  setQuery(mo.orderNumber);
                  lookupOrder(mo.orderNumber);
                }}
                className="w-full py-3 flex items-center justify-between text-left hover:bg-[#F8F9FA] px-2 transition-colors"
              >
                <div>
                  <span className="font-mono text-sm font-semibold text-[#C8102E]">
                    {mo.orderNumber}
                  </span>
                  <span className="text-xs text-[#5C6470] ml-2">
                    {mo.branchName} · {mo.deliveryStatus || mo.orderStatus}
                  </span>
                </div>
                <span className="font-mono text-sm tabular-nums font-semibold text-[#111317]">
                  {formatZmw(mo.totalAmount)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
