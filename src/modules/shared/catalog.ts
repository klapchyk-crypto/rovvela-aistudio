import type { Cancellation, CategoryId, CommissionEntryStatus, ListingStatus, BookingStatus } from "./types";

export type BaseField = "sleeps" | "bedrooms" | "beds" | "bathrooms";

export interface CategoryDef {
  id: CategoryId;
  label: string;
  plural: string;
  hint: string;
  unit: string;
  fields: BaseField[];
  sleepsLabel: string;
  amenities: string[];
  features: string[];
}

const HOME_AMENITIES = [
  "wifi", "parking", "kitchen", "heating", "ac", "washer", "tv", "workspace", "pool", "sauna",
  "bbq", "terrace", "fireplace", "meals", "pets", "accessible", "kids",
];
const NATURE_AMENITIES = [
  "wifi", "parking", "heating", "shower", "toilet", "bbq", "terrace", "firepit", "meals",
  "pets", "electricity", "water", "lake", "kids",
];
const CAMP_AMENITIES = [
  "parking", "shower", "toilet", "electricity", "water", "firepit", "bbq", "wifi", "shop",
  "lake", "pets", "security", "accessible",
];
const VEHICLE_AMENITIES = [
  "kitchen", "heating", "ac", "shower", "toilet", "fridge", "solar", "bikerack", "awning",
  "pets", "insurance", "wifi",
];
const RV_AMENITIES = [
  "electricity", "water", "greywater", "chemtoilet", "shower", "toilet", "wifi", "security",
  "shop", "bbq", "pets", "accessible",
];

export const CATEGORIES: CategoryDef[] = [
  { id: "apartment", label: "Квартира", plural: "Квартири", hint: "Окреме житло в багатоквартирному будинку", unit: "за ніч", fields: ["sleeps", "bedrooms", "beds", "bathrooms"], sleepsLabel: "Спальних місць", amenities: HOME_AMENITIES.filter((a) => !["pool", "sauna", "bbq", "fireplace"].includes(a)).concat("elevator", "balcony"), features: ["Історичний центр", "Вид на місто", "Поруч метро", "Самостійне заселення", "Тихий двір"] },
  { id: "house", label: "Будинок", plural: "Будинки", hint: "Будинок цілком, із подвір'ям або садом", unit: "за ніч", fields: ["sleeps", "bedrooms", "beds", "bathrooms"], sleepsLabel: "Спальних місць", amenities: HOME_AMENITIES, features: ["Власний сад", "Біля води", "Автентичний інтер'єр", "Закрита територія", "Підходить для компаній"] },
  { id: "cottage", label: "Котедж", plural: "Котеджі", hint: "Котедж або шале для відпочинку", unit: "за ніч", fields: ["sleeps", "bedrooms", "beds", "bathrooms"], sleepsLabel: "Спальних місць", amenities: HOME_AMENITIES.concat("hottub"), features: ["Вид на гори", "Поруч підйомник", "Панорамні вікна", "Чан на території", "Закрита територія"] },
  { id: "guesthouse", label: "Гостьовий будинок", plural: "Гостьові будинки", hint: "Кімнати в садибі з господарями поруч", unit: "за ніч", fields: ["sleeps", "bedrooms", "beds", "bathrooms"], sleepsLabel: "Спальних місць", amenities: HOME_AMENITIES, features: ["Домашня кухня", "Господарі поруч", "Екскурсії від господарів", "Спільна вітальня", "Власна ферма"] },
  { id: "glamping", label: "Глемпінг", plural: "Глемпінги", hint: "Купол, сафарі-намет або будиночок на природі", unit: "за ніч", fields: ["sleeps", "beds", "bathrooms"], sleepsLabel: "Спальних місць", amenities: NATURE_AMENITIES.concat("hottub", "ac"), features: ["Прозорий купол", "Вид на гори", "Біля води", "Усамітнення", "Зоряне небо"] },
  { id: "camping", label: "Кемпінг", plural: "Кемпінги", hint: "Облаштована територія з кількома місцями", unit: "за місце / ніч", fields: ["sleeps"], sleepsLabel: "Кількість місць на території", amenities: CAMP_AMENITIES, features: ["Берег озера", "Сосновий ліс", "Прокат спорядження", "Місця для автодомів", "Дитячий майданчик"] },
  { id: "tent", label: "Місце для намету", plural: "Місця для наметів", hint: "Окрема ділянка для власного намету", unit: "за місце / ніч", fields: ["sleeps"], sleepsLabel: "Скільки наметів уміщується", amenities: CAMP_AMENITIES.filter((a) => !["shop", "security"].includes(a)), features: ["Вид на гори", "Берег річки", "Дика природа", "Під'їзд авто", "Рівна ділянка"] },
  { id: "motorhome", label: "Автодім", plural: "Автодоми", hint: "Оренда автодому для подорожі", unit: "за добу", fields: ["sleeps", "beds"], sleepsLabel: "Спальних місць", amenities: VEHICLE_AMENITIES, features: ["Автоматична коробка", "Категорія B", "Без обмеження пробігу", "Доставка до клієнта", "Повне спорядження"] },
  { id: "caravan", label: "Караван", plural: "Каравани", hint: "Причіп-дача, стаціонарний або в оренду", unit: "за ніч", fields: ["sleeps", "beds"], sleepsLabel: "Спальних місць", amenities: VEHICLE_AMENITIES.filter((a) => a !== "insurance").concat("parking", "bbq"), features: ["Стаціонарно на ділянці", "Можна буксирувати", "Біля води", "Ретро-стиль", "Маркіза та меблі"] },
  { id: "rvpark", label: "Стоянка для автодому", plural: "Стоянки для автодомів", hint: "Майданчик із підключенням для кемперів", unit: "за місце / ніч", fields: ["sleeps"], sleepsLabel: "Кількість майданчиків", amenities: RV_AMENITIES, features: ["Довжина до 8 м", "Тверде покриття", "Цілодобовий заїзд", "Поруч траса", "Тінь від дерев"] },
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<
  CategoryId,
  CategoryDef
>;

export const AMENITY_LABELS: Record<string, string> = {
  wifi: "Wi-Fi", parking: "Парковка", kitchen: "Кухня", heating: "Опалення", ac: "Кондиціонер",
  washer: "Пральна машина", tv: "Телевізор", workspace: "Робоче місце", pool: "Басейн",
  sauna: "Сауна", bbq: "Мангал", terrace: "Тераса", fireplace: "Камін", meals: "Харчування",
  pets: "Можна з тваринами", accessible: "Доступність для маломобільних", kids: "Зручності для дітей",
  elevator: "Ліфт", balcony: "Балкон", hottub: "Чан / джакузі", shower: "Душ", toilet: "Туалет",
  firepit: "Місце для вогнища", electricity: "Електрика 220 В", water: "Питна вода",
  lake: "Вихід до води", shop: "Магазин поруч", security: "Охорона", fridge: "Холодильник",
  solar: "Сонячні панелі", bikerack: "Кріплення для велосипедів", awning: "Маркіза",
  insurance: "Страхування включено", greywater: "Злив сірої води", chemtoilet: "Злив біотуалета",
};

export const STATUS_LABELS: Record<ListingStatus, string> = {
  demo: "Демо-вітрина",
  draft: "Чернетка",
  pending: "Очікує перевірки",
  moderation: "На модерації",
  approved: "Схвалено",
  published: "Опубліковано",
  needs_fixes: "Потрібні виправлення",
  rejected: "Відхилено",
  paused: "Призупинено",
  blocked: "Заблоковано",
  archived: "В архіві",
  deleted: "Видалено",
};

export const BOOKING_LABELS: Record<BookingStatus, string> = {
  awaiting_payment: "Очікує оплату (архів)",
  pending: "Очікує підтвердження",
  confirmed: "Підтверджено",
  checked_in: "Гість заселився",
  awaiting_stay_confirmation: "Очікує підтвердження проживання",
  completed: "Проживання завершено",
  needs_review: "Потребує перевірки",
  no_show: "Незаїзд",
  early_checkout: "Достроковий виїзд",
  rejected: "Відхилено",
  cancelled: "Скасовано",
};

export const DIRECT_PAYMENT_METHODS = [
  { id: "cash" as const, label: "Готівкою власнику при заселенні" },
  { id: "card_to_owner" as const, label: "Переказ на картку / рахунок власника" },
  { id: "other_agreed" as const, label: "Інший спосіб за домовленістю з власником" },
] as const;

export const DIRECT_PAYMENT_METHOD_LABELS = {
  cash: "Готівкою при заселенні",
  card_to_owner: "На картку / рахунок власника",
  other_agreed: "За домовленістю з власником",
} as const;

export const HOST_PAYMENT_STATUS_LABELS = {
  awaiting_onsite: "Очікується оплата на місці",
  owner_confirmed: "Власник підтвердив отримання оплати",
  unconfirmed: "Оплата не підтверджена",
  disputed: "Спір по оплаті",
} as const;

export const COMMISSION_STATUS_LABELS: Record<CommissionEntryStatus, string> = {
  unpaid: "До сплати",
  accrued: "Нараховано до сплати",
  partial: "Частково сплачено",
  partially_paid: "Частково сплачено",
  paid: "Оплачено",
  overdue: "Прострочено",
  waived: "Списано",
  adjusted: "Скориговано",
  disputed: "Спірне нарахування",
  cancelled: "Скасовано",
};

export const CANCELLATION: Record<Cancellation, { label: string; text: string }> = {
  flexible: {
    label: "Гнучкі",
    text: "Безкоштовне скасування за 24 години до заїзду. Оплата проживання здійснюється безпосередньо власнику при заселенні.",
  },
  moderate: {
    label: "Помірні",
    text: "Безкоштовне скасування за 5 днів до заїзду. Пізніше скасування або незаїзд регулюються правилами власника.",
  },
  strict: {
    label: "Суворі",
    text: "Безкоштовне скасування за 14 днів до заїзду. Пізніше скасування або незаїзд фіксуються відповідно до правил об'єкта.",
  },
};

export const ROLE_LABELS = {
  traveler: "Мандрівник",
  host: "Власник",
  admin: "Адміністратор",
} as const;

/** Ids of the demo accounts each role signs in as. */
export const DEMO_ACCOUNT = { traveler: "t-1", host: "h-1", admin: "a-1" } as const;
