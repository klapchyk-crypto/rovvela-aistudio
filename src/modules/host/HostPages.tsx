import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bell,
  Building2,
  CalendarDays,
  CalendarOff,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  DollarSign,
  ExternalLink,
  ImagePlus,
  Lock,
  LogOut,
  MessageSquare,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Plus,
  Send,
  Trash2,
  User as UserIcon,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  PHOTO_ACCEPT_ATTR,
  uploadUserAvatar,
} from "@/lib/storage";
import { isSupabaseConfigured, updateUserPassword } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import {
  expandInclusiveDates,
  getBookedDatesForListing,
  getMonthDates,
} from "../shared/booking-rules";
import {
  CATEGORY_MAP,
  DIRECT_PAYMENT_METHOD_LABELS,
  HOST_PAYMENT_STATUS_LABELS,
  STATUS_LABELS,
} from "../shared/catalog";
import {
  addDays,
  fmtDate,
  fmtDateTime,
  MONTHS_FULL,
  money,
  toISODate,
} from "../shared/format";
import {
  calcHostCommissionSummary,
  priceForDate,
  resolveEffectiveCommissionPct,
} from "../shared/pricing";
import { isListingDeleted } from "../shared/rules";
import {
  archiveListing,
  createTicket,
  currentUser,
  deleteListing,
  editListingAsDraft,
  flagReview,
  getLockedBookingsForAvailability,
  hostPause,
  isHostOfRecord,
  isOwnerOfListing,
  logoutAccount,
  markBookingCheckedIn,
  markNoticesRead,
  markSingleNotificationRead,
  markThreadRead,
  openBookingDispute,
  rejectBooking,
  replyReview,
  replyUserTicket,
  sendThreadMessage,
  setBasePrice,
  setBlockedDatesBatch,
  setBookingStatus,
  setMinNights,
  setSeasonal,
  startNewDraft,
  submitStayConfirmation,
  toggleBlockedDate,
  updateHostPaymentStatus,
  updateProfile,
  upsertSeasonalPrice,
  useApp,
  useAuthSession,
  useBookingLocks,
} from "../shared/store";
import type {
  Booking,
  BookingDisputeType,
  BookingStatus,
  HostPaymentStatus,
  Listing,
  User,
} from "../shared/types";
import { DateGrid, type BookedDayMeta } from "../shared/ui/date-grid";
import {
  BookingStatusPill,
  CommissionStatusPill,
  DemoTag,
  Empty,
  Field,
  inputClass,
  ListingStatusPill,
  PageHeader,
  Panel,
  Pill,
  Stepper,
} from "../shared/ui/primitives";

const ACTIVE_BOOKING_STATUSES = new Set<BookingStatus>([
  "pending",
  "confirmed",
  "checked_in",
  "awaiting_stay_confirmation",
]);

function getOwnerListings(listings: Listing[], me: User | null | undefined): Listing[] {
  return listings.filter((l) => !isListingDeleted(l) && isOwnerOfListing(l, me ?? null));
}

function getTodayIso(): string {
  return toISODate(new Date());
}

// ---------------------------------------------------------------------------
// 1. HOST OVERVIEW (Огляд)
// ---------------------------------------------------------------------------
export function HostOverview() {
  const app = useApp();
  const me = currentUser(app);
  const mine = useMemo(() => getOwnerListings(app.listings, me), [app.listings, me]);
  const myIds = useMemo(() => new Set(mine.map((l) => l.id)), [mine]);
  const bookings = useMemo(
    () => app.bookings.filter((b) => myIds.has(b.listingId)),
    [app.bookings, myIds],
  );
  const today = useMemo(() => getTodayIso(), []);
  const horizon30 = useMemo(() => addDays(today, 30), [today]);

  const activeCount = mine.filter((l) => l.status === "published" || l.status === "demo").length;
  const moderationCount = mine.filter(
    (l) => l.status === "moderation" || l.status === "pending" || l.status === "needs_fixes",
  ).length;
  const newRequests = bookings.filter(
    (b) => b.status === "pending" || b.status === "awaiting_stay_confirmation",
  );
  const confirmedBookings = bookings.filter(
    (b) => b.status === "confirmed" || b.status === "checked_in",
  );

  const upcomingCheckIns = useMemo(
    () =>
      confirmedBookings
        .filter((b) => b.from >= today)
        .sort((a, b) => a.from.localeCompare(b.from))
        .slice(0, 5),
    [confirmedBookings, today],
  );

  const upcomingCheckOuts = useMemo(
    () =>
      confirmedBookings
        .filter((b) => b.to >= today)
        .sort((a, b) => a.to.localeCompare(b.to))
        .slice(0, 5),
    [confirmedBookings, today],
  );

  const occupiedNext30 = useMemo(() => {
    let total = 0;
    for (const l of mine) {
      const occ = getBookedDatesForListing(l.id, bookings, {
        includeTest: Boolean(l.isTest),
      }).dates;
      for (const d of occ) {
        if (d >= today && d <= horizon30) total += 1;
      }
    }
    return total;
  }, [mine, bookings, today, horizon30]);

  const unreadNotices = useMemo(() => {
    const ids = new Set<string>();
    for (const n of app.notices) {
      if (
        !n.read &&
        (n.hostId === me?.id || (me && (n.hostUid === me.uid || n.hostUid === me.id)))
      ) {
        ids.add(n.id);
      }
    }
    for (const n of app.notifications) {
      if (
        !n.read &&
        (n.role === "host" || n.link?.startsWith("/host")) &&
        (n.userId === me?.id || (me && (n.userUid === me.uid || n.userUid === me.id)))
      ) {
        ids.add(n.id);
      }
    }
    return ids.size;
  }, [app.notices, app.notifications, me]);

  const unreadMessages = useMemo(
    () => app.threads.filter((t) => myIds.has(t.listingId) && t.unread).length,
    [app.threads, myIds],
  );

  const attentionItems = useMemo(() => {
    const items: { id: string; title: string; subtitle: string; to: "/host/bookings" | "/host/messages" | "/host/notifications" | "/host/listings" }[] = [];
    if (newRequests.length > 0) {
      items.push({
        id: "pending-bookings",
        title: `${newRequests.length} бронювань потребують реакції`,
        subtitle: "Підтвердіть нові заявки або факт проживання",
        to: "/host/bookings",
      });
    }
    if (unreadMessages > 0) {
      items.push({
        id: "unread-messages",
        title: `${unreadMessages} непрочитаних діалогів`,
        subtitle: "Відповідайте гостям вчасно, щоб підвищити довіру",
        to: "/host/messages",
      });
    }
    if (unreadNotices > 0) {
      items.push({
        id: "unread-notices",
        title: `${unreadNotices} нових сповіщень`,
        subtitle: "Оновлення статусів, заїзди та системні повідомлення",
        to: "/host/notifications",
      });
    }
    const needsFixes = mine.filter((l) => l.status === "needs_fixes" || l.status === "rejected");
    if (needsFixes.length > 0) {
      items.push({
        id: "needs-fixes",
        title: `${needsFixes.length} об'єктів потребують правок`,
        subtitle: "Перегляньте зауваження та оновіть оголошення",
        to: "/host/listings",
      });
    }
    return items;
  }, [newRequests.length, unreadMessages, unreadNotices, mine]);

  const firstName = me?.name?.trim().split(/\s+/)[0] || "Власнику";

  if (mine.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader
          title={`Вітаємо, ${firstName}`}
          description="Керуйте своїм житлом, календарем і бронюваннями з будь-якого пристрою."
        />
        <div className="rounded-xl border bg-card p-6 text-center shadow-(--shadow-card) sm:p-10">
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
            <Building2 className="size-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold">
            Поки у вас немає активних об&apos;єктів
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Додайте перше житло, щоб почати приймати бронювання. Покроковий майстер допоможе
            завантажити фото, налаштувати ціну та відкрити календар за кілька хвилин.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <Button size="lg" className="min-h-11" asChild onClick={() => startNewDraft()}>
              <Link to="/host/add">
                <Plus className="size-4" />
                Додати перший об&apos;єкт
              </Link>
            </Button>
            {app.draft && (
              <Button variant="outline" size="lg" className="min-h-11" asChild>
                <Link to="/host/add">Продовжити чернетку</Link>
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold sm:text-2xl">Вітаємо, {firstName}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Оперативна зводка по ваших об&apos;єктах і бронюваннях
          </p>
        </div>
        <Button asChild className="min-h-11 w-full sm:w-auto" onClick={() => startNewDraft()}>
          <Link to="/host/add">
            <Plus className="size-4" />
            Додати об&apos;єкт
          </Link>
        </Button>
      </div>

      {/* Key real KPI strip — 2x2 mobile, 4-col desktop, hairline dividers */}
      <div className="grid grid-cols-2 overflow-hidden rounded-xl border bg-card sm:grid-cols-4">
        <Link
          to="/host/listings"
          className="border-b border-r p-3.5 transition-colors hover:bg-muted/40 sm:border-b-0 sm:p-4"
        >
          <p className="text-xs text-muted-foreground">Активні об&apos;єкти</p>
          <p className="tabular mt-1.5 text-2xl font-semibold">{activeCount}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">з {mine.length} усього</p>
        </Link>
        <Link
          to="/host/listings"
          className="border-b p-3.5 transition-colors hover:bg-muted/40 sm:border-b-0 sm:border-r sm:p-4"
        >
          <p className="text-xs text-muted-foreground">На модерації</p>
          <p className="tabular mt-1.5 text-2xl font-semibold">{moderationCount}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">перевірка / правки</p>
        </Link>
        <Link
          to="/host/bookings"
          className="border-r p-3.5 transition-colors hover:bg-muted/40 sm:p-4"
        >
          <p className="text-xs text-muted-foreground">Нові заявки</p>
          <p className={cn("tabular mt-1.5 text-2xl font-semibold", newRequests.length > 0 && "text-primary")}>
            {newRequests.length}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">потребують дії</p>
        </Link>
        <Link
          to="/host/bookings"
          className="p-3.5 transition-colors hover:bg-muted/40 sm:p-4"
        >
          <p className="text-xs text-muted-foreground">Підтверджені</p>
          <p className="tabular mt-1.5 text-2xl font-semibold">{confirmedBookings.length}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {occupiedNext30} зайнятих ночей / 30 дн.
          </p>
        </Link>
      </div>

      {/* Attention queue */}
      {attentionItems.length > 0 && (
        <section className="rounded-xl border bg-card">
          <header className="flex items-center justify-between border-b px-4 py-3">
            <h2 className="text-sm font-semibold">Потребує уваги</h2>
            <span className="tabular text-xs font-medium text-primary">
              {attentionItems.length}
            </span>
          </header>
          <div className="divide-y">
            {attentionItems.map((item) => (
              <Link
                key={item.id}
                to={item.to}
                className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/40"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{item.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{item.subtitle}</p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Upcoming check-ins & check-outs */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Найближчі заїзди"
          action={
            <Link to="/host/bookings" className="text-xs font-medium text-primary hover:underline">
              Усі бронювання
            </Link>
          }
          bodyClass="p-0"
        >
          {upcomingCheckIns.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              Найближчих заїздів поки немає
            </p>
          ) : (
            <div className="divide-y">
              {upcomingCheckIns.map((b) => {
                const l = mine.find((x) => x.id === b.listingId);
                const guest = app.users.find((u) => u.id === b.travelerId);
                return (
                  <Link
                    key={b.id}
                    to="/host/bookings"
                    className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/35"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{l?.title ?? "Об'єкт"}</p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {fmtDate(b.from)} · {b.nights} ночей · {guest?.name ?? "Гість"}
                      </p>
                    </div>
                    <span className="tabular shrink-0 text-xs font-semibold text-foreground">
                      {money(b.total, b.currency ?? "UAH")}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel
          title="Найближчі виїзди"
          action={
            <Link to="/host/calendar" className="text-xs font-medium text-primary hover:underline">
              Календар
            </Link>
          }
          bodyClass="p-0"
        >
          {upcomingCheckOuts.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              Найближчих виїздів поки немає
            </p>
          ) : (
            <div className="divide-y">
              {upcomingCheckOuts.map((b) => {
                const l = mine.find((x) => x.id === b.listingId);
                const guest = app.users.find((u) => u.id === b.travelerId);
                return (
                  <Link
                    key={b.id}
                    to="/host/bookings"
                    className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/35"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{l?.title ?? "Об'єкт"}</p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        Виїзд {fmtDate(b.to)} · {guest?.name ?? "Гість"}
                      </p>
                    </div>
                    <BookingStatusPill status={b.status} />
                  </Link>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      {/* Compact mobile quick links */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Link
          to="/host/listings"
          className="flex min-h-12 items-center gap-2.5 rounded-xl border bg-card px-3.5 py-2.5 text-sm font-medium transition-colors hover:border-primary/40"
        >
          <Building2 className="size-4 shrink-0 text-primary" />
          <span className="truncate">Мої об&apos;єкти</span>
        </Link>
        <Link
          to="/host/calendar"
          className="flex min-h-12 items-center gap-2.5 rounded-xl border bg-card px-3.5 py-2.5 text-sm font-medium transition-colors hover:border-primary/40"
        >
          <CalendarDays className="size-4 shrink-0 text-primary" />
          <span className="truncate">Календар і ціни</span>
        </Link>
        <Link
          to="/host/messages"
          className="flex min-h-12 items-center gap-2.5 rounded-xl border bg-card px-3.5 py-2.5 text-sm font-medium transition-colors hover:border-primary/40"
        >
          <MessageSquare className="size-4 shrink-0 text-primary" />
          <span className="truncate">Повідомлення</span>
        </Link>
        <Link
          to="/host/income"
          className="flex min-h-12 items-center gap-2.5 rounded-xl border bg-card px-3.5 py-2.5 text-sm font-medium transition-colors hover:border-primary/40"
        >
          <Wallet className="size-4 shrink-0 text-primary" />
          <span className="truncate">Фінанси</span>
        </Link>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. HOST LISTINGS (Мої об'єкти) — Active / Drafts / Archived separation
// ---------------------------------------------------------------------------
type ListingTab = "active" | "drafts" | "archived" | "all";

export function HostListings() {
  const app = useApp();
  const navigate = useNavigate();
  const me = currentUser(app);
  const mine = useMemo(() => getOwnerListings(app.listings, me), [app.listings, me]);
  const [tab, setTab] = useState<ListingTab>("active");
  const [actionListing, setActionListing] = useState<Listing | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Listing | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeItems = useMemo(
    () => mine.filter((l) => l.status !== "archived" && l.status !== "draft"),
    [mine],
  );
  const draftItems = useMemo(() => mine.filter((l) => l.status === "draft"), [mine]);
  const archivedItems = useMemo(() => mine.filter((l) => l.status === "archived"), [mine]);

  const hasUnsavedWizardDraft = Boolean(app.draft && !app.draft.listingId);
  const draftCount = draftItems.length + (hasUnsavedWizardDraft ? 1 : 0);

  const visibleListings = useMemo(() => {
    if (tab === "active") return activeItems;
    if (tab === "drafts") return draftItems;
    if (tab === "archived") return archivedItems;
    return mine;
  }, [tab, activeItems, draftItems, archivedItems, mine]);

  const bookingCountByListing = useMemo(() => {
    const map = new Map<string, { total: number; active: number }>();
    for (const b of app.bookings) {
      const cur = map.get(b.listingId) ?? { total: 0, active: 0 };
      cur.total += 1;
      if (ACTIVE_BOOKING_STATUSES.has(b.status)) cur.active += 1;
      map.set(b.listingId, cur);
    }
    return map;
  }, [app.bookings]);

  const handleEditStep = (id: string, step: number) => {
    try {
      editListingAsDraft(id, step);
      setActionListing(null);
      void navigate({ to: "/host/add" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося відкрити редагування");
    }
  };

  const handlePauseToggle = (l: Listing) => {
    try {
      const shouldPause = l.status === "published";
      hostPause(l.id, shouldPause);
      toast.success(shouldPause ? "Публікацію призупинено" : "Публікацію відновлено");
      setActionListing(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося змінити статус");
    }
  };

  const handleArchiveToggle = async (l: Listing) => {
    const willArchive = l.status !== "archived";
    setBusyId(l.id);
    try {
      await archiveListing(l.id, willArchive);
      toast.success(
        willArchive ? "Об'єкт переміщено в архів" : "Об'єкт відновлено з архіву",
      );
      setActionListing(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося оновити архівний статус");
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setBusyId(target.id);
    try {
      await deleteListing(target.id);
      toast.success("Об'єкт назавжди видалено");
      setConfirmDelete(null);
      setActionListing(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося видалити об'єкт");
    } finally {
      setBusyId(null);
    }
  };

  const tabs: { id: ListingTab; label: string; count: number }[] = [
    { id: "active", label: "Активні", count: activeItems.length },
    { id: "drafts", label: "Чернетки", count: draftCount },
    { id: "archived", label: "Архів", count: archivedItems.length },
    { id: "all", label: "Усі", count: mine.length },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Мої об'єкти"
        description="Керуйте оголошеннями, фотографіями, цінами, доступністю та архівом."
        actions={
          <Button className="min-h-10" asChild onClick={() => startNewDraft()}>
            <Link to="/host/add">
              <Plus className="size-4" />
              Додати об&apos;єкт
            </Link>
          </Button>
        }
      />

      {/* Segmented status tabs */}
      <div
        role="tablist"
        aria-label="Фільтр об'єктів"
        className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3.5 text-sm font-medium transition-colors",
              tab === t.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground hover:bg-muted/60",
            )}
          >
            <span>{t.label}</span>
            <span
              className={cn(
                "tabular text-xs",
                tab === t.id ? "text-primary-foreground/85" : "text-muted-foreground",
              )}
            >
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {/* Unsaved wizard draft banner in Drafts tab */}
      {tab === "drafts" && hasUnsavedWizardDraft && app.draft && (
        <div className="flex flex-col gap-3 rounded-xl border border-dashed border-primary/50 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-semibold">
              {app.draft.form.title.trim() || "Незавершена чернетка нового об'єкта"}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Крок {app.draft.step} з 9
              {app.draft.savedAt ? ` · оновлено ${fmtDateTime(app.draft.savedAt)}` : ""}
            </p>
          </div>
          <Button size="sm" className="min-h-10 shrink-0" asChild>
            <Link to="/host/add">Продовжити заповнення</Link>
          </Button>
        </div>
      )}

      {visibleListings.length === 0 && !(tab === "drafts" && hasUnsavedWizardDraft) ? (
        <Empty
          title={
            tab === "archived"
              ? "Архів порожній"
              : tab === "drafts"
                ? "Чернеток поки немає"
                : "У вас ще немає об'єктів у цьому розділі"
          }
          text={
            tab === "archived"
              ? "Переміщені в архів оголошення приховані з каталогу, але ви завжди можете відновити їх тут."
              : "Додайте новий об'єкт через зручний покроковий майстер."
          }
          action={
            tab !== "archived" ? (
              <Button asChild onClick={() => startNewDraft()}>
                <Link to="/host/add">Додати об&apos;єкт</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {visibleListings.map((l) => {
            const cat = CATEGORY_MAP[l.category];
            const counts = bookingCountByListing.get(l.id) ?? { total: 0, active: 0 };
            const cover = l.photos[0];
            const canResumeHostPause = l.status === "paused" && l.pausedBy === "host";
            const canPause = l.status === "published";
            const isArchived = l.status === "archived";

            return (
              <article
                key={l.id}
                data-testid={`host-listing-card-${l.id}`}
                className="flex flex-col gap-3 p-3.5 transition-colors hover:bg-muted/20 sm:flex-row sm:items-center sm:p-4"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="relative aspect-[4/3] w-24 shrink-0 overflow-hidden rounded-lg bg-muted sm:w-28">
                    {cover ? (
                      <img
                        src={cover}
                        alt={l.title}
                        className="size-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="grid size-full place-items-center text-muted-foreground">
                        <Building2 className="size-5" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-foreground sm:text-base">
                          {l.title}
                        </h3>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {l.city || "Місто не вказано"} · {cat?.label ?? l.category}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-9 shrink-0"
                        aria-label={`Дії для ${l.title}`}
                        onClick={() => setActionListing(l)}
                      >
                        <MoreVertical className="size-4" />
                      </Button>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <ListingStatusPill status={l.status} />
                      {l.isDemo && <DemoTag />}
                      <span className="tabular text-xs font-semibold text-foreground">
                        {money(l.price, l.currency)}
                        <span className="font-normal text-muted-foreground">
                          {" "}
                          {cat?.unit ?? "/ ніч"}
                        </span>
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                      <span>
                        {l.blockedDates.length > 0
                          ? `Закрито ${l.blockedDates.length} дат`
                          : "Календар відкритий"}
                      </span>
                      <span>·</span>
                      <span>
                        Бронювань: <strong className="font-medium text-foreground">{counts.total}</strong>
                        {counts.active > 0 ? ` (${counts.active} активних)` : ""}
                      </span>
                    </div>

                    {l.moderationNote && (
                      <p className="mt-1.5 rounded-md bg-warning/10 px-2.5 py-1 text-xs text-foreground">
                        Коментар перевірки: {l.moderationNote}
                      </p>
                    )}
                  </div>
                </div>

                {/* Quick desktop/tablet inline primary actions */}
                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-9 flex-1 sm:flex-initial"
                    onClick={() => handleEditStep(l.id, 1)}
                  >
                    <Pencil className="size-3.5" />
                    Редагувати
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-9 flex-1 sm:flex-initial"
                    asChild
                  >
                    <Link to="/host/calendar">
                      <CalendarDays className="size-3.5" />
                      Календар
                    </Link>
                  </Button>
                  {(canPause || canResumeHostPause) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="hidden min-h-9 sm:inline-flex"
                      onClick={() => handlePauseToggle(l)}
                    >
                      {canPause ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                      {canPause ? "Пауза" : "Відновити"}
                    </Button>
                  )}
                  {isArchived && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyId === l.id}
                      className="min-h-9"
                      onClick={() => void handleArchiveToggle(l)}
                    >
                      <ArchiveRestore className="size-3.5" />
                      З архіву
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Compact mobile-friendly Overflow Action Sheet */}
      <Sheet open={Boolean(actionListing)} onOpenChange={(o) => !o && setActionListing(null)}>
        <SheetContent
          side="bottom"
          className="max-h-[85vh] overflow-y-auto rounded-t-2xl border-t bg-card px-4 pb-8 pt-4 sm:mx-auto sm:max-w-md"
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border" aria-hidden />
          <SheetTitle className="truncate text-base font-semibold">
            {actionListing?.title ?? "Дії з об'єктом"}
          </SheetTitle>
          {actionListing && (
            <div className="mt-3 divide-y divide-border/70">
              <Link
                to="/listing/$id"
                params={{ id: actionListing.id }}
                onClick={() => setActionListing(null)}
                className="flex min-h-12 items-center gap-3 px-2 text-sm text-foreground hover:bg-muted/40"
              >
                <ExternalLink className="size-4 text-muted-foreground" />
                Відкрити сторінку об&apos;єкта
              </Link>
              <button
                type="button"
                onClick={() => handleEditStep(actionListing.id, 1)}
                className="flex min-h-12 w-full items-center gap-3 px-2 text-left text-sm text-foreground hover:bg-muted/40"
              >
                <Pencil className="size-4 text-muted-foreground" />
                Редагувати об&apos;єкт
              </button>
              <button
                type="button"
                onClick={() => handleEditStep(actionListing.id, 3)}
                className="flex min-h-12 w-full items-center gap-3 px-2 text-left text-sm text-foreground hover:bg-muted/40"
              >
                <Camera className="size-4 text-muted-foreground" />
                Керувати фотографіями
              </button>
              <button
                type="button"
                onClick={() => handleEditStep(actionListing.id, 7)}
                className="flex min-h-12 w-full items-center gap-3 px-2 text-left text-sm text-foreground hover:bg-muted/40"
              >
                <DollarSign className="size-4 text-muted-foreground" />
                Змінити ціни
              </button>
              <Link
                to="/host/calendar"
                onClick={() => setActionListing(null)}
                className="flex min-h-12 items-center gap-3 px-2 text-sm text-foreground hover:bg-muted/40"
              >
                <CalendarDays className="size-4 text-muted-foreground" />
                Відкрити календар доступності
              </Link>
              {(actionListing.status === "published" ||
                (actionListing.status === "paused" && actionListing.pausedBy === "host")) && (
                <button
                  type="button"
                  onClick={() => handlePauseToggle(actionListing)}
                  className="flex min-h-12 w-full items-center gap-3 px-2 text-left text-sm text-foreground hover:bg-muted/40"
                >
                  {actionListing.status === "published" ? (
                    <>
                      <Pause className="size-4 text-muted-foreground" />
                      Призупинити публікацію
                    </>
                  ) : (
                    <>
                      <Play className="size-4 text-muted-foreground" />
                      Відновити публікацію
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                disabled={busyId === actionListing.id}
                onClick={() => void handleArchiveToggle(actionListing)}
                className="flex min-h-12 w-full items-center gap-3 px-2 text-left text-sm text-foreground hover:bg-muted/40 disabled:opacity-50"
              >
                {actionListing.status === "archived" ? (
                  <>
                    <ArchiveRestore className="size-4 text-muted-foreground" />
                    Розархівувати об&apos;єкт
                  </>
                ) : (
                  <>
                    <Archive className="size-4 text-muted-foreground" />
                    Перемістити в архів
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = actionListing;
                  setActionListing(null);
                  setConfirmDelete(target);
                }}
                className="flex min-h-12 w-full items-center gap-3 px-2 text-left text-sm font-medium text-destructive hover:bg-destructive/10"
              >
                <Trash2 className="size-4" />
                Видалити об&apos;єкт
              </button>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Safe Deletion Confirmation Dialog */}
      <Dialog open={Boolean(confirmDelete)} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Видалити об&apos;єкт?</DialogTitle>
            <DialogDescription>
              Оголошення «{confirmDelete?.title}» буде видалено з вашого кабінету, публічного
              каталогу, пошуку та карти. Якщо по об&apos;єкту є активні бронювання, видалення буде
              заблоковано до їх завершення або скасування.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              disabled={busyId === confirmDelete?.id}
              onClick={() => setConfirmDelete(null)}
            >
              Скасувати
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busyId === confirmDelete?.id}
              onClick={() => void handleConfirmDelete()}
            >
              {busyId === confirmDelete?.id ? "Видаляємо…" : "Так, видалити"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. BOOKINGS TABLE & HOST BOOKINGS (Бронювання)
// ---------------------------------------------------------------------------
type BookingFilterTab = "all" | "pending" | "confirmed" | "completed" | "rejected" | "cancelled";

export function BookingsTable({
  listings,
  bookings,
  users,
  allowManage = false,
}: {
  listings: Listing[];
  bookings: Booking[];
  users: User[];
  allowManage?: boolean;
}) {
  const [filter, setFilter] = useState<BookingFilterTab>("all");
  const [selected, setSelected] = useState<Booking | null>(null);
  const [rejectTarget, setRejectTarget] = useState<Booking | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [disputeTarget, setDisputeTarget] = useState<Booking | null>(null);
  const [disputeType, setDisputeType] = useState<BookingDisputeType>("stay");
  const [disputeComment, setDisputeComment] = useState("");

  const filtered = useMemo(() => {
    const sorted = [...bookings].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (filter === "all") return sorted;
    if (filter === "pending") {
      return sorted.filter(
        (b) => b.status === "pending" || b.status === "awaiting_stay_confirmation",
      );
    }
    if (filter === "confirmed") {
      return sorted.filter((b) => b.status === "confirmed" || b.status === "checked_in");
    }
    return sorted.filter((b) => b.status === filter);
  }, [bookings, filter]);

  const counts = useMemo(
    () => ({
      all: bookings.length,
      pending: bookings.filter(
        (b) => b.status === "pending" || b.status === "awaiting_stay_confirmation",
      ).length,
      confirmed: bookings.filter((b) => b.status === "confirmed" || b.status === "checked_in")
        .length,
      completed: bookings.filter((b) => b.status === "completed").length,
      rejected: bookings.filter((b) => b.status === "rejected").length,
      cancelled: bookings.filter((b) => b.status === "cancelled").length,
    }),
    [bookings],
  );

  const tabs: { id: BookingFilterTab; label: string; count: number }[] = [
    { id: "all", label: "Усі", count: counts.all },
    { id: "pending", label: "Нові / Очікують", count: counts.pending },
    { id: "confirmed", label: "Підтверджені", count: counts.confirmed },
    { id: "completed", label: "Завершені", count: counts.completed },
    { id: "rejected", label: "Відхилені", count: counts.rejected },
    { id: "cancelled", label: "Скасовані", count: counts.cancelled },
  ];

  const handleConfirm = (b: Booking) => {
    try {
      setBookingStatus(b.id, "confirmed");
      toast.success("Бронювання підтверджено");
      if (selected?.id === b.id) {
        setSelected({ ...b, status: "confirmed" });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося підтвердити бронювання");
    }
  };

  const handleRejectSubmit = () => {
    if (!rejectTarget) return;
    try {
      rejectBooking(rejectTarget.id, rejectReason.trim() || "Відхилено власником");
      toast.success("Заявку відхилено, дати відкрито");
      setRejectTarget(null);
      setRejectReason("");
      setSelected(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося відхилити заявку");
    }
  };

  const handleCancel = (b: Booking) => {
    try {
      setBookingStatus(b.id, "cancelled", { reason: "Скасовано власником" });
      toast.success("Бронювання скасовано");
      setSelected(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося скасувати бронювання");
    }
  };

  const handleCheckIn = (b: Booking) => {
    try {
      markBookingCheckedIn(b.id);
      toast.success("Заїзд гостя зафіксовано");
      setSelected(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося зафіксувати заїзд");
    }
  };

  const handleStayConfirmation = (
    b: Booking,
    decision: "completed" | "no_show" | "early_checkout" | "dispute",
  ) => {
    try {
      const outcome =
        decision === "completed" ? "confirmed" : decision === "dispute" ? "issue" : decision;
      submitStayConfirmation(b.id, "host", outcome);
      toast.success("Статус проживання оновлено");
      setSelected(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося оновити статус проживання");
    }
  };

  const handlePaymentUpdate = (b: Booking, status: HostPaymentStatus) => {
    try {
      updateHostPaymentStatus(b.id, status);
      toast.success("Статус оплати при заселенні оновлено");
      setSelected({ ...b, hostPaymentStatus: status });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося оновити статус оплати");
    }
  };

  const handleDisputeSubmit = () => {
    if (!disputeTarget) return;
    try {
      openBookingDispute(disputeTarget.id, disputeType, disputeComment.trim());
      toast.success("Спір передано адміністратору на розгляд");
      setDisputeTarget(null);
      setDisputeComment("");
      setSelected(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося відкрити спір");
    }
  };

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Статуси бронювань"
        className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={filter === t.id}
            onClick={() => setFilter(t.id)}
            className={cn(
              "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors sm:text-sm",
              filter === t.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground hover:bg-muted/60",
            )}
          >
            <span>{t.label}</span>
            <span
              className={cn(
                "tabular text-[11px]",
                filter === t.id ? "text-primary-foreground/85" : "text-muted-foreground",
              )}
            >
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <Empty
          title="Бронювань у цьому статусі немає"
          text="Коли мандрівники створять заявки на ваше житло, вони одразу з'являться тут."
        />
      ) : (
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {filtered.map((b) => {
            const listing = listings.find((l) => l.id === b.listingId);
            const guest = users.find((u) => u.id === b.travelerId);
            return (
              <div
                key={b.id}
                data-testid={`booking-item-${b.id}`}
                className="flex flex-col gap-3 p-3.5 sm:p-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-sm font-semibold text-foreground sm:text-base">
                      {listing?.title ?? "Об'єкт"}
                    </h3>
                    <BookingStatusPill status={b.status} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {fmtDate(b.from)} — {fmtDate(b.to)} ({b.nights} ночей) · {b.guests} гост.
                    {" · "}
                    <span className="font-medium text-foreground">{guest?.name ?? "Гість"}</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span className="tabular font-semibold text-foreground">
                      {money(b.total, b.currency ?? "UAH")}
                    </span>
                    <span className="text-muted-foreground">
                      {b.paymentMethod
                        ? DIRECT_PAYMENT_METHOD_LABELS[b.paymentMethod]
                        : "Оплата при заселенні"}
                    </span>
                    <span className="text-muted-foreground">
                      Створено {fmtDate(b.createdAt)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                  {allowManage && b.status === "pending" && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-10 flex-1 sm:flex-initial"
                        onClick={() => handleConfirm(b)}
                      >
                        <Check className="size-4" />
                        Підтвердити
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-10 flex-1 text-destructive hover:text-destructive sm:flex-initial"
                        onClick={() => {
                          setRejectTarget(b);
                          setRejectReason("");
                        }}
                      >
                        <X className="size-4" />
                        Відхилити
                      </Button>
                    </>
                  )}
                  {allowManage && b.status === "awaiting_stay_confirmation" && (
                    <Button
                      type="button"
                      size="sm"
                      className="min-h-10 flex-1 sm:flex-initial"
                      onClick={() => handleStayConfirmation(b, "completed")}
                    >
                      <CheckCircle2 className="size-4" />
                      Проживання відбулося
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-10"
                    onClick={() => setSelected(b)}
                  >
                    Деталі
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Booking Details Dialog */}
      <Dialog open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {selected && (() => {
            const listing = listings.find((l) => l.id === selected.listingId);
            const guest = users.find((u) => u.id === selected.travelerId);
            return (
              <>
                <DialogHeader>
                  <DialogTitle>{listing?.title ?? "Деталі бронювання"}</DialogTitle>
                  <DialogDescription>
                    {fmtDate(selected.from)} — {fmtDate(selected.to)} · {selected.nights}{" "}
                    ночей · {selected.guests} гостей
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-3 text-sm">
                  <div className="flex items-center justify-between border-b pb-2.5">
                    <span className="text-muted-foreground">Статус</span>
                    <BookingStatusPill status={selected.status} />
                  </div>
                  <div className="flex items-center justify-between border-b pb-2.5">
                    <span className="text-muted-foreground">Гість</span>
                    <span className="font-medium">{guest?.name ?? "Мандрівник"}</span>
                  </div>
                  {guest?.phone && (
                    <div className="flex items-center justify-between border-b pb-2.5">
                      <span className="text-muted-foreground">Телефон гостя</span>
                      <a href={`tel:${guest.phone}`} className="font-medium text-primary underline">
                        {guest.phone}
                      </a>
                    </div>
                  )}
                  <div className="flex items-center justify-between border-b pb-2.5">
                    <span className="text-muted-foreground">Сума проживання</span>
                    <span className="tabular font-semibold">
                      {money(selected.total, selected.currency ?? "UAH")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-b pb-2.5">
                    <span className="text-muted-foreground">Оплата при заселенні</span>
                    <span className="text-right text-xs font-medium">
                      {HOST_PAYMENT_STATUS_LABELS[selected.hostPaymentStatus ?? "awaiting_onsite"]}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-b pb-2.5">
                    <span className="text-muted-foreground">Створено</span>
                    <span className="text-xs text-muted-foreground">
                      {fmtDateTime(selected.createdAt)}
                    </span>
                  </div>
                  {selected.rejectionReason && (
                    <div className="rounded-lg bg-destructive/10 p-3 text-xs text-destructive">
                      Причина відхилення: {selected.rejectionReason}
                    </div>
                  )}

                  {allowManage && (
                    <div className="space-y-2 pt-2">
                      {selected.status === "pending" && (
                        <div className="grid grid-cols-2 gap-2">
                          <Button className="min-h-10" onClick={() => handleConfirm(selected)}>
                            Підтвердити
                          </Button>
                          <Button
                            variant="outline"
                            className="min-h-10 text-destructive"
                            onClick={() => {
                              setRejectTarget(selected);
                              setRejectReason("");
                            }}
                          >
                            Відхилити
                          </Button>
                        </div>
                      )}

                      {selected.status === "confirmed" && (
                        <div className="grid gap-2 sm:grid-cols-2">
                          <Button className="min-h-10" onClick={() => handleCheckIn(selected)}>
                            Гість заселився
                          </Button>
                          <Button
                            variant="outline"
                            className="min-h-10"
                            onClick={() => handleStayConfirmation(selected, "completed")}
                          >
                            Завершити проживання
                          </Button>
                        </div>
                      )}

                      {(selected.status === "checked_in" ||
                        selected.status === "awaiting_stay_confirmation") && (
                        <div className="grid gap-2 sm:grid-cols-2">
                          <Button
                            className="min-h-10"
                            onClick={() => handleStayConfirmation(selected, "completed")}
                          >
                            Підтвердити проживання
                          </Button>
                          <Button
                            variant="outline"
                            className="min-h-10"
                            onClick={() => {
                              setDisputeTarget(selected);
                              setDisputeType("stay");
                            }}
                          >
                            Незаїзд / спір
                          </Button>
                        </div>
                      )}

                      {(selected.status === "confirmed" ||
                        selected.status === "checked_in" ||
                        selected.status === "completed") &&
                        selected.hostPaymentStatus !== "owner_confirmed" && (
                          <Button
                            variant="outline"
                            className="min-h-10 w-full"
                            onClick={() => handlePaymentUpdate(selected, "owner_confirmed")}
                          >
                            <Check className="size-4" />
                            Підтвердити отримання оплати від гостя
                          </Button>
                        )}

                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button variant="outline" className="min-h-10 flex-1" asChild>
                          <Link to="/host/messages" onClick={() => setSelected(null)}>
                            <MessageSquare className="size-4" />
                            Зв&apos;язатися з гостем
                          </Link>
                        </Button>
                        {(selected.status === "pending" || selected.status === "confirmed") && (
                          <Button
                            variant="ghost"
                            className="min-h-10 text-destructive hover:text-destructive"
                            onClick={() => handleCancel(selected)}
                          >
                            Скасувати
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Reject Booking Dialog */}
      <Dialog open={Boolean(rejectTarget)} onOpenChange={(o) => !o && setRejectTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Відхилити заявку на бронювання?</DialogTitle>
            <DialogDescription>
              Дати одразу знову стануть відкритими для інших гостей. Вкажіть коротку причину для
              мандрівника.
            </DialogDescription>
          </DialogHeader>
          <Field label="Причина відхилення">
            <input
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Наприклад: дати зайняті на ремонт"
              className={inputClass}
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Назад
            </Button>
            <Button variant="destructive" onClick={handleRejectSubmit}>
              Відхилити заявку
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dispute Dialog */}
      <Dialog open={Boolean(disputeTarget)} onOpenChange={(o) => !o && setDisputeTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Зафіксувати незаїзд або спір</DialogTitle>
            <DialogDescription>
              Адміністратор перевірить звернення перед фінальним нарахуванням комісії.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Тип ситуації">
              <select
                value={disputeType}
                onChange={(e) => setDisputeType(e.target.value as BookingDisputeType)}
                className={inputClass}
              >
                <option value="stay">Гість не заїхав або проживання не відбулось</option>
                <option value="early_checkout">Достроковий виїзд</option>
                <option value="payment">Спір щодо оплати на місці</option>
                <option value="no_response">Гість не виходить на зв&apos;язок</option>
                <option value="other">Інша ситуація</option>
              </select>
            </Field>
            <Field label="Коментар">
              <textarea
                rows={3}
                value={disputeComment}
                onChange={(e) => setDisputeComment(e.target.value)}
                placeholder="Опишіть обставини..."
                className={`${inputClass} h-auto py-2.5`}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDisputeTarget(null)}>
              Скасувати
            </Button>
            <Button onClick={handleDisputeSubmit}>Надіслати на перевірку</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function HostBookings() {
  const app = useApp();
  const me = currentUser(app);
  const mine = useMemo(() => getOwnerListings(app.listings, me), [app.listings, me]);
  const myIds = useMemo(() => new Set(mine.map((l) => l.id)), [mine]);
  const bookings = useMemo(
    () => app.bookings.filter((b) => myIds.has(b.listingId)),
    [app.bookings, myIds],
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Бронювання"
        description="Підтверджуйте заявки, контролюйте заїзди та розрахунки напряму з гостями."
      />
      <BookingsTable listings={mine} bookings={bookings} users={app.users} allowManage />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. HOST CALENDAR (Календар доступності та цін)
// ---------------------------------------------------------------------------
export function HostCalendar() {
  const app = useApp();
  useBookingLocks();
  const me = currentUser(app);
  const mine = useMemo(() => getOwnerListings(app.listings, me), [app.listings, me]);

  const [selectedListingId, setSelectedListingId] = useState<string>(mine[0]?.id ?? "");
  const listing = mine.find((l) => l.id === selectedListingId) ?? mine[0];

  const [focusedDate, setFocusedDate] = useState<string>("");
  const [dayReason, setDayReason] = useState<string>("");
  const [dayPriceInput, setDayPriceInput] = useState<string>("");

  const [panelTab, setPanelTab] = useState<"availability" | "pricing">("availability");
  const [rangeFrom, setRangeFrom] = useState<string>("");
  const [rangeTo, setRangeTo] = useState<string>("");
  const [rangeReason, setRangeReason] = useState<string>("");

  const [seasonFrom, setSeasonFrom] = useState<string>("");
  const [seasonTo, setSeasonTo] = useState<string>("");
  const [seasonPrice, setSeasonPrice] = useState<string>("");
  const [seasonLabel, setSeasonLabel] = useState<string>("");

  const [basePriceInput, setBasePriceInput] = useState<string>(String(listing?.price ?? ""));
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());

  useEffect(() => {
    if (listing) {
      setBasePriceInput(String(listing.price));
    }
  }, [listing?.id, listing?.price]);

  const listingBookings = useMemo(
    () => (listing ? app.bookings.filter((b) => b.listingId === listing.id) : []),
    [app.bookings, listing],
  );

  const lockedBookings = useMemo(
    () =>
      listing
        ? getLockedBookingsForAvailability(listing.id, listingBookings)
        : [],
    [listing, listingBookings],
  );

  const occupiedDates = useMemo(
    () =>
      listing
        ? Array.from(
            getBookedDatesForListing(
              listing.id,
              lockedBookings.map((b, idx) => ({
                ...b,
                id: "id" in b && typeof b.id === "string" ? b.id : `lock-${idx}`,
              })),
              {
                includeTest: Boolean(listing.isTest),
              },
            ).dates,
          )
        : [],
    [listing, lockedBookings],
  );

  const pendingDates = useMemo(() => {
    const set = new Set<string>();
    for (const b of listingBookings) {
      if (b.status !== "pending") continue;
      let cur = b.from;
      while (cur < b.to) {
        set.add(cur);
        cur = addDays(cur, 1);
      }
    }
    return Array.from(set);
  }, [listingBookings]);

  const { checkInDates, checkOutDates, bookedInfo } = useMemo(() => {
    const checkIns = new Set<string>();
    const checkOuts = new Set<string>();
    const info: Record<string, BookedDayMeta> = {};
    for (const b of listingBookings) {
      if (b.status === "cancelled" || b.status === "rejected" || b.status === "no_show") {
        continue;
      }
      const guestName = app.users.find((u) => u.id === b.travelerId)?.name;
      checkIns.add(b.from);
      checkOuts.add(b.to);
      let cur = b.from;
      while (cur < b.to) {
        info[cur] = {
          bookingId: b.id,
          ...(guestName ? { guestName } : {}),
          from: b.from,
          to: b.to,
          status: b.status,
        };
        cur = addDays(cur, 1);
      }
    }
    return {
      checkInDates: Array.from(checkIns),
      checkOutDates: Array.from(checkOuts),
      bookedInfo: info,
    };
  }, [listingBookings, app.users]);

  const monthPrices = useMemo(() => {
    if (!listing) return {};
    const dates = getMonthDates(viewYear, viewMonth);
    const map: Record<string, number> = {};
    for (const d of dates) {
      map[d] = priceForDate(listing, d);
    }
    return map;
  }, [listing, viewYear, viewMonth]);

  if (!listing) {
    return (
      <div className="space-y-4">
        <PageHeader title="Календар" description="Керуйте вільними датами та тарифами." />
        <Empty
          title="Немає об'єктів для календаря"
          text="Спочатку додайте хоча б один об'єкт, щоб керувати його датами та цінами."
          action={
            <Button asChild onClick={() => startNewDraft()}>
              <Link to="/host/add">Додати об&apos;єкт</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const occupiedSet = new Set(occupiedDates);
  const focusedIsBooked = Boolean(focusedDate && occupiedSet.has(focusedDate));
  const focusedIsBlocked = Boolean(focusedDate && listing.blockedDates.includes(focusedDate));
  const focusedBooking = focusedDate ? bookedInfo[focusedDate] : undefined;

  const handleSelectDay = (date: string) => {
    setFocusedDate(date);
    setDayReason(listing.blockedReasons?.[date] ?? "");
    setDayPriceInput(String(priceForDate(listing, date)));
  };

  const handleToggleFocusedDay = () => {
    if (!focusedDate) return;
    try {
      toggleBlockedDate(listing.id, focusedDate, dayReason);
      toast.success(
        focusedIsBlocked
          ? `Дату ${fmtDate(focusedDate)} відкрито`
          : `Дату ${fmtDate(focusedDate)} закрито`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося оновити дату");
    }
  };

  const handleSaveDayPrice = () => {
    if (!focusedDate) return;
    const priceNum = Number(dayPriceInput);
    if (!Number.isFinite(priceNum) || priceNum < 1) {
      toast.error("Вкажіть коректну ціну");
      return;
    }
    try {
      upsertSeasonalPrice(listing.id, {
        from: focusedDate,
        to: focusedDate,
        price: priceNum,
        label: `Ціна на ${fmtDate(focusedDate)}`,
      });
      toast.success(`Ціну на ${fmtDate(focusedDate)} оновлено`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося оновити ціну");
    }
  };

  const handleRangeAction = (action: "block" | "unblock") => {
    if (!rangeFrom || !rangeTo || rangeFrom > rangeTo) {
      toast.error("Оберіть коректний період дат");
      return;
    }
    try {
      const dates = expandInclusiveDates(rangeFrom, rangeTo);
      const res = setBlockedDatesBatch(listing.id, dates, action, rangeReason);
      if (res.skippedBooked.length > 0) {
        toast.warning(
          `Оновлено ${res.changed.length} дн. Пропущено ${res.skippedBooked.length} зайнятих бронюваннями дат.`,
        );
      } else {
        toast.success(
          action === "block"
            ? `Закрито ${res.changed.length} дат`
            : `Відкрито ${res.changed.length} дат`,
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося оновити період");
    }
  };

  const handleWholeMonthAction = (action: "block" | "unblock") => {
    try {
      const dates = getMonthDates(viewYear, viewMonth);
      const res = setBlockedDatesBatch(listing.id, dates, action, rangeReason);
      toast.success(
        action === "block"
          ? `Закрито ${res.changed.length} вільних дат у місяці`
          : `Відкрито ${res.changed.length} закритих дат у місяці`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося оновити місяць");
    }
  };

  const handleSaveBasePrice = () => {
    try {
      setBasePrice(listing.id, Number(basePriceInput));
      toast.success("Базову ціну оновлено");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося оновити ціну");
    }
  };

  const handleAddSeason = () => {
    try {
      upsertSeasonalPrice(listing.id, {
        from: seasonFrom,
        to: seasonTo,
        price: Number(seasonPrice),
        label: seasonLabel.trim() || "Сезонна ціна",
      });
      setSeasonFrom("");
      setSeasonTo("");
      setSeasonPrice("");
      setSeasonLabel("");
      toast.success("Сезонну ціну збережено");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося зберегти сезонну ціну");
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Календар і ціни"
        description="Натисніть на будь-яку дату, щоб закрити чи відкрити її або задати окрему ціну."
      />

      {/* Property Switcher */}
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <label htmlFor="calendar-listing-select" className="mb-1 block text-xs text-muted-foreground">
            Об&apos;єкт
          </label>
          <select
            id="calendar-listing-select"
            value={listing.id}
            onChange={(e) => {
              setSelectedListingId(e.target.value);
              setFocusedDate("");
            }}
            className={`${inputClass} min-h-11 font-medium`}
          >
            {mine.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title} ({l.city}) — {STATUS_LABELS[l.status]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-4 text-xs text-muted-foreground sm:pt-4">
          <span>
            Базова ціна:{" "}
            <strong className="tabular text-foreground">{money(listing.price, listing.currency)}</strong>
          </span>
          <span>
            Мін. ночей: <strong className="tabular text-foreground">{listing.minNights}</strong>
          </span>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)]">
        {/* Main Interactive Calendar */}
        <Panel title="Календар доступності">
          <DateGrid
            mode="owner"
            blocked={listing.blockedDates}
            occupied={occupiedDates}
            pending={pendingDates}
            checkInDates={checkInDates}
            checkOutDates={checkOutDates}
            prices={monthPrices}
            currency={listing.currency}
            blockedReasons={listing.blockedReasons ?? {}}
            bookedInfo={bookedInfo}
            focusedDate={focusedDate}
            onSelectDay={handleSelectDay}
            onSelectBooked={(d) => {
              handleSelectDay(d);
              toast.info("Ця дата зайнята підтвердженим бронюванням");
            }}
            onMonthChange={(y, m) => {
              setViewYear(y);
              setViewMonth(m);
            }}
          />

          {/* Contextual Selected Day Bar — thumb-friendly on mobile */}
          {focusedDate && (
            <div
              data-testid="calendar-day-inspector"
              className="mt-4 rounded-xl border bg-muted/35 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">{fmtDate(focusedDate)}</p>
                  <p className="text-xs text-muted-foreground">
                    {focusedIsBooked
                      ? "Зайнято підтвердженим бронюванням"
                      : focusedBooking?.status === "pending"
                        ? "Є активна заявка на бронювання"
                        : focusedIsBlocked
                          ? "Закрито власником"
                          : "Вільна дата"}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label="Закрити панель дати"
                  onClick={() => setFocusedDate("")}
                >
                  <X className="size-4" />
                </Button>
              </div>

              {focusedIsBooked ? (
                <div className="mt-3 space-y-2">
                  <p className="text-xs text-muted-foreground">
                    {focusedBooking?.guestName ? `Гість: ${focusedBooking.guestName} · ` : ""}
                    {focusedBooking
                      ? `${fmtDate(focusedBooking.from)} — ${fmtDate(focusedBooking.to)}`
                      : ""}
                    . Підтверджені бронювання захищені від випадкового відкриття.
                  </p>
                  <Button size="sm" variant="outline" className="min-h-10" asChild>
                    <Link to="/host/bookings">Перейти до бронювання</Link>
                  </Button>
                </div>
              ) : (
                <div className="mt-3 space-y-3">
                  {!focusedIsBlocked && (
                    <input
                      value={dayReason}
                      onChange={(e) => setDayReason(e.target.value)}
                      placeholder="Причина закриття (необов'язково, напр. ремонт)"
                      className={inputClass}
                    />
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant={focusedIsBlocked ? "outline" : "default"}
                      className="min-h-10 flex-1"
                      onClick={handleToggleFocusedDay}
                    >
                      <CalendarOff className="size-4" />
                      {focusedIsBlocked ? "Відкрити дату" : "Закрити дату"}
                    </Button>
                  </div>
                  <div className="flex items-end gap-2 border-t pt-3">
                    <div className="min-w-0 flex-1">
                      <label className="mb-1 block text-xs text-muted-foreground">
                        Ціна на {fmtDate(focusedDate)} ({listing.currency})
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={dayPriceInput}
                        onChange={(e) => setDayPriceInput(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-10 shrink-0"
                      onClick={handleSaveDayPrice}
                    >
                      Зберегти ціну
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </Panel>

        {/* Secondary Bulk & Pricing Tools */}
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border bg-muted/40 p-1">
            <button
              type="button"
              onClick={() => setPanelTab("availability")}
              className={cn(
                "min-h-10 rounded-lg text-sm font-medium transition-colors",
                panelTab === "availability"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Період дат
            </button>
            <button
              type="button"
              onClick={() => setPanelTab("pricing")}
              className={cn(
                "min-h-10 rounded-lg text-sm font-medium transition-colors",
                panelTab === "pricing"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Ціни і правила
            </button>
          </div>

          {panelTab === "availability" ? (
            <Panel title="Керування періодом">
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Від дати">
                    <input
                      type="date"
                      value={rangeFrom}
                      onChange={(e) => setRangeFrom(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="До дати">
                    <input
                      type="date"
                      value={rangeTo}
                      onChange={(e) => setRangeTo(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                </div>
                <Field label="Примітка (необов'язково)">
                  <input
                    value={rangeReason}
                    onChange={(e) => setRangeReason(e.target.value)}
                    placeholder="Особистий візит, техобслуговування..."
                    className={inputClass}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    className="min-h-10"
                    onClick={() => handleRangeAction("block")}
                  >
                    Закрити період
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-10"
                    onClick={() => handleRangeAction("unblock")}
                  >
                    Відкрити період
                  </Button>
                </div>
                <div className="border-t pt-3">
                  <p className="mb-2 text-xs text-muted-foreground">
                    Весь місяць: {MONTHS_FULL[viewMonth]} {viewYear}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-9"
                      onClick={() => handleWholeMonthAction("block")}
                    >
                      Закрити місяць
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-9"
                      onClick={() => handleWholeMonthAction("unblock")}
                    >
                      Відкрити місяць
                    </Button>
                  </div>
                </div>
              </div>
            </Panel>
          ) : (
            <Panel title="Тарифи та мінімум ночей">
              <div className="space-y-4">
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <Field label={`Стандартна ціна (${listing.currency})`}>
                      <input
                        type="number"
                        min={1}
                        value={basePriceInput}
                        onChange={(e) => setBasePriceInput(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                  </div>
                  <Button type="button" className="min-h-10 shrink-0" onClick={handleSaveBasePrice}>
                    Зберегти
                  </Button>
                </div>

                <Stepper
                  label="Мінімум ночей"
                  min={1}
                  max={60}
                  value={listing.minNights}
                  onChange={(v) => {
                    try {
                      setMinNights(listing.id, v);
                      toast.success("Мінімум ночей оновлено");
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : "Помилка оновлення");
                    }
                  }}
                />

                <div className="space-y-2.5 border-t pt-3">
                  <p className="text-sm font-medium">Додати сезонну ціну</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Від">
                      <input
                        type="date"
                        value={seasonFrom}
                        onChange={(e) => setSeasonFrom(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="До">
                      <input
                        type="date"
                        value={seasonTo}
                        onChange={(e) => setSeasonTo(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Ціна за ніч">
                      <input
                        type="number"
                        min={1}
                        value={seasonPrice}
                        onChange={(e) => setSeasonPrice(e.target.value)}
                        placeholder={String(listing.price)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Назва (необов'язково)">
                      <input
                        value={seasonLabel}
                        onChange={(e) => setSeasonLabel(e.target.value)}
                        placeholder="Свята / Вихідні"
                        className={inputClass}
                      />
                    </Field>
                  </div>
                  <Button type="button" variant="outline" className="min-h-10 w-full" onClick={handleAddSeason}>
                    Додати тариф на період
                  </Button>
                </div>

                {listing.seasonal.length > 0 && (
                  <div className="divide-y rounded-lg border">
                    {listing.seasonal.map((sp) => (
                      <div key={sp.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-medium">
                            {sp.label || "Спеціальна ціна"} · {money(sp.price, listing.currency)}
                          </p>
                          <p className="text-muted-foreground">
                            {fmtDate(sp.from)} — {fmtDate(sp.to)}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                          aria-label="Видалити сезонну ціну"
                          onClick={() => {
                            setSeasonal(
                              listing.id,
                              listing.seasonal.filter((x) => x.id !== sp.id),
                            );
                            toast.success("Сезонну ціну видалено");
                          }}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. HOST MESSAGES (Повідомлення) — Mobile Master-Detail Chat
// ---------------------------------------------------------------------------
export function HostMessages() {
  const app = useApp();
  const me = currentUser(app);
  const mine = useMemo(() => getOwnerListings(app.listings, me), [app.listings, me]);
  const myIds = useMemo(() => new Set(mine.map((l) => l.id)), [mine]);
  const threads = useMemo(
    () =>
      app.threads
        .filter((t) => myIds.has(t.listingId))
        .sort((a, b) => {
          const aLast = a.messages.at(-1)?.at ?? "";
          const bLast = b.messages.at(-1)?.at ?? "";
          return bLast.localeCompare(aLast);
        }),
    [app.threads, myIds],
  );

  const [activeId, setActiveId] = useState<string>(threads[0]?.id ?? "");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [text, setText] = useState("");
  const active = threads.find((t) => t.id === activeId) ?? threads[0];

  const openThread = (id: string) => {
    setActiveId(id);
    setMobileOpen(true);
    markThreadRead(id);
  };

  const handleSend = () => {
    if (!active || !text.trim()) return;
    try {
      sendThreadMessage(active.id, text.trim());
      setText("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося надіслати повідомлення");
    }
  };

  if (threads.length === 0) {
    return (
      <div className="space-y-4">
        <PageHeader title="Повідомлення" description="Діалоги з мандрівниками по ваших об'єктах." />
        <Empty
          title="Повідомлень поки немає"
          text="Коли гості напишуть щодо бронювання або умов проживання, діалог з'явиться тут."
        />
      </div>
    );
  }

  const activeListing = active ? mine.find((l) => l.id === active.listingId) : undefined;
  const activeGuest = active ? app.users.find((u) => u.id === active.travelerId) : undefined;
  const activeBooking = active
    ? app.bookings.find(
        (b) => b.listingId === active.listingId && b.travelerId === active.travelerId,
      )
    : undefined;

  return (
    <div className="space-y-4">
      <PageHeader title="Повідомлення" description="Швидка комунікація з гостями та мандрівниками." />

      <div className="overflow-hidden rounded-xl border bg-card md:grid md:min-h-[32rem] md:grid-cols-[18rem_minmax(0,1fr)]">
        {/* Thread list — hidden on mobile when a conversation is open */}
        <aside className={cn("divide-y border-r", mobileOpen ? "hidden md:block" : "block")}>
          {threads.map((t) => {
            const l = mine.find((x) => x.id === t.listingId);
            const g = app.users.find((u) => u.id === t.travelerId);
            const last = t.messages.at(-1);
            const isSelected = active?.id === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => openThread(t.id)}
                className={cn(
                  "flex min-h-16 w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40",
                  isSelected && "bg-primary/6",
                )}
              >
                <div className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                  {(g?.name ?? "Г")[0]?.toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className={cn("truncate text-sm", t.unread ? "font-semibold" : "font-medium")}>
                      {g?.name ?? "Мандрівник"}
                    </p>
                    {t.unread && (
                      <span className="size-2 shrink-0 rounded-full bg-primary" aria-label="Непрочитано" />
                    )}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">{l?.title ?? "Об'єкт"}</p>
                  {last && (
                    <p className="mt-1 truncate text-xs text-muted-foreground">{last.text}</p>
                  )}
                </div>
              </button>
            );
          })}
        </aside>

        {/* Conversation View */}
        <div className={cn("flex min-h-[26rem] flex-col", !mobileOpen ? "hidden md:flex" : "flex")}>
          {active && (
            <>
              <header className="flex items-center gap-2.5 border-b px-3.5 py-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9 shrink-0 md:hidden"
                  aria-label="До списку діалогів"
                  onClick={() => setMobileOpen(false)}
                >
                  <ArrowLeft className="size-4" />
                </Button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{activeGuest?.name ?? "Мандрівник"}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {activeListing?.title ?? "Об'єкт"}
                    {activeBooking
                      ? ` · ${fmtDate(activeBooking.from)} — ${fmtDate(activeBooking.to)}`
                      : ""}
                  </p>
                </div>
                {activeBooking && <BookingStatusPill status={activeBooking.status} />}
              </header>

              <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
                {active.messages.map((m, idx) => {
                  const isHost = m.from === "host";
                  return (
                    <div
                      key={`${m.at}-${idx}`}
                      className={cn("flex flex-col", isHost ? "items-end" : "items-start")}
                    >
                      <div
                        className={cn(
                          "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed",
                          isHost
                            ? "rounded-br-sm bg-primary text-primary-foreground"
                            : "rounded-bl-sm bg-muted text-foreground",
                        )}
                      >
                        {m.text}
                      </div>
                      <span className="mt-1 px-1 text-[10px] text-muted-foreground">
                        {fmtDateTime(m.at)}
                      </span>
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend();
                }}
                className="flex items-center gap-2 border-t bg-background p-2.5"
              >
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Напишіть відповідь гостю..."
                  className={`${inputClass} min-h-11 flex-1`}
                />
                <Button type="submit" size="icon" className="size-11 shrink-0" aria-label="Надіслати">
                  <Send className="size-4" />
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. HOST NOTIFICATIONS (Сповіщення) — Dedicated Section
// ---------------------------------------------------------------------------
export function HostNotifications() {
  const app = useApp();
  const me = currentUser(app);
  const [onlyUnread, setOnlyUnread] = useState(false);

  const feed = useMemo(() => {
    const byId = new Map<
      string,
      { id: string; title: string; body: string; at: string; read: boolean; link: "/host/bookings" | "/host/listings" | "/host/messages" | "/host/income" }
    >();

    for (const n of app.notifications) {
      const isMine =
        (n.role === "host" || n.link?.startsWith("/host")) &&
        (n.userId === me?.id || (me && (n.userUid === me.uid || n.userUid === me.id)));
      if (!isMine) continue;
      const link =
        n.link === "/host/listings" ||
        n.link === "/host/messages" ||
        n.link === "/host/income"
          ? n.link
          : "/host/bookings";
      byId.set(n.id, {
        id: n.id,
        title: n.title || "Сповіщення",
        body: n.body,
        at: n.createdAt,
        read: n.read,
        link,
      });
    }

    for (const n of app.notices) {
      const isMine =
        n.hostId === me?.id || (me && (n.hostUid === me.uid || n.hostUid === me.id));
      if (!isMine || byId.has(n.id)) continue;
      byId.set(n.id, {
        id: n.id,
        title: n.bookingId ? "Оновлення бронювання" : "Оновлення об'єкта",
        body: n.text,
        at: n.at,
        read: n.read,
        link: n.bookingId ? "/host/bookings" : "/host/listings",
      });
    }

    return Array.from(byId.values()).sort((a, b) => b.at.localeCompare(a.at));
  }, [app.notifications, app.notices, me]);

  const unreadCount = feed.filter((x) => !x.read).length;
  const visible = onlyUnread ? feed.filter((x) => !x.read) : feed;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Сповіщення"
        description="Нові заявки, зміни статусів бронювань, заїзди та системні повідомлення."
        actions={
          unreadCount > 0 && me ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-10"
              onClick={() => {
                markNoticesRead(me.id);
                toast.success("Усі сповіщення позначено як прочитані");
              }}
            >
              <Check className="size-4" />
              Прочитати всі ({unreadCount})
            </Button>
          ) : undefined
        }
      />

      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={() => setOnlyUnread(false)}
          className={cn(
            "min-h-10 rounded-lg border px-3.5 text-sm font-medium transition-colors",
            !onlyUnread
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-foreground",
          )}
        >
          Усі ({feed.length})
        </button>
        <button
          type="button"
          onClick={() => setOnlyUnread(true)}
          className={cn(
            "min-h-10 rounded-lg border px-3.5 text-sm font-medium transition-colors",
            onlyUnread
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-foreground",
          )}
        >
          Непрочитані ({unreadCount})
        </button>
      </div>

      {visible.length === 0 ? (
        <Empty
          title={onlyUnread ? "Непрочитаних сповіщень немає" : "Сповіщень поки немає"}
          text="Тут з'являтимуться всі важливі події щодо ваших бронювань та об'єктів."
        />
      ) : (
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {visible.map((item) => (
            <Link
              key={item.id}
              to={item.link}
              onClick={() => {
                if (!item.read) markSingleNotificationRead(item.id);
              }}
              className={cn(
                "flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-muted/35",
                !item.read && "bg-primary/5",
              )}
            >
              <span
                className={cn(
                  "mt-0.5 grid size-8 shrink-0 place-items-center rounded-full",
                  !item.read
                    ? "bg-primary/15 text-primary"
                    : "bg-muted text-muted-foreground",
                )}
              >
                <Bell className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className={cn("truncate text-sm", !item.read ? "font-semibold" : "font-medium")}>
                    {item.title}
                  </p>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {fmtDateTime(item.at)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{item.body}</p>
              </div>
              {!item.read && <span className="mt-2 size-2 shrink-0 rounded-full bg-primary" />}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. HOST INCOME (Фінанси та комісія ROVVELA)
// ---------------------------------------------------------------------------
export function HostIncome() {
  const app = useApp();
  const me = currentUser(app);
  const mine = useMemo(() => getOwnerListings(app.listings, me), [app.listings, me]);
  const myIds = useMemo(() => new Set(mine.map((l) => l.id)), [mine]);
  const myBookings = useMemo(
    () => app.bookings.filter((b) => myIds.has(b.listingId)),
    [app.bookings, myIds],
  );
  const myEntries = useMemo(
    () => (app.commissionEntries ?? []).filter((c) => isHostOfRecord(c, me)),
    [app.commissionEntries, me],
  );
  const summary = useMemo(
    () => calcHostCommissionSummary(myBookings, myEntries),
    [myBookings, myEntries],
  );

  const completedGross = useMemo(
    () => myBookings.filter((b) => b.status === "completed").reduce((s, b) => s + b.total, 0),
    [myBookings],
  );

  const [payEntryId, setPayEntryId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState<string>("");
  const [payRef, setPayRef] = useState<string>("");

  const handleRecordPayment = () => {
    if (!payEntryId) return;
    const amountNum = Number(payAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      toast.error("Вкажіть коректну суму оплати");
      return;
    }
    try {
      createTicket(
        "host",
        `Повідомлення про оплату комісії (${payEntryId})`,
        `Сплачено ${amountNum} UAH. Референс / квитанція: ${payRef.trim() || "не вказано"}. Очікує звірки адміністратором.`,
      );
      toast.success("Інформацію про оплату комісії надіслано адміністратору на звірку");
      setPayEntryId(null);
      setPayAmount("");
      setPayRef("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося надіслати інформацію про оплату");
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Фінанси та комісія"
        description="Гості оплачують проживання напряму вам при заселенні. Комісія ROVVELA нараховується лише за фактично завершені проживання."
      />

      {me?.newBookingsRestricted && (
        <div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" />
          <div>
            <p className="font-semibold text-destructive">Нові бронювання тимчасово обмежено</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {me.restrictionReason || "Погасіть прострочену комісію платформи, щоб зняти обмеження."}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 overflow-hidden rounded-xl border bg-card sm:grid-cols-4">
        <div className="border-b border-r p-3.5 sm:border-b-0 sm:p-4">
          <p className="text-xs text-muted-foreground">Завершені проживання</p>
          <p className="tabular mt-1 text-lg font-semibold sm:text-xl">{money(completedGross)}</p>
        </div>
        <div className="border-b p-3.5 sm:border-b-0 sm:border-r sm:p-4">
          <p className="text-xs text-muted-foreground">Комісія до сплати</p>
          <p className="tabular mt-1 text-lg font-semibold text-primary sm:text-xl">
            {money(summary.currentDebt)}
          </p>
        </div>
        <div className="border-r p-3.5 sm:p-4">
          <p className="text-xs text-muted-foreground">Прострочено</p>
          <p className="tabular mt-1 text-lg font-semibold text-destructive sm:text-xl">
            {money(summary.overdueDebt)}
          </p>
        </div>
        <div className="p-3.5 sm:p-4">
          <p className="text-xs text-muted-foreground">Сплачено комісії</p>
          <p className="tabular mt-1 text-lg font-semibold text-success sm:text-xl">
            {money(summary.totalPaid)}
          </p>
        </div>
      </div>

      <Panel title="Нарахування комісії" bodyClass="p-0">
        {myEntries.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            Нарахувань комісії поки немає. Комісія створюється лише після підтвердження завершеного
            проживання.
          </p>
        ) : (
          <div className="divide-y">
            {myEntries.map((c) => {
              const l = mine.find((x) => x.id === c.listingId);
              const remaining = Math.max(0, c.commissionAmount - c.paidAmount);
              const pct = l ? resolveEffectiveCommissionPct(app.settings, l, me) : c.commissionPct;
              return (
                <div
                  key={c.id}
                  className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold">{l?.title ?? "Об'єкт"}</p>
                      <CommissionStatusPill status={c.status} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      База: {money(c.bookingTotal, c.currency)} · Ставка: {pct}% · Нараховано:{" "}
                      <strong className="tabular text-foreground">
                        {money(c.commissionAmount, c.currency)}
                      </strong>
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Термін сплати: {fmtDate(c.dueAt)}
                      {remaining > 0 ? ` · Залишок: ${money(remaining, c.currency)}` : ""}
                    </p>
                  </div>
                  {remaining > 0 && c.status !== "cancelled" && c.status !== "waived" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-10 shrink-0"
                      onClick={() => {
                        setPayEntryId(c.id);
                        setPayAmount(String(remaining));
                        setPayRef("");
                      }}
                    >
                      Повідомити про оплату
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      <Dialog open={Boolean(payEntryId)} onOpenChange={(o) => !o && setPayEntryId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Оплата комісії ROVVELA</DialogTitle>
            <DialogDescription>
              Вкажіть сплачену суму та референс платежу для звірки.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Сума оплати (UAH)">
              <input
                type="number"
                min={1}
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Номер квитанції / коментар">
              <input
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="Наприклад: Платіж #12345"
                className={inputClass}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayEntryId(null)}>
              Скасувати
            </Button>
            <Button onClick={handleRecordPayment}>Підтвердити</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 8. HOST REVIEWS (Відгуки)
// ---------------------------------------------------------------------------
export function HostReviews() {
  const app = useApp();
  const me = currentUser(app);
  const mine = useMemo(() => getOwnerListings(app.listings, me), [app.listings, me]);
  const myIds = useMemo(() => new Set(mine.map((l) => l.id)), [mine]);
  const reviews = useMemo(
    () =>
      app.reviews
        .filter((r) => myIds.has(r.listingId) && r.status !== "hidden")
        .sort((a, b) => b.at.localeCompare(a.at)),
    [app.reviews, myIds],
  );
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  return (
    <div className="space-y-4">
      <PageHeader
        title="Відгуки гостей"
        description="Відповідайте на відгуки після завершених проживань."
      />
      {reviews.length === 0 ? (
        <Empty
          title="Відгуків поки немає"
          text="Після завершення бронювань мандрівники зможуть залишити оцінку та коментар."
        />
      ) : (
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {reviews.map((r) => {
            const listing = mine.find((l) => l.id === r.listingId);
            const author = app.users.find((u) => u.id === r.authorId);
            return (
              <article key={r.id} className="space-y-2.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{listing?.title ?? "Об'єкт"}</p>
                    <p className="text-xs text-muted-foreground">
                      {author?.name ?? "Мандрівник"} · {fmtDate(r.at)}
                    </p>
                  </div>
                  <Pill tone="ember">★ {r.rating}</Pill>
                </div>
                <p className="text-sm leading-relaxed text-foreground">{r.text}</p>
                {r.reply ? (
                  <div className="rounded-lg bg-muted/50 p-3 text-xs">
                    <p className="font-semibold text-foreground">Ваша відповідь:</p>
                    <p className="mt-1 text-muted-foreground">{r.reply}</p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                    <input
                      value={replyDrafts[r.id] ?? ""}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                      }
                      placeholder="Напишіть відповідь гостю..."
                      className={`${inputClass} flex-1`}
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-10 flex-1 sm:flex-initial"
                        onClick={() => {
                          const body = (replyDrafts[r.id] ?? "").trim();
                          if (!body) return;
                          replyReview(r.id, body);
                          setReplyDrafts((prev) => ({ ...prev, [r.id]: "" }));
                          toast.success("Відповідь опубліковано");
                        }}
                      >
                        Відповісти
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-10 text-muted-foreground"
                        onClick={() => {
                          flagReview(r.id, "Скарга власника на недостовірний відгук");
                          toast.success("Скаргу передано адміністратору");
                        }}
                      >
                        Поскаржитись
                      </Button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 9. HOST SETTINGS (Профіль і налаштування)
// ---------------------------------------------------------------------------
export function HostSettings() {
  const app = useApp();
  const session = useAuthSession();
  const navigate = useNavigate();
  const me = currentUser(app);

  const [name, setName] = useState(me?.name ?? "");
  const [phone, setPhone] = useState(me?.phone ?? "");
  const [city, setCity] = useState(me?.city ?? "");
  const [about, setAbout] = useState(me?.about ?? "");
  const [avatarUrl, setAvatarUrl] = useState(me?.avatarUrl ?? session.photoURL ?? "");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [prefs, setPrefs] = useState(
    me?.notificationPrefs ?? {
      newBookings: true,
      bookingChanges: true,
      checkInReminders: true,
      messages: true,
    },
  );

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketBody, setTicketBody] = useState("");
  const [replyText, setReplyText] = useState<Record<string, string>>({});

  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!me) return;
    setName(me.name);
    setPhone(me.phone);
    setCity(me.city);
    setAbout(me.about);
    if (me.avatarUrl) setAvatarUrl(me.avatarUrl);
    if (me.notificationPrefs) setPrefs(me.notificationPrefs);
  }, [me?.id]);

  const myTickets = useMemo(
    () =>
      app.tickets.filter(
        (t) => t.userId === me?.id || (me && (t.userUid === me.uid || t.userUid === me.id)),
      ),
    [app.tickets, me],
  );

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file || !me) return;
    setUploadingAvatar(true);
    try {
      const res = await uploadUserAvatar(file);
      setAvatarUrl(res.url);
      updateProfile(me.id, { avatarUrl: res.url });
      toast.success("Фото профілю оновлено");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося завантажити фото профілю");
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  };

  const handleSaveProfile = () => {
    if (!me) return;
    if (name.trim().length < 2) {
      toast.error("Вкажіть ім'я та прізвище (мінімум 2 символи)");
      return;
    }
    try {
      updateProfile(me.id, {
        name: name.trim(),
        phone: phone.trim(),
        city: city.trim(),
        about: about.trim(),
        notificationPrefs: prefs,
      });
      toast.success("Профіль та налаштування збережено");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося зберегти профіль");
    }
  };

  const handlePasswordChange = async () => {
    if (newPassword.length < 8) {
      toast.error("Новий пароль має містити щонайменше 8 символів");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Паролі не співпадають");
      return;
    }
    setChangingPassword(true);
    try {
      await updateUserPassword(newPassword);
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Пароль успішно змінено");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося змінити пароль");
    } finally {
      setChangingPassword(false);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logoutAccount();
      toast.success("Ви вийшли з облікового запису");
      void navigate({ to: "/" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося вийти з акаунта");
    } finally {
      setLoggingOut(false);
    }
  };

  const handleCreateTicket = () => {
    if (ticketSubject.trim().length < 3 || ticketBody.trim().length < 5) {
      toast.error("Заповніть тему та текст звернення");
      return;
    }
    try {
      createTicket("host", ticketSubject.trim(), ticketBody.trim());
      setTicketSubject("");
      setTicketBody("");
      toast.success("Звернення до підтримки надіслано");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося створити звернення");
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Профіль і налаштування"
        description="Особисті дані власника, сповіщення, безпека акаунта та підтримка."
      />

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Profile Card */}
        <Panel title="Дані власника">
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="relative size-16 shrink-0 overflow-hidden rounded-full border bg-muted">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={name || "Аватар"}
                    loading="lazy"
                    decoding="async"
                    className="size-full object-cover"
                  />
                ) : (
                  <div className="grid size-full place-items-center text-muted-foreground">
                    <UserIcon className="size-7" />
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border bg-card px-3.5 text-sm font-medium transition-colors hover:bg-muted/60">
                  <ImagePlus className="size-4" />
                  {uploadingAvatar ? "Завантаження…" : "Змінити фото"}
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept={PHOTO_ACCEPT_ATTR}
                    disabled={uploadingAvatar}
                    className="sr-only"
                    onChange={(e) => void handleAvatarUpload(e.target.files?.[0])}
                  />
                </label>
                <p className="mt-1 text-xs text-muted-foreground">
                  JPEG, PNG, WebP або HEIC до 10 МБ
                </p>
              </div>
            </div>

            <Field label="Ім'я та прізвище *">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
                placeholder="Олександр Коваленко"
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Телефон">
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={inputClass}
                  placeholder="+380 67 000 00 00"
                />
              </Field>
              <Field label="Місто">
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className={inputClass}
                  placeholder="Яремче"
                />
              </Field>
            </div>
            <Field label="Email">
              <input
                value={me?.email ?? session.email ?? ""}
                readOnly
                className={`${inputClass} bg-muted/50 text-muted-foreground`}
              />
            </Field>
            <Field label="Про власника" hint="Короткий опис для мандрівників на сторінці житла">
              <textarea
                rows={3}
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                className={`${inputClass} h-auto py-2.5`}
                placeholder="Розкажіть гостям про ваш підхід до гостинності..."
              />
            </Field>
            <Button type="button" className="min-h-11 w-full sm:w-auto" onClick={handleSaveProfile}>
              Зберегти профіль
            </Button>
          </div>
        </Panel>

        {/* Notifications + Security + Logout */}
        <div className="space-y-5">
          <Panel title="Сповіщення">
            <div className="divide-y">
              {(
                [
                  ["newBookings", "Нові заявки на бронювання"],
                  ["bookingChanges", "Зміни статусу бронювань"],
                  ["checkInReminders", "Нагадування про заїзд і виїзд"],
                  ["messages", "Нові повідомлення від гостей"],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex min-h-12 cursor-pointer items-center justify-between gap-3 py-2 text-sm"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={prefs[key]}
                    onChange={(e) => {
                      const next = { ...prefs, [key]: e.target.checked };
                      setPrefs(next);
                      if (me) updateProfile(me.id, { notificationPrefs: next });
                    }}
                    className="size-4 accent-primary"
                  />
                </label>
              ))}
            </div>
          </Panel>

          <Panel title="Безпека та вихід">
            <div className="space-y-3">
              {isSupabaseConfigured() && session.uid ? (
                <>
                  <Field label="Новий пароль">
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Щонайменше 8 символів"
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Підтвердьте новий пароль">
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Повторіть пароль"
                      className={inputClass}
                    />
                  </Field>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={changingPassword}
                    className="min-h-10 w-full sm:w-auto"
                    onClick={() => void handlePasswordChange()}
                  >
                    <Lock className="size-4" />
                    {changingPassword ? "Оновлюємо…" : "Змінити пароль"}
                  </Button>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Зміна пароля доступна після входу через електронну пошту в підключеному акаунті.
                </p>
              )}

              <div className="border-t pt-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={loggingOut}
                  className="min-h-11 w-full text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => void handleLogout()}
                >
                  <LogOut className="size-4" />
                  {loggingOut ? "Виходимо…" : "Вийти з акаунта"}
                </Button>
              </div>
            </div>
          </Panel>
        </div>
      </div>

      {/* Support */}
      <Panel title="Підтримка власників">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <Field label="Тема звернення">
              <input
                value={ticketSubject}
                onChange={(e) => setTicketSubject(e.target.value)}
                placeholder="Питання щодо бронювання або календаря"
                className={inputClass}
              />
            </Field>
            <Field label="Повідомлення">
              <textarea
                rows={3}
                value={ticketBody}
                onChange={(e) => setTicketBody(e.target.value)}
                placeholder="Опишіть вашу ситуацію..."
                className={`${inputClass} h-auto py-2.5`}
              />
            </Field>
            <Button type="button" variant="outline" className="min-h-10" onClick={handleCreateTicket}>
              Надіслати в підтримку
            </Button>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-medium text-muted-foreground">
              Ваші звернення ({myTickets.length})
            </p>
            {myTickets.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-xs text-muted-foreground">
                Звернень поки немає.
              </p>
            ) : (
              <div className="divide-y rounded-lg border">
                {myTickets.map((t) => (
                  <div key={t.id} className="space-y-2 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-foreground">{t.subject}</p>
                      <Pill tone={t.status === "resolved" ? "success" : "info"}>
                        {t.status === "resolved" ? "Вирішено" : "В роботі"}
                      </Pill>
                    </div>
                    {t.messages.slice(-2).map((m, idx) => (
                      <p key={idx} className="text-muted-foreground">
                        <strong className="text-foreground">
                          {m.from === "support" ? "Підтримка" : "Ви"}:
                        </strong>{" "}
                        {m.text}
                      </p>
                    ))}
                    {t.status !== "resolved" && (
                      <div className="flex gap-2 pt-1">
                        <input
                          value={replyText[t.id] ?? ""}
                          onChange={(e) =>
                            setReplyText((prev) => ({ ...prev, [t.id]: e.target.value }))
                          }
                          placeholder="Додати уточнення..."
                          className={`${inputClass} h-9 text-xs`}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const msg = (replyText[t.id] ?? "").trim();
                            if (!msg) return;
                            replyUserTicket(t.id, msg);
                            setReplyText((prev) => ({ ...prev, [t.id]: "" }));
                            toast.success("Повідомлення додано");
                          }}
                        >
                          Надіслати
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Panel>
    </div>
  );
}
