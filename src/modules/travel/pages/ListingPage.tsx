import { getRouteApi, Link, useHydrated, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  Bath,
  BedDouble,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  DoorOpen,
  Flag,
  Images,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Star,
  Users,
  Wallet,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  AMENITY_LABELS,
  CANCELLATION,
  CATEGORY_MAP,
  DIRECT_PAYMENT_METHOD_LABELS,
} from "@/modules/shared/catalog";
import { addDays, fmtDate, money, nightsLabel, toISODate } from "@/modules/shared/format";
import { bookingIssue, getMonthDates } from "@/modules/shared/booking-rules";
import { isVisibleToTravelers } from "@/modules/shared/rules";
import {
  calcPrice,
  priceForDate,
  resolveEffectiveCommissionPct,
} from "@/modules/shared/pricing";
import {
  canUseTestMode,
  createBooking,
  getLockedBookingsForAvailability,
  isDemoListingRecord,
  loginWithGoogle,
  reportListing,
  sendTravelerMessage,
  setRole,
  useApp,
  useAuthSession,
  useBookingLocks,
} from "@/modules/shared/store";
import type { DirectPaymentMethod, Listing } from "@/modules/shared/types";
import { DateGrid } from "@/modules/shared/ui/date-grid";
import { EmailVerificationCard } from "@/modules/shared/ui/email-verification-card";
import {
  Avatar,
  Empty,
  inputClass,
  ListingStatusPill,
  Stepper,
} from "@/modules/shared/ui/primitives";
import { FavButton } from "../ListingCard";
import { LocationMap } from "../maps";
import { TravelShell } from "../TravelShell";

const route = getRouteApi("/listing/$id");

function Gallery({ photos, title }: { photos: string[]; title: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const shown = photos.slice(0, 5);
  const current = open ?? 0;
  const step = (d: number) => setOpen((current + d + photos.length) % photos.length);
  return (
    <>
      <div className="no-scrollbar -mx-3 flex snap-x snap-mandatory gap-2 overflow-x-auto px-3 md:hidden">
        {photos.map((p, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setOpen(i)}
            className="aspect-[4/3] w-[86%] shrink-0 snap-center overflow-hidden rounded-xl bg-secondary"
            aria-label={`Фото ${i + 1}`}
          >
            <img
              src={p}
              alt={`${title} — фото ${i + 1}`}
              width={1400}
              height={933}
              {...(i === 0 ? { fetchPriority: "high" as const } : { loading: "lazy" as const })}
              className="size-full object-cover"
            />
          </button>
        ))}
      </div>
      <div className="relative hidden h-[27rem] grid-cols-4 grid-rows-2 gap-2 overflow-hidden rounded-xl md:grid">
        {shown.map((p, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setOpen(i)}
            aria-label={`Фото ${i + 1}`}
            className={`group overflow-hidden bg-secondary ${i === 0 ? (shown.length > 1 ? "col-span-2 row-span-2" : "col-span-4 row-span-2") : shown.length === 2 ? "col-span-2 row-span-2" : shown.length === 3 ? "col-span-2" : shown.length === 4 && i === 3 ? "col-span-2" : ""}`}
          >
            <img
              src={p}
              alt={`${title} — фото ${i + 1}`}
              width={1400}
              height={933}
              {...(i === 0 ? { fetchPriority: "high" as const } : {})}
              className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          </button>
        ))}
        <Button
          variant="secondary"
          size="sm"
          className="absolute bottom-3 right-3 shadow-md"
          onClick={() => setOpen(0)}
        >
          <Images /> Усі фото ({photos.length})
        </Button>
      </div>
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent
          aria-describedby={undefined}
          className="max-w-5xl border-0 bg-ink p-3 text-ink-foreground sm:p-4"
        >
          <DialogTitle className="pr-8 text-sm font-medium">
            {title} · {current + 1} / {photos.length}
          </DialogTitle>
          <div className="relative">
            <img
              src={photos[current]}
              alt={`${title} — фото ${current + 1}`}
              className="max-h-[70vh] w-full rounded-lg object-contain"
            />
            <button
              type="button"
              aria-label="Попереднє фото"
              onClick={() => step(-1)}
              className="glass-ink absolute left-2 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full"
            >
              <ChevronLeft className="size-5" />
            </button>
            <button
              type="button"
              aria-label="Наступне фото"
              onClick={() => step(1)}
              className="glass-ink absolute right-2 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full"
            >
              <ChevronRight className="size-5" />
            </button>
          </div>
          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {photos.map((p, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setOpen(i)}
                aria-label={`Перейти до фото ${i + 1}`}
                className={`h-14 w-20 shrink-0 overflow-hidden rounded-md border-2 ${i === current ? "border-ember" : "border-transparent opacity-60"}`}
              >
                <img
                  src={p}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="size-full object-cover"
                />
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function BookingCard({
  listing,
  rating,
  from,
  to,
  onFromChange,
  onToChange,
}: {
  listing: Listing;
  rating?: number;
  from: string;
  to: string;
  onFromChange: (v: string) => void;
  onToChange: (v: string) => void;
}) {
  const app = useApp();
  const session = useAuthSession();
  useBookingLocks();
  const hydrated = useHydrated();
  const navigate = useNavigate();
  const def = CATEGORY_MAP[listing.category];
  const today = hydrated ? toISODate(new Date()) : "";
  const [guests, setGuests] = useState(Math.min(2, listing.guests));
  const [busy, setBusy] = useState(false);
  const host = app.users.find(
    (u) => u.id === listing.hostId || (listing.hostUid && u.uid === listing.hostUid),
  );
  const hostRestricted = Boolean(host?.newBookingsRestricted);
  const availableMethods: DirectPaymentMethod[] =
    listing.acceptedPaymentMethods && listing.acceptedPaymentMethods.length > 0
      ? listing.acceptedPaymentMethods
      : ["cash", "card_to_owner"];
  const [paymentMethod, setPaymentMethod] = useState<DirectPaymentMethod>(
    availableMethods[0] ?? "cash",
  );
  const selectedMethod: DirectPaymentMethod = availableMethods.includes(paymentMethod)
    ? paymentMethod
    : (availableMethods[0] ?? "cash");

  const effectiveCommissionPct = resolveEffectiveCommissionPct(app.settings, listing, host);
  const price = calcPrice(listing, from, to, guests, effectiveCommissionPct, 0);

  const isDemo = isDemoListingRecord(listing);
  const canTest = canUseTestMode(app, session);
  const [useTestBooking, setUseTestBooking] = useState(Boolean(isDemo || listing.isTest));
  const effectiveIsTest = Boolean(isDemo || listing.isTest || (canTest && useTestBooking));
  const demoBlockedForVisitor = isDemo && !canTest;

  const visible = isVisibleToTravelers(
    listing,
    app.disabledCategories,
    app.regions.filter((r) => !r.enabled).map((r) => r.id),
    app.settings.showDemoListings !== false,
    canTest,
  );
  const occupiedBookings = effectiveIsTest
    ? app.bookings.filter((b) => Boolean(b.isTest))
    : getLockedBookingsForAvailability(
        listing.id,
        app.bookings.filter((b) => !b.isTest),
      );
  const error = from && to ? bookingIssue(listing, occupiedBookings, from, to, guests) : "";
  const ready = Boolean(from && to) && !error && visible && !demoBlockedForVisitor && !hostRestricted;

  const book = async () => {
    if (demoBlockedForVisitor) {
      toast.info("Демонстраційне оголошення доступне лише для перегляду");
      return;
    }
    if (hostRestricted) {
      toast.error("Власник тимчасово обмежений у прийомі нових бронювань");
      return;
    }
    if (!session.uid) {
      toast.info("Увійдіть або зареєструйтеся, щоб завершити бронювання");
      void navigate({ to: "/login" });
      return;
    }
    if (!session.emailVerified) {
      toast.info("Спочатку підтвердіть електронну пошту");
      void navigate({ to: "/login" });
      return;
    }
    if (app.role !== "traveler") {
      setRole("traveler");
      toast.info("Робочий режим перемкнуто на мандрівника");
      return;
    }
    setBusy(true);
    try {
      const id = createBooking(listing.id, from, to, guests, {
        paymentMethod: selectedMethod,
        ...(effectiveIsTest ? { isTest: true } : {}),
      });
      toast.success(
        effectiveIsTest
          ? `Тестове бронювання ${id} (TEST) підтверджено`
          : `Бронювання ${id} підтверджено`,
        {
          description:
            "Дати закріплено в календарі. Оплата проживання — безпосередньо власнику при заселенні.",
        },
      );
      void navigate({ to: "/trips" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося створити бронювання");
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="rounded-xl border bg-card p-5 shadow-(--shadow-float) lg:sticky lg:top-20">
      <div className="flex items-baseline justify-between gap-2">
        <p>
          <span className="tabular font-display text-2xl font-semibold">
            {money(listing.price, listing.currency)}
          </span>{" "}
          <span className="text-sm text-muted-foreground">{def.unit}</span>
        </p>
        {(rating ?? listing.rating) > 0 && (
          <span className="tabular flex items-center gap-1 text-sm font-medium">
            <Star className="size-4 fill-ember text-ember" />{" "}
            {(rating ?? listing.rating).toFixed(1)}
          </span>
        )}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">Заїзд</span>
          <input
            type="date"
            aria-label="Дата заїзду"
            min={today}
            value={from}
            className={inputClass}
            onChange={(e) => {
              const v = e.target.value;
              onFromChange(v);
              if (v && (!to || to <= v)) onToChange(addDays(v, Math.max(1, listing.minNights)));
            }}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">Виїзд</span>
          <input
            type="date"
            aria-label="Дата виїзду"
            min={from ? addDays(from, 1) : today}
            value={to}
            onChange={(e) => onToChange(e.target.value)}
            className={inputClass}
          />
        </label>
      </div>
      <div className="mt-2">
        <Stepper label="Гості" value={guests} min={1} max={listing.guests} onChange={setGuests} />
      </div>
      <div className="mt-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">
            Спосіб оплати власнику при заселенні
          </span>
          <select
            aria-label="Спосіб оплати власнику"
            value={selectedMethod}
            onChange={(e) => setPaymentMethod(e.target.value as DirectPaymentMethod)}
            className={inputClass}
          >
            {availableMethods.map((m) => (
              <option key={m} value={m}>
                {DIRECT_PAYMENT_METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        </label>
        {listing.paymentInstructions && (
          <p className="mt-1.5 text-xs text-muted-foreground">{listing.paymentInstructions}</p>
        )}
      </div>
      {hostRestricted && (
        <p
          role="alert"
          className="mt-2 rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          Прийом нових бронювань для цього власника тимчасово обмежено платформою.
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="mt-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {from && to && !error && (
        <dl className="mt-4 space-y-1.5 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{nightsLabel(price.nights)}</dt>
            <dd className="tabular">{money(price.base, listing.currency)}</dd>
          </div>
          {price.extraGuests > 0 && (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Додаткові гості</dt>
              <dd className="tabular">{money(price.extraGuests, listing.currency)}</dd>
            </div>
          )}
          <div className="flex justify-between border-t pt-2 text-base font-semibold">
            <dt>Разом (власнику)</dt>
            <dd className="tabular" data-testid="booking-total">
              {money(price.total, listing.currency)}
            </dd>
          </div>
        </dl>
      )}
      <div className="mt-3 rounded-lg border bg-secondary/40 px-3 py-2 text-xs text-foreground/85">
        <p className="font-medium">Оплата безпосередньо власнику при заселенні</p>
        <p className="mt-0.5 text-muted-foreground">
          ROVVELA не приймає онлайн-оплату за проживання. Умови скасування:{" "}
          {CANCELLATION[listing.cancellation].text}
        </p>
      </div>
      {canTest && !isDemo && !listing.isTest && (
        <label className="mt-3 flex items-center gap-2 rounded-lg border border-amber-300/60 bg-amber-50/70 px-3 py-2 text-xs text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
          <input
            type="checkbox"
            checked={useTestBooking}
            onChange={(e) => setUseTestBooking(e.target.checked)}
            className="accent-primary"
          />
          <span>
            <strong>TEST MODE:</strong> створити ізольоване тестове бронювання
          </span>
        </label>
      )}
      {canTest && (isDemo || listing.isTest) && (
        <p className="mt-3 rounded-lg border border-amber-300/60 bg-amber-50/70 px-3 py-2 text-xs text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
          <strong>TEST MODE активний:</strong> бронювання пройде в ізольованому тестовому контурі.
        </p>
      )}
      <Button
        className="mt-4 h-11 w-full text-base"
        disabled={
          demoBlockedForVisitor ||
          hostRestricted ||
          busy ||
          !visible ||
          (session.uid !== null && session.emailVerified && app.role === "traveler" && !ready)
        }
        onClick={book}
      >
        {demoBlockedForVisitor
          ? "Демонстраційне оголошення — бронювання вимкнено"
          : hostRestricted
            ? "Нові бронювання тимчасово недоступні"
            : !session.uid
              ? "Увійти для бронювання"
              : !session.emailVerified
                ? "Підтвердіть email для бронювання"
                : app.role === "traveler"
                  ? effectiveIsTest
                    ? "Забронювати (TEST)"
                    : "Забронювати"
                  : "Перемкнутися на мандрівника"}
      </Button>
      {!session.uid && !demoBlockedForVisitor && (
        <p className="mt-2 text-center text-xs text-muted-foreground">
          Доступний вхід через Email, Google, Apple або Facebook{" "}
          <Link to="/login" className="font-medium text-primary hover:underline">
            на сторінці входу
          </Link>
        </p>
      )}
      <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="mt-px size-3.5 shrink-0" />
        {demoBlockedForVisitor
          ? "Це демонстраційне оголошення для ознайомлення з ROVVELA. Ви можете переглянути дати та розрахунок вартості; реальне бронювання вимкнене."
          : effectiveIsTest
            ? "Тестове бронювання (TEST) ізольоване від реальних фінансів, комісій і календаря гостей."
            : "Бронювання підтверджується автоматично, дати одразу закріплюються в календарі, а оплата проживання здійснюється безпосередньо власнику."}
      </p>
    </aside>
  );
}

export function ListingPage() {
  const { id } = route.useParams();
  const app = useApp();
  const session = useAuthSession();
  useBookingLocks();
  const hydrated = useHydrated();
  const nowRef = useMemo(() => new Date(), []);
  const [calYear, setCalYear] = useState(nowRef.getFullYear());
  const [calMonth, setCalMonth] = useState(nowRef.getMonth());
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [msgOpen, setMsgOpen] = useState(false);
  const [msgText, setMsgText] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportText, setReportText] = useState("");
  const listing = app.listings.find((l) => l.id === id);

  const monthPrices = useMemo(() => {
    const map: Record<string, number> = {};
    if (!listing) return map;
    for (const iso of getMonthDates(calYear, calMonth)) {
      map[iso] = priceForDate(listing, iso);
    }
    return map;
  }, [listing, calYear, calMonth]);

  if (!listing) {
    return (
      <TravelShell>
        {hydrated ? (
          <Empty
            title="Об'єкт не знайдено"
            text="Можливо, його видалено або посилання неточне."
            action={
              <Button asChild>
                <Link to="/">До карти</Link>
              </Button>
            }
          />
        ) : (
          <div className="h-96 animate-pulse rounded-xl bg-secondary" />
        )}
      </TravelShell>
    );
  }

  const def = CATEGORY_MAP[listing.category];
  const region = app.regions.find((r) => r.id === listing.region)?.name ?? "";
  const host = app.users.find(
    (u) => u.id === listing.hostId || (listing.hostUid && u.uid === listing.hostUid),
  );
  const reviews = app.reviews.filter((r) => r.listingId === listing.id && r.status !== "hidden");
  const displayReviewsCount = Math.max(listing.reviewsCount, reviews.length);
  const computedRating =
    reviews.length > 0
      ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10
      : 0;
  const displayRating =
    listing.rating > 0 && reviews.length <= listing.reviewsCount ? listing.rating : computedRating;
  const occupiedDates = getLockedBookingsForAvailability(listing.id, app.bookings)
    .filter(
      (b) =>
        b.listingId === listing.id &&
        (b.status === "confirmed" || b.status === "checked_in"),
    )
    .flatMap((b) => {
      const nights = Math.max(1, Math.round((Date.parse(b.to) - Date.parse(b.from)) / 86_400_000));
      return Array.from({ length: nights }, (_, i) => addDays(b.from, i));
    });
  const facts = [
    { icon: Users, text: `до ${listing.guests} гостей` },
    ...(def.fields.includes("bedrooms")
      ? [{ icon: DoorOpen, text: `${listing.bedrooms} спалень` }]
      : []),
    ...(def.fields.includes("beds") ? [{ icon: BedDouble, text: `${listing.beds} ліжок` }] : []),
    ...(def.fields.includes("bathrooms")
      ? [{ icon: Bath, text: `${listing.bathrooms} санвузлів` }]
      : []),
    ...(!def.fields.includes("beds")
      ? [{ icon: MapPin, text: `${def.sleepsLabel.toLowerCase()}: ${listing.sleeps}` }]
      : []),
  ];

  const handleRangeChange = (nextFrom: string, nextTo: string) => {
    setFrom(nextFrom);
    setTo(nextTo);
    if (nextFrom && nextTo) {
      toast.success(`Обрано період: ${fmtDate(nextFrom, false)} – ${fmtDate(nextTo, false)}`);
    } else if (nextFrom) {
      toast.info(`Заїзд: ${fmtDate(nextFrom, false)} — тепер оберіть дату виїзду`);
    }
  };

  const handleSendMessage = () => {
    try {
      sendTravelerMessage(listing.id, msgText);
      setMsgText("");
      setMsgOpen(false);
      toast.success("Повідомлення надіслано власнику", {
        description: "Продовжити переписку можна у розділі «Бронювання».",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося надіслати повідомлення");
    }
  };

  const handleReportListing = () => {
    try {
      reportListing(listing.id, reportText);
      setReportText("");
      setReportOpen(false);
      toast.success("Скаргу надіслано адміністраторам", {
        description: "Ми перевіримо це оголошення та вживемо заходів у разі порушень.",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося надіслати скаргу");
    }
  };

  return (
    <TravelShell wide>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/">
            <ArrowLeft /> До карти
          </Link>
        </Button>
        {(listing.isDemo || listing.status === "demo") && (
          <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-xs font-medium text-foreground">
            Демонстраційне оголошення
          </span>
        )}
        {listing.isTest && (
          <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
            TEST MODE
          </span>
        )}
        {listing.status !== "published" && listing.status !== "demo" && (
          <ListingStatusPill status={listing.status} />
        )}
      </div>
      {(listing.isDemo || listing.status === "demo") ? (
        <p className="mb-4 rounded-lg border border-border bg-secondary/60 px-4 py-3 text-sm text-foreground/85">
          <strong>Демонстраційне оголошення:</strong> показано для ознайомлення з інтерфейсом та
          можливостями ROVVELA. Бронювання та оплата для звичайних відвідувачів вимкнені.
        </p>
      ) : listing.isTest ? (
        <p className="mb-4 rounded-lg border border-amber-400/50 bg-amber-50/70 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
          <strong>TEST MODE:</strong> це ізольоване тестове оголошення видиме лише адміністратору та
          дозволеним тестувальникам.
        </p>
      ) : listing.status !== "published" ? (
        <p className="mb-4 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          Це попередній перегляд: об'єкт не опубліковано, мандрівники його не бачать і забронювати
          не можуть.
        </p>
      ) : null}

      <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
            {def.label}
          </p>
          <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">{listing.title}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span className="flex items-center gap-1">
              <MapPin className="size-4" />
              {listing.city}, {region} область
            </span>
            {displayRating > 0 && (
              <span className="tabular flex items-center gap-1">
                <Star className="size-4 fill-ember text-ember" />
                {displayRating.toFixed(1)} · {displayReviewsCount} відгуків
              </span>
            )}
          </p>
        </div>
        <FavButton id={listing.id} className="size-10 shadow-none" />
      </div>

      <Gallery photos={listing.photos} title={listing.title} />

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="min-w-0 space-y-8">
          <ul className="flex flex-wrap gap-2">
            {facts.map(({ icon: Icon, text }) => (
              <li
                key={text}
                className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm"
              >
                <Icon className="size-4 text-primary" />
                {text}
              </li>
            ))}
          </ul>

          <section>
            <h2 className="text-lg font-semibold">Опис</h2>
            <p className="mt-2 whitespace-pre-line leading-relaxed text-foreground/85">
              {listing.description}
            </p>
            {listing.features.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {listing.features.map((f) => (
                  <span
                    key={f}
                    className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium"
                  >
                    {f}
                  </span>
                ))}
              </div>
            )}
          </section>

          <section>
            <h2 className="text-lg font-semibold">Зручності</h2>
            <ul className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
              {listing.amenities.map((a) => (
                <li key={a} className="flex items-center gap-2 text-sm">
                  <Check className="size-4 shrink-0 text-success" />
                  {AMENITY_LABELS[a] ?? a}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold">Умови проживання</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border bg-card p-4 text-sm">
                <Clock className="mb-2 size-4 text-primary" />
                <p className="font-medium">
                  Заїзд після {listing.checkIn}, виїзд до {listing.checkOut}
                </p>
                <p className="mt-1 text-muted-foreground">
                  Мінімальний термін — {nightsLabel(listing.minNights)}
                </p>
              </div>
              <div className="rounded-lg border bg-card p-4 text-sm">
                <ShieldCheck className="mb-2 size-4 text-primary" />
                <p className="font-medium">
                  Скасування: {CANCELLATION[listing.cancellation].label.toLowerCase()}
                </p>
                <p className="mt-1 text-muted-foreground">
                  {CANCELLATION[listing.cancellation].text}
                </p>
              </div>
              <div className="rounded-lg border bg-card p-4 text-sm">
                <Users className="mb-2 size-4 text-primary" />
                <p className="font-medium">У ціну включено гостей: {listing.includedGuests}</p>
                <p className="mt-1 text-muted-foreground">
                  {listing.extraGuestFee > 0
                    ? `Кожен додатковий гість — ${money(listing.extraGuestFee, listing.currency)} за ніч`
                    : "Додаткові гості без доплати"}
                </p>
              </div>
              <div className="rounded-lg border bg-card p-4 text-sm">
                <Wallet className="mb-2 size-4 text-primary" />
                <p className="font-medium">
                  Оплата безпосередньо власнику при заселенні
                </p>
                <p className="mt-1 text-muted-foreground">
                  {(listing.acceptedPaymentMethods?.length
                    ? listing.acceptedPaymentMethods
                    : (["cash", "card_to_owner"] as DirectPaymentMethod[])
                  )
                    .map((m) => DIRECT_PAYMENT_METHOD_LABELS[m])
                    .join(" · ")}
                  {listing.deposit > 0
                    ? ` · Застава ${money(listing.deposit, listing.currency)}`
                    : ""}
                </p>
              </div>
            </div>
          </section>

          <section>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">Календар доступності та цін</h2>
              {(from || to) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFrom("");
                    setTo("");
                  }}
                >
                  Очистити дати
                </Button>
              )}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Оберіть дату заїзду та виїзду. День виїзду може збігатися з днем заїзду наступного
              гостя; мінімум — {nightsLabel(listing.minNights)}.
            </p>
            <div className="mt-3 rounded-xl border bg-card p-4">
              <DateGrid
                mode="traveler"
                blocked={listing.blockedDates}
                occupied={occupiedDates}
                prices={monthPrices}
                currency={listing.currency}
                blockedReasons={listing.blockedReasons ?? {}}
                selectedFrom={from}
                selectedTo={to}
                initialYear={calYear}
                initialMonth={calMonth}
                onMonthChange={(y, m) => {
                  setCalYear(y);
                  setCalMonth(m);
                }}
                onRangeChange={handleRangeChange}
              />
            </div>
          </section>

          <section>
            <h2 className="text-lg font-semibold">Розташування</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {listing.address}, {listing.city} · точні орієнтири надаються після підтвердження
            </p>
            <div className="relative z-0 mt-3 h-72 overflow-hidden rounded-xl border">
              <LocationMap lat={listing.lat} lng={listing.lng} />
            </div>
          </section>

          {host && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={host.name} className="size-12 text-sm" />
                <div className="min-w-0">
                  <p className="font-medium">Власник: {host.name}</p>
                  <p className="text-sm text-muted-foreground">
                    На ROVVELA з {fmtDate(host.joinedAt)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setMsgOpen(true)}>
                  <MessageSquare /> Написати власнику
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setReportOpen(true)}>
                  <Flag /> Поскаржитися
                </Button>
              </div>
            </section>
          )}

          <section>
            <h2 className="text-lg font-semibold">Відгуки</h2>
            {reviews.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Поки що немає відгуків.</p>
            ) : (
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {reviews.slice(0, 6).map((r) => {
                  const author =
                    app.users.find(
                      (u) => u.id === r.authorId || (r.authorUid && u.uid === r.authorUid),
                    )?.name ?? "Гість";
                  return (
                    <li key={r.id} className="rounded-xl border bg-card p-4 text-sm">
                      <div className="flex items-center gap-2">
                        <Avatar name={author} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{author}</p>
                          <p className="text-xs text-muted-foreground">{fmtDate(r.at)}</p>
                        </div>
                        <span className="tabular flex items-center gap-1 font-medium">
                          <Star className="size-3.5 fill-ember text-ember" />
                          {r.rating}
                        </span>
                      </div>
                      <p className="mt-2.5 text-foreground/85">{r.text}</p>
                      {r.reply && (
                        <p className="mt-2.5 rounded-md bg-muted px-3 py-2 text-xs">
                          <span className="font-medium">Відповідь власника:</span> {r.reply}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
        <div className="min-w-0">
          <BookingCard
            listing={listing}
            rating={displayRating}
            from={from}
            to={to}
            onFromChange={setFrom}
            onToChange={setTo}
          />
        </div>
      </div>

      <Dialog open={msgOpen} onOpenChange={setMsgOpen}>
        <DialogContent>
          <DialogTitle>Повідомлення власнику</DialogTitle>
          <DialogDescription>
            {host ? `${host.name} · ${listing.title}` : listing.title}
          </DialogDescription>
          {!session.uid ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Увійдіть через Email, Google, Apple або Facebook, щоб розпочати переписку з власником.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button asChild>
                  <Link to="/login">Перейти до входу</Link>
                </Button>
                <Button
                  variant="outline"
                  disabled={authBusy}
                  onClick={() => {
                    setAuthBusy(true);
                    void loginWithGoogle().catch((err) => {
                      toast.error(err instanceof Error ? err.message : "Не вдалося увійти");
                      setAuthBusy(false);
                    });
                  }}
                >
                  Увійти через Google
                </Button>
              </div>
            </div>
          ) : !session.emailVerified ? (
            <EmailVerificationCard compact />
          ) : (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
            >
              <textarea
                required
                rows={4}
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
                placeholder="Запитайте про заїзд, зручності або умови проживання…"
                className={`${inputClass} h-auto py-2`}
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setMsgOpen(false)}>
                  Скасувати
                </Button>
                <Button type="submit" disabled={!msgText.trim()}>
                  Надіслати
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent>
          <DialogTitle>Поскаржитися на оголошення</DialogTitle>
          <DialogDescription>{listing.title}</DialogDescription>
          {!session.uid ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Увійдіть в акаунт, щоб надіслати скаргу адміністрації ROVVELA.
              </p>
              <Button variant="outline" asChild>
                <Link to="/login">Увійти в акаунт</Link>
              </Button>
            </div>
          ) : !session.emailVerified ? (
            <EmailVerificationCard compact />
          ) : (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                handleReportListing();
              }}
            >
              <textarea
                required
                minLength={5}
                rows={4}
                value={reportText}
                onChange={(e) => setReportText(e.target.value)}
                placeholder="Опишіть, що саме викликає підозру або порушує правила платформи…"
                className={`${inputClass} h-auto py-2`}
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setReportOpen(false)}>
                  Скасувати
                </Button>
                <Button type="submit" variant="destructive" disabled={reportText.trim().length < 5}>
                  Надіслати скаргу
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </TravelShell>
  );
}
