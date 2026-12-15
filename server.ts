import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { and, desc, eq, gte, inArray, or, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  adminCredentials,
  auditLogs,
  branches,
  cashFlowEntries,
  cashSessions,
  categories,
  customers,
  dailyClosingReports,
  deliveries,
  equityTransactions,
  expenses,
  fixedAssets,
  goodsReceipts,
  inventory,
  loanRepayments,
  loans,
  notificationChannels,
  notificationRules,
  notifications,
  orderItems,
  orders,
  payments,
  productBarcodes,
  products,
  productVariants,
  purchaseItems,
  purchases,
  refunds,
  reports,
  roles,
  securitySettings,
  staffAttendance,
  stockMovements,
  supplierPayments,
  suppliers,
  syncLogs,
  users,
} from './src/db/schema.ts';
import { buildEnterpriseFinancePayload } from './src/lib/accounting.ts';
import { ensureSeeded } from './src/db/seed.ts';
import {
  ensureAdminDbUser,
  hashPassword,
  isAuthorizedAdminEmail,
  issueAdminSessionToken,
  logBlockedAttempt,
  optionalAuth,
  requireAuth,
  requireRoles,
  verifyEnvSecret,
  verifyPasswordHash,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  askBusinessAssistant,
  generateBiForecast,
  generateCeoBriefing,
  type BiTrendContext,
  type BusinessSnapshot,
} from './src/lib/gemini.ts';
import {
  evaluateZambiaSecurityStatus,
  getSecuritySettings,
  isValidTime24h,
} from './src/lib/security.ts';
import {
  buildLiveDailyClosingSnapshot,
  checkLowStockAndNotify,
  dispatchAutoNotification,
  formatWhatsAppCustomerMessage,
  generateOrGetDailyClosingReport,
  listOrderNotificationCandidates,
  maybeAutoGenerateClosingReport,
} from './src/lib/notifications.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Lazy seed guard on API requests (never runs at server startup)
app.use('/api', async (req, res, next) => {
  if (req.path === '/health') {
    next();
    return;
  }
  try {
    await ensureSeeded();
    next();
  } catch (error) {
    console.error('Database seed/init failed:', error);
    res.status(500).json({ error: 'Database initialization failed. Please try again.' });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'rems-enterprise' });
});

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
  return { start: null, label: 'All Time' };
}

function isElectronicPaymentMethod(method: string): boolean {
  const m = method.trim().toLowerCase();
  return m !== 'cash' && m !== 'cash on delivery' && m !== 'cod';
}

// Helper: build live business snapshot from PostgreSQL
async function buildBusinessSnapshot(
  branchId?: string,
  period?: string
): Promise<BusinessSnapshot> {
  const allBranches = await db.select().from(branches).orderBy(branches.branchName);
  const selectedBranch = branchId ? allBranches.find((b) => b.id === branchId) : undefined;
  const branchScope = selectedBranch ? selectedBranch.branchName : 'All Zambia Branches';
  const { start: periodStart, label: periodLabel } = resolvePeriodStart(period);

  const orderFilters = [];
  if (branchId) orderFilters.push(eq(orders.branchId, branchId));
  if (periodStart) orderFilters.push(gte(orders.createdAt, periodStart));

  const allOrders = await db
    .select()
    .from(orders)
    .where(orderFilters.length > 0 ? and(...orderFilters) : undefined);
  const orderIds = allOrders.map((o) => o.id);

  const allItems =
    orderIds.length > 0
      ? await db
          .select({
            orderId: orderItems.orderId,
            variantId: orderItems.variantId,
            quantity: orderItems.quantity,
            unitPrice: orderItems.unitPrice,
            subtotal: orderItems.subtotal,
            productId: products.id,
            productName: products.productName,
            purchasePrice: products.purchasePrice,
          })
          .from(orderItems)
          .innerJoin(productVariants, eq(orderItems.variantId, productVariants.id))
          .innerJoin(products, eq(productVariants.productId, products.id))
          .where(inArray(orderItems.orderId, orderIds))
      : [];

  const expFilters = [];
  if (branchId) expFilters.push(eq(expenses.branchId, branchId));
  if (periodStart) expFilters.push(gte(expenses.createdAt, periodStart));

  const expenseRows = await db
    .select()
    .from(expenses)
    .where(expFilters.length > 0 ? and(...expFilters) : undefined);

  const [invRows, activeProdCountRows] = await Promise.all([
    db
      .select({
        branchId: inventory.branchId,
        branchName: branches.branchName,
        quantity: inventory.quantity,
        reorderLevel: inventory.reorderLevel,
        productName: products.productName,
        purchasePrice: products.purchasePrice,
        sellingPrice: products.sellingPrice,
        size: productVariants.size,
        colour: productVariants.colour,
      })
      .from(inventory)
      .innerJoin(branches, eq(inventory.branchId, branches.id))
      .innerJoin(productVariants, eq(inventory.variantId, productVariants.id))
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(
        branchId
          ? and(eq(inventory.branchId, branchId), eq(products.isActive, true))
          : eq(products.isActive, true)
      ),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(products)
      .where(eq(products.isActive, true)),
  ]);

  const paymentRows =
    orderIds.length > 0
      ? await db
          .select({
            paymentMethod: payments.paymentMethod,
            amount: payments.amount,
            providerConfirmed: payments.providerConfirmed,
          })
          .from(payments)
          .where(inArray(payments.orderId, orderIds))
      : [];

  const revenueZmw = allOrders.reduce((s, o) => s + Number(o.totalAmount), 0);
  const cogsZmw = allItems.reduce(
    (s, i) => s + Number(i.purchasePrice) * i.quantity,
    0
  );
  const expensesZmw = expenseRows.reduce((s, e) => s + Number(e.amount), 0);
  const netProfitZmw = revenueZmw - cogsZmw - expensesZmw;

  const uniqueCustomers = new Set(allOrders.map((o) => o.customerId)).size;
  const totalStockUnits = invRows.reduce((s, r) => s + r.quantity, 0);
  const stockValuationZmw = invRows.reduce(
    (s, r) => s + r.quantity * Number(r.purchasePrice),
    0
  );

  // Branch breakdown (always compare all branches for strategic context)
  const allBranchesOrders = await db
    .select()
    .from(orders)
    .where(periodStart ? gte(orders.createdAt, periodStart) : undefined);
  const allBranchesInv = await db.select().from(inventory);

  const branchSummaries = allBranches.map((b) => {
    const bOrders = allBranchesOrders.filter((o) => o.branchId === b.id);
    const bStock = allBranchesInv
      .filter((i) => i.branchId === b.id)
      .reduce((s, i) => s + i.quantity, 0);
    return {
      branchName: b.branchName,
      branchCode: b.branchCode,
      branchType: b.branchType,
      city: b.city,
      revenueZmw: bOrders.reduce((s, o) => s + Number(o.totalAmount), 0),
      targetZmw: Number(b.monthlySalesTarget),
      ordersCount: bOrders.length,
      stockUnits: bStock,
    };
  });

  // Top products aggregation
  const prodStats = new Map<
    string,
    { productName: string; unitsSold: number; revenueZmw: number; costZmw: number }
  >();
  for (const item of allItems) {
    const cur = prodStats.get(item.productId) || {
      productName: item.productName,
      unitsSold: 0,
      revenueZmw: 0,
      costZmw: 0,
    };
    cur.unitsSold += item.quantity;
    cur.revenueZmw += Number(item.subtotal);
    cur.costZmw += Number(item.purchasePrice) * item.quantity;
    prodStats.set(item.productId, cur);
  }
  const topProducts = Array.from(prodStats.values())
    .map((p) => ({
      productName: p.productName,
      unitsSold: p.unitsSold,
      revenueZmw: p.revenueZmw,
      marginPercent:
        p.revenueZmw > 0
          ? Math.round(((p.revenueZmw - p.costZmw) / p.revenueZmw) * 100)
          : 0,
    }))
    .sort((a, b) => b.revenueZmw - a.revenueZmw);

  const lowStockAlerts = invRows
    .filter((r) => r.quantity <= r.reorderLevel)
    .map((r) => ({
      branchName: r.branchName,
      productName: r.productName,
      size: r.size,
      colour: r.colour,
      quantity: r.quantity,
      reorderLevel: r.reorderLevel,
    }));

  const payMap = new Map<string, { method: string; totalZmw: number; count: number }>();
  for (const p of paymentRows) {
    if (!p.providerConfirmed) continue;
    const cur = payMap.get(p.paymentMethod) || {
      method: p.paymentMethod,
      totalZmw: 0,
      count: 0,
    };
    cur.totalZmw += Number(p.amount);
    cur.count += 1;
    payMap.set(p.paymentMethod, cur);
  }

  return {
    branchScope,
    periodLabel,
    totals: {
      revenueZmw,
      cogsZmw,
      expensesZmw,
      netProfitZmw,
      ordersCount: allOrders.length,
      customersCount: uniqueCustomers,
      totalStockUnits,
      stockValuationZmw,
      lowStockItemsCount: lowStockAlerts.length,
      productRecordsCount: Number(activeProdCountRows[0]?.count ?? 0),
    },
    branches: branchSummaries,
    topProducts,
    lowStockAlerts,
    recentPaymentsByMethod: Array.from(payMap.values()),
  };
}

// Helper: transaction-safe order creation with idempotency & electronic provider confirmation guard
async function createOrderTransaction(params: {
  branchId: string;
  customerFullName: string;
  customerPhone: string;
  customerEmail?: string;
  customerAddress?: string;
  customerCity?: string;
  userId?: string;
  channel: 'pos' | 'online' | 'mobile_offline';
  paymentMethod: string;
  paymentStatus: 'paid' | 'deposit' | 'pending';
  providerConfirmed?: boolean;
  discountAmount?: number;
  amountPaid?: number;
  paymentReference?: string;
  clientSyncId?: string;
  items: Array<{ variantId: string; quantity: number }>;
  actorEmail?: string;
  actorUserId?: string;
}) {
  if (!params.items.length) {
    throw new Error('Order must contain at least one item.');
  }

  // Duplicate offline sync protection + automatic administrator alert
  if (params.clientSyncId) {
    const existing = await db
      .select()
      .from(orders)
      .where(eq(orders.clientSyncId, params.clientSyncId))
      .limit(1);
    if (existing.length > 0) {
      await dispatchAutoNotification(db, {
        ruleKey: 'suspicious_payment',
        branchId: existing[0].branchId,
        orderId: existing[0].id,
        customerId: existing[0].customerId,
        eventType: 'duplicate_payment',
        severity: 'danger',
        badgeLabel: 'Alert',
        recipientType: 'admin',
        recipientLabel: 'Administrator',
        preferredChannel: 'website',
        title: 'Duplicate payment / sync blocked',
        message: `Duplicate transaction blocked for ${existing[0].orderNumber} (sync ID ${params.clientSyncId}). Customer was not double-charged.`,
        metadata: { clientSyncId: params.clientSyncId, orderNumber: existing[0].orderNumber },
      });
      return { order: existing[0], duplicatePrevented: true };
    }
  }

  return db.transaction(async (tx) => {
    const [branchRow] = await tx
      .select()
      .from(branches)
      .where(eq(branches.id, params.branchId))
      .limit(1);
    if (!branchRow) {
      throw new Error('Selected branch does not exist.');
    }

    const variantIds = params.items.map((i) => i.variantId);
    const variantRows = await tx
      .select({
        variantId: productVariants.id,
        sku: productVariants.sku,
        sellingPrice: products.sellingPrice,
        productName: products.productName,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(inArray(productVariants.id, variantIds));

    const variantMap = new Map(variantRows.map((v) => [v.variantId, v]));

    let grossSubtotal = 0;
    const preparedItems: Array<{
      variantId: string;
      quantity: number;
      unitPrice: number;
      subtotal: number;
    }> = [];

    for (const item of params.items) {
      const qty = Math.floor(Number(item.quantity));
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error('Item quantity must be a positive integer.');
      }
      const v = variantMap.get(item.variantId);
      if (!v) {
        throw new Error('Selected product variant was not found.');
      }

      const updatedInv = await tx
        .update(inventory)
        .set({
          quantity: sql`${inventory.quantity} - ${qty}`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(inventory.branchId, params.branchId),
            eq(inventory.variantId, item.variantId),
            sql`${inventory.quantity} >= ${qty}`
          )
        )
        .returning();

      if (updatedInv.length === 0) {
        throw new Error(
          `Insufficient stock at ${branchRow.branchName} for ${v.productName} (${v.sku}).`
        );
      }

      const unitPrice = Number(v.sellingPrice);
      const subtotal = unitPrice * qty;
      grossSubtotal += subtotal;
      preparedItems.push({ variantId: item.variantId, quantity: qty, unitPrice, subtotal });
    }

    const safeDiscount = Math.min(
      grossSubtotal,
      Math.max(0, Number(params.discountAmount || 0))
    );
    const totalAmount = Math.max(0, grossSubtotal - safeDiscount);

    let resolvedCustomerId: string;
    const cleanPhone = params.customerPhone.trim();
    const cleanName = params.customerFullName.trim();
    const shouldMatchExisting =
      cleanPhone &&
      cleanPhone !== '+260 970 000 000' &&
      cleanName.toLowerCase() !== 'walk-in customer';

    const existingCust = shouldMatchExisting
      ? await tx
          .select()
          .from(customers)
          .where(eq(customers.phone, cleanPhone))
          .limit(1)
      : [];

    if (existingCust.length > 0) {
      resolvedCustomerId = existingCust[0].id;
    } else {
      const [createdCustomer] = await tx
        .insert(customers)
        .values({
          userId: params.userId ?? null,
          fullName: cleanName,
          phone: cleanPhone,
          email: params.customerEmail?.trim() || null,
          address: params.customerAddress?.trim() || null,
          city: params.customerCity?.trim() || branchRow.city,
        })
        .returning();
      resolvedCustomerId = createdCustomer.id;
    }

    const orderNumber = `REC-${Math.floor(1000 + Math.random() * 9000)}-${Date.now().toString().slice(-3)}`;

    // Electronic payments MUST NOT mark paid until confirmed by payment provider
    const methodLabel = params.paymentMethod || 'Cash';
    const isElectronic = isElectronicPaymentMethod(methodLabel);
    const isProviderConfirmed = isElectronic
      ? params.providerConfirmed === true
      : params.paymentStatus !== 'pending';

    const resolvedProviderStatus = isElectronic
      ? isProviderConfirmed
        ? 'CONFIRMED'
        : 'PENDING_CONFIRMATION'
      : isProviderConfirmed
        ? 'CONFIRMED'
        : 'PENDING_CONFIRMATION';

    const effectivePaymentStatus =
      isElectronic && !isProviderConfirmed ? 'pending' : params.paymentStatus;

    const resolvedPaid =
      effectivePaymentStatus === 'pending'
        ? 0
        : params.amountPaid !== undefined && Number.isFinite(params.amountPaid)
          ? Math.min(totalAmount, Math.max(0, Number(params.amountPaid)))
          : effectivePaymentStatus === 'deposit'
            ? Math.round(totalAmount * 0.5)
            : totalAmount;

    const [createdOrder] = await tx
      .insert(orders)
      .values({
        customerId: resolvedCustomerId,
        branchId: params.branchId,
        orderNumber,
        channel: params.channel,
        orderStatus:
          isProviderConfirmed && resolvedPaid >= totalAmount ? 'processing' : 'pending',
        discountAmount: safeDiscount.toFixed(2),
        totalAmount: totalAmount.toFixed(2),
        amountPaid: resolvedPaid.toFixed(2),
        clientSyncId: params.clientSyncId || null,
      })
      .returning();

    for (const item of preparedItems) {
      await tx.insert(orderItems).values({
        orderId: createdOrder.id,
        variantId: item.variantId,
        quantity: item.quantity,
        unitPrice: item.unitPrice.toFixed(2),
        subtotal: item.subtotal.toFixed(2),
      });

      await tx.insert(stockMovements).values({
        branchId: params.branchId,
        variantId: item.variantId,
        userId: params.actorUserId ?? null,
        actorEmail: params.actorEmail || 'online-storefront',
        movementType: 'sale',
        quantity: -item.quantity,
        reason: `Retail sale (${params.channel})`,
        referenceNumber: orderNumber,
        notes: `Receipt ${orderNumber}`,
      });
    }

    const intendedAmount =
      effectivePaymentStatus === 'deposit'
        ? Math.round(totalAmount * 0.5)
        : totalAmount;

    const [createdPayment] = await tx
      .insert(payments)
      .values({
        orderId: createdOrder.id,
        paymentMethod: methodLabel,
        amount: intendedAmount.toFixed(2),
        referenceNumber:
          params.paymentReference?.trim() ||
          `PAY-${Math.floor(100000 + Math.random() * 900000)}`,
        paymentStatus: effectivePaymentStatus,
        providerConfirmed: isProviderConfirmed,
        providerStatus: resolvedProviderStatus,
        confirmedAt: isProviderConfirmed ? new Date() : null,
      })
      .returning();

    // Update open cash drawer session for cash POS transactions
    if (!isElectronic && isProviderConfirmed && resolvedPaid > 0) {
      await tx
        .update(cashSessions)
        .set({
          expectedCash: sql`${cashSessions.expectedCash} + ${resolvedPaid.toFixed(2)}`,
        })
        .where(
          and(eq(cashSessions.branchId, params.branchId), eq(cashSessions.status, 'OPEN'))
        );
    }

    const trackingNumber = `TRK-${orderNumber}`;
    await tx.insert(deliveries).values({
      orderId: createdOrder.id,
      deliveryAddress:
        params.customerAddress?.trim() || `${branchRow.branchName} Counter Pickup`,
      deliveryCity: params.customerCity?.trim() || branchRow.city,
      deliveryStatus:
        params.channel === 'pos' && isProviderConfirmed ? 'delivered' : 'pending',
      trackingNumber,
    });

    await tx.insert(auditLogs).values({
      userId: params.actorUserId ?? null,
      userEmail: params.actorEmail || params.customerEmail || 'online-storefront',
      action: 'ORDER_CREATED',
      entityType: 'orders',
      entityId: createdOrder.id,
      details: `${orderNumber} · ${params.channel} · K${totalAmount.toFixed(2)} (${methodLabel} · ${resolvedProviderStatus})`,
    });

    // Automatic order, payment, receipt & low-stock notifications inside transaction
    await dispatchAutoNotification(tx, {
      ruleKey: 'new_order',
      branchId: params.branchId,
      orderId: createdOrder.id,
      paymentId: createdPayment.id,
      customerId: resolvedCustomerId,
      eventType: 'new_order',
      severity: 'info',
      badgeLabel: 'New',
      recipientType: 'sales_staff',
      recipientLabel: 'Administrator & Sales Staff',
      preferredChannel: 'website',
      title: 'New order received',
      message: `${cleanName} placed ${params.channel === 'online' ? 'an online' : 'a counter'} order (${orderNumber}) for K${totalAmount.toFixed(2)} at ${branchRow.branchName}.`,
      metadata: { orderNumber, channel: params.channel, totalAmount },
    });

    if (isProviderConfirmed) {
      const waPreview = formatWhatsAppCustomerMessage({
        orderNumber,
        amount: resolvedPaid || intendedAmount,
        paymentStatusLabel: resolvedPaid >= totalAmount ? 'PAID' : 'PARTIAL',
        paymentMethod: methodLabel,
        customerName: cleanName,
      });

      await dispatchAutoNotification(tx, {
        ruleKey: 'payment_confirmation',
        branchId: params.branchId,
        orderId: createdOrder.id,
        paymentId: createdPayment.id,
        customerId: resolvedCustomerId,
        eventType: 'payment_confirmed',
        severity: 'success',
        badgeLabel: 'Success',
        recipientType: 'customer',
        recipientLabel: `${cleanName} & Administrator`,
        recipientContact: cleanPhone,
        preferredChannel: 'website',
        title: 'Payment successful',
        message: `K${(resolvedPaid || intendedAmount).toFixed(2)} received through ${methodLabel} for ${orderNumber}.`,
        metadata: {
          orderNumber,
          paymentMethod: methodLabel,
          amount: resolvedPaid || intendedAmount,
          whatsappPreview: waPreview,
        },
      });

      await dispatchAutoNotification(tx, {
        ruleKey: 'payment_confirmation',
        branchId: params.branchId,
        orderId: createdOrder.id,
        paymentId: createdPayment.id,
        customerId: resolvedCustomerId,
        eventType: 'receipt_generated',
        severity: 'success',
        badgeLabel: 'Success',
        recipientType: 'customer',
        recipientLabel: cleanName,
        recipientContact: params.customerEmail || cleanPhone,
        preferredChannel: 'email',
        title: 'Receipt generated',
        message: `Payment receipt for ${orderNumber} (K${(resolvedPaid || intendedAmount).toFixed(2)}) is ready for the customer.`,
        metadata: { orderNumber },
      });
    } else {
      const waPreview = formatWhatsAppCustomerMessage({
        orderNumber,
        amount: intendedAmount,
        paymentStatusLabel: 'PENDING',
        paymentMethod: methodLabel,
        customerName: cleanName,
      });
      await dispatchAutoNotification(tx, {
        ruleKey: 'payment_confirmation',
        branchId: params.branchId,
        orderId: createdOrder.id,
        paymentId: createdPayment.id,
        customerId: resolvedCustomerId,
        eventType: 'payment_pending',
        severity: 'pending',
        badgeLabel: 'Pending',
        recipientType: 'admin',
        recipientLabel: 'Administrator',
        recipientContact: cleanPhone,
        preferredChannel: 'website',
        title: 'Payment pending',
        message: `K${intendedAmount.toFixed(2)} awaiting ${methodLabel} confirmation (${orderNumber}).`,
        metadata: {
          orderNumber,
          paymentMethod: methodLabel,
          amount: intendedAmount,
          whatsappPreview: waPreview,
        },
      });
    }

    await checkLowStockAndNotify(tx, {
      branchId: params.branchId,
      variantIds: preparedItems.map((i) => i.variantId),
    });

    return {
      order: createdOrder,
      payment: {
        ...createdPayment,
        amount: Number(createdPayment.amount),
      },
      trackingNumber,
      branch: {
        branchName: branchRow.branchName,
        city: branchRow.city,
        address: branchRow.address,
      },
      duplicatePrevented: false,
    };
  });
}

// ============ AUTH, SECURITY SCHEDULE & USER CONTEXT ============

const adminLoginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkAdminRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = adminLoginAttempts.get(key);
  if (!entry || now > entry.resetAt) return true;
  return entry.count < 8;
}

function recordFailedAdminAttempt(key: string): void {
  const now = Date.now();
  const entry = adminLoginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    adminLoginAttempts.set(key, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

app.get('/api/auth/admin-status', async (_req, res) => {
  try {
    const hasConfiguredSecret = Boolean(process.env.ADMIN_PASSWORD?.trim());
    const [cred] = await db
      .select({
        email: adminCredentials.email,
      })
      .from(adminCredentials)
      .where(eq(adminCredentials.id, 1))
      .limit(1);

    const defaultAdminEmail = (
      process.env.ADMIN_EMAIL?.trim() ||
      cred?.email ||
      'innowearfashioncollection.zy@gmail.com'
    ).toLowerCase();

    res.json({
      hasConfiguredSecret,
      isClaimed: Boolean(cred),
      needsFirstRunSetup: !hasConfiguredSecret && !cred,
      defaultAdminEmail,
    });
  } catch (error) {
    console.error('Admin status error:', error);
    res.status(500).json({ error: 'Unable to check admin authentication status.' });
  }
});

app.post('/api/auth/admin-claim', async (req, res) => {
  try {
    if (process.env.ADMIN_PASSWORD?.trim()) {
      res.status(403).json({
        error: 'Admin credentials are managed via environment secrets.',
      });
      return;
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !isAuthorizedAdminEmail(email)) {
      res.status(400).json({
        error: 'Use the authorized INNOWEAR Admin email address to claim access.',
      });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        error: 'Password must be between 8 and 128 characters.',
      });
      return;
    }

    const claimed = await db.transaction(async (tx) => {
      const passwordHash = hashPassword(password);
      const inserted = await tx
        .insert(adminCredentials)
        .values({
          id: 1,
          email,
          passwordHash,
        })
        .onConflictDoNothing()
        .returning({ id: adminCredentials.id, email: adminCredentials.email });

      if (inserted.length === 0) {
        return null;
      }

      return inserted[0];
    });

    if (!claimed) {
      res.status(409).json({
        error: 'Admin credentials have already been claimed. Please sign in.',
      });
      return;
    }

    const dbUser = await ensureAdminDbUser(email, 'INNOWEAR Admin');
    const [allBranches, settings] = await Promise.all([
      db.select().from(branches).orderBy(branches.branchName),
      getSecuritySettings(),
    ]);
    const securityStatus = evaluateZambiaSecurityStatus(settings);
    const isLockedOutForUser =
      securityStatus.isStaffLockedNow && !securityStatus.adminOvernightAccess;

    await db.insert(auditLogs).values({
      userId: dbUser.id,
      userEmail: dbUser.email,
      action: 'ADMIN_CREDENTIAL_CLAIMED',
      entityType: 'users',
      entityId: dbUser.id,
      details: `First-run admin credential claimed for ${dbUser.email}`,
    });

    const token = issueAdminSessionToken(dbUser);
    res.status(201).json({
      token,
      user: dbUser,
      branches: allBranches,
      securityStatus,
      isLockedOutForUser,
    });
  } catch (error) {
    console.error('Admin claim failed:', error);
    res.status(500).json({ error: 'Unable to claim admin credentials.' });
  }
});

app.post('/api/auth/admin-login', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const rateKey = `${req.ip || 'unknown'}:${email || 'anon'}`;

    if (!checkAdminRateLimit(rateKey)) {
      res.status(429).json({
        error: 'Too many failed sign-in attempts. Please wait 5 minutes and try again.',
      });
      return;
    }

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const envPassword = process.env.ADMIN_PASSWORD?.trim();
    const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    let verified = false;

    if (envPassword) {
      const emailMatches = envEmail
        ? email === envEmail
        : isAuthorizedAdminEmail(email);
      verified = emailMatches && verifyEnvSecret(password, envPassword);
    } else {
      const [cred] = await db
        .select()
        .from(adminCredentials)
        .where(eq(adminCredentials.id, 1))
        .limit(1);
      if (!cred) {
        res.status(400).json({
          error: 'Admin credentials have not been set up yet. Complete first-run setup first.',
        });
        return;
      }
      verified =
        email === cred.email.toLowerCase() &&
        verifyPasswordHash(password, cred.passwordHash);
    }

    if (!verified) {
      recordFailedAdminAttempt(rateKey);
      res.status(401).json({ error: 'Invalid admin email or password.' });
      return;
    }

    adminLoginAttempts.delete(rateKey);

    const dbUser = await ensureAdminDbUser(email, 'INNOWEAR Admin');
    if (!dbUser.isActive) {
      res.status(403).json({ error: 'Account is deactivated. Contact an administrator.' });
      return;
    }

    const [allBranches, settings] = await Promise.all([
      db.select().from(branches).orderBy(branches.branchName),
      getSecuritySettings(),
    ]);
    const securityStatus = evaluateZambiaSecurityStatus(settings);
    const isLockedOutForUser =
      securityStatus.isStaffLockedNow && !securityStatus.adminOvernightAccess;

    if (isLockedOutForUser) {
      await logBlockedAttempt(dbUser, securityStatus);
      res.status(423).json({
        error: `Overnight admin access is currently disabled (${securityStatus.closingTime}–${securityStatus.openingTime} CAT).`,
        code: 'SYSTEM_OVERNIGHT_LOCK',
        securityStatus,
      });
      return;
    }

    await db.insert(auditLogs).values({
      userId: dbUser.id,
      userEmail: dbUser.email,
      action: securityStatus.isStaffLockedNow
        ? 'ADMIN_OVERNIGHT_LOGIN'
        : 'ADMIN_PASSWORD_LOGIN',
      entityType: 'users',
      entityId: dbUser.id,
      details: `Admin password login verified at ${securityStatus.zambiaTimeStr} CAT`,
    });

    const token = issueAdminSessionToken(dbUser);
    res.json({
      token,
      user: dbUser,
      branches: allBranches,
      securityStatus,
      isLockedOutForUser,
    });
  } catch (error) {
    console.error('Admin login failed:', error);
    res.status(500).json({ error: 'Unable to complete admin sign-in.' });
  }
});

app.get('/api/security/status', async (_req, res) => {
  try {
    const settings = await getSecuritySettings();
    const status = evaluateZambiaSecurityStatus(settings);
    res.json(status);
  } catch (error) {
    console.error('Security status error:', error);
    res.status(500).json({ error: 'Unable to check security schedule.' });
  }
});

app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [allBranches, settings] = await Promise.all([
      db.select().from(branches).orderBy(branches.branchName),
      getSecuritySettings(),
    ]);
    const securityStatus = evaluateZambiaSecurityStatus(settings);
    const role = req.dbUser!.roleName;
    const isLockedOutForUser =
      securityStatus.isStaffLockedNow &&
      (role === 'manager' ||
        role === 'cashier' ||
        role === 'staff' ||
        (role === 'admin' && !securityStatus.adminOvernightAccess));

    if (isLockedOutForUser) {
      await logBlockedAttempt(req.dbUser!, securityStatus);
    } else if (req.query.logLogin === '1') {
      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action:
          securityStatus.isStaffLockedNow && role === 'admin'
            ? 'ADMIN_OVERNIGHT_LOGIN'
            : 'USER_LOGIN_VERIFIED',
        entityType: 'users',
        entityId: req.dbUser!.id,
        details: `${role} authenticated at ${securityStatus.zambiaTimeStr} CAT`,
      });
    }

    res.json({
      user: req.dbUser,
      branches: allBranches,
      securityStatus,
      isLockedOutForUser,
    });
  } catch (error) {
    console.error('Failed to load user profile:', error);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

app.get(
  '/api/admin/security-settings',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (_req, res) => {
    try {
      const settings = await getSecuritySettings();
      const status = evaluateZambiaSecurityStatus(settings);
      res.json({ settings, status });
    } catch (error) {
      console.error('Failed to load security settings:', error);
      res.status(500).json({ error: 'Unable to load security settings.' });
    }
  }
);

app.patch(
  '/api/admin/security-settings',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthRequest, res) => {
    try {
      const {
        openingTime,
        closingTime,
        isScheduledLockEnabled,
        adminOvernightAccess,
        customerStoreOpen24h,
      } = req.body ?? {};

      const current = await getSecuritySettings();
      const nextOpen =
        openingTime !== undefined ? String(openingTime).trim() : current.openingTime;
      const nextClose =
        closingTime !== undefined ? String(closingTime).trim() : current.closingTime;

      if (!isValidTime24h(nextOpen) || !isValidTime24h(nextClose)) {
        res.status(400).json({
          error: 'Opening and closing times must use 24-hour HH:MM format (e.g. 08:00 and 21:00).',
        });
        return;
      }

      const [updated] = await db
        .update(securitySettings)
        .set({
          openingTime: nextOpen,
          closingTime: nextClose,
          isScheduledLockEnabled:
            typeof isScheduledLockEnabled === 'boolean'
              ? isScheduledLockEnabled
              : current.isScheduledLockEnabled,
          adminOvernightAccess:
            typeof adminOvernightAccess === 'boolean'
              ? adminOvernightAccess
              : current.adminOvernightAccess,
          customerStoreOpen24h:
            typeof customerStoreOpen24h === 'boolean'
              ? customerStoreOpen24h
              : current.customerStoreOpen24h,
          updatedBy: req.dbUser!.email,
          updatedAt: new Date(),
        })
        .where(eq(securitySettings.id, 1))
        .returning();

      const status = evaluateZambiaSecurityStatus(updated);

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'SECURITY_CONFIG_UPDATED',
        entityType: 'security_settings',
        entityId: '1',
        details: `Hours ${updated.openingTime}-${updated.closingTime} CAT · Lock:${updated.isScheduledLockEnabled} · Admin24h:${updated.adminOvernightAccess} · Store24h:${updated.customerStoreOpen24h}`,
      });

      res.json({ settings: updated, status });
    } catch (error) {
      console.error('Update security settings failed:', error);
      res.status(400).json({ error: 'Unable to update security configuration.' });
    }
  }
);

// ============ PUBLIC ONLINE STOREFRONT ROUTES ============

app.get('/api/storefront', async (_req, res) => {
  try {
    const settings = await getSecuritySettings();
    const securityStatus = evaluateZambiaSecurityStatus(settings);
    const [branchRows, categoryRows, productRows, variantRows, invRows] =
      await Promise.all([
        db
          .select({
            id: branches.id,
            branchName: branches.branchName,
            branchCode: branches.branchCode,
            branchType: branches.branchType,
            city: branches.city,
            address: branches.address,
            phone: branches.phone,
          })
          .from(branches)
          .where(eq(branches.isActive, true))
          .orderBy(branches.branchName),
        db.select().from(categories).orderBy(categories.categoryName),
        db
          .select({
            id: products.id,
            categoryId: products.categoryId,
            department: products.department,
            productName: products.productName,
            sku: products.sku,
            brand: products.brand,
            taxRate: products.taxRate,
            unit: products.unit,
            description: products.description,
            sellingPrice: products.sellingPrice,
            imageUrl: products.imageUrl,
            barcode: products.barcode,
          })
          .from(products)
          .where(eq(products.isActive, true))
          .orderBy(products.createdAt),
        db.select().from(productVariants),
        db
          .select({
            branchId: inventory.branchId,
            variantId: inventory.variantId,
            quantity: inventory.quantity,
          })
          .from(inventory),
      ]);

    const invMap = new Map<string, number>();
    for (const r of invRows) {
      invMap.set(`${r.branchId}:${r.variantId}`, r.quantity);
    }

    const enrichedProducts = productRows.map((p) => {
      const vars = variantRows
        .filter((v) => v.productId === p.id)
        .map((v) => {
          const stockByBranch: Record<string, number> = {};
          let totalStock = 0;
          for (const b of branchRows) {
            const q = invMap.get(`${b.id}:${v.id}`) ?? 0;
            stockByBranch[b.id] = q;
            totalStock += q;
          }
          return {
            id: v.id,
            size: v.size,
            colour: v.colour,
            sku: v.sku,
            stockByBranch,
            totalStock,
          };
        });
      return {
        ...p,
        taxRate: Number(p.taxRate),
        sellingPrice: Number(p.sellingPrice),
        variants: vars,
      };
    });

    res.json({
      branches: branchRows,
      categories: categoryRows,
      products: enrichedProducts,
      securityStatus,
    });
  } catch (error) {
    console.error('Failed to load storefront:', error);
    res.status(500).json({ error: 'Unable to load storefront catalog.' });
  }
});

app.post('/api/storefront/orders', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const settings = await getSecuritySettings();
    const securityStatus = evaluateZambiaSecurityStatus(settings);
    if (!securityStatus.isCustomerStoreOpenNow) {
      res.status(423).json({
        error: `Online customer ordering is closed outside business hours (${securityStatus.openingTime}–${securityStatus.closingTime} CAT).`,
        code: 'STORE_SCHEDULED_CLOSED',
        securityStatus,
      });
      return;
    }

    const {
      branchId,
      fullName,
      phone,
      email,
      address,
      city,
      paymentMethod,
      paymentMode,
      paymentReference,
      items,
      clientSyncId,
    } = req.body ?? {};

    if (!branchId || !fullName || !phone || !Array.isArray(items) || !items.length) {
      res.status(400).json({
        error: 'Branch, full name, phone number, and at least one item are required.',
      });
      return;
    }

    const paymentStatus =
      paymentMode === 'deposit'
        ? 'deposit'
        : paymentMode === 'cod'
          ? 'pending'
          : 'paid';

    const result = await createOrderTransaction({
      branchId,
      customerFullName: String(fullName),
      customerPhone: String(phone),
      customerEmail: email ? String(email) : req.dbUser?.email,
      customerAddress: address ? String(address) : undefined,
      customerCity: city ? String(city) : undefined,
      userId: req.dbUser?.id,
      channel: 'online',
      paymentMethod: String(paymentMethod || 'MTN MoMo'),
      paymentStatus,
      paymentReference: paymentReference ? String(paymentReference) : undefined,
      clientSyncId: clientSyncId ? String(clientSyncId) : undefined,
      items,
      actorEmail: req.dbUser?.email,
      actorUserId: req.dbUser?.id,
    });

    res.status(201).json(result);
  } catch (error) {
    console.error('Online order creation failed:', error);
    const msg = error instanceof Error ? error.message : 'Unable to place order.';
    res.status(400).json({ error: msg });
  }
});

app.get('/api/storefront/track/:orderNumber', async (req, res) => {
  try {
    const queryRef = String(req.params.orderNumber || '').trim().toUpperCase();
    if (!queryRef) {
      res.status(400).json({ error: 'Order or tracking number is required.' });
      return;
    }

    const rows = await db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        orderStatus: orders.orderStatus,
        totalAmount: orders.totalAmount,
        amountPaid: orders.amountPaid,
        createdAt: orders.createdAt,
        branchName: branches.branchName,
        branchCity: branches.city,
        branchPhone: branches.phone,
        deliveryStatus: deliveries.deliveryStatus,
        deliveryCity: deliveries.deliveryCity,
        deliveryAddress: deliveries.deliveryAddress,
        trackingNumber: deliveries.trackingNumber,
      })
      .from(orders)
      .innerJoin(branches, eq(orders.branchId, branches.id))
      .leftJoin(deliveries, eq(orders.id, deliveries.orderId))
      .where(or(eq(orders.orderNumber, queryRef), eq(deliveries.trackingNumber, queryRef)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: `No order found matching ${queryRef}.` });
      return;
    }

    const [items, paymentRows] = await Promise.all([
      db
        .select({
          productName: products.productName,
          size: productVariants.size,
          colour: productVariants.colour,
          quantity: orderItems.quantity,
          unitPrice: orderItems.unitPrice,
          subtotal: orderItems.subtotal,
        })
        .from(orderItems)
        .innerJoin(productVariants, eq(orderItems.variantId, productVariants.id))
        .innerJoin(products, eq(productVariants.productId, products.id))
        .where(eq(orderItems.orderId, rows[0].id)),
      db
        .select({
          paymentMethod: payments.paymentMethod,
          paymentStatus: payments.paymentStatus,
          providerStatus: payments.providerStatus,
          referenceNumber: payments.referenceNumber,
        })
        .from(payments)
        .where(eq(payments.orderId, rows[0].id))
        .orderBy(desc(payments.paidAt))
        .limit(1),
    ]);

    const latestPayment = paymentRows[0];

    res.json({
      order: {
        ...rows[0],
        totalAmount: Number(rows[0].totalAmount),
        amountPaid: Number(rows[0].amountPaid),
        paymentMethod: latestPayment?.paymentMethod || 'Mobile Money',
        paymentStatus: latestPayment?.paymentStatus || 'pending',
        providerStatus: latestPayment?.providerStatus || 'PENDING_CONFIRMATION',
        paymentReference: latestPayment?.referenceNumber || null,
      },
      items,
    });
  } catch (error) {
    console.error('Order tracking lookup failed:', error);
    res.status(500).json({ error: 'Unable to track order.' });
  }
});

app.get('/api/storefront/my-orders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const custRows = await db
      .select()
      .from(customers)
      .where(eq(customers.userId, req.dbUser!.id));
    if (custRows.length === 0) {
      res.json({ orders: [] });
      return;
    }
    const custIds = custRows.map((c) => c.id);
    const myOrders = await db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        orderStatus: orders.orderStatus,
        totalAmount: orders.totalAmount,
        amountPaid: orders.amountPaid,
        createdAt: orders.createdAt,
        branchName: branches.branchName,
        deliveryStatus: deliveries.deliveryStatus,
        trackingNumber: deliveries.trackingNumber,
      })
      .from(orders)
      .innerJoin(branches, eq(orders.branchId, branches.id))
      .leftJoin(deliveries, eq(orders.id, deliveries.orderId))
      .where(inArray(orders.customerId, custIds))
      .orderBy(desc(orders.createdAt));

    res.json({
      orders: myOrders.map((o) => ({
        ...o,
        totalAmount: Number(o.totalAmount),
        amountPaid: Number(o.amountPaid),
      })),
    });
  } catch (error) {
    console.error('Failed to fetch customer orders:', error);
    res.status(500).json({ error: 'Failed to load your orders.' });
  }
});

// ============ ENTERPRISE ADMIN / MANAGER / STAFF ROUTES ============

app.get(
  '/api/dashboard/overview',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req: AuthRequest, res) => {
    try {
      const branchId =
        typeof req.query.branchId === 'string' && req.query.branchId !== 'all'
          ? req.query.branchId
          : undefined;
      const period =
        typeof req.query.period === 'string' ? req.query.period : 'all';
      const { start: periodStart } = resolvePeriodStart(period);

      const snapshot = await buildBusinessSnapshot(branchId, period);

      const orderFilters = [];
      if (branchId) orderFilters.push(eq(orders.branchId, branchId));
      if (periodStart) orderFilters.push(gte(orders.createdAt, periodStart));

      const recentOrders = await db
        .select({
          id: orders.id,
          orderNumber: orders.orderNumber,
          channel: orders.channel,
          orderStatus: orders.orderStatus,
          discountAmount: orders.discountAmount,
          totalAmount: orders.totalAmount,
          amountPaid: orders.amountPaid,
          createdAt: orders.createdAt,
          customerName: customers.fullName,
          branchName: branches.branchName,
        })
        .from(orders)
        .innerJoin(customers, eq(orders.customerId, customers.id))
        .innerJoin(branches, eq(orders.branchId, branches.id))
        .where(orderFilters.length > 0 ? and(...orderFilters) : undefined)
        .orderBy(desc(orders.createdAt))
        .limit(10);

      const recentOrderIds = recentOrders.map((o) => o.id);
      const todayStart = resolvePeriodStart('today').start;
      const todayFilters = [];
      if (branchId) todayFilters.push(eq(orders.branchId, branchId));
      if (todayStart) todayFilters.push(gte(orders.createdAt, todayStart));

      const [
        recentPaymentRows,
        allBranches,
        latestSyncRows,
        pendingElectronicRows,
        enterprisePayload,
        todayOrderRows,
      ] = await Promise.all([
        recentOrderIds.length > 0
          ? db
              .select()
              .from(payments)
              .where(inArray(payments.orderId, recentOrderIds))
          : Promise.resolve([]),
        db.select().from(branches),
        db.select().from(syncLogs).orderBy(desc(syncLogs.syncedAt)).limit(5),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(payments)
          .where(eq(payments.providerStatus, 'PENDING_CONFIRMATION')),
        buildEnterpriseFinancePayload(branchId, period),
        db
          .select({
            totalAmount: orders.totalAmount,
            amountPaid: orders.amountPaid,
          })
          .from(orders)
          .where(todayFilters.length > 0 ? and(...todayFilters) : undefined),
      ]);

      const selectedBranch = branchId
        ? allBranches.find((b) => b.id === branchId)
        : undefined;

      const salesTargetZmw = selectedBranch
        ? Number(selectedBranch.monthlySalesTarget)
        : allBranches.reduce((s, b) => s + Number(b.monthlySalesTarget), 0);
      const profitTargetZmw = selectedBranch
        ? Number(selectedBranch.monthlyProfitTarget)
        : allBranches.reduce((s, b) => s + Number(b.monthlyProfitTarget), 0);
      const customerTarget = selectedBranch
        ? selectedBranch.customerTarget
        : allBranches.reduce((s, b) => s + b.customerTarget, 0);

      const dailySalesTodayZmw = todayOrderRows.reduce((s, r) => s + Number(r.totalAmount), 0);
      const dailyCollectedTodayZmw = todayOrderRows.reduce((s, r) => s + Number(r.amountPaid), 0);

      res.json({
        period,
        snapshot,
        targets: {
          salesTargetZmw,
          profitTargetZmw,
          customerTarget,
        },
        enterpriseSummary: {
          capitalEmployedZmw: enterprisePayload.financialManagement.capitalEmployedZmw,
          shareholdersFundsZmw: enterprisePayload.financialManagement.shareholdersFundsZmw,
          loansOutstandingZmw: enterprisePayload.financialManagement.loansOutstandingZmw,
          netProfitZmw: enterprisePayload.financialManagement.netProfitZmw,
          cashBalanceZmw: enterprisePayload.cashFlow.totalCashBalanceZmw,
          totalMoneyReceivedZmw: enterprisePayload.cashFlow.totalMoneyReceivedZmw,
          totalMoneySpentZmw: enterprisePayload.cashFlow.totalMoneySpentZmw,
          customerDebtsZmw: enterprisePayload.balanceSheet.assets.currentAssets.tradeReceivablesZmw,
          supplierPayablesZmw:
            enterprisePayload.balanceSheet.liabilities.currentLiabilities.tradePayablesZmw,
          dailySalesTodayZmw,
          dailyCollectedTodayZmw,
          dailyOrdersTodayCount: todayOrderRows.length,
        },
        syncSummary: {
          lastSyncAt: latestSyncRows[0]?.syncedAt ?? null,
          recentSyncCount: latestSyncRows.length,
          pendingElectronicCount: Number(pendingElectronicRows[0]?.count ?? 0),
        },
        recentOrders: recentOrders.map((o) => {
          const pay = recentPaymentRows.find((p) => p.orderId === o.id);
          return {
            ...o,
            discountAmount: Number(o.discountAmount),
            totalAmount: Number(o.totalAmount),
            amountPaid: Number(o.amountPaid),
            paymentMethod: pay?.paymentMethod || 'Cash',
            paymentStatus: pay?.paymentStatus || 'paid',
            providerStatus: pay?.providerStatus || 'CONFIRMED',
            paymentId: pay?.id || null,
          };
        }),
      });
    } catch (error) {
      console.error('Overview query failed:', error);
      res.status(500).json({ error: 'Unable to load dashboard overview.' });
    }
  }
);

app.get(
  '/api/products',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req: AuthRequest, res) => {
    try {
      const canViewPurchasePrice =
        req.dbUser!.roleName === 'admin' || req.dbUser!.roleName === 'manager';

      const [catRows, prodRows, varRows, invRows, branchRows, barcodeRows] = await Promise.all([
        db.select().from(categories).orderBy(categories.categoryName),
        db
          .select()
          .from(products)
          .where(eq(products.isActive, true))
          .orderBy(desc(products.createdAt)),
        db.select().from(productVariants),
        db.select().from(inventory),
        db.select().from(branches).orderBy(branches.branchName),
        db.select().from(productBarcodes),
      ]);

      const catMap = new Map(catRows.map((c) => [c.id, c.categoryName]));

      const result = prodRows.map((p) => {
        const variants = varRows
          .filter((v) => v.productId === p.id)
          .map((v) => {
            const stockLevels = branchRows.map((b) => {
              const row = invRows.find(
                (i) => i.branchId === b.id && i.variantId === v.id
              );
              return {
                branchId: b.id,
                branchName: b.branchName,
                branchCode: b.branchCode,
                quantity: row?.quantity ?? 0,
                reorderLevel: row?.reorderLevel ?? 10,
              };
            });
            return {
              ...v,
              totalStock: stockLevels.reduce((s, l) => s + l.quantity, 0),
              stockLevels,
            };
          });
        const extraBarcodes = barcodeRows
          .filter((b) => b.productId === p.id)
          .map((b) => ({
            id: b.id,
            barcode: b.barcode,
            label: b.label,
          }));
        return {
          ...p,
          taxRate: Number(p.taxRate),
          categoryName: p.categoryId ? catMap.get(p.categoryId) || 'Uncategorized' : 'Uncategorized',
          purchasePrice: canViewPurchasePrice ? Number(p.purchasePrice) : null,
          sellingPrice: Number(p.sellingPrice),
          barcodes: extraBarcodes,
          variants,
        };
      });

      res.json({ products: result, categories: catRows, branches: branchRows });
    } catch (error) {
      console.error('Products fetch failed:', error);
      res.status(500).json({ error: 'Unable to fetch products.' });
    }
  }
);

app.post(
  '/api/products',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const {
        productName,
        sku: productSku,
        brand,
        taxRate,
        unit,
        categoryId,
        description,
        barcode,
        purchasePrice,
        sellingPrice,
        variants,
        initialBranchId,
        initialQuantity,
      } = req.body ?? {};

      if (
        !productName ||
        !Number.isFinite(Number(purchasePrice)) ||
        !Number.isFinite(Number(sellingPrice))
      ) {
        res.status(400).json({
          error: 'Product name, purchase price, and selling price are required.',
        });
        return;
      }

      const created = await db.transaction(async (tx) => {
        const cleanBarcode =
          String(barcode || '').trim() || `6009802${Math.floor(100000 + Math.random() * 899999)}`;
        const qrCode = `REMS-QR-${cleanBarcode.slice(-6)}`;
        const cleanUnit = String(unit || 'EACH').trim().toUpperCase();
        const cleanTax = Number.isFinite(Number(taxRate)) ? Number(taxRate) : 16;

        const [product] = await tx
          .insert(products)
          .values({
            productName: String(productName).trim(),
            sku: productSku ? String(productSku).trim().toUpperCase() : `REMS-${cleanBarcode.slice(-5)}`,
            brand: brand ? String(brand).trim() : null,
            taxRate: cleanTax.toFixed(2),
            unit: cleanUnit,
            categoryId: categoryId || null,
            description: description ? String(description).trim() : null,
            barcode: cleanBarcode,
            qrCode,
            purchasePrice: Number(purchasePrice).toFixed(2),
            sellingPrice: Number(sellingPrice).toFixed(2),
          })
          .returning();

        await tx
          .insert(productBarcodes)
          .values({
            productId: product.id,
            barcode: cleanBarcode,
            label: 'Primary EAN-13',
          })
          .onConflictDoNothing();

        const branchRows = await tx.select().from(branches);
        const variantList =
          Array.isArray(variants) && variants.length > 0
            ? variants
            : [{ size: 'Standard Pack', colour: cleanUnit }];

        const createdVariants = [];
        for (let idx = 0; idx < variantList.length; idx++) {
          const v = variantList[idx];
          const sku =
            v.sku?.trim() ||
            `REMS-${product.id.slice(0, 4).toUpperCase()}-${String(v.size || 'STD').replace(/\s+/g, '').toUpperCase().slice(0, 5)}-${idx + 1}`;
          const [cv] = await tx
            .insert(productVariants)
            .values({
              productId: product.id,
              size: String(v.size || 'Standard Pack').trim(),
              colour: String(v.colour || cleanUnit).trim(),
              sku,
            })
            .returning();
          createdVariants.push(cv);

          for (const b of branchRows) {
            const qty =
              b.id === initialBranchId
                ? Math.max(0, Math.floor(Number(initialQuantity || 0)))
                : 0;
            await tx.insert(inventory).values({
              branchId: b.id,
              variantId: cv.id,
              quantity: qty,
              reorderLevel: 10,
            });
            if (qty > 0) {
              await tx.insert(stockMovements).values({
                branchId: b.id,
                variantId: cv.id,
                userId: req.dbUser!.id,
                actorEmail: req.dbUser!.email,
                movementType: 'restock',
                quantity: qty,
                reason: 'Initial SKU registration stock',
                referenceNumber: `INIT-${cleanBarcode}`,
                notes: 'Initial SKU registration stock',
              });
            }
          }
        }

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'PRODUCT_CREATED',
          entityType: 'products',
          entityId: product.id,
          details: `Registered ${product.productName} (Barcode: ${cleanBarcode}, Unit: ${cleanUnit}, VAT: ${cleanTax}%)`,
        });

        return { product, variants: createdVariants };
      });

      res.status(201).json(created);
    } catch (error) {
      console.error('Create product failed:', error);
      const msg = error instanceof Error ? error.message : 'Unable to create product.';
      res.status(400).json({ error: msg });
    }
  }
);

app.patch(
  '/api/products/:id',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const productId = String(req.params.id || '').trim();
      if (!productId) {
        res.status(400).json({ error: 'Product ID is required.' });
        return;
      }

      const {
        productName,
        sku,
        brand,
        taxRate,
        unit,
        categoryId,
        description,
        barcode,
        purchasePrice,
        sellingPrice,
      } = req.body ?? {};

      const cleanName = String(productName || '').trim();
      const pPrice = Number(purchasePrice);
      const sPrice = Number(sellingPrice);
      if (
        !cleanName ||
        !Number.isFinite(pPrice) ||
        pPrice < 0 ||
        !Number.isFinite(sPrice) ||
        sPrice < 0
      ) {
        res.status(400).json({
          error: 'Valid product name, non-negative purchase price, and selling price are required.',
        });
        return;
      }

      const [existing] = await db
        .select()
        .from(products)
        .where(eq(products.id, productId))
        .limit(1);

      if (!existing || !existing.isActive) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }

      const nextBarcode = String(barcode || existing.barcode || '').trim() || existing.barcode;
      const nextQr = nextBarcode ? `REMS-QR-${nextBarcode.slice(-6)}` : existing.qrCode;

      const updated = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(products)
          .set({
            productName: cleanName,
            sku: sku !== undefined ? String(sku).trim().toUpperCase() || existing.sku : existing.sku,
            brand: brand !== undefined ? String(brand).trim() || null : existing.brand,
            taxRate:
              taxRate !== undefined && Number.isFinite(Number(taxRate))
                ? Number(taxRate).toFixed(2)
                : existing.taxRate,
            unit: unit !== undefined ? String(unit).trim().toUpperCase() || existing.unit : existing.unit,
            categoryId: categoryId ? String(categoryId).trim() : null,
            description: description ? String(description).trim() : null,
            barcode: nextBarcode,
            qrCode: nextQr,
            purchasePrice: pPrice.toFixed(2),
            sellingPrice: sPrice.toFixed(2),
          })
          .where(eq(products.id, productId))
          .returning();

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'PRODUCT_UPDATED',
          entityType: 'products',
          entityId: productId,
          details: `Updated ${row.productName} (Cost K${row.purchasePrice}, Selling K${row.sellingPrice})`,
        });

        return row;
      });

      res.json({
        product: {
          ...updated,
          taxRate: Number(updated.taxRate),
          purchasePrice: Number(updated.purchasePrice),
          sellingPrice: Number(updated.sellingPrice),
        },
      });
    } catch (error) {
      console.error('Update product failed:', error);
      const msg = error instanceof Error ? error.message : 'Unable to update product.';
      res.status(400).json({ error: msg });
    }
  }
);

app.post(
  '/api/products/:id/barcodes',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const productId = String(req.params.id || '').trim();
      const barcode = String(req.body?.barcode || '').trim();
      const label = String(req.body?.label || 'Alternate Pack Barcode').trim();
      if (!productId || !barcode) {
        res.status(400).json({ error: 'Product ID and barcode value are required.' });
        return;
      }

      const [created] = await db
        .insert(productBarcodes)
        .values({ productId, barcode, label })
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'PRODUCT_BARCODE_ADDED',
        entityType: 'products',
        entityId: productId,
        details: `Added alternate barcode ${barcode} (${label})`,
      });

      res.status(201).json({ barcode: created });
    } catch (error) {
      console.error('Add barcode failed:', error);
      res.status(400).json({ error: 'Barcode already exists or product is invalid.' });
    }
  }
);

app.get(
  '/api/products/scan/:code',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req: AuthRequest, res) => {
    try {
      const canViewPurchasePrice =
        req.dbUser!.roleName === 'admin' || req.dbUser!.roleName === 'manager';

      const code = String(req.params.code || '').trim();
      if (!code) {
        res.status(400).json({ error: 'Scan code is required.' });
        return;
      }

      const barcodeLink = await db
        .select({ productId: productBarcodes.productId })
        .from(productBarcodes)
        .where(eq(productBarcodes.barcode, code))
        .limit(1);

      const matched = await db
        .select({
          productId: products.id,
          productName: products.productName,
          barcode: products.barcode,
          qrCode: products.qrCode,
          unit: products.unit,
          taxRate: products.taxRate,
          sellingPrice: products.sellingPrice,
          purchasePrice: products.purchasePrice,
          imageUrl: products.imageUrl,
          variantId: productVariants.id,
          size: productVariants.size,
          colour: productVariants.colour,
          sku: productVariants.sku,
        })
        .from(productVariants)
        .innerJoin(products, eq(productVariants.productId, products.id))
        .where(
          and(
            eq(products.isActive, true),
            barcodeLink.length > 0
              ? eq(products.id, barcodeLink[0].productId)
              : sql`(${products.barcode} = ${code} OR ${products.qrCode} = ${code} OR ${products.sku} = ${code} OR ${productVariants.sku} = ${code})`
          )
        );

      if (matched.length === 0) {
        res.status(404).json({ error: `No REMS product matches code "${code}".` });
        return;
      }

      const variantIds = matched.map((m) => m.variantId);
      const stockRows = await db
        .select({
          variantId: inventory.variantId,
          branchId: inventory.branchId,
          branchName: branches.branchName,
          quantity: inventory.quantity,
        })
        .from(inventory)
        .innerJoin(branches, eq(inventory.branchId, branches.id))
        .where(inArray(inventory.variantId, variantIds));

      res.json({
        matches: matched.map((m) => ({
          ...m,
          taxRate: Number(m.taxRate),
          sellingPrice: Number(m.sellingPrice),
          purchasePrice: canViewPurchasePrice ? Number(m.purchasePrice) : null,
          stock: stockRows.filter((s) => s.variantId === m.variantId),
        })),
      });
    } catch (error) {
      console.error('Scan lookup failed:', error);
      res.status(500).json({ error: 'Barcode/QR lookup failed.' });
    }
  }
);

app.delete(
  '/api/products/:id',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const productId = String(req.params.id || '').trim();
      if (!productId) {
        res.status(400).json({ error: 'Product ID is required.' });
        return;
      }

      const outcome = await db.transaction(async (tx) => {
        const [prod] = await tx
          .select()
          .from(products)
          .where(eq(products.id, productId))
          .limit(1);
        if (!prod) {
          return { notFound: true as const };
        }

        const varRows = await tx
          .select({ id: productVariants.id })
          .from(productVariants)
          .where(eq(productVariants.productId, productId));
        const variantIds = varRows.map((v) => v.id);

        const linkedOrderItems =
          variantIds.length > 0
            ? await tx
                .select({ id: orderItems.id })
                .from(orderItems)
                .where(inArray(orderItems.variantId, variantIds))
                .limit(1)
            : [];

        if (linkedOrderItems.length > 0) {
          await tx
            .update(products)
            .set({ isActive: false })
            .where(eq(products.id, productId));

          await tx.insert(auditLogs).values({
            userId: req.dbUser!.id,
            userEmail: req.dbUser!.email,
            action: 'PRODUCT_ARCHIVED',
            entityType: 'products',
            entityId: productId,
            details: `Archived ${prod.productName} (historical orders preserved)`,
          });

          return { notFound: false as const, archived: true, productName: prod.productName };
        }

        if (variantIds.length > 0) {
          await tx
            .delete(stockMovements)
            .where(inArray(stockMovements.variantId, variantIds));
        }

        await tx.delete(products).where(eq(products.id, productId));

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'PRODUCT_DELETED',
          entityType: 'products',
          entityId: productId,
          details: `Deleted ${prod.productName}`,
        });

        return { notFound: false as const, archived: false, productName: prod.productName };
      });

      if (outcome.notFound) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }

      res.json({
        deleted: true,
        archived: outcome.archived,
        message: outcome.archived
          ? `"${outcome.productName}" removed from active catalogue (sales history preserved).`
          : `"${outcome.productName}" permanently deleted.`,
      });
    } catch (error) {
      console.error('Delete product failed:', error);
      res.status(400).json({ error: 'Unable to delete product.' });
    }
  }
);

app.get(
  '/api/inventory',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req: AuthRequest, res) => {
    try {
      const canViewPurchasePrice =
        req.dbUser!.roleName === 'admin' || req.dbUser!.roleName === 'manager';

      const branchId =
        typeof req.query.branchId === 'string' && req.query.branchId !== 'all'
          ? req.query.branchId
          : undefined;

      const [invRows, movements, activeProductCounts, receivedRows, invAuditRows] = await Promise.all([
        db
          .select({
            id: inventory.id,
            branchId: inventory.branchId,
            branchName: branches.branchName,
            branchCode: branches.branchCode,
            variantId: inventory.variantId,
            quantity: inventory.quantity,
            reorderLevel: inventory.reorderLevel,
            updatedAt: inventory.updatedAt,
            sku: productVariants.sku,
            size: productVariants.size,
            colour: productVariants.colour,
            productId: products.id,
            productName: products.productName,
            barcode: products.barcode,
            purchasePrice: products.purchasePrice,
            sellingPrice: products.sellingPrice,
          })
          .from(inventory)
          .innerJoin(branches, eq(inventory.branchId, branches.id))
          .innerJoin(productVariants, eq(inventory.variantId, productVariants.id))
          .innerJoin(products, eq(productVariants.productId, products.id))
          .where(
            branchId
              ? and(eq(inventory.branchId, branchId), eq(products.isActive, true))
              : eq(products.isActive, true)
          )
          .orderBy(branches.branchName, products.productName),
        db
          .select({
            id: stockMovements.id,
            branchName: branches.branchName,
            productName: products.productName,
            sku: productVariants.sku,
            movementType: stockMovements.movementType,
            quantity: stockMovements.quantity,
            reason: stockMovements.reason,
            actorEmail: stockMovements.actorEmail,
            referenceNumber: stockMovements.referenceNumber,
            notes: stockMovements.notes,
            createdAt: stockMovements.createdAt,
          })
          .from(stockMovements)
          .innerJoin(branches, eq(stockMovements.branchId, branches.id))
          .innerJoin(productVariants, eq(stockMovements.variantId, productVariants.id))
          .innerJoin(products, eq(productVariants.productId, products.id))
          .where(branchId ? eq(stockMovements.branchId, branchId) : undefined)
          .orderBy(desc(stockMovements.createdAt))
          .limit(35),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(products)
          .where(eq(products.isActive, true)),
        db
          .select({ total: sql<number>`coalesce(sum(${stockMovements.quantity}), 0)::int` })
          .from(stockMovements)
          .where(
            branchId
              ? and(
                  eq(stockMovements.branchId, branchId),
                  inArray(stockMovements.movementType, ['restock', 'purchase', 'transfer_in'])
                )
              : inArray(stockMovements.movementType, ['restock', 'purchase', 'transfer_in'])
          ),
        canViewPurchasePrice
          ? db
              .select({
                id: auditLogs.id,
                userEmail: auditLogs.userEmail,
                action: auditLogs.action,
                entityType: auditLogs.entityType,
                details: auditLogs.details,
                createdAt: auditLogs.createdAt,
              })
              .from(auditLogs)
              .where(inArray(auditLogs.entityType, ['products', 'inventory', 'stock_movements']))
              .orderBy(desc(auditLogs.createdAt))
              .limit(25)
          : Promise.resolve([]),
      ]);

      const lowStockCount = invRows.filter((r) => r.quantity <= r.reorderLevel).length;
      const totalRemainingUnits = invRows.reduce((s, r) => s + r.quantity, 0);
      const retailValueZmw = Number(
        invRows.reduce((s, r) => s + r.quantity * Number(r.sellingPrice), 0).toFixed(2)
      );
      const stockValueZmw = canViewPurchasePrice
        ? Number(invRows.reduce((s, r) => s + r.quantity * Number(r.purchasePrice), 0).toFixed(2))
        : null;

      res.json({
        inventory: invRows.map((r) => ({
          ...r,
          purchasePrice: canViewPurchasePrice ? Number(r.purchasePrice) : null,
          sellingPrice: Number(r.sellingPrice),
        })),
        movements,
        summary: {
          totalProducts: Number(activeProductCounts[0]?.count ?? 0),
          lowStockCount,
          stockReceivedUnits: Number(receivedRows[0]?.total ?? 0),
          totalRemainingUnits,
          stockValueZmw,
          retailValueZmw,
          canViewPurchasePrice,
        },
        auditLogs: invAuditRows,
      });
    } catch (error) {
      console.error('Inventory load failed:', error);
      res.status(500).json({ error: 'Unable to load inventory.' });
    }
  }
);

app.post(
  '/api/inventory/restock',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const { branchId, variantId, quantity, notes, reason } = req.body ?? {};
      const qty = Math.floor(Number(quantity));
      if (!branchId || !variantId || !Number.isFinite(qty) || qty <= 0) {
        res.status(400).json({ error: 'Valid branch, variant, and positive quantity required.' });
        return;
      }
      const cleanReason =
        String(reason || notes || 'Branch stock replenishment').trim();

      const updated = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(inventory)
          .values({
            branchId,
            variantId,
            quantity: qty,
            reorderLevel: 10,
          })
          .onConflictDoUpdate({
            target: [inventory.branchId, inventory.variantId],
            set: {
              quantity: sql`${inventory.quantity} + ${qty}`,
              updatedAt: new Date(),
            },
          })
          .returning();

        const ref = `RST-${Date.now().toString().slice(-6)}`;
        await tx.insert(stockMovements).values({
          branchId,
          variantId,
          userId: req.dbUser!.id,
          actorEmail: req.dbUser!.email,
          movementType: 'restock',
          quantity: qty,
          reason: cleanReason,
          referenceNumber: ref,
          notes: notes ? String(notes).trim() : cleanReason,
        });

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'STOCK_RESTOCKED',
          entityType: 'inventory',
          entityId: row.id,
          details: `Added +${qty} units (${ref}) · Reason: ${cleanReason}`,
        });

        return row;
      });

      res.json({ inventory: updated });
    } catch (error) {
      console.error('Restock failed:', error);
      res.status(400).json({ error: 'Failed to restock inventory.' });
    }
  }
);

app.patch(
  '/api/inventory/:id/adjust',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const invId = String(req.params.id || '').trim();
      const { quantity, reorderLevel, notes, reason } = req.body ?? {};
      const nextQty = Math.floor(Number(quantity));
      const nextReorder =
        reorderLevel !== undefined && reorderLevel !== ''
          ? Math.floor(Number(reorderLevel))
          : undefined;
      const cleanReason = String(reason || notes || '').trim();

      if (!invId || !Number.isFinite(nextQty) || nextQty < 0) {
        res.status(400).json({ error: 'Valid inventory ID and non-negative quantity required.' });
        return;
      }
      if (!cleanReason) {
        res.status(400).json({ error: 'A movement reason is required for stock adjustments.' });
        return;
      }
      if (nextReorder !== undefined && (!Number.isFinite(nextReorder) || nextReorder < 0)) {
        res.status(400).json({ error: 'Reorder level must be zero or positive.' });
        return;
      }

      const outcome = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(inventory)
          .where(eq(inventory.id, invId))
          .limit(1);

        if (!existing) {
          return { notFound: true as const };
        }

        const delta = nextQty - existing.quantity;
        const finalReorder = nextReorder ?? existing.reorderLevel;

        const [updated] = await tx
          .update(inventory)
          .set({
            quantity: nextQty,
            reorderLevel: finalReorder,
            updatedAt: new Date(),
          })
          .where(eq(inventory.id, invId))
          .returning();

        const ref = `ADJ-${Date.now().toString().slice(-6)}`;
        if (delta !== 0) {
          await tx.insert(stockMovements).values({
            branchId: existing.branchId,
            variantId: existing.variantId,
            userId: req.dbUser!.id,
            actorEmail: req.dbUser!.email,
            movementType: 'adjustment',
            quantity: delta,
            reason: cleanReason,
            referenceNumber: ref,
            notes: cleanReason,
          });
        }

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'STOCK_ADJUSTED',
          entityType: 'inventory',
          entityId: invId,
          details: `Adjusted quantity from ${existing.quantity} to ${nextQty} (${delta >= 0 ? `+${delta}` : delta}), reorder ${finalReorder} · Reason: ${cleanReason}`,
        });

        if (nextQty <= finalReorder) {
          await checkLowStockAndNotify(tx, {
            branchId: existing.branchId,
            variantIds: [existing.variantId],
          });
        }

        return { notFound: false as const, updated, delta };
      });

      if (outcome.notFound) {
        res.status(404).json({ error: 'Inventory record not found.' });
        return;
      }

      res.json({ inventory: outcome.updated, delta: outcome.delta });
    } catch (error) {
      console.error('Stock adjust failed:', error);
      res.status(400).json({ error: 'Failed to adjust inventory quantity.' });
    }
  }
);

app.post(
  '/api/inventory/report',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req: AuthRequest, res) => {
    try {
      const canViewPurchasePrice =
        req.dbUser!.roleName === 'admin' || req.dbUser!.roleName === 'manager';

      const rawBranchId =
        typeof req.body?.branchId === 'string' && req.body.branchId !== 'all'
          ? req.body.branchId.trim()
          : undefined;
      const archive = req.body?.archive !== false;

      const [invRows, activeProductCounts, receivedRows, branchRow] = await Promise.all([
        db
          .select({
            branchName: branches.branchName,
            productName: products.productName,
            sku: productVariants.sku,
            size: productVariants.size,
            colour: productVariants.colour,
            barcode: products.barcode,
            quantity: inventory.quantity,
            reorderLevel: inventory.reorderLevel,
            purchasePrice: products.purchasePrice,
            sellingPrice: products.sellingPrice,
          })
          .from(inventory)
          .innerJoin(branches, eq(inventory.branchId, branches.id))
          .innerJoin(productVariants, eq(inventory.variantId, productVariants.id))
          .innerJoin(products, eq(productVariants.productId, products.id))
          .where(
            rawBranchId
              ? and(eq(inventory.branchId, rawBranchId), eq(products.isActive, true))
              : eq(products.isActive, true)
          )
          .orderBy(branches.branchName, products.productName),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(products)
          .where(eq(products.isActive, true)),
        db
          .select({ total: sql<number>`coalesce(sum(${stockMovements.quantity}), 0)::int` })
          .from(stockMovements)
          .where(
            rawBranchId
              ? and(
                  eq(stockMovements.branchId, rawBranchId),
                  inArray(stockMovements.movementType, ['restock', 'purchase', 'transfer_in'])
                )
              : inArray(stockMovements.movementType, ['restock', 'purchase', 'transfer_in'])
          ),
        rawBranchId
          ? db
              .select({ branchName: branches.branchName })
              .from(branches)
              .where(eq(branches.id, rawBranchId))
              .limit(1)
          : Promise.resolve([]),
      ]);

      const totalUnits = invRows.reduce((s, r) => s + r.quantity, 0);
      const lowStockCount = invRows.filter((r) => r.quantity <= r.reorderLevel).length;
      const stockCostValueZmw = canViewPurchasePrice
        ? Number(invRows.reduce((s, r) => s + r.quantity * Number(r.purchasePrice), 0).toFixed(2))
        : null;
      const retailValueZmw = Number(
        invRows.reduce((s, r) => s + r.quantity * Number(r.sellingPrice), 0).toFixed(2)
      );

      const report = {
        reportType: canViewPurchasePrice
          ? ('full_inventory_valuation' as const)
          : ('staff_stock_quantities' as const),
        title: canViewPurchasePrice
          ? 'REMS Full Inventory & Valuation Report'
          : 'REMS Branch Stock Quantities Report (Staff Limited)',
        generatedAt: new Date().toISOString(),
        generatedBy: req.dbUser!.fullName,
        roleName: req.dbUser!.roleName,
        branchScope: branchRow[0]?.branchName || 'All Zambia Branches',
        canViewPurchasePrice,
        metrics: {
          totalProducts: Number(activeProductCounts[0]?.count ?? 0),
          totalUnits,
          lowStockCount,
          stockReceivedUnits: Number(receivedRows[0]?.total ?? 0),
          stockCostValueZmw,
          retailValueZmw,
        },
        rows: invRows.map((r) => {
          const pPrice = canViewPurchasePrice ? Number(r.purchasePrice) : null;
          const sPrice = Number(r.sellingPrice);
          return {
            branchName: r.branchName,
            productName: r.productName,
            sku: r.sku,
            size: r.size,
            colour: r.colour,
            barcode: r.barcode,
            quantity: r.quantity,
            reorderLevel: r.reorderLevel,
            status: r.quantity <= r.reorderLevel ? ('Low Stock' as const) : ('Healthy' as const),
            purchasePrice: pPrice,
            sellingPrice: sPrice,
            costValuationZmw:
              pPrice !== null ? Number((r.quantity * pPrice).toFixed(2)) : null,
            retailValuationZmw: Number((r.quantity * sPrice).toFixed(2)),
          };
        }),
      };

      if (canViewPurchasePrice && archive) {
        await db.insert(reports).values({
          branchId: rawBranchId || null,
          reportType: 'stock_valuation',
          title: `${report.title} (${report.branchScope})`,
          generatedBy: req.dbUser!.email,
          summaryJson: report.metrics as Record<string, unknown>,
        });
        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'INVENTORY_REPORT_GENERATED',
          entityType: 'inventory',
          entityId: rawBranchId || 'all',
          details: `Generated full inventory valuation report (${report.branchScope})`,
        });
      } else {
        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'STAFF_INVENTORY_REPORT_VIEWED',
          entityType: 'inventory',
          entityId: rawBranchId || 'all',
          details: `Viewed limited stock quantities report (${report.branchScope})`,
        });
      }

      res.json({ report });
    } catch (error) {
      console.error('Inventory report generation failed:', error);
      res.status(500).json({ error: 'Unable to generate inventory report.' });
    }
  }
);

app.post(
  '/api/inventory/transfer',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const { fromBranchId, toBranchId, variantId, quantity, notes, reason } = req.body ?? {};
      const qty = Math.floor(Number(quantity));
      if (
        !fromBranchId ||
        !toBranchId ||
        fromBranchId === toBranchId ||
        !variantId ||
        !Number.isFinite(qty) ||
        qty <= 0
      ) {
        res.status(400).json({
          error: 'Source branch, distinct destination branch, variant, and positive quantity are required.',
        });
        return;
      }
      const cleanReason = String(reason || notes || 'Warehouse / Inter-branch transfer').trim();

      const result = await db.transaction(async (tx) => {
        const decremented = await tx
          .update(inventory)
          .set({
            quantity: sql`${inventory.quantity} - ${qty}`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(inventory.branchId, fromBranchId),
              eq(inventory.variantId, variantId),
              sql`${inventory.quantity} >= ${qty}`
            )
          )
          .returning();

        if (decremented.length === 0) {
          throw new Error('Insufficient stock in source branch for this transfer.');
        }

        const [incremented] = await tx
          .insert(inventory)
          .values({
            branchId: toBranchId,
            variantId,
            quantity: qty,
            reorderLevel: 10,
          })
          .onConflictDoUpdate({
            target: [inventory.branchId, inventory.variantId],
            set: {
              quantity: sql`${inventory.quantity} + ${qty}`,
              updatedAt: new Date(),
            },
          })
          .returning();

        const ref = `TRF-${Date.now().toString().slice(-6)}`;
        await tx.insert(stockMovements).values([
          {
            branchId: fromBranchId,
            variantId,
            userId: req.dbUser!.id,
            actorEmail: req.dbUser!.email,
            movementType: 'transfer_out',
            quantity: -qty,
            reason: cleanReason,
            referenceNumber: ref,
            notes: cleanReason,
          },
          {
            branchId: toBranchId,
            variantId,
            userId: req.dbUser!.id,
            actorEmail: req.dbUser!.email,
            movementType: 'transfer_in',
            quantity: qty,
            reason: cleanReason,
            referenceNumber: ref,
            notes: cleanReason,
          },
        ]);

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'INTERBRANCH_TRANSFER',
          entityType: 'stock_movements',
          entityId: ref,
          details: `Transferred ${qty} units (${ref}) · Reason: ${cleanReason}`,
        });

        return { referenceNumber: ref, source: decremented[0], destination: incremented };
      });

      res.json(result);
    } catch (error) {
      console.error('Branch transfer failed:', error);
      const msg = error instanceof Error ? error.message : 'Stock transfer failed.';
      res.status(400).json({ error: msg });
    }
  }
);

app.get(
  '/api/orders',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req, res) => {
    try {
      const branchId =
        typeof req.query.branchId === 'string' && req.query.branchId !== 'all'
          ? req.query.branchId
          : undefined;

      const orderRows = await db
        .select({
          id: orders.id,
          orderNumber: orders.orderNumber,
          channel: orders.channel,
          orderStatus: orders.orderStatus,
          discountAmount: orders.discountAmount,
          totalAmount: orders.totalAmount,
          amountPaid: orders.amountPaid,
          clientSyncId: orders.clientSyncId,
          createdAt: orders.createdAt,
          branchId: orders.branchId,
          branchName: branches.branchName,
          customerName: customers.fullName,
          customerPhone: customers.phone,
          customerCity: customers.city,
          deliveryStatus: deliveries.deliveryStatus,
          trackingNumber: deliveries.trackingNumber,
        })
        .from(orders)
        .innerJoin(branches, eq(orders.branchId, branches.id))
        .innerJoin(customers, eq(orders.customerId, customers.id))
        .leftJoin(deliveries, eq(orders.id, deliveries.orderId))
        .where(branchId ? eq(orders.branchId, branchId) : undefined)
        .orderBy(desc(orders.createdAt));

      const orderIds = orderRows.map((o) => o.id);
      const [itemRows, payRows] =
        orderIds.length > 0
          ? await Promise.all([
              db
                .select({
                  orderId: orderItems.orderId,
                  productName: products.productName,
                  size: productVariants.size,
                  colour: productVariants.colour,
                  sku: productVariants.sku,
                  quantity: orderItems.quantity,
                  unitPrice: orderItems.unitPrice,
                  subtotal: orderItems.subtotal,
                })
                .from(orderItems)
                .innerJoin(productVariants, eq(orderItems.variantId, productVariants.id))
                .innerJoin(products, eq(productVariants.productId, products.id))
                .where(inArray(orderItems.orderId, orderIds)),
              db
                .select()
                .from(payments)
                .where(inArray(payments.orderId, orderIds)),
            ])
          : [[], []];

      res.json({
        orders: orderRows.map((o) => ({
          ...o,
          discountAmount: Number(o.discountAmount),
          totalAmount: Number(o.totalAmount),
          amountPaid: Number(o.amountPaid),
          items: itemRows.filter((i) => i.orderId === o.id),
          payments: payRows
            .filter((p) => p.orderId === o.id)
            .map((p) => ({ ...p, amount: Number(p.amount) })),
        })),
      });
    } catch (error) {
      console.error('Orders load failed:', error);
      res.status(500).json({ error: 'Unable to load orders.' });
    }
  }
);

app.post(
  '/api/orders',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req: AuthRequest, res) => {
    try {
      const {
        branchId,
        customerFullName,
        customerPhone,
        customerEmail,
        customerAddress,
        channel,
        paymentMethod,
        paymentStatus,
        providerConfirmed,
        discountAmount,
        amountPaid,
        paymentReference,
        clientSyncId,
        items,
      } = req.body ?? {};

      if (!branchId || !Array.isArray(items) || !items.length) {
        res.status(400).json({ error: 'Branch and at least one item are required.' });
        return;
      }

      const requestedDiscount = Number(discountAmount || 0);
      const canApplyDiscounts =
        req.dbUser!.roleName === 'admin' || req.dbUser!.roleName === 'manager';
      if (requestedDiscount > 0 && !canApplyDiscounts) {
        res.status(403).json({
          error: 'Cashiers cannot apply discounts without Manager or Admin permission.',
        });
        return;
      }

      const result = await createOrderTransaction({
        branchId,
        customerFullName: String(customerFullName || 'Walk-in Customer'),
        customerPhone: String(customerPhone || '+260 970 000 000'),
        customerEmail: customerEmail ? String(customerEmail) : undefined,
        customerAddress: customerAddress ? String(customerAddress) : undefined,
        channel: channel === 'mobile_offline' ? 'mobile_offline' : 'pos',
        paymentMethod: String(paymentMethod || 'Cash'),
        paymentStatus:
          paymentStatus === 'deposit'
            ? 'deposit'
            : paymentStatus === 'pending'
              ? 'pending'
              : 'paid',
        providerConfirmed: providerConfirmed === true,
        discountAmount: canApplyDiscounts ? requestedDiscount : 0,
        amountPaid: amountPaid !== undefined ? Number(amountPaid) : undefined,
        paymentReference: paymentReference ? String(paymentReference) : undefined,
        clientSyncId: clientSyncId ? String(clientSyncId) : undefined,
        items,
        actorEmail: req.dbUser!.email,
        actorUserId: req.dbUser!.id,
      });

      res.status(201).json(result);
    } catch (error) {
      console.error('POS order failed:', error);
      const msg = error instanceof Error ? error.message : 'Unable to record sale.';
      res.status(400).json({ error: msg });
    }
  }
);

app.post(
  '/api/orders/sync-offline',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req: AuthRequest, res) => {
    try {
      const { transactions, deviceLabel } = req.body ?? {};
      if (!Array.isArray(transactions) || transactions.length === 0) {
        res.status(400).json({ error: 'Provide at least one offline transaction to sync.' });
        return;
      }

      const results = [];
      for (const txItem of transactions) {
        const syncId = String(txItem.clientSyncId || `OFF-${Date.now()}`);
        try {
          const r = await createOrderTransaction({
            branchId: txItem.branchId,
            customerFullName: String(txItem.customerFullName || 'Offline Counter Sale'),
            customerPhone: String(txItem.customerPhone || '+260 970 000 000'),
            channel: 'mobile_offline',
            paymentMethod: String(txItem.paymentMethod || 'Cash'),
            paymentStatus: txItem.paymentStatus === 'deposit' ? 'deposit' : 'paid',
            providerConfirmed: txItem.providerConfirmed === true,
            clientSyncId: syncId,
            items: txItem.items,
            actorEmail: req.dbUser!.email,
            actorUserId: req.dbUser!.id,
          });

          await db.insert(syncLogs).values({
            branchId: txItem.branchId || null,
            clientSyncId: syncId,
            deviceLabel: String(deviceLabel || 'POS Offline Queue'),
            recordsCount: Array.isArray(txItem.items) ? txItem.items.length : 1,
            status: r.duplicatePrevented ? 'DUPLICATE_PREVENTED' : 'SYNCED',
            notes: r.duplicatePrevented
              ? `Duplicate prevented for ${syncId}`
              : `Synced offline order (${txItem.paymentMethod || 'Cash'})`,
          });

          results.push({ clientSyncId: syncId, ok: true, ...r });
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : 'Sync failed';
          await db.insert(syncLogs).values({
            branchId: txItem.branchId || null,
            clientSyncId: syncId,
            deviceLabel: String(deviceLabel || 'POS Offline Queue'),
            recordsCount: Array.isArray(txItem.items) ? txItem.items.length : 1,
            status: 'FAILED',
            notes: errMsg.slice(0, 180),
          });
          results.push({
            clientSyncId: syncId,
            ok: false,
            error: errMsg,
          });
        }
      }

      res.json({ results });
    } catch (error) {
      console.error('Offline sync failed:', error);
      res.status(500).json({ error: 'Offline batch synchronization failed.' });
    }
  }
);

app.post(
  '/api/payments/:id/confirm',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req: AuthRequest, res) => {
    try {
      const paymentId = String(req.params.id || '').trim();
      const { action, providerReference } = req.body ?? {};
      const isFailure = action === 'fail';

      const result = await db.transaction(async (tx) => {
        const [pay] = await tx
          .select()
          .from(payments)
          .where(eq(payments.id, paymentId))
          .limit(1);
        if (!pay) {
          return { notFound: true as const };
        }

        const [order] = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, pay.orderId))
          .limit(1);
        if (!order) {
          return { notFound: true as const };
        }

        const nextProviderStatus = isFailure ? 'FAILED' : 'CONFIRMED';
        const nextPayStatus = isFailure ? 'failed' : 'paid';
        const nextRef =
          String(providerReference || '').trim() || pay.referenceNumber;

        const [updatedPayment] = await tx
          .update(payments)
          .set({
            providerConfirmed: !isFailure,
            providerStatus: nextProviderStatus,
            paymentStatus: nextPayStatus,
            referenceNumber: nextRef,
            confirmedAt: new Date(),
          })
          .where(eq(payments.id, paymentId))
          .returning();

        let nextAmountPaid = Number(order.amountPaid);
        let nextOrderStatus = order.orderStatus;

        if (!isFailure) {
          nextAmountPaid = Math.min(
            Number(order.totalAmount),
            Number(order.amountPaid) + Number(pay.amount)
          );
          if (nextAmountPaid >= Number(order.totalAmount) && order.orderStatus === 'pending') {
            nextOrderStatus = 'processing';
          }
          await tx
            .update(deliveries)
            .set({ deliveryStatus: 'delivered', updatedAt: new Date() })
            .where(eq(deliveries.orderId, order.id));
        }

        const [updatedOrder] = await tx
          .update(orders)
          .set({
            amountPaid: nextAmountPaid.toFixed(2),
            orderStatus: nextOrderStatus,
          })
          .where(eq(orders.id, order.id))
          .returning();

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: isFailure
            ? 'PAYMENT_PROVIDER_FAILED'
            : 'PAYMENT_PROVIDER_CONFIRMED',
          entityType: 'payments',
          entityId: paymentId,
          details: `${order.orderNumber} · ${pay.paymentMethod} K${Number(pay.amount).toFixed(2)} -> ${nextProviderStatus} (${nextRef || 'No Ref'})`,
        });

        const [cust] = await tx
          .select()
          .from(customers)
          .where(eq(customers.id, order.customerId))
          .limit(1);

        if (isFailure) {
          await dispatchAutoNotification(tx, {
            ruleKey: 'payment_confirmation',
            branchId: order.branchId,
            orderId: order.id,
            paymentId,
            customerId: order.customerId,
            eventType: 'payment_failed',
            severity: 'danger',
            badgeLabel: 'Failed',
            recipientType: 'admin',
            recipientLabel: 'Administrator & Customer',
            recipientContact: cust?.phone ?? null,
            preferredChannel: 'sms',
            title: 'Payment failed',
            message: `${pay.paymentMethod} payment of K${Number(pay.amount).toFixed(2)} failed for ${order.orderNumber}.`,
            metadata: {
              orderNumber: order.orderNumber,
              paymentMethod: pay.paymentMethod,
              whatsappPreview: formatWhatsAppCustomerMessage({
                orderNumber: order.orderNumber,
                amount: Number(pay.amount),
                paymentStatusLabel: 'FAILED',
                paymentMethod: pay.paymentMethod,
                customerName: cust?.fullName,
              }),
            },
          });

          const priorFailures = await tx
            .select({ id: payments.id })
            .from(payments)
            .where(and(eq(payments.orderId, order.id), eq(payments.providerStatus, 'FAILED')));

          if (priorFailures.length >= 2) {
            await dispatchAutoNotification(tx, {
              ruleKey: 'suspicious_payment',
              branchId: order.branchId,
              orderId: order.id,
              paymentId,
              customerId: order.customerId,
              eventType: 'suspicious_payment',
              severity: 'danger',
              badgeLabel: 'Alert',
              recipientType: 'admin',
              recipientLabel: 'Administrator',
              preferredChannel: 'website',
              title: 'Suspicious payment activity',
              message: `Multiple failed payment retries detected on ${order.orderNumber} (${pay.paymentMethod}). Review immediately.`,
              metadata: { orderNumber: order.orderNumber, failedCount: priorFailures.length },
            });
          }
        } else {
          const waPreview = formatWhatsAppCustomerMessage({
            orderNumber: order.orderNumber,
            amount: Number(pay.amount),
            paymentStatusLabel:
              nextAmountPaid >= Number(order.totalAmount) ? 'PAID' : 'PARTIAL',
            paymentMethod: pay.paymentMethod,
            customerName: cust?.fullName,
          });
          await dispatchAutoNotification(tx, {
            ruleKey: 'payment_confirmation',
            branchId: order.branchId,
            orderId: order.id,
            paymentId,
            customerId: order.customerId,
            eventType: 'payment_confirmed',
            severity: 'success',
            badgeLabel: 'Success',
            recipientType: 'customer',
            recipientLabel: `${cust?.fullName || 'Customer'} & Administrator`,
            recipientContact: cust?.phone ?? null,
            preferredChannel: 'whatsapp',
            title: 'Payment successful',
            message: `K${Number(pay.amount).toFixed(2)} received through ${pay.paymentMethod} for ${order.orderNumber}.`,
            metadata: {
              orderNumber: order.orderNumber,
              paymentMethod: pay.paymentMethod,
              whatsappPreview: waPreview,
            },
          });
          await dispatchAutoNotification(tx, {
            ruleKey: 'payment_confirmation',
            branchId: order.branchId,
            orderId: order.id,
            paymentId,
            customerId: order.customerId,
            eventType: 'receipt_generated',
            severity: 'success',
            badgeLabel: 'Success',
            recipientType: 'customer',
            recipientLabel: cust?.fullName || 'Customer',
            recipientContact: cust?.email || cust?.phone || null,
            preferredChannel: 'email',
            title: 'Receipt generated',
            message: `Payment receipt for ${order.orderNumber} is ready for the customer.`,
            metadata: { orderNumber: order.orderNumber },
          });
        }

        return {
          notFound: false as const,
          payment: { ...updatedPayment, amount: Number(updatedPayment.amount) },
          order: updatedOrder,
        };
      });

      if (result.notFound) {
        res.status(404).json({ error: 'Payment record not found.' });
        return;
      }

      res.json(result);
    } catch (error) {
      console.error('Payment confirmation failed:', error);
      res.status(400).json({ error: 'Unable to update electronic payment confirmation.' });
    }
  }
);

app.patch(
  '/api/orders/:id/status',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req: AuthRequest, res) => {
    try {
      const orderId = String(req.params.id);
      const { orderStatus, deliveryStatus } = req.body ?? {};

      const [updated] = await db
        .update(orders)
        .set({ orderStatus: String(orderStatus || 'processing') })
        .where(eq(orders.id, orderId))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      let trackingNumber = `TRK-${updated.orderNumber}`;
      if (deliveryStatus) {
        const [del] = await db
          .update(deliveries)
          .set({ deliveryStatus: String(deliveryStatus), updatedAt: new Date() })
          .where(eq(deliveries.orderId, orderId))
          .returning();
        if (del?.trackingNumber) trackingNumber = del.trackingNumber;
      }

      const [cust] = await db
        .select()
        .from(customers)
        .where(eq(customers.id, updated.customerId))
        .limit(1);

      if (updated.orderStatus === 'dispatched' || deliveryStatus === 'in_transit') {
        await dispatchAutoNotification(db, {
          ruleKey: 'order_dispatched',
          branchId: updated.branchId,
          orderId: updated.id,
          customerId: updated.customerId,
          eventType: 'order_dispatched',
          severity: 'info',
          badgeLabel: 'New',
          recipientType: 'customer',
          recipientLabel: cust?.fullName || 'Customer',
          recipientContact: cust?.phone ?? null,
          preferredChannel: 'whatsapp',
          title: 'Order dispatched',
          message: `Order ${updated.orderNumber} has been dispatched (Tracking: ${trackingNumber}).`,
          metadata: { orderNumber: updated.orderNumber, trackingNumber },
        });
      } else if (updated.orderStatus === 'delivered' || deliveryStatus === 'delivered') {
        await dispatchAutoNotification(db, {
          ruleKey: 'delivery_completed',
          branchId: updated.branchId,
          orderId: updated.id,
          customerId: updated.customerId,
          eventType: 'delivery_completed',
          severity: 'success',
          badgeLabel: 'Success',
          recipientType: 'customer',
          recipientLabel: cust?.fullName || 'Customer',
          recipientContact: cust?.phone ?? null,
          preferredChannel: 'whatsapp',
          title: 'Delivery completed',
          message: `Order ${updated.orderNumber} delivery has been completed. Thank you for shopping with us.`,
          metadata: { orderNumber: updated.orderNumber, trackingNumber },
        });
      }

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'ORDER_STATUS_UPDATED',
        entityType: 'orders',
        entityId: orderId,
        details: `${updated.orderNumber} -> order:${updated.orderStatus}${deliveryStatus ? `, delivery:${deliveryStatus}` : ''}`,
      });

      res.json({ order: updated });
    } catch (error) {
      console.error('Status update failed:', error);
      res.status(400).json({ error: 'Failed to update order status.' });
    }
  }
);

app.post(
  '/api/orders/:id/payments',
  requireAuth,
  requireRoles('admin', 'manager', 'staff'),
  async (req: AuthRequest, res) => {
    try {
      const orderId = String(req.params.id);
      const { amount, paymentMethod, referenceNumber } = req.body ?? {};
      const payAmt = Number(amount);
      if (!Number.isFinite(payAmt) || payAmt <= 0) {
        res.status(400).json({ error: 'Payment amount must be greater than zero.' });
        return;
      }

      const result = await db.transaction(async (tx) => {
        const [order] = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, orderId))
          .limit(1);
        if (!order) {
          throw new Error('Order not found.');
        }

        const cleanRef = String(referenceNumber || '').trim();
        if (cleanRef) {
          const dupRows = await tx
            .select()
            .from(payments)
            .where(and(eq(payments.orderId, orderId), eq(payments.referenceNumber, cleanRef)))
            .limit(1);
          if (dupRows.length > 0) {
            await dispatchAutoNotification(tx, {
              ruleKey: 'suspicious_payment',
              branchId: order.branchId,
              orderId: order.id,
              customerId: order.customerId,
              eventType: 'duplicate_payment',
              severity: 'danger',
              badgeLabel: 'Alert',
              recipientType: 'admin',
              recipientLabel: 'Administrator',
              preferredChannel: 'website',
              title: 'Duplicate payment detected',
              message: `Duplicate payment reference "${cleanRef}" blocked on ${order.orderNumber} (K${payAmt.toFixed(2)}).`,
              metadata: { orderNumber: order.orderNumber, referenceNumber: cleanRef },
            });
            return { duplicate: true as const };
          }
        }

        const newPaid = Math.min(
          Number(order.totalAmount),
          Number(order.amountPaid) + payAmt
        );
        const isFullyPaid = newPaid >= Number(order.totalAmount);
        const finalMethod = String(paymentMethod || 'MTN MoMo');

        const [payment] = await tx
          .insert(payments)
          .values({
            orderId,
            paymentMethod: finalMethod,
            amount: payAmt.toFixed(2),
            referenceNumber:
              cleanRef || `PAY-${Math.floor(100000 + Math.random() * 900000)}`,
            paymentStatus: isFullyPaid ? 'paid' : 'deposit',
            providerConfirmed: true,
            providerStatus: 'CONFIRMED',
            confirmedAt: new Date(),
          })
          .returning();

        const [updatedOrder] = await tx
          .update(orders)
          .set({
            amountPaid: newPaid.toFixed(2),
            orderStatus:
              isFullyPaid && order.orderStatus === 'pending'
                ? 'processing'
                : order.orderStatus,
          })
          .where(eq(orders.id, orderId))
          .returning();

        const [cust] = await tx
          .select()
          .from(customers)
          .where(eq(customers.id, order.customerId))
          .limit(1);

        await dispatchAutoNotification(tx, {
          ruleKey: 'payment_confirmation',
          branchId: order.branchId,
          orderId: order.id,
          paymentId: payment.id,
          customerId: order.customerId,
          eventType: 'payment_confirmed',
          severity: 'success',
          badgeLabel: 'Success',
          recipientType: 'customer',
          recipientLabel: `${cust?.fullName || 'Customer'} & Administrator`,
          recipientContact: cust?.phone ?? null,
          preferredChannel: 'whatsapp',
          title: 'Payment successful',
          message: `K${payAmt.toFixed(2)} received through ${finalMethod} for ${order.orderNumber}.`,
          metadata: {
            orderNumber: order.orderNumber,
            paymentMethod: finalMethod,
            whatsappPreview: formatWhatsAppCustomerMessage({
              orderNumber: order.orderNumber,
              amount: payAmt,
              paymentStatusLabel: isFullyPaid ? 'PAID' : 'PARTIAL',
              paymentMethod: finalMethod,
              customerName: cust?.fullName,
            }),
          },
        });

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'PAYMENT_RECORDED',
          entityType: 'payments',
          entityId: payment.id,
          details: `${order.orderNumber} · K${payAmt.toFixed(2)} via ${payment.paymentMethod}`,
        });

        return { duplicate: false as const, payment, order: updatedOrder };
      });

      if (result.duplicate) {
        res.status(409).json({
          error: 'Duplicate payment reference detected. Administrator has been alerted.',
        });
        return;
      }

      res.status(201).json({ payment: result.payment, order: result.order });
    } catch (error) {
      console.error('Payment reconciliation failed:', error);
      const msg = error instanceof Error ? error.message : 'Unable to record payment.';
      res.status(400).json({ error: msg });
    }
  }
);

app.delete(
  '/api/orders/:id',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthRequest, res) => {
    try {
      const orderId = String(req.params.id || '').trim();
      const result = await db.transaction(async (tx) => {
        const [order] = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, orderId))
          .limit(1);
        if (!order) {
          return { notFound: true as const };
        }

        const items = await tx
          .select()
          .from(orderItems)
          .where(eq(orderItems.orderId, orderId));

        for (const item of items) {
          await tx
            .insert(inventory)
            .values({
              branchId: order.branchId,
              variantId: item.variantId,
              quantity: item.quantity,
              reorderLevel: 5,
            })
            .onConflictDoUpdate({
              target: [inventory.branchId, inventory.variantId],
              set: {
                quantity: sql`${inventory.quantity} + ${item.quantity}`,
                updatedAt: new Date(),
              },
            });

          await tx.insert(stockMovements).values({
            branchId: order.branchId,
            variantId: item.variantId,
            movementType: 'adjustment',
            quantity: item.quantity,
            referenceNumber: `VOID-${order.orderNumber}`,
            notes: `Stock restored after order ${order.orderNumber} deletion`,
          });
        }

        await tx.delete(orders).where(eq(orders.id, orderId));

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'ORDER_DELETED',
          entityType: 'orders',
          entityId: orderId,
          details: `Deleted order ${order.orderNumber} (K${Number(order.totalAmount).toFixed(2)}) & restored stock`,
        });

        return { notFound: false as const, orderNumber: order.orderNumber };
      });

      if (result.notFound) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      res.json({ deleted: true, orderNumber: result.orderNumber });
    } catch (error) {
      console.error('Delete order failed:', error);
      res.status(400).json({ error: 'Failed to delete order.' });
    }
  }
);

app.get(
  '/api/finance',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req, res) => {
    try {
      const branchId =
        typeof req.query.branchId === 'string' && req.query.branchId !== 'all'
          ? req.query.branchId
          : undefined;

      const [snapshot, expenseRows, purchaseRows, supplierRows, paymentRows] =
        await Promise.all([
          buildBusinessSnapshot(branchId),
          db
            .select({
              id: expenses.id,
              branchName: branches.branchName,
              category: expenses.category,
              description: expenses.description,
              amount: expenses.amount,
              expenseDate: expenses.expenseDate,
            })
            .from(expenses)
            .innerJoin(branches, eq(expenses.branchId, branches.id))
            .where(branchId ? eq(expenses.branchId, branchId) : undefined)
            .orderBy(desc(expenses.expenseDate)),
          db
            .select({
              id: purchases.id,
              branchName: branches.branchName,
              supplierName: suppliers.supplierName,
              referenceNumber: purchases.referenceNumber,
              totalAmount: purchases.totalAmount,
              status: purchases.status,
              createdAt: purchases.createdAt,
            })
            .from(purchases)
            .innerJoin(branches, eq(purchases.branchId, branches.id))
            .leftJoin(suppliers, eq(purchases.supplierId, suppliers.id))
            .where(branchId ? eq(purchases.branchId, branchId) : undefined)
            .orderBy(desc(purchases.createdAt)),
          db.select().from(suppliers),
          db
            .select({
              id: payments.id,
              orderNumber: orders.orderNumber,
              branchName: branches.branchName,
              paymentMethod: payments.paymentMethod,
              amount: payments.amount,
              referenceNumber: payments.referenceNumber,
              paymentStatus: payments.paymentStatus,
              paidAt: payments.paidAt,
            })
            .from(payments)
            .innerJoin(orders, eq(payments.orderId, orders.id))
            .innerJoin(branches, eq(orders.branchId, branches.id))
            .where(branchId ? eq(orders.branchId, branchId) : undefined)
            .orderBy(desc(payments.paidAt))
            .limit(25),
        ]);

      res.json({
        snapshot,
        expenses: expenseRows.map((e) => ({ ...e, amount: Number(e.amount) })),
        purchases: purchaseRows.map((p) => ({ ...p, totalAmount: Number(p.totalAmount) })),
        suppliers: supplierRows,
        payments: paymentRows.map((p) => ({ ...p, amount: Number(p.amount) })),
      });
    } catch (error) {
      console.error('Finance load failed:', error);
      res.status(500).json({ error: 'Unable to load financial records.' });
    }
  }
);

app.post(
  '/api/expenses',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const { branchId, category, description, amount, expenseDate } = req.body ?? {};
      const amt = Number(amount);
      if (!branchId || !description || !Number.isFinite(amt) || amt <= 0) {
        res.status(400).json({ error: 'Branch, description, and positive amount are required.' });
        return;
      }

      const [expense] = await db
        .insert(expenses)
        .values({
          branchId,
          category: String(category || 'Operations').trim(),
          description: String(description).trim(),
          amount: amt.toFixed(2),
          expenseDate:
            String(expenseDate || '').trim() || new Date().toISOString().slice(0, 10),
        })
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'EXPENSE_LOGGED',
        entityType: 'expenses',
        entityId: expense.id,
        details: `${expense.category}: ${expense.description} (K${amt.toFixed(2)})`,
      });

      res.status(201).json({ expense: { ...expense, amount: Number(expense.amount) } });
    } catch (error) {
      console.error('Create expense failed:', error);
      res.status(400).json({ error: 'Failed to record expense.' });
    }
  }
);

app.delete(
  '/api/expenses/:id',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const expenseId = String(req.params.id || '').trim();
      const [deleted] = await db
        .delete(expenses)
        .where(eq(expenses.id, expenseId))
        .returning();

      if (!deleted) {
        res.status(404).json({ error: 'Expense record not found.' });
        return;
      }

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'EXPENSE_DELETED',
        entityType: 'expenses',
        entityId: expenseId,
        details: `Removed expense: ${deleted.description} (K${Number(deleted.amount).toFixed(2)})`,
      });

      res.json({ deleted: true, id: expenseId });
    } catch (error) {
      console.error('Delete expense failed:', error);
      res.status(400).json({ error: 'Unable to delete expense record.' });
    }
  }
);

app.get(
  '/api/finance/enterprise',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req, res) => {
    try {
      const branchId =
        typeof req.query.branchId === 'string' && req.query.branchId !== 'all'
          ? req.query.branchId
          : undefined;
      const period = typeof req.query.period === 'string' ? req.query.period : 'all';
      const payload = await buildEnterpriseFinancePayload(branchId, period);
      res.json(payload);
    } catch (error) {
      console.error('Enterprise finance query failed:', error);
      res.status(500).json({ error: 'Unable to load enterprise financial statements.' });
    }
  }
);

app.post(
  '/api/finance/equity',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const {
        branchId,
        entryType,
        shareholderName,
        amount,
        accountRail,
        referenceNumber,
        notes,
        entryDate,
      } = req.body ?? {};
      const amt = Number(amount);
      const validTypes = ['SHARE_CAPITAL', 'CAPITAL_INJECTION', 'DRAWINGS', 'DIVIDEND', 'RETAINED_ADJUSTMENT'];
      const cleanType = String(entryType || 'CAPITAL_INJECTION').toUpperCase();
      if (!validTypes.includes(cleanType) || !shareholderName || !Number.isFinite(amt) || amt <= 0) {
        res.status(400).json({ error: 'Valid entry type, shareholder name, and positive amount are required.' });
        return;
      }

      const cleanRef =
        String(referenceNumber || '').trim() ||
        `EQ-${Date.now().toString().slice(-6)}`;

      const [entry] = await db
        .insert(equityTransactions)
        .values({
          branchId: branchId && branchId !== 'all' ? String(branchId) : null,
          entryType: cleanType,
          shareholderName: String(shareholderName).trim(),
          amount: amt.toFixed(2),
          accountRail: String(accountRail || 'Bank Transfer').trim(),
          referenceNumber: cleanRef,
          notes: notes ? String(notes).trim() : null,
          entryDate: String(entryDate || '').trim() || new Date().toISOString().slice(0, 10),
          createdBy: req.dbUser!.email,
        })
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'EQUITY_LEDGER_RECORDED',
        entityType: 'equity_transactions',
        entityId: entry.id,
        details: `${entry.entryType} · ${entry.shareholderName} · K${amt.toFixed(2)} (${entry.accountRail})`,
      });

      res.status(201).json({ entry: { ...entry, amount: Number(entry.amount) } });
    } catch (error) {
      console.error('Create equity entry failed:', error);
      res.status(400).json({ error: 'Failed to record shareholders fund transaction.' });
    }
  }
);

app.delete(
  '/api/finance/equity/:id',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const [deleted] = await db
        .delete(equityTransactions)
        .where(eq(equityTransactions.id, id))
        .returning();
      if (!deleted) {
        res.status(404).json({ error: 'Equity transaction not found.' });
        return;
      }
      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'EQUITY_LEDGER_DELETED',
        entityType: 'equity_transactions',
        entityId: id,
        details: `Deleted ${deleted.entryType} (${deleted.shareholderName}) K${Number(deleted.amount).toFixed(2)}`,
      });
      res.json({ deleted: true, id });
    } catch (error) {
      console.error('Delete equity entry failed:', error);
      res.status(400).json({ error: 'Unable to delete equity entry.' });
    }
  }
);

app.post(
  '/api/finance/loans',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const {
        branchId,
        lenderName,
        loanReference,
        loanType,
        principalAmount,
        interestRateAnnual,
        monthlyInstallment,
        disbursementRail,
        disbursedDate,
        maturityDate,
        notes,
      } = req.body ?? {};
      const principal = Number(principalAmount);
      if (!lenderName || !Number.isFinite(principal) || principal <= 0) {
        res.status(400).json({ error: 'Lender name and positive principal amount are required.' });
        return;
      }

      const ref =
        String(loanReference || '').trim() ||
        `LN-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
      const installment = Number(monthlyInstallment || 0);
      const rate = Number(interestRateAnnual || 0);
      const todayStr = new Date().toISOString().slice(0, 10);

      const [loan] = await db
        .insert(loans)
        .values({
          branchId: branchId && branchId !== 'all' ? String(branchId) : null,
          lenderName: String(lenderName).trim(),
          loanReference: ref,
          loanType: String(loanType || 'TERM_LOAN').toUpperCase(),
          principalAmount: principal.toFixed(2),
          interestRateAnnual: (Number.isFinite(rate) ? rate : 0).toFixed(2),
          outstandingBalance: principal.toFixed(2),
          monthlyInstallment: (Number.isFinite(installment) ? installment : 0).toFixed(2),
          disbursementRail: String(disbursementRail || 'Bank Transfer').trim(),
          disbursedDate: String(disbursedDate || '').trim() || todayStr,
          maturityDate: String(maturityDate || '').trim() || todayStr,
          status: 'ACTIVE',
          notes: notes ? String(notes).trim() : null,
        })
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'LOAN_FACILITY_RECORDED',
        entityType: 'loans',
        entityId: loan.id,
        details: `${loan.lenderName} (${loan.loanReference}) Principal K${principal.toFixed(2)}`,
      });

      res.status(201).json({
        loan: {
          ...loan,
          principalAmount: Number(loan.principalAmount),
          interestRateAnnual: Number(loan.interestRateAnnual),
          outstandingBalance: Number(loan.outstandingBalance),
          monthlyInstallment: Number(loan.monthlyInstallment),
        },
      });
    } catch (error) {
      console.error('Create loan failed:', error);
      res.status(400).json({ error: 'Failed to register business loan.' });
    }
  }
);

app.post(
  '/api/finance/loans/:id/repay',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const loanId = String(req.params.id || '').trim();
      const { principalPaid, interestPaid, paymentRail, referenceNumber, paidDate } = req.body ?? {};
      const principal = Math.max(0, Number(principalPaid || 0));
      const interest = Math.max(0, Number(interestPaid || 0));
      const total = principal + interest;

      if (!Number.isFinite(total) || total <= 0) {
        res.status(400).json({ error: 'Enter positive principal and/or interest repayment amount.' });
        return;
      }

      const outcome = await db.transaction(async (tx) => {
        const [loan] = await tx.select().from(loans).where(eq(loans.id, loanId)).limit(1);
        if (!loan) return { notFound: true as const };

        const currentBal = Number(loan.outstandingBalance);
        const appliedPrincipal = Math.min(principal, currentBal);
        const newBal = Math.max(0, currentBal - appliedPrincipal);
        const ref =
          String(referenceNumber || '').trim() || `LRP-${Date.now().toString().slice(-6)}`;

        const [repayment] = await tx
          .insert(loanRepayments)
          .values({
            loanId,
            principalPaid: appliedPrincipal.toFixed(2),
            interestPaid: interest.toFixed(2),
            totalPaid: (appliedPrincipal + interest).toFixed(2),
            paymentRail: String(paymentRail || 'Bank Transfer').trim(),
            referenceNumber: ref,
            paidDate: String(paidDate || '').trim() || new Date().toISOString().slice(0, 10),
            recordedBy: req.dbUser!.email,
          })
          .returning();

        const [updatedLoan] = await tx
          .update(loans)
          .set({
            outstandingBalance: newBal.toFixed(2),
            status: newBal <= 0.01 ? 'SETTLED' : 'ACTIVE',
          })
          .where(eq(loans.id, loanId))
          .returning();

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'LOAN_REPAYMENT_POSTED',
          entityType: 'loans',
          entityId: loanId,
          details: `${loan.lenderName} repaid K${(appliedPrincipal + interest).toFixed(2)} (Balance K${newBal.toFixed(2)})`,
        });

        return { notFound: false as const, repayment, loan: updatedLoan };
      });

      if (outcome.notFound) {
        res.status(404).json({ error: 'Loan facility not found.' });
        return;
      }

      res.status(201).json(outcome);
    } catch (error) {
      console.error('Loan repayment failed:', error);
      res.status(400).json({ error: 'Unable to record loan repayment.' });
    }
  }
);

app.post(
  '/api/finance/assets',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const {
        branchId,
        assetName,
        category,
        purchaseCost,
        accumulatedDepreciation,
        paymentRail,
        acquiredDate,
      } = req.body ?? {};
      const cost = Number(purchaseCost);
      const dep = Math.max(0, Number(accumulatedDepreciation || 0));
      if (!assetName || !Number.isFinite(cost) || cost <= 0) {
        res.status(400).json({ error: 'Asset name and positive purchase cost are required.' });
        return;
      }

      const [asset] = await db
        .insert(fixedAssets)
        .values({
          branchId: branchId && branchId !== 'all' ? String(branchId) : null,
          assetName: String(assetName).trim(),
          category: String(category || 'Store Fixtures').trim(),
          purchaseCost: cost.toFixed(2),
          accumulatedDepreciation: Math.min(cost, dep).toFixed(2),
          paymentRail: String(paymentRail || 'Bank Transfer').trim(),
          acquiredDate: String(acquiredDate || '').trim() || new Date().toISOString().slice(0, 10),
        })
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'FIXED_ASSET_REGISTERED',
        entityType: 'fixed_assets',
        entityId: asset.id,
        details: `${asset.assetName} (${asset.category}) K${cost.toFixed(2)}`,
      });

      res.status(201).json({ asset });
    } catch (error) {
      console.error('Create fixed asset failed:', error);
      res.status(400).json({ error: 'Failed to register fixed asset.' });
    }
  }
);

app.patch(
  '/api/finance/assets/:id',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const { accumulatedDepreciation } = req.body ?? {};
      const [existing] = await db.select().from(fixedAssets).where(eq(fixedAssets.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Fixed asset not found.' });
        return;
      }
      const nextDep = Math.min(
        Number(existing.purchaseCost),
        Math.max(0, Number(accumulatedDepreciation || 0))
      );
      const [updated] = await db
        .update(fixedAssets)
        .set({ accumulatedDepreciation: nextDep.toFixed(2) })
        .where(eq(fixedAssets.id, id))
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'ASSET_DEPRECIATION_UPDATED',
        entityType: 'fixed_assets',
        entityId: id,
        details: `${existing.assetName} accumulated depreciation set to K${nextDep.toFixed(2)}`,
      });
      res.json({ asset: updated });
    } catch (error) {
      console.error('Update fixed asset failed:', error);
      res.status(400).json({ error: 'Unable to update asset depreciation.' });
    }
  }
);

app.delete(
  '/api/finance/assets/:id',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const [deleted] = await db
        .delete(fixedAssets)
        .where(eq(fixedAssets.id, id))
        .returning();
      if (!deleted) {
        res.status(404).json({ error: 'Fixed asset not found.' });
        return;
      }
      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'FIXED_ASSET_DELETED',
        entityType: 'fixed_assets',
        entityId: id,
        details: `Removed asset ${deleted.assetName}`,
      });
      res.json({ deleted: true, id });
    } catch (error) {
      console.error('Delete fixed asset failed:', error);
      res.status(400).json({ error: 'Unable to remove fixed asset.' });
    }
  }
);

app.post(
  '/api/finance/cash-flow',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const {
        branchId,
        flowDirection,
        category,
        accountRail,
        amount,
        referenceNumber,
        description,
        entryDate,
      } = req.body ?? {};
      const amt = Number(amount);
      const dir = String(flowDirection || '').toUpperCase() === 'INFLOW' ? 'INFLOW' : 'OUTFLOW';
      if (!description || !Number.isFinite(amt) || amt <= 0) {
        res.status(400).json({ error: 'Description and positive amount are required.' });
        return;
      }
      const ref = String(referenceNumber || '').trim() || `CF-${Date.now().toString().slice(-6)}`;
      const [entry] = await db
        .insert(cashFlowEntries)
        .values({
          branchId: branchId && branchId !== 'all' ? String(branchId) : null,
          flowDirection: dir,
          category: String(category || (dir === 'INFLOW' ? 'Other Income' : 'Treasury Outflow')).trim(),
          accountRail: String(accountRail || 'Cash').trim(),
          amount: amt.toFixed(2),
          referenceNumber: ref,
          description: String(description).trim(),
          entryDate: String(entryDate || '').trim() || new Date().toISOString().slice(0, 10),
          recordedBy: req.dbUser!.email,
        })
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: dir === 'INFLOW' ? 'CASH_FLOW_INFLOW' : 'CASH_FLOW_OUTFLOW',
        entityType: 'cash_flow_entries',
        entityId: entry.id,
        details: `${dir} K${amt.toFixed(2)} via ${entry.accountRail} — ${entry.description}`,
      });

      res.status(201).json({ entry: { ...entry, amount: Number(entry.amount) } });
    } catch (error) {
      console.error('Cash flow entry failed:', error);
      res.status(400).json({ error: 'Unable to record cash flow transaction.' });
    }
  }
);

app.delete(
  '/api/finance/cash-flow/:id',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const [deleted] = await db
        .delete(cashFlowEntries)
        .where(eq(cashFlowEntries.id, id))
        .returning();
      if (!deleted) {
        res.status(404).json({ error: 'Cash flow entry not found.' });
        return;
      }
      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'CASH_FLOW_DELETED',
        entityType: 'cash_flow_entries',
        entityId: id,
        details: `Removed treasury entry ${deleted.description} (K${Number(deleted.amount).toFixed(2)})`,
      });
      res.json({ deleted: true, id });
    } catch (error) {
      console.error('Delete cash flow entry failed:', error);
      res.status(400).json({ error: 'Unable to delete cash flow entry.' });
    }
  }
);

app.post(
  '/api/purchases/:id/pay',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const purchaseId = String(req.params.id || '').trim();
      const { amount, paymentRail, referenceNumber, paidDate, notes } = req.body ?? {};
      const amt = Number(amount);
      if (!Number.isFinite(amt) || amt <= 0) {
        res.status(400).json({ error: 'Positive supplier settlement amount is required.' });
        return;
      }
      const [po] = await db
        .select()
        .from(purchases)
        .where(eq(purchases.id, purchaseId))
        .limit(1);
      if (!po) {
        res.status(404).json({ error: 'Purchase order not found.' });
        return;
      }

      const ref = String(referenceNumber || '').trim() || `SUP-${Date.now().toString().slice(-6)}`;
      const [payment] = await db
        .insert(supplierPayments)
        .values({
          purchaseId: po.id,
          branchId: po.branchId,
          amount: amt.toFixed(2),
          paymentRail: String(paymentRail || 'Bank Transfer').trim(),
          referenceNumber: ref,
          paidDate: String(paidDate || '').trim() || new Date().toISOString().slice(0, 10),
          recordedBy: req.dbUser!.email || req.dbUser!.fullName || 'Admin',
          notes: notes ? String(notes).trim() : `Settlement against ${po.referenceNumber}`,
        })
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'SUPPLIER_PAYMENT_RECORDED',
        entityType: 'supplier_payments',
        entityId: payment.id,
        details: `Paid K${amt.toFixed(2)} for ${po.referenceNumber} via ${payment.paymentRail}`,
      });

      res.status(201).json({ payment: { ...payment, amount: Number(payment.amount) } });
    } catch (error) {
      console.error('Supplier payment failed:', error);
      res.status(400).json({ error: 'Unable to record supplier settlement.' });
    }
  }
);

app.get(
  '/api/reports',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req, res) => {
    try {
      const branchId =
        typeof req.query.branchId === 'string' && req.query.branchId !== 'all'
          ? req.query.branchId
          : undefined;
      const [snapshot, savedReports] = await Promise.all([
        buildBusinessSnapshot(branchId),
        db
          .select({
            id: reports.id,
            reportType: reports.reportType,
            title: reports.title,
            generatedBy: reports.generatedBy,
            summaryJson: reports.summaryJson,
            createdAt: reports.createdAt,
            branchName: branches.branchName,
          })
          .from(reports)
          .leftJoin(branches, eq(reports.branchId, branches.id))
          .orderBy(desc(reports.createdAt))
          .limit(20),
      ]);
      res.json({ snapshot, reports: savedReports });
    } catch (error) {
      console.error('Reports load failed:', error);
      res.status(500).json({ error: 'Unable to load reports.' });
    }
  }
);

app.post(
  '/api/reports',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const { branchId, reportType, title } = req.body ?? {};
      const resolvedBranchId = branchId && branchId !== 'all' ? branchId : undefined;
      const snapshot = await buildBusinessSnapshot(resolvedBranchId);

      const [saved] = await db
        .insert(reports)
        .values({
          branchId: resolvedBranchId ?? null,
          reportType: String(reportType || 'monthly_profit'),
          title:
            String(title || '').trim() ||
            `${snapshot.branchScope} — ${String(reportType || 'Business Report').replace('_', ' ')}`,
          generatedBy: req.dbUser!.email,
          summaryJson: snapshot as unknown as Record<string, unknown>,
        })
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'REPORT_GENERATED',
        entityType: 'reports',
        entityId: saved.id,
        details: saved.title,
      });

      res.status(201).json({ report: saved });
    } catch (error) {
      console.error('Generate report failed:', error);
      res.status(500).json({ error: 'Failed to generate and archive report.' });
    }
  }
);

app.delete(
  '/api/reports/:id',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const reportId = String(req.params.id || '').trim();
      const [deleted] = await db
        .delete(reports)
        .where(eq(reports.id, reportId))
        .returning();

      if (!deleted) {
        res.status(404).json({ error: 'Archived report not found.' });
        return;
      }

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'REPORT_DELETED',
        entityType: 'reports',
        entityId: reportId,
        details: `Deleted archived report: ${deleted.title}`,
      });

      res.json({ deleted: true, id: reportId });
    } catch (error) {
      console.error('Delete report failed:', error);
      res.status(400).json({ error: 'Unable to delete archived report.' });
    }
  }
);

app.post(
  '/api/ai/analyze',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const { question, branchId } = req.body ?? {};
      if (!question || !String(question).trim()) {
        res.status(400).json({ error: 'Please enter a management question.' });
        return;
      }
      const resolvedBranchId =
        typeof branchId === 'string' && branchId !== 'all' ? branchId : undefined;
      const snapshot = await buildBusinessSnapshot(resolvedBranchId);
      const answer = await askBusinessAssistant(String(question).trim(), snapshot);

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'AI_ASSISTANT_QUERY',
        entityType: 'reports',
        entityId: resolvedBranchId || 'all-branches',
        details: String(question).trim().slice(0, 140),
      });

      res.json({ answer, snapshot });
    } catch (error) {
      console.error('AI business analysis failed:', error);
      const msg = error instanceof Error ? error.message : 'AI Business Assistant error.';
      res.status(500).json({ error: msg });
    }
  }
);

app.get(
  '/api/admin/users',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (_req, res) => {
    try {
      const [userRows, roleRows, branchRows, logRows] = await Promise.all([
        db
          .select({
            id: users.id,
            uid: users.uid,
            fullName: users.fullName,
            email: users.email,
            isActive: users.isActive,
            branchId: users.branchId,
            branchName: branches.branchName,
            roleId: users.roleId,
            roleName: roles.roleName,
            createdAt: users.createdAt,
          })
          .from(users)
          .leftJoin(branches, eq(users.branchId, branches.id))
          .leftJoin(roles, eq(users.roleId, roles.id))
          .orderBy(desc(users.createdAt)),
        db.select().from(roles),
        db.select().from(branches).orderBy(branches.branchName),
        db
          .select()
          .from(auditLogs)
          .orderBy(desc(auditLogs.createdAt))
          .limit(40),
      ]);

      res.json({
        users: userRows,
        roles: roleRows,
        branches: branchRows,
        auditLogs: logRows,
      });
    } catch (error) {
      console.error('Admin users fetch failed:', error);
      res.status(500).json({ error: 'Unable to load staff and audit trail.' });
    }
  }
);

app.patch(
  '/api/admin/users/:id',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthRequest, res) => {
    try {
      const targetUserId = String(req.params.id);
      const { roleName, branchId, isActive } = req.body ?? {};

      let nextRoleId: string | undefined;
      if (roleName) {
        const [r] = await db
          .select()
          .from(roles)
          .where(eq(roles.roleName, String(roleName)))
          .limit(1);
        if (!r) {
          res.status(400).json({ error: 'Invalid role selected.' });
          return;
        }
        nextRoleId = r.id;
      }

      const [updated] = await db
        .update(users)
        .set({
          ...(nextRoleId ? { roleId: nextRoleId } : {}),
          ...(branchId !== undefined ? { branchId: branchId || null } : {}),
          ...(typeof isActive === 'boolean' ? { isActive } : {}),
        })
        .where(eq(users.id, targetUserId))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'USER_ACCESS_UPDATED',
        entityType: 'users',
        entityId: updated.id,
        details: `Updated ${updated.email} -> role:${roleName ?? 'unchanged'} active:${updated.isActive}`,
      });

      res.json({ user: updated });
    } catch (error) {
      console.error('Update user access failed:', error);
      res.status(400).json({ error: 'Failed to update user permissions.' });
    }
  }
);

app.delete(
  '/api/admin/users/:id',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthRequest, res) => {
    try {
      const targetUserId = String(req.params.id || '').trim();
      if (targetUserId === req.dbUser!.id) {
        res.status(400).json({ error: 'You cannot delete your own active admin account.' });
        return;
      }

      const result = await db.transaction(async (tx) => {
        const [targetUser] = await tx
          .select()
          .from(users)
          .where(eq(users.id, targetUserId))
          .limit(1);
        if (!targetUser) {
          return { notFound: true as const };
        }

        await tx
          .update(customers)
          .set({ userId: null })
          .where(eq(customers.userId, targetUserId));
        await tx
          .update(auditLogs)
          .set({ userId: null })
          .where(eq(auditLogs.userId, targetUserId));

        await tx.delete(users).where(eq(users.id, targetUserId));

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'USER_DELETED',
          entityType: 'users',
          entityId: targetUserId,
          details: `Removed account ${targetUser.fullName} (${targetUser.email})`,
        });

        return { notFound: false as const, email: targetUser.email };
      });

      if (result.notFound) {
        res.status(404).json({ error: 'User account not found.' });
        return;
      }

      res.json({ deleted: true, id: targetUserId });
    } catch (error) {
      console.error('Delete user failed:', error);
      res.status(400).json({ error: 'Unable to delete staff account.' });
    }
  }
);

// ============ SMART ENTERPRISE ECOSYSTEM ROUTES ============

async function buildBiTrendContext(branchId?: string): Promise<BiTrendContext> {
  const allOrders = await db
    .select()
    .from(orders)
    .where(branchId ? eq(orders.branchId, branchId) : undefined);

  const orderIds = allOrders.map((o) => o.id);
  const itemRows =
    orderIds.length > 0
      ? await db
          .select({
            quantity: orderItems.quantity,
            subtotal: orderItems.subtotal,
            purchasePrice: products.purchasePrice,
            categoryName: categories.categoryName,
          })
          .from(orderItems)
          .innerJoin(productVariants, eq(orderItems.variantId, productVariants.id))
          .innerJoin(products, eq(productVariants.productId, products.id))
          .leftJoin(categories, eq(products.categoryId, categories.id))
          .where(inArray(orderItems.orderId, orderIds))
      : [];

  const catMap = new Map<
    string,
    { categoryName: string; unitsSold: number; revenueZmw: number; costZmw: number }
  >();
  for (const row of itemRows) {
    const key = row.categoryName || 'Uncategorized';
    const cur = catMap.get(key) || {
      categoryName: key,
      unitsSold: 0,
      revenueZmw: 0,
      costZmw: 0,
    };
    cur.unitsSold += row.quantity;
    cur.revenueZmw += Number(row.subtotal);
    cur.costZmw += Number(row.purchasePrice) * row.quantity;
    catMap.set(key, cur);
  }

  const categoryBreakdown = Array.from(catMap.values())
    .map((c) => ({
      categoryName: c.categoryName,
      unitsSold: c.unitsSold,
      revenueZmw: c.revenueZmw,
      marginPercent:
        c.revenueZmw > 0
          ? Math.round(((c.revenueZmw - c.costZmw) / c.revenueZmw) * 100)
          : 0,
    }))
    .sort((a, b) => b.revenueZmw - a.revenueZmw);

  const channelMap = new Map<string, { channel: string; ordersCount: number; revenueZmw: number }>();
  const dayMap = new Map<string, { date: string; revenueZmw: number; ordersCount: number }>();

  for (const ord of allOrders) {
    const ch = channelMap.get(ord.channel) || {
      channel: ord.channel,
      ordersCount: 0,
      revenueZmw: 0,
    };
    ch.ordersCount += 1;
    ch.revenueZmw += Number(ord.totalAmount);
    channelMap.set(ord.channel, ch);

    const dayKey = new Date(ord.createdAt.getTime() + 2 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const dayEntry = dayMap.get(dayKey) || { date: dayKey, revenueZmw: 0, ordersCount: 0 };
    dayEntry.revenueZmw += Number(ord.totalAmount);
    dayEntry.ordersCount += 1;
    dayMap.set(dayKey, dayEntry);
  }

  return {
    categoryBreakdown,
    channelBreakdown: Array.from(channelMap.values()).sort(
      (a, b) => b.revenueZmw - a.revenueZmw
    ),
    dailySeries: Array.from(dayMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
  };
}

app.post(
  '/api/ai/ceo-briefing',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const branchId =
        typeof req.body?.branchId === 'string' && req.body.branchId !== 'all'
          ? req.body.branchId
          : undefined;
      const settings = await getSecuritySettings();
      const securityStatus = evaluateZambiaSecurityStatus(settings);
      const todayCat = securityStatus.zambiaDateStr;

      const [snapshot, allUsers, todayAttendance, pendingOrders, supplierRows] =
        await Promise.all([
          buildBusinessSnapshot(branchId),
          db.select().from(users).where(eq(users.isActive, true)),
          db
            .select()
            .from(staffAttendance)
            .where(eq(staffAttendance.attendanceDate, todayCat)),
          db
            .select({ id: orders.id })
            .from(orders)
            .where(inArray(orders.orderStatus, ['pending', 'processing'])),
          db.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.isActive, true)),
        ]);

      const onDutyStaffCount = todayAttendance.filter((a) => a.status === 'on_duty').length;
      const briefing = await generateCeoBriefing(snapshot, {
        onDutyStaffCount,
        totalStaffCount: allUsers.length,
        pendingOrdersCount: pendingOrders.length,
        activeSuppliersCount: supplierRows.length,
        zambiaTimeStr: securityStatus.zambiaTimeStr,
        isStaffLockedNow: securityStatus.isStaffLockedNow,
      });

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'AI_CEO_BRIEFING',
        entityType: 'reports',
        entityId: branchId || 'all-branches',
        details: briefing.headlineSummary.slice(0, 140),
      });

      res.json({ briefing, snapshot });
    } catch (error) {
      console.error('AI CEO briefing failed:', error);
      const msg = error instanceof Error ? error.message : 'Unable to generate AI CEO briefing.';
      res.status(500).json({ error: msg });
    }
  }
);

app.get(
  '/api/bi/analytics',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req, res) => {
    try {
      const branchId =
        typeof req.query.branchId === 'string' && req.query.branchId !== 'all'
          ? req.query.branchId
          : undefined;
      const [snapshot, trends] = await Promise.all([
        buildBusinessSnapshot(branchId),
        buildBiTrendContext(branchId),
      ]);
      res.json({ snapshot, ...trends });
    } catch (error) {
      console.error('BI analytics load failed:', error);
      res.status(500).json({ error: 'Unable to load business intelligence analytics.' });
    }
  }
);

app.post(
  '/api/ai/bi-forecast',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const branchId =
        typeof req.body?.branchId === 'string' && req.body.branchId !== 'all'
          ? req.body.branchId
          : undefined;
      const [snapshot, trends] = await Promise.all([
        buildBusinessSnapshot(branchId),
        buildBiTrendContext(branchId),
      ]);
      const forecast = await generateBiForecast(snapshot, trends);

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'BI_FORECAST_GENERATED',
        entityType: 'reports',
        entityId: branchId || 'all-branches',
        details: `${forecast.horizonLabel} · Projected K${forecast.projectedRevenueZmw}`,
      });

      res.json({ forecast });
    } catch (error) {
      console.error('BI forecast failed:', error);
      const msg = error instanceof Error ? error.message : 'Unable to generate sales trend forecast.';
      res.status(500).json({ error: msg });
    }
  }
);

app.get(
  '/api/customers/intelligence',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req, res) => {
    try {
      const branchId =
        typeof req.query.branchId === 'string' && req.query.branchId !== 'all'
          ? req.query.branchId
          : undefined;

      const orderRows = await db
        .select({
          orderId: orders.id,
          orderNumber: orders.orderNumber,
          channel: orders.channel,
          orderStatus: orders.orderStatus,
          totalAmount: orders.totalAmount,
          amountPaid: orders.amountPaid,
          createdAt: orders.createdAt,
          branchName: branches.branchName,
          customerId: customers.id,
          fullName: customers.fullName,
          phone: customers.phone,
          email: customers.email,
          city: customers.city,
        })
        .from(orders)
        .innerJoin(customers, eq(orders.customerId, customers.id))
        .innerJoin(branches, eq(orders.branchId, branches.id))
        .where(branchId ? eq(orders.branchId, branchId) : undefined)
        .orderBy(desc(orders.createdAt));

      const orderIds = orderRows.map((o) => o.orderId);
      const itemRows =
        orderIds.length > 0
          ? await db
              .select({
                orderId: orderItems.orderId,
                productName: products.productName,
                size: productVariants.size,
                colour: productVariants.colour,
                sku: productVariants.sku,
                quantity: orderItems.quantity,
                subtotal: orderItems.subtotal,
              })
              .from(orderItems)
              .innerJoin(productVariants, eq(orderItems.variantId, productVariants.id))
              .innerJoin(products, eq(productVariants.productId, products.id))
              .where(inArray(orderItems.orderId, orderIds))
          : [];

      const itemsByOrder = new Map<string, typeof itemRows>();
      for (const it of itemRows) {
        const list = itemsByOrder.get(it.orderId) || [];
        list.push(it);
        itemsByOrder.set(it.orderId, list);
      }

      const custMap = new Map<
        string,
        {
          customerKey: string;
          fullName: string;
          phone: string;
          email: string | null;
          city: string | null;
          ordersCount: number;
          lifetimeSpendZmw: number;
          totalPaidZmw: number;
          branchCounts: Record<string, number>;
          lastOrderAt: string | null;
          orders: Array<{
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
          }>;
        }
      >();

      for (const row of orderRows) {
        const key =
          row.phone && row.phone !== '+260 970 000 000'
            ? row.phone.trim()
            : row.customerId;
        const cur = custMap.get(key) || {
          customerKey: key,
          fullName: row.fullName,
          phone: row.phone,
          email: row.email,
          city: row.city,
          ordersCount: 0,
          lifetimeSpendZmw: 0,
          totalPaidZmw: 0,
          branchCounts: {},
          lastOrderAt: null,
          orders: [],
        };
        const totalAmt = Number(row.totalAmount);
        const paidAmt = Number(row.amountPaid);
        cur.ordersCount += 1;
        cur.lifetimeSpendZmw += totalAmt;
        cur.totalPaidZmw += paidAmt;
        cur.branchCounts[row.branchName] = (cur.branchCounts[row.branchName] || 0) + 1;
        if (!cur.lastOrderAt) {
          cur.lastOrderAt = row.createdAt.toISOString();
        }
        cur.orders.push({
          orderId: row.orderId,
          orderNumber: row.orderNumber,
          branchName: row.branchName,
          channel: row.channel,
          orderStatus: row.orderStatus,
          totalAmount: totalAmt,
          amountPaid: paidAmt,
          createdAt: row.createdAt.toISOString(),
          items: (itemsByOrder.get(row.orderId) || []).map((i) => ({
            productName: i.productName,
            size: i.size,
            colour: i.colour,
            sku: i.sku,
            quantity: i.quantity,
            subtotal: Number(i.subtotal),
          })),
        });
        custMap.set(key, cur);
      }

      const list = Array.from(custMap.values())
        .map((c) => {
          const preferredBranch =
            Object.entries(c.branchCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ||
            'Head Office';
          const tier =
            c.lifetimeSpendZmw >= 3000
              ? 'Platinum'
              : c.lifetimeSpendZmw >= 1500
                ? 'Gold'
                : c.lifetimeSpendZmw >= 500
                  ? 'Silver'
                  : 'Standard';
          return {
            customerKey: c.customerKey,
            fullName: c.fullName,
            phone: c.phone,
            email: c.email,
            city: c.city,
            tier,
            ordersCount: c.ordersCount,
            lifetimeSpendZmw: c.lifetimeSpendZmw,
            totalPaidZmw: c.totalPaidZmw,
            balanceDueZmw: Math.max(0, c.lifetimeSpendZmw - c.totalPaidZmw),
            avgOrderValueZmw: c.ordersCount > 0 ? c.lifetimeSpendZmw / c.ordersCount : 0,
            preferredBranch,
            lastOrderAt: c.lastOrderAt,
            orders: c.orders,
          };
        })
        .sort((a, b) => b.lifetimeSpendZmw - a.lifetimeSpendZmw);

      res.json({ customers: list });
    } catch (error) {
      console.error('Customer intelligence failed:', error);
      res.status(500).json({ error: 'Unable to load customer intelligence.' });
    }
  }
);

app.get(
  '/api/suppliers',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (_req, res) => {
    try {
      const [supRows, purRows] = await Promise.all([
        db.select().from(suppliers).orderBy(suppliers.supplierName),
        db
          .select({
            id: purchases.id,
            branchId: purchases.branchId,
            branchName: branches.branchName,
            supplierId: purchases.supplierId,
            supplierName: suppliers.supplierName,
            referenceNumber: purchases.referenceNumber,
            totalAmount: purchases.totalAmount,
            status: purchases.status,
            createdAt: purchases.createdAt,
          })
          .from(purchases)
          .innerJoin(branches, eq(purchases.branchId, branches.id))
          .leftJoin(suppliers, eq(purchases.supplierId, suppliers.id))
          .orderBy(desc(purchases.createdAt)),
      ]);

      const enrichedSuppliers = supRows.map((s) => {
        const sOrders = purRows.filter((p) => p.supplierId === s.id);
        return {
          ...s,
          totalPurchaseOrders: sOrders.length,
          totalSpendZmw: sOrders.reduce((sum, p) => sum + Number(p.totalAmount), 0),
        };
      });

      res.json({
        suppliers: enrichedSuppliers,
        purchases: purRows.map((p) => ({
          ...p,
          totalAmount: Number(p.totalAmount),
        })),
      });
    } catch (error) {
      console.error('Suppliers load failed:', error);
      res.status(500).json({ error: 'Unable to load suppliers.' });
    }
  }
);

app.post(
  '/api/suppliers',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const { supplierName, contactPerson, category, phone, email, address, leadTimeDays } =
        req.body ?? {};
      if (!supplierName || !String(supplierName).trim()) {
        res.status(400).json({ error: 'Supplier name is required.' });
        return;
      }

      const [created] = await db
        .insert(suppliers)
        .values({
          supplierName: String(supplierName).trim(),
          contactPerson: contactPerson ? String(contactPerson).trim() : null,
          category: String(category || 'Apparel & Textiles').trim(),
          phone: phone ? String(phone).trim() : null,
          email: email ? String(email).trim() : null,
          address: address ? String(address).trim() : null,
          leadTimeDays: Math.max(1, Math.floor(Number(leadTimeDays || 7))),
        })
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'SUPPLIER_CREATED',
        entityType: 'suppliers',
        entityId: created.id,
        details: `${created.supplierName} (${created.category})`,
      });

      res.status(201).json({ supplier: created });
    } catch (error) {
      console.error('Create supplier failed:', error);
      res.status(400).json({ error: 'Unable to register supplier.' });
    }
  }
);

app.patch(
  '/api/suppliers/:id',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const id = String(req.params.id);
      const { isActive, leadTimeDays } = req.body ?? {};
      const [updated] = await db
        .update(suppliers)
        .set({
          ...(typeof isActive === 'boolean' ? { isActive } : {}),
          ...(leadTimeDays !== undefined
            ? { leadTimeDays: Math.max(1, Math.floor(Number(leadTimeDays))) }
            : {}),
        })
        .where(eq(suppliers.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Supplier not found.' });
        return;
      }

      res.json({ supplier: updated });
    } catch (error) {
      console.error('Supplier update failed:', error);
      res.status(400).json({ error: 'Failed to update supplier.' });
    }
  }
);

app.get(
  '/api/purchasing',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (_req, res) => {
    try {
      const [supRows, purRows, purItemRows, grnRows] = await Promise.all([
        db.select().from(suppliers).orderBy(suppliers.supplierName),
        db
          .select({
            id: purchases.id,
            branchId: purchases.branchId,
            branchName: branches.branchName,
            supplierId: purchases.supplierId,
            supplierName: suppliers.supplierName,
            referenceNumber: purchases.referenceNumber,
            totalAmount: purchases.totalAmount,
            status: purchases.status,
            createdAt: purchases.createdAt,
          })
          .from(purchases)
          .innerJoin(branches, eq(purchases.branchId, branches.id))
          .leftJoin(suppliers, eq(purchases.supplierId, suppliers.id))
          .orderBy(desc(purchases.createdAt)),
        db
          .select({
            id: purchaseItems.id,
            purchaseId: purchaseItems.purchaseId,
            variantId: purchaseItems.variantId,
            quantity: purchaseItems.quantity,
            unitCost: purchaseItems.unitCost,
            lineTotal: purchaseItems.lineTotal,
            productName: products.productName,
            sku: productVariants.sku,
          })
          .from(purchaseItems)
          .innerJoin(productVariants, eq(purchaseItems.variantId, productVariants.id))
          .innerJoin(products, eq(productVariants.productId, products.id)),
        db
          .select({
            id: goodsReceipts.id,
            purchaseId: goodsReceipts.purchaseId,
            branchId: goodsReceipts.branchId,
            branchName: branches.branchName,
            receiptNumber: goodsReceipts.receiptNumber,
            receivedBy: goodsReceipts.receivedBy,
            notes: goodsReceipts.notes,
            status: goodsReceipts.status,
            createdAt: goodsReceipts.createdAt,
            poReference: purchases.referenceNumber,
          })
          .from(goodsReceipts)
          .innerJoin(branches, eq(goodsReceipts.branchId, branches.id))
          .innerJoin(purchases, eq(goodsReceipts.purchaseId, purchases.id))
          .orderBy(desc(goodsReceipts.createdAt)),
      ]);

      res.json({
        suppliers: supRows,
        purchases: purRows.map((p) => ({
          ...p,
          totalAmount: Number(p.totalAmount),
          items: purItemRows
            .filter((it) => it.purchaseId === p.id)
            .map((it) => ({
              ...it,
              unitCost: Number(it.unitCost),
              lineTotal: Number(it.lineTotal),
            })),
        })),
        goodsReceipts: grnRows,
      });
    } catch (error) {
      console.error('Purchasing load failed:', error);
      res.status(500).json({ error: 'Unable to load purchasing & goods receipts.' });
    }
  }
);

app.post(
  '/api/purchases',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const { supplierId, branchId, totalAmount, status, variantId, restockQuantity, items } =
        req.body ?? {};
      const lineItems: Array<{ variantId: string; quantity: number; unitCost: number }> =
        Array.isArray(items) && items.length > 0
          ? items.map((i: { variantId: string; quantity: number; unitCost: number }) => ({
              variantId: String(i.variantId),
              quantity: Math.max(1, Math.floor(Number(i.quantity || 0))),
              unitCost: Math.max(0, Number(i.unitCost || 0)),
            }))
          : variantId && Number(restockQuantity || 0) > 0
            ? [
                {
                  variantId: String(variantId),
                  quantity: Math.floor(Number(restockQuantity)),
                  unitCost: Number(totalAmount || 0) / Math.max(1, Math.floor(Number(restockQuantity))),
                },
              ]
            : [];

      const computedTotal =
        lineItems.length > 0
          ? lineItems.reduce((sum, li) => sum + li.quantity * li.unitCost, 0)
          : Number(totalAmount);

      if (!supplierId || !branchId || !Number.isFinite(computedTotal) || computedTotal <= 0) {
        res.status(400).json({
          error: 'Supplier, destination branch/warehouse, and positive purchase amount are required.',
        });
        return;
      }

      const ref = `PO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}-${Date.now().toString().slice(-3)}`;
      const resolvedStatus = status === 'received' ? 'received' : 'ordered';

      const created = await db.transaction(async (tx) => {
        const [po] = await tx
          .insert(purchases)
          .values({
            supplierId,
            branchId,
            referenceNumber: ref,
            totalAmount: computedTotal.toFixed(2),
            status: resolvedStatus,
          })
          .returning();

        for (const li of lineItems) {
          await tx.insert(purchaseItems).values({
            purchaseId: po.id,
            variantId: li.variantId,
            quantity: li.quantity,
            unitCost: li.unitCost.toFixed(2),
            lineTotal: (li.quantity * li.unitCost).toFixed(2),
          });
        }

        if (resolvedStatus === 'received' && lineItems.length > 0) {
          const grnNumber = `GRN-${Date.now().toString().slice(-6)}`;
          await tx.insert(goodsReceipts).values({
            purchaseId: po.id,
            branchId,
            receiptNumber: grnNumber,
            receivedBy: req.dbUser!.email,
            notes: `Immediate goods receipt on ${ref}`,
            status: 'RECEIVED',
          });

          for (const li of lineItems) {
            await tx
              .insert(inventory)
              .values({
                branchId,
                variantId: li.variantId,
                quantity: li.quantity,
                reorderLevel: 10,
              })
              .onConflictDoUpdate({
                target: [inventory.branchId, inventory.variantId],
                set: {
                  quantity: sql`${inventory.quantity} + ${li.quantity}`,
                  updatedAt: new Date(),
                },
              });

            await tx.insert(stockMovements).values({
              branchId,
              variantId: li.variantId,
              userId: req.dbUser!.id,
              actorEmail: req.dbUser!.email,
              movementType: 'purchase',
              quantity: li.quantity,
              reason: `Goods Receipt ${grnNumber} (${ref})`,
              referenceNumber: grnNumber,
              notes: `Received against ${ref}`,
            });
          }
        }

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'SUPPLIER_PO_CREATED',
          entityType: 'purchases',
          entityId: po.id,
          details: `${ref} · K${computedTotal.toFixed(2)} (${resolvedStatus})`,
        });

        return po;
      });

      res.status(201).json({
        purchase: { ...created, totalAmount: Number(created.totalAmount) },
      });
    } catch (error) {
      console.error('Create purchase order failed:', error);
      res.status(400).json({ error: 'Unable to create purchase order.' });
    }
  }
);

app.post(
  '/api/purchases/:id/receive',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const purchaseId = String(req.params.id || '').trim();
      const { branchId: overrideBranchId, notes } = req.body ?? {};

      const outcome = await db.transaction(async (tx) => {
        const [po] = await tx
          .select()
          .from(purchases)
          .where(eq(purchases.id, purchaseId))
          .limit(1);

        if (!po) {
          return { status: 'not_found' as const };
        }
        if (po.status === 'received') {
          return { status: 'already_received' as const };
        }

        const targetBranchId = String(overrideBranchId || po.branchId);
        const items = await tx
          .select()
          .from(purchaseItems)
          .where(eq(purchaseItems.purchaseId, purchaseId));

        const grnNumber = `GRN-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}-${Date.now().toString().slice(-3)}`;

        const [grn] = await tx
          .insert(goodsReceipts)
          .values({
            purchaseId,
            branchId: targetBranchId,
            receiptNumber: grnNumber,
            receivedBy: req.dbUser!.email,
            notes: notes ? String(notes).trim() : `Received PO ${po.referenceNumber}`,
            status: 'RECEIVED',
          })
          .returning();

        for (const item of items) {
          await tx
            .insert(inventory)
            .values({
              branchId: targetBranchId,
              variantId: item.variantId,
              quantity: item.quantity,
              reorderLevel: 10,
            })
            .onConflictDoUpdate({
              target: [inventory.branchId, inventory.variantId],
              set: {
                quantity: sql`${inventory.quantity} + ${item.quantity}`,
                updatedAt: new Date(),
              },
            });

          await tx.insert(stockMovements).values({
            branchId: targetBranchId,
            variantId: item.variantId,
            userId: req.dbUser!.id,
            actorEmail: req.dbUser!.email,
            movementType: 'purchase',
            quantity: item.quantity,
            reason: `Goods Receipt ${grnNumber} (${po.referenceNumber})`,
            referenceNumber: grnNumber,
            notes: notes ? String(notes).trim() : `Received against ${po.referenceNumber}`,
          });
        }

        const [updatedPo] = await tx
          .update(purchases)
          .set({ status: 'received' })
          .where(eq(purchases.id, purchaseId))
          .returning();

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'GOODS_RECEIPT_POSTED',
          entityType: 'purchases',
          entityId: purchaseId,
          details: `${grnNumber} received PO ${po.referenceNumber} (${items.length} line items)`,
        });

        return { status: 'ok' as const, goodsReceipt: grn, purchase: updatedPo };
      });

      if (outcome.status === 'not_found') {
        res.status(404).json({ error: 'Purchase order not found.' });
        return;
      }
      if (outcome.status === 'already_received') {
        res.status(400).json({ error: 'This purchase order has already been received.' });
        return;
      }

      res.status(201).json(outcome);
    } catch (error) {
      console.error('Goods receipt failed:', error);
      res.status(400).json({ error: 'Unable to receive purchase order into inventory.' });
    }
  }
);

app.delete(
  '/api/suppliers/:id',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const supplierId = String(req.params.id || '').trim();
      const result = await db.transaction(async (tx) => {
        const [sup] = await tx
          .select()
          .from(suppliers)
          .where(eq(suppliers.id, supplierId))
          .limit(1);
        if (!sup) {
          return { notFound: true as const };
        }

        await tx
          .update(purchases)
          .set({ supplierId: null })
          .where(eq(purchases.supplierId, supplierId));

        await tx.delete(suppliers).where(eq(suppliers.id, supplierId));

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'SUPPLIER_DELETED',
          entityType: 'suppliers',
          entityId: supplierId,
          details: `Removed supplier ${sup.supplierName}`,
        });

        return { notFound: false as const, supplierName: sup.supplierName };
      });

      if (result.notFound) {
        res.status(404).json({ error: 'Supplier not found.' });
        return;
      }

      res.json({ deleted: true, id: supplierId });
    } catch (error) {
      console.error('Delete supplier failed:', error);
      res.status(400).json({ error: 'Unable to delete supplier.' });
    }
  }
);

app.delete(
  '/api/purchases/:id',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const purchaseId = String(req.params.id || '').trim();
      const [deleted] = await db
        .delete(purchases)
        .where(eq(purchases.id, purchaseId))
        .returning();

      if (!deleted) {
        res.status(404).json({ error: 'Purchase order not found.' });
        return;
      }

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'PURCHASE_DELETED',
        entityType: 'purchases',
        entityId: purchaseId,
        details: `Deleted PO ${deleted.referenceNumber} (K${Number(deleted.totalAmount).toFixed(2)})`,
      });

      res.json({ deleted: true, id: purchaseId });
    } catch (error) {
      console.error('Delete purchase failed:', error);
      res.status(400).json({ error: 'Unable to delete purchase order.' });
    }
  }
);

app.get(
  '/api/branches',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (_req, res) => {
    try {
      const [branchRows, orderRows, invRows, userRows] = await Promise.all([
        db.select().from(branches).orderBy(branches.branchName),
        db.select().from(orders),
        db.select().from(inventory),
        db.select().from(users).where(eq(users.isActive, true)),
      ]);

      const enriched = branchRows.map((b) => {
        const bOrders = orderRows.filter((o) => o.branchId === b.id);
        const bInv = invRows.filter((i) => i.branchId === b.id);
        const bStaff = userRows.filter((u) => u.branchId === b.id);
        return {
          ...b,
          monthlySalesTarget: Number(b.monthlySalesTarget),
          monthlyProfitTarget: Number(b.monthlyProfitTarget),
          actualRevenueZmw: bOrders.reduce((s, o) => s + Number(o.totalAmount), 0),
          actualOrdersCount: bOrders.length,
          stockUnits: bInv.reduce((s, i) => s + i.quantity, 0),
          staffCount: bStaff.length,
        };
      });

      res.json({ branches: enriched });
    } catch (error) {
      console.error('Branches load failed:', error);
      res.status(500).json({ error: 'Unable to load branch control data.' });
    }
  }
);

app.post(
  '/api/branches',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthRequest, res) => {
    try {
      const {
        branchName,
        branchCode,
        branchType,
        city,
        address,
        phone,
        monthlySalesTarget,
        monthlyProfitTarget,
        customerTarget,
      } = req.body ?? {};

      if (!branchName || !branchCode || !city) {
        res.status(400).json({ error: 'Branch name, code, and city are required.' });
        return;
      }

      const [created] = await db
        .insert(branches)
        .values({
          branchName: String(branchName).trim(),
          branchCode: String(branchCode).trim().toUpperCase(),
          branchType:
            branchType === 'WAREHOUSE' || branchType === 'HQ' ? branchType : 'STORE',
          city: String(city).trim(),
          address: address ? String(address).trim() : null,
          phone: phone ? String(phone).trim() : null,
          monthlySalesTarget: Number(monthlySalesTarget || 50000).toFixed(2),
          monthlyProfitTarget: Number(monthlyProfitTarget || 12000).toFixed(2),
          customerTarget: Math.max(1, Math.floor(Number(customerTarget || 250))),
        })
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'BRANCH_CREATED',
        entityType: 'branches',
        entityId: created.id,
        details: `${created.branchName} (${created.branchCode} · ${created.branchType}) · ${created.city}`,
      });

      res.status(201).json({ branch: created });
    } catch (error) {
      console.error('Create branch failed:', error);
      res.status(400).json({ error: 'Unable to create branch (ensure branch code is unique).' });
    }
  }
);

app.patch(
  '/api/branches/:id',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthRequest, res) => {
    try {
      const id = String(req.params.id);
      const {
        isActive,
        monthlySalesTarget,
        monthlyProfitTarget,
        customerTarget,
        address,
        phone,
      } = req.body ?? {};

      const [updated] = await db
        .update(branches)
        .set({
          ...(typeof isActive === 'boolean' ? { isActive } : {}),
          ...(monthlySalesTarget !== undefined
            ? { monthlySalesTarget: Number(monthlySalesTarget).toFixed(2) }
            : {}),
          ...(monthlyProfitTarget !== undefined
            ? { monthlyProfitTarget: Number(monthlyProfitTarget).toFixed(2) }
            : {}),
          ...(customerTarget !== undefined
            ? { customerTarget: Math.max(1, Math.floor(Number(customerTarget))) }
            : {}),
          ...(address !== undefined ? { address: address ? String(address).trim() : null } : {}),
          ...(phone !== undefined ? { phone: phone ? String(phone).trim() : null } : {}),
        })
        .where(eq(branches.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Branch not found.' });
        return;
      }

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'BRANCH_UPDATED',
        entityType: 'branches',
        entityId: updated.id,
        details: `${updated.branchName} · Target K${updated.monthlySalesTarget} · Active:${updated.isActive}`,
      });

      res.json({ branch: updated });
    } catch (error) {
      console.error('Update branch failed:', error);
      res.status(400).json({ error: 'Failed to update branch settings.' });
    }
  }
);

app.delete(
  '/api/branches/:id',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthRequest, res) => {
    try {
      const branchId = String(req.params.id || '').trim();
      const result = await db.transaction(async (tx) => {
        const [branch] = await tx
          .select()
          .from(branches)
          .where(eq(branches.id, branchId))
          .limit(1);
        if (!branch) {
          return { status: 'not_found' as const };
        }

        const [linkedOrders, linkedUsers, linkedExpenses, linkedPurchases] = await Promise.all([
          tx.select({ id: orders.id }).from(orders).where(eq(orders.branchId, branchId)).limit(1),
          tx.select({ id: users.id }).from(users).where(eq(users.branchId, branchId)).limit(1),
          tx
            .select({ id: expenses.id })
            .from(expenses)
            .where(eq(expenses.branchId, branchId))
            .limit(1),
          tx
            .select({ id: purchases.id })
            .from(purchases)
            .where(eq(purchases.branchId, branchId))
            .limit(1),
        ]);

        if (
          linkedOrders.length > 0 ||
          linkedUsers.length > 0 ||
          linkedExpenses.length > 0 ||
          linkedPurchases.length > 0
        ) {
          return {
            status: 'blocked' as const,
            message: `Cannot delete "${branch.branchName}" while it has linked orders, staff accounts, expenses, or purchases. Pause the branch or reassign records first.`,
          };
        }

        await Promise.all([
          tx.delete(inventory).where(eq(inventory.branchId, branchId)),
          tx.delete(stockMovements).where(eq(stockMovements.branchId, branchId)),
          tx.delete(staffAttendance).where(eq(staffAttendance.branchId, branchId)),
          tx.delete(reports).where(eq(reports.branchId, branchId)),
        ]);

        await tx.delete(branches).where(eq(branches.id, branchId));

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'BRANCH_DELETED',
          entityType: 'branches',
          entityId: branchId,
          details: `Deleted branch ${branch.branchName} (${branch.branchCode})`,
        });

        return { status: 'deleted' as const, branchName: branch.branchName };
      });

      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Branch not found.' });
        return;
      }
      if (result.status === 'blocked') {
        res.status(400).json({ error: result.message });
        return;
      }

      res.json({ deleted: true, id: branchId });
    } catch (error) {
      console.error('Delete branch failed:', error);
      res.status(400).json({ error: 'Unable to delete branch.' });
    }
  }
);

app.get(
  '/api/staff/attendance',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (_req, res) => {
    try {
      const settings = await getSecuritySettings();
      const status = evaluateZambiaSecurityStatus(settings);
      const rows = await db
        .select({
          id: staffAttendance.id,
          userId: staffAttendance.userId,
          fullName: users.fullName,
          email: users.email,
          roleName: roles.roleName,
          branchId: staffAttendance.branchId,
          branchName: branches.branchName,
          attendanceDate: staffAttendance.attendanceDate,
          clockInAt: staffAttendance.clockInAt,
          clockOutAt: staffAttendance.clockOutAt,
          status: staffAttendance.status,
          notes: staffAttendance.notes,
        })
        .from(staffAttendance)
        .innerJoin(users, eq(staffAttendance.userId, users.id))
        .leftJoin(roles, eq(users.roleId, roles.id))
        .leftJoin(branches, eq(staffAttendance.branchId, branches.id))
        .orderBy(desc(staffAttendance.attendanceDate), desc(staffAttendance.clockInAt))
        .limit(40);

      res.json({
        todayCat: status.zambiaDateStr,
        attendance: rows.map((r) => ({
          ...r,
          roleName: r.roleName || 'staff',
        })),
      });
    } catch (error) {
      console.error('Attendance load failed:', error);
      res.status(500).json({ error: 'Unable to load staff attendance.' });
    }
  }
);

app.post(
  '/api/staff/attendance/clock',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req: AuthRequest, res) => {
    try {
      const { userId: requestedUserId, action, status: forcedStatus, notes } = req.body ?? {};
      const isElevated =
        req.dbUser!.roleName === 'admin' || req.dbUser!.roleName === 'manager';
      const targetUserId =
        requestedUserId && isElevated ? String(requestedUserId) : req.dbUser!.id;

      const settings = await getSecuritySettings();
      const securityStatus = evaluateZambiaSecurityStatus(settings);
      const todayCat = securityStatus.zambiaDateStr;

      const [targetUser] = await db
        .select()
        .from(users)
        .where(eq(users.id, targetUserId))
        .limit(1);

      if (!targetUser) {
        res.status(404).json({ error: 'Staff member not found.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(staffAttendance)
        .where(
          and(
            eq(staffAttendance.userId, targetUserId),
            eq(staffAttendance.attendanceDate, todayCat)
          )
        )
        .limit(1);

      let record;
      if (action === 'clock_out' && existing) {
        [record] = await db
          .update(staffAttendance)
          .set({
            clockOutAt: new Date(),
            status: forcedStatus ? String(forcedStatus) : 'completed',
            notes: notes ? String(notes).trim() : existing.notes,
          })
          .where(eq(staffAttendance.id, existing.id))
          .returning();
      } else if (existing) {
        [record] = await db
          .update(staffAttendance)
          .set({
            status: forcedStatus ? String(forcedStatus) : 'on_duty',
            clockOutAt: forcedStatus === 'completed' ? new Date() : null,
            notes: notes ? String(notes).trim() : existing.notes,
          })
          .where(eq(staffAttendance.id, existing.id))
          .returning();
      } else {
        [record] = await db
          .insert(staffAttendance)
          .values({
            userId: targetUserId,
            branchId: targetUser.branchId,
            attendanceDate: todayCat,
            status: forcedStatus ? String(forcedStatus) : 'on_duty',
            notes: notes ? String(notes).trim() : `Shift started ${securityStatus.zambiaShortTimeStr} CAT`,
          })
          .returning();
      }

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: action === 'clock_out' ? 'STAFF_CLOCK_OUT' : 'STAFF_CLOCK_IN',
        entityType: 'staff_attendance',
        entityId: record.id,
        details: `${targetUser.fullName} · ${record.status} (${todayCat})`,
      });

      res.json({ attendance: record });
    } catch (error) {
      console.error('Staff attendance clock failed:', error);
      res.status(400).json({ error: 'Unable to update staff attendance.' });
    }
  }
);

// ============ CASH SESSIONS, SYNC LOGS & ADMIN BACKUP ============

app.get(
  '/api/cash-sessions',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req, res) => {
    try {
      const branchId =
        typeof req.query.branchId === 'string' && req.query.branchId !== 'all'
          ? req.query.branchId
          : undefined;

      const rows = await db
        .select({
          id: cashSessions.id,
          branchId: cashSessions.branchId,
          branchName: branches.branchName,
          cashierId: cashSessions.cashierId,
          cashierName: cashSessions.cashierName,
          openingFloat: cashSessions.openingFloat,
          expectedCash: cashSessions.expectedCash,
          countedCash: cashSessions.countedCash,
          variance: cashSessions.variance,
          status: cashSessions.status,
          notes: cashSessions.notes,
          openedAt: cashSessions.openedAt,
          closedAt: cashSessions.closedAt,
        })
        .from(cashSessions)
        .innerJoin(branches, eq(cashSessions.branchId, branches.id))
        .where(branchId ? eq(cashSessions.branchId, branchId) : undefined)
        .orderBy(desc(cashSessions.openedAt))
        .limit(30);

      res.json({
        cashSessions: rows.map((r) => ({
          ...r,
          openingFloat: Number(r.openingFloat),
          expectedCash: Number(r.expectedCash),
          countedCash: r.countedCash !== null ? Number(r.countedCash) : null,
          variance: r.variance !== null ? Number(r.variance) : null,
        })),
      });
    } catch (error) {
      console.error('Cash sessions fetch failed:', error);
      res.status(500).json({ error: 'Unable to load cashier cash sessions.' });
    }
  }
);

app.post(
  '/api/cash-sessions/open',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req: AuthRequest, res) => {
    try {
      const { branchId, openingFloat, notes } = req.body ?? {};
      const floatAmt = Number(openingFloat ?? 500);
      if (!branchId || !Number.isFinite(floatAmt) || floatAmt < 0) {
        res.status(400).json({ error: 'Branch and valid non-negative opening float required.' });
        return;
      }

      const [existingOpen] = await db
        .select()
        .from(cashSessions)
        .where(and(eq(cashSessions.branchId, branchId), eq(cashSessions.status, 'OPEN')))
        .limit(1);

      if (existingOpen) {
        res.status(409).json({
          error: 'An open cash session already exists for this branch. Close it before opening a new till.',
        });
        return;
      }

      const [created] = await db
        .insert(cashSessions)
        .values({
          branchId,
          cashierId: req.dbUser!.id,
          cashierName: req.dbUser!.fullName,
          openingFloat: floatAmt.toFixed(2),
          expectedCash: floatAmt.toFixed(2),
          status: 'OPEN',
          notes: notes ? String(notes).trim() : 'Supermarket till opened',
        })
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'CASH_SESSION_OPENED',
        entityType: 'cash_sessions',
        entityId: created.id,
        details: `${req.dbUser!.fullName} opened till with float K${floatAmt.toFixed(2)}`,
      });

      res.status(201).json({
        cashSession: {
          ...created,
          openingFloat: Number(created.openingFloat),
          expectedCash: Number(created.expectedCash),
        },
      });
    } catch (error) {
      console.error('Open cash session failed:', error);
      res.status(400).json({ error: 'Unable to open cash session.' });
    }
  }
);

app.post(
  '/api/cash-sessions/:id/close',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req: AuthRequest, res) => {
    try {
      const sessionId = String(req.params.id || '').trim();
      const countedAmt = Number(req.body?.countedCash);
      const notes = req.body?.notes ? String(req.body.notes).trim() : undefined;

      if (!Number.isFinite(countedAmt) || countedAmt < 0) {
        res.status(400).json({ error: 'Valid non-negative counted cash amount required.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(cashSessions)
        .where(eq(cashSessions.id, sessionId))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Cash session not found.' });
        return;
      }
      if (existing.status === 'CLOSED') {
        res.status(400).json({ error: 'Cash session is already closed.' });
        return;
      }

      const variance = countedAmt - Number(existing.expectedCash);
      const [updated] = await db
        .update(cashSessions)
        .set({
          countedCash: countedAmt.toFixed(2),
          variance: variance.toFixed(2),
          status: 'CLOSED',
          closedAt: new Date(),
          notes: notes || existing.notes,
        })
        .where(eq(cashSessions.id, sessionId))
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'CASH_SESSION_CLOSED',
        entityType: 'cash_sessions',
        entityId: sessionId,
        details: `Closed till: Expected K${Number(existing.expectedCash).toFixed(2)}, Counted K${countedAmt.toFixed(2)}, Variance K${variance.toFixed(2)}`,
      });

      res.json({
        cashSession: {
          ...updated,
          openingFloat: Number(updated.openingFloat),
          expectedCash: Number(updated.expectedCash),
          countedCash: Number(updated.countedCash),
          variance: Number(updated.variance),
        },
      });
    } catch (error) {
      console.error('Close cash session failed:', error);
      res.status(400).json({ error: 'Unable to close cash session.' });
    }
  }
);

app.get(
  '/api/sync-logs',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (_req, res) => {
    try {
      const rows = await db
        .select({
          id: syncLogs.id,
          branchId: syncLogs.branchId,
          branchName: branches.branchName,
          clientSyncId: syncLogs.clientSyncId,
          deviceLabel: syncLogs.deviceLabel,
          recordsCount: syncLogs.recordsCount,
          status: syncLogs.status,
          notes: syncLogs.notes,
          syncedAt: syncLogs.syncedAt,
        })
        .from(syncLogs)
        .leftJoin(branches, eq(syncLogs.branchId, branches.id))
        .orderBy(desc(syncLogs.syncedAt))
        .limit(40);

      res.json({ syncLogs: rows });
    } catch (error) {
      console.error('Sync logs fetch failed:', error);
      res.status(500).json({ error: 'Unable to load offline sync logs.' });
    }
  }
);

app.get(
  '/api/admin/backup',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthRequest, res) => {
    try {
      const [
        allBranches,
        allCategories,
        allProducts,
        allBarcodes,
        allInventory,
        allSuppliers,
        allPurchases,
        allSupplierPayments,
        allReceipts,
        allOrders,
        allPayments,
        allExpenses,
        allEquity,
        allLoans,
        allLoanRepayments,
        allFixedAssets,
        allCashFlowEntries,
        allCashSessions,
        recentAuditLogs,
      ] = await Promise.all([
        db.select().from(branches),
        db.select().from(categories),
        db.select().from(products),
        db.select().from(productBarcodes),
        db.select().from(inventory),
        db.select().from(suppliers),
        db.select().from(purchases),
        db.select().from(supplierPayments),
        db.select().from(goodsReceipts),
        db.select().from(orders),
        db.select().from(payments),
        db.select().from(expenses),
        db.select().from(equityTransactions),
        db.select().from(loans),
        db.select().from(loanRepayments),
        db.select().from(fixedAssets),
        db.select().from(cashFlowEntries),
        db.select().from(cashSessions),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(200),
      ]);

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'DATABASE_BACKUP_EXPORTED',
        entityType: 'system',
        entityId: 'postgresql-backup',
        details: `Full InnoWear Fashion Collection PostgreSQL backup snapshot exported by ${req.dbUser!.email}`,
      });

      res.json({
        exportedAt: new Date().toISOString(),
        system: 'INNOWEAR FASHION COLLECTION — Enterprise Management System (Zambia)',
        currency: 'ZMW',
        exportedBy: req.dbUser!.email,
        tables: {
          branches: allBranches,
          categories: allCategories,
          products: allProducts,
          productBarcodes: allBarcodes,
          inventory: allInventory,
          suppliers: allSuppliers,
          purchases: allPurchases,
          supplierPayments: allSupplierPayments,
          goodsReceipts: allReceipts,
          orders: allOrders,
          payments: allPayments,
          expenses: allExpenses,
          equityTransactions: allEquity,
          loans: allLoans,
          loanRepayments: allLoanRepayments,
          fixedAssets: allFixedAssets,
          cashFlowEntries: allCashFlowEntries,
          cashSessions: allCashSessions,
          auditLogs: recentAuditLogs,
        },
      });
    } catch (error) {
      console.error('Admin backup export failed:', error);
      res.status(500).json({ error: 'Unable to generate database backup snapshot.' });
    }
  }
);

// ============ AUTO-PAYMENTS & NOTIFICATION CENTRE ROUTES ============

app.get(
  '/api/notifications',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req, res) => {
    try {
      await maybeAutoGenerateClosingReport();

      const branchId =
        typeof req.query.branchId === 'string' && req.query.branchId !== 'all'
          ? req.query.branchId
          : undefined;

      const [
        notifRows,
        ruleRows,
        channelRows,
        allPayments,
        refundRows,
        orderCandidates,
        liveDailyClosing,
        closingRows,
      ] = await Promise.all([
        db
          .select({
            id: notifications.id,
            branchId: notifications.branchId,
            branchName: branches.branchName,
            orderId: notifications.orderId,
            orderNumber: orders.orderNumber,
            paymentId: notifications.paymentId,
            customerId: notifications.customerId,
            eventType: notifications.eventType,
            severity: notifications.severity,
            badgeLabel: notifications.badgeLabel,
            recipientType: notifications.recipientType,
            recipientLabel: notifications.recipientLabel,
            recipientContact: notifications.recipientContact,
            channel: notifications.channel,
            title: notifications.title,
            message: notifications.message,
            deliveryStatus: notifications.deliveryStatus,
            isRead: notifications.isRead,
            metadataJson: notifications.metadataJson,
            createdAt: notifications.createdAt,
          })
          .from(notifications)
          .leftJoin(branches, eq(notifications.branchId, branches.id))
          .leftJoin(orders, eq(notifications.orderId, orders.id))
          .where(branchId ? eq(notifications.branchId, branchId) : undefined)
          .orderBy(desc(notifications.createdAt))
          .limit(80),
        db.select().from(notificationRules).orderBy(notificationRules.ruleKey),
        db.select().from(notificationChannels).orderBy(notificationChannels.channelKey),
        db.select().from(payments),
        db.select().from(refunds),
        listOrderNotificationCandidates(),
        buildLiveDailyClosingSnapshot(),
        db
          .select()
          .from(dailyClosingReports)
          .orderBy(desc(dailyClosingReports.reportDate))
          .limit(14),
      ]);

      const confirmedList = allPayments.filter((p) => p.providerStatus === 'CONFIRMED');
      const pendingList = allPayments.filter(
        (p) => p.providerStatus === 'PENDING_CONFIRMATION'
      );
      const failedList = allPayments.filter((p) => p.providerStatus === 'FAILED');

      const summary = {
        confirmedPaymentsZmw: Number(
          confirmedList.reduce((s, p) => s + Number(p.amount), 0).toFixed(2)
        ),
        confirmedCount: confirmedList.length,
        pendingPaymentsZmw: Number(
          pendingList.reduce((s, p) => s + Number(p.amount), 0).toFixed(2)
        ),
        pendingCount: pendingList.length,
        failedPaymentsZmw: Number(
          failedList.reduce((s, p) => s + Number(p.amount), 0).toFixed(2)
        ),
        failedCount: failedList.length,
        refundedZmw: Number(
          refundRows.reduce((s, r) => s + Number(r.amount), 0).toFixed(2)
        ),
        unreadCount: notifRows.filter((n) => !n.isRead).length,
      };

      res.json({
        summary,
        notifications: notifRows,
        rules: ruleRows,
        channels: channelRows,
        orderCandidates,
        liveDailyClosing,
        closingReports: closingRows.map((c) => ({
          ...c,
          totalSalesZmw: Number(c.totalSalesZmw),
          confirmedPaymentsZmw: Number(c.confirmedPaymentsZmw),
          pendingPaymentsZmw: Number(c.pendingPaymentsZmw),
          failedPaymentsZmw: Number(c.failedPaymentsZmw),
          outstandingBalancesZmw: Number(c.outstandingBalancesZmw),
          dailyProfitZmw: Number(c.dailyProfitZmw),
        })),
      });
    } catch (error) {
      console.error('Notifications centre fetch failed:', error);
      res.status(500).json({ error: 'Unable to load payment notification centre.' });
    }
  }
);

app.patch(
  '/api/notifications/:id/read',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req, res) => {
    try {
      const notifId = String(req.params.id || '').trim();
      const [updated] = await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.id, notifId))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Notification not found.' });
        return;
      }
      res.json({ notification: updated });
    } catch (error) {
      console.error('Mark notification read failed:', error);
      res.status(400).json({ error: 'Unable to update notification status.' });
    }
  }
);

app.post(
  '/api/notifications/read-all',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (_req, res) => {
    try {
      await db.update(notifications).set({ isRead: true }).where(eq(notifications.isRead, false));
      res.json({ ok: true });
    } catch (error) {
      console.error('Mark all read failed:', error);
      res.status(400).json({ error: 'Unable to mark notifications as read.' });
    }
  }
);

app.patch(
  '/api/notification-rules/:id',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const ruleId = String(req.params.id || '').trim();
      const { isEnabled, channelsJson } = req.body ?? {};
      const [existing] = await db
        .select()
        .from(notificationRules)
        .where(eq(notificationRules.id, ruleId))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Notification rule not found.' });
        return;
      }

      const [updated] = await db
        .update(notificationRules)
        .set({
          isEnabled: typeof isEnabled === 'boolean' ? isEnabled : existing.isEnabled,
          channelsJson: Array.isArray(channelsJson)
            ? channelsJson.map(String)
            : existing.channelsJson,
          updatedAt: new Date(),
        })
        .where(eq(notificationRules.id, ruleId))
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'NOTIFICATION_RULE_UPDATED',
        entityType: 'notification_rules',
        entityId: ruleId,
        details: `${updated.eventLabel} -> enabled:${updated.isEnabled} (${updated.channelsJson.join(', ')})`,
      });

      res.json({ rule: updated });
    } catch (error) {
      console.error('Notification rule update failed:', error);
      res.status(400).json({ error: 'Unable to update notification rule.' });
    }
  }
);

app.patch(
  '/api/notification-channels/:id',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const channelId = String(req.params.id || '').trim();
      const { isEnabled } = req.body ?? {};
      const [existing] = await db
        .select()
        .from(notificationChannels)
        .where(eq(notificationChannels.id, channelId))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Notification channel not found.' });
        return;
      }

      const [updated] = await db
        .update(notificationChannels)
        .set({
          isEnabled: typeof isEnabled === 'boolean' ? isEnabled : existing.isEnabled,
          updatedAt: new Date(),
        })
        .where(eq(notificationChannels.id, channelId))
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'NOTIFICATION_CHANNEL_UPDATED',
        entityType: 'notification_channels',
        entityId: channelId,
        details: `${updated.channelName} -> enabled:${updated.isEnabled}`,
      });

      res.json({ channel: updated });
    } catch (error) {
      console.error('Notification channel update failed:', error);
      res.status(400).json({ error: 'Unable to update notification channel.' });
    }
  }
);

app.post(
  '/api/payments/events',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req: AuthRequest, res) => {
    try {
      const {
        orderId,
        eventType,
        amount,
        referenceNumber,
        idempotencyKey,
        reason,
      } = req.body ?? {};

      if (!orderId || !eventType) {
        res.status(400).json({ error: 'Target order and payment event type are required.' });
        return;
      }

      const cleanEvent = String(eventType).trim();
      const cleanRef = String(referenceNumber || '').trim();
      const cleanIdem = String(idempotencyKey || '').trim() || null;
      const cleanReason = String(reason || '').trim();

      const outcome = await db.transaction(async (tx) => {
        const [order] = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, String(orderId)))
          .limit(1);
        if (!order) {
          throw new Error('Selected order was not found.');
        }

        const [cust] = await tx
          .select()
          .from(customers)
          .where(eq(customers.id, order.customerId))
          .limit(1);

        const orderPayments = await tx
          .select()
          .from(payments)
          .where(eq(payments.orderId, order.id))
          .orderBy(desc(payments.paidAt));

        const latestPayment = orderPayments[0] || null;
        const orderTotal = Number(order.totalAmount);
        const currentPaid = Number(order.amountPaid);
        const remaining = Math.max(0, orderTotal - currentPaid);
        const eventAmt =
          Number.isFinite(Number(amount)) && Number(amount) > 0
            ? Number(amount)
            : latestPayment
              ? Number(latestPayment.amount)
              : remaining > 0
                ? remaining
                : orderTotal;

        // 1. Explicit duplicate event OR idempotency/reference collision check
        const idempotencyMatch = cleanIdem
          ? await tx
              .select()
              .from(payments)
              .where(eq(payments.idempotencyKey, cleanIdem))
              .limit(1)
          : [];

        const refDuplicateMatch =
          cleanRef && cleanEvent !== 'duplicate_payment_detected'
            ? orderPayments.find(
                (p) =>
                  p.referenceNumber === cleanRef && p.providerStatus === 'CONFIRMED'
              )
            : null;

        if (
          cleanEvent === 'duplicate_payment_detected' ||
          idempotencyMatch.length > 0 ||
          refDuplicateMatch
        ) {
          const dupRef = cleanRef || refDuplicateMatch?.referenceNumber || cleanIdem || order.orderNumber;
          await dispatchAutoNotification(tx, {
            ruleKey: 'suspicious_payment',
            branchId: order.branchId,
            orderId: order.id,
            paymentId: latestPayment?.id ?? null,
            customerId: order.customerId,
            eventType: 'duplicate_payment',
            severity: 'danger',
            badgeLabel: 'Alert',
            recipientType: 'admin',
            recipientLabel: 'Administrator',
            preferredChannel: 'website',
            title: 'Duplicate payment detected',
            message: `Duplicate payment attempt blocked on ${order.orderNumber} (Ref: ${dupRef}, K${eventAmt.toFixed(2)}). Administrator alerted immediately.`,
            metadata: {
              orderNumber: order.orderNumber,
              referenceNumber: dupRef,
              amount: eventAmt,
            },
          });

          await tx.insert(auditLogs).values({
            userId: req.dbUser!.id,
            userEmail: req.dbUser!.email,
            action: 'DUPLICATE_PAYMENT_ALERTED',
            entityType: 'orders',
            entityId: order.id,
            details: `Duplicate payment blocked for ${order.orderNumber} · Ref ${dupRef} (K${eventAmt.toFixed(2)})`,
          });

          return {
            duplicateDetected: true,
            order,
            payment: latestPayment,
            whatsappMessage: null,
          };
        }

        // 2. Refund completed
        if (cleanEvent === 'refund_completed') {
          if (currentPaid <= 0) {
            throw new Error('Cannot issue a refund because this order has K0.00 paid.');
          }
          const refundAmt = Math.min(currentPaid, eventAmt);
          const refundRef = cleanRef || `RFD-${Date.now().toString().slice(-6)}`;
          const refundReasonText = cleanReason || 'Customer return / order adjustment';
          const refundRail = latestPayment?.paymentMethod || 'MTN MoMo';

          const [createdRefund] = await tx
            .insert(refunds)
            .values({
              orderId: order.id,
              paymentId: latestPayment?.id ?? null,
              amount: refundAmt.toFixed(2),
              reason: refundReasonText,
              refundMethod: refundRail,
              referenceNumber: refundRef,
              status: 'COMPLETED',
              processedBy: req.dbUser!.email,
            })
            .returning();

          const nextPaid = Math.max(0, currentPaid - refundAmt);
          const [updatedOrder] = await tx
            .update(orders)
            .set({
              amountPaid: nextPaid.toFixed(2),
              orderStatus: nextPaid === 0 ? 'cancelled' : order.orderStatus,
            })
            .where(eq(orders.id, order.id))
            .returning();

          if (latestPayment && nextPaid === 0) {
            await tx
              .update(payments)
              .set({
                paymentStatus: 'refunded',
                providerStatus: 'REFUNDED',
                gatewayEventType: 'refund_completed',
              })
              .where(eq(payments.id, latestPayment.id));
          }

          const waMessage = formatWhatsAppCustomerMessage({
            orderNumber: order.orderNumber,
            amount: refundAmt,
            paymentStatusLabel: 'REFUNDED',
            paymentMethod: refundRail,
            customerName: cust?.fullName,
          });

          await dispatchAutoNotification(tx, {
            ruleKey: 'payment_confirmation',
            branchId: order.branchId,
            orderId: order.id,
            paymentId: latestPayment?.id ?? null,
            customerId: order.customerId,
            eventType: 'refund_completed',
            severity: 'warning',
            badgeLabel: 'Refund',
            recipientType: 'customer',
            recipientLabel: `${cust?.fullName || 'Customer'} & Administrator`,
            recipientContact: cust?.phone ?? null,
            preferredChannel: 'whatsapp',
            title: 'Refund completed',
            message: `Refund of K${refundAmt.toFixed(2)} completed via ${refundRail} for ${order.orderNumber} (${refundRef}).`,
            metadata: {
              refundId: createdRefund.id,
              orderNumber: order.orderNumber,
              amount: refundAmt,
              whatsappPreview: waMessage,
            },
          });

          await tx.insert(auditLogs).values({
            userId: req.dbUser!.id,
            userEmail: req.dbUser!.email,
            action: 'REFUND_COMPLETED',
            entityType: 'refunds',
            entityId: createdRefund.id,
            details: `${order.orderNumber} · Refunded K${refundAmt.toFixed(2)} (${refundReasonText})`,
          });

          return {
            duplicateDetected: false,
            order: updatedOrder,
            payment: latestPayment,
            refund: createdRefund,
            whatsappMessage: waMessage,
          };
        }

        // 3. Payment failed
        if (cleanEvent === 'payment_failed') {
          const failReason = cleanReason || 'Provider declined or timed out';
          const failMethod = latestPayment?.paymentMethod || 'MTN MoMo';
          const failRef = cleanRef || latestPayment?.referenceNumber || `FAIL-${Date.now().toString().slice(-6)}`;

          const [failedPayment] =
            latestPayment && latestPayment.providerStatus === 'PENDING_CONFIRMATION'
              ? await tx
                  .update(payments)
                  .set({
                    providerConfirmed: false,
                    providerStatus: 'FAILED',
                    paymentStatus: 'failed',
                    failureReason: failReason,
                    gatewayEventType: 'payment_failed',
                    referenceNumber: failRef,
                    confirmedAt: new Date(),
                  })
                  .where(eq(payments.id, latestPayment.id))
                  .returning()
              : await tx
                  .insert(payments)
                  .values({
                    orderId: order.id,
                    paymentMethod: failMethod,
                    amount: eventAmt.toFixed(2),
                    referenceNumber: failRef,
                    idempotencyKey: cleanIdem,
                    gatewayEventType: 'payment_failed',
                    failureReason: failReason,
                    paymentStatus: 'failed',
                    providerConfirmed: false,
                    providerStatus: 'FAILED',
                    confirmedAt: new Date(),
                  })
                  .returning();

          const waMessage = formatWhatsAppCustomerMessage({
            orderNumber: order.orderNumber,
            amount: Number(failedPayment.amount),
            paymentStatusLabel: 'FAILED',
            paymentMethod: failedPayment.paymentMethod,
            customerName: cust?.fullName,
          });

          await dispatchAutoNotification(tx, {
            ruleKey: 'payment_confirmation',
            branchId: order.branchId,
            orderId: order.id,
            paymentId: failedPayment.id,
            customerId: order.customerId,
            eventType: 'payment_failed',
            severity: 'danger',
            badgeLabel: 'Failed',
            recipientType: 'admin',
            recipientLabel: 'Administrator & Customer',
            recipientContact: cust?.phone ?? null,
            preferredChannel: 'sms',
            title: 'Payment failed',
            message: `K${Number(failedPayment.amount).toFixed(2)} ${failedPayment.paymentMethod} payment failed for ${order.orderNumber}: ${failReason}.`,
            metadata: {
              orderNumber: order.orderNumber,
              paymentMethod: failedPayment.paymentMethod,
              failureReason: failReason,
              whatsappPreview: waMessage,
            },
          });

          const totalFailedOnOrder =
            orderPayments.filter((p) => p.providerStatus === 'FAILED').length + 1;
          if (totalFailedOnOrder >= 2) {
            await dispatchAutoNotification(tx, {
              ruleKey: 'suspicious_payment',
              branchId: order.branchId,
              orderId: order.id,
              paymentId: failedPayment.id,
              customerId: order.customerId,
              eventType: 'suspicious_payment',
              severity: 'danger',
              badgeLabel: 'Alert',
              recipientType: 'admin',
              recipientLabel: 'Administrator',
              preferredChannel: 'website',
              title: 'Suspicious payment alert',
              message: `${totalFailedOnOrder} failed payment attempts detected for ${order.orderNumber}. Please inspect before dispatching.`,
              metadata: { orderNumber: order.orderNumber, failedAttempts: totalFailedOnOrder },
            });
          }

          await tx.insert(auditLogs).values({
            userId: req.dbUser!.id,
            userEmail: req.dbUser!.email,
            action: 'PAYMENT_EVENT_FAILED',
            entityType: 'payments',
            entityId: failedPayment.id,
            details: `${order.orderNumber} · K${Number(failedPayment.amount).toFixed(2)} failed (${failReason})`,
          });

          return {
            duplicateDetected: false,
            order,
            payment: failedPayment,
            whatsappMessage: waMessage,
          };
        }

        // 4. Payment pending
        if (cleanEvent === 'payment_pending') {
          const method = latestPayment?.paymentMethod || 'MTN MoMo';
          const pendingRef = cleanRef || `PND-${Date.now().toString().slice(-6)}`;

          const [pendingPay] =
            latestPayment && latestPayment.providerStatus === 'PENDING_CONFIRMATION'
              ? await tx
                  .update(payments)
                  .set({
                    referenceNumber: pendingRef,
                    gatewayEventType: 'payment_pending',
                  })
                  .where(eq(payments.id, latestPayment.id))
                  .returning()
              : await tx
                  .insert(payments)
                  .values({
                    orderId: order.id,
                    paymentMethod: method,
                    amount: eventAmt.toFixed(2),
                    referenceNumber: pendingRef,
                    idempotencyKey: cleanIdem,
                    gatewayEventType: 'payment_pending',
                    paymentStatus: 'pending',
                    providerConfirmed: false,
                    providerStatus: 'PENDING_CONFIRMATION',
                  })
                  .returning();

          const waMessage = formatWhatsAppCustomerMessage({
            orderNumber: order.orderNumber,
            amount: Number(pendingPay.amount),
            paymentStatusLabel: 'PENDING',
            paymentMethod: method,
            customerName: cust?.fullName,
          });

          await dispatchAutoNotification(tx, {
            ruleKey: 'payment_confirmation',
            branchId: order.branchId,
            orderId: order.id,
            paymentId: pendingPay.id,
            customerId: order.customerId,
            eventType: 'payment_pending',
            severity: 'pending',
            badgeLabel: 'Pending',
            recipientType: 'admin',
            recipientLabel: 'Administrator & Customer',
            recipientContact: cust?.phone ?? null,
            preferredChannel: 'website',
            title: 'Payment pending',
            message: `K${Number(pendingPay.amount).toFixed(2)} awaiting ${method} confirmation (${order.orderNumber}).`,
            metadata: {
              orderNumber: order.orderNumber,
              paymentMethod: method,
              whatsappPreview: waMessage,
            },
          });

          return {
            duplicateDetected: false,
            order,
            payment: pendingPay,
            whatsappMessage: waMessage,
          };
        }

        // 5. Confirmed provider rail events: Airtel Money, MTN MoMo, Zamtel Money, Bank verified
        const railLabelMap: Record<string, string> = {
          airtel_money_received: 'Airtel Money',
          mtn_momo_received: 'MTN MoMo',
          zamtel_money_received: 'Zamtel Money',
          bank_payment_verified: 'Bank Transfer',
        };
        const resolvedMethod = railLabelMap[cleanEvent];
        if (!resolvedMethod) {
          throw new Error(`Unsupported payment event type: ${cleanEvent}`);
        }

        const confirmRef =
          cleanRef || `${resolvedMethod.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-6)}`;

        let confirmedPayment;
        let creditAmount = eventAmt;

        if (latestPayment && latestPayment.providerStatus === 'PENDING_CONFIRMATION') {
          creditAmount = Number(latestPayment.amount);
          const [updPay] = await tx
            .update(payments)
            .set({
              paymentMethod: resolvedMethod,
              referenceNumber: confirmRef,
              idempotencyKey: cleanIdem ?? latestPayment.idempotencyKey,
              gatewayEventType: cleanEvent,
              paymentStatus: 'paid',
              providerConfirmed: true,
              providerStatus: 'CONFIRMED',
              confirmedAt: new Date(),
            })
            .where(eq(payments.id, latestPayment.id))
            .returning();
          confirmedPayment = updPay;
        } else {
          const [insPay] = await tx
            .insert(payments)
            .values({
              orderId: order.id,
              paymentMethod: resolvedMethod,
              amount: creditAmount.toFixed(2),
              referenceNumber: confirmRef,
              idempotencyKey: cleanIdem,
              gatewayEventType: cleanEvent,
              paymentStatus: currentPaid + creditAmount >= orderTotal ? 'paid' : 'deposit',
              providerConfirmed: true,
              providerStatus: 'CONFIRMED',
              confirmedAt: new Date(),
            })
            .returning();
          confirmedPayment = insPay;
        }

        const nextAmountPaid = Math.min(orderTotal, currentPaid + creditAmount);
        const nextOrderStatus =
          nextAmountPaid >= orderTotal && order.orderStatus === 'pending'
            ? 'processing'
            : order.orderStatus;

        const [updatedOrder] = await tx
          .update(orders)
          .set({
            amountPaid: nextAmountPaid.toFixed(2),
            orderStatus: nextOrderStatus,
          })
          .where(eq(orders.id, order.id))
          .returning();

        const waMessage = formatWhatsAppCustomerMessage({
          orderNumber: order.orderNumber,
          amount: creditAmount,
          paymentStatusLabel: nextAmountPaid >= orderTotal ? 'PAID' : 'PARTIAL',
          paymentMethod: resolvedMethod,
          customerName: cust?.fullName,
        });

        await dispatchAutoNotification(tx, {
          ruleKey: 'payment_confirmation',
          branchId: order.branchId,
          orderId: order.id,
          paymentId: confirmedPayment.id,
          customerId: order.customerId,
          eventType: 'payment_confirmed',
          severity: 'success',
          badgeLabel: 'Success',
          recipientType: 'customer',
          recipientLabel: `${cust?.fullName || 'Customer'} & Administrator`,
          recipientContact: cust?.phone ?? null,
          preferredChannel: 'whatsapp',
          title:
            cleanEvent === 'bank_payment_verified'
              ? 'Bank payment verified'
              : 'Payment successful',
          message: `K${creditAmount.toFixed(2)} received through ${resolvedMethod} for ${order.orderNumber} (${confirmRef}). Customer account updated.`,
          metadata: {
            orderNumber: order.orderNumber,
            paymentMethod: resolvedMethod,
            referenceNumber: confirmRef,
            whatsappPreview: waMessage,
          },
        });

        await dispatchAutoNotification(tx, {
          ruleKey: 'payment_confirmation',
          branchId: order.branchId,
          orderId: order.id,
          paymentId: confirmedPayment.id,
          customerId: order.customerId,
          eventType: 'receipt_generated',
          severity: 'success',
          badgeLabel: 'Success',
          recipientType: 'customer',
          recipientLabel: cust?.fullName || 'Customer',
          recipientContact: cust?.email || cust?.phone || null,
          preferredChannel: 'email',
          title: 'Receipt generated',
          message: `Payment receipt for ${order.orderNumber} (K${creditAmount.toFixed(2)}) is ready for the customer.`,
          metadata: { orderNumber: order.orderNumber },
        });

        await tx.insert(auditLogs).values({
          userId: req.dbUser!.id,
          userEmail: req.dbUser!.email,
          action: 'AUTO_PAYMENT_CONFIRMED',
          entityType: 'payments',
          entityId: confirmedPayment.id,
          details: `${order.orderNumber} · ${resolvedMethod} K${creditAmount.toFixed(2)} verified (${confirmRef})`,
        });

        return {
          duplicateDetected: false,
          order: updatedOrder,
          payment: confirmedPayment,
          whatsappMessage: waMessage,
        };
      });

      res.status(outcome.duplicateDetected ? 409 : 200).json(outcome);
    } catch (error) {
      console.error('Payment event processing failed:', error);
      const msg = error instanceof Error ? error.message : 'Unable to process payment event.';
      res.status(400).json({ error: msg });
    }
  }
);

app.post(
  '/api/notifications/remind-unpaid/:orderId',
  requireAuth,
  requireRoles('admin', 'manager', 'cashier', 'staff'),
  async (req: AuthRequest, res) => {
    try {
      const orderId = String(req.params.orderId || '').trim();
      const [order] = await db
        .select()
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);

      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      const balance = Math.max(0, Number(order.totalAmount) - Number(order.amountPaid));
      if (balance <= 0) {
        res.status(400).json({ error: `Order ${order.orderNumber} has no unpaid balance.` });
        return;
      }

      const [cust] = await db
        .select()
        .from(customers)
        .where(eq(customers.id, order.customerId))
        .limit(1);

      const notif = await dispatchAutoNotification(db, {
        ruleKey: 'unpaid_order',
        branchId: order.branchId,
        orderId: order.id,
        customerId: order.customerId,
        eventType: 'unpaid_reminder',
        severity: 'warning',
        badgeLabel: 'Alert',
        recipientType: 'customer',
        recipientLabel: cust?.fullName || 'Customer',
        recipientContact: cust?.phone ?? null,
        preferredChannel: 'whatsapp',
        title: 'Unpaid order reminder',
        message: `Payment reminder sent to ${cust?.fullName || 'Customer'} for ${order.orderNumber} (Balance due: K${balance.toFixed(2)}).`,
        metadata: {
          orderNumber: order.orderNumber,
          balanceDue: balance,
          whatsappPreview: formatWhatsAppCustomerMessage({
            orderNumber: order.orderNumber,
            amount: balance,
            paymentStatusLabel: 'PENDING',
            customerName: cust?.fullName,
          }),
        },
      });

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        userEmail: req.dbUser!.email,
        action: 'UNPAID_ORDER_REMINDER_SENT',
        entityType: 'orders',
        entityId: order.id,
        details: `Sent payment reminder for ${order.orderNumber} (K${balance.toFixed(2)})`,
      });

      res.json({ notification: notif, balanceDue: balance });
    } catch (error) {
      console.error('Unpaid reminder failed:', error);
      res.status(400).json({ error: 'Unable to send payment reminder.' });
    }
  }
);

app.get(
  '/api/reports/daily-closing',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (_req, res) => {
    try {
      await maybeAutoGenerateClosingReport();
      const [liveDailyClosing, reportsList] = await Promise.all([
        buildLiveDailyClosingSnapshot(),
        db
          .select()
          .from(dailyClosingReports)
          .orderBy(desc(dailyClosingReports.reportDate))
          .limit(30),
      ]);

      res.json({
        liveDailyClosing,
        closingReports: reportsList.map((c) => ({
          ...c,
          totalSalesZmw: Number(c.totalSalesZmw),
          confirmedPaymentsZmw: Number(c.confirmedPaymentsZmw),
          pendingPaymentsZmw: Number(c.pendingPaymentsZmw),
          failedPaymentsZmw: Number(c.failedPaymentsZmw),
          outstandingBalancesZmw: Number(c.outstandingBalancesZmw),
          dailyProfitZmw: Number(c.dailyProfitZmw),
        })),
      });
    } catch (error) {
      console.error('Daily closing report fetch failed:', error);
      res.status(500).json({ error: 'Unable to load daily closing reports.' });
    }
  }
);

app.post(
  '/api/reports/daily-closing',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthRequest, res) => {
    try {
      const result = await generateOrGetDailyClosingReport({
        generatedBy: req.dbUser!.email,
        triggerType: 'MANUAL',
        overwrite: true,
      });

      res.status(result.created ? 201 : 200).json({
        report: {
          ...result.report,
          totalSalesZmw: Number(result.report.totalSalesZmw),
          confirmedPaymentsZmw: Number(result.report.confirmedPaymentsZmw),
          pendingPaymentsZmw: Number(result.report.pendingPaymentsZmw),
          failedPaymentsZmw: Number(result.report.failedPaymentsZmw),
          outstandingBalancesZmw: Number(result.report.outstandingBalancesZmw),
          dailyProfitZmw: Number(result.report.dailyProfitZmw),
        },
      });
    } catch (error) {
      console.error('Generate daily closing report failed:', error);
      res.status(500).json({ error: 'Unable to generate daily closing report.' });
    }
  }
);

// ============ VITE / STATIC FRONTEND SERVING ============

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`REMS Supermarket Enterprise server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
