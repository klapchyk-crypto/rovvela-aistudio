import os from "node:os";
import path from "node:path";
import { readFile, rm, writeFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createPaymentStore,
  handleCommercialApi,
  resetCommercialApiMemoryForTests,
  setPaymentStoreForTests,
  signWayForPayFields,
  verifyWayForPaySignature,
} from "@/server/commercial-api";
import { canTransitionPaymentStatus } from "@/server/payment-store";
import { setAuthVerifierForTests } from "@/server/supabase-auth-verify";
import { extractListingStoragePath } from "@/lib/storage";
import { addDays, toISODate } from "@/modules/shared/format";
import { CURRENT_LEGAL_VERSION, DEFAULT_LEGAL_DOCS } from "@/modules/shared/legal-defaults";
import { calcHostBalances, calcRefundQuote } from "@/modules/shared/pricing";
import {
  acceptLegalDocuments,
  attachBookingPaymentOrder,
  cancelBookingWithPolicyRefund,
  createBooking,
  emptyForm,
  getState,
  markAppNotificationsRead,
  moderate,
  processPayoutRequest,
  recordBookingPaymentConfirmed,
  requestHostPayout,
  resetDemo,
  saveDraft,
  setBookingStatus,
  setRole,
  submitDraft,
  updateLegalDocument,
  updateProfile,
} from "@/modules/shared/store";

async function apiJson(pathUrl: string, init?: RequestInit) {
  const res = await handleCommercialApi(
    new Request(`http://localhost:3000${pathUrl}`, {
      headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
      ...init,
    }),
  );
  const data = (await res.json()) as Record<string, unknown>;
  return { status: res.status, data, headers: res.headers };
}

describe("Stage 2 — Commercial Server API, Persistent Storage, WayForPay & Auth Guards", () => {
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

  beforeEach(async () => {
    tmpStorePath = path.join(
      os.tmpdir(),
      `rovela-pay-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`,
    );
    setPaymentStoreForTests(createPaymentStore(tmpStorePath));
    await resetCommercialApiMemoryForTests();
    setAuthVerifierForTests(async (token) => {
      if (token === "admin-token") {
        return {
          uid: "admin-uid-1",
          email: "klapchyk@gmail.com",
          emailVerified: true,
          isAdmin: true,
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
    setPaymentStoreForTests(null);
    await rm(tmpStorePath, { force: true });
    await rm(`${tmpStorePath}.bak`, { force: true });
  });

  it("reports honest system integration status and persistent storage metadata when keys are unset", async () => {
    const health = await apiJson("/api/health");
    expect(health.status).toBe(200);
    expect(health.data["ok"]).toBe(true);
    expect(health.data["persistent"]).toBe(true);

    const status = await apiJson("/api/system/integrations");
    expect(status.status).toBe(200);
    expect(status.data["paymentMode"]).toBe("test");
    expect(status.data["activeProvider"]).toBe("test_sandbox");
    expect(status.data["hasLiqPay"]).toBe(false);
    expect(status.data["hasWayForPay"]).toBe(false);
    expect(status.data["emailConfigured"]).toBe(false);
    expect(status.data["payoutApiConfigured"]).toBe(false);
    expect(status.data["automatedPayoutsAvailable"]).toBe(false);
    expect(status.data["payoutApiStatus"]).toBe("not_connected");
    const storage = status.data["paymentStorage"] as Record<string, unknown>;
    expect(storage["persistent"]).toBe(true);
    expect(storage["survivesServerRestart"]).toBe(true);
  });

  it("calculates trusted server booking quote with seasonal pricing, extra guests, and commission", async () => {
    const res = await apiJson("/api/bookings/quote", {
      method: "POST",
      body: JSON.stringify({
        price: 2000,
        currency: "UAH",
        includedGuests: 2,
        extraGuestFee: 300,
        guests: 4,
        from: "2026-12-29",
        to: "2027-01-01",
        commissionPct: 10,
        cancellation: "moderate",
        seasonal: [{ id: "ny", from: "2026-12-30", to: "2027-01-02", price: 3000 }],
      }),
    });
    expect(res.status).toBe(200);
    expect(res.data["nights"]).toBe(3);
    expect(res.data["total"]).toBe(9800);
    expect(res.data["commission"]).toBe(980);
    expect(res.data["payout"]).toBe(8820);
  });

  it("persists payment sessions, webhook dedup, idempotency keys, and refunds across full server restart", async () => {
    const payload = {
      bookingId: "BK-RESTART-001",
      listingId: "L-1",
      listingTitle: "Карпатська садиба",
      travelerName: "Олена",
      travelerEmail: "olena@example.com",
      from: "2026-08-10",
      to: "2026-08-13",
      guests: 2,
      price: 2500,
      currency: "UAH",
      includedGuests: 2,
      extraGuestFee: 0,
      commissionPct: 10,
      idempotencyKey: "idem-restart-001",
    };

    const first = await apiJson("/api/payments/create", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    expect(first.status).toBe(201);
    const order = first.data["order"] as Record<string, unknown>;
    const orderId = String(order["orderId"]);
    const sandboxPay = first.data["sandboxWebhookPay"] as { payload: string; signature: string };

    // Forged signature rejected
    const forged = await apiJson("/api/webhooks/payments?provider=test_sandbox", {
      method: "POST",
      headers: { "x-rovela-signature": "00000000000000000000000000000000" },
      body: sandboxPay.payload,
    });
    expect(forged.status).toBe(401);

    // Valid webhook marks order paid
    const valid = await apiJson("/api/webhooks/payments?provider=test_sandbox", {
      method: "POST",
      headers: { "x-rovela-signature": sandboxPay.signature },
      body: sandboxPay.payload,
    });
    expect(valid.status).toBe(200);
    expect(valid.data["verified"]).toBe(true);
    expect((valid.data["order"] as Record<string, unknown>)["status"]).toBe("paid");

    // === SIMULATE FULL SERVER RESTART: discard store instance & mount brand-new instance on same disk file ===
    setPaymentStoreForTests(createPaymentStore(tmpStorePath));

    // 1. Order status survives restart
    const afterRestartStatus = await apiJson(`/api/payments/status/${orderId}`);
    expect(afterRestartStatus.status).toBe(200);
    expect((afterRestartStatus.data["order"] as Record<string, unknown>)["status"]).toBe("paid");
    expect((afterRestartStatus.data["order"] as Record<string, unknown>)["webhookVerified"]).toBe(
      true,
    );

    // 2. Idempotency key survives restart (no duplicate order created)
    const afterRestartCreate = await apiJson("/api/payments/create", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    expect(afterRestartCreate.status).toBe(200);
    expect(afterRestartCreate.data["idempotentHit"]).toBe(true);
    expect((afterRestartCreate.data["order"] as Record<string, unknown>)["orderId"]).toBe(orderId);

    // 3. Webhook replay protection survives restart
    const afterRestartReplay = await apiJson("/api/webhooks/payments?provider=test_sandbox", {
      method: "POST",
      headers: { "x-rovela-signature": sandboxPay.signature },
      body: sandboxPay.payload,
    });
    expect(afterRestartReplay.status).toBe(200);
    expect(afterRestartReplay.data["duplicate"]).toBe(true);

    // 4. Refund is recorded persistently and duplicate refund after restart is deduplicated
    const refund1 = await apiJson("/api/payments/refund", {
      method: "POST",
      headers: { authorization: "Bearer traveler-token" },
      body: JSON.stringify({
        bookingId: "BK-RESTART-001",
        orderId,
        total: 7500,
        cancellation: "flexible",
        checkInDate: "2026-08-10",
        initiator: "host",
      }),
    });
    expect(refund1.status).toBe(200);
    expect(refund1.data["duplicate"]).toBe(false);
    const refId = String(refund1.data["refundRef"]);

    // Second simulated restart
    setPaymentStoreForTests(createPaymentStore(tmpStorePath));
    const refund2 = await apiJson("/api/payments/refund", {
      method: "POST",
      headers: { authorization: "Bearer traveler-token" },
      body: JSON.stringify({
        bookingId: "BK-RESTART-001",
        orderId,
        total: 7500,
        cancellation: "flexible",
        checkInDate: "2026-08-10",
        initiator: "host",
      }),
    });
    expect(refund2.status).toBe(200);
    expect(refund2.data["duplicate"]).toBe(true);
    expect(refund2.data["refundRef"]).toBe(refId);
  });

  it("auto-recovers payment store from verified .bak backup after primary file corruption or SHA-256 checksum tampering", async () => {
    const created = await apiJson("/api/payments/create", {
      method: "POST",
      body: JSON.stringify({
        bookingId: "BK-BACKUP-001",
        listingId: "L-1",
        listingTitle: "Будиночок у лісі",
        travelerName: "Марія",
        travelerEmail: "maria@example.com",
        from: "2026-10-01",
        to: "2026-10-03",
        guests: 2,
        price: 2000,
        currency: "UAH",
        includedGuests: 2,
        extraGuestFee: 0,
        commissionPct: 10,
        idempotencyKey: "idem-backup-001",
      }),
    });
    expect(created.status).toBe(201);
    const orderId = String((created.data["order"] as Record<string, unknown>)["orderId"]);
    const sandboxPay = created.data["sandboxWebhookPay"] as { payload: string; signature: string };

    const paid = await apiJson("/api/webhooks/payments?provider=test_sandbox", {
      method: "POST",
      headers: { "x-rovela-signature": sandboxPay.signature },
      body: sandboxPay.payload,
    });
    expect(paid.status).toBe(200);

    // 1. Corrupt primary JSON file on disk (simulating abrupt power loss / truncated write)
    await writeFile(tmpStorePath, '{"version":1,"orders":{"broken', "utf8");

    // Mount brand-new store on same path -> must automatically recover from .bak
    const recoveredStore = createPaymentStore(tmpStorePath);
    setPaymentStoreForTests(recoveredStore);

    const statusAfterCorruption = await apiJson(`/api/payments/status/${orderId}`);
    expect(statusAfterCorruption.status).toBe(200);
    expect((statusAfterCorruption.data["order"] as Record<string, unknown>)["status"]).toBe(
      "paid",
    );
    expect(recoveredStore.getMeta().recoveredFromBackup).toBe(true);
    expect(recoveredStore.getMeta().backupEnabled).toBe(true);
    expect(recoveredStore.getMeta().checksumVerified).toBe(true);

    // Primary file should be self-healed on disk with valid JSON and checksum
    const healedRaw = JSON.parse(await readFile(tmpStorePath, "utf8")) as Record<string, unknown>;
    expect(typeof healedRaw["checksum"]).toBe("string");
    expect((healedRaw["orders"] as Record<string, unknown>)[orderId]).toBeTruthy();

    // 2. Tamper primary file checksum (valid JSON, wrong SHA-256) -> must reject primary and recover from .bak
    healedRaw["checksum"] = "0000000000000000000000000000000000000000000000000000000000000000";
    await writeFile(tmpStorePath, JSON.stringify(healedRaw), "utf8");

    const recoveredAfterTamper = createPaymentStore(tmpStorePath);
    setPaymentStoreForTests(recoveredAfterTamper);
    const statusAfterTamper = await apiJson(`/api/payments/status/${orderId}`);
    expect(statusAfterTamper.status).toBe(200);
    expect((statusAfterTamper.data["order"] as Record<string, unknown>)["status"]).toBe("paid");
    expect(recoveredAfterTamper.getMeta().recoveredFromBackup).toBe(true);
  });

  it("handles concurrent duplicate order creations, webhooks, and refunds safely with zero double-processing", async () => {
    const createPayload = JSON.stringify({
      bookingId: "BK-RACE-001",
      listingId: "L-1",
      listingTitle: "Еко-садиба Полтавщина",
      travelerName: "Тарас",
      travelerEmail: "taras@example.com",
      from: "2026-10-10",
      to: "2026-10-12",
      guests: 2,
      price: 1800,
      currency: "UAH",
      includedGuests: 2,
      extraGuestFee: 0,
      commissionPct: 10,
      idempotencyKey: "idem-race-001",
    });

    // 5 concurrent identical create calls -> exact same orderId, only 1 non-idempotent creation
    const createResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        apiJson("/api/payments/create", { method: "POST", body: createPayload }),
      ),
    );
    const orderIds = new Set(
      createResults.map((r) => String((r.data["order"] as Record<string, unknown>)["orderId"])),
    );
    expect(orderIds.size).toBe(1);
    expect(createResults.filter((r) => r.data["idempotentHit"] === false)).toHaveLength(1);
    expect(createResults.filter((r) => r.data["idempotentHit"] === true)).toHaveLength(4);

    const orderId = [...orderIds][0]!;
    const sandboxPay = createResults.find((r) => r.data["sandboxWebhookPay"])!.data[
      "sandboxWebhookPay"
    ] as { payload: string; signature: string };

    // 5 concurrent identical webhook deliveries -> exactly 1 processed, 4 deduplicated
    const webhookResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        apiJson("/api/webhooks/payments?provider=test_sandbox", {
          method: "POST",
          headers: { "x-rovela-signature": sandboxPay.signature },
          body: sandboxPay.payload,
        }),
      ),
    );
    expect(webhookResults.every((r) => r.status === 200)).toBe(true);
    expect(webhookResults.filter((r) => r.data["duplicate"] === false)).toHaveLength(1);
    expect(webhookResults.filter((r) => r.data["duplicate"] === true)).toHaveLength(4);

    // 5 concurrent identical refund calls -> exactly 1 processed, 4 deduplicated with identical refundRef
    const refundBody = JSON.stringify({
      bookingId: "BK-RACE-001",
      orderId,
      total: 3600,
      cancellation: "flexible",
      checkInDate: "2026-10-10",
      initiator: "host",
    });
    const refundResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        apiJson("/api/payments/refund", {
          method: "POST",
          headers: { authorization: "Bearer traveler-token" },
          body: refundBody,
        }),
      ),
    );
    expect(refundResults.every((r) => r.status === 200)).toBe(true);
    expect(refundResults.filter((r) => r.data["duplicate"] === false)).toHaveLength(1);
    expect(refundResults.filter((r) => r.data["duplicate"] === true)).toHaveLength(4);
    expect(new Set(refundResults.map((r) => String(r.data["refundRef"]))).size).toBe(1);
  });

  it("enforces monotonic payment status transitions so stale webhooks never downgrade paid/refunded orders", async () => {
    // 1. Verify server monotonic state machine across all status pairs
    expect(canTransitionPaymentStatus("pending", "paid")).toBe(true);
    expect(canTransitionPaymentStatus("failed", "paid")).toBe(true);
    expect(canTransitionPaymentStatus("paid", "refunded")).toBe(true);
    expect(canTransitionPaymentStatus("paid", "failed")).toBe(false);
    expect(canTransitionPaymentStatus("paid", "pending")).toBe(false);
    expect(canTransitionPaymentStatus("paid", "cancelled")).toBe(false);
    expect(canTransitionPaymentStatus("refunded", "paid")).toBe(false);
    expect(canTransitionPaymentStatus("cancelled", "paid")).toBe(false);

    // 2. End-to-end webhook proof: stale failed webhook after Approved payment MUST NOT downgrade order
    const created = await apiJson("/api/payments/create", {
      method: "POST",
      body: JSON.stringify({
        bookingId: "BK-MONO-001",
        listingId: "L-1",
        listingTitle: "Глемпінг Карпати",
        travelerName: "Софія",
        travelerEmail: "sofia@example.com",
        from: "2026-11-01",
        to: "2026-11-03",
        guests: 2,
        price: 2200,
        currency: "UAH",
        includedGuests: 2,
        extraGuestFee: 0,
        commissionPct: 10,
        idempotencyKey: "idem-mono-001",
      }),
    });
    const orderId = String((created.data["order"] as Record<string, unknown>)["orderId"]);
    const sandboxPay = created.data["sandboxWebhookPay"] as { payload: string; signature: string };
    const sandboxFail = created.data["sandboxWebhookFail"] as {
      payload: string;
      signature: string;
    };

    const payRes = await apiJson("/api/webhooks/payments?provider=test_sandbox", {
      method: "POST",
      headers: { "x-rovela-signature": sandboxPay.signature },
      body: sandboxPay.payload,
    });
    expect(payRes.status).toBe(200);
    expect((payRes.data["order"] as Record<string, unknown>)["status"]).toBe("paid");

    // Late/out-of-order failed webhook arrives after paid -> MUST stay paid
    const staleFailRes = await apiJson("/api/webhooks/payments?provider=test_sandbox", {
      method: "POST",
      headers: { "x-rovela-signature": sandboxFail.signature },
      body: sandboxFail.payload,
    });
    expect(staleFailRes.status).toBe(200);
    expect((staleFailRes.data["order"] as Record<string, unknown>)["status"]).toBe("paid");

    // Refund transitions paid -> refunded cleanly
    const refundRes = await apiJson("/api/payments/refund", {
      method: "POST",
      headers: { authorization: "Bearer traveler-token" },
      body: JSON.stringify({
        bookingId: "BK-MONO-001",
        orderId,
        total: 4400,
        cancellation: "flexible",
        checkInDate: "2026-11-01",
        initiator: "host",
      }),
    });
    expect(refundRes.status).toBe(200);

    const afterRefund = await apiJson(`/api/payments/status/${orderId}`);
    expect((afterRefund.data["order"] as Record<string, unknown>)["status"]).toBe("refunded");
  });

  it("implements full WayForPay test mode protocol: Purchase HMAC-MD5, serviceUrl webhook + signed accept response, replay/tamper rejection, CHECK_STATUS, and REFUND", async () => {
    const merchantAccount = "test_merch_n1";
    const secretKey = "flk3409refn54t54t*FNJRET";
    setEnv("PAYMENT_PROVIDER", "wayforpay");
    setEnv("PAYMENT_MODE", "test");
    setEnv("WAYFORPAY_MERCHANT_ACCOUNT", merchantAccount);
    setEnv("WAYFORPAY_SECRET_KEY", secretKey);
    setEnv("WAYFORPAY_MERCHANT_DOMAIN", "rovvela.com");
    setEnv("APP_URL", "https://rovvela.com");

    // 1. Integrations endpoint reports WayForPay in test mode (never live!)
    const integrations = await apiJson("/api/system/integrations");
    expect(integrations.data["activeProvider"]).toBe("wayforpay");
    expect(integrations.data["paymentMode"]).toBe("test");
    expect(integrations.data["wayforpayWebhookUrl"]).toBe(
      "https://rovvela.com/api/webhooks/payments?provider=wayforpay",
    );

    // 2. Create WayForPay payment order -> verify official Purchase payload & HMAC-MD5 signature
    const created = await apiJson("/api/payments/create", {
      method: "POST",
      body: JSON.stringify({
        bookingId: "BK-WFP-001",
        listingId: "L-1",
        listingTitle: "Шале Буковель",
        travelerName: "Андрій",
        travelerEmail: "andriy@example.com",
        from: "2026-09-10",
        to: "2026-09-12",
        guests: 2,
        price: 3000,
        currency: "UAH",
        includedGuests: 2,
        extraGuestFee: 0,
        commissionPct: 12,
        idempotencyKey: "idem-wfp-001",
      }),
    });
    expect(created.status).toBe(201);
    // Sandbox shortcut tokens MUST NOT be issued when WayForPay is active
    expect(created.data["sandboxWebhookPay"]).toBeUndefined();

    const order = created.data["order"] as Record<string, unknown>;
    expect(order["provider"]).toBe("wayforpay");
    expect(order["mode"]).toBe("test");
    expect(order["amount"]).toBe(6000);
    const orderId = String(order["orderId"]);
    const p = order["providerPayload"] as Record<string, string>;
    expect(p["gatewayUrl"]).toBe("https://secure.wayforpay.com/pay");
    expect(p["merchantAccount"]).toBe(merchantAccount);
    expect(p["merchantDomainName"]).toBe("rovvela.com");
    expect(p["serviceUrl"]).toBe("https://rovvela.com/api/webhooks/payments?provider=wayforpay");
    expect(p["returnUrl"]).toBe(`https://rovvela.com/pay/${orderId}`);
    expect(p["productCount[]"]).toBe("1");
    expect(p["productPrice[]"]).toBe("6000");

    const expectedPurchaseSig = signWayForPayFields(
      [
        merchantAccount,
        "rovvela.com",
        orderId,
        p["orderDate"]!,
        "6000",
        "UAH",
        p["productName[]"]!,
        "1",
        "6000",
      ],
      secretKey,
    );
    expect(p["merchantSignature"]).toBe(expectedPurchaseSig);

    // 3. Forged WayForPay webhook signature -> 401
    const badSig = await apiJson("/api/webhooks/payments?provider=wayforpay", {
      method: "POST",
      body: JSON.stringify({
        merchantAccount,
        orderReference: orderId,
        amount: 6000,
        currency: "UAH",
        authCode: "324567",
        cardPan: "42****4242",
        transactionStatus: "Approved",
        reasonCode: 1100,
        merchantSignature: "deadbeefdeadbeefdeadbeefdeadbeef",
      }),
    });
    expect(badSig.status).toBe(401);

    // 4. Tampered amount with valid signature -> 400
    const tamperedAmountSig = signWayForPayFields(
      [merchantAccount, orderId, "100", "UAH", "324567", "42****4242", "Approved", "1100"],
      secretKey,
    );
    const badAmount = await apiJson("/api/webhooks/payments?provider=wayforpay", {
      method: "POST",
      body: JSON.stringify({
        merchantAccount,
        orderReference: orderId,
        amount: 100,
        currency: "UAH",
        authCode: "324567",
        cardPan: "42****4242",
        transactionStatus: "Approved",
        reasonCode: 1100,
        merchantSignature: tamperedAmountSig,
      }),
    });
    expect(badAmount.status).toBe(400);

    // 5. Valid WayForPay Approved webhook -> 200 + mandatory signed accept JSON response
    const validSig = signWayForPayFields(
      [merchantAccount, orderId, "6000", "UAH", "324567", "42****4242", "Approved", "1100"],
      secretKey,
    );
    const validPayload = JSON.stringify({
      merchantAccount,
      orderReference: orderId,
      amount: 6000,
      currency: "UAH",
      authCode: "324567",
      cardPan: "42****4242",
      transactionStatus: "Approved",
      reasonCode: 1100,
      merchantSignature: validSig,
    });
    const okHook = await apiJson("/api/webhooks/payments?provider=wayforpay", {
      method: "POST",
      body: validPayload,
    });
    expect(okHook.status).toBe(200);
    expect(okHook.data["orderReference"]).toBe(orderId);
    expect(okHook.data["status"]).toBe("accept");
    expect(typeof okHook.data["time"]).toBe("number");
    expect(
      verifyWayForPaySignature(
        [orderId, "accept", Number(okHook.data["time"])],
        String(okHook.data["signature"]),
        secretKey,
      ),
    ).toBe(true);
    expect(okHook.headers.get("x-rovela-webhook-duplicate")).toBe("false");
    expect(okHook.headers.get("x-rovela-order-status")).toBe("paid");

    // 6. Replay on alias `/api/webhooks/wayforpay` -> deduplicated + still returns signed accept
    const replayHook = await apiJson("/api/webhooks/wayforpay", {
      method: "POST",
      body: validPayload,
    });
    expect(replayHook.status).toBe(200);
    expect(replayHook.data["status"]).toBe("accept");
    expect(replayHook.headers.get("x-rovela-webhook-duplicate")).toBe("true");

    // 7. CHECK_STATUS calls WayForPay API with exact signature & verifies response signature
    const checkRespSig = signWayForPayFields(
      [merchantAccount, orderId, "6000", "UAH", "324567", "42****4242", "Approved", "1100"],
      secretKey,
    );
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          merchantAccount,
          orderReference: orderId,
          amount: 6000,
          currency: "UAH",
          authCode: "324567",
          cardPan: "42****4242",
          transactionStatus: "Approved",
          reasonCode: 1100,
          merchantSignature: checkRespSig,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    const checkRes = await apiJson("/api/payments/check-status", {
      method: "POST",
      body: JSON.stringify({ orderId }),
    });
    expect(checkRes.status).toBe(200);
    expect(checkRes.data["providerStatus"]).toBe("Approved");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const sentBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(sentBody["transactionType"]).toBe("CHECK_STATUS");
    expect(sentBody["merchantSignature"]).toBe(
      signWayForPayFields([merchantAccount, orderId], secretKey),
    );

    // 8. WayForPay REFUND API call with exact HMAC-MD5 signature
    fetchSpy.mockClear();
    const refundSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          merchantAccount,
          orderReference: orderId,
          transactionStatus: "Refunded",
          reasonCode: 1100,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    const wfpRefund = await apiJson("/api/payments/refund", {
      method: "POST",
      headers: { authorization: "Bearer traveler-token" },
      body: JSON.stringify({
        bookingId: "BK-WFP-001",
        orderId,
        total: 6000,
        cancellation: "flexible",
        checkInDate: "2026-09-10",
        initiator: "host",
      }),
    });
    expect(wfpRefund.status).toBe(200);
    expect(wfpRefund.data["refundStatus"]).toBe("wayforpay_test_refunded");
    expect(refundSpy).toHaveBeenCalledTimes(1);
    const sentRefund = JSON.parse(String(refundSpy.mock.calls[0]?.[1]?.body)) as Record<
      string,
      unknown
    >;
    expect(sentRefund["transactionType"]).toBe("REFUND");
    expect(sentRefund["merchantSignature"]).toBe(
      signWayForPayFields([merchantAccount, orderId, "6000", "UAH"], secretKey),
    );
  });

  it("enforces server-side Supabase Auth & admin RBAC on refund, payout dispatch, and notification routes", async () => {
    // Unauthenticated refund -> 401
    const unauthRefund = await apiJson("/api/payments/refund", {
      method: "POST",
      body: JSON.stringify({
        bookingId: "BK-UNAUTH",
        total: 5000,
        cancellation: "moderate",
        checkInDate: "2026-08-10",
      }),
    });
    expect(unauthRefund.status).toBe(401);

    // Unauthenticated payout dispatch -> 401
    const unauthPayout = await apiJson("/api/payouts/provider-dispatch", {
      method: "POST",
      body: JSON.stringify({
        payoutRequestId: "PO-UNAUTH",
        amount: 5000,
        currency: "UAH",
        destination: "UA213223130000026007233566001",
        recipientName: "Іван Петренко",
      }),
    });
    expect(unauthPayout.status).toBe(401);

    // Non-admin traveler attempting payout dispatch -> 403
    const nonAdminPayout = await apiJson("/api/payouts/provider-dispatch", {
      method: "POST",
      headers: { authorization: "Bearer traveler-token" },
      body: JSON.stringify({
        payoutRequestId: "PO-FORBIDDEN",
        amount: 5000,
        currency: "UAH",
        destination: "UA213223130000026007233566001",
        recipientName: "Іван Петренко",
      }),
    });
    expect(nonAdminPayout.status).toBe(403);

    // Verified admin gets honest unconfigured manual_bank status
    const adminPayout = await apiJson("/api/payouts/provider-dispatch", {
      method: "POST",
      headers: { authorization: "Bearer admin-token" },
      body: JSON.stringify({
        payoutRequestId: "PO-1",
        amount: 5000,
        currency: "UAH",
        destination: "UA213223130000026007233566001",
        recipientName: "Іван Петренко",
      }),
    });
    expect(adminPayout.status).toBe(200);
    expect(adminPayout.data["dispatched"]).toBe(false);
    expect(adminPayout.data["payoutApiStatus"]).toBe("not_connected");
    expect(adminPayout.data["mode"]).toBe("manual_bank");

    // Unauthenticated email notification -> 401
    const unauthEmail = await apiJson("/api/notifications/send", {
      method: "POST",
      body: JSON.stringify({
        to: "guest@example.com",
        subject: "Test",
        text: "Body",
        event: "test",
      }),
    });
    expect(unauthEmail.status).toBe(401);

    // Authenticated email notification -> honest queued_unconfigured when Resend unset
    const emailRes = await apiJson("/api/notifications/send", {
      method: "POST",
      headers: { authorization: "Bearer traveler-token" },
      body: JSON.stringify({
        to: "guest@example.com",
        subject: "Підтвердження бронювання",
        text: "Ваше бронювання підтверджено",
        event: "booking_confirmed",
      }),
    });
    expect(emailRes.status).toBe(200);
    expect(emailRes.data["emailStatus"]).toBe("queued_unconfigured");
  });

  it("validates upload magic bytes, rejects disguised scripts, and parses Supabase Storage paths for deletion", async () => {
    const jpegHeader = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]).toString("base64");
    const okRes = await apiJson("/api/uploads/validate", {
      method: "POST",
      body: JSON.stringify({
        fileName: "cottage.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 120000,
        headerBase64: jpegHeader,
      }),
    });
    expect(okRes.status).toBe(200);
    expect(okRes.data["valid"]).toBe(true);
    expect(okRes.data["detectedMime"]).toBe("image/jpeg");

    const fakeSvg = Buffer.from("<svg onload=alert(1)></svg>").toString("base64");
    const badRes = await apiJson("/api/uploads/validate", {
      method: "POST",
      body: JSON.stringify({
        fileName: "evil.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 500,
        headerBase64: fakeSvg,
      }),
    });
    expect(badRes.status).toBe(400);
    expect(badRes.data["valid"]).toBe(false);

    // Storage deletion path parser only accepts valid Supabase Storage listing-photos paths
    expect(
      extractListingStoragePath(
        "https://demo.supabase.co/storage/v1/object/public/listing-photos/uid123/draft/photo1.jpg",
      ),
    ).toBe("uid123/draft/photo1.jpg");
    expect(
      extractListingStoragePath(
        "https://demo.supabase.co/storage/v1/object/public/documents/uid123/secret.pdf",
      ),
    ).toBeNull();
    expect(extractListingStoragePath("https://images.unsplash.com/photo-1")).toBeNull();
  });

  it("computes policy-based cancellation refunds accurately (flexible / moderate / strict / host)", async () => {
    const strictLate = calcRefundQuote(10000, "strict", "2026-08-10", "2026-08-05", "traveler");
    expect(strictLate.refundPercent).toBe(0);
    expect(strictLate.refundAmount).toBe(0);

    const strictMid = calcRefundQuote(10000, "strict", "2026-08-20", "2026-08-10", "traveler");
    expect(strictMid.refundPercent).toBe(50);
    expect(strictMid.refundAmount).toBe(5000);

    const hostCancel = calcRefundQuote(10000, "strict", "2026-08-10", "2026-08-09", "host");
    expect(hostCancel.refundPercent).toBe(100);
    expect(hostCancel.refundAmount).toBe(10000);

    const apiRefund = await apiJson("/api/payments/refund", {
      method: "POST",
      headers: { authorization: "Bearer traveler-token" },
      body: JSON.stringify({
        bookingId: "BK-REF-1",
        total: 8000,
        cancellation: "moderate",
        checkInDate: "2026-08-10",
        initiator: "host",
      }),
    });
    expect(apiRefund.status).toBe(200);
    expect(apiRefund.data["refundPercent"]).toBe(100);
    expect(apiRefund.data["refundAmount"]).toBe(8000);
  });
});

describe("Stage 2 — End-to-End Commercial Lifecycle (TRAVEL → HOST → CONTROL)", () => {
  beforeEach(() => {
    resetDemo();
  });

  it("runs the complete commercial flow: legal consent, listing moderation, online payment, host balance, payout request & admin verification, cancellation refund, and legal editing", async () => {
    expect(DEFAULT_LEGAL_DOCS).toHaveLength(10);
    expect(DEFAULT_LEGAL_DOCS.every((d) => d.requiresLawyerReview)).toBe(true);

    setRole("traveler");
    const traveler = getState().users.find((u) => u.role === "traveler")!;
    updateProfile(traveler.id, { city: "Львів", phone: "+380671112233" });
    acceptLegalDocuments(CURRENT_LEGAL_VERSION);
    const updatedTraveler = getState().users.find((u) => u.id === traveler.id)!;
    expect(updatedTraveler.legalVersion).toBe(CURRENT_LEGAL_VERSION);
    expect(updatedTraveler.legalAcceptedAt).toBeTruthy();

    setRole("host");
    const form = {
      ...emptyForm(),
      category: "cottage" as const,
      title: "Комерційний шале-будинок у Славському",
      description:
        "Сучасний дерев'яний шале-будинок у Карпатах із панорамною терасою, каміном, генератором та оптоволоконним Wi-Fi для цілорічного відпочинку.",
      guests: 4,
      sleeps: 4,
      bedrooms: 2,
      beds: 2,
      bathrooms: 1,
      region: "lviv",
      city: "Славське",
      address: "вул. Карпатська, 18",
      lat: 48.847,
      lng: 23.448,
      photos: [
        "https://storage.example.com/1.jpg",
        "https://storage.example.com/2.jpg",
        "https://storage.example.com/3.jpg",
      ],
      amenities: ["wifi", "parking", "kitchen"],
      price: 4000,
      currency: "UAH" as const,
      includedGuests: 2,
      extraGuestFee: 400,
      minNights: 2,
      cancellation: "moderate" as const,
    };
    saveDraft({ listingId: "", form, step: 8, agreed: true, savedAt: "" });
    const listingId = submitDraft();
    expect(getState().listings.find((l) => l.id === listingId)?.status).toBe("moderation");

    setRole("admin");
    moderate(listingId, "approve", "");
    expect(getState().listings.find((l) => l.id === listingId)?.status).toBe("published");

    setRole("traveler");
    const today = toISODate(new Date());
    const from1 = addDays(today, 20);
    const to1 = addDays(today, 22);
    const bookingId = createBooking(listingId, from1, to1, 2);
    attachBookingPaymentOrder(bookingId, "ROV-ORD-100", "test_sandbox", "test");
    recordBookingPaymentConfirmed(
      bookingId,
      "ROV-ORD-100",
      "test_sandbox",
      "test",
      "TX-SANDBOX-100",
    );

    const paidBooking = getState().bookings.find((b) => b.id === bookingId)!;
    expect(paidBooking.paymentStatus).toBe("paid");
    expect(paidBooking.total).toBe(8000);
    expect(paidBooking.commission).toBe(800);
    expect(
      getState().payments.some((p) => p.id === `P-${bookingId}` && p.status === "success"),
    ).toBe(true);
    expect(getState().payments.some((p) => p.id === `C-${bookingId}` && p.amount === 800)).toBe(
      true,
    );
    expect(getState().payments.some((p) => p.id === `O-${bookingId}` && p.amount === 7200)).toBe(
      true,
    );

    setRole("host");
    setBookingStatus(bookingId, "confirmed");
    setBookingStatus(bookingId, "completed");

    const host = getState().users.find((u) => u.role === "host")!;
    const hostBookings = getState().bookings.filter((b) => b.hostId === host.id);
    const hostBookingIds = new Set(hostBookings.map((b) => b.id));
    const hostPayments = getState().payments.filter((p) => hostBookingIds.has(p.bookingId));
    const balances = calcHostBalances(hostBookings, hostPayments, getState().payoutRequests);
    expect(balances.availableBalance).toBeGreaterThanOrEqual(7200);

    expect(() =>
      requestHostPayout({
        amount: balances.availableBalance + 50000,
        method: "iban",
        destination: "UA213223130000026007233566001",
        recipientName: host.name,
      }),
    ).toThrow(/перевищує доступний баланс/);

    const payoutId = requestHostPayout({
      amount: 5000,
      method: "iban",
      destination: "UA213223130000026007233566001",
      recipientName: host.name,
    });
    const req = getState().payoutRequests.find((r) => r.id === payoutId)!;
    expect(req.status).toBe("requested");
    expect(req.transferRef).toBe("");

    setRole("admin");
    expect(() => processPayoutRequest(payoutId, "paid", { transferRef: "" })).toThrow(
      /номер банківського переказу/,
    );

    processPayoutRequest(payoutId, "approved");
    processPayoutRequest(payoutId, "paid", {
      transferRef: "BANK-UA-2026-9911",
      mode: "manual_bank",
    });
    const settled = getState().payoutRequests.find((r) => r.id === payoutId)!;
    expect(settled.status).toBe("paid");
    expect(settled.transferRef).toBe("BANK-UA-2026-9911");
    expect(getState().audit.some((a) => a.action.includes("BANK-UA-2026-9911"))).toBe(true);

    const hostNotifications = getState().notifications.filter((n) => n.userId === host.id);
    expect(hostNotifications.length).toBeGreaterThan(0);
    markAppNotificationsRead(host.id);
    expect(
      getState()
        .notifications.filter((n) => n.userId === host.id)
        .every((n) => n.read),
    ).toBe(true);

    setRole("traveler");
    const from2 = addDays(today, 35);
    const to2 = addDays(today, 37);
    const cancelBookingId = createBooking(listingId, from2, to2, 2);
    recordBookingPaymentConfirmed(
      cancelBookingId,
      "ROV-ORD-200",
      "test_sandbox",
      "test",
      "TX-SANDBOX-200",
    );
    const quote = await cancelBookingWithPolicyRefund(cancelBookingId, "traveler");
    expect(quote.refundPercent).toBeGreaterThanOrEqual(0);
    expect(getState().bookings.find((b) => b.id === cancelBookingId)?.status).toBe("cancelled");

    setRole("admin");
    updateLegalDocument("terms", {
      title: "Угода користувача ROVELA",
      summary: "Оновлена редакція",
      content: "Оновлений текст угоди користувача ROVELA для України та ЄС.",
      version: "1.1-draft",
      requiresLawyerReview: true,
    });
    expect(getState().legalDocs.find((d) => d.slug === "terms")?.version).toBe("1.1-draft");
  });
});
