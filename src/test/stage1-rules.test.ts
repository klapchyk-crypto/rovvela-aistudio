import { beforeEach, describe, expect, it } from 'vitest';
import { buildSeed } from '../modules/shared/seed';
import { DECISIONS, isVisibleToTravelers, statusAfterSubmit } from '../modules/shared/rules';
import { bookingIssue } from '../modules/shared/booking-rules';
import { parseHomeSearch } from '../modules/travel/search';
import {
  addReview,
  createBooking,
  createTicket,
  getState,
  markThreadRead,
  moderate,
  refundBooking,
  replyReview,
  replyTicket,
  replyUserTicket,
  resetDemo,
  saveDraft,
  sendThreadMessage,
  sendTravelerMessage,
  setBookingStatus,
  setRole,
  setState,
  setTicketStatus,
  submitDraft,
  toggleFavorite,
} from '../modules/shared/store';

describe('Stage 1 demo integration',()=>{
 beforeEach(()=>{resetDemo();setRole('host')});
 it('auto-publishes a valid clean host draft immediately and routes suspicious drafts to moderation',()=>{
  const seed=buildSeed();const form=seed.listings[0];if(!form)throw new Error('Missing fixture');
  saveDraft({listingId:'',step:8,agreed:true,savedAt:'',form:{...form,title:'Свіжий будинок біля лісу',address:'вул. Соснова, 42'}});
  const id=submitDraft();
  const l=getState().listings.find(x=>x.id===id);
  expect(l?.status).toBe('published');
  expect(statusAfterSubmit()).toBe('published');
  if(!l)throw new Error('Missing submitted listing');
  expect(isVisibleToTravelers(l,[],[])).toBe(true);
  expect(getState().draft).toBe(null);

  saveDraft({listingId:'',step:8,agreed:true,savedAt:'',form:{...form,title:'Дешевий котедж передоплата на картку',address:'вул. Тестова, 99',description:'Пишіть у Telegram: @scammer_host, оплата на карту Приват без комісії! https://evil.example.com'}});
  const flaggedId=submitDraft();
  const flagged=getState().listings.find(x=>x.id===flaggedId);
  expect(flagged?.status).toBe('moderation');
  if(!flagged)throw new Error('Missing flagged listing');
  expect(isVisibleToTravelers(flagged,[],[])).toBe(false);
 });
 it('publishes only after approval and notifies the host with an audit entry',()=>{
  const l=getState().listings[0];if(!l)throw new Error('Missing fixture');setRole('admin');moderate(l.id,'approve','');
  const next=getState();expect(next.listings.find(x=>x.id===l.id)?.status).toBe('published');expect(next.notices[0]?.hostId).toBe(l.hostId);expect(next.audit[0]?.action).toBe('Схвалено до публікації');
 });
 it.each(['reject','fixes','pause','block'] as const)('%s requires a written reason and removes public visibility',decision=>{
  const l=getState().listings[0];if(!l)throw new Error('Missing fixture');setRole('admin');moderate(l.id,decision,'');expect(getState().listings.find(x=>x.id===l.id)?.status).toBe(l.status);
  moderate(l.id,decision,'Потрібно перевірити дані');const changed=getState().listings.find(x=>x.id===l.id);expect(changed?.status).toBe(DECISIONS[decision].status);if(!changed)throw new Error('Missing listing');expect(isVisibleToTravelers(changed,[],[])).toBe(false);
 });
 it('hides disabled categories and regions from travel',()=>{const l=getState().listings[0];if(!l)throw new Error('Missing fixture');expect(isVisibleToTravelers({...l,status:'published'},[l.category],[])).toBe(false);expect(isVisibleToTravelers({...l,status:'published'},[],[l.region])).toBe(false)});
 it('creates a pending demo booking and notifies its owner',()=>{const l=getState().listings[0];if(!l)throw new Error('Missing fixture');setState(s=>({...s,bookings:[],listings:s.listings.map(x=>x.id===l.id?{...x,status:'published',blockedDates:[]}:x)}));setRole('traveler');const id=createBooking(l.id,'2027-03-10','2027-03-20',1);expect(getState().bookings.find(b=>b.id===id)?.status).toBe('pending');expect(getState().notices[0]?.hostId).toBe(l.hostId)});
 it('prevents two overlapping requests from both being confirmed',()=>{
  const l=getState().listings[0];if(!l)throw new Error('Missing fixture');
  setState(s=>({...s,bookings:[],listings:s.listings.map(x=>x.id===l.id?{...x,status:'published',blockedDates:[]}:x)}));
  setRole('traveler');const first=createBooking(l.id,'2027-03-10','2027-03-20',1);const second=createBooking(l.id,'2027-03-12','2027-03-22',1);
  setRole('host');setBookingStatus(first,'confirmed');expect(()=>setBookingStatus(second,'confirmed')).toThrow();expect(getState().bookings.find(b=>b.id===second)?.status).toBe('pending');
 });
 it('syncs payments when confirming, completing, and cancelling a paid booking',()=>{
  const l=getState().listings[0];if(!l)throw new Error('Missing fixture');
  setState(s=>({...s,bookings:[],payments:[],listings:s.listings.map(x=>x.id===l.id?{...x,status:'published',blockedDates:[]}:x)}));
  setRole('traveler');const b1=createBooking(l.id,'2027-04-01','2027-04-04',1);
  setRole('host');setBookingStatus(b1,'confirmed');
  expect(getState().payments.find(p=>p.bookingId===b1&&p.type==='payout')?.status).toBe('pending');
  setBookingStatus(b1,'completed');
  expect(getState().payments.find(p=>p.bookingId===b1&&p.type==='payout')?.status).toBe('success');

  setRole('traveler');const b2=createBooking(l.id,'2027-04-10','2027-04-13',1);
  setRole('host');setBookingStatus(b2,'confirmed');
  setRole('traveler');setBookingStatus(b2,'cancelled');
  expect(getState().payments.some(p=>p.bookingId===b2&&p.type==='refund')).toBe(true);
  expect(getState().payments.some(p=>p.bookingId===b2&&(p.type==='payout'||p.type==='commission'))).toBe(false);
 });
 it('allows reviews only after completed trips and blocks duplicates',()=>{
  const l=getState().listings[0];if(!l)throw new Error('Missing fixture');
  setState(s=>({...s,bookings:[],reviews:[],listings:s.listings.map(x=>x.id===l.id?{...x,status:'published',blockedDates:[],reviewsCount:0,rating:0}:x)}));
  setRole('traveler');
  expect(()=>addReview(l.id,5,'Чудове місце')).toThrow();
  const bid=createBooking(l.id,'2027-05-01','2027-05-04',1);
  setRole('host');setBookingStatus(bid,'confirmed');setBookingStatus(bid,'completed');
  setRole('traveler');
  const rid=addReview(l.id,5,'Чисто та затишно!');
  expect(getState().reviews.find(r=>r.id===rid)?.rating).toBe(5);
  expect(()=>addReview(l.id,4,'Повторний відгук')).toThrow();
 });
 it('supports traveler-host messaging and support tickets across roles',()=>{
  const l=getState().listings[0];if(!l)throw new Error('Missing fixture');
  setState(s=>({...s,threads:[],tickets:[]}));
  setRole('traveler');
  const tid=sendTravelerMessage(l.id,'Доброго дня! Чи є генератор?');
  expect(getState().threads.find(t=>t.id===tid)?.unread).toBe(true);
  setRole('host');
  sendThreadMessage(tid,'Так, резервне живлення є.');
  expect(getState().threads.find(t=>t.id===tid)?.messages).toHaveLength(2);
  expect(getState().threads.find(t=>t.id===tid)?.unread).toBe(false);

  const supId=createTicket('host','Питання по календарю','Як закрити дати на свята?');
  replyUserTicket(supId,'Уточнення по об’єкту');
  setRole('admin');
  replyTicket(supId,'Натисніть на дату в розділі Календар');
  const ticket=getState().tickets.find(t=>t.id===supId);
  expect(ticket?.status).toBe('in_progress');
  expect(ticket?.messages).toHaveLength(3);
 });
 it('keeps an incomplete draft instead of falsely submitting it',()=>{saveDraft({listingId:'',step:8,agreed:false,savedAt:'',form:getState().listings[0] ?? (()=>{throw new Error('Missing fixture')})()});expect(()=>submitDraft()).toThrow();expect(getState().draft).not.toBe(null)});
 it('blocks non-admins from mutating completed or cancelled bookings',()=>{
  const l=getState().listings[0];if(!l)throw new Error('Missing fixture');
  setState(s=>({...s,bookings:[],listings:s.listings.map(x=>x.id===l.id?{...x,status:'published',blockedDates:[]}:x)}));
  setRole('traveler');const bid=createBooking(l.id,'2027-06-01','2027-06-03',1);
  setRole('host');setBookingStatus(bid,'confirmed');setBookingStatus(bid,'completed');
  expect(()=>setBookingStatus(bid,'cancelled')).toThrow();
 });
 it('completes the full 14-step Stage 1 E2E lifecycle across Host, Control, and Travel',()=>{
  const seed=buildSeed();const base=seed.listings[0];if(!base)throw new Error('Missing fixture');
  // 1-2. Host creates new valid listing -> auto-publishes immediately, visible in Travel
  setRole('host');
  saveDraft({listingId:'',step:8,agreed:true,savedAt:'',form:{...base,title:'Лісовий глемпінг Синевир',address:'урочище Синевир, 7',blockedDates:[]}});
  const listingId=submitDraft();
  const submitted=getState().listings.find(x=>x.id===listingId);
  expect(submitted?.status).toBe('published');
  expect(submitted && isVisibleToTravelers(submitted,[],[])).toBe(true);
  expect(getState().notices.some(n=>n.text.includes('Лісовий глемпінг Синевир'))).toBe(true);

  // 3-4. Admin can perform post-publication pause & restore with audit log
  setRole('admin');
  moderate(listingId,'pause','Планова перевірка якості');
  expect(getState().listings.find(x=>x.id===listingId)?.status).toBe('paused');
  moderate(listingId,'restore','');
  const published=getState().listings.find(x=>x.id===listingId);
  expect(published?.status).toBe('published');
  expect(published && isVisibleToTravelers(published,[],[])).toBe(true);
  expect(getState().audit[0]?.target).toBe('Лісовий глемпінг Синевир');

  // 5. Traveler favorites and creates pending booking -> host notified
  setRole('traveler');
  toggleFavorite(listingId);
  expect(getState().favorites).toContain(listingId);
  const bookingId=createBooking(listingId,'2027-07-10','2027-07-14',2);
  expect(getState().bookings.find(b=>b.id===bookingId)?.status).toBe('pending');
  expect(getState().notices.some(n=>n.bookingId===bookingId)).toBe(true);

  // 6-7. Host confirms -> locks dates, creates demo payment/commission/payout, visible in Control
  setRole('host');
  setBookingStatus(bookingId,'confirmed');
  expect(getState().bookings.find(b=>b.id===bookingId)?.status).toBe('confirmed');
  expect(getState().payments.find(p=>p.bookingId===bookingId&&p.type==='payment')?.status).toBe('success');
  expect(getState().payments.find(p=>p.bookingId===bookingId&&p.type==='commission')?.status).toBe('success');
  expect(getState().payments.find(p=>p.bookingId===bookingId&&p.type==='payout')?.status).toBe('pending');
  setRole('traveler');
  expect(()=>createBooking(listingId,'2027-07-11','2027-07-13',1)).toThrow();

  // 8. Second booking cancel + refund -> refund record created, payout/commission cleared, dates freed
  const b2=createBooking(listingId,'2027-08-01','2027-08-04',1);
  setRole('host');
  setBookingStatus(b2,'confirmed');
  setRole('admin');
  refundBooking(b2,'Гість змінив плани');
  refundBooking(b2,'Повторна спроба');
  expect(getState().bookings.find(b=>b.id===b2)?.status).toBe('cancelled');
  expect(getState().payments.filter(p=>p.bookingId===b2&&p.type==='refund')).toHaveLength(1);
  expect(getState().payments.some(p=>p.bookingId===b2&&(p.type==='commission'||p.type==='payout'))).toBe(false);
  expect(bookingIssue(published!,getState().bookings,'2027-08-01','2027-08-04',1,'2027-01-01')).toBe('');

  // 9. Host completes first booking -> payout becomes success
  setRole('host');
  setBookingStatus(bookingId,'completed');
  expect(getState().payments.find(p=>p.bookingId===bookingId&&p.type==='payout')?.status).toBe('success');

  // 10-11. Traveler submits review -> Host replies
  setRole('traveler');
  const reviewId=addReview(listingId,5,'Неймовірний краєвид і чистий будиночок!');
  expect(getState().listings.find(x=>x.id===listingId)?.rating).toBe(5);
  expect(getState().listings.find(x=>x.id===listingId)?.reviewsCount).toBe(1);
  setRole('host');
  replyReview(reviewId,'Дякуємо за візит, чекаємо знову!');
  expect(getState().reviews.find(r=>r.id===reviewId)?.reply).toBe('Дякуємо за візит, чекаємо знову!');

  // 12. Traveler <-> Host messaging
  setRole('traveler');
  const threadId=sendTravelerMessage(listingId,'Чи є дрова для мангалу?');
  setRole('host');
  markThreadRead(threadId);
  sendThreadMessage(threadId,'Так, перша в’язка безкоштовна.');
  expect(getState().threads.find(t=>t.id===threadId)?.messages).toHaveLength(2);
  expect(getState().threads.find(t=>t.id===threadId)?.unread).toBe(false);

  // 13. Support ticket + Admin reply & resolution
  setRole('traveler');
  const ticketId=createTicket('traveler','Уточнення по заїзду','Підкажіть маршрут на авто.');
  replyUserTicket(ticketId,'Їдемо зі Львова.');
  setRole('admin');
  replyTicket(ticketId,'Траса М06 до Нижніх Воріт, далі 25 км.');
  setTicketStatus(ticketId,'resolved');
  expect(getState().tickets.find(t=>t.id===ticketId)?.status).toBe('resolved');
  expect(getState().tickets.find(t=>t.id===ticketId)?.messages).toHaveLength(3);

  // 14. Persistence snapshot in localStorage survives across reads
  const persistedRaw=window.localStorage.getItem('rovela-next-demo');
  expect(persistedRaw).toBeTruthy();
  const persisted=JSON.parse(persistedRaw!);
  expect(persisted.listings.some((x:{id:string})=>x.id===listingId)).toBe(true);
  expect(persisted.bookings.some((b:{id:string;status:string})=>b.id===bookingId&&b.status==='completed')).toBe(true);
  expect(persisted.reviews.some((r:{id:string})=>r.id===reviewId)).toBe(true);
  expect(persisted.threads.some((t:{id:string})=>t.id===threadId)).toBe(true);
  expect(persisted.tickets.some((t:{id:string;status:string})=>t.id===ticketId&&t.status==='resolved')).toBe(true);
 });
});
describe('Shared booking availability & search filters',()=>{
 const l={id:'check',minNights:2,guests:4,blockedDates:['2027-02-12']};
 it('rejects impossible calendar dates',()=>expect(bookingIssue(l,[],'2027-02-30','2027-03-05',2,'2027-01-01')).not.toBe(''));
 it('requires two nights',()=>expect(bookingIssue(l,[],'2027-02-10','2027-02-11',2,'2027-01-01')).not.toBe(''));
 it('rejects closed nights',()=>expect(bookingIssue(l,[],'2027-02-11','2027-02-14',2,'2027-01-01')).not.toBe(''));
 it('rejects confirmed overlaps',()=>expect(bookingIssue(l,[{listingId:'check',status:'confirmed',from:'2027-02-20',to:'2027-02-24'}],'2027-02-19','2027-02-22',2,'2027-01-01')).not.toBe(''));
 it('allows departure-day turnover',()=>expect(bookingIssue(l,[{listingId:'check',status:'confirmed',from:'2027-02-20',to:'2027-02-24'}],'2027-02-24','2027-02-26',2,'2027-01-01')).toBe(''));
 it('rejects more than four guests',()=>expect(bookingIssue(l,[],'2027-02-24','2027-02-26',5,'2027-01-01')).not.toBe(''));
 it('parses amenities and features query parameters',()=>{
  expect(parseHomeSearch({amenities:'wifi,parking',features:['Вид на гори']})).toEqual({
   amenities:['wifi','parking'],
   features:['Вид на гори'],
  });
 });
});
