import { useState } from 'react';
import { LineChart, Sparkles, TrendingUp } from 'lucide-react';
import type { BiAnalyticsResponse, BiForecast } from '../../types';
import { formatZmw } from '../../types';

interface BusinessIntelligenceViewProps {
  analytics: BiAnalyticsResponse | null;
  selectedBranchId: string;
  secureFetch: (input: string, init?: RequestInit) => Promise<Response>;
}

export function BusinessIntelligenceView({
  analytics,
  selectedBranchId,
  secureFetch,
}: BusinessIntelligenceViewProps) {
  const [forecast, setForecast] = useState<BiForecast | null>(null);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!analytics) {
    return (
      <div className="bg-white border border-[#E2E5E9] p-8 text-xs text-[#5C6470] rounded-sm">
        Loading Business Intelligence telemetry...
      </div>
    );
  }

  const handlePredictTrends = async () => {
    setForecastLoading(true);
    setError(null);
    try {
      const res = await secureFetch('/api/ai/bi-forecast', {
        method: 'POST',
        body: JSON.stringify({ branchId: selectedBranchId }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Unable to predict sales trends.');
      setForecast(d.forecast);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Forecast generation failed.');
    } finally {
      setForecastLoading(false);
    }
  };

  const maxCatRevenue = Math.max(
    1,
    ...analytics.categoryBreakdown.map((c) => c.revenueZmw)
  );
  const maxDayRevenue = Math.max(
    1,
    ...analytics.dailySeries.map((d) => d.revenueZmw)
  );

  return (
    <div className="space-y-6">
      {/* Predictive Forecast Trigger */}
      <div className="bg-white border border-[#E2E5E9] p-6 space-y-5 rounded-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#E2E5E9] pb-4">
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#C8102E]">
              Predictive Supermarket Sales &amp; Demand Intelligence
            </div>
            <h2 className="font-display text-xl font-bold text-[#111317] flex items-center gap-2">
              <LineChart className="w-5 h-5 text-[#C8102E]" />
              Sales Trend Forecasting
            </h2>
            <p className="text-xs text-[#5C6470]">
              Analyzes grocery department velocity, POS/online channel mix, and branch sell-through to project 30-day ZMW demand.
            </p>
          </div>
          <button
            type="button"
            onClick={handlePredictTrends}
            disabled={forecastLoading}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C8102E] hover:bg-[#A60D26] disabled:bg-[#D1D5DB] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0 transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            {forecastLoading ? 'Forecasting...' : 'Predict 30-Day Sales Trends'}
          </button>
        </div>

        {error && (
          <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C] rounded-sm">
            {error}
          </div>
        )}

        {forecast && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                <div className="text-xs text-[#5C6470]">{forecast.horizonLabel} · Projected Sales</div>
                <div className="font-mono text-2xl font-bold text-[#C8102E] tabular-nums mt-1">
                  {formatZmw(forecast.projectedRevenueZmw)}
                </div>
              </div>
              <div className="p-4 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                <div className="text-xs text-[#5C6470]">Projected Net Profit</div>
                <div className="font-mono text-2xl font-bold text-[#15803D] tabular-nums mt-1">
                  {formatZmw(forecast.projectedProfitZmw)}
                </div>
              </div>
              <div className="p-4 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                <div className="text-xs text-[#5C6470]">Forecast Growth Momentum</div>
                <div className="font-mono text-2xl font-bold text-[#111317] tabular-nums mt-1 flex items-center gap-2">
                  <TrendingUp className="w-5 h-5 text-[#C8102E]" />
                  {forecast.growthRatePercent > 0 ? '+' : ''}
                  {forecast.growthRatePercent}%
                </div>
              </div>
            </div>

            <div className="p-4 bg-[#F8F9FA] border border-[#E2E5E9] text-sm text-[#111317] leading-relaxed rounded-sm">
              {forecast.strategicSummary}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div>
                <h3 className="text-xs font-bold text-[#111317] mb-3">
                  Category Demand Trend Predictions
                </h3>
                <div className="space-y-2.5">
                  {forecast.demandTrends.map((dt, i) => (
                    <div key={i} className="p-3 bg-[#F8F9FA] border border-[#E2E5E9] space-y-1 rounded-sm">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#111317]">{dt.segment}</span>
                        <span className="font-mono tabular-nums font-semibold text-[#C8102E]">
                          {dt.direction} · ~{dt.projectedUnits} units
                        </span>
                      </div>
                      <p className="text-xs text-[#5C6470]">{dt.recommendation}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold text-[#111317] mb-3">
                  Branch 30-Day Outlook &amp; Stock Risk
                </h3>
                <div className="space-y-2.5">
                  {forecast.branchForecasts.map((bf, i) => (
                    <div key={i} className="p-3 bg-[#F8F9FA] border border-[#E2E5E9] space-y-1 rounded-sm">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#111317]">{bf.branchName}</span>
                        <span className="font-mono tabular-nums font-semibold text-[#C8102E]">
                          {formatZmw(bf.projectedRevenueZmw)} · Risk: {bf.stockRisk}
                        </span>
                      </div>
                      <p className="text-xs text-[#5C6470]">{bf.action}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Deterministic Real-Time Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
          <h3 className="font-display text-base font-bold text-[#111317]">
            Department Revenue &amp; Gross Margin
          </h3>
          <div className="space-y-3">
            {analytics.categoryBreakdown.map((cat) => {
              const widthPct = Math.max(4, Math.round((cat.revenueZmw / maxCatRevenue) * 100));
              return (
                <div key={cat.categoryName} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#111317]">
                      {cat.categoryName} ·{' '}
                      <span className="text-[#5C6470] font-normal">{cat.unitsSold} units</span>
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#C8102E]">
                      {formatZmw(cat.revenueZmw)} · {cat.marginPercent}% margin
                    </span>
                  </div>
                  <div className="w-full h-2 bg-[#E2E5E9] rounded-sm overflow-hidden">
                    <div className="h-2 bg-[#C8102E]" style={{ width: `${widthPct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E2E5E9] p-6 space-y-5 rounded-sm">
          <div>
            <h3 className="font-display text-base font-bold text-[#111317] mb-3">
              Sales Channel Mix
            </h3>
            <div className="divide-y divide-[#E2E5E9]">
              {analytics.channelBreakdown.map((ch) => (
                <div key={ch.channel} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-[#111317] capitalize">
                      {ch.channel.replace('_', ' ')}
                    </div>
                    <div className="text-[#5C6470] tabular-nums">{ch.ordersCount} transactions</div>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-[#C8102E]">
                    {formatZmw(ch.revenueZmw)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-[#E2E5E9] pt-4">
            <h3 className="text-xs font-bold text-[#5C6470] mb-3">
              Daily Revenue Velocity (CAT)
            </h3>
            <div className="flex items-end gap-2 h-28 pt-2">
              {analytics.dailySeries.map((day) => {
                const heightPct = Math.max(12, Math.round((day.revenueZmw / maxDayRevenue) * 100));
                return (
                  <div key={day.date} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                    <div className="text-[10px] font-mono tabular-nums text-[#5C6470] truncate">
                      {formatZmw(day.revenueZmw)}
                    </div>
                    <div className="w-full bg-[#E2E5E9] flex items-end h-16 rounded-sm overflow-hidden">
                      <div
                        className="w-full bg-[#C8102E]"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <div className="text-[10px] font-mono text-[#5C6470] truncate">
                      {day.date.slice(5)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
