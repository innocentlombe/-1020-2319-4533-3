import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const branches = pgTable('branches', {
  id: uuid('id').defaultRandom().primaryKey(),
  branchName: text('branch_name').notNull(),
  branchCode: text('branch_code').notNull().unique(),
  branchType: text('branch_type').default('STORE').notNull(), // 'WAREHOUSE' | 'STORE' | 'HQ'
  city: text('city').notNull(),
  address: text('address'),
  phone: text('phone'),
  isActive: boolean('is_active').default(true).notNull(),
  monthlySalesTarget: numeric('monthly_sales_target', { precision: 12, scale: 2 })
    .default('25000.00')
    .notNull(),
  monthlyProfitTarget: numeric('monthly_profit_target', { precision: 12, scale: 2 })
    .default('7500.00')
    .notNull(),
  customerTarget: integer('customer_target').default(80).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const roles = pgTable('roles', {
  id: uuid('id').defaultRandom().primaryKey(),
  roleName: text('role_name').notNull().unique(),
  permissions: jsonb('permissions').$type<Record<string, boolean>>().default({}).notNull(),
});

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  uid: text('uid').notNull().unique(),
  branchId: uuid('branch_id').references(() => branches.id),
  roleId: uuid('role_id').references(() => roles.id),
  fullName: text('full_name').notNull(),
  email: text('email').notNull().unique(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const categories = pgTable('categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  categoryName: text('category_name').notNull().unique(),
  description: text('description'),
});

export const products = pgTable('products', {
  id: uuid('id').defaultRandom().primaryKey(),
  categoryId: uuid('category_id').references(() => categories.id),
  department: text('department').default('Unisex').notNull(), // 'Men' | 'Women' | 'Unisex'
  productName: text('product_name').notNull(),
  sku: text('sku'),
  brand: text('brand'),
  description: text('description'),
  barcode: text('barcode').unique(),
  qrCode: text('qr_code'),
  taxRate: numeric('tax_rate', { precision: 5, scale: 2 }).default('16.00').notNull(),
  unit: text('unit').default('EACH').notNull(),
  purchasePrice: numeric('purchase_price', { precision: 12, scale: 2 }).notNull(),
  sellingPrice: numeric('selling_price', { precision: 12, scale: 2 }).notNull(),
  imageUrl: text('image_url'),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const productBarcodes = pgTable('product_barcodes', {
  id: uuid('id').defaultRandom().primaryKey(),
  productId: uuid('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  barcode: text('barcode').notNull().unique(),
  label: text('label').default('Primary EAN-13').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const productVariants = pgTable('product_variants', {
  id: uuid('id').defaultRandom().primaryKey(),
  productId: uuid('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  size: text('size').notNull(),
  colour: text('colour').notNull(),
  sku: text('sku').notNull().unique(),
});

export const inventory = pgTable(
  'inventory',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    branchId: uuid('branch_id')
      .references(() => branches.id)
      .notNull(),
    variantId: uuid('variant_id')
      .references(() => productVariants.id, { onDelete: 'cascade' })
      .notNull(),
    quantity: integer('quantity').default(0).notNull(),
    reorderLevel: integer('reorder_level').default(5).notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('inventory_branch_variant_idx').on(table.branchId, table.variantId)]
);

export const suppliers = pgTable('suppliers', {
  id: uuid('id').defaultRandom().primaryKey(),
  supplierName: text('supplier_name').notNull(),
  contactPerson: text('contact_person'),
  category: text('category').default('Fast-Moving Consumer Goods').notNull(),
  phone: text('phone'),
  email: text('email'),
  address: text('address'),
  leadTimeDays: integer('lead_time_days').default(7).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const purchases = pgTable('purchases', {
  id: uuid('id').defaultRandom().primaryKey(),
  supplierId: uuid('supplier_id').references(() => suppliers.id),
  branchId: uuid('branch_id')
    .references(() => branches.id)
    .notNull(),
  referenceNumber: text('reference_number').notNull().unique(),
  totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
  status: text('status').default('ordered').notNull(), // 'ordered' | 'received'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const purchaseItems = pgTable('purchase_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  purchaseId: uuid('purchase_id')
    .references(() => purchases.id, { onDelete: 'cascade' })
    .notNull(),
  variantId: uuid('variant_id')
    .references(() => productVariants.id)
    .notNull(),
  quantity: integer('quantity').notNull(),
  unitCost: numeric('unit_cost', { precision: 12, scale: 2 }).notNull(),
  lineTotal: numeric('line_total', { precision: 12, scale: 2 }).notNull(),
});

export const goodsReceipts = pgTable('goods_receipts', {
  id: uuid('id').defaultRandom().primaryKey(),
  purchaseId: uuid('purchase_id')
    .references(() => purchases.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: uuid('branch_id')
    .references(() => branches.id)
    .notNull(),
  receiptNumber: text('receipt_number').notNull().unique(),
  receivedBy: text('received_by').notNull(),
  notes: text('notes'),
  status: text('status').default('RECEIVED').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customers = pgTable('customers', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  email: text('email'),
  address: text('address'),
  city: text('city').default('Lusaka'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: uuid('id').defaultRandom().primaryKey(),
  customerId: uuid('customer_id')
    .references(() => customers.id)
    .notNull(),
  branchId: uuid('branch_id')
    .references(() => branches.id)
    .notNull(),
  orderNumber: text('order_number').notNull().unique(),
  channel: text('channel').default('pos').notNull(), // 'pos' | 'online' | 'mobile_offline'
  orderStatus: text('order_status').default('pending').notNull(),
  discountAmount: numeric('discount_amount', { precision: 12, scale: 2 }).default('0.00').notNull(),
  totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
  amountPaid: numeric('amount_paid', { precision: 12, scale: 2 }).default('0.00').notNull(),
  clientSyncId: text('client_sync_id').unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  variantId: uuid('variant_id')
    .references(() => productVariants.id)
    .notNull(),
  quantity: integer('quantity').notNull(),
  unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
  subtotal: numeric('subtotal', { precision: 12, scale: 2 }).notNull(),
});

export const payments = pgTable('payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  paymentMethod: text('payment_method').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  referenceNumber: text('reference_number'),
  idempotencyKey: text('idempotency_key'),
  gatewayEventType: text('gateway_event_type'),
  failureReason: text('failure_reason'),
  paymentStatus: text('payment_status').default('paid').notNull(),
  providerConfirmed: boolean('provider_confirmed').default(true).notNull(),
  providerStatus: text('provider_status').default('CONFIRMED').notNull(), // 'CONFIRMED' | 'PENDING_CONFIRMATION' | 'FAILED' | 'REFUNDED'
  confirmedAt: timestamp('confirmed_at'),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
});

export const refunds = pgTable('refunds', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  paymentId: uuid('payment_id').references(() => payments.id, { onDelete: 'set null' }),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  reason: text('reason').notNull(),
  refundMethod: text('refund_method').notNull(),
  referenceNumber: text('reference_number').notNull(),
  status: text('status').default('COMPLETED').notNull(),
  processedBy: text('processed_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const expenses = pgTable('expenses', {
  id: uuid('id').defaultRandom().primaryKey(),
  branchId: uuid('branch_id')
    .references(() => branches.id)
    .notNull(),
  category: text('category').default('Operations').notNull(),
  description: text('description').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  expenseDate: text('expense_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const stockMovements = pgTable('stock_movements', {
  id: uuid('id').defaultRandom().primaryKey(),
  branchId: uuid('branch_id')
    .references(() => branches.id)
    .notNull(),
  variantId: uuid('variant_id')
    .references(() => productVariants.id)
    .notNull(),
  userId: uuid('user_id').references(() => users.id),
  actorEmail: text('actor_email'),
  movementType: text('movement_type').notNull(),
  quantity: integer('quantity').notNull(),
  reason: text('reason'),
  referenceNumber: text('reference_number'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const deliveries = pgTable('deliveries', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  deliveryAddress: text('delivery_address').notNull(),
  deliveryCity: text('delivery_city').default('Lusaka').notNull(),
  deliveryStatus: text('delivery_status').default('pending').notNull(),
  trackingNumber: text('tracking_number').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const reports = pgTable('reports', {
  id: uuid('id').defaultRandom().primaryKey(),
  branchId: uuid('branch_id').references(() => branches.id),
  reportType: text('report_type').notNull(),
  title: text('title').notNull(),
  generatedBy: text('generated_by').notNull(),
  summaryJson: jsonb('summary_json').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id),
  userEmail: text('user_email'),
  action: text('action').notNull(),
  entityType: text('entity_type'),
  entityId: text('entity_id'),
  details: text('details'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const securitySettings = pgTable('security_settings', {
  id: integer('id').primaryKey(),
  openingTime: text('opening_time').default('08:00').notNull(),
  closingTime: text('closing_time').default('21:00').notNull(),
  isScheduledLockEnabled: boolean('is_scheduled_lock_enabled').default(true).notNull(),
  adminOvernightAccess: boolean('admin_overnight_access').default(true).notNull(),
  customerStoreOpen24h: boolean('customer_store_open_24h').default(true).notNull(),
  timezone: text('timezone').default('Africa/Lusaka').notNull(),
  updatedBy: text('updated_by'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const adminCredentials = pgTable('admin_credentials', {
  id: integer('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  claimedAt: timestamp('claimed_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const staffAttendance = pgTable(
  'staff_attendance',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    branchId: uuid('branch_id').references(() => branches.id),
    attendanceDate: text('attendance_date').notNull(),
    clockInAt: timestamp('clock_in_at').defaultNow().notNull(),
    clockOutAt: timestamp('clock_out_at'),
    status: text('status').default('on_duty').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('staff_attendance_user_date_idx').on(table.userId, table.attendanceDate),
  ]
);

export const cashSessions = pgTable('cash_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  branchId: uuid('branch_id')
    .references(() => branches.id)
    .notNull(),
  cashierId: uuid('cashier_id').references(() => users.id),
  cashierName: text('cashier_name').notNull(),
  openingFloat: numeric('opening_float', { precision: 12, scale: 2 }).default('500.00').notNull(),
  expectedCash: numeric('expected_cash', { precision: 12, scale: 2 }).default('500.00').notNull(),
  countedCash: numeric('counted_cash', { precision: 12, scale: 2 }),
  variance: numeric('variance', { precision: 12, scale: 2 }),
  status: text('status').default('OPEN').notNull(), // 'OPEN' | 'CLOSED'
  notes: text('notes'),
  openedAt: timestamp('opened_at').defaultNow().notNull(),
  closedAt: timestamp('closed_at'),
});

export const syncLogs = pgTable('sync_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  branchId: uuid('branch_id').references(() => branches.id),
  clientSyncId: text('client_sync_id').notNull(),
  deviceLabel: text('device_label').default('POS Terminal').notNull(),
  recordsCount: integer('records_count').default(1).notNull(),
  status: text('status').default('SYNCED').notNull(), // 'SYNCED' | 'DUPLICATE_PREVENTED' | 'FAILED'
  notes: text('notes'),
  syncedAt: timestamp('synced_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  branchId: uuid('branch_id').references(() => branches.id),
  orderId: uuid('order_id').references(() => orders.id, { onDelete: 'cascade' }),
  paymentId: uuid('payment_id').references(() => payments.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  eventType: text('event_type').notNull(),
  severity: text('severity').default('info').notNull(), // 'success' | 'pending' | 'info' | 'warning' | 'danger'
  badgeLabel: text('badge_label').default('New').notNull(), // 'Success' | 'Pending' | 'New' | 'Alert' | 'Failed' | 'Refund'
  recipientType: text('recipient_type').notNull(), // 'customer' | 'admin' | 'sales_staff' | 'inventory_manager'
  recipientLabel: text('recipient_label').notNull(),
  recipientContact: text('recipient_contact'),
  channel: text('channel').default('website').notNull(), // 'website' | 'whatsapp' | 'sms' | 'email' | 'android_push'
  title: text('title').notNull(),
  message: text('message').notNull(),
  deliveryStatus: text('delivery_status').default('DELIVERED_IN_APP').notNull(),
  isRead: boolean('is_read').default(false).notNull(),
  metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notificationRules = pgTable('notification_rules', {
  id: uuid('id').defaultRandom().primaryKey(),
  ruleKey: text('rule_key').notNull().unique(),
  eventLabel: text('event_label').notNull(),
  recipientSummary: text('recipient_summary').notNull(),
  channelsJson: jsonb('channels_json').$type<string[]>().default(['website']).notNull(),
  isEnabled: boolean('is_enabled').default(true).notNull(),
  description: text('description').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const notificationChannels = pgTable('notification_channels', {
  id: uuid('id').defaultRandom().primaryKey(),
  channelKey: text('channel_key').notNull().unique(), // 'whatsapp' | 'sms' | 'email' | 'android_push' | 'website'
  channelName: text('channel_name').notNull(),
  purpose: text('purpose').notNull(),
  isEnabled: boolean('is_enabled').default(true).notNull(),
  providerStatus: text('provider_status').default('PROVIDER_REQUIRED').notNull(), // 'ACTIVE_INTERNAL' | 'PROVIDER_REQUIRED' | 'CONFIGURED'
  providerName: text('provider_name'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const dailyClosingReports = pgTable('daily_closing_reports', {
  id: uuid('id').defaultRandom().primaryKey(),
  reportDate: text('report_date').notNull().unique(), // YYYY-MM-DD (CAT)
  branchId: uuid('branch_id').references(() => branches.id),
  generatedBy: text('generated_by').notNull(),
  triggerType: text('trigger_type').default('MANUAL').notNull(), // 'AUTO_CLOSING_2100' | 'MANUAL'
  totalSalesZmw: numeric('total_sales_zmw', { precision: 12, scale: 2 }).default('0.00').notNull(),
  confirmedPaymentsZmw: numeric('confirmed_payments_zmw', { precision: 12, scale: 2 })
    .default('0.00')
    .notNull(),
  pendingPaymentsZmw: numeric('pending_payments_zmw', { precision: 12, scale: 2 })
    .default('0.00')
    .notNull(),
  failedPaymentsZmw: numeric('failed_payments_zmw', { precision: 12, scale: 2 })
    .default('0.00')
    .notNull(),
  outstandingBalancesZmw: numeric('outstanding_balances_zmw', { precision: 12, scale: 2 })
    .default('0.00')
    .notNull(),
  ordersReceivedCount: integer('orders_received_count').default(0).notNull(),
  ordersDeliveredCount: integer('orders_delivered_count').default(0).notNull(),
  lowStockAlertsCount: integer('low_stock_alerts_count').default(0).notNull(),
  dailyProfitZmw: numeric('daily_profit_zmw', { precision: 12, scale: 2 }).default('0.00').notNull(),
  summaryJson: jsonb('summary_json').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const equityTransactions = pgTable('equity_transactions', {
  id: uuid('id').defaultRandom().primaryKey(),
  branchId: uuid('branch_id').references(() => branches.id),
  entryType: text('entry_type').notNull(), // 'SHARE_CAPITAL' | 'CAPITAL_INJECTION' | 'DRAWINGS' | 'DIVIDEND' | 'RETAINED_ADJUSTMENT'
  shareholderName: text('shareholder_name').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  accountRail: text('account_rail').default('Bank Transfer').notNull(),
  referenceNumber: text('reference_number').notNull(),
  notes: text('notes'),
  entryDate: text('entry_date').notNull(),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const loans = pgTable('loans', {
  id: uuid('id').defaultRandom().primaryKey(),
  branchId: uuid('branch_id').references(() => branches.id),
  lenderName: text('lender_name').notNull(),
  loanReference: text('loan_reference').notNull().unique(),
  loanType: text('loan_type').default('TERM_LOAN').notNull(), // 'TERM_LOAN' | 'ASSET_FINANCE' | 'WORKING_CAPITAL'
  principalAmount: numeric('principal_amount', { precision: 12, scale: 2 }).notNull(),
  interestRateAnnual: numeric('interest_rate_annual', { precision: 6, scale: 2 }).default('18.00').notNull(),
  outstandingBalance: numeric('outstanding_balance', { precision: 12, scale: 2 }).notNull(),
  monthlyInstallment: numeric('monthly_installment', { precision: 12, scale: 2 }).default('0.00').notNull(),
  disbursementRail: text('disbursement_rail').default('Bank Transfer').notNull(),
  disbursedDate: text('disbursed_date').notNull(),
  maturityDate: text('maturity_date').notNull(),
  status: text('status').default('ACTIVE').notNull(), // 'ACTIVE' | 'SETTLED'
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const loanRepayments = pgTable('loan_repayments', {
  id: uuid('id').defaultRandom().primaryKey(),
  loanId: uuid('loan_id')
    .references(() => loans.id, { onDelete: 'cascade' })
    .notNull(),
  principalPaid: numeric('principal_paid', { precision: 12, scale: 2 }).notNull(),
  interestPaid: numeric('interest_paid', { precision: 12, scale: 2 }).default('0.00').notNull(),
  totalPaid: numeric('total_paid', { precision: 12, scale: 2 }).notNull(),
  paymentRail: text('payment_rail').default('Bank Transfer').notNull(),
  referenceNumber: text('reference_number').notNull(),
  paidDate: text('paid_date').notNull(),
  recordedBy: text('recorded_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const fixedAssets = pgTable('fixed_assets', {
  id: uuid('id').defaultRandom().primaryKey(),
  branchId: uuid('branch_id').references(() => branches.id),
  assetName: text('asset_name').notNull(),
  category: text('category').default('Store Fixtures').notNull(),
  purchaseCost: numeric('purchase_cost', { precision: 12, scale: 2 }).notNull(),
  accumulatedDepreciation: numeric('accumulated_depreciation', { precision: 12, scale: 2 })
    .default('0.00')
    .notNull(),
  paymentRail: text('payment_rail').default('Bank Transfer').notNull(),
  acquiredDate: text('acquired_date').notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const cashFlowEntries = pgTable('cash_flow_entries', {
  id: uuid('id').defaultRandom().primaryKey(),
  branchId: uuid('branch_id').references(() => branches.id),
  flowDirection: text('flow_direction').notNull(), // 'INFLOW' | 'OUTFLOW'
  category: text('category').notNull(),
  accountRail: text('account_rail').default('Cash').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  description: text('description').notNull(),
  referenceNumber: text('reference_number').notNull(),
  entryDate: text('entry_date').notNull(),
  recordedBy: text('recorded_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supplierPayments = pgTable('supplier_payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  purchaseId: uuid('purchase_id')
    .references(() => purchases.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: uuid('branch_id').references(() => branches.id),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  paymentRail: text('payment_rail').default('Bank Transfer').notNull(),
  referenceNumber: text('reference_number').notNull(),
  paidDate: text('paid_date').notNull(),
  recordedBy: text('recorded_by').notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const branchesRelations = relations(branches, ({ many }) => ({
  users: many(users),
  inventory: many(inventory),
  orders: many(orders),
  expenses: many(expenses),
  stockMovements: many(stockMovements),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
  variants: many(productVariants),
}));

export const productVariantsRelations = relations(productVariants, ({ one, many }) => ({
  product: one(products, {
    fields: [productVariants.productId],
    references: [products.id],
  }),
  inventory: many(inventory),
  orderItems: many(orderItems),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, {
    fields: [orders.customerId],
    references: [customers.id],
  }),
  branch: one(branches, {
    fields: [orders.branchId],
    references: [branches.id],
  }),
  items: many(orderItems),
  payments: many(payments),
  delivery: one(deliveries, {
    fields: [orders.id],
    references: [deliveries.orderId],
  }),
}));
