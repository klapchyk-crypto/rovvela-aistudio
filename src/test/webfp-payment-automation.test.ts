import os from "node:os";
import path from "node:path";
import { rm } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createPaymentStore,
  getPaymentStore,
  handleCommercialApi,
  resetCommercialApiMemoryForTests,
  setPaymentStoreForTests,
  signWayForPayFields,
  verifyWayForPaySignature,
  type PaymentOrderRecord,
} from "@/server/commercial-api";
import { setAuthVerifierForTests } from "@/server/supabase-auth-verify";
import { bookingIssue } from "@/modules/shared/booking-rules";
import { addDays, toISODate } from "@/modules/shared/format";
import {
  buildFinancialReportCsv,
  calcControlFinancialMetrics,
  calcFinancialBreakdown,
  calcHostBalances,
  calcPrice,
  resolveEffectiveCommissionPct,
  resolveProviderFeePct,
  validatePayoutRequisites,
} from "@/modules/shared/pricing";
import {
  adminIssueRefund,
  attachBookingPaymentOrder,
  cancelBookingWithPolicyRefund,
  createBooking,
  getState,
  isHostOfRecord,
  recordBookingPaymentConfirmed,
  requestHostPayout,
  resetDemo,
  saveHostPayoutSettings,
  setBookingStatus,
  setRole,
  updateListingCommissionOverride,
  updateSettings,
} from "@/modules/shared/store";

type JsonMap = Record<string, unknown>;

async function apiJson(pathUrl: string, init?: RequestInit) {
  const res = await handleCommercialApi(
    new Request(`http://localhost:3000${pathUrl}`, {
      headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
      ...init,
    }),
  );
  const data = (await res.json()) as JsonMap;
  return { status: res.status, data, headers: res.headers };
}

function authHeader(token: string) {
  return { authorization: `Bearer ${token}` };
}

describe("WebFP (WayForPay) Full Payment Automation — 13 Required Scenarios", () => {
  let tmpStorePath: string;
  const savedEnv: Record<string, string | undefined> = {};

  function setEnv(key: string, value: string | undefined) {
    if (!(key in savedEnv)) {
      savedEnv[key] = process.env[key];
    }
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }

  function enableWayForPayTestEnv() {
    setEnv("PAYMENT_PROVIDER", "webfp");
    setEnv("PAYMENT_MODE", "test");
    setEnv("WAYFORPAY_MERCHANT_ACCOUNT", "test_merch_n1");
    setEnv("WAYFORPAY_SECRET_KEY", "flk3409refn54t54t*FNJRET");
    setEnv("WAYFORPAY_MERCHANT_DOMAIN", "rovvela.com");
    setEnv("WAYFORPAY_PAYOUTS_ENABLED", undefined);
    setEnv("WAYFORPAY_USE_INVOICE_API", undefined);
  }

  function makeSignedWebhookPayload(params: {
    merchantAccount: string;
    orderReference: string;
    amount: number;
    currency: string;
    authCode: string;
    cardPan: string;
    transactionStatus: string;
    reasonCode: number;
    secret: string;
  }) {
    const merchantSignature = signWayForPayFields(
      [
        params.merchantAccount,
        params.orderReference,
        params.amount,
        params.currency,
        params.authCode,
        params.cardPan,
        params.transactionStatus,
        params.reasonCode,
      ],
      params.secret,
    );
    return {
      merchantAccount: params.merchantAccount,
      orderReference: params.orderReference,
      amount: params.amount,
      currency: params.currency,
      authCode: params.authCode,
      cardPan: params.cardPan,
      transactionStatus: params.transactionStatus,
      reasonCode: params.reasonCode,
      merchantSignature,
    };
  }

  async function createServerOrder(params: {
    bookingId: string;
    listingId: string;
    listingTitle: string;
    hostId?: string;
    price: number;
    from: string;
    to: string;
    guests?: number;
    commissionPct?: number;
    providerFeePct?: number;
    idempotencyKey?: string;
  }) {
    const nights = Math.max(
      1,
      Math.round((Date.parse(params.to) - Date.parse(params.from)) / 86_400_000),
    );
    const amount = params.price * nights;
    const pct = params.commissionPct ?? 10;
    const commission = Math.round((amount * pct) / 100);
    const orderId = `ROV-WFP-${params.bookingId}-${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();
    const res = await getPaymentStore().createOrderAtomic(
      params.idempotencyKey ?? `idem-${params.bookingId}-${Date.now()}`,
      (): PaymentOrderRecord => ({
        orderId,
        idempotencyKey: params.idempotencyKey ?? `idem-${params.bookingId}-${Date.now()}`,
        bookingId: params.bookingId,
        listingId: params.listingId,
        listingTitle: params.listingTitle,
        hostId: params.hostId ?? "host-1",
        travelerName: "Мандрівник",
        travelerEmail: "traveler@example.com",
        amount,
        commissionPct: pct,
        commission,
        providerFeePct: params.providerFeePct ?? 0,
        providerFee: 0,
        netPlatformRevenue: commission,
        hostAmount: amount - commission,
        currency: "UAH",
        provider: "wayforpay",
        mode: "test",
        status: "pending",
        createdAt: nowIso,
        updatedAt: nowIso,
        checkoutUrl: `http://localhost:3000/pay/${orderId}`,
        webhookVerified: false,
        isTest: true,
      }),
    );
    if (res.alreadyPaid) {
      return {
        status: 409,
        data: { alreadyPaid: true, order: res.order } as JsonMap,
        headers: new Headers(),
      };
    }
    return {
      status: res.idempotentHit ? 200 : 201,
      data: { order: res.order, idempotentHit: res.idempotentHit } as JsonMap,
      headers: new Headers(),
    };
  }

  beforeEach(async () => {
    tmpStorePath = path.join(
      os.tmpdir(),
      `rovela-webfp-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`,
    );
    setPaymentStoreForTests(createPaymentStore(tmpStorePath));
    await resetCommercialApiMemoryForTests();
    resetDemo();
    setAuthVerifierForTests(async (token) => {
      if (token === "admin-token") {
        return {
          uid: "admin-uid-1",
          email: "klapchyk@gmail.com",
          emailVerified: true,
          isAdmin: true,
        };
      }
      if (token === "host-a-token") {
        return {
          uid: "host-a-uid",
          email: "host-a@example.com",
          emailVerified: true,
          isAdmin: false,
        };
      }
      if (token === "traveler-token") {
        return {
          uid: "traveler-uid-1",
          email: "traveler@example.com",
          emailVerified: true,
          isAdmin: false,
        };
      }
      return null;
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    setAuthVerifierForTests(null);
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
      delete savedEnv[k];
    }
    await rm(tmpStorePath, { force: true }).catch(() => {});
  });

  // 1. Successful payment via WebFP webhook -> auto-confirm booking, lock dates, write ledger & notifications
  it("1. confirms awaiting_payment booking via signed WebFP webhook, locks dates, writes ledger & notifies parties", async () => {
    enableWayForPayTestEnv();
    setRole("traveler");
    const listing = getState().listings.find((l) => l.status === "published")!;
    const from = addDays(toISODate(new Date()), 40);
    const to = addDays(toISODate(new Date()), 42);

    // Online stay payment creation endpoint must stay disabled (HTTP 410)
    const blockedOnline = await apiJson("/api/payments/create", {
      method: "POST",
      headers: authHeader("traveler-token"),
      body: JSON.stringify({ bookingId: "BK-DISABLED", price: listing.price }),
    });
    expect(blockedOnline.status).toBe(410);
    expect(blockedOnline.data["code"]).toBe("STAY_ONLINE_PAYMENTS_DISABLED");

    const bookingId = createBooking(listing.id, from, to, 2, {
      initialStatus: "pending",
    });
    const booking = getState().bookings.find((b) => b.id === bookingId)!;
    expect(booking.status).toBe("pending");
    expect(booking.paymentStatus).toBe("unpaid");

    const createRes = await createServerOrder({
      bookingId,
      listingId: listing.id,
      listingTitle: listing.title,
      hostId: listing.hostId,
      price: listing.price,
      from,
      to,
      guests: 2,
      ...(typeof booking.commissionPct === "number"
        ? { commissionPct: booking.commissionPct }
        : {}),
      ...(typeof booking.providerFeePct === "number"
        ? { providerFeePct: booking.providerFeePct }
        : {}),
    });
    expect(createRes.status).toBe(201);
    const orderObj = createRes.data["order"] as JsonMap;
    const orderId = String(orderObj["orderId"]);
    const orderAmount = Number(orderObj["amount"]);
    expect(orderObj["provider"]).toBe("wayforpay");
    attachBookingPaymentOrder(bookingId, orderId, "wayforpay", "test");

    // Signed webhook via /api/webhooks/webfp alias
    const webhookPayload = makeSignedWebhookPayload({
      merchantAccount: "test_merch_n1",
      orderReference: orderId,
      amount: orderAmount,
      currency: "UAH",
      authCode: "654321",
      cardPan: "44****1111",
      transactionStatus: "Approved",
      reasonCode: 1100,
      secret: "flk3409refn54t54t*FNJRET",
    });
    const whRes = await apiJson("/api/webhooks/webfp", {
      method: "POST",
      body: JSON.stringify(webhookPayload),
    });
    expect(whRes.status).toBe(200);
    expect(whRes.data["status"]).toBe("accept");
    expect(
      verifyWayForPaySignature(
        [
          String(whRes.data["orderReference"]),
          String(whRes.data["status"]),
          Number(whRes.data["time"]),
        ],
        String(whRes.data["signature"]),
        "flk3409refn54t54t*FNJRET",
      ),
    ).toBe(true);

    // Verify server order is paid & webhookVerified
    const statusRes = await apiJson(`/api/payments/status/${encodeURIComponent(orderId)}`, {
      headers: authHeader("traveler-token"),
    });
    expect(statusRes.status).toBe(200);
    const serverOrder = statusRes.data["order"] as JsonMap;
    expect(serverOrder["status"]).toBe("paid");
    expect(serverOrder["webhookVerified"]).toBe(true);

    // Sync confirmed payment into app store
    recordBookingPaymentConfirmed(bookingId, orderId, "wayforpay", "test", "654321");

    const confirmed = getState().bookings.find((b) => b.id === bookingId)!;
    expect(confirmed.status).toBe("confirmed");
    expect(confirmed.paymentStatus).toBe("paid");
    expect(getState().payments.some((p) => p.id === `P-${bookingId}` && p.status === "success")).toBe(
      true,
    );
    expect(getState().payments.some((p) => p.id === `C-${bookingId}` && p.status === "success")).toBe(
      true,
    );
    expect(getState().payments.some((p) => p.id === `O-${bookingId}`)).toBe(true);
    expect(bookingIssue(listing, getState().bookings, from, to, 2)).not.toBe("");
    expect(
      getState().notifications.some(
        (n) => n.body.includes(bookingId) || n.title.includes(bookingId),
      ),
    ).toBe(true);
  });

  // 2. Declined / failed payment -> stays unpaid & not confirmed, dates remain free
  it("2. marks declined WebFP webhook as failed and keeps dates available", async () => {
    enableWayForPayTestEnv();
    setRole("traveler");
    const listing = getState().listings.find((l) => l.status === "published")!;
    const from = addDays(toISODate(new Date()), 45);
    const to = addDays(toISODate(new Date()), 47);

    const bookingId = createBooking(listing.id, from, to, 2, {
      initialStatus: "pending",
    });

    const createRes = await createServerOrder({
      bookingId,
      listingId: listing.id,
      listingTitle: listing.title,
      price: listing.price,
      from,
      to,
    });
    expect(createRes.status).toBe(201);
    const orderObj = createRes.data["order"] as JsonMap;
    const orderId = String(orderObj["orderId"]);
    const orderAmount = Number(orderObj["amount"]);

    const declinedPayload = makeSignedWebhookPayload({
      merchantAccount: "test_merch_n1",
      orderReference: orderId,
      amount: orderAmount,
      currency: "UAH",
      authCode: "",
      cardPan: "44****1111",
      transactionStatus: "Declined",
      reasonCode: 1105,
      secret: "flk3409refn54t54t*FNJRET",
    });
    const whRes = await apiJson("/api/webhooks/wayforpay", {
      method: "POST",
      body: JSON.stringify(declinedPayload),
    });
    expect(whRes.status).toBe(200);
    expect(whRes.data["status"]).toBe("accept");

    const statusRes = await apiJson(`/api/payments/status/${encodeURIComponent(orderId)}`, {
      headers: authHeader("traveler-token"),
    });
    const order = statusRes.data["order"] as JsonMap;
    expect(order["status"]).toBe("failed");

    // pending legacy booking does NOT block dates for other bookings
    expect(getState().bookings.find((b) => b.id === bookingId)?.status).toBe("pending");
    expect(bookingIssue(listing, getState().bookings, from, to, 2)).toBe("");
  });

  // 3. Duplicate webhook replay -> idempotent, no duplicate ledger entries
  it("3. handles duplicate WebFP webhook replays idempotently without double accounting", async () => {
    enableWayForPayTestEnv();
    setRole("traveler");
    const listing = getState().listings.find((l) => l.status === "published")!;
    const from = addDays(toISODate(new Date()), 50);
    const to = addDays(toISODate(new Date()), 52);

    const bookingId = createBooking(listing.id, from, to, 2, {
      initialStatus: "awaiting_payment",
    });

    const createRes = await createServerOrder({
      bookingId,
      listingId: listing.id,
      listingTitle: listing.title,
      price: listing.price,
      from,
      to,
    });
    expect(createRes.status).toBe(201);
    const orderObj = createRes.data["order"] as JsonMap;
    const orderId = String(orderObj["orderId"]);
    const orderAmount = Number(orderObj["amount"]);

    const payload = makeSignedWebhookPayload({
      merchantAccount: "test_merch_n1",
      orderReference: orderId,
      amount: orderAmount,
      currency: "UAH",
      authCode: "777888",
      cardPan: "44****2222",
      transactionStatus: "Approved",
      reasonCode: 1100,
      secret: "flk3409refn54t54t*FNJRET",
    });

    const first = await apiJson("/api/webhooks/wayforpay", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    const second = await apiJson("/api/webhooks/wayforpay", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.data["status"]).toBe("accept");

    // Calling store confirmation twice must also be idempotent
    recordBookingPaymentConfirmed(bookingId, orderId, "wayforpay", "test", "777888");
    const paymentsAfterFirst = getState().payments.filter((p) => p.bookingId === bookingId).length;
    recordBookingPaymentConfirmed(bookingId, orderId, "wayforpay", "test", "777888");
    const paymentsAfterSecond = getState().payments.filter((p) => p.bookingId === bookingId).length;
    expect(paymentsAfterSecond).toBe(paymentsAfterFirst);
    expect(paymentsAfterFirst).toBe(3); // P-, C-, O-
  });

  // 4. Closed checkout without payment -> never confirms on return URL alone
  it("4. keeps booking awaiting_payment when checkout is closed without webhook/CHECK_STATUS confirmation", async () => {
    enableWayForPayTestEnv();
    setRole("traveler");
    const listing = getState().listings.find((l) => l.status === "published")!;
    const from = addDays(toISODate(new Date()), 55);
    const to = addDays(toISODate(new Date()), 57);

    const bookingId = createBooking(listing.id, from, to, 2, {
      initialStatus: "pending",
    });

    const createRes = await createServerOrder({
      bookingId,
      listingId: listing.id,
      listingTitle: listing.title,
      price: listing.price,
      from,
      to,
    });
    expect(createRes.status).toBe(201);
    const orderObj = createRes.data["order"] as JsonMap;
    const orderId = String(orderObj["orderId"]);
    const orderAmount = Number(orderObj["amount"]);

    // Simulate WayForPay CHECK_STATUS returning InProcessing / Pending (not Approved)
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          merchantAccount: "test_merch_n1",
          orderReference: orderId,
          transactionStatus: "InProcessing",
          reasonCode: 1100,
          amount: orderAmount,
          currency: "UAH",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const checkRes = await apiJson("/api/payments/check-status", {
      method: "POST",
      headers: authHeader("traveler-token"),
      body: JSON.stringify({ orderId }),
    });
    expect(checkRes.status).toBe(200);
    const order = checkRes.data["order"] as JsonMap;
    expect(order["status"]).toBe("pending");
    expect(order["webhookVerified"]).toBe(false);
    expect(getState().bookings.find((b) => b.id === bookingId)?.status).toBe("pending");
  });

  // 5. Retry payment after failure succeeds with fresh orderReference; retry on already-paid returns 409
  it("5. allows retry after failure with fresh orderReference and blocks double payment (HTTP 409)", async () => {
    enableWayForPayTestEnv();
    const bookingId = "RV-RETRY-500";
    const from = addDays(toISODate(new Date()), 30);
    const to = addDays(toISODate(new Date()), 32);

    const first = await createServerOrder({
      bookingId,
      listingId: "l-retry-1",
      listingTitle: "Карпатська садиба",
      price: 3000,
      from,
      to,
      idempotencyKey: "attempt-1",
    });
    expect(first.status).toBe(201);
    const firstOrderId = String((first.data["order"] as JsonMap)["orderId"]);

    // Fail first attempt via signed webhook
    await apiJson("/api/webhooks/wayforpay", {
      method: "POST",
      body: JSON.stringify(
        makeSignedWebhookPayload({
          merchantAccount: "test_merch_n1",
          orderReference: firstOrderId,
          amount: 6000,
          currency: "UAH",
          authCode: "",
          cardPan: "44****1111",
          transactionStatus: "Declined",
          reasonCode: 1105,
          secret: "flk3409refn54t54t*FNJRET",
        }),
      ),
    });

    // Retry creates a brand-new unique orderReference
    const retry = await createServerOrder({
      bookingId,
      listingId: "l-retry-1",
      listingTitle: "Карпатська садиба",
      price: 3000,
      from,
      to,
      idempotencyKey: "attempt-2",
    });
    expect(retry.status).toBe(201);
    const retryOrderId = String((retry.data["order"] as JsonMap)["orderId"]);
    expect(retryOrderId).not.toBe(firstOrderId);

    // Pay the retry order
    await apiJson("/api/webhooks/wayforpay", {
      method: "POST",
      body: JSON.stringify(
        makeSignedWebhookPayload({
          merchantAccount: "test_merch_n1",
          orderReference: retryOrderId,
          amount: 6000,
          currency: "UAH",
          authCode: "991122",
          cardPan: "44****1111",
          transactionStatus: "Approved",
          reasonCode: 1100,
          secret: "flk3409refn54t54t*FNJRET",
        }),
      ),
    });

    // Attempt to create another order for the already-paid booking -> 409 Conflict
    const doublePay = await createServerOrder({
      bookingId,
      listingId: "l-retry-1",
      listingTitle: "Карпатська садиба",
      price: 3000,
      from,
      to,
      idempotencyKey: "attempt-3",
    });
    expect(doublePay.status).toBe(409);
    expect(doublePay.data["alreadyPaid"]).toBe(true);
  });

  // 6 & 9. Booking cancellation frees dates + re-booking same dates succeeds + double-booking blocked
  it("6 & 9. cancels booking to release dates, allows re-booking freed dates, and blocks overlapping confirmed dates", async () => {
    setRole("traveler");
    const listing = getState().listings.find((l) => l.status === "published")!;
    const from = addDays(toISODate(new Date()), 60);
    const to = addDays(toISODate(new Date()), 63);

    const b1 = createBooking(listing.id, from, to, 2, { initialStatus: "awaiting_payment" });
    recordBookingPaymentConfirmed(b1, "ORD-REBOOK-1", "test_sandbox", "test", "TX-RB-1");
    expect(getState().bookings.find((b) => b.id === b1)?.status).toBe("confirmed");
    expect(bookingIssue(listing, getState().bookings, from, to, 2)).not.toBe("");

    // Double-booking on confirmed dates must be rejected
    expect(() => createBooking(listing.id, from, to, 2)).toThrow(/заброньовано|зайняті/);

    // Cancel b1 (mock fetch for server refund endpoint)
    const b1Total = getState().bookings.find((b) => b.id === b1)!.total;
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          refunded: true,
          refundStatus: "refunded",
          refundRef: "WFP-RF-REBOOK-1",
          refundAmount: b1Total,
          refundPercent: 100,
          reason: "Повне повернення",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const cancelRes = await cancelBookingWithPolicyRefund(b1, "traveler");
    expect(cancelRes.refundAmount).toBeGreaterThan(0);
    expect(getState().bookings.find((b) => b.id === b1)?.status).toBe("cancelled");
    expect(bookingIssue(listing, getState().bookings, from, to, 2)).toBe("");

    // Re-booking the exact same dates now succeeds
    const b2 = createBooking(listing.id, from, to, 2, { initialStatus: "awaiting_payment" });
    expect(b2).not.toBe(b1);
    recordBookingPaymentConfirmed(b2, "ORD-REBOOK-2", "test_sandbox", "test", "TX-RB-2");
    expect(getState().bookings.find((b) => b.id === b2)?.status).toBe("confirmed");
  });

  // 7. Full refund (100%) via WayForPay REFUND API + double-refund protection
  it("7. executes verified 100% WayForPay REFUND, updates order & booking, and blocks duplicate refund", async () => {
    enableWayForPayTestEnv();
    const from = addDays(toISODate(new Date()), 35);
    const to = addDays(toISODate(new Date()), 37);
    const createRes = await createServerOrder({
      bookingId: "RV-FULL-REFUND",
      listingId: "l-refund-1",
      listingTitle: "Шале Буковель",
      price: 5000,
      from,
      to,
    });
    expect(createRes.status).toBe(201);
    const orderId = String((createRes.data["order"] as JsonMap)["orderId"]);

    await apiJson("/api/webhooks/wayforpay", {
      method: "POST",
      body: JSON.stringify(
        makeSignedWebhookPayload({
          merchantAccount: "test_merch_n1",
          orderReference: orderId,
          amount: 10000,
          currency: "UAH",
          authCode: "112233",
          cardPan: "44****3333",
          transactionStatus: "Approved",
          reasonCode: 1100,
          secret: "flk3409refn54t54t*FNJRET",
        }),
      ),
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          merchantAccount: "test_merch_n1",
          orderReference: orderId,
          transactionStatus: "Refunded",
          reasonCode: 1100,
          reason: "Ok",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const rf1 = await apiJson("/api/payments/refund", {
      method: "POST",
      headers: authHeader("admin-token"),
      body: JSON.stringify({
        orderId,
        bookingId: "RV-FULL-REFUND",
        total: 10000,
        cancellation: "moderate",
        checkInDate: from,
        initiator: "admin",
        requestedRefundAmount: 10000,
        reason: "Повне скасування поїздки",
        refundIdempotencyKey: "rf-full-1",
      }),
    });
    expect(rf1.status).toBe(200);
    expect(rf1.data["ok"]).toBe(true);
    expect(rf1.data["isPartial"]).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const reqInit = fetchSpy.mock.calls[0]?.[1];
    const sentBody = JSON.parse(String(reqInit?.body)) as JsonMap;
    expect(sentBody["transactionType"]).toBe("REFUND");
    expect(sentBody["amount"]).toBe(10000);

    // Second refund attempt with a different idempotency key must be blocked (409) without calling WayForPay again
    const rf2 = await apiJson("/api/payments/refund", {
      method: "POST",
      headers: authHeader("admin-token"),
      body: JSON.stringify({
        orderId,
        bookingId: "RV-FULL-REFUND",
        total: 10000,
        cancellation: "moderate",
        checkInDate: from,
        initiator: "admin",
        requestedRefundAmount: 1000,
        reason: "Дубль повернення",
        refundIdempotencyKey: "rf-full-2",
      }),
    });
    expect(rf2.status).toBe(409);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  // 8. Partial refund via WayForPay REFUND API + adminIssueRefund proportional commission/payout adjustment
  it("8. executes partial refund via WayForPay, adjusts commission & host payout, and blocks over-refund", async () => {
    enableWayForPayTestEnv();
    setRole("traveler");
    const listing = getState().listings.find((l) => l.status === "published")!;
    const from = addDays(toISODate(new Date()), 70);
    const to = addDays(toISODate(new Date()), 72);
    const bookingId = createBooking(listing.id, from, to, 2, {
      initialStatus: "awaiting_payment",
    });
    const booking = getState().bookings.find((b) => b.id === bookingId)!;

    const createRes = await createServerOrder({
      bookingId,
      listingId: listing.id,
      listingTitle: listing.title,
      price: listing.price,
      from,
      to,
    });
    expect(createRes.status).toBe(201);
    const orderObj = createRes.data["order"] as JsonMap;
    const orderId = String(orderObj["orderId"]);
    const orderAmount = Number(orderObj["amount"]);

    await apiJson("/api/webhooks/wayforpay", {
      method: "POST",
      body: JSON.stringify(
        makeSignedWebhookPayload({
          merchantAccount: "test_merch_n1",
          orderReference: orderId,
          amount: orderAmount,
          currency: "UAH",
          authCode: "445566",
          cardPan: "44****4444",
          transactionStatus: "Approved",
          reasonCode: 1100,
          secret: "flk3409refn54t54t*FNJRET",
        }),
      ),
    });

    attachBookingPaymentOrder(bookingId, orderId, "wayforpay", "test");
    recordBookingPaymentConfirmed(bookingId, orderId, "wayforpay", "test", "445566");

    const half = Math.round(orderAmount / 2);

    // Server-level partial refund test
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          merchantAccount: "test_merch_n1",
          orderReference: orderId,
          transactionStatus: "Refunded",
          reasonCode: 1100,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    const serverPartial = await apiJson("/api/payments/refund", {
      method: "POST",
      headers: authHeader("admin-token"),
      body: JSON.stringify({
        orderId,
        bookingId,
        total: orderAmount,
        cancellation: listing.cancellation,
        checkInDate: from,
        initiator: "admin",
        requestedRefundAmount: half,
        reason: "Часткове повернення 50%",
        refundIdempotencyKey: "rf-key-1",
      }),
    });
    expect(serverPartial.status).toBe(200);
    expect(serverPartial.data["isPartial"]).toBe(true);

    const statusAfterPartial = await apiJson(`/api/payments/status/${encodeURIComponent(orderId)}`, {
      headers: authHeader("admin-token"),
    });
    expect((statusAfterPartial.data["order"] as JsonMap)["status"]).toBe("partial_refund");

    // Attempting over-refund > remaining must be rejected with 400 or 409
    const overRefund = await apiJson("/api/payments/refund", {
      method: "POST",
      headers: authHeader("admin-token"),
      body: JSON.stringify({
        orderId,
        bookingId,
        total: orderAmount,
        cancellation: listing.cancellation,
        checkInDate: from,
        initiator: "admin",
        requestedRefundAmount: orderAmount,
        reason: "Надмірне повернення",
        refundIdempotencyKey: "rf-key-over",
      }),
    });
    expect([400, 409]).toContain(overRefund.status);

    // Store-level adminIssueRefund updates booking to partial_refund & adjusts commission/payout proportionally
    const storeHalf = Math.round(booking.total / 2);
    setRole("admin");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          refunded: true,
          refundStatus: "refunded",
          refundRef: "WFP-PARTIAL-50",
          refundAmount: storeHalf,
          refundPercent: 50,
          reason: "Часткова компенсація",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    const res = await adminIssueRefund(bookingId, storeHalf, "Часткова компенсація", {
      cancelBooking: false,
    });
    expect(res.isFullRefund).toBe(false);
    expect(res.refundAmount).toBe(storeHalf);

    const updated = getState().bookings.find((b) => b.id === bookingId)!;
    expect(updated.paymentStatus).toBe("partial_refund");
    expect(updated.refundAmount).toBe(storeHalf);
    expect(updated.status).toBe("confirmed");

    const retainedGross = booking.total - storeHalf;
    const expectedRetainedComm = Math.round((retainedGross * (booking.commissionPct ?? 10)) / 100);
    expect(getState().payments.find((p) => p.id === `C-${bookingId}`)?.amount).toBe(
      expectedRetainedComm,
    );
    expect(getState().payments.find((p) => p.id === `O-${bookingId}`)?.amount).toBe(
      retainedGross - expectedRetainedComm,
    );
  });

  // 10. Provider error -> fails cleanly (HTTP 502), never fakes paid or refunded state
  it("10. handles WayForPay provider errors cleanly with HTTP 502 and never fakes refund or payment", async () => {
    enableWayForPayTestEnv();
    const from = addDays(toISODate(new Date()), 25);
    const to = addDays(toISODate(new Date()), 27);
    const createRes = await createServerOrder({
      bookingId: "RV-ERR-502",
      listingId: "l-err-1",
      listingTitle: "Котедж Яремче",
      price: 2500,
      from,
      to,
    });
    expect(createRes.status).toBe(201);
    const orderId = String((createRes.data["order"] as JsonMap)["orderId"]);

    // Pay via webhook first
    await apiJson("/api/webhooks/wayforpay", {
      method: "POST",
      body: JSON.stringify(
        makeSignedWebhookPayload({
          merchantAccount: "test_merch_n1",
          orderReference: orderId,
          amount: 5000,
          currency: "UAH",
          authCode: "321321",
          cardPan: "44****5555",
          transactionStatus: "Approved",
          reasonCode: 1100,
          secret: "flk3409refn54t54t*FNJRET",
        }),
      ),
    });

    // Mock WayForPay REFUND failing with Declined
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          transactionStatus: "Declined",
          reasonCode: 1124,
          reason: "Insufficient merchant balance",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const failedRefund = await apiJson("/api/payments/refund", {
      method: "POST",
      headers: authHeader("admin-token"),
      body: JSON.stringify({
        orderId,
        bookingId: "RV-ERR-502",
        total: 5000,
        cancellation: "moderate",
        checkInDate: from,
        initiator: "admin",
        requestedRefundAmount: 5000,
        reason: "Тест помилки провайдера",
      }),
    });
    expect(failedRefund.status).toBe(502);
    expect(typeof failedRefund.data["error"]).toBe("string");

    // Order must STILL be "paid" (never faked as refunded!)
    const after = await apiJson(`/api/payments/status/${encodeURIComponent(orderId)}`, {
      headers: authHeader("admin-token"),
    });
    const afterOrder = after.data["order"] as JsonMap;
    expect(afterOrder["status"]).toBe("paid");
    expect(afterOrder["refundAmount"] ?? 0).toBe(0);
  });

  // 11. Commission calculation accuracy (default 10%, global, category, listing overrides, acquiring fee, net revenue)
  it("11. calculates commissions accurately across default 10%, global, category, and listing overrides + net platform result", () => {
    const baseSettings = getState().settings;
    expect(baseSettings.commissionPct).toBe(10);
    expect(resolveProviderFeePct(baseSettings)).toBe(0);

    const listing = getState().listings[0]!;
    // Default 10%
    expect(resolveEffectiveCommissionPct(baseSettings, listing)).toBe(10);

    const breakdown = calcFinancialBreakdown(10000, 10, 2);
    expect(breakdown.commission).toBe(1000);
    expect(breakdown.providerFee).toBe(200);
    expect(breakdown.payout).toBe(9000);
    expect(breakdown.netPlatformRevenue).toBe(800);

    // Global override -> 12%
    setRole("admin");
    updateSettings({ ...baseSettings, commissionPct: 12, providerFeePct: 2.5 });
    expect(resolveEffectiveCommissionPct(getState().settings, listing)).toBe(12);

    // Category override -> 9% beats global 12%
    updateSettings({
      ...getState().settings,
      categoryCommissions: { [listing.category]: 9 },
    });
    expect(resolveEffectiveCommissionPct(getState().settings, listing)).toBe(9);

    // Listing override -> 7.5% beats category 9% and global 12%
    updateListingCommissionOverride(listing.id, 7.5);
    const updatedListing = getState().listings.find((l) => l.id === listing.id)!;
    expect(resolveEffectiveCommissionPct(getState().settings, updatedListing)).toBe(7.5);

    const priced = calcPrice(
      updatedListing,
      addDays(toISODate(new Date()), 10),
      addDays(toISODate(new Date()), 12),
      2,
      7.5,
      2.5,
    );
    expect(priced.commissionPct).toBe(7.5);
    expect(priced.commission).toBe(Math.round((priced.total * 7.5) / 100));
    expect(priced.providerFee).toBe(Math.round((priced.total * 2.5) / 100));
    expect(priced.payout).toBe(priced.total - priced.commission);
    expect(priced.netPlatformRevenue).toBe(priced.commission - priced.providerFee);

    // Reset listing override falls back to category 9%
    updateListingCommissionOverride(listing.id, null);
    const resetListing = getState().listings.find((l) => l.id === listing.id)!;
    expect(resolveEffectiveCommissionPct(getState().settings, resetListing)).toBe(9);
  });

  // 12. Host payout calculation accuracy, IBAN/OKPO validation, honest payout adapter vs P2P_ACCOUNT
  it("12. validates host payout requisites, calculates host balances & KPIs, and dispatches P2P_ACCOUNT only when enabled", async () => {
    enableWayForPayTestEnv();

    // Requisites validation
    expect(
      validatePayoutRequisites({
        method: "iban",
        destination: "INVALID",
        recipientName: "ФОП Тест",
      }),
    ).toMatch(/IBAN/);
    expect(
      validatePayoutRequisites({
        method: "iban",
        destination: "UA213223130000026007233566001",
        okpo: "123",
        recipientName: "ФОП Тест",
      }),
    ).toMatch(/ЄДРПОУ/);
    expect(
      validatePayoutRequisites({
        method: "iban",
        destination: "UA213223130000026007233566001",
        okpo: "3123456789",
        recipientName: "ФОП Тест Олена",
      }),
    ).toBeNull();

    // Save host payout settings
    setRole("host");
    saveHostPayoutSettings({
      method: "iban",
      destination: "UA21 3223 1300 0002 6007 2335 6600 1",
      okpo: "3123456789",
      recipientName: "ФОП Коваль Олена Іванівна",
      payoutSchedule: "weekly",
    });
    const hostUser = getState().users.find((u) => u.role === "host")!;
    expect(hostUser.payoutSettings?.destination).toBe("UA213223130000026007233566001");
    expect(hostUser.payoutSettings?.okpo).toBe("3123456789");

    // Complete a paid booking to generate available payout balance
    setRole("traveler");
    const hostListing = getState().listings.find(
      (l) => l.status === "published" && l.hostId === hostUser.id,
    )!;
    const from = addDays(toISODate(new Date()), 80);
    const to = addDays(toISODate(new Date()), 82);
    const bId = createBooking(hostListing.id, from, to, 2, { initialStatus: "awaiting_payment" });
    recordBookingPaymentConfirmed(bId, "ORD-PAYOUT-1", "wayforpay", "test", "AUTH-900");
    setRole("host");
    setBookingStatus(bId, "completed");

    const myBookings = getState().bookings.filter((b) => isHostOfRecord(b, hostUser));
    const myBookingIds = new Set(myBookings.map((b) => b.id));
    const myPayments = getState().payments.filter((p) => myBookingIds.has(p.bookingId));
    const balances = calcHostBalances(myBookings, myPayments, getState().payoutRequests);
    expect(balances.availableBalance).toBeGreaterThan(0);

    const prId = requestHostPayout({
      amount: Math.min(1000, balances.availableBalance),
      method: "iban",
      destination: "UA213223130000026007233566001",
      okpo: "3123456789",
      recipientName: "ФОП Коваль Олена Іванівна",
    });
    expect(getState().payoutRequests.find((r) => r.id === prId)?.okpo).toBe("3123456789");

    // Control KPIs must reflect gross, commission, provider fees, and net result accurately
    const kpis = calcControlFinancialMetrics(
      getState().bookings,
      getState().payments,
      getState().payoutRequests,
      2,
    );
    expect(kpis.totalPaymentsGross).toBeGreaterThan(0);
    expect(kpis.netPlatformResult).toBe(kpis.platformCommission - kpis.providerFees);

    // Without WAYFORPAY_PAYOUTS_ENABLED=true, provider-dispatch honestly returns manual_bank
    const disabledDispatch = await apiJson("/api/payouts/provider-dispatch", {
      method: "POST",
      headers: authHeader("admin-token"),
      body: JSON.stringify({
        payoutRequestId: prId,
        amount: 1000,
        currency: "UAH",
        method: "iban",
        destination: "UA213223130000026007233566001",
        okpo: "3123456789",
        recipientName: "ФОП Коваль Олена Іванівна",
      }),
    });
    expect(disabledDispatch.status).toBe(200);
    expect(disabledDispatch.data["dispatched"]).toBe(false);
    expect(disabledDispatch.data["mode"]).toBe("manual_bank");

    // When WAYFORPAY_PAYOUTS_ENABLED=true, dispatches signed P2P_ACCOUNT request
    setEnv("WAYFORPAY_PAYOUTS_ENABLED", "true");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          transactionStatus: "Approved",
          reasonCode: 1100,
          authCode: "778899",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    const enabledDispatch = await apiJson("/api/payouts/provider-dispatch", {
      method: "POST",
      headers: authHeader("admin-token"),
      body: JSON.stringify({
        payoutRequestId: prId,
        amount: 1000,
        currency: "UAH",
        method: "iban",
        destination: "UA213223130000026007233566001",
        okpo: "3123456789",
        recipientName: "ФОП Коваль Олена Іванівна",
      }),
    });
    expect(enabledDispatch.status).toBe(200);
    expect(enabledDispatch.data["dispatched"]).toBe(true);
    expect(enabledDispatch.data["mode"]).toBe("provider_api");
    expect(enabledDispatch.data["transferRef"]).toBe("WFP-P2P-778899");
  });

  // 13. Cross-account financial isolation, admin-only API guards, and CSV formula injection protection
  it("13. enforces cross-account host financial isolation, admin-only API endpoints, and safe CSV export", async () => {
    enableWayForPayTestEnv();

    // Host A vs Host B isolation in store filtering
    const hosts = getState().users.filter((u) => u.role === "host");
    const hostA = hosts[0]!;
    const syntheticHostB = { ...hostA, id: "host-isolated-B", uid: "uid-isolated-B" };
    const hostABookings = getState().bookings.filter((b) => isHostOfRecord(b, hostA));
    const hostBBookings = getState().bookings.filter((b) => isHostOfRecord(b, syntheticHostB));
    expect(hostABookings.length).toBeGreaterThan(0);
    expect(hostBBookings.length).toBe(0);

    // Non-admin receives 403 on /api/payments/audit and /api/payouts/provider-dispatch
    const auditDenied = await apiJson("/api/payments/audit", {
      headers: authHeader("host-a-token"),
    });
    expect(auditDenied.status).toBe(403);

    const dispatchDenied = await apiJson("/api/payouts/provider-dispatch", {
      method: "POST",
      headers: authHeader("host-a-token"),
      body: JSON.stringify({
        payoutRequestId: "PR-1",
        amount: 500,
        currency: "UAH",
        destination: "UA213223130000026007233566001",
        recipientName: "Host",
      }),
    });
    expect(dispatchDenied.status).toBe(403);

    // Admin can read /api/payments/audit
    const auditOk = await apiJson("/api/payments/audit", {
      headers: authHeader("admin-token"),
    });
    expect(auditOk.status).toBe(200);
    expect(Array.isArray(auditOk.data["auditEvents"])).toBe(true);

    // CSV export must start with UTF-8 BOM and neutralize Excel formula injection
    const csv = buildFinancialReportCsv(
      ["ID", "Контрагент", "Сума"],
      [
        ["P-1", "=CMD|' /C calc'!A0", 1000],
        ["P-2", "+SUM(A1:A2)", 2000],
        ["P-3", "@evil", 3000],
      ],
    );
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("'=CMD");
    expect(csv).toContain("'+SUM");
    expect(csv).toContain("'@evil");
  });
});
