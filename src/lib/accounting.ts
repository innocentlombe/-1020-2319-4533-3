import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  branches,
  cashFlowEntries,
  customers,
  equityTransactions,
  expenses,
  fixedAssets,
  inventory,
  loanRepayments,
  loans,
  orderItems,
  orders,
  payments,
  products,
  productVariants,
  purchases,
  refunds,
  suppliers,
  supplierPayments,
} from '../db/schema.ts';

export interface EnterpriseFinancePayload {
  branchScope: string;
  asOfDate: string;
  periodLabel: string;
  currency: 'ZMW';
  financialManagement: {
    capitalEmployedZmw: number;
    shareholdersFundsZmw: number;
    shareCapitalZmw: number;
    capitalInjectionsZmw: number;
    retainedEarningsZmw: number;
    drawingsAndDividendsZmw: number;
    inventoryCapitalReserveZmw: number;
    totalLoansPrincipalZmw: number;
    loansOutstandingZmw: number;
    loanRepaymentsTotalZmw: number;
    loanInterestPaidZmw: number;
    grossSalesZmw: number;
    refundsTotalZmw: number;
    netSalesZmw: number;
    cogsZmw: number;
    grossProfitZmw: number;
    grossMarginPercent: number;
    operatingExpensesZmw: number;
    depreciationZmw: number;
    netProfitZmw: number;
    netMarginPercent: number;
    returnOnCapitalEmployedPercent: number;
  };
  incomeStatement: {
    grossSalesZmw: number;
    lessRefundsZmw: number;
    netRevenueZmw: number;
    lessCogsZmw: number;
    grossProfitZmw: number;
    otherTreasuryInflowsZmw: number;
    operatingExpensesByCategory: Array<{ category: string; amountZmw: number }>;
    totalOperatingExpensesZmw: number;
    loanInterestExpenseZmw: number;
    depreciationExpenseZmw: number;
    otherTreasuryOutflowsZmw: number;
    netProfitZmw: number;
  };
  balanceSheet: {
    assets: {
      nonCurrentAssets: {
        grossFixedAssetsZmw: number;
        lessAccumulatedDepreciationZmw: number;
        netFixedAssetsZmw: number;
        items: Array<{
          id: string;
          assetName: string;
          category: string;
          branchName: string;
          purchaseCost: number;
          accumulatedDepreciation: number;
          netBookValue: number;
          acquiredDate: string;
        }>;
      };
      currentAssets: {
        closingInventoryZmw: number;
        tradeReceivablesZmw: number;
        supplierPrepaymentsZmw: number;
        cashAndBankBalancesZmw: number;
        totalCurrentAssetsZmw: number;
      };
      totalAssetsZmw: number;
    };
    liabilities: {
      currentLiabilities: {
        tradePayablesZmw: number;
        openOrderedCommitmentsZmw: number;
        totalCurrentLiabilitiesZmw: number;
      };
      nonCurrentLiabilities: {
        loansOutstandingZmw: number;
        totalNonCurrentLiabilitiesZmw: number;
      };
      totalLiabilitiesZmw: number;
    };
    shareholdersFunds: {
      shareCapitalZmw: number;
      capitalInjectionsZmw: number;
      retainedEarningsNetProfitZmw: number;
      inventoryCapitalReserveZmw: number;
      lessDrawingsDividendsZmw: number;
      totalShareholdersFundsZmw: number;
    };
    totalLiabilitiesAndEquityZmw: number;
    balanceVarianceZmw: number;
    isBalanced: boolean;
  };
  statementOfFinancialPosition: {
    nonCurrentAssetsZmw: number;
    workingCapitalZmw: number;
    capitalEmployedZmw: number;
    financedBy: {
      shareholdersFundsZmw: number;
      longTermLoansZmw: number;
      totalFinancingZmw: number;
    };
    isReconciled: boolean;
  };
  cashFlow: {
    totalCashBalanceZmw: number;
    totalMoneyReceivedZmw: number;
    totalMoneySpentZmw: number;
    netCashFlowZmw: number;
    railBalances: Array<{
      rail: string;
      inflowsZmw: number;
      outflowsZmw: number;
      netBalanceZmw: number;
    }>;
    ledger: Array<{
      id: string;
      date: string;
      direction: 'INFLOW' | 'OUTFLOW';
      sourceType: string;
      category: string;
      rail: string;
      description: string;
      reference: string;
      branchName: string;
      amountZmw: number;
      canDelete: boolean;
    }>;
  };
  equityLedger: Array<{
    id: string;
    branchId: string | null;
    branchName: string;
    entryType: string;
    shareholderName: string;
    amount: number;
    accountRail: string;
    referenceNumber: string;
    notes: string | null;
    entryDate: string;
    createdBy: string;
  }>;
  loansList: Array<{
    id: string;
    branchId: string | null;
    branchName: string;
    lenderName: string;
    loanReference: string;
    loanType: string;
    principalAmount: number;
    interestRateAnnual: number;
    outstandingBalance: number;
    monthlyInstallment: number;
    disbursementRail: string;
    disbursedDate: string;
    maturityDate: string;
    status: string;
    notes: string | null;
    repayments: Array<{
      id: string;
      principalPaid: number;
      interestPaid: number;
      totalPaid: number;
      paymentRail: string;
      referenceNumber: string;
      paidDate: string;
      recordedBy: string;
    }>;
  }>;
  expensesList: Array<{
    id: string;
    branchName: string;
    category: string;
    description: string;
    amount: number;
    expenseDate: string;
  }>;
  supplierPayablesList: Array<{
    purchaseId: string;
    referenceNumber: string;
    supplierName: string;
    branchName: string;
    status: string;
    totalAmount: number;
    amountPaid: number;
    balanceDue: number;
    createdAt: string;
  }>;
  customerReceivablesList: Array<{
    orderId: string;
    orderNumber: string;
    customerName: string;
    customerPhone: string;
    branchName: string;
    totalAmount: number;
    amountPaid: number;
    balanceDue: number;
    createdAt: string;
  }>;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function resolvePeriodStart(period?: string): { start: Date | null; label: string } {
  const now = new Date();
  const catOffsetMs = 2 * 60 * 60 * 1000;
  if (period === 'today') {
    const catNow = new Date(now.getTime() + catOffsetMs);
    const startOfCatDay = new Date(
      Date.UTC(catNow.getUTCFullYear(), catNow.getUTCMonth(), catNow.getUTCDate()) - catOffsetMs
    );
    return { start: startOfCatDay, label: 'Today (CAT)' };
  }
  if (period === 'week') {
    return { start: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000), label: 'Last 7 Days' };
  }
  if (period === 'month') {
    return { start: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000), label: 'Last 30 Days' };
  }
  return { start: null, label: 'All Time (Cumulative Ledger)' };
}

function normalizeRail(raw?: string | null): string {
  const r = (raw || 'Cash').trim();
  if (/mtn/i.test(r)) return 'MTN MoMo';
  if (/airtel/i.test(r)) return 'Airtel Money';
  if (/zamtel/i.test(r)) return 'Zamtel Money';
  if (/bank|transfer/i.test(r)) return 'Bank Transfer';
  if (/card|visa|mastercard/i.test(r)) return 'Card';
  return 'Cash';
}

export async function buildEnterpriseFinancePayload(
  branchId?: string,
  period?: string
): Promise<EnterpriseFinancePayload> {
  const allBranches = await db.select().from(branches).orderBy(branches.branchName);
  const branchNameMap = new Map(allBranches.map((b) => [b.id, b.branchName]));
  const selectedBranch = branchId ? allBranches.find((b) => b.id === branchId) : undefined;
  const branchScope = selectedBranch ? selectedBranch.branchName : 'All Zambia Branches';
  const { label: periodLabel } = resolvePeriodStart(period);

  const [
    allOrders,
    allExpenses,
    allEquity,
    allLoans,
    allLoanRepayments,
    allFixedAssets,
    allCashEntries,
    allPurchases,
    allSupplierPayments,
    allSuppliers,
    allCustomers,
    invRows,
  ] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(branchId ? eq(orders.branchId, branchId) : undefined)
      .orderBy(desc(orders.createdAt)),
    db
      .select()
      .from(expenses)
      .where(branchId ? eq(expenses.branchId, branchId) : undefined)
      .orderBy(desc(expenses.expenseDate)),
    db
      .select()
      .from(equityTransactions)
      .where(branchId ? eq(equityTransactions.branchId, branchId) : undefined)
      .orderBy(desc(equityTransactions.entryDate), desc(equityTransactions.createdAt)),
    db
      .select()
      .from(loans)
      .where(branchId ? eq(loans.branchId, branchId) : undefined)
      .orderBy(desc(loans.disbursedDate)),
    db.select().from(loanRepayments).orderBy(desc(loanRepayments.paidDate)),
    db
      .select()
      .from(fixedAssets)
      .where(branchId ? eq(fixedAssets.branchId, branchId) : undefined)
      .orderBy(desc(fixedAssets.acquiredDate)),
    db
      .select()
      .from(cashFlowEntries)
      .where(branchId ? eq(cashFlowEntries.branchId, branchId) : undefined)
      .orderBy(desc(cashFlowEntries.entryDate), desc(cashFlowEntries.createdAt)),
    db
      .select()
      .from(purchases)
      .where(branchId ? eq(purchases.branchId, branchId) : undefined)
      .orderBy(desc(purchases.createdAt)),
    db
      .select()
      .from(supplierPayments)
      .where(branchId ? eq(supplierPayments.branchId, branchId) : undefined)
      .orderBy(desc(supplierPayments.paidDate)),
    db.select().from(suppliers),
    db.select().from(customers),
    db
      .select({
        branchId: inventory.branchId,
        quantity: inventory.quantity,
        purchasePrice: products.purchasePrice,
      })
      .from(inventory)
      .innerJoin(productVariants, eq(inventory.variantId, productVariants.id))
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(
        branchId
          ? and(eq(inventory.branchId, branchId), eq(products.isActive, true))
          : eq(products.isActive, true)
      ),
  ]);

  const orderIds = allOrders.map((o) => o.id);
  const [allOrderItems, allPayments, allRefunds] =
    orderIds.length > 0
      ? await Promise.all([
          db
            .select({
              orderId: orderItems.orderId,
              quantity: orderItems.quantity,
              purchasePrice: products.purchasePrice,
            })
            .from(orderItems)
            .innerJoin(productVariants, eq(orderItems.variantId, productVariants.id))
            .innerJoin(products, eq(productVariants.productId, products.id))
            .where(inArray(orderItems.orderId, orderIds)),
          db
            .select()
            .from(payments)
            .where(inArray(payments.orderId, orderIds))
            .orderBy(desc(payments.paidAt)),
          db
            .select()
            .from(refunds)
            .where(inArray(refunds.orderId, orderIds))
            .orderBy(desc(refunds.createdAt)),
        ])
      : [[], [], []];

  // 1. Income Statement (Cumulative accounting truth)
  const grossSalesZmw = round2(allOrders.reduce((s, o) => s + Number(o.totalAmount), 0));
  const totalAmountPaidOnOrdersZmw = round2(
    allOrders.reduce((s, o) => s + Number(o.amountPaid), 0)
  );
  const refundsTotalZmw = round2(allRefunds.reduce((s, r) => s + Number(r.amount), 0));
  // Note: when a refund is processed, orders.amountPaid decreases while orders.totalAmount stays gross;
  // netting refunds against grossSales keeps Trade Receivables accurate only for active unpaid balances.
  const tradeReceivablesZmw = round2(
    allOrders
      .filter((o) => o.orderStatus !== 'cancelled')
      .reduce((s, o) => s + Math.max(0, Number(o.totalAmount) - Number(o.amountPaid)), 0)
  );
  const cancelledUnpaidReduction = round2(
    allOrders
      .filter((o) => o.orderStatus === 'cancelled')
      .reduce((s, o) => s + Math.max(0, Number(o.totalAmount) - Number(o.amountPaid)), 0)
  );
  const lessRefundsAndCancelledZmw = round2(refundsTotalZmw + cancelledUnpaidReduction);
  const netRevenueZmw = round2(grossSalesZmw - lessRefundsAndCancelledZmw);

  const cogsZmw = round2(
    allOrderItems.reduce((s, i) => s + Number(i.purchasePrice) * i.quantity, 0)
  );
  const grossProfitZmw = round2(netRevenueZmw - cogsZmw);

  const expenseCategoryMap = new Map<string, number>();
  for (const ex of allExpenses) {
    expenseCategoryMap.set(
      ex.category,
      round2((expenseCategoryMap.get(ex.category) || 0) + Number(ex.amount))
    );
  }
  const operatingExpensesZmw = round2(allExpenses.reduce((s, e) => s + Number(e.amount), 0));

  const scopedLoanIds = new Set(allLoans.map((l) => l.id));
  const scopedRepayments = allLoanRepayments.filter((r) => scopedLoanIds.has(r.loanId));

  const loanInterestPaidZmw = round2(
    scopedRepayments.reduce((s, r) => s + Number(r.interestPaid), 0)
  );
  const loanPrincipalPaidZmw = round2(
    scopedRepayments.reduce((s, r) => s + Number(r.principalPaid), 0)
  );
  const loanRepaymentsTotalZmw = round2(
    scopedRepayments.reduce((s, r) => s + Number(r.totalPaid), 0)
  );

  const depreciationZmw = round2(
    allFixedAssets.reduce((s, fa) => s + Number(fa.accumulatedDepreciation), 0)
  );
  const grossFixedAssetsZmw = round2(
    allFixedAssets.reduce((s, fa) => s + Number(fa.purchaseCost), 0)
  );
  const netFixedAssetsZmw = round2(grossFixedAssetsZmw - depreciationZmw);

  const otherTreasuryInflowsZmw = round2(
    allCashEntries
      .filter((c) => c.flowDirection === 'INFLOW')
      .reduce((s, c) => s + Number(c.amount), 0)
  );
  const otherTreasuryOutflowsZmw = round2(
    allCashEntries
      .filter((c) => c.flowDirection === 'OUTFLOW')
      .reduce((s, c) => s + Number(c.amount), 0)
  );

  const netProfitZmw = round2(
    grossProfitZmw +
      otherTreasuryInflowsZmw -
      operatingExpensesZmw -
      loanInterestPaidZmw -
      depreciationZmw -
      otherTreasuryOutflowsZmw
  );

  // 2. Equity, Loans & Suppliers
  const shareCapitalZmw = round2(
    allEquity
      .filter((e) => e.entryType === 'SHARE_CAPITAL')
      .reduce((s, e) => s + Number(e.amount), 0)
  );
  const capitalInjectionsZmw = round2(
    allEquity
      .filter((e) => e.entryType === 'CAPITAL_INJECTION' || e.entryType === 'RETAINED_ADJUSTMENT')
      .reduce((s, e) => s + Number(e.amount), 0)
  );
  const drawingsAndDividendsZmw = round2(
    allEquity
      .filter((e) => e.entryType === 'DRAWINGS' || e.entryType === 'DIVIDEND')
      .reduce((s, e) => s + Number(e.amount), 0)
  );

  const totalLoansPrincipalZmw = round2(
    allLoans.reduce((s, l) => s + Number(l.principalAmount), 0)
  );
  const loansOutstandingZmw = round2(
    allLoans.reduce((s, l) => s + Math.max(0, Number(l.outstandingBalance)), 0)
  );

  const supplierPaidByPo = new Map<string, number>();
  for (const sp of allSupplierPayments) {
    supplierPaidByPo.set(
      sp.purchaseId,
      round2((supplierPaidByPo.get(sp.purchaseId) || 0) + Number(sp.amount))
    );
  }
  const supplierNameMap = new Map(allSuppliers.map((s) => [s.id, s.supplierName]));

  let receivedPurchasesTotalZmw = 0;
  let tradePayablesZmw = 0;
  let openOrderedCommitmentsZmw = 0;
  let supplierPrepaymentsZmw = 0;

  const supplierPayablesList = allPurchases.map((po) => {
    const totalAmt = round2(Number(po.totalAmount));
    const paidAmt = round2(supplierPaidByPo.get(po.id) || 0);
    const bal = round2(Math.max(0, totalAmt - paidAmt));
    if (po.status === 'received') {
      receivedPurchasesTotalZmw = round2(receivedPurchasesTotalZmw + totalAmt);
      tradePayablesZmw = round2(tradePayablesZmw + bal);
      if (paidAmt > totalAmt) {
        supplierPrepaymentsZmw = round2(supplierPrepaymentsZmw + (paidAmt - totalAmt));
      }
    } else {
      openOrderedCommitmentsZmw = round2(openOrderedCommitmentsZmw + bal);
      if (paidAmt > 0) {
        supplierPrepaymentsZmw = round2(supplierPrepaymentsZmw + paidAmt);
      }
    }
    return {
      purchaseId: po.id,
      referenceNumber: po.referenceNumber,
      supplierName: (po.supplierId && supplierNameMap.get(po.supplierId)) || 'Direct Supplier',
      branchName: branchNameMap.get(po.branchId) || 'Branch',
      status: po.status,
      totalAmount: totalAmt,
      amountPaid: paidAmt,
      balanceDue: bal,
      createdAt: po.createdAt.toISOString(),
    };
  });

  const closingInventoryZmw = round2(
    invRows.reduce((s, r) => s + r.quantity * Number(r.purchasePrice), 0)
  );
  const inventoryCapitalReserveZmw = round2(
    closingInventoryZmw + cogsZmw - receivedPurchasesTotalZmw
  );

  // 3. Cash Flow & Exact Cash Balance Reconciliation
  const totalSupplierPaidZmw = round2(
    allSupplierPayments.reduce((s, sp) => s + Number(sp.amount), 0)
  );
  const totalMoneyReceivedZmw = round2(
    totalAmountPaidOnOrdersZmw +
      shareCapitalZmw +
      capitalInjectionsZmw +
      totalLoansPrincipalZmw +
      otherTreasuryInflowsZmw
  );
  const totalMoneySpentZmw = round2(
    operatingExpensesZmw +
      totalSupplierPaidZmw +
      loanRepaymentsTotalZmw +
      grossFixedAssetsZmw +
      drawingsAndDividendsZmw +
      otherTreasuryOutflowsZmw
  );
  const totalCashBalanceZmw = round2(totalMoneyReceivedZmw - totalMoneySpentZmw);

  // Build detailed Cash Flow Ledger + Rail Balances
  const ledger: EnterpriseFinancePayload['cashFlow']['ledger'] = [];
  const railMap = new Map<string, { inflows: number; outflows: number }>();
  const touchRail = (railRaw: string, dir: 'INFLOW' | 'OUTFLOW', amt: number) => {
    const rail = normalizeRail(railRaw);
    const cur = railMap.get(rail) || { inflows: 0, outflows: 0 };
    if (dir === 'INFLOW') cur.inflows = round2(cur.inflows + amt);
    else cur.outflows = round2(cur.outflows + amt);
    railMap.set(rail, cur);
    return rail;
  };

  const orderMap = new Map(allOrders.map((o) => [o.id, o]));
  const customerMap = new Map(allCustomers.map((c) => [c.id, c]));

  // Confirmed customer payments (matching orders.amountPaid when aggregated)
  for (const p of allPayments) {
    if (!p.providerConfirmed || p.providerStatus === 'FAILED') continue;
    const ord = orderMap.get(p.orderId);
    if (!ord) continue;
    const amt = round2(Number(p.amount));
    if (amt <= 0) continue;
    const rail = touchRail(p.paymentMethod, 'INFLOW', amt);
    const cust = customerMap.get(ord.customerId);
    ledger.push({
      id: `pay-${p.id}`,
      date: (p.confirmedAt || p.paidAt).toISOString().slice(0, 10),
      direction: 'INFLOW',
      sourceType: 'Sales Collection',
      category: ord.channel === 'online' ? 'Online Sales' : 'POS Sales',
      rail,
      description: `${ord.orderNumber} · ${cust?.fullName || 'Customer'}`,
      reference: p.referenceNumber || ord.orderNumber,
      branchName: branchNameMap.get(ord.branchId) || 'Branch',
      amountZmw: amt,
      canDelete: false,
    });
  }

  for (const rf of allRefunds) {
    const ord = orderMap.get(rf.orderId);
    if (!ord) continue;
    const amt = round2(Number(rf.amount));
    const rail = touchRail(rf.refundMethod, 'OUTFLOW', amt);
    ledger.push({
      id: `rfd-${rf.id}`,
      date: rf.createdAt.toISOString().slice(0, 10),
      direction: 'OUTFLOW',
      sourceType: 'Customer Refund',
      category: 'Sales Refund',
      rail,
      description: `Refund for ${ord.orderNumber}: ${rf.reason}`,
      reference: rf.referenceNumber,
      branchName: branchNameMap.get(ord.branchId) || 'Branch',
      amountZmw: amt,
      canDelete: false,
    });
  }

  for (const eqTx of allEquity) {
    const amt = round2(Number(eqTx.amount));
    const dir =
      eqTx.entryType === 'DRAWINGS' || eqTx.entryType === 'DIVIDEND' ? 'OUTFLOW' : 'INFLOW';
    const rail = touchRail(eqTx.accountRail, dir, amt);
    ledger.push({
      id: `eq-${eqTx.id}`,
      date: eqTx.entryDate,
      direction: dir,
      sourceType: dir === 'INFLOW' ? 'Shareholders Capital' : 'Drawings / Dividends',
      category: eqTx.entryType.replace('_', ' '),
      rail,
      description: `${eqTx.shareholderName} (${eqTx.entryType.replace('_', ' ')})`,
      reference: eqTx.referenceNumber,
      branchName: (eqTx.branchId && branchNameMap.get(eqTx.branchId)) || 'Head Office',
      amountZmw: amt,
      canDelete: false,
    });
  }

  for (const ln of allLoans) {
    const amt = round2(Number(ln.principalAmount));
    const rail = touchRail(ln.disbursementRail, 'INFLOW', amt);
    ledger.push({
      id: `ln-${ln.id}`,
      date: ln.disbursedDate,
      direction: 'INFLOW',
      sourceType: 'Loan Disbursement',
      category: ln.loanType.replace('_', ' '),
      rail,
      description: `Loan from ${ln.lenderName}`,
      reference: ln.loanReference,
      branchName: (ln.branchId && branchNameMap.get(ln.branchId)) || 'Head Office',
      amountZmw: amt,
      canDelete: false,
    });
  }

  const loanMap = new Map(allLoans.map((l) => [l.id, l]));
  for (const rp of scopedRepayments) {
    const ln = loanMap.get(rp.loanId);
    const amt = round2(Number(rp.totalPaid));
    const rail = touchRail(rp.paymentRail, 'OUTFLOW', amt);
    ledger.push({
      id: `lrp-${rp.id}`,
      date: rp.paidDate,
      direction: 'OUTFLOW',
      sourceType: 'Loan Repayment',
      category: 'Principal + Interest',
      rail,
      description: `${ln?.lenderName || 'Lender'} (Principal K${Number(rp.principalPaid).toFixed(2)} + Int K${Number(rp.interestPaid).toFixed(2)})`,
      reference: rp.referenceNumber,
      branchName: (ln?.branchId && branchNameMap.get(ln.branchId)) || 'Head Office',
      amountZmw: amt,
      canDelete: false,
    });
  }

  for (const fa of allFixedAssets) {
    const amt = round2(Number(fa.purchaseCost));
    const rail = touchRail(fa.paymentRail, 'OUTFLOW', amt);
    ledger.push({
      id: `fa-${fa.id}`,
      date: fa.acquiredDate,
      direction: 'OUTFLOW',
      sourceType: 'Asset Acquisition',
      category: fa.category,
      rail,
      description: `Acquired ${fa.assetName}`,
      reference: `AST-${fa.id.slice(0, 6).toUpperCase()}`,
      branchName: (fa.branchId && branchNameMap.get(fa.branchId)) || 'Head Office',
      amountZmw: amt,
      canDelete: false,
    });
  }

  for (const ex of allExpenses) {
    const amt = round2(Number(ex.amount));
    const rail = touchRail('Cash', 'OUTFLOW', amt);
    ledger.push({
      id: `exp-${ex.id}`,
      date: ex.expenseDate,
      direction: 'OUTFLOW',
      sourceType: 'Operating Expense',
      category: ex.category,
      rail,
      description: ex.description,
      reference: `EXP-${ex.id.slice(0, 6).toUpperCase()}`,
      branchName: branchNameMap.get(ex.branchId) || 'Branch',
      amountZmw: amt,
      canDelete: false,
    });
  }

  const poMap = new Map(allPurchases.map((p) => [p.id, p]));
  for (const sp of allSupplierPayments) {
    const po = poMap.get(sp.purchaseId);
    const amt = round2(Number(sp.amount));
    const rail = touchRail(sp.paymentRail, 'OUTFLOW', amt);
    ledger.push({
      id: `sp-${sp.id}`,
      date: sp.paidDate,
      direction: 'OUTFLOW',
      sourceType: 'Supplier Settlement',
      category: 'Inventory Procurement',
      rail,
      description: `Paid PO ${po?.referenceNumber || ''} (${(po?.supplierId && supplierNameMap.get(po.supplierId)) || 'Supplier'})`,
      reference: sp.referenceNumber,
      branchName: (sp.branchId && branchNameMap.get(sp.branchId)) || 'Central Warehouse',
      amountZmw: amt,
      canDelete: false,
    });
  }

  for (const cf of allCashEntries) {
    const amt = round2(Number(cf.amount));
    const dir = cf.flowDirection === 'INFLOW' ? 'INFLOW' : 'OUTFLOW';
    const rail = touchRail(cf.accountRail, dir, amt);
    ledger.push({
      id: cf.id,
      date: cf.entryDate,
      direction: dir,
      sourceType: 'Treasury Entry',
      category: cf.category,
      rail,
      description: cf.description,
      reference: cf.referenceNumber,
      branchName: (cf.branchId && branchNameMap.get(cf.branchId)) || 'Head Office',
      amountZmw: amt,
      canDelete: true,
    });
  }

  ledger.sort((a, b) => b.date.localeCompare(a.date));

  const railBalances = Array.from(railMap.entries())
    .map(([rail, vals]) => ({
      rail,
      inflowsZmw: vals.inflows,
      outflowsZmw: vals.outflows,
      netBalanceZmw: round2(vals.inflows - vals.outflows),
    }))
    .sort((a, b) => b.netBalanceZmw - a.netBalanceZmw);

  // 4. Balance Sheet & Capital Employed Reconciliation
  const totalCurrentAssetsZmw = round2(
    closingInventoryZmw + tradeReceivablesZmw + supplierPrepaymentsZmw + totalCashBalanceZmw
  );
  const totalAssetsZmw = round2(netFixedAssetsZmw + totalCurrentAssetsZmw);

  const totalCurrentLiabilitiesZmw = tradePayablesZmw;
  const totalNonCurrentLiabilitiesZmw = loansOutstandingZmw;
  const totalLiabilitiesZmw = round2(totalCurrentLiabilitiesZmw + totalNonCurrentLiabilitiesZmw);

  const totalShareholdersFundsZmw = round2(
    shareCapitalZmw +
      capitalInjectionsZmw +
      netProfitZmw +
      inventoryCapitalReserveZmw -
      drawingsAndDividendsZmw
  );
  const totalLiabilitiesAndEquityZmw = round2(totalLiabilitiesZmw + totalShareholdersFundsZmw);
  const balanceVarianceZmw = round2(totalAssetsZmw - totalLiabilitiesAndEquityZmw);

  const workingCapitalZmw = round2(totalCurrentAssetsZmw - totalCurrentLiabilitiesZmw);
  const capitalEmployedZmw = round2(totalAssetsZmw - totalCurrentLiabilitiesZmw);
  const totalFinancingZmw = round2(totalShareholdersFundsZmw + loansOutstandingZmw);

  const grossMarginPercent =
    netRevenueZmw > 0 ? round2((grossProfitZmw / netRevenueZmw) * 100) : 0;
  const netMarginPercent =
    netRevenueZmw > 0 ? round2((netProfitZmw / netRevenueZmw) * 100) : 0;
  const returnOnCapitalEmployedPercent =
    capitalEmployedZmw > 0 ? round2((netProfitZmw / capitalEmployedZmw) * 100) : 0;

  const customerReceivablesList = allOrders
    .filter((o) => o.orderStatus !== 'cancelled' && Number(o.totalAmount) - Number(o.amountPaid) > 0.005)
    .map((o) => {
      const cust = customerMap.get(o.customerId);
      const totalAmount = round2(Number(o.totalAmount));
      const amountPaid = round2(Number(o.amountPaid));
      return {
        orderId: o.id,
        orderNumber: o.orderNumber,
        customerName: cust?.fullName || 'Customer',
        customerPhone: cust?.phone || '',
        branchName: branchNameMap.get(o.branchId) || 'Branch',
        totalAmount,
        amountPaid,
        balanceDue: round2(totalAmount - amountPaid),
        createdAt: o.createdAt.toISOString(),
      };
    });

  return {
    branchScope,
    asOfDate: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10),
    periodLabel,
    currency: 'ZMW',
    financialManagement: {
      capitalEmployedZmw,
      shareholdersFundsZmw: totalShareholdersFundsZmw,
      shareCapitalZmw,
      capitalInjectionsZmw,
      retainedEarningsZmw: netProfitZmw,
      drawingsAndDividendsZmw,
      inventoryCapitalReserveZmw,
      totalLoansPrincipalZmw,
      loansOutstandingZmw,
      loanRepaymentsTotalZmw,
      loanInterestPaidZmw,
      grossSalesZmw,
      refundsTotalZmw: lessRefundsAndCancelledZmw,
      netSalesZmw: netRevenueZmw,
      cogsZmw,
      grossProfitZmw,
      grossMarginPercent,
      operatingExpensesZmw,
      depreciationZmw,
      netProfitZmw,
      netMarginPercent,
      returnOnCapitalEmployedPercent,
    },
    incomeStatement: {
      grossSalesZmw,
      lessRefundsZmw: lessRefundsAndCancelledZmw,
      netRevenueZmw,
      lessCogsZmw: cogsZmw,
      grossProfitZmw,
      otherTreasuryInflowsZmw,
      operatingExpensesByCategory: Array.from(expenseCategoryMap.entries())
        .map(([category, amountZmw]) => ({ category, amountZmw }))
        .sort((a, b) => b.amountZmw - a.amountZmw),
      totalOperatingExpensesZmw: operatingExpensesZmw,
      loanInterestExpenseZmw: loanInterestPaidZmw,
      depreciationExpenseZmw: depreciationZmw,
      otherTreasuryOutflowsZmw,
      netProfitZmw,
    },
    balanceSheet: {
      assets: {
        nonCurrentAssets: {
          grossFixedAssetsZmw,
          lessAccumulatedDepreciationZmw: depreciationZmw,
          netFixedAssetsZmw,
          items: allFixedAssets.map((fa) => {
            const cost = round2(Number(fa.purchaseCost));
            const dep = round2(Number(fa.accumulatedDepreciation));
            return {
              id: fa.id,
              assetName: fa.assetName,
              category: fa.category,
              branchName: (fa.branchId && branchNameMap.get(fa.branchId)) || 'Head Office',
              purchaseCost: cost,
              accumulatedDepreciation: dep,
              netBookValue: round2(cost - dep),
              acquiredDate: fa.acquiredDate,
            };
          }),
        },
        currentAssets: {
          closingInventoryZmw,
          tradeReceivablesZmw,
          supplierPrepaymentsZmw,
          cashAndBankBalancesZmw: totalCashBalanceZmw,
          totalCurrentAssetsZmw,
        },
        totalAssetsZmw,
      },
      liabilities: {
        currentLiabilities: {
          tradePayablesZmw,
          openOrderedCommitmentsZmw,
          totalCurrentLiabilitiesZmw,
        },
        nonCurrentLiabilities: {
          loansOutstandingZmw,
          totalNonCurrentLiabilitiesZmw,
        },
        totalLiabilitiesZmw,
      },
      shareholdersFunds: {
        shareCapitalZmw,
        capitalInjectionsZmw,
        retainedEarningsNetProfitZmw: netProfitZmw,
        inventoryCapitalReserveZmw,
        lessDrawingsDividendsZmw: drawingsAndDividendsZmw,
        totalShareholdersFundsZmw,
      },
      totalLiabilitiesAndEquityZmw,
      balanceVarianceZmw,
      isBalanced: Math.abs(balanceVarianceZmw) < 0.05,
    },
    statementOfFinancialPosition: {
      nonCurrentAssetsZmw: netFixedAssetsZmw,
      workingCapitalZmw,
      capitalEmployedZmw,
      financedBy: {
        shareholdersFundsZmw: totalShareholdersFundsZmw,
        longTermLoansZmw: loansOutstandingZmw,
        totalFinancingZmw,
      },
      isReconciled: Math.abs(capitalEmployedZmw - totalFinancingZmw) < 0.05,
    },
    cashFlow: {
      totalCashBalanceZmw,
      totalMoneyReceivedZmw,
      totalMoneySpentZmw,
      netCashFlowZmw: totalCashBalanceZmw,
      railBalances,
      ledger,
    },
    equityLedger: allEquity.map((e) => ({
      id: e.id,
      branchId: e.branchId,
      branchName: (e.branchId && branchNameMap.get(e.branchId)) || 'Head Office',
      entryType: e.entryType,
      shareholderName: e.shareholderName,
      amount: round2(Number(e.amount)),
      accountRail: e.accountRail,
      referenceNumber: e.referenceNumber,
      notes: e.notes,
      entryDate: e.entryDate,
      createdBy: e.createdBy,
    })),
    loansList: allLoans.map((l) => ({
      id: l.id,
      branchId: l.branchId,
      branchName: (l.branchId && branchNameMap.get(l.branchId)) || 'Head Office',
      lenderName: l.lenderName,
      loanReference: l.loanReference,
      loanType: l.loanType,
      principalAmount: round2(Number(l.principalAmount)),
      interestRateAnnual: round2(Number(l.interestRateAnnual)),
      outstandingBalance: round2(Number(l.outstandingBalance)),
      monthlyInstallment: round2(Number(l.monthlyInstallment)),
      disbursementRail: l.disbursementRail,
      disbursedDate: l.disbursedDate,
      maturityDate: l.maturityDate,
      status: l.status,
      notes: l.notes,
      repayments: allLoanRepayments
        .filter((r) => r.loanId === l.id)
        .map((r) => ({
          id: r.id,
          principalPaid: round2(Number(r.principalPaid)),
          interestPaid: round2(Number(r.interestPaid)),
          totalPaid: round2(Number(r.totalPaid)),
          paymentRail: r.paymentRail,
          referenceNumber: r.referenceNumber,
          paidDate: r.paidDate,
          recordedBy: r.recordedBy,
        })),
    })),
    expensesList: allExpenses.map((e) => ({
      id: e.id,
      branchName: branchNameMap.get(e.branchId) || 'Branch',
      category: e.category,
      description: e.description,
      amount: round2(Number(e.amount)),
      expenseDate: e.expenseDate,
    })),
    supplierPayablesList,
    customerReceivablesList,
  };
}
