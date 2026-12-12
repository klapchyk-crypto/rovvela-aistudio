import { hasBlockedNight } from './pricing';
import { nightsBetween, toISODate } from './format';
import type { Booking, Listing } from './types';
/** One availability check for catalogue, form and browser-store writes. */
export function bookingIssue(listing: Pick<Listing,'id'|'minNights'|'guests'|'blockedDates'>, bookings: Pick<Booking,'listingId'|'status'|'from'|'to'>[], from:string,to:string,guests:number,today=toISODate(new Date())):string {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||!Number.isFinite(Date.parse(from))||!Number.isFinite(Date.parse(to))||new Date(from).toISOString().slice(0,10)!==from||new Date(to).toISOString().slice(0,10)!==to) return 'Оберіть коректні дати';
 if(from<today) return 'Дата заїзду не може бути в минулому';
 const nights=nightsBetween(from,to);
 if(nights<listing.minNights) return `Мінімальний термін — ${listing.minNights} ночей`;
 if(!Number.isInteger(guests)||guests<1||guests>listing.guests) return 'Перевищено кількість гостей';
 if(hasBlockedNight(listing.blockedDates,from,to)) return 'Частина цих дат закрита власником';
 if(bookings.some(b=>b.listingId===listing.id&&b.status==='confirmed'&&from<b.to&&to>b.from)) return 'Ці дати вже заброньовано';
 return '';
}
