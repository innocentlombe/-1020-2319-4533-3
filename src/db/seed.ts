import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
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
} from './schema.ts';
import { ensureNotificationDefaults } from '../lib/notifications.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function ensureRolesExist() {
  const roleDefs: Array<{ roleName: string; permissions: Record<string, boolean> }> = [
    {
      roleName: 'admin',
      permissions: {
        manageUsers: true,
        manageBranches: true,
        manageProducts: true,
        manageInventory: true,
        processSales: true,
        applyDiscounts: true,
        editPrices: true,
        viewFinance: true,
        generateReports: true,
        useAiAssistant: true,
        viewAuditLogs: true,
      },
    },
    {
      roleName: 'manager',
      permissions: {
        manageUsers: false,
        manageBranches: false,
        manageProducts: true,
        manageInventory: true,
        processSales: true,
        applyDiscounts: true,
        editPrices: true,
        viewFinance: true,
        generateReports: true,
        useAiAssistant: true,
        viewAuditLogs: true,
      },
    },
    {
      roleName: 'cashier',
      permissions: {
        manageUsers: false,
        manageBranches: false,
        manageProducts: false,
        manageInventory: false,
        processSales: true,
        applyDiscounts: false,
        editPrices: false,
        viewFinance: false,
        generateReports: false,
        useAiAssistant: false,
        viewAuditLogs: false,
      },
    },
    {
      roleName: 'staff',
      permissions: {
        manageUsers: false,
        manageBranches: false,
        manageProducts: false,
        manageInventory: false,
        processSales: true,
        applyDiscounts: false,
        editPrices: false,
        viewFinance: false,
        generateReports: false,
        useAiAssistant: false,
        viewAuditLogs: false,
      },
    },
    {
      roleName: 'customer',
      permissions: {
        placeOrders: true,
        trackOrders: true,
      },
    },
  ];

  for (const r of roleDefs) {
    await db
      .insert(roles)
      .values(r)
      .onConflictDoUpdate({
        target: roles.roleName,
        set: { permissions: r.permissions },
      });
  }

  const allRoles = await db.select().from(roles);
  return new Map(allRoles.map((r) => [r.roleName, r.id]));
}

async function ensureAccountingDefaults(): Promise<void> {
  const [eqCount, loanCount, assetCount, spCount, cfCount] = await Promise.all([
    db.select({ value: count() }).from(equityTransactions),
    db.select({ value: count() }).from(loans),
    db.select({ value: count() }).from(fixedAssets),
    db.select({ value: count() }).from(supplierPayments),
    db.select({ value: count() }).from(cashFlowEntries),
  ]);

  const allBranches = await db.select().from(branches);
  if (allBranches.length === 0) return;

  const hqBranch =
    allBranches.find((b) => b.branchCode === 'WH-LUS' || b.branchType === 'WAREHOUSE') ||
    allBranches[0];
  const lusakaBranch =
    allBranches.find((b) => b.branchCode === 'LUS-01') || allBranches[1] || hqBranch;

  if ((eqCount[0]?.value ?? 0) === 0) {
    await db.insert(equityTransactions).values([
      {
        branchId: hqBranch.id,
        entryType: 'SHARE_CAPITAL',
        shareholderName: 'Innocent Lombe (Founder & Majority Shareholder)',
        amount: '120000.00',
        accountRail: 'Bank Transfer',
        referenceNumber: 'EQ-CAP-2026-001',
        notes: 'Initial paid-up ordinary share capital for INNOWEAR Fashion Collection Zambia',
        entryDate: '2026-11-01',
        createdBy: 'innowearfashioncollection.zy@gmail.com',
      },
      {
        branchId: lusakaBranch.id,
        entryType: 'CAPITAL_INJECTION',
        shareholderName: 'InnoWear Growth Partners Ltd',
        amount: '35000.00',
        accountRail: 'Bank Transfer',
        referenceNumber: 'EQ-INJ-2026-002',
        notes: 'Working capital injection for Copperbelt & Lusaka footwear and bags expansion',
        entryDate: '2026-11-18',
        createdBy: 'innowearfashioncollection.zy@gmail.com',
      },
      {
        branchId: hqBranch.id,
        entryType: 'DRAWINGS',
        shareholderName: 'Innocent Lombe',
        amount: '5500.00',
        accountRail: 'Bank Transfer',
        referenceNumber: 'EQ-DRW-2026-003',
        notes: 'Director interim monthly drawing',
        entryDate: '2026-12-05',
        createdBy: 'innowearfashioncollection.zy@gmail.com',
      },
    ]);
  }

  if ((loanCount[0]?.value ?? 0) === 0) {
    const [loan1, loan2] = await db
      .insert(loans)
      .values([
        {
          branchId: hqBranch.id,
          lenderName: 'Zanaco Commercial SME Facility',
          loanReference: 'LN-ZNC-2026-01',
          loanType: 'TERM_LOAN',
          principalAmount: '45000.00',
          interestRateAnnual: '18.50',
          outstandingBalance: '39000.00',
          monthlyInstallment: '2450.00',
          disbursementRail: 'Bank Transfer',
          disbursedDate: '2026-11-05',
          maturityDate: '2028-11-05',
          status: 'ACTIVE',
          notes: 'Boutique fit-out & central apparel warehouse working capital loan',
        },
        {
          branchId: lusakaBranch.id,
          lenderName: 'Stanbic Retail POS & Fleet Finance',
          loanReference: 'LN-STB-2026-02',
          loanType: 'ASSET_FINANCE',
          principalAmount: '25000.00',
          interestRateAnnual: '16.00',
          outstandingBalance: '22500.00',
          monthlyInstallment: '1480.00',
          disbursementRail: 'Bank Transfer',
          disbursedDate: '2026-11-20',
          maturityDate: '2028-05-20',
          status: 'ACTIVE',
          notes: 'Smart POS terminals & inter-branch delivery van asset finance',
        },
      ])
      .returning();

    await db.insert(loanRepayments).values([
      {
        loanId: loan1.id,
        principalPaid: '6000.00',
        interestPaid: '695.00',
        totalPaid: '6695.00',
        paymentRail: 'Bank Transfer',
        referenceNumber: 'LRP-ZNC-001',
        paidDate: '2026-12-05',
        recordedBy: 'innowearfashioncollection.zy@gmail.com',
      },
      {
        loanId: loan2.id,
        principalPaid: '2500.00',
        interestPaid: '335.00',
        totalPaid: '2835.00',
        paymentRail: 'Bank Transfer',
        referenceNumber: 'LRP-STB-001',
        paidDate: '2026-12-08',
        recordedBy: 'innowearfashioncollection.zy@gmail.com',
      },
    ]);
  }

  if ((assetCount[0]?.value ?? 0) === 0) {
    await db.insert(fixedAssets).values([
      {
        branchId: lusakaBranch.id,
        assetName: 'Boutique Display Racks, Mannequins & Glass Counters',
        category: 'Store Fixtures',
        purchaseCost: '28000.00',
        accumulatedDepreciation: '1200.00',
        paymentRail: 'Bank Transfer',
        acquiredDate: '2026-11-08',
        notes: 'Lusaka & Kitwe showroom merchandising displays',
      },
      {
        branchId: hqBranch.id,
        assetName: 'Smart POS Terminals, Thermal Printers & Barcode Scanners (6 Sets)',
        category: 'POS Hardware',
        purchaseCost: '18500.00',
        accumulatedDepreciation: '750.00',
        paymentRail: 'Bank Transfer',
        acquiredDate: '2026-11-10',
        notes: 'Branch checkout & mobile offline terminals',
      },
      {
        branchId: hqBranch.id,
        assetName: 'InnoWear Delivery Van (Lusaka-Copperbelt Logistics)',
        category: 'Delivery Vehicles',
        purchaseCost: '64000.00',
        accumulatedDepreciation: '2400.00',
        paymentRail: 'Bank Transfer',
        acquiredDate: '2026-11-15',
        notes: 'Stock replenishment & customer parcel delivery van',
      },
    ]);
  }

  if ((spCount[0]?.value ?? 0) === 0) {
    const receivedPos = await db
      .select()
      .from(purchases)
      .where(eq(purchases.status, 'received'));
    for (let i = 0; i < receivedPos.length; i++) {
      const po = receivedPos[i];
      await db.insert(supplierPayments).values({
        purchaseId: po.id,
        branchId: po.branchId,
        amount: po.totalAmount,
        paymentRail: i === 0 ? 'Bank Transfer' : 'MTN MoMo',
        referenceNumber: `SUP-PAY-${202601 + i}`,
        paidDate: '2026-12-04',
        recordedBy: 'innowearfashioncollection.zy@gmail.com',
        notes: `Settled supplier invoice for ${po.referenceNumber}`,
      });
    }
  }

  if ((cfCount[0]?.value ?? 0) === 0) {
    await db.insert(cashFlowEntries).values([
      {
        branchId: lusakaBranch.id,
        flowDirection: 'INFLOW',
        category: 'Till Float Opening',
        accountRail: 'Cash',
        amount: '4500.00',
        description: 'Physical petty cash & POS till opening reserve across branches',
        referenceNumber: 'CF-INIT-CASH',
        entryDate: '2026-12-01',
        recordedBy: 'innowearfashioncollection.zy@gmail.com',
      },
      {
        branchId: hqBranch.id,
        flowDirection: 'INFLOW',
        category: 'Mobile Money Float',
        accountRail: 'MTN MoMo',
        amount: '3200.00',
        description: 'Merchant MTN MoMo settlement wallet opening balance',
        referenceNumber: 'CF-INIT-MOMO',
        entryDate: '2026-12-01',
        recordedBy: 'innowearfashioncollection.zy@gmail.com',
      },
      {
        branchId: hqBranch.id,
        flowDirection: 'INFLOW',
        category: 'Mobile Money Float',
        accountRail: 'Airtel Money',
        amount: '2400.00',
        description: 'Merchant Airtel Money merchant wallet opening balance',
        referenceNumber: 'CF-INIT-AIRTEL',
        entryDate: '2026-12-01',
        recordedBy: 'innowearfashioncollection.zy@gmail.com',
      },
    ]);
  }
}

async function runSeed(): Promise<void> {
  await db
    .insert(securitySettings)
    .values({
      id: 1,
      openingTime: '08:00',
      closingTime: '21:00',
      isScheduledLockEnabled: true,
      adminOvernightAccess: true,
      customerStoreOpen24h: true,
      timezone: 'Africa/Lusaka',
      updatedBy: 'system',
    })
    .onConflictDoNothing();

  const roleMap = await ensureRolesExist();

  // Detect if previous grocery supermarket demo data is still present and migrate cleanly to InnoWear Fashion Collection
  const legacyGroceryProduct = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.barcode, '6009802100011'))
    .limit(1);

  const existingBranches = await db.select({ value: count() }).from(branches);
  const hasBranches = (existingBranches[0]?.value ?? 0) > 0;

  await ensureNotificationDefaults();

  if (hasBranches && legacyGroceryProduct.length === 0) {
    const existingAtt = await db.select({ value: count() }).from(staffAttendance);
    if ((existingAtt[0]?.value ?? 0) === 0) {
      const staffRows = await db.select().from(users);
      const todayCat = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
      for (let i = 0; i < staffRows.length; i++) {
        const u = staffRows[i];
        await db
          .insert(staffAttendance)
          .values({
            userId: u.id,
            branchId: u.branchId,
            attendanceDate: todayCat,
            status: i === 0 ? 'on_duty' : i % 2 === 0 ? 'completed' : 'on_duty',
            notes: 'Scheduled boutique shift (CAT)',
          })
          .onConflictDoNothing();
      }
    }
    await ensureFashionCatalogEnriched();
    await ensureAccountingDefaults();
    await seedInitialNotificationsIfEmpty();
    return;
  }

  console.log('Seeding INNOWEAR FASHION COLLECTION — Enterprise Business & Financial Dataset...');

  if (legacyGroceryProduct.length > 0) {
    console.log('Migrating grocery demo dataset to INNOWEAR Fashion Collection (Clothes, Shoes, Bags, Shorts, T-Shirts)...');
    await db.update(users).set({ branchId: null });
    await db.delete(notifications);
    await db.delete(dailyClosingReports);
    await db.delete(refunds);
    await db.delete(cashFlowEntries);
    await db.delete(supplierPayments);
    await db.delete(loanRepayments);
    await db.delete(loans);
    await db.delete(equityTransactions);
    await db.delete(fixedAssets);
    await db.delete(staffAttendance);
    await db.delete(auditLogs);
    await db.delete(reports);
    await db.delete(syncLogs);
    await db.delete(cashSessions);
    await db.delete(deliveries);
    await db.delete(payments);
    await db.delete(orderItems);
    await db.delete(orders);
    await db.delete(stockMovements);
    await db.delete(goodsReceipts);
    await db.delete(purchaseItems);
    await db.delete(purchases);
    await db.delete(suppliers);
    await db.delete(expenses);
    await db.delete(inventory);
    await db.delete(productBarcodes);
    await db.delete(productVariants);
    await db.delete(products);
    await db.delete(categories);
    await db.delete(customers);
    await db.delete(branches);
  }

  // 1. InnoWear Branches & Central Distribution Warehouse
  const insertedBranches = await db
    .insert(branches)
    .values([
      {
        branchName: 'Central Warehouse & HQ',
        branchCode: 'WH-LUS',
        branchType: 'WAREHOUSE',
        city: 'Lusaka',
        address: 'Plot 412 Cairo Road Business Hub, Lusaka',
        phone: '+260 211 240 800',
        monthlySalesTarget: '90000.00',
        monthlyProfitTarget: '28000.00',
        customerTarget: 320,
      },
      {
        branchName: 'Lusaka Flagship Boutique',
        branchCode: 'LUS-01',
        branchType: 'STORE',
        city: 'Lusaka',
        address: 'EastPark Mall Arcade, Lusaka',
        phone: '+260 211 228 450',
        monthlySalesTarget: '85000.00',
        monthlyProfitTarget: '26500.00',
        customerTarget: 550,
      },
      {
        branchName: 'Kitwe Copperbelt Store',
        branchCode: 'KWE-01',
        branchType: 'STORE',
        city: 'Kitwe',
        address: 'Mukuba Mall Fashion Wing, Kitwe',
        phone: '+260 212 224 910',
        monthlySalesTarget: '68000.00',
        monthlyProfitTarget: '21000.00',
        customerTarget: 420,
      },
      {
        branchName: 'Ndola Main Store',
        branchCode: 'NDL-01',
        branchType: 'STORE',
        city: 'Ndola',
        address: 'Jacaranda Mall, Ndola',
        phone: '+260 212 612 330',
        monthlySalesTarget: '52000.00',
        monthlyProfitTarget: '16000.00',
        customerTarget: 340,
      },
      {
        branchName: 'Kasama Fashion Outlet',
        branchCode: 'KAS-01',
        branchType: 'STORE',
        city: 'Kasama',
        address: 'Independence Avenue Centre, Kasama',
        phone: '+260 214 221 780',
        monthlySalesTarget: '36000.00',
        monthlyProfitTarget: '11500.00',
        customerTarget: 240,
      },
    ])
    .returning();

  const branchMap = new Map(insertedBranches.map((b) => [b.branchCode, b]));
  const warehouse = branchMap.get('WH-LUS')!;
  const lusaka = branchMap.get('LUS-01')!;
  const kitwe = branchMap.get('KWE-01')!;
  const ndola = branchMap.get('NDL-01')!;
  const kasama = branchMap.get('KAS-01')!;

  const existingUsers = await db.select().from(users);
  for (const u of existingUsers) {
    if (!u.uid.startsWith('seed-')) {
      await db.update(users).set({ branchId: warehouse.id }).where(eq(users.id, u.id));
    }
  }

  // 2. Seeded Staff & Cashier Accounts
  const seedStaffSpecs = [
    {
      uid: 'seed-director-hq',
      branchId: warehouse.id,
      roleId: roleMap.get('admin')!,
      fullName: 'Innocent Lombe',
      email: 'director@innowear.zm',
    },
    {
      uid: 'seed-manager-lusaka',
      branchId: lusaka.id,
      roleId: roleMap.get('manager')!,
      fullName: 'Mutale Chanda',
      email: 'mutale.chanda@innowear.zm',
    },
    {
      uid: 'seed-manager-kitwe',
      branchId: kitwe.id,
      roleId: roleMap.get('manager')!,
      fullName: 'Mwamba Bwalya',
      email: 'mwamba.bwalya@innowear.zm',
    },
    {
      uid: 'seed-cashier-lusaka',
      branchId: lusaka.id,
      roleId: roleMap.get('cashier')!,
      fullName: 'Chisomo Phiri',
      email: 'chisomo.phiri@innowear.zm',
    },
    {
      uid: 'seed-cashier-ndola',
      branchId: ndola.id,
      roleId: roleMap.get('cashier')!,
      fullName: 'Luyando Tembo',
      email: 'luyando.tembo@innowear.zm',
    },
  ];

  const insertedStaff = [];
  for (const spec of seedStaffSpecs) {
    const [row] = await db
      .insert(users)
      .values(spec)
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          branchId: spec.branchId,
          roleId: spec.roleId,
          fullName: spec.fullName,
        },
      })
      .returning();
    insertedStaff.push(row);
  }

  const seedAdmin = insertedStaff[0];
  const seedCashier = insertedStaff[3];

  const todayCat = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
  for (let i = 0; i < insertedStaff.length; i++) {
    await db
      .insert(staffAttendance)
      .values({
        userId: insertedStaff[i].id,
        branchId: insertedStaff[i].branchId,
        attendanceDate: todayCat,
        status: i % 3 === 2 ? 'completed' : 'on_duty',
        notes: 'Scheduled boutique & warehouse shift (CAT)',
      })
      .onConflictDoNothing();
  }

  // 3. Fashion Categories (Clothes, Shoes, Bags, Shorts, T-Shirts, Dresses & Trousers)
  const insertedCategories = await db
    .insert(categories)
    .values([
      {
        categoryName: 'T-Shirts & Tops',
        description: 'Premium cotton crew-neck t-shirts, polos, and everyday tops',
      },
      {
        categoryName: 'Clothes & Shirts',
        description: 'Executive smart shirts, denim jackets, and tailored outerwear',
      },
      {
        categoryName: 'Shorts & Trousers',
        description: 'Tailored chino shorts, casual summer shorts, and pleated trousers',
      },
      {
        categoryName: 'Dresses & Suits',
        description: 'Signature occasion dresses, wrap dresses, and smart ensembles',
      },
      {
        categoryName: 'Shoes & Footwear',
        description: 'Leather sneakers, formal loafers, and everyday lifestyle footwear',
      },
      {
        categoryName: 'Bags & Accessories',
        description: 'Structured leather tote handbags, crossbody bags, and travel bags',
      },
    ])
    .returning();

  const catMap = new Map(insertedCategories.map((c) => [c.categoryName, c.id]));

  // 4. Fashion Products (Men's & Women's Clothes, Shoes, Bags, Shorts, T-Shirts, Dresses, Trousers)
  const insertedProducts = await db
    .insert(products)
    .values([
      {
        categoryId: catMap.get('T-Shirts & Tops')!,
        department: 'Unisex',
        productName: 'Essential Cotton Crew T-Shirt',
        sku: 'INN-TSH-001',
        brand: 'InnoWear Essentials',
        description:
          'Heavyweight 240gsm combed cotton crew-neck t-shirt tailored for breathable everyday wear.',
        barcode: '6009803100011',
        qrCode: 'INN-QR-TSH01',
        taxRate: '16.00',
        unit: 'EACH',
        purchasePrice: '140.00',
        sellingPrice: '260.00',
        imageUrl: '/src/assets/images/product_mens_tshirt_1797270817627.jpg',
      },
      {
        categoryId: catMap.get('Clothes & Shirts')!,
        department: 'Men',
        productName: 'Executive Oxford Smart Shirt',
        sku: 'INN-SHT-002',
        brand: 'InnoWear Tailored',
        description:
          'Crisp woven Oxford button-down shirt cut for boardroom meetings and smart casual evenings.',
        barcode: '6009803100028',
        qrCode: 'INN-QR-SHT02',
        taxRate: '16.00',
        unit: 'EACH',
        purchasePrice: '260.00',
        sellingPrice: '480.00',
        imageUrl: '/src/assets/images/product_smart_shirt_1797270816771.jpg',
      },
      {
        categoryId: catMap.get('Clothes & Shirts')!,
        department: 'Unisex',
        productName: 'Indigo Selvedge Denim Jacket',
        sku: 'INN-JKT-003',
        brand: 'InnoWear Studio',
        description:
          'Structured indigo washed denim jacket with brass hardware and twin chest pockets.',
        barcode: '6009803100035',
        qrCode: 'INN-QR-JKT03',
        taxRate: '16.00',
        unit: 'EACH',
        purchasePrice: '420.00',
        sellingPrice: '780.00',
        imageUrl: '/src/assets/images/product_denim_jacket_1797270817909.jpg',
      },
      {
        categoryId: catMap.get('Shorts & Trousers')!,
        department: 'Men',
        productName: 'Tailored Cotton Chino Shorts',
        sku: 'INN-SHR-004',
        brand: 'InnoWear Casual',
        description:
          'Knee-length stretch cotton twill shorts in olive and navy for warm Zambian afternoons.',
        barcode: '6009803100042',
        qrCode: 'INN-QR-SHR04',
        taxRate: '16.00',
        unit: 'EACH',
        purchasePrice: '185.00',
        sellingPrice: '340.00',
        imageUrl: '/src/assets/images/product_tailored_shorts_1797357825741.jpg',
      },
      {
        categoryId: catMap.get('Shorts & Trousers')!,
        department: 'Men',
        productName: 'Pleated Tailored Dress Trousers',
        sku: 'INN-TRS-005',
        brand: 'InnoWear Tailored',
        description:
          'Tapered charcoal wool-blend trousers with crisp front pleats and reinforced waistband.',
        barcode: '6009803100059',
        qrCode: 'INN-QR-TRS05',
        taxRate: '16.00',
        unit: 'EACH',
        purchasePrice: '310.00',
        sellingPrice: '560.00',
        imageUrl: '/src/assets/images/product_tailored_trousers_1797270818165.jpg',
      },
      {
        categoryId: catMap.get('Dresses & Suits')!,
        department: 'Women',
        productName: 'Signature Midi Wrap Dress',
        sku: 'INN-DRS-006',
        brand: 'InnoWear Atelier',
        description:
          'Flowing tailored midi wrap dress crafted from breathable linen-viscose fabric.',
        barcode: '6009803100066',
        qrCode: 'INN-QR-DRS06',
        taxRate: '16.00',
        unit: 'EACH',
        purchasePrice: '360.00',
        sellingPrice: '690.00',
        imageUrl: '/src/assets/images/product_womens_dress_1797270816543.jpg',
      },
      {
        categoryId: catMap.get('Shoes & Footwear')!,
        department: 'Men',
        productName: 'Urban Leather Sneakers & Loafers',
        sku: 'INN-SHO-007',
        brand: 'InnoWear Footwear',
        description:
          'Full-grain calfskin court sneakers and hand-stitched penny loafers with cushioned soles.',
        barcode: '6009803100073',
        qrCode: 'INN-QR-SHO07',
        taxRate: '16.00',
        unit: 'PAIR',
        purchasePrice: '480.00',
        sellingPrice: '890.00',
        imageUrl: '/src/assets/images/product_fashion_shoes_1797357825929.jpg',
      },
      {
        categoryId: catMap.get('Bags & Accessories')!,
        department: 'Women',
        productName: 'Structured Leather Tote & Crossbody Bag',
        sku: 'INN-BAG-008',
        brand: 'InnoWear Leatherworks',
        description:
          'Pebbled black leather tote handbag with gold clasp hardware and detachable crossbody strap.',
        barcode: '6009803100080',
        qrCode: 'INN-QR-BAG08',
        taxRate: '16.00',
        unit: 'EACH',
        purchasePrice: '520.00',
        sellingPrice: '950.00',
        imageUrl: '/src/assets/images/product_leather_bag_1797357827915.jpg',
      },
    ])
    .returning();

  const prodMap = new Map(insertedProducts.map((p) => [p.barcode!, p]));

  await db.insert(productBarcodes).values([
    { productId: prodMap.get('6009803100011')!.id, barcode: '6009803100011', label: 'Primary Hangtag EAN-13' },
    { productId: prodMap.get('6009803100011')!.id, barcode: '6009803900010', label: 'Wholesale Carton 12-Pack' },
    { productId: prodMap.get('6009803100028')!.id, barcode: '6009803100028', label: 'Shirt Hangtag EAN-13' },
    { productId: prodMap.get('6009803100035')!.id, barcode: '6009803100035', label: 'Denim Tag EAN-13' },
    { productId: prodMap.get('6009803100042')!.id, barcode: '6009803100042', label: 'Shorts Hangtag EAN-13' },
    { productId: prodMap.get('6009803100059')!.id, barcode: '6009803100059', label: 'Trousers Tag EAN-13' },
    { productId: prodMap.get('6009803100066')!.id, barcode: '6009803100066', label: 'Dress Boutique Tag' },
    { productId: prodMap.get('6009803100073')!.id, barcode: '6009803100073', label: 'Shoebox Barcode' },
    { productId: prodMap.get('6009803100080')!.id, barcode: '6009803100080', label: 'Handbag Dustbag Tag' },
  ]);

  // 5. Fashion Variants (Sizes & Colours)
  const variantSpecs = [
    { barcode: '6009803100011', size: 'L', colour: 'Obsidian Black', sku: 'INN-TSH-L-BLK' },
    { barcode: '6009803100011', size: 'M', colour: 'Pure White', sku: 'INN-TSH-M-WHT' },
    { barcode: '6009803100028', size: 'L', colour: 'Crisp White', sku: 'INN-SHT-L-WHT' },
    { barcode: '6009803100035', size: 'M', colour: 'Classic Indigo', sku: 'INN-JKT-M-IND' },
    { barcode: '6009803100042', size: '32', colour: 'Olive / Navy', sku: 'INN-SHR-32-OLV' },
    { barcode: '6009803100059', size: '32', colour: 'Charcoal', sku: 'INN-TRS-32-CHR' },
    { barcode: '6009803100066', size: 'M', colour: 'Emerald', sku: 'INN-DRS-M-EMR' },
    { barcode: '6009803100073', size: 'EU 42', colour: 'White / Espresso', sku: 'INN-SHO-42-ESP' },
    { barcode: '6009803100080', size: 'One Size', colour: 'Black Gold', sku: 'INN-BAG-OS-BLK' },
  ];

  const insertedVariants = await db
    .insert(productVariants)
    .values(
      variantSpecs.map((v) => ({
        productId: prodMap.get(v.barcode)!.id,
        size: v.size,
        colour: v.colour,
        sku: v.sku,
      }))
    )
    .returning();

  const variantBySku = new Map(insertedVariants.map((v) => [v.sku, v]));

  // 6. Branch & Warehouse Inventory Matrix
  const inventoryRows: Array<{
    branchId: string;
    variantId: string;
    quantity: number;
    reorderLevel: number;
  }> = [];

  for (const branch of insertedBranches) {
    for (let idx = 0; idx < insertedVariants.length; idx++) {
      const variant = insertedVariants[idx];
      let qty = 22;
      let reorder = 8;
      if (branch.branchCode === 'WH-LUS') {
        qty = 95 + (idx % 4) * 20;
        reorder = 25;
      } else if (branch.branchCode === 'LUS-01') {
        qty = idx === 7 ? 4 : 26 + (idx % 3) * 8;
        reorder = 8;
      } else if (branch.branchCode === 'KWE-01') {
        qty = idx === 4 || idx === 8 ? 3 : 18 + (idx % 3) * 6;
        reorder = 6;
      } else if (branch.branchCode === 'NDL-01') {
        qty = idx === 2 ? 3 : 15 + (idx % 3) * 5;
        reorder = 6;
      } else if (branch.branchCode === 'KAS-01') {
        qty = idx === 0 || idx === 6 ? 2 : 12 + (idx % 2) * 4;
        reorder = 5;
      }
      inventoryRows.push({
        branchId: branch.id,
        variantId: variant.id,
        quantity: qty,
        reorderLevel: reorder,
      });
    }
  }
  await db.insert(inventory).values(inventoryRows);

  // 7. Fashion Suppliers, Purchase Orders, PO Line Items & Goods Receipts
  const [sup1, sup2, sup3, sup4] = await db
    .insert(suppliers)
    .values([
      {
        supplierName: 'Lusaka Textile & Apparel Co.',
        contactPerson: 'Benson Tembo',
        category: 'T-Shirts, Shirts & Clothes',
        phone: '+260 211 334 900',
        email: 'supply@lusakatextile.co.zm',
        address: 'Cairo Road North, Lusaka',
        leadTimeDays: 3,
      },
      {
        supplierName: 'Copperbelt Footwear Distributors',
        contactPerson: 'Grace Mwansa',
        category: 'Shoes & Sneakers',
        phone: '+260 212 369 000',
        email: 'wholesale@cbfootwear.co.zm',
        address: 'President Avenue, Ndola / Kitwe',
        leadTimeDays: 4,
      },
      {
        supplierName: 'Zambezi Leather & Bags Atelier',
        contactPerson: 'Patrick Banda',
        category: 'Handbags & Accessories',
        phone: '+260 977 880 120',
        email: 'orders@zambezileather.co.zm',
        address: 'Leopards Hill Road, Lusaka',
        leadTimeDays: 5,
      },
      {
        supplierName: 'Southern Denim & Shorts House',
        contactPerson: 'Miriam Zulu',
        category: 'Shorts, Trousers & Denim',
        phone: '+260 211 287 500',
        email: 'trade@southerndenim.co.zm',
        address: 'Mukwa Road Heavy Industrial, Lusaka',
        leadTimeDays: 4,
      },
    ])
    .returning();

  const [po1, po2, po3] = await db
    .insert(purchases)
    .values([
      {
        supplierId: sup1.id,
        branchId: warehouse.id,
        referenceNumber: 'PO-2026-001',
        totalAmount: '21800.00',
        status: 'received',
      },
      {
        supplierId: sup2.id,
        branchId: lusaka.id,
        referenceNumber: 'PO-2026-002',
        totalAmount: '19600.00',
        status: 'received',
      },
      {
        supplierId: sup4.id,
        branchId: warehouse.id,
        referenceNumber: 'PO-2026-003',
        totalAmount: '11500.00',
        status: 'ordered',
      },
    ])
    .returning();

  await db.insert(purchaseItems).values([
    {
      purchaseId: po1.id,
      variantId: variantBySku.get('INN-TSH-L-BLK')!.id,
      quantity: 100,
      unitCost: '140.00',
      lineTotal: '14000.00',
    },
    {
      purchaseId: po1.id,
      variantId: variantBySku.get('INN-SHT-L-WHT')!.id,
      quantity: 30,
      unitCost: '260.00',
      lineTotal: '7800.00',
    },
    {
      purchaseId: po2.id,
      variantId: variantBySku.get('INN-SHO-42-ESP')!.id,
      quantity: 25,
      unitCost: '480.00',
      lineTotal: '12000.00',
    },
    {
      purchaseId: po2.id,
      variantId: variantBySku.get('INN-BAG-OS-BLK')!.id,
      quantity: 15,
      unitCost: '520.00',
      lineTotal: '7800.00',
    },
    {
      purchaseId: po3.id,
      variantId: variantBySku.get('INN-SHR-32-OLV')!.id,
      quantity: 40,
      unitCost: '185.00',
      lineTotal: '7400.00',
    },
    {
      purchaseId: po3.id,
      variantId: variantBySku.get('INN-TRS-32-CHR')!.id,
      quantity: 13,
      unitCost: '310.00',
      lineTotal: '4030.00',
    },
  ]);

  await db.insert(goodsReceipts).values([
    {
      purchaseId: po1.id,
      branchId: warehouse.id,
      receiptNumber: 'GRN-2026-001',
      receivedBy: seedAdmin.email,
      notes: 'T-shirts & Oxford shirts batch quality checked and tagged.',
      status: 'RECEIVED',
    },
    {
      purchaseId: po2.id,
      branchId: lusaka.id,
      receiptNumber: 'GRN-2026-002',
      receivedBy: 'mutale.chanda@innowear.zm',
      notes: 'Footwear & leather tote handbags unpacked into flagship store.',
      status: 'RECEIVED',
    },
  ]);

  // 8. Customers (including credit/deposit customer balance so debt collection works live)
  const insertedCustomers = await db
    .insert(customers)
    .values([
      {
        fullName: 'Kelvin Banda',
        phone: '+260 977 412 890',
        email: 'kelvin.banda@example.zm',
        address: 'Plot 14B Kabulonga Road, Lusaka',
        city: 'Lusaka',
      },
      {
        fullName: 'Natasha Lungu',
        phone: '+260 966 301 552',
        email: 'natasha.lungu@example.zm',
        address: 'Plot 88 Woodlands Extension, Lusaka',
        city: 'Lusaka',
      },
      {
        fullName: 'Dalitso Zulu',
        phone: '+260 955 782 119',
        email: 'dalitso.zulu@example.zm',
        address: 'Riverside Drive, Kitwe',
        city: 'Kitwe',
      },
      {
        fullName: 'Thandiwe Mulenga',
        phone: '+260 979 204 610',
        email: 'thandiwe.m@example.zm',
        address: 'Milima Road, Kasama',
        city: 'Kasama',
      },
    ])
    .returning();

  // 9. Fashion POS & Online Orders (REC-1001 .. REC-1004)
  const seedOrdersData = [
    {
      orderNumber: 'REC-1001',
      customer: insertedCustomers[0],
      branch: lusaka,
      channel: 'pos',
      orderStatus: 'delivered',
      items: [
        { sku: 'INN-TSH-L-BLK', qty: 2, unitPrice: '260.00' },
        { sku: 'INN-SHR-32-OLV', qty: 1, unitPrice: '340.00' },
        { sku: 'INN-SHO-42-ESP', qty: 1, unitPrice: '890.00' },
      ],
      paymentMethod: 'Cash',
      paymentRef: 'CASH-LUS-1001',
      paymentStatus: 'paid',
      providerConfirmed: true,
      providerStatus: 'CONFIRMED',
      partialRatio: 1,
      deliveryStatus: 'delivered',
    },
    {
      orderNumber: 'REC-1002',
      customer: insertedCustomers[1],
      branch: lusaka,
      channel: 'online',
      orderStatus: 'processing',
      items: [
        { sku: 'INN-DRS-M-EMR', qty: 1, unitPrice: '690.00' },
        { sku: 'INN-BAG-OS-BLK', qty: 1, unitPrice: '950.00' },
      ],
      paymentMethod: 'MTN MoMo',
      paymentRef: 'MOMO-8841209',
      paymentStatus: 'paid',
      providerConfirmed: true,
      providerStatus: 'CONFIRMED',
      partialRatio: 1,
      deliveryStatus: 'packed',
    },
    {
      orderNumber: 'REC-1003',
      customer: insertedCustomers[2],
      branch: kitwe,
      channel: 'pos',
      orderStatus: 'processing',
      items: [
        { sku: 'INN-SHT-L-WHT', qty: 2, unitPrice: '480.00' },
        { sku: 'INN-TRS-32-CHR', qty: 1, unitPrice: '560.00' },
        { sku: 'INN-JKT-M-IND', qty: 1, unitPrice: '780.00' },
      ],
      paymentMethod: 'Card',
      paymentRef: 'POS-990211',
      paymentStatus: 'deposit',
      providerConfirmed: true,
      providerStatus: 'CONFIRMED',
      partialRatio: 0.5,
      deliveryStatus: 'packed',
    },
    {
      orderNumber: 'REC-1004',
      customer: insertedCustomers[3],
      branch: kasama,
      channel: 'mobile_offline',
      orderStatus: 'pending',
      items: [
        { sku: 'INN-TSH-M-WHT', qty: 2, unitPrice: '260.00' },
        { sku: 'INN-SHR-32-OLV', qty: 1, unitPrice: '340.00' },
      ],
      paymentMethod: 'Airtel Money',
      paymentRef: 'AIR-PENDING-1004',
      paymentStatus: 'pending',
      providerConfirmed: false,
      providerStatus: 'PENDING_CONFIRMATION',
      partialRatio: 0,
      deliveryStatus: 'pending',
    },
  ];

  for (const ord of seedOrdersData) {
    const total = ord.items.reduce(
      (sum, item) => sum + Number(item.unitPrice) * item.qty,
      0
    );
    const amountPaid = ord.providerConfirmed ? Math.round(total * ord.partialRatio) : 0;

    const [createdOrder] = await db
      .insert(orders)
      .values({
        customerId: ord.customer.id,
        branchId: ord.branch.id,
        orderNumber: ord.orderNumber,
        channel: ord.channel,
        orderStatus: ord.orderStatus,
        discountAmount: '0.00',
        totalAmount: total.toFixed(2),
        amountPaid: amountPaid.toFixed(2),
        clientSyncId: `seed-${ord.orderNumber}`,
      })
      .returning();

    for (const item of ord.items) {
      const variant = variantBySku.get(item.sku)!;
      await db.insert(orderItems).values({
        orderId: createdOrder.id,
        variantId: variant.id,
        quantity: item.qty,
        unitPrice: item.unitPrice,
        subtotal: (Number(item.unitPrice) * item.qty).toFixed(2),
      });

      await db.insert(stockMovements).values({
        branchId: ord.branch.id,
        variantId: variant.id,
        userId: seedCashier.id,
        actorEmail: seedCashier.email,
        movementType: 'sale',
        quantity: -item.qty,
        reason: `Fashion Sale (${ord.channel})`,
        referenceNumber: ord.orderNumber,
        notes: `Receipt ${ord.orderNumber}`,
      });
    }

    await db.insert(payments).values({
      orderId: createdOrder.id,
      paymentMethod: ord.paymentMethod,
      amount: (ord.providerConfirmed ? amountPaid : total).toFixed(2),
      referenceNumber: ord.paymentRef,
      paymentStatus: ord.paymentStatus,
      providerConfirmed: ord.providerConfirmed,
      providerStatus: ord.providerStatus,
      confirmedAt: ord.providerConfirmed ? new Date() : null,
    });

    await db.insert(deliveries).values({
      orderId: createdOrder.id,
      deliveryAddress: ord.customer.address || 'Boutique Counter Collection',
      deliveryCity: ord.customer.city || ord.branch.city,
      deliveryStatus: ord.deliveryStatus,
      trackingNumber: `TRK-${ord.orderNumber}`,
    });
  }

  // 10. Cashier Cash Sessions
  await db.insert(cashSessions).values([
    {
      branchId: lusaka.id,
      cashierId: seedCashier.id,
      cashierName: seedCashier.fullName,
      openingFloat: '1000.00',
      expectedCash: '2750.00',
      status: 'OPEN',
      notes: 'Till #1 active Lusaka Flagship shift',
    },
    {
      branchId: kitwe.id,
      cashierId: insertedStaff[2].id,
      cashierName: insertedStaff[2].fullName,
      openingFloat: '800.00',
      expectedCash: '1950.00',
      countedCash: '1950.00',
      variance: '0.00',
      status: 'CLOSED',
      notes: 'Yesterday close reconciled with zero variance',
      closedAt: new Date(Date.now() - 12 * 60 * 60 * 1000),
    },
  ]);

  // 11. Offline Sync Logs
  await db.insert(syncLogs).values([
    {
      branchId: kasama.id,
      clientSyncId: 'seed-REC-1004',
      deviceLabel: 'Kasama Outlet Till #2 (Android Offline)',
      recordsCount: 1,
      status: 'SYNCED',
      notes: 'Offline apparel sale synchronized; Airtel Money awaiting provider confirmation.',
    },
  ]);

  // 12. Operating Expenses
  await db.insert(expenses).values([
    {
      branchId: warehouse.id,
      category: 'Rent',
      description: 'Cairo Road Central Warehouse & HQ Office Lease',
      amount: '4500.00',
      expenseDate: '2026-12-02',
    },
    {
      branchId: lusaka.id,
      category: 'Rent',
      description: 'EastPark Mall Boutique Showroom Rent & Security',
      amount: '3800.00',
      expenseDate: '2026-12-03',
    },
    {
      branchId: kitwe.id,
      category: 'Logistics',
      description: 'Copperbelt Inter-Branch Apparel Dispatch & Fuel',
      amount: '980.00',
      expenseDate: '2026-12-09',
    },
    {
      branchId: kasama.id,
      category: 'Utilities',
      description: 'Kasama Outlet ZESCO, Packaging Bags & POS Connectivity',
      amount: '620.00',
      expenseDate: '2026-12-11',
    },
  ]);

  // 13. Accounting Defaults (Shareholders' Funds, Loans, Fixed Assets, Supplier Payments, Cash Float)
  await ensureAccountingDefaults();

  // 14. Initial Report & Audit Log
  await db.insert(reports).values({
    branchId: warehouse.id,
    reportType: 'branch_comparison',
    title: 'INNOWEAR Fashion Collection Opening Financial Snapshot',
    generatedBy: seedAdmin.email,
    summaryJson: {
      branchesCovered: 5,
      skuCount: 8,
      notes: 'Clothes, Shoes, Bags, Shorts, T-Shirts, Dresses & Trousers across Lusaka, Kitwe, Ndola & Kasama.',
    },
  });

  await db.insert(auditLogs).values({
    userId: seedAdmin.id,
    userEmail: seedAdmin.email,
    action: 'INNOWEAR_SYSTEM_INITIALIZED',
    entityType: 'branches',
    entityId: warehouse.id,
    details: 'Initialized INNOWEAR Fashion Collection database: Clothes, Shoes, Bags, Shorts, T-Shirts, Capital, Loans, Fixed Assets & Cash Flow.',
  });

  await ensureFashionCatalogEnriched();
  await seedInitialNotificationsIfEmpty();

  console.log('Seeded INNOWEAR Fashion Collection PostgreSQL dataset.');
}

async function ensureFashionCatalogEnriched(): Promise<void> {
  const allBranches = await db.select().from(branches);
  const allCategories = await db.select().from(categories);
  if (allBranches.length === 0 || allCategories.length === 0) return;

  const catByName = new Map(allCategories.map((c) => [c.categoryName, c.id]));

  // Ensure existing 8 products carry accurate Men's / Women's / Unisex department tags
  const deptByBarcode: Record<string, 'Men' | 'Women' | 'Unisex'> = {
    '6009803100011': 'Unisex',
    '6009803100028': 'Men',
    '6009803100035': 'Unisex',
    '6009803100042': 'Men',
    '6009803100059': 'Men',
    '6009803100066': 'Women',
    '6009803100073': 'Men',
    '6009803100080': 'Women',
  };
  for (const [barcode, dept] of Object.entries(deptByBarcode)) {
    await db
      .update(products)
      .set({ department: dept })
      .where(eq(products.barcode, barcode));
  }

  // Upsert 4 additional Women's & Men's fashion pieces so both departments have rich offerings
  const extraProducts = [
    {
      categoryId: catByName.get('Dresses & Suits') ?? allCategories[0].id,
      department: 'Women',
      productName: 'Tailored Linen Blazer & Trouser Suit',
      sku: 'INN-SUIT-009',
      brand: 'InnoWear Atelier',
      description:
        'Relaxed warm-beige linen blazer paired with tailored high-waist trousers for executive and evening polish.',
      barcode: '6009803100097',
      qrCode: 'INN-QR-SUIT09',
      taxRate: '16.00',
      unit: 'SET',
      purchasePrice: '690.00',
      sellingPrice: '1280.00',
      imageUrl: '/src/assets/images/product_womens_blazer_suit_1797358913825.jpg',
    },
    {
      categoryId: catByName.get('T-Shirts & Tops') ?? allCategories[0].id,
      department: 'Women',
      productName: 'Ivory Silk-Cotton Relaxed Blouse',
      sku: 'INN-BLS-010',
      brand: 'InnoWear Atelier',
      description:
        'Breathable ivory silk-cotton collared blouse with soft drape for workwear and weekend styling.',
      barcode: '6009803100103',
      qrCode: 'INN-QR-BLS10',
      taxRate: '16.00',
      unit: 'EACH',
      purchasePrice: '220.00',
      sellingPrice: '420.00',
      imageUrl: '/src/assets/images/product_womens_blouse_top_1797358914932.jpg',
    },
    {
      categoryId: catByName.get('T-Shirts & Tops') ?? allCategories[0].id,
      department: 'Men',
      productName: 'Classic Piqué Knit Polo Shirt',
      sku: 'INN-PLO-011',
      brand: 'InnoWear Essentials',
      description:
        'Burgundy and navy contrast-collar cotton piqué polo tailored for breathable smart-casual comfort.',
      barcode: '6009803100110',
      qrCode: 'INN-QR-PLO11',
      taxRate: '16.00',
      unit: 'EACH',
      purchasePrice: '190.00',
      sellingPrice: '360.00',
      imageUrl: '/src/assets/images/product_mens_polo_shirt_1797358914931.jpg',
    },
    {
      categoryId: catByName.get('Shoes & Footwear') ?? allCategories[0].id,
      department: 'Women',
      productName: 'Tan Leather Block-Heel Sandals & Mules',
      sku: 'INN-HEL-012',
      brand: 'InnoWear Footwear',
      description:
        'Supple tan calfskin block-heel sandals and slip-on dress mules crafted for all-day elegance.',
      barcode: '6009803100127',
      qrCode: 'INN-QR-HEL12',
      taxRate: '16.00',
      unit: 'PAIR',
      purchasePrice: '430.00',
      sellingPrice: '790.00',
      imageUrl: '/src/assets/images/product_womens_heels_sandals_1797358915771.jpg',
    },
  ];

  for (const ep of extraProducts) {
    await db.insert(products).values(ep).onConflictDoNothing({ target: products.barcode });
  }

  const allProducts = await db.select().from(products);
  const productByBarcode = new Map(allProducts.filter((p) => p.barcode).map((p) => [p.barcode!, p]));

  for (const ep of extraProducts) {
    const prod = productByBarcode.get(ep.barcode);
    if (prod) {
      await db
        .insert(productBarcodes)
        .values({ productId: prod.id, barcode: ep.barcode, label: 'Primary Hangtag EAN-13' })
        .onConflictDoNothing({ target: productBarcodes.barcode });
    }
  }

  // Ensure every fashion item offers multiple customer sizes across clothes, shorts, and footwear
  const desiredVariants: Array<{ barcode: string; size: string; colour: string; sku: string }> = [
    { barcode: '6009803100011', size: 'S', colour: 'Pure White', sku: 'INN-TSH-S-WHT' },
    { barcode: '6009803100011', size: 'XL', colour: 'Obsidian Black', sku: 'INN-TSH-XL-BLK' },
    { barcode: '6009803100028', size: 'M', colour: 'Sky Blue', sku: 'INN-SHT-M-BLU' },
    { barcode: '6009803100028', size: 'XL', colour: 'Crisp White', sku: 'INN-SHT-XL-WHT' },
    { barcode: '6009803100035', size: 'L', colour: 'Classic Indigo', sku: 'INN-JKT-L-IND' },
    { barcode: '6009803100035', size: 'XL', colour: 'Washed Slate', sku: 'INN-JKT-XL-SLT' },
    { barcode: '6009803100042', size: '30', colour: 'Sand Khaki', sku: 'INN-SHR-30-KHK' },
    { barcode: '6009803100042', size: '34', colour: 'Navy Twill', sku: 'INN-SHR-34-NVY' },
    { barcode: '6009803100059', size: '30', colour: 'Charcoal', sku: 'INN-TRS-30-CHR' },
    { barcode: '6009803100059', size: '34', colour: 'Midnight Navy', sku: 'INN-TRS-34-NVY' },
    { barcode: '6009803100066', size: 'S', colour: 'Emerald', sku: 'INN-DRS-S-EMR' },
    { barcode: '6009803100066', size: 'L', colour: 'Terracotta Rose', sku: 'INN-DRS-L-TER' },
    { barcode: '6009803100073', size: 'EU 41', colour: 'Pure White', sku: 'INN-SHO-41-WHT' },
    { barcode: '6009803100073', size: 'EU 43', colour: 'Espresso Brown', sku: 'INN-SHO-43-ESP' },
    { barcode: '6009803100080', size: 'One Size', colour: 'Espresso Tan', sku: 'INN-BAG-OS-TAN' },
    { barcode: '6009803100097', size: 'S', colour: 'Warm Beige', sku: 'INN-SUIT-S-BGE' },
    { barcode: '6009803100097', size: 'M', colour: 'Warm Beige', sku: 'INN-SUIT-M-BGE' },
    { barcode: '6009803100097', size: 'L', colour: 'Warm Beige', sku: 'INN-SUIT-L-BGE' },
    { barcode: '6009803100103', size: 'S', colour: 'Ivory Silk', sku: 'INN-BLS-S-IVR' },
    { barcode: '6009803100103', size: 'M', colour: 'Ivory Silk', sku: 'INN-BLS-M-IVR' },
    { barcode: '6009803100103', size: 'L', colour: 'Champagne', sku: 'INN-BLS-L-CHM' },
    { barcode: '6009803100110', size: 'M', colour: 'Burgundy / Navy', sku: 'INN-PLO-M-BRG' },
    { barcode: '6009803100110', size: 'L', colour: 'Burgundy / Navy', sku: 'INN-PLO-L-BRG' },
    { barcode: '6009803100110', size: 'XL', colour: 'Navy Blue', sku: 'INN-PLO-XL-NVY' },
    { barcode: '6009803100127', size: 'EU 38', colour: 'Tan Leather', sku: 'INN-HEL-38-TAN' },
    { barcode: '6009803100127', size: 'EU 39', colour: 'Tan Leather', sku: 'INN-HEL-39-TAN' },
    { barcode: '6009803100127', size: 'EU 40', colour: 'Cognac', sku: 'INN-HEL-40-COG' },
  ];

  for (const spec of desiredVariants) {
    const prod = productByBarcode.get(spec.barcode);
    if (!prod) continue;
    await db
      .insert(productVariants)
      .values({
        productId: prod.id,
        size: spec.size,
        colour: spec.colour,
        sku: spec.sku,
      })
      .onConflictDoNothing({ target: productVariants.sku });
  }

  // Ensure every branch has inventory records for every variant
  const [allVars, existingInv] = await Promise.all([
    db.select().from(productVariants),
    db.select({ branchId: inventory.branchId, variantId: inventory.variantId }).from(inventory),
  ]);
  const invSet = new Set(existingInv.map((i) => `${i.branchId}:${i.variantId}`));
  const missingInv: Array<{
    branchId: string;
    variantId: string;
    quantity: number;
    reorderLevel: number;
  }> = [];

  for (const b of allBranches) {
    for (let i = 0; i < allVars.length; i++) {
      const v = allVars[i];
      if (invSet.has(`${b.id}:${v.id}`)) continue;
      const qty =
        b.branchCode === 'WH-LUS'
          ? 70 + (i % 4) * 15
          : b.branchCode === 'LUS-01'
            ? 18 + (i % 3) * 6
            : 12 + (i % 3) * 4;
      missingInv.push({
        branchId: b.id,
        variantId: v.id,
        quantity: qty,
        reorderLevel: b.branchCode === 'WH-LUS' ? 20 : 6,
      });
    }
  }

  if (missingInv.length > 0) {
    await db.insert(inventory).values(missingInv).onConflictDoNothing();
  }
}

async function seedInitialNotificationsIfEmpty(): Promise<void> {
  const existingNotifs = await db.select({ value: count() }).from(notifications);
  if ((existingNotifs[0]?.value ?? 0) > 0) return;

  const recentOrders = await db.select().from(orders).limit(4);
  const recentPayments = await db.select().from(payments);
  const rec1002 = recentOrders.find((o) => o.orderNumber === 'REC-1002') || recentOrders[0];
  const rec1004 = recentOrders.find((o) => o.orderNumber === 'REC-1004') || recentOrders[recentOrders.length - 1];
  const pay1002 = rec1002 ? recentPayments.find((p) => p.orderId === rec1002.id) : undefined;
  const pay1004 = rec1004 ? recentPayments.find((p) => p.orderId === rec1004.id) : undefined;

  const now = Date.now();
  await db.insert(notifications).values([
    {
      branchId: rec1002?.branchId ?? null,
      orderId: rec1002?.id ?? null,
      paymentId: pay1002?.id ?? null,
      customerId: rec1002?.customerId ?? null,
      eventType: 'payment_confirmed',
      severity: 'success',
      badgeLabel: 'Success',
      recipientType: 'customer',
      recipientLabel: 'Customer & Administrator',
      channel: 'website',
      title: 'Payment successful',
      message: rec1002
        ? `K${Number(rec1002.totalAmount).toFixed(2)} received through MTN MoMo for ${rec1002.orderNumber}.`
        : 'K1,640.00 received through MTN MoMo.',
      deliveryStatus: 'DELIVERED_IN_APP',
      isRead: false,
      metadataJson: { ruleKey: 'payment_confirmation', paymentMethod: 'MTN MoMo' },
      createdAt: new Date(now - 60_000),
    },
    {
      branchId: rec1004?.branchId ?? null,
      orderId: rec1004?.id ?? null,
      paymentId: pay1004?.id ?? null,
      customerId: rec1004?.customerId ?? null,
      eventType: 'payment_pending',
      severity: 'pending',
      badgeLabel: 'Pending',
      recipientType: 'admin',
      recipientLabel: 'Administrator',
      channel: 'website',
      title: 'Payment pending',
      message: rec1004
        ? `K${Number(rec1004.totalAmount).toFixed(2)} awaiting Airtel Money confirmation (${rec1004.orderNumber}).`
        : 'K860.00 awaiting Airtel Money confirmation.',
      deliveryStatus: 'DELIVERED_IN_APP',
      isRead: false,
      metadataJson: { ruleKey: 'payment_confirmation', paymentMethod: 'Airtel Money' },
      createdAt: new Date(now - 2 * 60_000),
    },
    {
      branchId: rec1002?.branchId ?? null,
      orderId: rec1002?.id ?? null,
      customerId: rec1002?.customerId ?? null,
      eventType: 'new_order',
      severity: 'info',
      badgeLabel: 'New',
      recipientType: 'sales_staff',
      recipientLabel: 'Administrator & Sales Staff',
      channel: 'website',
      title: 'New order received',
      message: rec1002
        ? `Order ${rec1002.orderNumber} placed online for K${Number(rec1002.totalAmount).toFixed(2)}.`
        : 'A customer placed a fashion order.',
      deliveryStatus: 'DELIVERED_IN_APP',
      isRead: false,
      metadataJson: { ruleKey: 'new_order' },
      createdAt: new Date(now - 5 * 60_000),
    },
    {
      branchId: rec1002?.branchId ?? null,
      orderId: rec1002?.id ?? null,
      paymentId: pay1002?.id ?? null,
      customerId: rec1002?.customerId ?? null,
      eventType: 'receipt_generated',
      severity: 'success',
      badgeLabel: 'Success',
      recipientType: 'customer',
      recipientLabel: 'Customer',
      channel: 'email',
      title: 'Receipt generated',
      message: rec1002
        ? `Payment receipt is ready for ${rec1002.orderNumber}.`
        : 'Payment receipt is ready for the customer.',
      deliveryStatus: 'QUEUED_PROVIDER_REQUIRED',
      isRead: false,
      metadataJson: { ruleKey: 'payment_confirmation' },
      createdAt: new Date(now - 5 * 60_000),
    },
    {
      eventType: 'low_stock',
      severity: 'warning',
      badgeLabel: 'Alert',
      recipientType: 'inventory_manager',
      recipientLabel: 'Inventory Manager',
      channel: 'website',
      title: 'Low stock alert',
      message: 'Urban Leather Sneakers & Loafers (EU 42) at Lusaka Flagship Boutique has reached its reorder level (4 left, min 8).',
      deliveryStatus: 'DELIVERED_IN_APP',
      isRead: false,
      metadataJson: { ruleKey: 'low_stock' },
      createdAt: new Date(now - 10 * 60_000),
    },
  ]);
}
