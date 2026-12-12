import { useState } from "react";
import { CATEGORIES } from "../shared/catalog";
import { money } from "../shared/format";
import { useApp } from "../shared/store";
import { TrendChart } from "../shared/ui/charts";
import { DataTable } from "../shared/ui/data-table";
import { inputClass, PageHeader, Panel, StatCard } from "../shared/ui/primitives";

export function ControlAnalytics() {
  const app = useApp();
  const [period, setPeriod] = useState("all");
  const year = new Date().getFullYear();
  const cutoff = period === "all" ? "" : `${year}-${period}-01`;

  const bookings = app.bookings.filter((b) => b.createdAt >= cutoff);
  const active = bookings.filter((b) => b.status !== "cancelled");
  const listings = app.listings.filter((l) => l.createdAt >= cutoff);
  const users = app.users.filter((u) => u.joinedAt >= cutoff);
  const hosts = users.filter((u) => u.role === "host");
  const totalViews = listings.reduce((s, l) => s + l.views, 0);
  const conversionPct = totalViews > 0 ? ((bookings.length / totalViews) * 100).toFixed(2) : "0.00";
  const paidTurnover = app.payments
    .filter((p) => p.type === "payment" && p.status === "success" && p.at >= cutoff)
    .reduce((s, p) => s + p.amount, 0);
  const commissionRevenue = active.reduce((s, b) => s + b.commission, 0);
  const refundsTotal = app.payments
    .filter((p) => p.type === "refund" && p.at >= cutoff)
    .reduce((s, p) => s + p.amount, 0);
  const completedPayouts = (app.payoutRequests ?? [])
    .filter((r) => r.status === "paid" && r.processedAt >= cutoff)
    .reduce((s, r) => s + r.amount, 0);

  const data = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    return {
      name: month.slice(5),
      value: users.filter((u) => u.joinedAt.startsWith(month)).length,
      second: bookings.filter((b) => b.createdAt.startsWith(month)).length,
    };
  }).filter((d) => !cutoff || Number(d.name) >= Number(period));

  const popularity = (
    ids: string[],
    label: (id: string) => string,
    get: (id: string) => string[],
  ) =>
    ids
      .map((id) => {
        const listingIds = get(id);
        const bs = active.filter((b) => listingIds.includes(b.listingId));
        return {
          id,
          name: label(id),
          listings: listingIds.length,
          bookings: bs.length,
          total: bs.reduce((s, b) => s + b.total, 0),
        };
      })
      .sort((a, b) => b.bookings - a.bookings);

  const regions = popularity(
    app.regions.map((r) => r.id),
    (id) => app.regions.find((r) => r.id === id)?.name ?? id,
    (id) => listings.filter((l) => l.region === id).map((l) => l.id),
  );
  const categories = popularity(
    CATEGORIES.map((c) => c.id),
    (id) => CATEGORIES.find((c) => c.id === id)?.label ?? id,
    (id) => listings.filter((l) => l.category === id).map((l) => l.id),
  );

  const columns = [
    { key: "name", header: "Назва", cell: (r: (typeof regions)[number]) => r.name },
    {
      key: "listings",
      header: "Об'єкти",
      sort: (r: (typeof regions)[number]) => r.listings,
      cell: (r: (typeof regions)[number]) => r.listings,
    },
    {
      key: "bookings",
      header: "Бронювання",
      sort: (r: (typeof regions)[number]) => r.bookings,
      cell: (r: (typeof regions)[number]) => r.bookings,
    },
    {
      key: "total",
      header: "Оборот",
      sort: (r: (typeof regions)[number]) => r.total,
      cell: (r: (typeof regions)[number]) => money(r.total),
    },
  ];

  return (
    <>
      <PageHeader
        title="Аналітика платформи"
        description="Реальні показники користувачів, бронювань, конверсії, комісій, повернень та виплат."
        actions={
          <select
            aria-label="Період аналітики"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className={inputClass}
          >
            <option value="all">Увесь період</option>
            <option value="10">Від жовтня {year}</option>
            <option value="12">Грудень {year}</option>
          </select>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Користувачі" value={users.length} hint={`Власників: ${hosts.length}`} />
        <StatCard
          label="Опубліковані об'єкти"
          value={listings.filter((l) => l.status === "published").length}
          hint={`Переглядів: ${totalViews.toLocaleString("uk")}`}
        />
        <StatCard
          label="Бронювання / Конверсія"
          value={`${bookings.length} (${conversionPct}%)`}
          hint={`Активних: ${active.length}`}
        />
        <StatCard
          label="Комісія ROVVELA"
          value={money(commissionRevenue)}
          tone="dark"
          hint={`Оплачений оборот: ${money(paidTurnover)}`}
        />
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Загальний оборот бронювань"
          value={money(active.reduce((s, b) => s + b.total, 0))}
        />
        <StatCard label="Повернення гостям" value={money(refundsTotal)} />
        <StatCard label="Виплачено власникам" value={money(completedPayouts)} />
      </div>

      <div className="mt-5">
        <Panel title={`Реєстрації та бронювання за місяцями · ${year}`}>
          <TrendChart data={data} bars />
        </Panel>
      </div>

      <h2 className="mb-3 mt-6 font-semibold">Популярні регіони України</h2>
      <DataTable rows={regions} getId={(r) => r.id} columns={columns} />

      <h2 className="mb-3 mt-6 font-semibold">Популярні категорії розміщення</h2>
      <DataTable rows={categories} getId={(r) => r.id} columns={columns} />
    </>
  );
}
