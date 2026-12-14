import { addDays, nightsBetween, toISODate } from "./format";
import { hasBlockedNight } from "./pricing";
import type { Booking, Listing } from "./types";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidISODate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return false;
  return new Date(parsed).toISOString().slice(0, 10) === value;
}

/**
 * Expands an inclusive [from, to] date interval into sorted ISO YYYY-MM-DD dates.
 * Returns empty array if invalid or if `from > to`. Caps at 730 days to stay safe.
 */
export function expandInclusiveDates(from: string, to: string): string[] {
  if (!isValidISODate(from) || !isValidISODate(to) || from > to) return [];
  const totalDays = Math.min(730, nightsBetween(from, to) + 1);
  const out: string[] = [];
  for (let i = 0; i < totalDays; i += 1) {
    out.push(addDays(from, i));
  }
  return out;
}

/** Returns every ISO YYYY-MM-DD date in a calendar month (month is 0-indexed: 0 = Jan, 11 = Dec). */
export function getMonthDates(year: number, monthIndex: number): string[] {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const out: string[] = [];
  for (let d = 1; d <= daysInMonth; d += 1) {
    out.push(toISODate(new Date(year, monthIndex, d)));
  }
  return out;
}

/** Returns every ISO YYYY-MM-DD date across `monthCount` consecutive months starting at (year, monthIndex). */
export function getMultiMonthDates(
  year: number,
  monthIndex: number,
  monthCount: number,
): string[] {
  const safeCount = Math.max(1, Math.min(12, Math.round(monthCount)));
  const out: string[] = [];
  for (let offset = 0; offset < safeCount; offset += 1) {
    const dt = new Date(year, monthIndex + offset, 1);
    out.push(...getMonthDates(dt.getFullYear(), dt.getMonth()));
  }
  return out;
}

/**
 * Collects all occupied nights (`[checkIn, checkOut)`) for confirmed bookings of a listing.
 * Checkout day itself is NOT occupied — a new guest can check in on the previous guest's check-out date.
 */
export function getBookedDatesForListing(
  listingId: string,
  bookings: Pick<Booking, "id" | "listingId" | "status" | "from" | "to" | "isTest">[],
  opts?: { includeTest?: boolean },
): {
  dates: Set<string>;
  byDate: Map<string, Pick<Booking, "id" | "listingId" | "status" | "from" | "to" | "isTest">>;
} {
  const dates = new Set<string>();
  const byDate = new Map<
    string,
    Pick<Booking, "id" | "listingId" | "status" | "from" | "to" | "isTest">
  >();
  for (const b of bookings) {
    if (b.listingId !== listingId) continue;
    if (b.status !== "confirmed" && b.status !== "checked_in") continue;
    if (!opts?.includeTest && b.isTest) continue;
    const nights = nightsBetween(b.from, b.to);
    for (let i = 0; i < nights; i += 1) {
      const iso = addDays(b.from, i);
      dates.add(iso);
      byDate.set(iso, b);
    }
  }
  return { dates, byDate };
}

/** Finds any dates in `candidateDates` that already belong to a confirmed booking night. */
export function findBookedConflictsInDates(
  listingId: string,
  bookings: Pick<Booking, "id" | "listingId" | "status" | "from" | "to" | "isTest">[],
  candidateDates: string[],
  opts?: { includeTest?: boolean },
): string[] {
  const { dates } = getBookedDatesForListing(listingId, bookings, opts);
  return candidateDates.filter((d) => dates.has(d));
}

/**
 * Checks whether `candidateTo` is a valid check-out date for `selectedFrom`
 * given `bookedDates` and `blockedDates` sets.
 *
 * Rule: Every NIGHT in `[selectedFrom, candidateTo)` must be free (neither booked nor owner-blocked).
 * The check-out date `candidateTo` itself MAY be booked or blocked (another guest checking in that afternoon).
 */
export function isValidStayRange(
  selectedFrom: string,
  candidateTo: string,
  bookedDates: Set<string>,
  blockedDates: Set<string>,
): boolean {
  if (!isValidISODate(selectedFrom) || !isValidISODate(candidateTo)) return false;
  if (candidateTo <= selectedFrom) return false;
  const nights = nightsBetween(selectedFrom, candidateTo);
  for (let i = 0; i < nights; i += 1) {
    const night = addDays(selectedFrom, i);
    if (bookedDates.has(night) || blockedDates.has(night)) return false;
  }
  return true;
}

/** One availability check for catalogue, form and browser-store writes. */
export function bookingIssue(
  listing: Pick<Listing, "id" | "minNights" | "guests" | "blockedDates">,
  bookings: Pick<Booking, "listingId" | "status" | "from" | "to">[],
  from: string,
  to: string,
  guests: number,
  today = toISODate(new Date()),
): string {
  if (!isValidISODate(from) || !isValidISODate(to)) return "Оберіть коректні дати";
  if (from < today) return "Дата заїзду не може бути в минулому";
  const nights = nightsBetween(from, to);
  if (nights < listing.minNights) return `Мінімальний термін — ${listing.minNights} ночей`;
  if (!Number.isInteger(guests) || guests < 1 || guests > listing.guests) {
    return "Перевищено кількість гостей";
  }
  if (hasBlockedNight(listing.blockedDates, from, to)) {
    return "Частина цих дат закрита власником";
  }
  // Half-open interval [from, to): allows check-out day === next check-in day!
  if (
    bookings.some(
      (b) =>
        b.listingId === listing.id &&
        (b.status === "confirmed" || b.status === "checked_in") &&
        from < b.to &&
        to > b.from,
    )
  ) {
    return "Ці дати вже заброньовано";
  }
  return "";
}
