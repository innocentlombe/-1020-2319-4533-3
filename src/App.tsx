import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ShoppingBasket, Lock, Clock, Eye, EyeOff, KeyRound } from 'lucide-react';
import {
  auth,
  authFetch,
  logOut,
  setCustomSessionToken,
  signInWithGoogle,
} from './lib/firebase';
import type {
  Branch,
  CartItem,
  Category,
  DbUser,
  StorefrontProduct,
  ZambiaSecurityStatus,
} from './types';
import { StorefrontView } from './components/StorefrontView';
import { TrackOrderView } from './components/TrackOrderView';
import { ArchitectureView } from './components/ArchitectureView';
import { AdminDashboard } from './components/AdminDashboard';

type AppPage = 'store' | 'track' | 'admin' | 'architecture';

interface AdminAuthStatus {
  hasConfiguredSecret: boolean;
  isClaimed: boolean;
  needsFirstRunSetup: boolean;
  defaultAdminEmail: string;
}

export default function App() {
  const [page, setPage] = useState<AppPage>('store');
  const [branches, setBranches] = useState<Branch[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [storeLoading, setStoreLoading] = useState<boolean>(true);
  const [securityStatus, setSecurityStatus] = useState<ZambiaSecurityStatus | null>(null);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('innowear_customer_cart');
      if (saved) {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      // ignore invalid stored cart
    }
    return [];
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [trackedOrderNum, setTrackedOrderNum] = useState<string | undefined>(undefined);

  useEffect(() => {
    try {
      localStorage.setItem('innowear_customer_cart', JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  // Auth state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [customSignedIn, setCustomSignedIn] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [dbUser, setDbUser] = useState<DbUser | null>(null);
  const [isLockedOut, setIsLockedOut] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Admin email/password form state
  const [adminStatus, setAdminStatus] = useState<AdminAuthStatus | null>(null);
  const [adminEmail, setAdminEmail] = useState('innowearfashioncollection.zy@gmail.com');
  const [adminPassword, setAdminPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const loadStorefront = useCallback(async () => {
    setStoreLoading(true);
    try {
      const res = await fetch('/api/storefront');
      if (res.ok) {
        const d = await res.json();
        setBranches(d.branches || []);
        setCategories(d.categories || []);
        setProducts(d.products || []);
        if (d.securityStatus) setSecurityStatus(d.securityStatus);
      }
    } catch {
      // ignore transient storefront fetch error
    } finally {
      setStoreLoading(false);
    }
  }, []);

  const loadAdminAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/admin-status');
      if (res.ok) {
        const d: AdminAuthStatus = await res.json();
        setAdminStatus(d);
        if (d.defaultAdminEmail) {
          setAdminEmail(d.defaultAdminEmail);
        }
      }
    } catch {
      // ignore transient auth status error
    }
  }, []);

  useEffect(() => {
    loadStorefront();
    loadAdminAuthStatus();
  }, [loadStorefront, loadAdminAuthStatus]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        try {
          const res = await authFetch('/api/me?logLogin=1');
          if (res.ok) {
            const d = await res.json();
            setDbUser(d.user);
            setIsLockedOut(Boolean(d.isLockedOutForUser));
            if (d.securityStatus) setSecurityStatus(d.securityStatus);
            if (d.branches?.length) setBranches(d.branches);
          }
        } catch {
          setDbUser(null);
          setIsLockedOut(false);
        }
      } else {
        setCustomSignedIn((prevCustom) => {
          if (!prevCustom) {
            setDbUser(null);
            setIsLockedOut(false);
          }
          return prevCustom;
        });
      }
    });
    return () => unsub();
  }, []);

  const handleSignOut = async () => {
    await logOut();
    setCustomSignedIn(false);
    setDbUser(null);
    setIsLockedOut(false);
    setAdminPassword('');
    setAuthError(null);
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleAdminPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSigningIn(true);
    setAuthError(null);
    const endpoint = adminStatus?.needsFirstRunSetup
      ? '/api/auth/admin-claim'
      : '/api/auth/admin-login';

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: adminEmail.trim(),
          password: adminPassword,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (d.securityStatus) {
          setSecurityStatus(d.securityStatus);
        }
        throw new Error(d.error || 'Admin sign-in failed.');
      }

      setCustomSessionToken(d.token);
      setCustomSignedIn(true);
      setDbUser(d.user);
      setIsLockedOut(Boolean(d.isLockedOutForUser));
      if (d.securityStatus) setSecurityStatus(d.securityStatus);
      if (d.branches?.length) setBranches(d.branches);
      setAdminPassword('');
      loadAdminAuthStatus();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleAddToCart = (item: CartItem) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.variantId === item.variantId);
      if (existing) {
        return prev.map((c) =>
          c.variantId === item.variantId
            ? { ...c, quantity: c.quantity + item.quantity }
            : c
        );
      }
      return [...prev, item];
    });
  };

  const handleUpdateCartQty = (variantId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) =>
          c.variantId === variantId ? { ...c, quantity: c.quantity + delta } : c
        )
        .filter((c) => c.quantity > 0)
    );
  };

  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);
  const isAuthenticated = Boolean(firebaseUser || customSignedIn);

  const isStaffMember =
    dbUser &&
    (dbUser.roleName === 'admin' ||
      dbUser.roleName === 'manager' ||
      dbUser.roleName === 'cashier' ||
      dbUser.roleName === 'staff');

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111317]">
      {/* Corporate Top Bar: Wordmark — 4 Nav Links — 1 Primary Action */}
      <header className="no-print sticky top-0 z-40 bg-white border-b border-[#E2E5E9]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => setPage('store')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <span className="bg-[#C8102E] text-white font-display text-sm font-bold px-2.5 py-1 tracking-tight rounded-sm">
              INNOWEAR
            </span>
            <span className="font-display text-sm font-bold tracking-tight text-[#111317] hidden sm:inline">
              FASHION COLLECTION
            </span>
          </button>

          <nav className="flex items-center gap-6 overflow-x-auto text-sm font-semibold text-[#5C6470]">
            <button
              type="button"
              onClick={() => setPage('store')}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                page === 'store'
                  ? 'text-[#C8102E] border-b-2 border-[#C8102E]'
                  : 'hover:text-[#111317]'
              }`}
            >
              Online Store
            </button>
            <button
              type="button"
              onClick={() => setPage('track')}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                page === 'track'
                  ? 'text-[#C8102E] border-b-2 border-[#C8102E]'
                  : 'hover:text-[#111317]'
              }`}
            >
              Track Order
            </button>
            <button
              type="button"
              onClick={() => setPage('admin')}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                page === 'admin'
                  ? 'text-[#C8102E] border-b-2 border-[#C8102E]'
                  : 'hover:text-[#111317]'
              }`}
            >
              Enterprise Admin
            </button>
            <button
              type="button"
              onClick={() => setPage('architecture')}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                page === 'architecture'
                  ? 'text-[#C8102E] border-b-2 border-[#C8102E]'
                  : 'hover:text-[#111317]'
              }`}
            >
              Architecture
            </button>
          </nav>

          <div className="shrink-0">
            {page === 'store' ? (
              <button
                type="button"
                onClick={() => setCartOpen(true)}
                className="inline-flex items-center gap-2 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold px-4 py-2 rounded-sm transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingBasket className="w-3.5 h-3.5" />
                <span className="tabular-nums">Basket ({cartCount})</span>
              </button>
            ) : isAuthenticated ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="bg-white border border-[#E2E5E9] hover:border-[#C8102E] text-[#111317] text-xs font-semibold px-4 py-2 rounded-sm transition-colors whitespace-nowrap shrink-0"
              >
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (page !== 'admin') {
                    setPage('admin');
                  } else {
                    handleGoogleSignIn();
                  }
                }}
                disabled={signingIn}
                className="bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold px-4 py-2 rounded-sm transition-colors whitespace-nowrap shrink-0"
              >
                {signingIn ? 'Signing In...' : 'Sign In'}
              </button>
            )}
          </div>
        </div>
      </header>

      {page === 'store' && (
        <StorefrontView
          branches={branches}
          categories={categories}
          products={products}
          loading={storeLoading}
          securityStatus={securityStatus}
          cart={cart}
          onAddToCart={handleAddToCart}
          onUpdateCartQty={handleUpdateCartQty}
          onClearCart={() => setCart([])}
          cartOpen={cartOpen}
          onSetCartOpen={setCartOpen}
          onOrderPlaced={(orderNum) => {
            setTrackedOrderNum(orderNum);
            setPage('track');
          }}
          onRefreshStorefront={loadStorefront}
        />
      )}

      {page === 'track' && (
        <TrackOrderView
          initialOrderNumber={trackedOrderNum}
          isSignedIn={isAuthenticated}
        />
      )}

      {page === 'architecture' && <ArchitectureView />}

      {page === 'admin' && (
        <>
          {!authReady ? (
            <div className="max-w-md mx-auto py-24 px-6 text-center text-sm text-[#5C6470]">
              Checking enterprise session...
            </div>
          ) : !isAuthenticated || !dbUser ? (
            <div className="max-w-md mx-auto py-14 px-6">
              <div className="bg-white border border-[#E2E5E9] p-8 space-y-5 rounded-sm">
                <div className="w-10 h-10 bg-[#FFF5F6] border border-[#F5C2C7] flex items-center justify-center text-[#C8102E] rounded-sm">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#C8102E] mb-1">
                    INNOWEAR · SMART ENTERPRISE ECOSYSTEM
                  </div>
                  <h1 className="font-display text-2xl font-bold text-[#111317]">
                    Enterprise Control Centre
                  </h1>
                  <p className="text-sm text-[#5C6470] mt-2 leading-relaxed">
                    {adminStatus?.needsFirstRunSetup
                      ? 'First-run setup: set your Admin password for the authorized account to claim InnoWear HQ access.'
                      : 'Sign in with your Admin email and password, or authenticate with Google to manage Zambia fashion boutiques, inventory, cash flow, and accounts.'}
                  </p>
                  {securityStatus && (
                    <div className="mt-4 p-3 border border-[#E2E5E9] bg-[#F8F9FA] text-xs space-y-1 rounded-sm">
                      <div className="flex items-center justify-between text-[#111317]">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <Clock className="w-3.5 h-3.5 text-[#C8102E]" />
                          <span>Zambia Time (CAT)</span>
                        </span>
                        <span className="font-mono tabular-nums font-bold text-[#C8102E]">
                          {securityStatus.zambiaShortTimeStr}
                        </span>
                      </div>
                      <div className="text-[#5C6470]">
                        {securityStatus.isStaffLockedNow
                          ? `Overnight security lock active (${securityStatus.closingTime}–${securityStatus.openingTime} CAT). Verified Admin access permitted 24h.`
                          : `Authorised store window open (${securityStatus.openingTime}–${securityStatus.closingTime} CAT).`}
                      </div>
                    </div>
                  )}
                </div>

                {authError && (
                  <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C] rounded-sm">
                    {authError}
                  </div>
                )}

                <form onSubmit={handleAdminPasswordSubmit} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#111317] mb-1.5">
                      Admin Email
                    </label>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="admin@rems.zm"
                      className="w-full border border-[#E2E5E9] bg-white px-3.5 py-2.5 text-sm text-[#111317] rounded-sm focus:outline-none focus:border-[#C8102E]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#111317] mb-1.5">
                      {adminStatus?.needsFirstRunSetup ? 'Set Admin Password' : 'Password'}
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete={
                          adminStatus?.needsFirstRunSetup ? 'new-password' : 'current-password'
                        }
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        placeholder={
                          adminStatus?.needsFirstRunSetup
                            ? 'Choose your admin password (min 8 chars)'
                            : 'Enter admin password'
                        }
                        className="w-full border border-[#E2E5E9] bg-white pl-3.5 pr-10 py-2.5 text-sm text-[#111317] rounded-sm focus:outline-none focus:border-[#C8102E]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5C6470] hover:text-[#111317]"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={signingIn}
                    className="w-full py-3 bg-[#C8102E] hover:bg-[#A60D26] disabled:opacity-60 text-white text-sm font-semibold rounded-sm inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>
                      {signingIn
                        ? 'Verifying...'
                        : adminStatus?.needsFirstRunSetup
                          ? 'Claim Admin Access & Sign In'
                          : 'Sign In as Admin'}
                    </span>
                  </button>
                </form>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-[#E2E5E9]" />
                  <span className="mx-3 text-[11px] uppercase tracking-wider text-[#5C6470]">
                    or
                  </span>
                  <div className="flex-grow border-t border-[#E2E5E9]" />
                </div>

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={signingIn}
                  className="w-full py-2.5 border border-[#E2E5E9] bg-[#F8F9FA] hover:border-[#1C1F24] text-[#111317] text-xs font-semibold rounded-sm transition-colors"
                >
                  {signingIn ? 'Opening Google Sign-In...' : 'Sign in with Google'}
                </button>
              </div>
            </div>
          ) : !isStaffMember ? (
            <div className="max-w-lg mx-auto py-20 px-6">
              <div className="bg-white border border-[#E2E5E9] p-8 space-y-4 rounded-sm">
                <h1 className="font-display text-xl font-bold text-[#111317]">
                  Customer Account Signed In
                </h1>
                <p className="text-sm text-[#5C6470]">
                  Signed in as <span className="font-semibold text-[#111317]">{dbUser.email}</span> with{' '}
                  <span className="font-semibold capitalize text-[#C8102E]">{dbUser.roleName}</span> permissions. Ask an InnoWear administrator to assign you a Cashier, Staff, Manager, or Admin role to access boutique terminal operations.
                </p>
                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setPage('store')}
                    className="px-4 py-2 bg-[#C8102E] text-white text-xs font-semibold rounded-sm"
                  >
                    Return to Online Store
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="px-4 py-2 border border-[#E2E5E9] text-xs font-semibold text-[#111317] rounded-sm"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            </div>
          ) : isLockedOut ? (
            <div className="max-w-lg mx-auto py-20 px-6">
              <div className="bg-white border border-[#C8102E] p-8 space-y-5 rounded-sm">
                <div className="w-11 h-11 bg-[#FFF5F6] border border-[#F5C2C7] flex items-center justify-center text-[#C8102E] rounded-sm">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-[#C8102E] mb-1">
                    Scheduled Overnight Security Lock
                  </div>
                  <h1 className="font-display text-2xl font-bold text-[#111317]">
                    Terminal Locked Until {securityStatus?.openingTime || '08:00'} CAT
                  </h1>
                  <p className="text-sm text-[#5C6470] mt-2 leading-relaxed">
                    Your account (<span className="text-[#111317] font-medium">{dbUser.email}</span> ·{' '}
                    <span className="capitalize">{dbUser.roleName}</span>) is automatically locked between{' '}
                    <span className="font-mono text-[#111317] font-semibold">
                      {securityStatus?.closingTime || '21:00'}
                    </span>{' '}
                    and{' '}
                    <span className="font-mono text-[#111317] font-semibold">
                      {securityStatus?.openingTime || '08:00'}
                    </span>{' '}
                    Zambia Time (CAT, UTC+2). Normal store access restores automatically at{' '}
                    <span className="font-mono text-[#C8102E] font-semibold">
                      {securityStatus?.openingTime || '08:00'}
                    </span>
                    .
                  </p>
                </div>
                <div className="p-3.5 border border-[#E2E5E9] bg-[#F8F9FA] flex items-center justify-between text-xs rounded-sm">
                  <span className="text-[#5C6470]">Current Zambia Time</span>
                  <span className="font-mono tabular-nums text-[#C8102E] font-bold">
                    {securityStatus?.zambiaTimeStr || '--:--:--'} CAT
                  </span>
                </div>
                <div className="flex flex-wrap gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setPage('store')}
                    className="px-4 py-2.5 bg-[#C8102E] text-white text-xs font-semibold rounded-sm"
                  >
                    Open Customer Storefront
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="px-4 py-2.5 border border-[#E2E5E9] text-[#111317] text-xs font-semibold rounded-sm"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <AdminDashboard
              currentUser={dbUser}
              branches={branches}
              initialSecurityStatus={securityStatus}
              onSystemLocked={(st) => {
                setSecurityStatus(st);
                setIsLockedOut(true);
              }}
              onSecurityUpdated={(st) => {
                setSecurityStatus(st);
              }}
              onOpenStorefront={() => setPage('store')}
              onSignOut={handleSignOut}
            />
          )}
        </>
      )}
    </div>
  );
}
