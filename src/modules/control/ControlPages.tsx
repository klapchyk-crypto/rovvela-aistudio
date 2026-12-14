import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import {
  cleanupTestDataRemote,
  fetchIntegrationsStatus,
  setUserTesterRemote,
  triggerAutomationRunRemote,
  updatePlatformModesRemote,
  type IntegrationStatusResponse,
} from '@/lib/commercial-client';
import {
  CATEGORIES,
  STATUS_LABELS,
  ROLE_LABELS,
  BOOKING_LABELS,
  AMENITY_LABELS,
  COMMISSION_STATUS_LABELS,
  DIRECT_PAYMENT_METHOD_LABELS,
  HOST_PAYMENT_STATUS_LABELS,
} from '../shared/catalog';
import { addDays, fmtDate, money, fmtDateTime, MONTHS_FULL, toISODate } from '../shared/format';
import {
  buildFinancialReportCsv,
  calcControlCommissionMetrics,
  calcHostCommissionSummary,
  resolveEffectiveCommissionPct,
} from '../shared/pricing';
import * as store from '../shared/store';
import { DECISIONS, type Decision } from '../shared/rules';
import type {
  CategoryId,
  CommissionEntry,
  Listing,
  User,
  Booking,
  Payment,
  PayoutRequest,
  Review,
  Ticket,
  Settings,
} from '../shared/types';
import { DataTable } from '../shared/ui/data-table';
import { ConfirmDialog, type PendingAction } from '../shared/ui/confirm';
import { TrendChart } from '../shared/ui/charts';
import {
  PageHeader,
  StatCard,
  ListingStatusPill,
  BookingStatusPill,
  CommissionStatusPill,
  Field,
  inputClass,
  KV,
  Empty,
  Panel,
} from '../shared/ui/primitives';

export function ControlOverview() {
  const app = store.useApp();
  const activeBookings = app.bookings.filter(
    (b) => b.status !== "cancelled" && b.status !== "rejected" && b.status !== "no_show" && !b.isTest,
  );
  const totalViews = app.listings.reduce((s, l) => s + l.views, 0);
  const conversion = totalViews > 0 ? ((app.bookings.length / totalViews) * 100).toFixed(2) : "0.00";
  const commMetrics = calcControlCommissionMetrics(
    app.bookings,
    app.commissionEntries ?? [],
    app.commissionPayments ?? [],
  );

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
        description="Реальні показники ROVVELA NEXT: об'єкти, бронювання, підтвердження проживань та комісія власників."
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Об'єкти" value={app.listings.length} />
        <StatCard
          label="На модерації"
          value={app.listings.filter((l) => l.status === "moderation").length}
        />
        <StatCard label="Користувачі" value={app.users.length} />
        <StatCard
          label="Бронювання"
          value={app.bookings.length}
          hint={`Конверсія: ${conversion}% · Спірні: ${commMetrics.disputedBookingsCount}`}
        />
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Button variant="outline" asChild>
          <Link to="/control/moderation">Перевірити об'єкти</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/control/payments">Борг по комісії: {money(commMetrics.totalDebt)}</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/control/bookings">Спірні бронювання: {commMetrics.disputedBookingsCount}</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/control/support">
            Відкриті звернення: {app.tickets.filter((t) => t.status !== "resolved").length}
          </Link>
        </Button>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Нараховано комісій"
          value={money(commMetrics.totalAccrued)}
          hint="Лише за завершені проживання"
        />
        <StatCard
          label="Отримано комісій"
          value={money(commMetrics.totalReceived)}
          hint="Підтверджені перекази власників"
        />
        <StatCard
          label="Поточний борг власників"
          value={money(commMetrics.totalDebt)}
          hint={`Прострочено: ${money(commMetrics.totalOverdue)}`}
        />
        <StatCard
          label="Активні оголошення"
          value={app.listings.filter((l) => l.status === "published").length}
          hint={`Власників: ${app.users.filter((u) => u.role === "host").length} · Мандрівників: ${app.users.filter((u) => u.role === "traveler").length}`}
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
 return <><PageHeader title={moderationOnly?'Модерація та перевірка безпеки':'Усі об’єкти'} description={moderationOnly?'Підозрілі оголошення, черга перевірки та об’єкти зі скаргами користувачів.':'Усі оголошення, постмодерація, скарги та історія рішень.'}/><DataTable<Listing> rows={app.listings.filter(l=>!moderationOnly||isSuspiciousOrFlagged(l))} getId={l=>l.id} search={l=>l.title+' '+l.city+' '+(findHost(l)?.name??'')} searchPlaceholder="Пошук об’єктів" filters={[{key:'status',label:'Статус',get:l=>l.status,options:Object.entries(STATUS_LABELS).map(([value,label])=>({value,label}))},{key:'attention',label:'Безпека',get:l=>isSuspiciousOrFlagged(l)?'flagged':'clean',options:[{value:'flagged',label:'Підозрілі або зі скаргами'},{value:'clean',label:'Без зауважень'}]},{key:'category',label:'Категорія',get:l=>l.category,options:CATEGORIES.map(c=>({value:c.id,label:c.label}))},{key:'region',label:'Область',get:l=>l.region,options:app.regions.map(r=>({value:r.id,label:r.name}))}]} columns={[{key:'title',header:'Об’єкт',sort:l=>l.title,cell:l=>{const complaintsCount=getComplaints(l).length;return <div className="max-w-64"><p className="font-medium">{l.title}</p><span className="text-xs text-muted-foreground">{l.city} · {findHost(l)?.name}</span>{complaintsCount>0&&<p className="mt-0.5 text-xs font-medium text-destructive">Скарг: {complaintsCount}</p>}</div>}},{key:'status',header:'Статус',cell:l=><ListingStatusPill status={l.status}/>},{key:'price',header:'Ціна',sort:l=>l.price,cell:l=>money(l.price,l.currency),wide:true},{key:'actions',header:'Перевірка',cell:l=><Button variant="outline" size="sm" onClick={()=>{setId(l.id);setEditing(false)}}>Відкрити</Button>}]}/> <Dialog open={!!listing} onOpenChange={o=>!o&&setId('')}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl"><DialogTitle>{listing?.title}</DialogTitle><DialogDescription>Дані об’єкта, скарги та рішення адміністратора</DialogDescription>{listing&&<>{editing?<ListingEditor key={listing.id} listing={listing} onClose={()=>setEditing(false)}/>:<><div className="flex gap-2 overflow-x-auto">{listing.photos.map((p,i)=><img key={i} src={p} alt={`Фото ${i+1}`} loading="lazy" decoding="async" className="h-32 w-44 shrink-0 rounded-md object-cover"/>)}</div><ListingStatusPill status={listing.status}/><p className="whitespace-pre-line text-sm">{listing.description}</p><KV k="Адреса">{listing.address}, {listing.city}</KV><KV k="Координати">{listing.lat}, {listing.lng}</KV><KV k="Гості / ціна">{listing.guests} / {money(listing.price,listing.currency)}</KV><KV k="Зручності">{listing.amenities.map(a=>AMENITY_LABELS[a]??a).join(', ')}</KV><KV k="Умови">Мінімум {listing.minNights} ночей · {listing.checkIn}–{listing.checkOut}</KV>{listing.moderationNote&&<p className="text-sm text-destructive">{listing.moderationNote}</p>}{listingComplaints.length>0&&<div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3"><p className="text-sm font-semibold text-destructive">Скарги користувачів ({listingComplaints.length})</p>{listingComplaints.map(c=><div key={c.id} className="border-t border-destructive/20 pt-2 text-xs first:border-0 first:pt-0"><p className="font-medium">{c.source} · {fmtDateTime(c.at)}</p><p className="mt-0.5 text-foreground/85">{c.text}</p></div>)}</div>}<div className="flex flex-wrap gap-2">{(listing.status==='moderation'||listing.status==='needs_fixes'||listing.status==='rejected')&&(['approve','fixes','reject'] as const).map(d=><Button key={d} variant={d==='approve'?'default':'outline'} onClick={()=>decide(listing,d)}>{DECISIONS[d].label}</Button>)}{listing.status==='published'&&<Button variant="outline" onClick={()=>decide(listing,'pause')}>Призупинити публікацію</Button>}{listing.status!=='blocked'&&<Button variant="destructive" onClick={()=>decide(listing,'block')}>Заблокувати</Button>}{(listing.status==='paused'||listing.status==='blocked')&&<Button onClick={()=>decide(listing,'restore')}>Відновити публікацію</Button>}<Button variant="outline" onClick={()=>setEditing(true)}>Редагувати дані</Button><Button variant="ghost" className="text-destructive hover:text-destructive" onClick={()=>{const hasActiveRealBooking=!listing.isDemo&&app.bookings.some(b=>b.listingId===listing.id&&!b.isTest&&(b.status==='pending'||b.status==='confirmed'||b.status==='checked_in'||b.status==='awaiting_stay_confirmation'));if(hasActiveRealBooking){toast.error('Неможливо видалити об’єкт із активними реальними бронюваннями');return}setAction({title:'Видалити об’єкт?',description:`«${listing.title}» буде видалено назавжди. Обліковий запис власника залишиться без змін.`,confirmLabel:'Видалити',destructive:true,onConfirm:()=>{void store.deleteListing(listing.id).then(()=>{setId('');toast.success('Об’єкт видалено')}).catch(err=>{toast.error(err instanceof Error?err.message:'Не вдалося видалити об’єкт')})}})}}>Видалити</Button></div><h3 className="font-semibold">Історія</h3>{listing.history.slice().reverse().map((h,i)=><div key={i} className="border-t py-2 text-sm"><p>{h.action} · {h.actor}</p><p className="text-xs text-muted-foreground">{fmtDateTime(h.at)} {h.note}</p></div>)}</>}</>}</DialogContent></Dialog><ConfirmDialog action={action} onClose={()=>setAction(null)}/></>;
}

export function ControlUsers() {
  const app = store.useApp();
  const [id, setId] = useState("");
  const [action, setAction] = useState<PendingAction | null>(null);
  const [testerBusy, setTesterBusy] = useState(false);
  const [hostRateInput, setHostRateInput] = useState("");
  const u = app.users.find((x) => x.id === id);

  useEffect(() => {
    if (u) {
      setHostRateInput(typeof u.commissionOverridePct === "number" ? String(u.commissionOverridePct) : "");
    }
  }, [u]);

  const getHostSummary = (target: User) => {
    const entries = (app.commissionEntries ?? []).filter(
      (c) => c.hostId === target.id || (target.uid && c.hostUid === target.uid),
    );
    const bookings = app.bookings.filter(
      (b) => b.hostId === target.id || (target.uid && b.hostUid === target.uid),
    );
    return calcHostCommissionSummary(bookings, entries);
  };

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
      <PageHeader
        title="Користувачі та власники"
        description="Керування ролями, індивідуальними комісіями власників, боргами, прийнятими угодами та обмеженням нових бронювань."
      />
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
            key: "restricted",
            label: "Обмеження бронювань",
            get: (x) => (x.newBookingsRestricted ? "yes" : "no"),
            options: [
              { value: "yes", label: "Нові бронювання обмежено" },
              { value: "no", label: "Без обмежень" },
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
                {x.newBookingsRestricted && (
                  <span className="ml-1.5 rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
                    ОБМЕЖЕНО
                  </span>
                )}
                <br />
                <span className="text-xs text-muted-foreground">{x.email}</span>
              </span>
            ),
          },
          { key: "role", header: "Роль", cell: (x) => ROLE_LABELS[x.role] },
          {
            key: "commission",
            header: "Комісія / Борг / Угода",
            cell: (x) => {
              if (x.role !== "host" && !x.hostTermsVersion) return "—";
              const hs = getHostSummary(x);
              return (
                <div className="text-xs">
                  <p>
                    Ставка:{" "}
                    <strong>
                      {typeof x.commissionOverridePct === "number"
                        ? `${x.commissionOverridePct}% (інд.)`
                        : `${app.settings.commissionPct}%`}
                    </strong>
                    {x.hostTermsVersion ? ` · Угода v${x.hostTermsVersion}` : " · Без угоди"}
                  </p>
                  {hs.currentDebt > 0 && (
                    <p className={hs.overdueDebt > 0 ? "text-destructive" : "text-muted-foreground"}>
                      Борг: {money(hs.currentDebt)}
                      {hs.overdueDebt > 0 ? ` (прострочено ${money(hs.overdueDebt)})` : ""}
                    </p>
                  )}
                </div>
              );
            },
          },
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
          {u && (() => {
            const hostSummary = getHostSummary(u);
            const isHost =
              u.role === "host" ||
              app.listings.some((l) => l.hostId === u.id || (u.uid && l.hostUid === u.uid));
            return (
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
                {isHost && (
                  <>
                    <KV k="Угода власника">
                      {u.hostTermsVersion
                        ? `v${u.hostTermsVersion}${u.hostTermsAcceptedAt ? ` (${fmtDateTime(u.hostTermsAcceptedAt)})` : ""}`
                        : "Не прийнято"}
                    </KV>
                    <KV k="Комісія / Борг">
                      {typeof u.commissionOverridePct === "number"
                        ? `${u.commissionOverridePct}% (індивідуальна)`
                        : `${app.settings.commissionPct}% (базова)`}{" "}
                      · Борг: {money(hostSummary.currentDebt)} · Прострочено:{" "}
                      {money(hostSummary.overdueDebt)}
                    </KV>
                    <KV k="Нові бронювання">
                      {u.newBookingsRestricted
                        ? `Обмежено (${u.restrictionReason || "прострочка комісії"})`
                        : "Дозволено"}
                    </KV>
                    <form
                      className="flex flex-wrap items-end gap-2 rounded-lg border bg-muted/40 p-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        try {
                          const parsed =
                            hostRateInput.trim() === "" ? null : Number(hostRateInput);
                          store.setHostCommissionOverride(u.id, parsed);
                          toast.success(
                            parsed === null
                              ? "Індивідуальну ставку власника скинуто (лише майбутні бронювання)"
                              : `Встановлено індивідуальну комісію ${parsed}% (лише майбутні бронювання)`,
                          );
                        } catch (err) {
                          toast.error(
                            err instanceof Error ? err.message : "Не вдалося оновити ставку",
                          );
                        }
                      }}
                    >
                      <Field label="Індивідуальна комісія власника, % (порожньо — скинути)">
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          max={50}
                          className={inputClass}
                          value={hostRateInput}
                          onChange={(e) => setHostRateInput(e.target.value)}
                          placeholder={`Базова: ${app.settings.commissionPct}%`}
                        />
                      </Field>
                      <Button type="submit" size="sm" variant="outline">
                        Зберегти ставку
                      </Button>
                    </form>
                  </>
                )}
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
                  {isHost && (
                    <Button
                      variant={u.newBookingsRestricted ? "default" : "outline"}
                      onClick={() =>
                        setAction({
                          title: u.newBookingsRestricted
                            ? "Відновити прийом нових бронювань?"
                            : "Обмежити прийом нових бронювань?",
                          description: u.newBookingsRestricted
                            ? `Власник ${u.name} знову зможе приймати нові бронювання.`
                            : `Нові бронювання для ${u.name} буде заблоковано. Вже підтверджені бронювання залишаться чинними і не скасовуються.`,
                          confirmLabel: u.newBookingsRestricted ? "Відновити" : "Обмежити",
                          ...(!u.newBookingsRestricted
                            ? { reasonLabel: "Причина обмеження (напр., прострочена комісія)" }
                            : {}),
                          onConfirm: (reason) => {
                            store.setHostBookingRestriction(
                              u.id,
                              !u.newBookingsRestricted,
                              reason || undefined,
                            );
                            toast.success(
                              u.newBookingsRestricted
                                ? "Обмеження нових бронювань знято"
                                : "Нові бронювання власника обмежено",
                            );
                          },
                        })
                      }
                    >
                      {u.newBookingsRestricted
                        ? "Відновити нові бронювання"
                        : "Обмежити нові бронювання"}
                    </Button>
                  )}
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
            );
          })()}
        </DialogContent>
      </Dialog>
      <ConfirmDialog action={action} onClose={() => setAction(null)} />
    </>
  );
}

export function ControlBookings() {
  const app = store.useApp();
  const [action, setAction] = useState<PendingAction | null>(null);
  const [disputeTarget, setDisputeTarget] = useState<Booking | null>(null);
  const [resolution, setResolution] = useState<"completed" | "no_show" | "cancelled">("completed");
  const [resolutionNote, setResolutionNote] = useState("");
  const [adjustedTotal, setAdjustedTotal] = useState("");
  const [automationBusy, setAutomationBusy] = useState(false);

  const runAutomationCheck = async () => {
    setAutomationBusy(true);
    try {
      const localRes = store.runStayAndCommissionAutomation();
      try {
        await triggerAutomationRunRemote();
      } catch {
        // Local check already executed; server cron sync is best-effort when DB admin keys are unset
      }
      toast.success(
        `Перевірку виконано: запитів підтвердження ${localRes.stayConfirmationRequested}, на перевірку ${localRes.escalatedToReview}, прострочено комісій ${localRes.markedOverdue}, нагадувань ${localRes.commissionReminders}`,
      );
    } finally {
      setAutomationBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Бронювання та спірні проживання"
        description="Автоматичні бронювання, перевірка фактичного проживання, вирішення спорів і запуск перевірки строків."
        actions={
          <Button
            type="button"
            variant="outline"
            disabled={automationBusy}
            onClick={() => void runAutomationCheck()}
          >
            {automationBusy ? "Перевірка..." : "Запустити перевірку строків та нагадувань"}
          </Button>
        }
      />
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
                {b.disputeReason && (
                  <p className="mt-0.5 text-xs text-destructive">Спір: {b.disputeReason}</p>
                )}
              </span>
            ),
          },
          { key: "dates", header: "Дати", sort: (b) => b.from, cell: (b) => `${b.from} — ${b.to}` },
          {
            key: "total",
            header: "Сума / Пряма оплата",
            sort: (b) => b.total,
            cell: (b) => (
              <div className="text-xs">
                <p className="font-medium">{money(b.total, b.currency)}</p>
                <p className="text-muted-foreground">
                  {DIRECT_PAYMENT_METHOD_LABELS[b.paymentMethod ?? "cash"]} ·{" "}
                  {HOST_PAYMENT_STATUS_LABELS[b.hostPaymentStatus ?? "awaiting_onsite"]}
                </p>
              </div>
            ),
          },
          {
            key: "status",
            header: "Статус / Підтвердження",
            cell: (b) => (
              <div>
                <BookingStatusPill status={b.status} />
                {(b.hostStayConfirmation || b.travelerStayConfirmation) && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Власник: {b.hostStayConfirmation ?? "pending"} · Гість:{" "}
                    {b.travelerStayConfirmation ?? "pending"}
                  </p>
                )}
              </div>
            ),
          },
          {
            key: "action",
            header: "Керування",
            cell: (b) => (
              <div className="flex flex-wrap items-center gap-1.5">
                {b.status === "needs_review" && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setDisputeTarget(b);
                      setResolution("completed");
                      setResolutionNote("");
                      setAdjustedTotal(String(b.total));
                    }}
                  >
                    Вирішити спір
                  </Button>
                )}
                <select
                  aria-label={`Статус ${b.id}`}
                  value={b.status}
                  className={`${inputClass} h-8 w-auto text-xs`}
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
              </div>
            ),
          },
        ]}
      />

      <Dialog open={!!disputeTarget} onOpenChange={(o) => !o && setDisputeTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>Вирішення спору {disputeTarget?.id}</DialogTitle>
          <DialogDescription>
            Оберіть фінальний статус проживання. Комісія нараховується лише при підтвердженні
            фактично завершеного проживання.
          </DialogDescription>
          {disputeTarget && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                try {
                  const adj =
                    resolution === "completed" &&
                    adjustedTotal.trim() !== "" &&
                    Number(adjustedTotal) !== disputeTarget.total
                      ? Number(adjustedTotal)
                      : undefined;
                  store.resolveBookingDispute(disputeTarget.id, resolution, resolutionNote, {
                    accrueCommission: resolution === "completed",
                    ...(adj !== undefined ? { adjustedTotal: adj } : {}),
                  });
                  setDisputeTarget(null);
                  toast.success("Рішення адміністратора застосовано");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Не вдалося вирішити спір");
                }
              }}
            >
              {disputeTarget.disputeReason && (
                <p className="rounded-lg bg-muted p-3 text-xs">
                  <strong>Причина перевірки:</strong> {disputeTarget.disputeReason}
                </p>
              )}
              <Field label="Фінальне рішення">
                <select
                  className={inputClass}
                  value={resolution}
                  onChange={(e) =>
                    setResolution(e.target.value as "completed" | "no_show" | "cancelled")
                  }
                >
                  <option value="completed">
                    Проживання відбулося (Завершити й нарахувати комісію)
                  </option>
                  <option value="no_show">Незаїзд (без нарахування комісії)</option>
                  <option value="cancelled">Скасовано (без нарахування комісії)</option>
                </select>
              </Field>
              {resolution === "completed" && (
                <Field label={`Фактична сума проживання (${disputeTarget.currency})`}>
                  <input
                    type="number"
                    min={1}
                    className={inputClass}
                    value={adjustedTotal}
                    onChange={(e) => setAdjustedTotal(e.target.value)}
                  />
                </Field>
              )}
              <Field label="Обґрунтування рішення (обов'язково)">
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  className={`${inputClass} h-auto py-2`}
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Вкажіть підставу рішення для журналу аудиту"
                />
              </Field>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setDisputeTarget(null)}>
                  Скасувати
                </Button>
                <Button type="submit">Застосувати рішення</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog action={action} onClose={() => setAction(null)} />
    </>
  );
}

export function ControlPayments() {
  const app = store.useApp();
  const [action, setAction] = useState<PendingAction | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatusResponse | null>(null);

  // Filters
  const [period, setPeriod] = useState<"all" | "today" | "week" | "month" | "custom">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [hostFilter, setHostFilter] = useState("");
  const [bookingQuery, setBookingQuery] = useState("");

  // Commission rates editors (future bookings only)
  const [globalCommPct, setGlobalCommPct] = useState(String(app.settings.commissionPct));
  const [catId, setCatId] = useState<CategoryId>(CATEGORIES[0]?.id ?? "house");
  const [catRate, setCatRate] = useState("");
  const hosts = app.users.filter(
    (u) =>
      u.role === "host" ||
      app.listings.some((l) => l.hostId === u.id || (u.uid && l.hostUid === u.uid)) ||
      app.bookings.some((b) => b.hostId === u.id || (u.uid && b.hostUid === u.uid)),
  );
  const [overrideHostId, setOverrideHostId] = useState(hosts[0]?.id ?? "");
  const [overrideHostRate, setOverrideHostRate] = useState("");
  const [overrideListingId, setOverrideListingId] = useState(app.listings[0]?.id ?? "");
  const [overrideListingRate, setOverrideListingRate] = useState("");

  // Record commission payment modal
  const [payEntry, setPayEntry] = useState<CommissionEntry | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(toISODate(new Date()));
  const [payRef, setPayRef] = useState("");
  const [payNote, setPayNote] = useState("");

  // Adjust commission modal
  const [adjustEntry, setAdjustEntry] = useState<CommissionEntry | null>(null);
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");

  useEffect(() => {
    void fetchIntegrationsStatus().then((res) => setIntegrations(res));
  }, []);

  useEffect(() => {
    setGlobalCommPct(String(app.settings.commissionPct));
  }, [app.settings.commissionPct]);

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

  const filteredEntries = (app.commissionEntries ?? []).filter((e) => {
    if (!inDateRange(e.accruedAt)) return false;
    if (!matchesHost(e.hostId, e.hostUid)) return false;
    if (cleanBookingQuery && !e.bookingId.toLowerCase().includes(cleanBookingQuery)) return false;
    return true;
  });

  const filteredCommPayments = (app.commissionPayments ?? []).filter((p) => {
    if (!inDateRange(p.paymentDate)) return false;
    if (!matchesHost(p.hostId, p.hostUid)) return false;
    if (cleanBookingQuery && !p.bookingId.toLowerCase().includes(cleanBookingQuery)) return false;
    return true;
  });

  const filteredBookings = app.bookings.filter((b) => {
    if (!inDateRange(b.createdAt || b.from)) return false;
    if (!matchesHost(b.hostId, b.hostUid)) return false;
    if (cleanBookingQuery && !b.id.toLowerCase().includes(cleanBookingQuery)) return false;
    return true;
  });

  const commMetrics = calcControlCommissionMetrics(
    filteredBookings,
    filteredEntries,
    filteredCommPayments,
  );

  const handleExportCommissionsCsv = () => {
    const headers = [
      "ID нарахування",
      "Бронювання",
      "Власник",
      "Об'єкт",
      "Сума проживання",
      "Ставка %",
      "Нараховано комісії",
      "Сплачено",
      "Борг",
      "Валюта",
      "Строк сплати",
      "Статус",
    ];
    const rows = filteredEntries.map((e) => {
      const hostName =
        app.users.find((u) => u.id === e.hostId || (e.hostUid && u.uid === e.hostUid))?.name ??
        e.hostId;
      const listingTitle = app.listings.find((l) => l.id === e.listingId)?.title ?? e.listingId;
      return [
        e.id,
        e.bookingId,
        hostName,
        listingTitle,
        e.bookingTotal,
        e.commissionPct,
        e.commissionAmount,
        e.paidAmount,
        Math.max(0, e.commissionAmount - e.paidAmount),
        e.currency,
        e.dueAt,
        COMMISSION_STATUS_LABELS[e.status],
      ];
    });
    const csv = buildFinancialReportCsv(headers, rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rovvela-commissions-${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`Експортовано ${rows.length} нарахувань комісії у CSV`);
  };

  const categoryOverrides = Object.entries(app.settings.categoryCommissions ?? {}).filter(
    ([, val]) => typeof val === "number",
  );
  const hostOverrides = hosts.filter((h) => typeof h.commissionOverridePct === "number");
  const listingOverrides = app.listings.filter(
    (l) => typeof l.commissionOverridePct === "number",
  );
  const rateHistory = app.commissionRateHistory ?? [];
  const legacyPayments = app.payments ?? [];
  const legacyPayouts = app.payoutRequests ?? [];

  return (
    <>
      <PageHeader
        title="Фінанси та комісії ROVVELA"
        description="Облік комісії власників за фактично завершені проживання, гнучкі ставки на майбутні бронювання, підтвердження отриманих переказів та контроль простроченої заборгованості."
      />

      {integrations && (
        <div className="mb-5 rounded-xl border bg-card p-4 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-semibold">
                Модель розрахунків: пряма оплата проживання власнику + комісія ROVVELA
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{integrations.notice}</p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full bg-secondary px-2.5 py-1">
                Онлайн-оплата проживання: Вимкнено
              </span>
              <span className="rounded-full bg-secondary px-2.5 py-1">
                Онлайн-оплата комісії власника: Не активовано (резерв)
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
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
          <div className="flex items-end">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={handleExportCommissionsCsv}
            >
              Експорт CSV
            </Button>
          </div>
        </div>
      </div>

      {/* Commission KPIs */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Нараховано комісій"
          value={money(commMetrics.totalAccrued)}
          hint={`Завершених проживань: ${filteredBookings.filter((b) => b.status === "completed").length}`}
        />
        <StatCard
          label="Отримано комісій"
          value={money(commMetrics.totalReceived)}
          hint={`Підтверджених оплат: ${filteredCommPayments.length}`}
        />
        <StatCard
          label="Поточний борг власників"
          value={money(commMetrics.totalDebt)}
          tone="dark"
          hint={`Базова ставка: ${app.settings.commissionPct}%`}
        />
        <StatCard
          label="Прострочений борг"
          value={money(commMetrics.totalOverdue)}
          hint={`Прострочених нарахувань: ${commMetrics.overdueEntriesCount}`}
        />
        <StatCard
          label="Спірні бронювання"
          value={String(commMetrics.disputedBookingsCount)}
          hint="Потребують перевірки"
        />
      </div>

      {/* Flexible Commission Management Panel (Future Bookings Only) */}
      <div className="mb-6">
        <Panel title="Гнучке керування ставками комісії (лише майбутні бронювання)">
          <p className="mb-4 text-xs text-muted-foreground">
            Пріоритет застосування ставки: <strong>об&apos;єкт → власник → категорія → глобальна</strong>.
            Зміна ставки застосовується виключно до нових майбутніх бронювань і ніколи не
            перераховує вже створені чи завершені бронювання.
          </p>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {/* Global */}
            <form
              className="space-y-3 rounded-lg border p-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                const c = Number(globalCommPct);
                if (!Number.isFinite(c) || c < 0 || c > 50) {
                  toast.error("Комісія ROVVELA має бути від 0% до 50%");
                  return;
                }
                store.updateSettings({
                  ...app.settings,
                  commissionPct: Math.round(c * 100) / 100,
                });
                toast.success("Глобальну ставку комісії оновлено (для майбутніх бронювань)");
              }}
            >
              <p className="text-sm font-semibold">1. Глобальна ставка</p>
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
              <Button type="submit" size="sm">
                Зберегти глобальну
              </Button>
            </form>

            {/* Category */}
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
                toast.success("Комісію категорії оновлено (для майбутніх бронювань)");
              }}
            >
              <p className="text-sm font-semibold">2. Ставка для категорії</p>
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
              <Field label="Ставка % (порожньо — скинути)">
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
                Застосувати категорії
              </Button>
              {categoryOverrides.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1 text-xs">
                  {categoryOverrides.map(([cid, rate]) => (
                    <span key={cid} className="rounded-full bg-secondary px-2 py-0.5">
                      {CATEGORIES.find((c) => c.id === cid)?.label ?? cid}: {rate}%
                    </span>
                  ))}
                </div>
              )}
            </form>

            {/* Individual Host */}
            <form
              className="space-y-3 rounded-lg border p-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!overrideHostId) return;
                try {
                  const val = overrideHostRate.trim() === "" ? null : Number(overrideHostRate);
                  store.setHostCommissionOverride(overrideHostId, val);
                  setOverrideHostRate("");
                  toast.success(
                    val === null
                      ? "Індивідуальну ставку власника скинуто"
                      : `Індивідуальну комісію власника встановлено (${val}%)`,
                  );
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Не вдалося оновити комісію");
                }
              }}
            >
              <p className="text-sm font-semibold">3. Індивідуальна ставка власника</p>
              <Field label="Власник">
                <select
                  className={inputClass}
                  value={overrideHostId}
                  onChange={(e) => setOverrideHostId(e.target.value)}
                >
                  {hosts.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} (
                      {typeof h.commissionOverridePct === "number"
                        ? `${h.commissionOverridePct}%`
                        : `${app.settings.commissionPct}%`}
                      )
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
                  value={overrideHostRate}
                  onChange={(e) => setOverrideHostRate(e.target.value)}
                />
              </Field>
              <Button type="submit" size="sm" variant="outline">
                Застосувати власнику
              </Button>
              {hostOverrides.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1 text-xs">
                  {hostOverrides.map((h) => (
                    <span key={h.id} className="rounded-full bg-secondary px-2 py-0.5">
                      {h.name}: {h.commissionOverridePct}%
                    </span>
                  ))}
                </div>
              )}
            </form>

            {/* Per-listing */}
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
              <p className="text-sm font-semibold">4. Ставка для об&apos;єкта</p>
              <Field label="Об'єкт">
                <select
                  className={inputClass}
                  value={overrideListingId}
                  onChange={(e) => setOverrideListingId(e.target.value)}
                >
                  {app.listings.map((l) => {
                    const host = app.users.find(
                      (u) => u.id === l.hostId || (l.hostUid && u.uid === l.hostUid),
                    );
                    return (
                      <option key={l.id} value={l.id}>
                        {l.title} ({resolveEffectiveCommissionPct(app.settings, l, host)}%)
                      </option>
                    );
                  })}
                </select>
              </Field>
              <Field label="Ставка % (порожньо — скинути)">
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={50}
                  placeholder="Напр., 7.5"
                  className={inputClass}
                  value={overrideListingRate}
                  onChange={(e) => setOverrideListingRate(e.target.value)}
                />
              </Field>
              <Button type="submit" size="sm" variant="outline">
                Застосувати об&apos;єкту
              </Button>
              {listingOverrides.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1 text-xs">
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

      {/* Commission Accruals Ledger */}
      <div className="mb-6">
        <Panel title={`Реєстр нарахованих комісій (${filteredEntries.length})`}>
          {filteredEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Нарахувань комісії за обраними фільтрами немає.
            </p>
          ) : (
            <DataTable<CommissionEntry>
              rows={filteredEntries}
              getId={(e) => e.id}
              search={(e) => `${e.id} ${e.bookingId} ${e.hostId} ${e.listingId}`}
              filters={[
                {
                  key: "status",
                  label: "Статус",
                  get: (e) => e.status,
                  options: Object.entries(COMMISSION_STATUS_LABELS).map(([value, label]) => ({
                    value,
                    label,
                  })),
                },
              ]}
              columns={[
                {
                  key: "booking",
                  header: "Бронювання / Власник",
                  cell: (e) => {
                    const host = app.users.find(
                      (u) => u.id === e.hostId || (e.hostUid && u.uid === e.hostUid),
                    );
                    const listing = app.listings.find((l) => l.id === e.listingId);
                    return (
                      <div>
                        <p className="font-mono text-xs font-medium">{e.bookingId}</p>
                        <p className="text-xs text-muted-foreground">
                          {host?.name ?? e.hostId} · {listing?.title ?? e.listingId}
                        </p>
                        {e.adjustmentReason && (
                          <p className="text-[11px] text-muted-foreground">
                            Коригування: {e.adjustmentReason}
                          </p>
                        )}
                      </div>
                    );
                  },
                },
                {
                  key: "amount",
                  header: "Комісія / Залишок",
                  sort: (e) => e.commissionAmount,
                  cell: (e) => {
                    const bal = Math.max(0, e.commissionAmount - e.paidAmount);
                    return (
                      <div className="text-xs">
                        <p className="font-medium tabular">
                          {money(e.commissionAmount, e.currency)} ({e.commissionPct}%)
                        </p>
                        <p className="text-muted-foreground">
                          Сплачено: {money(e.paidAmount, e.currency)} · Борг:{" "}
                          <strong>{money(bal, e.currency)}</strong>
                        </p>
                      </div>
                    );
                  },
                },
                {
                  key: "due",
                  header: "Строк сплати",
                  sort: (e) => e.dueAt,
                  cell: (e) => fmtDate(e.dueAt),
                },
                {
                  key: "status",
                  header: "Статус",
                  cell: (e) => <CommissionStatusPill status={e.status} />,
                },
                {
                  key: "actions",
                  header: "Дії",
                  cell: (e) => {
                    const remaining = Math.max(0, e.commissionAmount - e.paidAmount);
                    return (
                      <div className="flex flex-wrap gap-1">
                        {remaining > 0 && e.status !== "cancelled" && (
                          <Button
                            size="sm"
                            onClick={() => {
                              setPayEntry(e);
                              setPayAmount(String(remaining));
                              setPayDate(toISODate(new Date()));
                              setPayRef("");
                              setPayNote("");
                            }}
                          >
                            Підтвердити отримання
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setAdjustEntry(e);
                            setAdjustAmount(String(e.commissionAmount));
                            setAdjustReason("");
                          }}
                        >
                          Скоригувати
                        </Button>
                      </div>
                    );
                  },
                },
              ]}
            />
          )}
        </Panel>
      </div>

      {/* Confirmed Commission Receipts & Rate History */}
      <div className="mb-6 grid gap-5 xl:grid-cols-2">
        <Panel title={`Підтверджені надходження комісії (${filteredCommPayments.length})`}>
          {filteredCommPayments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Підтверджених оплат комісії власниками ще немає.
            </p>
          ) : (
            <div className="divide-y text-sm">
              {filteredCommPayments.map((p) => {
                const host = app.users.find(
                  (u) => u.id === p.hostId || (p.hostUid && u.uid === p.hostUid),
                );
                return (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div>
                      <p className="font-medium">
                        {money(p.amount, p.currency)} ·{" "}
                        <span className="font-mono text-xs">{p.bookingId}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {host?.name ?? p.hostId} · Отримано {fmtDate(p.paymentDate)} · Підтвердив{" "}
                        {p.confirmedBy}
                      </p>
                      {p.reference && (
                        <p className="font-mono text-xs text-emerald-700 dark:text-emerald-300">
                          Ref: {p.reference}
                        </p>
                      )}
                      {p.note && <p className="text-xs text-muted-foreground">{p.note}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel title={`Історія змін ставок комісії (${rateHistory.length})`}>
          {rateHistory.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Зміни глобальної, категорійної, індивідуальної ставки власника чи об&apos;єкта
              фіксуються тут автоматично.
            </p>
          ) : (
            <div className="divide-y text-sm">
              {rateHistory.slice(0, 15).map((h) => (
                <div
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div>
                    <p className="font-medium">
                      {h.targetLabel}: {h.oldPct != null ? `${h.oldPct}%` : "базова"} →{" "}
                      {h.newPct !== null ? `${h.newPct}%` : "базова"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {h.changedBy} · {fmtDateTime(h.changedAt)}
                      {h.reason ? ` · ${h.reason}` : ""}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {/* Preserved Historical Financial Archive */}
      {(legacyPayments.length > 0 || legacyPayouts.length > 0) && (
        <div className="space-y-4">
          <h2 className="font-semibold">
            Архів історичних платіжних операцій та запитів на виплату (тільки читання)
          </h2>
          {legacyPayments.length > 0 && (
            <DataTable<Payment>
              rows={legacyPayments}
              getId={(p) => p.id}
              search={(p) => `${p.id} ${p.bookingId} ${p.party} ${p.orderId ?? ""}`}
              columns={[
                {
                  key: "id",
                  header: "Операція",
                  cell: (p) => (
                    <span>
                      <span className="font-mono text-xs">{p.id}</span>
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
              ]}
            />
          )}
          {legacyPayouts.length > 0 && (
            <DataTable<PayoutRequest>
              rows={legacyPayouts}
              getId={(r) => r.id}
              search={(r) => `${r.id} ${r.hostName} ${r.destination}`}
              columns={[
                { key: "id", header: "Запит", cell: (r) => `${r.id} · ${r.hostName}` },
                { key: "amount", header: "Сума", cell: (r) => money(r.amount, r.currency) },
                { key: "status", header: "Статус", cell: (r) => r.status },
              ]}
            />
          )}
        </div>
      )}

      {/* Confirm Received Commission Payment Dialog */}
      <Dialog open={!!payEntry} onOpenChange={(o) => !o && setPayEntry(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>Підтвердити отримання комісії</DialogTitle>
          <DialogDescription>
            Бронювання {payEntry?.bookingId}. Підтримується часткова або повна оплата. Комісія
            позначається сплаченою лише після фактичного надходження коштів.
          </DialogDescription>
          {payEntry && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                try {
                  store.recordCommissionPayment(payEntry.id, {
                    amount: Number(payAmount),
                    paymentDate: payDate,
                    reference: payRef,
                    note: payNote,
                  });
                  setPayEntry(null);
                  toast.success("Надходження комісії підтверджено");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Не вдалося зафіксувати оплату");
                }
              }}
            >
              <div className="rounded-lg bg-muted p-3 text-xs space-y-1">
                <p>
                  Нараховано:{" "}
                  <strong>{money(payEntry.commissionAmount, payEntry.currency)}</strong>
                </p>
                <p>
                  Вже сплачено: <strong>{money(payEntry.paidAmount, payEntry.currency)}</strong>
                </p>
                <p>
                  Залишок до сплати:{" "}
                  <strong>
                    {money(
                      Math.max(0, payEntry.commissionAmount - payEntry.paidAmount),
                      payEntry.currency,
                    )}
                  </strong>
                </p>
              </div>
              <Field label={`Отримана сума (${payEntry.currency})`}>
                <input
                  type="number"
                  required
                  min={1}
                  max={Math.max(1, payEntry.commissionAmount - payEntry.paidAmount)}
                  className={inputClass}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                />
              </Field>
              <Field label="Дата отримання">
                <input
                  type="date"
                  required
                  className={inputClass}
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                />
              </Field>
              <Field label="Номер квитанції / банківський референс (необов'язково)">
                <input
                  className={inputClass}
                  placeholder="Напр., PB-2026-00419"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                />
              </Field>
              <Field label="Примітка (необов'язково)">
                <input
                  className={inputClass}
                  placeholder="Коментар щодо переказу"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                />
              </Field>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setPayEntry(null)}>
                  Скасувати
                </Button>
                <Button type="submit">Підтвердити отримання</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Adjust Erroneous Commission Accrual Dialog */}
      <Dialog open={!!adjustEntry} onOpenChange={(o) => !o && setAdjustEntry(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>Скоригувати нарахування комісії</DialogTitle>
          <DialogDescription>
            Бронювання {adjustEntry?.bookingId}. Коригування фіксується в журналі аудиту з
            обов&apos;язковою причиною та автором.
          </DialogDescription>
          {adjustEntry && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                try {
                  store.adjustCommissionEntry(adjustEntry.id, Number(adjustAmount), adjustReason);
                  setAdjustEntry(null);
                  toast.success("Нарахування комісії скориговано");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Помилка коригування");
                }
              }}
            >
              <Field label={`Нова сума комісії (${adjustEntry.currency}, 0 — анулювати)`}>
                <input
                  type="number"
                  required
                  min={0}
                  className={inputClass}
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(e.target.value)}
                />
              </Field>
              <Field label="Обов'язкова причина коригування">
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  className={`${inputClass} h-auto py-2`}
                  placeholder="Напр., помилкове нарахування або підтверджений достроковий виїзд"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                />
              </Field>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setAdjustEntry(null)}>
                  Скасувати
                </Button>
                <Button type="submit">Зберегти коригування</Button>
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
    ["commissionPct", "Базова комісія ROVVELA, %", 0, 50],
    ["commissionDueDays", "Строк сплати комісії, днів", 1, 90],
    ["overdueRestrictionDays", "Поріг обмеження при прострочці, днів", 1, 180],
    ["stayConfirmationWindowDays", "Вікно підтвердження проживання, днів", 1, 30],
    ["minPhotos", "Мінімум фото", 0, 20],
    ["maxPhotos", "Максимум фото", 1, 20],
    ["minDescription", "Мінімум символів опису", 10, 2000],
    ["moderationSlaHours", "Термін модерації, год", 1, 168],
  ];
  const toggles: [keyof Settings, string][] = [
    ["autoFlagComplaints", "Позначати скарги"],
    ["notifyNewListing", "Нові об’єкти"],
    ["notifyComplaint", "Скарги"],
    ["notifyPayout", "Нарахування та нагадування по комісії"],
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
        livePaymentsEnabled: false,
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
        title="Режими платформи (DEMO / TEST) та фінансова модель"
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
                бронювань).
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
                Дозволяє адміністраторам і призначеним тестувальникам перевіряти бронювання без
                впливу на реальні LIVE-дані.
              </span>
            </span>
          </label>
          <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
            <p className="font-semibold text-foreground">
              Онлайн-оплата проживання вимкнена (livePaymentsEnabled = false)
            </p>
            <p className="mt-1">
              За бізнес-моделлю ROVVELA оплата проживання здійснюється безпосередньо власнику при
              заселенні. Канал онлайн-оплати комісії власника зарезервовано на майбутнє
              (hostCommissionOnlinePayEnabled = false).
            </p>
          </div>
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
          store.updateSettings({ ...s, livePaymentsEnabled: false, providerFeePct: 0 });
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
              step={k === "commissionPct" ? 0.1 : 1}
              value={Number(
                s[k] ??
                  (k === "commissionDueDays"
                    ? 14
                    : k === "overdueRestrictionDays"
                      ? 14
                      : k === "stayConfirmationWindowDays"
                        ? 5
                        : 0),
              )}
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
