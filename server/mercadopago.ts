import crypto from 'crypto';

export type OrderPaymentStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'refunded'
  | 'expired';

export interface MercadoPagoCreatePixResult {
  mp_payment_id: string;
  status: OrderPaymentStatus;
  raw_status: string;
  transaction_amount: number;
  external_reference: string;
  qr_code_image: string;
  pix_copy_paste: string;
  expires_at: string | null;
}

export interface MercadoPagoPaymentDetails {
  mp_payment_id: string;
  status: OrderPaymentStatus;
  raw_status: string;
  transaction_amount: number;
  external_reference: string;
  date_approved: string | null;
  expires_at: string | null;
}

function getMercadoPagoBaseUrl(): string {
  const configured = process.env.MERCADOPAGO_BASE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  return 'https://api.mercadopago.com';
}

function getMercadoPagoAccessToken(): string {
  const token = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
  if (!token) {
    throw new Error('MERCADOPAGO_ACCESS_TOKEN não configurado no ambiente do servidor.');
  }
  return token;
}

export function isMercadoPagoConfigured(): boolean {
  return Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN?.trim());
}

export function isMercadoPagoWebhookSecretConfigured(): boolean {
  return Boolean(process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim());
}

export function mapMercadoPagoStatus(
  rawStatus: unknown,
  expiresAt?: string | null
): OrderPaymentStatus {
  const normalized = String(rawStatus ?? '').toLowerCase().trim();
  if (normalized === 'approved' || normalized === 'paid') {
    return 'approved';
  }
  if (normalized === 'rejected' || normalized === 'failed') {
    return 'rejected';
  }
  if (normalized === 'cancelled' || normalized === 'canceled') {
    return 'cancelled';
  }
  if (normalized === 'refunded' || normalized === 'charged_back') {
    return 'refunded';
  }
  if (normalized === 'expired') {
    return 'expired';
  }
  if (expiresAt) {
    const expMs = Date.parse(expiresAt);
    if (!Number.isNaN(expMs) && Date.now() > expMs) {
      return 'expired';
    }
  }
  return 'pending';
}

function normalizeQrImage(rawBase64: unknown): string {
  const value = typeof rawBase64 === 'string' ? rawBase64.trim() : '';
  if (!value) return '';
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(value)) {
    return value.replace(/\s+/g, '');
  }
  const cleanBase64 = value.replace(/\s+/g, '');
  if (/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
    return `data:image/png;base64,${cleanBase64}`;
  }
  return '';
}

function getGuestTechnicalPayerEmail(): string {
  const configured = process.env.MERCADOPAGO_GUEST_PAYER_EMAIL?.trim();
  if (configured && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(configured)) {
    return configured;
  }
  return 'checkout@bibliotecaarcano.com.br';
}

export async function createMercadoPagoPixPayment(params: {
  orderCode: string;
  amount: number;
  description: string;
  idempotencyKey: string;
  webhookUrl?: string;
  expirationMinutes?: number;
}): Promise<MercadoPagoCreatePixResult> {
  const accessToken = getMercadoPagoAccessToken();
  const baseUrl = getMercadoPagoBaseUrl();
  const expirationMinutes = params.expirationMinutes ?? 60;
  const expiresAtIso = new Date(
    Date.now() + expirationMinutes * 60 * 1000
  ).toISOString();

  const bodyPayload: Record<string, unknown> = {
    transaction_amount: Number(params.amount.toFixed(2)),
    description: params.description.slice(0, 200),
    payment_method_id: 'pix',
    external_reference: params.orderCode,
    date_of_expiration: expiresAtIso,
    payer: {
      email: getGuestTechnicalPayerEmail(),
    },
  };

  if (params.webhookUrl && /^https:\/\//i.test(params.webhookUrl)) {
    bodyPayload.notification_url = params.webhookUrl;
  }

  const response = await fetch(`${baseUrl}/v1/payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Idempotency-Key': params.idempotencyKey,
    },
    body: JSON.stringify(bodyPayload),
    signal: AbortSignal.timeout(15000),
  });

  const text = await response.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    throw new Error(`Resposta inesperada do Mercado Pago (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    const causes = Array.isArray(data.cause) ? data.cause : [];
    const firstCause =
      causes[0] && typeof causes[0] === 'object'
        ? (causes[0] as Record<string, unknown>)
        : null;
    const causeDesc =
      firstCause && typeof firstCause.description === 'string'
        ? firstCause.description
        : '';
    const apiMessage =
      causeDesc ||
      (typeof data.message === 'string' && data.message) ||
      (typeof data.error === 'string' && data.error) ||
      `HTTP ${response.status}`;

    if (/unauthorized use of live credentials/i.test(apiMessage)) {
      throw new Error(
        'O Mercado Pago não autorizou esta credencial de produção ("Unauthorized use of live credentials"). Acesse o Painel de Desenvolvedores do Mercado Pago → Suas integrações → Credenciais de produção e conclua a ativação do ambiente de produção (Checkout Transparente / PIX), ou use um Access Token de Teste para ambiente sandbox.'
      );
    }

    if (/without key enabled for qr render|pix/i.test(apiMessage) && response.status === 400) {
      throw new Error(
        `Mercado Pago recusou a cobrança PIX (${apiMessage}). Confirme se sua conta Mercado Pago já possui uma chave PIX ativa cadastrada.`
      );
    }

    throw new Error(`Mercado Pago recusou a cobrança PIX: ${apiMessage}`);
  }

  const mpPaymentId = data.id !== undefined && data.id !== null ? String(data.id) : '';
  const poi =
    data.point_of_interaction && typeof data.point_of_interaction === 'object'
      ? (data.point_of_interaction as Record<string, unknown>)
      : null;
  const txData =
    poi?.transaction_data && typeof poi.transaction_data === 'object'
      ? (poi.transaction_data as Record<string, unknown>)
      : null;

  const pixCopyPaste =
    (txData && typeof txData.qr_code === 'string' && txData.qr_code) || '';
  const qrImage = normalizeQrImage(txData?.qr_code_base64);
  const rawStatus = typeof data.status === 'string' ? data.status : 'pending';
  const dateOfExpiration =
    typeof data.date_of_expiration === 'string'
      ? data.date_of_expiration
      : expiresAtIso;

  if (!mpPaymentId || !pixCopyPaste) {
    throw new Error(
      'Mercado Pago não retornou o identificador ou o código PIX Copia e Cola.'
    );
  }

  return {
    mp_payment_id: mpPaymentId,
    status: mapMercadoPagoStatus(rawStatus, dateOfExpiration),
    raw_status: rawStatus,
    transaction_amount: Number(data.transaction_amount ?? params.amount),
    external_reference:
      typeof data.external_reference === 'string'
        ? data.external_reference
        : params.orderCode,
    qr_code_image: qrImage,
    pix_copy_paste: pixCopyPaste,
    expires_at: dateOfExpiration,
  };
}

export async function fetchMercadoPagoPayment(
  mpPaymentId: string
): Promise<MercadoPagoPaymentDetails> {
  const accessToken = getMercadoPagoAccessToken();
  const baseUrl = getMercadoPagoBaseUrl();

  const response = await fetch(
    `${baseUrl}/v1/payments/${encodeURIComponent(mpPaymentId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(12000),
    }
  );

  const text = await response.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    throw new Error(
      `Resposta inválida ao consultar Mercado Pago (HTTP ${response.status}).`
    );
  }

  if (!response.ok) {
    const apiMessage =
      (typeof data.message === 'string' && data.message) ||
      `HTTP ${response.status}`;
    throw new Error(`Erro ao consultar pagamento no Mercado Pago: ${apiMessage}`);
  }

  const rawStatus = typeof data.status === 'string' ? data.status : 'pending';
  const expiresAt =
    typeof data.date_of_expiration === 'string' ? data.date_of_expiration : null;

  return {
    mp_payment_id:
      data.id !== undefined && data.id !== null ? String(data.id) : mpPaymentId,
    status: mapMercadoPagoStatus(rawStatus, expiresAt),
    raw_status: rawStatus,
    transaction_amount: Number(data.transaction_amount ?? 0),
    external_reference:
      typeof data.external_reference === 'string' ? data.external_reference : '',
    date_approved:
      typeof data.date_approved === 'string' ? data.date_approved : null,
    expires_at: expiresAt,
  };
}

/**
 * Validates Mercado Pago webhook HMAC-SHA256 signature (`x-signature: ts=...,v1=...`).
 * Manifest format: id:<data.id.toLowerCase()>;request-id:<x-request-id>;ts:<ts>;
 */
export function verifyMercadoPagoWebhookSignature(params: {
  xSignatureHeader: string | undefined;
  xRequestIdHeader: string | undefined;
  dataId: string;
  secret: string;
}): boolean {
  const { xSignatureHeader, xRequestIdHeader, dataId, secret } = params;
  if (!xSignatureHeader || !secret || !dataId) return false;

  const parts = xSignatureHeader.split(',');
  let ts = '';
  let v1 = '';

  for (const part of parts) {
    const [rawKey, rawVal] = part.split('=', 2);
    if (!rawKey || !rawVal) continue;
    const key = rawKey.trim().toLowerCase();
    const val = rawVal.trim();
    if (key === 'ts') ts = val;
    if (key === 'v1') v1 = val;
  }

  if (!ts || !v1 || !/^[a-f0-9]+$/i.test(v1)) {
    return false;
  }

  const requestId = xRequestIdHeader?.trim() ?? '';
  const normalizedDataId = dataId.trim().toLowerCase();

  const manifestCandidates = [
    `id:${normalizedDataId};request-id:${requestId};ts:${ts};`,
  ];
  if (!requestId) {
    manifestCandidates.push(`id:${normalizedDataId};ts:${ts};`);
  }

  const providedBuf = Buffer.from(v1.toLowerCase(), 'hex');

  for (const manifest of manifestCandidates) {
    const expectedHex = crypto
      .createHmac('sha256', secret)
      .update(manifest)
      .digest('hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (
      providedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return true;
    }
  }

  return false;
}
