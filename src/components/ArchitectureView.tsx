export function ArchitectureView() {
  const platforms = [
    {
      name: 'Web Administration Portal',
      role: 'Central HQ & Store Control',
      details: 'Executive overview, multi-branch stock matrix, purchasing & GRN, financial reporting, RBAC & Zambia CAT security.',
    },
    {
      name: 'Android Mobile Companion API',
      role: 'Mobile Stock & Floor Operations',
      details: 'REST JSON endpoints for store managers, stocktaking, barcode lookups, and offline-capable handheld sync.',
    },
    {
      name: 'Supermarket POS Terminals',
      role: 'Online + Offline Checkout',
      details: 'Barcode/SKU scanner, cashier till cash sessions, manager discount guard, provider payment confirmation & receipt printing.',
    },
    {
      name: 'Central Warehouse & Logistics',
      role: 'WH-LUS Distribution Hub',
      details: 'Supplier purchase orders, Goods Receipt Notes (GRN), and atomic inter-branch stock transfers across Lusaka, Kitwe, Ndola & Kasama.',
    },
  ];

  const stack = [
    { component: 'Web Admin & Storefront', tech: 'React 19, TypeScript, Corporate Red / White / Charcoal UI' },
    { component: 'Central Backend API', tech: 'Node.js, Express, Server-Enforced Auth, RBAC & CAT Lock' },
    { component: 'Centralized Database', tech: 'Cloud SQL for PostgreSQL + Drizzle ORM (26 Relational Tables)' },
    { component: 'Offline POS Resilience', tech: 'Local Offline Queue + Idempotent clientSyncId & sync_logs' },
    { component: 'Payment Provider Guard', tech: 'Electronic rails (MoMo/Card) remain PENDING_CONFIRMATION until confirmed' },
    { component: 'Barcode & Multi-Pack SKU', tech: 'EAN-13, alternate product_barcodes, QR labels & SKU lookup' },
    { component: 'Scheduled Security Lock', tech: 'Zambia Time (CAT, UTC+2) · 08:00–21:00 Staff Window' },
    { component: 'AI Executive Intelligence', tech: 'Server-side Gemini API grounded in live PostgreSQL ledger' },
  ];

  const tableGroups = [
    { group: 'Organisation', tables: ['branches', 'roles', 'users', 'security_settings', 'admin_credentials'] },
    { group: 'Products & Pricing', tables: ['categories', 'products', 'product_variants', 'product_barcodes'] },
    { group: 'Inventory & Warehouse', tables: ['inventory', 'stock_movements'] },
    { group: 'Purchasing & Receiving', tables: ['suppliers', 'purchases', 'purchase_items', 'goods_receipts'] },
    { group: 'POS Sales & Payments', tables: ['customers', 'orders', 'order_items', 'payments', 'deliveries'] },
    { group: 'Finance, Sync & Audit', tables: ['expenses', 'cash_sessions', 'sync_logs', 'reports', 'staff_attendance', 'audit_logs'] },
  ];

  const roles = [
    {
      role: 'Admin (Super Admin)',
      day: 'Full Enterprise Control, Backups, Discounts & Branch Setup',
      night: 'Allowed 24 Hours (Overnight Access)',
    },
    {
      role: 'Manager',
      day: 'Branch Operations, Purchasing, GRN, Stock Adjust & Discounts',
      night: 'Blocked 21:00–07:59 CAT',
    },
    {
      role: 'Cashier / Staff',
      day: 'POS Checkout, Barcode Lookup, Till Sessions & View Stock',
      night: 'Blocked 21:00–07:59 CAT (Discounts & Cost Prices Restricted)',
    },
    {
      role: 'Customers',
      day: 'Online Supermarket Ordering & Receipt Tracking',
      night: 'Online Store Open 24 Hours (Configurable)',
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-6 py-10 space-y-10">
      <div className="border-b border-[#E2E5E9] pb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#C8102E] mb-2">
          REMS — Retail Enterprise Management System (Independent Implementation)
        </p>
        <h1 className="font-display text-3xl font-bold text-[#111317] tracking-tight">
          Supermarket Enterprise System Architecture
        </h1>
        <p className="text-sm text-[#5C6470] mt-2 max-w-3xl">
          Unified platform connecting our Central Warehouse, Lusaka, Kitwe, Ndola, and Kasama supermarket branches with branch-level PostgreSQL isolation, online/offline POS sync, and Zambian Kwacha (ZMW) financial controls.
        </p>
      </div>

      {/* 4-Node Platform Topology */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {platforms.map((node, idx) => (
          <div key={node.name} className="bg-white border border-[#E2E5E9] p-5 rounded-sm space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-[#C8102E] font-bold">0{idx + 1}</span>
              <span className="text-[#5C6470]">{node.role}</span>
            </div>
            <h2 className="font-display text-base font-bold text-[#111317]">{node.name}</h2>
            <p className="text-xs text-[#5C6470] leading-relaxed">{node.details}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-white border border-[#E2E5E9] p-6 rounded-sm">
          <h2 className="font-display text-lg font-bold text-[#111317] mb-4">
            01. Enterprise Technology & Controls
          </h2>
          <div className="divide-y divide-[#E2E5E9]">
            {stack.map((item) => (
              <div key={item.component} className="py-3 flex flex-col sm:flex-row sm:justify-between gap-1 text-xs">
                <span className="font-semibold text-[#111317]">{item.component}</span>
                <span className="text-[#5C6470] sm:text-right">{item.tech}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#E2E5E9] p-6 rounded-sm">
          <h2 className="font-display text-lg font-bold text-[#111317] mb-4">
            02. Role Governance & Zambia CAT Hours
          </h2>
          <div className="divide-y divide-[#E2E5E9]">
            {roles.map((r) => (
              <div key={r.role} className="py-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#C8102E]">{r.role}</span>
                  <span className="text-[#111317] font-medium text-right">{r.day}</span>
                </div>
                <p className="text-xs text-[#5C6470] mt-1">Overnight (21:00–08:00 CAT): {r.night}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#E2E5E9] p-6 rounded-sm">
        <h2 className="font-display text-lg font-bold text-[#111317] mb-1">
          03. Central PostgreSQL Schema (26 Relational Tables)
        </h2>
        <p className="text-xs text-[#5C6470] mb-5">
          Every supermarket checkout, goods receipt note, cash session close, electronic payment confirmation, and offline sync batch is persisted on Cloud SQL for PostgreSQL.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {tableGroups.map((grp) => (
            <div key={grp.group} className="border border-[#E2E5E9] bg-[#F8F9FA] p-4 rounded-sm space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-[#C8102E]">
                {grp.group}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {grp.tables.map((t) => (
                  <span
                    key={t}
                    className="border border-[#E2E5E9] bg-white px-2.5 py-1 font-mono text-[11px] text-[#111317] rounded-sm"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
