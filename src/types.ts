export interface Branch {
  id: string;
  branchName: string;
  branchCode: string;
  branchType?: string;
  city: string;
  address: string | null;
  phone: string | null;
  isActive?: boolean;
  monthlySalesTarget?: string;
  monthlyProfitTarget?: string;
  customerTarget?: number;
}

export interface Category {
  id: string;
  categoryName: string;
  description: string | null;
}

export interface StorefrontVariant {
  id: string;
  size: string;
  colour: string;
  sku: string;
  stockByBranch: Record<string, number>;
  totalStock: number;
}

export interface StorefrontProduct {
  id: string;
  categoryId: string | null;
  department?: 'Men' | 'Women' | 'Unisex' | string;
  productName: string;
  sku?: string | null;
  brand?: string | null;
  taxRate?: number;
  unit?: string;
  description: string | null;
  sellingPrice: number;
  imageUrl: string | null;
  barcode: string | null;
  variants: StorefrontVariant[];
}

export interface DbUser {
  id: string;
  uid: string;
  email: string;
  fullName: string;
  branchId: string | null;
  roleName: 'admin' | 'manager' | 'cashier' | 'staff' | 'customer';
  permissions: Record<string, boolean>;
  isActive: boolean;
}

export interface CartItem {
  variantId: string;
  productId: string;
  productName: string;
  size: string;
  colour: string;
  sku: string;
  unitPrice: number;
  quantity: number;
  imageUrl: string | null;
}

export interface BusinessSnapshot {
  branchScope: string;
  periodLabel?: string;
  totals: {
    revenueZmw: number;
    cogsZmw: number;
    expensesZmw: number;
    netProfitZmw: number;
    ordersCount: number;
    customersCount: number;
    totalStockUnits: number;
    stockValuationZmw: number;
    lowStockItemsCount?: number;
    productRecordsCount?: number;
  };
  branches: Array<{
    branchName: string;
    branchCode: string;
    branchType?: string;
    city: string;
    revenueZmw: number;
    targetZmw: number;
    ordersCount: number;
    stockUnits: number;
  }>;
  topProducts: Array<{
    productName: string;
    unitsSold: number;
    revenueZmw: number;
    marginPercent: number;
  }>;
  lowStockAlerts: Array<{
    branchName: string;
    productName: string;
    size: string;
    colour: string;
    quantity: number;
    reorderLevel: number;
  }>;
  recentPaymentsByMethod: Array<{
    method: string;
    totalZmw: number;
    count: number;
  }>;
}

export interface OfflineTransaction {
  clientSyncId: string;
  branchId: string;
  branchName: string;
  customerFullName: string;
  customerPhone: string;
  paymentMethod: string;
  paymentStatus: 'paid' | 'deposit';
  providerConfirmed?: boolean;
  totalAmount: number;
  createdAt: string;
  items: Array<{
    variantId: string;
    productName: string;
    sku: string;
    quantity: number;
    unitPrice: number;
  }>;
}

export interface ZambiaSecurityStatus {
  openingTime: string;
  closingTime: string;
  isScheduledLockEnabled: boolean;
  adminOvernightAccess: boolean;
  customerStoreOpen24h: boolean;
  timezone: string;
  zambiaTimeStr: string;
  zambiaShortTimeStr: string;
  zambiaDateStr: string;
  isWithinBusinessHours: boolean;
  isStaffLockedNow: boolean;
  isCustomerStoreOpenNow: boolean;
  updatedBy: string | null;
}

export interface CeoBriefing {
  headlineSummary: string;
  performanceSummary: string;
  keyWins: string[];
  riskAlerts: string[];
  branchDirectives: Array<{
    branchName: string;
    priority: string;
    directive: string;
  }>;
  immediateActions: string[];
}

export interface CustomerPurchaseRecord {
  orderId: string;
  orderNumber: string;
  branchName: string;
  channel: string;
  orderStatus: string;
  totalAmount: number;
  amountPaid: number;
  createdAt: string;
  items: Array<{
    productName: string;
    size: string;
    colour: string;
    sku: string;
    quantity: number;
    subtotal: number;
  }>;
}

export interface CustomerIntelligenceItem {
  customerKey: string;
  fullName: string;
  phone: string;
  email: string | null;
  city: string | null;
  tier: 'Platinum' | 'Gold' | 'Silver' | 'Standard';
  ordersCount: number;
  lifetimeSpendZmw: number;
  totalPaidZmw: number;
  balanceDueZmw: number;
  avgOrderValueZmw: number;
  preferredBranch: string;
  lastOrderAt: string | null;
  orders: CustomerPurchaseRecord[];
}

export interface SupplierRecord {
  id: string;
  supplierName: string;
  contactPerson: string | null;
  category: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  leadTimeDays: number;
  isActive: boolean;
  totalPurchaseOrders: number;
  totalSpendZmw: number;
}

export interface PurchaseItemRecord {
  id: string;
  purchaseId: string;
  variantId: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
  productName: string;
  sku: string;
}

export interface GoodsReceiptRecord {
  id: string;
  purchaseId: string;
  branchId: string;
  branchName: string;
  receiptNumber: string;
  receivedBy: string;
  notes: string | null;
  status: string;
  createdAt: string;
  poReference: string;
}

export interface SupplierPurchaseRecord {
  id: string;
  branchId: string;
  branchName: string;
  supplierId: string | null;
  supplierName: string | null;
  referenceNumber: string;
  totalAmount: number;
  status: string;
  createdAt: string;
  items?: PurchaseItemRecord[];
}

export interface BranchControlRecord {
  id: string;
  branchName: string;
  branchCode: string;
  branchType?: string;
  city: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  monthlySalesTarget: number;
  monthlyProfitTarget: number;
  customerTarget: number;
  actualRevenueZmw: number;
  actualOrdersCount: number;
  stockUnits: number;
  staffCount: number;
}

export interface StaffAttendanceRecord {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  roleName: string;
  branchId: string | null;
  branchName: string | null;
  attendanceDate: string;
  clockInAt: string;
  clockOutAt: string | null;
  status: string;
  notes: string | null;
}

export interface CashSessionRecord {
  id: string;
  branchId: string;
  branchName: string;
  cashierId: string | null;
  cashierName: string;
  openingFloat: number;
  expectedCash: number;
  countedCash: number | null;
  variance: number | null;
  status: 'OPEN' | 'CLOSED' | string;
  notes: string | null;
  openedAt: string;
  closedAt: string | null;
}

export interface SyncLogRecord {
  id: string;
  branchId: string | null;
  branchName: string | null;
  clientSyncId: string;
  deviceLabel: string;
  recordsCount: number;
  status: 'SYNCED' | 'DUPLICATE_PREVENTED' | 'FAILED' | string;
  notes: string | null;
  syncedAt: string;
}

export interface BiAnalyticsResponse {
  snapshot: BusinessSnapshot;
  categoryBreakdown: Array<{
    categoryName: string;
    unitsSold: number;
    revenueZmw: number;
    marginPercent: number;
  }>;
  channelBreakdown: Array<{
    channel: string;
    ordersCount: number;
    revenueZmw: number;
  }>;
  dailySeries: Array<{
    date: string;
    revenueZmw: number;
    ordersCount: number;
  }>;
}

export interface BiForecast {
  horizonLabel: string;
  projectedRevenueZmw: number;
  projectedProfitZmw: number;
  growthRatePercent: number;
  demandTrends: Array<{
    segment: string;
    direction: 'Rising' | 'Steady' | 'Softening';
    projectedUnits: number;
    recommendation: string;
  }>;
  branchForecasts: Array<{
    branchName: string;
    projectedRevenueZmw: number;
    stockRisk: 'Low' | 'Moderate' | 'High';
    action: string;
  }>;
  strategicSummary: string;
}

export interface PosReceiptData {
  orderNumber: string;
  branchName: string;
  branchCity: string;
  branchAddress: string | null;
  customerName: string;
  customerPhone: string;
  paymentMethod: string;
  paymentStatus: string;
  providerStatus?: string;
  discountAmount?: number;
  totalAmount: number;
  amountPaid: number;
  createdAt: string;
  items: Array<{
    productName: string;
    sku: string;
    quantity: number;
    unitPrice: number;
  }>;
}

export interface InventorySummaryMetrics {
  totalProducts: number;
  lowStockCount: number;
  stockReceivedUnits: number;
  totalRemainingUnits: number;
  stockValueZmw: number | null;
  retailValueZmw: number;
  canViewPurchasePrice: boolean;
}

export interface InventoryAuditEntry {
  id: string;
  userEmail: string | null;
  action: string;
  entityType: string | null;
  details: string | null;
  createdAt: string;
}

export interface ProductBarcodeRecord {
  id: string;
  barcode: string;
  label: string;
}

export interface AdminProductRow {
  id: string;
  productName: string;
  sku?: string | null;
  brand?: string | null;
  taxRate?: number;
  unit?: string;
  categoryId: string | null;
  categoryName: string;
  description: string | null;
  barcode: string | null;
  qrCode: string | null;
  purchasePrice: number | null;
  sellingPrice: number;
  barcodes?: ProductBarcodeRecord[];
  variants: Array<{
    id: string;
    size: string;
    colour: string;
    sku: string;
    totalStock: number;
    stockLevels: Array<{
      branchId: string;
      branchName: string;
      branchCode: string;
      quantity: number;
      reorderLevel: number;
    }>;
  }>;
}

export interface InventoryRow {
  id: string;
  branchId: string;
  branchName: string;
  branchCode: string;
  variantId: string;
  quantity: number;
  reorderLevel: number;
  updatedAt?: string;
  sku: string;
  size: string;
  colour: string;
  productId: string;
  productName: string;
  barcode: string | null;
  purchasePrice: number | null;
  sellingPrice: number;
}

export interface StockMovementRow {
  id: string;
  branchName: string;
  productName: string;
  sku: string;
  movementType: string;
  quantity: number;
  reason?: string | null;
  actorEmail?: string | null;
  referenceNumber: string | null;
  notes: string | null;
  createdAt: string;
}

export interface InventoryReportPayload {
  reportType: 'full_inventory_valuation' | 'staff_stock_quantities';
  title: string;
  generatedAt: string;
  generatedBy: string;
  roleName: string;
  branchScope: string;
  canViewPurchasePrice: boolean;
  metrics: {
    totalProducts: number;
    totalUnits: number;
    lowStockCount: number;
    stockReceivedUnits: number;
    stockCostValueZmw: number | null;
    retailValueZmw: number;
  };
  rows: Array<{
    branchName: string;
    productName: string;
    sku: string;
    size: string;
    colour: string;
    barcode: string | null;
    quantity: number;
    reorderLevel: number;
    status: 'Low Stock' | 'Healthy';
    purchasePrice: number | null;
    sellingPrice: number;
    costValuationZmw: number | null;
    retailValuationZmw: number;
  }>;
}

export interface NotificationRecord {
  id: string;
  branchId: string | null;
  branchName?: string | null;
  orderId: string | null;
  orderNumber?: string | null;
  paymentId: string | null;
  customerId: string | null;
  eventType: string;
  severity: 'success' | 'pending' | 'info' | 'warning' | 'danger' | string;
  badgeLabel: string;
  recipientType: string;
  recipientLabel: string;
  recipientContact: string | null;
  channel: string;
  title: string;
  message: string;
  deliveryStatus: string;
  isRead: boolean;
  metadataJson: Record<string, unknown>;
  createdAt: string;
}

export interface NotificationRuleRecord {
  id: string;
  ruleKey: string;
  eventLabel: string;
  recipientSummary: string;
  channelsJson: string[];
  isEnabled: boolean;
  description: string;
  updatedAt: string;
}

export interface NotificationChannelRecord {
  id: string;
  channelKey: string;
  channelName: string;
  purpose: string;
  isEnabled: boolean;
  providerStatus: 'ACTIVE_INTERNAL' | 'CONFIGURED' | 'PROVIDER_REQUIRED' | string;
  providerName: string | null;
  updatedAt: string;
}

export interface DailyClosingReportRecord {
  id: string;
  reportDate: string;
  branchId: string | null;
  generatedBy: string;
  triggerType: string;
  totalSalesZmw: number;
  confirmedPaymentsZmw: number;
  pendingPaymentsZmw: number;
  failedPaymentsZmw: number;
  outstandingBalancesZmw: number;
  ordersReceivedCount: number;
  ordersDeliveredCount: number;
  lowStockAlertsCount: number;
  dailyProfitZmw: number;
  summaryJson: Record<string, unknown>;
  createdAt: string;
}

export interface LiveDailyClosingSnapshot {
  reportDate: string;
  closingTimeCat: string;
  zambiaTimeStr: string;
  isAfterClosingTime: boolean;
  totalSalesZmw: number;
  confirmedPaymentsZmw: number;
  pendingPaymentsZmw: number;
  failedPaymentsZmw: number;
  outstandingBalancesZmw: number;
  ordersReceivedCount: number;
  ordersDeliveredCount: number;
  lowStockAlertsCount: number;
  dailyProfitZmw: number;
  summaryJson: {
    cogsZmw?: number;
    expensesZmw?: number;
    lowStockPreview?: Array<{
      branchName: string;
      productName: string;
      quantity: number;
      reorderLevel: number;
    }>;
  };
}

export interface NotificationOrderCandidate {
  orderId: string;
  orderNumber: string;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  orderStatus: string;
  createdAt: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  branchName: string;
  paymentId: string | null;
  paymentMethod: string;
  paymentReference: string | null;
  providerStatus: string;
  paymentStatus: string;
}

export interface NotificationsDashboardPayload {
  summary: {
    confirmedPaymentsZmw: number;
    confirmedCount: number;
    pendingPaymentsZmw: number;
    pendingCount: number;
    failedPaymentsZmw: number;
    failedCount: number;
    refundedZmw: number;
    unreadCount: number;
  };
  notifications: NotificationRecord[];
  rules: NotificationRuleRecord[];
  channels: NotificationChannelRecord[];
  orderCandidates: NotificationOrderCandidate[];
  liveDailyClosing: LiveDailyClosingSnapshot;
  closingReports: DailyClosingReportRecord[];
}

export interface EnterpriseOverviewSummary {
  capitalEmployedZmw: number;
  shareholdersFundsZmw: number;
  loansOutstandingZmw: number;
  netProfitZmw: number;
  cashBalanceZmw: number;
  totalMoneyReceivedZmw: number;
  totalMoneySpentZmw: number;
  customerDebtsZmw: number;
  supplierPayablesZmw: number;
  dailySalesTodayZmw: number;
  dailyCollectedTodayZmw: number;
  dailyOrdersTodayCount: number;
}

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

export interface InvoiceData {
  invoiceNumber: string;
  orderNumber: string;
  branchName: string;
  branchCity: string;
  branchAddress: string | null;
  customerName: string;
  customerPhone: string;
  customerCity?: string | null;
  paymentMethod: string;
  paymentStatus: string;
  discountAmount: number;
  totalAmount: number;
  amountPaid: number;
  createdAt: string;
  items: Array<{
    productName: string;
    size?: string;
    colour?: string;
    sku: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }>;
}

export function formatZmw(amount: number): string {
  return `K${amount.toLocaleString('en-ZM', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}
