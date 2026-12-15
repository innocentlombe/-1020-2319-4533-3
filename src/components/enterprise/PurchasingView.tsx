import { useState } from 'react';
import { ClipboardCheck, PackagePlus, Plus, Trash2, Warehouse } from 'lucide-react';
import type {
  Branch,
  GoodsReceiptRecord,
  SupplierPurchaseRecord,
  SupplierRecord,
} from '../../types';
import { formatZmw } from '../../types';
import { ConfirmDeleteButton } from '../ConfirmDeleteButton';

interface PurchasingViewProps {
  suppliers: SupplierRecord[];
  purchases: SupplierPurchaseRecord[];
  goodsReceipts: GoodsReceiptRecord[];
  branches: Branch[];
  variants: Array<{
    variantId: string;
    productName: string;
    size: string;
    colour: string;
    sku: string;
    purchasePrice?: number | null;
  }>;
  secureFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function PurchasingView({
  suppliers,
  purchases,
  goodsReceipts,
  branches,
  variants,
  secureFetch,
  onRefresh,
  onSuccess,
  onError,
}: PurchasingViewProps) {
  const warehouseBranch =
    branches.find((b) => b.branchType === 'WAREHOUSE') || branches[0];

  const [supplierId, setSupplierId] = useState(suppliers[0]?.id || '');
  const [branchId, setBranchId] = useState(warehouseBranch?.id || branches[0]?.id || '');
  const [status, setStatus] = useState<'ordered' | 'received'>('ordered');
  const [lineItems, setLineItems] = useState<
    Array<{ variantId: string; quantity: string; unitCost: string }>
  >([
    {
      variantId: variants[0]?.variantId || '',
      quantity: '25',
      unitCost: String(variants[0]?.purchasePrice || 50),
    },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [receivingId, setReceivingId] = useState<string | null>(null);

  const computedTotal = lineItems.reduce(
    (s, li) => s + Math.max(0, Number(li.quantity || 0)) * Math.max(0, Number(li.unitCost || 0)),
    0
  );

  const handleAddLine = () => {
    const nextVar = variants[lineItems.length % Math.max(1, variants.length)];
    setLineItems((prev) => [
      ...prev,
      {
        variantId: nextVar?.variantId || '',
        quantity: '10',
        unitCost: String(nextVar?.purchasePrice || 45),
      },
    ]);
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    const validLines = lineItems
      .filter((l) => l.variantId && Number(l.quantity) > 0 && Number(l.unitCost) >= 0)
      .map((l) => ({
        variantId: l.variantId,
        quantity: Math.floor(Number(l.quantity)),
        unitCost: Number(l.unitCost),
      }));

    if (validLines.length === 0) {
      onError('Add at least one SKU line item with valid quantity and unit cost.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await secureFetch('/api/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: supplierId || suppliers[0]?.id,
          branchId: branchId || warehouseBranch?.id || branches[0]?.id,
          status,
          items: validLines,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not create purchase order.');
      onSuccess(
        `Purchase Order ${d.purchase.referenceNumber} created (${status === 'received' ? 'stock received' : 'awaiting goods receipt'}).`
      );
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Purchase order creation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReceiveGrn = async (po: SupplierPurchaseRecord) => {
    setReceivingId(po.id);
    try {
      const res = await secureFetch(`/api/purchases/${po.id}/receive`, {
        method: 'POST',
        body: JSON.stringify({
          branchId: po.branchId,
          notes: `Warehouse GRN verification for ${po.referenceNumber}`,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Goods receiving failed.');
      onSuccess(
        `Posted Goods Receipt ${d.goodsReceipt.receiptNumber} and updated ${po.branchName} stock.`
      );
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to receive PO goods.');
    } finally {
      setReceivingId(null);
    }
  };

  const handleDeletePurchase = async (po: SupplierPurchaseRecord) => {
    try {
      const res = await secureFetch(`/api/purchases/${po.id}`, {
        method: 'DELETE',
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Could not delete purchase order.');
      onSuccess(`Deleted ${po.referenceNumber}.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Deletion failed.');
    }
  };

  const orderedCount = purchases.filter((p) => p.status === 'ordered').length;
  const totalSpend = purchases.reduce((s, p) => s + p.totalAmount, 0);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Total Purchase Orders</div>
          <div className="font-mono text-2xl font-bold text-[#111317] tabular-nums mt-1">
            {purchases.length}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">Across suppliers &amp; warehouse</div>
        </div>
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Awaiting Goods Receipt</div>
          <div className="font-mono text-2xl font-bold text-[#B45309] tabular-nums mt-1">
            {orderedCount}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">Open POs in transit</div>
        </div>
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Posted GRNs</div>
          <div className="font-mono text-2xl font-bold text-[#15803D] tabular-nums mt-1">
            {goodsReceipts.length}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">Verified warehouse receipts</div>
        </div>
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Procurement Spend</div>
          <div className="font-mono text-2xl font-bold text-[#C8102E] tabular-nums mt-1">
            {formatZmw(totalSpend)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">Zambian Kwacha (ZMW)</div>
        </div>
      </div>

      {/* Multi-line PO Builder */}
      <form
        onSubmit={handleCreatePo}
        className="bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E2E5E9] pb-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#111317] flex items-center gap-2">
              <PackagePlus className="w-4 h-4 text-[#C8102E]" />
              Issue Supermarket Purchase Order
            </h2>
            <p className="text-xs text-[#5C6470]">
              Create supplier purchase orders to Central Warehouse or branches with line-item cost tracking.
            </p>
          </div>
          <div className="font-mono text-sm font-bold text-[#C8102E] tabular-nums">
            Total: {formatZmw(computedTotal)}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#111317] mb-1">Supplier</label>
            <select
              value={supplierId || suppliers[0]?.id || ''}
              onChange={(e) => setSupplierId(e.target.value)}
              className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
            >
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.supplierName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#111317] mb-1">
              Receiving Warehouse / Store
            </label>
            <select
              value={branchId || warehouseBranch?.id || branches[0]?.id || ''}
              onChange={(e) => setBranchId(e.target.value)}
              className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.branchName} ({b.branchType || 'STORE'})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#111317] mb-1">
              Initial PO Workflow State
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'ordered' | 'received')}
              className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
            >
              <option value="ordered">Ordered (Receive Later via GRN)</option>
              <option value="received">Immediate Goods Receipt (Add Stock Now)</option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#111317]">Order Line Items</span>
            <button
              type="button"
              onClick={handleAddLine}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#C8102E] hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Line
            </button>
          </div>

          {lineItems.map((line, idx) => (
            <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <select
                value={line.variantId}
                onChange={(e) => {
                  const vid = e.target.value;
                  const matched = variants.find((v) => v.variantId === vid);
                  setLineItems((prev) =>
                    prev.map((l, i) =>
                      i === idx
                        ? {
                            ...l,
                            variantId: vid,
                            unitCost:
                              matched?.purchasePrice !== null && matched?.purchasePrice !== undefined
                                ? String(matched.purchasePrice)
                                : l.unitCost,
                          }
                        : l
                    )
                  );
                }}
                className="sm:col-span-6 border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
              >
                {variants.map((v) => (
                  <option key={v.variantId} value={v.variantId}>
                    {v.productName} ({v.sku})
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                required
                placeholder="Qty"
                value={line.quantity}
                onChange={(e) =>
                  setLineItems((prev) =>
                    prev.map((l, i) => (i === idx ? { ...l, quantity: e.target.value } : l))
                  )
                }
                className="sm:col-span-2 border border-[#E2E5E9] bg-white px-3 py-2 text-xs font-mono text-[#111317] rounded-sm"
              />
              <input
                type="number"
                min={0}
                step="0.01"
                required
                placeholder="Unit Cost"
                value={line.unitCost}
                onChange={(e) =>
                  setLineItems((prev) =>
                    prev.map((l, i) => (i === idx ? { ...l, unitCost: e.target.value } : l))
                  )
                }
                className="sm:col-span-3 border border-[#E2E5E9] bg-white px-3 py-2 text-xs font-mono text-[#111317] rounded-sm"
              />
              <div className="sm:col-span-1 flex justify-end">
                {lineItems.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setLineItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="p-1.5 text-[#5C6470] hover:text-[#C8102E]"
                    aria-label="Remove line"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <button
          type="submit"
          disabled={submitting || suppliers.length === 0 || variants.length === 0}
          className="px-5 py-2.5 bg-[#C8102E] hover:bg-[#A60D26] disabled:bg-[#D1D5DB] text-white text-xs font-semibold rounded-sm transition-colors"
        >
          {submitting ? 'Submitting PO...' : 'Submit Purchase Order'}
        </button>
      </form>

      {/* Purchase Orders & Goods Receiving Table */}
      <div className="bg-white border border-[#E2E5E9] overflow-x-auto rounded-sm">
        <div className="px-6 py-4 border-b border-[#E2E5E9] flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-[#111317]">
            Purchase Orders &amp; Goods Receiving
          </h3>
          <span className="text-xs text-[#5C6470]">Click Receive Goods to post GRN into stock</span>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#E2E5E9] bg-[#F8F9FA] text-xs text-[#5C6470] text-left">
              <th className="py-3 px-4 font-semibold">PO Reference</th>
              <th className="py-3 px-4 font-semibold">Supplier</th>
              <th className="py-3 px-4 font-semibold">Destination</th>
              <th className="py-3 px-4 font-semibold">Items</th>
              <th className="py-3 px-4 font-semibold text-right">Amount</th>
              <th className="py-3 px-4 font-semibold text-right">Status</th>
              <th className="py-3 px-4 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E5E9]">
            {purchases.map((po) => (
              <tr key={po.id} className="hover:bg-[#F8F9FA]">
                <td className="py-3 px-4 font-mono text-xs font-bold text-[#C8102E]">
                  {po.referenceNumber}
                </td>
                <td className="py-3 px-4 text-xs font-semibold text-[#111317]">
                  {po.supplierName || 'Vendor'}
                </td>
                <td className="py-3 px-4 text-xs text-[#5C6470]">{po.branchName}</td>
                <td className="py-3 px-4 text-xs text-[#5C6470]">
                  {po.items && po.items.length > 0
                    ? po.items.map((it) => `${it.quantity}x ${it.productName}`).join(', ')
                    : 'Wholesale batch'}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#111317]">
                  {formatZmw(po.totalAmount)}
                </td>
                <td className="py-3 px-4 text-right text-xs">
                  <span
                    className={`font-semibold uppercase px-2 py-0.5 rounded-sm border ${
                      po.status === 'received'
                        ? 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0]'
                        : 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]'
                    }`}
                  >
                    {po.status}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <div className="inline-flex items-center justify-end gap-2">
                    {po.status !== 'received' && (
                      <button
                        type="button"
                        disabled={receivingId === po.id}
                        onClick={() => handleReceiveGrn(po)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#1C1F24] hover:bg-[#C8102E] text-white text-[11px] font-semibold rounded-sm whitespace-nowrap transition-colors"
                      >
                        <ClipboardCheck className="w-3 h-3" />
                        {receivingId === po.id ? 'Receiving...' : 'Receive Goods (GRN)'}
                      </button>
                    )}
                    <ConfirmDeleteButton
                      title={`Delete ${po.referenceNumber}`}
                      onConfirm={() => handleDeletePurchase(po)}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Posted Goods Receipt Notes */}
      <div className="bg-white border border-[#E2E5E9] p-6 rounded-sm">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-display text-base font-bold text-[#111317] flex items-center gap-2">
            <Warehouse className="w-4 h-4 text-[#C8102E]" />
            Goods Receipt Notes (GRN Ledger)
          </h3>
          <span className="text-xs text-[#5C6470]">Stock intake audit trail</span>
        </div>
        <div className="divide-y divide-[#E2E5E9]">
          {goodsReceipts.length === 0 ? (
            <div className="py-6 text-xs text-[#5C6470]">
              No goods receipt notes posted yet. Receive an open Purchase Order above to log stock intake.
            </div>
          ) : (
            goodsReceipts.map((grn) => (
              <div
                key={grn.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-mono font-bold text-[#15803D]">
                    {grn.receiptNumber}
                  </span>
                  <span className="text-[#111317] font-semibold ml-2">
                    PO {grn.poReference}
                  </span>
                  <span className="text-[#5C6470] ml-2">
                    → {grn.branchName} · Received by {grn.receivedBy}
                  </span>
                  {grn.notes && (
                    <div className="text-[11px] text-[#5C6470] mt-0.5">{grn.notes}</div>
                  )}
                </div>
                <span className="font-mono text-[#5C6470] shrink-0">
                  {new Date(grn.createdAt).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
