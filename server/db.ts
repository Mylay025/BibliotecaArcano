import crypto from 'crypto';
import { Pool } from 'pg';
import type { PoolClient } from 'pg';
import {
  extractGoogleDriveFileId,
  resolveEnvDriveFileIdForBook,
  SERVER_CATALOG,
} from './catalog.ts';
import type { OrderPaymentStatus } from './mercadopago.ts';
import type { BrazilDateInfo } from './adminAuth.ts';

export interface OrderProductRecord {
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
}

export interface OrderRecord {
  order_id: string;
  access_token_hash: string;
  charge_id: string | null;
  products: OrderProductRecord[];
  subtotal: number;
  discount: number;
  total: number;
  payment_method: string;
  payment_status: OrderPaymentStatus;
  qr_code_image: string | null;
  pix_copy_paste: string | null;
  expires_at: string | null;
  idempotency_key: string | null;
  created_at: string;
  paid_at: string | null;
}

export interface ProductCatalogRecord {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  price: number;
  formats: string;
  image_url: string | null;
  google_drive_file_id: string | null;
  published: boolean;
}

export interface EbookAccessRecord {
  id: number;
  order_id: string;
  product_id: string;
  access_token_hash: string;
  status: 'active' | 'revoked';
  expires_at: string;
  download_count: number;
}

declare global {
  var _aaPostgresPool: Pool | undefined;
  var _aaSchemaReady: Promise<void> | undefined;
}

export function normalizeDatabaseUrl(rawValue: string): string {
  let cleaned = rawValue.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  if (
    /\[(your-password|password|senha)\]/i.test(cleaned) ||
    /<(your-password|password|senha)>/i.test(cleaned)
  ) {
    throw new Error(
      'A variável DATABASE_URL ainda contém o texto de exemplo da senha ([YOUR-PASSWORD]). Substitua pela senha real do banco em Settings → Secrets.'
    );
  }

  const schemeMatch = cleaned.match(/^(postgres(?:ql)?:\/\/)(.+)$/i);
  if (!schemeMatch) {
    return cleaned;
  }

  const scheme = schemeMatch[1];
  const remainder = schemeMatch[2];
  const slashIndex = remainder.search(/[/?#]/);
  const authority =
    slashIndex === -1 ? remainder : remainder.slice(0, slashIndex);
  const suffix = slashIndex === -1 ? '' : remainder.slice(slashIndex);

  const lastAtIndex = authority.lastIndexOf('@');
  if (lastAtIndex === -1) {
    return cleaned;
  }

  const userInfo = authority.slice(0, lastAtIndex);
  const hostPort = authority.slice(lastAtIndex + 1);
  const colonIndex = userInfo.indexOf(':');
  if (colonIndex === -1) {
    return cleaned;
  }

  const username = userInfo.slice(0, colonIndex);
  const rawPassword = userInfo.slice(colonIndex + 1);

  let decodedPassword = rawPassword;
  let needsReencode = /[@#?/\s[\]]/.test(rawPassword);
  try {
    decodedPassword = decodeURIComponent(rawPassword);
  } catch {
    needsReencode = true;
  }

  const safePassword = needsReencode
    ? encodeURIComponent(decodedPassword)
    : rawPassword;

  return `${scheme}${username}:${safePassword}@${hostPort}${suffix}`;
}

export function formatDatabaseOrApiError(
  error: unknown,
  fallback: string
): string {
  const errObj =
    error && typeof error === 'object'
      ? (error as { code?: string; message?: string })
      : null;
  const code = errObj?.code ?? '';
  const msg = errObj?.message ?? '';

  if (
    code === '28P01' ||
    code === '28000' ||
    /password authentication failed/i.test(msg)
  ) {
    return 'Falha de autenticação no PostgreSQL: verifique usuário e senha na variável DATABASE_URL em Settings → Secrets (no Supabase, confira ou redefina a senha em Project Settings → Database).';
  }

  if (code === 'XX000' || /tenant or user not found/i.test(msg)) {
    return 'Usuário ou projeto não localizado no pooler PostgreSQL: copie a URI completa do Supabase (Connect → Session/Transaction Pooler) para DATABASE_URL.';
  }

  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return 'Servidor de banco de dados não encontrado. Verifique o endereço (host) na variável DATABASE_URL.';
  }

  if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT') {
    return 'Não foi possível conectar ao servidor PostgreSQL. Se estiver usando Supabase, utilize a URL do Pooler (porta 6543) e confirme se o banco está ativo.';
  }

  if (msg) {
    return msg;
  }
  return fallback;
}

function shouldUseSsl(connectionString: string): boolean {
  try {
    const url = new URL(connectionString);
    if (url.searchParams.get('sslmode') === 'disable') {
      return false;
    }
    const host = url.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
      return false;
    }
    return true;
  } catch {
    return process.env.NODE_ENV === 'production';
  }
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function getPool(): Pool {
  const rawConnectionString = process.env.DATABASE_URL?.trim();
  if (!rawConnectionString) {
    throw new Error('DATABASE_URL não configurada no ambiente do servidor.');
  }
  const connectionString = normalizeDatabaseUrl(rawConnectionString);

  if (!global._aaPostgresPool) {
    global._aaPostgresPool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
      ssl: shouldUseSsl(connectionString)
        ? { rejectUnauthorized: false }
        : false,
    });

    global._aaPostgresPool.on('error', (err) => {
      console.error('Erro inesperado no pool PostgreSQL:', err);
    });
  }

  return global._aaPostgresPool;
}

export function getDownloadTokenTtlHours(): number {
  const raw = Number(process.env.DOWNLOAD_TOKEN_TTL_HOURS ?? 720);
  if (!Number.isFinite(raw) || raw < 1) {
    return 720;
  }
  return Math.min(raw, 8760);
}

export function hashAccessToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function verifyAccessToken(token: string, expectedHash: string): boolean {
  if (!token || !expectedHash) return false;
  const candidateHash = hashAccessToken(token);
  const a = Buffer.from(candidateHash, 'utf8');
  const b = Buffer.from(expectedHash, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function normalizeLegacyStatus(raw: unknown): OrderPaymentStatus {
  const val = String(raw ?? '').toLowerCase().trim();
  if (val === 'approved' || val === 'paid') return 'approved';
  if (val === 'rejected' || val === 'failed') return 'rejected';
  if (val === 'cancelled' || val === 'canceled') return 'cancelled';
  if (val === 'refunded' || val === 'charged_back') return 'refunded';
  if (val === 'expired') return 'expired';
  return 'pending';
}

export async function ensureSchema(): Promise<void> {
  if (!global._aaSchemaReady) {
    global._aaSchemaReady = (async () => {
      const pool = getPool();

      // 1. Products catalog table
      await pool.query(`
        CREATE TABLE IF NOT EXISTS products (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          subtitle TEXT NOT NULL,
          description TEXT NOT NULL,
          price NUMERIC(10, 2) NOT NULL,
          formats TEXT NOT NULL,
          image_url TEXT,
          google_drive_file_id TEXT,
          published BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      // 2. Orders table (preserved without destructive changes)
      await pool.query(`
        CREATE TABLE IF NOT EXISTS orders (
          order_id TEXT PRIMARY KEY,
          access_token_hash TEXT NOT NULL,
          charge_id TEXT UNIQUE,
          customer_name TEXT,
          customer_email TEXT,
          products JSONB NOT NULL DEFAULT '[]'::jsonb,
          subtotal NUMERIC(10, 2) NOT NULL,
          discount NUMERIC(10, 2) NOT NULL DEFAULT 0,
          total NUMERIC(10, 2) NOT NULL,
          payment_method TEXT NOT NULL,
          payment_status TEXT NOT NULL,
          qr_code_image TEXT,
          pix_copy_paste TEXT,
          expires_at TIMESTAMPTZ,
          idempotency_key TEXT UNIQUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          paid_at TIMESTAMPTZ
        );
      `);

      // Safe schema evolution for previously created tables (no DROP)
      await pool.query(`
        ALTER TABLE orders
          ALTER COLUMN customer_name DROP NOT NULL,
          ALTER COLUMN customer_email DROP NOT NULL;
      `);
      await pool.query(`
        ALTER TABLE orders
          ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_orders_charge_id ON orders (charge_id);
      `);

      // 3. Relational Order Items
      await pool.query(`
        CREATE TABLE IF NOT EXISTS order_items (
          id BIGSERIAL PRIMARY KEY,
          order_id TEXT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
          product_id TEXT NOT NULL REFERENCES products(id),
          title TEXT NOT NULL,
          unit_price NUMERIC(10, 2) NOT NULL,
          quantity INTEGER NOT NULL,
          line_total NUMERIC(10, 2) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE(order_id, product_id)
        );
      `);

      // 4. Payments table (Mercado Pago PIX transactions)
      await pool.query(`
        CREATE TABLE IF NOT EXISTS payments (
          id BIGSERIAL PRIMARY KEY,
          order_id TEXT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
          provider TEXT NOT NULL DEFAULT 'mercadopago',
          mp_payment_id TEXT UNIQUE NOT NULL,
          external_reference TEXT NOT NULL,
          amount NUMERIC(10, 2) NOT NULL,
          payment_method TEXT NOT NULL DEFAULT 'pix',
          status TEXT NOT NULL,
          raw_status TEXT,
          qr_code TEXT,
          qr_code_base64 TEXT,
          expires_at TIMESTAMPTZ,
          confirmed_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments (order_id);
      `);

      // 5. E-book Access Tokens (per order + product, unguessable hash + expiration)
      await pool.query(`
        CREATE TABLE IF NOT EXISTS ebook_accesses (
          id BIGSERIAL PRIMARY KEY,
          order_id TEXT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
          product_id TEXT NOT NULL REFERENCES products(id),
          access_token_hash TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'active',
          expires_at TIMESTAMPTZ NOT NULL,
          download_count INTEGER NOT NULL DEFAULT 0,
          last_downloaded_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE(order_id, product_id)
        );
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_ebook_accesses_order ON ebook_accesses (order_id);
      `);

      // 6. Webhook Events table for strict idempotency
      await pool.query(`
        CREATE TABLE IF NOT EXISTS webhook_events (
          event_key TEXT PRIMARY KEY,
          charge_id TEXT NOT NULL,
          status TEXT NOT NULL,
          payload JSONB NOT NULL,
          processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      // 7. Admin credentials table (stores scrypt hash if claimed via first-run setup)
      await pool.query(`
        CREATE TABLE IF NOT EXISTS admin_config (
          key TEXT PRIMARY KEY,
          username TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      // 8. Lightweight aggregated visitor counters + short-lived daily deduplication
      await pool.query(`
        CREATE TABLE IF NOT EXISTS site_visitor_daily (
          visit_date DATE PRIMARY KEY,
          visitor_count INTEGER NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS site_visitor_monthly (
          visit_month CHAR(7) PRIMARY KEY,
          visitor_count INTEGER NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS site_visitor_seen (
          visit_date DATE NOT NULL,
          visitor_key TEXT NOT NULL,
          PRIMARY KEY (visit_date, visitor_key)
        );
      `);

      // Idempotent catalog synchronization into PostgreSQL products table
      for (const item of SERVER_CATALOG) {
        const envDrive = resolveEnvDriveFileIdForBook(item.id);
        await pool.query(
          `INSERT INTO products (
             id, title, subtitle, description, price, formats, image_url, google_drive_file_id, published
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7, $8, TRUE
           )
           ON CONFLICT (id) DO UPDATE SET
             title = EXCLUDED.title,
             subtitle = EXCLUDED.subtitle,
             description = EXCLUDED.description,
             price = EXCLUDED.price,
             formats = EXCLUDED.formats,
             image_url = EXCLUDED.image_url,
             google_drive_file_id = COALESCE(EXCLUDED.google_drive_file_id, products.google_drive_file_id),
             published = TRUE,
             updated_at = NOW()`,
          [
            item.id,
            item.title,
            item.subtitle,
            item.description,
            item.price.toFixed(2),
            item.formats,
            item.coverImage ?? null,
            envDrive.fileId,
          ]
        );
      }

      // Associate the 14 official Google Drive file IDs exclusively in google_drive_file_id
      // for existing product rows without altering prices, titles, descriptions, or creating duplicates.
      const OFFICIAL_PRODUCT_DRIVE_FILE_IDS: ReadonlyArray<readonly [string, string]> = [
        ['a-chave-de-salomao', '1kfat74HcDXu0XEzzCpp3vaTzS6rWQNrs'],
        ['alta-magia-angelical', '106a1XaT6BJ3t9M_VJt3JRn4aFjznNzUU'],
        ['biblia-etiope', '1tRkaFAi_lEd7loKDhGD2iMhQI_QcPUOv'],
        ['curso-esoterico-de-cabala', '1u-eEL00RQn03Hy3dGYVObDCZIWA9mI0-'],
        ['exorcismo-ritual-romano', '1JyiFiSJthaG4OoRaonHcYyyhERUr_AGC'],
        ['livro-alquimico', '1_agwJAcQS6m30jzkkNHpc8yxMt2aYn3_'],
        ['livro-gnostico', '1ctkzEfe2yb5xEwWk0ZmjoiayWIIy90FE'],
        ['livro-proibido-feitiços-daemons', '14Tq9cFDLHegcs0FTpCIRASIsmdpFOT1n'],
        ['magia-com-sigilos', '197Bi6Nq-NqC5FvcE7Rm92Ckv1vaWE4Ct'],
        ['magia-de-sangue-rituais', '1jPl7KgzONhruKKsNyr7i0PJpgXfTvo6M'],
        ['numero-xi', '1QSrOVUZneXRvWzOt0-0f0huDFUlvNYcQ'],
        ['o-caibalion', '1Se8bjkYzudHu5xhuBtjZugeTWwRCyPZe'],
        ['o-livro-da-lei', '1DZiphBe2psfRin3w7FujMiZpvDcWg1of'],
        ['os-72-daemons-da-goetia', '1wSXZjAKc7-tr3DEo1lyl7IiK2XLmI6bR'],
      ];

      for (const [productId, driveFileId] of OFFICIAL_PRODUCT_DRIVE_FILE_IDS) {
        await pool.query(
          `UPDATE products
           SET google_drive_file_id = $2,
               updated_at = NOW()
           WHERE id = $1
             AND google_drive_file_id IS DISTINCT FROM $2`,
          [productId, driveFileId]
        );
      }
    })().catch((err) => {
      global._aaSchemaReady = undefined;
      throw err;
    });
  }
  return global._aaSchemaReady;
}

function mapOrderRow(row: Record<string, unknown>): OrderRecord {
  return {
    order_id: String(row.order_id),
    access_token_hash: String(row.access_token_hash),
    charge_id: row.charge_id ? String(row.charge_id) : null,
    products: (Array.isArray(row.products) ? row.products : []) as OrderProductRecord[],
    subtotal: Number(row.subtotal),
    discount: Number(row.discount),
    total: Number(row.total),
    payment_method: String(row.payment_method),
    payment_status: normalizeLegacyStatus(row.payment_status),
    qr_code_image: row.qr_code_image ? String(row.qr_code_image) : null,
    pix_copy_paste: row.pix_copy_paste ? String(row.pix_copy_paste) : null,
    expires_at:
      row.expires_at instanceof Date
        ? row.expires_at.toISOString()
        : row.expires_at
        ? String(row.expires_at)
        : null,
    idempotency_key: row.idempotency_key ? String(row.idempotency_key) : null,
    created_at:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
    paid_at:
      row.paid_at instanceof Date
        ? row.paid_at.toISOString()
        : row.paid_at
        ? String(row.paid_at)
        : null,
  };
}

export async function getPublishedCatalogProducts(): Promise<ProductCatalogRecord[]> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `SELECT id, title, subtitle, description, price, formats, image_url, google_drive_file_id, published
     FROM products
     WHERE published = TRUE`
  );
  return res.rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    subtitle: String(r.subtitle),
    description: String(r.description),
    price: Number(r.price),
    formats: String(r.formats),
    image_url: r.image_url ? String(r.image_url) : null,
    google_drive_file_id: r.google_drive_file_id
      ? String(r.google_drive_file_id)
      : null,
    published: Boolean(r.published),
  }));
}

export interface ProductDriveLinkSummary {
  total_products: number;
  linked_products: number;
  unlinked_ids: string[];
  products: Array<{
    id: string;
    title: string;
    linked: boolean;
  }>;
}

export async function getProductsDriveLinkSummary(): Promise<ProductDriveLinkSummary> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `SELECT id, title, (google_drive_file_id IS NOT NULL AND BTRIM(google_drive_file_id) <> '') AS linked
     FROM products
     ORDER BY title ASC`
  );
  const products = res.rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    linked: Boolean(r.linked),
  }));
  const unlinkedIds = products.filter((p) => !p.linked).map((p) => p.id);
  return {
    total_products: products.length,
    linked_products: products.length - unlinkedIds.length,
    unlinked_ids: unlinkedIds,
    products,
  };
}

export async function getProductDriveFileId(
  productId: string
): Promise<string | null> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `SELECT google_drive_file_id FROM products WHERE id = $1 LIMIT 1`,
    [productId]
  );
  const fromDb = res.rows[0]?.google_drive_file_id
    ? extractGoogleDriveFileId(String(res.rows[0].google_drive_file_id))
    : null;
  if (fromDb) return fromDb;
  return resolveEnvDriveFileIdForBook(productId).fileId;
}

export async function findOrderByIdempotencyKey(
  idempotencyKey: string
): Promise<OrderRecord | null> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `SELECT * FROM orders WHERE idempotency_key = $1 LIMIT 1`,
    [idempotencyKey]
  );
  return res.rows[0] ? mapOrderRow(res.rows[0]) : null;
}

async function upsertEbookAccessesForOrderClient(
  client: PoolClient,
  order: OrderRecord
): Promise<void> {
  const ttlHours = getDownloadTokenTtlHours();
  const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString();

  for (const item of order.products) {
    await client.query(
      `INSERT INTO ebook_accesses (
         order_id, product_id, access_token_hash, status, expires_at
       ) VALUES ($1, $2, $3, 'active', $4)
       ON CONFLICT (order_id, product_id) DO UPDATE SET
         access_token_hash = EXCLUDED.access_token_hash,
         status = 'active',
         expires_at = GREATEST(ebook_accesses.expires_at, EXCLUDED.expires_at)`,
      [order.order_id, item.id, order.access_token_hash, expiresAt]
    );
  }
}

export async function createGuestOrder(input: {
  order_id: string;
  access_token_hash: string;
  charge_id: string;
  products: OrderProductRecord[];
  subtotal: number;
  discount: number;
  total: number;
  payment_method: string;
  payment_status: OrderPaymentStatus;
  raw_status: string;
  qr_code_image: string | null;
  pix_copy_paste: string | null;
  expires_at: string | null;
  idempotency_key: string | null;
}): Promise<OrderRecord> {
  await ensureSchema();
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const isApproved = input.payment_status === 'approved';
    const orderRes = await client.query(
      `INSERT INTO orders (
        order_id, access_token_hash, charge_id, customer_name, customer_email,
        products, subtotal, discount, total, payment_method, payment_status,
        qr_code_image, pix_copy_paste, expires_at, idempotency_key, paid_at
      ) VALUES (
        $1, $2, $3, NULL, NULL,
        $4::jsonb, $5, $6, $7, $8, $9,
        $10, $11, $12, $13, $14
      )
      RETURNING *`,
      [
        input.order_id,
        input.access_token_hash,
        input.charge_id,
        JSON.stringify(input.products),
        input.subtotal.toFixed(2),
        input.discount.toFixed(2),
        input.total.toFixed(2),
        input.payment_method,
        input.payment_status,
        input.qr_code_image,
        input.pix_copy_paste,
        input.expires_at,
        input.idempotency_key,
        isApproved ? new Date().toISOString() : null,
      ]
    );

    const savedOrder = mapOrderRow(orderRes.rows[0]);

    for (const item of input.products) {
      await client.query(
        `INSERT INTO order_items (
          order_id, product_id, title, unit_price, quantity, line_total
        ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          savedOrder.order_id,
          item.id,
          item.title,
          item.unit_price.toFixed(2),
          item.quantity,
          item.line_total.toFixed(2),
        ]
      );
    }

    await client.query(
      `INSERT INTO payments (
        order_id, provider, mp_payment_id, external_reference, amount,
        payment_method, status, raw_status, qr_code, qr_code_base64, expires_at, confirmed_at
      ) VALUES (
        $1, 'mercadopago', $2, $3, $4,
        $5, $6, $7, $8, $9, $10, $11
      )`,
      [
        savedOrder.order_id,
        input.charge_id,
        savedOrder.order_id,
        input.total.toFixed(2),
        input.payment_method,
        input.payment_status,
        input.raw_status,
        input.pix_copy_paste,
        input.qr_code_image,
        input.expires_at,
        isApproved ? new Date().toISOString() : null,
      ]
    );

    if (isApproved) {
      await upsertEbookAccessesForOrderClient(client, savedOrder);
    }

    await client.query('COMMIT');
    return savedOrder;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function getOrderById(orderId: string): Promise<OrderRecord | null> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `SELECT * FROM orders WHERE order_id = $1 LIMIT 1`,
    [orderId]
  );
  return res.rows[0] ? mapOrderRow(res.rows[0]) : null;
}

export async function getOrderByChargeId(
  chargeId: string
): Promise<OrderRecord | null> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `SELECT * FROM orders WHERE charge_id = $1 LIMIT 1`,
    [chargeId]
  );
  return res.rows[0] ? mapOrderRow(res.rows[0]) : null;
}

export async function updateOrderAndPaymentStatus(params: {
  orderId: string;
  chargeId: string;
  status: OrderPaymentStatus;
  rawStatus: string;
  confirmedAt?: string | null;
}): Promise<OrderRecord | null> {
  await ensureSchema();
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const currentRes = await client.query(
      `SELECT * FROM orders WHERE order_id = $1 FOR UPDATE`,
      [params.orderId]
    );
    if (!currentRes.rows[0]) {
      await client.query('ROLLBACK');
      return null;
    }

    const currentOrder = mapOrderRow(currentRes.rows[0]);
    const isNowApproved = params.status === 'approved';
    const isRevocable =
      params.status === 'refunded' || params.status === 'cancelled';

    // Never downgrade an already approved order to pending/expired;
    // only refunded/cancelled can revoke an approved order.
    let nextStatus = params.status;
    if (
      currentOrder.payment_status === 'approved' &&
      !isNowApproved &&
      !isRevocable
    ) {
      nextStatus = 'approved';
    }

    const updatedOrderRes = await client.query(
      `UPDATE orders
       SET payment_status = $2,
           paid_at = CASE
             WHEN $2 = 'approved' THEN COALESCE(paid_at, $3::timestamptz, NOW())
             ELSE paid_at
           END
       WHERE order_id = $1
       RETURNING *`,
      [params.orderId, nextStatus, params.confirmedAt ?? null]
    );

    const updatedOrder = mapOrderRow(updatedOrderRes.rows[0]);

    await client.query(
      `UPDATE payments
       SET status = $2,
           raw_status = $3,
           confirmed_at = CASE
             WHEN $2 = 'approved' THEN COALESCE(confirmed_at, $4::timestamptz, NOW())
             ELSE confirmed_at
           END,
           updated_at = NOW()
       WHERE mp_payment_id = $1`,
      [
        params.chargeId,
        nextStatus,
        params.rawStatus,
        params.confirmedAt ?? null,
      ]
    );

    if (nextStatus === 'approved') {
      await upsertEbookAccessesForOrderClient(client, updatedOrder);
    } else if (isRevocable) {
      await client.query(
        `UPDATE ebook_accesses
         SET status = 'revoked'
         WHERE order_id = $1`,
        [params.orderId]
      );
    }

    await client.query('COMMIT');
    return updatedOrder;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function verifyAndConsumeEbookAccess(params: {
  orderId: string;
  productId: string;
  accessToken: string;
}): Promise<{
  allowed: boolean;
  reason?: 'not_found' | 'unpaid' | 'revoked' | 'expired' | 'forbidden';
  access?: EbookAccessRecord;
}> {
  await ensureSchema();
  const pool = getPool();

  const res = await pool.query(
    `SELECT ea.*, o.payment_status
     FROM ebook_accesses ea
     INNER JOIN orders o ON o.order_id = ea.order_id
     WHERE ea.order_id = $1 AND ea.product_id = $2
     LIMIT 1`,
    [params.orderId, params.productId]
  );

  if (!res.rows[0]) {
    return { allowed: false, reason: 'not_found' };
  }

  const row = res.rows[0];
  const orderStatus = normalizeLegacyStatus(row.payment_status);
  if (orderStatus !== 'approved') {
    return { allowed: false, reason: 'unpaid' };
  }

  if (row.status !== 'active') {
    return { allowed: false, reason: 'revoked' };
  }

  const expiresAt =
    row.expires_at instanceof Date
      ? row.expires_at
      : new Date(String(row.expires_at));
  if (Number.isNaN(expiresAt.getTime()) || Date.now() > expiresAt.getTime()) {
    return { allowed: false, reason: 'expired' };
  }

  if (!verifyAccessToken(params.accessToken, String(row.access_token_hash))) {
    return { allowed: false, reason: 'forbidden' };
  }

  const upd = await pool.query(
    `UPDATE ebook_accesses
     SET download_count = download_count + 1,
         last_downloaded_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [row.id]
  );

  const accessRow = upd.rows[0];
  return {
    allowed: true,
    access: {
      id: Number(accessRow.id),
      order_id: String(accessRow.order_id),
      product_id: String(accessRow.product_id),
      access_token_hash: String(accessRow.access_token_hash),
      status: String(accessRow.status) as 'active' | 'revoked',
      expires_at:
        accessRow.expires_at instanceof Date
          ? accessRow.expires_at.toISOString()
          : String(accessRow.expires_at),
      download_count: Number(accessRow.download_count),
    },
  };
}

export async function recordWebhookEventIdempotent(
  eventKey: string,
  chargeId: string,
  status: string,
  payload: unknown
): Promise<boolean> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `INSERT INTO webhook_events (event_key, charge_id, status, payload)
     VALUES ($1, $2, $3, $4::jsonb)
     ON CONFLICT (event_key) DO NOTHING
     RETURNING event_key`,
    [eventKey, chargeId, status, JSON.stringify(payload ?? {})]
  );
  return res.rowCount !== null && res.rowCount > 0;
}

export interface AdminConfigRow {
  username: string;
  password_hash: string;
}

export interface BestSellerItem {
  product_id: string;
  title: string;
  releases_count: number;
}

export interface AdminDashboardStats {
  visitors: {
    today: number;
    this_week: number;
    this_month: number;
    current_month: string;
  };
  best_sellers: BestSellerItem[];
}

export async function getAdminConfig(): Promise<AdminConfigRow | null> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `SELECT username, password_hash FROM admin_config WHERE key = 'primary' LIMIT 1`
  );
  if (!res.rows[0]) return null;
  return {
    username: String(res.rows[0].username),
    password_hash: String(res.rows[0].password_hash),
  };
}

export async function claimInitialAdminConfig(
  username: string,
  passwordHash: string
): Promise<boolean> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `INSERT INTO admin_config (key, username, password_hash, updated_at)
     VALUES ('primary', $1, $2, NOW())
     ON CONFLICT (key) DO NOTHING
     RETURNING key`,
    [username.trim(), passwordHash]
  );
  return res.rowCount !== null && res.rowCount > 0;
}

export async function recordUniqueDailyVisit(
  dateStr: string,
  monthStr: string,
  visitorKey: string
): Promise<boolean> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `WITH inserted AS (
       INSERT INTO site_visitor_seen (visit_date, visitor_key)
       VALUES ($1::date, $2)
       ON CONFLICT (visit_date, visitor_key) DO NOTHING
       RETURNING visit_date
     ),
     upd_daily AS (
       INSERT INTO site_visitor_daily (visit_date, visitor_count, updated_at)
       SELECT visit_date, 1, NOW() FROM inserted
       ON CONFLICT (visit_date) DO UPDATE
         SET visitor_count = site_visitor_daily.visitor_count + 1,
             updated_at = NOW()
       RETURNING visit_date
     ),
     upd_monthly AS (
       INSERT INTO site_visitor_monthly (visit_month, visitor_count, updated_at)
       SELECT $3, 1, NOW() FROM inserted
       ON CONFLICT (visit_month) DO UPDATE
         SET visitor_count = site_visitor_monthly.visitor_count + 1,
             updated_at = NOW()
       RETURNING visit_month
     )
     SELECT (SELECT COUNT(*)::int FROM inserted) AS inserted_count`,
    [dateStr, visitorKey, monthStr]
  );
  return Number(res.rows[0]?.inserted_count ?? 0) > 0;
}

/**
 * Consolidates prior-month daily counts into site_visitor_monthly before removing
 * stale per-day deduplication hashes and expired daily visitor rows.
 */
export async function cleanupExpiredVisitorRecords(
  dateInfo: BrazilDateInfo
): Promise<{ removedSeen: number; removedDaily: number }> {
  await ensureSchema();
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Preserve monthly aggregated indicators from any completed prior months
    await client.query(
      `INSERT INTO site_visitor_monthly (visit_month, visitor_count, updated_at)
       SELECT TO_CHAR(visit_date, 'YYYY-MM'), SUM(visitor_count)::int, NOW()
       FROM site_visitor_daily
       WHERE visit_date < $1::date
       GROUP BY TO_CHAR(visit_date, 'YYYY-MM')
       ON CONFLICT (visit_month) DO UPDATE
         SET visitor_count = GREATEST(
               site_visitor_monthly.visitor_count,
               EXCLUDED.visitor_count
             ),
             updated_at = NOW()`,
      [dateInfo.prevMonthEndStr]
    );

    // Clear daily deduplication hashes from previous days (only today's hashes stay active)
    const seenRes = await client.query(
      `DELETE FROM site_visitor_seen WHERE visit_date < $1::date`,
      [dateInfo.dateStr]
    );

    // Remove daily rows older than the start of the current month AND current week
    const dailyRes = await client.query(
      `DELETE FROM site_visitor_daily
       WHERE visit_date < LEAST($1::date, $2::date)`,
      [dateInfo.prevMonthEndStr, dateInfo.weekStartStr]
    );

    await client.query('COMMIT');
    return {
      removedSeen: seenRes.rowCount ?? 0,
      removedDaily: dailyRes.rowCount ?? 0,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function getAdminDashboardStats(
  dateInfo: BrazilDateInfo
): Promise<AdminDashboardStats> {
  await ensureSchema();
  const pool = getPool();

  const [todayRes, weekRes, monthRes, rankingRes] = await Promise.all([
    pool.query(
      `SELECT COALESCE(visitor_count, 0)::int AS total
       FROM site_visitor_daily
       WHERE visit_date = $1::date
       LIMIT 1`,
      [dateInfo.dateStr]
    ),
    pool.query(
      `SELECT COALESCE(SUM(visitor_count), 0)::int AS total
       FROM site_visitor_daily
       WHERE visit_date >= $1::date AND visit_date <= $2::date`,
      [dateInfo.weekStartStr, dateInfo.dateStr]
    ),
    pool.query(
      `SELECT COALESCE(visitor_count, 0)::int AS total
       FROM site_visitor_monthly
       WHERE visit_month = $1
       LIMIT 1`,
      [dateInfo.monthStr]
    ),
    pool.query(
      `SELECT p.id AS product_id,
              p.title,
              COUNT(ea.id) FILTER (WHERE ea.status = 'active')::int AS releases_count
       FROM products p
       LEFT JOIN ebook_accesses ea ON ea.product_id = p.id
       WHERE p.published = TRUE
       GROUP BY p.id, p.title
       HAVING COUNT(ea.id) FILTER (WHERE ea.status = 'active') > 0
       ORDER BY releases_count DESC, p.title ASC`
    ),
  ]);

  return {
    visitors: {
      today: Number(todayRes.rows[0]?.total ?? 0),
      this_week: Number(weekRes.rows[0]?.total ?? 0),
      this_month: Number(monthRes.rows[0]?.total ?? 0),
      current_month: dateInfo.monthStr,
    },
    best_sellers: rankingRes.rows.map((r) => ({
      product_id: String(r.product_id),
      title: String(r.title),
      releases_count: Number(r.releases_count),
    })),
  };
}
