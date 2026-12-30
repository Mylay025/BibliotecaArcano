import crypto from 'crypto';
import express from 'express';
import type { Request, Response } from 'express';
import { CATALOG_BY_ID } from './catalog.ts';
import {
  claimInitialAdminConfig,
  cleanupExpiredVisitorRecords,
  createGuestOrder,
  findOrderByIdempotencyKey,
  formatDatabaseOrApiError,
  getAdminConfig,
  getAdminDashboardStats,
  getOrderByChargeId,
  getOrderById,
  getProductDriveFileId,
  getProductsDriveLinkSummary,
  getPublishedCatalogProducts,
  hashAccessToken,
  isDatabaseConfigured,
  recordUniqueDailyVisit,
  recordWebhookEventIdempotent,
  updateOrderAndPaymentStatus,
  verifyAccessToken,
  verifyAndConsumeEbookAccess,
} from './db.ts';
import type { OrderProductRecord, OrderRecord } from './db.ts';
import {
  constantTimeEqualString,
  createAnonymizedVisitorKey,
  getBrazilDateInfo,
  hashPasswordScrypt,
  isEnvAdminConfigured,
  issueAdminSessionToken,
  revokeAdminSessionToken,
  verifyAdminSessionToken,
  verifyEnvAdminCredentials,
  verifyPasswordScrypt,
} from './adminAuth.ts';
import {
  fetchGoogleDriveFileStream,
  isGoogleDriveConfigured,
} from './googledrive.ts';
import type { GoogleDriveFileStream } from './googledrive.ts';
import {
  createMercadoPagoPixPayment,
  fetchMercadoPagoPayment,
  isMercadoPagoConfigured,
  isMercadoPagoWebhookSecretConfigured,
  verifyMercadoPagoWebhookSignature,
} from './mercadopago.ts';
import type {
  MercadoPagoCreatePixResult,
  MercadoPagoPaymentDetails,
  OrderPaymentStatus,
} from './mercadopago.ts';

export interface ApiDependencies {
  isDatabaseConfigured: () => boolean;
  isMercadoPagoConfigured: () => boolean;
  isGoogleDriveConfigured: () => boolean;
  getWebhookSecret: () => string | undefined;
  getPublishedCatalogProducts: typeof getPublishedCatalogProducts;
  findOrderByIdempotencyKey: typeof findOrderByIdempotencyKey;
  createGuestOrder: typeof createGuestOrder;
  getOrderById: typeof getOrderById;
  getOrderByChargeId: typeof getOrderByChargeId;
  updateOrderAndPaymentStatus: typeof updateOrderAndPaymentStatus;
  verifyAndConsumeEbookAccess: typeof verifyAndConsumeEbookAccess;
  getProductDriveFileId: typeof getProductDriveFileId;
  getProductsDriveLinkSummary: typeof getProductsDriveLinkSummary;
  recordWebhookEventIdempotent: typeof recordWebhookEventIdempotent;
  getAdminConfig: typeof getAdminConfig;
  claimInitialAdminConfig: typeof claimInitialAdminConfig;
  recordUniqueDailyVisit: typeof recordUniqueDailyVisit;
  cleanupExpiredVisitorRecords: typeof cleanupExpiredVisitorRecords;
  getAdminDashboardStats: typeof getAdminDashboardStats;
  isEnvAdminConfigured: () => boolean;
  verifyEnvAdminCredentials: (username: string, password: string) => boolean;
  createMercadoPagoPixPayment: (params: {
    orderCode: string;
    amount: number;
    description: string;
    idempotencyKey: string;
    webhookUrl?: string;
    expirationMinutes?: number;
  }) => Promise<MercadoPagoCreatePixResult>;
  fetchMercadoPagoPayment: (
    mpPaymentId: string
  ) => Promise<MercadoPagoPaymentDetails>;
  fetchGoogleDriveFileStream: (params: {
    fileId: string;
    fallbackTitle: string;
  }) => Promise<GoogleDriveFileStream>;
}

const defaultDeps: ApiDependencies = {
  isDatabaseConfigured,
  isMercadoPagoConfigured,
  isGoogleDriveConfigured,
  getWebhookSecret: () => process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim(),
  getPublishedCatalogProducts,
  findOrderByIdempotencyKey,
  createGuestOrder,
  getOrderById,
  getOrderByChargeId,
  updateOrderAndPaymentStatus,
  verifyAndConsumeEbookAccess,
  getProductDriveFileId,
  getProductsDriveLinkSummary,
  recordWebhookEventIdempotent,
  getAdminConfig,
  claimInitialAdminConfig,
  recordUniqueDailyVisit,
  cleanupExpiredVisitorRecords,
  getAdminDashboardStats,
  isEnvAdminConfigured,
  verifyEnvAdminCredentials,
  createMercadoPagoPixPayment,
  fetchMercadoPagoPayment,
  fetchGoogleDriveFileStream,
};

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();

function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= maxRequests) {
    return false;
  }
  bucket.count += 1;
  return true;
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

const recentVisitorCache = new Map<string, string>(); // visitorKey -> YYYY-MM-DD
let lastCleanupDateStr = '';

function markVisitorSeenInMemory(visitorKey: string, dateStr: string): boolean {
  const existingDate = recentVisitorCache.get(visitorKey);
  if (existingDate === dateStr) {
    return false;
  }
  if (recentVisitorCache.size >= 5000) {
    for (const [key, day] of recentVisitorCache.entries()) {
      if (day !== dateStr) recentVisitorCache.delete(key);
    }
    if (recentVisitorCache.size >= 5000) {
      recentVisitorCache.clear();
    }
  }
  recentVisitorCache.set(visitorKey, dateStr);
  return true;
}

async function runLazyVisitorCleanup(
  dateInfo: ReturnType<typeof getBrazilDateInfo>,
  deps: ApiDependencies
): Promise<void> {
  if (!deps.isDatabaseConfigured() || lastCleanupDateStr === dateInfo.dateStr) {
    return;
  }
  lastCleanupDateStr = dateInfo.dateStr;
  try {
    await deps.cleanupExpiredVisitorRecords(dateInfo);
  } catch (err) {
    lastCleanupDateStr = '';
    console.error('Erro na limpeza automática de visitantes:', err);
  }
}

function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

function getWebhookUrl(req: Request): string | undefined {
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && /^https:\/\//i.test(appUrl) && !appUrl.includes('localhost')) {
    return `${appUrl.replace(/\/+$/, '')}/api/webhook/mercadopago`;
  }
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = req.headers['x-forwarded-proto'] || req.protocol;
  if (
    typeof host === 'string' &&
    typeof proto === 'string' &&
    proto.includes('https') &&
    !host.includes('localhost') &&
    !host.startsWith('127.')
  ) {
    return `${proto.split(',')[0].trim()}://${host
      .split(',')[0]
      .trim()}/api/webhook/mercadopago`;
  }
  return undefined;
}

function sanitizeOrderResponse(order: OrderRecord) {
  const isPending = order.payment_status === 'pending';
  const isApproved = order.payment_status === 'approved';
  return {
    order_id: order.order_id,
    payment_id: order.charge_id,
    charge_id: order.charge_id,
    status: order.payment_status,
    products: order.products,
    subtotal: order.subtotal,
    discount: order.discount,
    total_amount: order.total,
    payment_method: order.payment_method,
    qr_code_image: isPending ? order.qr_code_image : null,
    pix_copy_paste: isPending ? order.pix_copy_paste : null,
    expires_at: order.expires_at,
    download_ready: isApproved,
    created_at: order.created_at,
    paid_at: order.paid_at,
  };
}

function resolveMappedStatus(
  mpTx: MercadoPagoPaymentDetails,
  order: OrderRecord
): OrderPaymentStatus {
  if (mpTx.status === 'approved') {
    const referenceMatches =
      !mpTx.external_reference || mpTx.external_reference === order.order_id;
    const amountMatches = mpTx.transaction_amount + 0.005 >= order.total;
    if (!referenceMatches || !amountMatches) {
      return 'rejected';
    }
    return 'approved';
  }
  return mpTx.status;
}

async function syncPendingOrderWithMercadoPago(
  order: OrderRecord,
  deps: ApiDependencies
): Promise<OrderRecord> {
  if (order.payment_status !== 'pending' || !order.charge_id) {
    return order;
  }
  if (!deps.isMercadoPagoConfigured()) {
    return order;
  }

  try {
    const mpTx = await deps.fetchMercadoPagoPayment(order.charge_id);
    const nextStatus = resolveMappedStatus(mpTx, order);
    if (nextStatus !== order.payment_status) {
      const updated = await deps.updateOrderAndPaymentStatus({
        orderId: order.order_id,
        chargeId: order.charge_id,
        status: nextStatus,
        rawStatus: mpTx.raw_status,
        confirmedAt: mpTx.date_approved,
      });
      return updated ?? order;
    }
  } catch (err) {
    console.error('Erro ao sincronizar status com Mercado Pago:', err);
  }

  return order;
}

export function createApiApp(customDeps?: Partial<ApiDependencies>) {
  const deps: ApiDependencies = { ...defaultDeps, ...customDeps };
  const app = express();
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: true, limit: '256kb' }));

  // Health & Readiness
  app.get('/api/health', async (_req: Request, res: Response) => {
    let driveLinksSummary: Awaited<ReturnType<typeof getProductsDriveLinkSummary>> | null =
      null;
    if (deps.isDatabaseConfigured()) {
      try {
        driveLinksSummary = await deps.getProductsDriveLinkSummary();
      } catch (err) {
        console.error('Erro ao verificar vínculos Drive em /api/health:', err);
      }
    }

    res.json({
      ok: true,
      brand: process.env.BRAND_NAME || 'Biblioteca Arcano',
      product: process.env.PRODUCT_NAME || 'Biblioteca Arcano — E-books Digitais',
      database_configured: deps.isDatabaseConfigured(),
      mercadopago_configured: deps.isMercadoPagoConfigured(),
      webhook_secret_configured: isMercadoPagoWebhookSecretConfigured(),
      googledrive_configured: deps.isGoogleDriveConfigured(),
      drive_links: driveLinksSummary,
    });
  });

  // Official public catalog endpoint (never leaks Google Drive file IDs)
  app.get('/api/products', async (_req: Request, res: Response) => {
    try {
      if (deps.isDatabaseConfigured()) {
        const dbProducts = await deps.getPublishedCatalogProducts();
        if (dbProducts.length > 0) {
          return res.json({
            products: dbProducts.map((p) => ({
              id: p.id,
              title: p.title,
              subtitle: p.subtitle,
              description: p.description,
              price: p.price,
              formats: p.formats,
              image_url: p.image_url,
            })),
          });
        }
      }

      return res.json({
        products: Array.from(CATALOG_BY_ID.values()).map((p) => ({
          id: p.id,
          title: p.title,
          subtitle: p.subtitle,
          description: p.description,
          price: p.price,
          formats: p.formats,
          image_url: p.coverImage ?? null,
        })),
      });
    } catch (err) {
      console.error('Erro em GET /api/products:', err);
      return res.status(500).json({ error: 'Erro ao consultar catálogo.' });
    }
  });

  // A) POST /api/create-payment — Guest Checkout (no login, no email, no personal data)
  app.post('/api/create-payment', async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`create:${clientIp}`, 20, 60_000)) {
      return res.status(429).json({
        error:
          'Muitas tentativas em sequência. Aguarde um instante e tente novamente.',
      });
    }

    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const paymentMethod =
        typeof body.payment_method === 'string'
          ? body.payment_method.trim().toLowerCase()
          : '';

      if (paymentMethod !== 'pix') {
        return res.status(400).json({
          error:
            'O pagamento por cartão ainda não está disponível. Selecione PIX para concluir sua compra.',
        });
      }

      const requestedMap = new Map<string, number>();
      if (Array.isArray(body.items) && body.items.length > 0) {
        for (const rawItem of body.items) {
          if (!rawItem || typeof rawItem !== 'object') continue;
          const itemObj = rawItem as Record<string, unknown>;
          const id = typeof itemObj.id === 'string' ? itemObj.id.trim() : '';
          const qty = Number(itemObj.quantity ?? 1);
          if (!id || !Number.isInteger(qty) || qty < 1 || qty > 20) {
            return res.status(400).json({
              error: 'Quantidade ou identificador de e-book inválido.',
            });
          }
          requestedMap.set(id, (requestedMap.get(id) ?? 0) + qty);
        }
      } else if (Array.isArray(body.product_ids) && body.product_ids.length > 0) {
        for (const rawId of body.product_ids) {
          if (typeof rawId !== 'string') continue;
          const id = rawId.trim();
          if (!id) continue;
          requestedMap.set(id, (requestedMap.get(id) ?? 0) + 1);
        }
      }

      if (requestedMap.size === 0) {
        return res.status(400).json({
          error: 'Selecione ao menos um e-book antes de gerar o PIX.',
        });
      }

      if (!deps.isDatabaseConfigured()) {
        return res.status(503).json({
          error:
            'Banco de dados não configurado no servidor (variável DATABASE_URL ausente).',
        });
      }

      if (!deps.isMercadoPagoConfigured()) {
        return res.status(503).json({
          error:
            'Integração com Mercado Pago não configurada no servidor (variável MERCADOPAGO_ACCESS_TOKEN ausente).',
        });
      }

      // Resolve authoritative prices from PostgreSQL products table (fallback to official catalog)
      const dbProducts = await deps.getPublishedCatalogProducts();
      const dbProductsMap = new Map(dbProducts.map((p) => [p.id, p]));

      const products: OrderProductRecord[] = [];
      let subtotal = 0;

      for (const [id, quantity] of requestedMap.entries()) {
        const dbProduct = dbProductsMap.get(id);
        const staticCatalog = CATALOG_BY_ID.get(id);
        if (!dbProduct && !staticCatalog) {
          return res.status(400).json({
            error: `Produto não encontrado no catálogo oficial: ${id}`,
          });
        }

        const unitPrice = dbProduct ? dbProduct.price : staticCatalog!.price;
        const lineTotal = roundCents(unitPrice * quantity);
        subtotal = roundCents(subtotal + lineTotal);

        products.push({
          id,
          title: dbProduct?.title ?? staticCatalog!.title,
          subtitle: dbProduct?.subtitle ?? staticCatalog!.subtitle,
          formats: dbProduct?.formats ?? staticCatalog!.formats,
          quantity,
          unit_price: unitPrice,
          line_total: lineTotal,
          spineTone: staticCatalog?.spineTone ?? 'obsidian',
          motif: staticCatalog?.motif ?? 'caibalion',
          coverImage: dbProduct?.image_url ?? staticCatalog?.coverImage,
        });
      }

      const discount = 0;
      const total = subtotal;

      if (total < 0.5) {
        return res.status(400).json({
          error: 'O valor mínimo da cobrança PIX é R$ 0,50.',
        });
      }

      const rawIdempotencyKey =
        (typeof req.headers['idempotency-key'] === 'string' &&
          req.headers['idempotency-key'].trim()) ||
        (typeof body.idempotency_key === 'string' &&
          body.idempotency_key.trim()) ||
        crypto.randomUUID();

      const existing = await deps.findOrderByIdempotencyKey(rawIdempotencyKey);
      if (existing) {
        return res.status(200).json({
          ...sanitizeOrderResponse(existing),
          duplicate_prevented: true,
        });
      }

      const orderCode = `AA-${crypto
        .randomBytes(5)
        .toString('hex')
        .toUpperCase()}`;
      const accessToken = crypto.randomBytes(24).toString('hex');
      const accessTokenHash = hashAccessToken(accessToken);

      const webhookUrl = getWebhookUrl(req);
      const description =
        products.length === 1
          ? `Biblioteca Arcano — ${products[0].title}`
          : `Biblioteca Arcano — ${products.length} e-books (${orderCode})`;

      const pixCharge = await deps.createMercadoPagoPixPayment({
        orderCode,
        amount: total,
        description,
        idempotencyKey: rawIdempotencyKey,
        webhookUrl,
      });

      const savedOrder = await deps.createGuestOrder({
        order_id: orderCode,
        access_token_hash: accessTokenHash,
        charge_id: pixCharge.mp_payment_id,
        products,
        subtotal,
        discount,
        total,
        payment_method: 'pix',
        payment_status: pixCharge.status,
        raw_status: pixCharge.raw_status,
        qr_code_image: pixCharge.qr_code_image,
        pix_copy_paste: pixCharge.pix_copy_paste,
        expires_at: pixCharge.expires_at,
        idempotency_key: rawIdempotencyKey,
      });

      return res.status(201).json({
        ...sanitizeOrderResponse(savedOrder),
        access_token: accessToken,
      });
    } catch (error) {
      console.error('Erro em POST /api/create-payment:', error);
      const message = formatDatabaseOrApiError(
        error,
        'Erro ao gerar cobrança PIX no Mercado Pago.'
      );
      return res.status(502).json({ error: message });
    }
  });

  // B) GET /api/payment-status?order_id=...&access_token=...
  app.get('/api/payment-status', async (req: Request, res: Response) => {
    try {
      const orderId =
        typeof req.query.order_id === 'string'
          ? req.query.order_id.trim().toUpperCase()
          : '';
      const accessToken =
        (typeof req.query.access_token === 'string' &&
          req.query.access_token.trim()) ||
        (typeof req.headers['x-order-token'] === 'string' &&
          req.headers['x-order-token'].trim()) ||
        '';

      if (!orderId) {
        return res
          .status(400)
          .json({ error: 'Parâmetro order_id é obrigatório.' });
      }
      if (!accessToken) {
        return res
          .status(401)
          .json({ error: 'Chave de acesso do pedido é obrigatória.' });
      }
      if (!deps.isDatabaseConfigured()) {
        return res.status(503).json({
          error: 'Banco de dados não configurado (DATABASE_URL ausente).',
        });
      }

      let order = await deps.getOrderById(orderId);
      if (!order) {
        return res.status(404).json({ error: 'Pedido não encontrado.' });
      }

      if (!verifyAccessToken(accessToken, order.access_token_hash)) {
        return res.status(403).json({
          error: 'Chave de acesso inválida para este pedido.',
        });
      }

      order = await syncPendingOrderWithMercadoPago(order, deps);

      return res.json(sanitizeOrderResponse(order));
    } catch (error) {
      console.error('Erro em GET /api/payment-status:', error);
      return res.status(500).json({
        error: 'Não foi possível consultar o status do pagamento no momento.',
      });
    }
  });

  // C) POST /api/webhook/mercadopago — Official Webhook with Signature + Server-to-Server Verification
  app.post('/api/webhook/mercadopago', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const nestedData =
        body.data && typeof body.data === 'object'
          ? (body.data as Record<string, unknown>)
          : null;

      const queryDataId =
        typeof req.query['data.id'] === 'string'
          ? req.query['data.id'].trim()
          : typeof req.query.id === 'string'
          ? req.query.id.trim()
          : '';

      const bodyDataId =
        nestedData && nestedData.id !== undefined && nestedData.id !== null
          ? String(nestedData.id).trim()
          : body.id !== undefined && body.id !== null
          ? String(body.id).trim()
          : '';

      const mpPaymentId = queryDataId || bodyDataId;
      const topicOrType = String(
        req.query.topic ?? req.query.type ?? body.type ?? body.topic ?? 'payment'
      ).toLowerCase();

      // Ignore non-payment notifications cleanly
      if (topicOrType && topicOrType !== 'payment' && !topicOrType.startsWith('payment')) {
        return res.status(200).json({ received: true, ignored_topic: topicOrType });
      }

      if (!mpPaymentId) {
        return res
          .status(400)
          .json({ error: 'Identificador do pagamento ausente na notificação.' });
      }

      const webhookSecret = deps.getWebhookSecret();
      if (webhookSecret) {
        const xSignature =
          typeof req.headers['x-signature'] === 'string'
            ? req.headers['x-signature']
            : undefined;
        const xRequestId =
          typeof req.headers['x-request-id'] === 'string'
            ? req.headers['x-request-id']
            : undefined;

        const signatureValid = verifyMercadoPagoWebhookSignature({
          xSignatureHeader: xSignature,
          xRequestIdHeader: xRequestId,
          dataId: queryDataId || mpPaymentId,
          secret: webhookSecret,
        });

        if (!signatureValid) {
          return res
            .status(401)
            .json({ error: 'Assinatura de webhook inválida.' });
        }
      }

      if (!deps.isDatabaseConfigured() || !deps.isMercadoPagoConfigured()) {
        return res.status(503).json({
          error:
            'Servidor aguardando configuração de DATABASE_URL e MERCADOPAGO_ACCESS_TOKEN.',
        });
      }

      // Mandatory server-to-server verification directly on Mercado Pago API
      const verifiedPayment = await deps.fetchMercadoPagoPayment(mpPaymentId);

      let order = await deps.getOrderByChargeId(mpPaymentId);
      if (!order && verifiedPayment.external_reference) {
        order = await deps.getOrderById(verifiedPayment.external_reference);
      }

      if (!order) {
        return res
          .status(404)
          .json({ error: 'Pedido correspondente não encontrado.' });
      }

      const resolvedStatus = resolveMappedStatus(verifiedPayment, order);
      const eventKey = `mp:${mpPaymentId}:${resolvedStatus}`;
      const isNewEvent = await deps.recordWebhookEventIdempotent(
        eventKey,
        mpPaymentId,
        resolvedStatus,
        body
      );

      if (!isNewEvent && order.payment_status === resolvedStatus) {
        return res.status(200).json({
          received: true,
          duplicate: true,
          status: order.payment_status,
        });
      }

      const updated = await deps.updateOrderAndPaymentStatus({
        orderId: order.order_id,
        chargeId: mpPaymentId,
        status: resolvedStatus,
        rawStatus: verifiedPayment.raw_status,
        confirmedAt: verifiedPayment.date_approved,
      });

      return res.status(200).json({
        received: true,
        order_id: updated?.order_id ?? order.order_id,
        status: updated?.payment_status ?? resolvedStatus,
      });
    } catch (error) {
      console.error('Erro em POST /api/webhook/mercadopago:', error);
      return res.status(500).json({ error: 'Erro ao processar notificação.' });
    }
  });

  // D) POST /api/order-recovery — Guest Order Recovery using order_id + access_token (NO login/email)
  app.post('/api/order-recovery', async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`recover:${clientIp}`, 25, 60_000)) {
      return res.status(429).json({
        error: 'Muitas tentativas de consulta. Aguarde um momento.',
      });
    }

    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orderId =
        typeof body.order_id === 'string'
          ? body.order_id.trim().toUpperCase()
          : '';
      const accessToken =
        typeof body.access_token === 'string' ? body.access_token.trim() : '';

      if (!orderId || !accessToken) {
        return res.status(400).json({
          error: 'Informe o código do pedido e a chave de acesso do pedido.',
        });
      }
      if (!deps.isDatabaseConfigured()) {
        return res.status(503).json({
          error: 'Banco de dados não configurado (DATABASE_URL ausente).',
        });
      }

      let order = await deps.getOrderById(orderId);
      if (!order || !verifyAccessToken(accessToken, order.access_token_hash)) {
        return res.status(404).json({
          error: 'Pedido não encontrado ou chave de acesso incorreta.',
        });
      }

      order = await syncPendingOrderWithMercadoPago(order, deps);
      return res.json(sanitizeOrderResponse(order));
    } catch (error) {
      console.error('Erro em POST /api/order-recovery:', error);
      return res.status(500).json({
        error: 'Não foi possível recuperar o pedido neste momento.',
      });
    }
  });

  // E) GET /api/download — Protected Google Drive Streaming Endpoint
  app.get('/api/download', async (req: Request, res: Response) => {
    try {
      const orderId =
        typeof req.query.order_id === 'string'
          ? req.query.order_id.trim().toUpperCase()
          : '';
      const productId =
        typeof req.query.product_id === 'string'
          ? req.query.product_id.trim()
          : '';
      const accessToken =
        (typeof req.query.access_token === 'string' &&
          req.query.access_token.trim()) ||
        (typeof req.headers['x-order-token'] === 'string' &&
          req.headers['x-order-token'].trim()) ||
        '';

      if (!orderId || !productId) {
        return res.status(400).json({
          error: 'Parâmetros order_id e product_id são obrigatórios.',
        });
      }
      if (!accessToken) {
        return res.status(401).json({
          error: 'Chave de acesso ausente para realizar o download.',
        });
      }
      if (!deps.isDatabaseConfigured()) {
        return res.status(503).json({
          error: 'Banco de dados não configurado (DATABASE_URL ausente).',
        });
      }

      let order = await deps.getOrderById(orderId);
      if (!order) {
        return res.status(404).json({ error: 'Pedido não encontrado.' });
      }

      if (!verifyAccessToken(accessToken, order.access_token_hash)) {
        return res.status(403).json({
          error: 'Chave de acesso inválida para este pedido.',
        });
      }

      order = await syncPendingOrderWithMercadoPago(order, deps);

      if (order.payment_status !== 'approved') {
        return res.status(403).json({
          error:
            'O download é liberado somente após a confirmação do pagamento PIX pelo Mercado Pago.',
        });
      }

      const purchasedProduct = order.products.find((p) => p.id === productId);
      if (!purchasedProduct) {
        return res.status(403).json({
          error: 'Este e-book não pertence aos itens adquiridos neste pedido.',
        });
      }

      const accessCheck = await deps.verifyAndConsumeEbookAccess({
        orderId: order.order_id,
        productId,
        accessToken,
      });

      if (!accessCheck.allowed) {
        const message =
          accessCheck.reason === 'expired'
            ? 'O prazo de validade deste token de acesso expirou.'
            : accessCheck.reason === 'revoked'
            ? 'O acesso a este download foi revogado.'
            : 'Acesso ao download não autorizado.';
        return res.status(403).json({ error: message });
      }

      const driveFileId = await deps.getProductDriveFileId(productId);
      const envVarName =
        CATALOG_BY_ID.get(productId)?.driveFileIdEnvVar ?? 'DRIVE_FILE_ID';

      if (!driveFileId) {
        return res.status(503).json({
          configured: false,
          env_var: envVarName,
          error: `Pagamento confirmado! O identificador do arquivo no Google Drive para "${purchasedProduct.title}" ainda precisa ser configurado (${envVarName}).`,
        });
      }

      if (!deps.isGoogleDriveConfigured()) {
        return res.status(503).json({
          configured: false,
          error:
            'Pagamento confirmado! As credenciais da conta de serviço do Google Drive (GOOGLE_SERVICE_ACCOUNT_EMAIL e GOOGLE_PRIVATE_KEY) ainda não foram configuradas no servidor.',
        });
      }

      const driveFile = await deps.fetchGoogleDriveFileStream({
        fileId: driveFileId,
        fallbackTitle: purchasedProduct.title,
      });

      res.setHeader('Content-Type', driveFile.mimeType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(driveFile.fileName)}`
      );
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Robots-Tag', 'noindex');
      if (driveFile.sizeBytes !== null) {
        res.setHeader('Content-Length', String(driveFile.sizeBytes));
      }

      driveFile.stream.on('error', (streamErr) => {
        console.error('Erro durante stream do Google Drive:', streamErr);
        if (!res.headersSent) {
          res.status(502).json({
            error: 'Falha ao transmitir o arquivo do Google Drive.',
          });
        } else {
          res.end();
        }
      });

      driveFile.stream.pipe(res);
      return;
    } catch (error) {
      console.error('Erro em GET /api/download:', error);
      return res.status(502).json({
        error:
          error instanceof Error
            ? error.message
            : 'Erro ao processar download protegido do e-book.',
      });
    }
  });

  // F) POST /api/track-visit — Lightweight, deduplicated daily visitor counter (zero PII stored)
  app.post('/api/track-visit', async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`visit:${clientIp}`, 15, 60_000)) {
      return res.status(200).json({ ok: true, counted: false });
    }

    try {
      if (!deps.isDatabaseConfigured()) {
        return res.status(200).json({ ok: true, counted: false });
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawVisitorId =
        typeof body.visitor_id === 'string' &&
        /^[a-zA-Z0-9_-]{8,80}$/.test(body.visitor_id.trim())
          ? body.visitor_id.trim()
          : '';
      const userAgent =
        typeof req.headers['user-agent'] === 'string'
          ? req.headers['user-agent'].slice(0, 120)
          : '';
      const rawIdentifier = rawVisitorId || `${clientIp}|${userAgent}`;

      const dateInfo = getBrazilDateInfo();
      const visitorKey = createAnonymizedVisitorKey(
        dateInfo.dateStr,
        rawIdentifier
      );

      // In-memory fast-path prevents repeated DB queries from the same visitor
      if (!markVisitorSeenInMemory(visitorKey, dateInfo.dateStr)) {
        return res.status(200).json({ ok: true, counted: false });
      }

      await runLazyVisitorCleanup(dateInfo, deps);
      const counted = await deps.recordUniqueDailyVisit(
        dateInfo.dateStr,
        dateInfo.monthStr,
        visitorKey
      );
      return res.status(200).json({ ok: true, counted });
    } catch (error) {
      console.error('Erro em POST /api/track-visit:', error);
      return res.status(200).json({ ok: false, counted: false });
    }
  });

  // G) GET /api/admin/status — Safe boolean check whether admin credentials are configured
  app.get('/api/admin/status', async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    try {
      if (deps.isEnvAdminConfigured()) {
        return res.json({ configured: true, needs_setup: false });
      }
      if (!deps.isDatabaseConfigured()) {
        return res.status(503).json({
          error: 'Banco de dados não configurado no servidor.',
        });
      }
      const existing = await deps.getAdminConfig();
      return res.json({
        configured: Boolean(existing),
        needs_setup: !existing,
      });
    } catch (error) {
      console.error('Erro em GET /api/admin/status:', error);
      return res.status(500).json({
        error: 'Erro ao verificar status do painel administrativo.',
      });
    }
  });

  // H) POST /api/admin/setup — One-time first-run claim when env credentials are not set
  app.post('/api/admin/setup', async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`admin-setup:${clientIp}`, 10, 15 * 60_000)) {
      return res.status(429).json({
        error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
      });
    }

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex');

    try {
      if (deps.isEnvAdminConfigured()) {
        return res.status(409).json({
          error: 'As credenciais administrativas já estão configuradas no ambiente.',
        });
      }
      if (!deps.isDatabaseConfigured()) {
        return res.status(503).json({
          error: 'Banco de dados não configurado no servidor.',
        });
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const username =
        typeof body.username === 'string' ? body.username.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (username.length < 3 || username.length > 64) {
        return res.status(400).json({
          error: 'O usuário deve ter entre 3 e 64 caracteres.',
        });
      }
      if (password.length < 8 || password.length > 128) {
        return res.status(400).json({
          error: 'A senha deve ter entre 8 e 128 caracteres.',
        });
      }

      const passwordHash = await hashPasswordScrypt(password);
      const claimed = await deps.claimInitialAdminConfig(username, passwordHash);
      if (!claimed) {
        return res.status(409).json({
          error: 'A conta administrativa já foi configurada anteriormente.',
        });
      }

      const session = issueAdminSessionToken(username);
      return res.status(201).json({
        token: session.token,
        username,
        expires_at: session.expires_at,
      });
    } catch (error) {
      console.error('Erro em POST /api/admin/setup:', error);
      return res.status(500).json({
        error: 'Erro ao configurar acesso administrativo.',
      });
    }
  });

  // I) POST /api/admin/login — Authenticates admin and returns signed Bearer token
  app.post('/api/admin/login', async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`admin-login:${clientIp}`, 10, 15 * 60_000)) {
      return res.status(429).json({
        error: 'Muitas tentativas de login. Aguarde alguns minutos.',
      });
    }

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex');

    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const username =
        typeof body.username === 'string' ? body.username.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!username || !password) {
        return res.status(400).json({
          error: 'Informe usuário e senha para acessar o painel.',
        });
      }

      let authenticated = false;

      if (deps.isEnvAdminConfigured()) {
        authenticated = deps.verifyEnvAdminCredentials(username, password);
      } else {
        if (!deps.isDatabaseConfigured()) {
          return res.status(503).json({
            error: 'Banco de dados não configurado no servidor.',
          });
        }
        const config = await deps.getAdminConfig();
        if (!config) {
          return res.status(409).json({
            needs_setup: true,
            error: 'Configure as credenciais administrativas no primeiro acesso.',
          });
        }
        const userOk = constantTimeEqualString(username, config.username);
        const passOk = await verifyPasswordScrypt(password, config.password_hash);
        authenticated = userOk && passOk;
      }

      if (!authenticated) {
        return res.status(401).json({
          error: 'Usuário ou senha inválidos.',
        });
      }

      const session = issueAdminSessionToken(username);
      return res.json({
        token: session.token,
        username,
        expires_at: session.expires_at,
      });
    } catch (error) {
      console.error('Erro em POST /api/admin/login:', error);
      return res.status(500).json({
        error: 'Erro ao validar acesso administrativo.',
      });
    }
  });

  // J) POST /api/admin/logout — Revokes active Bearer session token
  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      revokeAdminSessionToken(token);
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ ok: true });
  });

  // K) GET /api/admin/dashboard — Protected endpoint returning visitor totals + best-sellers ranking
  app.get('/api/admin/dashboard', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex');

    const token = extractBearerToken(req);
    const session = verifyAdminSessionToken(token);
    if (!session) {
      return res.status(401).json({
        error: 'Sessão inválida ou expirada. Faça login novamente.',
      });
    }

    try {
      if (!deps.isDatabaseConfigured()) {
        return res.status(503).json({
          error: 'Banco de dados não configurado no servidor.',
        });
      }

      const dateInfo = getBrazilDateInfo();
      await runLazyVisitorCleanup(dateInfo, deps);
      const stats = await deps.getAdminDashboardStats(dateInfo);
      return res.json({
        username: session.sub,
        ...stats,
      });
    } catch (error) {
      console.error('Erro em GET /api/admin/dashboard:', error);
      return res.status(500).json({
        error: 'Não foi possível carregar os dados do painel administrativo.',
      });
    }
  });

  return app;
}
