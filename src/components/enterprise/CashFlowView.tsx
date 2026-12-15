import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Wallet } from 'lucide-react';
import type { Branch, EnterpriseFinancePayload } from '../../types';
import { formatZmw } from '../../types';
import { ConfirmDeleteButton } from '../ConfirmDeleteButton';

interface CashFlowViewProps {
  data: EnterpriseFinancePayload | null;
  branches: Branch[];
  loading: boolean;
  secureFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function CashFlowView({
  data,
  branches,
  loading,
  secureFetch,
  onRefresh,
  onSuccess,
  onError,
}: CashFlowViewProps) {
  const [directionFilter, setDirectionFilter] = useState<'ALL' | 'INFLOW' | 'OUTFLOW'>('ALL');
  const [railFilter, setRailFilter] = useState<string>('ALL');

  const [entryForm, setEntryForm] = useState({
    branchId: 'all',
    flowDirection: 'INFLOW' as 'INFLOW' | 'OUTFLOW',
    category: 'Other Income',
    accountRail: 'Bank Transfer',
    amount: '',
    referenceNumber: '',
    description: '',
    entryDate: new Date().toISOString().slice(0, 10),
  });

  const [payPoForm, setPayPoForm] = useState<
    Record<string, { amount: string; paymentRail: string }>
  >({});

  const filteredLedger = useMemo(() => {
    if (!data) return [];
    return data.cashFlow.ledger.filter((item) => {
      if (directionFilter !== 'ALL' && item.direction !== directionFilter) return false;
      if (railFilter !== 'ALL' && item.rail !== railFilter) return false;
      return true;
    });
  }, [data, directionFilter, railFilter]);

  const unpaidPurchases = useMemo(
    () => (data ? data.supplierPayablesList.filter((p) => p.balanceDue > 0.01) : []),
    [data]
  );

  const handleRecordCashEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await secureFetch('/api/finance/cash-flow', {
        method: 'POST',
        body: JSON.stringify({
          ...entryForm,
          amount: Number(entryForm.amount),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not record cash flow entry.');
      setEntryForm((prev) => ({
        ...prev,
        amount: '',
        referenceNumber: '',
        description: '',
      }));
      onSuccess(
        `Recorded cash ${entryForm.flowDirection === 'INFLOW' ? 'receipt' : 'disbursement'} (${entryForm.accountRail}).`
      );
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Cash flow entry failed.');
    }
  };

  const handleDeleteCashEntry = async (id: string) => {
    try {
      const res = await secureFetch(`/api/finance/cash-flow/${id}`, { method: 'DELETE' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Could not delete cash flow entry.');
      onSuccess('Treasury entry deleted.');
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleSettleSupplierPo = async (purchaseId: string, defaultDue: number) => {
    const f = payPoForm[purchaseId] || {
      amount: String(defaultDue),
      paymentRail: 'Bank Transfer',
    };
    const amt = Number(f.amount || defaultDue);
    if (!Number.isFinite(amt) || amt <= 0) {
      onError('Enter a valid positive settlement amount.');
      return;
    }
    try {
      const res = await secureFetch(`/api/purchases/${purchaseId}/pay`, {
        method: 'POST',
        body: JSON.stringify({
          amount: amt,
          paymentRail: f.paymentRail,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Supplier payment failed.');
      onSuccess(`Recorded supplier settlement of ${formatZmw(amt)}.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Supplier settlement error.');
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-white border border-[#E2E5E9] p-8 text-xs text-[#5C6470] rounded-sm">
        Loading Cash Flow Management ledger...
      </div>
    );
  }

  if (!data) return null;

  const cf = data.cashFlow;

  return (
    <div className="space-y-6">
      {/* Top 4 Cash Flow KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Total Cash &amp; Bank Balance</div>
          <div
            className={`font-mono text-2xl font-bold tabular-nums mt-1 ${
              cf.totalCashBalanceZmw >= 0 ? 'text-[#111317]' : 'text-[#C8102E]'
            }`}
          >
            {formatZmw(cf.totalCashBalanceZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">Net balance across all payment rails</div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470] flex items-center gap-1.5">
            <ArrowDownLeft className="w-3.5 h-3.5 text-[#15803D]" />
            Money Received (Inflows)
          </div>
          <div className="font-mono text-2xl font-bold text-[#15803D] tabular-nums mt-1">
            {formatZmw(cf.totalMoneyReceivedZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">Sales collections, capital &amp; loans</div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470] flex items-center gap-1.5">
            <ArrowUpRight className="w-3.5 h-3.5 text-[#C8102E]" />
            Money Spent (Outflows)
          </div>
          <div className="font-mono text-2xl font-bold text-[#C8102E] tabular-nums mt-1">
            {formatZmw(cf.totalMoneySpentZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">Suppliers, expenses, loans, assets &amp; drawings</div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470] flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-[#C8102E]" />
            Supplier Payables Due
          </div>
          <div className="font-mono text-2xl font-bold text-[#B45309] tabular-nums mt-1">
            {formatZmw(data.balanceSheet.liabilities.currentLiabilities.tradePayablesZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
            {unpaidPurchases.length} PO(s) with open balance
          </div>
        </div>
      </div>

      {/* Balances by Payment Rail */}
      <div className="bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
        <h2 className="font-display text-base font-bold text-[#111317]">
          Cash Balances by Account &amp; Mobile Money Rail
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          {cf.railBalances.map((rb) => (
            <div key={rb.rail} className="p-3.5 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
              <div className="text-xs font-bold text-[#111317]">{rb.rail}</div>
              <div
                className={`font-mono text-base font-bold tabular-nums mt-1 ${
                  rb.netBalanceZmw >= 0 ? 'text-[#111317]' : 'text-[#C8102E]'
                }`}
              >
                {formatZmw(rb.netBalanceZmw)}
              </div>
              <div className="text-[11px] text-[#5C6470] mt-1 tabular-nums">
                In {formatZmw(rb.inflowsZmw)} · Out {formatZmw(rb.outflowsZmw)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Forms Row: Manual Treasury Entry + Supplier Settlements */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <form
          onSubmit={handleRecordCashEntry}
          className="xl:col-span-5 bg-white border border-[#E2E5E9] p-6 space-y-3 rounded-sm h-fit"
        >
          <h2 className="font-display text-base font-bold text-[#111317]">
            Record Money Received or Money Spent
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={entryForm.flowDirection}
              onChange={(e) =>
                setEntryForm({ ...entryForm, flowDirection: e.target.value as 'INFLOW' | 'OUTFLOW' })
              }
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs font-semibold text-[#111317] rounded-sm"
            >
              <option value="INFLOW">Money Received (Inflow)</option>
              <option value="OUTFLOW">Money Spent (Outflow)</option>
            </select>
            <select
              value={entryForm.accountRail}
              onChange={(e) => setEntryForm({ ...entryForm, accountRail: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
            >
              <option value="Cash">Cash</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="MTN MoMo">MTN MoMo</option>
              <option value="Airtel Money">Airtel Money</option>
              <option value="Zamtel Money">Zamtel Money</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={entryForm.branchId}
              onChange={(e) => setEntryForm({ ...entryForm, branchId: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
            >
              <option value="all">Head Office / Central</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.branchName}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={entryForm.entryDate}
              onChange={(e) => setEntryForm({ ...entryForm, entryDate: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
            />
          </div>
          <input
            required
            value={entryForm.description}
            onChange={(e) => setEntryForm({ ...entryForm, description: e.target.value })}
            placeholder="Description (e.g. Boutique fitting rebate / courier fee)"
            className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              required
              type="number"
              min="1"
              step="0.01"
              value={entryForm.amount}
              onChange={(e) => setEntryForm({ ...entryForm, amount: e.target.value })}
              placeholder="Amount (ZMW)"
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
            />
            <input
              value={entryForm.referenceNumber}
              onChange={(e) => setEntryForm({ ...entryForm, referenceNumber: e.target.value })}
              placeholder="Reference (optional)"
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs font-mono text-[#111317] rounded-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
          >
            Post Cash Flow Entry
          </button>
        </form>

        <div className="xl:col-span-7 bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
          <div className="flex items-center justify-between border-b border-[#E2E5E9] pb-3">
            <h2 className="font-display text-base font-bold text-[#111317]">
              Supplier Purchase Order Settlements
            </h2>
            <span className="text-xs text-[#5C6470]">{unpaidPurchases.length} open POs</span>
          </div>
          {unpaidPurchases.length === 0 ? (
            <div className="py-6 text-xs text-[#15803D]">
              All fashion supplier purchase orders are fully paid.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E5E9] max-h-[280px] overflow-y-auto">
              {unpaidPurchases.map((po) => {
                const form = payPoForm[po.purchaseId] || {
                  amount: String(po.balanceDue),
                  paymentRail: 'Bank Transfer',
                };
                return (
                  <div
                    key={po.purchaseId}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-mono font-bold text-[#C8102E]">
                        {po.referenceNumber} · {po.supplierName}
                      </div>
                      <div className="text-[#5C6470]">
                        {po.branchName} · Total {formatZmw(po.totalAmount)} · Paid {formatZmw(po.amountPaid)} ·{' '}
                        <strong className="text-[#B45309]">Due {formatZmw(po.balanceDue)}</strong>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="number"
                        min="1"
                        step="0.01"
                        value={form.amount}
                        onChange={(e) =>
                          setPayPoForm((prev) => ({
                            ...prev,
                            [po.purchaseId]: { ...form, amount: e.target.value },
                          }))
                        }
                        className="w-24 border border-[#E2E5E9] bg-white px-2 py-1 text-xs font-mono rounded-sm"
                      />
                      <select
                        value={form.paymentRail}
                        onChange={(e) =>
                          setPayPoForm((prev) => ({
                            ...prev,
                            [po.purchaseId]: { ...form, paymentRail: e.target.value },
                          }))
                        }
                        className="border border-[#E2E5E9] bg-white px-2 py-1 text-xs rounded-sm"
                      >
                        <option value="Bank Transfer">Bank</option>
                        <option value="Cash">Cash</option>
                        <option value="MTN MoMo">MoMo</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleSettleSupplierPo(po.purchaseId, po.balanceDue)}
                        className="px-3 py-1.5 bg-[#1C1F24] hover:bg-[#C8102E] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
                      >
                        Pay Supplier
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Unified Cash Flow Ledger */}
      <div className="bg-white border border-[#E2E5E9] rounded-sm overflow-hidden">
        <div className="p-4 border-b border-[#E2E5E9] flex flex-wrap items-center justify-between gap-3 bg-[#F8F9FA]">
          <h2 className="font-display text-base font-bold text-[#111317]">
            Unified Cash Flow Ledger ({filteredLedger.length} entries)
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'INFLOW', 'OUTFLOW'] as const).map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => setDirectionFilter(dir)}
                className={`px-3 py-1 text-xs font-semibold rounded-sm whitespace-nowrap shrink-0 ${
                  directionFilter === dir
                    ? 'bg-[#C8102E] text-white'
                    : 'bg-white border border-[#E2E5E9] text-[#5C6470]'
                }`}
              >
                {dir === 'ALL' ? 'All Flows' : dir === 'INFLOW' ? 'Money Received' : 'Money Spent'}
              </button>
            ))}
            <select
              value={railFilter}
              onChange={(e) => setRailFilter(e.target.value)}
              className="border border-[#E2E5E9] bg-white px-2.5 py-1 text-xs font-semibold text-[#111317] rounded-sm"
            >
              <option value="ALL">All Payment Rails</option>
              {cf.railBalances.map((rb) => (
                <option key={rb.rail} value={rb.rail}>
                  {rb.rail}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E5E9] text-xs text-[#5C6470] text-left bg-[#F8F9FA]">
                <th className="py-3 px-4 font-semibold">Date &amp; Ref</th>
                <th className="py-3 px-4 font-semibold">Source &amp; Category</th>
                <th className="py-3 px-4 font-semibold">Description</th>
                <th className="py-3 px-4 font-semibold">Rail &amp; Branch</th>
                <th className="py-3 px-4 font-semibold text-right">Amount</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E5E9]">
              {filteredLedger.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-[#5C6470]">
                    No cash flow entries match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredLedger.map((row) => (
                  <tr key={row.id} className="hover:bg-[#F8F9FA]">
                    <td className="py-3 px-4 text-xs">
                      <div className="font-mono font-semibold text-[#111317]">{row.date}</div>
                      <div className="font-mono text-[11px] text-[#5C6470]">{row.reference}</div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-semibold text-[#111317]">{row.sourceType}</div>
                      <div className="text-[#5C6470]">{row.category}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#111317]">{row.description}</td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-semibold text-[#111317]">{row.rail}</div>
                      <div className="text-[#5C6470]">{row.branchName}</div>
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-bold text-xs ${
                        row.direction === 'INFLOW' ? 'text-[#15803D]' : 'text-[#C8102E]'
                      }`}
                    >
                      {row.direction === 'INFLOW' ? '+' : '-'}
                      {formatZmw(row.amountZmw)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {row.canDelete ? (
                        <ConfirmDeleteButton
                          title={`Delete cash flow entry ${row.description}`}
                          onConfirm={() => handleDeleteCashEntry(row.id)}
                        />
                      ) : (
                        <span className="text-[11px] text-[#9CA3AF]">Auto-posted</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
