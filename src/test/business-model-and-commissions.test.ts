import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bookingIssue } from "@/modules/shared/booking-rules";
import { addDays, toISODate } from "@/modules/shared/format";
import {
  CURRENT_HOST_LEGAL_VERSION,
  DEFAULT_LEGAL_DOCS,
} from "@/modules/shared/legal-defaults";
import {
  calcHostCommissionSummary,
  resolveEffectiveCommissionPct,
} from "@/modules/shared/pricing";
import {
  acceptHostLegalAgreement,
  adjustCommissionEntry,
  cancelBookingWithPolicyRefund,
  createBooking,
  emptyForm,
  getCurrentHostAgreementVersion,
  getState,
  hasAcceptedCurrentHostAgreement,
  markBookingCheckedIn,
  openBookingDispute,
  recordCommissionPayment,
  resetDemo,
  resolveBookingDispute,
  runStayAndCommissionAutomation,
  saveDraft,
  setBookingStatus,
  setHostBookingRestriction,
  setHostCommissionOverride,
  setRole,
  setState,
  submitDraft,
  submitStayConfirmation,
  updateHostPaymentStatus,
  updateLegalDocument,
  updateListingCommissionOverride,
  updateSettings,
} from "@/modules/shared/store";
import {
  handleCommercialApi,
  resetCommercialApiMemoryForTests,
} from "@/server/commercial-api";
import { setAuthVerifierForTests } from "@/server/supabase-auth-verify";

async function apiJson(pathUrl: string, init?: RequestInit) {
  const res = await handleCommercialApi(
    new Request(`http://localhost:3000${pathUrl}`, {
      headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
      ...init,
    }),
  );
  const data = (await res.json()) as Record<string, unknown>;
  return { status: res.status, data };
}

function validHostForm() {
  return {
    ...emptyForm(),
    category: "cottage" as const,
    title: "Дерев'яний будинок у Карпатах біля річки",
    description:
      "Затишний будинок із панорамними вікнами, каміном, швидким Wi-Fi, власною терасою та зручним під'їздом у будь-яку пору року.",
    guests: 4,
    sleeps: 4,
    bedrooms: 2,
    beds: 2,
    bathrooms: 1,
    region: "lviv",
    city: "Славське",
    address: "вул. Гірська, 14",
    lat: 48.847,
    lng: 23.448,
    photos: [
      "https://storage.example.com/p1.jpg",
      "https://storage.example.com/p2.jpg",
      "https://storage.example.com/p3.jpg",
    ],
    amenities: ["wifi", "parking", "kitchen"],
    price: 3000,
    currency: "UAH" as const,
    includedGuests: 2,
    extraGuestFee: 300,
    minNights: 2,
    cancellation: "moderate" as const,
    acceptedPaymentMethods: ["cash", "card_to_owner"] as ("cash" | "card_to_owner")[],
    paymentInstructions: "Оплата готівкою або на картку власника під час передачі ключів.",
  };
}

describe("ROVVELA Direct-to-Owner Business Model, Automated Booking, Stay Verification & Commissions", () => {
  const savedCronSecret = process.env["CRON_SECRET"];

  beforeEach(async () => {
    resetDemo();
    await resetCommercialApiMemoryForTests();
    process.env["CRON_SECRET"] = "test-cron-secret-rovvela-2026";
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

  afterEach(() => {
    setAuthVerifierForTests(null);
    if (savedCronSecret === undefined) delete process.env["CRON_SECRET"];
    else process.env["CRON_SECRET"] = savedCronSecret;
  });

  it("1. requires Host Cooperation Agreement v3.0 before publishing and forces re-acceptance on version update", () => {
    const hostDoc = DEFAULT_LEGAL_DOCS.find((d) => d.slug === "host-terms");
    expect(hostDoc).toBeTruthy();
    expect(hostDoc?.version).toBe(CURRENT_HOST_LEGAL_VERSION);
    expect(hostDoc?.title).toContain("Умови співпраці власника з ROVVELA");
    expect(hostDoc?.content).not.toContain("кваліфікованим юристом");

    // Strip host agreement version to simulate a newly registered host who has not accepted yet
    setRole("host");
    const host = getState().users.find((u) => u.role === "host")!;
    setState((s) => ({
      ...s,
      users: s.users.map((u) => {
        if (u.id !== host.id) return u;
        const { hostTermsVersion: _v, hostTermsAcceptedAt: _a, ...rest } = u;
        return rest;
      }),
    }));
    expect(hasAcceptedCurrentHostAgreement(getState().users.find((u) => u.id === host.id))).toBe(false);

    saveDraft({ listingId: "", form: validHostForm(), step: 8, agreed: true, savedAt: "" });
    expect(() => submitDraft()).toThrow(/Умови співпраці власника з ROVVELA/);

    // Accept current agreement -> version & timestamp logged in user + legalConsents
    acceptHostLegalAgreement();
    const acceptedHost = getState().users.find((u) => u.id === host.id)!;
    expect(acceptedHost.hostTermsVersion).toBe(CURRENT_HOST_LEGAL_VERSION);
    expect(acceptedHost.hostTermsAcceptedAt).toBeTruthy();
    expect(
      (getState().legalConsents ?? []).some(
        (c) =>
          c.userId === host.id &&
          c.documentSlug === "host-terms" &&
          c.documentVersion === CURRENT_HOST_LEGAL_VERSION,
      ),
    ).toBe(true);

    // Publishing now succeeds with acceptedPaymentMethods & paymentInstructions preserved
    const listingId = submitDraft();
    const created = getState().listings.find((l) => l.id === listingId)!;
    expect(created.status).toBe("published");
    expect(created.acceptedPaymentMethods).toEqual(["cash", "card_to_owner"]);
    expect(created.paymentInstructions).toContain("готівкою");

    // Admin bumps host-terms version to 3.1 -> host must re-accept before publishing new listing
    setRole("admin");
    updateLegalDocument("host-terms", {
      title: hostDoc!.title,
      summary: hostDoc!.summary,
      content: `${hostDoc!.content}\nОновлення редакції 3.1.`,
      version: "3.1",
      requiresLawyerReview: false,
    });
    expect(getCurrentHostAgreementVersion()).toBe("3.1");

    setRole("host");
    expect(hasAcceptedCurrentHostAgreement(getState().users.find((u) => u.id === host.id))).toBe(false);
    saveDraft({
      listingId: "",
      form: { ...validHostForm(), title: "Новий котедж після оновлення умов" },
      step: 8,
      agreed: true,
      savedAt: "",
    });
    expect(() => submitDraft()).toThrow(/v3\.1/);

    acceptHostLegalAgreement("3.1");
    expect(hasAcceptedCurrentHostAgreement(getState().users.find((u) => u.id === host.id))).toBe(true);
    const secondId = submitDraft();
    expect(getState().listings.find((l) => l.id === secondId)?.status).toBe("published");
  });

  it("2. auto-confirms bookings on free dates, immediately locks calendar, prevents double booking, and tracks direct payment statuses", () => {
    const host = getState().users.find((u) => u.role === "host")!;
    const listing = getState().listings.find((l) => l.status === "published" && l.hostId === host.id)!;
    const from = addDays(toISODate(new Date()), 20);
    const to = addDays(toISODate(new Date()), 23);

    setRole("traveler");
    const bid = createBooking(listing.id, from, to, 2, { paymentMethod: "card_to_owner" });
    const booking = getState().bookings.find((b) => b.id === bid)!;

    expect(booking.status).toBe("confirmed");
    expect(booking.paymentMethod).toBe("card_to_owner");
    expect(booking.hostPaymentStatus).toBe("awaiting_onsite");
    expect(booking.providerFee).toBe(0);
    // No commission accrued until stay is actually completed
    expect((getState().commissionEntries ?? []).some((c) => c.bookingId === bid)).toBe(false);

    // Calendar is immediately locked against overlapping bookings
    expect(bookingIssue(listing, getState().bookings, from, to, 2)).not.toBe("");
    expect(() => createBooking(listing.id, addDays(from, 1), addDays(to, 1), 2)).toThrow(
      /заброньовано/,
    );

    // Host marks check-in and updates direct payment status
    setRole("host");
    markBookingCheckedIn(bid);
    expect(getState().bookings.find((b) => b.id === bid)?.status).toBe("checked_in");
    expect(getState().bookings.find((b) => b.id === bid)?.checkedInAt).toBeTruthy();

    updateHostPaymentStatus(bid, "owner_confirmed", "Отримано при передачі ключів");
    const paidDirect = getState().bookings.find((b) => b.id === bid)!;
    expect(paidDirect.hostPaymentStatus).toBe("owner_confirmed");
    expect(paidDirect.hostPaymentConfirmedAt).toBeTruthy();
    expect(paidDirect.hostPaymentNote).toBe("Отримано при передачі ключів");

    // Host can also mark direct payment as unconfirmed or disputed
    updateHostPaymentStatus(bid, "unconfirmed", "Гість попросив перенести розрахунок");
    expect(getState().bookings.find((b) => b.id === bid)?.hostPaymentStatus).toBe("unconfirmed");
    updateHostPaymentStatus(bid, "disputed", "Неузгоджена сума за додаткову ніч");
    expect(getState().bookings.find((b) => b.id === bid)?.hostPaymentStatus).toBe("disputed");
  });

  it("3. completes stay only after dual-side confirmation, accrues commission strictly once, and prevents duplicate accruals", () => {
    const host = getState().users.find((u) => u.role === "host")!;
    const listing = getState().listings.find((l) => l.status === "published" && l.hostId === host.id)!;
    const from = addDays(toISODate(new Date()), 30);
    const to = addDays(toISODate(new Date()), 33);

    setRole("traveler");
    const bid = createBooking(listing.id, from, to, 2);

    // Host confirms check-in and confirms stay completed (only 1 side so far -> awaiting_stay_confirmation, NO commission yet)
    setRole("host");
    markBookingCheckedIn(bid);
    const hostRes = submitStayConfirmation(bid, "host", "confirmed", {
      note: "Гості виїхали вчасно, зауважень немає",
    });
    expect(hostRes.status).toBe("awaiting_stay_confirmation");
    expect(hostRes.commissionAccrued).toBe(false);
    expect((getState().commissionEntries ?? []).some((c) => c.bookingId === bid)).toBe(false);

    // Traveler also confirms stay -> status becomes completed & commission accrued ONCE
    setRole("traveler");
    const travRes = submitStayConfirmation(bid, "traveler", "confirmed", {
      note: "Все пройшло чудово!",
    });
    expect(travRes.status).toBe("completed");
    expect(travRes.commissionAccrued).toBe(true);

    const entries = (getState().commissionEntries ?? []).filter((c) => c.bookingId === bid);
    expect(entries).toHaveLength(1);
    const entry = entries[0]!;
    const completedBooking = getState().bookings.find((b) => b.id === bid)!;
    expect(entry.commissionAmount).toBe(completedBooking.commission);
    expect(entry.status).toBe("unpaid");
    expect(entry.paidAmount).toBe(0);

    // Anti-duplication guard: admin re-setting status to completed cannot create a 2nd commission entry
    setRole("admin");
    setBookingStatus(bid, "completed");
    expect((getState().commissionEntries ?? []).filter((c) => c.bookingId === bid)).toHaveLength(1);
  });

  it("4. escalates disagreements, early checkout, and silence past deadline to needs_review without auto-completing or accruing commission", () => {
    const host = getState().users.find((u) => u.role === "host")!;
    const listing = getState().listings.find((l) => l.status === "published" && l.hostId === host.id)!;

    // Case A: Disagreement (host says confirmed, traveler reports issue) -> needs_review, zero commission
    setRole("traveler");
    const bDispute = createBooking(listing.id, addDays(toISODate(new Date()), 40), addDays(toISODate(new Date()), 43), 2);
    setRole("host");
    submitStayConfirmation(bDispute, "host", "confirmed");
    setRole("traveler");
    const issueRes = submitStayConfirmation(bDispute, "traveler", "issue", {
      note: "Не було води першу добу",
    });
    expect(issueRes.status).toBe("needs_review");
    expect(issueRes.commissionAccrued).toBe(false);
    expect((getState().commissionEntries ?? []).some((c) => c.bookingId === bDispute)).toBe(false);

    // Case B: Early checkout -> needs_review, zero automatic commission
    const bEarly = createBooking(listing.id, addDays(toISODate(new Date()), 45), addDays(toISODate(new Date()), 49), 2);
    setRole("host");
    const earlyRes = submitStayConfirmation(bEarly, "host", "early_checkout", {
      note: "Гості виїхали на 2 дні раніше",
      actualNights: 2,
    });
    expect(earlyRes.status).toBe("needs_review");
    expect(earlyRes.commissionAccrued).toBe(false);
    expect(getState().bookings.find((b) => b.id === bEarly)?.actualNights).toBe(2);

    // Case C: Silence past checkout + confirmation window -> NEVER auto-completes, escalates to needs_review
    setRole("traveler");
    const fromSilent = addDays(toISODate(new Date()), 55);
    const toSilent = addDays(toISODate(new Date()), 57);
    const bSilent = createBooking(listing.id, fromSilent, toSilent, 2);

    // Run automation right after checkout -> transitions to awaiting_stay_confirmation & requests confirmation
    const afterCheckout = runStayAndCommissionAutomation(toSilent);
    expect(afterCheckout.stayConfirmationRequested).toBeGreaterThanOrEqual(1);
    expect(getState().bookings.find((b) => b.id === bSilent)?.status).toBe("awaiting_stay_confirmation");
    expect((getState().commissionEntries ?? []).some((c) => c.bookingId === bSilent)).toBe(false);

    // Run automation strictly past stayConfirmationWindowDays (default 5 days -> +6 days after checkout)
    const pastWindowDate = addDays(toSilent, 6);
    const afterDeadline = runStayAndCommissionAutomation(pastWindowDate);
    expect(afterDeadline.escalatedToReview).toBeGreaterThanOrEqual(1);
    expect(getState().bookings.find((b) => b.id === bSilent)?.status).toBe("needs_review");
    expect((getState().commissionEntries ?? []).some((c) => c.bookingId === bSilent)).toBe(false);
  });

  it("5. resolves commission rate hierarchy (listing > host > category > global > 10%) strictly for future bookings only with immutable rate history", () => {
    const host = getState().users.find((u) => u.role === "host")!;
    const listing = getState().listings.find((l) => l.status === "published" && l.hostId === host.id)!;

    // 1. Booking A at global 10%
    setRole("traveler");
    const bA = createBooking(listing.id, addDays(toISODate(new Date()), 60), addDays(toISODate(new Date()), 62), 2);
    const snapA = getState().bookings.find((b) => b.id === bA)!;
    expect(snapA.commissionPct).toBe(10);

    // 2. Admin changes global -> 12%, category -> 9%, individual host -> 8%, listing override -> 6.5%
    setRole("admin");
    updateSettings({ ...getState().settings, commissionPct: 12 });
    expect(resolveEffectiveCommissionPct(getState().settings, listing, host)).toBe(12);

    updateSettings({
      ...getState().settings,
      categoryCommissions: { ...getState().settings.categoryCommissions, [listing.category]: 9 },
    });
    expect(resolveEffectiveCommissionPct(getState().settings, listing, host)).toBe(9);

    setHostCommissionOverride(host.id, 8, "Партнерська ставка для постійного власника");
    const updatedHost = getState().users.find((u) => u.id === host.id)!;
    expect(resolveEffectiveCommissionPct(getState().settings, listing, updatedHost)).toBe(8);

    // Booking B picks up individual host rate 8%
    setRole("traveler");
    const bB = createBooking(listing.id, addDays(toISODate(new Date()), 64), addDays(toISODate(new Date()), 66), 2);
    expect(getState().bookings.find((b) => b.id === bB)?.commissionPct).toBe(8);

    // Listing override 6.5% beats individual host 8%
    setRole("admin");
    updateListingCommissionOverride(listing.id, 6.5);
    const updatedListing = getState().listings.find((l) => l.id === listing.id)!;
    expect(resolveEffectiveCommissionPct(getState().settings, updatedListing, updatedHost)).toBe(6.5);

    setRole("traveler");
    const bC = createBooking(listing.id, addDays(toISODate(new Date()), 68), addDays(toISODate(new Date()), 70), 2);
    expect(getState().bookings.find((b) => b.id === bC)?.commissionPct).toBe(6.5);

    // CRITICAL: Existing Booking A MUST keep its original 10% rate (never changed retroactively!)
    expect(getState().bookings.find((b) => b.id === bA)?.commissionPct).toBe(10);
    expect(getState().bookings.find((b) => b.id === bA)?.commission).toBe(snapA.commission);

    // Immutable commissionRateHistory logged all rate changes
    const history = getState().commissionRateHistory ?? [];
    expect(history.some((h) => h.scope === "global" && h.newPct === 12)).toBe(true);
    expect(history.some((h) => h.scope === "category" && h.newPct === 9)).toBe(true);
    expect(history.some((h) => h.scope === "host" && h.targetId === host.id && h.newPct === 8)).toBe(true);
    expect(history.some((h) => h.scope === "listing" && h.targetId === listing.id && h.newPct === 6.5)).toBe(true);
  });

  it("6. tracks partial & full commission payments, manual adjustments with mandatory reason, overdue detection, and restricts NEW bookings without cancelling confirmed ones", () => {
    const host = getState().users.find((u) => u.role === "host")!;
    const listing = getState().listings.find((l) => l.status === "published" && l.hostId === host.id)!;
    // Clear seeded blocked dates and seeded commission entries for this host so test timing is deterministic
    setState((s) => ({
      ...s,
      listings: s.listings.map((l) => (l.id === listing.id ? { ...l, blockedDates: [] } : l)),
      commissionEntries: (s.commissionEntries ?? []).filter((c) => c.hostId !== host.id),
    }));
    const today = toISODate(new Date());

    // Create 2 confirmed bookings: B1 will complete and generate commission debt; B2 stays confirmed for the future
    setRole("traveler");
    const b1 = createBooking(listing.id, addDays(today, 10), addDays(today, 14), 2);
    const b2 = createBooking(listing.id, addDays(today, 80), addDays(today, 83), 2);

    // Complete B1 via dual confirmation -> accrues unpaid commission
    setRole("host");
    submitStayConfirmation(b1, "host", "confirmed");
    setRole("traveler");
    submitStayConfirmation(b1, "traveler", "confirmed");

    const entry = (getState().commissionEntries ?? []).find((c) => c.bookingId === b1)!;
    expect(entry.status).toBe("unpaid");
    expect(entry.commissionAmount).toBeGreaterThan(100);

    // Verify host commission summary
    let summary = calcHostCommissionSummary(
      getState().bookings.filter((b) => b.hostId === host.id),
      (getState().commissionEntries ?? []).filter((c) => c.hostId === host.id),
    );
    expect(summary.totalAccrued).toBeGreaterThanOrEqual(entry.commissionAmount);
    expect(summary.currentDebt).toBeGreaterThanOrEqual(entry.commissionAmount);

    // Run automation 2 days before due date -> sends reminder notification
    const twoDaysBeforeDue = addDays(entry.dueAt, -2);
    const beforeDueRun = runStayAndCommissionAutomation(twoDaysBeforeDue);
    expect(beforeDueRun.commissionReminders).toBeGreaterThanOrEqual(1);
    expect(
      getState().notifications.some((n) => n.userId === host.id && n.event === "commission_due_reminder"),
    ).toBe(true);

    // Run automation past due date + overdueRestrictionDays (default 14 days -> +15 days past due)
    const longOverdueDate = addDays(entry.dueAt, 15);
    const overdueRun = runStayAndCommissionAutomation(longOverdueDate);
    expect(overdueRun.markedOverdue).toBeGreaterThanOrEqual(1);
    expect(overdueRun.overdueNotices).toBeGreaterThanOrEqual(1);
    expect(overdueRun.hostsRestricted).toBeGreaterThanOrEqual(1);

    // Commission entry is overdue & host is restricted for NEW bookings
    expect((getState().commissionEntries ?? []).find((c) => c.id === entry.id)?.status).toBe("overdue");
    expect(getState().users.find((u) => u.id === host.id)?.newBookingsRestricted).toBe(true);

    // CRITICAL: Existing confirmed booking B2 MUST NOT be cancelled!
    expect(getState().bookings.find((b) => b.id === b2)?.status).toBe("confirmed");

    // CRITICAL: Attempting a NEW booking for this restricted host is blocked
    setRole("traveler");
    expect(() =>
      createBooking(listing.id, addDays(today, 90), addDays(today, 92), 2),
    ).toThrow(/обмежено через прострочену комісію/);

    // Admin performs manual adjustment -> requires mandatory reason
    setRole("admin");
    expect(() => adjustCommissionEntry(entry.id, entry.commissionAmount - 50, "ok")).toThrow(
      /обов'язково вкажіть причину/,
    );
    const adjustedTarget = Math.max(200, entry.commissionAmount - 50);
    adjustCommissionEntry(entry.id, adjustedTarget, "Узгоджена знижка на перше бронювання");
    expect((getState().commissionEntries ?? []).find((c) => c.id === entry.id)?.commissionAmount).toBe(
      adjustedTarget,
    );
    expect(getState().audit.some((a) => a.action.includes("Скориговано комісію"))).toBe(true);

    // Admin confirms partial transfer (50%), then remaining 50% -> status transitions partial -> paid
    const firstPart = Math.floor(adjustedTarget / 2);
    const secondPart = adjustedTarget - firstPart;
    recordCommissionPayment(entry.id, {
      amount: firstPart,
      paymentDate: today,
      reference: "PB-2026-PART1",
      note: "Частковий переказ IBAN",
    });
    expect((getState().commissionEntries ?? []).find((c) => c.id === entry.id)?.status).toBe("partial");
    expect((getState().commissionEntries ?? []).find((c) => c.id === entry.id)?.paidAmount).toBe(firstPart);

    recordCommissionPayment(entry.id, {
      amount: secondPart,
      paymentDate: today,
      reference: "PB-2026-PART2",
      note: "Закриття залишку комісії",
    });
    const paidEntry = (getState().commissionEntries ?? []).find((c) => c.id === entry.id)!;
    expect(paidEntry.status).toBe("paid");
    expect(paidEntry.paidAmount).toBe(adjustedTarget);
    expect((getState().commissionPayments ?? []).filter((p) => p.commissionEntryId === entry.id)).toHaveLength(2);

    // Admin restores new bookings after debt settled -> traveler can book again
    setHostBookingRestriction(host.id, false, "Заборгованість погашено");
    expect(getState().users.find((u) => u.id === host.id)?.newBookingsRestricted).toBe(false);
    setRole("traveler");
    const bAfterRestore = createBooking(listing.id, addDays(today, 90), addDays(today, 92), 2);
    expect(getState().bookings.find((b) => b.id === bAfterRestore)?.status).toBe("confirmed");

    summary = calcHostCommissionSummary(
      getState().bookings.filter((b) => b.hostId === host.id),
      (getState().commissionEntries ?? []).filter((c) => c.hostId === host.id),
    );
    expect(summary.totalPaid).toBeGreaterThanOrEqual(adjustedTarget);
  });

  it("7. handles cancellations, no-show, disputes, and admin dispute resolution cleanly (frees calendar, zero commission on non-stays)", async () => {
    const host = getState().users.find((u) => u.role === "host")!;
    const listing = getState().listings.find((l) => l.status === "published" && l.hostId === host.id)!;
    const today = toISODate(new Date());

    // A. Traveler cancel -> frees calendar, zero commission
    setRole("traveler");
    const f1 = addDays(today, 100);
    const t1 = addDays(today, 102);
    const bCancel = createBooking(listing.id, f1, t1, 2);
    await cancelBookingWithPolicyRefund(bCancel, "traveler", "Змінилися плани");
    expect(getState().bookings.find((b) => b.id === bCancel)?.status).toBe("cancelled");
    expect(bookingIssue(listing, getState().bookings, f1, t1, 2)).toBe("");
    expect((getState().commissionEntries ?? []).some((c) => c.bookingId === bCancel)).toBe(false);

    // B. No-show confirmed by both sides -> frees calendar, zero commission
    const f2 = addDays(today, 105);
    const t2 = addDays(today, 107);
    const bNoShow = createBooking(listing.id, f2, t2, 2);
    setRole("host");
    submitStayConfirmation(bNoShow, "host", "no_show", { note: "Гість не приїхав і не вийшов на зв'язок" });
    setRole("traveler");
    submitStayConfirmation(bNoShow, "traveler", "no_show", { note: "Не зміг приїхати" });
    expect(getState().bookings.find((b) => b.id === bNoShow)?.status).toBe("no_show");
    expect(bookingIssue(listing, getState().bookings, f2, t2, 2)).toBe("");
    expect((getState().commissionEntries ?? []).some((c) => c.bookingId === bNoShow)).toBe(false);

    // C. Dispute opened by traveler -> status needs_review -> Admin resolves to completed with adjusted total -> single commission accrued on adjusted total
    setRole("traveler");
    const f3 = addDays(today, 110);
    const t3 = addDays(today, 113);
    const bDispute = createBooking(listing.id, f3, t3, 2);
    openBookingDispute(bDispute, "early_checkout", "Виїхали на день раніше за погодженням");
    expect(getState().bookings.find((b) => b.id === bDispute)?.status).toBe("needs_review");

    setRole("admin");
    resolveBookingDispute(
      bDispute,
      "completed",
      "Підтверджено фактичне проживання 2 ночі за взаємною згодою сторін",
      { accrueCommission: true, adjustedTotal: 4000 },
    );
    const resolved = getState().bookings.find((b) => b.id === bDispute)!;
    expect(resolved.status).toBe("completed");
    expect(resolved.actualTotal).toBe(4000);
    const ce = (getState().commissionEntries ?? []).find((c) => c.bookingId === bDispute)!;
    expect(ce.bookingTotal).toBe(4000);
    expect(ce.commissionAmount).toBe(Math.round((4000 * (resolved.commissionPct ?? 10)) / 100));
  });

  it("8. enforces server-side safeguards: disables online stay checkout (410), blocks livePaymentsEnabled=true (400), verifies /api/commissions/calculate & /api/automation/run auth", async () => {
    // 1. /api/payments/create -> 410
    const payCreate = await apiJson("/api/payments/create", {
      method: "POST",
      body: JSON.stringify({ bookingId: "BK-1", price: 2000 }),
    });
    expect(payCreate.status).toBe(410);
    expect(payCreate.data["code"]).toBe("STAY_ONLINE_PAYMENTS_DISABLED");

    // 2. /api/system/integrations reports direct_to_owner and livePaymentsEnabled=false
    const integ = await apiJson("/api/system/integrations");
    expect(integ.status).toBe(200);
    expect(integ.data["stayPaymentModel"]).toBe("direct_to_owner");
    expect(integ.data["livePaymentsEnabled"]).toBe(false);
    expect(integ.data["liveChargesActive"]).toBe(false);
    expect(integ.data["hostCommissionOnlinePayEnabled"]).toBe(false);

    // 3. /api/admin/platform-modes rejects livePaymentsEnabled: true with HTTP 400
    const tryEnableLive = await apiJson("/api/admin/platform-modes", {
      method: "POST",
      headers: { authorization: "Bearer admin-token" },
      body: JSON.stringify({ livePaymentsEnabled: true }),
    });
    expect(tryEnableLive.status).toBe(400);

    // 4. /api/commissions/calculate resolves listing > host > category > global accurately
    const calcHost = await apiJson("/api/commissions/calculate", {
      method: "POST",
      body: JSON.stringify({
        total: 10000,
        globalCommissionPct: 12,
        categoryCommissionPct: 11,
        hostCommissionPct: 8.5,
      }),
    });
    expect(calcHost.status).toBe(200);
    expect(calcHost.data["commissionPct"]).toBe(8.5);
    expect(calcHost.data["priorityApplied"]).toBe("host");
    expect(calcHost.data["commissionAmount"]).toBe(850);

    const calcListing = await apiJson("/api/commissions/calculate", {
      method: "POST",
      body: JSON.stringify({
        total: 10000,
        globalCommissionPct: 12,
        categoryCommissionPct: 11,
        hostCommissionPct: 8.5,
        listingCommissionPct: 7,
      }),
    });
    expect(calcListing.status).toBe(200);
    expect(calcListing.data["commissionPct"]).toBe(7);
    expect(calcListing.data["priorityApplied"]).toBe("listing");
    expect(calcListing.data["commissionAmount"]).toBe(700);

    // 5. /api/automation/run requires admin bearer OR valid CRON_SECRET
    const unauthAuto = await apiJson("/api/automation/run", { method: "POST" });
    expect(unauthAuto.status).toBe(401);

    const travelerAuto = await apiJson("/api/automation/run", {
      method: "POST",
      headers: { authorization: "Bearer traveler-token" },
    });
    expect(travelerAuto.status).toBe(403);

    const cronOk = await apiJson("/api/automation/run", {
      method: "POST",
      headers: { "x-cron-secret": "test-cron-secret-rovvela-2026" },
    });
    expect(cronOk.status).toBe(200);
    expect(cronOk.data["ok"]).toBe(true);

    const adminOk = await apiJson("/api/automation/run", {
      method: "POST",
      headers: { authorization: "Bearer admin-token" },
    });
    expect(adminOk.status).toBe(200);
    expect(adminOk.data["ok"]).toBe(true);
  });

  it("9. includes safe additive SQL migration 0012 with unique commission per booking, RLS, privilege guards, and all atomic RPCs", () => {
    const sqlPath = resolve(
      process.cwd(),
      "supabase/migrations/202604120012_direct_payment_commission_and_stay_control.sql",
    );
    const sql = readFileSync(sqlPath, "utf8");

    expect(sql).toContain("create table if not exists public.commission_entries");
    expect(sql).toContain("booking_id text not null unique");
    expect(sql).toContain("create table if not exists public.commission_payments");
    expect(sql).toContain("create table if not exists public.commission_rate_history");
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("prevent_profile_privilege_escalation");
    expect(sql).toContain("create or replace function public.create_booking_atomic");
    expect(sql).toContain("create or replace function public.accrue_commission_for_booking_internal");
    expect(sql).toContain("create or replace function public.mark_booking_checked_in_atomic");
    expect(sql).toContain("create or replace function public.update_host_payment_status_atomic");
    expect(sql).toContain("create or replace function public.submit_stay_confirmation_atomic");
    expect(sql).toContain("create or replace function public.open_booking_dispute_atomic");
    expect(sql).toContain("create or replace function public.resolve_booking_dispute_atomic");
    expect(sql).toContain("create or replace function public.record_commission_payment_atomic");
    expect(sql).toContain("create or replace function public.adjust_commission_entry_atomic");
    expect(sql).toContain("create or replace function public.set_host_commission_override_atomic");
    expect(sql).toContain("create or replace function public.set_host_booking_restriction_atomic");
    expect(sql).toContain("create or replace function public.run_stay_and_commission_automation");
    expect(sql).not.toMatch(/drop\s+table/i);
    expect(sql).not.toMatch(/truncate\s+table/i);
  });
});
