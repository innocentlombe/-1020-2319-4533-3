import { useState } from 'react';
import { PackagePlus, Truck } from 'lucide-react';
import type { Branch, SupplierPurchaseRecord, SupplierRecord } from '../../types';
import { formatZmw } from '../../types';
import { ConfirmDeleteButton } from '../ConfirmDeleteButton';

interface SupplierHubViewProps {
  suppliers: SupplierRecord[];
  purchases: SupplierPurchaseRecord[];
  branches: Branch[];
  variants: Array<{
    variantId: string;
    productName: string;
    size: string;
    colour: string;
    sku: string;
  }>;
  secureFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function SupplierHubView({
  suppliers,
  purchases,
  branches,
  variants,
  secureFetch,
  onRefresh,
  onSuccess,
  onError,
}: SupplierHubViewProps) {
  const [supForm, setSupForm] = useState({
    supplierName: '',
    contactPerson: '',
    category: 'FMCG & Grocery Wholesale',
    phone: '',
    email: '',
    address: '',
    leadTimeDays: '3',
  });

  const [poForm, setPoForm] = useState({
    supplierId: suppliers[0]?.id || '',
    branchId: branches[0]?.id || '',
    totalAmount: '',
    status: 'received',
    variantId: '',
    restockQuantity: '0',
  });

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await secureFetch('/api/suppliers', {
        method: 'POST',
        body: JSON.stringify({
          ...supForm,
          leadTimeDays: Number(supForm.leadTimeDays),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not add supplier.');
      setSupForm({
        supplierName: '',
        contactPerson: '',
        category: 'FMCG & Grocery Wholesale',
        phone: '',
        email: '',
        address: '',
        leadTimeDays: '3',
      });
      onSuccess(`Registered supplier "${d.supplier.supplierName}".`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Supplier creation failed.');
    }
  };

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const resolvedSupId = poForm.supplierId || suppliers[0]?.id;
      const resolvedBranchId = poForm.branchId || branches[0]?.id;
      const res = await secureFetch('/api/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: resolvedSupId,
          branchId: resolvedBranchId,
          totalAmount: Number(poForm.totalAmount),
          status: poForm.status,
          variantId: poForm.variantId || undefined,
          restockQuantity: Number(poForm.restockQuantity || 0),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not record purchase order.');
      setPoForm({ ...poForm, totalAmount: '', restockQuantity: '0' });
      onSuccess(`Purchase Order ${d.purchase.referenceNumber} logged.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Purchase order failed.');
    }
  };

  const handleToggleSupplier = async (sup: SupplierRecord) => {
    try {
      const res = await secureFetch(`/api/suppliers/${sup.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !sup.isActive }),
      });
      if (!res.ok) throw new Error('Failed to update supplier.');
      onSuccess(`Supplier "${sup.supplierName}" updated.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Supplier update failed.');
    }
  };

  const handleDeleteSupplier = async (sup: SupplierRecord) => {
    try {
      const res = await secureFetch(`/api/suppliers/${sup.id}`, {
        method: 'DELETE',
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Could not delete supplier.');
      onSuccess(`Supplier "${sup.supplierName}" deleted.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Supplier deletion failed.');
    }
  };

  const handleDeletePurchase = async (po: SupplierPurchaseRecord) => {
    try {
      const res = await secureFetch(`/api/purchases/${po.id}`, {
        method: 'DELETE',
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Could not delete purchase order.');
      onSuccess(`Purchase Order ${po.referenceNumber} deleted.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Purchase order deletion failed.');
    }
  };

  const totalProcurementZmw = purchases.reduce((s, p) => s + p.totalAmount, 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Verified Supermarket Suppliers</div>
          <div className="font-mono text-2xl font-bold text-[#111317] tabular-nums mt-1">
            {suppliers.length}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">
            {suppliers.filter((s) => s.isActive).length} active vendors
          </div>
        </div>
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Total Purchase Orders</div>
          <div className="font-mono text-2xl font-bold text-[#C8102E] tabular-nums mt-1">
            {purchases.length}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">FMCG, grain, dairy &amp; fresh produce</div>
        </div>
        <div className="bg-white border border-[#E2E5E9] p-5 rounded-sm">
          <div className="text-xs font-medium text-[#5C6470]">Total Procurement Spend</div>
          <div className="font-mono text-2xl font-bold text-[#111317] tabular-nums mt-1">
            {formatZmw(totalProcurementZmw)}
          </div>
          <div className="text-xs text-[#5C6470] mt-2">Logged across warehouse &amp; branches</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleCreateSupplier}
          className="bg-white border border-[#E2E5E9] p-6 space-y-3 rounded-sm"
        >
          <h2 className="font-display text-base font-bold text-[#111317] flex items-center gap-2">
            <Truck className="w-4 h-4 text-[#C8102E]" />
            Register Supermarket Supplier
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              placeholder="Supplier company name"
              value={supForm.supplierName}
              onChange={(e) => setSupForm({ ...supForm, supplierName: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
            />
            <input
              placeholder="Contact person"
              value={supForm.contactPerson}
              onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              placeholder="Category"
              value={supForm.category}
              onChange={(e) => setSupForm({ ...supForm, category: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
            />
            <input
              placeholder="Phone (+260...)"
              value={supForm.phone}
              onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
            />
            <input
              type="number"
              min={1}
              placeholder="Lead time (days)"
              value={supForm.leadTimeDays}
              onChange={(e) => setSupForm({ ...supForm, leadTimeDays: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="email"
              placeholder="Supplier email"
              value={supForm.email}
              onChange={(e) => setSupForm({ ...supForm, email: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
            />
            <input
              placeholder="Warehouse / city address"
              value={supForm.address}
              onChange={(e) => setSupForm({ ...supForm, address: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm whitespace-nowrap"
          >
            Add Supplier
          </button>
        </form>

        <form
          onSubmit={handleCreatePurchase}
          className="bg-white border border-[#E2E5E9] p-6 space-y-3 rounded-sm"
        >
          <h2 className="font-display text-base font-bold text-[#111317] flex items-center gap-2">
            <PackagePlus className="w-4 h-4 text-[#C8102E]" />
            Quick Purchase Order
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={poForm.supplierId || suppliers[0]?.id || ''}
              onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
            >
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.supplierName}
                </option>
              ))}
            </select>
            <select
              value={poForm.branchId || branches[0]?.id || ''}
              onChange={(e) => setPoForm({ ...poForm, branchId: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.branchName}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              required
              type="number"
              step="0.01"
              min={1}
              placeholder="Total PO Amount (ZMW)"
              value={poForm.totalAmount}
              onChange={(e) => setPoForm({ ...poForm, totalAmount: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
            />
            <select
              value={poForm.status}
              onChange={(e) => setPoForm({ ...poForm, status: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
            >
              <option value="received">Received (Update Stock)</option>
              <option value="ordered">Ordered (Receive via GRN)</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={poForm.variantId}
              onChange={(e) => setPoForm({ ...poForm, variantId: e.target.value })}
              className="sm:col-span-2 border border-[#E2E5E9] bg-white px-3 py-2 text-xs text-[#111317] rounded-sm"
            >
              <option value="">Optional: Auto-restock SKU</option>
              {variants.map((v) => (
                <option key={v.variantId} value={v.variantId}>
                  {v.productName} ({v.sku})
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              placeholder="Units"
              value={poForm.restockQuantity}
              onChange={(e) => setPoForm({ ...poForm, restockQuantity: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
            />
          </div>
          <button
            type="submit"
            disabled={suppliers.length === 0}
            className="px-4 py-2.5 bg-[#1C1F24] hover:bg-[#C8102E] text-white text-xs font-semibold rounded-sm whitespace-nowrap transition-colors"
          >
            Issue Purchase Order
          </button>
        </form>
      </div>

      {/* Suppliers Directory */}
      <div className="bg-white border border-[#E2E5E9] overflow-x-auto rounded-sm">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#E2E5E9] text-xs text-[#5C6470] text-left bg-[#F8F9FA]">
              <th className="py-3 px-4 font-semibold">Supplier</th>
              <th className="py-3 px-4 font-semibold">Category</th>
              <th className="py-3 px-4 font-semibold">Contact</th>
              <th className="py-3 px-4 font-semibold text-right">Lead Time</th>
              <th className="py-3 px-4 font-semibold text-right">POs</th>
              <th className="py-3 px-4 font-semibold text-right">Total Spend</th>
              <th className="py-3 px-4 font-semibold text-right">State</th>
              <th className="py-3 px-4 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E5E9]">
            {suppliers.map((s) => (
              <tr key={s.id} className="hover:bg-[#F8F9FA]">
                <td className="py-3 px-4">
                  <div className="font-semibold text-[#111317]">{s.supplierName}</div>
                  <div className="text-xs text-[#5C6470]">{s.address || 'Zambia'}</div>
                </td>
                <td className="py-3 px-4 text-xs text-[#5C6470]">{s.category}</td>
                <td className="py-3 px-4 text-xs text-[#5C6470]">
                  <div className="text-[#111317]">{s.contactPerson || 'Procurement Desk'}</div>
                  <div>{s.phone || s.email || '—'}</div>
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                  {s.leadTimeDays}d
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums">
                  {s.totalPurchaseOrders}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-[#C8102E] font-bold">
                  {formatZmw(s.totalSpendZmw)}
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleToggleSupplier(s)}
                    className={`text-xs font-semibold ${
                      s.isActive ? 'text-[#15803D]' : 'text-[#B45309]'
                    }`}
                  >
                    {s.isActive ? 'Active' : 'Paused'}
                  </button>
                </td>
                <td className="py-3 px-4 text-right">
                  <ConfirmDeleteButton
                    title={`Delete ${s.supplierName}`}
                    onConfirm={() => handleDeleteSupplier(s)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Purchase Orders Ledger */}
      <div className="bg-white border border-[#E2E5E9] p-6 rounded-sm">
        <h3 className="font-display text-base font-bold text-[#111317] mb-3">
          Recent Supplier Purchase Orders
        </h3>
        <div className="divide-y divide-[#E2E5E9]">
          {purchases.map((p) => (
            <div key={p.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
              <div>
                <span className="font-mono font-bold text-[#C8102E]">{p.referenceNumber}</span>
                <span className="text-[#111317] ml-2 font-semibold">
                  {p.supplierName || 'Vendor'}
                </span>
                <span className="text-[#5C6470] ml-2">
                  {p.branchName} · <span className="capitalize">{p.status}</span>
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono tabular-nums font-bold text-[#111317]">
                  {formatZmw(p.totalAmount)}
                </span>
                <ConfirmDeleteButton
                  title={`Delete ${p.referenceNumber}`}
                  onConfirm={() => handleDeletePurchase(p)}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
