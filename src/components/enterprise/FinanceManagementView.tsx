import { useState } from 'react';
import { Landmark, PiggyBank, Receipt, Building } from 'lucide-react';
import type { Branch, EnterpriseFinancePayload } from '../../types';
import { formatZmw } from '../../types';
import { ConfirmDeleteButton } from '../ConfirmDeleteButton';

interface FinanceManagementViewProps {
  data: EnterpriseFinancePayload | null;
  branches: Branch[];
  loading: boolean;
  secureFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

type FinanceSubTab = 'overview' | 'equity' | 'loans' | 'assets' | 'expenses';

export function FinanceManagementView({
  data,
  branches,
  loading,
  secureFetch,
  onRefresh,
  onSuccess,
  onError,
}: FinanceManagementViewProps) {
  const [subTab, setSubTab] = useState<FinanceSubTab>('overview');

  // Shareholders' Funds Form
  const [equityForm, setEquityForm] = useState({
    branchId: 'all',
    entryType: 'CAPITAL_INJECTION',
    shareholderName: 'Innocent Banda (Founder)',
    amount: '',
    accountRail: 'Bank Transfer',
    referenceNumber: '',
    notes: '',
    entryDate: new Date().toISOString().slice(0, 10),
  });

  // Business Loan Form
  const [loanForm, setLoanForm] = useState({
    branchId: 'all',
    lenderName: '',
    loanReference: '',
    loanType: 'TERM_LOAN',
    principalAmount: '',
    interestRateAnnual: '16.5',
    monthlyInstallment: '',
    disbursementRail: 'Bank Transfer',
    disbursedDate: new Date().toISOString().slice(0, 10),
    maturityDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    notes: '',
  });

  // Loan Repayment state per loan ID
  const [repayFormMap, setRepayFormMap] = useState<
    Record<string, { principalPaid: string; interestPaid: string; paymentRail: string }>
  >({});

  // Fixed Asset Form
  const [assetForm, setAssetForm] = useState({
    branchId: branches[0]?.id || 'all',
    assetName: '',
    category: 'Store Fixtures',
    purchaseCost: '',
    accumulatedDepreciation: '0',
    paymentRail: 'Bank Transfer',
    acquiredDate: new Date().toISOString().slice(0, 10),
  });
  const [depInputs, setDepInputs] = useState<Record<string, string>>({});

  // Operating Expense Form
  const [expenseForm, setExpenseForm] = useState({
    branchId: branches[0]?.id || '',
    category: 'Operations',
    description: '',
    amount: '',
    expenseDate: new Date().toISOString().slice(0, 10),
  });

  const handleRecordEquity = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await secureFetch('/api/finance/equity', {
        method: 'POST',
        body: JSON.stringify({
          ...equityForm,
          amount: Number(equityForm.amount),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Unable to record equity transaction.');
      setEquityForm((prev) => ({ ...prev, amount: '', referenceNumber: '', notes: '' }));
      onSuccess(`Recorded ${equityForm.entryType.replace('_', ' ')} for ${equityForm.shareholderName}.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Equity entry failed.');
    }
  };

  const handleDeleteEquity = async (id: string) => {
    try {
      const res = await secureFetch(`/api/finance/equity/${id}`, { method: 'DELETE' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Could not remove equity transaction.');
      onSuccess('Shareholders fund transaction removed.');
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Equity deletion failed.');
    }
  };

  const handleCreateLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await secureFetch('/api/finance/loans', {
        method: 'POST',
        body: JSON.stringify({
          ...loanForm,
          principalAmount: Number(loanForm.principalAmount),
          interestRateAnnual: Number(loanForm.interestRateAnnual || 0),
          monthlyInstallment: Number(loanForm.monthlyInstallment || 0),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Unable to register loan.');
      setLoanForm((prev) => ({
        ...prev,
        lenderName: '',
        loanReference: '',
        principalAmount: '',
        monthlyInstallment: '',
        notes: '',
      }));
      onSuccess(`Registered loan facility ${d.loan.loanReference}.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Loan creation failed.');
    }
  };

  const handleRepayLoan = async (loanId: string) => {
    const form = repayFormMap[loanId] || {
      principalPaid: '',
      interestPaid: '',
      paymentRail: 'Bank Transfer',
    };
    try {
      const res = await secureFetch(`/api/finance/loans/${loanId}/repay`, {
        method: 'POST',
        body: JSON.stringify({
          principalPaid: Number(form.principalPaid || 0),
          interestPaid: Number(form.interestPaid || 0),
          paymentRail: form.paymentRail,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Loan repayment failed.');
      setRepayFormMap((prev) => ({
        ...prev,
        [loanId]: { principalPaid: '', interestPaid: '', paymentRail: form.paymentRail },
      }));
      onSuccess('Loan repayment posted and outstanding debt updated.');
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Repayment error.');
    }
  };

  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await secureFetch('/api/finance/assets', {
        method: 'POST',
        body: JSON.stringify({
          ...assetForm,
          purchaseCost: Number(assetForm.purchaseCost),
          accumulatedDepreciation: Number(assetForm.accumulatedDepreciation || 0),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to register asset.');
      setAssetForm((prev) => ({
        ...prev,
        assetName: '',
        purchaseCost: '',
        accumulatedDepreciation: '0',
      }));
      onSuccess(`Fixed asset "${d.asset.assetName}" added to Balance Sheet.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Asset registration failed.');
    }
  };

  const handleUpdateDepreciation = async (assetId: string) => {
    const val = Number(depInputs[assetId]);
    if (!Number.isFinite(val) || val < 0) {
      onError('Enter a valid non-negative depreciation amount.');
      return;
    }
    try {
      const res = await secureFetch(`/api/finance/assets/${assetId}`, {
        method: 'PATCH',
        body: JSON.stringify({ accumulatedDepreciation: val }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Update failed.');
      onSuccess('Asset depreciation updated.');
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Depreciation update failed.');
    }
  };

  const handleDeleteAsset = async (assetId: string) => {
    try {
      const res = await secureFetch(`/api/finance/assets/${assetId}`, { method: 'DELETE' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Could not remove fixed asset.');
      onSuccess('Fixed asset removed.');
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Asset deletion failed.');
    }
  };

  const handleLogExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBranch = expenseForm.branchId || branches[0]?.id;
    if (!targetBranch) return;
    try {
      const res = await secureFetch('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          ...expenseForm,
          branchId: targetBranch,
          amount: Number(expenseForm.amount),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to record expense.');
      setExpenseForm({
        branchId: targetBranch,
        category: 'Operations',
        description: '',
        amount: '',
        expenseDate: new Date().toISOString().slice(0, 10),
      });
      onSuccess('Operating expense saved to Income Statement & Cash Flow.');
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Expense error.');
    }
  };

  const handleDeleteExpense = async (id: string) => {
    try {
      const res = await secureFetch(`/api/expenses/${id}`, { method: 'DELETE' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Unable to delete expense.');
      onSuccess('Operating expense removed.');
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Expense deletion failed.');
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-white border border-[#E2E5E9] p-8 text-xs text-[#5C6470] rounded-sm">
        Loading InnoWear Financial Management ledger...
      </div>
    );
  }

  if (!data) return null;

  const fm = data.financialManagement;

  return (
    <div className="space-y-6">
      {/* Top 4 Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Capital Employed</div>
          <div className="font-mono text-2xl font-bold text-[#C8102E] tabular-nums mt-1">
            {formatZmw(fm.capitalEmployedZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
            ROCE {fm.returnOnCapitalEmployedPercent}% · Total Assets less Current Liab.
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Shareholders&apos; Funds</div>
          <div className="font-mono text-2xl font-bold text-[#111317] tabular-nums mt-1">
            {formatZmw(fm.shareholdersFundsZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
            Share Capital {formatZmw(fm.shareCapitalZmw)} + Retained {formatZmw(fm.retainedEarningsZmw)}
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Loans Outstanding</div>
          <div className="font-mono text-2xl font-bold text-[#B45309] tabular-nums mt-1">
            {formatZmw(fm.loansOutstandingZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
            Repaid {formatZmw(fm.loanRepaymentsTotalZmw)} · Interest {formatZmw(fm.loanInterestPaidZmw)}
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Net Profit (After Expenses &amp; Int.)</div>
          <div
            className={`font-mono text-2xl font-bold tabular-nums mt-1 ${
              fm.netProfitZmw >= 0 ? 'text-[#15803D]' : 'text-[#C8102E]'
            }`}
          >
            {formatZmw(fm.netProfitZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
            Gross Margin {fm.grossMarginPercent}% · Net Margin {fm.netMarginPercent}%
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-white border border-[#E2E5E9] rounded-sm w-fit max-w-full overflow-x-auto">
        {(
          [
            { id: 'overview', label: 'Capital & Profit Breakdown', icon: Landmark },
            { id: 'equity', label: "Shareholders' Funds & Drawings", icon: PiggyBank },
            { id: 'loans', label: 'Business Loans & Repayments', icon: Receipt },
            { id: 'assets', label: 'Fixed Assets & Depreciation', icon: Building },
            { id: 'expenses', label: 'Operating Expenses', icon: Receipt },
          ] as Array<{ id: FinanceSubTab; label: string; icon: typeof Landmark }>
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-sm whitespace-nowrap shrink-0 transition-colors ${
                subTab === tab.id
                  ? 'bg-[#C8102E] text-white'
                  : 'text-[#5C6470] hover:text-[#111317]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Sub-tab 1: Overview */}
      {subTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
            <h2 className="font-display text-base font-bold text-[#111317] border-b border-[#E2E5E9] pb-3">
              Capital Employed Structure ({data.branchScope})
            </h2>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-[#5C6470]">Ordinary Share Capital</span>
                <span className="font-mono tabular-nums font-semibold">{formatZmw(fm.shareCapitalZmw)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C6470]">Additional Capital Injections</span>
                <span className="font-mono tabular-nums font-semibold">{formatZmw(fm.capitalInjectionsZmw)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C6470]">Retained Earnings / Current Net Profit</span>
                <span className="font-mono tabular-nums font-semibold text-[#15803D]">
                  {formatZmw(fm.retainedEarningsZmw)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C6470]">Opening Stock &amp; Valuation Reserve</span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatZmw(fm.inventoryCapitalReserveZmw)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C6470]">Less: Owner Drawings &amp; Dividends</span>
                <span className="font-mono tabular-nums font-semibold text-[#C8102E]">
                  -{formatZmw(fm.drawingsAndDividendsZmw)}
                </span>
              </div>
              <div className="flex justify-between pt-2.5 border-t border-[#E2E5E9] font-bold">
                <span>Total Shareholders&apos; Funds</span>
                <span className="font-mono tabular-nums">{formatZmw(fm.shareholdersFundsZmw)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C6470]">Add: Long-Term Loans Outstanding</span>
                <span className="font-mono tabular-nums font-semibold text-[#B45309]">
                  {formatZmw(fm.loansOutstandingZmw)}
                </span>
              </div>
              <div className="flex justify-between pt-2.5 border-t border-[#111317] font-bold text-base">
                <span>Total Capital Employed</span>
                <span className="font-mono tabular-nums text-[#C8102E]">
                  {formatZmw(fm.capitalEmployedZmw)}
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
            <h2 className="font-display text-base font-bold text-[#111317] border-b border-[#E2E5E9] pb-3">
              Profit &amp; Margin Summary (ZMW)
            </h2>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-[#5C6470]">Gross Fashion Sales</span>
                <span className="font-mono tabular-nums font-semibold">{formatZmw(fm.grossSalesZmw)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C6470]">Less: Refunds &amp; Cancelled Unpaid</span>
                <span className="font-mono tabular-nums text-[#C8102E]">
                  -{formatZmw(fm.refundsTotalZmw)}
                </span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>Net Sales Revenue</span>
                <span className="font-mono tabular-nums">{formatZmw(fm.netSalesZmw)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C6470]">Less: Cost of Goods Sold (COGS)</span>
                <span className="font-mono tabular-nums text-[#B45309]">
                  -{formatZmw(fm.cogsZmw)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#E2E5E9] font-bold">
                <span>Gross Profit ({fm.grossMarginPercent}%)</span>
                <span className="font-mono tabular-nums">{formatZmw(fm.grossProfitZmw)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C6470]">Less: Operating Expenses</span>
                <span className="font-mono tabular-nums text-[#B45309]">
                  -{formatZmw(fm.operatingExpensesZmw)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C6470]">Less: Loan Interest &amp; Depreciation</span>
                <span className="font-mono tabular-nums text-[#B45309]">
                  -{formatZmw(fm.loanInterestPaidZmw + fm.depreciationZmw)}
                </span>
              </div>
              <div className="flex justify-between pt-2.5 border-t border-[#111317] font-bold text-base">
                <span>Net Profit ({fm.netMarginPercent}%)</span>
                <span
                  className={`font-mono tabular-nums ${
                    fm.netProfitZmw >= 0 ? 'text-[#15803D]' : 'text-[#C8102E]'
                  }`}
                >
                  {formatZmw(fm.netProfitZmw)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 2: Shareholders' Funds & Drawings */}
      {subTab === 'equity' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form
            onSubmit={handleRecordEquity}
            className="xl:col-span-5 bg-white border border-[#E2E5E9] p-6 space-y-3 rounded-sm h-fit"
          >
            <h2 className="font-display text-base font-bold text-[#111317]">
              Record Share Capital, Injection or Drawings
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#111317] mb-1">Entry Type</label>
                <select
                  value={equityForm.entryType}
                  onChange={(e) => setEquityForm({ ...equityForm, entryType: e.target.value })}
                  className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
                >
                  <option value="SHARE_CAPITAL">Share Capital</option>
                  <option value="CAPITAL_INJECTION">Capital Injection</option>
                  <option value="DRAWINGS">Owner Drawings (Out)</option>
                  <option value="DIVIDEND">Dividend Paid (Out)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111317] mb-1">Payment Rail</label>
                <select
                  value={equityForm.accountRail}
                  onChange={(e) => setEquityForm({ ...equityForm, accountRail: e.target.value })}
                  className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                  <option value="MTN MoMo">MTN MoMo</option>
                  <option value="Airtel Money">Airtel Money</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#111317] mb-1">Shareholder / Partner Name</label>
              <input
                required
                value={equityForm.shareholderName}
                onChange={(e) => setEquityForm({ ...equityForm, shareholderName: e.target.value })}
                className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#111317] mb-1">Amount (ZMW)</label>
                <input
                  required
                  type="number"
                  min="1"
                  step="0.01"
                  value={equityForm.amount}
                  onChange={(e) => setEquityForm({ ...equityForm, amount: e.target.value })}
                  placeholder="0.00"
                  className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111317] mb-1">Date</label>
                <input
                  type="date"
                  value={equityForm.entryDate}
                  onChange={(e) => setEquityForm({ ...equityForm, entryDate: e.target.value })}
                  className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
                />
              </div>
            </div>
            <input
              value={equityForm.notes}
              onChange={(e) => setEquityForm({ ...equityForm, notes: e.target.value })}
              placeholder="Notes (optional)"
              className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
            />
            <button
              type="submit"
              className="w-full py-2.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
            >
              Post to Shareholders&apos; Ledger
            </button>
          </form>

          <div className="xl:col-span-7 bg-white border border-[#E2E5E9] overflow-x-auto rounded-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E5E9] bg-[#F8F9FA] text-xs text-[#5C6470] text-left">
                  <th className="py-3 px-4 font-semibold">Date &amp; Ref</th>
                  <th className="py-3 px-4 font-semibold">Shareholder</th>
                  <th className="py-3 px-4 font-semibold">Type &amp; Rail</th>
                  <th className="py-3 px-4 font-semibold text-right">Amount</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E5E9]">
                {data.equityLedger.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 px-4 text-center text-xs text-[#5C6470]">
                      No shareholders&apos; fund entries yet.
                    </td>
                  </tr>
                ) : (
                  data.equityLedger.map((eqRow) => {
                    const isOut = eqRow.entryType === 'DRAWINGS' || eqRow.entryType === 'DIVIDEND';
                    return (
                      <tr key={eqRow.id} className="hover:bg-[#F8F9FA]">
                        <td className="py-3 px-4 text-xs">
                          <div className="font-mono font-semibold text-[#111317]">{eqRow.referenceNumber}</div>
                          <div className="text-[#5C6470]">{eqRow.entryDate}</div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-semibold text-[#111317]">{eqRow.shareholderName}</div>
                          {eqRow.notes && <div className="text-[#5C6470]">{eqRow.notes}</div>}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-semibold text-[#111317]">{eqRow.entryType.replace('_', ' ')}</div>
                          <div className="text-[#5C6470]">{eqRow.accountRail}</div>
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums font-bold text-xs ${
                            isOut ? 'text-[#C8102E]' : 'text-[#15803D]'
                          }`}
                        >
                          {isOut ? '-' : '+'}
                          {formatZmw(eqRow.amount)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <ConfirmDeleteButton
                            title={`Delete equity entry ${eqRow.referenceNumber}`}
                            onConfirm={() => handleDeleteEquity(eqRow.id)}
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab 3: Business Loans & Repayments */}
      {subTab === 'loans' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateLoan}
            className="xl:col-span-5 bg-white border border-[#E2E5E9] p-6 space-y-3 rounded-sm h-fit"
          >
            <h2 className="font-display text-base font-bold text-[#111317]">
              Register Business Loan Facility
            </h2>
            <input
              required
              value={loanForm.lenderName}
              onChange={(e) => setLoanForm({ ...loanForm, lenderName: e.target.value })}
              placeholder="Lender (e.g. Zanaco SME Growth Facility)"
              className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={loanForm.loanType}
                onChange={(e) => setLoanForm({ ...loanForm, loanType: e.target.value })}
                className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
              >
                <option value="TERM_LOAN">Term Loan</option>
                <option value="WORKING_CAPITAL">Working Capital</option>
                <option value="ASSET_FINANCE">Asset Finance</option>
              </select>
              <select
                value={loanForm.disbursementRail}
                onChange={(e) => setLoanForm({ ...loanForm, disbursementRail: e.target.value })}
                className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
              >
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash</option>
                <option value="MTN MoMo">MTN MoMo</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-[#5C6470] mb-1">Principal (ZMW)</label>
                <input
                  required
                  type="number"
                  min="1"
                  step="0.01"
                  value={loanForm.principalAmount}
                  onChange={(e) => setLoanForm({ ...loanForm, principalAmount: e.target.value })}
                  className="w-full border border-[#E2E5E9] bg-white px-2.5 py-2 text-xs font-mono text-[#111317] rounded-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#5C6470] mb-1">Interest % p.a.</label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={loanForm.interestRateAnnual}
                  onChange={(e) => setLoanForm({ ...loanForm, interestRateAnnual: e.target.value })}
                  className="w-full border border-[#E2E5E9] bg-white px-2.5 py-2 text-xs font-mono text-[#111317] rounded-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#5C6470] mb-1">Monthly (ZMW)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={loanForm.monthlyInstallment}
                  onChange={(e) => setLoanForm({ ...loanForm, monthlyInstallment: e.target.value })}
                  className="w-full border border-[#E2E5E9] bg-white px-2.5 py-2 text-xs font-mono text-[#111317] rounded-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#5C6470] mb-1">Disbursed</label>
                <input
                  type="date"
                  value={loanForm.disbursedDate}
                  onChange={(e) => setLoanForm({ ...loanForm, disbursedDate: e.target.value })}
                  className="w-full border border-[#E2E5E9] bg-white px-2.5 py-2 text-xs text-[#111317] rounded-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#5C6470] mb-1">Maturity</label>
                <input
                  type="date"
                  value={loanForm.maturityDate}
                  onChange={(e) => setLoanForm({ ...loanForm, maturityDate: e.target.value })}
                  className="w-full border border-[#E2E5E9] bg-white px-2.5 py-2 text-xs text-[#111317] rounded-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
            >
              Record Loan Facility
            </button>
          </form>

          <div className="xl:col-span-7 space-y-4">
            {data.loansList.length === 0 ? (
              <div className="bg-white border border-[#E2E5E9] p-6 text-xs text-[#5C6470] rounded-sm">
                No loan facilities recorded.
              </div>
            ) : (
              data.loansList.map((ln) => {
                const repay = repayFormMap[ln.id] || {
                  principalPaid: '',
                  interestPaid: '',
                  paymentRail: 'Bank Transfer',
                };
                return (
                  <div key={ln.id} className="bg-white border border-[#E2E5E9] p-5 space-y-4 rounded-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E5E9] pb-3">
                      <div>
                        <div className="font-mono text-xs font-bold text-[#C8102E]">{ln.loanReference}</div>
                        <h3 className="font-display text-base font-bold text-[#111317]">{ln.lenderName}</h3>
                        <div className="text-xs text-[#5C6470]">
                          {ln.loanType.replace('_', ' ')} · {ln.interestRateAnnual}% p.a. · Maturity {ln.maturityDate}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-[#5C6470]">Outstanding Balance</div>
                        <div className="font-mono text-lg font-bold tabular-nums text-[#B45309]">
                          {formatZmw(ln.outstandingBalance)}
                        </div>
                        <div className="text-[11px] font-semibold text-[#111317]">{ln.status}</div>
                      </div>
                    </div>

                    {ln.status !== 'SETTLED' && (
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 bg-[#F8F9FA] border border-[#E2E5E9] p-3 rounded-sm">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="Principal (ZMW)"
                          value={repay.principalPaid}
                          onChange={(e) =>
                            setRepayFormMap((prev) => ({
                              ...prev,
                              [ln.id]: { ...repay, principalPaid: e.target.value },
                            }))
                          }
                          className="border border-[#E2E5E9] bg-white px-2.5 py-1.5 text-xs font-mono rounded-sm"
                        />
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="Interest (ZMW)"
                          value={repay.interestPaid}
                          onChange={(e) =>
                            setRepayFormMap((prev) => ({
                              ...prev,
                              [ln.id]: { ...repay, interestPaid: e.target.value },
                            }))
                          }
                          className="border border-[#E2E5E9] bg-white px-2.5 py-1.5 text-xs font-mono rounded-sm"
                        />
                        <select
                          value={repay.paymentRail}
                          onChange={(e) =>
                            setRepayFormMap((prev) => ({
                              ...prev,
                              [ln.id]: { ...repay, paymentRail: e.target.value },
                            }))
                          }
                          className="border border-[#E2E5E9] bg-white px-2.5 py-1.5 text-xs rounded-sm"
                        >
                          <option value="Bank Transfer">Bank Transfer</option>
                          <option value="Cash">Cash</option>
                          <option value="MTN MoMo">MTN MoMo</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRepayLoan(ln.id)}
                          className="px-3 py-1.5 bg-[#1C1F24] hover:bg-[#C8102E] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
                        >
                          Post Repayment
                        </button>
                      </div>
                    )}

                    {ln.repayments.length > 0 && (
                      <div className="divide-y divide-[#E2E5E9] text-xs">
                        {ln.repayments.map((rp) => (
                          <div key={rp.id} className="py-2 flex items-center justify-between gap-2">
                            <span className="text-[#5C6470]">
                              {rp.paidDate} · <span className="font-mono text-[#111317]">{rp.referenceNumber}</span> · {rp.paymentRail}
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-[#111317]">
                              {formatZmw(rp.totalPaid)} (Princ. {formatZmw(rp.principalPaid)} + Int. {formatZmw(rp.interestPaid)})
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 4: Fixed Assets & Depreciation */}
      {subTab === 'assets' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateAsset}
            className="xl:col-span-5 bg-white border border-[#E2E5E9] p-6 space-y-3 rounded-sm h-fit"
          >
            <h2 className="font-display text-base font-bold text-[#111317]">
              Register Non-Current / Fixed Asset
            </h2>
            <input
              required
              value={assetForm.assetName}
              onChange={(e) => setAssetForm({ ...assetForm, assetName: e.target.value })}
              placeholder="e.g. Boutique Mannequins & POS Terminals"
              className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={assetForm.category}
                onChange={(e) => setAssetForm({ ...assetForm, category: e.target.value })}
                className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
              >
                <option value="Store Fixtures">Store Fixtures</option>
                <option value="POS & IT Hardware">POS &amp; IT Hardware</option>
                <option value="Delivery Fleet">Delivery Fleet</option>
                <option value="Warehouse Equipment">Warehouse Equipment</option>
              </select>
              <select
                value={assetForm.paymentRail}
                onChange={(e) => setAssetForm({ ...assetForm, paymentRail: e.target.value })}
                className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
              >
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#5C6470] mb-1">Purchase Cost (ZMW)</label>
                <input
                  required
                  type="number"
                  min="1"
                  step="0.01"
                  value={assetForm.purchaseCost}
                  onChange={(e) => setAssetForm({ ...assetForm, purchaseCost: e.target.value })}
                  className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-xs font-mono text-[#111317] rounded-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#5C6470] mb-1">Accum. Depreciation</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={assetForm.accumulatedDepreciation}
                  onChange={(e) => setAssetForm({ ...assetForm, accumulatedDepreciation: e.target.value })}
                  className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-xs font-mono text-[#111317] rounded-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
            >
              Add Fixed Asset
            </button>
          </form>

          <div className="xl:col-span-7 bg-white border border-[#E2E5E9] overflow-x-auto rounded-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E5E9] bg-[#F8F9FA] text-xs text-[#5C6470] text-left">
                  <th className="py-3 px-4 font-semibold">Asset &amp; Branch</th>
                  <th className="py-3 px-4 font-semibold text-right">Cost</th>
                  <th className="py-3 px-4 font-semibold text-right">Depreciation</th>
                  <th className="py-3 px-4 font-semibold text-right">Net Book Value</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E5E9]">
                {data.balanceSheet.assets.nonCurrentAssets.items.map((fa) => (
                  <tr key={fa.id} className="hover:bg-[#F8F9FA]">
                    <td className="py-3 px-4 text-xs">
                      <div className="font-semibold text-[#111317]">{fa.assetName}</div>
                      <div className="text-[#5C6470]">{fa.category} · {fa.branchName} · {fa.acquiredDate}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {formatZmw(fa.purchaseCost)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={depInputs[fa.id] ?? String(fa.accumulatedDepreciation)}
                          onChange={(e) =>
                            setDepInputs((prev) => ({ ...prev, [fa.id]: e.target.value }))
                          }
                          className="w-20 border border-[#E2E5E9] bg-white px-2 py-1 text-xs font-mono text-right rounded-sm"
                        />
                        <button
                          type="button"
                          onClick={() => handleUpdateDepreciation(fa.id)}
                          className="px-2 py-1 border border-[#E2E5E9] hover:border-[#C8102E] text-[11px] font-semibold rounded-sm"
                        >
                          Save
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-xs text-[#111317]">
                      {formatZmw(fa.netBookValue)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <ConfirmDeleteButton
                        title={`Delete fixed asset ${fa.assetName}`}
                        onConfirm={() => handleDeleteAsset(fa.id)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab 5: Operating Expenses */}
      {subTab === 'expenses' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form
            onSubmit={handleLogExpense}
            className="xl:col-span-5 bg-white border border-[#E2E5E9] p-6 space-y-3 rounded-sm h-fit"
          >
            <h2 className="font-display text-base font-bold text-[#111317]">
              Record Fashion Boutique / Warehouse Expense
            </h2>
            <select
              value={expenseForm.branchId || branches[0]?.id || ''}
              onChange={(e) => setExpenseForm({ ...expenseForm, branchId: e.target.value })}
              className="w-full border border-[#E2E5E9] px-3 py-2 text-xs bg-white text-[#111317] rounded-sm"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.branchName}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={expenseForm.category}
                onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                className="border border-[#E2E5E9] px-3 py-2 text-xs bg-white text-[#111317] rounded-sm"
              >
                <option value="Rent">Boutique / Warehouse Rent</option>
                <option value="Utilities">ZESCO &amp; Store Lighting</option>
                <option value="Transport">Delivery &amp; Logistics</option>
                <option value="Payroll">Staff Salaries</option>
                <option value="Marketing">Fashion Promotions</option>
                <option value="Operations">Garment Bags &amp; Packaging</option>
              </select>
              <input
                type="date"
                value={expenseForm.expenseDate}
                onChange={(e) => setExpenseForm({ ...expenseForm, expenseDate: e.target.value })}
                className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
              />
            </div>
            <input
              required
              value={expenseForm.description}
              onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
              placeholder="Expense description"
              className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
            />
            <input
              required
              type="number"
              min="1"
              step="0.01"
              value={expenseForm.amount}
              onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
              placeholder="Amount (ZMW)"
              className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
            />
            <button
              type="submit"
              className="w-full py-2.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
            >
              Save Operating Expense
            </button>
          </form>

          <div className="xl:col-span-7 bg-white border border-[#E2E5E9] p-6 space-y-3 rounded-sm">
            <h2 className="font-display text-base font-bold text-[#111317]">
              Operating Expense Ledger ({data.expensesList.length})
            </h2>
            <div className="divide-y divide-[#E2E5E9] max-h-[380px] overflow-y-auto">
              {data.expensesList.map((ex) => (
                <div key={ex.id} className="py-2.5 flex items-center justify-between text-xs gap-3">
                  <div>
                    <div className="font-semibold text-[#111317]">{ex.description}</div>
                    <div className="text-[#5C6470]">
                      {ex.branchName} · {ex.category} · {ex.expenseDate}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono font-bold text-[#C8102E] tabular-nums">
                      {formatZmw(ex.amount)}
                    </span>
                    <ConfirmDeleteButton
                      title={`Delete expense "${ex.description}"`}
                      onConfirm={() => handleDeleteExpense(ex.id)}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
