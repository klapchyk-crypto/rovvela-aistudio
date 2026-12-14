import { Link, useNavigate } from "@tanstack/react-router";
import {
  CalendarCheck,
  CalendarOff,
  Eye,
  Home,
  Info,
  LifeBuoy,
  Plus,
  Star,
  Trash2,
  Wallet,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  expandInclusiveDates,
  getMonthDates,
  getMultiMonthDates,
} from "../shared/booking-rules";
import {
  BOOKING_LABELS,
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
  shortMoney,
  toISODate,
} from "../shared/format";
import { calcHostCommissionSummary, priceForDate } from "../shared/pricing";
import {
  cancelBookingWithPolicyRefund,
  createTicket,
  currentUser,
  deleteListing,
  editListingAsDraft,
  flagReview,
  getLockedBookingsForAvailability,
  hostPause,
  isHostOfRecord,
  isOwnerOfListing,
  markBookingCheckedIn,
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
  HostPaymentStatus,
  Listing,
  PayoutRequestStatus,
} from "../shared/types";
import { TrendChart } from "../shared/ui/charts";
import { ConfirmDialog, type PendingAction } from "../shared/ui/confirm";
import { DataTable, selectClass } from "../shared/ui/data-table";
import { DateGrid, type BookedDayMeta } from "../shared/ui/date-grid";
import { NotificationsPanel } from "../shared/ui/notifications-panel";
import {
  BookingStatusPill,
  CommissionStatusPill,
  Empty,
  Field,
  inputClass,
  ListingStatusPill,
  PageHeader,
  Panel,
  StatCard,
} from "../shared/ui/primitives";

const PAYOUT_STATUS_LABELS: Record<PayoutRequestStatus, string> = {
  requested: "Запит створено",
  approved: "Схвалено",
  processing: "В обробці",
  paid: "Виплачено",
  rejected: "Відхилено",
};

const STAY_CONFIRM_SHORT: Record<string, string> = {
  pending: "Очікує",
  confirmed: "Підтвердив",
  no_show: "Незаїзд",
  early_checkout: "Достроковий виїзд",
  issue: "Проблема",
};

export function HostOverview() {
  const app = useApp();
  const host = currentUser(app);
  const mine = app.listings.filter((l) => isOwnerOfListing(l, host));
  const bookings = app.bookings.filter((b) => isHostOfRecord(b, host));
  const myCommEntries = (app.commissionEntries ?? []).filter((c) => isHostOfRecord(c, host));
  const commSummary = calcHostCommissionSummary(bookings, myCommEntries);
  const notices = app.notices.filter((n) => isHostOfRecord(n, host));

  const byMonth = new Map<string, { bookings: number; net: number }>();
  for (const b of bookings) {
    if (b.status === "cancelled" || b.status === "rejected" || b.status === "no_show") continue;
    const key = b.from.slice(0, 7);
    const cur = byMonth.get(key) ?? { bookings: 0, net: 0 };
    cur.bookings += 1;
    cur.net += Math.max(0, b.total - b.commission);
    byMonth.set(key, cur);
  }
  const monthKeys = Array.from(byMonth.keys()).sort();
  const overviewChartData =
    monthKeys.length > 0
      ? monthKeys.map((ym) => {
          const [y, m] = ym.split("-");
          const item = byMonth.get(ym)!;
          return {
            name: `${(MONTHS_FULL[Number(m) - 1] ?? ym).slice(0, 3)} ${(y ?? "").slice(2)}`,
            value: item.net,
            second: item.bookings,
          };
        })
      : [{ name: "Немає даних", value: 0, second: 0 }];

  return (
    <>
      <PageHeader
        title={`Вітаємо, ${host?.name.split(" ")[0] ?? "власнику"} 👋`}
        description="Ваші об'єкти, гості, підтвердження проживань і комісія ROVVELA — в одному місці."
        actions={
          <Button asChild>
            <Link to="/host/add">
              <Plus />
              Додати об'єкт
            </Link>
          </Button>
        }
      />
      {host?.newBookingsRestricted && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm"
        >
          <p className="font-semibold text-destructive">
            Прийом нових бронювань тимчасово обмежено
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {host.restrictionReason ||
              "Наявна прострочена заборгованість по комісії ROVVELA."}{" "}
            Вже підтверджені бронювання залишаються чинними. Перейдіть у розділ «Фінанси та
            комісія», щоб перевірити деталі заборгованості.
          </p>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Мої об'єкти"
          value={mine.length}
          icon={<Home />}
          hint={`${mine.filter((l) => l.status === "published").length} активних · ${mine.filter((l) => l.status === "moderation").length} на перевірці`}
        />
        <StatCard
          label="Бронювання"
          value={bookings.length}
          icon={<CalendarCheck />}
          hint={`${bookings.filter((b) => b.status === "awaiting_stay_confirmation").length} очікують підтвердження проживання`}
        />
        <StatCard
          label="Борг по комісії ROVVELA"
          value={shortMoney(commSummary.currentDebt)}
          tone="dark"
          icon={<Wallet />}
          hint={`Нараховано: ${shortMoney(commSummary.totalAccrued)} · Прострочено: ${shortMoney(commSummary.overdueDebt)}`}
        />
        <StatCard
          label="Перегляди об'єктів"
          value={mine.reduce((s, l) => s + l.views, 0).toLocaleString("uk")}
          icon={<Eye />}
          hint={`Конверсія: ${mine.reduce((s, l) => s + l.views, 0) > 0 ? ((bookings.length / mine.reduce((s, l) => s + l.views, 0)) * 100).toFixed(1) : "0.0"}%`}
        />
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Динаміка доходу за бронюваннями">
          <TrendChart data={overviewChartData} bars={overviewChartData.length <= 4} />
        </Panel>
        <Panel title="Потребують уваги">
          <div className="space-y-3">
            {mine
              .filter((l) => l.status === "needs_fixes" || l.status === "moderation")
              .map((l) => (
                <Link key={l.id} to="/host/listings" className="block border-b pb-3 last:border-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium">{l.title}</p>
                    <ListingStatusPill status={l.status} />
                  </div>
                  {l.moderationNote && (
                    <p className="mt-1 text-xs text-muted-foreground">{l.moderationNote}</p>
                  )}
                </Link>
              ))}
            {notices.slice(0, 3).map((n) => (
              <p key={n.id} className="text-sm text-muted-foreground">
                {n.text}
              </p>
            ))}
            {mine.length === 0 && notices.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Створіть перший об'єкт, щоб розпочати роботу.
              </p>
            )}
          </div>
        </Panel>
      </div>
      <div className="mt-5">
        <NotificationsPanel role="host" title="Останні сповіщення власника" maxItems={5} />
      </div>
      <div className="mt-5">
        <PageHeader title="Найближчі заїзди та активні проживання" />
        <BookingsTable
          rows={bookings
            .filter(
              (b) =>
                b.status === "confirmed" ||
                b.status === "checked_in" ||
                b.status === "awaiting_stay_confirmation",
            )
            .sort((a, b) => a.from.localeCompare(b.from))
            .slice(0, 5)}
        />
      </div>
    </>
  );
}

export function HostListings() {
  const app = useApp();
  const navigate = useNavigate();
  const [action, setAction] = useState<PendingAction | null>(null);
  const host = currentUser(app);
  const mine = app.listings.filter((l) => isOwnerOfListing(l, host));
  const edit = (l: Listing) => {
    try {
      editListingAsDraft(l.id);
      void navigate({ to: "/host/add" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Неможливо редагувати цей об'єкт");
    }
  };

  return (
    <>
      <PageHeader
        title="Мої об'єкти"
        description="Керуйте оголошеннями, переглядами, бронюваннями та статусом публікації."
        actions={
          <Button asChild>
            <Link to="/host/add">
              <Plus />
              Додати об'єкт
            </Link>
          </Button>
        }
      />
      {app.draft && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ember/50 bg-ember/10 p-3 text-sm">
          <span>
            Збережена чернетка: {app.draft.form.title || "Новий об'єкт"} · крок {app.draft.step}/8
          </span>
          <Button variant="outline" size="sm" asChild>
            <Link to="/host/add">Продовжити</Link>
          </Button>
        </div>
      )}
      <DataTable<Listing>
        rows={mine}
        getId={(l) => l.id}
        search={(l) => `${l.title} ${l.city}`}
        searchPlaceholder="Пошук моїх об'єктів"
        filters={[
          {
            key: "status",
            label: "Статус",
            get: (l) => l.status,
            options: Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
          },
        ]}
        columns={[
          {
            key: "title",
            header: "Об'єкт",
            sort: (l) => l.title,
            cell: (l) => (
              <div className="flex items-center gap-3">
                <img src={l.photos[0]} alt="" className="h-11 w-16 rounded-md object-cover" />
                <div className="min-w-0">
                  <p className="font-medium">{l.title}</p>
                  <span className="text-xs text-muted-foreground">{l.city}</span>
                </div>
              </div>
            ),
          },
          {
            key: "status",
            header: "Статус",
            cell: (l) => (
              <div>
                <ListingStatusPill status={l.status} />
                {l.moderationNote && (
                  <p className="mt-1 max-w-60 text-xs text-muted-foreground">{l.moderationNote}</p>
                )}
              </div>
            ),
          },
          {
            key: "price",
            header: "Ціна / ніч",
            sort: (l) => l.price,
            cell: (l) => money(l.price, l.currency),
            wide: true,
          },
          {
            key: "views",
            header: "Перегляди",
            sort: (l) => l.views,
            cell: (l) => l.views,
            wide: true,
          },
          {
            key: "bookings",
            header: "Бронювання",
            sort: (l) => app.bookings.filter((b) => b.listingId === l.id).length,
            cell: (l) => app.bookings.filter((b) => b.listingId === l.id).length,
            wide: true,
          },
          {
            key: "actions",
            header: "",
            cell: (l) => (
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/listing/$id" params={{ id: l.id }}>
                    Перегляд
                  </Link>
                </Button>
                <Button variant="outline" size="sm" onClick={() => edit(l)}>
                  Редагувати
                </Button>
                {(l.status === "published" || (l.status === "paused" && l.pausedBy === "host")) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setAction({
                        title:
                          l.status === "published"
                            ? "Призупинити публікацію?"
                            : "Відновити публікацію?",
                        description: l.title,
                        confirmLabel: "Підтвердити",
                        onConfirm: () => hostPause(l.id, l.status === "published"),
                      })
                    }
                  >
                    {l.status === "published" ? "Пауза" : "Відновити"}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  onClick={() => {
                    const hasActive = app.bookings.some(
                      (b) =>
                        b.listingId === l.id &&
                        !b.isTest &&
                        (b.status === "pending" ||
                          b.status === "confirmed" ||
                          b.status === "checked_in" ||
                          b.status === "awaiting_stay_confirmation"),
                    );
                    if (hasActive) {
                      toast.error(
                        "Неможливо видалити об'єкт із активними чи очікуючими бронюваннями",
                      );
                      return;
                    }
                    setAction({
                      title: "Видалити об'єкт?",
                      description: `«${l.title}» буде видалено назавжди.`,
                      confirmLabel: "Видалити",
                      destructive: true,
                      onConfirm: () => {
                        void deleteListing(l.id)
                          .then(() => toast.success("Об'єкт видалено"))
                          .catch((err) =>
                            toast.error(
                              err instanceof Error ? err.message : "Не вдалося видалити об'єкт",
                            ),
                          );
                      },
                    });
                  }}
                >
                  <Trash2 className="size-3.5" />
                  Видалити
                </Button>
              </div>
            ),
          },
        ]}
      />
      <ConfirmDialog action={action} onClose={() => setAction(null)} />
    </>
  );
}

export function BookingsTable({ rows }: { rows: Booking[] }) {
  const app = useApp();
  const [action, setAction] = useState<PendingAction | null>(null);
  return (
    <>
      <DataTable<Booking>
        rows={rows}
        getId={(b) => b.id}
        search={(b) =>
          `${b.id} ${app.users.find((u) => u.id === b.travelerId || (b.travelerUid && u.uid === b.travelerUid))?.name ?? ""} ${app.listings.find((l) => l.id === b.listingId)?.title ?? ""}`
        }
        searchPlaceholder="Пошук бронювань"
        filters={[
          {
            key: "status",
            label: "Статус",
            get: (b) => b.status,
            options: Object.entries(BOOKING_LABELS).map(([value, label]) => ({ value, label })),
          },
        ]}
        columns={[
          {
            key: "id",
            header: "Бронювання",
            sort: (b) => b.id,
            cell: (b) => (
              <div>
                <p className="font-mono text-xs">{b.id}</p>
                <p className="text-xs text-muted-foreground">
                  {app.listings.find((l) => l.id === b.listingId)?.title}
                </p>
                {b.disputeReason && (
                  <p className="mt-0.5 text-[11px] text-destructive">
                    Спір / перевірка: {b.disputeReason}
                  </p>
                )}
                {(b.rejectionReason || b.refundReason) && (
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Причина: {b.rejectionReason ?? b.refundReason}
                  </p>
                )}
              </div>
            ),
          },
          {
            key: "guest",
            header: "Гість",
            cell: (b) => {
              const guest = app.users.find(
                (u) => u.id === b.travelerId || (b.travelerUid && u.uid === b.travelerUid),
              );
              return (
                <div>
                  <p className="font-medium">{guest?.name ?? "Гість"}</p>
                  {(guest?.email || guest?.phone) && (
                    <p className="text-[11px] text-muted-foreground">
                      {[guest?.phone, guest?.email].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>
              );
            },
            wide: true,
          },
          {
            key: "dates",
            header: "Дати",
            sort: (b) => b.from,
            cell: (b) => (
              <span className="whitespace-nowrap text-xs">
                {fmtDate(b.from, false)} – {fmtDate(b.to, false)}
                <br />
                {b.guests} гостей · {b.nights} ночей
              </span>
            ),
          },
          {
            key: "total",
            header: "Оплата власнику",
            sort: (b) => b.total,
            cell: (b) => {
              const method = b.paymentMethod ?? "cash";
              const payStatus = b.hostPaymentStatus ?? "awaiting_onsite";
              return (
                <div>
                  <p className="font-medium tabular">{money(b.total, b.currency)}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {DIRECT_PAYMENT_METHOD_LABELS[method]} ·{" "}
                    {HOST_PAYMENT_STATUS_LABELS[payStatus]}
                  </p>
                  {payStatus === "owner_confirmed" && (
                    <p className="text-[10px] text-muted-foreground">
                      Відмітка власника, не банківське підтвердження
                    </p>
                  )}
                </div>
              );
            },
          },
          {
            key: "status",
            header: "Статус / Проживання",
            cell: (b) => (
              <div>
                <BookingStatusPill status={b.status} />
                {(b.hostStayConfirmation || b.travelerStayConfirmation) && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Власник: {STAY_CONFIRM_SHORT[b.hostStayConfirmation ?? "pending"] ?? "—"} ·
                    Гість: {STAY_CONFIRM_SHORT[b.travelerStayConfirmation ?? "pending"] ?? "—"}
                  </p>
                )}
              </div>
            ),
          },
          {
            key: "actions",
            header: "Дії",
            cell: (b) => {
              const canEditDirectPay =
                b.status === "confirmed" ||
                b.status === "checked_in" ||
                b.status === "awaiting_stay_confirmation" ||
                b.status === "completed";
              const canHostConfirmStay =
                (b.status === "checked_in" || b.status === "awaiting_stay_confirmation") &&
                (!b.hostStayConfirmation || b.hostStayConfirmation === "pending");

              return (
                <div className="flex flex-wrap items-center gap-1">
                  {b.status === "pending" && (
                    <>
                      <Button
                        size="sm"
                        onClick={() =>
                          setAction({
                            title: "Підтвердити бронювання?",
                            description: `${b.id} (${fmtDate(b.from, false)} – ${fmtDate(b.to, false)}) — дати буде закріплено в календарі.`,
                            confirmLabel: "Підтвердити",
                            onConfirm: () => {
                              try {
                                setBookingStatus(b.id, "confirmed");
                                toast.success("Бронювання підтверджено");
                              } catch (err) {
                                toast.error(
                                  err instanceof Error
                                    ? err.message
                                    : "Не вдалося підтвердити бронювання",
                                );
                              }
                            },
                          })
                        }
                      >
                        Підтвердити
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setAction({
                            title: "Відхилити заявку на бронювання?",
                            description: `${b.id} — дати залишаться вільними.`,
                            confirmLabel: "Відхилити",
                            destructive: true,
                            onConfirm: () => {
                              try {
                                rejectBooking(b.id, "Відхилено власником");
                                toast.success("Заявку відхилено");
                              } catch (err) {
                                toast.error(
                                  err instanceof Error ? err.message : "Помилка відхилення",
                                );
                              }
                            },
                          })
                        }
                      >
                        Відхилити
                      </Button>
                    </>
                  )}
                  {b.status === "confirmed" && (
                    <Button
                      size="sm"
                      onClick={() => {
                        try {
                          markBookingCheckedIn(b.id);
                          toast.success("Заїзд гостя зафіксовано");
                        } catch (err) {
                          toast.error(
                            err instanceof Error ? err.message : "Не вдалося позначити заїзд",
                          );
                        }
                      }}
                    >
                      Гість заселився
                    </Button>
                  )}
                  {canHostConfirmStay && (
                    <>
                      <Button
                        size="sm"
                        onClick={() => {
                          try {
                            submitStayConfirmation(b.id, "host", "confirmed");
                            toast.success("Ви підтвердили фактичне проживання");
                          } catch (err) {
                            toast.error(
                              err instanceof Error ? err.message : "Не вдалося підтвердити",
                            );
                          }
                        }}
                      >
                        Підтвердити проживання
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setAction({
                            title: "Достроковий виїзд гостя?",
                            description: `Бронювання ${b.id} буде передано на перевірку адміністратору для уточнення суми й комісії.`,
                            confirmLabel: "Зафіксувати",
                            reasonLabel: "Коментар (фактичні дати виїзду)",
                            onConfirm: (reason) => {
                              submitStayConfirmation(b.id, "host", "early_checkout", { note: reason });
                              toast.success("Зафіксовано достроковий виїзд — очікує перевірки");
                            },
                          })
                        }
                      >
                        Достроковий виїзд
                      </Button>
                    </>
                  )}
                  {(b.status === "confirmed" ||
                    b.status === "checked_in" ||
                    b.status === "awaiting_stay_confirmation") && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setAction({
                          title: "Позначити незаїзд гостя?",
                          description: `${b.id} — якщо заїзд не відбувся, дати звільняються, а звичайна комісія за проживання не нараховується.`,
                          confirmLabel: "Позначити незаїзд",
                          reasonLabel: "Коментар щодо незаїзду",
                          onConfirm: (reason) => {
                            submitStayConfirmation(b.id, "host", "no_show", { note: reason });
                            toast.success("Зафіксовано незаїзд");
                          },
                        })
                      }
                    >
                      Незаїзд
                    </Button>
                  )}
                  {canEditDirectPay && (
                    <select
                      aria-label={`Статус оплати ${b.id}`}
                      value={b.hostPaymentStatus ?? "awaiting_onsite"}
                      className={`${selectClass} h-8 max-w-44 text-xs`}
                      onChange={(e) => {
                        const next = e.target.value as HostPaymentStatus;
                        try {
                          updateHostPaymentStatus(b.id, next);
                          toast.success(
                            next === "owner_confirmed"
                              ? "Оплату позначено власником (це відмітка власника, не банківське підтвердження)"
                              : `Статус оплати оновлено: ${HOST_PAYMENT_STATUS_LABELS[next]}`,
                          );
                        } catch (err) {
                          toast.error(
                            err instanceof Error ? err.message : "Не вдалося оновити статус оплати",
                          );
                        }
                      }}
                    >
                      {Object.entries(HOST_PAYMENT_STATUS_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  )}
                  {(b.status === "checked_in" || b.status === "awaiting_stay_confirmation") && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setAction({
                          title: "Відкрити спір щодо бронювання?",
                          description: `Бронювання ${b.id} буде передано на перевірку адміністратору ROVVELA.`,
                          confirmLabel: "Відкрити спір",
                          reasonLabel: "Опишіть причину спору",
                          onConfirm: (reason) => {
                            openBookingDispute(b.id, "payment", reason);
                            toast.success("Спір відкрито");
                          },
                        })
                      }
                    >
                      Спір
                    </Button>
                  )}
                  {b.status === "confirmed" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() =>
                        setAction({
                          title: "Скасувати підтверджене бронювання?",
                          description: `${b.id} — дати буде звільнено, мандрівник отримає сповіщення, комісія не нараховується.`,
                          confirmLabel: "Скасувати",
                          destructive: true,
                          onConfirm: () => {
                            void cancelBookingWithPolicyRefund(b.id, "host", "Скасовано власником")
                              .then(() => toast.success("Бронювання скасовано, дати звільнено"))
                              .catch((err) =>
                                toast.error(
                                  err instanceof Error ? err.message : "Помилка скасування",
                                ),
                              );
                          },
                        })
                      }
                    >
                      Скасувати
                    </Button>
                  )}
                </div>
              );
            },
          },
        ]}
      />
      <ConfirmDialog action={action} onClose={() => setAction(null)} />
    </>
  );
}

export function HostBookings() {
  const app = useApp();
  const host = currentUser(app);
  return (
    <>
      <PageHeader
        title="Бронювання"
        description="Підтверджені бронювання, відмітки заїзду, статуси прямої оплати власнику та підтвердження проживання."
      />
      <NotificationsPanel
        role="host"
        title="Сповіщення про бронювання"
        maxItems={6}
        className="mb-5"
      />
      <BookingsTable rows={app.bookings.filter((b) => isHostOfRecord(b, host))} />
    </>
  );
}

const BLOCK_REASON_PRESETS = [
  "Особисте використання",
  "Ремонт / обслуговування",
  "Відпустка",
  "Сезонне закриття",
] as const;

interface BlockedPeriodGroup {
  from: string;
  to: string;
  dates: string[];
  reason: string;
}

function groupBlockedPeriods(
  dates: string[],
  reasons: Record<string, string> = {},
): BlockedPeriodGroup[] {
  const sorted = Array.from(new Set(dates)).sort();
  if (sorted.length === 0) return [];
  const groups: BlockedPeriodGroup[] = [];
  for (const d of sorted) {
    const r = reasons[d] ?? "";
    const prev = groups[groups.length - 1];
    if (prev && addDays(prev.to, 1) === d && prev.reason === r) {
      prev.to = d;
      prev.dates.push(d);
    } else {
      groups.push({ from: d, to: d, dates: [d], reason: r });
    }
  }
  return groups;
}

export function HostCalendar() {
  const app = useApp();
  useBookingLocks();
  const host = currentUser(app);
  const mine = app.listings.filter((l) => isOwnerOfListing(l, host));
  const mineIdsKey = mine.map((x) => x.id).join(",");
  const firstMineId = mine[0]?.id ?? "";
  const [id, setId] = useState(firstMineId);
  useEffect(() => {
    const ids = mineIdsKey ? mineIdsKey.split(",") : [];
    if ((!id || !ids.includes(id)) && firstMineId) {
      setId(firstMineId);
    } else if (ids.length === 0 && id) {
      setId("");
    }
  }, [id, mineIdsKey, firstMineId]);

  const l = mine.find((x) => x.id === id);

  const nowRef = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => toISODate(nowRef), [nowRef]);
  const [viewYear, setViewYear] = useState(nowRef.getFullYear());
  const [viewMonth, setViewMonth] = useState(nowRef.getMonth());

  // Availability management controls
  const [reasonPreset, setReasonPreset] = useState<string>(BLOCK_REASON_PRESETS[0]);
  const [customReason, setCustomReason] = useState("");
  const [blockFrom, setBlockFrom] = useState(todayIso);
  const [blockTo, setBlockTo] = useState(addDays(todayIso, 3));
  const [multiMonths, setMultiMonths] = useState(2);
  const [inspectedDay, setInspectedDay] = useState<{
    date: string;
    type: "booked" | "blocked";
    detail: string;
  } | null>(null);

  // Pricing controls
  const [basePriceInput, setBasePriceInput] = useState<number>(l?.price ?? 0);
  useEffect(() => {
    if (l) setBasePriceInput(l.price);
  }, [l]);
  const [singlePriceDay, setSinglePriceDay] = useState(false);
  const [priceFrom, setPriceFrom] = useState(todayIso);
  const [priceTo, setPriceTo] = useState(addDays(todayIso, 4));
  const [customPrice, setCustomPrice] = useState(0);
  const [priceLabel, setPriceLabel] = useState("");

  const effectiveReason = (customReason.trim() || reasonPreset).trim();

  const { occupied, bookedInfo } = useMemo(() => {
    const occ = new Set<string>();
    const info: Record<string, BookedDayMeta> = {};
    if (!id) return { occupied: [], bookedInfo: info };

    const confirmedLive = app.bookings.filter(
      (b) =>
        b.listingId === id &&
        (b.status === "confirmed" || b.status === "checked_in") &&
        !b.isTest,
    );
    for (const b of confirmedLive) {
      const guest = app.users.find(
        (u) => u.id === b.travelerId || (b.travelerUid && u.uid === b.travelerUid),
      );
      const nights = Math.max(1, Math.round((Date.parse(b.to) - Date.parse(b.from)) / 86_400_000));
      for (let i = 0; i < nights; i += 1) {
        const iso = addDays(b.from, i);
        occ.add(iso);
        info[iso] = {
          bookingId: b.id,
          ...(guest?.name ? { guestName: guest.name } : {}),
          from: b.from,
          to: b.to,
        };
      }
    }

    // Also include any external availability locks from other travelers' confirmed bookings
    for (const lk of getLockedBookingsForAvailability(id, app.bookings)) {
      if (lk.listingId !== id || (lk.status !== "confirmed" && lk.status !== "checked_in")) continue;
      const nights = Math.max(1, Math.round((Date.parse(lk.to) - Date.parse(lk.from)) / 86_400_000));
      for (let i = 0; i < nights; i += 1) {
        const iso = addDays(lk.from, i);
        occ.add(iso);
        if (!info[iso]) {
          info[iso] = {
            bookingId: "Підтверджене бронювання",
            from: lk.from,
            to: lk.to,
          };
        }
      }
    }

    return { occupied: Array.from(occ).sort(), bookedInfo: info };
  }, [app.bookings, app.users, id]);

  const monthPrices = useMemo(() => {
    const map: Record<string, number> = {};
    if (!l) return map;
    for (const iso of getMonthDates(viewYear, viewMonth)) {
      map[iso] = priceForDate(l, iso);
    }
    return map;
  }, [l, viewYear, viewMonth]);

  const blockedGroups = useMemo(
    () => (l ? groupBlockedPeriods(l.blockedDates, l.blockedReasons) : []),
    [l],
  );

  const runBatchAvailability = (dates: string[], action: "block" | "unblock", scopeLabel: string) => {
    if (!l || dates.length === 0) return;
    try {
      const res = setBlockedDatesBatch(
        l.id,
        dates,
        action,
        action === "block" ? effectiveReason : undefined,
      );
      if (res.skippedBooked.length > 0) {
        toast.warning(
          `Заброньовані дати (${res.skippedBooked.length} дн.) не змінено — підтверджені бронювання захищено від перезапису.`,
        );
      }
      if (res.changed.length > 0) {
        toast.success(
          action === "block"
            ? `${scopeLabel}: закрито ${res.changed.length} дн.`
            : `${scopeLabel}: відкрито ${res.changed.length} дн.`,
        );
      } else if (res.skippedBooked.length === 0) {
        toast.info("Обрані дати вже мають цей статус");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося оновити доступність");
    }
  };

  return (
    <>
      <PageHeader
        title="Календар доступності та цін"
        description="Закривайте й відкривайте окремі дні, періоди, цілі місяці та налаштовуйте ціни на дати."
        actions={
          mine.length > 0 ? (
            <select
              aria-label="Обрати об'єкт"
              className={selectClass}
              value={id}
              onChange={(e) => {
                setId(e.target.value);
                setInspectedDay(null);
              }}
            >
              {mine.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          ) : null
        }
      />
      {!l ? (
        <Empty
          title="Немає об'єктів"
          text="Додайте об'єкт, щоб керувати календарем і сезонними цінами."
          action={
            <Button asChild>
              <Link to="/host/add">Додати об'єкт</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <div className="space-y-5">
            <Panel
              title={l.title}
              action={
                <span className="text-xs text-muted-foreground">
                  Клікніть по даті, щоб закрити/відкрити
                </span>
              }
            >
              <DateGrid
                mode="owner"
                blocked={l.blockedDates}
                occupied={occupied}
                prices={monthPrices}
                currency={l.currency}
                blockedReasons={l.blockedReasons ?? {}}
                bookedInfo={bookedInfo}
                initialYear={viewYear}
                initialMonth={viewMonth}
                focusedDate={inspectedDay?.date ?? ""}
                onMonthChange={(y, m) => {
                  setViewYear(y);
                  setViewMonth(m);
                }}
                onToggle={(d) => {
                  const wasBlocked = l.blockedDates.includes(d);
                  try {
                    toggleBlockedDate(id, d, wasBlocked ? undefined : effectiveReason);
                    setInspectedDay(
                      wasBlocked
                        ? null
                        : {
                            date: d,
                            type: "blocked",
                            detail: effectiveReason || "Закрито власником",
                          },
                    );
                    toast.success(
                      wasBlocked
                        ? `Дату ${fmtDate(d, false)} відкрито для бронювання`
                        : `Дату ${fmtDate(d, false)} закрито${effectiveReason ? ` (${effectiveReason})` : ""}`,
                    );
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Не вдалося змінити дату");
                  }
                }}
                onSelectBooked={(d, meta) => {
                  const detail = meta
                    ? `Бронювання ${meta.bookingId} (${fmtDate(meta.from, false)} – ${fmtDate(meta.to, false)}${meta.guestName ? `, гість: ${meta.guestName}` : ""})`
                    : "Підтверджене бронювання";
                  setInspectedDay({ date: d, type: "booked", detail });
                  toast.warning(
                    "Ця дата зайнята підтвердженим бронюванням — її не можна відкрити вручну.",
                  );
                }}
              />
              {inspectedDay && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border bg-secondary/40 px-3 py-2.5 text-xs">
                  <Info className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="font-medium">
                      {fmtDate(inspectedDay.date)} —{" "}
                      {inspectedDay.type === "booked" ? "Заброньовано" : "Закрито власником"}
                    </p>
                    <p className="text-muted-foreground">{inspectedDay.detail}</p>
                  </div>
                </div>
              )}
            </Panel>

            <Panel
              title={
                <span className="inline-flex items-center gap-1.5">
                  <CalendarOff className="size-4 text-primary" />
                  Керування доступністю (місяці та періоди)
                </span>
              }
            >
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Причина закриття дат">
                    <select
                      aria-label="Причина закриття"
                      className={selectClass}
                      value={reasonPreset}
                      onChange={(e) => setReasonPreset(e.target.value)}
                    >
                      {BLOCK_REASON_PRESETS.map((preset) => (
                        <option key={preset} value={preset}>
                          {preset}
                        </option>
                      ))}
                      <option value="">Без вказання причини</option>
                    </select>
                  </Field>
                  <Field label="Або власна примітка (необов'язково)">
                    <input
                      type="text"
                      placeholder="Напр.: Сімейний відпочинок"
                      value={customReason}
                      onChange={(e) => setCustomReason(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                </div>

                {/* Quick month actions */}
                <div className="rounded-lg border bg-secondary/30 p-3">
                  <p className="text-xs font-semibold">
                    Швидкі дії для місяця: {MONTHS_FULL[viewMonth]} {viewYear}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        runBatchAvailability(
                          getMonthDates(viewYear, viewMonth),
                          "block",
                          `${MONTHS_FULL[viewMonth]} ${viewYear}`,
                        )
                      }
                    >
                      Закрити весь місяць
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        runBatchAvailability(
                          getMonthDates(viewYear, viewMonth),
                          "unblock",
                          `${MONTHS_FULL[viewMonth]} ${viewYear}`,
                        )
                      }
                    >
                      Відкрити весь місяць
                    </Button>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
                    <label className="text-xs text-muted-foreground" htmlFor="multi-months-select">
                      Кілька місяців поспіль:
                    </label>
                    <select
                      id="multi-months-select"
                      className={`${selectClass} w-auto`}
                      value={multiMonths}
                      onChange={(e) => setMultiMonths(Number(e.target.value))}
                    >
                      <option value={2}>2 місяці</option>
                      <option value={3}>3 місяці</option>
                      <option value={6}>6 місяців</option>
                    </select>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        runBatchAvailability(
                          getMultiMonthDates(viewYear, viewMonth, multiMonths),
                          "block",
                          `${multiMonths} міс. від ${MONTHS_FULL[viewMonth]} ${viewYear}`,
                        )
                      }
                    >
                      Закрити обрані місяці
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        runBatchAvailability(
                          getMultiMonthDates(viewYear, viewMonth, multiMonths),
                          "unblock",
                          `${multiMonths} міс. від ${MONTHS_FULL[viewMonth]} ${viewYear}`,
                        )
                      }
                    >
                      Відкрити обрані місяці
                    </Button>
                  </div>
                </div>

                {/* Custom date range close / reopen */}
                <div className="rounded-lg border p-3">
                  <p className="text-xs font-semibold">
                    Закрити або відкрити довільний період (включно з частковим відкриттям місяця)
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Field label="Від">
                      <input
                        type="date"
                        aria-label="Початок періоду блокування"
                        value={blockFrom}
                        onChange={(e) => {
                          setBlockFrom(e.target.value);
                          if (blockTo && e.target.value > blockTo) setBlockTo(e.target.value);
                        }}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="До">
                      <input
                        type="date"
                        aria-label="Кінець періоду блокування"
                        min={blockFrom}
                        value={blockTo}
                        onChange={(e) => setBlockTo(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={!blockFrom || !blockTo || blockTo < blockFrom}
                      onClick={() =>
                        runBatchAvailability(
                          expandInclusiveDates(blockFrom, blockTo),
                          "block",
                          `Період ${fmtDate(blockFrom, false)} – ${fmtDate(blockTo, false)}`,
                        )
                      }
                    >
                      Закрити період
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!blockFrom || !blockTo || blockTo < blockFrom}
                      onClick={() =>
                        runBatchAvailability(
                          expandInclusiveDates(blockFrom, blockTo),
                          "unblock",
                          `Період ${fmtDate(blockFrom, false)} – ${fmtDate(blockTo, false)}`,
                        )
                      }
                    >
                      Відкрити період
                    </Button>
                  </div>
                </div>

                {/* Active closed ranges summary */}
                {blockedGroups.length > 0 && (
                  <div className="border-t pt-3">
                    <p className="mb-2 text-xs font-semibold text-muted-foreground">
                      Закриті періоди ({l.blockedDates.length} дн.)
                    </p>
                    <ul className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                      {blockedGroups.map((g) => (
                        <li
                          key={`${g.from}-${g.to}`}
                          className="flex items-center justify-between gap-2 rounded-md border bg-card px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-medium">
                              {g.from === g.to
                                ? fmtDate(g.from)
                                : `${fmtDate(g.from, false)} – ${fmtDate(g.to)}`}
                            </span>
                            <span className="ml-1.5 text-muted-foreground">
                              ({g.dates.length} дн.{g.reason ? ` · ${g.reason}` : ""})
                            </span>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 shrink-0 px-2 text-xs"
                            onClick={() =>
                              runBatchAvailability(
                                g.dates,
                                "unblock",
                                g.from === g.to
                                  ? fmtDate(g.from, false)
                                  : `${fmtDate(g.from, false)} – ${fmtDate(g.to, false)}`,
                              )
                            }
                          >
                            Відкрити
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </Panel>
          </div>

          <Panel title="Ціни та обмеження">
            <div className="space-y-4">
              {/* Standard base price */}
              <div className="rounded-lg border bg-secondary/20 p-3">
                <Field label={`Стандартна ціна за ніч (${l.currency})`}>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={1}
                      aria-label="Стандартна ціна за ніч"
                      value={basePriceInput || ""}
                      onChange={(e) => setBasePriceInput(Number(e.target.value))}
                      className={inputClass}
                    />
                    <Button
                      type="button"
                      disabled={basePriceInput <= 0 || basePriceInput === l.price}
                      onClick={() => {
                        try {
                          setBasePrice(id, basePriceInput);
                          toast.success(
                            `Стандартну ціну оновлено: ${money(basePriceInput, l.currency)}/ніч`,
                          );
                        } catch (err) {
                          toast.error(
                            err instanceof Error ? err.message : "Не вдалося оновити ціну",
                          );
                        }
                      }}
                    >
                      Зберегти
                    </Button>
                  </div>
                </Field>
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  Зміна ціни застосовується лише до нових бронювань і не змінює вже підтверджені.
                </p>
              </div>

              <Field label="Мінімальна кількість ночей">
                <input
                  type="number"
                  min={1}
                  value={l.minNights}
                  onChange={(e) => setMinNights(id, Math.max(1, Number(e.target.value)))}
                  className={inputClass}
                />
              </Field>

              {/* Single-date or period price overrides */}
              <div className="border-t pt-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Ціна на окрему дату або період</h3>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={singlePriceDay}
                      onChange={(e) => {
                        setSinglePriceDay(e.target.checked);
                        if (e.target.checked) setPriceTo(priceFrom);
                      }}
                      className="accent-primary"
                    />
                    Лише 1 дата
                  </label>
                </div>

                {l.seasonal.length > 0 ? (
                  <ul className="mb-3 space-y-1.5">
                    {l.seasonal.map((s) => (
                      <li
                        key={s.id}
                        className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-medium">
                            {s.from === s.to
                              ? fmtDate(s.from)
                              : `${fmtDate(s.from, false)} – ${fmtDate(s.to)}`}
                          </span>{" "}
                          · <span className="tabular font-semibold">{money(s.price, l.currency)}</span>
                          {s.label && (
                            <span className="ml-1.5 text-muted-foreground">({s.label})</span>
                          )}
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 shrink-0 px-2 text-xs text-destructive hover:text-destructive"
                          onClick={() => {
                            setSeasonal(
                              id,
                              l.seasonal.filter((x) => x.id !== s.id),
                            );
                            toast.success("Цінове правило видалено");
                          }}
                        >
                          Видалити
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mb-3 text-xs text-muted-foreground">
                    Спеціальних цін на дати поки немає — діє стандартна ціна{" "}
                    {money(l.price, l.currency)}/ніч.
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <Field label={singlePriceDay ? "Дата" : "Початок періоду"}>
                    <input
                      type="date"
                      aria-label="Початок сезону"
                      value={priceFrom}
                      onChange={(e) => {
                        setPriceFrom(e.target.value);
                        if (singlePriceDay || (priceTo && e.target.value > priceTo)) {
                          setPriceTo(e.target.value);
                        }
                      }}
                      className={inputClass}
                    />
                  </Field>
                  {!singlePriceDay && (
                    <Field label="Кінець періоду">
                      <input
                        type="date"
                        aria-label="Кінець сезону"
                        min={priceFrom}
                        value={priceTo}
                        onChange={(e) => setPriceTo(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                  )}
                  <Field label={`Ціна за ніч (${l.currency})`}>
                    <input
                      type="number"
                      min={1}
                      aria-label="Сезонна ціна"
                      placeholder={String(l.price)}
                      value={customPrice || ""}
                      onChange={(e) => setCustomPrice(Number(e.target.value))}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Назва (необов'язково)">
                    <input
                      type="text"
                      placeholder="Напр.: Вихідні / Свята"
                      value={priceLabel}
                      onChange={(e) => setPriceLabel(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                </div>
                <Button
                  type="button"
                  className="mt-3 w-full"
                  disabled={!priceFrom || (!singlePriceDay && priceTo < priceFrom) || customPrice <= 0}
                  onClick={() => {
                    try {
                      upsertSeasonalPrice(id, {
                        from: priceFrom,
                        to: singlePriceDay ? priceFrom : priceTo,
                        price: customPrice,
                        ...(priceLabel.trim() ? { label: priceLabel.trim() } : {}),
                      });
                      setPriceLabel("");
                      toast.success(
                        singlePriceDay
                          ? `Ціну на ${fmtDate(priceFrom, false)} оновлено`
                          : "Ціну на обраний період збережено",
                      );
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : "Не вдалося зберегти ціну");
                    }
                  }}
                >
                  {singlePriceDay ? "Встановити ціну на дату" : "Зберегти ціну на період"}
                </Button>
              </div>
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}

export function HostIncome() {
  const app = useApp();
  const host = currentUser(app);
  const allHostBookings = app.bookings.filter((b) => isHostOfRecord(b, host));
  const myCommEntries = (app.commissionEntries ?? []).filter((c) => isHostOfRecord(c, host));
  const myCommPayments = (app.commissionPayments ?? []).filter((p) => isHostOfRecord(p, host));
  const myPayoutRequests = (app.payoutRequests ?? []).filter((r) => isHostOfRecord(r, host));
  const summary = calcHostCommissionSummary(allHostBookings, myCommEntries);
  const hostRate = host?.commissionOverridePct ?? app.settings.commissionPct;

  const byMonth = new Map<string, { gross: number; commission: number }>();
  for (const b of allHostBookings) {
    if (b.status === "cancelled" || b.status === "rejected" || b.status === "no_show") continue;
    const key = b.from.slice(0, 7);
    const cur = byMonth.get(key) ?? { gross: 0, commission: 0 };
    cur.gross += b.total;
    if (b.status === "completed") cur.commission += b.commission;
    byMonth.set(key, cur);
  }
  const monthKeys = Array.from(byMonth.keys()).sort();
  const chartData =
    monthKeys.length > 0
      ? monthKeys.map((ym) => {
          const [y, m] = ym.split("-");
          const label = `${(MONTHS_FULL[Number(m) - 1] ?? ym).slice(0, 3)} ${(y ?? "").slice(2)}`;
          const item = byMonth.get(ym)!;
          return { name: label, value: item.gross, second: item.commission };
        })
      : [{ name: "Немає даних", value: 0, second: 0 }];

  const counts = {
    confirmed: allHostBookings.filter((b) => b.status === "confirmed").length,
    checkedIn: allHostBookings.filter((b) => b.status === "checked_in").length,
    awaiting: allHostBookings.filter((b) => b.status === "awaiting_stay_confirmation").length,
    completed: summary.completedCount,
    disputed: summary.disputedCount,
    cancelledOrNoShow: allHostBookings.filter(
      (b) => b.status === "cancelled" || b.status === "no_show" || b.status === "rejected",
    ).length,
  };

  return (
    <>
      <PageHeader
        title="Фінанси та комісія"
        description={`Ставка комісії для вас: ${hostRate}% (строк сплати — ${app.settings.commissionDueDays ?? 14} дн. після завершення проживання). Проживання оплачується гостем безпосередньо вам при заселенні.`}
      />

      {host?.newBookingsRestricted && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm"
        >
          <p className="font-semibold text-destructive">
            Обмеження нових бронювань через прострочену комісію
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {host.restrictionReason ||
              "Наявна прострочена заборгованість по комісії ROVVELA."}{" "}
            Вже підтверджені бронювання залишаються активними та не скасовуються. Після фактичної
            сплати боргу та підтвердження надходження адміністратором ROVVELA прийом нових
            бронювань буде відновлено.
          </p>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Поточний борг по комісії"
          value={shortMoney(summary.currentDebt)}
          tone="dark"
          hint={`Прострочено: ${shortMoney(summary.overdueDebt)}`}
        />
        <StatCard
          label="Нарахована комісія"
          value={shortMoney(summary.totalAccrued)}
          hint="Лише за фактично завершені проживання"
        />
        <StatCard
          label="Сплачена комісія"
          value={shortMoney(summary.totalPaid)}
          hint={`Підтверджених переказів: ${myCommPayments.length}`}
        />
        <StatCard
          label="Найближчий строк сплати"
          value={summary.nextDueAt ? fmtDate(summary.nextDueAt) : "Немає"}
          hint={`Завершено: ${counts.completed} · Потребують перевірки: ${counts.disputed}`}
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Panel title="Порядок розрахунків комісії ROVVELA">
          <div className="space-y-2.5 text-sm text-muted-foreground">
            <p>
              <strong className="text-foreground">Пряма оплата проживання:</strong> мандрівники
              оплачують проживання безпосередньо вам при заселенні (готівка, картка власника або
              інший погоджений спосіб). ROVVELA не приймає оплату за проживання.
            </p>
            <p>
              <strong className="text-foreground">Коли нараховується комісія:</strong> лише один раз
              після фактично завершеного та підтвердженого проживання. За скасовані бронювання або
              незаїзд звичайна комісія не нараховується.
            </p>
            <p>
              <strong className="text-foreground">Оплата комісії:</strong> здійснюється за
              реквізитами ROVVELA протягом {app.settings.commissionDueDays ?? 14} днів після
              нарахування. Статус «Сплачено» встановлюється лише після фактичного підтвердження
              отримання коштів адміністратором ROVVELA.
            </p>
            <p className="rounded-lg border bg-muted/40 p-3 text-xs">
              Онлайн-оплата комісії власника наразі не активована (канал готується до окремого
              запуску). Деталі — у{" "}
              <Link
                to="/legal/$slug"
                params={{ slug: "host-terms" }}
                className="font-medium text-foreground underline"
              >
                Умовах співпраці власника з ROVVELA
              </Link>
              .
            </p>
          </div>
        </Panel>

        <Panel title="Зведення за статусами бронювань">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Підтверджені (очікують заїзду)</dt>
              <dd className="mt-1 font-display text-lg font-semibold tabular">{counts.confirmed}</dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Заселилися</dt>
              <dd className="mt-1 font-display text-lg font-semibold tabular">{counts.checkedIn}</dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Очікують підтвердження проживання</dt>
              <dd className="mt-1 font-display text-lg font-semibold tabular">{counts.awaiting}</dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Завершені проживання</dt>
              <dd className="mt-1 font-display text-lg font-semibold tabular">{counts.completed}</dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Потребують перевірки / спори</dt>
              <dd className="mt-1 font-display text-lg font-semibold tabular">{counts.disputed}</dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Скасовані / Незаїзд (0% комісії)</dt>
              <dd className="mt-1 font-display text-lg font-semibold tabular">
                {counts.cancelledOrNoShow}
              </dd>
            </div>
          </dl>
        </Panel>
      </div>

      <div className="mt-5">
        <Panel title={`Нарахування комісії ROVVELA (${myCommEntries.length})`}>
          {myCommEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Нарахувань комісії ще немає. Комісія з&apos;являється автоматично після взаємного
              підтвердження фактично завершеного проживання.
            </p>
          ) : (
            <div className="divide-y">
              {myCommEntries.map((c) => {
                const listing = app.listings.find((l) => l.id === c.listingId);
                const balanceDue = Math.max(0, c.commissionAmount - c.paidAmount);
                return (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium">
                        <span className="font-mono text-xs">{c.bookingId}</span> ·{" "}
                        {listing?.title ?? c.listingId}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Проживання: {money(c.bookingTotal, c.currency)} · Ставка:{" "}
                        {c.commissionPct}% · Нараховано: {money(c.commissionAmount, c.currency)} ·
                        Сплачено: {money(c.paidAmount, c.currency)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Строк сплати: {fmtDate(c.dueAt)}
                        {c.adjustmentReason ? ` · Коригування: ${c.adjustmentReason}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <CommissionStatusPill status={c.status} />
                      <span className="text-xs font-semibold tabular">
                        Залишок: {money(balanceDue, c.currency)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Panel title={`Історія розрахунків по комісії (${myCommPayments.length})`}>
          {myCommPayments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Підтверджених оплат комісії ще немає. Після надходження переказу адміністратор
              ROVVELA зафіксує дату, суму та номер квитанції.
            </p>
          ) : (
            <div className="divide-y">
              {myCommPayments.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium">
                      {money(p.amount, p.currency)}{" "}
                      <span className="font-mono text-xs text-muted-foreground">
                        ({p.bookingId})
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Отримано: {fmtDate(p.paymentDate)} · Підтвердив: {p.confirmedBy}
                    </p>
                    {p.reference && (
                      <p className="font-mono text-xs text-emerald-700 dark:text-emerald-300">
                        Референс: {p.reference}
                      </p>
                    )}
                    {p.note && <p className="text-xs text-muted-foreground">{p.note}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Динаміка обороту та нарахованої комісії">
          <TrendChart data={chartData} bars={chartData.length <= 4} />
        </Panel>
      </div>

      {myPayoutRequests.length > 0 && (
        <div className="mt-5">
          <Panel title="Архів попередніх запитів на виплату (історичні записи)">
            <div className="divide-y">
              {myPayoutRequests.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium">
                      <span className="font-mono text-xs">{r.id}</span> ·{" "}
                      {money(r.amount, r.currency)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {r.method.toUpperCase()}: {r.destination} ({r.recipientName}) ·{" "}
                      {fmtDateTime(r.requestedAt)}
                    </p>
                    {r.transferRef && (
                      <p className="font-mono text-xs text-muted-foreground">
                        № переказу: {r.transferRef}
                      </p>
                    )}
                  </div>
                  <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium">
                    {PAYOUT_STATUS_LABELS[r.status]}
                  </span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}

      <div className="mt-5">
        <PageHeader title="Усі бронювання та статуси підтвердження" />
        <BookingsTable rows={allHostBookings} />
      </div>
    </>
  );
}

export function HostMessages() {
  const app = useApp();
  const host = currentUser(app);
  const threads = app.threads.filter((t) => isHostOfRecord(t, host));
  const threadIdsKey = threads.map((x) => x.id).join(",");
  const firstThreadId = threads[0]?.id ?? "";
  const [id, setId] = useState(firstThreadId);
  useEffect(() => {
    const ids = threadIdsKey ? threadIdsKey.split(",") : [];
    if ((!id || !ids.includes(id)) && firstThreadId) {
      setId(firstThreadId);
    } else if (ids.length === 0 && id) {
      setId("");
    }
  }, [id, threadIdsKey, firstThreadId]);
  const [text, setText] = useState("");
  const t = threads.find((x) => x.id === id);

  return (
    <>
      <PageHeader title="Повідомлення" description="Розмови з гостями." />
      {threads.length === 0 ? (
        <Empty
          title="Повідомлень ще немає"
          text="Коли гості напишуть щодо ваших об'єктів, діалоги з'являться тут."
        />
      ) : (
        <div className="grid overflow-hidden rounded-xl border bg-card md:grid-cols-[16rem_minmax(0,1fr)]">
          <div className="border-r">
            {threads.map((item) => (
              <button
                key={item.id}
                className={`w-full border-b p-4 text-left ${id === item.id ? "bg-accent" : "hover:bg-muted"}`}
                onClick={() => {
                  setId(item.id);
                  markThreadRead(item.id);
                }}
              >
                <p className="text-sm font-medium">
                  {app.users.find(
                    (u) =>
                      u.id === item.travelerId || (item.travelerUid && u.uid === item.travelerUid),
                  )?.name ?? "Гість"}
                  {item.unread && (
                    <span className="ml-2 inline-block size-1.5 rounded-full bg-ember" />
                  )}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {app.listings.find((l) => l.id === item.listingId)?.title}
                </p>
              </button>
            ))}
          </div>
          <div className="p-4">
            {t && (
              <>
                <h2 className="border-b pb-3 text-sm font-semibold">
                  {app.users.find(
                    (u) => u.id === t.travelerId || (t.travelerUid && u.uid === t.travelerUid),
                  )?.name ?? "Гість"}
                </h2>
                <div className="min-h-64 space-y-3 py-4">
                  {t.messages.map((m, i) => (
                    <div
                      key={i}
                      className={`max-w-[85%] rounded-lg p-3 text-sm ${m.from === "host" ? "ml-auto bg-primary text-primary-foreground" : "bg-muted"}`}
                    >
                      <p>{m.text}</p>
                      <p className="mt-1 text-[10px] opacity-60">
                        {fmtDate(m.at)} · {m.at.slice(11, 16)}
                      </p>
                    </div>
                  ))}
                </div>
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (text.trim()) {
                      sendThreadMessage(id, text.trim());
                      setText("");
                    }
                  }}
                >
                  <input
                    aria-label="Повідомлення гостю"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    className={inputClass}
                    placeholder="Напишіть відповідь…"
                  />
                  <Button type="submit" disabled={!text.trim()}>
                    Надіслати
                  </Button>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export function HostReviews() {
  const app = useApp();
  const host = currentUser(app);
  const mineIds = app.listings.filter((l) => isOwnerOfListing(l, host)).map((l) => l.id);
  const reviews = app.reviews.filter((r) => mineIds.includes(r.listingId));
  const [action, setAction] = useState<PendingAction | null>(null);

  return (
    <>
      <PageHeader title="Відгуки гостей" />
      {reviews.length === 0 ? (
        <Empty title="Відгуків ще немає" />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {reviews.map((r) => (
            <Panel
              key={r.id}
              title={
                <span className="flex items-center gap-2">
                  <Star className="size-4 fill-ember text-ember" />
                  {r.rating} ·{" "}
                  {app.users.find(
                    (u) => u.id === r.authorId || (r.authorUid && u.uid === r.authorUid),
                  )?.name ?? "Гість"}
                </span>
              }
              action={<span className="text-xs text-muted-foreground">{fmtDate(r.at)}</span>}
            >
              <p className="mb-2 text-xs text-muted-foreground">
                {app.listings.find((l) => l.id === r.listingId)?.title}
              </p>
              <p className="text-sm">{r.text}</p>
              {r.reply && (
                <p className="mt-3 rounded-md bg-muted p-3 text-sm">Ваша відповідь: {r.reply}</p>
              )}
              <div className="mt-3 flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setAction({
                      title: "Відповісти на відгук",
                      description: r.text,
                      confirmLabel: "Надіслати",
                      reasonLabel: "Ваша відповідь",
                      onConfirm: (reason) => replyReview(r.id, reason),
                    })
                  }
                >
                  Відповісти
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setAction({
                      title: "Поскаржитися на відгук",
                      description: "Скарга потрапить у ROVVELA CONTROL на перевірку.",
                      confirmLabel: "Надіслати скаргу",
                      reasonLabel: "Причина скарги",
                      onConfirm: (reason) => flagReview(r.id, reason),
                    })
                  }
                >
                  Поскаржитися
                </Button>
              </div>
            </Panel>
          ))}
        </div>
      )}
      <ConfirmDialog action={action} onClose={() => setAction(null)} />
    </>
  );
}

export function HostSettings() {
  const app = useApp();
  const session = useAuthSession();
  const u = currentUser(app);
  const [name, setName] = useState(u?.name ?? "");
  const [email, setEmail] = useState(u?.email ?? "");
  const [phone, setPhone] = useState(u?.phone ?? "");
  const [city, setCity] = useState(u?.city ?? "");
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketMessage, setTicketMessage] = useState("");
  const [ticketReply, setTicketReply] = useState<Record<string, string>>({});

  useEffect(() => {
    if (u) {
      setName(u.name);
      setEmail(u.email);
      setPhone(u.phone);
      setCity(u.city);
    }
  }, [u]);

  const myTickets = app.tickets.filter(
    (t) => u && (t.userId === u.id || (u.uid && t.userUid === u.uid)),
  );

  return (
    <>
      <PageHeader title="Налаштування профілю" />
      <div className="grid max-w-4xl gap-5">
        <Panel title="Дані власника">
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!u) return;
              updateProfile(u.id, { name, email, phone, city });
              toast.success("Профіль збережено");
            }}
          >
            <Field label="Ім'я та прізвище">
              <input
                required
                className={inputClass}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label="Ел. пошта">
              <input
                required
                type="email"
                disabled={Boolean(session.uid)}
                className={inputClass}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field label="Телефон">
              <input
                className={inputClass}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </Field>
            <Field label="Місто">
              <input
                className={inputClass}
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </Field>
            <div>
              <Button type="submit">Зберегти</Button>
            </div>
          </form>
        </Panel>

        <Panel title="Звернення в підтримку" action={<LifeBuoy className="size-4 text-primary" />}>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              try {
                const id = createTicket("host", ticketSubject, ticketMessage);
                setTicketSubject("");
                setTicketMessage("");
                toast.success(`Звернення ${id} створено`);
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Не вдалося створити звернення");
              }
            }}
          >
            <Field label="Тема звернення">
              <input
                required
                minLength={3}
                className={inputClass}
                value={ticketSubject}
                onChange={(e) => setTicketSubject(e.target.value)}
                placeholder="Наприклад, питання щодо модерації або календаря"
              />
            </Field>
            <Field label="Повідомлення">
              <textarea
                required
                minLength={5}
                rows={2}
                className={`${inputClass} h-auto py-2`}
                value={ticketMessage}
                onChange={(e) => setTicketMessage(e.target.value)}
                placeholder="Опишіть питання для служби підтримки…"
              />
            </Field>
            <div>
              <Button type="submit" size="sm">
                Надіслати звернення
              </Button>
            </div>
          </form>

          {myTickets.length > 0 && (
            <div className="mt-5 space-y-3 border-t pt-4">
              {myTickets.map((t) => (
                <div key={t.id} className="rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">{t.subject}</p>
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">
                      {
                        { open: "Відкрито", in_progress: "В роботі", resolved: "Вирішено" }[
                          t.status
                        ]
                      }
                    </span>
                  </div>
                  <div className="mt-2 space-y-2">
                    {t.messages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`rounded-md px-3 py-2 text-xs ${m.from === "support" ? "bg-accent" : "bg-muted"}`}
                      >
                        <p className="font-semibold">
                          {m.from === "support" ? "Підтримка" : "Ви"} · {fmtDateTime(m.at)}
                        </p>
                        <p className="mt-0.5 whitespace-pre-wrap">{m.text}</p>
                      </div>
                    ))}
                  </div>
                  {t.status !== "resolved" && (
                    <form
                      className="mt-2 flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const reply = (ticketReply[t.id] ?? "").trim();
                        if (!reply) return;
                        replyUserTicket(t.id, reply);
                        setTicketReply((prev) => ({ ...prev, [t.id]: "" }));
                        toast.success("Повідомлення додано");
                      }}
                    >
                      <input
                        aria-label={`Відповідь у тікет ${t.id}`}
                        className={inputClass}
                        value={ticketReply[t.id] ?? ""}
                        onChange={(e) =>
                          setTicketReply((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
                        placeholder="Додати уточнення…"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        variant="outline"
                        disabled={!(ticketReply[t.id] ?? "").trim()}
                      >
                        Відповісти
                      </Button>
                    </form>
                  )}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
