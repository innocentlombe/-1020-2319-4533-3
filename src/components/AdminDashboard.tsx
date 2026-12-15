import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  Bot,
  Boxes,
  Building2,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  FileText,
  Globe,
  LayoutDashboard,
  LineChart,
  Lock,
  Minus,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  ScanBarcode,
  ShieldCheck,
  Truck,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AdminProductRow,
  BiAnalyticsResponse,
  Branch,
  BranchControlRecord,
  BusinessSnapshot,
  CashSessionRecord,
  Category,
  CustomerIntelligenceItem,
  DbUser,
  EnterpriseFinancePayload,
  EnterpriseOverviewSummary,
  GoodsReceiptRecord,
  InventoryAuditEntry,
  InventoryRow,
  InventorySummaryMetrics,
  InvoiceData,
  NotificationsDashboardPayload,
  OfflineTransaction,
  PosReceiptData,
  StaffAttendanceRecord,
  StockMovementRow,
  SupplierPurchaseRecord,
  SupplierRecord,
  SyncLogRecord,
  ZambiaSecurityStatus,
} from '../types';
import { formatZmw } from '../types';
import { authFetch } from '../lib/firebase';
import { AiCeoView } from './enterprise/AiCeoView';
import { AdminInventoryView } from './enterprise/AdminInventoryView';
import { PurchasingView } from './enterprise/PurchasingView';
import { CustomerIntelligenceView } from './enterprise/CustomerIntelligenceView';
import { SupplierHubView } from './enterprise/SupplierHubView';
import { BranchControlView } from './enterprise/BranchControlView';
import { BusinessIntelligenceView } from './enterprise/BusinessIntelligenceView';
import { StaffManagementView } from './enterprise/StaffManagementView';
import { NotificationsCentreView } from './enterprise/NotificationsCentreView';
import { PosReceiptModal } from './enterprise/PosReceiptModal';
import { InvoiceModal } from './enterprise/InvoiceModal';
import { FinanceManagementView } from './enterprise/FinanceManagementView';
import { CashFlowView } from './enterprise/CashFlowView';
import { FinancialStatementsView } from './enterprise/FinancialStatementsView';
import { PaymentsHubView, type AdminPaymentOrderRow } from './enterprise/PaymentsHubView';
import { OnlineStoreAdminView } from './enterprise/OnlineStoreAdminView';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import {
  NotificationPopupStack,
  playNotificationChime,
  type PopupAlertItem,
} from './NotificationPopupStack';

type AdminTab =
  | 'overview'
  | 'notifications'
  | 'inventory'
  | 'pos'
  | 'purchasing'
  | 'suppliers'
  | 'branches'
  | 'employees'
  | 'finance'
  | 'cash_flow'
  | 'reports'
  | 'customers'
  | 'online_store'
  | 'payments'
  | 'ai_assistant'
  | 'settings';

type PosSubTab = 'terminal' | 'transactions' | 'cash_sessions';

interface AdminDashboardProps {
  currentUser: DbUser;
  branches: Branch[];
  initialSecurityStatus: ZambiaSecurityStatus | null;
  onSystemLocked: (status: ZambiaSecurityStatus) => void;
  onSecurityUpdated: (status: ZambiaSecurityStatus) => void;
  onOpenStorefront?: () => void;
  onSignOut: () => void;
}

interface RecentOverviewOrder {
  id: string;
  orderNumber: string;
  channel: string;
  orderStatus: string;
  discountAmount: number;
  totalAmount: number;
  amountPaid: number;
  customerName: string;
  branchName: string;
  paymentId: string | null;
  paymentMethod: string;
  paymentStatus: string;
  providerStatus: string;
}

interface OrderPaymentRow {
  id: string;
  paymentMethod: string;
  amount: number;
  referenceNumber: string | null;
  paymentStatus: string;
  providerConfirmed: boolean;
  providerStatus: string;
}

interface OrderRow {
  id: string;
  orderNumber: string;
  channel: string;
  orderStatus: string;
  discountAmount: number;
  totalAmount: number;
  amountPaid: number;
  createdAt: string;
  branchId: string;
  branchName: string;
  customerName: string;
  customerPhone: string;
  customerCity: string | null;
  deliveryStatus: string | null;
  trackingNumber: string | null;
  items: Array<{
    productName: string;
    size: string;
    colour: string;
    sku: string;
    quantity: number;
    unitPrice: string;
    subtotal: string;
  }>;
  payments?: OrderPaymentRow[];
}

const OFFLINE_QUEUE_KEY = 'rems_offline_pos_queue_v1';

export function AdminDashboard({
  currentUser,
  branches,
  initialSecurityStatus,
  onSystemLocked,
  onSecurityUpdated,
  onOpenStorefront,
  onSignOut,
}: AdminDashboardProps) {
  const isManagerOrAdmin =
    currentUser.roleName === 'admin' || currentUser.roleName === 'manager';

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [posSubTab, setPosSubTab] = useState<PosSubTab>('terminal');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
  const [selectedPeriod, setSelectedPeriod] = useState<'today' | 'week' | 'month' | 'all'>('all');
  const [loading, setLoading] = useState<boolean>(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Security schedule state
  const [securityStatus, setSecurityStatus] = useState<ZambiaSecurityStatus | null>(
    initialSecurityStatus
  );
  const [secForm, setSecForm] = useState({
    openingTime: initialSecurityStatus?.openingTime || '08:00',
    closingTime: initialSecurityStatus?.closingTime || '21:00',
    isScheduledLockEnabled: initialSecurityStatus?.isScheduledLockEnabled ?? true,
    adminOvernightAccess: initialSecurityStatus?.adminOvernightAccess ?? true,
    customerStoreOpen24h: initialSecurityStatus?.customerStoreOpen24h ?? true,
  });
  const [savingSecurity, setSavingSecurity] = useState(false);

  // Overview state
  const [snapshot, setSnapshot] = useState<BusinessSnapshot | null>(null);
  const [targets, setTargets] = useState({
    salesTargetZmw: 215000,
    profitTargetZmw: 48000,
    customerTarget: 1550,
  });
  const [syncSummary, setSyncSummary] = useState<{
    lastSyncAt: string | null;
    recentSyncCount: number;
    pendingElectronicCount: number;
  }>({
    lastSyncAt: null,
    recentSyncCount: 0,
    pendingElectronicCount: 0,
  });
  const [recentOrders, setRecentOrders] = useState<RecentOverviewOrder[]>([]);
  const [enterpriseOverview, setEnterpriseOverview] =
    useState<EnterpriseOverviewSummary | null>(null);
  const [enterpriseFinance, setEnterpriseFinance] =
    useState<EnterpriseFinancePayload | null>(null);

  // Products, Categories & Inventory
  const [products, setProducts] = useState<AdminProductRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [inventoryRows, setInventoryRows] = useState<InventoryRow[]>([]);
  const [movements, setMovements] = useState<StockMovementRow[]>([]);
  const [inventorySummary, setInventorySummary] = useState<InventorySummaryMetrics | null>(null);
  const [inventoryAuditLogs, setInventoryAuditLogs] = useState<InventoryAuditEntry[]>([]);

  // POS & Offline Queue
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [offlineQueue, setOfflineQueue] = useState<OfflineTransaction[]>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
      return raw ? (JSON.parse(raw) as OfflineTransaction[]) : [];
    } catch {
      return [];
    }
  });
  const defaultPosBranch =
    branches.find((b) => b.id === currentUser.branchId)?.id ||
    branches.find((b) => b.branchType === 'STORE')?.id ||
    branches[0]?.id ||
    '';
  const [posBranchId, setPosBranchId] = useState<string>(defaultPosBranch);
  const [scanInput, setScanInput] = useState('');
  const [scanResultMsg, setScanResultMsg] = useState<string | null>(null);
  const [posCart, setPosCart] = useState<
    Array<{ variantId: string; productName: string; sku: string; unitPrice: number; quantity: number }>
  >([]);
  const [posCustomerName, setPosCustomerName] = useState('Walk-in Customer');
  const [posCustomerPhone, setPosCustomerPhone] = useState('+260 970 000 000');
  const [posPaymentMethod, setPosPaymentMethod] = useState('Cash');
  const [posPaymentStatus, setPosPaymentStatus] = useState<'paid' | 'deposit'>('paid');
  const [posProviderConfirmed, setPosProviderConfirmed] = useState(false);
  const [posDiscountInput, setPosDiscountInput] = useState('0');
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Orders, Payments & Cash Sessions
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [paymentModalOrder, setPaymentModalOrder] = useState<OrderRow | null>(null);
  const [extraPayment, setExtraPayment] = useState({
    amount: '',
    paymentMethod: 'MTN MoMo',
    referenceNumber: '',
  });
  const [cashSessions, setCashSessions] = useState<CashSessionRecord[]>([]);
  const [openTillForm, setOpenTillForm] = useState({
    branchId: defaultPosBranch,
    openingFloat: '500',
    notes: 'Morning Till Shift',
  });
  const [closeCashInputs, setCloseCashInputs] = useState<Record<string, string>>({});

  // Purchasing, Suppliers, Branches, BI, Sync Logs
  const [supplierList, setSupplierList] = useState<SupplierRecord[]>([]);
  const [supplierPurchases, setSupplierPurchases] = useState<SupplierPurchaseRecord[]>([]);
  const [goodsReceipts, setGoodsReceipts] = useState<GoodsReceiptRecord[]>([]);
  const [branchControlList, setBranchControlList] = useState<BranchControlRecord[]>([]);
  const [biAnalytics, setBiAnalytics] = useState<BiAnalyticsResponse | null>(null);
  const [customerIntel, setCustomerIntel] = useState<CustomerIntelligenceItem[]>([]);
  const [syncLogsList, setSyncLogsList] = useState<SyncLogRecord[]>([]);
  const [notificationsData, setNotificationsData] =
    useState<NotificationsDashboardPayload | null>(null);
  const [popupAlerts, setPopupAlerts] = useState<PopupAlertItem[]>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const initialNotifBootstrappedRef = useRef<boolean>(false);
  const popupTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const [backingUp, setBackingUp] = useState(false);

  // Reports
  const [savedReports, setSavedReports] = useState<
    Array<{
      id: string;
      reportType: string;
      title: string;
      generatedBy: string;
      branchName: string | null;
      createdAt: string;
    }>
  >([]);
  const [reportType, setReportType] = useState('monthly_profit');
  const [reportTitle, setReportTitle] = useState('');

  // Smart POS Receipt & Invoice
  const [activeReceipt, setActiveReceipt] = useState<PosReceiptData | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<InvoiceData | null>(null);
  const [staffAttendanceList, setStaffAttendanceList] = useState<StaffAttendanceRecord[]>([]);
  const [attendanceTodayCat, setAttendanceTodayCat] = useState<string>(
    initialSecurityStatus?.zambiaDateStr || new Date().toISOString().slice(0, 10)
  );
  const [staffUsers, setStaffUsers] = useState<
    Array<{
      id: string;
      fullName: string;
      email: string;
      isActive: boolean;
      branchId: string | null;
      branchName: string | null;
      roleName: string | null;
    }>
  >([]);
  const [auditLogs, setAuditLogs] = useState<
    Array<{
      id: string;
      userEmail: string | null;
      action: string;
      entityType: string | null;
      details: string | null;
      createdAt: string;
    }>
  >([]);

  useEffect(() => {
    if (!posBranchId && branches.length > 0) {
      const store =
        branches.find((b) => b.id === currentUser.branchId) ||
        branches.find((b) => b.branchType === 'STORE') ||
        branches[0];
      setPosBranchId(store.id);
      setOpenTillForm((prev) => ({ ...prev, branchId: prev.branchId || store.id }));
    }
  }, [branches, currentUser.branchId, posBranchId]);

  const secureFetch = useCallback(
    async (input: string, init: RequestInit = {}) => {
      const res = await authFetch(input, init);
      if (res.status === 423) {
        const data = await res.json().catch(() => ({}));
        if (data.securityStatus) {
          onSystemLocked(data.securityStatus);
        }
        throw new Error(data.error || 'System locked outside Zambia business hours.');
      }
      return res;
    },
    [onSystemLocked]
  );

  // Poll Zambia CAT schedule every 30 seconds so active staff/cashier/manager sessions expire cleanly at closing time
  useEffect(() => {
    const checkSchedule = async () => {
      try {
        const res = await fetch('/api/security/status');
        if (!res.ok) return;
        const st: ZambiaSecurityStatus = await res.json();
        setSecurityStatus(st);
        onSecurityUpdated(st);
        if (
          st.isStaffLockedNow &&
          (currentUser.roleName === 'staff' ||
            currentUser.roleName === 'cashier' ||
            currentUser.roleName === 'manager' ||
            (currentUser.roleName === 'admin' && !st.adminOvernightAccess))
        ) {
          onSystemLocked(st);
        }
      } catch {
        // ignore transient network check
      }
    };
    const timer = setInterval(checkSchedule, 30_000);
    return () => clearInterval(timer);
  }, [currentUser.roleName, onSecurityUpdated, onSystemLocked]);

  useEffect(() => {
    try {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(offlineQueue));
    } catch {
      // ignore storage quota errors
    }
  }, [offlineQueue]);

  useEffect(() => {
    const onOffline = () => setSimulatedOffline(true);
    const onOnline = () => setSimulatedOffline(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  const dismissPopup = useCallback((popupId: string) => {
    if (popupTimersRef.current[popupId]) {
      clearTimeout(popupTimersRef.current[popupId]);
      delete popupTimersRef.current[popupId];
    }
    setPopupAlerts((prev) => prev.filter((p) => p.id !== popupId));
  }, []);

  const pushPopupAlert = useCallback(
    (item: PopupAlertItem) => {
      setPopupAlerts((prev) => {
        if (prev.some((p) => p.id === item.id)) return prev;
        return [item, ...prev].slice(0, 4);
      });
      if (soundEnabled) {
        playNotificationChime(item.severity);
      }
      if (popupTimersRef.current[item.id]) {
        clearTimeout(popupTimersRef.current[item.id]);
      }
      popupTimersRef.current[item.id] = setTimeout(() => {
        setPopupAlerts((prev) => prev.filter((p) => p.id !== item.id));
        delete popupTimersRef.current[item.id];
      }, 10_000);
    },
    [soundEnabled]
  );

  const processIncomingNotifications = useCallback(
    (payload: NotificationsDashboardPayload) => {
      setNotificationsData(payload);
      const list = payload.notifications || [];
      if (!initialNotifBootstrappedRef.current) {
        initialNotifBootstrappedRef.current = true;
        for (const n of list) {
          seenNotificationIdsRef.current.add(n.id);
        }
        const unreadToPop = list.filter((n) => !n.isRead).slice(0, 3);
        unreadToPop.reverse().forEach((n) => {
          pushPopupAlert({
            id: `notif-${n.id}`,
            notificationId: n.id,
            title: n.title,
            message: n.message,
            badgeLabel: n.badgeLabel,
            severity: n.severity,
            metaText: `${n.recipientLabel} · ${n.branchName || 'All Branches'}`,
            createdAt: n.createdAt,
          });
        });
        return;
      }

      const newlyArrived = list.filter((n) => !seenNotificationIdsRef.current.has(n.id));
      for (const n of list) {
        seenNotificationIdsRef.current.add(n.id);
      }
      newlyArrived
        .slice(0, 4)
        .reverse()
        .forEach((n) => {
          pushPopupAlert({
            id: `notif-${n.id}`,
            notificationId: n.id,
            title: n.title,
            message: n.message,
            badgeLabel: n.badgeLabel,
            severity: n.severity,
            metaText: `${n.recipientLabel} · ${n.branchName || 'All Branches'}`,
            createdAt: n.createdAt,
          });
        });
    },
    [pushPopupAlert]
  );

  useEffect(() => {
    const timers = popupTimersRef.current;
    return () => {
      Object.values(timers).forEach((t) => clearTimeout(t));
    };
  }, []);

  useEffect(() => {
    if (simulatedOffline) return;
    let active = true;
    const pollNotifications = async () => {
      try {
        const qs = `?branchId=${encodeURIComponent(selectedBranchId)}`;
        const res = await secureFetch(`/api/notifications${qs}`);
        if (!res.ok || !active) return;
        const d: NotificationsDashboardPayload = await res.json();
        if (active) {
          processIncomingNotifications(d);
        }
      } catch {
        // ignore transient poll error or overnight lock
      }
    };
    pollNotifications();
    const timer = setInterval(pollNotifications, 10_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [selectedBranchId, simulatedOffline, secureFetch, processIncomingNotifications]);

  const handleMarkPopupRead = async (notificationId: string, popupId: string) => {
    dismissPopup(popupId);
    try {
      const res = await secureFetch(`/api/notifications/${notificationId}/read`, {
        method: 'PATCH',
      });
      if (res.ok) {
        setNotificationsData((prev) =>
          prev
            ? {
                ...prev,
                summary: {
                  ...prev.summary,
                  unreadCount: Math.max(0, prev.summary.unreadCount - 1),
                },
                notifications: prev.notifications.map((n) =>
                  n.id === notificationId ? { ...n, isRead: true } : n
                ),
              }
            : prev
        );
      }
    } catch {
      // ignore
    }
  };

  const handlePopUnreadAlerts = () => {
    const list = notificationsData?.notifications || [];
    const candidates = (list.some((n) => !n.isRead) ? list.filter((n) => !n.isRead) : list).slice(
      0,
      3
    );
    if (candidates.length === 0) {
      pushPopupAlert({
        id: `empty-${Date.now()}`,
        title: 'Notification Centre Clear',
        message: 'No unread payment, order, or low-stock alerts right now.',
        badgeLabel: 'Clear',
        severity: 'info',
        metaText: 'INNOWEAR Live Monitor',
        createdAt: new Date().toISOString(),
      });
      return;
    }
    candidates.reverse().forEach((n, idx) => {
      pushPopupAlert({
        id: `replay-${n.id}-${Date.now()}-${idx}`,
        notificationId: n.id,
        title: n.title,
        message: n.message,
        badgeLabel: n.badgeLabel,
        severity: n.severity,
        metaText: `${n.recipientLabel} · ${n.branchName || 'All Branches'}`,
        createdAt: n.createdAt,
      });
    });
  };

  const flashSuccess = (msg: string) => {
    setBannerError(null);
    setBannerSuccess(msg);
    pushPopupAlert({
      id: `action-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: 'Action Confirmed',
      message: msg,
      badgeLabel: 'Success',
      severity: 'success',
      metaText: 'INNOWEAR Enterprise',
      createdAt: new Date().toISOString(),
    });
    setTimeout(() => setBannerSuccess(null), 5000);
  };

  const loadModuleData = useCallback(async () => {
    setLoading(true);
    setBannerError(null);
    const qs = `?branchId=${encodeURIComponent(selectedBranchId)}`;
    const qsPeriod = `${qs}&period=${encodeURIComponent(selectedPeriod)}`;
    try {
      if (activeTab === 'overview' || activeTab === 'ai_assistant') {
        const [res, notifRes] = await Promise.all([
          secureFetch(`/api/dashboard/overview${qsPeriod}`),
          secureFetch(`/api/notifications${qs}`),
        ]);
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || 'Failed to load dashboard overview');
        setSnapshot(d.snapshot);
        setTargets(d.targets);
        if (d.enterpriseSummary) setEnterpriseOverview(d.enterpriseSummary);
        if (d.syncSummary) setSyncSummary(d.syncSummary);
        setRecentOrders(d.recentOrders || []);
        if (notifRes.ok) {
          processIncomingNotifications(await notifRes.json());
        }
      } else if (activeTab === 'notifications') {
        const res = await secureFetch(`/api/notifications${qs}`);
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || 'Failed to load notifications centre');
        processIncomingNotifications(d);
      } else if (activeTab === 'pos') {
        const [prodRes, ordRes, cashRes] = await Promise.all([
          secureFetch('/api/products'),
          secureFetch(`/api/orders${qs}`),
          secureFetch(`/api/cash-sessions${qs}`),
        ]);
        const prodData = await prodRes.json();
        const ordData = await ordRes.json();
        const cashData = await cashRes.json();
        if (!prodRes.ok) throw new Error(prodData.error || 'Failed to load products');
        setProducts(prodData.products || []);
        setCategories(prodData.categories || []);
        if (ordRes.ok) setOrders(ordData.orders || []);
        if (cashRes.ok) setCashSessions(cashData.cashSessions || []);
      } else if (activeTab === 'online_store' || activeTab === 'payments') {
        const [ordRes, notifRes] = await Promise.all([
          secureFetch(`/api/orders${qs}`),
          secureFetch(`/api/notifications${qs}`),
        ]);
        const ordData = await ordRes.json();
        if (!ordRes.ok) throw new Error(ordData.error || 'Failed to load orders & payments');
        setOrders(ordData.orders || []);
        if (notifRes.ok) {
          processIncomingNotifications(await notifRes.json());
        }
      } else if (activeTab === 'inventory') {
        const [invRes, prodRes] = await Promise.all([
          secureFetch(`/api/inventory${qs}`),
          secureFetch('/api/products'),
        ]);
        const invData = await invRes.json();
        const prodData = await prodRes.json();
        if (!invRes.ok) throw new Error(invData.error || 'Failed to load inventory');
        setInventoryRows(invData.inventory || []);
        setMovements(invData.movements || []);
        setInventorySummary(invData.summary || null);
        setInventoryAuditLogs(invData.auditLogs || []);
        setProducts(prodData.products || []);
        setCategories(prodData.categories || []);
      } else if (activeTab === 'purchasing') {
        const [purRes, prodRes] = await Promise.all([
          secureFetch('/api/purchasing'),
          secureFetch('/api/products'),
        ]);
        const purData = await purRes.json();
        const prodData = await prodRes.json();
        if (!purRes.ok) throw new Error(purData.error || 'Failed to load purchasing data');
        setSupplierList(purData.suppliers || []);
        setSupplierPurchases(purData.purchases || []);
        setGoodsReceipts(purData.goodsReceipts || []);
        if (prodRes.ok) setProducts(prodData.products || []);
      } else if (activeTab === 'suppliers') {
        const [supRes, prodRes] = await Promise.all([
          secureFetch('/api/suppliers'),
          secureFetch('/api/products'),
        ]);
        const supData = await supRes.json();
        const prodData = await prodRes.json();
        if (!supRes.ok) throw new Error(supData.error || 'Failed to load suppliers');
        setSupplierList(supData.suppliers || []);
        setSupplierPurchases(supData.purchases || []);
        if (prodRes.ok) setProducts(prodData.products || []);
      } else if (activeTab === 'customers') {
        const res = await secureFetch(`/api/customers/intelligence${qs}`);
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || 'Failed to load customer intelligence');
        setCustomerIntel(d.customers || []);
      } else if (activeTab === 'finance' || activeTab === 'cash_flow') {
        const entRes = await secureFetch(`/api/finance/enterprise${qsPeriod}`);
        const entData = await entRes.json();
        if (!entRes.ok) throw new Error(entData.error || 'Failed to load financial accounting');
        setEnterpriseFinance(entData);
      } else if (activeTab === 'branches') {
        const res = await secureFetch('/api/branches');
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || 'Failed to load branches');
        setBranchControlList(d.branches || []);
      } else if (activeTab === 'reports') {
        const [biRes, repRes, entRes] = await Promise.all([
          secureFetch(`/api/bi/analytics${qs}`),
          secureFetch(`/api/reports${qs}`),
          secureFetch(`/api/finance/enterprise${qsPeriod}`),
        ]);
        const biData = await biRes.json();
        const repData = await repRes.json();
        const entData = await entRes.json();
        if (!biRes.ok) throw new Error(biData.error || 'Failed to load BI & reports');
        setBiAnalytics(biData);
        setSnapshot(biData.snapshot || null);
        if (repRes.ok) setSavedReports(repData.reports || []);
        if (entRes.ok) setEnterpriseFinance(entData);
      } else if (activeTab === 'settings') {
        const [secRes, usersRes, syncRes] = await Promise.all([
          secureFetch('/api/admin/security-settings'),
          secureFetch('/api/admin/users'),
          secureFetch('/api/sync-logs'),
        ]);
        const secData = await secRes.json();
        const usersData = await usersRes.json();
        const syncData = await syncRes.json();
        if (!secRes.ok) throw new Error(secData.error || 'Failed to load settings');
        setSecurityStatus(secData.status);
        setSecForm({
          openingTime: secData.settings.openingTime,
          closingTime: secData.settings.closingTime,
          isScheduledLockEnabled: secData.settings.isScheduledLockEnabled,
          adminOvernightAccess: secData.settings.adminOvernightAccess,
          customerStoreOpen24h: secData.settings.customerStoreOpen24h,
        });
        setAuditLogs(usersData.auditLogs || []);
        if (syncRes.ok) setSyncLogsList(syncData.syncLogs || []);
      } else if (activeTab === 'employees') {
        const attPromise = secureFetch('/api/staff/attendance');
        const usersPromise = isManagerOrAdmin
          ? secureFetch('/api/admin/users')
          : Promise.resolve(null);
        const [attRes, usersRes] = await Promise.all([attPromise, usersPromise]);
        const attData = await attRes.json();
        if (!attRes.ok) throw new Error(attData.error || 'Failed to load attendance');
        setStaffAttendanceList(attData.attendance || []);
        if (attData.todayCat) setAttendanceTodayCat(attData.todayCat);
        if (usersRes && usersRes.ok) {
          const usersData = await usersRes.json();
          setStaffUsers(usersData.users || []);
          setAuditLogs(usersData.auditLogs || []);
        }
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to fetch data.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, selectedBranchId, selectedPeriod, secureFetch, isManagerOrAdmin]);

  useEffect(() => {
    loadModuleData();
  }, [loadModuleData]);

  const allVariants = useMemo(
    () =>
      products.flatMap((p) =>
        p.variants.map((v) => ({
          variantId: v.id,
          productName: p.productName,
          sellingPrice: p.sellingPrice,
          purchasePrice: p.purchasePrice,
          barcode: p.barcode,
          altBarcodes: (p.barcodes || []).map((b) => b.barcode),
          qrCode: p.qrCode,
          size: v.size,
          colour: v.colour,
          sku: v.sku,
          stockLevels: v.stockLevels,
        }))
      ),
    [products]
  );

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startCameraScanner = async () => {
    setScanResultMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanResultMsg('Camera access is unavailable in this browser. Enter barcode or SKU below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);

      const win = window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => {
          detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
        };
      };
      if (win.BarcodeDetector) {
        const detector = new win.BarcodeDetector({
          formats: ['ean_13', 'code_128', 'qr_code', 'upc_a'],
        });
        const tick = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              setScanInput(codes[0].rawValue);
              stopCamera();
              await handleScanLookup(codes[0].rawValue);
              return;
            }
          } catch {
            // keep scanning
          }
          if (streamRef.current) {
            requestAnimationFrame(tick);
          }
        };
        requestAnimationFrame(tick);
      }
    } catch {
      setScanResultMsg('Camera permission declined or unavailable. Use manual barcode/SKU lookup.');
    }
  };

  const addVariantToPosCart = (v: {
    variantId: string;
    productName: string;
    size: string;
    sku: string;
    sellingPrice: number;
  }) => {
    setPosCart((prev) => {
      const existing = prev.find((i) => i.variantId === v.variantId);
      if (existing) {
        return prev.map((i) =>
          i.variantId === v.variantId ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [
        ...prev,
        {
          variantId: v.variantId,
          productName: `${v.productName} (${v.size})`,
          sku: v.sku,
          unitPrice: v.sellingPrice,
          quantity: 1,
        },
      ];
    });
  };

  const handleScanLookup = async (codeOverride?: string) => {
    const code = (codeOverride ?? scanInput).trim();
    if (!code) return;
    setScanResultMsg(null);

    const localMatch = allVariants.find(
      (v) =>
        v.barcode === code ||
        v.altBarcodes.includes(code) ||
        v.qrCode === code ||
        v.sku.toLowerCase() === code.toLowerCase()
    );
    if (localMatch) {
      addVariantToPosCart(localMatch);
      setScanResultMsg(
        `Scanned ${localMatch.productName} · ${localMatch.sku} (${formatZmw(localMatch.sellingPrice)})`
      );
      setScanInput('');
      return;
    }

    if (!simulatedOffline) {
      try {
        const res = await secureFetch(`/api/products/scan/${encodeURIComponent(code)}`);
        const d = await res.json();
        if (res.ok && d.matches?.length > 0) {
          const m = d.matches[0];
          addVariantToPosCart(m);
          setScanResultMsg(`Scanned ${m.productName} · ${m.sku} (${formatZmw(m.sellingPrice)})`);
          setScanInput('');
          return;
        }
      } catch {
        // fall through
      }
    }
    setScanResultMsg(`No InnoWear fashion item matched barcode or SKU "${code}".`);
  };

  const posSubtotal = useMemo(
    () => posCart.reduce((s, item) => s + item.unitPrice * item.quantity, 0),
    [posCart]
  );

  const safeDiscount = useMemo(() => {
    if (!isManagerOrAdmin) return 0;
    const val = Math.max(0, Number(posDiscountInput || 0));
    return Number.isFinite(val) ? Math.min(posSubtotal, val) : 0;
  }, [isManagerOrAdmin, posDiscountInput, posSubtotal]);

  const posTotal = Math.max(0, posSubtotal - safeDiscount);
  const isElectronicMethod = posPaymentMethod !== 'Cash';

  const handlePosCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!posCart.length) return;
    const syncId = `POS-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const branchObj = branches.find((b) => b.id === posBranchId);
    const providerConfirmedFlag = isElectronicMethod ? posProviderConfirmed : true;

    if (simulatedOffline) {
      const queued: OfflineTransaction = {
        clientSyncId: syncId,
        branchId: posBranchId,
        branchName: branchObj?.branchName || 'Store',
        customerFullName: posCustomerName,
        customerPhone: posCustomerPhone,
        paymentMethod: posPaymentMethod,
        paymentStatus: posPaymentStatus,
        providerConfirmed: providerConfirmedFlag,
        totalAmount: posTotal,
        createdAt: new Date().toISOString(),
        items: posCart.map((c) => ({ ...c })),
      };
      setOfflineQueue((prev) => [queued, ...prev]);
      setPosCart([]);
      setPosDiscountInput('0');
      setPosProviderConfirmed(false);
      flashSuccess(`Saved offline receipt (${syncId}). Ready to sync when connection returns.`);
      return;
    }

    try {
      const res = await secureFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          branchId: posBranchId,
          customerFullName: posCustomerName,
          customerPhone: posCustomerPhone,
          channel: 'pos',
          paymentMethod: posPaymentMethod,
          paymentStatus: posPaymentStatus,
          providerConfirmed: providerConfirmedFlag,
          discountAmount: safeDiscount,
          clientSyncId: syncId,
          items: posCart.map((c) => ({ variantId: c.variantId, quantity: c.quantity })),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Sale recording failed.');

      const paymentRecord = d.payment;
      setActiveReceipt({
        orderNumber: d.order.orderNumber,
        branchName: d.branch?.branchName || branchObj?.branchName || 'InnoWear Store',
        branchCity: d.branch?.city || branchObj?.city || 'Lusaka',
        branchAddress: d.branch?.address || branchObj?.address || null,
        customerName: posCustomerName,
        customerPhone: posCustomerPhone,
        paymentMethod: posPaymentMethod,
        paymentStatus: paymentRecord?.paymentStatus || posPaymentStatus,
        providerStatus: paymentRecord?.providerStatus || 'CONFIRMED',
        discountAmount: Number(d.order.discountAmount || 0),
        totalAmount: Number(d.order.totalAmount),
        amountPaid: Number(d.order.amountPaid),
        createdAt: d.order.createdAt || new Date().toISOString(),
        items: posCart.map((c) => ({ ...c })),
      });
      setPosCart([]);
      setPosDiscountInput('0');
      setPosProviderConfirmed(false);
      flashSuccess(
        paymentRecord?.providerStatus === 'PENDING_CONFIRMATION'
          ? `Sale ${d.order.orderNumber} logged. Electronic payment awaiting provider confirmation.`
          : `Sale ${d.order.orderNumber} completed and receipt ready.`
      );
      loadModuleData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'POS checkout failed.');
    }
  };

  const handleConfirmProviderPayment = async (
    paymentId: string,
    action: 'confirm' | 'fail'
  ) => {
    try {
      const res = await secureFetch(`/api/payments/${paymentId}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Provider confirmation update failed.');
      flashSuccess(
        action === 'confirm'
          ? `Payment confirmed by provider for ${d.order.orderNumber}.`
          : `Payment marked FAILED for ${d.order.orderNumber}.`
      );
      loadModuleData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Confirmation failed.');
    }
  };

  const handleSyncOfflineQueue = async () => {
    if (!offlineQueue.length) return;
    if (simulatedOffline) {
      setBannerError('Switch back to Cloud Connected mode before synchronizing queued transactions.');
      return;
    }
    try {
      const res = await secureFetch('/api/orders/sync-offline', {
        method: 'POST',
        body: JSON.stringify({
          deviceLabel: `${currentUser.fullName} POS Terminal`,
          transactions: offlineQueue.map((tx) => ({
            clientSyncId: tx.clientSyncId,
            branchId: tx.branchId,
            customerFullName: tx.customerFullName,
            customerPhone: tx.customerPhone,
            paymentMethod: tx.paymentMethod,
            paymentStatus: tx.paymentStatus,
            providerConfirmed: tx.providerConfirmed,
            items: tx.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
          })),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Sync failed.');
      const failedIds = new Set<string>(
        (d.results || [])
          .filter((r: { ok: boolean }) => !r.ok)
          .map((r: { clientSyncId: string }) => r.clientSyncId)
      );
      const syncedCount = offlineQueue.length - failedIds.size;
      setOfflineQueue((prev) => prev.filter((item) => failedIds.has(item.clientSyncId)));
      flashSuccess(`Synchronized ${syncedCount} offline sale(s) to PostgreSQL.`);
      loadModuleData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Offline synchronization error.');
    }
  };

  const handleOpenCashSession = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await secureFetch('/api/cash-sessions/open', {
        method: 'POST',
        body: JSON.stringify({
          branchId: openTillForm.branchId || posBranchId,
          openingFloat: Number(openTillForm.openingFloat || 0),
          notes: openTillForm.notes,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Unable to open cash session.');
      flashSuccess(`Cash till opened with float ${formatZmw(d.cashSession.openingFloat)}.`);
      loadModuleData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Cash session open failed.');
    }
  };

  const handleCloseCashSession = async (session: CashSessionRecord) => {
    const countedRaw = closeCashInputs[session.id] ?? String(session.expectedCash);
    const countedCash = Number(countedRaw);
    if (!Number.isFinite(countedCash) || countedCash < 0) {
      setBannerError('Enter a valid non-negative counted cash amount.');
      return;
    }
    try {
      const res = await secureFetch(`/api/cash-sessions/${session.id}/close`, {
        method: 'POST',
        body: JSON.stringify({ countedCash }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Unable to close cash session.');
      flashSuccess(
        `Till closed. Expected ${formatZmw(d.cashSession.expectedCash)}, Counted ${formatZmw(d.cashSession.countedCash)}, Variance ${formatZmw(d.cashSession.variance)}.`
      );
      loadModuleData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Cash session close failed.');
    }
  };

  const handleUpdateOrderStatus = async (
    orderId: string,
    orderStatus: string,
    deliveryStatus: string
  ) => {
    try {
      const res = await secureFetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ orderStatus, deliveryStatus }),
      });
      if (!res.ok) throw new Error('Failed to update status.');
      flashSuccess('Order and delivery status updated.');
      loadModuleData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalOrder) return;
    try {
      const res = await secureFetch(`/api/orders/${paymentModalOrder.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(extraPayment.amount),
          paymentMethod: extraPayment.paymentMethod,
          referenceNumber: extraPayment.referenceNumber,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Payment failed.');
      setPaymentModalOrder(null);
      setExtraPayment({ amount: '', paymentMethod: 'MTN MoMo', referenceNumber: '' });
      flashSuccess(`Payment reconciled for ${paymentModalOrder.orderNumber}.`);
      loadModuleData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Payment error.');
    }
  };

  const handleGenerateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await secureFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          branchId: selectedBranchId,
          reportType,
          title: reportTitle,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Report generation failed.');
      setReportTitle('');
      flashSuccess(`Generated and archived report "${d.report.title}".`);
      loadModuleData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Report generation failed.');
    }
  };

  const exportCsvExcel = () => {
    if (!snapshot) return;
    const rows: string[][] = [
      ['INNOWEAR FASHION COLLECTION — SMART ENTERPRISE (ZAMBIA)'],
      ['Scope', snapshot.branchScope],
      ['Period', snapshot.periodLabel || 'All Time'],
      ['Generated', new Date().toISOString()],
      [],
      ['METRIC', 'VALUE (ZMW)'],
      ['Total Revenue', snapshot.totals.revenueZmw.toFixed(2)],
      ['Cost of Goods Sold', snapshot.totals.cogsZmw.toFixed(2)],
      ['Operating Expenses', snapshot.totals.expensesZmw.toFixed(2)],
      ['Net Profit', snapshot.totals.netProfitZmw.toFixed(2)],
      ['Stock Valuation (Cost)', snapshot.totals.stockValuationZmw.toFixed(2)],
      ['Total Stock Units', String(snapshot.totals.totalStockUnits)],
      [],
      ['LOCATION COMPARISON', 'CITY', 'REVENUE (ZMW)', 'TARGET (ZMW)', 'ORDERS', 'STOCK UNITS'],
      ...snapshot.branches.map((b) => [
        b.branchName,
        b.city,
        b.revenueZmw.toFixed(2),
        b.targetZmw.toFixed(2),
        String(b.ordersCount),
        String(b.stockUnits),
      ]),
    ];
    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `innowear-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadBackup = async () => {
    setBackingUp(true);
    try {
      const res = await secureFetch('/api/admin/backup');
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Backup export failed.');
      const blob = new Blob([JSON.stringify(d, null, 2)], {
        type: 'application/json;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `innowear-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      flashSuccess('Full PostgreSQL backup snapshot downloaded.');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Database backup failed.');
    } finally {
      setBackingUp(false);
    }
  };

  const handleSaveSecuritySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSecurity(true);
    setBannerError(null);
    try {
      const res = await secureFetch('/api/admin/security-settings', {
        method: 'PATCH',
        body: JSON.stringify(secForm),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not update security configuration.');
      setSecurityStatus(d.status);
      onSecurityUpdated(d.status);
      flashSuccess(
        `Security schedule confirmed: ${d.settings.openingTime}–${d.settings.closingTime} CAT.`
      );
      loadModuleData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Security update failed.');
    } finally {
      setSavingSecurity(false);
    }
  };

  const handleUserUpdate = async (
    userId: string,
    patch: { roleName?: string; branchId?: string | null; isActive?: boolean }
  ) => {
    try {
      const res = await secureFetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Update failed.');
      flashSuccess('Updated employee role & branch access.');
      loadModuleData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Permission update failed.');
    }
  };

  const handleDeleteOfflineSale = (clientSyncId: string) => {
    setOfflineQueue((prev) => prev.filter((item) => item.clientSyncId !== clientSyncId));
    flashSuccess(`Removed queued offline sale ${clientSyncId}.`);
  };

  const handleDeleteOrder = async (orderId: string, orderNumber: string) => {
    try {
      const res = await secureFetch(`/api/orders/${orderId}`, { method: 'DELETE' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Could not delete order.');
      flashSuccess(`Order ${orderNumber} deleted and stock restored.`);
      loadModuleData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Order deletion failed.');
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    try {
      const res = await secureFetch(`/api/reports/${reportId}`, { method: 'DELETE' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Could not delete report.');
      flashSuccess('Archived report deleted.');
      loadModuleData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Report deletion failed.');
    }
  };

  const openInvoiceForOrder = useCallback(
    (o: AdminPaymentOrderRow) => {
      const branchMeta = branches.find((b) => b.id === o.branchId);
      const primaryPayment = o.payments?.[0];
      setActiveInvoice({
        invoiceNumber: `INV-${o.orderNumber}`,
        orderNumber: o.orderNumber,
        branchName: o.branchName,
        branchCity: branchMeta?.city || 'Lusaka',
        branchAddress: branchMeta?.address || null,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        customerCity: o.customerCity,
        paymentMethod: primaryPayment?.paymentMethod || 'Cash',
        paymentStatus: primaryPayment?.paymentStatus || 'paid',
        discountAmount: o.discountAmount,
        totalAmount: o.totalAmount,
        amountPaid: o.amountPaid,
        createdAt: o.createdAt,
        items: o.items.map((it) => ({
          productName: it.productName,
          size: it.size,
          colour: it.colour,
          sku: it.sku,
          quantity: it.quantity,
          unitPrice: Number(it.unitPrice),
          subtotal: Number(it.subtotal),
        })),
      });
    },
    [branches]
  );

  const openReceiptForOrder = useCallback(
    (o: AdminPaymentOrderRow) => {
      const branchMeta = branches.find((b) => b.id === o.branchId);
      const primaryPayment = o.payments?.[0];
      setActiveReceipt({
        orderNumber: o.orderNumber,
        branchName: o.branchName,
        branchCity: branchMeta?.city || 'Lusaka',
        branchAddress: branchMeta?.address || null,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        paymentMethod: primaryPayment?.paymentMethod || 'Cash',
        paymentStatus: primaryPayment?.paymentStatus || 'paid',
        providerStatus: primaryPayment?.providerStatus || 'CONFIRMED',
        discountAmount: o.discountAmount,
        totalAmount: o.totalAmount,
        amountPaid: o.amountPaid,
        createdAt: o.createdAt,
        items: o.items.map((it) => ({
          productName: `${it.productName} (${it.size})`,
          sku: it.sku,
          quantity: it.quantity,
          unitPrice: Number(it.unitPrice),
        })),
      });
    },
    [branches]
  );

  const navItems: Array<{
    id: AdminTab;
    label: string;
    group: 'Core Operations' | 'Finance & Control' | 'Commerce & Access';
    icon: typeof LayoutDashboard;
    restricted?: boolean;
    badgeCount?: number;
  }> = [
    { id: 'overview', label: 'Overview', group: 'Core Operations', icon: LayoutDashboard },
    {
      id: 'notifications',
      label: 'Notifications',
      group: 'Core Operations',
      icon: Bell,
      badgeCount: notificationsData?.summary?.unreadCount || 0,
    },
    { id: 'inventory', label: 'Inventory', group: 'Core Operations', icon: Boxes },
    { id: 'pos', label: 'POS Sales', group: 'Core Operations', icon: ScanBarcode },
    {
      id: 'purchasing',
      label: 'Purchasing',
      group: 'Core Operations',
      icon: ClipboardList,
      restricted: !isManagerOrAdmin,
    },
    {
      id: 'suppliers',
      label: 'Suppliers',
      group: 'Core Operations',
      icon: Truck,
      restricted: !isManagerOrAdmin,
    },
    { id: 'branches', label: 'Branches', group: 'Finance & Control', icon: Building2 },
    { id: 'employees', label: 'Employees', group: 'Finance & Control', icon: ShieldCheck },
    {
      id: 'finance',
      label: 'Finance',
      group: 'Finance & Control',
      icon: Wallet,
      restricted: !isManagerOrAdmin,
    },
    {
      id: 'cash_flow',
      label: 'Cash Flow',
      group: 'Finance & Control',
      icon: ArrowLeftRight,
      restricted: !isManagerOrAdmin,
    },
    {
      id: 'reports',
      label: 'Reports & Statements',
      group: 'Finance & Control',
      icon: LineChart,
      restricted: !isManagerOrAdmin,
    },
    { id: 'customers', label: 'Customers', group: 'Commerce & Access', icon: Users },
    { id: 'online_store', label: 'Online Store', group: 'Commerce & Access', icon: Globe },
    {
      id: 'payments',
      label: 'Payments',
      group: 'Commerce & Access',
      icon: CreditCard,
      badgeCount: syncSummary.pendingElectronicCount || 0,
    },
    { id: 'ai_assistant', label: 'AI Assistant', group: 'Commerce & Access', icon: Bot },
    {
      id: 'settings',
      label: 'Security & Access',
      group: 'Commerce & Access',
      icon: Lock,
      restricted: !isManagerOrAdmin,
    },
  ];

  const navGroups: Array<'Core Operations' | 'Finance & Control' | 'Commerce & Access'> = [
    'Core Operations',
    'Finance & Control',
    'Commerce & Access',
  ];

  const handleAiNavigate = (
    target: 'pos' | 'inventory' | 'purchasing' | 'finance' | 'reports'
  ) => {
    setActiveTab(target);
  };

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label || 'Overview';

  return (
    <div className="min-h-[calc(100vh-65px)] flex flex-col lg:flex-row bg-[#F8F9FA] text-[#111317]">
      {/* Left Sidebar (Charcoal + Corporate Red Active State) */}
      <aside className="no-print w-full lg:w-[260px] shrink-0 bg-[#1C1F24] text-[#F8F9FA] flex flex-col justify-between border-r border-[#2B3038]">
        <div className="p-4 space-y-5">
          <div className="px-2 pt-1.5 pb-3.5 border-b border-[#2B3038] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold tracking-wider uppercase text-[#C8102E]">
                INNOWEAR · ENTERPRISE
              </span>
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm border ${
                  simulatedOffline
                    ? 'text-[#FBBF24] bg-[#2B2416] border-[#6B4E16]'
                    : 'text-[#34D399] bg-[#132A22] border-[#1F513F]'
                }`}
              >
                {simulatedOffline ? 'OFFLINE' : 'ONLINE'}
              </span>
            </div>
            <div>
              <div className="font-display text-base font-bold tracking-tight text-white">
                ADMIN CONTROL CENTRE
              </div>
              <div className="text-[11px] text-[#9CA3AF]">
                Clothes, Shoes, Bags &amp; Apparel · ZMW
              </div>
            </div>
            <div className="text-xs text-[#D1D5DB] pt-1 border-t border-[#262B32] truncate">
              {currentUser.fullName} ·{' '}
              <span className="capitalize font-semibold text-white">{currentUser.roleName}</span>
            </div>
          </div>

          <nav className="space-y-4">
            {navGroups.map((groupName) => {
              const items = navItems.filter((item) => item.group === groupName && !item.restricted);
              if (items.length === 0) return null;
              return (
                <div key={groupName} className="space-y-1">
                  <div className="px-3 text-[10px] font-bold uppercase tracking-wider text-[#6B7280]">
                    {groupName}
                  </div>
                  {items.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-[13px] font-semibold rounded-sm transition-colors text-left whitespace-nowrap ${
                          active
                            ? 'bg-[#C8102E] text-white'
                            : 'text-[#D1D5DB] hover:text-white hover:bg-[#272B33]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.badgeCount && item.badgeCount > 0 ? (
                          <span
                            className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-sm tabular-nums ${
                              active ? 'bg-white text-[#C8102E]' : 'bg-[#C8102E] text-white'
                            }`}
                          >
                            {item.badgeCount}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-[#2B3038] space-y-2.5">
          {onOpenStorefront && (
            <button
              type="button"
              onClick={onOpenStorefront}
              className="w-full flex items-center justify-between px-3 py-2 bg-[#272B33] hover:bg-[#313640] border border-[#363B45] rounded-sm text-xs font-semibold text-white"
            >
              <span className="flex items-center gap-2">
                <Globe className="w-3.5 h-3.5 text-[#C8102E]" />
                <span>Customer Online Store</span>
              </span>
              <ExternalLink className="w-3.5 h-3.5 text-[#9CA3AF]" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setSimulatedOffline((v) => !v)}
            className="w-full flex items-center justify-between px-3 py-2 bg-[#272B33] hover:bg-[#313640] border border-[#363B45] rounded-sm text-xs text-white"
          >
            <span className="flex items-center gap-2">
              {simulatedOffline ? (
                <WifiOff className="w-3.5 h-3.5 text-[#FBBF24]" />
              ) : (
                <Wifi className="w-3.5 h-3.5 text-[#34D399]" />
              )}
              <span>{simulatedOffline ? 'Offline Mode' : 'Cloud Connected'}</span>
            </span>
            {offlineQueue.length > 0 && (
              <span className="font-mono tabular-nums text-[#FCA5A5] font-bold">
                {offlineQueue.length} queued
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="w-full px-3 py-1.5 text-left text-xs text-[#D1D5DB] hover:text-white"
          >
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <main className="flex-1 min-w-0 p-6 lg:p-8 space-y-6">
        {/* Workspace Toolbar */}
        <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E2E5E9]">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C6470]">
              <span className="font-semibold text-[#111317]">ZMW · Zambia Operations</span>
              {securityStatus && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[#C8102E] font-semibold inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {securityStatus.zambiaShortTimeStr} CAT
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {securityStatus.isStaffLockedNow
                      ? `Overnight Lock (${securityStatus.closingTime}–${securityStatus.openingTime})`
                      : `Open (${securityStatus.openingTime}–${securityStatus.closingTime})`}
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-xs font-medium text-[#5C6470]">Admin Control Centre /</span>
              <h1 className="font-display text-2xl font-bold text-[#111317] tracking-tight">
                {activeNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {(activeTab === 'finance' ||
              activeTab === 'cash_flow' ||
              activeTab === 'reports') && (
              <select
                value={selectedPeriod}
                onChange={(e) =>
                  setSelectedPeriod(e.target.value as 'today' | 'week' | 'month' | 'all')
                }
                aria-label="Reporting period"
                className="bg-white border border-[#E2E5E9] px-3 py-2 text-xs font-semibold text-[#111317] rounded-sm"
              >
                <option value="all">All Time</option>
                <option value="today">Today (CAT)</option>
                <option value="week">Last 7 Days</option>
                <option value="month">Last 30 Days</option>
              </select>
            )}

            <select
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              aria-label="Select branch scope"
              className="bg-white border border-[#E2E5E9] px-3 py-2 text-xs font-semibold text-[#111317] rounded-sm"
            >
              <option value="all">All Branches &amp; Warehouse</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.branchName} ({b.city})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              title={soundEnabled ? 'Mute notification chime' : 'Enable notification chime'}
              aria-label={soundEnabled ? 'Mute notification chime' : 'Enable notification chime'}
              className="inline-flex items-center gap-1.5 bg-white border border-[#E2E5E9] hover:border-[#C8102E] px-2.5 py-2 text-xs font-semibold text-[#111317] rounded-sm whitespace-nowrap shrink-0"
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-[#15803D]" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-[#5C6470]" />
              )}
              <span className="hidden sm:inline">{soundEnabled ? 'Sound On' : 'Muted'}</span>
            </button>

            <button
              type="button"
              onClick={handlePopUnreadAlerts}
              className="inline-flex items-center gap-1.5 bg-white border border-[#E2E5E9] hover:border-[#C8102E] px-3 py-2 text-xs font-semibold text-[#111317] rounded-sm whitespace-nowrap shrink-0"
            >
              <Bell className="w-3.5 h-3.5 text-[#C8102E]" />
              <span>Pop Alerts</span>
              {(notificationsData?.summary?.unreadCount || 0) > 0 && (
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 bg-[#C8102E] text-white rounded-sm tabular-nums">
                  {notificationsData?.summary?.unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={loadModuleData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 bg-white border border-[#E2E5E9] hover:border-[#C8102E] px-3.5 py-2 text-xs font-semibold text-[#111317] rounded-sm whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#C8102E] ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {bannerError && (
          <div className="p-3.5 bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C] rounded-sm">
            {bannerError}
          </div>
        )}
        {bannerSuccess && (
          <div className="p-3.5 bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-medium text-[#15803D] rounded-sm">
            {bannerSuccess}
          </div>
        )}

        {/* MODULE 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {!snapshot ? (
              <div className="bg-white border border-[#E2E5E9] p-8 text-xs text-[#5C6470] rounded-sm">
                Loading live InnoWear Fashion Collection enterprise metrics...
              </div>
            ) : (
              <>
                {/* Control Centre Period Switcher & Live System Notice */}
                <div className="bg-white border border-[#E2E5E9] px-5 py-4 rounded-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#111317]">
                      <span>Live Enterprise Control</span>
                      <span className="text-[#E2E5E9]">|</span>
                      <span className="text-[#15803D]">
                        {simulatedOffline ? 'Offline Queue Mode' : 'PostgreSQL ZMW Records Synced'}
                      </span>
                      <span className="text-[#E2E5E9]">|</span>
                      <span className="text-[#5C6470]">
                        {securityStatus?.openingTime || '08:00'}–{securityStatus?.closingTime || '21:00'} CAT Guard Active
                      </span>
                    </div>
                    <p className="text-xs text-[#5C6470]">
                      Monitor sales performance, gross margin, inventory balance, customer receivables, and real-time operational alerts.
                    </p>
                  </div>

                  <div
                    role="group"
                    aria-label="Select reporting period"
                    className="inline-flex items-center p-1 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm shrink-0 w-fit"
                  >
                    {(
                      [
                        { key: 'today', label: 'Today' },
                        { key: 'week', label: 'Week' },
                        { key: 'month', label: 'Month' },
                        { key: 'all', label: 'All Time' },
                      ] as const
                    ).map((period) => (
                      <button
                        key={period.key}
                        type="button"
                        onClick={() => setSelectedPeriod(period.key)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap ${
                          selectedPeriod === period.key
                            ? 'bg-[#C8102E] text-white'
                            : 'text-[#5C6470] hover:text-[#111317]'
                        }`}
                      >
                        {period.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 4 Executive Overview KPIs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
                    <div className="text-xs font-medium text-[#5C6470]">Total Sales</div>
                    <div className="font-mono text-2xl font-bold text-[#C8102E] tabular-nums mt-1">
                      {formatZmw(snapshot.totals.revenueZmw)}
                    </div>
                    <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
                      {snapshot.periodLabel || 'All Time'} · Today{' '}
                      {formatZmw(enterpriseOverview?.dailySalesTodayZmw ?? 0)}
                    </div>
                  </div>

                  <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
                    <div className="text-xs font-medium text-[#5C6470]">Gross Profit</div>
                    <div className="font-mono text-2xl font-bold text-[#15803D] tabular-nums mt-1">
                      {formatZmw(snapshot.totals.revenueZmw - snapshot.totals.cogsZmw)}
                    </div>
                    <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
                      Margin{' '}
                      {snapshot.totals.revenueZmw > 0
                        ? Math.round(
                            ((snapshot.totals.revenueZmw - snapshot.totals.cogsZmw) /
                              snapshot.totals.revenueZmw) *
                              100
                          )
                        : 0}
                      % · Net {formatZmw(snapshot.totals.netProfitZmw)}
                    </div>
                  </div>

                  <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
                    <div className="text-xs font-medium text-[#5C6470]">Stock Items</div>
                    <div className="font-mono text-2xl font-bold text-[#111317] tabular-nums mt-1">
                      {snapshot.totals.totalStockUnits.toLocaleString()}
                    </div>
                    <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
                      {(snapshot.totals.productRecordsCount ?? 0).toLocaleString()} styles · Value{' '}
                      {formatZmw(snapshot.totals.stockValuationZmw)}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('payments')}
                    className="text-left bg-white border border-[#E2E5E9] hover:border-[#C8102E] p-5 rounded-sm transition-colors"
                  >
                    <div className="text-xs font-medium text-[#5C6470]">Outstanding Payments</div>
                    <div
                      className={`font-mono text-2xl font-bold tabular-nums mt-1 ${
                        (enterpriseOverview?.customerDebtsZmw ?? 0) +
                          (notificationsData?.summary?.pendingPaymentsZmw ?? 0) >
                        0
                          ? 'text-[#B45309]'
                          : 'text-[#15803D]'
                      }`}
                    >
                      {formatZmw(
                        (enterpriseOverview?.customerDebtsZmw ?? 0) +
                          (notificationsData?.summary?.pendingPaymentsZmw ?? 0)
                      )}
                    </div>
                    <div className="text-xs text-[#5C6470] mt-2 tabular-nums">
                      Balances {formatZmw(enterpriseOverview?.customerDebtsZmw ?? 0)} · Pending{' '}
                      {formatZmw(notificationsData?.summary?.pendingPaymentsZmw ?? 0)}
                    </div>
                  </button>
                </div>

                {/* 7-Pillar Financial, Cash Flow & Debt Control Strip */}
                {enterpriseOverview && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    <button
                      type="button"
                      onClick={() => isManagerOrAdmin && setActiveTab('finance')}
                      className="text-left bg-white border border-[#E2E5E9] hover:border-[#C8102E] p-5 rounded-sm transition-colors"
                    >
                      <div className="text-xs font-medium text-[#5C6470]">Capital Employed</div>
                      <div className="font-mono text-xl font-bold text-[#111317] tabular-nums mt-1">
                        {formatZmw(enterpriseOverview.capitalEmployedZmw)}
                      </div>
                      <div className="text-xs text-[#5C6470] mt-1.5 tabular-nums">
                        Equity {formatZmw(enterpriseOverview.shareholdersFundsZmw)} · Loans{' '}
                        {formatZmw(enterpriseOverview.loansOutstandingZmw)}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => isManagerOrAdmin && setActiveTab('cash_flow')}
                      className="text-left bg-white border border-[#E2E5E9] hover:border-[#C8102E] p-5 rounded-sm transition-colors"
                    >
                      <div className="text-xs font-medium text-[#5C6470]">Cash &amp; Bank Balance</div>
                      <div className="font-mono text-xl font-bold text-[#15803D] tabular-nums mt-1">
                        {formatZmw(enterpriseOverview.cashBalanceZmw)}
                      </div>
                      <div className="text-xs text-[#5C6470] mt-1.5 tabular-nums">
                        In {formatZmw(enterpriseOverview.totalMoneyReceivedZmw)} · Out{' '}
                        {formatZmw(enterpriseOverview.totalMoneySpentZmw)}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('customers')}
                      className="text-left bg-white border border-[#E2E5E9] hover:border-[#C8102E] p-5 rounded-sm transition-colors"
                    >
                      <div className="text-xs font-medium text-[#5C6470]">Customer Debts Due</div>
                      <div className="font-mono text-xl font-bold text-[#B45309] tabular-nums mt-1">
                        {formatZmw(enterpriseOverview.customerDebtsZmw)}
                      </div>
                      <div className="text-xs text-[#5C6470] mt-1.5 tabular-nums">
                        Supplier Payables: {formatZmw(enterpriseOverview.supplierPayablesZmw)}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => isManagerOrAdmin && setActiveTab('reports')}
                      className="text-left bg-white border border-[#E2E5E9] hover:border-[#C8102E] p-5 rounded-sm transition-colors"
                    >
                      <div className="text-xs font-medium text-[#5C6470]">Audited Net Profit</div>
                      <div
                        className={`font-mono text-xl font-bold tabular-nums mt-1 ${
                          enterpriseOverview.netProfitZmw >= 0 ? 'text-[#15803D]' : 'text-[#C8102E]'
                        }`}
                      >
                        {formatZmw(enterpriseOverview.netProfitZmw)}
                      </div>
                      <div className="text-xs text-[#C8102E] font-semibold mt-1.5">
                        Open Balance Sheet &amp; Statements →
                      </div>
                    </button>
                  </div>
                )}

                {/* Branch Performance Breakdown + Sync, Store & Payment Health */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                  <div className="xl:col-span-8 bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
                    <div className="flex items-center justify-between border-b border-[#E2E5E9] pb-3">
                      <h2 className="font-display text-base font-bold text-[#111317]">
                        Sales Performance Across Branches &amp; Warehouse
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('branches')}
                        className="text-xs font-semibold text-[#C8102E] hover:underline"
                      >
                        Manage Locations
                      </button>
                    </div>
                    <div className="space-y-4">
                      {snapshot.branches.map((b) => {
                        const pct =
                          b.targetZmw > 0
                            ? Math.min(100, Math.round((b.revenueZmw / b.targetZmw) * 100))
                            : 0;
                        return (
                          <div key={b.branchCode} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-[#111317]">
                                {b.branchName}{' '}
                                <span className="text-[#5C6470] font-normal">
                                  ({b.branchType || 'STORE'} · {b.city})
                                </span>
                              </span>
                              <span className="font-mono font-bold text-[#111317] tabular-nums">
                                {formatZmw(b.revenueZmw)} / {formatZmw(b.targetZmw)} ({pct}%)
                              </span>
                            </div>
                            <div className="w-full h-2.5 bg-[#ECEFF3] rounded-sm overflow-hidden">
                              <div
                                className="h-2.5 bg-[#C8102E]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-[#5C6470] tabular-nums">
                              <span>{b.ordersCount} transactions</span>
                              <span>{b.stockUnits.toLocaleString()} stock units</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="xl:col-span-4 bg-white border border-[#E2E5E9] p-6 flex flex-col justify-between space-y-4 rounded-sm">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between border-b border-[#E2E5E9] pb-3">
                        <h2 className="font-display text-base font-bold text-[#111317]">
                          Sync &amp; Payment Health
                        </h2>
                        <span
                          className={`text-xs font-bold px-2 py-0.5 rounded-sm border ${
                            simulatedOffline
                              ? 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]'
                              : 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0]'
                          }`}
                        >
                          {simulatedOffline ? 'OFFLINE' : 'ONLINE'}
                        </span>
                      </div>

                      <div className="space-y-2.5 text-xs">
                        <div className="p-3 bg-[#F8F9FA] border border-[#E2E5E9] flex items-center justify-between rounded-sm">
                          <span className="text-[#5C6470]">Last Cloud Sync</span>
                          <span className="font-mono font-semibold text-[#111317]">
                            {syncSummary.lastSyncAt
                              ? new Date(syncSummary.lastSyncAt).toLocaleString('en-ZM')
                              : 'Live Connected'}
                          </span>
                        </div>
                        <div className="p-3 bg-[#F8F9FA] border border-[#E2E5E9] flex items-center justify-between rounded-sm">
                          <span className="text-[#5C6470]">Local Offline Queue</span>
                          <span className="font-mono font-bold text-[#111317] tabular-nums">
                            {offlineQueue.length} pending
                          </span>
                        </div>
                        <div className="p-3 bg-[#FFFBEB] border border-[#FDE68A] flex items-center justify-between rounded-sm">
                          <span className="text-[#92400E] font-medium">
                            Electronic Payments Unconfirmed
                          </span>
                          <span className="font-mono font-bold text-[#B45309] tabular-nums">
                            {syncSummary.pendingElectronicCount}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveTab('pos')}
                        className="col-span-2 py-2.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm"
                      >
                        Open POS Terminal
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('payments')}
                        className="px-3 py-2 border border-[#E2E5E9] hover:border-[#111317] text-xs font-semibold text-[#111317] rounded-sm"
                      >
                        Payments
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('online_store')}
                        className="px-3 py-2 border border-[#E2E5E9] hover:border-[#111317] text-xs font-semibold text-[#111317] rounded-sm"
                      >
                        Online Store
                      </button>
                    </div>
                  </div>
                </div>

                {/* Recent Operational Alerts + Top Fashion SKUs & Low Stock */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="bg-white border border-[#E2E5E9] p-6 rounded-sm space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-base font-bold text-[#111317]">
                        Operational Alerts
                      </h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('notifications')}
                        className="text-xs font-semibold text-[#C8102E] hover:underline"
                      >
                        All Alerts
                      </button>
                    </div>
                    {!notificationsData?.notifications?.length ? (
                      <div className="py-6 text-xs text-[#5C6470]">
                        No recent payment or operational notifications.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#E2E5E9]">
                        {notificationsData.notifications.slice(0, 5).map((n) => (
                          <div key={n.id} className="py-2.5 text-xs space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#111317] truncate">
                                {n.title}
                              </span>
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-sm border border-[#E2E5E9] bg-[#F8F9FA] text-[#5C6470] shrink-0">
                                {n.badgeLabel}
                              </span>
                            </div>
                            <div className="text-[#5C6470] line-clamp-2">{n.message}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-[#E2E5E9] p-6 rounded-sm space-y-3">
                    <h3 className="font-display text-base font-bold text-[#111317]">
                      Top Performing Fashion SKUs
                    </h3>
                    <div className="divide-y divide-[#E2E5E9]">
                      {snapshot.topProducts.slice(0, 5).map((tp) => (
                        <div
                          key={tp.productName}
                          className="py-2.5 flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-semibold text-[#111317]">{tp.productName}</div>
                            <div className="text-[#5C6470] tabular-nums">
                              {tp.unitsSold} units sold · Margin {tp.marginPercent}%
                            </div>
                          </div>
                          <span className="font-mono font-bold text-[#C8102E] tabular-nums">
                            {formatZmw(tp.revenueZmw)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white border border-[#E2E5E9] p-6 rounded-sm space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-base font-bold text-[#111317] flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-[#B45309]" />
                        Low Stock Alerts
                      </h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('inventory')}
                        className="text-xs font-semibold text-[#C8102E] hover:underline"
                      >
                        Restock / Transfer
                      </button>
                    </div>
                    {snapshot.lowStockAlerts.length === 0 ? (
                      <div className="py-6 text-xs text-[#15803D] flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4" />
                        No low-stock alerts across selected branches.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#E2E5E9]">
                        {snapshot.lowStockAlerts.slice(0, 5).map((al, idx) => (
                          <div
                            key={`${al.branchName}-${al.productName}-${idx}`}
                            className="py-2.5 flex items-center justify-between text-xs"
                          >
                            <div>
                              <div className="font-semibold text-[#111317]">{al.productName}</div>
                              <div className="text-[#5C6470]">{al.branchName}</div>
                            </div>
                            <span className="font-mono font-bold text-[#B45309] tabular-nums">
                              {al.quantity} left (min {al.reorderLevel})
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Recent Transactions Table */}
                <div className="bg-white border border-[#E2E5E9] p-6 rounded-sm">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-display text-base font-bold text-[#111317]">
                      Recent Transactions &amp; Electronic Payment Status
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('payments');
                      }}
                      className="text-xs font-semibold text-[#C8102E] hover:underline"
                    >
                      Open Payments Ledger
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-[#E2E5E9] bg-[#F8F9FA] text-xs text-[#5C6470] text-left">
                          <th className="py-2.5 px-3 font-semibold">Receipt</th>
                          <th className="py-2.5 px-3 font-semibold">Customer</th>
                          <th className="py-2.5 px-3 font-semibold">Location</th>
                          <th className="py-2.5 px-3 font-semibold">Payment Rail</th>
                          <th className="py-2.5 px-3 font-semibold">Provider Status</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E5E9]">
                        {recentOrders.map((o) => (
                          <tr key={o.id} className="hover:bg-[#F8F9FA]">
                            <td className="py-2.5 px-3 font-mono text-xs font-bold text-[#C8102E]">
                              {o.orderNumber}
                            </td>
                            <td className="py-2.5 px-3 text-xs font-medium text-[#111317]">
                              {o.customerName}
                            </td>
                            <td className="py-2.5 px-3 text-xs text-[#5C6470]">
                              {o.branchName}
                            </td>
                            <td className="py-2.5 px-3 text-xs text-[#111317]">
                              {o.paymentMethod}
                            </td>
                            <td className="py-2.5 px-3 text-xs">
                              <span
                                className={`font-semibold px-2 py-0.5 rounded-sm border ${
                                  o.providerStatus === 'CONFIRMED'
                                    ? 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0]'
                                    : o.providerStatus === 'FAILED'
                                      ? 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]'
                                      : 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]'
                                }`}
                              >
                                {o.providerStatus}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#111317]">
                              {formatZmw(o.totalAmount)}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {o.paymentId && o.providerStatus === 'PENDING_CONFIRMATION' ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleConfirmProviderPayment(o.paymentId!, 'confirm')
                                    }
                                    className="px-2 py-1 bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-semibold rounded-sm"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleConfirmProviderPayment(o.paymentId!, 'fail')
                                    }
                                    className="px-2 py-1 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[11px] font-semibold rounded-sm"
                                  >
                                    Fail
                                  </button>
                                </div>
                              ) : (
                                <span className="text-xs text-[#5C6470] capitalize">
                                  {o.orderStatus}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* MODULE 2: INVENTORY */}
        {activeTab === 'inventory' && (
          <AdminInventoryView
            currentUser={currentUser}
            branches={branches}
            categories={categories}
            products={products}
            inventoryRows={inventoryRows}
            movements={movements}
            inventorySummary={inventorySummary}
            inventoryAuditLogs={inventoryAuditLogs}
            securityStatus={securityStatus}
            selectedBranchId={selectedBranchId}
            secureFetch={secureFetch}
            onRefresh={loadModuleData}
            onSuccess={flashSuccess}
            onError={(msg) => setBannerError(msg)}
          />
        )}

        {/* MODULE 3: POS SALES (TERMINAL, TRANSACTIONS, CASH SESSIONS) */}
        {activeTab === 'pos' && (
          <div className="space-y-6">
            <div className="flex items-center gap-1 p-1 bg-white border border-[#E2E5E9] rounded-sm w-fit max-w-full overflow-x-auto">
              <button
                type="button"
                onClick={() => setPosSubTab('terminal')}
                className={`px-4 py-2 text-xs font-semibold rounded-sm whitespace-nowrap ${
                  posSubTab === 'terminal'
                    ? 'bg-[#C8102E] text-white'
                    : 'text-[#5C6470] hover:text-[#111317]'
                }`}
              >
                Checkout POS Terminal
              </button>
              <button
                type="button"
                onClick={() => setPosSubTab('transactions')}
                className={`px-4 py-2 text-xs font-semibold rounded-sm whitespace-nowrap ${
                  posSubTab === 'transactions'
                    ? 'bg-[#C8102E] text-white'
                    : 'text-[#5C6470] hover:text-[#111317]'
                }`}
              >
                Transactions &amp; Payment Confirmations
              </button>
              <button
                type="button"
                onClick={() => setPosSubTab('cash_sessions')}
                className={`px-4 py-2 text-xs font-semibold rounded-sm whitespace-nowrap ${
                  posSubTab === 'cash_sessions'
                    ? 'bg-[#C8102E] text-white'
                    : 'text-[#5C6470] hover:text-[#111317]'
                }`}
              >
                Cash Sessions (Till Control)
              </button>
            </div>

            {posSubTab === 'terminal' && (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                <div className="xl:col-span-7 space-y-6">
                  <div className="bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h2 className="font-display text-base font-bold text-[#111317]">
                          Supermarket Barcode &amp; QR Checkout Scanner
                        </h2>
                        <p className="text-xs text-[#5C6470]">
                          Scan primary EAN-13, alternate carton barcode, QR code, or SKU.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={cameraOpen ? stopCamera : startCameraScanner}
                        className="inline-flex items-center gap-2 px-3.5 py-2 border border-[#E2E5E9] bg-[#F8F9FA] hover:border-[#C8102E] text-xs font-semibold text-[#111317] rounded-sm whitespace-nowrap shrink-0"
                      >
                        <Camera className="w-4 h-4 text-[#C8102E]" />
                        {cameraOpen ? 'Close Camera' : 'Camera Scan'}
                      </button>
                    </div>

                    {cameraOpen && (
                      <div className="border border-[#E2E5E9] bg-black overflow-hidden rounded-sm">
                        <video
                          ref={videoRef}
                          autoPlay
                          playsInline
                          muted
                          className="w-full max-h-[240px] object-cover"
                        />
                      </div>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleScanLookup();
                      }}
                      className="flex gap-2"
                    >
                      <input
                        value={scanInput}
                        onChange={(e) => setScanInput(e.target.value)}
                        placeholder="Scan or enter barcode / SKU (e.g. 6009802001012 or MILL-25KG-STD)"
                        className="flex-1 border border-[#E2E5E9] bg-white px-3.5 py-2 text-sm font-mono text-[#111317] rounded-sm"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
                      >
                        Add by Code
                      </button>
                    </form>

                    {scanResultMsg && (
                      <div className="text-xs font-semibold text-[#C8102E] bg-[#FFF5F6] border border-[#F5C2C7] px-3 py-2 rounded-sm">
                        {scanResultMsg}
                      </div>
                    )}

                    <div className="pt-2">
                      <div className="text-xs font-semibold text-[#5C6470] mb-2">
                        Quick Supermarket SKU Pick ({branches.find((b) => b.id === posBranchId)?.branchName})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[340px] overflow-y-auto">
                        {allVariants.map((v) => {
                          const branchStock =
                            v.stockLevels.find((l) => l.branchId === posBranchId)?.quantity ?? 0;
                          return (
                            <button
                              key={v.variantId}
                              type="button"
                              onClick={() => addVariantToPosCart(v)}
                              className="p-3 border border-[#E2E5E9] hover:border-[#C8102E] text-left flex items-center justify-between gap-2 transition-colors bg-[#F8F9FA] rounded-sm"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-[#111317] truncate">
                                  {v.productName}
                                </div>
                                <div className="text-[11px] text-[#5C6470]">
                                  {v.sku} · {branchStock} in stock
                                </div>
                              </div>
                              <span className="font-mono text-xs font-bold tabular-nums text-[#C8102E] shrink-0">
                                {formatZmw(v.sellingPrice)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Offline Queue */}
                  <div className="bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <h2 className="font-display text-base font-bold text-[#111317]">
                          Offline POS Queue
                        </h2>
                        <p className="text-xs text-[#5C6470]">
                          Offline sales carry unique clientSyncId tokens to prevent duplicate stock deductions on sync.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleSyncOfflineQueue}
                        disabled={!offlineQueue.length || simulatedOffline}
                        className="px-4 py-2 bg-[#C8102E] hover:bg-[#A60D26] disabled:bg-[#E5E7EB] disabled:text-[#9CA3AF] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
                      >
                        Sync Queue ({offlineQueue.length})
                      </button>
                    </div>

                    {offlineQueue.length === 0 ? (
                      <p className="text-xs text-[#5C6470]">
                        No pending offline transactions. Toggle &quot;Offline Mode&quot; in the sidebar to queue offline counter sales.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#E2E5E9] border border-[#E2E5E9] rounded-sm">
                        {offlineQueue.map((q) => (
                          <div key={q.clientSyncId} className="p-3 flex items-center justify-between gap-3 text-xs">
                            <div>
                              <div className="font-mono font-bold text-[#C8102E]">
                                {q.clientSyncId}
                              </div>
                              <div className="text-[#5C6470]">
                                {q.branchName} · {q.customerFullName} · {q.paymentMethod}
                              </div>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <span className="font-mono font-bold tabular-nums text-[#111317]">
                                {formatZmw(q.totalAmount)}
                              </span>
                              <ConfirmDeleteButton
                                title={`Remove queued sale ${q.clientSyncId}`}
                                onConfirm={() => handleDeleteOfflineSale(q.clientSyncId)}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Active POS Checkout Ticket */}
                <div className="xl:col-span-5 bg-white border border-[#E2E5E9] p-6 h-fit rounded-sm">
                  <h2 className="font-display text-base font-bold text-[#111317] mb-4">
                    Active Checkout Ticket
                  </h2>
                  <form onSubmit={handlePosCheckout} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#111317] mb-1">
                        Checkout Terminal Branch
                      </label>
                      <select
                        value={posBranchId}
                        onChange={(e) => setPosBranchId(e.target.value)}
                        className="w-full border border-[#E2E5E9] px-3 py-2 text-sm bg-white text-[#111317] rounded-sm"
                      >
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.branchName} ({b.branchType || 'STORE'})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="border border-[#E2E5E9] divide-y divide-[#E2E5E9] max-h-[240px] overflow-y-auto rounded-sm">
                      {posCart.length === 0 ? (
                        <div className="p-5 text-xs text-[#5C6470] text-center">
                          Scan a barcode or select a supermarket product to start a ticket.
                        </div>
                      ) : (
                        posCart.map((item) => (
                          <div key={item.variantId} className="p-3 flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <div className="font-semibold text-[#111317] truncate">
                                {item.productName}
                              </div>
                              <div className="font-mono text-[#5C6470]">
                                {item.sku} · {formatZmw(item.unitPrice)} each
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <div className="inline-flex items-center border border-[#E2E5E9] rounded-sm bg-[#F8F9FA]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPosCart((prev) =>
                                      prev
                                        .map((i) =>
                                          i.variantId === item.variantId
                                            ? { ...i, quantity: i.quantity - 1 }
                                            : i
                                        )
                                        .filter((i) => i.quantity > 0)
                                    )
                                  }
                                  className="p-1 text-[#5C6470] hover:text-[#111317]"
                                  aria-label="Decrease quantity"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="px-2 font-mono font-bold text-[#111317] tabular-nums">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPosCart((prev) =>
                                      prev.map((i) =>
                                        i.variantId === item.variantId
                                          ? { ...i, quantity: i.quantity + 1 }
                                          : i
                                      )
                                    )
                                  }
                                  className="p-1 text-[#5C6470] hover:text-[#111317]"
                                  aria-label="Increase quantity"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                              <span className="font-mono tabular-nums font-bold text-[#111317] min-w-[60px] text-right">
                                {formatZmw(item.unitPrice * item.quantity)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setPosCart((prev) =>
                                    prev.filter((i) => i.variantId !== item.variantId)
                                  )
                                }
                                className="text-[#5C6470] hover:text-[#C8102E]"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#111317] mb-1">
                          Customer Name
                        </label>
                        <input
                          value={posCustomerName}
                          onChange={(e) => setPosCustomerName(e.target.value)}
                          className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#111317] mb-1">
                          Phone
                        </label>
                        <input
                          value={posCustomerPhone}
                          onChange={(e) => setPosCustomerPhone(e.target.value)}
                          className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#111317] mb-1">
                          Payment Rail
                        </label>
                        <select
                          value={posPaymentMethod}
                          onChange={(e) => {
                            setPosPaymentMethod(e.target.value);
                            setPosProviderConfirmed(false);
                          }}
                          className="w-full border border-[#E2E5E9] px-3 py-2 text-sm bg-white text-[#111317] rounded-sm"
                        >
                          <option value="Cash">Cash (ZMW)</option>
                          <option value="MTN MoMo">MTN MoMo</option>
                          <option value="Airtel Money">Airtel Money</option>
                          <option value="Zamtel Money">Zamtel Money</option>
                          <option value="Bank Transfer">Bank Transfer</option>
                          <option value="Card">Bank Card (POS)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#111317] mb-1">
                          Settlement
                        </label>
                        <select
                          value={posPaymentStatus}
                          onChange={(e) =>
                            setPosPaymentStatus(e.target.value as 'paid' | 'deposit')
                          }
                          className="w-full border border-[#E2E5E9] px-3 py-2 text-sm bg-white text-[#111317] rounded-sm"
                        >
                          <option value="paid">Full Payment</option>
                          <option value="deposit">50% Deposit</option>
                        </select>
                      </div>
                    </div>

                    {/* Manager/Admin Discount Control */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-semibold text-[#111317]">
                          Discount (ZMW)
                        </label>
                        {!isManagerOrAdmin && (
                          <span className="text-[11px] text-[#B45309] font-medium inline-flex items-center gap-1">
                            <Lock className="w-3 h-3" />
                            Manager / Admin only
                          </span>
                        )}
                      </div>
                      <input
                        type="number"
                        min="0"
                        step="0.50"
                        disabled={!isManagerOrAdmin}
                        value={isManagerOrAdmin ? posDiscountInput : '0'}
                        onChange={(e) => setPosDiscountInput(e.target.value)}
                        className="w-full border border-[#E2E5E9] bg-white disabled:bg-[#F3F4F6] disabled:text-[#9CA3AF] px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                      />
                    </div>

                    {/* Electronic Payment Provider Confirmation Guard */}
                    {isElectronicMethod && (
                      <label className="flex items-start gap-2.5 p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-sm text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={posProviderConfirmed}
                          onChange={(e) => setPosProviderConfirmed(e.target.checked)}
                          className="mt-0.5 accent-[#C8102E]"
                        />
                        <span className="text-[#92400E]">
                          <strong className="block text-[#111317]">
                            Electronic Payment Provider Confirmed
                          </strong>
                          Leave unchecked if waiting for {posPaymentMethod} confirmation callback —
                          order records as <span className="font-mono font-semibold">PENDING_CONFIRMATION</span> until verified.
                        </span>
                      </label>
                    )}

                    <div className="space-y-1.5 pt-2 border-t border-[#E2E5E9] text-xs">
                      <div className="flex items-center justify-between text-[#5C6470]">
                        <span>Subtotal</span>
                        <span className="font-mono tabular-nums">{formatZmw(posSubtotal)}</span>
                      </div>
                      {safeDiscount > 0 && (
                        <div className="flex items-center justify-between text-[#15803D]">
                          <span>Approved Discount</span>
                          <span className="font-mono tabular-nums">-{formatZmw(safeDiscount)}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between font-bold text-sm pt-1">
                        <span className="text-[#111317]">Total Due</span>
                        <span className="font-mono text-lg tabular-nums text-[#C8102E]">
                          {formatZmw(posTotal)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={!posCart.length}
                      className="w-full py-3 bg-[#C8102E] hover:bg-[#A60D26] disabled:bg-[#E5E7EB] disabled:text-[#9CA3AF] text-white text-sm font-semibold rounded-sm transition-colors"
                    >
                      {simulatedOffline ? 'Save Sale to Offline Queue' : 'Complete Sale & Issue Receipt'}
                    </button>

                    {activeReceipt && (
                      <button
                        type="button"
                        onClick={() => setActiveReceipt({ ...activeReceipt })}
                        className="w-full py-2 border border-[#E2E5E9] hover:border-[#C8102E] text-xs font-semibold text-[#C8102E] rounded-sm inline-flex items-center justify-center gap-1.5"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        Re-open Last Receipt ({activeReceipt.orderNumber})
                      </button>
                    )}
                  </form>
                </div>
              </div>
            )}

            {/* POS SUB-TAB 2: DAILY SALES, INVOICES & RECEIPTS */}
            {posSubTab === 'transactions' && (
              <div className="space-y-6">
                {/* Daily Sales & Invoices Summary Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white border border-[#E2E5E9] p-4 rounded-sm">
                    <div className="text-xs text-[#5C6470]">Total Sales Volume</div>
                    <div className="font-mono text-lg font-bold text-[#111317] tabular-nums mt-0.5">
                      {formatZmw(orders.reduce((s, o) => s + o.totalAmount, 0))}
                    </div>
                  </div>
                  <div className="bg-white border border-[#E2E5E9] p-4 rounded-sm">
                    <div className="text-xs text-[#5C6470]">Confirmed Receipts Collected</div>
                    <div className="font-mono text-lg font-bold text-[#15803D] tabular-nums mt-0.5">
                      {formatZmw(orders.reduce((s, o) => s + o.amountPaid, 0))}
                    </div>
                  </div>
                  <div className="bg-white border border-[#E2E5E9] p-4 rounded-sm">
                    <div className="text-xs text-[#5C6470]">Unpaid Customer Invoices</div>
                    <div className="font-mono text-lg font-bold text-[#B45309] tabular-nums mt-0.5">
                      {formatZmw(
                        orders.reduce(
                          (s, o) => s + Math.max(0, o.totalAmount - o.amountPaid),
                          0
                        )
                      )}
                    </div>
                  </div>
                  <div className="bg-white border border-[#E2E5E9] p-4 rounded-sm">
                    <div className="text-xs text-[#5C6470]">Issued Receipts &amp; Invoices</div>
                    <div className="font-mono text-lg font-bold text-[#C8102E] tabular-nums mt-0.5">
                      {orders.length}
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-[#E2E5E9] overflow-x-auto rounded-sm">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E5E9] text-xs text-[#5C6470] text-left bg-[#F8F9FA]">
                        <th className="py-3 px-4 font-semibold">Receipt / Inv</th>
                        <th className="py-3 px-4 font-semibold">Customer</th>
                        <th className="py-3 px-4 font-semibold">Branch</th>
                        <th className="py-3 px-4 font-semibold text-right">Total</th>
                        <th className="py-3 px-4 font-semibold text-right">Paid</th>
                        <th className="py-3 px-4 font-semibold">Payment &amp; Provider</th>
                        <th className="py-3 px-4 font-semibold">Status</th>
                        <th className="py-3 px-4 font-semibold">Delivery</th>
                        <th className="py-3 px-4 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E5E9]">
                      {orders.map((o) => {
                        const balance = o.totalAmount - o.amountPaid;
                        const primaryPayment = o.payments?.[0];
                        return (
                          <tr key={o.id} className="hover:bg-[#F8F9FA]">
                            <td className="py-3 px-4">
                              <div className="font-mono text-xs font-bold text-[#C8102E]">
                                {o.orderNumber}
                              </div>
                              <div className="text-[11px] text-[#5C6470] capitalize">
                                {o.channel.replace('_', ' ')}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-semibold text-[#111317]">{o.customerName}</div>
                              <div className="text-xs text-[#5C6470]">{o.customerPhone}</div>
                            </td>
                            <td className="py-3 px-4 text-xs text-[#5C6470]">{o.branchName}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                              {formatZmw(o.totalAmount)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                              <span className={balance > 0 ? 'text-[#B45309]' : 'text-[#15803D]'}>
                                {formatZmw(o.amountPaid)}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-xs">
                              {primaryPayment ? (
                                <div className="space-y-1">
                                  <div className="font-medium text-[#111317]">
                                    {primaryPayment.paymentMethod}
                                  </div>
                                  <span
                                    className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded-sm border ${
                                      primaryPayment.providerStatus === 'CONFIRMED'
                                        ? 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0]'
                                        : primaryPayment.providerStatus === 'FAILED'
                                          ? 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]'
                                          : 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]'
                                    }`}
                                  >
                                    {primaryPayment.providerStatus}
                                  </span>
                                </div>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <select
                                value={o.orderStatus}
                                onChange={(e) =>
                                  handleUpdateOrderStatus(
                                    o.id,
                                    e.target.value,
                                    o.deliveryStatus || 'pending'
                                  )
                                }
                                className="border border-[#E2E5E9] px-2 py-1 text-xs bg-white text-[#111317] rounded-sm"
                              >
                                <option value="pending">Pending</option>
                                <option value="processing">Processing</option>
                                <option value="dispatched">Dispatched</option>
                                <option value="delivered">Delivered</option>
                              </select>
                            </td>
                            <td className="py-3 px-4">
                              <select
                                value={o.deliveryStatus || 'pending'}
                                onChange={(e) =>
                                  handleUpdateOrderStatus(o.id, o.orderStatus, e.target.value)
                                }
                                className="border border-[#E2E5E9] px-2 py-1 text-xs bg-white text-[#111317] rounded-sm"
                              >
                                <option value="pending">Pending</option>
                                <option value="packed">Packed</option>
                                <option value="in_transit">In Transit</option>
                                <option value="delivered">Delivered</option>
                              </select>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center justify-end gap-2">
                                {primaryPayment &&
                                  primaryPayment.providerStatus === 'PENDING_CONFIRMATION' && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleConfirmProviderPayment(primaryPayment.id, 'confirm')
                                        }
                                        className="px-2 py-1 bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-semibold rounded-sm whitespace-nowrap"
                                      >
                                        Confirm Pay
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleConfirmProviderPayment(primaryPayment.id, 'fail')
                                        }
                                        className="px-2 py-1 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[11px] font-semibold rounded-sm"
                                      >
                                        Fail
                                      </button>
                                    </>
                                  )}
                                {balance > 0 && isManagerOrAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPaymentModalOrder(o);
                                      setExtraPayment({
                                        amount: String(balance),
                                        paymentMethod: 'MTN MoMo',
                                        referenceNumber: '',
                                      });
                                    }}
                                    className="text-xs font-semibold text-[#C8102E] hover:underline whitespace-nowrap"
                                  >
                                    Collect Balance
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    const branchMeta = branches.find((b) => b.id === o.branchId);
                                    setActiveInvoice({
                                      invoiceNumber: `INV-${o.orderNumber}`,
                                      orderNumber: o.orderNumber,
                                      branchName: o.branchName,
                                      branchCity: branchMeta?.city || 'Lusaka',
                                      branchAddress: branchMeta?.address || null,
                                      customerName: o.customerName,
                                      customerPhone: o.customerPhone,
                                      customerCity: o.customerCity,
                                      paymentMethod: primaryPayment?.paymentMethod || 'Cash',
                                      paymentStatus: primaryPayment?.paymentStatus || 'paid',
                                      discountAmount: o.discountAmount,
                                      totalAmount: o.totalAmount,
                                      amountPaid: o.amountPaid,
                                      createdAt: o.createdAt,
                                      items: o.items.map((it) => ({
                                        productName: it.productName,
                                        size: it.size,
                                        colour: it.colour,
                                        sku: it.sku,
                                        quantity: it.quantity,
                                        unitPrice: Number(it.unitPrice),
                                        subtotal: Number(it.subtotal),
                                      })),
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 border border-[#E2E5E9] hover:border-[#C8102E] text-[11px] font-semibold text-[#111317] rounded-sm whitespace-nowrap shrink-0"
                                >
                                  <FileText className="w-3 h-3 text-[#C8102E]" />
                                  Invoice
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const branchMeta = branches.find((b) => b.id === o.branchId);
                                    setActiveReceipt({
                                      orderNumber: o.orderNumber,
                                      branchName: o.branchName,
                                      branchCity: branchMeta?.city || 'Lusaka',
                                      branchAddress: branchMeta?.address || null,
                                      customerName: o.customerName,
                                      customerPhone: o.customerPhone,
                                      paymentMethod: primaryPayment?.paymentMethod || 'Cash',
                                      paymentStatus: primaryPayment?.paymentStatus || 'paid',
                                      providerStatus: primaryPayment?.providerStatus || 'CONFIRMED',
                                      discountAmount: o.discountAmount,
                                      totalAmount: o.totalAmount,
                                      amountPaid: o.amountPaid,
                                      createdAt: o.createdAt,
                                      items: o.items.map((it) => ({
                                        productName: `${it.productName} (${it.size})`,
                                        sku: it.sku,
                                        quantity: it.quantity,
                                        unitPrice: Number(it.unitPrice),
                                      })),
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 border border-[#E2E5E9] hover:border-[#C8102E] text-[11px] font-semibold text-[#111317] rounded-sm whitespace-nowrap shrink-0"
                                >
                                  <Receipt className="w-3 h-3 text-[#C8102E]" />
                                  Receipt
                                </button>
                                {currentUser.roleName === 'admin' && (
                                  <ConfirmDeleteButton
                                    title={`Delete order ${o.orderNumber}`}
                                    onConfirm={() => handleDeleteOrder(o.id, o.orderNumber)}
                                  />
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* POS SUB-TAB 3: CASH SESSIONS (TILL RECONCILIATION) */}
            {posSubTab === 'cash_sessions' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleOpenCashSession}
                  className="bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm"
                >
                  <div>
                    <h2 className="font-display text-base font-bold text-[#111317]">
                      Open Cashier Till Session
                    </h2>
                    <p className="text-xs text-[#5C6470]">
                      Cash POS sales automatically increment the open branch till&apos;s expected cash balance.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <select
                      value={openTillForm.branchId || posBranchId}
                      onChange={(e) =>
                        setOpenTillForm({ ...openTillForm, branchId: e.target.value })
                      }
                      className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.branchName}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={openTillForm.openingFloat}
                      onChange={(e) =>
                        setOpenTillForm({ ...openTillForm, openingFloat: e.target.value })
                      }
                      placeholder="Opening Float (ZMW)"
                      className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs font-mono text-[#111317] rounded-sm"
                    />
                    <input
                      value={openTillForm.notes}
                      onChange={(e) =>
                        setOpenTillForm({ ...openTillForm, notes: e.target.value })
                      }
                      placeholder="Shift note"
                      className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm"
                    >
                      Open Till Session
                    </button>
                  </div>
                </form>

                <div className="bg-white border border-[#E2E5E9] overflow-x-auto rounded-sm">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E5E9] bg-[#F8F9FA] text-xs text-[#5C6470] text-left">
                        <th className="py-3 px-4 font-semibold">Branch &amp; Cashier</th>
                        <th className="py-3 px-4 font-semibold text-right">Opening Float</th>
                        <th className="py-3 px-4 font-semibold text-right">Expected Cash</th>
                        <th className="py-3 px-4 font-semibold text-right">Counted Cash</th>
                        <th className="py-3 px-4 font-semibold text-right">Variance</th>
                        <th className="py-3 px-4 font-semibold">Status</th>
                        <th className="py-3 px-4 font-semibold text-right">Reconcile</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E5E9]">
                      {cashSessions.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 px-4 text-center text-xs text-[#5C6470]">
                            No cash till sessions opened yet.
                          </td>
                        </tr>
                      ) : (
                        cashSessions.map((cs) => (
                          <tr key={cs.id} className="hover:bg-[#F8F9FA]">
                            <td className="py-3 px-4">
                              <div className="font-semibold text-[#111317]">{cs.branchName}</div>
                              <div className="text-xs text-[#5C6470]">
                                {cs.cashierName} · {new Date(cs.openedAt).toLocaleString('en-ZM')}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                              {formatZmw(cs.openingFloat)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#111317]">
                              {formatZmw(cs.expectedCash)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                              {cs.countedCash !== null ? formatZmw(cs.countedCash) : '—'}
                            </td>
                            <td
                              className={`py-3 px-4 text-right font-mono tabular-nums text-xs font-bold ${
                                cs.variance === null
                                  ? 'text-[#5C6470]'
                                  : cs.variance === 0
                                    ? 'text-[#15803D]'
                                    : 'text-[#C8102E]'
                              }`}
                            >
                              {cs.variance !== null ? formatZmw(cs.variance) : '—'}
                            </td>
                            <td className="py-3 px-4 text-xs">
                              <span
                                className={`font-semibold px-2 py-0.5 rounded-sm border ${
                                  cs.status === 'OPEN'
                                    ? 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0]'
                                    : 'text-[#5C6470] bg-[#F8F9FA] border-[#E2E5E9]'
                                }`}
                              >
                                {cs.status}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right">
                              {cs.status === 'OPEN' ? (
                                <div className="inline-flex items-center gap-2 justify-end">
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    placeholder={String(cs.expectedCash)}
                                    value={closeCashInputs[cs.id] ?? ''}
                                    onChange={(e) =>
                                      setCloseCashInputs((prev) => ({
                                        ...prev,
                                        [cs.id]: e.target.value,
                                      }))
                                    }
                                    className="w-24 border border-[#E2E5E9] bg-white px-2 py-1 text-xs font-mono rounded-sm"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleCloseCashSession(cs)}
                                    className="px-2.5 py-1 bg-[#1C1F24] hover:bg-[#C8102E] text-white text-xs font-semibold rounded-sm whitespace-nowrap"
                                  >
                                    Close Till
                                  </button>
                                </div>
                              ) : (
                                <span className="text-xs text-[#5C6470]">Closed</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* MODULE 4: PURCHASING & GRN */}
        {activeTab === 'purchasing' && (
          <PurchasingView
            suppliers={supplierList}
            purchases={supplierPurchases}
            goodsReceipts={goodsReceipts}
            branches={branches}
            variants={allVariants}
            secureFetch={secureFetch}
            onRefresh={loadModuleData}
            onSuccess={flashSuccess}
            onError={(msg) => setBannerError(msg)}
          />
        )}

        {/* MODULE 5: SUPPLIERS */}
        {activeTab === 'suppliers' && (
          <SupplierHubView
            suppliers={supplierList}
            purchases={supplierPurchases}
            branches={branches}
            variants={allVariants}
            secureFetch={secureFetch}
            onRefresh={loadModuleData}
            onSuccess={flashSuccess}
            onError={(msg) => setBannerError(msg)}
          />
        )}

        {/* MODULE 6: BRANCHES */}
        {activeTab === 'branches' && (
          <BranchControlView
            branches={branchControlList}
            isAdmin={currentUser.roleName === 'admin'}
            secureFetch={secureFetch}
            onRefresh={loadModuleData}
            onSuccess={flashSuccess}
            onError={(msg) => setBannerError(msg)}
          />
        )}

        {/* MODULE 7: EMPLOYEES */}
        {activeTab === 'employees' && (
          <StaffManagementView
            currentUser={currentUser}
            branches={branches}
            staffUsers={staffUsers}
            attendance={staffAttendanceList}
            todayCat={attendanceTodayCat}
            auditLogs={auditLogs}
            secureFetch={secureFetch}
            onUserUpdate={handleUserUpdate}
            onRefresh={loadModuleData}
            onSuccess={flashSuccess}
            onError={(msg) => setBannerError(msg)}
          />
        )}

        {/* MODULE 8: FINANCIAL MANAGEMENT (CAPITAL, EQUITY, LOANS, PROFITS, EXPENSES) */}
        {activeTab === 'finance' && (
          <FinanceManagementView
            data={enterpriseFinance}
            branches={branches}
            loading={loading}
            secureFetch={secureFetch}
            onRefresh={loadModuleData}
            onSuccess={flashSuccess}
            onError={(msg) => setBannerError(msg)}
          />
        )}

        {/* MODULE 8B: CASH FLOW MANAGEMENT */}
        {activeTab === 'cash_flow' && (
          <CashFlowView
            data={enterpriseFinance}
            branches={branches}
            loading={loading}
            secureFetch={secureFetch}
            onRefresh={loadModuleData}
            onSuccess={flashSuccess}
            onError={(msg) => setBannerError(msg)}
          />
        )}

        {/* MODULE 9: REPORTS & FORMAL FINANCIAL STATEMENTS */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            <FinancialStatementsView data={enterpriseFinance} loading={loading} />

            <BusinessIntelligenceView
              analytics={biAnalytics}
              selectedBranchId={selectedBranchId}
              secureFetch={secureFetch}
            />

            <div className="bg-white border border-[#E2E5E9] p-6 space-y-5 rounded-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#E2E5E9] pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#111317]">
                    Enterprise Financial Statements &amp; Exports
                  </h2>
                  <p className="text-xs text-[#5C6470]">
                    Export branch comparison spreadsheets, archive statements, or print PDF summaries.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={exportCsvExcel}
                    disabled={!snapshot}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#E2E5E9] hover:border-[#C8102E] bg-white text-xs font-semibold text-[#111317] rounded-sm whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5 text-[#C8102E]" />
                    Export Excel (CSV)
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print PDF Statement
                  </button>
                  {currentUser.roleName === 'admin' && (
                    <button
                      type="button"
                      onClick={handleDownloadBackup}
                      disabled={backingUp}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1C1F24] hover:bg-[#313640] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
                    >
                      <Database className="w-3.5 h-3.5" />
                      {backingUp ? 'Exporting...' : 'Database Backup JSON'}
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handleGenerateReport} className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <select
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value)}
                  className="border border-[#E2E5E9] px-3 py-2 text-xs bg-white text-[#111317] rounded-sm"
                >
                  <option value="daily_sales">Daily Sales Summary</option>
                  <option value="monthly_profit">Monthly Profit Statement</option>
                  <option value="stock_valuation">Stock Valuation Report</option>
                </select>
                <input
                  value={reportTitle}
                  onChange={(e) => setReportTitle(e.target.value)}
                  placeholder="Optional custom statement title"
                  className="md:col-span-2 border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm"
                >
                  Archive Report Snapshot
                </button>
              </form>

              {savedReports.length > 0 && (
                <div className="divide-y divide-[#E2E5E9] border-t border-[#E2E5E9] pt-2">
                  {savedReports.map((r) => (
                    <div
                      key={r.id}
                      className="py-2.5 flex items-center justify-between text-xs gap-3"
                    >
                      <div>
                        <div className="font-semibold text-[#111317]">{r.title}</div>
                        <div className="text-[#5C6470]">
                          {r.branchName || 'All Branches'} · Generated by {r.generatedBy}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-[#5C6470]">
                          {new Date(r.createdAt).toLocaleDateString('en-ZM')}
                        </span>
                        <ConfirmDeleteButton
                          title={`Delete archived report "${r.title}"`}
                          onConfirm={() => handleDeleteReport(r.id)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* MODULE 10: CUSTOMERS */}
        {activeTab === 'customers' && (
          <CustomerIntelligenceView
            customers={customerIntel}
            loading={loading}
            isManagerOrAdmin={isManagerOrAdmin}
            secureFetch={secureFetch}
            onRefresh={loadModuleData}
            onSuccess={flashSuccess}
            onError={(msg) => setBannerError(msg)}
          />
        )}

        {/* MODULE 11: AI ASSISTANT */}
        {activeTab === 'ai_assistant' && (
          <AiCeoView
            snapshot={snapshot}
            targets={targets}
            recentOrders={recentOrders}
            secureFetch={secureFetch}
            isManagerOrAdmin={isManagerOrAdmin}
            onNavigateTab={handleAiNavigate}
          />
        )}

        {/* MODULE: PAYMENT NOTIFICATION CENTRE */}
        {activeTab === 'notifications' && (
          <NotificationsCentreView
            data={notificationsData}
            isManagerOrAdmin={isManagerOrAdmin}
            loading={loading}
            secureFetch={secureFetch}
            onRefresh={loadModuleData}
            onSuccess={flashSuccess}
            onError={(msg) => setBannerError(msg)}
          />
        )}

        {/* MODULE: ONLINE STORE & SHAREABLE LINK */}
        {activeTab === 'online_store' && (
          <OnlineStoreAdminView
            orders={orders}
            loading={loading}
            customerStoreOpen24h={secForm.customerStoreOpen24h}
            onOpenStorefront={() => {
              if (onOpenStorefront) onOpenStorefront();
            }}
            onUpdateOrderStatus={handleUpdateOrderStatus}
            onOpenInvoice={openInvoiceForOrder}
            onOpenReceipt={openReceiptForOrder}
          />
        )}

        {/* MODULE: PAYMENTS RECONCILIATION & MOBILE MONEY */}
        {activeTab === 'payments' && (
          <PaymentsHubView
            orders={orders}
            notificationsData={notificationsData}
            isManagerOrAdmin={isManagerOrAdmin}
            loading={loading}
            onConfirmProviderPayment={handleConfirmProviderPayment}
            onOpenCollectModal={(order) => {
              const balance = Math.max(0, order.totalAmount - order.amountPaid);
              setPaymentModalOrder(order);
              setExtraPayment({
                amount: String(balance),
                paymentMethod: 'MTN MoMo',
                referenceNumber: '',
              });
            }}
            onOpenReceipt={openReceiptForOrder}
          />
        )}

        {/* MODULE 12: SECURITY & ACCESS (ZAMBIA CAT SECURITY, SYNC LOGS & ADMIN BACKUP) */}
        {activeTab === 'settings' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-6 bg-white border border-[#E2E5E9] p-6 space-y-5 rounded-sm">
                <div className="border-b border-[#E2E5E9] pb-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#C8102E]">
                      INNOWEAR SECURITY &amp; ACCESS CONTROL
                    </div>
                    <h2 className="font-display text-lg font-bold text-[#111317] mt-0.5">
                      Zambia Time (CAT, UTC+2) Access Policy
                    </h2>
                  </div>
                  {securityStatus && (
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-sm font-bold text-[#C8102E]">
                        {securityStatus.zambiaShortTimeStr} CAT
                      </div>
                      <div className="text-[11px] text-[#5C6470]">
                        {securityStatus.isStaffLockedNow ? 'Staff Locked' : 'Hours Open'}
                      </div>
                    </div>
                  )}
                </div>

                <form onSubmit={handleSaveSecuritySettings} className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#111317] mb-1">
                        Opening Time (CAT)
                      </label>
                      <input
                        type="time"
                        required
                        value={secForm.openingTime}
                        onChange={(e) => setSecForm({ ...secForm, openingTime: e.target.value })}
                        disabled={currentUser.roleName !== 'admin'}
                        className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#111317] mb-1">
                        Closing Time (CAT)
                      </label>
                      <input
                        type="time"
                        required
                        value={secForm.closingTime}
                        onChange={(e) => setSecForm({ ...secForm, closingTime: e.target.value })}
                        disabled={currentUser.roleName !== 'admin'}
                        className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-3 p-3 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={secForm.isScheduledLockEnabled}
                      onChange={(e) =>
                        setSecForm({ ...secForm, isScheduledLockEnabled: e.target.checked })
                      }
                      disabled={currentUser.roleName !== 'admin'}
                      className="mt-1 accent-[#C8102E]"
                    />
                    <div className="text-xs">
                      <div className="font-bold text-[#111317]">
                        Automatic Daily Staff, Cashier &amp; Manager Lock
                      </div>
                      <div className="text-[#5C6470] mt-0.5">
                        Automatically expires active management sessions at closing time and blocks overnight logins on the server.
                      </div>
                    </div>
                  </label>

                  <label className="flex items-start gap-3 p-3 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={secForm.adminOvernightAccess}
                      onChange={(e) =>
                        setSecForm({ ...secForm, adminOvernightAccess: e.target.checked })
                      }
                      disabled={currentUser.roleName !== 'admin'}
                      className="mt-1 accent-[#C8102E]"
                    />
                    <div className="text-xs">
                      <div className="font-bold text-[#111317]">Allow Admin Access 24 Hours</div>
                      <div className="text-[#5C6470] mt-0.5">
                        Verified Admin accounts may access central inventory, warehouse transfers, and audit logs overnight.
                      </div>
                    </div>
                  </label>

                  <label className="flex items-start gap-3 p-3 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={secForm.customerStoreOpen24h}
                      onChange={(e) =>
                        setSecForm({ ...secForm, customerStoreOpen24h: e.target.checked })
                      }
                      disabled={currentUser.roleName !== 'admin'}
                      className="mt-1 accent-[#C8102E]"
                    />
                    <div className="text-xs">
                      <div className="font-bold text-[#111317]">
                        Customer Online Storefront Open 24 Hours
                      </div>
                      <div className="text-[#5C6470] mt-0.5">
                        Keeps online grocery orders open overnight even when staff terminals are locked.
                      </div>
                    </div>
                  </label>

                  {currentUser.roleName === 'admin' && (
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="submit"
                        disabled={savingSecurity}
                        className="flex-1 py-2.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-sm font-semibold rounded-sm"
                      >
                        {savingSecurity ? 'Confirming...' : 'Confirm Security Configuration'}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadBackup}
                        disabled={backingUp}
                        className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1C1F24] hover:bg-[#313640] text-white text-xs font-semibold rounded-sm"
                      >
                        <Database className="w-4 h-4" />
                        {backingUp ? 'Exporting...' : 'Export Backup'}
                      </button>
                    </div>
                  )}
                </form>
              </div>

              <div className="xl:col-span-6 space-y-6">
                <div className="bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
                  <h2 className="font-display text-base font-bold text-[#111317]">
                    Role Access Schedule Matrix
                  </h2>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E5E9] text-[#5C6470] text-left bg-[#F8F9FA]">
                        <th className="py-2.5 px-3 font-semibold">User Role</th>
                        <th className="py-2.5 px-3 font-semibold">
                          {secForm.openingTime}–{secForm.closingTime} CAT
                        </th>
                        <th className="py-2.5 px-3 font-semibold">
                          {secForm.closingTime}–{secForm.openingTime} CAT
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E5E9]">
                      <tr>
                        <td className="py-2.5 px-3 font-bold text-[#111317]">Admin</td>
                        <td className="py-2.5 px-3 text-[#15803D] font-semibold">Authorized</td>
                        <td className="py-2.5 px-3 text-[#C8102E] font-semibold">
                          {secForm.adminOvernightAccess ? '24-Hour Access' : 'Blocked'}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-semibold text-[#111317]">Manager</td>
                        <td className="py-2.5 px-3 text-[#15803D] font-semibold">Authorized</td>
                        <td className="py-2.5 px-3 text-[#B91C1C]">Locked</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-semibold text-[#111317]">Cashier</td>
                        <td className="py-2.5 px-3 text-[#15803D] font-semibold">POS &amp; Tills</td>
                        <td className="py-2.5 px-3 text-[#B91C1C]">Locked</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-semibold text-[#111317]">Staff</td>
                        <td className="py-2.5 px-3 text-[#15803D] font-semibold">Stock View</td>
                        <td className="py-2.5 px-3 text-[#B91C1C]">Locked</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-semibold text-[#111317]">Customers</td>
                        <td className="py-2.5 px-3 text-[#15803D]">Online Store</td>
                        <td className="py-2.5 px-3 text-[#15803D]">
                          {secForm.customerStoreOpen24h ? 'Open 24 Hours' : 'Closed'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Offline Sync Logs */}
                <div className="bg-white border border-[#E2E5E9] p-6 space-y-3 rounded-sm">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold text-[#111317]">
                      Offline Synchronization Logs
                    </h2>
                    <span className="text-xs text-[#5C6470]">{syncLogsList.length} records</span>
                  </div>
                  <div className="divide-y divide-[#E2E5E9] max-h-[200px] overflow-y-auto">
                    {syncLogsList.length === 0 ? (
                      <div className="py-4 text-xs text-[#5C6470]">
                        No offline synchronization batches recorded yet.
                      </div>
                    ) : (
                      syncLogsList.map((sl) => (
                        <div key={sl.id} className="py-2.5 text-xs flex items-center justify-between gap-3">
                          <div>
                            <div className="font-mono font-bold text-[#111317]">
                              {sl.clientSyncId}
                            </div>
                            <div className="text-[#5C6470]">
                              {sl.deviceLabel} · {sl.branchName || 'All'} · {sl.notes || ''}
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-sm border shrink-0 ${
                              sl.status === 'SYNCED'
                                ? 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0]'
                                : sl.status === 'DUPLICATE_PREVENTED'
                                  ? 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]'
                                  : 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]'
                            }`}
                          >
                            {sl.status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Security & Activity Audit Log */}
            <div className="bg-white border border-[#E2E5E9] p-6 space-y-3 rounded-sm">
              <h2 className="font-display text-base font-bold text-[#111317]">
                Security &amp; Enterprise Audit Logs
              </h2>
              <div className="divide-y divide-[#E2E5E9] max-h-[280px] overflow-y-auto">
                {auditLogs.map((log) => (
                  <div key={log.id} className="py-2.5 text-xs flex items-start justify-between gap-4">
                    <div>
                      <span className="font-mono font-bold text-[#C8102E]">{log.action}</span>
                      <span className="text-[#5C6470] ml-2">
                        {log.userEmail || 'System'} — {log.details}
                      </span>
                    </div>
                    <span className="font-mono text-[#5C6470] shrink-0">
                      {new Date(log.createdAt).toLocaleString('en-ZM')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      <NotificationPopupStack
        popups={popupAlerts}
        onDismiss={dismissPopup}
        onMarkRead={handleMarkPopupRead}
        onOpenCentre={(notifId, popupId) => {
          if (popupId) dismissPopup(popupId);
          if (notifId) {
            handleMarkPopupRead(notifId, popupId || '');
          }
          setActiveTab('notifications');
        }}
      />
      {paymentModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E5E9] max-w-md w-full p-6 space-y-4 rounded-sm shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E5E9] pb-3">
              <h3 className="font-display text-lg font-bold text-[#111317]">
                Collect Payment · {paymentModalOrder.orderNumber}
              </h3>
              <button type="button" onClick={() => setPaymentModalOrder(null)}>
                <X className="w-5 h-5 text-[#5C6470]" />
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#111317] mb-1">
                  Amount (ZMW)
                </label>
                <input
                  required
                  type="number"
                  step="0.01"
                  value={extraPayment.amount}
                  onChange={(e) =>
                    setExtraPayment({ ...extraPayment, amount: e.target.value })
                  }
                  className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111317] mb-1">
                  Method
                </label>
                <select
                  value={extraPayment.paymentMethod}
                  onChange={(e) =>
                    setExtraPayment({ ...extraPayment, paymentMethod: e.target.value })
                  }
                  className="w-full border border-[#E2E5E9] px-3 py-2 text-sm bg-white text-[#111317] rounded-sm"
                >
                  <option value="MTN MoMo">MTN MoMo</option>
                  <option value="Airtel Money">Airtel Money</option>
                  <option value="Zamtel Money">Zamtel Money</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                  <option value="Card">Card</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111317] mb-1">
                  Reference Number
                </label>
                <input
                  value={extraPayment.referenceNumber}
                  onChange={(e) =>
                    setExtraPayment({ ...extraPayment, referenceNumber: e.target.value })
                  }
                  className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-sm font-semibold rounded-sm"
              >
                Record Payment
              </button>
            </form>
          </div>
        </div>
      )}
      {activeReceipt && (
        <PosReceiptModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} />
      )}
      {activeInvoice && (
        <InvoiceModal invoice={activeInvoice} onClose={() => setActiveInvoice(null)} />
      )}
    </div>
  );
}
