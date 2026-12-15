import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Receipt,
  Search,
  Smartphone,
  Wallet,
  XCircle,
} from 'lucide-react';
import type { NotificationsDashboardPayload } from '../../types';
import { formatZmw } from '../../types';

export interface AdminPaymentOrderRow {
  id: string;
  orderNumber: string;
  channel: string;
  orderStatus: string;
  discountAmount: number;
  totalAmount: number;
  amountPaid: number;
  createdAt: string;
  branchId: string;
  branchName: string;
  customerName: string;
  customerPhone: string;
  customerCity: string | null;
  deliveryStatus: string | null;
  trackingNumber: string | null;
  items: Array<{
    productName: string;
    size: string;
    colour: string;
    sku: string;
    quantity: number;
    unitPrice: string;
    subtotal: string;
  }>;
  payments?: Array<{
    id: string;
    paymentMethod: string;
    amount: number;
    referenceNumber: string | null;
    paymentStatus: string;
    providerConfirmed: boolean;
    providerStatus: string;
  }>;
}

interface PaymentsHubViewProps {
  orders: AdminPaymentOrderRow[];
  notificationsData: NotificationsDashboardPayload | null;
  isManagerOrAdmin: boolean;
  loading: boolean;
  onConfirmProviderPayment: (paymentId: string, action: 'confirm' | 'fail') => void;
  onOpenCollectModal: (order: AdminPaymentOrderRow) => void;
  onOpenReceipt: (order: AdminPaymentOrderRow) => void;
}

const RAIL_LIST = [
  'Airtel Money',
  'MTN MoMo',
  'Zamtel Money',
  'Bank Transfer',
  'Cash',
  'Card',
] as const;

export function PaymentsHubView({
  orders,
  notificationsData,
  isManagerOrAdmin,
  loading,
  onConfirmProviderPayment,
  onOpenCollectModal,
  onOpenReceipt,
}: PaymentsHubViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [railFilter, setRailFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const paymentRows = useMemo(() => {
    const flattened: Array<{
      paymentId: string;
      order: AdminPaymentOrderRow;
      paymentMethod: string;
      amount: number;
      referenceNumber: string | null;
      paymentStatus: string;
      providerStatus: string;
    }> = [];

    orders.forEach((order) => {
      if (order.payments && order.payments.length > 0) {
        order.payments.forEach((p) => {
          flattened.push({
            paymentId: p.id,
            order,
            paymentMethod: p.paymentMethod,
            amount: Number(p.amount || 0),
            referenceNumber: p.referenceNumber,
            paymentStatus: p.paymentStatus,
            providerStatus: p.providerStatus,
          });
        });
      } else {
        flattened.push({
          paymentId: `order-${order.id}`,
          order,
          paymentMethod: 'Unrecorded',
          amount: Number(order.amountPaid || 0),
          referenceNumber: null,
          paymentStatus: order.amountPaid >= order.totalAmount ? 'paid' : 'unpaid',
          providerStatus: order.amountPaid >= order.totalAmount ? 'CONFIRMED' : 'PENDING_CONFIRMATION',
        });
      }
    });

    return flattened;
  }, [orders]);

  const railTotals = useMemo(() => {
    const map = new Map<string, { amount: number; count: number; pendingCount: number }>();
    RAIL_LIST.forEach((rail) => map.set(rail, { amount: 0, count: 0, pendingCount: 0 }));

    paymentRows.forEach((row) => {
      const key = map.has(row.paymentMethod) ? row.paymentMethod : 'Cash';
      const entry = map.get(key) || { amount: 0, count: 0, pendingCount: 0 };
      if (row.providerStatus === 'CONFIRMED') {
        entry.amount += row.amount;
      }
      if (row.providerStatus === 'PENDING_CONFIRMATION') {
        entry.pendingCount += 1;
      }
      entry.count += 1;
      map.set(key, entry);
    });

    return RAIL_LIST.map((rail) => ({
      rail,
      ...(map.get(rail) || { amount: 0, count: 0, pendingCount: 0 }),
    }));
  }, [paymentRows]);

  const summary = useMemo(() => {
    let confirmedZmw = 0;
    let pendingZmw = 0;
    let failedZmw = 0;
    let pendingCount = 0;

    paymentRows.forEach((row) => {
      if (row.providerStatus === 'CONFIRMED') {
        confirmedZmw += row.amount;
      } else if (row.providerStatus === 'PENDING_CONFIRMATION') {
        pendingZmw += row.amount;
        pendingCount += 1;
      } else if (row.providerStatus === 'FAILED') {
        failedZmw += row.amount;
      }
    });

    const outstandingZmw = orders.reduce(
      (acc, o) => acc + Math.max(0, Number(o.totalAmount || 0) - Number(o.amountPaid || 0)),
      0
    );

    return {
      confirmedZmw:
        confirmedZmw > 0
          ? confirmedZmw
          : notificationsData?.summary?.confirmedPaymentsZmw ?? 0,
      pendingZmw:
        pendingZmw > 0 ? pendingZmw : notificationsData?.summary?.pendingPaymentsZmw ?? 0,
      failedZmw:
        failedZmw > 0 ? failedZmw : notificationsData?.summary?.failedPaymentsZmw ?? 0,
      pendingCount,
      outstandingZmw,
    };
  }, [paymentRows, orders, notificationsData]);

  const pendingQueue = useMemo(
    () => paymentRows.filter((row) => row.providerStatus === 'PENDING_CONFIRMATION'),
    [paymentRows]
  );

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return paymentRows.filter((row) => {
      if (railFilter !== 'ALL' && row.paymentMethod !== railFilter) return false;
      if (statusFilter !== 'ALL' && row.providerStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        row.order.orderNumber.toLowerCase().includes(q) ||
        row.order.customerName.toLowerCase().includes(q) ||
        row.order.customerPhone.toLowerCase().includes(q) ||
        (row.referenceNumber || '').toLowerCase().includes(q) ||
        row.paymentMethod.toLowerCase().includes(q)
      );
    });
  }, [paymentRows, railFilter, statusFilter, searchTerm]);

  return (
    <div className="space-y-6">
      {/* Top Payment Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="flex items-center justify-between text-xs font-medium text-[#5C6470]">
            <span>Confirmed Payments</span>
            <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
          </div>
          <div className="font-mono text-2xl font-bold text-[#15803D] tabular-nums mt-1">
            {formatZmw(summary.confirmedZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">
            Verified across Mobile Money, Bank &amp; Till
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="flex items-center justify-between text-xs font-medium text-[#5C6470]">
            <span>Pending Verification</span>
            <Clock className="w-4 h-4 text-[#B45309]" />
          </div>
          <div className="font-mono text-2xl font-bold text-[#B45309] tabular-nums mt-1">
            {formatZmw(summary.pendingZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
            {summary.pendingCount} electronic settlement(s) awaiting review
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="flex items-center justify-between text-xs font-medium text-[#5C6470]">
            <span>Customer Balances Due</span>
            <Wallet className="w-4 h-4 text-[#C8102E]" />
          </div>
          <div className="font-mono text-2xl font-bold text-[#C8102E] tabular-nums mt-1">
            {formatZmw(summary.outstandingZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">
            Unpaid or partially settled orders
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="flex items-center justify-between text-xs font-medium text-[#5C6470]">
            <span>Failed / Rejected</span>
            <XCircle className="w-4 h-4 text-[#B91C1C]" />
          </div>
          <div className="font-mono text-2xl font-bold text-[#111317] tabular-nums mt-1">
            {formatZmw(summary.failedZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">
            Reversed or unconfirmed provider transactions
          </div>
        </div>
      </div>

      {/* Payment Rail Breakdown */}
      <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm space-y-4">
        <div className="flex items-center justify-between border-b border-[#E2E5E9] pb-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#111317]">
              Zambia Payment Rails Breakdown
            </h2>
            <p className="text-xs text-[#5C6470]">
              Live confirmed collections by Airtel Money, MTN MoMo, Zamtel Money, Bank Transfer, Card, and Cash.
            </p>
          </div>
          <Smartphone className="w-4 h-4 text-[#C8102E]" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {railTotals.map((item) => (
            <button
              key={item.rail}
              type="button"
              onClick={() => setRailFilter((prev) => (prev === item.rail ? 'ALL' : item.rail))}
              className={`text-left p-3.5 border rounded-sm transition-colors ${
                railFilter === item.rail
                  ? 'border-[#C8102E] bg-[#FFF5F6]'
                  : 'border-[#E2E5E9] bg-[#F8F9FA] hover:border-[#111317]'
              }`}
            >
              <div className="text-xs font-semibold text-[#111317] truncate">{item.rail}</div>
              <div className="font-mono text-sm font-bold text-[#C8102E] tabular-nums mt-1">
                {formatZmw(item.amount)}
              </div>
              <div className="text-[11px] text-[#5C6470] mt-1 tabular-nums">
                {item.count} tx · {item.pendingCount} pending
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Pending Electronic Confirmation Queue */}
      {pendingQueue.length > 0 && (
        <div className="bg-white border border-[#FDE68A] p-5 rounded-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#B45309]" />
              <h2 className="font-display text-base font-bold text-[#111317]">
                Pending Provider Confirmations ({pendingQueue.length})
              </h2>
            </div>
            <span className="text-xs text-[#92400E] font-medium">
              Verify mobile money SMS or bank reference before releasing dispatch
            </span>
          </div>
          <div className="divide-y divide-[#E2E5E9]">
            {pendingQueue.map((row) => (
              <div
                key={row.paymentId}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[#C8102E]">
                      {row.order.orderNumber}
                    </span>
                    <span className="font-semibold text-[#111317]">{row.paymentMethod}</span>
                    {row.referenceNumber && (
                      <span className="font-mono text-[#5C6470]">Ref: {row.referenceNumber}</span>
                    )}
                  </div>
                  <div className="text-[#5C6470]">
                    {row.order.customerName} ({row.order.customerPhone}) · {row.order.branchName}
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="font-mono font-bold text-sm text-[#111317] tabular-nums">
                    {formatZmw(row.amount)}
                  </span>
                  {!row.paymentId.startsWith('order-') && (
                    <>
                      <button
                        type="button"
                        onClick={() => onConfirmProviderPayment(row.paymentId, 'confirm')}
                        className="px-3 py-1.5 bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold rounded-sm whitespace-nowrap"
                      >
                        Confirm Payment
                      </button>
                      <button
                        type="button"
                        onClick={() => onConfirmProviderPayment(row.paymentId, 'fail')}
                        className="px-2.5 py-1.5 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-semibold rounded-sm whitespace-nowrap"
                      >
                        Mark Failed
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Full Payment Transactions Ledger */}
      <div className="bg-white border border-[#E2E5E9] rounded-sm">
        <div className="p-5 border-b border-[#E2E5E9] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#111317]">
              Payment Transactions Ledger
            </h2>
            <p className="text-xs text-[#5C6470]">
              {loading ? 'Refreshing payment ledger...' : `${filteredRows.length} payment record(s)`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#5C6470] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Order, phone, or ref..."
                className="pl-8 pr-3 py-1.5 border border-[#E2E5E9] text-xs bg-white text-[#111317] rounded-sm w-48"
              />
            </div>
            <select
              value={railFilter}
              onChange={(e) => setRailFilter(e.target.value)}
              className="border border-[#E2E5E9] bg-white px-2.5 py-1.5 text-xs text-[#111317] rounded-sm"
            >
              <option value="ALL">All Payment Rails</option>
              {RAIL_LIST.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="border border-[#E2E5E9] bg-white px-2.5 py-1.5 text-xs text-[#111317] rounded-sm"
            >
              <option value="ALL">All Statuses</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="PENDING_CONFIRMATION">Pending Confirmation</option>
              <option value="FAILED">Failed</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E5E9] bg-[#F8F9FA] text-xs text-[#5C6470] text-left">
                <th className="py-3 px-4 font-semibold">Order / Receipt</th>
                <th className="py-3 px-4 font-semibold">Customer &amp; Branch</th>
                <th className="py-3 px-4 font-semibold">Payment Rail</th>
                <th className="py-3 px-4 font-semibold">Reference</th>
                <th className="py-3 px-4 font-semibold">Provider Status</th>
                <th className="py-3 px-4 font-semibold text-right">Paid Amount</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E5E9]">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-xs text-[#5C6470]">
                    No payment transactions match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const balance = Math.max(0, row.order.totalAmount - row.order.amountPaid);
                  return (
                    <tr key={row.paymentId} className="hover:bg-[#F8F9FA]">
                      <td className="py-3 px-4">
                        <div className="font-mono text-xs font-bold text-[#C8102E]">
                          {row.order.orderNumber}
                        </div>
                        <div className="text-[11px] text-[#5C6470] capitalize">
                          {row.order.channel} · {new Date(row.order.createdAt).toLocaleDateString('en-ZM')}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="font-semibold text-[#111317]">{row.order.customerName}</div>
                        <div className="text-[#5C6470]">
                          {row.order.customerPhone} · {row.order.branchName}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-[#111317]">
                        {row.paymentMethod}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#5C6470]">
                        {row.referenceNumber || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span
                          className={`font-semibold px-2 py-0.5 rounded-sm border ${
                            row.providerStatus === 'CONFIRMED'
                              ? 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0]'
                              : row.providerStatus === 'FAILED'
                                ? 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]'
                                : 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]'
                          }`}
                        >
                          {row.providerStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="font-mono tabular-nums font-bold text-[#111317]">
                          {formatZmw(row.amount)}
                        </div>
                        {balance > 0 && (
                          <div className="text-[11px] font-mono text-[#B45309] tabular-nums">
                            Due {formatZmw(balance)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {!row.paymentId.startsWith('order-') &&
                            row.providerStatus === 'PENDING_CONFIRMATION' && (
                              <button
                                type="button"
                                onClick={() => onConfirmProviderPayment(row.paymentId, 'confirm')}
                                className="px-2 py-1 bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-semibold rounded-sm whitespace-nowrap"
                              >
                                Confirm
                              </button>
                            )}
                          {balance > 0 && isManagerOrAdmin && (
                            <button
                              type="button"
                              onClick={() => onOpenCollectModal(row.order)}
                              className="px-2 py-1 border border-[#C8102E] text-[#C8102E] hover:bg-[#FFF5F6] text-[11px] font-semibold rounded-sm whitespace-nowrap"
                            >
                              Collect
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(row.order)}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-[#E2E5E9] hover:border-[#111317] text-[11px] font-semibold text-[#111317] rounded-sm whitespace-nowrap"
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
