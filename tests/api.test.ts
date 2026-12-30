import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { Readable } from 'node:stream';
import test from 'node:test';
import { createApiApp } from '../server/app.ts';
import type { ApiDependencies } from '../server/app.ts';
import { SERVER_CATALOG } from '../server/catalog.ts';
import { hashAccessToken, verifyAccessToken } from '../server/db.ts';
import type { AdminConfigRow, OrderRecord } from '../server/db.ts';
import type {
  MercadoPagoPaymentDetails,
  OrderPaymentStatus,
} from '../server/mercadopago.ts';

function createTestHarness() {
  const orders = new Map<string, OrderRecord>();
  const ordersByIdempotency = new Map<string, OrderRecord>();
  const ordersByCharge = new Map<string, OrderRecord>();
  const webhookEvents = new Set<string>();
  const accesses = new Map<
    string,
    {
      id: number;
      order_id: string;
      product_id: string;
      access_token_hash: string;
      status: 'active' | 'revoked';
      expires_at: string;
      download_count: number;
    }
  >();

  let mpCounter = 900001;
  const mpPayments = new Map<string, MercadoPagoPaymentDetails>();
  const driveFiles = new Map<string, { name: string; content: Buffer }>();
  const webhookSecret = 'test_mp_webhook_secret_123';

  for (const item of SERVER_CATALOG) {
    driveFiles.set(`drive_file_${item.id}`, {
      name: `${item.id}.pdf`,
      content: Buffer.from(`%PDF-1.4\n%Mock Content for ${item.title}\n`, 'utf8'),
    });
  }

  let accessSeq = 1;
  let adminConfig: AdminConfigRow | null = null;
  const dailySeen = new Set<string>();
  const dailyCounts = new Map<string, number>();
  const monthlyCounts = new Map<string, number>();

  const testDeps: Partial<ApiDependencies> = {
    isDatabaseConfigured: () => true,
    isMercadoPagoConfigured: () => true,
    isGoogleDriveConfigured: () => true,
    getWebhookSecret: () => webhookSecret,
    getPublishedCatalogProducts: async () =>
      SERVER_CATALOG.map((item) => ({
        id: item.id,
        title: item.title,
        subtitle: item.subtitle,
        description: item.description,
        price: item.price,
        formats: item.formats,
        image_url: item.coverImage ?? null,
        google_drive_file_id: `drive_file_${item.id}`,
        published: true,
      })),
    findOrderByIdempotencyKey: async (key) =>
      ordersByIdempotency.get(key) ?? null,
    createGuestOrder: async (input) => {
      const record: OrderRecord = {
        order_id: input.order_id,
        access_token_hash: input.access_token_hash,
        charge_id: input.charge_id,
        products: input.products,
        subtotal: input.subtotal,
        discount: input.discount,
        total: input.total,
        payment_method: input.payment_method,
        payment_status: input.payment_status,
        qr_code_image: input.qr_code_image,
        pix_copy_paste: input.pix_copy_paste,
        expires_at: input.expires_at,
        idempotency_key: input.idempotency_key,
        created_at: new Date().toISOString(),
        paid_at: null,
      };
      orders.set(record.order_id, record);
      ordersByCharge.set(input.charge_id, record);
      if (input.idempotency_key) {
        ordersByIdempotency.set(input.idempotency_key, record);
      }
      return record;
    },
    getOrderById: async (orderId) => orders.get(orderId) ?? null,
    getOrderByChargeId: async (chargeId) => ordersByCharge.get(chargeId) ?? null,
    updateOrderAndPaymentStatus: async ({
      orderId,
      status,
      confirmedAt,
    }) => {
      const order = orders.get(orderId);
      if (!order) return null;
      const updated: OrderRecord = {
        ...order,
        payment_status: status,
        paid_at:
          status === 'approved'
            ? order.paid_at ?? confirmedAt ?? new Date().toISOString()
            : order.paid_at,
      };
      orders.set(orderId, updated);
      if (updated.charge_id) ordersByCharge.set(updated.charge_id, updated);

      if (status === 'approved') {
        const exp = new Date(Date.now() + 720 * 3600 * 1000).toISOString();
        for (const p of updated.products) {
          accesses.set(`${orderId}:${p.id}`, {
            id: accessSeq++,
            order_id: orderId,
            product_id: p.id,
            access_token_hash: updated.access_token_hash,
            status: 'active',
            expires_at: exp,
            download_count: 0,
          });
        }
      } else if (status === 'refunded' || status === 'cancelled') {
        for (const p of updated.products) {
          const acc = accesses.get(`${orderId}:${p.id}`);
          if (acc) acc.status = 'revoked';
        }
      }
      return updated;
    },
    verifyAndConsumeEbookAccess: async ({ orderId, productId, accessToken }) => {
      const order = orders.get(orderId);
      const acc = accesses.get(`${orderId}:${productId}`);
      if (!order || !acc) return { allowed: false, reason: 'not_found' };
      if (order.payment_status !== 'approved') {
        return { allowed: false, reason: 'unpaid' };
      }
      if (acc.status !== 'active') return { allowed: false, reason: 'revoked' };
      if (Date.now() > Date.parse(acc.expires_at)) {
        return { allowed: false, reason: 'expired' };
      }
      if (!verifyAccessToken(accessToken, acc.access_token_hash)) {
        return { allowed: false, reason: 'forbidden' };
      }
      acc.download_count += 1;
      return { allowed: true, access: acc };
    },
    getProductDriveFileId: async (productId) => `drive_file_${productId}`,
    getProductsDriveLinkSummary: async () => ({
      total_products: SERVER_CATALOG.length,
      linked_products: SERVER_CATALOG.length,
      unlinked_ids: [],
      products: SERVER_CATALOG.map((item) => ({
        id: item.id,
        title: item.title,
        linked: true,
      })),
    }),
    recordWebhookEventIdempotent: async (eventKey) => {
      if (webhookEvents.has(eventKey)) return false;
      webhookEvents.add(eventKey);
      return true;
    },
    isEnvAdminConfigured: () => false,
    verifyEnvAdminCredentials: () => false,
    getAdminConfig: async () => adminConfig,
    claimInitialAdminConfig: async (username, passwordHash) => {
      if (adminConfig) return false;
      adminConfig = { username, password_hash: passwordHash };
      return true;
    },
    recordUniqueDailyVisit: async (dateStr, monthStr, visitorKey) => {
      const seenKey = `${dateStr}:${visitorKey}`;
      if (dailySeen.has(seenKey)) return false;
      dailySeen.add(seenKey);
      dailyCounts.set(dateStr, (dailyCounts.get(dateStr) ?? 0) + 1);
      monthlyCounts.set(monthStr, (monthlyCounts.get(monthStr) ?? 0) + 1);
      return true;
    },
    cleanupExpiredVisitorRecords: async (dateInfo) => {
      let removedSeen = 0;
      for (const key of Array.from(dailySeen)) {
        const d = key.slice(0, 10);
        if (d < dateInfo.dateStr) {
          dailySeen.delete(key);
          removedSeen += 1;
        }
      }
      let removedDaily = 0;
      const bound =
        dateInfo.prevMonthEndStr < dateInfo.weekStartStr
          ? dateInfo.prevMonthEndStr
          : dateInfo.weekStartStr;
      for (const d of Array.from(dailyCounts.keys())) {
        if (d < bound) {
          dailyCounts.delete(d);
          removedDaily += 1;
        }
      }
      return { removedSeen, removedDaily };
    },
    getAdminDashboardStats: async (dateInfo) => {
      let weekTotal = 0;
      for (const [d, count] of dailyCounts.entries()) {
        if (d >= dateInfo.weekStartStr && d <= dateInfo.dateStr) {
          weekTotal += count;
        }
      }
      const countsByProduct = new Map<string, number>();
      for (const acc of accesses.values()) {
        if (acc.status === 'active') {
          countsByProduct.set(
            acc.product_id,
            (countsByProduct.get(acc.product_id) ?? 0) + 1
          );
        }
      }
      const best_sellers = Array.from(countsByProduct.entries())
        .map(([product_id, releases_count]) => ({
          product_id,
          title:
            SERVER_CATALOG.find((c) => c.id === product_id)?.title ?? product_id,
          releases_count,
        }))
        .sort(
          (a, b) =>
            b.releases_count - a.releases_count || a.title.localeCompare(b.title)
        );
      return {
        visitors: {
          today: dailyCounts.get(dateInfo.dateStr) ?? 0,
          this_week: weekTotal,
          this_month: monthlyCounts.get(dateInfo.monthStr) ?? 0,
          current_month: dateInfo.monthStr,
        },
        best_sellers,
      };
    },
    createMercadoPagoPixPayment: async ({ orderCode, amount }) => {
      const id = String(mpCounter++);
      const details: MercadoPagoPaymentDetails = {
        mp_payment_id: id,
        status: 'pending',
        raw_status: 'pending',
        transaction_amount: amount,
        external_reference: orderCode,
        date_approved: null,
        expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      };
      mpPayments.set(id, details);
      return {
        mp_payment_id: id,
        status: 'pending',
        raw_status: 'pending',
        transaction_amount: amount,
        external_reference: orderCode,
        qr_code_image: 'data:image/png;base64,AAAA',
        pix_copy_paste: `00020126PIX${id}`,
        expires_at: details.expires_at,
      };
    },
    fetchMercadoPagoPayment: async (mpPaymentId) => {
      const found = mpPayments.get(mpPaymentId);
      if (!found) {
        throw new Error(`Pagamento ${mpPaymentId} não encontrado no Mercado Pago.`);
      }
      return found;
    },
    fetchGoogleDriveFileStream: async ({ fileId, fallbackTitle }) => {
      const file = driveFiles.get(fileId);
      if (!file) throw new Error('Arquivo Drive não encontrado');
      return {
        fileName: file.name || `${fallbackTitle}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: file.content.length,
        stream: Readable.from(file.content),
      };
    },
  };

  function signWebhook(dataId: string, requestId: string, ts: string) {
    const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
    const v1 = crypto
      .createHmac('sha256', webhookSecret)
      .update(manifest)
      .digest('hex');
    return `ts=${ts},v1=${v1}`;
  }

  return {
    testDeps,
    mpPayments,
    orders,
    accesses,
    signWebhook,
    hashAccessToken,
  };
}

async function startTestServer(deps: Partial<ApiDependencies>) {
  const app = createApiApp(deps);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

test('Fluxo completo Guest Checkout + Mercado Pago PIX + Webhook + Download Google Drive protegido', async () => {
  const harness = createTestHarness();
  const srv = await startTestServer(harness.testDeps);

  try {
    // 1. Health & public products catalog (never leaks google_drive_file_id)
    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as Record<string, unknown>;
    assert.equal(health.ok, true);

    const catalogRes = await fetch(`${srv.baseUrl}/api/products`);
    assert.equal(catalogRes.status, 200);
    const catalogData = (await catalogRes.json()) as {
      products: Array<Record<string, unknown>>;
    };
    assert.equal(catalogData.products.length, 14);
    assert.equal(catalogData.products[0].google_drive_file_id, undefined);

    // 2. Reject card payment (not available) and invalid product
    const cardRes = await fetch(`${srv.baseUrl}/api/create-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        payment_method: 'credit_card',
        items: [{ id: 'o-caibalion', quantity: 1 }],
      }),
    });
    assert.equal(cardRes.status, 400);

    const invalidProdRes = await fetch(`${srv.baseUrl}/api/create-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        payment_method: 'pix',
        items: [{ id: 'nao-existe', quantity: 1 }],
      }),
    });
    assert.equal(invalidProdRes.status, 400);

    // 3. Create Guest PIX Order with 2 books — NO name, NO email, NO login; price tampering ignored
    const createRes = await fetch(`${srv.baseUrl}/api/create-payment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'idem-guest-001',
      },
      body: JSON.stringify({
        payment_method: 'pix',
        total_amount: 0.01,
        discount: 99,
        items: [
          { id: 'o-caibalion', quantity: 1 },
          { id: 'numero-xi', quantity: 2 },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as {
      order_id: string;
      access_token: string;
      payment_id: string;
      status: OrderPaymentStatus;
      total_amount: number;
      discount: number;
      pix_copy_paste: string;
      qr_code_image: string;
    };
    // 24.90 + (19.90 * 2) = 64.70 (server-authoritative, zero discount)
    assert.equal(created.total_amount, 64.7);
    assert.equal(created.discount, 0);
    assert.equal(created.status, 'pending');
    assert.ok(created.order_id.startsWith('AA-'));
    assert.ok(created.access_token.length >= 32);
    assert.ok(created.pix_copy_paste.length > 5);

    // 4. Duplicate idempotency key prevents double charge
    const dupRes = await fetch(`${srv.baseUrl}/api/create-payment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'idem-guest-001',
      },
      body: JSON.stringify({
        payment_method: 'pix',
        items: [{ id: 'o-caibalion', quantity: 1 }],
      }),
    });
    assert.equal(dupRes.status, 200);
    const dupBody = (await dupRes.json()) as {
      order_id: string;
      duplicate_prevented: boolean;
    };
    assert.equal(dupBody.order_id, created.order_id);
    assert.equal(dupBody.duplicate_prevented, true);

    // 5. Block download while payment is PENDING
    const unpaidDlRes = await fetch(
      `${srv.baseUrl}/api/download?order_id=${created.order_id}&product_id=o-caibalion&access_token=${created.access_token}`
    );
    assert.equal(unpaidDlRes.status, 403);

    // 6. Reject webhook with invalid signature
    const badSigRes = await fetch(
      `${srv.baseUrl}/api/webhook/mercadopago?data.id=${created.payment_id}&type=payment`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-request-id': 'req-1',
          'x-signature': 'ts=1700000000,v1=deadbeef',
        },
        body: JSON.stringify({ data: { id: created.payment_id }, type: 'payment' }),
      }
    );
    assert.equal(badSigRes.status, 401);

    // 7. Reject approval if Mercado Pago returned smaller transaction_amount than order total
    const mpTx = harness.mpPayments.get(created.payment_id)!;
    harness.mpPayments.set(created.payment_id, {
      ...mpTx,
      status: 'approved',
      raw_status: 'approved',
      transaction_amount: 1.0, // Tampered/partial amount
    });
    const ts1 = '1700000001';
    const sig1 = harness.signWebhook(created.payment_id, 'req-tamper', ts1);
    const partialRes = await fetch(
      `${srv.baseUrl}/api/webhook/mercadopago?data.id=${created.payment_id}&type=payment`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-request-id': 'req-tamper',
          'x-signature': sig1,
        },
        body: JSON.stringify({ data: { id: created.payment_id }, type: 'payment' }),
      }
    );
    assert.equal(partialRes.status, 200);
    const partialBody = (await partialRes.json()) as { status: string };
    assert.equal(partialBody.status, 'rejected');

    // Reset order back to pending and MP amount to full 64.70 to test real approval
    harness.orders.set(created.order_id, {
      ...harness.orders.get(created.order_id)!,
      payment_status: 'pending',
    });
    harness.mpPayments.set(created.payment_id, {
      ...mpTx,
      status: 'approved',
      raw_status: 'approved',
      transaction_amount: 64.7,
      date_approved: new Date().toISOString(),
    });

    // 8. Valid webhook approves order and unlocks Drive downloads
    const ts2 = '1700000002';
    const sig2 = harness.signWebhook(created.payment_id, 'req-ok', ts2);
    const webhookOkRes = await fetch(
      `${srv.baseUrl}/api/webhook/mercadopago?data.id=${created.payment_id}&type=payment`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-request-id': 'req-ok',
          'x-signature': sig2,
        },
        body: JSON.stringify({ data: { id: created.payment_id }, type: 'payment' }),
      }
    );
    assert.equal(webhookOkRes.status, 200);
    const webhookOk = (await webhookOkRes.json()) as { status: string };
    assert.equal(webhookOk.status, 'approved');

    // Duplicate webhook notification is idempotent
    const webhookDupRes = await fetch(
      `${srv.baseUrl}/api/webhook/mercadopago?data.id=${created.payment_id}&type=payment`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-request-id': 'req-ok',
          'x-signature': sig2,
        },
        body: JSON.stringify({ data: { id: created.payment_id }, type: 'payment' }),
      }
    );
    assert.equal(webhookDupRes.status, 200);
    const webhookDup = (await webhookDupRes.json()) as { duplicate: boolean };
    assert.equal(webhookDup.duplicate, true);

    // 9. Payment status & guest order recovery work with order_id + access_token (no email/login)
    const statusRes = await fetch(
      `${srv.baseUrl}/api/payment-status?order_id=${created.order_id}&access_token=${created.access_token}`
    );
    assert.equal(statusRes.status, 200);
    const statusData = (await statusRes.json()) as {
      status: string;
      download_ready: boolean;
    };
    assert.equal(statusData.status, 'approved');
    assert.equal(statusData.download_ready, true);

    const recoverRes = await fetch(`${srv.baseUrl}/api/order-recovery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_id: created.order_id,
        access_token: created.access_token,
      }),
    });
    assert.equal(recoverRes.status, 200);

    // 10. Download security checks
    // Wrong token -> 403
    const badTokDl = await fetch(
      `${srv.baseUrl}/api/download?order_id=${created.order_id}&product_id=o-caibalion&access_token=wrongtoken123`
    );
    assert.equal(badTokDl.status, 403);

    // Unpurchased book from catalog -> 403
    const unpurchasedDl = await fetch(
      `${srv.baseUrl}/api/download?order_id=${created.order_id}&product_id=biblia-etiope&access_token=${created.access_token}`
    );
    assert.equal(unpurchasedDl.status, 403);

    // Purchased book with valid token -> streams PDF cleanly with Content-Disposition attachment
    const validDl = await fetch(
      `${srv.baseUrl}/api/download?order_id=${created.order_id}&product_id=o-caibalion&access_token=${created.access_token}`
    );
    assert.equal(validDl.status, 200);
    assert.equal(validDl.headers.get('content-type'), 'application/pdf');
    assert.ok(
      validDl.headers.get('content-disposition')?.includes('o-caibalion.pdf')
    );
    const pdfBytes = await validDl.text();
    assert.ok(pdfBytes.includes('O Caibalion'));

    // Expired access token -> 403
    const accessRow = harness.accesses.get(`${created.order_id}:o-caibalion`)!;
    accessRow.expires_at = new Date(Date.now() - 10_000).toISOString();
    const expiredTokDl = await fetch(
      `${srv.baseUrl}/api/download?order_id=${created.order_id}&product_id=o-caibalion&access_token=${created.access_token}`
    );
    assert.equal(expiredTokDl.status, 403);

    // 11. Mercado Pago refunded state revokes download access
    accessRow.expires_at = new Date(Date.now() + 60_000).toISOString();
    harness.mpPayments.set(created.payment_id, {
      ...mpTx,
      status: 'refunded',
      raw_status: 'refunded',
      transaction_amount: 64.7,
    });
    const ts3 = '1700000003';
    const sig3 = harness.signWebhook(created.payment_id, 'req-refund', ts3);
    const refundRes = await fetch(
      `${srv.baseUrl}/api/webhook/mercadopago?data.id=${created.payment_id}&type=payment`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-request-id': 'req-refund',
          'x-signature': sig3,
        },
        body: JSON.stringify({ data: { id: created.payment_id }, type: 'payment' }),
      }
    );
    assert.equal(refundRes.status, 200);
    const refundDl = await fetch(
      `${srv.baseUrl}/api/download?order_id=${created.order_id}&product_id=o-caibalion&access_token=${created.access_token}`
    );
    assert.equal(refundDl.status, 403);
  } finally {
    await srv.close();
  }
});

test('Estados de PIX rejeitado, cancelado e expirado permanecem bloqueados', async () => {
  const harness = createTestHarness();
  const srv = await startTestServer(harness.testDeps);

  try {
    for (const targetStatus of ['rejected', 'cancelled', 'expired'] as const) {
      const createRes = await fetch(`${srv.baseUrl}/api/create-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payment_method: 'pix',
          items: [{ id: 'os-72-daemons-da-goetia', quantity: 1 }],
        }),
      });
      assert.equal(createRes.status, 201);
      const created = (await createRes.json()) as {
        order_id: string;
        access_token: string;
        payment_id: string;
      };

      const existingMp = harness.mpPayments.get(created.payment_id)!;
      harness.mpPayments.set(created.payment_id, {
        ...existingMp,
        status: targetStatus,
        raw_status: targetStatus,
      });

      const statusRes = await fetch(
        `${srv.baseUrl}/api/payment-status?order_id=${created.order_id}&access_token=${created.access_token}`
      );
      assert.equal(statusRes.status, 200);
      const statusBody = (await statusRes.json()) as {
        status: string;
        download_ready: boolean;
      };
      assert.equal(statusBody.status, targetStatus);
      assert.equal(statusBody.download_ready, false);

      const dlRes = await fetch(
        `${srv.baseUrl}/api/download?order_id=${created.order_id}&product_id=os-72-daemons-da-goetia&access_token=${created.access_token}`
      );
      assert.equal(dlRes.status, 403);
    }
  } finally {
    await srv.close();
  }
});

test('Painel Administrativo: setup único, autenticação, logout, visitantes únicos e ranking', async () => {
  const harness = createTestHarness();
  const srv = await startTestServer(harness.testDeps);

  try {
    // 1. Dashboard blocked without Bearer token
    const unauthRes = await fetch(`${srv.baseUrl}/api/admin/dashboard`);
    assert.equal(unauthRes.status, 401);

    // 2. Status indicates first-run setup needed
    const statusRes = await fetch(`${srv.baseUrl}/api/admin/status`);
    assert.equal(statusRes.status, 200);
    const statusData = (await statusRes.json()) as {
      configured: boolean;
      needs_setup: boolean;
    };
    assert.equal(statusData.configured, false);
    assert.equal(statusData.needs_setup, true);

    // 3. First-run setup succeeds once and returns token; second attempt fails with 409
    const setupRes = await fetch(`${srv.baseUrl}/api/admin/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'admin_test',
        password: 'StrongPass123!',
      }),
    });
    assert.equal(setupRes.status, 201);
    const setupData = (await setupRes.json()) as {
      token: string;
      username: string;
    };
    assert.ok(setupData.token.length > 20);
    assert.equal(setupData.username, 'admin_test');

    const setupAgainRes = await fetch(`${srv.baseUrl}/api/admin/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'attacker',
        password: 'OtherPassword123!',
      }),
    });
    assert.equal(setupAgainRes.status, 409);

    // 4. Login rejects wrong password and accepts valid credentials
    const badLoginRes = await fetch(`${srv.baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'admin_test',
        password: 'WrongPassword!',
      }),
    });
    assert.equal(badLoginRes.status, 401);

    const loginRes = await fetch(`${srv.baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'admin_test',
        password: 'StrongPass123!',
      }),
    });
    assert.equal(loginRes.status, 200);
    const loginData = (await loginRes.json()) as { token: string };
    const authToken = loginData.token;

    // 5. Track visits: deduplicate repeated hits from same visitor_id on same day
    const v1First = await fetch(`${srv.baseUrl}/api/track-visit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitor_id: 'visitor_unique_test_0001' }),
    });
    assert.equal(v1First.status, 200);
    const v1FirstBody = (await v1First.json()) as { counted: boolean };
    assert.equal(v1FirstBody.counted, true);

    const v1Dup = await fetch(`${srv.baseUrl}/api/track-visit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitor_id: 'visitor_unique_test_0001' }),
    });
    assert.equal(v1Dup.status, 200);
    const v1DupBody = (await v1Dup.json()) as { counted: boolean };
    assert.equal(v1DupBody.counted, false);

    const v2First = await fetch(`${srv.baseUrl}/api/track-visit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitor_id: 'visitor_unique_test_0002' }),
    });
    assert.equal(v2First.status, 200);
    const v2FirstBody = (await v2First.json()) as { counted: boolean };
    assert.equal(v2FirstBody.counted, true);

    // 6. Seed active download releases (2 for numero-xi, 1 for o-caibalion, 1 revoked)
    harness.accesses.set('AA-1:numero-xi', {
      id: 1,
      order_id: 'AA-1',
      product_id: 'numero-xi',
      access_token_hash: 'h1',
      status: 'active',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      download_count: 1,
    });
    harness.accesses.set('AA-2:numero-xi', {
      id: 2,
      order_id: 'AA-2',
      product_id: 'numero-xi',
      access_token_hash: 'h2',
      status: 'active',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      download_count: 0,
    });
    harness.accesses.set('AA-3:o-caibalion', {
      id: 3,
      order_id: 'AA-3',
      product_id: 'o-caibalion',
      access_token_hash: 'h3',
      status: 'active',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      download_count: 0,
    });
    harness.accesses.set('AA-4:o-caibalion', {
      id: 4,
      order_id: 'AA-4',
      product_id: 'o-caibalion',
      access_token_hash: 'h4',
      status: 'revoked',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      download_count: 0,
    });

    // 7. Authenticated dashboard returns accurate counters and ranking
    const dashRes = await fetch(`${srv.baseUrl}/api/admin/dashboard`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.equal(dashRes.status, 200);
    const dash = (await dashRes.json()) as {
      visitors: { today: number; this_week: number; this_month: number };
      best_sellers: Array<{
        product_id: string;
        title: string;
        releases_count: number;
      }>;
    };
    assert.equal(dash.visitors.today, 2);
    assert.equal(dash.visitors.this_week, 2);
    assert.equal(dash.visitors.this_month, 2);
    assert.equal(dash.best_sellers.length, 2);
    assert.equal(dash.best_sellers[0].product_id, 'numero-xi');
    assert.equal(dash.best_sellers[0].releases_count, 2);
    assert.equal(dash.best_sellers[1].product_id, 'o-caibalion');
    assert.equal(dash.best_sellers[1].releases_count, 1);

    // 8. Logout revokes Bearer token immediately
    const logoutRes = await fetch(`${srv.baseUrl}/api/admin/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogoutRes = await fetch(`${srv.baseUrl}/api/admin/dashboard`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.equal(afterLogoutRes.status, 401);
  } finally {
    await srv.close();
  }
});
