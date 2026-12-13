import { createHash } from "node:crypto";
import { mkdir, open, readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import type { Currency } from "../modules/shared/types";
import { getSupabaseAdmin, isSupabaseServerConfigured } from "./supabase-admin";

export type ConfiguredPaymentProvider = "test_sandbox" | "liqpay" | "wayforpay";

export type PaymentOrderStatus =
  | "pending"
  | "paid"
  | "failed"
  | "partial_refund"
  | "refunded"
  | "cancelled";

export interface RefundRecord {
  refundRef: string;
  idempotencyKey?: string;
  bookingId: string;
  orderId?: string;
  amount: number;
  refundPercent: number;
  currency: Currency;
  reason: string;
  provider: ConfiguredPaymentProvider;
  mode: "test" | "live";
  status: string;
  createdAt: string;
  initiator: "traveler" | "host" | "admin";
}

export interface PaymentOrderRecord {
  orderId: string;
  idempotencyKey: string;
  bookingId: string;
  listingId: string;
  listingTitle: string;
  listingCategory?: string;
  hostId?: string;
  hostUid?: string;
  travelerName: string;
  travelerEmail: string;
  amount: number;
  commissionPct?: number;
  commission: number;
  providerFeePct?: number;
  providerFee?: number;
  netPlatformRevenue?: number;
  hostAmount: number;
  currency: Currency;
  provider: ConfiguredPaymentProvider;
  mode: "test" | "live";
  status: PaymentOrderStatus;
  createdAt: string;
  updatedAt: string;
  checkoutUrl: string;
  invoiceUrl?: string;
  webhookVerified: boolean;
  transactionRef?: string;
  refundAmount?: number;
  refundedTotal?: number;
  refundReason?: string;
  refundRef?: string;
  refundHistory?: RefundRecord[];
  providerPayload?: Record<string, string>;
  isTest?: boolean;
}

export interface WebhookEventRecord {
  eventId: string;
  orderId: string;
  provider: ConfiguredPaymentProvider;
  status: PaymentOrderStatus;
  processedAt: string;
  amount?: number;
  currency?: string;
  transactionRef?: string;
}

export interface FinancialAuditEvent {
  id: string;
  at: string;
  type:
    | "order_created"
    | "webhook_verified"
    | "webhook_duplicate"
    | "webhook_rejected"
    | "status_checked"
    | "refund_recorded"
    | "payout_dispatched";
  bookingId?: string;
  orderId?: string;
  amount?: number;
  currency?: string;
  provider?: string;
  status: string;
  details: string;
}

interface SnapshotData {
  version: 1;
  orders: Record<string, PaymentOrderRecord>;
  idempotencyKeys: Record<string, string>;
  webhookEvents: Record<string, WebhookEventRecord>;
  refunds: Record<string, RefundRecord>;
  auditLog?: FinancialAuditEvent[];
}

interface PersistedPaymentSnapshot extends SnapshotData {
  updatedAt: string;
  checksum: string;
}

export interface PaymentStoreMeta {
  persistent: boolean;
  engine: "supabase_postgres" | "atomic_disk_store";
  supabaseConfigured: boolean;
  supabaseTable: "payments";
  survivesServerRestart: boolean;
  backupEnabled: boolean;
  checksumVerified: boolean;
  recoveredFromBackup: boolean;
  storePath: string;
}

export interface PaymentStore {
  getMeta(): PaymentStoreMeta;
  getOrder(orderId: string): Promise<PaymentOrderRecord | null>;
  getOrderByBooking(bookingId: string): Promise<PaymentOrderRecord | null>;
  getRefundByBooking(bookingId: string, refundKey?: string): Promise<RefundRecord | null>;
  listOrders(): Promise<PaymentOrderRecord[]>;
  listAuditEvents(limitCount?: number): Promise<FinancialAuditEvent[]>;
  appendAuditEvent(event: Omit<FinancialAuditEvent, "id" | "at">): Promise<void>;
  createOrderAtomic(
    idempotencyKey: string,
    factory: () => PaymentOrderRecord,
  ): Promise<{ order: PaymentOrderRecord; idempotentHit: boolean; alreadyPaid?: boolean }>;
  applyWebhookEventAtomic(params: {
    eventId: string;
    orderId: string;
    provider: ConfiguredPaymentProvider;
    nextStatus: PaymentOrderStatus;
    transactionRef?: string;
    expectedAmount?: number;
    expectedCurrency?: string;
  }): Promise<
    | { ok: true; duplicate: true; order: PaymentOrderRecord | null }
    | { ok: true; duplicate: false; order: PaymentOrderRecord }
    | { ok: false; code: 400 | 404; error: string }
  >;
  updateOrderStatusAtomic(
    orderId: string,
    patch: Partial<
      Pick<
        PaymentOrderRecord,
        | "status"
        | "webhookVerified"
        | "transactionRef"
        | "refundAmount"
        | "refundedTotal"
        | "refundReason"
        | "refundRef"
        | "invoiceUrl"
      >
    >,
  ): Promise<PaymentOrderRecord | null>;
  recordRefundAtomic(
    bookingId: string,
    factory: (existingOrder: PaymentOrderRecord | null) => RefundRecord,
    opts?: { refundIdempotencyKey?: string; orderId?: string },
  ): Promise<{ refund: RefundRecord; duplicate: boolean; order: PaymentOrderRecord | null }>;
  purgeTestOrders(): Promise<{ ordersRemoved: number }>;
  resetForTests(): Promise<void>;
}

/**
 * Monotonic payment state machine preventing out-of-order webhooks or stale retries
 * from downgrading paid/partial_refund/refunded/cancelled financial states.
 */
export function canTransitionPaymentStatus(
  current: PaymentOrderStatus,
  next: PaymentOrderStatus,
): boolean {
  if (current === next) return true;
  if (current === "pending") return true;
  if (current === "failed") return next === "paid" || next === "cancelled";
  if (current === "paid") return next === "partial_refund" || next === "refunded";
  if (current === "partial_refund") return next === "partial_refund" || next === "refunded";
  // "refunded" and "cancelled" are terminal states
  return false;
}

function computeSnapshotChecksum(data: SnapshotData): string {
  const canonical = JSON.stringify({
    version: data.version,
    orders: data.orders,
    idempotencyKeys: data.idempotencyKeys,
    webhookEvents: data.webhookEvents,
    refunds: data.refunds,
    ...(data.auditLog ? { auditLog: data.auditLog } : {}),
  });
  return createHash("sha256").update(canonical).digest("hex");
}

function emptySnapshot(): PersistedPaymentSnapshot {
  const data: SnapshotData = {
    version: 1,
    orders: {},
    idempotencyKeys: {},
    webhookEvents: {},
    refunds: {},
    auditLog: [],
  };
  return {
    ...data,
    updatedAt: new Date().toISOString(),
    checksum: computeSnapshotChecksum(data),
  };
}

function cloneSnapshot(s: PersistedPaymentSnapshot): PersistedPaymentSnapshot {
  return structuredClone(s);
}

function pushAudit(
  snap: PersistedPaymentSnapshot,
  event: Omit<FinancialAuditEvent, "id" | "at">,
): void {
  const entry: FinancialAuditEvent = {
    id: `FA-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    at: new Date().toISOString(),
    ...event,
  };
  const existing = Array.isArray(snap.auditLog) ? snap.auditLog : [];
  snap.auditLog = [entry, ...existing].slice(0, 500);
}

function parseAndVerifySnapshot(raw: string): PersistedPaymentSnapshot | null {
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedPaymentSnapshot>;
    if (!parsed || typeof parsed !== "object") return null;
    if (parsed.version !== 1) return null;
    if (
      !parsed.orders ||
      typeof parsed.orders !== "object" ||
      !parsed.idempotencyKeys ||
      typeof parsed.idempotencyKeys !== "object" ||
      !parsed.webhookEvents ||
      typeof parsed.webhookEvents !== "object" ||
      !parsed.refunds ||
      typeof parsed.refunds !== "object"
    ) {
      return null;
    }

    const data: SnapshotData = {
      version: 1,
      orders: parsed.orders,
      idempotencyKeys: parsed.idempotencyKeys,
      webhookEvents: parsed.webhookEvents,
      refunds: parsed.refunds,
      ...(Array.isArray(parsed.auditLog) ? { auditLog: parsed.auditLog } : {}),
    };
    const expectedChecksum = computeSnapshotChecksum(data);

    // Enforce checksum integrity when present; accept legacy v1 snapshots without checksum on upgrade.
    if (typeof parsed.checksum === "string" && parsed.checksum.length > 0) {
      if (parsed.checksum !== expectedChecksum) {
        return null;
      }
    }

    return {
      ...data,
      auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
      checksum: expectedChecksum,
    };
  } catch {
    return null;
  }
}

async function writeFileFsyncAtomic(targetPath: string, content: string): Promise<void> {
  const dir = path.dirname(targetPath);
  await mkdir(dir, { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  const handle = await open(tmpPath, "w", 0o600);
  try {
    await handle.writeFile(content, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(tmpPath, targetPath);
}

function selectPrimaryOrderForBooking(
  orders: Record<string, PaymentOrderRecord>,
  bookingId: string,
): PaymentOrderRecord | null {
  const matching = Object.values(orders).filter((o) => o.bookingId === bookingId);
  if (matching.length === 0) return null;
  const priority: Record<PaymentOrderStatus, number> = {
    paid: 5,
    partial_refund: 4,
    refunded: 3,
    pending: 2,
    failed: 1,
    cancelled: 0,
  };
  matching.sort((a, b) => {
    const pDiff = (priority[b.status] ?? 0) - (priority[a.status] ?? 0);
    if (pDiff !== 0) return pDiff;
    return b.createdAt.localeCompare(a.createdAt);
  });
  return matching[0] ?? null;
}

export function createPaymentStore(customFilePath?: string): PaymentStore {
  const filePath =
    customFilePath ||
    process.env["ROVELA_PAYMENT_STORE_PATH"]?.trim() ||
    path.resolve(process.cwd(), ".rovela-data", "payment-store.json");
  const backupPath = `${filePath}.bak`;

  // Single-process async mutex queue guarantees atomic read-modify-write across concurrent HTTP requests.
  let queue: Promise<unknown> = Promise.resolve();
  let recoveredFromBackup = false;

  async function tryReadVerified(target: string): Promise<PersistedPaymentSnapshot | null> {
    try {
      const raw = await readFile(target, "utf8");
      return parseAndVerifySnapshot(raw);
    } catch {
      return null;
    }
  }

  async function loadSnapshotFromDisk(): Promise<PersistedPaymentSnapshot> {
    const primary = await tryReadVerified(filePath);
    if (primary) {
      return primary;
    }

    // If primary is missing or corrupted/truncated, attempt verified recovery from .bak
    const backup = await tryReadVerified(backupPath);
    if (backup) {
      recoveredFromBackup = true;
      await writeFileFsyncAtomic(filePath, JSON.stringify(backup, null, 2));
      return backup;
    }

    return emptySnapshot();
  }

  async function saveSnapshotAtomically(snapshot: PersistedPaymentSnapshot): Promise<void> {
    const dataToPersist: SnapshotData = {
      version: 1,
      orders: snapshot.orders,
      idempotencyKeys: snapshot.idempotencyKeys,
      webhookEvents: snapshot.webhookEvents,
      refunds: snapshot.refunds,
      auditLog: Array.isArray(snapshot.auditLog) ? snapshot.auditLog.slice(0, 500) : [],
    };
    const nextSnapshot: PersistedPaymentSnapshot = {
      ...dataToPersist,
      updatedAt: new Date().toISOString(),
      checksum: computeSnapshotChecksum(dataToPersist),
    };
    const serialized = JSON.stringify(nextSnapshot, null, 2);
    // Two-phase atomic durability:
    // 1. Commit primary with fsync + rename (while .bak still holds verified snapshot N-1)
    // 2. Commit .bak mirror with fsync + rename (so both primary and .bak hold verified snapshot N)
    await writeFileFsyncAtomic(filePath, serialized);
    await writeFileFsyncAtomic(backupPath, serialized);
  }

  function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const result = queue.then(fn, fn);
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  return {
    getMeta(): PaymentStoreMeta {
      return {
        persistent: true,
        engine: "atomic_disk_store",
        supabaseConfigured: false,
        supabaseTable: "payments",
        survivesServerRestart: true,
        backupEnabled: true,
        checksumVerified: true,
        recoveredFromBackup,
        storePath: filePath,
      };
    },

    async getOrder(orderId: string): Promise<PaymentOrderRecord | null> {
      return runExclusive(async () => {
        const snap = await loadSnapshotFromDisk();
        const found = snap.orders[orderId];
        return found ? structuredClone(found) : null;
      });
    },

    async getOrderByBooking(bookingId: string): Promise<PaymentOrderRecord | null> {
      return runExclusive(async () => {
        const snap = await loadSnapshotFromDisk();
        const found = selectPrimaryOrderForBooking(snap.orders, bookingId);
        return found ? structuredClone(found) : null;
      });
    },

    async getRefundByBooking(bookingId: string, refundKey?: string): Promise<RefundRecord | null> {
      return runExclusive(async () => {
        const snap = await loadSnapshotFromDisk();
        const key = refundKey ? `${bookingId}:${refundKey}` : bookingId;
        const found = snap.refunds[key] ?? (refundKey ? undefined : snap.refunds[bookingId]);
        return found ? structuredClone(found) : null;
      });
    },

    async listOrders(): Promise<PaymentOrderRecord[]> {
      return runExclusive(async () => {
        const snap = await loadSnapshotFromDisk();
        return Object.values(snap.orders)
          .map((o) => structuredClone(o))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      });
    },

    async listAuditEvents(limitCount = 100): Promise<FinancialAuditEvent[]> {
      return runExclusive(async () => {
        const snap = await loadSnapshotFromDisk();
        const list = Array.isArray(snap.auditLog) ? snap.auditLog : [];
        return structuredClone(list.slice(0, Math.max(1, Math.min(500, limitCount))));
      });
    },

    async appendAuditEvent(event): Promise<void> {
      return runExclusive(async () => {
        const snap = await loadSnapshotFromDisk();
        const next = cloneSnapshot(snap);
        pushAudit(next, event);
        await saveSnapshotAtomically(next);
      });
    },

    async createOrderAtomic(
      idempotencyKey: string,
      factory: () => PaymentOrderRecord,
    ): Promise<{ order: PaymentOrderRecord; idempotentHit: boolean; alreadyPaid?: boolean }> {
      return runExclusive(async () => {
        const snap = await loadSnapshotFromDisk();
        const existingId = snap.idempotencyKeys[idempotencyKey];
        if (existingId && snap.orders[existingId]) {
          return { order: structuredClone(snap.orders[existingId]), idempotentHit: true };
        }
        const order = factory();
        // Prevent double payment: if this booking already has a paid/partial_refund order, return it immediately
        const existingPaid = Object.values(snap.orders).find(
          (o) =>
            o.bookingId === order.bookingId &&
            (o.status === "paid" || o.status === "partial_refund"),
        );
        if (existingPaid) {
          return {
            order: structuredClone(existingPaid),
            idempotentHit: true,
            alreadyPaid: true,
          };
        }

        const next = cloneSnapshot(snap);
        next.orders[order.orderId] = order;
        next.idempotencyKeys[idempotencyKey] = order.orderId;
        pushAudit(next, {
          type: "order_created",
          bookingId: order.bookingId,
          orderId: order.orderId,
          amount: order.amount,
          currency: order.currency,
          provider: order.provider,
          status: order.status,
          details: `Створено платіжну сесію (${order.provider}/${order.mode}), комісія ${order.commissionPct ?? 10}% (${order.commission} ${order.currency})`,
        });
        await saveSnapshotAtomically(next);
        return { order: structuredClone(order), idempotentHit: false };
      });
    },

    async applyWebhookEventAtomic(params): Promise<
      | { ok: true; duplicate: true; order: PaymentOrderRecord | null }
      | { ok: true; duplicate: false; order: PaymentOrderRecord }
      | { ok: false; code: 400 | 404; error: string }
    > {
      return runExclusive(async () => {
        const snap = await loadSnapshotFromDisk();
        if (snap.webhookEvents[params.eventId]) {
          const existing = snap.orders[params.orderId] ?? null;
          return {
            ok: true,
            duplicate: true,
            order: existing ? structuredClone(existing) : null,
          };
        }

        const order = snap.orders[params.orderId];
        if (!order) {
          return { ok: false, code: 404, error: "Замовлення не знайдено" };
        }

        if (
          typeof params.expectedAmount === "number" &&
          Math.abs(params.expectedAmount - order.amount) > 0.009
        ) {
          return {
            ok: false,
            code: 400,
            error: "Сума у вебхуку не відповідає сумі замовлення",
          };
        }

        if (
          params.expectedCurrency &&
          params.expectedCurrency.toUpperCase() !== order.currency.toUpperCase()
        ) {
          return {
            ok: false,
            code: 400,
            error: "Валюта у вебхуку не відповідає валюті замовлення",
          };
        }

        const next = cloneSnapshot(snap);
        const nowIso = new Date().toISOString();
        const effectiveStatus = canTransitionPaymentStatus(order.status, params.nextStatus)
          ? params.nextStatus
          : order.status;

        const updated: PaymentOrderRecord = {
          ...order,
          status: effectiveStatus,
          webhookVerified: true,
          transactionRef:
            params.transactionRef || order.transactionRef || `WH-${Date.now().toString(36).toUpperCase()}`,
          updatedAt: nowIso,
        };
        next.orders[params.orderId] = updated;
        next.webhookEvents[params.eventId] = {
          eventId: params.eventId,
          orderId: params.orderId,
          provider: params.provider,
          status: effectiveStatus,
          processedAt: nowIso,
          ...(typeof params.expectedAmount === "number" ? { amount: params.expectedAmount } : {}),
          ...(params.expectedCurrency ? { currency: params.expectedCurrency } : {}),
          ...(updated.transactionRef ? { transactionRef: updated.transactionRef } : {}),
        };
        pushAudit(next, {
          type: "webhook_verified",
          bookingId: updated.bookingId,
          orderId: updated.orderId,
          amount: updated.amount,
          currency: updated.currency,
          provider: params.provider,
          status: effectiveStatus,
          details: `Вебхук підтверджено (${params.provider}), статус: ${effectiveStatus}, ref: ${updated.transactionRef ?? ""}`,
        });
        await saveSnapshotAtomically(next);
        return { ok: true, duplicate: false, order: structuredClone(updated) };
      });
    },

    async updateOrderStatusAtomic(orderId, patch): Promise<PaymentOrderRecord | null> {
      return runExclusive(async () => {
        const snap = await loadSnapshotFromDisk();
        const existing = snap.orders[orderId];
        if (!existing) return null;
        const nextStatus =
          patch.status && canTransitionPaymentStatus(existing.status, patch.status)
            ? patch.status
            : existing.status;
        const next = cloneSnapshot(snap);
        const updated: PaymentOrderRecord = {
          ...existing,
          ...patch,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        };
        next.orders[orderId] = updated;
        pushAudit(next, {
          type: "status_checked",
          bookingId: updated.bookingId,
          orderId: updated.orderId,
          amount: updated.amount,
          currency: updated.currency,
          provider: updated.provider,
          status: updated.status,
          details: `Оновлення статусу замовлення (${updated.provider}): ${existing.status} → ${updated.status}`,
        });
        await saveSnapshotAtomically(next);
        return structuredClone(updated);
      });
    },

    async recordRefundAtomic(bookingId, factory, opts) {
      return runExclusive(async () => {
        const snap = await loadSnapshotFromDisk();
        const existingOrder =
          (opts?.orderId ? snap.orders[opts.orderId] : undefined) ??
          selectPrimaryOrderForBooking(snap.orders, bookingId);

        const refundStorageKey = opts?.refundIdempotencyKey
          ? `${bookingId}:${opts.refundIdempotencyKey}`
          : bookingId;

        const existingRefund = snap.refunds[refundStorageKey];
        if (existingRefund) {
          return {
            refund: structuredClone(existingRefund),
            duplicate: true,
            order: existingOrder ? structuredClone(existingOrder) : null,
          };
        }

        // If full refund already exists and no partial-refund idempotency key was provided, return duplicate
        if (!opts?.refundIdempotencyKey && snap.refunds[bookingId]) {
          return {
            refund: structuredClone(snap.refunds[bookingId]),
            duplicate: true,
            order: existingOrder ? structuredClone(existingOrder) : null,
          };
        }

        const refund = factory(existingOrder);
        const next = cloneSnapshot(snap);
        next.refunds[refundStorageKey] = refund;
        if (!next.refunds[bookingId]) {
          next.refunds[bookingId] = refund;
        }

        let updatedOrder: PaymentOrderRecord | null = existingOrder;
        if (existingOrder) {
          const prevRefunded = existingOrder.refundedTotal ?? existingOrder.refundAmount ?? 0;
          const cumulativeRefunded = Math.min(existingOrder.amount, prevRefunded + refund.amount);
          const nextStatus: PaymentOrderStatus =
            cumulativeRefunded >= existingOrder.amount && cumulativeRefunded > 0
              ? "refunded"
              : cumulativeRefunded > 0
                ? "partial_refund"
                : "cancelled";

          const prevHistory = Array.isArray(existingOrder.refundHistory)
            ? existingOrder.refundHistory
            : [];

          updatedOrder = {
            ...existingOrder,
            status: canTransitionPaymentStatus(existingOrder.status, nextStatus)
              ? nextStatus
              : existingOrder.status,
            refundAmount: cumulativeRefunded,
            refundedTotal: cumulativeRefunded,
            refundReason: refund.reason,
            refundRef: refund.refundRef,
            refundHistory: [...prevHistory, refund],
            updatedAt: new Date().toISOString(),
          };
          next.orders[existingOrder.orderId] = updatedOrder;
        }

        pushAudit(next, {
          type: "refund_recorded",
          bookingId,
          ...(existingOrder ? { orderId: existingOrder.orderId } : {}),
          amount: refund.amount,
          currency: refund.currency,
          provider: refund.provider,
          status: refund.status,
          details: `Повернення ${refund.amount} ${refund.currency} (${refund.refundPercent}%), ref: ${refund.refundRef || "N/A"}`,
        });

        await saveSnapshotAtomically(next);
        return {
          refund: structuredClone(refund),
          duplicate: false,
          order: updatedOrder ? structuredClone(updatedOrder) : null,
        };
      });
    },

    async purgeTestOrders(): Promise<{ ordersRemoved: number }> {
      return runExclusive(async () => {
        const snap = await loadSnapshotFromDisk();
        const next = cloneSnapshot(snap);
        const testOrderIds = new Set<string>();
        const testBookingIds = new Set<string>();
        for (const [id, ord] of Object.entries(next.orders)) {
          if (ord.isTest || id.startsWith("TEST-ORD-")) {
            testOrderIds.add(id);
            testBookingIds.add(ord.bookingId);
            delete next.orders[id];
          }
        }
        for (const [k, oid] of Object.entries(next.idempotencyKeys)) {
          if (testOrderIds.has(oid)) delete next.idempotencyKeys[k];
        }
        for (const [evId, ev] of Object.entries(next.webhookEvents)) {
          if (testOrderIds.has(ev.orderId)) delete next.webhookEvents[evId];
        }
        for (const [rk, rf] of Object.entries(next.refunds)) {
          if (testBookingIds.has(rf.bookingId) || (rf.orderId && testOrderIds.has(rf.orderId))) {
            delete next.refunds[rk];
          }
        }
        if (testOrderIds.size > 0) {
          await saveSnapshotAtomically(next);
        }
        return { ordersRemoved: testOrderIds.size };
      });
    },

    async resetForTests(): Promise<void> {
      return runExclusive(async () => {
        recoveredFromBackup = false;
        await rm(filePath, { force: true });
        await rm(backupPath, { force: true });
      });
    },
  };
}

interface PaymentRowMeta {
  listingTitle?: string;
  listingCategory?: string;
  travelerEmail?: string;
  checkoutUrl?: string;
  invoiceUrl?: string;
  refundHistory?: RefundRecord[];
  providerFields?: Record<string, string>;
}

function mapSupabaseRowToOrder(row: Record<string, unknown>): PaymentOrderRecord {
  const payload =
    row["provider_payload"] && typeof row["provider_payload"] === "object"
      ? (row["provider_payload"] as Record<string, unknown>)
      : {};
  const meta =
    payload["__meta"] && typeof payload["__meta"] === "object"
      ? (payload["__meta"] as PaymentRowMeta)
      : {};
  const providerFields =
    meta.providerFields && typeof meta.providerFields === "object"
      ? meta.providerFields
      : undefined;

  const orderId = String(row["order_id"] ?? row["id"] ?? "");
  const statusRaw = String(row["status"] ?? "pending");
  const status: PaymentOrderStatus =
    statusRaw === "success"
      ? "paid"
      : statusRaw === "paid" ||
          statusRaw === "failed" ||
          statusRaw === "partial_refund" ||
          statusRaw === "refunded" ||
          statusRaw === "cancelled"
        ? statusRaw
        : "pending";
  const refundAmount = Number(row["refund_amount"] ?? 0);

  return {
    orderId,
    idempotencyKey: String(row["idempotency_key"] ?? `pay:${String(row["booking_id"] ?? "")}`),
    bookingId: String(row["booking_id"] ?? ""),
    listingId: String(row["listing_id"] ?? ""),
    listingTitle: meta.listingTitle || "Об'єкт ROVVELA",
    ...(meta.listingCategory ? { listingCategory: meta.listingCategory } : {}),
    ...(row["host_id"] ? { hostId: String(row["host_id"]) } : {}),
    ...(row["host_auth_uid"] ? { hostUid: String(row["host_auth_uid"]) } : {}),
    travelerName: String(row["party"] ?? "Мандрівник"),
    travelerEmail: meta.travelerEmail ?? "",
    amount: Number(row["amount"] ?? 0),
    ...(row["commission_pct"] !== null && row["commission_pct"] !== undefined
      ? { commissionPct: Number(row["commission_pct"]) }
      : {}),
    commission: Number(row["commission_amount"] ?? 0),
    ...(row["provider_fee_pct"] !== null && row["provider_fee_pct"] !== undefined
      ? { providerFeePct: Number(row["provider_fee_pct"]) }
      : {}),
    providerFee: Number(row["provider_fee"] ?? 0),
    netPlatformRevenue: Number(row["net_platform_revenue"] ?? 0),
    hostAmount: Number(row["host_amount"] ?? 0),
    currency:
      row["currency"] === "EUR" || row["currency"] === "USD" ? (row["currency"] as Currency) : "UAH",
    provider:
      row["provider"] === "wayforpay" || row["provider"] === "liqpay"
        ? (row["provider"] as ConfiguredPaymentProvider)
        : "test_sandbox",
    mode: row["mode"] === "live" ? "live" : "test",
    status,
    createdAt: String(row["created_at"] ?? new Date().toISOString()),
    updatedAt: String(row["updated_at"] ?? new Date().toISOString()),
    checkoutUrl: meta.checkoutUrl || `/pay/${orderId}`,
    ...(meta.invoiceUrl ? { invoiceUrl: meta.invoiceUrl } : {}),
    webhookVerified: Boolean(row["webhook_verified"]),
    ...(row["transaction_ref"] ? { transactionRef: String(row["transaction_ref"]) } : {}),
    ...(refundAmount > 0 ? { refundAmount, refundedTotal: refundAmount } : {}),
    ...(row["refund_reason"] ? { refundReason: String(row["refund_reason"]) } : {}),
    ...(row["refund_ref"] ? { refundRef: String(row["refund_ref"]) } : {}),
    ...(Array.isArray(meta.refundHistory) ? { refundHistory: meta.refundHistory } : {}),
    ...(providerFields ? { providerPayload: providerFields } : {}),
    ...(row["is_test"] ? { isTest: true } : {}),
  };
}

function buildProviderPayloadColumn(order: PaymentOrderRecord): Record<string, unknown> {
  const meta: PaymentRowMeta = {
    listingTitle: order.listingTitle,
    travelerEmail: order.travelerEmail,
    checkoutUrl: order.checkoutUrl,
    refundHistory: order.refundHistory ?? [],
    ...(order.listingCategory ? { listingCategory: order.listingCategory } : {}),
    ...(order.invoiceUrl ? { invoiceUrl: order.invoiceUrl } : {}),
    ...(order.providerPayload ? { providerFields: order.providerPayload } : {}),
  };
  return { __meta: meta };
}

function mapAuditTypeToTxType(
  type: FinancialAuditEvent["type"],
): "order_created" | "webhook_verified" | "status_checked" | "refund_recorded" | "payout_dispatched" | "error" {
  if (
    type === "order_created" ||
    type === "webhook_verified" ||
    type === "status_checked" ||
    type === "refund_recorded" ||
    type === "payout_dispatched"
  ) {
    return type;
  }
  return "error";
}

export function createSupabasePaymentStore(): PaymentStore {
  const admin = () => {
    const client = getSupabaseAdmin();
    if (!client) {
      throw new Error("Supabase server client is not configured");
    }
    return client;
  };

  const insertTx = async (
    event: Omit<FinancialAuditEvent, "id" | "at">,
    extra?: { eventId?: string; paymentId?: string; providerRef?: string; rawPayload?: Record<string, unknown> },
  ): Promise<void> => {
    const sb = admin();
    await sb.from("payment_transactions").insert({
      payment_id: extra?.paymentId ?? event.orderId ?? null,
      order_id: event.orderId ?? null,
      booking_id: event.bookingId ?? null,
      event_id: extra?.eventId ?? null,
      tx_type: mapAuditTypeToTxType(event.type),
      provider: event.provider ?? "test_sandbox",
      amount: typeof event.amount === "number" ? event.amount : null,
      currency: event.currency ?? "UAH",
      status: event.status,
      provider_ref: extra?.providerRef ?? null,
      details: event.details,
      raw_payload: {
        auditType: event.type,
        ...(extra?.rawPayload ?? {}),
      },
    });
  };

  const findOrderById = async (orderId: string): Promise<PaymentOrderRecord | null> => {
    const sb = admin();
    const { data, error } = await sb
      .from("payments")
      .select("*")
      .eq("order_id", orderId)
      .maybeSingle();
    if (error || !data) return null;
    return mapSupabaseRowToOrder(data as Record<string, unknown>);
  };

  const findPrimaryOrderForBooking = async (bookingId: string): Promise<PaymentOrderRecord | null> => {
    const sb = admin();
    const { data, error } = await sb
      .from("payments")
      .select("*")
      .eq("booking_id", bookingId)
      .eq("payment_type", "payment");
    if (error || !data || data.length === 0) return null;
    const map: Record<string, PaymentOrderRecord> = {};
    for (const row of data as Record<string, unknown>[]) {
      const order = mapSupabaseRowToOrder(row);
      map[order.orderId] = order;
    }
    return selectPrimaryOrderForBooking(map, bookingId);
  };

  return {
    getMeta(): PaymentStoreMeta {
      return {
        persistent: true,
        engine: "supabase_postgres",
        supabaseConfigured: true,
        supabaseTable: "payments",
        survivesServerRestart: true,
        backupEnabled: true,
        checksumVerified: true,
        recoveredFromBackup: false,
        storePath: "supabase://public.payments",
      };
    },

    async getOrder(orderId: string): Promise<PaymentOrderRecord | null> {
      return findOrderById(orderId);
    },

    async getOrderByBooking(bookingId: string): Promise<PaymentOrderRecord | null> {
      return findPrimaryOrderForBooking(bookingId);
    },

    async getRefundByBooking(bookingId: string, refundKey?: string): Promise<RefundRecord | null> {
      const sb = admin();
      const eventId = refundKey ? `refund:${bookingId}:${refundKey}` : `refund:${bookingId}`;
      const { data } = await sb
        .from("payment_transactions")
        .select("*")
        .eq("event_id", eventId)
        .maybeSingle();
      if (!data) return null;
      const raw = (data as Record<string, unknown>)["raw_payload"] as Record<string, unknown> | undefined;
      if (raw && raw["refund"] && typeof raw["refund"] === "object") {
        return raw["refund"] as RefundRecord;
      }
      return null;
    },

    async listOrders(): Promise<PaymentOrderRecord[]> {
      const sb = admin();
      const { data, error } = await sb
        .from("payments")
        .select("*")
        .eq("payment_type", "payment")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error || !data) return [];
      return (data as Record<string, unknown>[]).map(mapSupabaseRowToOrder);
    },

    async listAuditEvents(limitCount = 100): Promise<FinancialAuditEvent[]> {
      const sb = admin();
      const { data, error } = await sb
        .from("payment_transactions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(Math.max(1, Math.min(500, limitCount)));
      if (error || !data) return [];
      return (data as Record<string, unknown>[]).map((row) => {
        const raw = (row["raw_payload"] as Record<string, unknown> | undefined) ?? {};
        const auditType =
          typeof raw["auditType"] === "string"
            ? (raw["auditType"] as FinancialAuditEvent["type"])
            : (String(row["tx_type"] ?? "status_checked") as FinancialAuditEvent["type"]);
        return {
          id: String(row["id"] ?? ""),
          at: String(row["created_at"] ?? new Date().toISOString()),
          type: auditType,
          ...(row["booking_id"] ? { bookingId: String(row["booking_id"]) } : {}),
          ...(row["order_id"] ? { orderId: String(row["order_id"]) } : {}),
          ...(row["amount"] !== null && row["amount"] !== undefined ? { amount: Number(row["amount"]) } : {}),
          ...(row["currency"] ? { currency: String(row["currency"]) } : {}),
          ...(row["provider"] ? { provider: String(row["provider"]) } : {}),
          status: String(row["status"] ?? ""),
          details: String(row["details"] ?? ""),
        };
      });
    },

    async appendAuditEvent(event): Promise<void> {
      try {
        await insertTx(event);
      } catch {
        // Non-blocking audit insert
      }
    },

    async createOrderAtomic(idempotencyKey, factory) {
      const sb = admin();
      const { data: existingByKey } = await sb
        .from("payments")
        .select("*")
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();
      if (existingByKey) {
        return {
          order: mapSupabaseRowToOrder(existingByKey as Record<string, unknown>),
          idempotentHit: true,
        };
      }

      const fresh = factory();

      const { data: paidRows } = await sb
        .from("payments")
        .select("*")
        .eq("booking_id", fresh.bookingId)
        .eq("payment_type", "payment")
        .in("status", ["paid", "partial_refund"])
        .limit(1);
      if (paidRows && paidRows.length > 0) {
        return {
          order: mapSupabaseRowToOrder(paidRows[0] as Record<string, unknown>),
          idempotentHit: true,
          alreadyPaid: true,
        };
      }

      const { error } = await sb.from("payments").insert({
        id: fresh.orderId,
        order_id: fresh.orderId,
        idempotency_key: idempotencyKey,
        booking_id: fresh.bookingId,
        listing_id: fresh.listingId || null,
        host_id: fresh.hostId || null,
        payment_type: "payment",
        amount: fresh.amount,
        commission_pct: fresh.commissionPct ?? null,
        commission_amount: fresh.commission,
        provider_fee_pct: fresh.providerFeePct ?? null,
        provider_fee: fresh.providerFee ?? 0,
        host_amount: fresh.hostAmount,
        net_platform_revenue: fresh.netPlatformRevenue ?? fresh.commission,
        currency: fresh.currency,
        provider: fresh.provider,
        mode: fresh.mode,
        status: fresh.status,
        party: fresh.travelerName,
        webhook_verified: false,
        is_test: Boolean(fresh.isTest),
        provider_payload: buildProviderPayloadColumn(fresh),
      });

      if (error) {
        // Handle unique conflict on concurrent idempotency_key race
        const { data: raced } = await sb
          .from("payments")
          .select("*")
          .eq("idempotency_key", idempotencyKey)
          .maybeSingle();
        if (raced) {
          return {
            order: mapSupabaseRowToOrder(raced as Record<string, unknown>),
            idempotentHit: true,
          };
        }
        throw new Error(error.message);
      }

      await insertTx(
        {
          type: "order_created",
          bookingId: fresh.bookingId,
          orderId: fresh.orderId,
          amount: fresh.amount,
          currency: fresh.currency,
          provider: fresh.provider,
          status: fresh.status,
          details: `Створено платіжну сесію (${fresh.provider}/${fresh.mode}), комісія ${fresh.commissionPct ?? 10}% (${fresh.commission} ${fresh.currency})`,
        },
        { paymentId: fresh.orderId },
      );

      return { order: fresh, idempotentHit: false };
    },

    async applyWebhookEventAtomic(params) {
      const sb = admin();
      const { data: existingEvent } = await sb
        .from("payment_transactions")
        .select("id")
        .eq("event_id", params.eventId)
        .maybeSingle();
      if (existingEvent) {
        const order = await findOrderById(params.orderId);
        return { ok: true, duplicate: true, order };
      }

      const order = await findOrderById(params.orderId);
      if (!order) {
        return { ok: false, code: 404, error: "Замовлення не знайдено" };
      }

      if (
        typeof params.expectedAmount === "number" &&
        Math.abs(params.expectedAmount - order.amount) > 0.009
      ) {
        return {
          ok: false,
          code: 400,
          error: "Сума у вебхуку не відповідає сумі замовлення",
        };
      }

      if (
        params.expectedCurrency &&
        params.expectedCurrency.toUpperCase() !== order.currency.toUpperCase()
      ) {
        return {
          ok: false,
          code: 400,
          error: "Валюта у вебхуку не відповідає валюті замовлення",
        };
      }

      const effectiveStatus = canTransitionPaymentStatus(order.status, params.nextStatus)
        ? params.nextStatus
        : order.status;
      const transactionRef =
        params.transactionRef || order.transactionRef || `WH-${Date.now().toString(36).toUpperCase()}`;

      // Record unique event_id first so concurrent duplicate deliveries deduplicate cleanly
      const { error: txErr } = await sb.from("payment_transactions").insert({
        payment_id: order.orderId,
        order_id: order.orderId,
        booking_id: order.bookingId,
        event_id: params.eventId,
        tx_type: "webhook_verified",
        provider: params.provider,
        amount: order.amount,
        currency: order.currency,
        status: effectiveStatus,
        provider_ref: transactionRef,
        details: `Вебхук підтверджено (${params.provider}), статус: ${effectiveStatus}, ref: ${transactionRef}`,
        raw_payload: {
          auditType: "webhook_verified",
          expectedAmount: params.expectedAmount,
          expectedCurrency: params.expectedCurrency,
        },
      });
      if (txErr && txErr.code === "23505") {
        return { ok: true, duplicate: true, order };
      }

      const nowIso = new Date().toISOString();
      await sb
        .from("payments")
        .update({
          status: effectiveStatus,
          webhook_verified: true,
          transaction_ref: transactionRef,
          updated_at: nowIso,
        })
        .eq("order_id", order.orderId);

      const updated: PaymentOrderRecord = {
        ...order,
        status: effectiveStatus,
        webhookVerified: true,
        transactionRef,
        updatedAt: nowIso,
      };
      return { ok: true, duplicate: false, order: updated };
    },

    async updateOrderStatusAtomic(orderId, patch) {
      const sb = admin();
      const existing = await findOrderById(orderId);
      if (!existing) return null;
      const nextStatus =
        patch.status && canTransitionPaymentStatus(existing.status, patch.status)
          ? patch.status
          : existing.status;
      const updated: PaymentOrderRecord = {
        ...existing,
        ...patch,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      };
      await sb
        .from("payments")
        .update({
          status: updated.status,
          webhook_verified: updated.webhookVerified,
          transaction_ref: updated.transactionRef ?? null,
          refund_amount: updated.refundedTotal ?? updated.refundAmount ?? 0,
          refund_reason: updated.refundReason ?? null,
          refund_ref: updated.refundRef ?? null,
          provider_payload: buildProviderPayloadColumn(updated),
          updated_at: updated.updatedAt,
        })
        .eq("order_id", orderId);

      await insertTx(
        {
          type: "status_checked",
          bookingId: updated.bookingId,
          orderId: updated.orderId,
          amount: updated.amount,
          currency: updated.currency,
          provider: updated.provider,
          status: updated.status,
          details: `Оновлення статусу замовлення (${updated.provider}): ${existing.status} → ${updated.status}`,
        },
        { paymentId: updated.orderId },
      );

      return updated;
    },

    async recordRefundAtomic(bookingId, factory, opts) {
      const sb = admin();
      const existingOrder =
        (opts?.orderId ? await findOrderById(opts.orderId) : null) ??
        (await findPrimaryOrderForBooking(bookingId));

      const eventId = opts?.refundIdempotencyKey
        ? `refund:${bookingId}:${opts.refundIdempotencyKey}`
        : `refund:${bookingId}`;

      const { data: existingTx } = await sb
        .from("payment_transactions")
        .select("*")
        .eq("event_id", eventId)
        .maybeSingle();
      if (existingTx) {
        const raw = (existingTx as Record<string, unknown>)["raw_payload"] as Record<string, unknown> | undefined;
        if (raw?.["refund"]) {
          return {
            refund: raw["refund"] as RefundRecord,
            duplicate: true,
            order: existingOrder,
          };
        }
      }

      const refund = factory(existingOrder);
      let updatedOrder: PaymentOrderRecord | null = existingOrder;
      if (existingOrder) {
        const prevRefunded = existingOrder.refundedTotal ?? existingOrder.refundAmount ?? 0;
        const cumulativeRefunded = Math.min(existingOrder.amount, prevRefunded + refund.amount);
        const nextStatus: PaymentOrderStatus =
          cumulativeRefunded >= existingOrder.amount && cumulativeRefunded > 0
            ? "refunded"
            : cumulativeRefunded > 0
              ? "partial_refund"
              : "cancelled";
        const prevHistory = Array.isArray(existingOrder.refundHistory)
          ? existingOrder.refundHistory
          : [];
        updatedOrder = {
          ...existingOrder,
          status: canTransitionPaymentStatus(existingOrder.status, nextStatus)
            ? nextStatus
            : existingOrder.status,
          refundAmount: cumulativeRefunded,
          refundedTotal: cumulativeRefunded,
          refundReason: refund.reason,
          refundRef: refund.refundRef,
          refundHistory: [...prevHistory, refund],
          updatedAt: new Date().toISOString(),
        };
        await sb
          .from("payments")
          .update({
            status: updatedOrder.status,
            refund_amount: cumulativeRefunded,
            refund_reason: refund.reason,
            refund_ref: refund.refundRef,
            provider_payload: buildProviderPayloadColumn(updatedOrder),
            updated_at: updatedOrder.updatedAt,
          })
          .eq("order_id", existingOrder.orderId);
      }

      await insertTx(
        {
          type: "refund_recorded",
          bookingId,
          ...(existingOrder ? { orderId: existingOrder.orderId } : {}),
          amount: refund.amount,
          currency: refund.currency,
          provider: refund.provider,
          status: refund.status,
          details: `Повернення ${refund.amount} ${refund.currency} (${refund.refundPercent}%), ref: ${refund.refundRef || "N/A"}`,
        },
        {
          eventId,
          ...(existingOrder ? { paymentId: existingOrder.orderId } : {}),
          providerRef: refund.refundRef,
          rawPayload: { refund },
        },
      );

      return { refund, duplicate: false, order: updatedOrder };
    },

    async purgeTestOrders(): Promise<{ ordersRemoved: number }> {
      const sb = admin();
      const { data } = await sb.from("payments").delete().eq("is_test", true).select("id");
      return { ordersRemoved: Array.isArray(data) ? data.length : 0 };
    },

    async resetForTests(): Promise<void> {
      // No-op in production Supabase store (tests always use createPaymentStore with tmp path)
    },
  };
}

let activeStore: PaymentStore | null = null;
let activeStoreKey: string | null = null;
let testStoreOverride: PaymentStore | null = null;

export function getPaymentStore(): PaymentStore {
  if (testStoreOverride) return testStoreOverride;

  if (isSupabaseServerConfigured()) {
    if (!activeStore || activeStoreKey !== "supabase") {
      activeStore = createSupabasePaymentStore();
      activeStoreKey = "supabase";
    }
    return activeStore;
  }

  const configuredPath =
    process.env["ROVELA_PAYMENT_STORE_PATH"]?.trim() ||
    path.resolve(process.cwd(), ".rovela-data", "payment-store.json");
  if (!activeStore || activeStoreKey !== configuredPath) {
    activeStore = createPaymentStore(configuredPath);
    activeStoreKey = configuredPath;
  }
  return activeStore;
}

export function setPaymentStoreForTests(store: PaymentStore | null): void {
  testStoreOverride = store;
}
