import type { Currency } from "./types";

const SYMBOL: Record<Currency, string> = { UAH: "₴", EUR: "€", USD: "$" };
const MONTHS = ["січ", "лют", "бер", "кві", "тра", "чер", "лип", "сер", "вер", "жов", "лис", "гру"];
export const MONTHS_FULL = [
  "Січень", "Лютий", "Березень", "Квітень", "Травень", "Червень",
  "Липень", "Серпень", "Вересень", "Жовтень", "Листопад", "Грудень",
];

export function groupDigits(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}

export function money(n: number, currency: Currency = "UAH"): string {
  return `${groupDigits(n)}\u00a0${SYMBOL[currency]}`;
}

export function shortMoney(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(".", ",")} млн ₴`;
  if (n >= 10_000) return `${Math.round(n / 1000)} тис ₴`;
  return money(n);
}

/** "2026-12-11" or ISO timestamp → "11 гру 2026" */
export function fmtDate(iso: string, withYear = true): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  const month = MONTHS[Number(m) - 1] ?? "";
  return withYear ? `${Number(d)} ${month} ${y}` : `${Number(d)} ${month}`;
}

export function fmtDateTime(iso: string): string {
  if (!iso) return "—";
  return `${fmtDate(iso)}, ${iso.slice(11, 16)}`;
}

export function toISODate(d: Date): string {
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function nightsBetween(from: string, to: string): number {
  if (!from || !to) return 0;
  const a = new Date(`${from}T12:00:00`).getTime();
  const b = new Date(`${to}T12:00:00`).getTime();
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return `${n} ${one}`;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${n} ${few}`;
  return `${n} ${many}`;
}

export const guestsLabel = (n: number) => plural(n, "гість", "гості", "гостей");
export const nightsLabel = (n: number) => plural(n, "ніч", "ночі", "ночей");
