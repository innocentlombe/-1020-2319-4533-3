import { useMemo, useState } from 'react';
import { CreditCard, Search, Users, X } from 'lucide-react';
import type { CustomerIntelligenceItem, CustomerPurchaseRecord } from '../../types';
import { formatZmw } from '../../types';

interface CustomerIntelligenceViewProps {
  customers: CustomerIntelligenceItem[];
  loading: boolean;
  isManagerOrAdmin?: boolean;
  secureFetch?: (input: string, init?: RequestInit) => Promise<Response>;
  onRefresh?: () => void;
  onSuccess?: (msg: string) => void;
  onError?: (msg: string) => void;
}

export function CustomerIntelligenceView({
  customers,
  loading,
  isManagerOrAdmin = false,
  secureFetch,
  onRefresh,
  onSuccess,
  onError,
}: CustomerIntelligenceViewProps) {
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const [payOrder, setPayOrder] = useState<CustomerPurchaseRecord | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('MTN MoMo');
  const [payRef, setPayRef] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (tierFilter === 'debt' && c.balanceDueZmw <= 0.01) return false;
      if (tierFilter !== 'all' && tierFilter !== 'debt' && c.tier !== tierFilter) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.city || '').toLowerCase().includes(q) ||
        c.orders.some((o) => o.orderNumber.toLowerCase().includes(q))
      );
    });
  }, [customers, search, tierFilter]);

  const selected = useMemo(
    () => filtered.find((c) => c.customerKey === selectedKey) || filtered[0] || null,
    [filtered, selectedKey]
  );

  const totalSpend = customers.reduce((s, c) => s + c.lifetimeSpendZmw, 0);
  const repeatCount = customers.filter((c) => c.ordersCount > 1).length;
  const outstandingBalance = customers.reduce((s, c) => s + c.balanceDueZmw, 0);
  const debtorsCount = customers.filter((c) => c.balanceDueZmw > 0.01).length;

  const handleSubmitDebtPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payOrder || !secureFetch) return;
    setSubmittingPay(true);
    try {
      const res = await secureFetch(`/api/orders/${payOrder.orderId}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payAmount),
          paymentMethod: payMethod,
          referenceNumber: payRef,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not record customer debt payment.');
      setPayOrder(null);
      setPayAmount('');
      setPayRef('');
      onSuccess?.(`Collected ${formatZmw(Number(payAmount))} against ${payOrder.orderNumber}.`);
      onRefresh?.();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Payment error.');
    } finally {
      setSubmittingPay(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Customer Accounts</div>
          <div className="font-mono text-2xl font-bold text-[#111317] tabular-nums mt-1">
            {customers.length}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">
            Across Lusaka, Kitwe, Ndola &amp; Kasama
          </div>
        </div>
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Repeat Shoppers</div>
          <div className="font-mono text-2xl font-bold text-[#C8102E] tabular-nums mt-1">
            {repeatCount}
          </div>
          <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
            {customers.length > 0 ? Math.round((repeatCount / customers.length) * 100) : 0}% retention rate
          </div>
        </div>
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Total Customer Sales</div>
          <div className="font-mono text-2xl font-bold text-[#111317] tabular-nums mt-1">
            {formatZmw(totalSpend)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">POS &amp; online fashion orders</div>
        </div>
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Customer Debts (Receivables)</div>
          <div className="font-mono text-2xl font-bold text-[#B45309] tabular-nums mt-1">
            {formatZmw(outstandingBalance)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
            {debtorsCount} account(s) awaiting balance settlement
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative w-full md:max-w-xs">
          <Search className="w-4 h-4 text-[#5C6470] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, phone, city, order..."
            className="w-full pl-9 pr-3 py-2 bg-white border border-[#E2E5E9] text-sm text-[#111317] rounded-sm"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-[#E2E5E9] overflow-x-auto rounded-sm">
          {[
            { id: 'all', label: 'All Accounts' },
            { id: 'debt', label: `Customers with Debt (${debtorsCount})` },
            { id: 'Platinum', label: 'Platinum' },
            { id: 'Gold', label: 'Gold' },
            { id: 'Silver', label: 'Silver' },
            { id: 'Standard', label: 'Standard' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTierFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-sm whitespace-nowrap shrink-0 transition-colors ${
                tierFilter === tab.id
                  ? 'bg-[#C8102E] text-white'
                  : 'text-[#5C6470] hover:text-[#111317]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-[#E2E5E9] p-8 text-xs text-[#5C6470] rounded-sm">
          Loading customer accounts, debts &amp; payment history...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-[#E2E5E9] p-8 text-center space-y-2 rounded-sm">
          <Users className="w-6 h-6 text-[#C8102E] mx-auto" />
          <div className="text-sm font-semibold text-[#111317]">No matching customer accounts</div>
          <div className="text-xs text-[#5C6470]">
            Adjust your filter or record a new POS / online fashion order.
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-7 bg-white border border-[#E2E5E9] overflow-x-auto rounded-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E5E9] text-xs text-[#5C6470] text-left bg-[#F8F9FA]">
                  <th className="py-3 px-4 font-semibold">Customer</th>
                  <th className="py-3 px-4 font-semibold">Tier</th>
                  <th className="py-3 px-4 font-semibold text-right">Orders</th>
                  <th className="py-3 px-4 font-semibold text-right">Debt Balance</th>
                  <th className="py-3 px-4 font-semibold text-right">Lifetime Spend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E5E9]">
                {filtered.map((c) => {
                  const isActive = selected?.customerKey === c.customerKey;
                  return (
                    <tr
                      key={c.customerKey}
                      onClick={() => setSelectedKey(c.customerKey)}
                      className={`cursor-pointer transition-colors ${
                        isActive ? 'bg-[#FFF5F6]' : 'hover:bg-[#F8F9FA]'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#111317]">{c.fullName}</div>
                        <div className="text-xs text-[#5C6470]">
                          {c.phone} · {c.city || 'Zambia'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-bold text-[#C8102E]">
                        {c.tier}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {c.ordersCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                        {c.balanceDueZmw > 0.01 ? (
                          <span className="font-bold text-[#B45309]">
                            {formatZmw(c.balanceDueZmw)}
                          </span>
                        ) : (
                          <span className="text-[#15803D] font-semibold">Cleared</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#111317]">
                        {formatZmw(c.lifetimeSpendZmw)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {selected && (
            <div className="xl:col-span-5 bg-white border border-[#E2E5E9] p-6 space-y-5 h-fit rounded-sm">
              <div className="border-b border-[#E2E5E9] pb-4">
                <div className="text-xs font-bold text-[#C8102E]">
                  {selected.tier} Loyalty · {selected.preferredBranch}
                </div>
                <h3 className="font-display text-lg font-bold text-[#111317] mt-1">
                  {selected.fullName}
                </h3>
                <div className="text-xs text-[#5C6470] mt-1">
                  {selected.phone}
                  {selected.email ? ` · ${selected.email}` : ''}
                  {selected.city ? ` · ${selected.city}` : ''}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                  <div className="text-[#5C6470]">Lifetime</div>
                  <div className="font-mono font-bold tabular-nums text-[#C8102E] mt-1">
                    {formatZmw(selected.lifetimeSpendZmw)}
                  </div>
                </div>
                <div className="p-3 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                  <div className="text-[#5C6470]">Paid</div>
                  <div className="font-mono font-bold tabular-nums text-[#15803D] mt-1">
                    {formatZmw(selected.totalPaidZmw)}
                  </div>
                </div>
                <div className="p-3 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                  <div className="text-[#5C6470]">Debt Due</div>
                  <div className="font-mono font-bold tabular-nums text-[#B45309] mt-1">
                    {formatZmw(selected.balanceDueZmw)}
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="text-xs font-bold text-[#111317]">
                  Orders, Debts &amp; Payment History ({selected.orders.length})
                </div>
                <div className="space-y-3 max-h-[380px] overflow-y-auto">
                  {selected.orders.map((ord) => {
                    const orderBalance = Math.max(0, ord.totalAmount - ord.amountPaid);
                    return (
                      <div key={ord.orderId} className="p-3.5 bg-[#F8F9FA] border border-[#E2E5E9] space-y-2 rounded-sm">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-mono font-bold text-[#C8102E]">
                            {ord.orderNumber}
                          </span>
                          <div className="flex items-center gap-2">
                            {orderBalance > 0.01 && (
                              <span className="font-mono tabular-nums text-[11px] font-bold text-[#B45309]">
                                Due {formatZmw(orderBalance)}
                              </span>
                            )}
                            <span className="font-mono tabular-nums font-bold text-[#111317]">
                              {formatZmw(ord.totalAmount)}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[#5C6470]">
                          <span>
                            {ord.branchName} · {ord.channel.replace('_', ' ')} ·{' '}
                            {new Date(ord.createdAt).toLocaleDateString()} ·{' '}
                            <span className="capitalize font-medium text-[#111317]">{ord.orderStatus}</span>
                          </span>
                          {orderBalance > 0.01 && isManagerOrAdmin && secureFetch && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayOrder(ord);
                                setPayAmount(String(Math.round(orderBalance * 100) / 100));
                                setPayMethod('MTN MoMo');
                                setPayRef('');
                              }}
                              className="inline-flex items-center gap-1 text-[#C8102E] font-semibold hover:underline whitespace-nowrap shrink-0"
                            >
                              <CreditCard className="w-3 h-3" />
                              Collect Debt Payment
                            </button>
                          )}
                        </div>
                        <div className="border-t border-[#E2E5E9] pt-2 space-y-1">
                          {ord.items.map((item, idx) => (
                            <div key={idx} className="flex items-center justify-between text-xs">
                              <span className="text-[#111317]">
                                {item.quantity}x {item.productName} ({item.size})
                              </span>
                              <span className="font-mono tabular-nums text-[#5C6470]">
                                {formatZmw(item.subtotal)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Collect Customer Debt Payment Modal */}
      {payOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E5E9] max-w-md w-full p-6 space-y-4 rounded-sm">
            <div className="flex items-center justify-between border-b border-[#E2E5E9] pb-3">
              <h3 className="font-display text-lg font-bold text-[#111317]">
                Collect Customer Debt · {payOrder.orderNumber}
              </h3>
              <button
                type="button"
                onClick={() => setPayOrder(null)}
                aria-label="Close debt collection modal"
              >
                <X className="w-5 h-5 text-[#5C6470]" />
              </button>
            </div>
            <form onSubmit={handleSubmitDebtPayment} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#111317] mb-1">
                  Amount Received (ZMW)
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111317] mb-1">
                  Payment Rail
                </label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full border border-[#E2E5E9] px-3 py-2 text-sm bg-white text-[#111317] rounded-sm"
                >
                  <option value="MTN MoMo">MTN MoMo</option>
                  <option value="Airtel Money">Airtel Money</option>
                  <option value="Zamtel Money">Zamtel Money</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                  <option value="Card">Card</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111317] mb-1">
                  Provider / Receipt Reference
                </label>
                <input
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="e.g. MOMO-88412"
                  className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                />
              </div>
              <button
                type="submit"
                disabled={submittingPay}
                className="w-full py-2.5 bg-[#C8102E] hover:bg-[#A60D26] disabled:opacity-60 text-white text-sm font-semibold rounded-sm"
              >
                {submittingPay ? 'Posting Payment...' : 'Post Payment & Reduce Customer Debt'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
