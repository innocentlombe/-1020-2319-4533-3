import { useState } from 'react';
import { Bot, Sparkles, AlertTriangle, CheckCircle2, Send } from 'lucide-react';
import type { BusinessSnapshot, CeoBriefing } from '../../types';
import { formatZmw } from '../../types';

interface AiCeoViewProps {
  snapshot: BusinessSnapshot | null;
  targets: {
    salesTargetZmw: number;
    profitTargetZmw: number;
    customerTarget: number;
  };
  recentOrders: Array<{
    id: string;
    orderNumber: string;
    channel: string;
    orderStatus: string;
    totalAmount: number;
    customerName: string;
    branchName: string;
  }>;
  secureFetch: (input: string, init?: RequestInit) => Promise<Response>;
  isManagerOrAdmin: boolean;
  onNavigateTab: (tab: 'pos' | 'inventory' | 'purchasing' | 'finance' | 'reports') => void;
}

export function AiCeoView({
  snapshot,
  targets,
  recentOrders,
  secureFetch,
  isManagerOrAdmin,
  onNavigateTab,
}: AiCeoViewProps) {
  const [briefing, setBriefing] = useState<CeoBriefing | null>(null);
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [askLoading, setAskLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!snapshot) {
    return (
      <div className="bg-white border border-[#E2E5E9] p-8 text-xs text-[#5C6470] rounded-sm">
        Loading live enterprise metrics...
      </div>
    );
  }

  const salesPct =
    targets.salesTargetZmw > 0
      ? Math.min(100, Math.round((snapshot.totals.revenueZmw / targets.salesTargetZmw) * 100))
      : 0;
  const profitPct =
    targets.profitTargetZmw > 0
      ? Math.min(
          100,
          Math.max(0, Math.round((snapshot.totals.netProfitZmw / targets.profitTargetZmw) * 100))
        )
      : 0;
  const grossMarginPct =
    snapshot.totals.revenueZmw > 0
      ? Math.round(
          ((snapshot.totals.revenueZmw - snapshot.totals.cogsZmw) / snapshot.totals.revenueZmw) * 100
        )
      : 0;

  const handleRunBriefing = async () => {
    setBriefingLoading(true);
    setError(null);
    try {
      const res = await secureFetch('/api/ai/ceo-briefing', {
        method: 'POST',
        body: JSON.stringify({ branchId: 'all' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to generate AI briefing.');
      setBriefing(data.briefing);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI briefing error.');
    } finally {
      setBriefingLoading(false);
    }
  };

  const handleAsk = async (promptOverride?: string) => {
    const q = (promptOverride ?? question).trim();
    if (!q) return;
    if (promptOverride) setQuestion(promptOverride);
    setAskLoading(true);
    setError(null);
    try {
      const res = await secureFetch('/api/ai/analyze', {
        method: 'POST',
        body: JSON.stringify({ question: q, branchId: 'all' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI inquiry failed.');
      setAnswer(data.answer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI inquiry failed.');
    } finally {
      setAskLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Executive Telemetry Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Enterprise Revenue</div>
          <div className="font-mono text-2xl font-bold text-[#111317] tabular-nums mt-1">
            {formatZmw(snapshot.totals.revenueZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
            Target {formatZmw(targets.salesTargetZmw)} · {salesPct}% attained
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Net Operating Profit</div>
          <div className="font-mono text-2xl font-bold text-[#C8102E] tabular-nums mt-1">
            {formatZmw(snapshot.totals.netProfitZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
            Gross margin {grossMarginPct}% · Target {profitPct}%
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Stock Valuation (Cost)</div>
          <div className="font-mono text-2xl font-bold text-[#111317] tabular-nums mt-1">
            {formatZmw(snapshot.totals.stockValuationZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
            {snapshot.totals.totalStockUnits} units · {snapshot.lowStockAlerts.length} alerts
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Active Transactions</div>
          <div className="font-mono text-2xl font-bold text-[#111317] tabular-nums mt-1">
            {snapshot.totals.ordersCount}
          </div>
          <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
            {snapshot.totals.customersCount} unique shoppers · {snapshot.branches.length} locations
          </div>
        </div>
      </div>

      {/* AI Executive Briefing Bar */}
      <div className="bg-white border border-[#E2E5E9] p-6 space-y-5 rounded-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#E2E5E9] pb-4">
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#C8102E]">
              REMS Retail Operations Intelligence
            </div>
            <h2 className="font-display text-xl font-bold text-[#111317] flex items-center gap-2">
              <Bot className="w-5 h-5 text-[#C8102E]" />
              AI Retail Executive Assistant
            </h2>
            <p className="text-xs text-[#5C6470]">
              Monitors supermarket margins, Central Warehouse stock levels, cashier shifts, and supplier pipelines across Zambia.
            </p>
          </div>
          {isManagerOrAdmin && (
            <button
              type="button"
              onClick={handleRunBriefing}
              disabled={briefingLoading}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C8102E] hover:bg-[#A60D26] disabled:bg-[#D1D5DB] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0 transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              {briefingLoading ? 'Generating Briefing...' : 'Generate Executive Briefing'}
            </button>
          )}
        </div>

        {error && (
          <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C] rounded-sm">
            {error}
          </div>
        )}

        {briefing ? (
          <div className="space-y-6">
            <div className="p-4 bg-[#FFF5F6] border border-[#F5C2C7] rounded-sm">
              <div className="text-xs font-bold text-[#C8102E] mb-1">
                {briefing.headlineSummary}
              </div>
              <p className="text-sm text-[#111317] leading-relaxed">
                {briefing.performanceSummary}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-[#15803D] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Key Performance Wins
                </div>
                <ul className="space-y-2 text-xs text-[#111317]">
                  {briefing.keyWins.map((win, idx) => (
                    <li key={idx} className="p-3 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                      {win}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-bold text-[#B45309] flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  Operational Risk Alerts
                </div>
                <ul className="space-y-2 text-xs text-[#111317]">
                  {briefing.riskAlerts.map((risk, idx) => (
                    <li key={idx} className="p-3 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                      {risk}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-[#111317] mb-3">
                Branch-by-Branch Directives
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {briefing.branchDirectives.map((bd, idx) => (
                  <div key={idx} className="p-3.5 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-bold text-[#111317]">{bd.branchName}</span>
                      <span className="font-mono font-semibold text-[#C8102E]">{bd.priority}</span>
                    </div>
                    <p className="text-xs text-[#5C6470]">{bd.directive}</p>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-[#C8102E] mb-2">
                Immediate Executive Actions
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {briefing.immediateActions.map((act, idx) => (
                  <div key={idx} className="p-3 bg-[#FFF5F6] border border-[#F5C2C7] text-xs text-[#111317] rounded-sm">
                    0{idx + 1}. {act}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold mb-2">
                <span className="text-[#111317]">Monthly Sales Target Progress</span>
                <span className="font-mono tabular-nums text-[#C8102E]">{salesPct}%</span>
              </div>
              <div className="w-full h-2.5 bg-[#E2E5E9] rounded-sm overflow-hidden">
                <div className="h-2.5 bg-[#C8102E]" style={{ width: `${salesPct}%` }} />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between text-xs font-semibold mb-2">
                <span className="text-[#111317]">Monthly Profit Target Progress</span>
                <span className="font-mono tabular-nums text-[#1C1F24]">{profitPct}%</span>
              </div>
              <div className="w-full h-2.5 bg-[#E2E5E9] rounded-sm overflow-hidden">
                <div className="h-2.5 bg-[#1C1F24]" style={{ width: `${profitPct}%` }} />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Interactive AI Assistant Console + Branch Scoreboard */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-[#111317]">
              Ask AI Assistant
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="text-xs font-semibold text-[#C8102E] hover:underline whitespace-nowrap"
            >
              Open Reports &amp; Forecasting
            </button>
          </div>

          {isManagerOrAdmin ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  'Which supermarket branch needs urgent replenishment from Central Warehouse WH-LUS?',
                  'How can we lift grocery gross margin across Kitwe Riverside and Ndola Main?',
                ].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handleAsk(p)}
                    className="text-left p-2.5 bg-[#F8F9FA] border border-[#E2E5E9] hover:border-[#C8102E] text-xs text-[#111317] rounded-sm transition-colors"
                  >
                    {p}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAsk();
                }}
                className="flex gap-2"
              >
                <input
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask AI Assistant about stock, margins, branches, or procurement..."
                  className="flex-1 border border-[#E2E5E9] bg-white px-3.5 py-2.5 text-sm text-[#111317] rounded-sm"
                />
                <button
                  type="submit"
                  disabled={askLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#C8102E] hover:bg-[#A60D26] disabled:bg-[#D1D5DB] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  {askLoading ? 'Analyzing...' : 'Consult'}
                </button>
              </form>

              {answer && (
                <div className="p-4 bg-[#F8F9FA] border border-[#E2E5E9] whitespace-pre-wrap text-sm text-[#111317] leading-relaxed max-h-[320px] overflow-y-auto rounded-sm">
                  {answer}
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-[#5C6470]">
              Executive AI consultations are restricted to Managers and Admins.
            </p>
          )}
        </div>

        <div className="xl:col-span-5 bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-[#111317]">
              Live Location Scoreboard
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('inventory')}
              className="text-xs font-semibold text-[#C8102E] hover:underline whitespace-nowrap"
            >
              Manage Stock
            </button>
          </div>

          <div className="divide-y divide-[#E2E5E9]">
            {snapshot.branches.map((b) => {
              const pct =
                b.targetZmw > 0 ? Math.min(100, Math.round((b.revenueZmw / b.targetZmw) * 100)) : 0;
              return (
                <div key={b.branchCode} className="py-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#111317]">
                      {b.branchName} · <span className="text-[#5C6470] font-normal">{b.city}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[#C8102E] font-bold">
                      {formatZmw(b.revenueZmw)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#5C6470] tabular-nums">
                    <span>
                      {b.ordersCount} transactions · {b.stockUnits} units
                    </span>
                    <span>
                      {pct}% of {formatZmw(b.targetZmw)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Recent Transactions Feed */}
      <div className="bg-white border border-[#E2E5E9] p-6 rounded-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-base font-bold text-[#111317]">
            Recent Supermarket Transactions
          </h3>
          <button
            type="button"
            onClick={() => onNavigateTab('pos')}
            className="text-xs font-semibold text-[#C8102E] hover:underline whitespace-nowrap"
          >
            Open POS Sales
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E5E9] text-xs text-[#5C6470] text-left">
                <th className="py-2 font-semibold">Receipt</th>
                <th className="py-2 font-semibold">Customer</th>
                <th className="py-2 font-semibold">Location</th>
                <th className="py-2 font-semibold">Channel</th>
                <th className="py-2 font-semibold">Status</th>
                <th className="py-2 font-semibold text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E5E9]">
              {recentOrders.map((o) => (
                <tr key={o.id} className="hover:bg-[#F8F9FA]">
                  <td className="py-2.5 font-mono text-xs font-bold text-[#C8102E]">
                    {o.orderNumber}
                  </td>
                  <td className="py-2.5">{o.customerName}</td>
                  <td className="py-2.5 text-xs text-[#5C6470]">{o.branchName}</td>
                  <td className="py-2.5 text-xs text-[#5C6470] capitalize">
                    {o.channel.replace('_', ' ')}
                  </td>
                  <td className="py-2.5 text-xs capitalize font-semibold text-[#111317]">
                    {o.orderStatus}
                  </td>
                  <td className="py-2.5 text-right font-mono tabular-nums font-bold text-[#111317]">
                    {formatZmw(o.totalAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
