import { Link, useNavigate } from "@tanstack/react-router";
import { CalendarCheck, Eye, Home, LifeBuoy, Plus, Star, Trash2, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { STATUS_LABELS } from "../shared/catalog";
import { addDays, fmtDate, fmtDateTime, MONTHS_FULL, money, shortMoney } from "../shared/format";
import { calcHostBalances } from "../shared/pricing";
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
  markThreadRead,
  replyReview,
  replyUserTicket,
  requestHostPayout,
  saveHostPayoutSettings,
  sendThreadMessage,
  setBookingStatus,
  setMinNights,
  setSeasonal,
  toggleBlockedDate,
  updateProfile,
  useApp,
  useAuthSession,
  useBookingLocks,
} from "../shared/store";
import type {
  Booking,
  HostPayoutSettings,
  Listing,
  PayoutRequestStatus,
} from "../shared/types";
import { TrendChart } from "../shared/ui/charts";
import { ConfirmDialog, type PendingAction } from "../shared/ui/confirm";
import { DataTable, selectClass } from "../shared/ui/data-table";
import { DateGrid } from "../shared/ui/date-grid";
import {
  BookingStatusPill,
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

export function HostOverview() {
  const app = useApp();
  const host = currentUser(app);
  const mine = app.listings.filter((l) => isOwnerOfListing(l, host));
  const bookings = app.bookings.filter((b) => isHostOfRecord(b, host));
  const myBookingIds = new Set(bookings.map((b) => b.id));
  const myPayments = app.payments.filter((p) => myBookingIds.has(p.bookingId));
  const myPayoutRequests = (app.payoutRequests ?? []).filter((r) => isHostOfRecord(r, host));
  const balances = calcHostBalances(bookings, myPayments, myPayoutRequests);
  const notices = app.notices.filter((n) => isHostOfRecord(n, host));

  const byMonth = new Map<string, { bookings: number; net: number }>();
  for (const b of bookings) {
    if (b.status === "cancelled") continue;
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
        description="Ваші об'єкти, гості, оплати та виплати — в одному місці."
        actions={
          <Button asChild>
            <Link to="/host/add">
              <Plus />
              Додати об'єкт
            </Link>
          </Button>
        }
      />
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
          hint={`${bookings.filter((b) => b.status === "pending").length} очікують підтвердження`}
        />
        <StatCard
          label="Доступно до виплати"
          value={shortMoney(balances.availableBalance)}
          tone="dark"
          icon={<Wallet />}
          hint={`В очікуванні: ${shortMoney(balances.pendingBalance)}`}
        />
        <StatCard
          label="Перегляди об'єктів"
          value={mine.reduce((s, l) => s + l.views, 0).toLocaleString("uk")}
          icon={<Eye />}
          hint={`Конверсія: ${mine.reduce((s, l) => s + l.views, 0) > 0 ? ((bookings.length / mine.reduce((s, l) => s + l.views, 0)) * 100).toFixed(1) : "0.0"}%`}
        />
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Динаміка чистого доходу за бронюваннями">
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
        <PageHeader title="Найближчі заїзди" />
        <BookingsTable
          rows={bookings
            .filter((b) => b.status === "confirmed")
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
                        (b.status === "pending" || b.status === "confirmed"),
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
                        deleteListing(l.id);
                        toast.success("Об'єкт видалено");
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
            options: [
              { value: "pending", label: "Очікує" },
              { value: "confirmed", label: "Підтверджено" },
              { value: "completed", label: "Завершено" },
              { value: "cancelled", label: "Скасовано" },
            ],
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
              </div>
            ),
          },
          {
            key: "guest",
            header: "Гість",
            cell: (b) => (
              <span>
                {app.users.find(
                  (u) => u.id === b.travelerId || (b.travelerUid && u.uid === b.travelerUid),
                )?.name ?? "Гість"}
              </span>
            ),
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
            header: "Сума / Оплата",
            sort: (b) => b.total,
            cell: (b) => (
              <div>
                <p className="font-medium tabular">{money(b.total, b.currency)}</p>
                {b.paymentStatus && (
                  <p className="text-[11px] text-muted-foreground">
                    {b.paymentStatus === "paid"
                      ? b.paymentMode === "test"
                        ? "Оплачено (Тест)"
                        : "Оплачено"
                      : b.paymentStatus === "refunded"
                        ? "Повернено"
                        : b.paymentStatus === "failed"
                          ? "Помилка оплати"
                          : "Очікує оплату"}
                  </p>
                )}
              </div>
            ),
          },
          { key: "status", header: "Статус", cell: (b) => <BookingStatusPill status={b.status} /> },
          {
            key: "actions",
            header: "",
            cell: (b) =>
              b.status === "pending" ? (
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    onClick={() =>
                      setAction({
                        title: "Підтвердити бронювання?",
                        description: `${b.id} — дати буде заблоковано від подвійного бронювання`,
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
                    Прийняти
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setAction({
                        title: "Відхилити бронювання?",
                        description: `${b.id} — при оплаченому бронюванні гостю повертається 100% суми.`,
                        confirmLabel: "Відхилити",
                        destructive: true,
                        onConfirm: () => {
                          void cancelBookingWithPolicyRefund(b.id, "host", "Відхилено власником")
                            .then(() => toast.success("Бронювання відхилено"))
                            .catch((err) =>
                              toast.error(err instanceof Error ? err.message : "Помилка відхилення"),
                            );
                        },
                      })
                    }
                  >
                    Відхилити
                  </Button>
                </div>
              ) : b.status === "confirmed" ? (
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setAction({
                        title: "Завершити проживання?",
                        description: `${b.id} — статус зміниться на «Завершено», чиста сума перейде у доступний баланс до виплати.`,
                        confirmLabel: "Завершити",
                        onConfirm: () => {
                          setBookingStatus(b.id, "completed");
                          toast.success("Бронювання завершено");
                        },
                      })
                    }
                  >
                    Завершити
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    onClick={() =>
                      setAction({
                        title: "Скасувати підтверджене бронювання?",
                        description: `${b.id} — дати буде звільнено, а гостю оформлено 100% повернення згідно з правилами платформи.`,
                        confirmLabel: "Скасувати",
                        destructive: true,
                        onConfirm: () => {
                          void cancelBookingWithPolicyRefund(b.id, "host", "Скасовано власником")
                            .then(() => toast.success("Бронювання скасовано"))
                            .catch((err) =>
                              toast.error(err instanceof Error ? err.message : "Помилка скасування"),
                            );
                        },
                      })
                    }
                  >
                    Скасувати
                  </Button>
                </div>
              ) : null,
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
      <PageHeader title="Бронювання" description="Запити гостей і підтверджені заїзди." />
      <BookingsTable rows={app.bookings.filter((b) => isHostOfRecord(b, host))} />
    </>
  );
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
  const [from, setFrom] = useState("2026-12-28");
  const [to, setTo] = useState("2027-01-08");
  const [price, setPrice] = useState(0);

  const occupied = getLockedBookingsForAvailability(id, app.bookings)
    .filter((b) => b.listingId === id && b.status === "confirmed")
    .flatMap((b) => {
      const nights = Math.max(1, Math.round((Date.parse(b.to) - Date.parse(b.from)) / 86_400_000));
      return Array.from({ length: nights }, (_, i) => addDays(b.from, i));
    });

  return (
    <>
      <PageHeader
        title="Календар доступності"
        description="Натисніть на день, щоб закрити або відкрити його для гостей."
        actions={
          mine.length > 0 ? (
            <select className={selectClass} value={id} onChange={(e) => setId(e.target.value)}>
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
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel title={l.title}>
            <DateGrid
              blocked={l.blockedDates}
              occupied={occupied}
              onToggle={(d) => toggleBlockedDate(id, d)}
            />
          </Panel>
          <Panel title="Ціни та обмеження">
            <Field label="Мінімальна кількість ночей">
              <input
                type="number"
                min={1}
                value={l.minNights}
                onChange={(e) => setMinNights(id, Math.max(1, Number(e.target.value)))}
                className={inputClass}
              />
            </Field>
            <h3 className="mb-3 mt-5 text-sm font-semibold">Сезонні ціни</h3>
            {l.seasonal.map((s) => (
              <div key={s.id} className="mb-2 flex items-center justify-between gap-2 text-sm">
                <span>
                  {fmtDate(s.from, false)}–{fmtDate(s.to, false)} · {money(s.price)}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setSeasonal(
                      id,
                      l.seasonal.filter((x) => x.id !== s.id),
                    )
                  }
                >
                  Видалити
                </Button>
              </div>
            ))}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <input
                type="date"
                aria-label="Початок сезону"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className={inputClass}
              />
              <input
                type="date"
                aria-label="Кінець сезону"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className={inputClass}
              />
              <input
                type="number"
                aria-label="Сезонна ціна"
                placeholder="Ціна за ніч"
                value={price || ""}
                onChange={(e) => setPrice(Number(e.target.value))}
                className={inputClass}
              />
              <Button
                disabled={!from || to < from || price <= 0}
                onClick={() => {
                  setSeasonal(id, [...l.seasonal, { id: `s-${Date.now()}`, from, to, price }]);
                  toast.success("Сезонну ціну додано");
                }}
              >
                Додати
              </Button>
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
  const bs = allHostBookings.filter(
    (b) => b.status !== "cancelled" && b.status !== "pending" && b.status !== "awaiting_payment",
  );
  const cancelledOrRefunded = allHostBookings.filter(
    (b) =>
      b.status === "cancelled" ||
      b.paymentStatus === "refunded" ||
      b.paymentStatus === "partial_refund",
  );
  const myBookingIds = new Set(allHostBookings.map((b) => b.id));
  const myPayments = app.payments.filter((p) => myBookingIds.has(p.bookingId));
  const myPayoutRequests = (app.payoutRequests ?? []).filter((r) => isHostOfRecord(r, host));
  const balances = calcHostBalances(allHostBookings, myPayments, myPayoutRequests);

  const savedRequisites = host?.payoutSettings;

  const [payoutMethod, setPayoutMethod] = useState<"iban" | "card">(
    savedRequisites?.method ?? "iban",
  );
  const [destination, setDestination] = useState(savedRequisites?.destination ?? "");
  const [okpo, setOkpo] = useState(savedRequisites?.okpo ?? "");
  const [recipientName, setRecipientName] = useState(
    savedRequisites?.recipientName ?? host?.name ?? "",
  );
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  const [reqMethod, setReqMethod] = useState<"iban" | "card">(savedRequisites?.method ?? "iban");
  const [reqDestination, setReqDestination] = useState(savedRequisites?.destination ?? "");
  const [reqOkpo, setReqOkpo] = useState(savedRequisites?.okpo ?? "");
  const [reqRecipientName, setReqRecipientName] = useState(
    savedRequisites?.recipientName ?? host?.name ?? "",
  );
  const [reqSchedule, setReqSchedule] = useState<
    NonNullable<HostPayoutSettings["payoutSchedule"]>
  >(savedRequisites?.payoutSchedule ?? "manual");

  useEffect(() => {
    if (!savedRequisites) return;
    setPayoutMethod(savedRequisites.method);
    setDestination(savedRequisites.destination);
    setOkpo(savedRequisites.okpo ?? "");
    setRecipientName(savedRequisites.recipientName);
    setReqMethod(savedRequisites.method);
    setReqDestination(savedRequisites.destination);
    setReqOkpo(savedRequisites.okpo ?? "");
    setReqRecipientName(savedRequisites.recipientName);
    setReqSchedule(savedRequisites.payoutSchedule ?? "manual");
  }, [savedRequisites]);

  const byMonth = new Map<string, { net: number; gross: number }>();
  for (const b of bs) {
    const key = b.from.slice(0, 7);
    const cur = byMonth.get(key) ?? { net: 0, gross: 0 };
    cur.net += Math.max(0, b.total - b.commission);
    cur.gross += b.total;
    byMonth.set(key, cur);
  }
  const monthKeys = Array.from(byMonth.keys()).sort();
  const chartData =
    monthKeys.length > 0
      ? monthKeys.map((ym) => {
          const [y, m] = ym.split("-");
          const label = `${(MONTHS_FULL[Number(m) - 1] ?? ym).slice(0, 3)} ${(y ?? "").slice(2)}`;
          const item = byMonth.get(ym)!;
          return { name: label, value: item.net, second: item.gross };
        })
      : [{ name: "Немає даних", value: 0, second: 0 }];

  return (
    <>
      <PageHeader
        title="Мої фінанси"
        description={`Базова комісія ROVVELA: ${app.settings.commissionPct}%. Виплати підтверджуються в ROVVELA CONTROL із фіксацією номера переказу або через WayForPay P2P.`}
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Доступно до виплати"
          value={shortMoney(balances.availableBalance)}
          tone="dark"
          hint="Завершені бронювання мінус запити"
        />
        <StatCard
          label="В очікуванні"
          value={shortMoney(balances.pendingBalance)}
          hint={`Чистий дохід загалом: ${shortMoney(balances.hostNetEarned)}`}
        />
        <StatCard
          label="Виплачено"
          value={shortMoney(balances.paidOutTotal)}
          hint={`У запитах: ${shortMoney(balances.requestedPayouts)}`}
        />
        <StatCard
          label="Комісія ROVVELA"
          value={shortMoney(balances.platformCommission)}
          hint={`Оборот: ${shortMoney(balances.grossTurnover)} · Повернення: ${shortMoney(balances.refundedTotal)}`}
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Panel title="Створити запит на виплату">
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              try {
                const reqId = requestHostPayout({
                  amount: Number(amount),
                  method: payoutMethod,
                  destination,
                  ...(okpo.trim() ? { okpo: okpo.trim() } : {}),
                  recipientName,
                  note,
                });
                setAmount("");
                setNote("");
                toast.success(`Запит на виплату ${reqId} надіслано в ROVVELA CONTROL`);
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Не вдалося створити запит");
              }
            }}
          >
            <Field label="Спосіб виплати">
              <select
                className={inputClass}
                value={payoutMethod}
                onChange={(e) => setPayoutMethod(e.target.value as "iban" | "card")}
              >
                <option value="iban">Рахунок IBAN (ФОП / банк України)</option>
                <option value="card">Банківська картка (UAH)</option>
              </select>
            </Field>
            <Field label={`Сума (${app.settings.defaultCurrency})`}>
              <input
                type="number"
                min={1}
                max={Math.max(1, balances.availableBalance)}
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={`До ${balances.availableBalance}`}
                className={inputClass}
              />
            </Field>
            <Field label={payoutMethod === "iban" ? "IBAN отримувача" : "Номер картки"}>
              <input
                required
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder={
                  payoutMethod === "iban" ? "UA213223130000026007233566001" : "4149 4999 0000 1234"
                }
                className={inputClass}
              />
            </Field>
            <Field label="ПІБ або ФОП отримувача">
              <input
                required
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="ФОП Коваль Олена Іванівна"
                className={inputClass}
              />
            </Field>
            {payoutMethod === "iban" && (
              <Field label="ЄДРПОУ / РНОКПП (необов'язково)">
                <input
                  value={okpo}
                  onChange={(e) => setOkpo(e.target.value)}
                  placeholder="8 або 10 цифр (для WayForPay P2P)"
                  className={inputClass}
                />
              </Field>
            )}
            <div className={payoutMethod === "iban" ? "" : "sm:col-span-2"}>
              <Field label="Коментар (необов'язково)">
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Призначення платежу або деталі рахунку"
                  className={inputClass}
                />
              </Field>
            </div>
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-xs text-muted-foreground">
                Запит отримує статус «Запит створено». Виплата позначається виконаною лише після
                реального переказу та фіксації номера квитанції.
              </p>
              <Button type="submit" disabled={balances.availableBalance <= 0}>
                Подати запит на виплату
              </Button>
            </div>
          </form>
        </Panel>

        <Panel title="Реквізити для виплат">
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              try {
                saveHostPayoutSettings({
                  method: reqMethod,
                  destination: reqDestination,
                  ...(reqOkpo.trim() ? { okpo: reqOkpo.trim() } : {}),
                  recipientName: reqRecipientName,
                  payoutSchedule: reqSchedule,
                });
                toast.success("Реквізити для виплат збережено");
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Не вдалося зберегти реквізити");
              }
            }}
          >
            <Field label="Основний спосіб">
              <select
                className={inputClass}
                value={reqMethod}
                onChange={(e) => setReqMethod(e.target.value as "iban" | "card")}
              >
                <option value="iban">Рахунок IBAN</option>
                <option value="card">Банківська картка</option>
              </select>
            </Field>
            <Field label="Графік виплат">
              <select
                className={inputClass}
                value={reqSchedule}
                onChange={(e) =>
                  setReqSchedule(
                    e.target.value as NonNullable<HostPayoutSettings["payoutSchedule"]>,
                  )
                }
              >
                <option value="manual">За запитом (вручну)</option>
                <option value="after_checkout">Після виїзду гостя</option>
                <option value="weekly">Щотижня</option>
              </select>
            </Field>
            <Field label={reqMethod === "iban" ? "IBAN" : "Номер картки"}>
              <input
                required
                value={reqDestination}
                onChange={(e) => setReqDestination(e.target.value)}
                placeholder={
                  reqMethod === "iban" ? "UA213223130000026007233566001" : "4149 4999 0000 1234"
                }
                className={inputClass}
              />
            </Field>
            <Field label="ПІБ / ФОП отримувача">
              <input
                required
                value={reqRecipientName}
                onChange={(e) => setReqRecipientName(e.target.value)}
                placeholder="ФОП Коваль Олена Іванівна"
                className={inputClass}
              />
            </Field>
            {reqMethod === "iban" && (
              <div className="sm:col-span-2">
                <Field label="ЄДРПОУ / РНОКПП (ІПН)">
                  <input
                    value={reqOkpo}
                    onChange={(e) => setReqOkpo(e.target.value)}
                    placeholder="8 або 10 цифр"
                    className={inputClass}
                  />
                </Field>
              </div>
            )}
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-xs text-muted-foreground">
                {savedRequisites?.updatedAt
                  ? `Оновлено: ${fmtDateTime(savedRequisites.updatedAt)}`
                  : "Збережіть реквізити, щоб автоматично підставляти їх у запити на виплату."}
              </p>
              <Button type="submit" variant="outline">
                Зберегти реквізити
              </Button>
            </div>
          </form>
        </Panel>
      </div>

      <div className="mt-5">
        <Panel title="Динаміка доходу за бронюваннями">
          <TrendChart data={chartData} bars={chartData.length <= 4} />
        </Panel>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Panel title="Історія запитів на виплату">
          {myPayoutRequests.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Запитів на виплату ще немає. Коли бронювання перейде у статус «Завершено», сума
              з'явиться у доступному балансі.
            </p>
          ) : (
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
                      {r.method.toUpperCase()}: {r.destination} ({r.recipientName})
                      {r.okpo ? ` · ЄДРПОУ/ІПН ${r.okpo}` : ""} · {fmtDateTime(r.requestedAt)}
                    </p>
                    {r.transferRef && (
                      <p className="mt-0.5 font-mono text-xs text-emerald-700 dark:text-emerald-300">
                        № переказу: {r.transferRef}
                      </p>
                    )}
                    {r.note && <p className="mt-0.5 text-xs text-muted-foreground">{r.note}</p>}
                  </div>
                  <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium">
                    {PAYOUT_STATUS_LABELS[r.status]}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Історія скасувань та повернень">
          {cancelledOrRefunded.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Скасованих бронювань та повернень за вашими об'єктами немає.
            </p>
          ) : (
            <div className="divide-y">
              {cancelledOrRefunded.map((b) => {
                const listing = app.listings.find((l) => l.id === b.listingId);
                return (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm"
                  >
                    <div>
                      <p className="font-medium">
                        <span className="font-mono text-xs">{b.id}</span> ·{" "}
                        {listing?.title ?? "Об'єкт"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {b.from} — {b.to} · Сума бронювання: {money(b.total, b.currency ?? "UAH")}
                      </p>
                      {typeof b.refundAmount === "number" && b.refundAmount > 0 && (
                        <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-300">
                          Повернено гостю: {money(b.refundAmount, b.currency ?? "UAH")}
                          {b.refundRef ? ` · Ref: ${b.refundRef}` : ""}
                        </p>
                      )}
                      {b.refundReason && (
                        <p className="mt-0.5 text-xs text-muted-foreground">{b.refundReason}</p>
                      )}
                    </div>
                    <BookingStatusPill status={b.status} />
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      <div className="mt-5">
        <BookingsTable rows={bs} />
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
