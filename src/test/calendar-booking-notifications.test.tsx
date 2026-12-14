// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bookingIssue,
  expandInclusiveDates,
  getMonthDates,
  getMultiMonthDates,
  isValidStayRange,
} from "../modules/shared/booking-rules";
import { addDays, toISODate } from "../modules/shared/format";
import { calcPrice, priceForDate } from "../modules/shared/pricing";
import {
  cancelBookingWithPolicyRefund,
  createBooking,
  getState,
  markAppNotificationsRead,
  markSingleNotificationRead,
  rejectBooking,
  resetDemo,
  setBasePrice,
  setBlockedDatesBatch,
  setBookingStatus,
  setRole,
  toggleBlockedDate,
  upsertSeasonalPrice,
} from "../modules/shared/store";
import { DateGrid } from "../modules/shared/ui/date-grid";

function futureDate(offsetDays: number): string {
  return addDays(toISODate(new Date()), offsetDays);
}

function getPublishedHostListing() {
  const s = getState();
  const hostId = s.users.find((u) => u.role === "host")?.id ?? "h-1";
  const listing = s.listings.find((l) => l.status === "published" && l.hostId === hostId);
  if (!listing) throw new Error("Expected seeded published host listing");
  return listing;
}

describe("ROVVELA Calendar, Pricing, Booking Workflow & Notifications", () => {
  beforeEach(() => {
    localStorage.clear();
    resetDemo();
  });

  afterEach(() => {
    cleanup();
  });

  it("keeps livePaymentsEnabled disabled by default in this stage", () => {
    expect(Boolean(getState().settings.livePaymentsEnabled)).toBe(false);
  });

  it("allows owner to close/open 1 date with reason and blocks travelers from booking it", () => {
    const listing = getPublishedHostListing();
    const targetDay = futureDate(150);
    const checkOut = futureDate(152);

    setRole("host");
    toggleBlockedDate(listing.id, targetDay, "Ремонт / обслуговування");

    const updated = getState().listings.find((l) => l.id === listing.id)!;
    expect(updated.blockedDates).toContain(targetDay);
    expect(updated.blockedReasons?.[targetDay]).toBe("Ремонт / обслуговування");

    setRole("traveler");
    expect(() => createBooking(listing.id, targetDay, checkOut, 2)).toThrow(
      /закрита власником/i,
    );

    // Owner reopens that date
    setRole("host");
    toggleBlockedDate(listing.id, targetDay);
    const reopened = getState().listings.find((l) => l.id === listing.id)!;
    expect(reopened.blockedDates).not.toContain(targetDay);
    expect(reopened.blockedReasons?.[targetDay]).toBeUndefined();

    // Now traveler can book it -> auto-confirmed immediately
    setRole("traveler");
    const bid = createBooking(listing.id, targetDay, checkOut, 2);
    expect(getState().bookings.find((b) => b.id === bid)?.status).toBe("confirmed");
  });

  it("supports closing an entire month, multiple months, and partially reopening dates inside a closed month", () => {
    const listing = getPublishedHostListing();
    const baseDate = new Date();
    const targetYear = baseDate.getFullYear() + 2;
    const janDates = getMonthDates(targetYear, 0);
    const q1Dates = getMultiMonthDates(targetYear, 0, 3);

    setRole("host");

    // Close entire January
    const r1 = setBlockedDatesBatch(listing.id, janDates, "block", "Сезонне закриття");
    expect(r1.changed.length).toBe(janDates.length);
    expect(r1.skippedBooked).toHaveLength(0);

    // Close 3 months (Jan, Feb, Mar)
    const r2 = setBlockedDatesBatch(listing.id, q1Dates, "block", "Сезонне закриття");
    expect(r2.changed.length).toBe(q1Dates.length - janDates.length);
    let current = getState().listings.find((l) => l.id === listing.id)!;
    expect(current.blockedDates).toContain(`${targetYear}-01-15`);
    expect(current.blockedDates).toContain(`${targetYear}-02-15`);
    expect(current.blockedDates).toContain(`${targetYear}-03-15`);

    // Partially reopen Feb 10..Feb 15 inside closed quarter
    const reopenSlice = expandInclusiveDates(`${targetYear}-02-10`, `${targetYear}-02-15`);
    const r3 = setBlockedDatesBatch(listing.id, reopenSlice, "unblock");
    expect(r3.changed).toEqual(reopenSlice);

    current = getState().listings.find((l) => l.id === listing.id)!;
    expect(current.blockedDates).not.toContain(`${targetYear}-02-10`);
    expect(current.blockedDates).not.toContain(`${targetYear}-02-15`);
    expect(current.blockedDates).toContain(`${targetYear}-02-09`);
    expect(current.blockedDates).toContain(`${targetYear}-02-16`);

    // Traveler can book inside reopened slice, but NOT outside
    setRole("traveler");
    expect(
      bookingIssue(current, getState().bookings, `${targetYear}-02-10`, `${targetYear}-02-13`, 2),
    ).toBe("");
    expect(
      bookingIssue(current, getState().bookings, `${targetYear}-02-08`, `${targetYear}-02-11`, 2),
    ).toMatch(/закрита власником/i);
  });

  it("protects confirmed bookings from owner manual unblock or bulk block overwrite", () => {
    const listing = getPublishedHostListing();
    const from = futureDate(40);
    const to = futureDate(43); // nights: 40, 41, 42

    setRole("traveler");
    const bid = createBooking(listing.id, from, to, 2);
    setRole("host");
    setBookingStatus(bid, "confirmed");

    // Trying to toggle a confirmed booked night throws
    expect(() => toggleBlockedDate(listing.id, futureDate(41), "Відпустка")).toThrow(
      /підтвердженим бронюванням/i,
    );

    // Trying to close a range covering 39..44 skips booked nights 40,41,42 and keeps booking confirmed
    const range = expandInclusiveDates(futureDate(39), futureDate(44));
    const batch = setBlockedDatesBatch(listing.id, range, "block", "Відпустка");
    expect(batch.skippedBooked).toEqual([futureDate(40), futureDate(41), futureDate(42)]);
    expect(batch.changed).toEqual([futureDate(39), futureDate(43), futureDate(44)]);

    // Confirmed booking is untouched
    expect(getState().bookings.find((b) => b.id === bid)?.status).toBe("confirmed");
    const updated = getState().listings.find((l) => l.id === listing.id)!;
    expect(updated.blockedDates).toContain(futureDate(39));
    expect(updated.blockedDates).not.toContain(futureDate(40));
  });

  it("enforces checkout day = next check-in day and blocks overlapping dates", () => {
    const listing = getPublishedHostListing();
    const d10 = futureDate(60);
    const d13 = futureDate(63);
    const d16 = futureDate(66);
    const d08 = futureDate(58);

    // Booking A: d10 -> d13 (confirmed)
    setRole("traveler");
    const bookingA = createBooking(listing.id, d10, d13, 2);
    setRole("host");
    setBookingStatus(bookingA, "confirmed");

    // Booking B: d13 -> d16 (check-in on A's check-out day) MUST succeed & auto-confirm
    setRole("traveler");
    const bookingB = createBooking(listing.id, d13, d16, 2);
    expect(getState().bookings.find((b) => b.id === bookingB)?.status).toBe("confirmed");

    // Booking C: d08 -> d10 (check-out on A's check-in day) MUST succeed & auto-confirm
    const bookingC = createBooking(listing.id, d08, d10, 2);
    expect(getState().bookings.find((b) => b.id === bookingC)?.status).toBe("confirmed");

    // Overlapping d12 -> d14 MUST fail
    expect(() => createBooking(listing.id, futureDate(62), futureDate(64), 2)).toThrow(
      /вже заброньовано/i,
    );

    // Calendar helper confirms d10 is valid checkout for d08 even though d10 is booked
    const bookedSet = new Set([d10, futureDate(61), futureDate(62)]);
    expect(isValidStayRange(d08, d10, bookedSet, new Set())).toBe(true);
    expect(isValidStayRange(d08, futureDate(61), bookedSet, new Set())).toBe(false);
  });

  it("calculates standard, period, and single-date pricing correctly without altering existing confirmed bookings", () => {
    const listing = getPublishedHostListing();
    const d1 = futureDate(80);
    const d2 = futureDate(81);
    const d3 = futureDate(82);
    const d4 = futureDate(83);

    // Create and confirm booking at initial price
    setRole("traveler");
    const existingId = createBooking(listing.id, d1, d4, 2);
    const originalTotal = getState().bookings.find((b) => b.id === existingId)!.total;
    setRole("host");
    setBookingStatus(existingId, "confirmed");

    // Change standard base price, add period price, and add single-date override inside period
    setBasePrice(listing.id, 3000);
    upsertSeasonalPrice(listing.id, {
      from: d1,
      to: d4,
      price: 4200,
      label: "Високий сезон",
    });
    upsertSeasonalPrice(listing.id, {
      from: d2,
      to: d2,
      price: 5500,
      label: "Святкова дата",
    });

    const updatedListing = getState().listings.find((l) => l.id === listing.id)!;
    expect(updatedListing.price).toBe(3000);
    expect(priceForDate(updatedListing, d1)).toBe(4200);
    expect(priceForDate(updatedListing, d2)).toBe(5500); // single-date wins over period
    expect(priceForDate(updatedListing, d3)).toBe(4200);
    expect(priceForDate(updatedListing, futureDate(95))).toBe(3000);

    // New booking calculation uses updated nightly prices: 4200 + 5500 + 4200 = 13900
    const quote = calcPrice(updatedListing, d1, d4, 2);
    expect(quote.base).toBe(4200 + 5500 + 4200);

    // Existing confirmed booking total MUST remain unchanged!
    expect(getState().bookings.find((b) => b.id === existingId)!.total).toBe(originalTotal);
  });

  it("runs complete booking lifecycle (request -> confirm -> reject -> cancel) with bidirectional notifications and read state", async () => {
    const listing = getPublishedHostListing();
    const hostId = listing.hostId;
    const travelerId = getState().users.find((u) => u.role === "traveler")!.id;

    // 1. Traveler submits booking -> auto-confirmed immediately and both parties notified
    setRole("traveler");
    const req1 = createBooking(listing.id, futureDate(100), futureDate(103), 2);
    await Promise.resolve();

    let notifs = getState().notifications;
    expect(
      notifs.some(
        (n) =>
          n.role === "host" &&
          n.userId === hostId &&
          n.bookingId === req1 &&
          n.event === "booking_confirmed",
      ),
    ).toBe(true);
    expect(
      notifs.some(
        (n) =>
          n.role === "traveler" &&
          n.userId === travelerId &&
          n.bookingId === req1 &&
          n.event === "booking_confirmed",
      ),
    ).toBe(true);

    // 2. Host can also confirm explicit legacy pending booking -> both parties notified
    const reqPending = createBooking(listing.id, futureDate(120), futureDate(122), 2, {
      initialStatus: "pending",
    });
    setRole("host");
    setBookingStatus(reqPending, "confirmed");
    await Promise.resolve();

    notifs = getState().notifications;
    expect(
      notifs.some(
        (n) => n.role === "traveler" && n.bookingId === reqPending && n.event === "booking_confirmed",
      ),
    ).toBe(true);
    expect(
      notifs.some(
        (n) => n.role === "host" && n.bookingId === reqPending && n.event === "booking_confirmed",
      ),
    ).toBe(true);

    // 3. Another legacy pending request on free dates -> host rejects -> status = rejected, dates stay free, traveler notified
    setRole("traveler");
    const req2 = createBooking(listing.id, futureDate(110), futureDate(112), 2, {
      initialStatus: "pending",
    });
    setRole("host");
    rejectBooking(req2, "Об'єкт на технічному обслуговуванні");
    await Promise.resolve();

    const rejected = getState().bookings.find((b) => b.id === req2)!;
    expect(rejected.status).toBe("rejected");
    expect(rejected.rejectionReason).toBe("Об'єкт на технічному обслуговуванні");
    expect(
      getState().notifications.some(
        (n) => n.role === "traveler" && n.bookingId === req2 && n.event === "booking_rejected",
      ),
    ).toBe(true);

    // Dates from rejected booking are still free to book!
    setRole("traveler");
    expect(bookingIssue(listing, getState().bookings, futureDate(110), futureDate(112), 2)).toBe(
      "",
    );

    // 4. Cancel confirmed req1 -> dates freed and both notified
    await cancelBookingWithPolicyRefund(req1, "traveler", "Зміна планів");
    expect(getState().bookings.find((b) => b.id === req1)?.status).toBe("cancelled");
    expect(bookingIssue(listing, getState().bookings, futureDate(100), futureDate(103), 2)).toBe(
      "",
    );
    expect(
      getState().notifications.some((n) => n.role === "host" && n.event === "booking_cancelled"),
    ).toBe(true);

    // 5. Mark single notification & mark all read
    const firstNotif = getState().notifications[0]!;
    expect(firstNotif.read).toBe(false);
    markSingleNotificationRead(firstNotif.id);
    expect(getState().notifications.find((n) => n.id === firstNotif.id)?.read).toBe(true);

    markAppNotificationsRead(travelerId);
    expect(
      getState().notifications.filter((n) => n.userId === travelerId && !n.read),
    ).toHaveLength(0);
  });

  it("renders DateGrid with 3 distinct states, crossed-out booked & blocked days, nightly prices, legend, and traveler range selection", () => {
    const onRangeChange = vi.fn();
    const onSelectBooked = vi.fn();

    // Render Traveler mode for December 2027 (always in future)
    const { rerender } = render(
      <DateGrid
        mode="traveler"
        initialYear={2027}
        initialMonth={11}
        todayIso="2027-12-01"
        occupied={["2027-12-10", "2027-12-11"]}
        blocked={["2027-12-15"]}
        blockedReasons={{ "2027-12-15": "Відпустка" }}
        prices={{ "2027-12-08": 2400, "2027-12-09": 2600 }}
        selectedFrom="2027-12-08"
        selectedTo=""
        onRangeChange={onRangeChange}
      />,
    );

    // Legend displays all 3 states
    expect(screen.getByText("Вільно")).toBeTruthy();
    expect(screen.getByText("Заброньовано")).toBeTruthy();
    expect(screen.getByText("Закрито власником")).toBeTruthy();

    // Booked day and blocked day have distinct visual states AND line-through crossed-out numbers
    const bookedBtn = document.querySelector<HTMLButtonElement>('button[data-date="2027-12-10"]')!;
    const blockedBtn = document.querySelector<HTMLButtonElement>('button[data-date="2027-12-15"]')!;
    expect(bookedBtn.dataset["state"]).toBe("booked");
    expect(blockedBtn.dataset["state"]).toBe("blocked");
    expect(bookedBtn.className).toContain("amber");
    expect(blockedBtn.className).toContain("destructive");
    expect(bookedBtn.querySelector(".line-through")).toBeTruthy();
    expect(blockedBtn.querySelector(".line-through")).toBeTruthy();

    // Nightly price rendered on available day
    expect(document.querySelector('button[data-date="2027-12-09"]')?.textContent).toContain("2");

    // Checkout day = next check-in day: clicking booked 2027-12-10 as checkout after 2027-12-08 MUST work!
    expect(bookedBtn.disabled).toBe(false);
    fireEvent.click(bookedBtn);
    expect(onRangeChange).toHaveBeenCalledWith("2027-12-08", "2027-12-10");

    // Blocked day 2027-12-15 is NOT valid checkout after 2027-12-08 (because 10 & 11 are booked in between)
    expect(blockedBtn.disabled).toBe(true);

    // Owner mode: clicking booked day triggers onSelectBooked inspection instead of silently toggling
    rerender(
      <DateGrid
        mode="owner"
        initialYear={2027}
        initialMonth={11}
        todayIso="2027-12-01"
        occupied={["2027-12-10"]}
        blocked={["2027-12-15"]}
        bookedInfo={{
          "2027-12-10": { bookingId: "RV-7777", from: "2027-12-10", to: "2027-12-12" },
        }}
        onSelectBooked={onSelectBooked}
      />,
    );
    const ownerBookedBtn = document.querySelector<HTMLButtonElement>(
      'button[data-date="2027-12-10"]',
    )!;
    fireEvent.click(ownerBookedBtn);
    expect(onSelectBooked).toHaveBeenCalledWith("2027-12-10", {
      bookingId: "RV-7777",
      from: "2027-12-10",
      to: "2027-12-12",
    });
  });

  it("includes safe additive SQL migration 0011 with atomic RPCs and RLS auth checks", () => {
    const sqlPath = resolve(
      process.cwd(),
      "supabase/migrations/202604120011_calendar_reasons_and_booking_workflow.sql",
    );
    const sql = readFileSync(sqlPath, "utf8");
    expect(sql).toContain("alter table public.availability");
    expect(sql).toContain("add column if not exists reason");
    expect(sql).toContain("add column if not exists expires_at");
    expect(sql).toContain("'rejected'");
    expect(sql).toContain("create or replace function public.confirm_booking_atomic");
    expect(sql).toContain("create or replace function public.reject_booking_atomic");
    expect(sql).toContain("create or replace function public.release_expired_booking_holds");
    expect(sql).toContain("for update");
    expect(sql).toContain("auth.uid()");
    expect(sql).not.toMatch(/drop\s+table/i);
    expect(sql).not.toMatch(/truncate\s+table/i);
  });
});
