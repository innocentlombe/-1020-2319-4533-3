import { CheckCircle2, Download, Printer } from 'lucide-react';
import type { EnterpriseFinancePayload } from '../../types';
import { formatZmw } from '../../types';

interface FinancialStatementsViewProps {
  data: EnterpriseFinancePayload | null;
  loading: boolean;
}

export function FinancialStatementsView({ data, loading }: FinancialStatementsViewProps) {
  if (loading && !data) {
    return (
      <div className="bg-white border border-[#E2E5E9] p-8 text-xs text-[#5C6470] rounded-sm">
        Preparing InnoWear Balance Sheet, Income Statement &amp; Statement of Financial Position...
      </div>
    );
  }

  if (!data) return null;

  const { incomeStatement: inc, balanceSheet: bs, statementOfFinancialPosition: sfp } = data;

  const exportStatementsCsv = () => {
    const rows: string[][] = [
      ['INNOWEAR FASHION COLLECTION — FORMAL FINANCIAL STATEMENTS (ZMW)'],
      ['Scope', data.branchScope],
      ['As Of Date', data.asOfDate],
      [],
      ['INCOME STATEMENT (PROFIT & LOSS)', 'AMOUNT (ZMW)'],
      ['Gross Fashion Sales', inc.grossSalesZmw.toFixed(2)],
      ['Less: Refunds & Cancelled', (-inc.lessRefundsZmw).toFixed(2)],
      ['Net Sales Revenue', inc.netRevenueZmw.toFixed(2)],
      ['Less: Cost of Goods Sold (COGS)', (-inc.lessCogsZmw).toFixed(2)],
      ['Gross Profit', inc.grossProfitZmw.toFixed(2)],
      ['Add: Other Treasury Inflows', inc.otherTreasuryInflowsZmw.toFixed(2)],
      ...inc.operatingExpensesByCategory.map((e) => [`Expense: ${e.category}`, (-e.amountZmw).toFixed(2)]),
      ['Loan Interest Expense', (-inc.loanInterestExpenseZmw).toFixed(2)],
      ['Asset Depreciation', (-inc.depreciationExpenseZmw).toFixed(2)],
      ['Net Profit', inc.netProfitZmw.toFixed(2)],
      [],
      ['BALANCE SHEET', 'AMOUNT (ZMW)'],
      ['Non-Current Assets (Net Book Value)', bs.assets.nonCurrentAssets.netFixedAssetsZmw.toFixed(2)],
      ['Closing Clothing & Footwear Inventory', bs.assets.currentAssets.closingInventoryZmw.toFixed(2)],
      ['Trade Receivables (Customer Debts)', bs.assets.currentAssets.tradeReceivablesZmw.toFixed(2)],
      ['Supplier Prepayments', bs.assets.currentAssets.supplierPrepaymentsZmw.toFixed(2)],
      ['Cash & Bank / Mobile Money Balances', bs.assets.currentAssets.cashAndBankBalancesZmw.toFixed(2)],
      ['TOTAL ASSETS', bs.assets.totalAssetsZmw.toFixed(2)],
      ['Trade Payables (Suppliers)', bs.liabilities.currentLiabilities.tradePayablesZmw.toFixed(2)],
      ['Long-Term Loans Outstanding', bs.liabilities.nonCurrentLiabilities.loansOutstandingZmw.toFixed(2)],
      ["Total Shareholders' Funds", bs.shareholdersFunds.totalShareholdersFundsZmw.toFixed(2)],
      ['TOTAL LIABILITIES & SHAREHOLDERS FUNDS', bs.totalLiabilitiesAndEquityZmw.toFixed(2)],
      [],
      ['STATEMENT OF FINANCIAL POSITION', 'AMOUNT (ZMW)'],
      ['Net Fixed Assets', sfp.nonCurrentAssetsZmw.toFixed(2)],
      ['Working Capital (Current Assets - Current Liabilities)', sfp.workingCapitalZmw.toFixed(2)],
      ['TOTAL CAPITAL EMPLOYED', sfp.capitalEmployedZmw.toFixed(2)],
      ['Total Financing (Equity + Long-Term Loans)', sfp.financedBy.totalFinancingZmw.toFixed(2)],
    ];

    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `innowear-financial-statements-${data.asOfDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#C8102E]">
            INNOWEAR FASHION COLLECTION · DOUBLE-ENTRY ACCOUNTING STATEMENTS
          </div>
          <h2 className="font-display text-lg font-bold text-[#111317] mt-0.5">
            Balance Sheet, Income Statement &amp; Statement of Financial Position
          </h2>
          <p className="text-xs text-[#5C6470]">
            Scope: {data.branchScope} · As of {data.asOfDate} · Currency: Zambian Kwacha (ZMW)
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-sm border ${
              bs.isBalanced
                ? 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0]'
                : 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {bs.isBalanced
              ? `Balanced (Variance ${formatZmw(Math.abs(bs.balanceVarianceZmw))})`
              : `Variance ${formatZmw(bs.balanceVarianceZmw)}`}
          </span>
          <button
            type="button"
            onClick={exportStatementsCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#E2E5E9] hover:border-[#C8102E] bg-white text-xs font-semibold text-[#111317] rounded-sm whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-[#C8102E]" />
            Export Statements CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Statements PDF
          </button>
        </div>
      </div>

      {/* 1. Income Statement & 3. Statement of Financial Position */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E2E5E9] p-6 space-y-3 rounded-sm">
          <h3 className="font-display text-base font-bold text-[#111317] border-b border-[#E2E5E9] pb-3">
            Income Statement (Statement of Profit &amp; Loss)
          </h3>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-[#5C6470]">Gross Sales Revenue (Clothes, Shoes, Bags &amp; Apparel)</span>
              <span className="font-mono tabular-nums font-semibold">{formatZmw(inc.grossSalesZmw)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5C6470]">Less: Refunds &amp; Cancelled Orders</span>
              <span className="font-mono tabular-nums text-[#C8102E]">-{formatZmw(inc.lessRefundsZmw)}</span>
            </div>
            <div className="flex justify-between font-bold pt-1 border-t border-[#E2E5E9]">
              <span>Net Turnover</span>
              <span className="font-mono tabular-nums">{formatZmw(inc.netRevenueZmw)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5C6470]">Less: Cost of Goods Sold (COGS)</span>
              <span className="font-mono tabular-nums text-[#B45309]">-{formatZmw(inc.lessCogsZmw)}</span>
            </div>
            <div className="flex justify-between font-bold pt-1.5 border-t border-[#E2E5E9] text-sm">
              <span>Gross Profit</span>
              <span className="font-mono tabular-nums">{formatZmw(inc.grossProfitZmw)}</span>
            </div>
            {inc.otherTreasuryInflowsZmw > 0 && (
              <div className="flex justify-between">
                <span className="text-[#5C6470]">Add: Other Operating / Treasury Inflows</span>
                <span className="font-mono tabular-nums text-[#15803D]">
                  +{formatZmw(inc.otherTreasuryInflowsZmw)}
                </span>
              </div>
            )}

            <div className="pt-2 font-bold uppercase tracking-wider text-[10px] text-[#5C6470]">
              Operating Expenses
            </div>
            {inc.operatingExpensesByCategory.map((ex) => (
              <div key={ex.category} className="flex justify-between pl-2">
                <span className="text-[#5C6470]">{ex.category}</span>
                <span className="font-mono tabular-nums">-{formatZmw(ex.amountZmw)}</span>
              </div>
            ))}
            <div className="flex justify-between pl-2">
              <span className="text-[#5C6470]">Loan Interest Expense</span>
              <span className="font-mono tabular-nums">-{formatZmw(inc.loanInterestExpenseZmw)}</span>
            </div>
            <div className="flex justify-between pl-2">
              <span className="text-[#5C6470]">Fixed Asset Depreciation</span>
              <span className="font-mono tabular-nums">-{formatZmw(inc.depreciationExpenseZmw)}</span>
            </div>
            {inc.otherTreasuryOutflowsZmw > 0 && (
              <div className="flex justify-between pl-2">
                <span className="text-[#5C6470]">Other Treasury Outflows</span>
                <span className="font-mono tabular-nums">-{formatZmw(inc.otherTreasuryOutflowsZmw)}</span>
              </div>
            )}

            <div className="flex justify-between pt-3 border-t-2 border-[#111317] font-bold text-base">
              <span>Net Profit for Period</span>
              <span
                className={`font-mono tabular-nums ${
                  inc.netProfitZmw >= 0 ? 'text-[#15803D]' : 'text-[#C8102E]'
                }`}
              >
                {formatZmw(inc.netProfitZmw)}
              </span>
            </div>
          </div>
        </div>

        {/* Statement of Financial Position (Capital Employed View) */}
        <div className="bg-white border border-[#E2E5E9] p-6 space-y-3 rounded-sm">
          <h3 className="font-display text-base font-bold text-[#111317] border-b border-[#E2E5E9] pb-3">
            Statement of Financial Position (Capital Employed)
          </h3>
          <div className="space-y-2 text-xs">
            <div className="pt-1 font-bold uppercase tracking-wider text-[10px] text-[#5C6470]">
              Employment of Capital
            </div>
            <div className="flex justify-between">
              <span className="text-[#5C6470]">Non-Current Assets (Net Book Value)</span>
              <span className="font-mono tabular-nums font-semibold">
                {formatZmw(sfp.nonCurrentAssetsZmw)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5C6470]">Current Assets (Stock + Debtors + Cash)</span>
              <span className="font-mono tabular-nums font-semibold">
                {formatZmw(bs.assets.currentAssets.totalCurrentAssetsZmw)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5C6470]">Less: Current Liabilities (Supplier Payables)</span>
              <span className="font-mono tabular-nums text-[#C8102E]">
                -{formatZmw(bs.liabilities.currentLiabilities.totalCurrentLiabilitiesZmw)}
              </span>
            </div>
            <div className="flex justify-between font-semibold pt-1 border-t border-[#E2E5E9]">
              <span>Net Working Capital</span>
              <span className="font-mono tabular-nums">{formatZmw(sfp.workingCapitalZmw)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#111317] font-bold text-sm">
              <span>Total Capital Employed</span>
              <span className="font-mono tabular-nums text-[#C8102E]">
                {formatZmw(sfp.capitalEmployedZmw)}
              </span>
            </div>

            <div className="pt-4 font-bold uppercase tracking-wider text-[10px] text-[#5C6470]">
              Financed By
            </div>
            <div className="flex justify-between">
              <span className="text-[#5C6470]">Total Shareholders&apos; Funds</span>
              <span className="font-mono tabular-nums font-semibold">
                {formatZmw(sfp.financedBy.shareholdersFundsZmw)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5C6470]">Long-Term Loans &amp; Facilities</span>
              <span className="font-mono tabular-nums font-semibold text-[#B45309]">
                {formatZmw(sfp.financedBy.longTermLoansZmw)}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t-2 border-[#111317] font-bold text-sm">
              <span>Total Capital Financing</span>
              <span className="font-mono tabular-nums text-[#15803D]">
                {formatZmw(sfp.financedBy.totalFinancingZmw)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Full Balance Sheet */}
      <div className="bg-white border border-[#E2E5E9] p-6 space-y-5 rounded-sm">
        <h3 className="font-display text-base font-bold text-[#111317] border-b border-[#E2E5E9] pb-3">
          Balance Sheet as at {data.asOfDate} (ZMW)
        </h3>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 text-xs">
          {/* Assets Side */}
          <div className="space-y-3">
            <div className="font-bold uppercase tracking-wider text-[11px] text-[#C8102E]">
              Assets
            </div>
            <div className="space-y-1.5">
              <div className="font-semibold text-[#111317]">Non-Current Assets</div>
              <div className="flex justify-between pl-2">
                <span className="text-[#5C6470]">Fixed Assets at Cost</span>
                <span className="font-mono tabular-nums">
                  {formatZmw(bs.assets.nonCurrentAssets.grossFixedAssetsZmw)}
                </span>
              </div>
              <div className="flex justify-between pl-2">
                <span className="text-[#5C6470]">Less: Accumulated Depreciation</span>
                <span className="font-mono tabular-nums text-[#C8102E]">
                  -{formatZmw(bs.assets.nonCurrentAssets.lessAccumulatedDepreciationZmw)}
                </span>
              </div>
              <div className="flex justify-between pl-2 font-semibold pt-1 border-t border-[#E2E5E9]">
                <span>Net Fixed Assets</span>
                <span className="font-mono tabular-nums">
                  {formatZmw(bs.assets.nonCurrentAssets.netFixedAssetsZmw)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 pt-2">
              <div className="font-semibold text-[#111317]">Current Assets</div>
              <div className="flex justify-between pl-2">
                <span className="text-[#5C6470]">Closing Fashion Inventory (at Cost)</span>
                <span className="font-mono tabular-nums">
                  {formatZmw(bs.assets.currentAssets.closingInventoryZmw)}
                </span>
              </div>
              <div className="flex justify-between pl-2">
                <span className="text-[#5C6470]">Trade Receivables (Customer Debts)</span>
                <span className="font-mono tabular-nums">
                  {formatZmw(bs.assets.currentAssets.tradeReceivablesZmw)}
                </span>
              </div>
              <div className="flex justify-between pl-2">
                <span className="text-[#5C6470]">Supplier Prepayments</span>
                <span className="font-mono tabular-nums">
                  {formatZmw(bs.assets.currentAssets.supplierPrepaymentsZmw)}
                </span>
              </div>
              <div className="flex justify-between pl-2">
                <span className="text-[#5C6470]">Cash &amp; Bank / Mobile Money Balances</span>
                <span className="font-mono tabular-nums">
                  {formatZmw(bs.assets.currentAssets.cashAndBankBalancesZmw)}
                </span>
              </div>
              <div className="flex justify-between pl-2 font-semibold pt-1 border-t border-[#E2E5E9]">
                <span>Total Current Assets</span>
                <span className="font-mono tabular-nums">
                  {formatZmw(bs.assets.currentAssets.totalCurrentAssetsZmw)}
                </span>
              </div>
            </div>

            <div className="flex justify-between pt-3 border-t-2 border-[#111317] font-bold text-sm">
              <span>TOTAL ASSETS</span>
              <span className="font-mono tabular-nums text-[#111317]">
                {formatZmw(bs.assets.totalAssetsZmw)}
              </span>
            </div>
          </div>

          {/* Liabilities + Shareholders Funds Side */}
          <div className="space-y-3">
            <div className="font-bold uppercase tracking-wider text-[11px] text-[#C8102E]">
              Liabilities &amp; Shareholders&apos; Funds
            </div>
            <div className="space-y-1.5">
              <div className="font-semibold text-[#111317]">Current &amp; Non-Current Liabilities</div>
              <div className="flex justify-between pl-2">
                <span className="text-[#5C6470]">Trade Payables (Unpaid Supplier POs)</span>
                <span className="font-mono tabular-nums">
                  {formatZmw(bs.liabilities.currentLiabilities.tradePayablesZmw)}
                </span>
              </div>
              <div className="flex justify-between pl-2">
                <span className="text-[#5C6470]">Long-Term Business Loans Outstanding</span>
                <span className="font-mono tabular-nums">
                  {formatZmw(bs.liabilities.nonCurrentLiabilities.loansOutstandingZmw)}
                </span>
              </div>
              <div className="flex justify-between pl-2 font-semibold pt-1 border-t border-[#E2E5E9]">
                <span>Total Liabilities</span>
                <span className="font-mono tabular-nums">
                  {formatZmw(bs.liabilities.totalLiabilitiesZmw)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 pt-2">
              <div className="font-semibold text-[#111317]">Shareholders&apos; Funds</div>
              <div className="flex justify-between pl-2">
                <span className="text-[#5C6470]">Share Capital</span>
                <span className="font-mono tabular-nums">
                  {formatZmw(bs.shareholdersFunds.shareCapitalZmw)}
                </span>
              </div>
              <div className="flex justify-between pl-2">
                <span className="text-[#5C6470]">Capital Injections</span>
                <span className="font-mono tabular-nums">
                  {formatZmw(bs.shareholdersFunds.capitalInjectionsZmw)}
                </span>
              </div>
              <div className="flex justify-between pl-2">
                <span className="text-[#5C6470]">Retained Earnings / Net Profit</span>
                <span className="font-mono tabular-nums">
                  {formatZmw(bs.shareholdersFunds.retainedEarningsNetProfitZmw)}
                </span>
              </div>
              <div className="flex justify-between pl-2">
                <span className="text-[#5C6470]">Opening Stock &amp; Valuation Reserve</span>
                <span className="font-mono tabular-nums">
                  {formatZmw(bs.shareholdersFunds.inventoryCapitalReserveZmw)}
                </span>
              </div>
              <div className="flex justify-between pl-2">
                <span className="text-[#5C6470]">Less: Owner Drawings &amp; Dividends</span>
                <span className="font-mono tabular-nums text-[#C8102E]">
                  -{formatZmw(bs.shareholdersFunds.lessDrawingsDividendsZmw)}
                </span>
              </div>
              <div className="flex justify-between pl-2 font-semibold pt-1 border-t border-[#E2E5E9]">
                <span>Total Shareholders&apos; Funds</span>
                <span className="font-mono tabular-nums">
                  {formatZmw(bs.shareholdersFunds.totalShareholdersFundsZmw)}
                </span>
              </div>
            </div>

            <div className="flex justify-between pt-3 border-t-2 border-[#111317] font-bold text-sm">
              <span>TOTAL LIABILITIES &amp; SHAREHOLDERS&apos; FUNDS</span>
              <span className="font-mono tabular-nums text-[#111317]">
                {formatZmw(bs.totalLiabilitiesAndEquityZmw)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
