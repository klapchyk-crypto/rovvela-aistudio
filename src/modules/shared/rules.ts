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

/**
 * Status a listing gets when its owner submits it.
 * It always goes to review — an owner's submission never publishes by itself.
 */
export function statusAfterSubmit(): ListingStatus {
  return "moderation";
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
