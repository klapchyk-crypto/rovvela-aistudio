import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { SITE_EMAILS } from "../lib/site-config";
import {
  calcPrice,
  calcRefundQuote,
  DEFAULT_COMMISSION_PCT,
  DEFAULT_PROVIDER_FEE_PCT,
  validatePayoutRequisites,
} from "../modules/shared/pricing";
import type { Cancellation, Currency, SeasonalPrice } from "../modules/shared/types";
import {
  findNearbySettlements,
  loadUkraineGeoCatalog,
  searchUkraineLocations,
} from "../modules/shared/ukraine-geo";
import { getPgAdmin, getPlatformModeFlags, isPgAdminConfigured } from "./pg-admin";
import {
  getPublicSupabaseRuntimeConfig,
  getSupabaseAdmin,
  isSupabaseServerConfigured,
} from "./supabase-admin";
import { verifyBearerAuth } from "./supabase-auth-verify";
import {
  createPaymentStore,
  getPaymentStore,
  setPaymentStoreForTests,
  type ConfiguredPaymentProvider,
  type FinancialAuditEvent,
  type PaymentOrderRecord,
  type PaymentOrderStatus,
  type PaymentStore,
  type PaymentStoreMeta,
} from "./payment-store";

async function syncBookingPaymentConfirmedInSupabase(order: PaymentOrderRecord | null): Promise<void> {
  if (!order || order.status !== "paid") return;
  try {
    if (isSupabaseServerConfigured()) {
      const admin = getSupabaseAdmin();
      if (admin) {
        await admin.rpc("confirm_booking_payment_atomic", {
          p_booking_id: order.bookingId,
          p_order_id: order.orderId,
          p_provider: order.provider,
          p_mode: order.isTest ? "test" : order.mode,
          p_transaction_ref: order.transactionRef ?? null,
        });
        return;
      }
    }
    const sql = getPgAdmin();
    if (sql) {
      await sql`
        select public.submit_booking_pay_atomic(
          ${order.bookingId},
          ${order.orderId},
          ${order.provider},
          ${order.isTest ? "test" : order.mode},
          ${order.transactionRef ?? null}
        )
      `;
    }
  } catch {
    // Non-blocking sync: payment webhook ack must still succeed
  }
}

async function mirrorPaymentOrderToPg(order: PaymentOrderRecord, travelerUid?: string | null): Promise<void> {
  const sql = getPgAdmin();
  if (!sql) return;
  try {
    await sql`
      insert into public.payments (
        id, order_id, idempotency_key, booking_id, listing_id, host_id,
        traveler_auth_uid, payment_type, amount, commission_pct, commission_amount,
        provider_fee_pct, provider_fee, host_amount, net_platform_revenue,
        currency, provider, mode, status, party, webhook_verified, is_test
      )
      values (
        ${order.orderId}, ${order.orderId}, ${order.idempotencyKey}, ${order.bookingId},
        ${order.listingId || null}, ${order.hostId || null},
        ${travelerUid ?? null}::uuid, ${"payment"}, ${order.amount},
        ${order.commissionPct ?? null}, ${order.commission},
        ${order.providerFeePct ?? null}, ${order.providerFee ?? 0},
        ${order.hostAmount}, ${order.netPlatformRevenue ?? order.commission},
        ${order.currency}, ${order.provider}, ${order.isTest ? "test" : order.mode},
        ${order.status}, ${order.travelerName}, ${order.webhookVerified}, ${Boolean(order.isTest)}
      )
      on conflict (order_id) do update set
        status = excluded.status,
        webhook_verified = excluded.webhook_verified,
        updated_at = now()
    `;
  } catch {
    // Best-effort DB mirror (e.g. if booking wasn't yet written or unit test booking ID)
  }
}

export {
  createPaymentStore,
  getPaymentStore,
  setPaymentStoreForTests,
  type ConfiguredPaymentProvider,
  type FinancialAuditEvent,
  type PaymentOrderRecord,
  type PaymentOrderStatus,
  type PaymentStore,
  type PaymentStoreMeta,
};

// Ephemeral fallback secret for local test_sandbox signatures when PAYMENT_WEBHOOK_SECRET is unset.
const SANDBOX_SECRET =
  process.env["PAYMENT_WEBHOOK_SECRET"]?.trim() || `rovela-sandbox-${randomBytes(16).toString("hex")}`;

function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...(extraHeaders ?? {}),
    },
  });
}

function safeHexEqual(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex.trim().toLowerCase(), "utf8");
  const b = Buffer.from(bHex.trim().toLowerCase(), "utf8");
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function getDefaultProviderFeePct(): number {
  const raw = Number(process.env["PAYMENT_PROVIDER_FEE_PCT"]);
  if (Number.isFinite(raw) && raw >= 0 && raw <= 15) {
    return Math.round(raw * 100) / 100;
  }
  return DEFAULT_PROVIDER_FEE_PCT;
}

function getEnvConfig(origin = "") {
  const requestedProviderRaw = (process.env["PAYMENT_PROVIDER"] ?? "test_sandbox").trim().toLowerCase();
  const requestedProvider: ConfiguredPaymentProvider =
    requestedProviderRaw === "wayforpay" || requestedProviderRaw === "webfp"
      ? "wayforpay"
      : requestedProviderRaw === "liqpay"
        ? "liqpay"
        : "test_sandbox";

  // Safe-by-default: PAYMENT_MODE defaults to "test" unless explicitly set to "live".
  const requestedMode: "test" | "live" =
    (process.env["PAYMENT_MODE"] ?? "test").trim().toLowerCase() === "live" ? "live" : "test";

  const hasLiqPay = Boolean(
    process.env["LIQPAY_PUBLIC_KEY"]?.trim() && process.env["LIQPAY_PRIVATE_KEY"]?.trim(),
  );
  const hasWayForPay = Boolean(
    process.env["WAYFORPAY_MERCHANT_ACCOUNT"]?.trim() &&
      process.env["WAYFORPAY_SECRET_KEY"]?.trim(),
  );
  const wayforpayUseInvoiceApi =
    (process.env["WAYFORPAY_USE_INVOICE_API"] ?? "false").trim().toLowerCase() === "true";
  const wayforpayPayoutsEnabled =
    hasWayForPay &&
    (process.env["WAYFORPAY_PAYOUTS_ENABLED"] ?? "false").trim().toLowerCase() === "true";

  const hasEmailResend = Boolean(process.env["RESEND_API_KEY"]?.trim());
  const hasEmailWebhook = Boolean(process.env["EMAIL_WEBHOOK_URL"]?.trim());
  const hasExternalPayoutApi = Boolean(
    process.env["PAYOUT_API_URL"]?.trim() && process.env["PAYOUT_API_KEY"]?.trim(),
  );
  const hasPayoutApi = wayforpayPayoutsEnabled || hasExternalPayoutApi;

  let activeProvider: ConfiguredPaymentProvider = "test_sandbox";
  let paymentMode: "test" | "live" = "test";
  if (requestedProvider === "wayforpay" && hasWayForPay) {
    activeProvider = "wayforpay";
    paymentMode = requestedMode;
  } else if (requestedProvider === "liqpay" && hasLiqPay) {
    activeProvider = "liqpay";
    paymentMode = requestedMode;
  }

  const baseOrigin = process.env["APP_URL"]?.trim() || origin;
  const webhookBase = baseOrigin ? baseOrigin.replace(/\/+$/, "") : "";

  return {
    requestedProvider,
    activeProvider,
    paymentMode,
    defaultCommissionPct: DEFAULT_COMMISSION_PCT,
    defaultProviderFeePct: getDefaultProviderFeePct(),
    hasLiqPay,
    hasWayForPay,
    wayforpayConfigured: hasWayForPay,
    wayforpayUseInvoiceApi,
    wayforpayPayoutsEnabled,
    wayforpayWebhookUrl: `${webhookBase}/api/webhooks/payments?provider=wayforpay`,
    wayforpayCapabilities: {
      hostedCheckout: true,
      createInvoiceApi: true,
      signedWebhooks: true,
      checkStatusApi: true,
      fullAndPartialRefunds: true,
      splitPayments: false,
      splitPaymentsNote:
        "Спліт-платежі маркетплейсу не активні за замовчуванням у WayForPay і потребують окремого партнерського договору.",
      automatedHostPayouts: hasPayoutApi,
      automatedHostPayoutsNote: wayforpayPayoutsEnabled
        ? "Активовано WayForPay P2P_ACCOUNT (WAYFORPAY_PAYOUTS_ENABLED=true)."
        : hasExternalPayoutApi
          ? "Активовано зовнішній API виплат (PAYOUT_API_URL)."
          : "Автоматичні виплати на рахунки третіх осіб (P2P_ACCOUNT / банківський API) потребують окремої активації; доступний облік зобов'язань та підтвердження банківським переказом із № квитанції.",
    },
    emailConfigured: hasEmailResend || hasEmailWebhook,
    emailProvider: hasEmailResend ? "resend" : hasEmailWebhook ? "webhook" : "none",
    payoutApiConfigured: hasPayoutApi,
    automatedPayoutsAvailable: hasPayoutApi,
    payoutApiStatus: hasPayoutApi ? "connected" : "not_connected",
    supportedCurrencies: ["UAH", "EUR", "USD"] as Currency[],
    supportedLocales: ["uk", "en", "de"],
    supabaseConfigured: Boolean(
      process.env["VITE_SUPABASE_URL"]?.trim() || process.env["SUPABASE_URL"]?.trim(),
    ),
    supabaseServerConfigured: isSupabaseServerConfigured(),
    paymentStorage: getPaymentStore().getMeta(),
  };
}

export function signSandboxPayload(payload: string): string {
  return createHmac("sha256", SANDBOX_SECRET).update(payload).digest("hex");
}

export function verifySandboxSignature(payload: string, signature: string): boolean {
  if (!signature) return false;
  return safeHexEqual(signSandboxPayload(payload), signature);
}

export function signLiqPayData(dataBase64: string, privateKey: string): string {
  return createHash("sha1")
    .update(privateKey + dataBase64 + privateKey)
    .digest("base64");
}

export function verifyLiqPaySignature(
  dataBase64: string,
  signature: string,
  privateKey: string,
): boolean {
  if (!dataBase64 || !signature || !privateKey) return false;
  const expected = signLiqPayData(dataBase64, privateKey);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function signWayForPayFields(fields: Array<string | number>, secretKey: string): string {
  return createHmac("md5", secretKey)
    .update(fields.map((v) => String(v ?? "")).join(";"))
    .digest("hex");
}

export function verifyWayForPaySignature(
  fields: Array<string | number>,
  signature: string,
  secretKey: string,
): boolean {
  if (!signature || !secretKey) return false;
  const expected = signWayForPayFields(fields, secretKey);
  return safeHexEqual(expected, signature);
}

export function buildWayForPayAcceptResponse(
  orderReference: string,
  secretKey: string,
  timestampSec = Math.floor(Date.now() / 1000),
): { orderReference: string; status: "accept"; time: number; signature: string } {
  const signature = signWayForPayFields([orderReference, "accept", timestampSec], secretKey);
  return {
    orderReference,
    status: "accept",
    time: timestampSec,
    signature,
  };
}

export function mapWayForPayTransactionStatus(txStatus: string): PaymentOrderStatus {
  const normalized = txStatus.trim();
  if (normalized === "Approved") return "paid";
  if (normalized === "Refunded" || normalized === "Voided") return "refunded";
  if (
    normalized === "InProcessing" ||
    normalized === "Pending" ||
    normalized === "WaitingAuthComplete"
  ) {
    return "pending";
  }
  return "failed";
}

export function detectImageMagicBytes(
  bytes: Uint8Array,
): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

function buildProviderPayload(
  order: PaymentOrderRecord,
  origin: string,
): Record<string, string> | undefined {
  const cleanOrigin = origin.replace(/\/+$/, "");

  if (
    order.provider === "liqpay" &&
    process.env["LIQPAY_PUBLIC_KEY"]?.trim() &&
    process.env["LIQPAY_PRIVATE_KEY"]?.trim()
  ) {
    const payload = {
      public_key: process.env["LIQPAY_PUBLIC_KEY"].trim(),
      version: "3",
      action: "pay",
      amount: order.amount,
      currency: order.currency,
      description: `Бронювання ${order.bookingId} — ${order.listingTitle}`,
      order_id: order.orderId,
      result_url: `${cleanOrigin}/pay/${order.orderId}`,
      server_url: `${cleanOrigin}/api/webhooks/payments?provider=liqpay`,
      ...(order.mode === "test" ? { sandbox: 1 } : {}),
    };
    const data = Buffer.from(JSON.stringify(payload), "utf8").toString("base64");
    const signature = signLiqPayData(data, process.env["LIQPAY_PRIVATE_KEY"].trim());
    return {
      gatewayUrl: "https://www.liqpay.ua/api/3/checkout",
      data,
      signature,
    };
  }

  if (
    order.provider === "wayforpay" &&
    process.env["WAYFORPAY_MERCHANT_ACCOUNT"]?.trim() &&
    process.env["WAYFORPAY_SECRET_KEY"]?.trim()
  ) {
    const merchantAccount = process.env["WAYFORPAY_MERCHANT_ACCOUNT"].trim();
    const secretKey = process.env["WAYFORPAY_SECRET_KEY"].trim();
    const merchantDomainName =
      process.env["WAYFORPAY_MERCHANT_DOMAIN"]?.trim() || new URL(cleanOrigin).hostname;
    const orderDate = String(Math.floor(Date.now() / 1000));
    const amountStr = String(order.amount);
    const productName = `ROVVELA Booking ${order.bookingId} — ${order.listingTitle}`.slice(0, 100);
    const productCount = "1";
    const productPrice = amountStr;

    // Official WayForPay Purchase HMAC-MD5 signature string:
    // merchantAccount;merchantDomainName;orderReference;orderDate;amount;currency;productName;productCount;productPrice
    const merchantSignature = signWayForPayFields(
      [
        merchantAccount,
        merchantDomainName,
        order.orderId,
        orderDate,
        amountStr,
        order.currency,
        productName,
        productCount,
        productPrice,
      ],
      secretKey,
    );

    return {
      gatewayUrl: "https://secure.wayforpay.com/pay",
      merchantAccount,
      merchantAuthType: "SimpleSignature",
      merchantDomainName,
      merchantTransactionSecureType: "AUTO",
      apiVersion: "1",
      language: "UA",
      orderReference: order.orderId,
      orderDate,
      amount: amountStr,
      currency: order.currency,
      "productName[]": productName,
      "productCount[]": productCount,
      "productPrice[]": productPrice,
      returnUrl: `${cleanOrigin}/pay/${order.orderId}`,
      serviceUrl: `${cleanOrigin}/api/webhooks/payments?provider=wayforpay`,
      merchantSignature,
    };
  }

  return undefined;
}

async function tryCreateWayForPayInvoiceUrl(
  order: PaymentOrderRecord,
  origin: string,
): Promise<string | undefined> {
  if (order.provider !== "wayforpay") return undefined;
  const merchantAccount = process.env["WAYFORPAY_MERCHANT_ACCOUNT"]?.trim();
  const secretKey = process.env["WAYFORPAY_SECRET_KEY"]?.trim();
  if (!merchantAccount || !secretKey) return undefined;

  const cleanOrigin = origin.replace(/\/+$/, "");
  const merchantDomainName =
    process.env["WAYFORPAY_MERCHANT_DOMAIN"]?.trim() || new URL(cleanOrigin).hostname;
  const orderDate = Math.floor(Date.now() / 1000);
  const productName = `ROVVELA Booking ${order.bookingId} — ${order.listingTitle}`.slice(0, 100);
  const merchantSignature = signWayForPayFields(
    [
      merchantAccount,
      merchantDomainName,
      order.orderId,
      orderDate,
      order.amount,
      order.currency,
      productName,
      1,
      order.amount,
    ],
    secretKey,
  );

  try {
    const res = await fetch("https://api.wayforpay.com/api", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        transactionType: "CREATE_INVOICE",
        merchantAccount,
        merchantDomainName,
        merchantSignature,
        apiVersion: 1,
        language: "UA",
        serviceUrl: `${cleanOrigin}/api/webhooks/payments?provider=wayforpay`,
        orderReference: order.orderId,
        orderDate,
        amount: order.amount,
        currency: order.currency,
        productName: [productName],
        productPrice: [order.amount],
        productCount: [1],
        clientEmail: order.travelerEmail || undefined,
      }),
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { invoiceUrl?: string; reasonCode?: number };
    if (typeof data.invoiceUrl === "string" && data.invoiceUrl.startsWith("https://")) {
      return data.invoiceUrl;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function buildSandboxTokens(order: PaymentOrderRecord) {
  // Never emit sandbox self-signed shortcut tokens when an external gateway (WayForPay/LiqPay) is active!
  if (order.provider !== "test_sandbox" || order.mode !== "test" || order.status !== "pending") {
    return {};
  }
  const payPayload = JSON.stringify({
    eventId: `evt-pay-${order.orderId}`,
    orderId: order.orderId,
    bookingId: order.bookingId,
    status: "paid",
    amount: order.amount,
    currency: order.currency,
    transactionRef: `SBX-${order.orderId.slice(-8)}`,
  });
  const failPayload = JSON.stringify({
    eventId: `evt-fail-${order.orderId}`,
    orderId: order.orderId,
    bookingId: order.bookingId,
    status: "failed",
    amount: order.amount,
    currency: order.currency,
    transactionRef: `SBX-FAIL-${order.orderId.slice(-6)}`,
  });
  return {
    sandboxWebhookPay: {
      payload: payPayload,
      signature: signSandboxPayload(payPayload),
    },
    sandboxWebhookFail: {
      payload: failPayload,
      signature: signSandboxPayload(failPayload),
    },
  };
}

export async function resetCommercialApiMemoryForTests(): Promise<void> {
  await getPaymentStore().resetForTests();
}

async function handleWayForPayWebhook(rawBody: string): Promise<Response> {
  const secretKey = process.env["WAYFORPAY_SECRET_KEY"]?.trim() ?? "";
  const configuredAccount = process.env["WAYFORPAY_MERCHANT_ACCOUNT"]?.trim() ?? "";
  if (!secretKey || !configuredAccount) {
    return json(
      { error: "WAYFORPAY_MERCHANT_ACCOUNT або WAYFORPAY_SECRET_KEY не налаштовано на сервері" },
      503,
    );
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    // Some WayForPay setups post JSON as the single key of a form-encoded payload.
    const params = new URLSearchParams(rawBody);
    const firstKey = Array.from(params.keys())[0];
    if (firstKey && firstKey.trim().startsWith("{")) {
      try {
        payload = JSON.parse(firstKey) as Record<string, unknown>;
      } catch {
        return json({ error: "Невалідний формат webhook WayForPay" }, 400);
      }
    } else if (params.has("orderReference")) {
      payload = Object.fromEntries(params.entries());
    } else {
      return json({ error: "Невалідний JSON у webhook WayForPay" }, 400);
    }
  }

  const merchantAccount = String(payload["merchantAccount"] ?? "");
  const orderReference = String(payload["orderReference"] ?? "");
  const rawAmount = payload["amount"];
  const amountStr = rawAmount === undefined || rawAmount === null ? "" : String(rawAmount);
  const amountNum = Number(rawAmount);
  const currency = String(payload["currency"] ?? "");
  const authCode = String(payload["authCode"] ?? "");
  const cardPan = String(payload["cardPan"] ?? "");
  const transactionStatus = String(payload["transactionStatus"] ?? "");
  const reasonCode =
    payload["reasonCode"] === undefined || payload["reasonCode"] === null
      ? ""
      : String(payload["reasonCode"]);
  const merchantSignature = String(payload["merchantSignature"] ?? "");

  if (!merchantAccount || !orderReference || !transactionStatus || !Number.isFinite(amountNum)) {
    return json({ error: "Відсутні обов'язкові поля webhook WayForPay" }, 400);
  }

  const store = getPaymentStore();

  if (merchantAccount !== configuredAccount) {
    await store.appendAuditEvent({
      type: "webhook_rejected",
      orderId: orderReference,
      provider: "wayforpay",
      status: "rejected",
      details: "Невідповідність merchantAccount у webhook WayForPay",
    });
    return json({ error: "Невідповідність merchantAccount WayForPay" }, 401);
  }

  // Official WayForPay serviceUrl callback signature order:
  // merchantAccount;orderReference;amount;currency;authCode;cardPan;transactionStatus;reasonCode
  const validSig = verifyWayForPaySignature(
    [
      merchantAccount,
      orderReference,
      amountStr,
      currency,
      authCode,
      cardPan,
      transactionStatus,
      reasonCode,
    ],
    merchantSignature,
    secretKey,
  );

  if (!validSig) {
    await store.appendAuditEvent({
      type: "webhook_rejected",
      orderId: orderReference,
      provider: "wayforpay",
      status: "rejected",
      details: "Відхилено webhook WayForPay: недійсний HMAC-MD5 підпис",
    });
    return json({ error: "Недійсний криптографічний HMAC-MD5 підпис WayForPay" }, 401);
  }

  const nextStatus = mapWayForPayTransactionStatus(transactionStatus);
  const eventId = `wayforpay:${orderReference}:${transactionStatus}:${authCode}:${reasonCode}`;

  const applied = await store.applyWebhookEventAtomic({
    eventId,
    orderId: orderReference,
    provider: "wayforpay",
    nextStatus,
    transactionRef: authCode ? `WFP-${authCode}` : `WFP-${orderReference.slice(-8)}`,
    expectedAmount: amountNum,
    expectedCurrency: currency,
  });

  if (!applied.ok) {
    await store.appendAuditEvent({
      type: "webhook_rejected",
      orderId: orderReference,
      provider: "wayforpay",
      status: "rejected",
      details: `Відхилено webhook WayForPay: ${applied.error}`,
    });
    return json({ error: applied.error }, applied.code);
  }

  if (!applied.duplicate && applied.order?.status === "paid") {
    await syncBookingPaymentConfirmedInSupabase(applied.order);
  }

  // Mandatory official WayForPay signed JSON acknowledgment response
  const ack = buildWayForPayAcceptResponse(orderReference, secretKey);
  return json(ack, 200, {
    "x-rovela-webhook-verified": "true",
    "x-rovela-webhook-duplicate": applied.duplicate ? "true" : "false",
    "x-rovela-order-status": applied.order?.status ?? nextStatus,
  });
}

export async function handleCommercialApi(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const store = getPaymentStore();

  if (path === "/api/health" && method === "GET") {
    return json({
      ok: true,
      service: "rovela-commercial-api",
      storage: store.getMeta().engine,
      persistent: store.getMeta().persistent,
      ts: new Date().toISOString(),
    });
  }

  if (path === "/api/public-config" && method === "GET") {
    const pub = getPublicSupabaseRuntimeConfig();
    return json(pub, 200, { "cache-control": "no-store" });
  }

  if (path === "/api/system/integrations" && method === "GET") {
    const cfg = getEnvConfig(url.origin);
    const modeFlags = await getPlatformModeFlags();
    const liveChargesActive =
      cfg.activeProvider !== "test_sandbox" &&
      cfg.paymentMode === "live" &&
      modeFlags.livePaymentsEnabled;

    let notice: string;
    if (cfg.activeProvider === "wayforpay" && liveChargesActive) {
      notice = "Підключено комерційний шлюз WebFP (WayForPay LIVE). Реальні списання увімкнено адміністратором.";
    } else if (cfg.activeProvider === "wayforpay") {
      notice =
        "Підключено WebFP (WayForPay) у безпечному тестовому режимі. Реальні списання вимкнено; перевіряються HMAC-MD5 підписи форми/інвойсу, serviceUrl-вебхука, CHECK_STATUS та REFUND.";
    } else if (cfg.activeProvider === "liqpay") {
      notice = `Підключено шлюз LiqPay (${liveChargesActive ? "LIVE" : "TEST"}).`;
    } else if (cfg.requestedProvider === "wayforpay" && !cfg.hasWayForPay) {
      notice =
        "Вибрано PAYMENT_PROVIDER=wayforpay (WebFP), але не задано WAYFORPAY_MERCHANT_ACCOUNT та WAYFORPAY_SECRET_KEY. Задіяно ROVVELA Sandbox (тестовий режим) з постійним атомарним сховищем.";
    } else {
      notice =
        "Реальні списання вимкнено. Оплати працюють у безпечному тестовому режимі (ROVVELA Sandbox) із постійним серверним сховищем та HMAC-перевіркою вебхуків.";
    }

    return json({
      ...cfg,
      dbAdminConfigured: isPgAdminConfigured() || isSupabaseServerConfigured(),
      showDemoListings: modeFlags.showDemoListings,
      testModeEnabled: modeFlags.testModeEnabled,
      livePaymentsEnabled: modeFlags.livePaymentsEnabled,
      liveChargesActive,
      notice,
    });
  }

  if (path === "/api/payments/audit" && method === "GET") {
    const caller = await verifyBearerAuth(request);
    if (!caller) {
      return json({ error: "Потрібна авторизація Supabase" }, 401);
    }
    if (!caller.isAdmin) {
      return json({ error: "Доступ до фінансового аудиту дозволено лише адміністратору" }, 403);
    }
    const [orders, auditEvents] = await Promise.all([
      store.listOrders(),
      store.listAuditEvents(150),
    ]);
    return json({ ok: true, orders, auditEvents });
  }

  if (path === "/api/geo/stats" && method === "GET") {
    try {
      const geo = await loadUkraineGeoCatalog();
      return json({ ok: true, sources: geo.sources, stats: geo.stats });
    } catch (err) {
      return json(
        { error: err instanceof Error ? err.message : "Помилка завантаження геобази" },
        500,
      );
    }
  }

  if (path === "/api/geo/search" && method === "GET") {
    try {
      const geo = await loadUkraineGeoCatalog();
      const q = url.searchParams.get("q") ?? "";
      const regionId = url.searchParams.get("region") ?? undefined;
      const limit = Number(url.searchParams.get("limit") ?? 10);
      const includeRegions = url.searchParams.get("regions") !== "0";
      const items = searchUkraineLocations(geo, q, {
        regionId,
        limit: Number.isFinite(limit) ? limit : 10,
        includeRegions,
      });
      return json({
        ok: true,
        query: q,
        totalCatalog: geo.stats.totalSettlements,
        items,
      });
    } catch (err) {
      return json(
        { error: err instanceof Error ? err.message : "Помилка геопошуку" },
        500,
      );
    }
  }

  if (path === "/api/geo/nearby" && method === "GET") {
    try {
      const geo = await loadUkraineGeoCatalog();
      const lat = Number(url.searchParams.get("lat"));
      const lng = Number(url.searchParams.get("lng"));
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return json({ error: "Некоректні координати lat/lng" }, 400);
      }
      const radiusKm = Number(url.searchParams.get("radiusKm") ?? 25);
      const limit = Number(url.searchParams.get("limit") ?? 8);
      const excludeCode = url.searchParams.get("excludeCode") ?? undefined;
      const items = findNearbySettlements(geo, lat, lng, {
        radiusKm: Number.isFinite(radiusKm) ? radiusKm : 25,
        limit: Number.isFinite(limit) ? limit : 8,
        excludeCode,
      });
      return json({ ok: true, items });
    } catch (err) {
      return json(
        { error: err instanceof Error ? err.message : "Помилка пошуку найближчих населених пунктів" },
        500,
      );
    }
  }

  if (path === "/api/bookings/quote" && method === "POST") {
    try {
      const body = (await request.json()) as {
        price: number;
        seasonal?: SeasonalPrice[];
        includedGuests?: number;
        extraGuestFee?: number;
        from: string;
        to: string;
        guests: number;
        commissionPct?: number;
        providerFeePct?: number;
        cancellation?: Cancellation;
        currency?: Currency;
      };
      if (!body.from || !body.to || typeof body.price !== "number" || body.price <= 0) {
        return json({ error: "Некоректні параметри для розрахунку вартості" }, 400);
      }
      const commissionPct = Math.min(50, Math.max(0, Number(body.commissionPct ?? DEFAULT_COMMISSION_PCT)));
      const providerFeePct = Math.min(
        15,
        Math.max(0, Number(body.providerFeePct ?? getDefaultProviderFeePct())),
      );
      const breakdown = calcPrice(
        {
          price: body.price,
          seasonal: Array.isArray(body.seasonal) ? body.seasonal : [],
          includedGuests: Math.max(1, Number(body.includedGuests ?? 2)),
          extraGuestFee: Math.max(0, Number(body.extraGuestFee ?? 0)),
        },
        body.from,
        body.to,
        Math.max(1, Number(body.guests ?? 1)),
        commissionPct,
        providerFeePct,
      );
      if (breakdown.nights <= 0) {
        return json({ error: "Дата виїзду має бути пізніше дати заїзду" }, 400);
      }
      const refundPreview = calcRefundQuote(
        breakdown.total,
        body.cancellation ?? "moderate",
        body.from,
      );
      return json({
        verifiedByServer: true,
        currency: body.currency ?? "UAH",
        ...breakdown,
        refundPreview,
      });
    } catch {
      return json({ error: "Невірний JSON у запиті розрахунку" }, 400);
    }
  }

  if (path === "/api/payments/create" && method === "POST") {
    try {
      const body = (await request.json()) as {
        bookingId: string;
        listingId: string;
        listingTitle: string;
        listingCategory?: string;
        hostId?: string;
        hostUid?: string;
        travelerName?: string;
        travelerEmail?: string;
        price: number;
        seasonal?: SeasonalPrice[];
        includedGuests?: number;
        extraGuestFee?: number;
        from: string;
        to: string;
        guests: number;
        commissionPct?: number;
        providerFeePct?: number;
        currency?: Currency;
        idempotencyKey?: string;
        isTest?: boolean;
      };

      if (!body.bookingId || !body.listingId || !body.from || !body.to || !body.price) {
        return json({ error: "Відсутні обов'язкові параметри бронювання" }, 400);
      }

      const safeCurrency: Currency =
        body.currency === "EUR" || body.currency === "USD" ? body.currency : "UAH";
      const commissionPct = Math.min(50, Math.max(0, Number(body.commissionPct ?? DEFAULT_COMMISSION_PCT)));
      const providerFeePct = Math.min(
        15,
        Math.max(0, Number(body.providerFeePct ?? getDefaultProviderFeePct())),
      );
      const calc = calcPrice(
        {
          price: body.price,
          seasonal: Array.isArray(body.seasonal) ? body.seasonal : [],
          includedGuests: Math.max(1, Number(body.includedGuests ?? 2)),
          extraGuestFee: Math.max(0, Number(body.extraGuestFee ?? 0)),
        },
        body.from,
        body.to,
        Math.max(1, Number(body.guests ?? 1)),
        commissionPct,
        providerFeePct,
      );

      if (calc.nights <= 0 || calc.total <= 0) {
        return json({ error: "Некоректна сума замовлення" }, 400);
      }

      const origin = process.env["APP_URL"]?.trim() || url.origin;
      const cfg = getEnvConfig(origin);
      const pg = getPgAdmin();

      let isTestOrder = Boolean(body.isTest);
      let livePaymentsEnabled = false;
      let verifiedCallerUid: string | null = null;

      if (pg) {
        const modeFlags = await getPlatformModeFlags();
        livePaymentsEnabled = modeFlags.livePaymentsEnabled;

        const [listingRow] = await pg<
          Array<{ status: string; is_demo: boolean; is_test: boolean }>
        >`
          select status, is_demo, is_test
          from public.listings
          where id = ${body.listingId}
          limit 1
        `;
        const [bookingRow] = await pg<Array<{ is_test: boolean }>>`
          select is_test
          from public.bookings
          where id = ${body.bookingId}
          limit 1
        `;

        const isDemoListing = Boolean(listingRow && (listingRow.is_demo || listingRow.status === "demo"));
        const isTestListing = Boolean(listingRow?.is_test);
        const isTestBooking = Boolean(bookingRow?.is_test);

        if (isDemoListing || isTestListing || isTestBooking || body.isTest) {
          const caller = await verifyBearerAuth(request);
          const allowedTester = Boolean(caller && (caller.isAdmin || caller.isTester));
          if (!modeFlags.testModeEnabled || !allowedTester) {
            return json(
              {
                error: isDemoListing
                  ? "Демонстраційні оголошення доступні лише для перегляду. Бронювання та оплата вимкнені."
                  : "Тестові оплати (TEST MODE) доступні лише адміністратору та дозволеним тестувальникам.",
              },
              403,
            );
          }
          verifiedCallerUid = caller!.uid;
          isTestOrder = true;
        }
      }

      // Enforce safe payment mode:
      // 1. TEST orders ALWAYS use server-side ROVVELA Sandbox (never charge a real card).
      // 2. LIVE orders NEVER run in live charge mode unless admin explicitly enabled live_payments_enabled in DB
      //    (when DB is connected). Unit tests without DB preserve cfg.activeProvider/cfg.paymentMode behavior.
      const effectiveProvider: ConfiguredPaymentProvider = isTestOrder
        ? "test_sandbox"
        : pg && cfg.paymentMode === "live" && !livePaymentsEnabled
          ? "test_sandbox"
          : cfg.activeProvider;
      const effectiveMode: "test" | "live" = isTestOrder
        ? "test"
        : pg && cfg.paymentMode === "live" && !livePaymentsEnabled
          ? "test"
          : cfg.paymentMode;

      const idempotencyKey = body.idempotencyKey?.trim() || `pay:${body.bookingId}`;

      const { order, idempotentHit, alreadyPaid } = await store.createOrderAtomic(
        idempotencyKey,
        () => {
          const uniqueSuffix = `${Date.now().toString(36).toUpperCase()}${randomBytes(2).toString("hex").toUpperCase()}`;
          const orderPrefix = isTestOrder ? "TEST-ORD" : "ORD";
          const orderId = `${orderPrefix}-${body.bookingId}-${uniqueSuffix}`;
          const nowIso = new Date().toISOString();
          const fresh: PaymentOrderRecord = {
            orderId,
            idempotencyKey,
            bookingId: body.bookingId,
            listingId: body.listingId,
            listingTitle: body.listingTitle || "Об'єкт ROVVELA",
            ...(body.listingCategory ? { listingCategory: body.listingCategory } : {}),
            ...(body.hostId ? { hostId: body.hostId } : {}),
            ...(body.hostUid ? { hostUid: body.hostUid } : {}),
            travelerName: body.travelerName || "Мандрівник",
            travelerEmail: body.travelerEmail || "",
            amount: calc.total,
            commissionPct: calc.commissionPct,
            commission: calc.commission,
            providerFeePct: calc.providerFeePct,
            providerFee: calc.providerFee,
            netPlatformRevenue: calc.netPlatformRevenue,
            hostAmount: calc.payout,
            currency: safeCurrency,
            provider: effectiveProvider,
            mode: effectiveMode,
            status: "pending",
            createdAt: nowIso,
            updatedAt: nowIso,
            checkoutUrl: `/pay/${orderId}`,
            webhookVerified: false,
            ...(isTestOrder ? { isTest: true } : {}),
          };
          const providerPayload = buildProviderPayload(fresh, origin);
          if (providerPayload) {
            fresh.providerPayload = providerPayload;
          }
          return fresh;
        },
      );

      if (alreadyPaid) {
        return json(
          {
            error: "Бронювання вже оплачено — повторне списання заблоковано",
            alreadyPaid: true,
            order,
          },
          409,
        );
      }

      if (!idempotentHit && pg) {
        await mirrorPaymentOrderToPg(order, verifiedCallerUid);
      }

      let finalOrder = order;
      if (!idempotentHit && cfg.wayforpayUseInvoiceApi && order.provider === "wayforpay") {
        const invoiceUrl = await tryCreateWayForPayInvoiceUrl(order, origin);
        if (invoiceUrl) {
          finalOrder = (await store.updateOrderStatusAtomic(order.orderId, { invoiceUrl })) ?? order;
        }
      }

      return json(
        {
          order: finalOrder,
          idempotentHit,
          ...buildSandboxTokens(finalOrder),
        },
        idempotentHit ? 200 : 201,
      );
    } catch {
      return json({ error: "Помилка створення платіжної сесії" }, 400);
    }
  }

  if (path.startsWith("/api/payments/status/") && method === "GET") {
    const orderId = decodeURIComponent(path.slice("/api/payments/status/".length));
    const order = await store.getOrder(orderId);
    if (!order) {
      return json({ error: "Платіжне замовлення не знайдено" }, 404);
    }
    return json({ order, ...buildSandboxTokens(order) });
  }

  if (path === "/api/payments/check-status" && method === "POST") {
    try {
      const body = (await request.json()) as { orderId?: string };
      const orderId = body.orderId?.trim();
      if (!orderId) {
        return json({ error: "Потрібен orderId для перевірки статусу" }, 400);
      }
      const order = await store.getOrder(orderId);
      if (!order) {
        return json({ error: "Платіжне замовлення не знайдено" }, 404);
      }

      if (
        order.provider === "wayforpay" &&
        process.env["WAYFORPAY_MERCHANT_ACCOUNT"]?.trim() &&
        process.env["WAYFORPAY_SECRET_KEY"]?.trim()
      ) {
        const merchantAccount = process.env["WAYFORPAY_MERCHANT_ACCOUNT"].trim();
        const secretKey = process.env["WAYFORPAY_SECRET_KEY"].trim();
        const merchantSignature = signWayForPayFields([merchantAccount, order.orderId], secretKey);

        const wfpRes = await fetch("https://api.wayforpay.com/api", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            transactionType: "CHECK_STATUS",
            merchantAccount,
            orderReference: order.orderId,
            merchantSignature,
            apiVersion: 1,
          }),
        });
        if (!wfpRes.ok) {
          return json(
            { error: `WayForPay CHECK_STATUS повернув HTTP ${wfpRes.status}` },
            502,
          );
        }
        const wfpData = (await wfpRes.json()) as Record<string, unknown>;
        const txStatus = String(wfpData["transactionStatus"] ?? "");
        const respSig = String(wfpData["merchantSignature"] ?? "");
        if (respSig) {
          const validRespSig = verifyWayForPaySignature(
            [
              String(wfpData["merchantAccount"] ?? merchantAccount),
              String(wfpData["orderReference"] ?? order.orderId),
              String(wfpData["amount"] ?? order.amount),
              String(wfpData["currency"] ?? order.currency),
              String(wfpData["authCode"] ?? ""),
              String(wfpData["cardPan"] ?? ""),
              txStatus,
              String(wfpData["reasonCode"] ?? ""),
            ],
            respSig,
            secretKey,
          );
          if (!validRespSig) {
            return json({ error: "Недійсний підпис відповіді WayForPay CHECK_STATUS" }, 502);
          }
        }

        const respAmount = Number(wfpData["amount"]);
        if (Number.isFinite(respAmount) && respAmount > 0 && Math.abs(respAmount - order.amount) > 0.009) {
          return json({ error: "Сума у відповіді WayForPay CHECK_STATUS не збігається із замовленням" }, 502);
        }

        const mappedStatus = txStatus ? mapWayForPayTransactionStatus(txStatus) : order.status;
        const authCode = String(wfpData["authCode"] ?? "");
        const updated =
          (await store.updateOrderStatusAtomic(order.orderId, {
            status: mappedStatus,
            webhookVerified: mappedStatus === "paid" || mappedStatus === "refunded",
            ...(authCode ? { transactionRef: `WFP-${authCode}` } : {}),
          })) ?? order;

        return json({
          ok: true,
          provider: "wayforpay",
          providerStatus: txStatus || updated.status,
          reasonCode: wfpData["reasonCode"] ?? null,
          verified: true,
          order: updated,
        });
      }

      return json({
        ok: true,
        provider: order.provider,
        providerStatus: order.status,
        verified: order.webhookVerified,
        order,
      });
    } catch {
      return json({ error: "Помилка перевірки статусу платежу" }, 400);
    }
  }

  // Dedicated aliases `/api/webhooks/wayforpay` and `/api/webhooks/webfp`
  if ((path === "/api/webhooks/wayforpay" || path === "/api/webhooks/webfp") && method === "POST") {
    const rawBody = await request.text();
    return handleWayForPayWebhook(rawBody);
  }

  if (path === "/api/webhooks/payments" && method === "POST") {
    const providerParam = (url.searchParams.get("provider") ?? "test_sandbox").toLowerCase();
    const rawBody = await request.text();

    if (providerParam === "wayforpay" || providerParam === "webfp") {
      return handleWayForPayWebhook(rawBody);
    }

    if (providerParam === "liqpay") {
      const privateKey = process.env["LIQPAY_PRIVATE_KEY"]?.trim() ?? "";
      if (!privateKey) {
        return json({ error: "LIQPAY_PRIVATE_KEY не налаштовано на сервері" }, 503);
      }
      const params = new URLSearchParams(rawBody);
      const data = params.get("data") ?? "";
      const signature = params.get("signature") ?? "";
      if (!verifyLiqPaySignature(data, signature, privateKey)) {
        return json({ error: "Недійсний криптографічний підпис LiqPay" }, 401);
      }
      const parsed = JSON.parse(Buffer.from(data, "base64").toString("utf8")) as {
        order_id: string;
        status: string;
        amount?: number;
        currency?: string;
        payment_id?: string | number;
      };
      const eventId = `liqpay:${parsed.order_id}:${parsed.status}:${parsed.payment_id ?? ""}`;
      const nextStatus: PaymentOrderStatus =
        parsed.status === "success" || parsed.status === "sandbox"
          ? "paid"
          : parsed.status === "reversed"
            ? "refunded"
            : "failed";
      const applied = await store.applyWebhookEventAtomic({
        eventId,
        orderId: parsed.order_id,
        provider: "liqpay",
        nextStatus,
        transactionRef: String(parsed.payment_id ?? parsed.order_id),
        ...(typeof parsed.amount === "number" ? { expectedAmount: parsed.amount } : {}),
        ...(parsed.currency ? { expectedCurrency: parsed.currency } : {}),
      });
      if (!applied.ok) {
        return json({ error: applied.error }, applied.code);
      }
      if (!applied.duplicate && applied.order?.status === "paid") {
        await syncBookingPaymentConfirmedInSupabase(applied.order);
      }
      return json({
        ok: true,
        verified: true,
        duplicate: applied.duplicate,
        order: applied.order,
      });
    }

    // Default / ROVELA Sandbox HMAC-SHA256 verified webhook
    const signature = request.headers.get("x-rovela-signature") ?? "";
    if (!verifySandboxSignature(rawBody, signature)) {
      return json({ error: "Недійсний HMAC-SHA256 підпис вебхука" }, 401);
    }

    try {
      const event = JSON.parse(rawBody) as {
        eventId: string;
        orderId: string;
        bookingId?: string;
        status: "paid" | "failed" | "refunded" | "cancelled";
        amount?: number;
        currency?: string;
        transactionRef?: string;
      };
      if (!event.eventId || !event.orderId) {
        return json({ error: "Некоректний формат вебхука" }, 400);
      }

      const applied = await store.applyWebhookEventAtomic({
        eventId: event.eventId,
        orderId: event.orderId,
        provider: "test_sandbox",
        nextStatus: event.status,
        ...(event.transactionRef ? { transactionRef: event.transactionRef } : {}),
        ...(typeof event.amount === "number" ? { expectedAmount: event.amount } : {}),
        ...(event.currency ? { expectedCurrency: event.currency } : {}),
      });

      if (!applied.ok) {
        return json({ error: applied.error }, applied.code);
      }

      if (!applied.duplicate && applied.order?.status === "paid") {
        await syncBookingPaymentConfirmedInSupabase(applied.order);
      }

      return json({
        ok: true,
        verified: true,
        duplicate: applied.duplicate,
        order: applied.order,
      });
    } catch {
      return json({ error: "Невалідний JSON у тілі вебхука" }, 400);
    }
  }

  if (path === "/api/payments/refund" && method === "POST") {
    const caller = await verifyBearerAuth(request);
    if (!caller) {
      return json({ error: "Потрібна авторизація Supabase для оформлення повернення" }, 401);
    }

    try {
      const body = (await request.json()) as {
        bookingId: string;
        orderId?: string;
        total: number;
        cancellation: Cancellation;
        checkInDate: string;
        initiator?: "traveler" | "host" | "admin";
        reason?: string;
        requestedRefundAmount?: number;
        refundIdempotencyKey?: string;
      };
      if (!body.bookingId || typeof body.total !== "number" || !body.checkInDate) {
        return json({ error: "Некоректні параметри повернення" }, 400);
      }

      // Only verified admins can request initiator="admin" or custom partial override amounts
      const initiator =
        body.initiator === "admin" && !caller.isAdmin ? "traveler" : (body.initiator ?? "traveler");
      const refundIdempotencyKey = body.refundIdempotencyKey?.trim() || undefined;

      const existingRefund = await store.getRefundByBooking(body.bookingId, refundIdempotencyKey);
      if (existingRefund) {
        return json({
          ok: true,
          duplicate: true,
          bookingId: body.bookingId,
          mode: existingRefund.mode,
          provider: existingRefund.provider,
          refundStatus: existingRefund.status,
          refundRef: existingRefund.refundRef,
          refundAmount: existingRefund.amount,
          refundPercent: existingRefund.refundPercent,
          reason: existingRefund.reason,
        });
      }

      const cfg = getEnvConfig(url.origin);
      const existingOrder = body.orderId
        ? await store.getOrder(body.orderId)
        : await store.getOrderByBooking(body.bookingId);

      const baseTotal = existingOrder?.amount ?? Math.max(0, Math.round(body.total));
      const alreadyRefunded = existingOrder?.refundedTotal ?? existingOrder?.refundAmount ?? 0;
      const remainingRefundable = Math.max(0, baseTotal - alreadyRefunded);

      if (existingOrder && remainingRefundable <= 0 && alreadyRefunded > 0) {
        return json({ error: "За цим замовленням вже виконано повне повернення" }, 409);
      }

      const policyQuote = calcRefundQuote(
        baseTotal,
        body.cancellation ?? "moderate",
        body.checkInDate,
        undefined,
        initiator,
      );

      let refundAmount = policyQuote.refundAmount;
      let refundPercent = policyQuote.refundPercent;
      let reason = body.reason?.trim() || policyQuote.reason;

      if (typeof body.requestedRefundAmount === "number") {
        if (!caller.isAdmin && initiator !== "admin") {
          return json({ error: "Довільна сума часткового повернення доступна лише адміністратору" }, 403);
        }
        const customAmt = Math.round(body.requestedRefundAmount);
        if (!Number.isFinite(customAmt) || customAmt <= 0) {
          return json({ error: "Сума повернення має бути більшою за 0" }, 400);
        }
        if (customAmt > remainingRefundable) {
          return json(
            {
              error: `Сума повернення (${customAmt}) перевищує залишок до повернення (${remainingRefundable})`,
            },
            400,
          );
        }
        refundAmount = customAmt;
        refundPercent = baseTotal > 0 ? Math.round((customAmt / baseTotal) * 100) : 0;
        if (!body.reason?.trim()) {
          reason =
            customAmt < baseTotal
              ? `Часткове повернення адміністратором (${refundPercent}%).`
              : "Повне повернення адміністратором (100%).";
        }
      } else if (refundAmount > remainingRefundable) {
        refundAmount = remainingRefundable;
        refundPercent = baseTotal > 0 ? Math.round((refundAmount / baseTotal) * 100) : 0;
      }

      const isPartial = refundAmount > 0 && alreadyRefunded + refundAmount < baseTotal;

      let providerRefundStatus =
        refundAmount > 0
          ? cfg.paymentMode === "live"
            ? "processing"
            : isPartial
              ? "sandbox_partial_refunded"
              : "sandbox_refunded"
          : "no_refund_due";
      let refundRef =
        refundAmount > 0
          ? `REF-${body.bookingId}-${Date.now().toString(36).toUpperCase()}`
          : "";

      // Execute real WayForPay REFUND API call when order was processed via WayForPay
      if (
        existingOrder?.provider === "wayforpay" &&
        refundAmount > 0 &&
        process.env["WAYFORPAY_MERCHANT_ACCOUNT"]?.trim() &&
        process.env["WAYFORPAY_SECRET_KEY"]?.trim()
      ) {
        const merchantAccount = process.env["WAYFORPAY_MERCHANT_ACCOUNT"].trim();
        const secretKey = process.env["WAYFORPAY_SECRET_KEY"].trim();
        const merchantSignature = signWayForPayFields(
          [merchantAccount, existingOrder.orderId, refundAmount, existingOrder.currency],
          secretKey,
        );
        const wfpRes = await fetch("https://api.wayforpay.com/api", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            transactionType: "REFUND",
            merchantAccount,
            orderReference: existingOrder.orderId,
            amount: refundAmount,
            currency: existingOrder.currency,
            comment: reason,
            merchantSignature,
            apiVersion: 1,
          }),
        });
        if (!wfpRes.ok) {
          return json({ error: `WayForPay REFUND повернув HTTP ${wfpRes.status}` }, 502);
        }
        const wfpData = (await wfpRes.json()) as {
          merchantAccount?: string;
          orderReference?: string;
          transactionStatus?: string;
          reasonCode?: number;
          reason?: string;
          merchantSignature?: string;
        };
        if (wfpData.merchantSignature) {
          const validRefSig = verifyWayForPaySignature(
            [
              wfpData.merchantAccount ?? merchantAccount,
              wfpData.orderReference ?? existingOrder.orderId,
              wfpData.transactionStatus ?? "",
              wfpData.reasonCode ?? "",
            ],
            wfpData.merchantSignature,
            secretKey,
          );
          if (!validRefSig) {
            return json({ error: "Недійсний підпис відповіді WayForPay REFUND" }, 502);
          }
        }
        const okStatus =
          wfpData.transactionStatus === "Refunded" ||
          wfpData.transactionStatus === "Voided" ||
          wfpData.reasonCode === 1100;
        if (!okStatus) {
          return json(
            {
              error: `WayForPay відхилив повернення (${wfpData.reason || wfpData.transactionStatus || "error"})`,
            },
            502,
          );
        }
        providerRefundStatus =
          existingOrder.mode === "test"
            ? isPartial
              ? "wayforpay_test_partial_refunded"
              : "wayforpay_test_refunded"
            : isPartial
              ? "wayforpay_partial_refunded"
              : "wayforpay_refunded";
        refundRef = `WFP-REF-${existingOrder.orderId.slice(-8)}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
      }

      const { refund, duplicate, order: updatedOrder } = await store.recordRefundAtomic(
        body.bookingId,
        (order) => ({
          refundRef,
          ...(refundIdempotencyKey ? { idempotencyKey: refundIdempotencyKey } : {}),
          bookingId: body.bookingId,
          ...(order ? { orderId: order.orderId } : {}),
          amount: refundAmount,
          refundPercent,
          currency: order?.currency ?? "UAH",
          reason,
          provider: order?.provider ?? cfg.activeProvider,
          mode: order?.mode ?? cfg.paymentMode,
          status: providerRefundStatus,
          createdAt: new Date().toISOString(),
          initiator,
        }),
        {
          ...(refundIdempotencyKey ? { refundIdempotencyKey } : {}),
          ...(existingOrder ? { orderId: existingOrder.orderId } : {}),
        },
      );

      return json({
        ok: true,
        duplicate,
        bookingId: body.bookingId,
        mode: refund.mode,
        provider: refund.provider,
        refundStatus: refund.status,
        refundRef: refund.refundRef,
        isPartial,
        cumulativeRefunded: updatedOrder?.refundedTotal ?? refund.amount,
        remainingRefundable: Math.max(0, baseTotal - (updatedOrder?.refundedTotal ?? refund.amount)),
        cancellation: policyQuote.cancellation,
        daysUntilCheckIn: policyQuote.daysUntilCheckIn,
        refundPercent: refund.refundPercent,
        refundAmount: refund.amount,
        retainedAmount: Math.max(0, baseTotal - (updatedOrder?.refundedTotal ?? refund.amount)),
        reason: refund.reason,
      });
    } catch {
      return json({ error: "Помилка оформлення повернення" }, 400);
    }
  }

  if (path === "/api/payouts/provider-dispatch" && method === "POST") {
    const caller = await verifyBearerAuth(request);
    if (!caller) {
      return json({ error: "Потрібна авторизація адміністратора" }, 401);
    }
    if (!caller.isAdmin) {
      return json(
        { error: "Недостатньо прав: виплати доступні лише адміністратору ROVVELA CONTROL" },
        403,
      );
    }

    try {
      const body = (await request.json()) as {
        payoutRequestId: string;
        amount: number;
        currency: Currency;
        method?: "iban" | "card";
        destination: string;
        okpo?: string;
        recipientName: string;
      };
      if (!body.payoutRequestId || !body.destination || !body.amount || body.amount <= 0) {
        return json({ error: "Некоректні реквізити для виплати" }, 400);
      }

      const cfg = getEnvConfig(url.origin);

      // Adapter 1: WayForPay Partner P2P_ACCOUNT (ONLY when explicitly enabled by WAYFORPAY_PAYOUTS_ENABLED=true)
      if (cfg.wayforpayPayoutsEnabled) {
        const cleanDest = body.destination.replace(/\s+/g, "").toUpperCase();
        const cleanOkpo = (body.okpo ?? "").replace(/\s+/g, "");
        const validationErr = validatePayoutRequisites({
          method: body.method ?? (cleanDest.startsWith("UA") ? "iban" : "card"),
          destination: cleanDest,
          okpo: cleanOkpo,
          recipientName: body.recipientName,
        });
        if (validationErr) {
          return json({ error: validationErr }, 400);
        }
        if (!cleanDest.startsWith("UA") || !cleanOkpo) {
          return json(
            {
              error:
                "Для виплати через WayForPay P2P_ACCOUNT обов'язкові коректний IBAN (UA...) та ЄДРПОУ/ІПН отримувача.",
            },
            400,
          );
        }

        const merchantAccount = process.env["WAYFORPAY_MERCHANT_ACCOUNT"]!.trim();
        const secretKey = process.env["WAYFORPAY_SECRET_KEY"]!.trim();
        const merchantSignature = signWayForPayFields(
          [
            merchantAccount,
            body.payoutRequestId,
            body.amount,
            body.currency,
            cleanDest,
            cleanOkpo,
            body.recipientName.trim(),
          ],
          secretKey,
        );

        const wfpRes = await fetch("https://api.wayforpay.com/api", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            transactionType: "P2P_ACCOUNT",
            merchantAccount,
            orderReference: body.payoutRequestId,
            amount: body.amount,
            currency: body.currency,
            iban: cleanDest,
            okpo: cleanOkpo,
            accountName: body.recipientName.trim(),
            description: `Виплата власнику ROVVELA ${body.payoutRequestId}`,
            merchantSignature,
            apiVersion: 1,
          }),
        });
        if (!wfpRes.ok) {
          return json(
            {
              dispatched: false,
              automatedPayoutsAvailable: true,
              payoutApiStatus: "provider_error",
              mode: "provider_api",
              status: "provider_error",
              message: `WayForPay P2P_ACCOUNT повернув HTTP ${wfpRes.status}`,
            },
            502,
          );
        }
        const wfpData = (await wfpRes.json()) as {
          transactionStatus?: string;
          reasonCode?: number;
          reason?: string;
          authCode?: string;
        };
        const approved =
          wfpData.transactionStatus === "Approved" || wfpData.reasonCode === 1100;
        if (!approved) {
          return json(
            {
              dispatched: false,
              automatedPayoutsAvailable: true,
              payoutApiStatus: "provider_rejected",
              mode: "provider_api",
              status: "provider_error",
              message: `WayForPay P2P_ACCOUNT відхилив виплату: ${wfpData.reason || wfpData.transactionStatus || "error"}`,
            },
            502,
          );
        }
        const transferRef = wfpData.authCode
          ? `WFP-P2P-${wfpData.authCode}`
          : `WFP-P2P-${body.payoutRequestId}`;
        await store.appendAuditEvent({
          type: "payout_dispatched",
          bookingId: body.payoutRequestId,
          amount: body.amount,
          currency: body.currency,
          provider: "wayforpay",
          status: "paid",
          details: `Виконано WayForPay P2P_ACCOUNT переказ ${transferRef}`,
        });
        return json({
          dispatched: true,
          automatedPayoutsAvailable: true,
          payoutApiStatus: "connected",
          mode: "provider_api",
          status: "paid",
          transferRef,
        });
      }

      // Adapter 2: Generic external Payout API (if PAYOUT_API_URL + PAYOUT_API_KEY configured)
      if (!cfg.payoutApiConfigured) {
        return json({
          dispatched: false,
          automatedPayoutsAvailable: false,
          payoutApiStatus: "not_connected",
          mode: "manual_bank",
          status: "manual_confirmation_required",
          message:
            "Автоматичний платіжний API виплат не підключено (WAYFORPAY_PAYOUTS_ENABLED=false, PAYOUT_API_URL відсутній). Проведіть реальний переказ через банк та введіть підтверджений номер квитанції (IBAN/транзакції) для зміни статусу на «Виплачено».",
        });
      }

      const resp = await fetch(process.env["PAYOUT_API_URL"]!, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${process.env["PAYOUT_API_KEY"]!}`,
        },
        body: JSON.stringify(body),
      });
      if (!resp.ok) {
        return json(
          {
            dispatched: false,
            automatedPayoutsAvailable: true,
            payoutApiStatus: "provider_error",
            mode: "provider_api",
            status: "provider_error",
            message: `Провайдер виплат повернув статус ${resp.status}`,
          },
          502,
        );
      }
      const providerResp = (await resp.json()) as { transferRef?: string };
      if (!providerResp.transferRef || providerResp.transferRef.trim().length < 4) {
        return json(
          {
            dispatched: false,
            automatedPayoutsAvailable: true,
            payoutApiStatus: "provider_missing_ref",
            mode: "provider_api",
            status: "provider_error",
            message: "Провайдер виплат не повернув підтверджений номер транзакції (transferRef).",
          },
          502,
        );
      }
      await store.appendAuditEvent({
        type: "payout_dispatched",
        bookingId: body.payoutRequestId,
        amount: body.amount,
        currency: body.currency,
        provider: "external_payout_api",
        status: "paid",
        details: `Виконано зовнішній переказ ${providerResp.transferRef.trim()}`,
      });
      return json({
        dispatched: true,
        automatedPayoutsAvailable: true,
        payoutApiStatus: "connected",
        mode: "provider_api",
        status: "paid",
        transferRef: providerResp.transferRef.trim(),
      });
    } catch {
      return json({ error: "Помилка обробки запиту на виплату" }, 400);
    }
  }

  if (path === "/api/notifications/send" && method === "POST") {
    const caller = await verifyBearerAuth(request);
    if (!caller) {
      return json({ error: "Потрібна авторизація для надсилання сповіщень" }, 401);
    }

    try {
      const body = (await request.json()) as {
        to?: string;
        subject: string;
        text: string;
        event: string;
      };
      if (!body.subject || !body.text) {
        return json({ error: "Потрібні тема та текст повідомлення" }, 400);
      }

      const resendKey = process.env["RESEND_API_KEY"]?.trim();
      const webhookUrl = process.env["EMAIL_WEBHOOK_URL"]?.trim();
      const fromAddress = process.env["EMAIL_FROM"]?.trim() || SITE_EMAILS.defaultFrom;

      if (!body.to || !body.to.includes("@")) {
        return json({
          delivered: false,
          emailStatus: "not_applicable",
          provider: "none",
          note: "Отримувач не має електронної пошти для надсилання.",
        });
      }

      if (resendKey) {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${resendKey}`,
          },
          body: JSON.stringify({
            from: fromAddress,
            to: [body.to],
            subject: body.subject,
            text: body.text,
          }),
        });
        if (!res.ok) {
          return json({
            delivered: false,
            emailStatus: "failed",
            provider: "resend",
            note: `Помилка Resend API (${res.status})`,
          });
        }
        return json({
          delivered: true,
          emailStatus: "sent",
          provider: "resend",
          note: "Лист успішно надіслано через Resend.",
        });
      }

      if (webhookUrl) {
        const res = await fetch(webhookUrl, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            from: fromAddress,
            to: body.to,
            subject: body.subject,
            text: body.text,
            event: body.event,
          }),
        });
        if (!res.ok) {
          return json({
            delivered: false,
            emailStatus: "failed",
            provider: "webhook",
            note: `Помилка поштового вебхука (${res.status})`,
          });
        }
        return json({
          delivered: true,
          emailStatus: "sent",
          provider: "webhook",
          note: "Лист передано у поштовий шлюз.",
        });
      }

      return json({
        delivered: false,
        emailStatus: "queued_unconfigured",
        provider: "none",
        note: "Email не підключено (RESEND_API_KEY або EMAIL_WEBHOOK_URL не задані). Сповіщення збережено в кабінеті ROVVELA зі статусом очікування підключення пошти.",
      });
    } catch {
      return json({ error: "Помилка сервісу сповіщень" }, 400);
    }
  }

  if (path === "/api/uploads/validate" && method === "POST") {
    try {
      const body = (await request.json()) as {
        fileName: string;
        mimeType: string;
        sizeBytes: number;
        headerBase64: string;
      };
      const MAX_BYTES = 10 * 1024 * 1024;
      const allowedMimes = new Set(["image/jpeg", "image/png", "image/webp"]);
      if (!body.fileName || typeof body.sizeBytes !== "number" || body.sizeBytes <= 0) {
        return json({ valid: false, error: "Некоректний файл зображення" }, 400);
      }
      if (body.sizeBytes > MAX_BYTES) {
        return json({ valid: false, error: "Максимальний розмір одного фото — 10 МБ" }, 400);
      }
      if (!allowedMimes.has(body.mimeType)) {
        return json(
          { valid: false, error: "Дозволені лише зображення JPG, PNG або WebP (SVG/скрипти заборонені)" },
          400,
        );
      }
      const headerBytes = new Uint8Array(Buffer.from(body.headerBase64 || "", "base64"));
      const detected = detectImageMagicBytes(headerBytes);
      if (!detected) {
        return json(
          {
            valid: false,
            error: "Вміст файлу не відповідає дійсному формату JPG/PNG/WebP. Завантаження заблоковано.",
          },
          400,
        );
      }
      return json({
        valid: true,
        detectedMime: detected,
        maxSizeMb: 10,
      });
    } catch {
      return json({ valid: false, error: "Помилка перевірки файлу" }, 400);
    }
  }

  // ---------- Admin-only TEST MODE & Safe Cleanup APIs ----------
  if (path === "/api/admin/testers" && method === "POST") {
    const caller = await verifyBearerAuth(request);
    if (!caller) return json({ error: "Потрібна авторизація адміністратора" }, 401);
    if (!caller.isAdmin) {
      return json({ error: "Керування тестувальниками дозволено лише адміністратору" }, 403);
    }
    try {
      const body = (await request.json()) as { userId?: string; isTester?: boolean };
      const userId = body.userId?.trim();
      if (!userId || typeof body.isTester !== "boolean") {
        return json({ error: "Вкажіть userId та boolean isTester" }, 400);
      }

      const sql = getPgAdmin();
      const sb = getSupabaseAdmin();
      if (sql) {
        const updated = await sql<Array<{ id: string; full_name: string; is_tester: boolean }>>`
          update public.profiles
          set is_tester = ${body.isTester}, updated_at = now()
          where id = ${userId} or auth_user_id::text = ${userId}
          returning id, full_name, is_tester
        `;
        const target = updated[0];
        if (!target) return json({ error: "Користувача не знайдено" }, 404);
        await sql`
          insert into public.admin_logs (id, actor_id, actor_auth_uid, actor_name, action, target_type, target_id, result)
          values (
            ${`au-${Date.now().toString(36)}`},
            ${caller.uid},
            ${caller.uid}::uuid,
            ${caller.email || "Адміністратор"},
            ${body.isTester ? "Надано права тестувальника (TEST MODE)" : "Відкликано права тестувальника (TEST MODE)"},
            ${"profile"},
            ${target.id},
            ${"success"}
          )
        `;
        return json({ ok: true, userId: target.id, isTester: target.is_tester });
      }
      if (sb) {
        const { error } = await sb
          .from("profiles")
          .update({ is_tester: body.isTester })
          .eq("id", userId);
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true, userId, isTester: body.isTester });
      }
      return json({ ok: true, userId, isTester: body.isTester, localOnly: true });
    } catch {
      return json({ error: "Помилка оновлення прав тестувальника" }, 400);
    }
  }

  if (path === "/api/admin/platform-modes" && method === "POST") {
    const caller = await verifyBearerAuth(request);
    if (!caller) return json({ error: "Потрібна авторизація адміністратора" }, 401);
    if (!caller.isAdmin) {
      return json({ error: "Керування режимами платформи дозволено лише адміністратору" }, 403);
    }
    try {
      const body = (await request.json()) as {
        showDemoListings?: boolean;
        testModeEnabled?: boolean;
        livePaymentsEnabled?: boolean;
      };
      const cfg = getEnvConfig(url.origin);
      if (body.livePaymentsEnabled === true && !cfg.hasWayForPay && !cfg.hasLiqPay) {
        return json(
          {
            error:
              "Неможливо увімкнути реальні списання: не налаштовано ключі платіжного провайдера WebFP (WayForPay) або LiqPay.",
          },
          400,
        );
      }

      const sql = getPgAdmin();
      if (sql) {
        const [updated] = await sql<
          Array<{
            show_demo_listings: boolean;
            test_mode_enabled: boolean;
            live_payments_enabled: boolean;
          }>
        >`
          update public.platform_settings
          set
            show_demo_listings = coalesce(${body.showDemoListings ?? null}::boolean, show_demo_listings),
            test_mode_enabled = coalesce(${body.testModeEnabled ?? null}::boolean, test_mode_enabled),
            live_payments_enabled = coalesce(${body.livePaymentsEnabled ?? null}::boolean, live_payments_enabled),
            updated_at = now()
          where id = ${"platform"}
          returning show_demo_listings, test_mode_enabled, live_payments_enabled
        `;
        await sql`
          insert into public.admin_logs (id, actor_id, actor_auth_uid, actor_name, action, target_type, target_id, result)
          values (
            ${`au-${Date.now().toString(36)}`},
            ${caller.uid},
            ${caller.uid}::uuid,
            ${caller.email || "Адміністратор"},
            ${"Оновлено режими платформи (DEMO/TEST/LIVE)"},
            ${"platform_settings"},
            ${"platform"},
            ${"success"}
          )
        `;
        return json({
          ok: true,
          showDemoListings: updated?.show_demo_listings !== false,
          testModeEnabled: updated?.test_mode_enabled !== false,
          livePaymentsEnabled: updated?.live_payments_enabled === true,
        });
      }

      return json({
        ok: true,
        showDemoListings: body.showDemoListings ?? true,
        testModeEnabled: body.testModeEnabled ?? true,
        livePaymentsEnabled: body.livePaymentsEnabled ?? false,
        localOnly: true,
      });
    } catch {
      return json({ error: "Помилка оновлення режимів платформи" }, 400);
    }
  }

  if (path === "/api/admin/test-data/cleanup" && method === "POST") {
    const caller = await verifyBearerAuth(request);
    if (!caller) return json({ error: "Потрібна авторизація адміністратора" }, 401);
    if (!caller.isAdmin) {
      return json({ error: "Очищення тестових даних дозволено лише адміністратору" }, 403);
    }
    try {
      const storePurge = await store.purgeTestOrders();
      let dbDeleted: Record<string, number> = {
        payment_transactions: 0,
        payments: 0,
        bookings: 0,
        notifications: 0,
        listings: 0,
      };

      const sql = getPgAdmin();
      if (sql) {
        const [res] = await sql<Array<{ result: { ok?: boolean; deleted?: Record<string, number> } }>>`
          select public.cleanup_test_data_atomic() as result
        `;
        if (res?.result?.deleted) {
          dbDeleted = res.result.deleted;
        }
        await sql`
          insert into public.admin_logs (id, actor_id, actor_auth_uid, actor_name, action, target_type, target_id, result)
          values (
            ${`au-${Date.now().toString(36)}`},
            ${caller.uid},
            ${caller.uid}::uuid,
            ${caller.email || "Адміністратор"},
            ${"Очищено тестові дані (TEST MODE)"},
            ${"test_data"},
            ${JSON.stringify(dbDeleted)},
            ${"success"}
          )
        `;
      } else if (isSupabaseServerConfigured()) {
        const sb = getSupabaseAdmin();
        if (sb) {
          const { data } = await sb.rpc("cleanup_test_data_atomic");
          if (data && typeof data === "object" && "deleted" in data) {
            dbDeleted = (data as { deleted: Record<string, number> }).deleted;
          }
        }
      }

      return json({
        ok: true,
        deleted: {
          ...dbDeleted,
          sandboxOrders: storePurge.ordersRemoved,
        },
      });
    } catch {
      return json({ error: "Помилка очищення тестових даних" }, 500);
    }
  }

  if (path === "/api/admin/access" && method === "GET") {
    const caller = await verifyBearerAuth(request);
    if (!caller) {
      return json({ authorized: false, error: "Потрібна авторизація" }, 401);
    }
    if (!caller.emailVerified) {
      return json(
        { authorized: false, error: "Необхідно підтвердити електронну пошту" },
        403,
      );
    }
    if (!caller.isAdmin) {
      return json(
        { authorized: false, role: caller.role ?? "traveler", error: "Доступ лише для адміністраторів" },
        403,
      );
    }
    return json({
      authorized: true,
      uid: caller.uid,
      email: caller.email,
      role: "admin",
    });
  }

  return json({ error: `Маршрут ${path} не знайдено` }, 404);
}
