import { useState, useMemo } from 'react';
import {
  ShoppingBasket,
  X,
  Plus,
  Minus,
  Check,
  MapPin,
  ArrowRight,
  Package,
  Clock,
  Warehouse,
  Search,
  MessageCircle,
  Mail,
  Trash2,
} from 'lucide-react';
import type {
  Branch,
  CartItem,
  Category,
  StorefrontProduct,
  StorefrontVariant,
  ZambiaSecurityStatus,
} from '../types';
import { formatZmw } from '../types';
import { optionalAuthFetch } from '../lib/firebase';
import {
  CUSTOMER_SUPPORT_EMAIL,
  CUSTOMER_SUPPORT_WHATSAPP_DISPLAY,
  buildOrderWhatsAppUrl,
  buildProductWhatsAppUrl,
  buildStoreInquiryWhatsAppUrl,
  buildSupportMailtoUrl,
} from '../lib/whatsapp';

interface StorefrontViewProps {
  branches: Branch[];
  categories: Category[];
  products: StorefrontProduct[];
  loading: boolean;
  securityStatus: ZambiaSecurityStatus | null;
  cart: CartItem[];
  onAddToCart: (item: CartItem) => void;
  onUpdateCartQty: (variantId: string, delta: number) => void;
  onClearCart: () => void;
  cartOpen: boolean;
  onSetCartOpen: (open: boolean) => void;
  onOrderPlaced: (orderNumber: string) => void;
  onRefreshStorefront: () => void;
}

type DepartmentFilter = 'all' | 'Men' | 'Women' | 'Unisex';

const PAYMENT_RAILS = [
  {
    id: 'Airtel Money',
    label: 'Airtel Money',
    hint: 'Dial *115# · Merchant Code: INNOWEAR',
    placeholder: 'e.g. AIRTEL-552100',
  },
  {
    id: 'MTN MoMo',
    label: 'MTN MoMo',
    hint: 'Dial *115# · Merchant ID: INNOWEAR',
    placeholder: 'e.g. MOMO-884120',
  },
  {
    id: 'Zamtel Money',
    label: 'Zamtel Money',
    hint: 'Dial *422# · Zamtel Kwacha Pay: INNOWEAR',
    placeholder: 'e.g. ZAM-310945',
  },
  {
    id: 'Bank Transfer',
    label: 'Bank Transfer',
    hint: 'Zanaco / Stanbic Zambia · Acc: INNOWEAR FASHION LTD',
    placeholder: 'e.g. EFT-20261215',
  },
  {
    id: 'Cash on Delivery',
    label: 'Cash on Delivery',
    hint: 'Pay cash at delivery or branch collection desk',
    placeholder: '',
  },
] as const;

export function StorefrontView({
  branches,
  categories,
  products,
  loading,
  securityStatus,
  cart,
  onAddToCart,
  onUpdateCartQty,
  onClearCart,
  cartOpen,
  onSetCartOpen,
  onOrderPlaced,
  onRefreshStorefront,
}: StorefrontViewProps) {
  const [selectedDepartment, setSelectedDepartment] = useState<DepartmentFilter>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedSizeFilter, setSelectedSizeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');
  const [activeProduct, setActiveProduct] = useState<StorefrontProduct | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [modalQty, setModalQty] = useState<number>(1);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [addedToast, setAddedToast] = useState<string | null>(null);

  // Checkout state
  const [checkoutBranchId, setCheckoutBranchId] = useState<string>('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Lusaka');
  const [paymentMethod, setPaymentMethod] = useState('Airtel Money');
  const [paymentMode, setPaymentMode] = useState<'paid' | 'deposit' | 'cod'>('paid');
  const [paymentRef, setPaymentRef] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<{
    orderNumber: string;
    trackingNumber: string;
    totalAmount: number;
    amountPaid: number;
    paymentMethod: string;
    branchName: string;
    branchPhone: string | null;
    providerStatus?: string;
  } | null>(null);

  const storeBranches = useMemo(
    () => branches.filter((b) => b.branchType !== 'WAREHOUSE'),
    [branches]
  );
  const displayBranches = storeBranches.length > 0 ? storeBranches : branches;

  const activeBranchId = selectedBranchId || displayBranches[0]?.id || branches[0]?.id || '';
  const activeBranch = useMemo(
    () => branches.find((b) => b.id === activeBranchId) || displayBranches[0] || branches[0],
    [branches, displayBranches, activeBranchId]
  );
  const effectiveCheckoutBranch =
    checkoutBranchId || activeBranchId || displayBranches[0]?.id || branches[0]?.id || '';
  const storeClosedNow = securityStatus ? !securityStatus.isCustomerStoreOpenNow : false;

  const categoryNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of categories) m.set(c.id, c.categoryName);
    return m;
  }, [categories]);

  const availableSizes = useMemo(() => {
    const sizeSet = new Set<string>();
    for (const p of products) {
      for (const v of p.variants) {
        if (v.size) sizeSet.add(v.size);
      }
    }
    return Array.from(sizeSet);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const dept = (p.department || 'Unisex') as 'Men' | 'Women' | 'Unisex';
      if (selectedDepartment === 'Men' && dept !== 'Men' && dept !== 'Unisex') {
        return false;
      }
      if (selectedDepartment === 'Women' && dept !== 'Women' && dept !== 'Unisex') {
        return false;
      }
      if (selectedDepartment === 'Unisex' && dept !== 'Unisex') {
        return false;
      }
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) {
        return false;
      }
      if (
        selectedSizeFilter !== 'all' &&
        !p.variants.some((v) => v.size === selectedSizeFilter)
      ) {
        return false;
      }
      if (q) {
        const catName = (p.categoryId ? categoryNameMap.get(p.categoryId) || '' : '').toLowerCase();
        const variantMatch = p.variants.some(
          (v) =>
            v.size.toLowerCase().includes(q) ||
            v.colour.toLowerCase().includes(q) ||
            v.sku.toLowerCase().includes(q)
        );
        const textMatch =
          p.productName.toLowerCase().includes(q) ||
          (p.description || '').toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q) ||
          dept.toLowerCase().includes(q) ||
          catName.includes(q);
        if (!textMatch && !variantMatch) return false;
      }
      return true;
    });
  }, [
    products,
    selectedDepartment,
    selectedCategory,
    selectedSizeFilter,
    searchQuery,
    categoryNameMap,
  ]);

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [cart]
  );

  const openProductModal = (product: StorefrontProduct, preferredVariantId?: string) => {
    setActiveProduct(product);
    setSelectedVariantId(preferredVariantId || product.variants[0]?.id || '');
    setModalQty(1);
  };

  const selectedVariant: StorefrontVariant | undefined = useMemo(() => {
    if (!activeProduct) return undefined;
    return (
      activeProduct.variants.find((v) => v.id === selectedVariantId) ||
      activeProduct.variants[0]
    );
  }, [activeProduct, selectedVariantId]);

  const showAddedFeedback = (label: string) => {
    setAddedToast(label);
    setTimeout(() => setAddedToast(null), 3200);
  };

  const handleQuickAddVariant = (
    product: StorefrontProduct,
    variant: StorefrontVariant,
    quantity = 1
  ) => {
    if (storeClosedNow) return;
    onAddToCart({
      variantId: variant.id,
      productId: product.id,
      productName: product.productName,
      size: variant.size,
      colour: variant.colour,
      sku: variant.sku,
      unitPrice: product.sellingPrice,
      quantity,
      imageUrl: product.imageUrl,
    });
    showAddedFeedback(`Added ${product.productName} (${variant.size}) to basket`);
  };

  const handleAddSelected = () => {
    if (!activeProduct || !selectedVariant || storeClosedNow) return;
    handleQuickAddVariant(activeProduct, selectedVariant, modalQty);
    setActiveProduct(null);
    onSetCartOpen(true);
  };

  const handlePaymentMethodChange = (method: string) => {
    setPaymentMethod(method);
    if (method === 'Cash on Delivery') {
      setPaymentMode('cod');
    } else if (paymentMode === 'cod') {
      setPaymentMode('paid');
    }
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cart.length || storeClosedNow) return;
    setSubmitting(true);
    setCheckoutError(null);
    try {
      const resp = await optionalAuthFetch('/api/storefront/orders', {
        method: 'POST',
        body: JSON.stringify({
          branchId: effectiveCheckoutBranch,
          fullName,
          phone,
          email,
          address,
          city,
          paymentMethod,
          paymentMode,
          paymentReference: paymentRef,
          items: cart.map((c) => ({ variantId: c.variantId, quantity: c.quantity })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Could not submit fashion order.');
      }
      const chosenBranch = branches.find((b) => b.id === effectiveCheckoutBranch);
      setConfirmedOrder({
        orderNumber: data.order.orderNumber,
        trackingNumber: data.trackingNumber,
        totalAmount: Number(data.order.totalAmount),
        amountPaid: Number(data.order.amountPaid),
        paymentMethod,
        branchName: chosenBranch?.branchName || 'InnoWear Store',
        branchPhone: chosenBranch?.phone || null,
        providerStatus: data.payment?.providerStatus,
      });
      onClearCart();
      onRefreshStorefront();
      showAddedFeedback(`Order ${data.order.orderNumber} submitted (${paymentMethod})`);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeRailConfig =
    PAYMENT_RAILS.find((r) => r.id === paymentMethod) || PAYMENT_RAILS[0];

  const resetAllFilters = () => {
    setSelectedDepartment('all');
    setSelectedCategory('all');
    setSelectedSizeFilter('all');
    setSearchQuery('');
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111317]">
      {storeClosedNow && securityStatus && (
        <div className="bg-[#FFFBEB] border-b border-[#FDE68A] px-6 py-3">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[#B45309] font-semibold">
              <Clock className="w-4 h-4" />
              <span>
                Online fashion ordering is paused outside store hours ({securityStatus.openingTime}–{securityStatus.closingTime} CAT).
              </span>
            </div>
            <span className="font-mono tabular-nums text-[#5C6470]">
              Zambia Time: {securityStatus.zambiaShortTimeStr} CAT
            </span>
          </div>
        </div>
      )}

      {addedToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 right-5 z-[70] animate-notif-pop bg-white border border-[#A7F3D0] text-[#111317] px-4 py-3 rounded-sm flex items-center gap-3 shadow-lg max-w-sm"
        >
          <div className="w-7 h-7 rounded-sm bg-[#ECFDF5] text-[#15803D] flex items-center justify-center shrink-0">
            <Check className="w-4 h-4" />
          </div>
          <span className="text-xs font-medium flex-1">{addedToast}</span>
          <button
            type="button"
            onClick={() => onSetCartOpen(true)}
            className="text-xs font-bold text-[#C8102E] hover:underline whitespace-nowrap shrink-0"
          >
            View Basket
          </button>
          <button
            type="button"
            onClick={() => setAddedToast(null)}
            aria-label="Dismiss notification"
            className="p-0.5 text-[#5C6470] hover:text-[#111317] shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-6 pt-8 pb-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-0 items-stretch border border-[#E2E5E9] bg-white rounded-sm overflow-hidden">
          <div className="lg:col-span-5 p-8 lg:p-11 flex flex-col justify-between">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#C8102E] mb-3">
                INNOWEAR FASHION COLLECTION · ZAMBIA
              </div>
              <h1 className="font-display text-3xl lg:text-4xl font-bold tracking-tight text-[#111317] leading-[1.1] [text-wrap:balance] mb-4">
                Men&apos;s &amp; women&apos;s clothes, shoes, bags, shorts &amp; T-shirts.
              </h1>
              <p className="text-[14px] text-[#5C6470] leading-relaxed max-w-md mb-8">
                Browse live boutique sizes across Lusaka Central, Kitwe, Ndola, and Kasama. Order online and pay with Airtel Money, MTN MoMo, Zamtel Money, or Bank Transfer.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="#collections"
                className="inline-flex items-center gap-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-sm font-semibold px-6 py-3 rounded-sm transition-colors whitespace-nowrap shrink-0"
              >
                Shop Men &amp; Women
                <ArrowRight className="w-4 h-4" />
              </a>
              <a
                href={buildStoreInquiryWhatsAppUrl(activeBranch?.branchName)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 border border-[#E2E5E9] hover:border-[#15803D] bg-white text-[#111317] hover:text-[#15803D] text-sm font-semibold px-4 py-3 rounded-sm transition-colors whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-4 h-4 text-[#15803D]" />
                WhatsApp {CUSTOMER_SUPPORT_WHATSAPP_DISPLAY}
              </a>
              <a
                href={buildSupportMailtoUrl('INNOWEAR Customer Support Inquiry')}
                className="inline-flex items-center gap-2 border border-[#E2E5E9] hover:border-[#C8102E] bg-white text-[#111317] hover:text-[#C8102E] text-sm font-semibold px-4 py-3 rounded-sm transition-colors whitespace-nowrap shrink-0"
              >
                <Mail className="w-4 h-4 text-[#C8102E]" />
                Email Support
              </a>
            </div>
          </div>

          <div className="lg:col-span-7 relative min-h-[300px] lg:min-h-[420px] bg-[#1C1F24]">
            {!failedImages['hero'] ? (
              <img
                src="/src/assets/images/innowear_store_hero_1797270816521.jpg"
                alt="INNOWEAR Fashion Collection flagship boutique interior"
                referrerPolicy="no-referrer"
                onError={() => setFailedImages((p) => ({ ...p, hero: true }))}
                className="w-full h-full object-cover object-center"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-10 text-[#9CA3AF]">
                <Package className="w-10 h-10 mb-3 text-[#C8102E]" />
                <p className="font-display text-lg font-semibold text-white">
                  INNOWEAR Fashion Collection
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Store Branch Selector & Direct WhatsApp Contact Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-x border-b border-[#E2E5E9] bg-white divide-y sm:divide-y-0 sm:divide-x divide-[#E2E5E9]">
          {displayBranches.slice(0, 4).map((branch) => {
            const isSelected = activeBranchId === branch.id;
            return (
              <div
                key={branch.id}
                onClick={() => setSelectedBranchId(branch.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedBranchId(branch.id);
                  }
                }}
                className={`cursor-pointer text-left p-4 transition-colors flex flex-col justify-between gap-1.5 ${
                  isSelected ? 'bg-[#FFF5F6]' : 'hover:bg-[#F8F9FA]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-sm font-bold whitespace-nowrap truncate ${
                      isSelected ? 'text-[#C8102E]' : 'text-[#111317]'
                    }`}
                  >
                    {branch.branchName}
                  </span>
                  <span className="text-[11px] font-mono text-[#5C6470] shrink-0">
                    {branch.branchCode}
                  </span>
                </div>
                <div className="text-xs text-[#5C6470] truncate">
                  {branch.city} · {branch.address || 'Fashion Boutique'}
                </div>
                <div className="pt-1 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono text-[#5C6470] truncate">
                    {branch.phone || CUSTOMER_SUPPORT_WHATSAPP_DISPLAY}
                  </span>
                  <a
                    href={buildStoreInquiryWhatsAppUrl(branch.branchName)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 font-semibold text-[#15803D] hover:underline whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="w-3 h-3" />
                    WhatsApp {CUSTOMER_SUPPORT_WHATSAPP_DISPLAY}
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Fashion Collections, Search & Size Filters */}
      <section id="collections" className="max-w-7xl mx-auto px-6 py-6">
        <div className="space-y-4 pb-5 border-b border-[#E2E5E9]">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#111317] tracking-tight">
                Shop Men&apos;s &amp; Women&apos;s Collections
              </h2>
              <p className="text-sm text-[#5C6470] mt-1">
                Showing {filteredProducts.length} fashion pieces · Stock at{' '}
                <span className="font-semibold text-[#C8102E]">
                  {activeBranch?.branchName || 'Selected Boutique'}
                </span>
              </p>
            </div>

            {/* Search & Size Controls */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
              <div className="relative flex-1 sm:w-80">
                <Search className="w-4 h-4 text-[#5C6470] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search clothes, shoes, bags, size, SKU..."
                  aria-label="Search fashion products"
                  className="w-full bg-white border border-[#E2E5E9] focus:border-[#C8102E] outline-none pl-9 pr-8 py-2 text-sm text-[#111317] rounded-sm"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5C6470] hover:text-[#111317]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                value={selectedSizeFilter}
                onChange={(e) => setSelectedSizeFilter(e.target.value)}
                aria-label="Filter by size"
                className="bg-white border border-[#E2E5E9] focus:border-[#C8102E] outline-none px-3 py-2 text-sm text-[#111317] rounded-sm"
              >
                <option value="all">All Sizes</option>
                {availableSizes.map((sz) => (
                  <option key={sz} value={sz}>
                    Size {sz}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Department (Men / Women) + Category Tabs */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 bg-white border border-[#E2E5E9] p-1 rounded-sm self-start">
              {(
                [
                  { id: 'all', label: 'All Fashion' },
                  { id: 'Men', label: "Men's" },
                  { id: 'Women', label: "Women's" },
                  { id: 'Unisex', label: 'Unisex' },
                ] as const
              ).map((dept) => (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => setSelectedDepartment(dept.id)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                    selectedDepartment === dept.id
                      ? 'bg-[#1C1F24] text-white'
                      : 'text-[#5C6470] hover:text-[#111317]'
                  }`}
                >
                  {dept.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 bg-white border border-[#E2E5E9] p-1 rounded-sm">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategory === 'all'
                    ? 'bg-[#C8102E] text-white'
                    : 'text-[#5C6470] hover:text-[#111317]'
                }`}
              >
                All Categories
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                    selectedCategory === cat.id
                      ? 'bg-[#C8102E] text-white'
                      : 'text-[#5C6470] hover:text-[#111317]'
                  }`}
                >
                  {cat.categoryName}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pt-8">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="bg-white border border-[#E2E5E9] h-[380px] animate-pulse rounded-sm"
              />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="py-16 text-center bg-white border border-[#E2E5E9] mt-6 rounded-sm space-y-3">
            <p className="text-sm text-[#5C6470]">
              No Men&apos;s or Women&apos;s fashion items matched your search or filters.
            </p>
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-4 py-2 bg-[#C8102E] text-white text-xs font-semibold rounded-sm"
            >
              Reset Search &amp; Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pt-8">
            {filteredProducts.map((product) => {
              const branchStock = product.variants.reduce(
                (sum, v) => sum + (v.stockByBranch[activeBranchId] ?? v.totalStock),
                0
              );
              const catLabel = product.categoryId
                ? categoryNameMap.get(product.categoryId) || 'Apparel'
                : 'Apparel';
              const deptLabel =
                product.department === 'Men'
                  ? "Men's"
                  : product.department === 'Women'
                    ? "Women's"
                    : 'Unisex';
              const hasImg = Boolean(product.imageUrl && !failedImages[product.id]);
              const defaultVariant =
                (selectedSizeFilter !== 'all'
                  ? product.variants.find((v) => v.size === selectedSizeFilter)
                  : undefined) || product.variants[0];

              return (
                <article
                  key={product.id}
                  onClick={() => openProductModal(product, defaultVariant?.id)}
                  className="group cursor-pointer bg-white border border-[#E2E5E9] hover:border-[#C8102E] transition-colors flex flex-col rounded-sm overflow-hidden"
                >
                  {hasImg ? (
                    <div className="aspect-[4/3] bg-[#F3F4F6] overflow-hidden relative border-b border-[#E2E5E9]">
                      <img
                        src={product.imageUrl!}
                        alt={product.productName}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((p) => ({ ...p, [product.id]: true }))
                        }
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                      />
                    </div>
                  ) : (
                    <div className="aspect-[4/3] px-5 bg-[#F8F9FA] border-b border-[#E2E5E9] flex flex-col items-center justify-center text-center">
                      <Package className="w-8 h-8 text-[#C8102E] mb-2" />
                      <div className="text-xs font-mono font-semibold text-[#111317]">
                        {product.sku || product.variants[0]?.sku || 'INN-SKU'}
                      </div>
                      <div className="text-xs text-[#5C6470] mt-1">
                        {product.brand || 'InnoWear Studio'}
                      </div>
                    </div>
                  )}

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[#5C6470] mb-1.5">
                        <span className="font-semibold text-[#111317] truncate">
                          {deptLabel} · {catLabel}
                        </span>
                        <span
                          className={`tabular-nums font-medium whitespace-nowrap shrink-0 ${
                            branchStock > 0 ? 'text-[#15803D]' : 'text-[#B45309]'
                          }`}
                        >
                          {branchStock > 0 ? `${branchStock} in store` : 'Check transfer'}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#111317] group-hover:text-[#C8102E] transition-colors">
                        {product.productName}
                      </h3>
                      <p className="text-xs text-[#5C6470] mt-1 line-clamp-2">
                        {product.description}
                      </p>

                      {/* Interactive Size Buttons directly visible on each card */}
                      <div
                        className="mt-3 flex flex-wrap items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="text-[11px] font-medium text-[#5C6470] mr-1">
                          Sizes:
                        </span>
                        {product.variants.map((v) => {
                          const qtyHere = v.stockByBranch[activeBranchId] ?? v.totalStock;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => openProductModal(product, v.id)}
                              title={`${v.size} · ${v.colour} (${qtyHere} available)`}
                              className="px-2 py-0.5 border border-[#E2E5E9] hover:border-[#C8102E] hover:text-[#C8102E] text-[11px] font-mono text-[#111317] bg-[#F8F9FA] rounded-sm transition-colors"
                            >
                              {v.size}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#E2E5E9]">
                      <span className="font-mono text-base font-bold text-[#111317] tabular-nums">
                        {formatZmw(product.sellingPrice)}
                      </span>
                      <div
                        className="flex items-center gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {defaultVariant && (
                          <button
                            type="button"
                            disabled={storeClosedNow}
                            onClick={() => handleQuickAddVariant(product, defaultVariant, 1)}
                            className="px-3 py-1.5 bg-[#C8102E] hover:bg-[#A60D26] disabled:bg-[#D1D5DB] text-white text-xs font-semibold rounded-sm transition-colors whitespace-nowrap shrink-0"
                          >
                            Add ({defaultVariant.size})
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Product Detail Modal */}
      {activeProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E5E9] max-w-2xl w-full grid grid-cols-1 md:grid-cols-2 overflow-hidden rounded-sm max-h-[92vh] overflow-y-auto">
            <div className="aspect-[4/3] md:aspect-auto bg-[#F3F4F6] min-h-[260px] border-b md:border-b-0 md:border-r border-[#E2E5E9]">
              {activeProduct.imageUrl && !failedImages[activeProduct.id] ? (
                <img
                  src={activeProduct.imageUrl}
                  alt={activeProduct.productName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[#F8F9FA]">
                  <Package className="w-10 h-10 text-[#C8102E] mb-2" />
                  <div className="font-mono text-xs font-semibold text-[#111317]">
                    {activeProduct.sku || 'INNOWEAR SKU'}
                  </div>
                  <div className="text-xs text-[#5C6470] mt-1">
                    {activeProduct.brand || 'InnoWear Studio'} · {activeProduct.unit || 'EACH'}
                  </div>
                </div>
              )}
            </div>

            <div className="p-6 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#5C6470] mb-1">
                      {activeProduct.department === 'Men'
                        ? "Men's"
                        : activeProduct.department === 'Women'
                          ? "Women's"
                          : 'Unisex'}{' '}
                      ·{' '}
                      {activeProduct.categoryId
                        ? categoryNameMap.get(activeProduct.categoryId) || 'Apparel'
                        : 'Apparel'}{' '}
                      · <span className="font-mono">{activeProduct.sku || activeProduct.barcode}</span>
                    </p>
                    <h3 className="font-display text-xl font-bold text-[#111317]">
                      {activeProduct.productName}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveProduct(null)}
                    aria-label="Close modal"
                    className="p-1.5 text-[#5C6470] hover:text-[#111317]"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex items-baseline gap-3 mt-2">
                  <p className="font-mono text-lg font-bold text-[#C8102E] tabular-nums">
                    {formatZmw(activeProduct.sellingPrice)}
                  </p>
                  {activeProduct.taxRate !== undefined && (
                    <span className="text-[11px] font-mono text-[#5C6470]">
                      Incl. VAT ({activeProduct.taxRate}%)
                    </span>
                  )}
                </div>

                <p className="text-sm text-[#5C6470] mt-3 leading-relaxed">
                  {activeProduct.description}
                </p>

                <div className="mt-5">
                  <label className="block text-xs font-semibold text-[#111317] mb-2">
                    Select Size &amp; Colour
                  </label>
                  <div className="grid grid-cols-1 gap-2 max-h-44 overflow-y-auto pr-1">
                    {activeProduct.variants.map((v) => {
                      const qtyAtBranch = v.stockByBranch[activeBranchId] ?? 0;
                      const isSel = selectedVariant?.id === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSelectedVariantId(v.id)}
                          className={`flex items-center justify-between px-3.5 py-2.5 border text-left text-xs rounded-sm transition-colors ${
                            isSel
                              ? 'border-[#C8102E] bg-[#FFF5F6] text-[#111317]'
                              : 'border-[#E2E5E9] hover:border-[#1C1F24] text-[#111317]'
                          }`}
                        >
                          <span className="font-semibold">
                            Size {v.size} · {v.colour}
                          </span>
                          <span className="font-mono tabular-nums text-[#5C6470]">
                            {qtyAtBranch} in store ({v.totalStock} total)
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#111317]">Quantity</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                      aria-label="Decrease quantity"
                      className="w-8 h-8 border border-[#E2E5E9] flex items-center justify-center hover:bg-[#F8F9FA] rounded-sm"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono text-sm tabular-nums w-8 text-center font-bold">
                      {modalQty}
                    </span>
                    <button
                      type="button"
                      onClick={() => setModalQty((q) => q + 1)}
                      aria-label="Increase quantity"
                      className="w-8 h-8 border border-[#E2E5E9] flex items-center justify-center hover:bg-[#F8F9FA] rounded-sm"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-[#E2E5E9]">
                <button
                  type="button"
                  onClick={handleAddSelected}
                  disabled={!selectedVariant || storeClosedNow}
                  className="w-full py-3 px-4 bg-[#C8102E] hover:bg-[#A60D26] disabled:bg-[#D1D5DB] disabled:text-[#6B7280] text-white text-sm font-semibold rounded-sm transition-colors whitespace-nowrap"
                >
                  {storeClosedNow
                    ? 'Ordering Closed Overnight'
                    : `Add to Shopping Cart · ${formatZmw(activeProduct.sellingPrice * modalQty)}`}
                </button>
                <a
                  href={buildProductWhatsAppUrl({
                    productName: activeProduct.productName,
                    size: selectedVariant?.size,
                    colour: selectedVariant?.colour,
                    priceZmw: activeProduct.sellingPrice,
                    branchName: activeBranch?.branchName,
                    branchPhone: activeBranch?.phone,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-4 border border-[#E2E5E9] hover:border-[#15803D] text-[#15803D] text-xs font-semibold rounded-sm inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Ask Store About This Item on WhatsApp
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shopping Basket & Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <div className="bg-white w-full max-w-lg h-full flex flex-col border-l border-[#E2E5E9]">
            <div className="px-6 py-4 border-b border-[#E2E5E9] flex items-center justify-between bg-[#1C1F24] text-white">
              <div className="flex items-center gap-2.5">
                <ShoppingBasket className="w-4 h-4 text-[#C8102E]" />
                <h3 className="font-display text-lg font-bold">Shopping Cart &amp; Checkout</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSetCartOpen(false);
                  setConfirmedOrder(null);
                }}
                aria-label="Close basket"
                className="p-1.5 text-[#D1D5DB] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {confirmedOrder ? (
                <div className="border border-[#C8102E] p-6 bg-[#FFF5F6] rounded-sm space-y-4">
                  <div>
                    <div className="flex items-center gap-2 text-[#C8102E] font-bold text-sm mb-1.5">
                      <Check className="w-4 h-4" />
                      Online Order Confirmed
                    </div>
                    <h4 className="font-display text-2xl font-bold text-[#111317] font-mono">
                      {confirmedOrder.orderNumber}
                    </h4>
                    <p className="text-xs text-[#5C6470] mt-1">
                      Tracking Number:{' '}
                      <span className="font-mono font-semibold text-[#111317]">
                        {confirmedOrder.trackingNumber}
                      </span>
                    </p>
                  </div>

                  <div className="border-t border-[#E2E5E9] pt-3 space-y-1.5 text-sm">
                    <div className="flex justify-between">
                      <span className="text-[#5C6470]">Payment Method</span>
                      <span className="font-semibold text-[#111317]">
                        {confirmedOrder.paymentMethod}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5C6470]">Order Total</span>
                      <span className="font-mono tabular-nums font-semibold">
                        {formatZmw(confirmedOrder.totalAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5C6470]">Confirmed Paid</span>
                      <span className="font-mono tabular-nums font-semibold text-[#C8102E]">
                        {formatZmw(confirmedOrder.amountPaid)}
                      </span>
                    </div>
                    {confirmedOrder.providerStatus === 'PENDING_CONFIRMATION' && (
                      <div className="mt-2 p-2.5 bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#B45309] rounded-sm">
                        Your {confirmedOrder.paymentMethod} payment is logged and awaiting confirmation by the branch desk before dispatch.
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        const num = confirmedOrder.orderNumber;
                        setConfirmedOrder(null);
                        onSetCartOpen(false);
                        onOrderPlaced(num);
                      }}
                      className="w-full py-2.5 px-4 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm"
                    >
                      Track Order &amp; Delivery Status
                    </button>
                    <a
                      href={buildOrderWhatsAppUrl({
                        orderNumber: confirmedOrder.orderNumber,
                        trackingNumber: confirmedOrder.trackingNumber,
                        totalAmount: confirmedOrder.totalAmount,
                        paymentMethod: confirmedOrder.paymentMethod,
                        branchName: confirmedOrder.branchName,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-4 border border-[#15803D] bg-white text-[#15803D] hover:bg-[#F0FDF4] text-xs font-semibold rounded-sm inline-flex items-center justify-center gap-2"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp Support ({CUSTOMER_SUPPORT_WHATSAPP_DISPLAY})
                    </a>
                    <a
                      href={buildSupportMailtoUrl(
                        `INNOWEAR Order ${confirmedOrder.orderNumber} Support`,
                        `Order Number: ${confirmedOrder.orderNumber}\nTracking: ${confirmedOrder.trackingNumber}\nTotal: K${confirmedOrder.totalAmount.toFixed(2)}\nPayment: ${confirmedOrder.paymentMethod}`
                      )}
                      className="w-full py-2.5 px-4 border border-[#E2E5E9] bg-white text-[#111317] hover:border-[#C8102E] text-xs font-semibold rounded-sm inline-flex items-center justify-center gap-2"
                    >
                      <Mail className="w-3.5 h-3.5 text-[#C8102E]" />
                      Email Support ({CUSTOMER_SUPPORT_EMAIL})
                    </a>
                  </div>
                </div>
              ) : cart.length === 0 ? (
                <div className="py-16 text-center">
                  <p className="text-sm text-[#5C6470] mb-4">
                    Your InnoWear shopping cart is currently empty.
                  </p>
                  <button
                    type="button"
                    onClick={() => onSetCartOpen(false)}
                    className="px-4 py-2 border border-[#E2E5E9] text-xs font-semibold text-[#111317] hover:bg-[#F8F9FA] rounded-sm"
                  >
                    Browse Men&apos;s &amp; Women&apos;s Clothes
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#5C6470]">
                      {cart.reduce((s, i) => s + i.quantity, 0)} item(s) in basket
                    </span>
                    <button
                      type="button"
                      onClick={onClearCart}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] hover:underline"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear Cart
                    </button>
                  </div>

                  <div className="divide-y divide-[#E2E5E9] border-y border-[#E2E5E9]">
                    {cart.map((item) => (
                      <div key={item.variantId} className="py-3.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {item.imageUrl && !failedImages[item.productId] ? (
                            <img
                              src={item.imageUrl}
                              alt={item.productName}
                              referrerPolicy="no-referrer"
                              className="w-12 h-12 object-cover border border-[#E2E5E9] rounded-sm shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-12 bg-[#F8F9FA] border border-[#E2E5E9] flex items-center justify-center rounded-sm shrink-0">
                              <Package className="w-4 h-4 text-[#C8102E]" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#111317] truncate">
                              {item.productName}
                            </p>
                            <p className="text-xs text-[#5C6470]">
                              Size {item.size} · {item.colour} · {formatZmw(item.unitPrice)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onUpdateCartQty(item.variantId, -1)}
                            aria-label={`Decrease ${item.productName} quantity`}
                            className="w-7 h-7 border border-[#E2E5E9] flex items-center justify-center hover:bg-[#F8F9FA] rounded-sm"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="font-mono text-xs tabular-nums w-6 text-center font-semibold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateCartQty(item.variantId, 1)}
                            aria-label={`Increase ${item.productName} quantity`}
                            className="w-7 h-7 border border-[#E2E5E9] flex items-center justify-center hover:bg-[#F8F9FA] rounded-sm"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateCartQty(item.variantId, -item.quantity)}
                            aria-label={`Remove ${item.productName}`}
                            className="w-7 h-7 text-[#5C6470] hover:text-[#B91C1C] flex items-center justify-center"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-sm font-bold">
                    <span>Order Subtotal (ZMW)</span>
                    <span className="font-mono tabular-nums text-base text-[#C8102E]">
                      {formatZmw(cartSubtotal)}
                    </span>
                  </div>

                  <form onSubmit={handleCheckout} className="space-y-4 pt-2">
                    <div>
                      <label className="block text-xs font-semibold text-[#111317] mb-1">
                        Fulfilment Store Branch
                      </label>
                      <select
                        value={effectiveCheckoutBranch}
                        onChange={(e) => setCheckoutBranchId(e.target.value)}
                        className="w-full border border-[#E2E5E9] px-3 py-2 text-sm bg-white text-[#111317] rounded-sm"
                      >
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.branchName} ({b.city})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#111317] mb-1">
                          Full Name
                        </label>
                        <input
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="e.g. Chanda Mulenga"
                          className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#111317] mb-1">
                          Phone (+260)
                        </label>
                        <input
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+260 97..."
                          className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#111317] mb-1">
                          Email (optional)
                        </label>
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="shopper@example.zm"
                          className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#111317] mb-1">
                          Delivery City
                        </label>
                        <input
                          required
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#111317] mb-1">
                        Delivery Address / Store Collection Note
                      </label>
                      <input
                        required
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Plot / Street / Store Pickup"
                        className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm text-[#111317] rounded-sm"
                      />
                    </div>

                    {/* Explicit Payment Method Buttons: Airtel Money, MTN MoMo, Zamtel Money, Bank Transfer */}
                    <div>
                      <label className="block text-xs font-semibold text-[#111317] mb-1.5">
                        Pay Using Airtel Money, MTN MoMo, Zamtel or Bank
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {PAYMENT_RAILS.map((rail) => {
                          const active = paymentMethod === rail.id;
                          return (
                            <button
                              key={rail.id}
                              type="button"
                              onClick={() => handlePaymentMethodChange(rail.id)}
                              className={`px-2.5 py-2 border text-xs font-semibold rounded-sm text-center transition-colors whitespace-nowrap ${
                                active
                                  ? 'border-[#C8102E] bg-[#FFF5F6] text-[#C8102E]'
                                  : 'border-[#E2E5E9] bg-white text-[#111317] hover:border-[#1C1F24]'
                              }`}
                            >
                              {rail.label}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-[#5C6470] mt-1.5">
                        {activeRailConfig.hint}
                      </p>
                    </div>

                    {paymentMethod !== 'Cash on Delivery' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#111317] mb-1">
                            Payment Option
                          </label>
                          <select
                            value={paymentMode}
                            onChange={(e) =>
                              setPaymentMode(e.target.value as 'paid' | 'deposit' | 'cod')
                            }
                            className="w-full border border-[#E2E5E9] px-3 py-2 text-sm bg-white text-[#111317] rounded-sm"
                          >
                            <option value="paid">Full Payment ({formatZmw(cartSubtotal)})</option>
                            <option value="deposit">
                              50% Deposit ({formatZmw(Math.round(cartSubtotal * 0.5))})
                            </option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#111317] mb-1">
                            Transaction / Bank Reference
                          </label>
                          <input
                            value={paymentRef}
                            onChange={(e) => setPaymentRef(e.target.value)}
                            placeholder={activeRailConfig.placeholder}
                            className="w-full border border-[#E2E5E9] bg-white px-3 py-2 text-sm font-mono text-[#111317] rounded-sm"
                          />
                        </div>
                      </div>
                    )}

                    {checkoutError && (
                      <div className="p-3 border border-[#FECACA] bg-[#FEF2F2] text-xs text-[#B91C1C] rounded-sm">
                        {checkoutError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting || storeClosedNow}
                      className="w-full py-3 px-4 bg-[#C8102E] hover:bg-[#A60D26] disabled:bg-[#D1D5DB] disabled:text-[#6B7280] text-white text-sm font-semibold rounded-sm transition-colors"
                    >
                      {storeClosedNow
                        ? 'Online Ordering Closed Overnight'
                        : submitting
                          ? 'Placing Fashion Order...'
                          : `Place Order · ${formatZmw(
                              paymentMode === 'deposit'
                                ? Math.round(cartSubtotal * 0.5)
                                : cartSubtotal
                            )}`}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Footer with Store Locations & WhatsApp Direct Contact */}
      <footer className="max-w-7xl mx-auto px-6 py-10 mt-10 border-t border-[#E2E5E9] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#5C6470]">
        <div className="space-y-1">
          <div>
            <span className="font-bold text-[#C8102E]">INNOWEAR FASHION COLLECTION</span>
            <span className="mx-2">·</span>
            <span>Together We Grow, Together We Shine · ZMW</span>
          </div>
          <div className="text-[11px] text-[#6B7280]">
            Men&apos;s &amp; Women&apos;s Clothes, Shoes, Bags, Shorts &amp; T-Shirts across Zambia.
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <a
            href={buildStoreInquiryWhatsAppUrl(activeBranch?.branchName)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-[#15803D] hover:underline"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>WhatsApp {CUSTOMER_SUPPORT_WHATSAPP_DISPLAY}</span>
          </a>
          <a
            href={buildSupportMailtoUrl('INNOWEAR Fashion Customer Support')}
            className="inline-flex items-center gap-1.5 font-semibold text-[#111317] hover:text-[#C8102E] hover:underline"
          >
            <Mail className="w-3.5 h-3.5 text-[#C8102E]" />
            <span>{CUSTOMER_SUPPORT_EMAIL}</span>
          </a>
          <span className="inline-flex items-center gap-1.5">
            <Warehouse className="w-3.5 h-3.5 text-[#C8102E]" />
            <span>WH-LUS Central Warehouse</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#C8102E]" />
            <span>Lusaka · Kitwe · Ndola · Kasama</span>
          </span>
        </div>
      </footer>
    </div>
  );
}
