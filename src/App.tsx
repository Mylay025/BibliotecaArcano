import { useCallback, useEffect, useMemo, useState } from 'react';
import { AboutAndFaq } from './components/AboutAndFaq';
import { AdminPanel } from './components/AdminPanel';
import { BookDetailModal } from './components/BookDetailModal';
import {
  ActiveOrderState,
  CartDrawer,
  DrawerView,
} from './components/CartDrawer';
import { CatalogSection } from './components/CatalogSection';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { EBOOKS } from './data/ebooks';
import { CartItem, Ebook } from './types/ebook';

const STORAGE_ORDER_REF_KEY = 'aa_active_order_ref_v1';
const STORAGE_VISIT_DATE_KEY = 'aa_visit_tracked_date';
const STORAGE_VISITOR_UID_KEY = 'aa_visitor_uid';

function getTodayBrazilDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getOrCreateVisitorUid(): string | null {
  try {
    const existing = window.localStorage.getItem(STORAGE_VISITOR_UID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) {
      return existing;
    }
    const bytes = new Uint8Array(12);
    window.crypto.getRandomValues(bytes);
    const created = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(
      ''
    );
    window.localStorage.setItem(STORAGE_VISITOR_UID_KEY, created);
    return created;
  } catch {
    return null;
  }
}

interface StoredOrderRef {
  order_id: string;
  access_token?: string;
}

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(
    () => window.location.pathname === '/admin'
  );
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [selectedBook, setSelectedBook] = useState<Ebook | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [drawerInitialView, setDrawerInitialView] = useState<DrawerView | undefined>(
    undefined
  );
  const [activeOrder, setActiveOrder] = useState<ActiveOrderState | null>(null);

  useEffect(() => {
    const handlePopState = () => {
      setIsAdminRoute(window.location.pathname === '/admin');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateToAdmin = useCallback(() => {
    if (window.location.pathname !== '/admin') {
      window.history.pushState({}, '', '/admin');
    }
    setIsAdminRoute(true);
    window.scrollTo({ top: 0 });
  }, []);

  const navigateToStore = useCallback(() => {
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setIsAdminRoute(false);
    window.scrollTo({ top: 0 });
  }, []);

  // Lightweight daily unique visit ping (never fires on /admin, max 1 request/day)
  useEffect(() => {
    if (isAdminRoute) return;

    const today = getTodayBrazilDate();
    try {
      const lastTracked = window.localStorage.getItem(STORAGE_VISIT_DATE_KEY);
      if (lastTracked === today) return;
    } catch {
      // Proceed without localStorage cache
    }

    const visitorId = getOrCreateVisitorUid();
    fetch('/api/track-visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(visitorId ? { visitor_id: visitorId } : {}),
    })
      .then((res) => {
        if (res.ok) {
          try {
            window.localStorage.setItem(STORAGE_VISIT_DATE_KEY, today);
          } catch {
            // Ignore storage errors
          }
        }
      })
      .catch(() => {
        // Ignore silent tracking errors
      });
  }, [isAdminRoute]);

  const persistOrderReference = useCallback((order: ActiveOrderState | null) => {
    try {
      // Only persist pending PIX orders so approved downloads never linger automatically
      if (!order || order.status !== 'pending') {
        window.localStorage.removeItem(STORAGE_ORDER_REF_KEY);
        return;
      }
      const ref: StoredOrderRef = {
        order_id: order.order_id,
        access_token: order.access_token,
      };
      window.localStorage.setItem(STORAGE_ORDER_REF_KEY, JSON.stringify(ref));
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, []);

  // Recover active or approved order securely from backend via URL params or stored reference.
  // Never trusts localStorage as proof of payment — always validates against PostgreSQL + Mercado Pago.
  useEffect(() => {
    let cancelled = false;

    const restoreOrder = async () => {
      const urlParams = new URLSearchParams(window.location.search);
      const urlOrderId = urlParams.get('pedido')?.trim();
      const urlAccessToken = urlParams.get('chave')?.trim();

      let orderId = urlOrderId || '';
      let accessToken = urlAccessToken || '';
      const fromUrl = Boolean(urlOrderId && urlAccessToken);

      if (!orderId) {
        try {
          const raw = window.localStorage.getItem(STORAGE_ORDER_REF_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as StoredOrderRef;
            orderId = parsed.order_id || '';
            accessToken = parsed.access_token || '';
          }
        } catch {
          return;
        }
      }

      if (!orderId || !accessToken) return;

      try {
        const res = await fetch('/api/order-recovery', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            order_id: orderId,
            access_token: accessToken,
          }),
        });
        if (!res.ok) {
          if (res.status === 404 || res.status === 403) {
            persistOrderReference(null);
          }
          return;
        }
        const data = (await res.json()) as ActiveOrderState;
        if (cancelled) return;

        const restored: ActiveOrderState = {
          ...data,
          access_token: accessToken,
        };

        // Approved orders are only shown again via explicit "Recuperar Pedido"
        if (restored.status === 'approved' && !fromUrl) {
          persistOrderReference(null);
          return;
        }

        setActiveOrder(restored);
        persistOrderReference(restored);

        if (fromUrl || restored.status === 'pending') {
          setDrawerInitialView(
            restored.status === 'approved' ? 'confirmed' : 'pix_payment'
          );
          setIsCartOpen(true);
        }
      } catch {
        // Ignore silent restore errors
      }
    };

    restoreOrder();
    return () => {
      cancelled = true;
    };
  }, [persistOrderReference]);

  const totalCartCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const cartBookIds = useMemo(
    () => new Set(cartItems.map((item) => item.ebook.id)),
    [cartItems]
  );

  const handleAddToCart = (ebook: Ebook) => {
    setCartItems((prev) => {
      const existing = prev.find((item) => item.ebook.id === ebook.id);
      if (existing) {
        return prev.map((item) =>
          item.ebook.id === ebook.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { ebook, quantity: 1 }];
    });
  };

  const handleBuyNow = (ebook: Ebook) => {
    setCartItems((prev) => {
      const exists = prev.some((item) => item.ebook.id === ebook.id);
      if (exists) return prev;
      return [...prev, { ebook, quantity: 1 }];
    });
    setSelectedBook(null);
    setDrawerInitialView('checkout');
    setIsCartOpen(true);
  };

  const handleUpdateQuantity = (bookId: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((item) =>
          item.ebook.id === bookId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveItem = (bookId: string) => {
    setCartItems((prev) => prev.filter((item) => item.ebook.id !== bookId));
  };

  const handleClearCart = () => {
    setCartItems([]);
  };

  const handleOrderCreated = useCallback(
    (order: ActiveOrderState) => {
      setActiveOrder(order);
      persistOrderReference(order);
    },
    [persistOrderReference]
  );

  const handleOrderUpdated = useCallback(
    (order: ActiveOrderState) => {
      setActiveOrder(order);
      persistOrderReference(order);
    },
    [persistOrderReference]
  );

  const handleClearActiveOrder = useCallback(() => {
    setActiveOrder(null);
    persistOrderReference(null);
  }, [persistOrderReference]);

  const handleOpenCart = () => {
    setDrawerInitialView('cart');
    setIsCartOpen(true);
  };

  const handleOpenRecovery = () => {
    setDrawerInitialView('recover');
    setIsCartOpen(true);
  };

  const scrollToCatalog = () => {
    document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth' });
  };

  if (isAdminRoute) {
    return <AdminPanel onBackToStore={navigateToStore} />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#101010] text-[#E7DDC9]">
      <Header cartCount={totalCartCount} onOpenCart={handleOpenCart} />

      <main className="flex-1">
        <Hero
          totalBooks={EBOOKS.length}
          onExploreCatalog={scrollToCatalog}
          onOpenRecovery={handleOpenRecovery}
        />

        <CatalogSection
          ebooks={EBOOKS}
          cartBookIds={cartBookIds}
          onSelectBook={setSelectedBook}
          onAddToCart={handleAddToCart}
        />

        <AboutAndFaq />
      </main>

      <Footer
        onOpenRecovery={handleOpenRecovery}
        onOpenAdmin={navigateToAdmin}
      />

      <BookDetailModal
        ebook={selectedBook}
        inCart={selectedBook ? cartBookIds.has(selectedBook.id) : false}
        onClose={() => setSelectedBook(null)}
        onAddToCart={handleAddToCart}
        onBuyNow={handleBuyNow}
      />

      <CartDrawer
        isOpen={isCartOpen}
        initialView={drawerInitialView}
        activeOrder={activeOrder}
        items={cartItems}
        onClose={() => {
          setIsCartOpen(false);
          setDrawerInitialView(undefined);
          if (activeOrder) {
            handleClearActiveOrder();
          }
        }}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onClearCart={handleClearCart}
        onOrderCreated={handleOrderCreated}
        onOrderUpdated={handleOrderUpdated}
        onClearActiveOrder={handleClearActiveOrder}
      />
    </div>
  );
}
