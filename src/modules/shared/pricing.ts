import { addDays, nightsBetween, toISODate } from "./format";
import type {
  Booking,
  Cancellation,
  CategoryId,
  CommissionEntry,
  CommissionPayment,
  Listing,
  Payment,
  PayoutRequest,
  Settings,
  User,
} from "./types";

export const DEFAULT_COMMISSION_PCT = 10;
export const DEFAULT_PROVIDER_FEE_PCT = 2;

export interface PriceBreakdown {
  nights: number;
  base: number;
  extraGuests: number;
  total: number;
  /** Effective commission rate (%) applied to this booking */
  commissionPct: number;
  /** platform commission, taken out of the total (not added on top) */
  commission: number;
  /** Acquiring / payment provider fee rate (%) */
  providerFeePct: number;
  /** Acquiring / payment provider fee amount */
  providerFee: number;
  /** Host net payout amount (total - commission) */
  payout: number;
  /** Net platform revenue after payment provider fee (commission - providerFee) */
  netPlatformRevenue: number;
}

export interface RefundQuote {
  cancellation: Cancellation;
  daysUntilCheckIn: number;
  refundPercent: number;
  refundAmount: number;
  retainedAmount: number;
  reason: string;
}

export interface HostFinancialSummary {
  grossTurnover: number;
  platformCommission: number;
  hostNetEarned: number;
  availableBalance: number;
  pendingBalance: number;
  requestedPayouts: number;
  paidOutTotal: number;
  refundedTotal: number;
  cancelledCount: number;
}

export interface ControlFinancialMetrics {
  totalPaymentsGross: number;
  successfulPaymentsCount: number;
  failedPaymentsCount: number;
  platformCommission: number;
  providerFees: number;
  owedToHosts: number;
  paidOutToHosts: number;
  pendingPayouts: number;
  refundsTotal: number;
  netPlatformResult: number;
}

export interface FinancialFilterParams {
  fromDate?: string;
  toDate?: string;
  hostId?: string;
  bookingId?: string;
  status?: string;
}

type Priced = Pick<Listing, "price" | "seasonal" | "includedGuests" | "extraGuestFee">;

/**
 * Resolves effective ROVVELA commission percentage with strict precedence:
 * 1. Listing-specific override (`listing.commissionOverridePct`)
 * 2. Individual host override (`host.commissionOverridePct`)
 * 3. Category override (`settings.categoryCommissions[listing.category]`)
 * 4. Platform-wide setting (`settings.commissionPct`)
 * 5. Fallback default (10%)
 */
export function resolveEffectiveCommissionPct(
  settings?: Pick<Settings, "commissionPct" | "categoryCommissions"> | null,
  listing?: Pick<Listing, "category" | "commissionOverridePct"> | null,
  host?: Pick<User, "commissionOverridePct"> | null,
): number {
  if (
    listing &&
    typeof listing.commissionOverridePct === "number" &&
    Number.isFinite(listing.commissionOverridePct)
  ) {
    return clampPercent(listing.commissionOverridePct, 0, 50);
  }
  if (
    host &&
    typeof host.commissionOverridePct === "number" &&
    Number.isFinite(host.commissionOverridePct)
  ) {
    return clampPercent(host.commissionOverridePct, 0, 50);
  }
  const catRate =
    listing?.category && settings?.categoryCommissions
      ? settings.categoryCommissions[listing.category]
      : undefined;
  if (typeof catRate === "number" && Number.isFinite(catRate)) {
    return clampPercent(catRate, 0, 50);
  }
  if (settings && typeof settings.commissionPct === "number" && Number.isFinite(settings.commissionPct)) {
    return clampPercent(settings.commissionPct, 0, 50);
  }
  return DEFAULT_COMMISSION_PCT;
}

export function resolveProviderFeePct(
  settings?: Pick<Settings, "providerFeePct"> | null,
): number {
  if (settings && typeof settings.providerFeePct === "number" && Number.isFinite(settings.providerFeePct)) {
    return clampPercent(settings.providerFeePct, 0, 15);
  }
  return DEFAULT_PROVIDER_FEE_PCT;
}

function clampPercent(value: number, min: number, max: number): number {
  const clamped = Math.min(max, Math.max(min, value));
  return Math.round(clamped * 100) / 100;
}

/**
 * Nightly price for a date:
 * When multiple seasonal/custom rules cover the same date, the most specific
 * (shortest span — e.g. single-day price) takes precedence; ties prefer the latest entry.
 */
export function priceForDate(listing: Pick<Listing, "price" | "seasonal">, date: string): number {
  let best: { price: number; span: number; idx: number } | null = null;
  for (let i = 0; i < listing.seasonal.length; i += 1) {
    const s = listing.seasonal[i]!;
    if (s.from <= date && date <= s.to) {
      const span = Math.max(0, nightsBetween(s.from, s.to));
      if (!best || span < best.span || (span === best.span && i > best.idx)) {
        best = { price: s.price, span, idx: i };
      }
    }
  }
  return best ? best.price : listing.price;
}

export function calcFinancialBreakdown(
  total: number,
  commissionPct = DEFAULT_COMMISSION_PCT,
  providerFeePct = DEFAULT_PROVIDER_FEE_PCT,
): {
  total: number;
  commissionPct: number;
  commission: number;
  providerFeePct: number;
  providerFee: number;
  payout: number;
  netPlatformRevenue: number;
} {
  const safeTotal = Math.max(0, Math.round(total));
  const safeCommPct = clampPercent(commissionPct, 0, 50);
  const safeProviderPct = clampPercent(providerFeePct, 0, 15);
  const commission = Math.round((safeTotal * safeCommPct) / 100);
  const providerFee = Math.round((safeTotal * safeProviderPct) / 100);
  const payout = Math.max(0, safeTotal - commission);
  const netPlatformRevenue = commission - providerFee;
  return {
    total: safeTotal,
    commissionPct: safeCommPct,
    commission,
    providerFeePct: safeProviderPct,
    providerFee,
    payout,
    netPlatformRevenue,
  };
}

export function calcPrice(
  listing: Priced,
  from: string,
  to: string,
  guests: number,
  commissionPct = DEFAULT_COMMISSION_PCT,
  providerFeePct = DEFAULT_PROVIDER_FEE_PCT,
): PriceBreakdown {
  const nights = nightsBetween(from, to);
  let base = 0;
  for (let i = 0; i < nights; i++) base += priceForDate(listing, addDays(from, i));
  const extra = Math.max(0, guests - listing.includedGuests);
  const extraGuests = extra * listing.extraGuestFee * nights;
  const total = base + extraGuests;
  const fin = calcFinancialBreakdown(total, commissionPct, providerFeePct);
  return {
    nights,
    base,
    extraGuests,
    ...fin,
  };
}

/** Policy-based refund calculation used by both UI preview and server refund API. */
export function calcRefundQuote(
  total: number,
  cancellation: Cancellation,
  checkInDate: string,
  nowDate = toISODate(new Date()),
  initiator: "traveler" | "host" | "admin" = "traveler",
): RefundQuote {
  const daysUntilCheckIn = nightsBetween(nowDate, checkInDate);
  if (initiator === "host" || initiator === "admin") {
    return {
      cancellation,
      daysUntilCheckIn,
      refundPercent: 100,
      refundAmount: Math.max(0, Math.round(total)),
      retainedAmount: 0,
      reason: "Повне повернення (100%) при скасуванні з боку власника або адміністратора.",
    };
  }

  let refundPercent = 0;
  let reason = "";
  if (cancellation === "flexible") {
    if (daysUntilCheckIn >= 1) {
      refundPercent = 100;
      reason = "Гнучка політика: 100% повернення при скасуванні щонайменше за 1 добу до заїзду.";
    } else {
      refundPercent = 50;
      reason = "Гнучка політика: 50% повернення у день заїзду.";
    }
  } else if (cancellation === "moderate") {
    if (daysUntilCheckIn >= 5) {
      refundPercent = 100;
      reason = "Помірна політика: 100% повернення при скасуванні за 5+ діб до заїзду.";
    } else if (daysUntilCheckIn >= 1) {
      refundPercent = 50;
      reason = "Помірна політика: 50% повернення за 1–4 доби до заїзду.";
    } else {
      refundPercent = 0;
      reason = "Помірна політика: без повернення у день заїзду.";
    }
  } else {
    if (daysUntilCheckIn >= 14) {
      refundPercent = 100;
      reason = "Сувора політика: 100% повернення при скасуванні за 14+ діб до заїзду.";
    } else if (daysUntilCheckIn >= 7) {
      refundPercent = 50;
      reason = "Сувора політика: 50% повернення за 7–13 діб до заїзду.";
    } else {
      refundPercent = 0;
      reason = "Сувора політика: без повернення менше ніж за 7 діб до заїзду.";
    }
  }

  const refundAmount = Math.round((Math.max(0, total) * refundPercent) / 100);
  return {
    cancellation,
    daysUntilCheckIn,
    refundPercent,
    refundAmount,
    retainedAmount: Math.max(0, Math.round(total) - refundAmount),
    reason,
  };
}

/** Computes transparent host financial balances from real bookings, payments, and payout requests. */
export function calcHostBalances(
  hostBookings: Booking[],
  hostPayments: Payment[],
  hostPayoutRequests: PayoutRequest[],
): HostFinancialSummary {
  const liveBookings = hostBookings.filter((b) => !b.isTest);
  const liveBookingIdSet = new Set(liveBookings.map((b) => b.id));
  const livePayments = hostPayments.filter(
    (p) => !p.isTest && (liveBookingIdSet.size === 0 || liveBookingIdSet.has(p.bookingId)),
  );
  const paidBookingIds = new Set(
    livePayments
      .filter((p) => p.type === "payment" && p.status === "success")
      .map((p) => p.bookingId),
  );
  const refundByBooking = new Map<string, number>();
  for (const p of livePayments) {
    if (p.type === "refund" && p.status !== "failed") {
      refundByBooking.set(p.bookingId, (refundByBooking.get(p.bookingId) ?? 0) + p.amount);
    }
  }

  let grossTurnover = 0;
  let platformCommission = 0;
  let completedNet = 0;
  let pendingBalance = 0;
  let cancelledCount = 0;

  for (const b of liveBookings) {
    if (b.status === "cancelled") {
      cancelledCount += 1;
    }
    const isPaid =
      b.paymentStatus === "paid" ||
      b.paymentStatus === "partial_refund" ||
      paidBookingIds.has(b.id);
    const refundedForBooking = Math.max(
      typeof b.refundAmount === "number" ? b.refundAmount : 0,
      refundByBooking.get(b.id) ?? 0,
    );

    const isFullyRefunded =
      b.paymentStatus === "refunded" || (refundedForBooking > 0 && refundedForBooking >= b.total);
    if (isFullyRefunded) continue;

    // Handle partial refunds proportionally: retained portion still splits commission & host share
    if (b.status === "cancelled" || refundedForBooking > 0) {
      if (!isPaid || refundedForBooking >= b.total) continue;
      // If cancelled without partial retention recorded (legacy full cancel), skip
      if (b.status === "cancelled" && refundedForBooking === 0 && b.paymentStatus !== "partial_refund") {
        continue;
      }
      const retainedGross = Math.max(0, b.total - refundedForBooking);
      const effCommPct = b.commissionPct ?? (b.total > 0 ? (b.commission / b.total) * 100 : DEFAULT_COMMISSION_PCT);
      const retainedCommission = Math.round((retainedGross * effCommPct) / 100);
      const retainedNet = Math.max(0, retainedGross - retainedCommission);
      grossTurnover += retainedGross;
      platformCommission += retainedCommission;
      if (b.status === "completed" || b.status === "cancelled") {
        completedNet += retainedNet;
      } else {
        pendingBalance += retainedNet;
      }
      continue;
    }

    if (b.status === "awaiting_payment" || b.status === "rejected") continue;

    const net = Math.max(0, b.total - b.commission);
    if (b.status === "completed") {
      grossTurnover += b.total;
      platformCommission += b.commission;
      completedNet += net;
    } else if (b.status === "confirmed" || isPaid) {
      grossTurnover += b.total;
      platformCommission += b.commission;
      pendingBalance += net;
    }
  }

  const requestedPayouts = hostPayoutRequests
    .filter((r) => r.status === "requested" || r.status === "approved" || r.status === "processing")
    .reduce((sum, r) => sum + r.amount, 0);

  const paidOutTotal = hostPayoutRequests
    .filter((r) => r.status === "paid")
    .reduce((sum, r) => sum + r.amount, 0);

  const refundedTotal = livePayments
    .filter((p) => p.type === "refund" && p.status !== "failed")
    .reduce((sum, p) => sum + p.amount, 0);

  const availableBalance = Math.max(0, completedNet - requestedPayouts - paidOutTotal);

  return {
    grossTurnover,
    platformCommission,
    hostNetEarned: completedNet + pendingBalance,
    availableBalance,
    pendingBalance,
    requestedPayouts,
    paidOutTotal,
    refundedTotal,
    cancelledCount,
  };
}

/**
 * Computes comprehensive financial KPIs for ROVELA CONTROL.
 * Never counts gross booking volume as ROVELA net revenue:
 * netPlatformResult = platformCommission - providerFees.
 */
export function calcControlFinancialMetrics(
  bookings: Booking[],
  payments: Payment[],
  payoutRequests: PayoutRequest[],
  providerFeePct = DEFAULT_PROVIDER_FEE_PCT,
): ControlFinancialMetrics {
  const liveBookings = bookings.filter((b) => !b.isTest);
  const testBookingIds = new Set(bookings.filter((b) => b.isTest).map((b) => b.id));
  const livePayments = payments.filter((p) => !p.isTest && !testBookingIds.has(p.bookingId));

  const bookingMap = new Map(liveBookings.map((b) => [b.id, b]));
  const successfulPayments = livePayments.filter((p) => p.type === "payment" && p.status === "success");
  const failedPayments = livePayments.filter((p) => p.type === "payment" && p.status === "failed");

  const totalPaymentsGross = successfulPayments.reduce((sum, p) => sum + p.amount, 0);
  const successfulPaymentsCount = successfulPayments.length;
  const failedPaymentsCount =
    failedPayments.length +
    liveBookings.filter(
      (b) =>
        b.paymentStatus === "failed" &&
        !failedPayments.some((p) => p.bookingId === b.id),
    ).length;

  const platformCommission = livePayments
    .filter((p) => p.type === "commission" && p.status === "success")
    .reduce((sum, p) => sum + p.amount, 0);

  const providerFees = successfulPayments.reduce((sum, p) => {
    const b = bookingMap.get(p.bookingId);
    if (b && typeof b.providerFee === "number") {
      return sum + b.providerFee;
    }
    return sum + Math.round((p.amount * providerFeePct) / 100);
  }, 0);

  const refundsTotal = livePayments
    .filter((p) => p.type === "refund" && p.status !== "failed")
    .reduce((sum, p) => sum + p.amount, 0);

  const totalHostPayoutObligations = livePayments
    .filter((p) => p.type === "payout" && p.status !== "failed")
    .reduce((sum, p) => sum + p.amount, 0);

  const paidOutRequests = payoutRequests
    .filter((r) => r.status === "paid")
    .reduce((sum, r) => sum + r.amount, 0);

  const settledLedgerPayouts = livePayments
    .filter((p) => p.type === "payout" && p.status === "success")
    .reduce((sum, p) => sum + p.amount, 0);

  const paidOutToHosts = Math.max(paidOutRequests, settledLedgerPayouts);

  const pendingPayoutRequests = payoutRequests
    .filter((r) => r.status === "requested" || r.status === "approved" || r.status === "processing")
    .reduce((sum, r) => sum + r.amount, 0);

  const pendingLedgerPayouts = livePayments
    .filter((p) => p.type === "payout" && p.status === "pending")
    .reduce((sum, p) => sum + p.amount, 0);

  const owedToHosts = Math.max(0, totalHostPayoutObligations - paidOutRequests);
  const pendingPayouts = Math.max(pendingPayoutRequests, pendingLedgerPayouts);
  const netPlatformResult = platformCommission - providerFees;

  return {
    totalPaymentsGross,
    successfulPaymentsCount,
    failedPaymentsCount,
    platformCommission,
    providerFees,
    owedToHosts,
    paidOutToHosts,
    pendingPayouts,
    refundsTotal,
    netPlatformResult,
  };
}

/** Validates Ukrainian IBAN or 16-digit card + optional OKPO/RNOKPP + recipient name. */
export function validatePayoutRequisites(input: {
  method: "iban" | "card";
  destination: string;
  okpo?: string;
  recipientName: string;
}): string | null {
  const dest = input.destination.replace(/\s+/g, "").toUpperCase();
  const recipient = input.recipientName.trim();
  const okpo = (input.okpo ?? "").replace(/\s+/g, "");

  if (recipient.length < 3 || recipient.length > 120) {
    return "Вкажіть повне ПІБ або назву ФОП отримувача (від 3 символів).";
  }

  if (input.method === "iban") {
    if (!/^UA\d{27}$/.test(dest)) {
      return "Некоректний формат IBAN України: має починатися з UA та містити 29 символів (UA + 27 цифр).";
    }
    if (okpo && !/^\d{8}$|^\d{10}$/.test(okpo)) {
      return "ЄДРПОУ / РНОКПП (ІПН) має містити 8 або 10 цифр.";
    }
  } else {
    const digits = dest.replace(/\D/g, "");
    if (digits.length !== 16) {
      return "Номер банківської картки має містити рівно 16 цифр.";
    }
  }
  return null;
}

/** Safe CSV cell encoder neutralizing spreadsheet formula injection (=, +, -, @, tab, CR). */
function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n;]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/** Builds a UTF-8 BOM CSV string ready for Excel with Ukrainian headers. */
export function buildFinancialReportCsv(
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
): string {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

/** True when any night of the stay falls on a date the owner closed. */
export function hasBlockedNight(blocked: string[], from: string, to: string): boolean {
  const nights = nightsBetween(from, to);
  for (let i = 0; i < nights; i++) if (blocked.includes(addDays(from, i))) return true;
  return false;
}

export interface HostCommissionSummary {
  totalAccrued: number;
  totalPaid: number;
  currentDebt: number;
  overdueDebt: number;
  overdueCount: number;
  nextDueAt: string | null;
  completedStayTurnover: number;
  upcomingCount: number;
  activeStaysCount: number;
  awaitingConfirmationCount: number;
  completedCount: number;
  cancelledCount: number;
  noShowCount: number;
  disputedCount: number;
}

export function calcHostCommissionSummary(
  bookings: Booking[],
  entries: CommissionEntry[],
  referenceIsoDate?: string,
): HostCommissionSummary {
  const nowIso = referenceIsoDate
    ? `${referenceIsoDate.slice(0, 10)}T23:59:59Z`
    : new Date().toISOString();
  const liveBookings = bookings.filter((b) => !b.isTest);
  const liveEntries = entries.filter((e) => !e.isTest);

  let totalAccrued = 0;
  let totalPaid = 0;
  let currentDebt = 0;
  let overdueDebt = 0;
  let overdueCount = 0;
  let nextDueAt: string | null = null;

  for (const e of liveEntries) {
    if (e.status === "waived") continue;
    const dueAmount = Math.max(0, e.commissionAmount);
    const paid = Math.min(dueAmount, Math.max(0, e.paidAmount));
    const remaining = Math.max(0, Math.round((dueAmount - paid) * 100) / 100);
    totalAccrued += dueAmount;
    totalPaid += paid;
    if (e.status !== "paid" && remaining > 0) {
      currentDebt += remaining;
      if (e.status === "overdue" || e.dueAt < nowIso) {
        overdueDebt += remaining;
        overdueCount += 1;
      }
      if (!nextDueAt || e.dueAt < nextDueAt) {
        nextDueAt = e.dueAt;
      }
    }
  }

  let completedStayTurnover = 0;
  let upcomingCount = 0;
  let activeStaysCount = 0;
  let awaitingConfirmationCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;
  let noShowCount = 0;
  let disputedCount = 0;

  for (const b of liveBookings) {
    if (b.status === "confirmed" || b.status === "pending") upcomingCount += 1;
    else if (b.status === "checked_in") activeStaysCount += 1;
    else if (b.status === "awaiting_stay_confirmation") awaitingConfirmationCount += 1;
    else if (b.status === "completed" || b.status === "early_checkout") {
      completedCount += 1;
      completedStayTurnover += b.actualTotalAmount ?? b.total;
    } else if (b.status === "cancelled" || b.status === "rejected") cancelledCount += 1;
    else if (b.status === "no_show") noShowCount += 1;
    else if (b.status === "needs_review") disputedCount += 1;
  }

  return {
    totalAccrued: Math.round(totalAccrued),
    totalPaid: Math.round(totalPaid),
    currentDebt: Math.round(currentDebt),
    overdueDebt: Math.round(overdueDebt),
    overdueCount,
    nextDueAt,
    completedStayTurnover: Math.round(completedStayTurnover),
    upcomingCount,
    activeStaysCount,
    awaitingConfirmationCount,
    completedCount,
    cancelledCount,
    noShowCount,
    disputedCount,
  };
}

export interface ControlCommissionMetrics {
  totalAccrued: number;
  totalReceived: number;
  totalDebt: number;
  totalOverdue: number;
  overdueEntriesCount: number;
  hostsWithDebtCount: number;
  disputedBookingsCount: number;
  completedStaysTurnover: number;
  receiptsCount: number;
}

export function calcControlCommissionMetrics(
  bookings: Booking[],
  entries: CommissionEntry[],
  payments: CommissionPayment[],
  referenceIsoDate?: string,
): ControlCommissionMetrics {
  const nowIso = referenceIsoDate
    ? `${referenceIsoDate.slice(0, 10)}T23:59:59Z`
    : new Date().toISOString();
  const liveEntries = entries.filter((e) => !e.isTest && e.status !== "waived");
  let totalAccrued = 0;
  let totalReceived = 0;
  let totalDebt = 0;
  let totalOverdue = 0;
  let overdueEntriesCount = 0;
  const hostsWithDebt = new Set<string>();

  for (const e of liveEntries) {
    const due = Math.max(0, e.commissionAmount);
    const paid = Math.min(due, Math.max(0, e.paidAmount));
    const rem = Math.max(0, due - paid);
    totalAccrued += due;
    totalReceived += paid;
    if (e.status !== "paid" && rem > 0) {
      totalDebt += rem;
      hostsWithDebt.add(e.hostId);
      if (e.status === "overdue" || e.dueAt < nowIso) {
        totalOverdue += rem;
        overdueEntriesCount += 1;
      }
    }
  }

  const liveBookings = bookings.filter((b) => !b.isTest);
  const disputedBookingsCount = liveBookings.filter(
    (b) => b.status === "needs_review" || b.hostPaymentStatus === "disputed",
  ).length;
  const completedStaysTurnover = liveBookings
    .filter((b) => b.status === "completed" || b.status === "early_checkout")
    .reduce((sum, b) => sum + (b.actualTotalAmount ?? b.total), 0);

  return {
    totalAccrued: Math.round(totalAccrued),
    totalReceived: Math.round(totalReceived),
    totalDebt: Math.round(totalDebt),
    totalOverdue: Math.round(totalOverdue),
    overdueEntriesCount,
    hostsWithDebtCount: hostsWithDebt.size,
    disputedBookingsCount,
    completedStaysTurnover: Math.round(completedStaysTurnover),
    receiptsCount: payments.length,
  };
}

export type CategoryCommissionMap = Partial<Record<CategoryId, number>>;
