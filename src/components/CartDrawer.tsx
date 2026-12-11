import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Loader2,
  Minus,
  Plus,
  QrCode,
  RefreshCw,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { formatBRL } from '../data/ebooks';
import { CartItem, CoverMotif } from '../types/ebook';
import { BookCover } from './BookCover';

export type DrawerView = 'cart' | 'checkout' | 'pix_payment' | 'confirmed' | 'recover';

export type OrderStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'refunded'
  | 'expired';

export interface ActiveOrderState {
  order_id: string;
  access_token?: string;
  payment_id?: string | null;
  charge_id?: string | null;
  status: OrderStatus;
  subtotal: number;
  discount: number;
  total_amount: number;
  qr_code_image?: string | null;
  pix_copy_paste?: string | null;
  expires_at?: string | null;
  paid_at?: string | null;
  products: Array<{
    id: string;
    title: string;
    subtitle: string;
    formats: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    spineTone: 'obsidian' | 'burgundy' | 'charcoal' | 'oxblood';
    motif: string;
    coverImage?: string;
  }>;
}

interface CartDrawerProps {
  isOpen: boolean;
  initialView?: DrawerView;
  activeOrder: ActiveOrderState | null;
  items: CartItem[];
  onClose: () => void;
  onUpdateQuantity: (bookId: string, delta: number) => void;
  onRemoveItem: (bookId: string) => void;
  onClearCart: () => void;
  onOrderCreated: (order: ActiveOrderState) => void;
  onOrderUpdated: (order: ActiveOrderState) => void;
  onClearActiveOrder: () => void;
}

function parseFilenameFromContentDisposition(
  headerValue: string | null,
  fallback: string
): string {
  if (!headerValue) return fallback;
  const utf8Match = headerValue.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      return utf8Match[1];
    }
  }
  const plainMatch = headerValue.match(/filename="?([^";]+)"?/i);
  if (plainMatch?.[1]) {
    return plainMatch[1];
  }
  return fallback;
}

async function safeParseJsonResponse(
  response: Response
): Promise<{ data: Record<string, unknown> | null; rawText: string }> {
  const rawText = await response.text();
  if (!rawText) {
    return { data: null, rawText: '' };
  }
  try {
    const parsed = JSON.parse(rawText) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { data: parsed as Record<string, unknown>, rawText };
    }
    return { data: null, rawText };
  } catch {
    return { data: null, rawText };
  }
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  initialView,
  activeOrder,
  items,
  onClose,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onOrderCreated,
  onOrderUpdated,
  onClearActiveOrder,
}) => {
  const [view, setView] = useState<DrawerView>('cart');
  const [formError, setFormError] = useState('');
  const [isCreatingCharge, setIsCreatingCharge] = useState(false);

  const [qrLoadError, setQrLoadError] = useState(false);
  const [copiedPix, setCopiedPix] = useState(false);
  const [copiedCredentials, setCopiedCredentials] = useState(false);
  const [pollingError, setPollingError] = useState('');

  // Protected download state per e-book
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadSuccessIds, setDownloadSuccessIds] = useState<Record<string, boolean>>({});
  const [deliveryMessages, setDeliveryMessages] = useState<Record<string, string>>({});

  // Guest order recovery (no login, no email — order code + access key)
  const [recoverOrderId, setRecoverOrderId] = useState('');
  const [recoverAccessToken, setRecoverAccessToken] = useState('');
  const [recoverError, setRecoverError] = useState('');
  const [isRecovering, setIsRecovering] = useState(false);

  const idempotencyKeyRef = useRef<string>('');

  // Sync drawer view strictly with the requested opening mode (bag defaults to 'cart')
  useEffect(() => {
    if (!isOpen) return;
    if (initialView) {
      setView(initialView);
      return;
    }
    setView('cart');
  }, [isOpen, initialView]);

  const handleCloseDrawer = useCallback(() => {
    if (activeOrder) {
      onClearActiveOrder();
      setView('cart');
    }
    onClose();
  }, [activeOrder, onClearActiveOrder, onClose]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleCloseDrawer();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleCloseDrawer]);

  // Reset idempotency key when cart items change
  useEffect(() => {
    idempotencyKeyRef.current = '';
  }, [items]);

  // Automatic 3-second polling while PIX payment is pending
  useEffect(() => {
    if (!activeOrder || activeOrder.status !== 'pending' || !activeOrder.access_token) {
      return;
    }

    let cancelled = false;

    const pollStatus = async () => {
      try {
        const params = new URLSearchParams({
          order_id: activeOrder.order_id,
          access_token: activeOrder.access_token!,
        });

        const res = await fetch(`/api/payment-status?${params.toString()}`);
        if (!res.ok) {
          return;
        }
        const data = (await res.json()) as ActiveOrderState;
        if (cancelled) return;

        setPollingError('');
        if (data.status !== activeOrder.status) {
          onOrderUpdated({
            ...activeOrder,
            ...data,
          });
          if (data.status === 'approved') {
            setView('confirmed');
          }
        }
      } catch {
        if (!cancelled) {
          setPollingError(
            'Conexão instável ao verificar pagamento. Tentando novamente...'
          );
        }
      }
    };

    const intervalId = window.setInterval(pollStatus, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [activeOrder, onOrderUpdated]);

  const copyTextToClipboard = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        return true;
      } catch {
        return false;
      }
    }
  }, []);

  if (!isOpen) return null;

  const subtotal = items.reduce(
    (sum, item) => sum + item.ebook.price * item.quantity,
    0
  );
  const finalTotal = Math.round(subtotal * 100) / 100;

  const handleCreatePixPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      setFormError('Adicione pelo menos um e-book antes de gerar o PIX.');
      return;
    }

    setFormError('');
    setQrLoadError(false);
    setIsCreatingCharge(true);

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `req-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }

    try {
      const response = await fetch('/api/create-payment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          payment_method: 'pix',
          items: items.map((item) => ({
            id: item.ebook.id,
            quantity: item.quantity,
          })),
        }),
      });

      const { data } = await safeParseJsonResponse(response);
      if (!response.ok || !data) {
        setFormError(
          data && typeof data.error === 'string'
            ? data.error
            : `O servidor retornou uma resposta inesperada (HTTP ${response.status}). Atualize a página e tente novamente.`
        );
        return;
      }

      const createdOrder: ActiveOrderState = {
        order_id: String(data.order_id),
        access_token:
          typeof data.access_token === 'string' ? data.access_token : undefined,
        payment_id: typeof data.payment_id === 'string' ? data.payment_id : null,
        charge_id: typeof data.charge_id === 'string' ? data.charge_id : null,
        status: (data.status as OrderStatus) || 'pending',
        subtotal: Number(data.subtotal ?? subtotal),
        discount: Number(data.discount ?? 0),
        total_amount: Number(data.total_amount ?? finalTotal),
        qr_code_image:
          typeof data.qr_code_image === 'string' ? data.qr_code_image : null,
        pix_copy_paste:
          typeof data.pix_copy_paste === 'string' ? data.pix_copy_paste : null,
        expires_at:
          typeof data.expires_at === 'string' ? data.expires_at : null,
        products: (Array.isArray(data.products) ? data.products : []) as ActiveOrderState['products'],
      };

      onOrderCreated(createdOrder);
      onClearCart();
      idempotencyKeyRef.current = '';
      setView(createdOrder.status === 'approved' ? 'confirmed' : 'pix_payment');
    } catch {
      setFormError(
        'Não foi possível alcançar o servidor de pagamento. Atualize a página ou tente novamente em instantes.'
      );
    } finally {
      setIsCreatingCharge(false);
    }
  };

  const handleCopyPix = async () => {
    if (!activeOrder?.pix_copy_paste) return;
    const ok = await copyTextToClipboard(activeOrder.pix_copy_paste);
    if (ok) {
      setCopiedPix(true);
      window.setTimeout(() => setCopiedPix(false), 2500);
    }
  };

  const combinedOrderCredentials = activeOrder
    ? activeOrder.access_token
      ? `Código do pedido: ${activeOrder.order_id}\nChave: ${activeOrder.access_token}`
      : `Código do pedido: ${activeOrder.order_id}`
    : '';

  const handleCopyOrderCredentials = async () => {
    if (!combinedOrderCredentials) return;
    const ok = await copyTextToClipboard(combinedOrderCredentials);
    if (ok) {
      setCopiedCredentials(true);
      window.setTimeout(() => setCopiedCredentials(false), 2500);
    }
  };

  const handleDownloadEbook = async (productId: string, productTitle: string) => {
    if (!activeOrder || !activeOrder.access_token) return;
    setDownloadingId(productId);
    setDeliveryMessages((prev) => ({ ...prev, [productId]: '' }));

    try {
      const params = new URLSearchParams({
        order_id: activeOrder.order_id,
        product_id: productId,
        access_token: activeOrder.access_token,
      });

      const res = await fetch(`/api/download?${params.toString()}`);
      const contentType = res.headers.get('content-type') || '';

      if (!res.ok || contentType.includes('application/json') || contentType.includes('text/html')) {
        const { data } = await safeParseJsonResponse(res);
        setDeliveryMessages((prev) => ({
          ...prev,
          [productId]:
            data && typeof data.error === 'string'
              ? data.error
              : `Não foi possível validar o download do e-book (HTTP ${res.status}).`,
        }));
        return;
      }

      const blob = await res.blob();
      const suggestedName = parseFilenameFromContentDisposition(
        res.headers.get('content-disposition'),
        `${productTitle}.pdf`
      );
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = suggestedName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);

      setDownloadSuccessIds((prev) => ({ ...prev, [productId]: true }));
    } catch {
      setDeliveryMessages((prev) => ({
        ...prev,
        [productId]: 'Erro de conexão ao baixar o arquivo protegido.',
      }));
    } finally {
      setDownloadingId(null);
    }
  };

  const handleRecoverOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedOrder = recoverOrderId.trim().toUpperCase();
    const trimmedToken = recoverAccessToken.trim();

    if (!trimmedOrder) {
      setRecoverError('Informe o código do pedido (ex.: AA-1A2B3C4D5E).');
      return;
    }
    if (!trimmedToken) {
      setRecoverError('Informe a chave de acesso gerada na sua compra.');
      return;
    }

    setRecoverError('');
    setIsRecovering(true);

    try {
      const res = await fetch('/api/order-recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: trimmedOrder,
          access_token: trimmedToken,
        }),
      });
      const { data } = await safeParseJsonResponse(res);

      if (!res.ok || !data) {
        setRecoverError(
          data && typeof data.error === 'string'
            ? data.error
            : `Não foi possível consultar o pedido (HTTP ${res.status}).`
        );
        return;
      }

      const recovered: ActiveOrderState = {
        order_id: String(data.order_id),
        access_token: trimmedToken,
        payment_id: typeof data.payment_id === 'string' ? data.payment_id : null,
        charge_id: typeof data.charge_id === 'string' ? data.charge_id : null,
        status: (data.status as OrderStatus) || 'pending',
        subtotal: Number(data.subtotal),
        discount: Number(data.discount),
        total_amount: Number(data.total_amount),
        qr_code_image:
          typeof data.qr_code_image === 'string' ? data.qr_code_image : null,
        pix_copy_paste:
          typeof data.pix_copy_paste === 'string' ? data.pix_copy_paste : null,
        expires_at:
          typeof data.expires_at === 'string' ? data.expires_at : null,
        paid_at: typeof data.paid_at === 'string' ? data.paid_at : null,
        products: (Array.isArray(data.products) ? data.products : []) as ActiveOrderState['products'],
      };

      onOrderUpdated(recovered);
      setView(recovered.status === 'approved' ? 'confirmed' : 'pix_payment');
    } catch {
      setRecoverError('Falha ao consultar o pedido. Tente novamente.');
    } finally {
      setIsRecovering(false);
    }
  };

  const drawerTitle =
    view === 'confirmed'
      ? 'Biblioteca Liberada'
      : view === 'pix_payment'
      ? 'Pagamento via PIX'
      : view === 'checkout'
      ? 'Finalizar Compra'
      : view === 'recover'
      ? 'Recuperar Pedido'
      : 'Sua Sacola';

  const isFailedStatus =
    activeOrder?.status === 'expired' ||
    activeOrder?.status === 'rejected' ||
    activeOrder?.status === 'cancelled' ||
    activeOrder?.status === 'refunded';

  const failedStatusCopy = (() => {
    switch (activeOrder?.status) {
      case 'expired':
        return {
          title: 'Cobrança PIX expirada',
          description:
            'O prazo desta cobrança foi encerrado sem confirmação. Retorne à sacola para gerar um novo PIX quando desejar.',
        };
      case 'rejected':
        return {
          title: 'Pagamento recusado',
          description:
            'O pagamento não foi autorizado pela instituição financeira. Você pode iniciar um novo pedido via PIX.',
        };
      case 'cancelled':
        return {
          title: 'Pagamento cancelado',
          description:
            'Esta cobrança PIX foi cancelada e não houve liberação dos e-books. Gere um novo PIX para concluir sua compra.',
        };
      case 'refunded':
        return {
          title: 'Pagamento estornado',
          description:
            'Esta transação foi reembolsada no Mercado Pago e o acesso ao download foi encerrado.',
        };
      default:
        return {
          title: 'Não foi possível confirmar o pagamento',
          description:
            'Tente gerar uma nova cobrança PIX para liberar seus e-books.',
        };
    }
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={drawerTitle}
      onClick={handleCloseDrawer}
    >
      <aside
        className="w-full max-w-lg h-full bg-[#141311] border-l border-[#C69A43]/30 flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-[#C69A43]/20 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {view === 'pix_payment' ? (
              <QrCode className="w-5 h-5 text-[#C69A43] shrink-0" aria-hidden="true" />
            ) : view === 'confirmed' ? (
              <CheckCircle2 className="w-5 h-5 text-[#C69A43] shrink-0" aria-hidden="true" />
            ) : view === 'recover' ? (
              <KeyRound className="w-5 h-5 text-[#C69A43] shrink-0" aria-hidden="true" />
            ) : (
              <ShoppingBag className="w-5 h-5 text-[#C69A43] shrink-0" aria-hidden="true" />
            )}
            <h2 className="font-display text-lg font-semibold text-[#E7DDC9] truncate">
              {drawerTitle}
            </h2>
          </div>

          <button
            type="button"
            onClick={handleCloseDrawer}
            aria-label="Fechar painel"
            className="w-10 h-10 inline-flex items-center justify-center rounded-md hover:bg-[#54252C]/60 text-[#E7DDC9]/80 hover:text-[#E7DDC9] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C69A43]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* VIEW 1: CONFIRMED LIBRARY */}
          {view === 'confirmed' && activeOrder ? (
            <div className="space-y-6">
              <div className="p-5 rounded-lg bg-gradient-to-br from-[#54252C]/45 via-[#251618] to-[#171512] border border-[#C69A43]/45 space-y-3">
                <div className="flex items-start gap-2.5 text-[#C69A43]">
                  <CheckCircle2 className="w-6 h-6 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1">
                    <h3 className="font-display text-lg sm:text-xl font-semibold text-[#E7DDC9] leading-snug">
                      Concluído. Importante copiar o código e a chave para futuramente conseguir recuperar o seu pedido.
                    </h3>
                    <p className="text-xs font-medium text-[#C69A43]">
                      Obrigado por comprar na Biblioteca Arcano!
                    </p>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[#C69A43]/20 flex items-center justify-between gap-2 text-xs text-[#E7DDC9]/75">
                  <span className="text-[#E7DDC9]/55">Total pago via PIX</span>
                  <span className="font-semibold text-[#C69A43] tabular-nums">
                    {formatBRL(activeOrder.total_amount)}
                  </span>
                </div>
              </div>

              {/* Unified Order Code + Access Key copyable field */}
              <div className="p-3.5 rounded-md bg-[#1a1815] border border-[#C69A43]/20 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="space-y-0.5">
                    <label
                      htmlFor="order-credentials-field"
                      className="block text-xs font-medium text-[#E7DDC9]"
                    >
                      Código do pedido e chave de acesso
                    </label>
                    <p className="text-[11px] text-[#E7DDC9]/65 leading-relaxed">
                      Copie os dois juntos e salve onde preferir para baixar seus e-books novamente em Recuperar pedido.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyOrderCredentials}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-md border border-[#C69A43]/35 hover:border-[#C69A43] text-xs font-medium text-[#E7DDC9] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedCredentials ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#C69A43]" aria-hidden="true" />
                        <span>Copiado!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#C69A43]" aria-hidden="true" />
                        <span>Copiar código e chave</span>
                      </>
                    )}
                  </button>
                </div>

                <textarea
                  id="order-credentials-field"
                  readOnly
                  rows={2}
                  value={combinedOrderCredentials}
                  onClick={(e) => (e.target as HTMLTextAreaElement).select()}
                  className="w-full p-2.5 rounded bg-[#101010] border border-[#C69A43]/20 text-[11px] text-[#E7DDC9]/85 font-mono leading-relaxed resize-none focus:outline-none focus:border-[#C69A43]"
                />
              </div>

              {/* Purchased E-books Cards */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#C69A43]">
                  E-books Liberados ({activeOrder.products.length})
                </h4>

                <div className="space-y-3">
                  {activeOrder.products.map((book) => {
                    const msg = deliveryMessages[book.id];
                    const isDownloading = downloadingId === book.id;
                    const downloaded = downloadSuccessIds[book.id];

                    return (
                      <div
                        key={book.id}
                        className="p-3.5 rounded-lg bg-[#191714] border border-[#C69A43]/30 space-y-3"
                      >
                        <div className="flex gap-3.5 items-center">
                          <div className="w-16 shrink-0">
                            <BookCover
                              title={book.title}
                              subtitle={book.subtitle}
                              motif={book.motif as CoverMotif}
                              spineTone={book.spineTone}
                              coverImage={book.coverImage}
                              compact
                            />
                          </div>

                          <div className="flex-1 min-w-0 space-y-1">
                            <h5 className="font-display text-sm sm:text-base font-semibold text-[#E7DDC9] leading-snug">
                              {book.title}
                            </h5>
                            <p className="text-xs text-[#E7DDC9]/65">{book.formats}</p>
                            {book.quantity > 1 && (
                              <p className="text-[11px] text-[#C69A43] tabular-nums">
                                Quantidade: {book.quantity}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col gap-2">
                          <button
                            type="button"
                            disabled={isDownloading}
                            onClick={() => handleDownloadEbook(book.id, book.title)}
                            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#C69A43] hover:bg-[#d5aa53] disabled:opacity-60 text-[#101010] text-sm font-bold tracking-wide transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E7DDC9]"
                          >
                            {isDownloading ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                                <span>PREPARANDO DOWNLOAD...</span>
                              </>
                            ) : (
                              <>
                                <Download className="w-4 h-4" aria-hidden="true" />
                                <span>BAIXAR MEU E-BOOK</span>
                              </>
                            )}
                          </button>

                          {downloaded && (
                            <p className="text-xs text-[#C69A43] flex items-center gap-1.5">
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Download iniciado. Caso precise, clique novamente.</span>
                            </p>
                          )}

                          {msg && (
                            <p className="text-xs text-[#E7DDC9]/85 bg-[#54252C]/40 border border-[#C69A43]/30 rounded-md px-3 py-2 leading-relaxed">
                              {msg}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClearActiveOrder();
                  setView('cart');
                  onClose();
                }}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-md border border-[#C69A43]/40 text-sm font-medium text-[#E7DDC9] hover:bg-[#54252C]/40 transition-colors cursor-pointer"
              >
                Voltar à Biblioteca Arcano
              </button>
            </div>
          ) : view === 'pix_payment' && activeOrder ? (
            /* VIEW 2: PIX PAYMENT SCREEN */
            <div className="space-y-5">
              {isFailedStatus ? (
                <div className="p-5 rounded-lg bg-[#54252C]/40 border border-[#C69A43]/45 space-y-4 text-center">
                  <AlertCircle className="w-9 h-9 text-[#C69A43] mx-auto" aria-hidden="true" />
                  <div className="space-y-1">
                    <h3 className="font-display text-lg font-semibold text-[#E7DDC9]">
                      {failedStatusCopy.title}
                    </h3>
                    <p className="text-sm text-[#E7DDC9]/75">
                      {failedStatusCopy.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClearActiveOrder();
                      setView('cart');
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#C69A43] hover:bg-[#d5aa53] text-[#101010] text-sm font-semibold cursor-pointer"
                  >
                    Voltar ao Catálogo
                  </button>
                </div>
              ) : (
                <>
                  {/* Order Amount & Code Header */}
                  <div className="p-4 rounded-lg bg-[#1a1815] border border-[#C69A43]/25 flex items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <span className="block text-[11px] text-[#E7DDC9]/60">
                        Código do pedido
                      </span>
                      <strong className="text-sm text-[#E7DDC9] tabular-nums">
                        {activeOrder.order_id}
                      </strong>
                    </div>
                    <div className="text-right">
                      <span className="block text-[11px] text-[#E7DDC9]/60">
                        Valor do PIX
                      </span>
                      <span className="text-xl font-semibold text-[#C69A43] tabular-nums">
                        {formatBRL(activeOrder.total_amount)}
                      </span>
                    </div>
                  </div>

                  {/* Large QR Code */}
                  <div className="p-5 rounded-lg bg-[#191714] border border-[#C69A43]/30 flex flex-col items-center gap-4 text-center">
                    {activeOrder.qr_code_image && !qrLoadError ? (
                      <div className="p-3 rounded-lg bg-white shadow-md">
                        <img
                          src={activeOrder.qr_code_image}
                          alt="QR Code PIX do Mercado Pago para pagamento do pedido"
                          onError={() => setQrLoadError(true)}
                          className="w-52 h-52 sm:w-56 sm:h-56 object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-full p-4 rounded-md bg-[#54252C]/35 border border-[#C69A43]/30 text-xs text-[#E7DDC9]/85 space-y-1">
                        <p className="font-medium text-[#C69A43]">
                          Não foi possível exibir a imagem do QR Code
                        </p>
                        <p>Use o código PIX Copia e Cola abaixo no aplicativo do seu banco.</p>
                      </div>
                    )}

                    {/* PIX Copia e Cola */}
                    {activeOrder.pix_copy_paste && (
                      <div className="w-full space-y-2.5 text-left">
                        <label
                          htmlFor="pix-copy-paste-field"
                          className="block text-xs font-medium text-[#E7DDC9]/80"
                        >
                          Código PIX Copia e Cola
                        </label>
                        <textarea
                          id="pix-copy-paste-field"
                          readOnly
                          rows={3}
                          value={activeOrder.pix_copy_paste}
                          onClick={(e) => (e.target as HTMLTextAreaElement).select()}
                          className="w-full p-2.5 rounded-md bg-[#101010] border border-[#C69A43]/25 text-xs text-[#E7DDC9]/85 font-mono break-all focus:outline-none focus:border-[#C69A43]"
                        />
                        <button
                          type="button"
                          onClick={handleCopyPix}
                          className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#C69A43] hover:bg-[#d5aa53] text-[#101010] text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E7DDC9]"
                        >
                          {copiedPix ? (
                            <>
                              <Check className="w-4 h-4" aria-hidden="true" />
                              <span>Código PIX copiado!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4" aria-hidden="true" />
                              <span>Copiar código PIX</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Live Waiting Status */}
                  <div className="p-4 rounded-lg bg-[#54252C]/25 border border-[#C69A43]/30 space-y-2">
                    <div className="flex items-center gap-2.5 text-[#C69A43]">
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                      <span className="text-sm font-semibold">
                        Aguardando confirmação do pagamento...
                      </span>
                    </div>
                    <p className="text-xs text-[#E7DDC9]/80 leading-relaxed">
                      Abra o aplicativo do seu banco, pague via QR Code ou Copia e Cola e mantenha esta tela aberta. Assim que o Mercado Pago aprovar o PIX, o botão de download aparecerá automaticamente aqui.
                    </p>
                    {pollingError && (
                      <p className="text-xs text-[#E7DDC9]/70 pt-1">{pollingError}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onClearActiveOrder();
                      setView('cart');
                    }}
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-[#54252C]/80 hover:bg-[#54252C] border border-[#C69A43]/55 hover:border-[#C69A43] text-sm font-semibold text-[#E7DDC9] shadow-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C69A43]"
                  >
                    <X className="w-4 h-4 text-[#C69A43]" aria-hidden="true" />
                    <span>Cancelar e iniciar outro pedido</span>
                  </button>
                </>
              )}
            </div>
          ) : view === 'recover' ? (
            /* VIEW 3: GUEST ORDER RECOVERY (NO LOGIN / NO EMAIL) */
            <div className="space-y-5">
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-semibold text-[#E7DDC9]">
                  Acessar compra anterior
                </h3>
                <p className="text-xs sm:text-sm text-[#E7DDC9]/75 leading-relaxed">
                  Informe o código do pedido e a chave de acesso exibida após a compra para recuperar seus downloads sem precisar de login ou e-mail.
                </p>
              </div>

              <form onSubmit={handleRecoverOrder} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="recover-order-id"
                    className="block text-xs font-medium text-[#E7DDC9]/85"
                  >
                    Código do pedido
                  </label>
                  <input
                    id="recover-order-id"
                    type="text"
                    required
                    value={recoverOrderId}
                    onChange={(e) => {
                      const val = e.target.value;
                      const orderMatch = val.match(/AA-[A-Z0-9]+/i);
                      const keyMatch = val.match(/Chave:\s*([a-zA-Z0-9_-]+)/i);
                      if (orderMatch && keyMatch) {
                        setRecoverOrderId(orderMatch[0].toUpperCase());
                        setRecoverAccessToken(keyMatch[1]);
                      } else {
                        setRecoverOrderId(val);
                      }
                    }}
                    placeholder="Ex.: AA-1A2B3C4D5E"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-md bg-[#1a1815] border border-[#C69A43]/30 focus:border-[#C69A43] text-sm text-[#E7DDC9] placeholder:text-[#E7DDC9]/40 focus:outline-none uppercase"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="recover-access-token"
                    className="block text-xs font-medium text-[#E7DDC9]/85"
                  >
                    Chave de acesso do pedido
                  </label>
                  <input
                    id="recover-access-token"
                    type="text"
                    required
                    value={recoverAccessToken}
                    onChange={(e) => {
                      const val = e.target.value;
                      const orderMatch = val.match(/AA-[A-Z0-9]+/i);
                      const keyMatch = val.match(/Chave:\s*([a-zA-Z0-9_-]+)/i);
                      if (orderMatch && keyMatch) {
                        setRecoverOrderId(orderMatch[0].toUpperCase());
                        setRecoverAccessToken(keyMatch[1]);
                      } else {
                        setRecoverAccessToken(val);
                      }
                    }}
                    placeholder="Cole a chave privada do seu pedido"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-md bg-[#1a1815] border border-[#C69A43]/30 focus:border-[#C69A43] text-sm text-[#E7DDC9] placeholder:text-[#E7DDC9]/40 focus:outline-none font-mono"
                  />
                </div>

                {recoverError && (
                  <p
                    role="alert"
                    className="text-xs text-[#E7DDC9] bg-[#54252C] px-3 py-2.5 rounded-md border border-[#C69A43]/40"
                  >
                    {recoverError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isRecovering}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-[#C69A43] hover:bg-[#d5aa53] disabled:opacity-60 text-[#101010] text-sm font-semibold transition-colors cursor-pointer"
                >
                  {isRecovering ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Consultando pedido...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4" aria-hidden="true" />
                      <span>Consultar Pedido</span>
                    </>
                  )}
                </button>
              </form>

              <button
                type="button"
                onClick={() => setView('cart')}
                className="w-full min-h-[40px] py-2 px-4 rounded-md border border-[#C69A43]/25 text-xs text-[#E7DDC9]/80 hover:text-[#E7DDC9] cursor-pointer"
              >
                Voltar à Sacola
              </button>
            </div>
          ) : items.length === 0 ? (
            /* VIEW 4: EMPTY CART */
            <div className="h-full flex flex-col items-center justify-center text-center py-10 space-y-4">
              <div className="w-14 h-14 rounded-full bg-[#54252C]/35 border border-[#C69A43]/30 flex items-center justify-center">
                <ShoppingBag className="w-6 h-6 text-[#C69A43]" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="font-display text-lg text-[#E7DDC9]">Sua sacola está vazia</p>
                <p className="text-sm text-[#E7DDC9]/65 max-w-xs">
                  Explore os títulos do acervo para adicionar edições digitais ao seu pedido.
                </p>
              </div>
              <div className="flex flex-col w-full max-w-xs gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-5 py-2.5 rounded-md bg-[#C69A43] text-[#101010] text-sm font-semibold hover:bg-[#d5aa53] transition-colors cursor-pointer"
                >
                  Explorar E-books
                </button>
                <button
                  type="button"
                  onClick={() => setView('recover')}
                  className="min-h-[42px] px-4 py-2 rounded-md border border-[#C69A43]/30 text-xs font-medium text-[#E7DDC9]/85 hover:border-[#C69A43] transition-colors cursor-pointer"
                >
                  Já comprou? Recuperar pedido
                </button>
              </div>
            </div>
          ) : view === 'cart' ? (
            /* VIEW 5: CART LIST */
            <div className="space-y-4">
              {items.map(({ ebook, quantity }) => (
                <div
                  key={ebook.id}
                  className="p-3 rounded-lg bg-[#1a1815] border border-[#C69A43]/20 flex gap-3.5 items-start"
                >
                  <div className="w-16 shrink-0">
                    <BookCover
                      title={ebook.title}
                      subtitle={ebook.subtitle}
                      motif={ebook.motif}
                      spineTone={ebook.spineTone}
                      coverImage={ebook.coverImage}
                      compact
                    />
                  </div>

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-display text-sm font-semibold text-[#E7DDC9] leading-snug line-clamp-2">
                          {ebook.title}
                        </h3>
                        <p className="text-xs text-[#E7DDC9]/60">{ebook.formats}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(ebook.id)}
                        aria-label={`Remover ${ebook.title}`}
                        className="p-1.5 text-[#E7DDC9]/50 hover:text-[#E7DDC9] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <div className="inline-flex items-center rounded-md border border-[#C69A43]/25 bg-[#12110f]">
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(ebook.id, -1)}
                          aria-label={`Diminuir quantidade de ${ebook.title}`}
                          className="w-9 h-9 inline-flex items-center justify-center text-[#E7DDC9]/80 hover:text-[#C69A43] cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <span className="w-7 text-center text-xs font-medium tabular-nums text-[#E7DDC9]">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(ebook.id, 1)}
                          aria-label={`Aumentar quantidade de ${ebook.title}`}
                          className="w-9 h-9 inline-flex items-center justify-center text-[#E7DDC9]/80 hover:text-[#C69A43] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <span className="text-sm font-semibold text-[#C69A43] tabular-nums">
                        {formatBRL(ebook.price * quantity)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setView('recover')}
                  className="text-xs text-[#C69A43]/90 hover:underline cursor-pointer"
                >
                  Já possui um pedido pago? Recuperar acesso
                </button>
              </div>
            </div>
          ) : (
            /* VIEW 6: ZERO-FRICTION GUEST CHECKOUT (NO LOGIN / NO EMAIL / NO FORM) */
            <form id="checkout-form" onSubmit={handleCreatePixPayment} className="space-y-5">
              {/* Order Summary */}
              <div className="p-3.5 rounded-lg bg-[#1a1815] border border-[#C69A43]/20 space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#C69A43]">
                  Resumo do Pedido
                </p>
                <ul className="divide-y divide-[#C69A43]/10 text-xs">
                  {items.map(({ ebook, quantity }) => (
                    <li
                      key={ebook.id}
                      className="py-1.5 flex items-center justify-between gap-2 text-[#E7DDC9]/85"
                    >
                      <span className="truncate">
                        {quantity}x {ebook.title}
                      </span>
                      <span className="tabular-nums text-[#E7DDC9] shrink-0">
                        {formatBRL(ebook.price * quantity)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Payment Methods */}
              <fieldset className="space-y-2.5">
                <legend className="text-xs font-medium text-[#E7DDC9]/85">
                  Método de pagamento
                </legend>
                <div className="space-y-2">
                  <div className="p-3 rounded-md bg-[#54252C]/50 border border-[#C69A43] flex items-center justify-between gap-3">
                    <div>
                      <span className="block text-sm font-semibold text-[#E7DDC9]">
                        PIX — Mercado Pago
                      </span>
                      <span className="block text-xs text-[#C69A43]">
                        Pagamento instantâneo · Liberação automática após confirmação
                      </span>
                    </div>
                    <CheckCircle2 className="w-5 h-5 text-[#C69A43] shrink-0" aria-hidden="true" />
                  </div>
                </div>
              </fieldset>

              {formError && (
                <div
                  role="alert"
                  className="text-xs text-[#E7DDC9] bg-[#54252C] px-3.5 py-2.5 rounded-md border border-[#C69A43]/45 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-[#C69A43] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Drawer Footer for Cart & Checkout */}
        {items.length > 0 && (view === 'cart' || view === 'checkout') && (
          <div className="p-5 border-t border-[#C69A43]/20 bg-[#11100e] space-y-4">
            <div className="space-y-1.5 text-sm">
              <div className="flex items-center justify-between text-[#E7DDC9]/75">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatBRL(subtotal)}</span>
              </div>
              <div className="flex items-center justify-between text-base font-semibold text-[#E7DDC9] pt-1.5 border-t border-[#C69A43]/15">
                <span>Total</span>
                <span className="text-[#C69A43] tabular-nums">
                  {formatBRL(finalTotal)}
                </span>
              </div>
            </div>

            {view === 'cart' ? (
              <button
                type="button"
                onClick={() => {
                  setFormError('');
                  setView('checkout');
                }}
                className="w-full min-h-[46px] py-2.5 px-4 rounded-md bg-[#C69A43] hover:bg-[#d5aa53] text-[#101010] text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E7DDC9]"
              >
                Finalizar Compra
              </button>
            ) : (
              <div className="flex gap-2.5">
                <button
                  type="button"
                  disabled={isCreatingCharge}
                  onClick={() => setView('cart')}
                  className="min-h-[46px] px-4 py-2.5 rounded-md border border-[#C69A43]/30 text-sm text-[#E7DDC9] hover:bg-[#1d1b18] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  form="checkout-form"
                  disabled={isCreatingCharge}
                  className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-[#C69A43] hover:bg-[#d5aa53] disabled:opacity-60 disabled:cursor-not-allowed text-[#101010] text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E7DDC9]"
                >
                  {isCreatingCharge ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Gerando PIX...</span>
                    </>
                  ) : (
                    <span>Gerar PIX</span>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
};
