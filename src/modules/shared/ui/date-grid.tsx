import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isValidStayRange } from "../booking-rules";
import { MONTHS_FULL, toISODate } from "../format";
import type { Currency } from "../types";

export interface BookedDayMeta {
  bookingId: string;
  guestName?: string;
  from: string;
  to: string;
  status?: string;
}

export interface DateGridProps {
  mode?: "owner" | "traveler";
  blocked: string[];
  occupied?: string[];
  /** Optional ISO dates belonging to pending booking requests (owner mode). */
  pending?: string[];
  /** Optional ISO dates where a guest checks in (owner mode visual marker). */
  checkInDates?: string[];
  /** Optional ISO dates where a guest checks out (owner mode visual marker). */
  checkOutDates?: string[];
  /** Optional map of ISO date -> nightly price. */
  prices?: Record<string, number>;
  currency?: Currency;
  /** Optional map of ISO date -> owner block reason. */
  blockedReasons?: Record<string, string>;
  /** Optional map of ISO date -> booking metadata (for tooltips & owner inspection). */
  bookedInfo?: Record<string, BookedDayMeta>;
  /** Owner mode: toggle a free/blocked date. Traveler mode fallback if onRangeChange omitted. */
  onToggle?: (date: string) => void;
  /** Owner mode: optional handler to inspect/select any day (for mobile contextual drawer). */
  onSelectDay?: (date: string) => void;
  /** Owner mode: called when owner clicks a confirmed booked date so details/warning can be shown. */
  onSelectBooked?: (date: string, info?: BookedDayMeta) => void;
  /** Traveler mode: currently selected check-in / check-out range. */
  selectedFrom?: string;
  selectedTo?: string;
  /** Traveler mode: called when user picks check-in and/or check-out dates. */
  onRangeChange?: (from: string, to: string) => void;
  /** Optional controlled/initial calendar month. Defaults to current real month. */
  initialYear?: number;
  initialMonth?: number;
  onMonthChange?: (year: number, monthIndex: number) => void;
  /** Optional highlight of a focused/inspected date (owner mode). */
  focusedDate?: string;
  /** Minimum nights hint for traveler range selection. */
  minNights?: number;
  todayIso?: string;
}

const CURRENCY_SYM: Record<Currency, string> = {
  UAH: "₴",
  EUR: "€",
  USD: "$",
};

function formatCompactPrice(amount: number, currency: Currency): string {
  if (amount >= 10000) {
    return `${Math.round(amount / 100) / 10}k${CURRENCY_SYM[currency]}`;
  }
  return `${amount.toLocaleString("uk-UA")}${CURRENCY_SYM[currency]}`;
}

export function DateGrid({
  mode = "owner",
  blocked,
  occupied = [],
  pending = [],
  checkInDates = [],
  checkOutDates = [],
  prices = {},
  currency = "UAH",
  blockedReasons = {},
  bookedInfo = {},
  onToggle,
  onSelectDay,
  onSelectBooked,
  selectedFrom = "",
  selectedTo = "",
  onRangeChange,
  initialYear,
  initialMonth,
  onMonthChange,
  focusedDate = "",
  todayIso,
}: DateGridProps) {
  const nowDate = useMemo(() => new Date(), []);
  const today = todayIso ?? toISODate(nowDate);
  const [month, setMonth] = useState(initialMonth ?? nowDate.getMonth());
  const [year, setYear] = useState(initialYear ?? nowDate.getFullYear());

  const blockedSet = useMemo(() => new Set(blocked), [blocked]);
  const occupiedSet = useMemo(() => new Set(occupied), [occupied]);
  const pendingSet = useMemo(() => new Set(pending), [pending]);
  const checkInSet = useMemo(() => new Set(checkInDates), [checkInDates]);
  const checkOutSet = useMemo(() => new Set(checkOutDates), [checkOutDates]);

  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const moveMonth = (delta: number) => {
    const next = new Date(year, month + delta, 1);
    const nextY = next.getFullYear();
    const nextM = next.getMonth();
    setYear(nextY);
    setMonth(nextM);
    onMonthChange?.(nextY, nextM);
  };

  const jumpToday = () => {
    const curY = nowDate.getFullYear();
    const curM = nowDate.getMonth();
    setYear(curY);
    setMonth(curM);
    onMonthChange?.(curY, curM);
  };

  const isCurrentMonth = year === nowDate.getFullYear() && month === nowDate.getMonth();
  const pickingCheckOut = mode === "traveler" && Boolean(selectedFrom) && !selectedTo;

  const handleDayClick = (date: string) => {
    const isBooked = occupiedSet.has(date);
    const isBlocked = blockedSet.has(date);

    if (mode === "owner") {
      if (isBooked) {
        onSelectBooked?.(date, bookedInfo[date]);
        onSelectDay?.(date);
        return;
      }
      if (onSelectDay) {
        onSelectDay(date);
        return;
      }
      onToggle?.(date);
      return;
    }

    // Traveler mode
    if (date < today) return;

    if (!onRangeChange) {
      if (!isBooked && !isBlocked) onToggle?.(date);
      return;
    }

    // Step 2: selecting check-out after check-in
    if (selectedFrom && !selectedTo) {
      if (date <= selectedFrom) {
        if (!isBooked && !isBlocked) {
          onRangeChange(date, "");
        }
        return;
      }
      if (isValidStayRange(selectedFrom, date, occupiedSet, blockedSet)) {
        onRangeChange(selectedFrom, date);
        return;
      }
      if (!isBooked && !isBlocked) {
        onRangeChange(date, "");
      }
      return;
    }

    // Step 1: selecting fresh check-in
    if (isBooked || isBlocked) return;
    onRangeChange(date, "");
  };

  const showPendingLegend = mode === "owner" && pending.length > 0;
  const showTurnoverLegend = mode === "owner" && (checkInDates.length > 0 || checkOutDates.length > 0);

  return (
    <div className="min-w-0">
      <div className="mb-3 flex items-center justify-between gap-1.5">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-10 shrink-0"
          aria-label="Попередній місяць"
          onClick={() => moveMonth(-1)}
        >
          <ChevronLeft className="size-5" />
        </Button>
        <div className="flex min-w-0 items-center gap-1.5">
          <h3 className="truncate text-sm font-semibold sm:text-base">
            {MONTHS_FULL[month]} {year}
          </h3>
          {!isCurrentMonth && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 shrink-0 px-2 text-xs text-muted-foreground"
              onClick={jumpToday}
            >
              Сьогодні
            </Button>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-10 shrink-0"
          aria-label="Наступний місяць"
          onClick={() => moveMonth(1)}
        >
          <ChevronRight className="size-5" />
        </Button>
      </div>

      {mode === "traveler" && pickingCheckOut && (
        <p className="mb-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs text-foreground">
          Оберіть дату виїзду (день виїзду може збігатися з днем заїзду наступного гостя).
        </p>
      )}

      <div className="grid grid-cols-7 gap-0.5 sm:gap-1">
        {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"].map((d) => (
          <span
            key={d}
            className="py-1 text-center text-[11px] font-medium text-muted-foreground sm:text-xs"
          >
            {d}
          </span>
        ))}
        {Array.from({ length: firstWeekday }, (_, i) => (
          <span key={`empty-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const dayNum = i + 1;
          const date = toISODate(new Date(year, month, dayNum));
          const isBooked = occupiedSet.has(date);
          const isPending = mode === "owner" && !isBooked && pendingSet.has(date);
          const isBlocked = !isBooked && blockedSet.has(date);
          const isCheckIn = mode === "owner" && checkInSet.has(date);
          const isCheckOut = mode === "owner" && checkOutSet.has(date);
          const isPast = date < today;
          const isToday = date === today;
          const isStart = mode === "traveler" && selectedFrom === date;
          const isEnd = mode === "traveler" && selectedTo === date;
          const isInRange =
            mode === "traveler" &&
            Boolean(selectedFrom && selectedTo) &&
            date > selectedFrom &&
            date < selectedTo;

          const canBeCheckoutOnly =
            mode === "traveler" &&
            pickingCheckOut &&
            (isBooked || isBlocked) &&
            date > selectedFrom &&
            isValidStayRange(selectedFrom, date, occupiedSet, blockedSet);

          const disabled =
            mode === "traveler"
              ? isPast || ((isBooked || isBlocked) && !canBeCheckoutOnly)
              : false;

          const reasonText = blockedReasons[date];
          const bookingMeta = bookedInfo[date];
          const statusTitle = isBooked
            ? bookingMeta
              ? `Заброньовано (${bookingMeta.from} — ${bookingMeta.to}${bookingMeta.guestName ? `, ${bookingMeta.guestName}` : ""})`
              : "Заброньовано"
            : isPending
              ? bookingMeta
                ? `Запит на бронювання (${bookingMeta.from} — ${bookingMeta.to}${bookingMeta.guestName ? `, ${bookingMeta.guestName}` : ""})`
                : "Запит на бронювання"
              : isBlocked
                ? reasonText
                  ? `Закрито власником: ${reasonText}`
                  : "Закрито власником"
                : canBeCheckoutOnly
                  ? "Доступно лише як дата виїзду"
                  : "Вільно";

          const priceVal = prices[date];
          const isFocused = mode === "owner" && focusedDate === date;

          return (
            <button
              key={date}
              type="button"
              disabled={disabled}
              title={`${date} — ${statusTitle}${priceVal ? ` · ${formatCompactPrice(priceVal, currency)}` : ""}`}
              aria-label={`${date} — ${statusTitle}`}
              aria-pressed={mode === "owner" ? isBlocked || isFocused : isStart || isEnd || isInRange}
              data-date={date}
              data-state={
                isStart || isEnd
                  ? "selected"
                  : isInRange
                    ? "in-range"
                    : isBooked
                      ? "booked"
                      : isPending
                        ? "pending"
                        : isBlocked
                          ? "blocked"
                          : "available"
              }
              onClick={() => handleDayClick(date)}
              className={cn(
                "relative flex min-h-11 min-w-0 flex-col items-center justify-center rounded-lg border px-0.5 py-1 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-12 sm:px-1",
                !isBooked &&
                  !isPending &&
                  !isBlocked &&
                  !isStart &&
                  !isEnd &&
                  !isInRange &&
                  "border-border/70 bg-background text-foreground hover:border-primary/50 hover:bg-primary/5",
                isBooked &&
                  !isEnd &&
                  "border-amber-500/45 bg-amber-500/15 text-amber-950 dark:border-amber-400/40 dark:bg-amber-500/20 dark:text-amber-100",
                isPending &&
                  "border-info/45 bg-info/12 text-foreground",
                isBlocked &&
                  !isEnd &&
                  "border-destructive/30 bg-destructive/10 text-destructive/85 dark:border-destructive/40 dark:bg-destructive/15",
                canBeCheckoutOnly &&
                  "cursor-pointer border-dashed border-primary/70 ring-1 ring-primary/40 hover:bg-primary/15",
                (isStart || isEnd) &&
                  "border-primary bg-primary text-primary-foreground shadow-xs",
                isInRange && "border-primary/30 bg-primary/15 text-foreground",
                isToday && !isStart && !isEnd && "ring-1 ring-primary/60",
                isFocused && "ring-2 ring-primary ring-offset-1",
                isPast && mode === "traveler" && "cursor-not-allowed opacity-40",
                isPast && mode === "owner" && !isBooked && !isBlocked && !isPending && "opacity-60",
                disabled && "cursor-not-allowed",
              )}
            >
              {(isCheckIn || isCheckOut) && (
                <span className="pointer-events-none absolute right-1 top-1 flex gap-0.5" aria-hidden>
                  {isCheckIn && <span className="size-1.5 rounded-full bg-success" />}
                  {isCheckOut && <span className="size-1.5 rounded-full bg-ember" />}
                </span>
              )}
              <span
                className={cn(
                  "tabular text-xs font-semibold leading-tight",
                  (isBooked || isBlocked) && !isEnd && "line-through decoration-2",
                )}
              >
                {dayNum}
              </span>
              {isBooked && !isEnd ? (
                <span className="mt-0.5 max-w-full truncate text-[8px] font-medium leading-none opacity-90 sm:text-[9px]">
                  {canBeCheckoutOnly ? "Виїзд" : "Бронь"}
                </span>
              ) : isPending ? (
                <span className="mt-0.5 max-w-full truncate text-[8px] font-medium leading-none text-info sm:text-[9px]">
                  Запит
                </span>
              ) : isBlocked && !isEnd ? (
                <span className="mt-0.5 max-w-full truncate text-[8px] font-medium leading-none opacity-85 sm:text-[9px]">
                  {canBeCheckoutOnly ? "Виїзд" : "Закрито"}
                </span>
              ) : priceVal ? (
                <span
                  className={cn(
                    "tabular mt-0.5 max-w-full truncate text-[8px] leading-none sm:text-[9px]",
                    isStart || isEnd ? "text-primary-foreground/90" : "text-muted-foreground",
                  )}
                >
                  {formatCompactPrice(priceVal, currency)}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Clear legend */}
      <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 border-t pt-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-3 rounded border border-border bg-background" />
          Вільно
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex size-3 items-center justify-center rounded border border-amber-500/60 bg-amber-500/20 text-[8px] font-bold text-amber-900 line-through dark:text-amber-200">
            5
          </span>
          Заброньовано
        </span>
        {showPendingLegend && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-3 rounded border border-info/50 bg-info/15" />
            Запит
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex size-3 items-center justify-center rounded border border-destructive/40 bg-destructive/15 text-[8px] font-bold text-destructive line-through">
            5
          </span>
          Закрито власником
        </span>
        {showTurnoverLegend && (
          <>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block size-2 rounded-full bg-success" />
              Заїзд
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block size-2 rounded-full bg-ember" />
              Виїзд
            </span>
          </>
        )}
        {mode === "traveler" && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-3 rounded border border-primary bg-primary" />
            Обраний період
          </span>
        )}
      </div>
    </div>
  );
}
