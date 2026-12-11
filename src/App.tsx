import { useCallback, useEffect, useMemo, useState } from 'react';
import { AboutAndFaq } from './components/AboutAndFaq';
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

interface StoredOrderRef {
  order_id: string;
  access_token?: string;
}

export default function App() {
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [selectedBook, setSelectedBook] = useState<Ebook | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [drawerInitialView, setDrawerInitialView] = useState<DrawerView | undefined>(
    undefined
  );
  const [activeOrder, setActiveOrder] = useState<ActiveOrderState | null>(null);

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

      <Footer onOpenRecovery={handleOpenRecovery} />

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
          if (activeOrder && activeOrder.status !== 'pending') {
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
