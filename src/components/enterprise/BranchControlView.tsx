import { useState } from 'react';
import { Building2, Plus, Warehouse } from 'lucide-react';
import type { BranchControlRecord } from '../../types';
import { formatZmw } from '../../types';
import { ConfirmDeleteButton } from '../ConfirmDeleteButton';

interface BranchControlViewProps {
  branches: BranchControlRecord[];
  isAdmin: boolean;
  secureFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onRefresh: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function BranchControlView({
  branches,
  isAdmin,
  secureFetch,
  onRefresh,
  onSuccess,
  onError,
}: BranchControlViewProps) {
  const [showNewForm, setShowNewForm] = useState(false);
  const [newBranch, setNewBranch] = useState({
    branchName: '',
    branchCode: '',
    branchType: 'STORE',
    city: '',
    address: '',
    phone: '',
    monthlySalesTarget: '50000',
    monthlyProfitTarget: '12000',
    customerTarget: '250',
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState({
    monthlySalesTarget: '',
    monthlyProfitTarget: '',
    customerTarget: '',
  });

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await secureFetch('/api/branches', {
        method: 'POST',
        body: JSON.stringify(newBranch),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not create branch.');
      setShowNewForm(false);
      setNewBranch({
        branchName: '',
        branchCode: '',
        branchType: 'STORE',
        city: '',
        address: '',
        phone: '',
        monthlySalesTarget: '50000',
        monthlyProfitTarget: '12000',
        customerTarget: '250',
      });
      onSuccess(`Location "${d.branch.branchName}" opened.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Branch creation failed.');
    }
  };

  const handleSaveTargets = async (branchId: string) => {
    try {
      const res = await secureFetch(`/api/branches/${branchId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          monthlySalesTarget: Number(editTarget.monthlySalesTarget),
          monthlyProfitTarget: Number(editTarget.monthlyProfitTarget),
          customerTarget: Number(editTarget.customerTarget),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to update branch targets.');
      setEditingId(null);
      onSuccess(`Updated monthly targets for ${d.branch.branchName}.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Target update failed.');
    }
  };

  const handleToggleBranch = async (b: BranchControlRecord) => {
    try {
      const res = await secureFetch(`/api/branches/${b.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !b.isActive }),
      });
      if (!res.ok) throw new Error('Could not change branch status.');
      onSuccess(`${b.branchName} marked ${!b.isActive ? 'operational' : 'paused'}.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Branch update failed.');
    }
  };

  const handleDeleteBranch = async (b: BranchControlRecord) => {
    try {
      const res = await secureFetch(`/api/branches/${b.id}`, {
        method: 'DELETE',
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Could not delete branch.');
      onSuccess(`Location "${b.branchName}" deleted.`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Branch deletion failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="text-xs text-[#5C6470]">
          Centralized oversight across {branches.length} Zambia locations (Central Warehouse &amp; Supermarket Stores)
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowNewForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {showNewForm ? 'Close Form' : 'Open New Branch / Warehouse'}
          </button>
        )}
      </div>

      {showNewForm && isAdmin && (
        <form
          onSubmit={handleCreateBranch}
          className="bg-white border border-[#C8102E]/40 p-6 space-y-4 rounded-sm"
        >
          <h3 className="font-display text-base font-bold text-[#111317]">
            Commission New REMS Branch or Warehouse
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              required
              placeholder="Location Name (e.g. Livingstone Store)"
              value={newBranch.branchName}
              onChange={(e) => setNewBranch({ ...newBranch, branchName: e.target.value })}
              className="sm:col-span-2 border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
            />
            <input
              required
              placeholder="Code (e.g. LVI-01)"
              value={newBranch.branchCode}
              onChange={(e) => setNewBranch({ ...newBranch, branchCode: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
            />
            <select
              value={newBranch.branchType}
              onChange={(e) => setNewBranch({ ...newBranch, branchType: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
            >
              <option value="STORE">Supermarket Store</option>
              <option value="WAREHOUSE">Central Warehouse</option>
              <option value="HQ">Regional HQ</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              required
              placeholder="City (e.g. Livingstone)"
              value={newBranch.city}
              onChange={(e) => setNewBranch({ ...newBranch, city: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
            />
            <input
              placeholder="Street / Mall Address"
              value={newBranch.address}
              onChange={(e) => setNewBranch({ ...newBranch, address: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
            />
            <input
              placeholder="Phone (+260...)"
              value={newBranch.phone}
              onChange={(e) => setNewBranch({ ...newBranch, phone: e.target.value })}
              className="border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#5C6470] mb-1">Sales Target (ZMW)</label>
              <input
                type="number"
                value={newBranch.monthlySalesTarget}
                onChange={(e) =>
                  setNewBranch({ ...newBranch, monthlySalesTarget: e.target.value })
                }
                className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#5C6470] mb-1">Profit Target (ZMW)</label>
              <input
                type="number"
                value={newBranch.monthlyProfitTarget}
                onChange={(e) =>
                  setNewBranch({ ...newBranch, monthlyProfitTarget: e.target.value })
                }
                className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#5C6470] mb-1">Customer Target</label>
              <input
                type="number"
                value={newBranch.customerTarget}
                onChange={(e) => setNewBranch({ ...newBranch, customerTarget: e.target.value })}
                className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm"
          >
            Save Location
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {branches.map((b) => {
          const pct =
            b.monthlySalesTarget > 0
              ? Math.min(100, Math.round((b.actualRevenueZmw / b.monthlySalesTarget) * 100))
              : 0;
          const isEditing = editingId === b.id;
          const isWarehouse = b.branchType === 'WAREHOUSE';

          return (
            <div key={b.id} className="bg-white border border-[#E2E5E9] p-6 space-y-4 rounded-sm">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <span className="font-bold text-[#C8102E]">{b.branchCode}</span>
                    <span className="text-[#5C6470]">· {b.city}</span>
                    <span className="px-1.5 py-0.5 border border-[#E2E5E9] bg-[#F8F9FA] text-[10px] font-semibold text-[#111317] rounded-sm">
                      {b.branchType || 'STORE'}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#111317] flex items-center gap-2 mt-1">
                    {isWarehouse ? (
                      <Warehouse className="w-4 h-4 text-[#C8102E]" />
                    ) : (
                      <Building2 className="w-4 h-4 text-[#C8102E]" />
                    )}
                    {b.branchName}
                  </h3>
                  <div className="text-xs text-[#5C6470] mt-1">
                    {b.address || 'Address pending'} {b.phone ? `· ${b.phone}` : ''}
                  </div>
                </div>
                {isAdmin ? (
                  <button
                    type="button"
                    onClick={() => handleToggleBranch(b)}
                    className={`text-xs font-semibold px-2 py-0.5 border rounded-sm whitespace-nowrap ${
                      b.isActive
                        ? 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0]'
                        : 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]'
                    }`}
                  >
                    {b.isActive ? 'Operational' : 'Paused'}
                  </button>
                ) : (
                  <span className="text-xs font-semibold text-[#15803D]">
                    {b.isActive ? 'Operational' : 'Paused'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                  <div className="text-[#5C6470]">Sales Revenue</div>
                  <div className="font-mono font-bold tabular-nums text-[#C8102E] mt-1">
                    {formatZmw(b.actualRevenueZmw)}
                  </div>
                </div>
                <div className="p-3 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                  <div className="text-[#5C6470]">Stock Units</div>
                  <div className="font-mono font-bold tabular-nums text-[#111317] mt-1">
                    {b.stockUnits}
                  </div>
                </div>
                <div className="p-3 bg-[#F8F9FA] border border-[#E2E5E9] rounded-sm">
                  <div className="text-[#5C6470]">Staff Assigned</div>
                  <div className="font-mono font-bold tabular-nums text-[#111317] mt-1">
                    {b.staffCount}
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-[#5C6470]">
                    Monthly Target {formatZmw(b.monthlySalesTarget)} ({b.actualOrdersCount} transactions)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#111317]">{pct}%</span>
                </div>
                <div className="w-full h-2 bg-[#E2E5E9] rounded-sm overflow-hidden">
                  <div className="h-2 bg-[#C8102E]" style={{ width: `${pct}%` }} />
                </div>
              </div>

              {isAdmin && (
                <div className="pt-2 border-t border-[#E2E5E9]">
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="number"
                          value={editTarget.monthlySalesTarget}
                          onChange={(e) =>
                            setEditTarget({ ...editTarget, monthlySalesTarget: e.target.value })
                          }
                          placeholder="Sales ZMW"
                          className="border border-[#E2E5E9] bg-white px-2.5 py-1.5 text-xs font-mono text-[#111317] rounded-sm"
                        />
                        <input
                          type="number"
                          value={editTarget.monthlyProfitTarget}
                          onChange={(e) =>
                            setEditTarget({ ...editTarget, monthlyProfitTarget: e.target.value })
                          }
                          placeholder="Profit ZMW"
                          className="border border-[#E2E5E9] bg-white px-2.5 py-1.5 text-xs font-mono text-[#111317] rounded-sm"
                        />
                        <input
                          type="number"
                          value={editTarget.customerTarget}
                          onChange={(e) =>
                            setEditTarget({ ...editTarget, customerTarget: e.target.value })
                          }
                          placeholder="Buyers"
                          className="border border-[#E2E5E9] bg-white px-2.5 py-1.5 text-xs font-mono text-[#111317] rounded-sm"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleSaveTargets(b.id)}
                          className="px-3 py-1.5 bg-[#C8102E] text-white text-xs font-semibold rounded-sm"
                        >
                          Save Targets
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1.5 border border-[#E2E5E9] text-xs text-[#5C6470] rounded-sm"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(b.id);
                          setEditTarget({
                            monthlySalesTarget: String(b.monthlySalesTarget),
                            monthlyProfitTarget: String(b.monthlyProfitTarget),
                            customerTarget: String(b.customerTarget),
                          });
                        }}
                        className="text-xs font-semibold text-[#C8102E] hover:underline"
                      >
                        Configure Monthly Targets
                      </button>
                      <ConfirmDeleteButton
                        title={`Delete ${b.branchName}`}
                        onConfirm={() => handleDeleteBranch(b)}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
