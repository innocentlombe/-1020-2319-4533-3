import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Barcode,
  Camera,
  Check,
  Clock,
  Download,
  FileSpreadsheet,
  History,
  Lock,
  PackageCheck,
  Pencil,
  Plus,
  Printer,
  QrCode,
  ScanBarcode,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  AdminProductRow,
  Branch,
  Category,
  DbUser,
  InventoryAuditEntry,
  InventoryReportPayload,
  InventoryRow,
  InventorySummaryMetrics,
  StockMovementRow,
  ZambiaSecurityStatus,
} from '../../types';
import { formatZmw } from '../../types';
import { QrCodeBox } from '../QrCodeBox';
import { ConfirmDeleteButton } from '../ConfirmDeleteButton';

interface AdminInventoryViewProps {
  currentUser: DbUser;
  branches: Branch[];
  categories: Category[];
  products: AdminProductRow[];
  inventoryRows: InventoryRow[];
  movements: StockMovementRow[];
  inventorySummary: InventorySummaryMetrics | null;
  inventoryAuditLogs: InventoryAuditEntry[];
  securityStatus: ZambiaSecurityStatus | null;
  selectedBranchId: string;
  secureFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

type InventorySubTab = 'stock' | 'catalogue' | 'history' | 'permissions';

interface ScanMatchResult {
  productId: string;
  productName: string;
  barcode: string | null;
  qrCode: string | null;
  sellingPrice: number;
  purchasePrice: number | null;
  variantId: string;
  size: string;
  colour: string;
  sku: string;
  stock: Array<{
    variantId: string;
    branchId: string;
    branchName: string;
    quantity: number;
  }>;
}

const PRODUCT_UNITS = ['EACH', 'BAG', 'CASE', 'LOAF', 'BTL', 'KG', 'PACK', 'CARTON'];

function formatZmwTwoDecimals(amount: number): string {
  return `K${amount.toLocaleString('en-ZM', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function csvEscape(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function AdminInventoryView({
  currentUser,
  branches,
  categories,
  products,
  inventoryRows,
  movements,
  inventorySummary,
  inventoryAuditLogs,
  securityStatus,
  selectedBranchId,
  secureFetch,
  onRefresh,
  onSuccess,
  onError,
}: AdminInventoryViewProps) {
  const isManagerOrAdmin =
    currentUser.roleName === 'admin' || currentUser.roleName === 'manager';

  const [subTab, setSubTab] = useState<InventorySubTab>('stock');
  const [stockSearch, setStockSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [productSearch, setProductSearch] = useState('');

  // Quick Barcode / QR Scanner
  const [scanCode, setScanCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanMatches, setScanMatches] = useState<ScanMatchResult[] | null>(null);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Restock & Transfer Forms
  const [restockForm, setRestockForm] = useState({
    branchId: branches[0]?.id || '',
    variantId: '',
    quantity: '20',
    notes: '',
  });
  const [transferForm, setTransferForm] = useState({
    fromBranchId: branches[0]?.id || '',
    toBranchId: branches[1]?.id || branches[0]?.id || '',
    variantId: '',
    quantity: '10',
    notes: '',
  });

  // Modals
  const [qrModalProduct, setQrModalProduct] = useState<AdminProductRow | null>(null);
  const [newProdModal, setNewProdModal] = useState(false);
  const [newProdForm, setNewProdForm] = useState({
    productName: '',
    sku: '',
    brand: '',
    taxRate: '16',
    unit: 'EACH',
    categoryId: '',
    description: '',
    barcode: '',
    purchasePrice: '',
    sellingPrice: '',
    size: 'Standard',
    colour: 'Retail Pack',
    initialBranchId: branches[0]?.id || '',
    initialQuantity: '25',
  });

  const [editProduct, setEditProduct] = useState<AdminProductRow | null>(null);
  const [editProdForm, setEditProdForm] = useState({
    productName: '',
    sku: '',
    brand: '',
    taxRate: '16',
    unit: 'EACH',
    categoryId: '',
    description: '',
    barcode: '',
    purchasePrice: '',
    sellingPrice: '',
  });
  const [altBarcode, setAltBarcode] = useState('');
  const [altBarcodeLabel, setAltBarcodeLabel] = useState('Case / Carton Barcode');
  const [addingAltBarcode, setAddingAltBarcode] = useState(false);

  const [adjustRow, setAdjustRow] = useState<InventoryRow | null>(null);
  const [adjustForm, setAdjustForm] = useState({
    quantity: '0',
    reorderLevel: '10',
    reason: '',
  });

  const [reportModal, setReportModal] = useState<InventoryReportPayload | null>(null);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const allVariants = useMemo(
    () =>
      products.flatMap((p) =>
        p.variants.map((v) => ({
          variantId: v.id,
          productId: p.id,
          productName: p.productName,
          size: v.size,
          colour: v.colour,
          sku: v.sku,
        }))
      ),
    [products]
  );

  // Keep default branch selections synchronized if branches arrive asynchronously
  useEffect(() => {
    if (branches.length > 0) {
      const warehouse = branches.find((b) => b.branchType === 'WAREHOUSE') || branches[0];
      const store = branches.find((b) => b.branchType === 'STORE') || branches[1] || branches[0];
      setRestockForm((prev) => ({
        ...prev,
        branchId: prev.branchId || warehouse.id,
      }));
      setTransferForm((prev) => ({
        ...prev,
        fromBranchId: prev.fromBranchId || warehouse.id,
        toBranchId: prev.toBranchId || store.id,
      }));
      setNewProdForm((prev) => ({
        ...prev,
        initialBranchId: prev.initialBranchId || warehouse.id,
      }));
    }
  }, [branches]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Sync editProduct with refreshed products list so newly added barcodes appear immediately
  const activeEditProduct = useMemo(() => {
    if (!editProduct) return null;
    return products.find((p) => p.id === editProduct.id) || editProduct;
  }, [editProduct, products]);

  // Computed KPI fallbacks
  const kpiTotalProducts = inventorySummary?.totalProducts ?? products.length;
  const kpiLowStock =
    inventorySummary?.lowStockCount ??
    inventoryRows.filter((r) => r.quantity <= r.reorderLevel).length;
  const kpiStockReceived = inventorySummary?.stockReceivedUnits ?? 0;
  const kpiStockValueZmw = inventorySummary?.stockValueZmw ?? null;
  const kpiRetailValueZmw =
    inventorySummary?.retailValueZmw ??
    inventoryRows.reduce((s, r) => s + r.quantity * r.sellingPrice, 0);
  const kpiRemainingUnits =
    inventorySummary?.totalRemainingUnits ??
    inventoryRows.reduce((s, r) => s + r.quantity, 0);

  const filteredInventory = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return inventoryRows.filter((row) => {
      if (lowStockOnly && row.quantity > row.reorderLevel) return false;
      if (!q) return true;
      return (
        row.productName.toLowerCase().includes(q) ||
        row.sku.toLowerCase().includes(q) ||
        row.branchName.toLowerCase().includes(q) ||
        (row.barcode || '').toLowerCase().includes(q) ||
        row.size.toLowerCase().includes(q) ||
        row.colour.toLowerCase().includes(q)
      );
    });
  }, [inventoryRows, stockSearch, lowStockOnly]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.productName.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.qrCode || '').toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q) ||
        (p.barcodes || []).some((b) => b.barcode.toLowerCase().includes(q)) ||
        p.variants.some((v) => v.sku.toLowerCase().includes(q))
    );
  }, [products, productSearch]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const lookupCode = async (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return;
    setScanning(true);
    setScanMessage(null);
    try {
      const res = await secureFetch(`/api/products/scan/${encodeURIComponent(code)}`);
      const data = await res.json();
      if (!res.ok) {
        setScanMatches(null);
        setScanMessage(data.error || `No product matched "${code}".`);
        return;
      }
      setScanMatches(data.matches || []);
      setScanMessage(`Matched ${(data.matches || []).length} SKU variant(s) for "${code}".`);
      setScanCode('');
    } catch (err) {
      setScanMatches(null);
      setScanMessage(err instanceof Error ? err.message : 'Barcode/QR scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const startCameraScan = async () => {
    setScanMessage(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanMessage('Camera access unavailable. Enter barcode, QR, or SKU above.');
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
          videoRef.current.play().catch(() => {});
        }
      }, 100);

      if ('BarcodeDetector' in window) {
        const DetectorClass = (
          window as unknown as {
            BarcodeDetector: new (opts?: { formats: string[] }) => {
              detect: (el: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
            };
          }
        ).BarcodeDetector;
        const detector = new DetectorClass({
          formats: ['ean_13', 'code_128', 'qr_code', 'upc_a'],
        });
        const tick = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const found = await detector.detect(videoRef.current);
            if (found.length > 0 && found[0].rawValue) {
              stopCamera();
              await lookupCode(found[0].rawValue);
              return;
            }
          } catch {
            // keep scanning
          }
          if (streamRef.current) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      } else {
        setScanMessage(
          'Camera active. Browser lacks native BarcodeDetector — enter code manually above.'
        );
      }
    } catch {
      setScanMessage('Camera permission denied. Use manual barcode/QR entry above.');
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await secureFetch('/api/products', {
        method: 'POST',
        body: JSON.stringify({
          productName: newProdForm.productName,
          sku: newProdForm.sku || undefined,
          brand: newProdForm.brand || undefined,
          taxRate: Number(newProdForm.taxRate || 0),
          unit: newProdForm.unit || 'EACH',
          categoryId: newProdForm.categoryId || null,
          description: newProdForm.description,
          barcode: newProdForm.barcode || undefined,
          purchasePrice: Number(newProdForm.purchasePrice),
          sellingPrice: Number(newProdForm.sellingPrice),
          variants: [{ size: newProdForm.size, colour: newProdForm.colour }],
          initialBranchId: newProdForm.initialBranchId,
          initialQuantity: Number(newProdForm.initialQuantity),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not register product.');
      setNewProdModal(false);
      setNewProdForm({
        productName: '',
        sku: '',
        brand: '',
        taxRate: '16',
        unit: 'EACH',
        categoryId: '',
        description: '',
        barcode: '',
        purchasePrice: '',
        sellingPrice: '',
        size: 'Standard',
        colour: 'Retail Pack',
        initialBranchId: branches[0]?.id || '',
        initialQuantity: '25',
      });
      onSuccess(`Registered "${d.product.productName}" (Barcode ${d.product.barcode}).`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Product registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (product: AdminProductRow) => {
    setEditProduct(product);
    setEditProdForm({
      productName: product.productName,
      sku: product.sku || '',
      brand: product.brand || '',
      taxRate: String(product.taxRate ?? 16),
      unit: product.unit || 'EACH',
      categoryId: product.categoryId || '',
      description: product.description || '',
      barcode: product.barcode || '',
      purchasePrice:
        product.purchasePrice !== null ? String(product.purchasePrice) : '',
      sellingPrice: String(product.sellingPrice),
    });
    setAltBarcode('');
    setAltBarcodeLabel('Case / Carton Barcode');
  };

  const handleUpdateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEditProduct) return;
    setSubmitting(true);
    try {
      const res = await secureFetch(`/api/products/${activeEditProduct.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          productName: editProdForm.productName,
          sku: editProdForm.sku || undefined,
          brand: editProdForm.brand,
          taxRate: Number(editProdForm.taxRate || 0),
          unit: editProdForm.unit || 'EACH',
          categoryId: editProdForm.categoryId || null,
          description: editProdForm.description,
          barcode: editProdForm.barcode,
          purchasePrice: Number(editProdForm.purchasePrice),
          sellingPrice: Number(editProdForm.sellingPrice),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not update product.');
      setEditProduct(null);
      onSuccess(`Updated "${d.product.productName}" pricing and catalogue metadata.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Product update failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddAltBarcode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEditProduct || !altBarcode.trim()) return;
    setAddingAltBarcode(true);
    try {
      const res = await secureFetch(`/api/products/${activeEditProduct.id}/barcodes`, {
        method: 'POST',
        body: JSON.stringify({
          barcode: altBarcode.trim(),
          label: altBarcodeLabel.trim() || 'Alternate Pack Barcode',
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not attach alternate barcode.');
      setAltBarcode('');
      onSuccess(`Attached alternate barcode ${d.barcode.barcode} to ${activeEditProduct.productName}.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Alternate barcode addition failed.');
    } finally {
      setAddingAltBarcode(false);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    try {
      const res = await secureFetch(`/api/products/${productId}`, { method: 'DELETE' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Could not delete product.');
      onSuccess(d.message || 'Product removed from catalogue.');
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Product deletion failed.');
    }
  };

  const handleRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await secureFetch('/api/inventory/restock', {
        method: 'POST',
        body: JSON.stringify({
          branchId: restockForm.branchId,
          variantId: restockForm.variantId || allVariants[0]?.variantId,
          quantity: Number(restockForm.quantity),
          notes: restockForm.notes,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Restock failed.');
      setRestockForm((prev) => ({ ...prev, notes: '' }));
      onSuccess('Warehouse/branch stock replenished and logged.');
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Restock failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await secureFetch('/api/inventory/transfer', {
        method: 'POST',
        body: JSON.stringify({
          fromBranchId: transferForm.fromBranchId,
          toBranchId: transferForm.toBranchId,
          variantId: transferForm.variantId || allVariants[0]?.variantId,
          quantity: Number(transferForm.quantity),
          notes: transferForm.notes,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Transfer failed.');
      setTransferForm((prev) => ({ ...prev, notes: '' }));
      onSuccess(`Stock transfer ${d.referenceNumber} completed across branches.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Stock transfer failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const openAdjustModal = (row: InventoryRow) => {
    setAdjustRow(row);
    setAdjustForm({
      quantity: String(row.quantity),
      reorderLevel: String(row.reorderLevel),
      reason: '',
    });
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustRow) return;
    if (!adjustForm.reason.trim()) {
      onError('A movement reason is required before applying a stock adjustment.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await secureFetch(`/api/inventory/${adjustRow.id}/adjust`, {
        method: 'PATCH',
        body: JSON.stringify({
          quantity: Number(adjustForm.quantity),
          reorderLevel: Number(adjustForm.reorderLevel),
          reason: adjustForm.reason.trim(),
          notes: adjustForm.reason.trim(),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Stock adjustment failed.');
      setAdjustRow(null);
      onSuccess(
        `Adjusted ${adjustRow.productName} (${adjustRow.branchName}) to ${adjustForm.quantity} units.`
      );
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Stock adjustment failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerateReport = async () => {
    setGeneratingReport(true);
    try {
      const res = await secureFetch('/api/inventory/report', {
        method: 'POST',
        body: JSON.stringify({
          branchId: selectedBranchId,
          archive: isManagerOrAdmin,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Unable to generate inventory report.');
      setReportModal(d.report);
      if (isManagerOrAdmin) {
        onSuccess('Inventory valuation report generated and archived.');
        onRefresh();
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Report generation failed.');
    } finally {
      setGeneratingReport(false);
    }
  };

  const handleDownloadReportCsv = () => {
    if (!reportModal) return;
    const headers = reportModal.canViewPurchasePrice
      ? [
          'Branch',
          'Product',
          'SKU',
          'Pack / Variant',
          'Attribute',
          'Barcode',
          'Remaining Qty',
          'Reorder Level',
          'Status',
          'Purchase Price (ZMW)',
          'Selling Price (ZMW)',
          'Stock Cost Value (ZMW)',
          'Retail Value (ZMW)',
        ]
      : [
          'Branch',
          'Product',
          'SKU',
          'Pack / Variant',
          'Attribute',
          'Barcode',
          'Remaining Qty',
          'Reorder Level',
          'Status',
          'Selling Price (ZMW)',
          'Retail Value (ZMW)',
        ];

    const lines = [
      headers.map(csvEscape).join(','),
      ...reportModal.rows.map((r) => {
        const cols = reportModal.canViewPurchasePrice
          ? [
              r.branchName,
              r.productName,
              r.sku,
              r.size,
              r.colour,
              r.barcode,
              r.quantity,
              r.reorderLevel,
              r.status,
              r.purchasePrice,
              r.sellingPrice,
              r.costValuationZmw,
              r.retailValuationZmw,
            ]
          : [
              r.branchName,
              r.productName,
              r.sku,
              r.size,
              r.colour,
              r.barcode,
              r.quantity,
              r.reorderLevel,
              r.status,
              r.sellingPrice,
              r.retailValuationZmw,
            ];
        return cols.map(csvEscape).join(',');
      }),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rems-inventory-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header + Top Actions */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 border-b border-[#E2E5E9] pb-5">
        <div>
          <div className="text-[11px] font-bold tracking-wider uppercase text-[#C8102E]">
            REMS • WAREHOUSE &amp; BRANCH INVENTORY CONTROL
          </div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#111317] mt-1">
            Supermarket Inventory &amp; Product Catalogue
          </h2>
          <p className="text-xs text-[#5C6470] mt-1">
            {isManagerOrAdmin
              ? `Full ${currentUser.roleName} authority · Multi-barcode mapping, cost valuation, mandatory-reason adjustments, and warehouse transfers.`
              : 'Counter & floor access · Remaining stock and barcode lookup enabled; purchase prices & manual stock adjustments restricted.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleGenerateReport}
            disabled={generatingReport}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-[#F8F9FA] border border-[#E2E5E9] text-[#111317] text-xs font-semibold rounded-sm whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#C8102E] shrink-0" />
            {generatingReport
              ? 'Generating Report...'
              : isManagerOrAdmin
                ? 'Generate Valuation Report'
                : 'Stock Quantity Report'}
          </button>

          {isManagerOrAdmin && (
            <button
              type="button"
              onClick={() => setNewProdModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              Add New Product
            </button>
          )}
        </div>
      </div>

      {/* 4-Card KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Total Products</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-[#111317] mt-2">
            {kpiTotalProducts.toLocaleString()}
          </div>
          <div className="text-xs text-[#5C6470] mt-2 font-mono tabular-nums">
            {kpiRemainingUnits.toLocaleString()} total units across stores &amp; warehouse
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Low Stock Alerts</div>
          <div
            className={`font-mono text-2xl font-bold tabular-nums mt-2 ${
              kpiLowStock > 0 ? 'text-[#B45309]' : 'text-[#15803D]'
            }`}
          >
            {kpiLowStock.toLocaleString()}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">
            {kpiLowStock > 0 ? 'SKUs at or below reorder threshold' : 'All store stock healthy'}
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Stock Received</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-[#111317] mt-2">
            {kpiStockReceived.toLocaleString()}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">
            Cumulative units restocked &amp; GRN received
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Stock Value (Cost)</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-[#C8102E] mt-2">
            {kpiStockValueZmw !== null ? formatZmwTwoDecimals(kpiStockValueZmw) : 'Restricted'}
          </div>
          <div className="text-xs text-[#5C6470] mt-2 font-mono tabular-nums">
            {kpiStockValueZmw !== null
              ? `Retail value ${formatZmwTwoDecimals(kpiRetailValueZmw)}`
              : `Retail value ${formatZmwTwoDecimals(kpiRetailValueZmw)} · Cost hidden`}
          </div>
        </div>
      </div>

      {/* Barcode & QR Quick Scanner Bar */}
      <div className="bg-white border border-[#E2E5E9] p-4 space-y-3 rounded-sm">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-[#C8102E] whitespace-nowrap shrink-0">
            <ScanBarcode className="w-4 h-4" />
            <span>Barcode &amp; QR Stock Lookup</span>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              lookupCode(scanCode);
            }}
            className="flex-1 flex flex-col sm:flex-row gap-2"
          >
            <input
              value={scanCode}
              onChange={(e) => setScanCode(e.target.value)}
              placeholder="Scan EAN-13 barcode, alternate case barcode, QR (REMS-QR-...), or SKU..."
              className="flex-1 bg-white border border-[#E2E5E9] px-3.5 py-2 text-xs font-mono text-[#111317] focus:border-[#C8102E] outline-none rounded-sm"
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={scanning || !scanCode.trim()}
                className="px-4 py-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm whitespace-nowrap disabled:opacity-50"
              >
                {scanning ? 'Checking...' : 'Lookup Stock'}
              </button>
              {!cameraOpen ? (
                <button
                  type="button"
                  onClick={startCameraScan}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F8F9FA] hover:bg-[#ECEFF3] border border-[#E2E5E9] text-xs font-semibold text-[#111317] rounded-sm whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5 text-[#C8102E]" />
                  Camera Scan
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1C1F24] text-xs font-semibold text-white rounded-sm whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  Stop Camera
                </button>
              )}
            </div>
          </form>
        </div>

        {cameraOpen && (
          <div className="border border-[#E2E5E9] bg-[#F8F9FA] p-3 flex flex-col items-center gap-2 rounded-sm">
            <video
              ref={videoRef}
              muted
              playsInline
              className="max-h-52 w-full max-w-md object-cover border border-[#E2E5E9] rounded-sm"
            />
            <span className="text-[11px] text-[#5C6470]">
              Point camera at any supermarket product barcode or QR shelf label
            </span>
          </div>
        )}

        {scanMessage && (
          <div className="text-xs text-[#C8102E] font-semibold">{scanMessage}</div>
        )}

        {scanMatches && scanMatches.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            {scanMatches.map((m) => {
              const matchedProd = products.find((p) => p.id === m.productId);
              return (
                <div
                  key={m.variantId}
                  className="bg-[#F8F9FA] border border-[#E2E5E9] p-3.5 flex flex-col justify-between gap-2 rounded-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-[#111317]">
                        {m.productName}
                      </div>
                      <div className="text-[11px] font-mono text-[#5C6470] mt-0.5">
                        SKU {m.sku} · {m.size} · {m.colour} · Barcode {m.barcode || '—'}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-sm font-bold text-[#C8102E]">
                        {formatZmw(m.sellingPrice)}
                      </div>
                      {isManagerOrAdmin && m.purchasePrice !== null && (
                        <div className="text-[11px] text-[#5C6470]">
                          Cost {formatZmw(m.purchasePrice)}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs border-t border-[#E2E5E9] pt-2">
                    {m.stock.map((s) => (
                      <div key={s.branchId} className="font-mono tabular-nums text-[#5C6470]">
                        <span>{s.branchName}:</span>{' '}
                        <span className="font-bold text-[#111317]">{s.quantity}</span>
                      </div>
                    ))}
                  </div>
                  {matchedProd && (
                    <div className="flex items-center justify-end gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setQrModalProduct(matchedProd)}
                        className="text-xs font-semibold text-[#C8102E] hover:underline whitespace-nowrap"
                      >
                        View QR Label
                      </button>
                      {isManagerOrAdmin && (
                        <button
                          type="button"
                          onClick={() => openEditModal(matchedProd)}
                          className="text-xs font-semibold text-[#111317] hover:text-[#C8102E] whitespace-nowrap"
                        >
                          Edit Product
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-white border border-[#E2E5E9] rounded-sm overflow-x-auto w-fit max-w-full">
        <button
          type="button"
          onClick={() => setSubTab('stock')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-sm whitespace-nowrap shrink-0 ${
            subTab === 'stock'
              ? 'bg-[#C8102E] text-white'
              : 'text-[#5C6470] hover:text-[#111317]'
          }`}
        >
          <PackageCheck className="w-3.5 h-3.5" />
          Stock Matrix &amp; Transfers
        </button>
        <button
          type="button"
          onClick={() => setSubTab('catalogue')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-sm whitespace-nowrap shrink-0 ${
            subTab === 'catalogue'
              ? 'bg-[#C8102E] text-white'
              : 'text-[#5C6470] hover:text-[#111317]'
          }`}
        >
          <QrCode className="w-3.5 h-3.5" />
          Product Catalogue &amp; Barcodes
        </button>
        <button
          type="button"
          onClick={() => setSubTab('history')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-sm whitespace-nowrap shrink-0 ${
            subTab === 'history'
              ? 'bg-[#C8102E] text-white'
              : 'text-[#5C6470] hover:text-[#111317]'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          Stock Movement Ledger
        </button>
        <button
          type="button"
          onClick={() => setSubTab('permissions')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-sm whitespace-nowrap shrink-0 ${
            subTab === 'permissions'
              ? 'bg-[#C8102E] text-white'
              : 'text-[#5C6470] hover:text-[#111317]'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Permissions &amp; Hours
        </button>
      </div>

      {/* TAB 1: STOCK MATRIX & TRANSFERS */}
      {subTab === 'stock' && (
        <div className="space-y-6">
          {isManagerOrAdmin ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form
                onSubmit={handleRestock}
                className="bg-white border border-[#E2E5E9] p-6 space-y-3 rounded-sm"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-[#111317]">
                    Receive / Restock Inventory
                  </h3>
                  <span className="text-[11px] text-[#5C6470]">Direct branch or warehouse intake</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={restockForm.branchId}
                    onChange={(e) =>
                      setRestockForm({ ...restockForm, branchId: e.target.value })
                    }
                    className="border border-[#E2E5E9] px-3 py-2 text-xs bg-white text-[#111317] rounded-sm"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.branchName} ({b.branchType || 'STORE'})
                      </option>
                    ))}
                  </select>
                  <select
                    value={restockForm.variantId || allVariants[0]?.variantId || ''}
                    onChange={(e) =>
                      setRestockForm({ ...restockForm, variantId: e.target.value })
                    }
                    className="border border-[#E2E5E9] px-3 py-2 text-xs bg-white text-[#111317] rounded-sm"
                  >
                    {allVariants.map((v) => (
                      <option key={v.variantId} value={v.variantId}>
                        {v.productName} ({v.sku})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-3">
                  <input
                    type="number"
                    min={1}
                    required
                    value={restockForm.quantity}
                    onChange={(e) =>
                      setRestockForm({ ...restockForm, quantity: e.target.value })
                    }
                    placeholder="Qty"
                    className="w-24 border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                  />
                  <input
                    value={restockForm.notes}
                    onChange={(e) =>
                      setRestockForm({ ...restockForm, notes: e.target.value })
                    }
                    placeholder="Supplier batch / waybill note"
                    className="flex-1 border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                  />
                  <button
                    type="submit"
                    disabled={submitting || allVariants.length === 0}
                    className="px-4 py-2 bg-[#1C1F24] hover:bg-[#C8102E] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
                  >
                    Receive Stock
                  </button>
                </div>
              </form>

              <form
                onSubmit={handleTransfer}
                className="bg-white border border-[#E2E5E9] p-6 space-y-3 rounded-sm"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-[#111317] flex items-center gap-2">
                    <ArrowLeftRight className="w-4 h-4 text-[#C8102E]" />
                    Warehouse &amp; Branch Stock Transfer
                  </h3>
                  <span className="text-[11px] text-[#5C6470]">Atomic transfer</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={transferForm.fromBranchId}
                    onChange={(e) =>
                      setTransferForm({ ...transferForm, fromBranchId: e.target.value })
                    }
                    className="border border-[#E2E5E9] px-3 py-2 text-xs bg-white text-[#111317] rounded-sm"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        From: {b.branchName}
                      </option>
                    ))}
                  </select>
                  <select
                    value={transferForm.toBranchId}
                    onChange={(e) =>
                      setTransferForm({ ...transferForm, toBranchId: e.target.value })
                    }
                    className="border border-[#E2E5E9] px-3 py-2 text-xs bg-white text-[#111317] rounded-sm"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        To: {b.branchName}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-3">
                  <select
                    value={transferForm.variantId || allVariants[0]?.variantId || ''}
                    onChange={(e) =>
                      setTransferForm({ ...transferForm, variantId: e.target.value })
                    }
                    className="flex-1 border border-[#E2E5E9] px-3 py-2 text-xs bg-white text-[#111317] rounded-sm"
                  >
                    {allVariants.map((v) => (
                      <option key={v.variantId} value={v.variantId}>
                        {v.productName} ({v.sku})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    required
                    value={transferForm.quantity}
                    onChange={(e) =>
                      setTransferForm({ ...transferForm, quantity: e.target.value })
                    }
                    className="w-20 border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                  />
                  <button
                    type="submit"
                    disabled={submitting || branches.length < 2 || allVariants.length === 0}
                    className="px-4 py-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    Transfer Stock
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <div className="bg-white border border-[#E2E5E9] p-4 flex items-center justify-between gap-4 text-xs text-[#5C6470] rounded-sm">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-[#C8102E] shrink-0" />
                <span>
                  Staff and Cashier roles allow viewing remaining branch stock and generating quantity-only
                  reports. Restocking, stock adjustments, and warehouse transfers require Admin or Manager credentials.
                </span>
              </div>
            </div>
          )}

          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative w-full sm:max-w-sm">
              <Search className="w-3.5 h-3.5 text-[#5C6470] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder="Filter stock by product, SKU, branch, or barcode..."
                className="w-full bg-white border border-[#E2E5E9] pl-9 pr-3.5 py-2 text-xs text-[#111317] rounded-sm"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLowStockOnly((v) => !v)}
                className={`px-3.5 py-2 text-xs font-semibold border rounded-sm whitespace-nowrap shrink-0 ${
                  lowStockOnly
                    ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                    : 'bg-white border-[#E2E5E9] text-[#5C6470] hover:text-[#111317]'
                }`}
              >
                {lowStockOnly ? 'Showing Low Stock Only' : 'Filter: Low Stock Only'}
              </button>
              <span className="text-xs text-[#5C6470] font-mono tabular-nums">
                {filteredInventory.length} SKUs
              </span>
            </div>
          </div>

          {/* Remaining Stock Table */}
          <div className="bg-white border border-[#E2E5E9] overflow-x-auto rounded-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E5E9] text-xs text-[#5C6470] text-left bg-[#F8F9FA]">
                  <th className="py-3 px-4 font-semibold">Location</th>
                  <th className="py-3 px-4 font-semibold">Product</th>
                  <th className="py-3 px-4 font-semibold">SKU</th>
                  <th className="py-3 px-4 font-semibold">Pack / Spec</th>
                  {isManagerOrAdmin && (
                    <th className="py-3 px-4 font-semibold text-right">Purchase Cost</th>
                  )}
                  <th className="py-3 px-4 font-semibold text-right">Retail Price</th>
                  <th className="py-3 px-4 font-semibold text-right">Remaining</th>
                  <th className="py-3 px-4 font-semibold text-right">Reorder At</th>
                  <th className="py-3 px-4 font-semibold text-right">Status</th>
                  {isManagerOrAdmin && (
                    <th className="py-3 px-4 font-semibold text-right">Control</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E5E9]">
                {filteredInventory.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isManagerOrAdmin ? 10 : 8}
                      className="py-8 px-4 text-center text-xs text-[#5C6470]"
                    >
                      No branch stock rows match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredInventory.map((row) => {
                    const low = row.quantity <= row.reorderLevel;
                    return (
                      <tr key={row.id} className="hover:bg-[#F8F9FA]">
                        <td className="py-2.5 px-4 font-semibold text-[#111317]">
                          {row.branchName}
                        </td>
                        <td className="py-2.5 px-4 text-[#111317]">{row.productName}</td>
                        <td className="py-2.5 px-4 font-mono text-xs text-[#5C6470]">
                          {row.sku}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-[#5C6470]">
                          {row.size} · {row.colour}
                        </td>
                        {isManagerOrAdmin && (
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#5C6470]">
                            {row.purchasePrice !== null ? formatZmw(row.purchasePrice) : '—'}
                          </td>
                        )}
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs font-semibold text-[#111317]">
                          {formatZmw(row.sellingPrice)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#111317]">
                          {row.quantity}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#5C6470]">
                          {row.reorderLevel}
                        </td>
                        <td className="py-2.5 px-4 text-right text-xs font-semibold">
                          {low ? (
                            <span className="text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] px-2 py-0.5 rounded-sm">
                              Low Stock
                            </span>
                          ) : (
                            <span className="text-[#15803D] bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 rounded-sm">
                              Healthy
                            </span>
                          )}
                        </td>
                        {isManagerOrAdmin && (
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => openAdjustModal(row)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#C8102E] hover:underline whitespace-nowrap"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              Adjust Stock
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: PRODUCT CATALOGUE & BARCODES */}
      {subTab === 'catalogue' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative w-full sm:max-w-sm">
              <Search className="w-3.5 h-3.5 text-[#5C6470] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search catalogue by product name, brand, SKU, or barcode..."
                className="w-full bg-white border border-[#E2E5E9] pl-9 pr-3.5 py-2 text-xs text-[#111317] rounded-sm"
              />
            </div>
            {isManagerOrAdmin && (
              <button
                type="button"
                onClick={() => setNewProdModal(true)}
                className="inline-flex items-center gap-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold px-4 py-2.5 rounded-sm whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Register Product
              </button>
            )}
          </div>

          <div className="bg-white border border-[#E2E5E9] overflow-x-auto rounded-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E5E9] text-xs text-[#5C6470] text-left bg-[#F8F9FA]">
                  <th className="py-3 px-4 font-semibold">Product &amp; Brand</th>
                  <th className="py-3 px-4 font-semibold">Category</th>
                  <th className="py-3 px-4 font-semibold">SKU / Unit / VAT</th>
                  <th className="py-3 px-4 font-semibold">Barcodes &amp; QR</th>
                  {isManagerOrAdmin && (
                    <th className="py-3 px-4 font-semibold text-right">Purchase Cost</th>
                  )}
                  <th className="py-3 px-4 font-semibold text-right">Selling Price</th>
                  {isManagerOrAdmin && (
                    <th className="py-3 px-4 font-semibold text-right">Margin</th>
                  )}
                  <th className="py-3 px-4 font-semibold text-right">Remaining</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E5E9]">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isManagerOrAdmin ? 9 : 7}
                      className="py-8 px-4 text-center text-xs text-[#5C6470]"
                    >
                      No products match &quot;{productSearch}&quot;.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => {
                    const totalStock = p.variants.reduce((s, v) => s + v.totalStock, 0);
                    const margin =
                      isManagerOrAdmin && p.purchasePrice !== null && p.sellingPrice > 0
                        ? Math.round(((p.sellingPrice - p.purchasePrice) / p.sellingPrice) * 100)
                        : null;
                    return (
                      <tr key={p.id} className="hover:bg-[#F8F9FA]">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#111317]">{p.productName}</div>
                          <div className="text-xs text-[#5C6470]">
                            {p.brand ? `${p.brand} · ` : ''}
                            {p.variants.length} SKU(s)
                            {p.description ? ` · ${p.description.slice(0, 38)}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#5C6470]">{p.categoryName}</td>
                        <td className="py-3 px-4 text-xs font-mono text-[#111317]">
                          <div>{p.sku || p.variants[0]?.sku || '—'}</div>
                          <div className="text-[11px] text-[#5C6470]">
                            {p.unit || 'EACH'} · VAT {p.taxRate ?? 16}%
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#111317]">
                          <div>{p.barcode || '—'}</div>
                          {p.barcodes && p.barcodes.length > 0 && (
                            <div className="text-[11px] text-[#C8102E] font-semibold">
                              +{p.barcodes.length} alt barcode(s)
                            </div>
                          )}
                          {p.qrCode && (
                            <div className="text-[11px] text-[#5C6470]">{p.qrCode}</div>
                          )}
                        </td>
                        {isManagerOrAdmin && (
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#5C6470]">
                            {p.purchasePrice !== null ? formatZmw(p.purchasePrice) : '—'}
                          </td>
                        )}
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#111317]">
                          {formatZmw(p.sellingPrice)}
                        </td>
                        {isManagerOrAdmin && (
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#15803D]">
                            {margin !== null ? `${margin}%` : '—'}
                          </td>
                        )}
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                          {totalStock}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-3">
                            <button
                              type="button"
                              onClick={() => setQrModalProduct(p)}
                              className="text-xs font-semibold text-[#C8102E] hover:underline whitespace-nowrap"
                            >
                              QR Label
                            </button>
                            {isManagerOrAdmin && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(p)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#111317] hover:text-[#C8102E] whitespace-nowrap"
                                >
                                  <Pencil className="w-3 h-3" />
                                  Edit
                                </button>
                                <ConfirmDeleteButton
                                  title={`Delete ${p.productName}`}
                                  onConfirm={() => handleDeleteProduct(p.id)}
                                />
                              </>
                            )}
                          </div>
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

      {/* TAB 3: STOCK MOVEMENT LEDGER & AUDIT LOGS */}
      {subTab === 'history' && (
        <div
          className={`grid grid-cols-1 ${
            isManagerOrAdmin ? 'lg:grid-cols-2' : ''
          } gap-6`}
        >
          <div className="bg-white border border-[#E2E5E9] p-6 rounded-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base font-bold text-[#111317]">
                Stock Movement Ledger
              </h3>
              <span className="text-[11px] text-[#5C6470] font-mono tabular-nums">
                Last {movements.length} movements
              </span>
            </div>
            <div className="divide-y divide-[#E2E5E9]">
              {movements.length === 0 ? (
                <div className="py-6 text-xs text-[#5C6470]">
                  No stock movements recorded for the selected scope.
                </div>
              ) : (
                movements.map((m) => (
                  <div
                    key={m.id}
                    className="py-3 flex items-start justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[#111317]">
                        {m.productName}{' '}
                        <span className="font-mono text-[#5C6470]">({m.sku})</span>
                      </div>
                      <div className="text-[#5C6470] mt-0.5">
                        {m.branchName} · <span className="uppercase font-semibold">{m.movementType}</span>
                        {m.referenceNumber ? ` · ${m.referenceNumber}` : ''}
                      </div>
                      {(m.reason || m.notes) && (
                        <div className="text-[11px] text-[#111317] mt-0.5">
                          Reason: {m.reason || m.notes}
                        </div>
                      )}
                      {m.actorEmail && (
                        <div className="text-[11px] text-[#5C6470]">
                          Actor: {m.actorEmail}
                        </div>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`font-mono tabular-nums font-bold ${
                          m.quantity >= 0 ? 'text-[#15803D]' : 'text-[#C8102E]'
                        }`}
                      >
                        {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                      </div>
                      <div className="text-[10px] text-[#5C6470] font-mono">
                        {new Date(m.createdAt).toLocaleDateString('en-ZM')}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {isManagerOrAdmin && (
            <div className="bg-white border border-[#E2E5E9] p-6 rounded-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display text-base font-bold text-[#111317]">
                  Inventory Activity Audit Trail
                </h3>
                <span className="text-[11px] font-bold text-[#C8102E]">Immutable Log</span>
              </div>
              <div className="divide-y divide-[#E2E5E9]">
                {inventoryAuditLogs.length === 0 ? (
                  <div className="py-6 text-xs text-[#5C6470]">
                    No inventory audit entries logged yet.
                  </div>
                ) : (
                  inventoryAuditLogs.map((log) => (
                    <div key={log.id} className="py-3 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#C8102E]">
                          {log.action}
                        </span>
                        <span className="text-[10px] text-[#5C6470] font-mono">
                          {new Date(log.createdAt).toLocaleString('en-ZM')}
                        </span>
                      </div>
                      <div className="text-[#111317]">{log.details || '—'}</div>
                      <div className="text-[11px] text-[#5C6470]">
                        Actor: {log.userEmail || 'System'}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: ACCESS PERMISSIONS & OPERATING HOURS */}
      {subTab === 'permissions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
            <div>
              <h3 className="font-display text-base font-bold text-[#111317]">
                Inventory &amp; Pricing Permissions Matrix
              </h3>
              <p className="text-xs text-[#5C6470] mt-1">
                Enforced on central PostgreSQL REST endpoints and verified against session role claims.
              </p>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E2E5E9] text-[#5C6470] text-left bg-[#F8F9FA]">
                  <th className="py-2.5 px-3 font-semibold">Feature</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Admin</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Manager</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Cashier / Staff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E5E9]">
                {[
                  { feature: 'View store stock', admin: 'Yes', mgr: 'Yes', staff: 'Limited' },
                  { feature: 'Add & edit products', admin: 'Yes', mgr: 'Yes', staff: 'No' },
                  { feature: 'Adjust stock (with reason)', admin: 'Yes', mgr: 'Yes', staff: 'No' },
                  { feature: 'Delete products', admin: 'Yes', mgr: 'Yes', staff: 'No' },
                  { feature: 'View purchase cost', admin: 'Yes', mgr: 'Yes', staff: 'No' },
                  { feature: 'Apply POS discounts', admin: 'Yes', mgr: 'Yes', staff: 'No' },
                  { feature: 'Inventory valuation reports', admin: 'Yes', mgr: 'Yes', staff: 'Qty Only' },
                ].map((row) => (
                  <tr key={row.feature}>
                    <td className="py-2.5 px-3 font-semibold text-[#111317]">{row.feature}</td>
                    <td className="py-2.5 px-3 text-center text-[#15803D] font-semibold">
                      <span className="inline-flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        {row.admin}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center text-[#15803D] font-semibold">
                      {row.mgr}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-center font-semibold ${
                        row.staff === 'No' ? 'text-[#C8102E]' : 'text-[#B45309]'
                      }`}
                    >
                      {row.staff}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#111317] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#C8102E]" />
                  Supermarket Operating Hours (Zambia CAT)
                </h3>
                <p className="text-xs text-[#5C6470] mt-1">
                  Automated session locking and overnight inventory security policy.
                </p>
              </div>
              {securityStatus && (
                <span className="font-mono text-xs font-bold text-[#C8102E] tabular-nums">
                  {securityStatus.zambiaShortTimeStr} CAT
                </span>
              )}
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-[#F8F9FA] border border-[#E2E5E9] p-3.5 flex items-center justify-between rounded-sm">
                <div>
                  <div className="font-bold text-[#111317]">
                    {securityStatus?.openingTime || '08:00'} –{' '}
                    {securityStatus?.closingTime || '21:00'} CAT
                  </div>
                  <div className="text-[#5C6470] mt-0.5">
                    Normal retail access for Admin, Manager, Cashier &amp; Staff accounts
                  </div>
                </div>
                <span className="text-[#15803D] font-bold">Normal</span>
              </div>

              <div className="bg-[#F8F9FA] border border-[#E2E5E9] p-3.5 flex items-center justify-between rounded-sm">
                <div>
                  <div className="font-bold text-[#111317]">
                    {securityStatus?.closingTime || '21:00'} –{' '}
                    {securityStatus?.openingTime || '08:00'} CAT
                  </div>
                  <div className="text-[#5C6470] mt-0.5">
                    Store terminal access locked for Staff, Cashiers &amp; Managers overnight
                  </div>
                </div>
                <span className="text-[#B45309] font-bold">Locked</span>
              </div>

              <div className="bg-[#FFF5F6] border border-[#F5C2C7] p-3.5 space-y-1 rounded-sm">
                <div className="font-bold text-[#C8102E]">
                  Admin Overnight Access &amp; Security Controls
                </div>
                <div className="text-[#5C6470]">
                  Verified Admin accounts retain 24-hour inventory and warehouse oversight after
                  hours, protected by server-side RBAC, credential checks, and audit logging.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: REGISTER NEW PRODUCT */}
      {newProdModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E5E9] max-w-xl w-full p-6 space-y-4 rounded-sm shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E5E9] pb-3">
              <h3 className="font-display text-lg font-bold text-[#111317]">
                Add New Supermarket Product
              </h3>
              <button type="button" onClick={() => setNewProdModal(false)}>
                <X className="w-5 h-5 text-[#5C6470]" />
              </button>
            </div>
            <form onSubmit={handleCreateProduct} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Product Name
                  </label>
                  <input
                    required
                    value={newProdForm.productName}
                    onChange={(e) =>
                      setNewProdForm({ ...newProdForm, productName: e.target.value })
                    }
                    placeholder="e.g. Breakfast Mealie Meal 25kg"
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Brand
                  </label>
                  <input
                    value={newProdForm.brand}
                    onChange={(e) =>
                      setNewProdForm({ ...newProdForm, brand: e.target.value })
                    }
                    placeholder="e.g. National Milling"
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    SKU (auto if blank)
                  </label>
                  <input
                    value={newProdForm.sku}
                    onChange={(e) =>
                      setNewProdForm({ ...newProdForm, sku: e.target.value })
                    }
                    placeholder="MILL-25KG"
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Unit
                  </label>
                  <select
                    value={newProdForm.unit}
                    onChange={(e) =>
                      setNewProdForm({ ...newProdForm, unit: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] px-3 py-2 text-sm bg-white text-[#111317] rounded-sm"
                  >
                    {PRODUCT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    VAT Rate (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={newProdForm.taxRate}
                    onChange={(e) =>
                      setNewProdForm({ ...newProdForm, taxRate: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Category
                  </label>
                  <select
                    value={newProdForm.categoryId}
                    onChange={(e) =>
                      setNewProdForm({ ...newProdForm, categoryId: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] px-3 py-2 text-sm bg-white text-[#111317] rounded-sm"
                  >
                    <option value="">Select department</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.categoryName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Primary Barcode (auto if blank)
                  </label>
                  <input
                    value={newProdForm.barcode}
                    onChange={(e) =>
                      setNewProdForm({ ...newProdForm, barcode: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111317] mb-1">
                  Description
                </label>
                <input
                  value={newProdForm.description}
                  onChange={(e) =>
                    setNewProdForm({ ...newProdForm, description: e.target.value })
                  }
                  placeholder="Pack weight, supplier grade, or shelf notes"
                  className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Purchase Price (ZMW)
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={newProdForm.purchasePrice}
                    onChange={(e) =>
                      setNewProdForm({ ...newProdForm, purchasePrice: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Selling Price (ZMW)
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={newProdForm.sellingPrice}
                    onChange={(e) =>
                      setNewProdForm({ ...newProdForm, sellingPrice: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Pack / Size
                  </label>
                  <input
                    required
                    value={newProdForm.size}
                    onChange={(e) =>
                      setNewProdForm({ ...newProdForm, size: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Shelf Spec / Variant
                  </label>
                  <input
                    required
                    value={newProdForm.colour}
                    onChange={(e) =>
                      setNewProdForm({ ...newProdForm, colour: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Initial Location
                  </label>
                  <select
                    value={newProdForm.initialBranchId}
                    onChange={(e) =>
                      setNewProdForm({ ...newProdForm, initialBranchId: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] px-3 py-2 text-sm bg-white text-[#111317] rounded-sm"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.branchName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Opening Stock
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={newProdForm.initialQuantity}
                    onChange={(e) =>
                      setNewProdForm({ ...newProdForm, initialQuantity: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-sm font-semibold rounded-sm disabled:opacity-50"
              >
                {submitting ? 'Saving Product...' : 'Save Supermarket Product'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: EDIT PRODUCT INFORMATION & MULTI-BARCODE */}
      {activeEditProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E5E9] max-w-xl w-full p-6 space-y-5 rounded-sm shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E5E9] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#111317]">
                  Edit Product &amp; Barcodes
                </h3>
                <p className="text-xs text-[#5C6470]">
                  Updates pricing, VAT, SKU, unit, and alternate supplier pack barcodes.
                </p>
              </div>
              <button type="button" onClick={() => setEditProduct(null)}>
                <X className="w-5 h-5 text-[#5C6470]" />
              </button>
            </div>

            <form onSubmit={handleUpdateProduct} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Product Name
                  </label>
                  <input
                    required
                    value={editProdForm.productName}
                    onChange={(e) =>
                      setEditProdForm({ ...editProdForm, productName: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Brand
                  </label>
                  <input
                    value={editProdForm.brand}
                    onChange={(e) =>
                      setEditProdForm({ ...editProdForm, brand: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Product SKU
                  </label>
                  <input
                    value={editProdForm.sku}
                    onChange={(e) =>
                      setEditProdForm({ ...editProdForm, sku: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Unit
                  </label>
                  <select
                    value={editProdForm.unit}
                    onChange={(e) =>
                      setEditProdForm({ ...editProdForm, unit: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] px-3 py-2 text-sm bg-white text-[#111317] rounded-sm"
                  >
                    {PRODUCT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    VAT Rate (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={editProdForm.taxRate}
                    onChange={(e) =>
                      setEditProdForm({ ...editProdForm, taxRate: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Category
                  </label>
                  <select
                    value={editProdForm.categoryId}
                    onChange={(e) =>
                      setEditProdForm({ ...editProdForm, categoryId: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] px-3 py-2 text-sm bg-white text-[#111317] rounded-sm"
                  >
                    <option value="">Uncategorized</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.categoryName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Primary Barcode
                  </label>
                  <input
                    value={editProdForm.barcode}
                    onChange={(e) =>
                      setEditProdForm({ ...editProdForm, barcode: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111317] mb-1">
                  Description
                </label>
                <input
                  value={editProdForm.description}
                  onChange={(e) =>
                    setEditProdForm({ ...editProdForm, description: e.target.value })
                  }
                  className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Purchase Price (ZMW)
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={editProdForm.purchasePrice}
                    onChange={(e) =>
                      setEditProdForm({ ...editProdForm, purchasePrice: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Selling Price (ZMW)
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={editProdForm.sellingPrice}
                    onChange={(e) =>
                      setEditProdForm({ ...editProdForm, sellingPrice: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditProduct(null)}
                  className="px-4 py-2 border border-[#E2E5E9] text-xs font-semibold text-[#5C6470] rounded-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>

            {/* Multi-Barcode Mapping Section */}
            <div className="border-t border-[#E2E5E9] pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-[#111317] flex items-center gap-1.5">
                  <Barcode className="w-4 h-4 text-[#C8102E]" />
                  Alternate Pack &amp; Supplier Barcodes
                </div>
                <span className="text-[11px] text-[#5C6470] font-mono">
                  {(activeEditProduct.barcodes || []).length} linked
                </span>
              </div>

              {activeEditProduct.barcodes && activeEditProduct.barcodes.length > 0 ? (
                <div className="divide-y divide-[#E2E5E9] border border-[#E2E5E9] rounded-sm">
                  {activeEditProduct.barcodes.map((b) => (
                    <div
                      key={b.id}
                      className="px-3 py-2 flex items-center justify-between text-xs bg-[#F8F9FA]"
                    >
                      <span className="font-mono font-semibold text-[#111317]">
                        {b.barcode}
                      </span>
                      <span className="text-[#5C6470]">{b.label}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-[#5C6470]">
                  No alternate barcodes attached yet. Link carton, supplier, or multi-pack EAN codes below.
                </div>
              )}

              <form onSubmit={handleAddAltBarcode} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  value={altBarcode}
                  onChange={(e) => setAltBarcode(e.target.value)}
                  placeholder="New barcode (e.g. 6009802999001)"
                  className="sm:col-span-5 border border-[#E2E5E9] bg-white px-3 py-1.5 text-xs font-mono text-[#111317] rounded-sm"
                />
                <input
                  value={altBarcodeLabel}
                  onChange={(e) => setAltBarcodeLabel(e.target.value)}
                  placeholder="Pack label"
                  className="sm:col-span-4 border border-[#E2E5E9] bg-white px-3 py-1.5 text-xs text-[#111317] rounded-sm"
                />
                <button
                  type="submit"
                  disabled={addingAltBarcode || !altBarcode.trim()}
                  className="sm:col-span-3 px-3 py-1.5 bg-[#1C1F24] hover:bg-[#C8102E] text-white text-xs font-semibold rounded-sm disabled:opacity-50"
                >
                  {addingAltBarcode ? 'Adding...' : 'Link Barcode'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: ADJUST STOCK QUANTITY (MANDATORY REASON) */}
      {adjustRow && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E5E9] max-w-md w-full p-6 space-y-4 rounded-sm shadow-xl">
            <div className="flex items-start justify-between border-b border-[#E2E5E9] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#111317]">
                  Adjust Stock Quantity
                </h3>
                <p className="text-xs text-[#5C6470] mt-0.5">
                  {adjustRow.productName} · {adjustRow.branchName} ({adjustRow.sku})
                </p>
              </div>
              <button type="button" onClick={() => setAdjustRow(null)}>
                <X className="w-5 h-5 text-[#5C6470]" />
              </button>
            </div>
            <form onSubmit={handleAdjustStock} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    New Stock Quantity
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={adjustForm.quantity}
                    onChange={(e) =>
                      setAdjustForm({ ...adjustForm, quantity: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111317] mb-1">
                    Low Stock Reorder Level
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={adjustForm.reorderLevel}
                    onChange={(e) =>
                      setAdjustForm({ ...adjustForm, reorderLevel: e.target.value })
                    }
                    className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111317] mb-1">
                  Mandatory Movement Reason
                </label>
                <input
                  required
                  value={adjustForm.reason}
                  onChange={(e) =>
                    setAdjustForm({ ...adjustForm, reason: e.target.value })
                  }
                  placeholder="Physical stocktake count, damaged expiry write-off, shrinkage audit..."
                  className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustRow(null)}
                  className="px-4 py-2 border border-[#E2E5E9] text-xs font-semibold text-[#5C6470] rounded-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !adjustForm.reason.trim()}
                  className="px-5 py-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm disabled:opacity-50"
                >
                  {submitting ? 'Applying...' : 'Confirm Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: QR & BARCODE LABEL */}
      {qrModalProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E5E9] max-w-md w-full p-6 space-y-5 rounded-sm shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-[#111317]">
                  {qrModalProduct.productName}
                </h3>
                <p className="text-xs text-[#5C6470]">
                  {formatZmw(qrModalProduct.sellingPrice)} · Barcode {qrModalProduct.barcode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrModalProduct(null)}
                className="text-[#5C6470] hover:text-[#111317]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex justify-center py-2">
              <QrCodeBox
                value={qrModalProduct.barcode || qrModalProduct.qrCode || qrModalProduct.id}
                label={`${qrModalProduct.qrCode || ''} · ${qrModalProduct.barcode || ''}`}
                size={160}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Shelf Label
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: INVENTORY REPORT PREVIEW & EXPORT */}
      {reportModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E5E9] max-w-4xl w-full max-h-[90vh] flex flex-col rounded-sm shadow-xl">
            <div className="p-6 border-b border-[#E2E5E9] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold text-[#C8102E]">
                  {reportModal.branchScope} · Generated by {reportModal.generatedBy} (
                  {reportModal.roleName})
                </div>
                <h3 className="font-display text-lg font-bold text-[#111317]">
                  {reportModal.title}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadReportCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F8F9FA] border border-[#E2E5E9] text-[#111317] text-xs font-semibold rounded-sm whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#C8102E]" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#C8102E] text-white text-xs font-semibold rounded-sm whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Report
                </button>
                <button
                  type="button"
                  onClick={() => setReportModal(null)}
                  className="p-1.5 text-[#5C6470] hover:text-[#111317]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-[#F8F9FA] border border-[#E2E5E9] p-3 rounded-sm">
                  <div className="text-[11px] text-[#5C6470]">Total Products</div>
                  <div className="font-mono text-lg font-bold text-[#111317] tabular-nums">
                    {reportModal.metrics.totalProducts}
                  </div>
                </div>
                <div className="bg-[#F8F9FA] border border-[#E2E5E9] p-3 rounded-sm">
                  <div className="text-[11px] text-[#5C6470]">Remaining Units</div>
                  <div className="font-mono text-lg font-bold text-[#111317] tabular-nums">
                    {reportModal.metrics.totalUnits}
                  </div>
                </div>
                <div className="bg-[#F8F9FA] border border-[#E2E5E9] p-3 rounded-sm">
                  <div className="text-[11px] text-[#5C6470]">Low Stock Items</div>
                  <div className="font-mono text-lg font-bold text-[#B45309] tabular-nums">
                    {reportModal.metrics.lowStockCount}
                  </div>
                </div>
                <div className="bg-[#F8F9FA] border border-[#E2E5E9] p-3 rounded-sm">
                  <div className="text-[11px] text-[#5C6470]">
                    {reportModal.canViewPurchasePrice ? 'Stock Cost Value' : 'Retail Value'}
                  </div>
                  <div className="font-mono text-lg font-bold text-[#C8102E] tabular-nums">
                    {reportModal.canViewPurchasePrice &&
                    reportModal.metrics.stockCostValueZmw !== null
                      ? formatZmwTwoDecimals(reportModal.metrics.stockCostValueZmw)
                      : formatZmwTwoDecimals(reportModal.metrics.retailValueZmw)}
                  </div>
                </div>
              </div>

              <div className="border border-[#E2E5E9] overflow-x-auto rounded-sm">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E5E9] bg-[#F8F9FA] text-[#5C6470] text-left">
                      <th className="py-2.5 px-3 font-semibold">Location</th>
                      <th className="py-2.5 px-3 font-semibold">Product</th>
                      <th className="py-2.5 px-3 font-semibold">SKU</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Qty</th>
                      {reportModal.canViewPurchasePrice && (
                        <th className="py-2.5 px-3 font-semibold text-right">Cost</th>
                      )}
                      <th className="py-2.5 px-3 font-semibold text-right">Retail</th>
                      {reportModal.canViewPurchasePrice && (
                        <th className="py-2.5 px-3 font-semibold text-right">Cost Valuation</th>
                      )}
                      <th className="py-2.5 px-3 font-semibold text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E5E9]">
                    {reportModal.rows.map((r, idx) => (
                      <tr key={`${r.branchName}-${r.sku}-${idx}`}>
                        <td className="py-2 px-3 text-[#111317]">{r.branchName}</td>
                        <td className="py-2 px-3 text-[#111317]">
                          {r.productName} ({r.size} · {r.colour})
                        </td>
                        <td className="py-2 px-3 font-mono text-[#5C6470]">{r.sku}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">
                          {r.quantity}
                        </td>
                        {reportModal.canViewPurchasePrice && (
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-[#5C6470]">
                            {r.purchasePrice !== null ? formatZmw(r.purchasePrice) : '—'}
                          </td>
                        )}
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatZmw(r.sellingPrice)}
                        </td>
                        {reportModal.canViewPurchasePrice && (
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#C8102E]">
                            {r.costValuationZmw !== null
                              ? formatZmw(r.costValuationZmw)
                              : '—'}
                          </td>
                        )}
                        <td
                          className={`py-2 px-3 text-right font-semibold ${
                            r.status === 'Low Stock' ? 'text-[#B45309]' : 'text-[#15803D]'
                          }`}
                        >
                          {r.status}
                        </td>
                      </tr>
                    ))}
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
