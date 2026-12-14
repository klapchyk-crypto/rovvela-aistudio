import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import {
  cleanupTestDataRemote,
  dispatchPayoutToProvider,
  fetchIntegrationsStatus,
  setUserTesterRemote,
  updatePlatformModesRemote,
  type IntegrationStatusResponse,
} from '@/lib/commercial-client';
import { CATEGORIES, STATUS_LABELS, ROLE_LABELS, BOOKING_LABELS, AMENITY_LABELS } from '../shared/catalog';
import { addDays, money, fmtDateTime, MONTHS_FULL, toISODate } from '../shared/format';
import {
  buildFinancialReportCsv,
  calcControlFinancialMetrics,
  resolveEffectiveCommissionPct,
  resolveProviderFeePct,
} from '../shared/pricing';
import * as store from '../shared/store';
import { DECISIONS, type Decision } from '../shared/rules';
import type { CategoryId, Listing, User, Booking, Payment, PayoutRequest, Review, Ticket, Settings } from '../shared/types';
import { DataTable } from '../shared/ui/data-table';
import { ConfirmDialog, type PendingAction } from '../shared/ui/confirm';
import { TrendChart } from '../shared/ui/charts';
import { PageHeader, StatCard, ListingStatusPill, BookingStatusPill, Field, inputClass, KV, Empty, Panel } from '../shared/ui/primitives';

export function ControlOverview() {
  const app = store.useApp();
  const activeBookings = app.bookings.filter((b) => b.status !== "cancelled" && !b.isTest);
  const totalViews = app.listings.reduce((s, l) => s + l.views, 0);
  const conversion = totalViews > 0 ? ((app.bookings.length / totalViews) * 100).toFixed(2) : "0.00";
  const pendingPayouts = (app.payoutRequests ?? []).filter(
    (r) => r.status === "requested" || r.status === "approved",
  ).length;

  const byMonth = new Map<string, { bookings: number; turnover: number }>();
  for (const b of activeBookings) {
    const key = (b.createdAt || b.from).slice(0, 7);
    const cur = byMonth.get(key) ?? { bookings: 0, turnover: 0 };
    cur.bookings += 1;
    cur.turnover += b.total;
    byMonth.set(key, cur);
  }
  const chartData =
    byMonth.size > 0
      ? Array.from(byMonth.keys())
          .sort()
          .map((ym) => {
            const [y, m] = ym.split("-");
            const item = byMonth.get(ym)!;
            return {
              name: `${(MONTHS_FULL[Number(m) - 1] ?? ym).slice(0, 3)} ${(y ?? "").slice(2)}`,
              value: item.turnover,
              second: item.bookings,
            };
          })
      : [{ name: "Немає даних", value: 0, second: 0 }];

  return (
    <>
      <PageHeader
        title="Огляд платформи"
        description="Реальні показники ROVVELA NEXT з бази Supabase PostgreSQL у реальному часі."
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Об'єкти" value={app.listings.length} />
        <StatCard
          label="На модерації"
          value={app.listings.filter((l) => l.status === "moderation").length}
        />
        <StatCard label="Користувачі" value={app.users.length} />
        <StatCard label="Бронювання" value={app.bookings.length} hint={`Конверсія: ${conversion}%`} />
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Button variant="outline" asChild>
          <Link to="/control/moderation">Перевірити об'єкти</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/control/payments">Запити на виплату: {pendingPayouts}</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/control/reviews">
            Скарги: {app.reviews.filter((r) => r.status === "flagged").length}
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/control/support">
            Відкриті звернення: {app.tickets.filter((t) => t.status !== "resolved").length}
          </Link>
        </Button>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Власники" value={app.users.filter((u) => u.role === "host").length} />
        <StatCard label="Мандрівники" value={app.users.filter((u) => u.role === "traveler").length} />
        <StatCard
          label="Активні оголошення"
          value={app.listings.filter((l) => l.status === "published").length}
        />
        <StatCard
          label="Оборот бронювань"
          value={money(activeBookings.reduce((s, b) => s + b.total, 0))}
          hint={`Комісія ROVVELA: ${money(activeBookings.reduce((s, b) => s + b.commission, 0))}`}
        />
      </div>
      <div className="mt-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-semibold">Динаміка обороту за бронюваннями</h2>
          <Button variant="link" asChild>
            <Link to="/control/analytics">Повна аналітика</Link>
          </Button>
        </div>
        <TrendChart data={chartData} bars={chartData.length <= 4} />
      </div>
      <h2 className="mb-3 mt-7 font-semibold">Останні дії</h2>
      <DataTable
        rows={app.audit.slice(0, 8)}
        getId={(r) => r.id}
        columns={[
          { key: "at", header: "Час", cell: (r) => fmtDateTime(r.at) },
          { key: "actor", header: "Хто", cell: (r) => r.actor },
          {
            key: "action",
            header: "Дія",
            cell: (r) => (
              <span>
                {r.action}
                <br />
                <span className="text-muted-foreground">{r.target}</span>
              </span>
            ),
          },
        ]}
      />
    </>
  );
}

function ListingEditor({listing,onClose}:{listing:Listing;onClose:()=>void}) {
 const [title,setTitle]=useState(listing.title),[description,setDescription]=useState(listing.description),[city,setCity]=useState(listing.city),[price,setPrice]=useState(listing.price);
 return <form className="space-y-3" onSubmit={e=>{e.preventDefault();store.adminUpdateListing(listing.id,{title:title.trim(),description:description.trim(),city:city.trim(),price});toast.success('Дані збережено');onClose()}}><Field label="Назва"><input required minLength={5} value={title} onChange={e=>setTitle(e.target.value)} className={inputClass}/></Field><Field label="Опис"><textarea required value={description} onChange={e=>setDescription(e.target.value)} className={`${inputClass} h-28 py-2`}/></Field><Field label="Місто"><input required value={city} onChange={e=>setCity(e.target.value)} className={inputClass}/></Field><Field label="Ціна за ніч"><input required type="number" min={1} value={price} onChange={e=>setPrice(Number(e.target.value))} className={inputClass}/></Field><Button type="submit">Зберегти зміни</Button></form>;
}

export function ControlListings({moderationOnly=false}:{moderationOnly?:boolean}) {
 const app=store.useApp(); const [id,setId]=useState(''),[editing,setEditing]=useState(false),[action,setAction]=useState<PendingAction|null>(null);const listing=app.listings.find(l=>l.id===id);
 const findHost=(l:Listing)=>app.users.find(u=>u.id===l.hostId||(l.hostUid&&u.uid===l.hostUid));
 const getComplaints=(l:Listing)=>{
   const ticketComplaints=app.tickets
     .filter(t=>t.subject.includes(`[${l.id}]`)&&t.status!=='resolved')
     .map(t=>({id:t.id,at:t.updatedAt,text:t.messages[0]?.text??t.subject,source:'Скарга користувача'}));
   const reviewComplaints=app.reviews
     .filter(r=>r.listingId===l.id&&r.status==='flagged'&&r.complaint)
     .map(r=>({id:r.id,at:r.at,text:r.complaint,source:'Скарга на відгук'}));
   return [...ticketComplaints,...reviewComplaints];
 };
 const isSuspiciousOrFlagged=(l:Listing)=>l.status==='moderation'||l.status==='needs_fixes'||getComplaints(l).length>0;
 const decide=(l:Listing,d:Decision)=>{const rule=DECISIONS[d];setAction({title:rule.label+'?',description:l.title,confirmLabel:rule.label,...(rule.needsReason?{reasonLabel:'Причина рішення'}:{}),destructive:d==='block'||d==='reject',onConfirm:note=>{store.moderate(l.id,d,note);toast.success(rule.action)}})};
 const listingComplaints=listing?getComplaints(listing):[];
 return <><PageHeader title={moderationOnly?'Модерація та перевірка безпеки':'Усі об’єкти'} description={moderationOnly?'Підозрілі оголошення, черга перевірки та об’єкти зі скаргами користувачів.':'Усі оголошення, постмодерація, скарги та історія рішень.'}/><DataTable<Listing> rows={app.listings.filter(l=>!moderationOnly||isSuspiciousOrFlagged(l))} getId={l=>l.id} search={l=>l.title+' '+l.city+' '+(findHost(l)?.name??'')} searchPlaceholder="Пошук об’єктів" filters={[{key:'status',label:'Статус',get:l=>l.status,options:Object.entries(STATUS_LABELS).map(([value,label])=>({value,label}))},{key:'attention',label:'Безпека',get:l=>isSuspiciousOrFlagged(l)?'flagged':'clean',options:[{value:'flagged',label:'Підозрілі або зі скаргами'},{value:'clean',label:'Без зауважень'}]},{key:'category',label:'Категорія',get:l=>l.category,options:CATEGORIES.map(c=>({value:c.id,label:c.label}))},{key:'region',label:'Область',get:l=>l.region,options:app.regions.map(r=>({value:r.id,label:r.name}))}]} columns={[{key:'title',header:'Об’єкт',sort:l=>l.title,cell:l=>{const complaintsCount=getComplaints(l).length;return <div className="max-w-64"><p className="font-medium">{l.title}</p><span className="text-xs text-muted-foreground">{l.city} · {findHost(l)?.name}</span>{complaintsCount>0&&<p className="mt-0.5 text-xs font-medium text-destructive">Скарг: {complaintsCount}</p>}</div>}},{key:'status',header:'Статус',cell:l=><ListingStatusPill status={l.status}/>},{key:'price',header:'Ціна',sort:l=>l.price,cell:l=>money(l.price,l.currency),wide:true},{key:'actions',header:'Перевірка',cell:l=><Button variant="outline" size="sm" onClick={()=>{setId(l.id);setEditing(false)}}>Відкрити</Button>}]}/> <Dialog open={!!listing} onOpenChange={o=>!o&&setId('')}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl"><DialogTitle>{listing?.title}</DialogTitle><DialogDescription>Дані об’єкта, скарги та рішення адміністратора</DialogDescription>{listing&&<>{editing?<ListingEditor key={listing.id} listing={listing} onClose={()=>setEditing(false)}/>:<><div className="flex gap-2 overflow-x-auto">{listing.photos.map((p,i)=><img key={i} src={p} alt={`Фото ${i+1}`} className="h-32 w-44 shrink-0 rounded-md object-cover"/>)}</div><ListingStatusPill status={listing.status}/><p className="whitespace-pre-line text-sm">{listing.description}</p><KV k="Адреса">{listing.address}, {listing.city}</KV><KV k="Координати">{listing.lat}, {listing.lng}</KV><KV k="Гості / ціна">{listing.guests} / {money(listing.price,listing.currency)}</KV><KV k="Зручності">{listing.amenities.map(a=>AMENITY_LABELS[a]??a).join(', ')}</KV><KV k="Умови">Мінімум {listing.minNights} ночей · {listing.checkIn}–{listing.checkOut}</KV>{listing.moderationNote&&<p className="text-sm text-destructive">{listing.moderationNote}</p>}{listingComplaints.length>0&&<div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3"><p className="text-sm font-semibold text-destructive">Скарги користувачів ({listingComplaints.length})</p>{listingComplaints.map(c=><div key={c.id} className="border-t border-destructive/20 pt-2 text-xs first:border-0 first:pt-0"><p className="font-medium">{c.source} · {fmtDateTime(c.at)}</p><p className="mt-0.5 text-foreground/85">{c.text}</p></div>)}</div>}<div className="flex flex-wrap gap-2">{(listing.status==='moderation'||listing.status==='needs_fixes'||listing.status==='rejected')&&(['approve','fixes','reject'] as const).map(d=><Button key={d} variant={d==='approve'?'default':'outline'} onClick={()=>decide(listing,d)}>{DECISIONS[d].label}</Button>)}{listing.status==='published'&&<Button variant="outline" onClick={()=>decide(listing,'pause')}>Призупинити публікацію</Button>}{listing.status!=='blocked'&&<Button variant="destructive" onClick={()=>decide(listing,'block')}>Заблокувати</Button>}{(listing.status==='paused'||listing.status==='blocked')&&<Button onClick={()=>decide(listing,'restore')}>Відновити публікацію</Button>}<Button variant="outline" onClick={()=>setEditing(true)}>Редагувати дані</Button><Button variant="ghost" className="text-destructive hover:text-destructive" onClick={()=>{if(app.bookings.some(b=>b.listingId===listing.id&&(b.status==='pending'||b.status==='confirmed'))){toast.error('Неможливо видалити об’єкт із активними бронюваннями');return}setAction({title:'Видалити об’єкт?',description:listing.title,confirmLabel:'Видалити',destructive:true,onConfirm:()=>{store.deleteListing(listing.id);setId('');toast.success('Об’єкт видалено')}})}}>Видалити</Button></div><h3 className="font-semibold">Історія</h3>{listing.history.slice().reverse().map((h,i)=><div key={i} className="border-t py-2 text-sm"><p>{h.action} · {h.actor}</p><p className="text-xs text-muted-foreground">{fmtDateTime(h.at)} {h.note}</p></div>)}</>}</>}</DialogContent></Dialog><ConfirmDialog action={action} onClose={()=>setAction(null)}/></>;
}

export function ControlUsers() {
  const app = store.useApp();
  const [id, setId] = useState("");
  const [action, setAction] = useState<PendingAction | null>(null);
  const [testerBusy, setTesterBusy] = useState(false);
  const u = app.users.find((x) => x.id === id);

  const toggleTester = async (target: User) => {
    const next = !target.isTester;
    setTesterBusy(true);
    try {
      await setUserTesterRemote(target.id, next);
      store.setUserTester(target.id, next);
      await store.refreshFromSupabase();
      toast.success(
        next
          ? `${target.name} отримав доступ до TEST MODE`
          : `Доступ TEST MODE для ${target.name} вимкнено`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося оновити статус тестувальника");
    } finally {
      setTesterBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Користувачі" />
      <DataTable<User>
        rows={app.users}
        getId={(x) => x.id}
        search={(x) => x.name + " " + x.email}
        filters={[
          {
            key: "role",
            label: "Роль",
            get: (x) => x.role,
            options: Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label })),
          },
          {
            key: "status",
            label: "Доступ",
            get: (x) => x.status,
            options: [
              { value: "active", label: "Активний" },
              { value: "blocked", label: "Заблокований" },
            ],
          },
          {
            key: "tester",
            label: "TEST MODE",
            get: (x) => (x.role === "admin" || x.isTester ? "yes" : "no"),
            options: [
              { value: "yes", label: "Дозволено (Admin / Tester)" },
              { value: "no", label: "Звичайний" },
            ],
          },
        ]}
        columns={[
          {
            key: "name",
            header: "Користувач",
            sort: (x) => x.name,
            cell: (x) => (
              <span>
                {x.name}
                {x.isTester && x.role !== "admin" && (
                  <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                    TESTER
                  </span>
                )}
                <br />
                <span className="text-xs text-muted-foreground">{x.email}</span>
              </span>
            ),
          },
          { key: "role", header: "Роль", cell: (x) => ROLE_LABELS[x.role] },
          {
            key: "status",
            header: "Доступ",
            cell: (x) => (x.status === "active" ? "Активний" : "Заблокований"),
          },
          {
            key: "actions",
            header: "",
            cell: (x) => (
              <Button variant="outline" size="sm" onClick={() => setId(x.id)}>
                Профіль
              </Button>
            ),
          },
        ]}
      />
      <Dialog open={!!u} onOpenChange={(o) => !o && setId("")}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogTitle>{u?.name}</DialogTitle>
          <DialogDescription>Профіль користувача</DialogDescription>
          {u && (
            <>
              <KV k="Email">{u.email}</KV>
              <KV k="Телефон">{u.phone}</KV>
              <KV k="Місто">{u.city}</KV>
              <KV k="TEST MODE">
                {u.role === "admin"
                  ? "Увімкнено (Адміністратор)"
                  : u.isTester
                    ? "Дозволено (Тестувальник)"
                    : "Вимкнено"}
              </KV>
              <KV k="Об’єкти">
                {app.listings.filter((l) => l.hostId === u.id || (u.uid && l.hostUid === u.uid)).length}
              </KV>
              <KV k="Бронювання">
                {
                  app.bookings.filter(
                    (b) =>
                      b.travelerId === u.id ||
                      b.hostId === u.id ||
                      (u.uid && (b.travelerUid === u.uid || b.hostUid === u.uid)),
                  ).length
                }
              </KV>
              <div className="flex flex-wrap gap-2">
                {u.role !== "admin" && (
                  <Button
                    variant="outline"
                    disabled={testerBusy}
                    onClick={() => void toggleTester(u)}
                  >
                    {u.isTester ? "Вимкнути TEST MODE" : "Дозволити TEST MODE"}
                  </Button>
                )}
                <Button
                  variant={u.status === "active" ? "destructive" : "default"}
                  onClick={() =>
                    setAction({
                      title: u.status === "active" ? "Заблокувати доступ?" : "Відновити доступ?",
                      description: u.name,
                      confirmLabel: "Підтвердити",
                      ...(u.status === "active" ? { reasonLabel: "Причина блокування" } : {}),
                      onConfirm: (r) => {
                        const next = u.status === "active" ? "blocked" : "active";
                        store.setUserStatus(u.id, next, r);
                        toast.success(
                          next === "blocked"
                            ? "Доступ користувача заблоковано"
                            : "Доступ користувача відновлено",
                        );
                      },
                    })
                  }
                >
                  {u.status === "active" ? "Заблокувати" : "Відновити"}
                </Button>
              </div>
              <h3 className="font-semibold">Активність</h3>
              {u.activity.map((a, i) => (
                <p key={i} className="border-t py-2 text-sm">
                  {fmtDateTime(a.at)} · {a.text}
                </p>
              ))}
            </>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog action={action} onClose={() => setAction(null)} />
    </>
  );
}

export function ControlBookings() {
  const app = store.useApp();
  const [action, setAction] = useState<PendingAction | null>(null);
  return (
    <>
      <PageHeader title="Бронювання" />
      <DataTable<Booking>
        rows={app.bookings}
        getId={(b) => b.id}
        search={(b) => b.id + " " + (app.listings.find((l) => l.id === b.listingId)?.title ?? "")}
        filters={[
          {
            key: "mode",
            label: "Режим",
            get: (b) => (b.isTest ? "test" : "live"),
            options: [
              { value: "live", label: "LIVE" },
              { value: "test", label: "TEST MODE" },
            ],
          },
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
            cell: (b) => (
              <span>
                {b.id}
                {b.isTest && (
                  <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                    TEST
                  </span>
                )}
                <br />
                {app.listings.find((l) => l.id === b.listingId)?.title}
                <br />
                <span className="text-xs text-muted-foreground">
                  {
                    app.users.find(
                      (u) => u.id === b.travelerId || (b.travelerUid && u.uid === b.travelerUid),
                    )?.name
                  }{" "}
                  →{" "}
                  {
                    app.users.find(
                      (u) => u.id === b.hostId || (b.hostUid && u.uid === b.hostUid),
                    )?.name
                  }
                </span>
              </span>
            ),
          },
          { key: "dates", header: "Дати", sort: (b) => b.from, cell: (b) => `${b.from} — ${b.to}` },
          { key: "total", header: "Сума", sort: (b) => b.total, cell: (b) => money(b.total) },
          { key: "status", header: "Статус", cell: (b) => <BookingStatusPill status={b.status} /> },
          {
            key: "action",
            header: "Змінити",
            cell: (b) => (
              <select
                aria-label={`Статус ${b.id}`}
                value={b.status}
                className={inputClass}
                onChange={(e) => {
                  const status = e.target.value as Booking["status"];
                  setAction({
                    title: "Змінити статус?",
                    description: b.id + " → " + BOOKING_LABELS[status],
                    confirmLabel: "Підтвердити",
                    onConfirm: () => {
                      try {
                        store.setBookingStatus(b.id, status);
                        toast.success(`Статус ${b.id} оновлено`);
                      } catch (err) {
                        toast.error(
                          err instanceof Error ? err.message : "Не вдалося змінити статус",
                        );
                      }
                    },
                  });
                }}
              >
                {Object.entries(BOOKING_LABELS).map(([s, label]) => (
                  <option key={s} value={s}>
                    {label}
                  </option>
                ))}
              </select>
            ),
          },
        ]}
      />
      <ConfirmDialog action={action} onClose={() => setAction(null)} />
    </>
  );
}

export function ControlPayments() {
  const app = store.useApp();
  const [action, setAction] = useState<PendingAction | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatusResponse | null>(null);

  // Financial report filters
  const [period, setPeriod] = useState<"all" | "today" | "week" | "month" | "custom">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [hostFilter, setHostFilter] = useState("");
  const [bookingQuery, setBookingQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  // Commission management controls
  const [globalCommPct, setGlobalCommPct] = useState(String(app.settings.commissionPct));
  const [providerFeeInput, setProviderFeeInput] = useState(
    String(resolveProviderFeePct(app.settings)),
  );
  const [catId, setCatId] = useState<CategoryId>(CATEGORIES[0]?.id ?? "house");
  const [catRate, setCatRate] = useState("");
  const [overrideListingId, setOverrideListingId] = useState(app.listings[0]?.id ?? "");
  const [overrideListingRate, setOverrideListingRate] = useState("");

  // Partial / full refund modal
  const [refundBookingId, setRefundBookingId] = useState("");
  const [refundAmountInput, setRefundAmountInput] = useState("");
  const [refundReasonInput, setRefundReasonInput] = useState("");
  const [refundCancelBooking, setRefundCancelBooking] = useState(true);
  const [refundSubmitting, setRefundSubmitting] = useState(false);

  useEffect(() => {
    void fetchIntegrationsStatus().then((res) => setIntegrations(res));
  }, []);

  const resolvedProviderFeePct = resolveProviderFeePct(app.settings);
  useEffect(() => {
    setGlobalCommPct(String(app.settings.commissionPct));
    setProviderFeeInput(String(resolvedProviderFeePct));
  }, [app.settings.commissionPct, resolvedProviderFeePct]);

  const today = toISODate(new Date());
  const effectiveFrom =
    period === "today"
      ? today
      : period === "week"
        ? addDays(today, -6)
        : period === "month"
          ? addDays(today, -29)
          : period === "custom"
            ? dateFrom
            : "";
  const effectiveTo =
    period === "today" || period === "week" || period === "month"
      ? today
      : period === "custom"
        ? dateTo
        : "";

  const bookingById = new Map(app.bookings.map((b) => [b.id, b]));
  const hosts = app.users.filter(
    (u) =>
      u.role === "host" ||
      app.listings.some((l) => l.hostId === u.id || (u.uid && l.hostUid === u.uid)) ||
      app.bookings.some((b) => b.hostId === u.id || (u.uid && b.hostUid === u.uid)),
  );

  const inDateRange = (iso?: string) => {
    const day = (iso ?? "").slice(0, 10);
    if (!day) return !effectiveFrom && !effectiveTo;
    if (effectiveFrom && day < effectiveFrom) return false;
    if (effectiveTo && day > effectiveTo) return false;
    return true;
  };

  const matchesHost = (hostId?: string, hostUid?: string) => {
    if (!hostFilter) return true;
    const target = app.users.find((u) => u.id === hostFilter);
    if (!target) return hostId === hostFilter;
    return hostId === target.id || Boolean(target.uid && hostUid === target.uid);
  };

  const cleanBookingQuery = bookingQuery.trim().toLowerCase();

  const filteredBookings = app.bookings.filter((b) => {
    if (!inDateRange(b.createdAt || b.from)) return false;
    if (!matchesHost(b.hostId, b.hostUid)) return false;
    if (cleanBookingQuery && !b.id.toLowerCase().includes(cleanBookingQuery)) return false;
    return true;
  });

  const filteredPayments = app.payments.filter((p) => {
    if (!inDateRange(p.at)) return false;
    const b = bookingById.get(p.bookingId);
    if (hostFilter && (!b || !matchesHost(b.hostId, b.hostUid))) return false;
    if (cleanBookingQuery && !p.bookingId.toLowerCase().includes(cleanBookingQuery)) return false;
    if (statusFilter && p.status !== statusFilter) return false;
    return true;
  });

  const payoutRequests = app.payoutRequests ?? [];
  const filteredPayouts = payoutRequests.filter((r) => {
    if (!inDateRange(r.requestedAt)) return false;
    if (!matchesHost(r.hostId, r.hostUid)) return false;
    return true;
  });

  const providerFeePct = resolveProviderFeePct(app.settings);
  const metrics = calcControlFinancialMetrics(
    filteredBookings,
    filteredPayments,
    filteredPayouts,
    providerFeePct,
  );

  const refundTargetBooking = refundBookingId
    ? app.bookings.find((b) => b.id === refundBookingId)
    : undefined;
  const refundRemaining = refundTargetBooking
    ? Math.max(0, refundTargetBooking.total - (refundTargetBooking.refundAmount ?? 0))
    : 0;

  const openRefundDialog = (bookingId: string) => {
    const b = app.bookings.find((x) => x.id === bookingId);
    if (!b) {
      toast.error("Бронювання не знайдено");
      return;
    }
    const remaining = Math.max(0, b.total - (b.refundAmount ?? 0));
    if (remaining <= 0 || b.paymentStatus === "refunded") {
      toast.error("Повне повернення за цим бронюванням вже оформлено");
      return;
    }
    setRefundBookingId(bookingId);
    setRefundAmountInput(String(remaining));
    setRefundReasonInput("");
    setRefundCancelBooking(true);
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTargetBooking) return;
    setRefundSubmitting(true);
    try {
      const amt = Number(refundAmountInput);
      const isFull = amt >= refundRemaining;
      const res = await store.adminIssueRefund(
        refundTargetBooking.id,
        amt,
        refundReasonInput,
        { cancelBooking: isFull ? true : refundCancelBooking },
      );
      toast.success(
        `${res.isFullRefund ? "Повне" : "Часткове"} повернення ${money(res.refundAmount, refundTargetBooking.currency ?? "UAH")} для ${refundTargetBooking.id} підтверджено (${res.refundRef})`,
      );
      setRefundBookingId("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося виконати повернення через WebFP");
    } finally {
      setRefundSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "ID операції",
      "Дата",
      "Бронювання",
      "Тип",
      "Сума",
      "Валюта",
      "Статус",
      "Контрагент",
      "Провайдер",
      "Режим",
      "Order ID",
      "Комісія %",
      "Комісія провайдера",
      "Чистий дохід ROVVELA",
    ];
    const rows = filteredPayments.map((p) => {
      const b = bookingById.get(p.bookingId);
      const commPct = b ? (b.commissionPct ?? app.settings.commissionPct) : "";
      const pFee = b && p.type === "payment" ? (b.providerFee ?? Math.round((p.amount * providerFeePct) / 100)) : "";
      const netRev = b && p.type === "commission" ? (b.netPlatformRevenue ?? p.amount - Math.round((b.total * providerFeePct) / 100)) : "";
      return [
        p.id,
        p.at,
        p.bookingId,
        p.type,
        p.amount,
        p.currency ?? "UAH",
        p.status,
        p.party,
        p.provider ?? "",
        p.mode ?? "",
        p.orderId ?? "",
        commPct,
        pFee,
        netRev,
      ];
    });
    const csv = buildFinancialReportCsv(headers, rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rovvela-finances-${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`Експортовано ${rows.length} фінансових записів у CSV`);
  };

  const handleConfirmPayout = async (req: PayoutRequest) => {
    try {
      const dispatch = await dispatchPayoutToProvider({
        payoutRequestId: req.id,
        amount: req.amount,
        currency: req.currency,
        method: req.method,
        destination: req.destination,
        ...(req.okpo ? { okpo: req.okpo } : {}),
        recipientName: req.recipientName,
      });
      if (dispatch.dispatched && dispatch.transferRef) {
        store.processPayoutRequest(req.id, "paid", {
          transferRef: dispatch.transferRef,
          mode: "provider_api",
          note: "Автоматичний переказ через платіжний API",
        });
        toast.success(`Виплату ${req.id} виконано через API (${dispatch.transferRef})`);
        return;
      }
      setAction({
        title: `Підтвердити ручний банківський переказ ${req.id}?`,
        description: `${dispatch.message ?? "Введіть реальний номер банківської квитанції або ID транзакції."} Сума: ${money(req.amount, req.currency)} → ${req.destination} (${req.recipientName}).`,
        confirmLabel: "Підтвердити виплату",
        reasonLabel: "Номер банківського переказу / квитанції (обов'язково)",
        onConfirm: (transferRef) => {
          try {
            store.processPayoutRequest(req.id, "paid", {
              transferRef,
              mode: "manual_bank",
            });
            toast.success(`Виплату ${req.id} позначено виконаною`);
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Помилка підтвердження виплати");
          }
        },
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося перевірити шлюз виплат");
    }
  };

  const categoryOverrides = Object.entries(app.settings.categoryCommissions ?? {}).filter(
    ([, val]) => typeof val === "number",
  );
  const listingOverrides = app.listings.filter(
    (l) => typeof l.commissionOverridePct === "number",
  );

  return (
    <>
      <PageHeader
        title="Фінанси, оплати та виплати"
        description="Автоматичний облік оплат WebFP (WayForPay), комісій ROVVELA, еквайрингу, повернень і виплат власникам."
      />
      {integrations && (
        <div className="mb-5 rounded-xl border bg-card p-4 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-semibold">
                Платіжний провайдер:{" "}
                <span className="uppercase">{integrations.activeProvider}</span> (
                {integrations.paymentMode === "live"
                  ? "Комерційний Live"
                  : integrations.activeProvider === "wayforpay"
                    ? "Тестовий режим WebFP / WayForPay"
                    : "Тестовий Sandbox"}
                )
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{integrations.notice}</p>
              {integrations.wayforpayWebhookUrl && (
                <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                  Webhook URL: {integrations.wayforpayWebhookUrl}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full bg-secondary px-2.5 py-1">
                Checkout / Webhook / Refund: Підтримується
              </span>
              <span className="rounded-full bg-secondary px-2.5 py-1">
                Split-платежі:{" "}
                {integrations.wayforpayCapabilities?.splitPayments
                  ? "Підключено"
                  : "Потребує окремого договору WayForPay"}
              </span>
              <span className="rounded-full bg-secondary px-2.5 py-1">
                Автовиплати:{" "}
                {integrations.wayforpayCapabilities?.automatedHostPayouts ||
                integrations.payoutApiConfigured
                  ? "Увімкнено (API)"
                  : "Ручний переказ + № квитанції"}
              </span>
              <span className="rounded-full bg-secondary px-2.5 py-1">
                Реальні списання:{" "}
                {integrations.liveChargesActive ? "Увімкнено (LIVE)" : "Вимкнено (безпечно)"}
              </span>
              <span className="rounded-full bg-secondary px-2.5 py-1">
                Email:{" "}
                {integrations.emailConfigured
                  ? `Підключено (${integrations.emailProvider})`
                  : "Email не підключено"}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Filters & CSV Export */}
      <div className="mb-5 rounded-xl border bg-card p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <Field label="Період">
            <select
              className={inputClass}
              value={period}
              onChange={(e) =>
                setPeriod(e.target.value as "all" | "today" | "week" | "month" | "custom")
              }
            >
              <option value="all">За весь час</option>
              <option value="today">Сьогодні</option>
              <option value="week">За тиждень (7 днів)</option>
              <option value="month">За місяць (30 днів)</option>
              <option value="custom">Обрати дати</option>
            </select>
          </Field>
          {period === "custom" && (
            <>
              <Field label="Дата від">
                <input
                  type="date"
                  className={inputClass}
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                />
              </Field>
              <Field label="Дата до">
                <input
                  type="date"
                  className={inputClass}
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                />
              </Field>
            </>
          )}
          <Field label="Власник">
            <select
              className={inputClass}
              value={hostFilter}
              onChange={(e) => setHostFilter(e.target.value)}
            >
              <option value="">Усі власники</option>
              {hosts.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="ID бронювання">
            <input
              className={inputClass}
              placeholder="RV-..."
              value={bookingQuery}
              onChange={(e) => setBookingQuery(e.target.value)}
            />
          </Field>
          <Field label="Статус операції">
            <select
              className={inputClass}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">Усі статуси</option>
              <option value="success">Виконано</option>
              <option value="pending">Очікує</option>
              <option value="failed">Невдало</option>
            </select>
          </Field>
          <div className="flex items-end gap-2">
            <Button type="button" variant="outline" className="w-full" onClick={handleExportCsv}>
              Експорт CSV
            </Button>
          </div>
        </div>
      </div>

      {/* All 10 Control Financial KPIs */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Загальна сума оплат"
          value={money(metrics.totalPaymentsGross)}
          hint="Успішні оплати гостей"
        />
        <StatCard
          label="Успішні транзакції"
          value={String(metrics.successfulPaymentsCount)}
          hint="Підтверджено шлюзом"
        />
        <StatCard
          label="Невдалі транзакції"
          value={String(metrics.failedPaymentsCount)}
          hint="Відхилені або скасовані"
        />
        <StatCard
          label="Комісія ROVVELA"
          value={money(metrics.platformCommission)}
          hint={`Базова ставка: ${app.settings.commissionPct}%`}
        />
        <StatCard
          label="Комісія провайдера"
          value={money(metrics.providerFees)}
          hint={`Еквайринг: ${providerFeePct}%`}
        />
        <StatCard
          label="До виплати власникам"
          value={money(metrics.owedToHosts)}
          hint="Зобов'язання платформи"
        />
        <StatCard
          label="Виплачено власникам"
          value={money(metrics.paidOutToHosts)}
          hint="Підтверджені перекази"
        />
        <StatCard
          label="Очікують виплати"
          value={money(metrics.pendingPayouts)}
          hint="Активні запити / зобов'язання"
        />
        <StatCard
          label="Повернення"
          value={money(metrics.refundsTotal)}
          hint="Повні та часткові"
        />
        <StatCard
          label="Чистий результат ROVVELA"
          value={money(metrics.netPlatformResult)}
          tone="dark"
          hint="Комісія мінус еквайринг"
        />
      </div>

      {/* Commission Management Panel */}
      <div className="mb-6">
        <Panel title="Управління комісіями ROVVELA">
          <div className="grid gap-5 lg:grid-cols-3">
            {/* Global commission & acquiring fee */}
            <form
              className="space-y-3 rounded-lg border p-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                const c = Number(globalCommPct);
                const pf = Number(providerFeeInput);
                if (!Number.isFinite(c) || c < 0 || c > 50) {
                  toast.error("Комісія ROVVELA має бути від 0% до 50%");
                  return;
                }
                if (!Number.isFinite(pf) || pf < 0 || pf > 15) {
                  toast.error("Комісія провайдера має бути від 0% до 15%");
                  return;
                }
                store.updateSettings({
                  ...app.settings,
                  commissionPct: Math.round(c * 100) / 100,
                  providerFeePct: Math.round(pf * 100) / 100,
                });
                toast.success("Базову комісію та ставку еквайрингу оновлено");
              }}
            >
              <p className="text-sm font-semibold">Глобальні ставки</p>
              <Field label="Базова комісія ROVVELA, %">
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={50}
                  required
                  className={inputClass}
                  value={globalCommPct}
                  onChange={(e) => setGlobalCommPct(e.target.value)}
                />
              </Field>
              <Field label="Комісія платіжного провайдера, %">
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={15}
                  required
                  className={inputClass}
                  value={providerFeeInput}
                  onChange={(e) => setProviderFeeInput(e.target.value)}
                />
              </Field>
              <Button type="submit" size="sm">
                Зберегти глобальні ставки
              </Button>
            </form>

            {/* Per-category override */}
            <form
              className="space-y-3 rounded-lg border p-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                const nextMap = { ...(app.settings.categoryCommissions ?? {}) };
                if (catRate.trim() === "") {
                  delete nextMap[catId];
                } else {
                  const val = Number(catRate);
                  if (!Number.isFinite(val) || val < 0 || val > 50) {
                    toast.error("Комісія категорії має бути від 0% до 50%");
                    return;
                  }
                  nextMap[catId] = Math.round(val * 100) / 100;
                }
                store.updateSettings({
                  ...app.settings,
                  categoryCommissions: nextMap,
                });
                setCatRate("");
                toast.success("Комісію для категорії оновлено");
              }}
            >
              <p className="text-sm font-semibold">Комісія для категорії</p>
              <Field label="Категорія житла">
                <select
                  className={inputClass}
                  value={catId}
                  onChange={(e) => setCatId(e.target.value as CategoryId)}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Ставка % (порожньо — скинути до базової)">
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={50}
                  placeholder={`Базова: ${app.settings.commissionPct}%`}
                  className={inputClass}
                  value={catRate}
                  onChange={(e) => setCatRate(e.target.value)}
                />
              </Field>
              <Button type="submit" size="sm" variant="outline">
                Застосувати для категорії
              </Button>
              {categoryOverrides.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1 text-xs">
                  {categoryOverrides.map(([cid, rate]) => (
                    <span key={cid} className="rounded-full bg-secondary px-2 py-0.5">
                      {CATEGORIES.find((c) => c.id === cid)?.label ?? cid}: {rate}%
                    </span>
                  ))}
                </div>
              )}
            </form>

            {/* Per-listing override */}
            <form
              className="space-y-3 rounded-lg border p-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!overrideListingId) return;
                try {
                  const val = overrideListingRate.trim() === "" ? null : Number(overrideListingRate);
                  store.updateListingCommissionOverride(overrideListingId, val);
                  setOverrideListingRate("");
                  toast.success(
                    val === null
                      ? "Індивідуальну комісію об'єкта скинуто"
                      : `Індивідуальну комісію об'єкта встановлено (${val}%)`,
                  );
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Не вдалося оновити комісію");
                }
              }}
            >
              <p className="text-sm font-semibold">Індивідуальна комісія об'єкта</p>
              <Field label="Об'єкт">
                <select
                  className={inputClass}
                  value={overrideListingId}
                  onChange={(e) => setOverrideListingId(e.target.value)}
                >
                  {app.listings.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title} ({resolveEffectiveCommissionPct(app.settings, l)}%)
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Ставка % (порожньо — скинути)">
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={50}
                  placeholder="Напр., 8"
                  className={inputClass}
                  value={overrideListingRate}
                  onChange={(e) => setOverrideListingRate(e.target.value)}
                />
              </Field>
              <Button type="submit" size="sm" variant="outline">
                Застосувати для об'єкта
              </Button>
              {listingOverrides.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1 text-xs">
                  {listingOverrides.map((l) => (
                    <span key={l.id} className="rounded-full bg-secondary px-2 py-0.5">
                      {l.title}: {l.commissionOverridePct}%
                    </span>
                  ))}
                </div>
              )}
            </form>
          </div>
        </Panel>
      </div>

      <div className="mb-6">
        <Panel title="Запити власників на виплату">
          {filteredPayouts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Запитів на виплату за обраними фільтрами немає.
            </p>
          ) : (
            <DataTable<PayoutRequest>
              rows={filteredPayouts}
              getId={(r) => r.id}
              search={(r) => `${r.id} ${r.hostName} ${r.destination} ${r.transferRef}`}
              filters={[
                {
                  key: "status",
                  label: "Статус",
                  get: (r) => r.status,
                  options: [
                    { value: "requested", label: "Запит створено" },
                    { value: "approved", label: "Схвалено" },
                    { value: "processing", label: "В обробці" },
                    { value: "paid", label: "Виплачено" },
                    { value: "rejected", label: "Відхилено" },
                  ],
                },
              ]}
              columns={[
                {
                  key: "id",
                  header: "Запит",
                  cell: (r) => (
                    <div>
                      <p className="font-mono text-xs font-medium">{r.id}</p>
                      <p className="text-xs text-muted-foreground">
                        {r.hostName} · {fmtDateTime(r.requestedAt)}
                      </p>
                    </div>
                  ),
                },
                {
                  key: "dest",
                  header: "Реквізити",
                  cell: (r) => (
                    <div className="text-xs">
                      <p className="font-medium">{r.recipientName}</p>
                      <p className="font-mono text-muted-foreground">
                        {r.method.toUpperCase()}: {r.destination}
                        {r.okpo ? ` · ЄДРПОУ/ІПН ${r.okpo}` : ""}
                      </p>
                    </div>
                  ),
                },
                {
                  key: "amount",
                  header: "Сума",
                  sort: (r) => r.amount,
                  cell: (r) => money(r.amount, r.currency),
                },
                {
                  key: "status",
                  header: "Статус",
                  cell: (r) => (
                    <div className="text-xs">
                      <p className="font-medium">
                        {
                          {
                            requested: "Запит створено",
                            approved: "Схвалено",
                            processing: "В обробці",
                            paid: "Виплачено",
                            rejected: "Відхилено",
                          }[r.status]
                        }
                      </p>
                      {r.transferRef && (
                        <p className="font-mono text-emerald-700 dark:text-emerald-300">
                          Ref: {r.transferRef}
                        </p>
                      )}
                    </div>
                  ),
                },
                {
                  key: "actions",
                  header: "Дії",
                  cell: (r) => (
                    <div className="flex flex-wrap gap-1">
                      {r.status === "requested" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            store.processPayoutRequest(r.id, "approved", {
                              note: "Реквізити перевірено адміністратором",
                            });
                            toast.success(`Запит ${r.id} схвалено`);
                          }}
                        >
                          Схвалити
                        </Button>
                      )}
                      {(r.status === "requested" ||
                        r.status === "approved" ||
                        r.status === "processing") && (
                        <>
                          <Button size="sm" onClick={() => void handleConfirmPayout(r)}>
                            Провести виплату
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setAction({
                                title: `Відхилити запит ${r.id}?`,
                                description: `${r.hostName} — ${money(r.amount, r.currency)}`,
                                confirmLabel: "Відхилити",
                                reasonLabel: "Причина відхилення",
                                destructive: true,
                                onConfirm: (reason) => {
                                  store.processPayoutRequest(r.id, "rejected", { note: reason });
                                  toast.success(`Запит ${r.id} відхилено`);
                                },
                              })
                            }
                          >
                            Відхилити
                          </Button>
                        </>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          )}
        </Panel>
      </div>

      <h2 className="mb-3 font-semibold">Журнал платежів, комісій та повернень</h2>
      <DataTable<Payment>
        rows={filteredPayments}
        getId={(p) => p.id}
        search={(p) => `${p.id} ${p.bookingId} ${p.party} ${p.orderId ?? ""}`}
        filters={[
          {
            key: "type",
            label: "Тип",
            get: (p) => p.type,
            options: [
              { value: "payment", label: "Оплата" },
              { value: "commission", label: "Комісія" },
              { value: "payout", label: "Виплата" },
              { value: "refund", label: "Повернення" },
            ],
          },
          {
            key: "lane",
            label: "Режим",
            get: (p) => (p.isTest ? "test" : "live"),
            options: [
              { value: "live", label: "LIVE" },
              { value: "test", label: "TEST MODE" },
            ],
          },
          {
            key: "status",
            label: "Статус",
            get: (p) => p.status,
            options: [
              { value: "pending", label: "Очікує" },
              { value: "success", label: "Виконано" },
              { value: "failed", label: "Невдало" },
            ],
          },
        ]}
        columns={[
          {
            key: "id",
            header: "Операція",
            cell: (p) => (
              <span>
                <span className="font-mono text-xs">{p.id}</span>
                {p.isTest && (
                  <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                    TEST
                  </span>
                )}
                {p.mode && (
                  <span className="ml-1.5 rounded bg-secondary px-1.5 py-0.5 text-[10px] uppercase">
                    {p.mode}
                  </span>
                )}
                <br />
                <span className="text-xs text-muted-foreground">
                  {p.bookingId} · {p.party}
                </span>
              </span>
            ),
          },
          {
            key: "type",
            header: "Тип",
            cell: (p) =>
              ({ payment: "Оплата", commission: "Комісія", refund: "Повернення", payout: "Виплата" })[
                p.type
              ],
          },
          {
            key: "amount",
            header: "Сума",
            sort: (p) => p.amount,
            cell: (p) => money(p.amount, p.currency),
          },
          {
            key: "status",
            header: "Статус",
            cell: (p) => ({ pending: "Очікує", success: "Виконано", failed: "Невдало" })[p.status],
          },
          {
            key: "action",
            header: "Дії",
            cell: (p) => {
              const booking = bookingById.get(p.bookingId);
              const canRefund =
                p.type === "payment" &&
                p.status === "success" &&
                booking &&
                booking.paymentStatus !== "refunded" &&
                Math.max(0, booking.total - (booking.refundAmount ?? 0)) > 0;
              return (
                <div className="flex flex-wrap gap-1">
                  {p.status === "pending" && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => store.setPaymentStatus(p.id, "success")}
                      >
                        Виконано
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => store.setPaymentStatus(p.id, "failed")}
                      >
                        Невдало
                      </Button>
                    </>
                  )}
                  {canRefund && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openRefundDialog(p.bookingId)}
                    >
                      Повернення
                    </Button>
                  )}
                </div>
              );
            },
          },
        ]}
      />

      {/* Full / Partial Refund Dialog */}
      <Dialog open={!!refundTargetBooking} onOpenChange={(o) => !o && setRefundBookingId("")}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>Повернення коштів через WebFP</DialogTitle>
          <DialogDescription>
            Повне або часткове повернення за бронюванням {refundTargetBooking?.id}. Операція
            підтверджується лише після відповіді платіжного шлюзу.
          </DialogDescription>
          {refundTargetBooking && (
            <form className="space-y-3" onSubmit={(e) => void handleRefundSubmit(e)}>
              <div className="rounded-lg bg-muted p-3 text-xs space-y-1">
                <p>
                  Оплачено: <strong>{money(refundTargetBooking.total, refundTargetBooking.currency ?? "UAH")}</strong>
                </p>
                <p>
                  Вже повернено:{" "}
                  <strong>
                    {money(refundTargetBooking.refundAmount ?? 0, refundTargetBooking.currency ?? "UAH")}
                  </strong>
                </p>
                <p>
                  Доступно до повернення:{" "}
                  <strong>{money(refundRemaining, refundTargetBooking.currency ?? "UAH")}</strong>
                </p>
              </div>
              <Field label={`Сума повернення (${refundTargetBooking.currency ?? "UAH"})`}>
                <input
                  type="number"
                  required
                  min={1}
                  max={refundRemaining}
                  className={inputClass}
                  value={refundAmountInput}
                  onChange={(e) => setRefundAmountInput(e.target.value)}
                />
              </Field>
              <Field label="Причина повернення">
                <input
                  required
                  className={inputClass}
                  placeholder="Напр., часткова компенсація або скасування за запитом гостя"
                  value={refundReasonInput}
                  onChange={(e) => setRefundReasonInput(e.target.value)}
                />
              </Field>
              {Number(refundAmountInput) < refundRemaining && (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={refundCancelBooking}
                    onChange={(e) => setRefundCancelBooking(e.target.checked)}
                  />
                  Скасувати бронювання та звільнити дати
                </label>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={refundSubmitting}
                  onClick={() => setRefundBookingId("")}
                >
                  Скасувати
                </Button>
                <Button type="submit" disabled={refundSubmitting}>
                  {refundSubmitting ? "Обробка..." : "Підтвердити повернення"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog action={action} onClose={() => setAction(null)} />
    </>
  );
}

export function ControlReviews(){const app=store.useApp();const [action,setAction]=useState<PendingAction|null>(null);const act=(r:Review,a:'hide'|'restore'|'dismiss')=>setAction({title:a==='hide'?'Приховати відгук?':a==='restore'?'Відновити відгук?':'Відхилити скаргу?',description:r.text,confirmLabel:'Підтвердити',...(a==='hide'?{reasonLabel:'Причина приховування'}:{}),onConfirm:n=>store.moderateReview(r.id,a,n)});return <><PageHeader title="Відгуки та скарги"/><DataTable<Review> rows={app.reviews} getId={r=>r.id} search={r=>r.text+' '+r.complaint} filters={[{key:'status',label:'Статус',get:r=>r.status,options:[{value:'published',label:'Опубліковані'},{value:'flagged',label:'Зі скаргою'},{value:'hidden',label:'Приховані'}]}]} columns={[{key:'text',header:'Відгук',cell:r=><div className="max-w-lg"><p>{r.rating} ★ · {app.users.find(u=>u.id===r.authorId||(r.authorUid&&u.uid===r.authorUid))?.name}</p><p>{r.text}</p><p className="text-xs text-muted-foreground">{app.listings.find(l=>l.id===r.listingId)?.title}</p>{r.complaint&&<p className="mt-1 text-destructive">Скарга: {r.complaint}</p>}{r.hiddenReason&&<p className="text-muted-foreground">Причина: {r.hiddenReason}</p>}</div>},{key:'status',header:'Статус',cell:r=>({published:'Опубліковано',flagged:'Скарга',hidden:'Приховано'})[r.status]},{key:'actions',header:'Дії',cell:r=><div className="flex flex-wrap gap-1"><Button variant="outline" size="sm" onClick={()=>act(r,r.status==='hidden'?'restore':'hide')}>{r.status==='hidden'?'Відновити':'Приховати'}</Button>{r.status==='flagged'&&<Button variant="outline" size="sm" onClick={()=>act(r,'dismiss')}>Відхилити скаргу</Button>}</div>}]}/><ConfirmDialog action={action} onClose={()=>setAction(null)}/></>}

export function ControlSupport(){const app=store.useApp();const [id,setId]=useState(''),[text,setText]=useState('');const t=app.tickets.find(t=>t.id===id);return <><PageHeader title="Підтримка"/><DataTable<Ticket> rows={app.tickets} getId={t=>t.id} search={t=>t.subject+' '+t.id} filters={[{key:'status',label:'Статус',get:t=>t.status,options:[{value:'open',label:'Відкрито'},{value:'in_progress',label:'В роботі'},{value:'resolved',label:'Вирішено'}]}]} columns={[{key:'subject',header:'Звернення',cell:t=><span>{t.subject}<br/><span className="text-xs text-muted-foreground">{t.id} · {app.users.find(u=>u.id===t.userId||(t.userUid&&u.uid===t.userUid))?.name}</span></span>},{key:'status',header:'Статус',cell:t=>({open:'Відкрито',in_progress:'В роботі',resolved:'Вирішено'})[t.status]},{key:'action',header:'',cell:t=><Button variant="outline" size="sm" onClick={()=>{setId(t.id);setText('')}}>Відкрити</Button>}]}/><Dialog open={!!t} onOpenChange={o=>!o&&setId('')}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogTitle>{t?.subject}</DialogTitle><DialogDescription>Листування зі службою підтримки</DialogDescription>{t&&<><select aria-label="Статус звернення" className={inputClass} value={t.status} onChange={e=>store.setTicketStatus(t.id,e.target.value as Ticket['status'])}><option value="open">Відкрито</option><option value="in_progress">В роботі</option><option value="resolved">Вирішено</option></select>{t.messages.map((m,i)=><div key={i} className="rounded-md bg-muted p-3 text-sm"><p className="font-semibold">{m.from==='support'?'Підтримка':'Користувач'} · {fmtDateTime(m.at)}</p><p className="whitespace-pre-wrap break-words">{m.text}</p></div>)}<form className="space-y-2" onSubmit={e=>{e.preventDefault();if(text.trim()){store.replyTicket(t.id,text.trim());setText('');toast.success('Відповідь надіслано')}}}><Field label="Відповідь підтримки"><textarea required className={`${inputClass} h-24 py-2`} value={text} onChange={e=>setText(e.target.value)}/></Field><Button type="submit" disabled={!text.trim()}>Надіслати</Button></form></>}</DialogContent></Dialog></>}

export function ControlCategories(){const app=store.useApp();return <><PageHeader title="Категорії"/><div className="divide-y border-y">{CATEGORIES.map(c=><label key={c.id} className="flex items-center justify-between gap-3 py-4"><span><span className="block font-medium">{c.label}</span><span className="text-sm text-muted-foreground">{app.listings.filter(l=>l.category===c.id).length} об’єктів</span></span><input type="checkbox" aria-label={c.label} checked={!app.disabledCategories.includes(c.id)} onChange={()=>store.toggleCategory(c.id,c.label)} className="size-5 accent-primary"/></label>)}</div></>}

export function ControlRegions(){const app=store.useApp();const [name,setName]=useState(''),[city,setCity]=useState(''),[id,setId]=useState(app.regions[0]?.id??'');return <><PageHeader title="Регіони та міста"/><form className="mb-4 flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();const n=name.trim();if(app.regions.some(r=>r.name.toLowerCase()===n.toLowerCase())){toast.error('Така область вже існує');return}if(n){store.addRegion(n);setName('')}}}><input required aria-label="Нова область" value={name} onChange={e=>setName(e.target.value)} className={`${inputClass} sm:max-w-xs`} placeholder="Нова область"/><Button type="submit">Додати область</Button></form><form className="mb-5 flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();if(id&&city.trim()){store.addCity(id,city.trim());setCity('')}}}><select aria-label="Область для міста" value={id} onChange={e=>setId(e.target.value)} className={`${inputClass} sm:max-w-xs`}>{app.regions.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select><input required aria-label="Нове місто" value={city} onChange={e=>setCity(e.target.value)} className={`${inputClass} sm:max-w-xs`} placeholder="Нове місто"/><Button type="submit">Додати місто</Button></form><div className="divide-y border-y">{app.regions.map(r=><div key={r.id} className="py-4"><label className="flex justify-between gap-3 font-medium">{r.name}<input type="checkbox" aria-label={r.name} checked={r.enabled} onChange={()=>store.toggleRegion(r.id)} className="size-5 accent-primary"/></label><div className="mt-2 flex flex-wrap gap-2">{r.cities.map(c=><Button key={c} variant="outline" size="sm" title="Видалити місто" onClick={()=>store.removeCity(r.id,c)}>{c} ×</Button>)}</div></div>)}</div></>}

export function ControlSettings() {
  const app = store.useApp();
  const [s, setS] = useState<Settings>(app.settings);
  const [modesBusy, setModesBusy] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [action, setAction] = useState<PendingAction | null>(null);

  useEffect(() => {
    setS(app.settings);
  }, [app.settings]);

  const patch = (p: Partial<Settings>) => setS((v) => ({ ...v, ...p }));
  const numeric: [keyof Settings, string, number, number][] = [
    ["commissionPct", "Комісія ROVVELA, %", 0, 50],
    ["providerFeePct", "Комісія провайдера, %", 0, 15],
    ["minPhotos", "Мінімум фото", 0, 20],
    ["maxPhotos", "Максимум фото", 1, 20],
    ["minDescription", "Мінімум символів опису", 10, 2000],
    ["moderationSlaHours", "Термін модерації, год", 1, 168],
  ];
  const toggles: [keyof Settings, string][] = [
    ["autoFlagComplaints", "Позначати скарги"],
    ["notifyNewListing", "Нові об’єкти"],
    ["notifyComplaint", "Скарги"],
    ["notifyPayout", "Виплати"],
    ["notifyDigest", "Підсумки"],
  ];

  const testBookingsCount = app.bookings.filter((b) => b.isTest).length;
  const testPaymentsCount = app.payments.filter((p) => p.isTest).length;
  const testListingsCount = app.listings.filter((l) => l.isTest).length;

  const saveModes = async () => {
    setModesBusy(true);
    try {
      const payload = {
        showDemoListings: s.showDemoListings !== false,
        testModeEnabled: s.testModeEnabled !== false,
        livePaymentsEnabled: s.livePaymentsEnabled === true,
      };
      await updatePlatformModesRemote(payload);
      store.updateSettings(payload);
      toast.success("Режими платформи оновлено");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не вдалося оновити режими платформи");
    } finally {
      setModesBusy(false);
    }
  };

  const requestCleanup = () => {
    setAction({
      title: "Очистити всі тестові дані (TEST)?",
      description: `Буде видалено лише записи з міткою TEST (бронювань: ${testBookingsCount}, платежів: ${testPaymentsCount}, тестових об’єктів: ${testListingsCount}). Реальні LIVE-дані та демонстраційні оголошення залишаться недоторканими.`,
      confirmLabel: "Очистити TEST-дані",
      destructive: true,
      onConfirm: () => {
        setCleanupBusy(true);
        void cleanupTestDataRemote()
          .then(async (res) => {
            store.applyLocalTestDataCleanup();
            await store.refreshFromSupabase();
            const d = res.deleted;
            toast.success(
              `Очищено TEST-дані: бронювань ${d.bookings}, платежів ${d.payments}, транзакцій ${d.payment_transactions}, оголошень ${d.listings}. LIVE та DEMO не змінено.`,
            );
          })
          .catch((err) => {
            toast.error(err instanceof Error ? err.message : "Не вдалося очистити тестові дані");
          })
          .finally(() => setCleanupBusy(false));
      },
    });
  };

  return (
    <>
      <PageHeader title="Налаштування платформи" />
      <Panel
        title="Режими платформи (DEMO / TEST / LIVE) та очищення тестів"
        className="mb-6 max-w-3xl"
      >
        <div className="space-y-3 text-sm">
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={s.showDemoListings !== false}
              onChange={(e) => patch({ showDemoListings: e.target.checked })}
              className="mt-0.5 size-4 accent-primary"
            />
            <span>
              <strong>Показувати демонстраційні оголошення (DEMO)</strong>
              <span className="block text-xs text-muted-foreground">
                Вітрина з демонстраційними об’єктами на карті та в каталозі (заборонено для реальних
                бронювань і оплат).
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={s.testModeEnabled !== false}
              onChange={(e) => patch({ testModeEnabled: e.target.checked })}
              className="mt-0.5 size-4 accent-primary"
            />
            <span>
              <strong>Тестовий режим (TEST MODE)</strong>
              <span className="block text-xs text-muted-foreground">
                Дозволяє адміністраторам і призначеним тестувальникам перевіряти бронювання та
                тестові платежі без реальних списань і без впливу на LIVE-дані.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={s.livePaymentsEnabled === true}
              onChange={(e) => patch({ livePaymentsEnabled: e.target.checked })}
              className="mt-0.5 size-4 accent-primary"
            />
            <span>
              <strong>Реальні списання WebFP (LIVE)</strong>
              <span className="block text-xs text-muted-foreground">
                Вимкнено за замовчуванням для безпеки. Вмикайте лише після повного завершення
                перевірок і підключення бойового мерчанта WayForPay.
              </span>
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button type="button" disabled={modesBusy} onClick={() => void saveModes()}>
              {modesBusy ? "Збереження..." : "Зберегти режими"}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={cleanupBusy}
              onClick={requestCleanup}
            >
              {cleanupBusy ? "Очищення..." : "Очистити тестові дані (TEST)"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Зараз у TEST-контурі: бронювань — {testBookingsCount}, платежів — {testPaymentsCount},
            тестових об’єктів — {testListingsCount}. Очищення видаляє лише TEST-записи та не торкається
            LIVE-даних і DEMO-вітрини.
          </p>
        </div>
      </Panel>
      <form
        className="grid max-w-3xl gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (s.minPhotos > s.maxPhotos) {
            toast.error("Мінімум фото не може перевищувати максимум");
            return;
          }
          store.updateSettings(s);
          toast.success("Налаштування збережено");
        }}
      >
        <Field label="Назва платформи">
          <input
            required
            value={s.platformName}
            onChange={(e) => patch({ platformName: e.target.value })}
            className={inputClass}
          />
        </Field>
        <Field label="Email підтримки">
          <input
            required
            type="email"
            value={s.supportEmail}
            onChange={(e) => patch({ supportEmail: e.target.value })}
            className={inputClass}
          />
        </Field>
        <Field label="Валюта">
          <select
            value={s.defaultCurrency}
            onChange={(e) => patch({ defaultCurrency: e.target.value as Settings["defaultCurrency"] })}
            className={inputClass}
          >
            <option>UAH</option>
            <option>EUR</option>
            <option>USD</option>
          </select>
        </Field>
        {numeric.map(([k, label, min, max]) => (
          <Field key={k} label={label}>
            <input
              required
              type="number"
              min={min}
              max={max}
              step={k === "commissionPct" || k === "providerFeePct" ? 0.1 : 1}
              value={Number(s[k] ?? (k === "providerFeePct" ? 2 : 0))}
              onChange={(e) => patch({ [k]: Number(e.target.value) })}
              className={inputClass}
            />
          </Field>
        ))}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={Boolean(s.premoderation)}
            onChange={(e) => patch({ premoderation: e.target.checked })}
            className="size-4 accent-primary"
          />
          Обов’язкова ручна премодерація (якщо вимкнено — діє автопублікація з перевіркою безпеки)
        </label>
        {toggles.map(([k, label]) => (
          <label key={k} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(s[k])}
              onChange={(e) => patch({ [k]: e.target.checked })}
              className="size-4 accent-primary"
            />
            {label}
          </label>
        ))}

        <div className="mt-2 space-y-3 rounded-xl border bg-card p-4 sm:col-span-2">
          <div>
            <p className="text-sm font-semibold">Юридичні реквізити оператора ROVVELA (необов'язково)</p>
            <p className="text-xs text-muted-foreground">
              За замовчуванням поля порожні. Заповніть їх після реєстрації юридичної особи або ФОП — дані автоматично відображатимуться в усіх юридичних документах платформи.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Найменування оператора / ФОП або ТОВ">
              <input
                value={s.operatorLegalName ?? ""}
                onChange={(e) => patch({ operatorLegalName: e.target.value })}
                placeholder="Не заповнено"
                className={inputClass}
              />
            </Field>
            <Field label="Організаційно-правовий статус">
              <input
                value={s.operatorStatus ?? ""}
                onChange={(e) => patch({ operatorStatus: e.target.value })}
                placeholder="Наприклад: ФОП або ТОВ"
                className={inputClass}
              />
            </Field>
            <Field label="Код ЄДРПОУ / РНОКПП">
              <input
                value={s.operatorEdrpou ?? ""}
                onChange={(e) => patch({ operatorEdrpou: e.target.value })}
                placeholder="Не заповнено"
                className={inputClass}
              />
            </Field>
            <Field label="Контактний email для юридичних звернень">
              <input
                type="email"
                value={s.operatorContactEmail ?? ""}
                onChange={(e) => patch({ operatorContactEmail: e.target.value })}
                placeholder="Не заповнено"
                className={inputClass}
              />
            </Field>
            <Field label="Юридична адреса" className="sm:col-span-2">
              <input
                value={s.operatorAddress ?? ""}
                onChange={(e) => patch({ operatorAddress: e.target.value })}
                placeholder="Не заповнено"
                className={inputClass}
              />
            </Field>
          </div>
        </div>

        <div className="sm:col-span-2">
          <Button type="submit">Зберегти налаштування</Button>
        </div>
      </form>
      <ConfirmDialog action={action} onClose={() => setAction(null)} />
    </>
  );
}

export function ControlNotifications() {
  const app = store.useApp();
  const rows = app.notifications ?? [];
  const emailStatusLabel = (status: string) =>
    ({
      sent: "Email надіслано",
      queued_unconfigured: "В кабінеті · Email не налаштовано",
      failed: "В кабінеті · Помилка email",
      not_applicable: "Лише в кабінеті",
    })[status] ?? status;

  return (
    <>
      <PageHeader
        title="Сповіщення платформи"
        description="Єдиний журнал внутрішніх та email-сповіщень для мандрівників, власників і адміністраторів."
      />
      <DataTable
        rows={rows}
        getId={(n) => n.id}
        search={(n) => `${n.title} ${n.body} ${n.event} ${n.emailTo ?? ""}`}
        filters={[
          {
            key: "role",
            label: "Роль",
            get: (n) => n.role,
            options: [
              { value: "traveler", label: "Мандрівник" },
              { value: "host", label: "Власник" },
              { value: "admin", label: "Адміністратор" },
            ],
          },
          {
            key: "emailStatus",
            label: "Доставка",
            get: (n) => n.emailStatus,
            options: [
              { value: "sent", label: "Email надіслано" },
              { value: "queued_unconfigured", label: "Email не підключено" },
              { value: "failed", label: "Помилка email" },
              { value: "not_applicable", label: "Лише в кабінеті" },
            ],
          },
        ]}
        columns={[
          { key: "at", header: "Час", sort: (n) => n.createdAt, cell: (n) => fmtDateTime(n.createdAt) },
          {
            key: "title",
            header: "Подія",
            cell: (n) => (
              <div className="max-w-md">
                <p className="font-medium">{n.title}</p>
                <p className="text-xs text-muted-foreground">{n.body}</p>
              </div>
            ),
          },
          {
            key: "recipient",
            header: "Отримувач",
            cell: (n) => {
              const user = app.users.find((u) => u.id === n.userId || (n.userUid && u.uid === n.userUid));
              return (
                <span>
                  {user?.name ?? n.emailTo ?? n.userId}
                  <br />
                  <span className="text-xs text-muted-foreground">{ROLE_LABELS[n.role]}</span>
                </span>
              );
            },
          },
          { key: "delivery", header: "Канал", cell: (n) => emailStatusLabel(n.emailStatus) },
          { key: "read", header: "Статус", cell: (n) => (n.read ? "Прочитано" : "Нове") },
        ]}
      />
      {!rows.length && (
        <Empty
          title="Сповіщень ще немає"
          text="Сповіщення створюються автоматично під час реєстрації, бронювання, оплати, скасування, модерації та оновлення юридичних документів."
        />
      )}
    </>
  );
}

export function ControlAudit(){const app=store.useApp();return <><PageHeader title="Журнал дій"/><DataTable rows={app.audit} getId={r=>r.id} search={r=>r.actor+' '+r.action+' '+r.target} filters={[{key:'result',label:'Результат',get:r=>r.result,options:[{value:'success',label:'Успішно'},{value:'denied',label:'Відмовлено'}]}]} columns={[{key:'at',header:'Час',sort:r=>r.at,cell:r=>fmtDateTime(r.at)},{key:'actor',header:'Хто',cell:r=>r.actor},{key:'action',header:'Дія',cell:r=>r.action},{key:'target',header:'Об’єкт',cell:r=>r.target},{key:'result',header:'Результат',cell:r=>r.result==='success'?'Успішно':'Відмовлено'}]}/>{!app.audit.length&&<Empty title="Дій ще немає"/>}</>}
