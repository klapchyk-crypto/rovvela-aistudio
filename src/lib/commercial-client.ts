import { getAccessToken } from "@/lib/supabase";
import type {
  FinancialAuditEvent,
  PaymentOrderRecord,
  PaymentStoreMeta,
} from "@/server/commercial-api";
import type {
  Cancellation,
  Currency,
  NotificationEmailStatus,
  SeasonalPrice,
} from "@/modules/shared/types";

export interface WayForPayCapabilities {
  hostedCheckout: boolean;
  createInvoiceApi: boolean;
  signedWebhooks: boolean;
  checkStatusApi: boolean;
  fullAndPartialRefunds: boolean;
  splitPayments: boolean;
  splitPaymentsNote: string;
  automatedHostPayouts: boolean;
  automatedHostPayoutsNote: string;
}

export interface IntegrationStatusResponse {
  requestedProvider?: "test_sandbox" | "liqpay" | "wayforpay";
  activeProvider: "test_sandbox" | "liqpay" | "wayforpay";
  paymentMode: "test" | "live";
  defaultCommissionPct?: number;
  defaultProviderFeePct?: number;
  hasLiqPay: boolean;
  hasWayForPay: boolean;
  wayforpayConfigured?: boolean;
  wayforpayUseInvoiceApi?: boolean;
  wayforpayPayoutsEnabled?: boolean;
  wayforpayWebhookUrl?: string;
  wayforpayCapabilities?: WayForPayCapabilities;
  supabaseConfigured?: boolean;
  supabaseServerConfigured?: boolean;
  dbAdminConfigured?: boolean;
  showDemoListings?: boolean;
  testModeEnabled?: boolean;
  livePaymentsEnabled?: boolean;
  liveChargesActive?: boolean;
  stayPaymentModel?: "direct_to_owner";
  hostCommissionOnlinePayEnabled?: boolean;
  emailConfigured: boolean;
  emailProvider: "resend" | "webhook" | "none";
  payoutApiConfigured: boolean;
  automatedPayoutsAvailable?: boolean;
  payoutApiStatus?: "connected" | "not_connected";
  paymentStorage?: PaymentStoreMeta;
  supportedCurrencies: Currency[];
  supportedLocales: string[];
  notice: string;
}

export interface ServerQuoteResponse {
  verifiedByServer: boolean;
  currency: Currency;
  commissionPct: number;
  providerFeePct: number;
  nights: number;
  base: number;
  extraGuests: number;
  total: number;
  commission: number;
  providerFee: number;
  payout: number;
  netPlatformRevenue: number;
  refundPreview: {
    cancellation: Cancellation;
    daysUntilCheckIn: number;
    refundPercent: number;
    refundAmount: number;
    retainedAmount: number;
    reason: string;
  };
}

export interface SignedWebhookToken {
  payload: string;
  signature: string;
}

export interface PaymentCreateResponse {
  order: PaymentOrderRecord;
  idempotentHit: boolean;
  alreadyPaid?: boolean;
  sandboxWebhookPay?: SignedWebhookToken;
  sandboxWebhookFail?: SignedWebhookToken;
}

export interface PaymentStatusResponse {
  order: PaymentOrderRecord;
  sandboxWebhookPay?: SignedWebhookToken;
  sandboxWebhookFail?: SignedWebhookToken;
}

export interface EmailDispatchResponse {
  delivered: boolean;
  emailStatus: NotificationEmailStatus;
  provider: string;
  note: string;
}

async function buildAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  try {
    const token = await getAccessToken();
    if (token) {
      headers["authorization"] = `Bearer ${token}`;
    }
  } catch {
    // Ignore when unauthenticated (server will reject protected routes with 401)
  }
  return headers;
}

const IS_STATIC_SPA = import.meta.env.VITE_STATIC_SPA === "true";

async function readJsonSafely<T>(res: Response): Promise<T | null> {
  const ct = res.headers.get("content-type") ?? "";
  if (!ct.includes("application/json")) return null;
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchIntegrationsStatus(): Promise<IntegrationStatusResponse | null> {
  if (IS_STATIC_SPA) return null;
  try {
    const res = await fetch("/api/system/integrations");
    const ct = res.headers.get("content-type") ?? "";
    if (!res.ok || !ct.includes("application/json")) return null;
    return (await res.json()) as IntegrationStatusResponse;
  } catch {
    return null;
  }
}

export async function fetchServerFinancialAudit(): Promise<{
  ok: boolean;
  orders: PaymentOrderRecord[];
  auditEvents: FinancialAuditEvent[];
} | null> {
  if (IS_STATIC_SPA) return null;
  try {
    const res = await fetch("/api/payments/audit", {
      headers: await buildAuthHeaders(),
    });
    const ct = res.headers.get("content-type") ?? "";
    if (!res.ok || !ct.includes("application/json")) return null;
    return (await res.json()) as {
      ok: boolean;
      orders: PaymentOrderRecord[];
      auditEvents: FinancialAuditEvent[];
    };
  } catch {
    return null;
  }
}

export async function requestBookingQuote(payload: {
  price: number;
  seasonal: SeasonalPrice[];
  includedGuests: number;
  extraGuestFee: number;
  from: string;
  to: string;
  guests: number;
  commissionPct: number;
  providerFeePct?: number;
  cancellation: Cancellation;
  currency: Currency;
}): Promise<ServerQuoteResponse | null> {
  if (IS_STATIC_SPA) return null;
  try {
    const res = await fetch("/api/bookings/quote", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return await readJsonSafely<ServerQuoteResponse>(res);
  } catch {
    return null;
  }
}

export async function createPaymentOrder(payload: {
  bookingId: string;
  listingId: string;
  listingTitle: string;
  listingCategory?: string;
  hostId?: string;
  hostUid?: string;
  travelerName: string;
  travelerEmail: string;
  price: number;
  seasonal: SeasonalPrice[];
  includedGuests: number;
  extraGuestFee: number;
  from: string;
  to: string;
  guests: number;
  commissionPct: number;
  providerFeePct?: number;
  currency: Currency;
  idempotencyKey?: string;
  isTest?: boolean;
}): Promise<PaymentCreateResponse> {
  if (IS_STATIC_SPA) {
    throw new Error("Серверний платіжний API недоступний у статичному режимі GitHub Pages.");
  }
  const res = await fetch("/api/payments/create", {
    method: "POST",
    headers: await buildAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await readJsonSafely<PaymentCreateResponse & { error?: string }>(res);
  if (!res.ok || !data) {
    throw new Error(data?.error || "Не вдалося створити платіжну сесію на сервері");
  }
  return data;
}

export async function fetchPaymentStatus(orderId: string): Promise<PaymentStatusResponse | null> {
  if (IS_STATIC_SPA) return null;
  try {
    const res = await fetch(`/api/payments/status/${encodeURIComponent(orderId)}`);
    if (!res.ok) return null;
    return await readJsonSafely<PaymentStatusResponse>(res);
  } catch {
    return null;
  }
}

export async function checkPaymentStatusOnServer(orderId: string): Promise<{
  ok: boolean;
  provider: string;
  providerStatus: string;
  verified: boolean;
  order: PaymentOrderRecord;
} | null> {
  if (IS_STATIC_SPA) return null;
  try {
    const res = await fetch("/api/payments/check-status", {
      method: "POST",
      headers: await buildAuthHeaders(),
      body: JSON.stringify({ orderId }),
    });
    if (!res.ok) return null;
    return await readJsonSafely<{
      ok: boolean;
      provider: string;
      providerStatus: string;
      verified: boolean;
      order: PaymentOrderRecord;
    }>(res);
  } catch {
    return null;
  }
}

export async function submitSignedSandboxWebhook(
  token: SignedWebhookToken,
): Promise<{ ok: boolean; verified: boolean; order: PaymentOrderRecord }> {
  if (IS_STATIC_SPA) {
    throw new Error("Серверний вебхук недоступний у статичному режимі GitHub Pages.");
  }
  const res = await fetch("/api/webhooks/payments?provider=test_sandbox", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-rovela-signature": token.signature,
    },
    body: token.payload,
  });
  const data = await readJsonSafely<{
    ok?: boolean;
    verified?: boolean;
    order?: PaymentOrderRecord;
    error?: string;
  }>(res);
  if (!res.ok || !data?.order) {
    throw new Error(data?.error || "Сервер відхилив платіжний вебхук");
  }
  return { ok: Boolean(data.ok), verified: Boolean(data.verified), order: data.order };
}

export async function requestServerRefund(payload: {
  bookingId: string;
  orderId?: string;
  total: number;
  cancellation: Cancellation;
  checkInDate: string;
  initiator: "traveler" | "host" | "admin";
  reason?: string;
  requestedRefundAmount?: number;
  refundIdempotencyKey?: string;
}): Promise<{
  ok: boolean;
  duplicate?: boolean;
  isPartial?: boolean;
  cumulativeRefunded?: number;
  remainingRefundable?: number;
  refundAmount: number;
  refundPercent: number;
  refundRef: string;
  refundStatus: string;
  reason: string;
}> {
  if (IS_STATIC_SPA) {
    throw new Error("Серверне повернення коштів недоступне у статичному режимі GitHub Pages.");
  }
  const res = await fetch("/api/payments/refund", {
    method: "POST",
    headers: await buildAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await readJsonSafely<{
    ok?: boolean;
    duplicate?: boolean;
    isPartial?: boolean;
    cumulativeRefunded?: number;
    remainingRefundable?: number;
    refundAmount?: number;
    refundPercent?: number;
    refundRef?: string;
    refundStatus?: string;
    reason?: string;
    error?: string;
  }>(res);
  if (!res.ok || !data) {
    throw new Error(data?.error || "Провайдер або сервер відхилив повернення коштів");
  }
  return {
    ok: Boolean(data.ok),
    ...(data.duplicate !== undefined ? { duplicate: data.duplicate } : {}),
    ...(data.isPartial !== undefined ? { isPartial: data.isPartial } : {}),
    ...(data.cumulativeRefunded !== undefined ? { cumulativeRefunded: data.cumulativeRefunded } : {}),
    ...(data.remainingRefundable !== undefined
      ? { remainingRefundable: data.remainingRefundable }
      : {}),
    refundAmount: Number(data.refundAmount ?? 0),
    refundPercent: Number(data.refundPercent ?? 0),
    refundRef: String(data.refundRef ?? ""),
    refundStatus: String(data.refundStatus ?? ""),
    reason: String(data.reason ?? ""),
  };
}

export async function dispatchPayoutToProvider(payload: {
  payoutRequestId: string;
  amount: number;
  currency: Currency;
  method?: "iban" | "card";
  destination: string;
  okpo?: string;
  recipientName: string;
}): Promise<{
  dispatched: boolean;
  automatedPayoutsAvailable?: boolean;
  payoutApiStatus?: string;
  mode: "manual_bank" | "provider_api";
  status: string;
  transferRef?: string;
  message?: string;
}> {
  if (IS_STATIC_SPA) {
    throw new Error("Серверна відправка виплат недоступна у статичному режимі GitHub Pages.");
  }
  const res = await fetch("/api/payouts/provider-dispatch", {
    method: "POST",
    headers: await buildAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await readJsonSafely<{
    dispatched?: boolean;
    automatedPayoutsAvailable?: boolean;
    payoutApiStatus?: string;
    mode?: "manual_bank" | "provider_api";
    status?: string;
    transferRef?: string;
    message?: string;
    error?: string;
  }>(res);
  if (!res.ok || !data) {
    throw new Error(data?.error || data?.message || "Помилка перевірки виплати");
  }
  return {
    dispatched: Boolean(data.dispatched),
    ...(data.automatedPayoutsAvailable !== undefined
      ? { automatedPayoutsAvailable: data.automatedPayoutsAvailable }
      : {}),
    ...(data.payoutApiStatus !== undefined ? { payoutApiStatus: data.payoutApiStatus } : {}),
    mode: data.mode ?? "manual_bank",
    status: data.status ?? "manual_confirmation_required",
    ...(data.transferRef !== undefined ? { transferRef: data.transferRef } : {}),
    ...(data.message !== undefined ? { message: data.message } : {}),
  };
}

export async function dispatchEmailNotification(payload: {
  to?: string;
  subject: string;
  text: string;
  event: string;
}): Promise<EmailDispatchResponse> {
  if (IS_STATIC_SPA) {
    return {
      delivered: false,
      emailStatus: "queued_unconfigured",
      provider: "none",
      note: "Серверний поштовий шлюз недоступний у статичному режимі.",
    };
  }
  try {
    const res = await fetch("/api/notifications/send", {
      method: "POST",
      headers: await buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await readJsonSafely<EmailDispatchResponse>(res);
    if (!res.ok || !data) {
      return {
        delivered: false,
        emailStatus: "failed",
        provider: "none",
        note: "Не вдалося звернутися до сервісу пошти.",
      };
    }
    return data;
  } catch {
    return {
      delivered: false,
      emailStatus: "queued_unconfigured",
      provider: "none",
      note: "Серверний поштовий шлюз недоступний у поточному середовищі.",
    };
  }
}

export async function setUserTesterRemote(
  userId: string,
  isTester: boolean,
): Promise<{ ok: boolean; userId: string; isTester: boolean }> {
  if (IS_STATIC_SPA) {
    throw new Error("Серверний API адміністратора недоступний у статичному режимі GitHub Pages.");
  }
  const res = await fetch("/api/admin/testers", {
    method: "POST",
    headers: await buildAuthHeaders(),
    body: JSON.stringify({ userId, isTester }),
  });
  const data = await readJsonSafely<{
    ok?: boolean;
    userId?: string;
    isTester?: boolean;
    error?: string;
  }>(res);
  if (!res.ok || !data) {
    throw new Error(data?.error || "Не вдалося оновити права тестувальника");
  }
  return { ok: true, userId: data.userId ?? userId, isTester: Boolean(data.isTester) };
}

export async function updatePlatformModesRemote(patch: {
  showDemoListings?: boolean;
  testModeEnabled?: boolean;
  livePaymentsEnabled?: boolean;
}): Promise<{
  ok: boolean;
  showDemoListings: boolean;
  testModeEnabled: boolean;
  livePaymentsEnabled: boolean;
}> {
  if (IS_STATIC_SPA) {
    throw new Error("Серверний API адміністратора недоступний у статичному режимі GitHub Pages.");
  }
  const res = await fetch("/api/admin/platform-modes", {
    method: "POST",
    headers: await buildAuthHeaders(),
    body: JSON.stringify(patch),
  });
  const data = await readJsonSafely<{
    ok?: boolean;
    showDemoListings?: boolean;
    testModeEnabled?: boolean;
    livePaymentsEnabled?: boolean;
    error?: string;
  }>(res);
  if (!res.ok || !data) {
    throw new Error(data?.error || "Не вдалося оновити режими платформи");
  }
  return {
    ok: true,
    showDemoListings: data.showDemoListings !== false,
    testModeEnabled: data.testModeEnabled !== false,
    livePaymentsEnabled: data.livePaymentsEnabled === true,
  };
}

export interface TestCleanupResult {
  ok: boolean;
  deleted: {
    payment_transactions: number;
    payments: number;
    bookings: number;
    notifications: number;
    listings: number;
    sandboxOrders: number;
  };
}

export async function cleanupTestDataRemote(): Promise<TestCleanupResult> {
  if (IS_STATIC_SPA) {
    throw new Error("Серверний API очищення недоступний у статичному режимі GitHub Pages.");
  }
  const res = await fetch("/api/admin/test-data/cleanup", {
    method: "POST",
    headers: await buildAuthHeaders(),
  });
  const data = await readJsonSafely<Partial<TestCleanupResult> & { error?: string }>(res);
  if (!res.ok || !data?.deleted) {
    throw new Error(data?.error || "Не вдалося очистити тестові дані");
  }
  return {
    ok: true,
    deleted: {
      payment_transactions: Number(data.deleted.payment_transactions ?? 0),
      payments: Number(data.deleted.payments ?? 0),
      bookings: Number(data.deleted.bookings ?? 0),
      notifications: Number(data.deleted.notifications ?? 0),
      listings: Number(data.deleted.listings ?? 0),
      sandboxOrders: Number(data.deleted.sandboxOrders ?? 0),
    },
  };
}

export interface ServerAdminAccessResult {
  authorized: boolean;
  verifiedByServer: boolean;
  role?: string;
  error?: string;
}

/**
 * Verifies admin privileges against the server-side GET /api/admin/access endpoint.
 * Prevents client-side role spoofing by validating the Supabase JWT and profiles.role on the server.
 */
export async function verifyServerAdminAccess(): Promise<ServerAdminAccessResult> {
  if (IS_STATIC_SPA) {
    return { authorized: false, verifiedByServer: false };
  }
  try {
    const res = await fetch("/api/admin/access", {
      method: "GET",
      headers: await buildAuthHeaders(),
      cache: "no-store",
    });
    const ct = res.headers.get("content-type") ?? "";
    if (res.status === 404 || !ct.includes("application/json")) {
      return { authorized: false, verifiedByServer: false };
    }
    const data = (await res.json()) as {
      authorized?: boolean;
      role?: string;
      error?: string;
    };
    if (res.ok && data.authorized === true) {
      return { authorized: true, verifiedByServer: true, role: data.role ?? "admin" };
    }
    return {
      authorized: false,
      verifiedByServer: true,
      ...(data.role ? { role: data.role } : {}),
      ...(data.error ? { error: data.error } : {}),
    };
  } catch {
    return { authorized: false, verifiedByServer: false, error: "Помилка перевірки доступу" };
  }
}

export interface ServerCommissionCalcResponse {
  verifiedByServer: boolean;
  total: number;
  commissionPct: number;
  commissionAmount: number;
  hostNetEstimate: number;
  priorityApplied: "listing" | "host" | "category" | "global" | "default";
}

export async function calculateCommissionRemote(payload: {
  total: number;
  listingCommissionPct?: number | null;
  hostCommissionPct?: number | null;
  categoryCommissionPct?: number | null;
  globalCommissionPct?: number | null;
}): Promise<ServerCommissionCalcResponse | null> {
  if (IS_STATIC_SPA) return null;
  try {
    const res = await fetch("/api/commissions/calculate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const ct = res.headers.get("content-type") ?? "";
    if (!res.ok || !ct.includes("application/json")) return null;
    return (await res.json()) as ServerCommissionCalcResponse;
  } catch {
    return null;
  }
}

export async function triggerAutomationRunRemote(referenceDate?: string): Promise<{
  ok: boolean;
  mode?: string;
  result?: Record<string, unknown>;
  note?: string;
  error?: string;
}> {
  if (IS_STATIC_SPA) {
    throw new Error("Серверна автоматизація недоступна у статичному режимі GitHub Pages.");
  }
  const res = await fetch("/api/automation/run", {
    method: "POST",
    headers: await buildAuthHeaders(),
    body: JSON.stringify(referenceDate ? { referenceDate } : {}),
  });
  const data = await readJsonSafely<{
    ok?: boolean;
    mode?: string;
    result?: Record<string, unknown>;
    note?: string;
    error?: string;
  }>(res);
  if (!res.ok || !data) {
    throw new Error(data?.error || "Не вдалося виконати автоматичну перевірку строків на сервері");
  }
  return {
    ok: Boolean(data.ok),
    ...(data.mode ? { mode: data.mode } : {}),
    ...(data.result ? { result: data.result } : {}),
    ...(data.note ? { note: data.note } : {}),
  };
}
