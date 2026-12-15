import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  branches,
  customers,
  dailyClosingReports,
  deliveries,
  expenses,
  inventory,
  notificationChannels,
  notificationRules,
  notifications,
  orderItems,
  orders,
  payments,
  products,
  productVariants,
} from '../db/schema.ts';
import { evaluateZambiaSecurityStatus, getSecuritySettings } from './security.ts';

type DbLike = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export const DEFAULT_NOTIFICATION_RULES: Array<{
  ruleKey: string;
  eventLabel: string;
  recipientSummary: string;
  channelsJson: string[];
  isEnabled: boolean;
  description: string;
}> = [
  {
    ruleKey: 'payment_confirmation',
    eventLabel: 'Payment confirmation',
    recipientSummary: 'Customer and administrator',
    channelsJson: ['website', 'whatsapp', 'sms', 'email'],
    isEnabled: true,
    description:
      'Confirms Airtel Money, MTN MoMo, Zamtel Money, or Bank payments, updates customer balances, and issues receipt notices.',
  },
  {
    ruleKey: 'new_order',
    eventLabel: 'New order',
    recipientSummary: 'Administrator and sales staff',
    channelsJson: ['website', 'android_push', 'email'],
    isEnabled: true,
    description: 'Alerts admin and store sales staff immediately when a new online or POS order arrives.',
  },
  {
    ruleKey: 'unpaid_order',
    eventLabel: 'Unpaid order',
    recipientSummary: 'Customer payment reminder',
    channelsJson: ['whatsapp', 'sms', 'website'],
    isEnabled: true,
    description: 'Sends automated payment reminders to customers with pending or partial balances.',
  },
  {
    ruleKey: 'low_stock',
    eventLabel: 'Low stock',
    recipientSummary: 'Inventory manager',
    channelsJson: ['website', 'android_push', 'email'],
    isEnabled: true,
    description: 'Notifies inventory managers whenever stock falls at or below branch reorder level.',
  },
  {
    ruleKey: 'order_dispatched',
    eventLabel: 'Order dispatched',
    recipientSummary: 'Customer',
    channelsJson: ['whatsapp', 'sms', 'website'],
    isEnabled: true,
    description: 'Notifies customers with tracking reference once their order leaves the store or warehouse.',
  },
  {
    ruleKey: 'delivery_completed',
    eventLabel: 'Delivery completed',
    recipientSummary: 'Customer',
    channelsJson: ['whatsapp', 'email', 'website'],
    isEnabled: true,
    description: 'Sends confirmation and final receipt summary to the customer upon completed delivery.',
  },
  {
    ruleKey: 'daily_closing_report',
    eventLabel: 'Daily closing report',
    recipientSummary: 'Administrator',
    channelsJson: ['website', 'email', 'android_push'],
    isEnabled: true,
    description:
      'Automatically generates and delivers the daily financial, payment, order, stock, and profit summary at closing time (CAT).',
  },
  {
    ruleKey: 'suspicious_payment',
    eventLabel: 'Suspicious / duplicate payment',
    recipientSummary: 'Administrator immediately',
    channelsJson: ['website', 'sms', 'android_push'],
    isEnabled: true,
    description:
      'Flags duplicate references, idempotency collisions, repeated gateway failures, or anomalous payment attempts to Admin.',
  },
];

function detectChannelReadiness(channelKey: string): {
  providerStatus: 'ACTIVE_INTERNAL' | 'CONFIGURED' | 'PROVIDER_REQUIRED';
  providerName: string;
} {
  if (channelKey === 'website') {
    return { providerStatus: 'ACTIVE_INTERNAL', providerName: 'Built-in Admin Notification Centre' };
  }
  if (channelKey === 'whatsapp') {
    const ready = Boolean(process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
    return {
      providerStatus: ready ? 'CONFIGURED' : 'PROVIDER_REQUIRED',
      providerName: 'WhatsApp Business Cloud API',
    };
  }
  if (channelKey === 'sms') {
    const ready = Boolean(process.env.SMS_API_KEY || process.env.AFRICASTALKING_API_KEY);
    return {
      providerStatus: ready ? 'CONFIGURED' : 'PROVIDER_REQUIRED',
      providerName: 'Zambia SMS Gateway (AfricasTalking / Twilio)',
    };
  }
  if (channelKey === 'email') {
    const ready = Boolean(process.env.SMTP_HOST || process.env.RESEND_API_KEY);
    return {
      providerStatus: ready ? 'CONFIGURED' : 'PROVIDER_REQUIRED',
      providerName: 'Transactional Email (SMTP / Resend)',
    };
  }
  if (channelKey === 'android_push') {
    const ready = Boolean(process.env.FCM_SERVER_KEY || process.env.FIREBASE_SERVICE_ACCOUNT);
    return {
      providerStatus: ready ? 'CONFIGURED' : 'PROVIDER_REQUIRED',
      providerName: 'Firebase Cloud Messaging (Android)',
    };
  }
  return { providerStatus: 'PROVIDER_REQUIRED', providerName: 'External Provider' };
}

export const DEFAULT_NOTIFICATION_CHANNELS: Array<{
  channelKey: string;
  channelName: string;
  purpose: string;
  isEnabled: boolean;
}> = [
  {
    channelKey: 'whatsapp',
    channelName: 'WhatsApp Business',
    purpose: 'Customer payment and order messages',
    isEnabled: true,
  },
  {
    channelKey: 'sms',
    channelName: 'SMS',
    purpose: 'Payment and security alerts',
    isEnabled: true,
  },
  {
    channelKey: 'email',
    channelName: 'Email',
    purpose: 'Receipts and business reports',
    isEnabled: true,
  },
  {
    channelKey: 'android_push',
    channelName: 'Android push',
    purpose: 'Instant mobile notifications',
    isEnabled: true,
  },
  {
    channelKey: 'website',
    channelName: 'Website notifications',
    purpose: 'Admin notification centre',
    isEnabled: true,
  },
];

export async function ensureNotificationDefaults(txOrDb: DbLike = db): Promise<void> {
  for (const rule of DEFAULT_NOTIFICATION_RULES) {
    await txOrDb
      .insert(notificationRules)
      .values(rule)
      .onConflictDoNothing({ target: notificationRules.ruleKey });
  }

  for (const ch of DEFAULT_NOTIFICATION_CHANNELS) {
    const readiness = detectChannelReadiness(ch.channelKey);
    await txOrDb
      .insert(notificationChannels)
      .values({
        ...ch,
        providerStatus: readiness.providerStatus,
        providerName: readiness.providerName,
      })
      .onConflictDoUpdate({
        target: notificationChannels.channelKey,
        set: {
          providerStatus: readiness.providerStatus,
          providerName: readiness.providerName,
        },
      });
  }
}

export function formatWhatsAppCustomerMessage(params: {
  orderNumber: string;
  amount: number;
  paymentStatusLabel: 'PAID' | 'PENDING' | 'FAILED' | 'REFUNDED' | 'PARTIAL';
  paymentMethod?: string;
  customerName?: string;
}): string {
  const greeting = params.customerName && params.customerName !== 'Walk-in Customer'
    ? `Dear ${params.customerName},`
    : 'Dear valued customer,';

  if (params.paymentStatusLabel === 'REFUNDED') {
    return [
      'Refund processed successfully!',
      '',
      greeting,
      `We have completed a refund of K${params.amount.toFixed(2)} for your InnoWear Fashion Collection / REMS order.`,
      `Order number: ${params.orderNumber}`,
      'Payment status: REFUNDED',
      '',
      'Thank you for shopping with us.',
      'INNOWEAR FASHION COLLECTION',
      'Together We Grow, Together We Shine.',
    ].join('\n');
  }

  if (params.paymentStatusLabel === 'FAILED') {
    return [
      'Payment verification alert',
      '',
      greeting,
      `Your payment attempt of K${params.amount.toFixed(2)}${params.paymentMethod ? ` via ${params.paymentMethod}` : ''} could not be confirmed.`,
      `Order number: ${params.orderNumber}`,
      'Payment status: FAILED',
      '',
      'Please retry checkout or contact support.',
      'INNOWEAR FASHION COLLECTION',
      'Together We Grow, Together We Shine.',
    ].join('\n');
  }

  if (params.paymentStatusLabel === 'PENDING') {
    return [
      'Payment awaiting confirmation',
      '',
      greeting,
      `We are awaiting provider confirmation for your payment of K${params.amount.toFixed(2)}${params.paymentMethod ? ` via ${params.paymentMethod}` : ''}.`,
      `Order number: ${params.orderNumber}`,
      'Payment status: PENDING',
      '',
      'Thank you for shopping with us.',
      'INNOWEAR FASHION COLLECTION',
      'Together We Grow, Together We Shine.',
    ].join('\n');
  }

  return [
    'Payment received successfully!',
    '',
    greeting,
    `We have successfully received your payment of K${params.amount.toFixed(2)} for your InnoWear Fashion Collection order.`,
    `Order number: ${params.orderNumber}`,
    `Payment status: ${params.paymentStatusLabel}`,
    '',
    'Thank you for shopping with us.',
    'INNOWEAR FASHION COLLECTION',
    'Together We Grow, Together We Shine.',
  ].join('\n');
}

export async function dispatchAutoNotification(
  txOrDb: DbLike,
  input: {
    ruleKey: string;
    branchId?: string | null;
    orderId?: string | null;
    paymentId?: string | null;
    customerId?: string | null;
    eventType: string;
    severity: 'success' | 'pending' | 'info' | 'warning' | 'danger';
    badgeLabel: 'Success' | 'Pending' | 'New' | 'Alert' | 'Failed' | 'Refund';
    recipientType: 'customer' | 'admin' | 'sales_staff' | 'inventory_manager';
    recipientLabel: string;
    recipientContact?: string | null;
    preferredChannel?: 'website' | 'whatsapp' | 'sms' | 'email' | 'android_push';
    title: string;
    message: string;
    metadata?: Record<string, unknown>;
  }
) {
  const [rule] = await txOrDb
    .select()
    .from(notificationRules)
    .where(eq(notificationRules.ruleKey, input.ruleKey))
    .limit(1);

  if (rule && !rule.isEnabled) {
    return null;
  }

  const allChannels = await txOrDb.select().from(notificationChannels);
  const enabledChannelMap = new Map(
    allChannels.filter((c) => c.isEnabled).map((c) => [c.channelKey, c])
  );

  const ruleChannels = rule?.channelsJson?.length ? rule.channelsJson : ['website'];
  const dispatchedChannels = ruleChannels
    .filter((ck) => enabledChannelMap.has(ck))
    .map((ck) => {
      const ch = enabledChannelMap.get(ck)!;
      return {
        channelKey: ck,
        channelName: ch.channelName,
        status:
          ch.providerStatus === 'ACTIVE_INTERNAL' || ch.providerStatus === 'CONFIGURED'
            ? 'DELIVERED'
            : 'QUEUED_PROVIDER_REQUIRED',
      };
    });

  const primaryChannel =
    input.preferredChannel && enabledChannelMap.has(input.preferredChannel)
      ? input.preferredChannel
      : dispatchedChannels[0]?.channelKey || 'website';

  const primaryChannelMeta = enabledChannelMap.get(primaryChannel);
  const deliveryStatus =
    primaryChannel === 'website' || primaryChannelMeta?.providerStatus === 'CONFIGURED'
      ? 'DELIVERED_IN_APP'
      : 'QUEUED_PROVIDER_REQUIRED';

  const [created] = await txOrDb
    .insert(notifications)
    .values({
      branchId: input.branchId ?? null,
      orderId: input.orderId ?? null,
      paymentId: input.paymentId ?? null,
      customerId: input.customerId ?? null,
      eventType: input.eventType,
      severity: input.severity,
      badgeLabel: input.badgeLabel,
      recipientType: input.recipientType,
      recipientLabel: input.recipientLabel,
      recipientContact: input.recipientContact ?? null,
      channel: primaryChannel,
      title: input.title,
      message: input.message,
      deliveryStatus,
      isRead: false,
      metadataJson: {
        ...(input.metadata ?? {}),
        ruleKey: input.ruleKey,
        dispatchedChannels,
      },
    })
    .returning();

  return created;
}

export async function checkLowStockAndNotify(
  txOrDb: DbLike,
  params: { branchId: string; variantIds: string[] }
): Promise<number> {
  if (!params.variantIds.length) return 0;

  const rows = await txOrDb
    .select({
      branchName: branches.branchName,
      productName: products.productName,
      sku: productVariants.sku,
      quantity: inventory.quantity,
      reorderLevel: inventory.reorderLevel,
    })
    .from(inventory)
    .innerJoin(branches, eq(inventory.branchId, branches.id))
    .innerJoin(productVariants, eq(inventory.variantId, productVariants.id))
    .innerJoin(products, eq(productVariants.productId, products.id))
    .where(
      and(
        eq(inventory.branchId, params.branchId),
        inArray(inventory.variantId, params.variantIds),
        lte(inventory.quantity, inventory.reorderLevel)
      )
    );

  for (const r of rows) {
    await dispatchAutoNotification(txOrDb, {
      ruleKey: 'low_stock',
      branchId: params.branchId,
      eventType: 'low_stock',
      severity: 'warning',
      badgeLabel: 'Alert',
      recipientType: 'inventory_manager',
      recipientLabel: `${r.branchName} Inventory Manager`,
      preferredChannel: 'website',
      title: 'Low stock alert',
      message: `${r.productName} (${r.sku}) at ${r.branchName} reached reorder level (${r.quantity} left, min ${r.reorderLevel}).`,
      metadata: {
        branchName: r.branchName,
        productName: r.productName,
        sku: r.sku,
        quantity: r.quantity,
        reorderLevel: r.reorderLevel,
      },
    });
  }

  return rows.length;
}

function getCatDayBounds(reportDate: string): { startUtc: Date; endUtc: Date } {
  const [y, m, d] = reportDate.split('-').map(Number);
  const catOffsetMs = 2 * 60 * 60 * 1000;
  const startUtc = new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - catOffsetMs);
  const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60 * 1000);
  return { startUtc, endUtc };
}

export async function buildLiveDailyClosingSnapshot(reportDateOverride?: string) {
  const settings = await getSecuritySettings();
  const status = evaluateZambiaSecurityStatus(settings);
  const reportDate = reportDateOverride || status.zambiaDateStr;
  const { startUtc, endUtc } = getCatDayBounds(reportDate);

  const [todayOrders, allOpenOrders, todayPayments, todayExpenses, lowStockRows] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(and(gte(orders.createdAt, startUtc), sql`${orders.createdAt} < ${endUtc}`)),
    db.select().from(orders),
    db
      .select()
      .from(payments)
      .where(and(gte(payments.paidAt, startUtc), sql`${payments.paidAt} < ${endUtc}`)),
    db.select().from(expenses).where(eq(expenses.expenseDate, reportDate)),
    db
      .select({
        branchName: branches.branchName,
        productName: products.productName,
        quantity: inventory.quantity,
        reorderLevel: inventory.reorderLevel,
      })
      .from(inventory)
      .innerJoin(branches, eq(inventory.branchId, branches.id))
      .innerJoin(productVariants, eq(inventory.variantId, productVariants.id))
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(and(eq(products.isActive, true), lte(inventory.quantity, inventory.reorderLevel))),
  ]);

  const todayOrderIds = todayOrders.map((o) => o.id);
  const [todayItems, todayDeliveries] =
    todayOrderIds.length > 0
      ? await Promise.all([
          db
            .select({
              quantity: orderItems.quantity,
              purchasePrice: products.purchasePrice,
            })
            .from(orderItems)
            .innerJoin(productVariants, eq(orderItems.variantId, productVariants.id))
            .innerJoin(products, eq(productVariants.productId, products.id))
            .where(inArray(orderItems.orderId, todayOrderIds)),
          db
            .select()
            .from(deliveries)
            .where(inArray(deliveries.orderId, todayOrderIds)),
        ])
      : [[], []];

  const totalSalesZmw = todayOrders.reduce((s, o) => s + Number(o.totalAmount), 0);
  const confirmedPaymentsZmw = todayPayments
    .filter((p) => p.providerStatus === 'CONFIRMED')
    .reduce((s, p) => s + Number(p.amount), 0);
  const pendingPaymentsZmw = todayPayments
    .filter((p) => p.providerStatus === 'PENDING_CONFIRMATION')
    .reduce((s, p) => s + Number(p.amount), 0);
  const failedPaymentsZmw = todayPayments
    .filter((p) => p.providerStatus === 'FAILED')
    .reduce((s, p) => s + Number(p.amount), 0);
  const outstandingBalancesZmw = allOpenOrders.reduce(
    (s, o) => s + Math.max(0, Number(o.totalAmount) - Number(o.amountPaid)),
    0
  );

  const ordersReceivedCount = todayOrders.length;
  const ordersDeliveredCount = todayOrders.filter((o) => {
    const del = todayDeliveries.find((d) => d.orderId === o.id);
    return o.orderStatus === 'delivered' || del?.deliveryStatus === 'delivered';
  }).length;

  const cogsZmw = todayItems.reduce((s, i) => s + Number(i.purchasePrice) * i.quantity, 0);
  const expensesZmw = todayExpenses.reduce((s, e) => s + Number(e.amount), 0);
  const dailyProfitZmw = totalSalesZmw - cogsZmw - expensesZmw;

  return {
    reportDate,
    closingTimeCat: settings.closingTime,
    zambiaTimeStr: status.zambiaTimeStr,
    isAfterClosingTime: status.isStaffLockedNow || status.zambiaShortTimeStr >= settings.closingTime,
    totalSalesZmw: Number(totalSalesZmw.toFixed(2)),
    confirmedPaymentsZmw: Number(confirmedPaymentsZmw.toFixed(2)),
    pendingPaymentsZmw: Number(pendingPaymentsZmw.toFixed(2)),
    failedPaymentsZmw: Number(failedPaymentsZmw.toFixed(2)),
    outstandingBalancesZmw: Number(outstandingBalancesZmw.toFixed(2)),
    ordersReceivedCount,
    ordersDeliveredCount,
    lowStockAlertsCount: lowStockRows.length,
    dailyProfitZmw: Number(dailyProfitZmw.toFixed(2)),
    summaryJson: {
      cogsZmw: Number(cogsZmw.toFixed(2)),
      expensesZmw: Number(expensesZmw.toFixed(2)),
      lowStockPreview: lowStockRows.slice(0, 8),
    },
  };
}

export async function generateOrGetDailyClosingReport(opts: {
  generatedBy: string;
  triggerType: 'AUTO_CLOSING_2100' | 'MANUAL';
  overwrite?: boolean;
  reportDateOverride?: string;
}) {
  await ensureNotificationDefaults();
  const snapshot = await buildLiveDailyClosingSnapshot(opts.reportDateOverride);

  const [existing] = await db
    .select()
    .from(dailyClosingReports)
    .where(eq(dailyClosingReports.reportDate, snapshot.reportDate))
    .limit(1);

  if (existing && !opts.overwrite) {
    return { report: existing, created: false };
  }

  const values = {
    reportDate: snapshot.reportDate,
    branchId: null,
    generatedBy: opts.generatedBy,
    triggerType: opts.triggerType,
    totalSalesZmw: snapshot.totalSalesZmw.toFixed(2),
    confirmedPaymentsZmw: snapshot.confirmedPaymentsZmw.toFixed(2),
    pendingPaymentsZmw: snapshot.pendingPaymentsZmw.toFixed(2),
    failedPaymentsZmw: snapshot.failedPaymentsZmw.toFixed(2),
    outstandingBalancesZmw: snapshot.outstandingBalancesZmw.toFixed(2),
    ordersReceivedCount: snapshot.ordersReceivedCount,
    ordersDeliveredCount: snapshot.ordersDeliveredCount,
    lowStockAlertsCount: snapshot.lowStockAlertsCount,
    dailyProfitZmw: snapshot.dailyProfitZmw.toFixed(2),
    summaryJson: snapshot.summaryJson,
  };

  const [saved] = existing
    ? await db
        .update(dailyClosingReports)
        .set(values)
        .where(eq(dailyClosingReports.id, existing.id))
        .returning()
    : await db.insert(dailyClosingReports).values(values).returning();

  await dispatchAutoNotification(db, {
    ruleKey: 'daily_closing_report',
    eventType: 'daily_closing_report',
    severity: 'info',
    badgeLabel: 'New',
    recipientType: 'admin',
    recipientLabel: 'Administrator',
    preferredChannel: 'website',
    title: `Daily closing report (${snapshot.reportDate} CAT)`,
    message: `Sales K${snapshot.totalSalesZmw.toFixed(2)} · Confirmed K${snapshot.confirmedPaymentsZmw.toFixed(2)} · Pending K${snapshot.pendingPaymentsZmw.toFixed(2)} · Profit K${snapshot.dailyProfitZmw.toFixed(2)} (${opts.triggerType === 'AUTO_CLOSING_2100' ? 'Auto 21:00 CAT' : 'Generated'}).`,
    metadata: {
      reportId: saved.id,
      reportDate: snapshot.reportDate,
      triggerType: opts.triggerType,
    },
  });

  await db.insert(auditLogs).values({
    userEmail: opts.generatedBy,
    action: 'DAILY_CLOSING_REPORT_GENERATED',
    entityType: 'daily_closing_reports',
    entityId: saved.id,
    details: `${snapshot.reportDate} (${opts.triggerType}): Sales K${snapshot.totalSalesZmw.toFixed(2)}, Profit K${snapshot.dailyProfitZmw.toFixed(2)}`,
  });

  return { report: saved, created: true };
}

export async function maybeAutoGenerateClosingReport(): Promise<void> {
  const settings = await getSecuritySettings();
  const status = evaluateZambiaSecurityStatus(settings);

  // Trigger automatically once Zambia CAT time reaches or passes closingTime (e.g. 21:00)
  if (status.zambiaShortTimeStr >= settings.closingTime) {
    const [existing] = await db
      .select({ id: dailyClosingReports.id })
      .from(dailyClosingReports)
      .where(eq(dailyClosingReports.reportDate, status.zambiaDateStr))
      .limit(1);

    if (!existing) {
      await generateOrGetDailyClosingReport({
        generatedBy: 'system-auto-close',
        triggerType: 'AUTO_CLOSING_2100',
        reportDateOverride: status.zambiaDateStr,
      });
    }
  }
}

export async function listOrderNotificationCandidates() {
  const rows = await db
    .select({
      orderId: orders.id,
      orderNumber: orders.orderNumber,
      totalAmount: orders.totalAmount,
      amountPaid: orders.amountPaid,
      orderStatus: orders.orderStatus,
      createdAt: orders.createdAt,
      customerName: customers.fullName,
      customerPhone: customers.phone,
      customerEmail: customers.email,
      branchName: branches.branchName,
    })
    .from(orders)
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .innerJoin(branches, eq(orders.branchId, branches.id))
    .orderBy(desc(orders.createdAt))
    .limit(25);

  const ids = rows.map((r) => r.orderId);
  const payRows =
    ids.length > 0
      ? await db
          .select()
          .from(payments)
          .where(inArray(payments.orderId, ids))
          .orderBy(desc(payments.paidAt))
      : [];

  return rows.map((r) => {
    const pay = payRows.find((p) => p.orderId === r.orderId);
    const total = Number(r.totalAmount);
    const paid = Number(r.amountPaid);
    const balance = Math.max(0, total - paid);
    return {
      ...r,
      totalAmount: total,
      amountPaid: paid,
      balanceDue: balance,
      paymentId: pay?.id || null,
      paymentMethod: pay?.paymentMethod || 'Cash',
      paymentReference: pay?.referenceNumber || null,
      providerStatus: pay?.providerStatus || 'CONFIRMED',
      paymentStatus: pay?.paymentStatus || 'paid',
    };
  });
}
