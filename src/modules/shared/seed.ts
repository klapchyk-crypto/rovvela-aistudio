import { SITE_BRAND, SITE_EMAILS } from "@/lib/site-config";
import { CATEGORY_MAP, DEMO_ACCOUNT } from "./catalog";
import { addDays } from "./format";
import { CURRENT_HOST_LEGAL_VERSION, DEFAULT_LEGAL_DOCS } from "./legal-defaults";
import { galleryFor } from "./photos";
import type {
  AppState, AuditEntry, Booking, BookingStatus, CategoryId, CommissionEntry, CommissionPayment,
  CommissionRateChange, HostNotice, Listing, ListingStatus, Payment, Region, Review, Thread,
  Ticket, User,
} from "./types";

export const STATE_VERSION = 3;
/** All demo dates are laid out around this day so the prototype reads the same every time. */
export const DEMO_TODAY = "2026-12-11";

function prng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const REGION_NAMES: [string, string][] = [
  ["kyiv", "Київська"], ["lviv", "Львівська"], ["odesa", "Одеська"], ["if", "Івано-Франківська"],
  ["zak", "Закарпатська"], ["khm", "Хмельницька"], ["chv", "Чернівецька"], ["vol", "Волинська"],
  ["pol", "Полтавська"], ["chn", "Чернігівська"], ["vin", "Вінницька"], ["ter", "Тернопільська"],
  ["myk", "Миколаївська"], ["chk", "Черкаська"], ["kha", "Харківська"], ["zap", "Запорізька"],
  ["zhy", "Житомирська"], ["dni", "Дніпропетровська"], ["don", "Донецька"], ["kir", "Кіровоградська"],
  ["luh", "Луганська"], ["riv", "Рівненська"], ["sum", "Сумська"], ["khe", "Херсонська"],
  ["cri", "АР Крим"],
];

/** name, region id, lat, lng */
export const PLACES: [string, string, number, number][] = [
  ["Київ", "kyiv", 50.4501, 30.5234], ["Львів", "lviv", 49.8397, 24.0297],
  ["Одеса", "odesa", 46.4825, 30.7233], ["Яремче", "if", 48.45, 24.556],
  ["Буковель", "if", 48.3607, 24.4003], ["Славське", "lviv", 48.835, 23.447],
  ["Ужгород", "zak", 48.6208, 22.2879], ["Мукачево", "zak", 48.4414, 22.7177],
  ["Кам'янець-Подільський", "khm", 48.6845, 26.5853], ["Чернівці", "chv", 48.2921, 25.9358],
  ["Шацьк", "vol", 51.488, 23.929], ["Світязь", "vol", 51.483, 23.853],
  ["Верховина", "if", 48.153, 24.817], ["Ворохта", "if", 48.285, 24.567],
  ["Синевир", "zak", 48.617, 23.684], ["Полтава", "pol", 49.5883, 34.5514],
  ["Чернігів", "chn", 51.4982, 31.2893], ["Вінниця", "vin", 49.2331, 28.4682],
  ["Тернопіль", "ter", 49.5535, 25.5948], ["Івано-Франківськ", "if", 48.9226, 24.7111],
  ["Затока", "odesa", 46.072, 30.465], ["Коблеве", "myk", 46.666, 31.209],
  ["Умань", "chk", 48.7484, 30.2218], ["Канів", "chk", 49.752, 31.46],
  ["Трускавець", "lviv", 49.278, 23.506], ["Харків", "kha", 49.9935, 36.2304],
  ["Запоріжжя", "zap", 47.8388, 35.1396], ["Микуличин", "if", 48.4, 24.6],
  ["Косів", "if", 48.315, 25.095], ["Житомир", "zhy", 50.2547, 28.6587],
  ["Вилкове", "odesa", 45.403, 29.59], ["Миргород", "pol", 49.964, 33.609],
  ["Бакота", "khm", 48.585, 26.997],
];

/** title, category, city, price, guests, host index, status */
const SPECS: [string, CategoryId, string, number, number, number, ListingStatus][] = [
  ["Лофт біля площі Ринок", "apartment", "Львів", 2400, 4, 1, "published"],
  ["Квартира з видом на Дніпро", "apartment", "Київ", 3200, 3, 2, "published"],
  ["Студія біля моря", "apartment", "Одеса", 1900, 2, 3, "published"],
  ["Апартаменти в старому місті", "apartment", "Чернівці", 1700, 3, 4, "published"],
  ["Світла квартира в центрі", "apartment", "Харків", 1500, 2, 5, "moderation"],
  ["Квартира над Ужем", "apartment", "Ужгород", 1600, 4, 6, "published"],
  ["Хата під стріхою", "house", "Канів", 2100, 5, 7, "published"],
  ["Будинок над озером Світязь", "house", "Світязь", 2800, 6, 2, "published"],
  ["Садиба біля фортеці", "house", "Кам'янець-Подільський", 2300, 6, 3, "published"],
  ["Будинок у Затоці", "house", "Затока", 3400, 7, 4, "paused"],
  ["Будинок із садом", "house", "Полтава", 1800, 5, 5, "published"],
  ["A-frame у Яремчі", "cottage", "Яремче", 4200, 4, 0, "published"],
  ["Котедж із чаном", "cottage", "Буковель", 6500, 8, 0, "published"],
  ["Шале у Славському", "cottage", "Славське", 5200, 6, 1, "published"],
  ["Котедж на полонині", "cottage", "Верховина", 3900, 6, 6, "moderation"],
  ["Лісовий котедж", "cottage", "Микуличин", 4600, 5, 0, "needs_fixes"],
  ["Гостьовий дім «Ґражда»", "guesthouse", "Ворохта", 1400, 2, 7, "published"],
  ["Гостьовий дім у Мукачеві", "guesthouse", "Мукачево", 1300, 3, 6, "published"],
  ["Садиба в Косові", "guesthouse", "Косів", 1200, 4, 7, "published"],
  ["Гостьовий дім біля бювету", "guesthouse", "Трускавець", 1500, 2, 1, "rejected"],
  ["Купол над Синевиром", "glamping", "Синевир", 3800, 2, 6, "published"],
  ["Глемпінг у соснах", "glamping", "Шацьк", 3100, 2, 2, "published"],
  ["Глемпінг над Дністром", "glamping", "Бакота", 2900, 3, 3, "published"],
  ["Купольний табір «Зорі»", "glamping", "Микуличин", 3600, 2, 0, "moderation"],
  ["Кемпінг «Тиха затока»", "camping", "Коблеве", 450, 4, 4, "published"],
  ["Кемпінг біля Світязя", "camping", "Світязь", 380, 4, 2, "published"],
  ["Кемпінг на Хортиці", "camping", "Запоріжжя", 350, 4, 5, "moderation"],
  ["Кемпінг над Тетеревом", "camping", "Житомир", 300, 4, 5, "published"],
  ["Місце під намет із видом на Говерлу", "tent", "Ворохта", 180, 3, 7, "published"],
  ["Намет на березі Дністра", "tent", "Бакота", 150, 3, 3, "published"],
  ["Галявина в сосновому лісі", "tent", "Чернігів", 120, 2, 5, "published"],
  ["Автодім на чотири місця", "motorhome", "Київ", 4800, 4, 2, "published"],
  ["Компактний кемпер для двох", "motorhome", "Львів", 4200, 2, 1, "published"],
  ["Автодім для подорожі Карпатами", "motorhome", "Івано-Франківськ", 4500, 5, 0, "published"],
  ["Караван біля озера", "caravan", "Шацьк", 1600, 3, 2, "published"],
  ["Ретро-караван у саду", "caravan", "Вінниця", 1400, 2, 4, "blocked"],
  ["Караван на узбережжі", "caravan", "Затока", 1800, 4, 4, "published"],
  ["Стоянка «Карпатський двір»", "rvpark", "Яремче", 500, 4, 0, "published"],
  ["Кемпер-майданчик біля Умані", "rvpark", "Умань", 400, 4, 3, "published"],
  ["Стоянка біля Дунаю", "rvpark", "Вилкове", 420, 4, 4, "moderation"],
  ["Майданчик для автодомів у Тернополі", "rvpark", "Тернопіль", 380, 4, 1, "published"],
  ["Кемпер-стоп Миргород", "rvpark", "Миргород", 360, 4, 5, "published"],
];

const HOSTS = [
  "Олена Коваль", "Тарас Гнатюк", "Марія Савчук", "Богдан Литвин", "Наталія Ткачук",
  "Олег Кравець", "Ірина Палій", "Василь Дмитрук",
];
const TRAVELERS = [
  "Андрій Мельник", "Софія Бойко", "Максим Шевченко", "Анна Поліщук", "Дмитро Руденко",
  "Юлія Мороз", "Назар Кузьмич", "Катерина Лисенко", "Ігор Павленко", "Олександра Гончар",
  "Роман Сидоренко", "Вікторія Остапчук", "Павло Тимошенко", "Дарина Клименко",
  "Євген Марченко", "Христина Іваненко", "Артем Захарчук", "Леся Семенюк", "Микола Головко",
  "Оксана Федорів", "Станіслав Вовк", "Аліна Яремчук",
];
const ADMINS = ["Ірина Бондар", "Сергій Олійник", "Тетяна Чорна"];
const USER_CITIES = ["Київ", "Львів", "Одеса", "Дніпро", "Харків", "Вінниця", "Тернопіль", "Луцьк"];

const DESCRIPTIONS: Record<CategoryId, string> = {
  apartment: "Затишна квартира з продуманим інтер'єром, якісною постіллю та всім потрібним для короткої чи довгої подорожі. Поруч кав'ярні, транспорт і головні місця міста.",
  house: "Окремий будинок із подвір'ям для спокійного відпочинку родиною чи компанією. Простора вітальня, обладнана кухня та місце для вечорів надворі.",
  cottage: "Дерев'яний котедж серед лісу з панорамними вікнами та терасою. Зранку — туман над хребтами, ввечері — камін і тиша.",
  guesthouse: "Гостьовий дім із господарями поруч: домашні сніданки, поради щодо маршрутів і справжня місцева гостинність.",
  glamping: "Комфорт готелю серед природи: тепле ліжко, власна тераса та зоряне небо над головою. Ідеально для відпочинку удвох.",
  camping: "Облаштований кемпінг із рівними ділянками, душем і місцем для вогнища. Підходить для наметів та автодомів.",
  tent: "Тиха ділянка для власного намету з гарним краєвидом. Вода та місце для вогнища поруч, авто можна залишити неподалік.",
  motorhome: "Повністю споряджений автодім: кухня, душ, опалення та спальні місця. Беріть ключі й вирушайте власним маршрутом.",
  caravan: "Затишний караван із маркізою та меблями для відпочинку надворі. Усе необхідне всередині, природа — за дверима.",
  rvpark: "Майданчик для автодомів із підключенням до електрики, питною водою та зливом. Зручний під'їзд і спокійна територія.",
};

const REVIEW_TEXTS = [
  "Дуже чисто й затишно, господарі на зв'язку. Обов'язково повернемося.",
  "Місце відповідає фотографіям. Краєвид неймовірний, тиша та спокій.",
  "Гарне розташування, усе потрібне було на місці. Рекомендую.",
  "Чудові вихідні! Заселення швидке, територія доглянута.",
  "Загалом добре, але Wi-Fi працював нестабільно.",
  "Затишно, тепло, діти в захваті. Дякуємо за гостинність.",
  "Чесна ціна за такий рівень. Зручний під'їзд і парковка.",
  "Було шумно через сусідів, проте господар швидко відреагував.",
];

const iso = (day: string, time = "10:00") => `${day}T${time}:00`;

export function buildSeed(): AppState {
  const rnd = prng(20261211);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)] as T;
  const int = (min: number, max: number) => Math.floor(min + rnd() * (max - min + 1));

  const users: User[] = [];
  const mkUser = (id: string, name: string, role: User["role"], i: number): User => ({
    id,
    name,
    email: `${id.replace("-", "")}@demo.rovela.example`,
    phone: `+380 50 000 00 ${String(10 + i).padStart(2, "0")}`,
    role,
    status: role === "traveler" && (i === 7 || i === 15) ? "blocked" : "active",
    city: USER_CITIES[i % USER_CITIES.length] ?? "Київ",
    joinedAt: addDays(DEMO_TODAY, -int(20, 520)),
    lastActive: iso(addDays(DEMO_TODAY, -int(0, 14)), `${String(int(8, 21)).padStart(2, "0")}:${pick(["05", "20", "35", "50"])}`),
    about: "",
    activity: [
      { at: iso(addDays(DEMO_TODAY, -int(1, 6))), text: role === "host" ? "Оновив(ла) календар об'єкта" : "Вхід до облікового запису" },
      { at: iso(addDays(DEMO_TODAY, -int(7, 20))), text: role === "host" ? "Відповів(ла) на повідомлення гостя" : "Додав(ла) об'єкт до обраного" },
      { at: iso(addDays(DEMO_TODAY, -int(21, 60))), text: "Оновив(ла) дані профілю" },
    ],
    ...(role === "host"
      ? {
          canHost: true,
          hostTermsVersion: CURRENT_HOST_LEGAL_VERSION,
          hostTermsAcceptedAt: iso(addDays(DEMO_TODAY, -int(10, 90)), "11:00"),
        }
      : {}),
  });
  HOSTS.forEach((n, i) => users.push(mkUser(`h-${i + 1}`, n, "host", i)));
  TRAVELERS.forEach((n, i) => users.push(mkUser(`t-${i + 1}`, n, "traveler", i)));
  ADMINS.forEach((n, i) => users.push(mkUser(`a-${i + 1}`, n, "admin", i)));

  const regions: Region[] = REGION_NAMES.map(([id, name]) => ({
    id,
    name,
    enabled: true,
    cities: PLACES.filter((p) => p[1] === id).map((p) => p[0]),
  }));

  const listings: Listing[] = SPECS.map(([title, category, city, price, guests, hostIdx, status], i) => {
    const place = PLACES.find((p) => p[0] === city) ?? PLACES[0]!;
    const def = CATEGORY_MAP[category];
    const isHome = def.fields.includes("bedrooms");
    const created = addDays(DEMO_TODAY, -int(8, 300));
    const hostName = HOSTS[hostIdx] ?? "Власник";
    const history = [{ at: iso(created), actor: hostName, action: "Об'єкт створено та надіслано на перевірку", note: "" }];
    let note = "";
    if (status === "published" || status === "paused" || status === "blocked")
      history.push({ at: iso(addDays(created, 1), "14:30"), actor: "Ірина Бондар", action: "Схвалено до публікації", note: "" });
    if (status === "needs_fixes") {
      note = "Додайте щонайменше одне фото санвузла та уточніть адресу — точка на карті не збігається з описом.";
      history.push({ at: iso(addDays(DEMO_TODAY, -2), "11:10"), actor: "Сергій Олійник", action: "Запитано виправлення", note });
    }
    if (status === "rejected") {
      note = "Фотографії не відповідають об'єкту, опис скопійовано з іншого оголошення.";
      history.push({ at: iso(addDays(DEMO_TODAY, -5), "16:45"), actor: "Ірина Бондар", action: "Відхилено", note });
    }
    if (status === "paused") {
      note = "Публікацію призупинено до завершення перевірки документів.";
      history.push({ at: iso(addDays(DEMO_TODAY, -3), "09:20"), actor: "Тетяна Чорна", action: "Публікацію призупинено", note });
    }
    if (status === "blocked") {
      note = "Повторні скарги гостей на невідповідність умов.";
      history.push({ at: iso(addDays(DEMO_TODAY, -9), "12:00"), actor: "Ірина Бондар", action: "Об'єкт заблоковано", note });
    }
    const live = status === "published" || status === "paused" || status === "blocked";
    return {
      id: `l-${i + 1}`,
      title,
      category,
      status,
      isDemo: true,
      hostId: `h-${hostIdx + 1}`,
      pausedBy: status === "paused" ? "admin" : "",
      moderationNote: note,
      description: DESCRIPTIONS[category],
      guests,
      sleeps: isHome || def.fields.includes("beds") ? guests : int(6, 30),
      bedrooms: isHome ? Math.max(1, Math.ceil(guests / 2) - (guests > 4 ? 1 : 0)) : 0,
      beds: def.fields.includes("beds") ? Math.max(1, Math.ceil(guests / 2)) : 0,
      bathrooms: def.fields.includes("bathrooms") ? (guests > 5 ? 2 : 1) : 0,
      features: def.features.filter(() => rnd() > 0.5).slice(0, 3),
      country: "Україна",
      region: place[1],
      city,
      address: `вул. Демонстраційна, ${int(1, 80)}`,
      lat: place[2] + (rnd() - 0.5) * 0.06,
      lng: place[3] + (rnd() - 0.5) * 0.08,
      photos: galleryFor(category, i),
      amenities: def.amenities.filter((_, k) => k < 4 || rnd() > 0.45),
      price,
      currency: "UAH",
      includedGuests: Math.min(guests, 2),
      extraGuestFee: price > 1000 ? Math.round(price * 0.12 / 50) * 50 : 50,
      minNights: price > 3000 ? 2 : 1,
      deposit: price > 4000 ? 2000 : 0,
      cancellation: pick(["flexible", "moderate", "moderate", "strict"] as const),
      checkIn: "15:00",
      checkOut: "11:00",
      acceptedPaymentMethods: ["cash", "card_to_owner"],
      paymentInstructions: "",
      blockedDates: [addDays(DEMO_TODAY, int(4, 9)), addDays(DEMO_TODAY, int(10, 16))],
      seasonal: price > 2500 ? [{ id: `s-${i}`, from: "2026-12-28", to: "2027-01-08", price: Math.round(price * 1.4 / 100) * 100 }] : [],
      rating: live ? Math.round((4.3 + rnd() * 0.7) * 10) / 10 : 0,
      reviewsCount: live ? int(3, 86) : 0,
      views: live ? int(240, 5200) : int(0, 40),
      createdAt: iso(created),
      updatedAt: iso(addDays(DEMO_TODAY, -int(0, 7))),
      history,
    };
  });

  const published = listings.filter((l) => l.status === "published");
  const bookings: Booking[] = [];
  const statuses: BookingStatus[] = ["completed", "completed", "completed", "confirmed", "confirmed", "pending", "cancelled"];
  for (let i = 0; i < 64; i++) {
    const l = i < 14 ? (published.filter((x) => x.hostId === DEMO_ACCOUNT.host)[i % 4] ?? pick(published)) : pick(published);
    const status = statuses[i % statuses.length] ?? "confirmed";
    const offset = status === "completed" ? -int(6, 150) : status === "cancelled" ? int(-40, 30) : int(2, 45);
    const nights = Math.max(l.minNights, int(1, 5));
    const from = addDays(DEMO_TODAY, offset);
    const guests = int(1, l.guests);
    const total = l.price * nights + Math.max(0, guests - l.includedGuests) * l.extraGuestFee * nights;
    bookings.push({
      id: `RV-${1040 + i}`,
      listingId: l.id,
      travelerId: i % 9 === 0 ? DEMO_ACCOUNT.traveler : `t-${int(2, TRAVELERS.length)}`,
      hostId: l.hostId,
      from,
      to: addDays(from, nights),
      guests,
      nights,
      total,
      commission: Math.round(total * 0.1),
      commissionPct: 10,
      status,
      paymentMethod: i % 2 === 0 ? "cash" : "card_to_owner",
      hostPaymentStatus: status === "completed" ? "owner_confirmed" : "awaiting_onsite",
      hostStayConfirmation: status === "completed" ? "confirmed" : "pending",
      travelerStayConfirmation: status === "completed" ? "confirmed" : "pending",
      createdAt: iso(addDays(from, -int(3, 30)), `${String(int(8, 22)).padStart(2, "0")}:15`),
    });
  }
  bookings.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const name = (id: string) => users.find((u) => u.id === id)?.name ?? id;
  const payments: Payment[] = [];
  const commissionEntries: CommissionEntry[] = [];
  const commissionPayments: CommissionPayment[] = [];
  let commIdx = 0;
  bookings.forEach((b) => {
    if (b.status === "completed") {
      commIdx += 1;
      const accruedAt = iso(addDays(b.to, 1), "10:00");
      const dueAt = addDays(b.to, 15);
      const isPaid = commIdx % 3 !== 0;
      const isOverdue = !isPaid && dueAt < DEMO_TODAY;
      const entryId = `CE-${b.id.slice(3)}`;
      commissionEntries.push({
        id: entryId,
        bookingId: b.id,
        listingId: b.listingId,
        hostId: b.hostId,
        bookingTotal: b.total,
        commissionPct: b.commissionPct ?? 10,
        commissionAmount: b.commission,
        paidAmount: isPaid ? b.commission : 0,
        currency: "UAH",
        status: isPaid ? "paid" : isOverdue ? "overdue" : "unpaid",
        accruedAt,
        dueAt,
        ...(isPaid ? { paidAt: iso(addDays(b.to, 5), "14:20") } : {}),
        createdAt: accruedAt,
        updatedAt: accruedAt,
      });
      if (isPaid) {
        commissionPayments.push({
          id: `CP-${b.id.slice(3)}`,
          commissionEntryId: entryId,
          bookingId: b.id,
          hostId: b.hostId,
          amount: b.commission,
          currency: "UAH",
          paymentDate: addDays(b.to, 5),
          reference: `BANK-${10400 + commIdx}`,
          note: "Переказ комісії підтверджено (демо)",
          confirmedBy: "Ірина Бондар",
          createdAt: iso(addDays(b.to, 5), "14:20"),
        });
      }
    }
    if (b.status === "pending") return;
    const paidAt = b.createdAt;
    payments.push({ id: `P-${b.id.slice(3)}`, bookingId: b.id, type: "payment", amount: b.total, status: "success", at: paidAt, party: name(b.travelerId) });
    if (b.status === "cancelled") {
      payments.push({ id: `R-${b.id.slice(3)}`, bookingId: b.id, type: "refund", amount: b.total, status: rnd() > 0.3 ? "success" : "pending", at: iso(addDays(b.createdAt.slice(0, 10), 2), "13:00"), party: name(b.travelerId) });
      return;
    }
    payments.push({ id: `C-${b.id.slice(3)}`, bookingId: b.id, type: "commission", amount: b.commission, status: "success", at: paidAt, party: "ROVVELA" });
    payments.push({ id: `O-${b.id.slice(3)}`, bookingId: b.id, type: "payout", amount: b.total - b.commission, status: b.status === "completed" ? "success" : "pending", at: iso(addDays(b.to, 1), "09:00"), party: name(b.hostId) });
  });
  payments.sort((a, b) => b.at.localeCompare(a.at));
  commissionEntries.sort((a, b) => b.accruedAt.localeCompare(a.accruedAt));
  commissionPayments.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const commissionRateHistory: CommissionRateChange[] = [
    {
      id: "crh-1",
      scope: "global",
      targetLabel: "Глобальна ставка платформи",
      oldPct: null,
      newPct: 10,
      reason: "Базова ставка комісії ROVVELA за завершені проживання",
      changedBy: "Ірина Бондар",
      changedAt: iso(addDays(DEMO_TODAY, -90), "09:00"),
    },
  ];

  const reviews: Review[] = [];
  for (let i = 0; i < 34; i++) {
    const l = i < 8 ? (published.filter((x) => x.hostId === DEMO_ACCOUNT.host)[i % 4] ?? pick(published)) : pick(published);
    const flagged = i % 8 === 4;
    const text = REVIEW_TEXTS[i % REVIEW_TEXTS.length] ?? "";
    reviews.push({
      id: `rev-${i + 1}`,
      listingId: l.id,
      authorId: `t-${int(1, TRAVELERS.length)}`,
      rating: i % 8 === 4 || i % 8 === 7 ? 3 : int(4, 5),
      text,
      at: iso(addDays(DEMO_TODAY, -int(1, 120))),
      status: flagged ? "flagged" : i === 21 ? "hidden" : "published",
      complaint: flagged ? pick(["Власник вважає відгук неправдивим", "Образливі висловлювання", "Відгук не стосується цього об'єкта"]) : "",
      hiddenReason: i === 21 ? "Містить персональні дані власника" : "",
      reply: i % 5 === 0 ? "Дякуємо за відгук! Раді бачити вас знову." : "",
    });
  }
  reviews.sort((a, b) => b.at.localeCompare(a.at));

  const tickets: Ticket[] = [
    ["t-3", "traveler", "Не можу змінити дати бронювання", "open"],
    ["h-2", "host", "Коли надійде виплата за грудень?", "in_progress"],
    ["t-6", "traveler", "Власник не відповідає на повідомлення", "open"],
    ["h-5", "host", "Об'єкт уже тиждень на модерації", "open"],
    ["t-9", "traveler", "Потрібен документ про оплату", "resolved"],
    ["h-1", "host", "Як додати сезонні ціни?", "resolved"],
    ["t-12", "traveler", "Повернення коштів після скасування", "in_progress"],
    ["h-7", "host", "Помилкова скарга на відгук", "open"],
    ["t-14", "traveler", "Не приходить лист підтвердження", "resolved"],
    ["h-4", "host", "Прошу розблокувати оголошення", "in_progress"],
    ["t-18", "traveler", "Адреса об'єкта відрізняється від карти", "open"],
    ["h-3", "host", "Зміна реквізитів для виплат", "resolved"],
  ].map(([userId, from, subject, status], i) => ({
    id: `SUP-${300 + i}`,
    userId: userId as string,
    from: from as Ticket["from"],
    subject: subject as string,
    status: status as Ticket["status"],
    updatedAt: iso(addDays(DEMO_TODAY, -i), `${String(9 + (i % 9)).padStart(2, "0")}:40`),
    messages: [
      { from: "user" as const, text: `Добрий день! ${subject}. Підкажіть, будь ласка, що робити.`, at: iso(addDays(DEMO_TODAY, -i - 1), "09:12") },
      ...(status === "open" ? [] : [{ from: "support" as const, text: "Вітаємо! Ми вже перевіряємо ваше звернення і повернемося з відповіддю найближчим часом.", at: iso(addDays(DEMO_TODAY, -i), "10:05") }]),
      ...(status === "resolved" ? [{ from: "user" as const, text: "Дякую, питання вирішено!", at: iso(addDays(DEMO_TODAY, -i), "12:30") }] : []),
    ],
  }));

  const mine = listings.filter((l) => l.hostId === DEMO_ACCOUNT.host && l.status === "published");
  const threads: Thread[] = ["t-2", "t-5", "t-8", "t-11"].map((tid, i) => ({
    id: `th-${i + 1}`,
    listingId: (mine[i % mine.length] ?? listings[0]!).id,
    travelerId: tid,
    hostId: DEMO_ACCOUNT.host,
    unread: i < 2,
    messages: [
      { from: "guest" as const, text: ["Добрий день! Чи можна заселитися раніше, близько 13:00?", "Вітаю! Чи є поруч місце для паркування двох авто?", "Чи можна приїхати з собакою?", "Дякуємо за чудовий відпочинок!"][i] ?? "", at: iso(addDays(DEMO_TODAY, -i), "09:30") },
      ...(i >= 2 ? [{ from: "host" as const, text: "Вітаю! Так, звичайно. Чекаємо на вас.", at: iso(addDays(DEMO_TODAY, -i), "10:15") }] : []),
    ],
  }));

  const audit: AuditEntry[] = [
    ["Ірина Бондар", "Схвалила оголошення", "A-frame у Яремчі"],
    ["Сергій Олійник", "Запитав виправлення", "Лісовий котедж"],
    ["Ірина Бондар", "Відхилила оголошення", "Гостьовий дім біля бювету"],
    ["Тетяна Чорна", "Призупинила публікацію", "Будинок у Затоці"],
    ["Ірина Бондар", "Заблокувала користувача", "Катерина Лисенко"],
    ["Сергій Олійник", "Приховав відгук", "Купол над Синевиром"],
    ["Тетяна Чорна", "Змінила розмір комісії", "10%"],
    ["Сергій Олійник", "Спроба змінити налаштування без прав", "Параметри виплат"],
    ["Ірина Бондар", "Заблокувала оголошення", "Ретро-караван у саду"],
    ["Тетяна Чорна", "Додала населений пункт", "Бакота"],
    ["Сергій Олійник", "Закрив звернення", "SUP-304"],
    ["Ірина Бондар", "Увімкнула категорію", "Стоянки для автодомів"],
  ].map(([actor, action, target], i) => ({
    id: `au-${i + 1}`,
    at: iso(addDays(DEMO_TODAY, -Math.floor(i * 1.3)), `${String(17 - (i % 8)).padStart(2, "0")}:${i % 2 ? "24" : "48"}`),
    actor: actor as string,
    action: action as string,
    target: target as string,
    result: i === 7 ? ("denied" as const) : ("success" as const),
  }));

  const notices: HostNotice[] = [
    "Нове бронювання на «A-frame у Яремчі» очікує підтвердження",
    "Модератор запитав виправлення для «Лісовий котедж»",
    "Новий відгук: 5 зірок для «Котедж із чаном»",
    "Виплату за листопад сформовано (демо)",
    "«Купольний табір «Зорі»» передано на модерацію",
  ].map((text, i) => ({ id: `n-${i + 1}`, hostId: DEMO_ACCOUNT.host, text, at: iso(addDays(DEMO_TODAY, -i), "08:30"), read: i > 1 }));

  return {
    version: STATE_VERSION,
    role: null,
    listings,
    users,
    bookings,
    payments,
    payoutRequests: [],
    commissionEntries,
    commissionPayments,
    commissionRateHistory,
    notifications: [],
    legalDocs: DEFAULT_LEGAL_DOCS,
    legalDocVersions: [],
    legalConsents: [],
    reviews,
    tickets,
    threads,
    audit,
    regions,
    disabledCategories: [],
    notices,
    favorites: ["l-12", "l-21"],
    draft: null,
    settings: {
      platformName: SITE_BRAND,
      supportEmail: SITE_EMAILS.support,
      defaultCurrency: "UAH",
      commissionPct: 10,
      providerFeePct: 0,
      commissionDueDays: 14,
      overdueRestrictionDays: 14,
      stayConfirmationWindowDays: 5,
      hostCommissionOnlinePayEnabled: false,
      livePaymentsEnabled: false,
      premoderation: false,
      minPhotos: 3,
      maxPhotos: 10,
      minDescription: 60,
      moderationSlaHours: 24,
      autoFlagComplaints: true,
      notifyNewListing: true,
      notifyComplaint: true,
      notifyPayout: false,
      notifyDigest: true,
    },
  };
}
