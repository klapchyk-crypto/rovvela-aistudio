import { CATEGORY_MAP } from "./catalog";
import type { Listing, ListingForm, ListingStatus, Settings } from "./types";

export interface FormIssue {
  step: number;
  text: string;
}

/** Everything that still has to be filled before a listing can be sent for review. */
export function validateForm(form: ListingForm, settings: Settings): FormIssue[] {
  const issues: FormIssue[] = [];
  const add = (step: number, text: string) => issues.push({ step, text });
  if (!form.category) add(1, "Оберіть тип об'єкта");
  const def = form.category ? CATEGORY_MAP[form.category] : null;
  if (form.title.trim().length < 5) add(2, "Вкажіть назву (щонайменше 5 символів)");
  if (form.description.trim().length < settings.minDescription)
    add(2, `Додайте опис (щонайменше ${settings.minDescription} символів)`);
  if (form.guests < 1) add(2, "Вкажіть кількість гостей");
  if (def?.fields.includes("bedrooms") && form.bedrooms < 1) add(2, "Вкажіть кількість спалень");
  if (!form.region) add(3, "Оберіть область");
  if (!form.city.trim()) add(3, "Вкажіть населений пункт");
  if (!form.address.trim()) add(3, "Вкажіть адресу");
  if (!form.lat || !form.lng) add(3, "Поставте точку на карті");
  if (form.photos.length < settings.minPhotos)
    add(4, `Додайте щонайменше ${settings.minPhotos} фото (зараз ${form.photos.length})`);
  if (form.photos.length > settings.maxPhotos) add(4, `Максимум ${settings.maxPhotos} фото`);
  if (form.amenities.length < 1) add(5, "Позначте хоча б одну зручність");
  if (form.price <= 0) add(6, "Вкажіть ціну");
  if (form.includedGuests < 1) add(6, "Вкажіть, скільки гостей включено в ціну");
  if (form.includedGuests > form.guests) add(6, "Гостей у ціні не може бути більше місткості об'єкта");
  if (form.extraGuestFee < 0 || form.deposit < 0) add(6, "Доплата та застава не можуть бути від'ємними");
  if (form.minNights < 1) add(6, "Мінімальний термін — щонайменше 1 ніч");
  if (!form.checkIn || !form.checkOut) add(6, "Вкажіть час заїзду та виїзду");
  if (form.seasonal.some(s => !s.from || !s.to || s.to < s.from || s.price <= 0))
    add(7, "Перевірте дати та ціни сезонів");
  return issues;
}

export interface ListingSafetyResult {
  passed: boolean;
  status: ListingStatus;
  riskLevel: "low" | "medium" | "high";
  reasons: string[];
}

const EXTERNAL_URL_RE =
  /(?:https?:\/\/|www\.|t\.me\/|telegram\.me\/|bit\.ly\/|tinyurl\.com\/|wa\.me\/)/i;
const OFF_PLATFORM_SCAM_RE =
  /(?:передоплат\w*\s+на\s+карт|оплат\w*\s+на\s+карт|на\s+карт[ку]\s+(?:приват|моно|напряму)|без\s+комісії\s+на\s+карт|пишіть\s+у?\s*(?:телеграм|telegram|viber|вайбер|whatsapp|ватсап)|telegram\s*[:@]|viber\s*[:@]|whatsapp\s*[:@]|usdt|біткоїн|биткоин|crypto\b|крипт[ао]|казино|casino)/i;
const DIRECT_PHONE_RE = /(?:\+?38\s*0\d{2}|\b0[3-9]\d)[\s().-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/;
const DIRECT_EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const REPEATED_CHARS_RE = /(.)\1{6,}/u;
const PLACEHOLDER_SPAM_RE = /\b(?:lorem\s+ipsum|qwerty|asdfgh|zxcvbn|фейк|скам|scam|шахрай)\b/i;

function isValidPhotoUrl(url: string): boolean {
  const trimmed = url.trim();
  return (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("data:image/")
  );
}

function uppercaseRatio(text: string): number {
  const letters = text.match(/\p{L}/gu);
  if (!letters || letters.length === 0) return 0;
  const upper = letters.filter((ch) => ch === ch.toUpperCase() && ch !== ch.toLowerCase()).length;
  return upper / letters.length;
}

function isPriceSuspicious(price: number, currency: ListingForm["currency"]): boolean {
  if (currency === "UAH") return price < 100 || price > 250_000;
  return price < 3 || price > 10_000;
}

/**
 * Automated safety and anti-fraud checks before auto-publishing a listing.
 * Normal valid listings pass cleanly and publish immediately; suspicious listings
 * are routed to manual review ("moderation") with clear reasons.
 */
export function evaluateListingSafety(
  form: ListingForm,
  settings: Settings,
  options?: {
    existingListings?: Pick<Listing, "id" | "title" | "city" | "address" | "status">[];
    editingListingId?: string;
  },
): ListingSafetyResult {
  const reasons: string[] = [];
  const title = form.title.trim();
  const description = form.description.trim();
  const combined = `${title}\n${description}`;

  // 1. External links / off-platform redirects
  if (EXTERNAL_URL_RE.test(combined)) {
    reasons.push("Виявлено зовнішні посилання в назві або описі");
  }

  // 2. Off-platform payment solicitation / scam keywords
  if (OFF_PLATFORM_SCAM_RE.test(combined)) {
    reasons.push("Виявлено ознаки обходу платформи або підозрілі фінансові пропозиції");
  }

  // 3. Direct phone numbers or emails embedded in listing copy
  if (DIRECT_PHONE_RE.test(combined) || DIRECT_EMAIL_RE.test(combined)) {
    reasons.push("Вказано прямі контакти (телефон або email) у тексті оголошення");
  }

  // 4. Suspicious or unrealistic price (base or seasonal)
  if (isPriceSuspicious(form.price, form.currency)) {
    reasons.push("Підозріла ціна за ніч (занадто низька або аномально висока)");
  } else if (form.seasonal.some((s) => isPriceSuspicious(s.price, form.currency))) {
    reasons.push("Підозріла сезонна ціна (поза реалістичним діапазоном)");
  }

  // 5. Spam / gibberish / placeholder copy
  if (REPEATED_CHARS_RE.test(combined) || PLACEHOLDER_SPAM_RE.test(combined)) {
    reasons.push("Текст оголошення схожий на спам або шаблон-заглушку");
  } else {
    if (title.length >= 12 && uppercaseRatio(title) > 0.8) {
      reasons.push("Назва написана переважно ВЕЛИКИМИ ЛІТЕРАМИ");
    }
    if (description.length >= 30 && uppercaseRatio(description) > 0.75) {
      reasons.push("Опис написаний переважно ВЕЛИКИМИ ЛІТЕРАМИ");
    }
    const words = description.toLowerCase().match(/\p{L}{2,}/gu) ?? [];
    if (words.length >= 10) {
      const uniqueRatio = new Set(words).size / words.length;
      if (uniqueRatio < 0.28) {
        reasons.push("Опис містить занадто багато повторів однакових слів");
      }
    }
  }

  // 6. Coordinates outside Ukraine when Ukraine is selected
  if (
    form.country.trim().toLowerCase() === "україна" &&
    (form.lat < 44.0 || form.lat > 52.5 || form.lng < 22.0 || form.lng > 40.5)
  ) {
    reasons.push("Координати на карті виходять за межі України");
  }

  // 7. Photo integrity (invalid URL or duplicated images to bypass minPhotos)
  const normalizedPhotos = form.photos.map((p) => p.trim()).filter(Boolean);
  if (normalizedPhotos.some((p) => !isValidPhotoUrl(p))) {
    reasons.push("Некоректний формат посилання на фотографію");
  }
  if (new Set(normalizedPhotos).size < normalizedPhotos.length) {
    reasons.push("Виявлено дубльовані фотографії в оголошенні");
  }

  // 8. Potential duplicate listing (same title + city + address)
  if (options?.existingListings?.length) {
    const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, " ");
    const targetTitle = norm(title);
    const targetCity = norm(form.city);
    const targetAddress = norm(form.address);
    const hasDuplicate = options.existingListings.some(
      (l) =>
        l.id !== options.editingListingId &&
        l.status !== "rejected" &&
        norm(l.title) === targetTitle &&
        norm(l.city) === targetCity &&
        norm(l.address) === targetAddress,
    );
    if (hasDuplicate) {
      reasons.push("Знайдено дублікат уже існуючого оголошення за цією адресою");
    }
  }

  if (reasons.length > 0) {
    return {
      passed: false,
      status: "moderation",
      riskLevel: reasons.length >= 2 ? "high" : "medium",
      reasons,
    };
  }

  if (settings.premoderation === true) {
    return {
      passed: true,
      status: "moderation",
      riskLevel: "low",
      reasons: [],
    };
  }

  return {
    passed: true,
    status: "published",
    riskLevel: "low",
    reasons: [],
  };
}

/**
 * Status a listing gets when its owner submits it.
 * Valid, clean listings auto-publish immediately ("published");
 * suspicious listings (or when strict pre-moderation is explicitly enabled)
 * are routed to manual review ("moderation").
 */
export function statusAfterSubmit(
  form?: ListingForm,
  settings?: Settings,
  options?: {
    existingListings?: Pick<Listing, "id" | "title" | "city" | "address" | "status">[];
    editingListingId?: string;
  },
): ListingStatus {
  if (form && settings) {
    return evaluateListingSafety(form, settings, options).status;
  }
  if (settings?.premoderation === true) {
    return "moderation";
  }
  return "published";
}

/** Published and active demo showcase listings of enabled categories and regions are shown to travellers. */
export function isVisibleToTravelers(
  l: Pick<Listing, "status" | "category" | "region" | "isDemo" | "isTest">,
  disabledCategories: string[],
  disabledRegions: string[],
  showDemoListings = true,
  allowTestListings = false,
): boolean {
  if (l.isTest && !allowTestListings) return false;
  const statusVisible =
    l.status === "published" || (l.status === "demo" && showDemoListings);
  if (!statusVisible) return false;
  if (l.isDemo && !showDemoListings) return false;
  return !disabledCategories.includes(l.category) && !disabledRegions.includes(l.region);
}

export type Decision = "approve" | "reject" | "fixes" | "pause" | "block" | "restore";

export const DECISIONS: Record<
  Decision,
  { status: ListingStatus; action: string; label: string; needsReason: boolean }
> = {
  approve: { status: "published", action: "Схвалено до публікації", label: "Схвалити", needsReason: false },
  reject: { status: "rejected", action: "Відхилено", label: "Відхилити", needsReason: true },
  fixes: { status: "needs_fixes", action: "Запитано виправлення", label: "Запросити виправлення", needsReason: true },
  pause: { status: "paused", action: "Публікацію призупинено", label: "Призупинити публікацію", needsReason: true },
  block: { status: "blocked", action: "Об'єкт заблоковано", label: "Заблокувати", needsReason: true },
  restore: { status: "published", action: "Публікацію відновлено", label: "Відновити публікацію", needsReason: false },
};
