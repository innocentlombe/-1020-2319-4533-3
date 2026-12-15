import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Mail,
  MessageSquare,
  Printer,
  Send,
  ShieldAlert,
  Smartphone,
  Wallet,
} from 'lucide-react';
import type { NotificationsDashboardPayload } from '../../types';
import { formatZmw } from '../../types';

interface NotificationsCentreViewProps {
  data: NotificationsDashboardPayload | null;
  isManagerOrAdmin: boolean;
  loading: boolean;
  secureFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

type CentreSubTab = 'feed' | 'events_whatsapp' | 'rules_channels' | 'daily_closing';

const PAYMENT_EVENT_OPTIONS = [
  {
    value: 'airtel_money_received',
    label: 'Airtel Money received',
    actionDesc: 'Confirm payment and notify',
  },
  {
    value: 'mtn_momo_received',
    label: 'MTN MoMo received',
    actionDesc: 'Confirm payment and notify',
  },
  {
    value: 'zamtel_money_received',
    label: 'Zamtel Money received',
    actionDesc: 'Confirm payment and notify',
  },
  {
    value: 'bank_payment_verified',
    label: 'Bank payment verified',
    actionDesc: 'Update customer account',
  },
  {
    value: 'payment_failed',
    label: 'Payment failed',
    actionDesc: 'Send failure alert',
  },
  {
    value: 'payment_pending',
    label: 'Payment pending',
    actionDesc: 'Send pending notification',
  },
  {
    value: 'refund_completed',
    label: 'Refund completed',
    actionDesc: 'Notify customer',
  },
  {
    value: 'duplicate_payment_detected',
    label: 'Duplicate payment detected',
    actionDesc: 'Alert administrator',
  },
] as const;

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString('en-ZM');
}

function getBadgeStyle(badgeLabel: string): string {
  switch (badgeLabel) {
    case 'Success':
      return 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0]';
    case 'Pending':
      return 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]';
    case 'New':
      return 'text-[#1D4ED8] bg-[#EFF6FF] border-[#BFDBFE]';
    case 'Alert':
    case 'Refund':
      return 'text-[#9A3412] bg-[#FFF7ED] border-[#FED7AA]';
    case 'Failed':
      return 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]';
    default:
      return 'text-[#5C6470] bg-[#F8F9FA] border-[#E2E5E9]';
  }
}

export function NotificationsCentreView({
  data,
  isManagerOrAdmin,
  loading,
  secureFetch,
  onRefresh,
  onSuccess,
  onError,
}: NotificationsCentreViewProps) {
  const [subTab, setSubTab] = useState<CentreSubTab>('feed');
  const [badgeFilter, setBadgeFilter] = useState<string>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const candidates = data?.orderCandidates || [];
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const activeOrder = useMemo(
    () => candidates.find((c) => c.orderId === selectedOrderId) || candidates[0] || null,
    [candidates, selectedOrderId]
  );

  const [eventForm, setEventForm] = useState({
    eventType: 'airtel_money_received',
    amount: '',
    referenceNumber: '',
    reason: '',
  });
  const [lastWhatsappMessage, setLastWhatsappMessage] = useState<string | null>(null);

  const filteredNotifications = useMemo(() => {
    const list = data?.notifications || [];
    if (badgeFilter === 'ALL') return list;
    return list.filter((n) => n.badgeLabel === badgeFilter);
  }, [data?.notifications, badgeFilter]);

  const unpaidOrders = useMemo(
    () =>
      candidates.filter(
        (c) => c.balanceDue > 0 || c.providerStatus === 'PENDING_CONFIRMATION'
      ),
    [candidates]
  );

  const templatePreview = useMemo(() => {
    if (lastWhatsappMessage) return lastWhatsappMessage;
    const orderNum = activeOrder?.orderNumber || 'INN-1001';
    const amt = activeOrder ? activeOrder.totalAmount : 500;
    const statusLabel =
      activeOrder?.providerStatus === 'PENDING_CONFIRMATION'
        ? 'PENDING'
        : activeOrder?.providerStatus === 'FAILED'
          ? 'FAILED'
          : activeOrder && activeOrder.amountPaid < activeOrder.totalAmount
            ? 'PARTIAL'
            : 'PAID';
    const greeting =
      activeOrder?.customerName && activeOrder.customerName !== 'Walk-in Customer'
        ? `Dear ${activeOrder.customerName},`
        : 'Dear valued customer,';

    return [
      'Payment received successfully!',
      '',
      greeting,
      `We have successfully received your payment of K${amt.toFixed(2)} for your InnoWear Fashion Collection order.`,
      '',
      `Order number: ${orderNum}`,
      `Payment status: ${statusLabel}`,
      '',
      'Thank you for shopping with us.',
      'INNOWEAR FASHION COLLECTION',
      'Together We Grow, Together We Shine.',
    ].join('\n');
  }, [activeOrder, lastWhatsappMessage]);

  const handleCopyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 2200);
      onSuccess('Customer WhatsApp message copied to clipboard.');
    } catch {
      onError('Unable to copy to clipboard in this browser.');
    }
  };

  const handleMarkRead = async (id: string) => {
    try {
      const res = await secureFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      if (!res.ok) throw new Error('Unable to mark notification read.');
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const res = await secureFetch('/api/notifications/read-all', { method: 'POST' });
      if (!res.ok) throw new Error('Unable to mark notifications read.');
      onSuccess('All notifications marked as read.');
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleSendUnpaidReminder = async (orderId: string, orderNumber: string) => {
    setSubmitting(true);
    try {
      const res = await secureFetch(`/api/notifications/remind-unpaid/${orderId}`, {
        method: 'POST',
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not send reminder.');
      onSuccess(`Automatic unpaid reminder queued for ${orderNumber}.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Reminder failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTriggerPaymentEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder) {
      onError('Create or select an order first.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await secureFetch('/api/payments/events', {
        method: 'POST',
        body: JSON.stringify({
          orderId: activeOrder.orderId,
          eventType: eventForm.eventType,
          amount: eventForm.amount ? Number(eventForm.amount) : undefined,
          referenceNumber: eventForm.referenceNumber || undefined,
          reason: eventForm.reason || undefined,
        }),
      });
      const d = await res.json();
      if (d.duplicateDetected) {
        onError('Duplicate payment detected — transaction blocked and administrator alerted immediately.');
        onRefresh();
        return;
      }
      if (!res.ok) throw new Error(d.error || 'Payment event failed.');
      if (d.whatsappMessage) {
        setLastWhatsappMessage(d.whatsappMessage);
      }
      onSuccess(`Processed ${eventForm.eventType.replace(/_/g, ' ')} for ${activeOrder.orderNumber}.`);
      setEventForm((prev) => ({ ...prev, amount: '', referenceNumber: '', reason: '' }));
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Payment event processing failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRule = async (ruleId: string, currentEnabled: boolean) => {
    try {
      const res = await secureFetch(`/api/notification-rules/${ruleId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled: !currentEnabled }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to update rule.');
      onSuccess(`Rule "${d.rule.eventLabel}" ${d.rule.isEnabled ? 'enabled' : 'paused'}.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Rule update failed.');
    }
  };

  const handleToggleChannel = async (channelId: string, currentEnabled: boolean) => {
    try {
      const res = await secureFetch(`/api/notification-channels/${channelId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled: !currentEnabled }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to update channel.');
      onSuccess(
        `Channel "${d.channel.channelName}" ${d.channel.isEnabled ? 'activated' : 'disabled'}.`
      );
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Channel update failed.');
    }
  };

  const handleGenerateClosingReport = async () => {
    setSubmitting(true);
    try {
      const res = await secureFetch('/api/reports/daily-closing', { method: 'POST' });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Unable to generate daily closing report.');
      onSuccess(`Daily closing report generated for ${d.report.reportDate} (CAT).`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Closing report failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!data && loading) {
    return (
      <div className="bg-white border border-[#E2E5E9] p-8 text-xs text-[#5C6470] rounded-sm">
        Loading Payment Notification Centre...
      </div>
    );
  }

  const summary = data?.summary || {
    confirmedPaymentsZmw: 0,
    confirmedCount: 0,
    pendingPaymentsZmw: 0,
    pendingCount: 0,
    failedPaymentsZmw: 0,
    failedCount: 0,
    refundedZmw: 0,
    unreadCount: 0,
  };

  const liveClosing = data?.liveDailyClosing;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#1C1F24] text-white border border-[#2B3038] p-6 rounded-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#FBBF24]">
            INNOWEAR • REMS AUTO-PAYMENTS &amp; NOTIFICATION ENGINE
          </div>
          <h2 className="font-display text-xl font-bold tracking-tight mt-1">
            Payment Notification Centre
          </h2>
          <p className="text-xs text-[#D1D5DB] mt-1">
            Together We Grow, Together We Shine. Every payment, order, stock alert, and closing report updates automatically.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'feed', label: 'Notifications & Feed' },
              { id: 'events_whatsapp', label: 'Auto-Payments & WhatsApp' },
              { id: 'rules_channels', label: 'Rules & Channels' },
              { id: 'daily_closing', label: 'Daily Closing Report' },
            ] as Array<{ id: CentreSubTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-[#C8102E] text-white'
                  : 'bg-[#272B33] text-[#D1D5DB] hover:text-white border border-[#363B45]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Payment & Alert Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#5C6470]">Confirmed payments</span>
            <span className="text-[11px] font-bold text-[#15803D] bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 rounded-sm">
              Verified
            </span>
          </div>
          <div className="font-mono text-2xl font-bold text-[#15803D] tabular-nums mt-2">
            {formatZmw(summary.confirmedPaymentsZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-1 tabular-nums">
            {summary.confirmedCount} verified payment(s)
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#5C6470]">Pending payments</span>
            <span className="text-[11px] font-bold text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] px-2 py-0.5 rounded-sm">
              Awaiting
            </span>
          </div>
          <div className="font-mono text-2xl font-bold text-[#B45309] tabular-nums mt-2">
            {formatZmw(summary.pendingPaymentsZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-1 tabular-nums">
            {summary.pendingCount} awaiting MoMo / Airtel / Bank
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#5C6470]">Failed &amp; Refunded</span>
            <span className="text-[11px] font-bold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] px-2 py-0.5 rounded-sm">
              Alerts
            </span>
          </div>
          <div className="font-mono text-2xl font-bold text-[#C8102E] tabular-nums mt-2">
            {formatZmw(summary.failedPaymentsZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-1 tabular-nums">
            {summary.failedCount} failed · {formatZmw(summary.refundedZmw)} refunded
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#5C6470]">Unread Notifications</span>
            <Bell className="w-4 h-4 text-[#C8102E]" />
          </div>
          <div className="font-mono text-2xl font-bold text-[#111317] tabular-nums mt-2">
            {summary.unreadCount}
          </div>
          <div className="text-xs text-[#5C6470] mt-1">
            {(data?.rules || []).filter((r) => r.isEnabled).length} of{' '}
            {(data?.rules || []).length} auto rules active
          </div>
        </div>
      </div>

      {/* SUB-TAB 1: LIVE NOTIFICATIONS FEED & UNPAID REMINDERS */}
      {subTab === 'feed' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-8 bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E5E9] pb-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#111317]">
                  Automatic Notifications Feed
                </h3>
                <p className="text-xs text-[#5C6470]">
                  Real-time audit of payment confirmations, pending requests, receipts, low stock, and security alerts.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(['ALL', 'Success', 'Pending', 'New', 'Alert', 'Failed', 'Refund'] as const).map(
                  (filter) => (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => setBadgeFilter(filter)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-sm border ${
                        badgeFilter === filter
                          ? 'bg-[#C8102E] text-white border-[#C8102E]'
                          : 'bg-[#F8F9FA] text-[#5C6470] border-[#E2E5E9] hover:text-[#111317]'
                      }`}
                    >
                      {filter}
                    </button>
                  )
                )}
                {summary.unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="px-2.5 py-1 text-[11px] font-semibold text-[#C8102E] border border-[#E2E5E9] hover:border-[#C8102E] rounded-sm"
                  >
                    Mark all read
                  </button>
                )}
              </div>
            </div>

            <div className="divide-y divide-[#E2E5E9] max-h-[540px] overflow-y-auto">
              {filteredNotifications.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#5C6470]">
                  No notifications recorded under this filter yet.
                </div>
              ) : (
                filteredNotifications.map((n) => {
                  const waPreview =
                    typeof n.metadataJson?.whatsappPreview === 'string'
                      ? n.metadataJson.whatsappPreview
                      : null;
                  return (
                    <div
                      key={n.id}
                      className={`py-3.5 px-2 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                        !n.isRead ? 'bg-[#FFFDF7]' : ''
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-[#111317]">{n.title}</span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-sm border ${getBadgeStyle(
                              n.badgeLabel
                            )}`}
                          >
                            {n.badgeLabel}
                          </span>
                          {!n.isRead && (
                            <span className="w-2 h-2 rounded-full bg-[#C8102E] inline-block" />
                          )}
                        </div>
                        <p className="text-xs text-[#374151] leading-relaxed">{n.message}</p>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#5C6470]">
                          <span>{formatRelativeTime(n.createdAt)}</span>
                          <span>·</span>
                          <span>To: {n.recipientLabel}</span>
                          <span>·</span>
                          <span className="capitalize">Channel: {n.channel.replace('_', ' ')}</span>
                          {n.branchName && (
                            <>
                              <span>·</span>
                              <span>{n.branchName}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {waPreview && (
                          <button
                            type="button"
                            onClick={() => handleCopyText(waPreview, n.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E2E5E9] hover:border-[#C8102E] text-[11px] font-semibold text-[#111317] rounded-sm"
                          >
                            {copiedId === n.id ? (
                              <Check className="w-3 h-3 text-[#15803D]" />
                            ) : (
                              <Copy className="w-3 h-3 text-[#C8102E]" />
                            )}
                            Copy WhatsApp
                          </button>
                        )}
                        {!n.isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(n.id)}
                            className="px-2.5 py-1 bg-[#F8F9FA] border border-[#E2E5E9] hover:border-[#111317] text-[11px] font-semibold text-[#5C6470] rounded-sm"
                          >
                            Mark read
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Unpaid Orders + Live WhatsApp Quick Preview */}
          <div className="xl:col-span-4 space-y-6">
            <div className="bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
              <div className="flex items-center justify-between border-b border-[#E2E5E9] pb-3">
                <div>
                  <h3 className="font-display text-base font-bold text-[#111317]">
                    Unpaid Order Reminders
                  </h3>
                  <p className="text-[11px] text-[#5C6470]">
                    Pending or partial balances eligible for automatic customer reminders.
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-[#B45309]">
                  {unpaidOrders.length}
                </span>
              </div>

              {unpaidOrders.length === 0 ? (
                <div className="py-4 text-xs text-[#15803D] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  All active orders are fully settled.
                </div>
              ) : (
                <div className="divide-y divide-[#E2E5E9] max-h-[240px] overflow-y-auto">
                  {unpaidOrders.map((u) => (
                    <div key={u.orderId} className="py-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-bold text-[#C8102E]">
                          {u.orderNumber}
                        </div>
                        <div className="text-xs font-semibold text-[#111317] truncate">
                          {u.customerName}
                        </div>
                        <div className="text-[11px] text-[#5C6470]">
                          {u.paymentMethod} · Due {formatZmw(u.balanceDue || u.totalAmount)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleSendUnpaidReminder(u.orderId, u.orderNumber)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-[11px] font-semibold rounded-sm shrink-0"
                      >
                        <Send className="w-3 h-3" />
                        Remind
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E2E5E9] p-6 space-y-3 rounded-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#C8102E]">
                  INNOWEAR CUSTOMER MESSAGE
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyText(templatePreview, 'quick-wa')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#C8102E] hover:underline"
                >
                  {copiedId === 'quick-wa' ? (
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Copy message
                </button>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-xs text-[#111317] bg-[#F8F9FA] border border-[#E2E5E9] p-3.5 rounded-sm leading-relaxed">
                {templatePreview}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: AUTOMATIC PAYMENT EVENTS & WHATSAPP CUSTOMER TEMPLATE */}
      {subTab === 'events_whatsapp' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Payment Event Engine Form */}
            <form
              onSubmit={handleTriggerPaymentEvent}
              className="xl:col-span-7 bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm"
            >
              <div className="border-b border-[#E2E5E9] pb-3">
                <h3 className="font-display text-base font-bold text-[#111317] flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-[#C8102E]" />
                  Automatic Payment Event Engine
                </h3>
                <p className="text-xs text-[#5C6470] mt-1">
                  Processes mobile money, bank verification, failure, refund, or duplicate-payment events atomically inside PostgreSQL.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Target Order
                  </label>
                  <select
                    value={activeOrder?.orderId || ''}
                    onChange={(e) => {
                      setSelectedOrderId(e.target.value);
                      setLastWhatsappMessage(null);
                    }}
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
                  >
                    {candidates.map((c) => (
                      <option key={c.orderId} value={c.orderId}>
                        {c.orderNumber} · {c.customerName} ({formatZmw(c.totalAmount)} ·{' '}
                        {c.providerStatus})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Payment Event Type
                  </label>
                  <select
                    value={eventForm.eventType}
                    onChange={(e) => setEventForm({ ...eventForm, eventType: e.target.value })}
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
                  >
                    {PAYMENT_EVENT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label} → {opt.actionDesc}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Amount (ZMW optional)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder={activeOrder ? String(activeOrder.totalAmount) : '500.00'}
                    value={eventForm.amount}
                    onChange={(e) => setEventForm({ ...eventForm, amount: e.target.value })}
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-xs font-mono text-[#111317] rounded-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Gateway Reference
                  </label>
                  <input
                    placeholder="e.g. AIR-982341 / MOMO-..."
                    value={eventForm.referenceNumber}
                    onChange={(e) =>
                      setEventForm({ ...eventForm, referenceNumber: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-xs font-mono text-[#111317] rounded-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Reason / Note
                  </label>
                  <input
                    placeholder="Optional reason (refund / failure)"
                    value={eventForm.reason}
                    onChange={(e) => setEventForm({ ...eventForm, reason: e.target.value })}
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !activeOrder}
                className="w-full py-2.5 bg-[#C8102E] hover:bg-[#A60D26] disabled:bg-[#E5E7EB] text-white text-xs font-semibold rounded-sm"
              >
                {submitting ? 'Processing Event...' : 'Execute Payment Event & Dispatch Notifications'}
              </button>

              {/* 8 Automatic Payment Actions Matrix */}
              <div className="pt-3 border-t border-[#E2E5E9]">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#5C6470] mb-2">
                  1. Automatic Payment Notifications Matrix
                </h4>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E5E9] bg-[#F8F9FA] text-left text-[#5C6470]">
                      <th className="py-2 px-3 font-semibold">Payment Event</th>
                      <th className="py-2 px-3 font-semibold">Automatic Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E5E9]">
                    {PAYMENT_EVENT_OPTIONS.map((ev) => (
                      <tr key={ev.value} className="hover:bg-[#F8F9FA]">
                        <td className="py-2 px-3 font-semibold text-[#111317]">{ev.label}</td>
                        <td className="py-2 px-3 text-[#5C6470]">{ev.actionDesc}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </form>

            {/* Right Column: WhatsApp Customer Notification Template */}
            <div className="xl:col-span-5 bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm h-fit">
              <div className="flex items-center justify-between border-b border-[#E2E5E9] pb-3">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#C8102E]">
                    2. WHATSAPP CUSTOMER NOTIFICATIONS
                  </div>
                  <h3 className="font-display text-base font-bold text-[#111317]">
                    INNOWEAR CUSTOMER MESSAGE
                  </h3>
                </div>
                <span className="text-[11px] font-semibold px-2 py-0.5 border border-[#E2E5E9] bg-[#F8F9FA] text-[#5C6470] rounded-sm">
                  Template
                </span>
              </div>

              <div className="bg-[#ECFDF5] border border-[#A7F3D0] p-4 rounded-sm space-y-2">
                <pre className="whitespace-pre-wrap font-sans text-xs text-[#111317] leading-relaxed">
                  {templatePreview}
                </pre>
              </div>

              <button
                type="button"
                onClick={() => handleCopyText(templatePreview, 'main-wa-template')}
                className="w-full py-2.5 bg-[#1C1F24] hover:bg-[#C8102E] text-white text-xs font-semibold rounded-sm inline-flex items-center justify-center gap-2 transition-colors"
              >
                {copiedId === 'main-wa-template' ? (
                  <Check className="w-4 h-4 text-[#34D399]" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copiedId === 'main-wa-template' ? 'Copied Message' : 'Copy message'}
              </button>

              {activeOrder && (
                <div className="p-3 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm text-xs space-y-1">
                  <div className="font-semibold text-[#111317]">
                    Active Order: {activeOrder.orderNumber} ({activeOrder.customerName})
                  </div>
                  <div className="text-[#5C6470]">
                    Phone: {activeOrder.customerPhone} · Total {formatZmw(activeOrder.totalAmount)} · Paid{' '}
                    {formatZmw(activeOrder.amountPaid)}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: 8 AUTOMATIC NOTIFICATION RULES & 5 CHANNELS */}
      {subTab === 'rules_channels' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-7 bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
            <div className="border-b border-[#E2E5E9] pb-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#C8102E]">
                3. AUTOMATIC NOTIFICATION RULES
              </div>
              <h3 className="font-display text-base font-bold text-[#111317]">
                Event Routing &amp; Recipient Rules
              </h3>
            </div>

            <div className="divide-y divide-[#E2E5E9]">
              {(data?.rules || []).map((rule) => (
                <div
                  key={rule.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-[#111317]">{rule.eventLabel}</span>
                      <span className="text-[#5C6470]">→</span>
                      <span className="font-semibold text-[#C8102E]">{rule.recipientSummary}</span>
                    </div>
                    <p className="text-xs text-[#5C6470]">{rule.description}</p>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {rule.channelsJson.map((ch) => (
                        <span
                          key={ch}
                          className="text-[10px] font-semibold uppercase px-1.5 py-0.5 bg-[#F8F9FA] border border-[#E2E5E9] text-[#5C6470] rounded-sm"
                        >
                          {ch.replace('_', ' ')}
                        </span>
                      ))}
                    </div>
                  </div>

                  {isManagerOrAdmin ? (
                    <button
                      type="button"
                      onClick={() => handleToggleRule(rule.id, rule.isEnabled)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-sm border shrink-0 ${
                        rule.isEnabled
                          ? 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0]'
                          : 'text-[#5C6470] bg-[#F8F9FA] border-[#E2E5E9]'
                      }`}
                    >
                      {rule.isEnabled ? 'Active' : 'Paused'}
                    </button>
                  ) : (
                    <span className="text-xs font-semibold text-[#15803D]">
                      {rule.isEnabled ? 'Active' : 'Paused'}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="xl:col-span-5 bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm h-fit">
            <div className="border-b border-[#E2E5E9] pb-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#C8102E]">
                4. NOTIFICATION CHANNELS
              </div>
              <h3 className="font-display text-base font-bold text-[#111317]">
                Omnichannel Delivery Integrations
              </h3>
              <p className="text-xs text-[#5C6470] mt-1">
                Website notifications deliver immediately inside this portal. External WhatsApp, SMS, Email, and Android Push require server provider API credentials.
              </p>
            </div>

            <div className="space-y-3">
              {(data?.channels || []).map((ch) => {
                const Icon =
                  ch.channelKey === 'whatsapp'
                    ? MessageSquare
                    : ch.channelKey === 'sms'
                      ? ShieldAlert
                      : ch.channelKey === 'email'
                        ? Mail
                        : ch.channelKey === 'android_push'
                          ? Smartphone
                          : Bell;

                return (
                  <div
                    key={ch.id}
                    className="p-4 border border-[#E2E5E9] bg-[#F8F9FA] rounded-sm flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 bg-white border border-[#E2E5E9] flex items-center justify-center rounded-sm text-[#C8102E] shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="space-y-1">
                        <div className="text-xs font-bold text-[#111317]">{ch.channelName}</div>
                        <div className="text-xs text-[#5C6470]">{ch.purpose}</div>
                        <div className="text-[10px] font-mono text-[#5C6470]">
                          {ch.providerStatus === 'ACTIVE_INTERNAL'
                            ? 'Live Active (Built-in)'
                            : ch.providerStatus === 'CONFIGURED'
                              ? `Connected (${ch.providerName})`
                              : `Integration Ready · Provider Key Required`}
                        </div>
                      </div>
                    </div>

                    {isManagerOrAdmin && (
                      <button
                        type="button"
                        onClick={() => handleToggleChannel(ch.id, ch.isEnabled)}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-sm border shrink-0 ${
                          ch.isEnabled
                            ? 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0]'
                            : 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]'
                        }`}
                      >
                        {ch.isEnabled ? 'Enabled' : 'Disabled'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: AUTOMATIC DAILY ADMINISTRATOR CLOSING REPORT */}
      {subTab === 'daily_closing' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E2E5E9] p-6 space-y-5 rounded-sm">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#E2E5E9] pb-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#C8102E]">
                  5. AUTOMATIC DAILY ADMINISTRATOR REPORT
                </div>
                <h3 className="font-display text-lg font-bold text-[#111317] mt-0.5">
                  Daily Closing Report · {liveClosing?.reportDate || 'Today'} (Zambia CAT)
                </h3>
                <p className="text-xs text-[#5C6470] mt-1 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#C8102E]" />
                  Scheduled auto-generation runs daily at closing time ({liveClosing?.closingTimeCat || '21:00'} CAT). Current time: {liveClosing?.zambiaTimeStr || '--:--'} CAT.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {isManagerOrAdmin && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleGenerateClosingReport}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {submitting ? 'Generating...' : 'Generate Closing Report Now'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#E2E5E9] hover:border-[#111317] text-xs font-semibold text-[#111317] rounded-sm"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Report
                </button>
              </div>
            </div>

            {liveClosing && (
              <>
                {/* All 8 Required Closing Report Metrics */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-4 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                    <div className="text-xs text-[#5C6470]">1. Total sales</div>
                    <div className="font-mono text-xl font-bold text-[#111317] tabular-nums mt-1">
                      {formatZmw(liveClosing.totalSalesZmw)}
                    </div>
                  </div>
                  <div className="p-4 bg-[#ECFDF5] border border-[#A7F3D0] rounded-sm">
                    <div className="text-xs text-[#15803D]">2. Confirmed payments</div>
                    <div className="font-mono text-xl font-bold text-[#15803D] tabular-nums mt-1">
                      {formatZmw(liveClosing.confirmedPaymentsZmw)}
                    </div>
                  </div>
                  <div className="p-4 bg-[#FFFBEB] border border-[#FDE68A] rounded-sm">
                    <div className="text-xs text-[#B45309]">3. Pending payments</div>
                    <div className="font-mono text-xl font-bold text-[#B45309] tabular-nums mt-1">
                      {formatZmw(liveClosing.pendingPaymentsZmw)}
                    </div>
                  </div>
                  <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-sm">
                    <div className="text-xs text-[#B91C1C]">4. Failed payments</div>
                    <div className="font-mono text-xl font-bold text-[#B91C1C] tabular-nums mt-1">
                      {formatZmw(liveClosing.failedPaymentsZmw)}
                    </div>
                  </div>

                  <div className="p-4 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                    <div className="text-xs text-[#5C6470]">5. Customer outstanding balances</div>
                    <div className="font-mono text-xl font-bold text-[#B45309] tabular-nums mt-1">
                      {formatZmw(liveClosing.outstandingBalancesZmw)}
                    </div>
                  </div>
                  <div className="p-4 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                    <div className="text-xs text-[#5C6470]">6. Orders received &amp; delivered</div>
                    <div className="font-mono text-xl font-bold text-[#111317] tabular-nums mt-1">
                      {liveClosing.ordersReceivedCount} / {liveClosing.ordersDeliveredCount}
                    </div>
                  </div>
                  <div className="p-4 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                    <div className="text-xs text-[#5C6470]">7. Stock alerts</div>
                    <div className="font-mono text-xl font-bold text-[#B45309] tabular-nums mt-1">
                      {liveClosing.lowStockAlertsCount} SKUs low
                    </div>
                  </div>
                  <div className="p-4 bg-[#1C1F24] text-white rounded-sm">
                    <div className="text-xs text-[#D1D5DB]">8. Daily profit summary</div>
                    <div className="font-mono text-xl font-bold text-[#FBBF24] tabular-nums mt-1">
                      {formatZmw(liveClosing.dailyProfitZmw)}
                    </div>
                  </div>
                </div>

                {liveClosing.summaryJson?.lowStockPreview &&
                  liveClosing.summaryJson.lowStockPreview.length > 0 && (
                    <div className="p-4 bg-[#FFFBEB] border border-[#FDE68A] rounded-sm space-y-2">
                      <div className="text-xs font-bold text-[#92400E] flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4" />
                        Stock Alerts Included in Closing Summary
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                        {liveClosing.summaryJson.lowStockPreview.map((ls, idx) => (
                          <div
                            key={`${ls.branchName}-${ls.productName}-${idx}`}
                            className="bg-white border border-[#FDE68A] px-2.5 py-1.5 rounded-sm"
                          >
                            <div className="font-semibold text-[#111317] truncate">
                              {ls.productName}
                            </div>
                            <div className="text-[#5C6470]">
                              {ls.branchName} · {ls.quantity} left (min {ls.reorderLevel})
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </>
            )}

            {/* Archived Daily Closing Reports */}
            <div className="pt-2 border-t border-[#E2E5E9]">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#5C6470] mb-3">
                Archived Daily Closing Reports (PostgreSQL)
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E5E9] bg-[#F8F9FA] text-left text-[#5C6470]">
                      <th className="py-2.5 px-3 font-semibold">Date (CAT)</th>
                      <th className="py-2.5 px-3 font-semibold">Trigger</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Sales</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Confirmed</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Pending</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Failed</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Outstanding</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Orders (Rec/Del)</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Daily Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E5E9]">
                    {(data?.closingReports || []).length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-6 text-center text-[#5C6470]">
                          No closing reports archived yet. Click &quot;Generate Closing Report Now&quot; or wait until {liveClosing?.closingTimeCat || '21:00'} CAT.
                        </td>
                      </tr>
                    ) : (
                      (data?.closingReports || []).map((rep) => (
                        <tr key={rep.id} className="hover:bg-[#F8F9FA]">
                          <td className="py-2.5 px-3 font-mono font-bold text-[#111317]">
                            {rep.reportDate}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm border ${
                                rep.triggerType === 'AUTO_CLOSING_2100'
                                  ? 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0]'
                                  : 'text-[#1D4ED8] bg-[#EFF6FF] border-[#BFDBFE]'
                              }`}
                            >
                              {rep.triggerType === 'AUTO_CLOSING_2100' ? 'AUTO 21:00 CAT' : 'MANUAL'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {formatZmw(rep.totalSalesZmw)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#15803D]">
                            {formatZmw(rep.confirmedPaymentsZmw)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#B45309]">
                            {formatZmw(rep.pendingPaymentsZmw)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#B91C1C]">
                            {formatZmw(rep.failedPaymentsZmw)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {formatZmw(rep.outstandingBalancesZmw)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {rep.ordersReceivedCount} / {rep.ordersDeliveredCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#C8102E]">
                            {formatZmw(rep.dailyProfitZmw)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
