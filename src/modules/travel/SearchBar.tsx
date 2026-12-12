import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Loader2,
  MapPin,
  Minus,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  fmtDate,
  guestsLabel,
  MONTHS_FULL,
  nightsBetween,
  nightsLabel,
  plural,
  toISODate,
} from "@/modules/shared/format";
import { useApp } from "@/modules/shared/store";
import {
  searchUkraineLocations,
  settlementShortType,
  type GeoSearchItem,
} from "@/modules/shared/ukraine-geo";
import { inputClass } from "@/modules/shared/ui/primitives";
import { useUkraineGeo } from "@/modules/shared/ui/settlement-picker";

export type SearchPanel = "destination" | "dates" | "guests" | null;

export interface SearchValue {
  q: string;
  geo?: string;
  from: string;
  to: string;
  adults: number;
  children: number;
  infants: number;
  guests: number;
}

const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"] as const;
const MAX_GUESTS = 16;
const MAX_INFANTS = 5;

function normalizeSearchValue(v: Partial<SearchValue>): SearchValue {
  const adults = Math.max(1, Math.min(MAX_GUESTS, Math.floor(v.adults ?? v.guests ?? 1)));
  const children = Math.max(0, Math.min(MAX_GUESTS - adults, Math.floor(v.children ?? 0)));
  const infants = Math.max(0, Math.min(MAX_INFANTS, Math.floor(v.infants ?? 0)));
  return {
    q: v.q ?? "",
    geo: v.geo ?? "",
    from: v.from ?? "",
    to: v.to ?? "",
    adults,
    children,
    infants,
    guests: adults + children,
  };
}

function serializeValue(v: SearchValue): string {
  return `${v.q}|${v.geo ?? ""}|${v.from}|${v.to}|${v.adults}|${v.children}|${v.infants}`;
}

function formatGuestsTrigger(v: SearchValue): string {
  const base = guestsLabel(v.adults + v.children);
  if (v.infants > 0) {
    return `${base}, ${plural(v.infants, "нем.", "нем.", "нем.")}`;
  }
  return base;
}

function formatGuestsFull(v: SearchValue): string {
  const parts = [guestsLabel(v.adults + v.children)];
  if (v.infants > 0) {
    parts.push(plural(v.infants, "немовля", "немовляти", "немовлят"));
  }
  return parts.join(", ");
}

function RangeCalendarPanel({
  from,
  to,
  today,
  onSelectRange,
  onReset,
  onClose,
}: {
  from: string;
  to: string;
  today: string;
  onSelectRange: (nextFrom: string, nextTo: string, shouldClose: boolean) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const minDate = today || toISODate(new Date());
  const initialDate = useMemo(() => {
    const ref = from || minDate;
    const [y, m] = ref.split("-").map(Number);
    return {
      year: y && Number.isFinite(y) ? y : new Date().getFullYear(),
      month: m && Number.isFinite(m) ? m - 1 : new Date().getMonth(),
    };
  }, [from, minDate]);

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const firstWeekday = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const nights = from && to ? nightsBetween(from, to) : 0;

  const handleDayClick = (iso: string) => {
    if (iso < minDate) return;
    // Start a fresh range if no check-in yet, or both dates are already selected, or clicked before/on check-in
    if (!from || (from && to) || iso <= from) {
      onSelectRange(iso, "", false);
      return;
    }
    // Second click after check-in completes the range and closes calendar
    onSelectRange(from, iso, true);
  };

  return (
    <div
      role="dialog"
      aria-label="Вибір дат подорожі"
      data-testid="search-popover-dates"
      className="w-full"
    >
      <div className="mb-3 flex items-center justify-between gap-2 border-b pb-2.5">
        <div>
          <p className="text-sm font-semibold text-foreground">Оберіть дати подорожі</p>
          <p className="text-xs text-muted-foreground">
            {from && to
              ? `${fmtDate(from, false)} – ${fmtDate(to, false)} · ${nightsLabel(nights)}`
              : from
                ? `Заїзд ${fmtDate(from, false)} — оберіть дату виїзду`
                : "Оберіть дату заїзду, а потім дату виїзду"}
          </p>
        </div>
        <button
          type="button"
          aria-label="Закрити календар"
          onClick={onClose}
          className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2 rounded-lg bg-muted/60 p-2 text-xs">
        <div
          className={cn(
            "rounded-md px-2.5 py-1.5",
            !from || (from && to) ? "bg-card shadow-xs" : "bg-transparent",
          )}
        >
          <span className="block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Заїзд
          </span>
          <span className="font-medium text-foreground">
            {from ? fmtDate(from, true) : "Не обрано"}
          </span>
        </div>
        <div
          className={cn(
            "rounded-md px-2.5 py-1.5",
            from && !to ? "bg-card ring-1 ring-primary/40 shadow-xs" : "bg-transparent",
          )}
        >
          <span className="block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Виїзд
          </span>
          <span className="font-medium text-foreground">
            {to ? fmtDate(to, true) : "Не обрано"}
          </span>
        </div>
      </div>

      <div className="mb-2.5 flex items-center justify-between">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Попередній місяць"
          onClick={() => shiftMonth(-1)}
          className="size-8 rounded-full"
        >
          <ChevronLeft className="size-4" />
        </Button>
        <span className="text-sm font-semibold" data-testid="calendar-month-label">
          {MONTHS_FULL[viewMonth]} {viewYear}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Наступний місяць"
          onClick={() => shiftMonth(1)}
          className="size-8 rounded-full"
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((day) => (
          <span key={day} className="py-1 text-[11px] font-medium text-muted-foreground">
            {day}
          </span>
        ))}
        {Array.from({ length: firstWeekday }, (_, idx) => (
          <span key={`empty-${idx}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, idx) => {
          const dayNum = idx + 1;
          const iso = toISODate(new Date(viewYear, viewMonth, dayNum));
          const isPast = iso < minDate;
          const isStart = from === iso;
          const isEnd = to === iso;
          const isInRange = Boolean(from && to && iso > from && iso < to);
          const isToday = iso === minDate;

          return (
            <button
              key={iso}
              type="button"
              disabled={isPast}
              data-testid={`calendar-day-${iso}`}
              aria-label={`${dayNum} ${MONTHS_FULL[viewMonth]} ${viewYear}`}
              aria-pressed={isStart || isEnd || isInRange}
              onClick={() => handleDayClick(iso)}
              className={cn(
                "tabular flex h-9 w-full items-center justify-center rounded-md text-xs font-medium transition-colors",
                isPast && "cursor-not-allowed text-muted-foreground/35",
                !isPast && !isStart && !isEnd && !isInRange && "hover:bg-accent",
                isInRange && "bg-primary/15 text-foreground hover:bg-primary/25",
                (isStart || isEnd) && "bg-forest-deep text-ink-foreground font-semibold",
                isToday && !isStart && !isEnd && "ring-1 ring-primary/40",
              )}
            >
              {dayNum}
            </button>
          );
        })}
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-2 border-t pt-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="calendar-reset-dates"
          onClick={onReset}
          className="text-xs"
        >
          Будь-які дати
        </Button>
        <Button type="button" size="sm" onClick={onClose} className="text-xs">
          Готово
        </Button>
      </div>
    </div>
  );
}

function GuestCounterRow({
  label,
  hint,
  value,
  min,
  max,
  testIdPrefix,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  testIdPrefix: string;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        <button
          type="button"
          data-testid={`${testIdPrefix}-dec`}
          aria-label={`Зменшити кількість: ${label}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className="grid size-8 place-items-center rounded-full border border-input bg-background text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Minus className="size-3.5" />
        </button>
        <span
          data-testid={`${testIdPrefix}-count`}
          className="tabular w-6 text-center text-sm font-semibold"
        >
          {value}
        </span>
        <button
          type="button"
          data-testid={`${testIdPrefix}-inc`}
          aria-label={`Збільшити кількість: ${label}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className="grid size-8 place-items-center rounded-full border border-input bg-background text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

export function SearchBar({
  value,
  onSubmit,
  today,
}: {
  value: SearchValue;
  onSubmit: (v: SearchValue) => void;
  today: string;
}) {
  const app = useApp();
  const { index, loading } = useUkraineGeo();
  const normalizedProp = useMemo(() => normalizeSearchValue(value), [value]);
  const propKey = serializeValue(normalizedProp);

  const [activePanel, setActivePanel] = useState<SearchPanel>(null);
  const [draft, setDraft] = useState<SearchValue>(normalizedProp);
  const [activeIdx, setActiveIdx] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const destinationInputRef = useRef<HTMLInputElement>(null);
  const lastPropKeyRef = useRef(propKey);

  // Sync draft only when external URL value changes — NEVER overwrite unsaved field picks on popover switch!
  useEffect(() => {
    if (lastPropKeyRef.current !== propKey) {
      lastPropKeyRef.current = propKey;
      setDraft(normalizedProp);
    }
  }, [propKey, normalizedProp]);

  // Focus destination input ONLY when destination panel is explicitly opened
  useEffect(() => {
    if (activePanel === "destination") {
      destinationInputRef.current?.focus();
    }
  }, [activePanel]);

  // Close active popover on outside click or Escape key (preserving all selected parameters)
  useEffect(() => {
    if (!activePanel) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setActivePanel(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActivePanel(null);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [activePanel]);

  const disabledRegions = useMemo(
    () => app.regions.filter((r) => !r.enabled).map((r) => r.id),
    [app.regions],
  );

  const suggestions: GeoSearchItem[] = useMemo(() => {
    if (!index) return [];
    return searchUkraineLocations(index, draft.q, {
      limit: draft.q.trim() ? 8 : 6,
      includeRegions: true,
      disabledRegions,
    });
  }, [index, draft.q, disabledRegions]);

  useEffect(() => {
    setActiveIdx(0);
  }, [draft.q]);

  const togglePanel = (panel: Exclude<SearchPanel, null>) => {
    setActivePanel((current) => (current === panel ? null : panel));
  };

  const handleSelectDestination = (item: GeoSearchItem) => {
    setDraft((prev) => ({
      ...prev,
      q: item.name,
      geo: item.code,
    }));
    setActivePanel(null);
  };

  const handleClearDestination = () => {
    setDraft((prev) => ({
      ...prev,
      q: "",
      geo: "",
    }));
  };

  const handleSubmitSearch = () => {
    let finalDraft = draft;
    // If user typed a settlement query without clicking an option, resolve the top suggestion cleanly
    if (draft.q.trim() && !draft.geo && suggestions[0]) {
      finalDraft = {
        ...draft,
        q: suggestions[0].name,
        geo: suggestions[0].code,
      };
      setDraft(finalDraft);
    }
    const clean = normalizeSearchValue(finalDraft);
    lastPropKeyRef.current = serializeValue(clean);
    onSubmit(clean);
    setActivePanel(null);
  };

  const handleClearAll = () => {
    const empty = normalizeSearchValue({
      q: "",
      geo: "",
      from: "",
      to: "",
      adults: 1,
      children: 0,
      infants: 0,
      guests: 1,
    });
    setDraft(empty);
    lastPropKeyRef.current = serializeValue(empty);
    onSubmit(empty);
    setActivePanel(null);
  };

  const datesDisplay =
    draft.from && draft.to
      ? `${fmtDate(draft.from, false)} – ${fmtDate(draft.to, false)}`
      : draft.from
        ? `${fmtDate(draft.from, false)} – …`
        : "Будь-які дати";

  const hasAnySelection = Boolean(
    draft.q || draft.geo || draft.from || draft.to || draft.adults > 1 || draft.children > 0 || draft.infants > 0,
  );
  const hasQuery = draft.q.trim().length > 0;
  const seg =
    "flex min-w-0 items-center gap-1.5 px-2 py-2 text-left text-xs transition-colors hover:bg-accent/60 sm:gap-2 sm:px-3 sm:text-sm";

  return (
    <div ref={containerRef} className="relative w-full min-w-0">
      <div className="glass flex h-11 w-full min-w-0 items-stretch overflow-hidden rounded-full">
        <div className="flex min-w-0 flex-1 items-stretch divide-x divide-foreground/10">
          {/* FIELD 1: Destination ("Куди їдемо?") */}
          <button
            type="button"
            data-testid="search-trigger-destination"
            aria-label="Куди їдемо?"
            aria-expanded={activePanel === "destination"}
            aria-haspopup="dialog"
            onClick={() => togglePanel("destination")}
            className={cn(
              seg,
              "flex-[1.2] pl-3 sm:flex-1 sm:pl-4",
              activePanel === "destination" && "bg-accent/80",
            )}
          >
            <MapPin className="size-3.5 shrink-0 text-primary sm:size-4" />
            <span className={cn("truncate", draft.q ? "font-medium" : "text-muted-foreground")}>
              {draft.q || "Куди їдемо?"}
            </span>
          </button>

          {/* FIELD 2: Dates ("Будь-які дати") */}
          <button
            type="button"
            data-testid="search-trigger-dates"
            aria-label="Будь-які дати"
            aria-expanded={activePanel === "dates"}
            aria-haspopup="dialog"
            onClick={() => togglePanel("dates")}
            className={cn(
              seg,
              "flex-1 sm:flex-none",
              activePanel === "dates" && "bg-accent/80",
            )}
          >
            <CalendarDays className="size-3.5 shrink-0 text-primary sm:size-4" />
            <span
              className={cn(
                "truncate",
                draft.from ? "font-medium text-foreground" : "text-muted-foreground sm:text-foreground",
              )}
            >
              {datesDisplay}
            </span>
          </button>

          {/* FIELD 3: Guests ("Один гість") */}
          <button
            type="button"
            data-testid="search-trigger-guests"
            aria-label="Кількість гостей"
            aria-expanded={activePanel === "guests"}
            aria-haspopup="dialog"
            onClick={() => togglePanel("guests")}
            className={cn(
              seg,
              "shrink-0",
              activePanel === "guests" && "bg-accent/80",
            )}
          >
            <Users className="size-3.5 shrink-0 text-primary sm:size-4" />
            <span className="truncate">{formatGuestsTrigger(draft)}</span>
          </button>
        </div>

        {hasAnySelection && (
          <button
            type="button"
            data-testid="search-clear-all"
            aria-label="Очистити пошук"
            onClick={handleClearAll}
            className="grid w-8 shrink-0 place-items-center text-muted-foreground hover:text-foreground sm:w-9"
          >
            <X className="size-4" />
          </button>
        )}

        <button
          type="button"
          data-testid="search-submit-button"
          aria-label="Шукати"
          onClick={handleSubmitSearch}
          className="m-1 grid aspect-square shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <Search className="size-4" />
        </button>
      </div>

      {/* INDEPENDENT POPOVER 1: Destination Picker */}
      {activePanel === "destination" && (
        <div
          role="dialog"
          aria-label="Вибір населеного пункту"
          data-testid="search-popover-destination"
          className="absolute left-0 top-full z-50 mt-2.5 w-[min(92vw,26rem)] animate-rise rounded-xl border bg-popover p-4 text-popover-foreground shadow-float"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-foreground">Куди їдемо?</span>
            {loading && (
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <Loader2 className="size-3 animate-spin" /> Завантаження бази…
              </span>
            )}
          </div>

          <div className="relative">
            <input
              ref={destinationInputRef}
              type="text"
              data-testid="destination-input"
              aria-label="Пошук населеного пункту"
              value={draft.q}
              onChange={(e) => setDraft((prev) => ({ ...prev, q: e.target.value, geo: "" }))}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" && suggestions.length > 0) {
                  e.preventDefault();
                  setActiveIdx((i) => (i + 1) % suggestions.length);
                } else if (e.key === "ArrowUp" && suggestions.length > 0) {
                  e.preventDefault();
                  setActiveIdx((i) => (i - 1 + suggestions.length) % suggestions.length);
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (hasQuery && suggestions[activeIdx]) {
                    handleSelectDestination(suggestions[activeIdx]!);
                  } else {
                    setActivePanel(null);
                  }
                }
              }}
              placeholder="Місто, селище, село або область (напр. Космач)"
              className={cn(inputClass, "pr-9")}
            />
            {draft.q && (
              <button
                type="button"
                data-testid="destination-clear-button"
                aria-label="Очистити місце"
                onClick={() => {
                  handleClearDestination();
                  destinationInputRef.current?.focus();
                }}
                className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          <div className="mt-3">
            {!hasQuery ? (
              <div>
                <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Популярні напрямки
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {suggestions.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => handleSelectDestination(item)}
                      className="rounded-full border px-3 py-1 text-xs font-medium transition-colors hover:bg-accent"
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : suggestions.length > 0 ? (
              <div
                role="listbox"
                aria-label="Знайдені населені пункти"
                className="max-h-60 divide-y overflow-y-auto rounded-lg border bg-background/80"
              >
                {suggestions.map((item, idx) => (
                  <button
                    key={item.code}
                    type="button"
                    role="option"
                    aria-selected={idx === activeIdx}
                    onClick={() => handleSelectDestination(item)}
                    className={cn(
                      "flex w-full items-start gap-2.5 px-3 py-2 text-left transition-colors",
                      idx === activeIdx ? "bg-accent" : "hover:bg-accent/60",
                    )}
                  >
                    <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {item.kind === "settlement" && item.type
                          ? `${settlementShortType(item.type)} `
                          : ""}
                        {item.name}
                      </span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {item.subtitle}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            ) : !loading ? (
              <p className="rounded-lg border border-dashed px-3 py-2.5 text-xs text-muted-foreground">
                Населених пунктів за запитом «{draft.q.trim()}» не знайдено. Перевірте написання або
                натисніть кнопку пошуку для пошуку за назвою об&apos;єкта.
              </p>
            ) : null}
          </div>
        </div>
      )}

      {/* INDEPENDENT POPOVER 2: Calendar Range Picker */}
      {activePanel === "dates" && (
        <div className="absolute left-1/2 top-full z-50 mt-2.5 w-[min(92vw,22rem)] -translate-x-1/2 animate-rise rounded-xl border bg-popover p-4 text-popover-foreground shadow-float">
          <RangeCalendarPanel
            from={draft.from}
            to={draft.to}
            today={today}
            onSelectRange={(nextFrom, nextTo, shouldClose) => {
              setDraft((prev) => ({ ...prev, from: nextFrom, to: nextTo }));
              if (shouldClose) setActivePanel(null);
            }}
            onReset={() => {
              setDraft((prev) => ({ ...prev, from: "", to: "" }));
              setActivePanel(null);
            }}
            onClose={() => setActivePanel(null)}
          />
        </div>
      )}

      {/* INDEPENDENT POPOVER 3: Guests Picker */}
      {activePanel === "guests" && (
        <div
          role="dialog"
          aria-label="Вибір кількості гостей"
          data-testid="search-popover-guests"
          className="absolute right-0 top-full z-50 mt-2.5 w-[min(92vw,21rem)] animate-rise rounded-xl border bg-popover p-4 text-popover-foreground shadow-float"
        >
          <div className="mb-1 flex items-center justify-between border-b pb-2.5">
            <div>
              <p className="text-sm font-semibold text-foreground">Кількість гостей</p>
              <p className="text-xs text-muted-foreground">Разом: {formatGuestsFull(draft)}</p>
            </div>
            <button
              type="button"
              aria-label="Закрити вибір гостей"
              onClick={() => setActivePanel(null)}
              className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="divide-y">
            <GuestCounterRow
              label="Дорослі"
              hint="Від 13 років"
              value={draft.adults}
              min={1}
              max={MAX_GUESTS - draft.children}
              testIdPrefix="guests-adults"
              onChange={(adults) =>
                setDraft((prev) => ({
                  ...prev,
                  adults,
                  guests: adults + prev.children,
                }))
              }
            />
            <GuestCounterRow
              label="Діти"
              hint="Віком 2–12 років"
              value={draft.children}
              min={0}
              max={MAX_GUESTS - draft.adults}
              testIdPrefix="guests-children"
              onChange={(children) =>
                setDraft((prev) => ({
                  ...prev,
                  children,
                  guests: prev.adults + children,
                }))
              }
            />
            <GuestCounterRow
              label="Немовлята"
              hint="До 2 років"
              value={draft.infants}
              min={0}
              max={MAX_INFANTS}
              testIdPrefix="guests-infants"
              onChange={(infants) =>
                setDraft((prev) => ({
                  ...prev,
                  infants,
                }))
              }
            />
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 border-t pt-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="guests-reset-button"
              onClick={() =>
                setDraft((prev) => ({
                  ...prev,
                  adults: 1,
                  children: 0,
                  infants: 0,
                  guests: 1,
                }))
              }
              className="text-xs"
            >
              Скинути
            </Button>
            <Button
              type="button"
              size="sm"
              data-testid="guests-done-button"
              onClick={() => setActivePanel(null)}
              className="text-xs"
            >
              Готово
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
