-- ============================================================================
-- ROVVELA NEXT — Atomic Booking, Availability Lock & Payment Webhook RPCs
-- Migration: 202604120003_booking_and_payment_rpcs.sql
-- ============================================================================

-- Atomic server-verified booking creation:
-- 1. Locks listing row FOR UPDATE to serialize concurrent booking requests
-- 2. Rejects blocked calendar days & overlapping active bookings
-- 3. Computes nights, seasonal pricing, extra guest fee, commission & net revenue
-- 4. Inserts booking + locks dates in public.availability inside one transaction
create or replace function public.create_booking_atomic(
  p_booking_id text,
  p_listing_id text,
  p_check_in date,
  p_check_out date,
  p_guests integer,
  p_initial_status text default 'awaiting_payment'
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_listing public.listings%rowtype;
  v_settings public.platform_settings%rowtype;
  v_nights integer;
  v_day date;
  v_day_price numeric(12, 2);
  v_base_total numeric(12, 2) := 0;
  v_extra_guests integer;
  v_total numeric(12, 2);
  v_commission_pct numeric(5, 2);
  v_provider_fee_pct numeric(5, 2);
  v_commission numeric(12, 2);
  v_provider_fee numeric(12, 2);
  v_net_revenue numeric(12, 2);
  v_created public.bookings%rowtype;
  v_status text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_profile from public.profiles where auth_user_id = v_uid limit 1;
  if not found or v_profile.status <> 'active' then
    raise exception 'Обліковий запис недоступний для бронювання';
  end if;

  -- Lock listing to prevent concurrent race conditions
  select * into v_listing from public.listings where id = p_listing_id for update;
  if not found or v_listing.status not in ('published', 'demo') then
    raise exception 'Об''єкт недоступний для бронювання';
  end if;

  if p_check_out <= p_check_in then
    raise exception 'Дата виїзду має бути пізніше дати заїзду';
  end if;

  v_nights := (p_check_out - p_check_in);
  if v_nights < v_listing.min_nights then
    raise exception 'Мінімальний термін проживання: % ночей', v_listing.min_nights;
  end if;

  if p_guests < 1 or p_guests > v_listing.guests then
    raise exception 'Максимум гостей для цього об''єкта: %', v_listing.guests;
  end if;

  -- Check blocked or already booked days in public.availability
  if exists (
    select 1 from public.availability a
    where a.listing_id = p_listing_id
      and a.day >= p_check_in
      and a.day < p_check_out
      and a.status in ('blocked', 'booked')
  ) then
    raise exception 'Обрані дати вже зайняті або заблоковані власником';
  end if;

  -- Check overlapping active bookings
  if exists (
    select 1 from public.bookings b
    where b.listing_id = p_listing_id
      and b.status in ('awaiting_payment', 'pending', 'confirmed')
      and b.is_demo = false
      and daterange(b.check_in, b.check_out, '[)') && daterange(p_check_in, p_check_out, '[)')
  ) then
    raise exception 'Ці дати щойно забронювали інші гості';
  end if;

  -- Sum nightly price including seasonal overrides
  v_day := p_check_in;
  while v_day < p_check_out loop
    select sp.nightly_price
      into v_day_price
      from public.seasonal_prices sp
      where sp.listing_id = p_listing_id
        and v_day >= sp.start_date
        and v_day <= sp.end_date
      order by sp.nightly_price desc
      limit 1;

    v_base_total := v_base_total + coalesce(v_day_price, v_listing.price);
    v_day := v_day + 1;
  end loop;

  v_extra_guests := greatest(0, p_guests - v_listing.included_guests);
  v_total := round(v_base_total + (v_extra_guests * v_listing.extra_guest_fee * v_nights), 2);

  select * into v_settings from public.platform_settings where id = 'platform';
  v_commission_pct := coalesce(
    v_listing.commission_override_pct,
    (v_settings.category_commissions ->> v_listing.category)::numeric,
    v_settings.commission_pct,
    10.00
  );
  v_provider_fee_pct := coalesce(v_settings.provider_fee_pct, 2.00);
  v_commission := round(v_total * v_commission_pct / 100.0, 2);
  v_provider_fee := round(v_total * v_provider_fee_pct / 100.0, 2);
  v_net_revenue := round(v_commission - v_provider_fee, 2);

  v_status := case when p_initial_status = 'pending' then 'pending' else 'awaiting_payment' end;

  insert into public.bookings (
    id, listing_id, traveler_id, traveler_auth_uid, host_id, host_auth_uid,
    check_in, check_out, guests, nights, total_amount,
    commission_amount, commission_pct, provider_fee_pct, provider_fee, net_platform_revenue,
    currency, status, payment_status, is_demo
  )
  values (
    p_booking_id, v_listing.id, v_profile.id, v_uid, v_listing.host_id, v_listing.host_auth_uid,
    p_check_in, p_check_out, p_guests, v_nights, v_total,
    v_commission, v_commission_pct, v_provider_fee_pct, v_provider_fee, v_net_revenue,
    v_listing.currency, v_status, 'unpaid', false
  )
  returning * into v_created;

  -- Reserve dates in availability table
  v_day := p_check_in;
  while v_day < p_check_out loop
    insert into public.availability (listing_id, day, status, booking_id, host_auth_uid)
    values (v_listing.id, v_day, 'booked', v_created.id, v_listing.host_auth_uid)
    on conflict (listing_id, day) do update
      set status = 'booked',
          booking_id = excluded.booking_id
      where public.availability.status = 'available';
    v_day := v_day + 1;
  end loop;

  return v_created;
end;
$$;

grant execute on function public.create_booking_atomic(text, text, date, date, integer, text) to authenticated;

-- Atomic booking cancellation: releases availability locks & updates booking status
create or replace function public.cancel_booking_atomic(
  p_booking_id text,
  p_refund_amount numeric default 0,
  p_refund_ref text default null,
  p_refund_reason text default null
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings%rowtype;
  v_updated public.bookings%rowtype;
  v_next_payment_status text;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Бронювання не знайдено';
  end if;

  if auth.role() <> 'service_role'
     and not public.is_admin()
     and v_booking.traveler_auth_uid <> v_uid
     and v_booking.host_auth_uid <> v_uid then
    raise exception 'Недостатньо прав для скасування цього бронювання';
  end if;

  v_next_payment_status := v_booking.payment_status;
  if coalesce(p_refund_amount, 0) > 0 then
    v_next_payment_status := case
      when p_refund_amount >= v_booking.total_amount then 'refunded'
      else 'partial_refund'
    end;
  end if;

  update public.bookings
  set status = 'cancelled',
      payment_status = v_next_payment_status,
      refund_amount = greatest(refund_amount, coalesce(p_refund_amount, 0)),
      refund_ref = coalesce(p_refund_ref, refund_ref),
      refund_reason = coalesce(p_refund_reason, refund_reason),
      updated_at = now()
  where id = p_booking_id
  returning * into v_updated;

  delete from public.availability
  where booking_id = p_booking_id and status = 'booked';

  return v_updated;
end;
$$;

grant execute on function public.cancel_booking_atomic(text, numeric, text, text) to authenticated;

-- Server-only payment confirmation (called via service_role after verified webhook)
create or replace function public.confirm_booking_payment_atomic(
  p_booking_id text,
  p_order_id text,
  p_provider text,
  p_mode text,
  p_transaction_ref text default null
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
  v_updated public.bookings%rowtype;
  v_day date;
begin
  if auth.role() <> 'service_role' and not public.is_admin() then
    raise exception 'Only service_role or admin may confirm verified payments';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Бронювання не знайдено';
  end if;

  update public.bookings
  set status = case when status in ('awaiting_payment', 'pending') then 'confirmed' else status end,
      payment_status = 'paid',
      payment_order_id = p_order_id,
      payment_provider = p_provider,
      payment_mode = p_mode,
      updated_at = now()
  where id = p_booking_id
  returning * into v_updated;

  v_day := v_booking.check_in;
  while v_day < v_booking.check_out loop
    insert into public.availability (listing_id, day, status, booking_id, host_auth_uid)
    values (v_booking.listing_id, v_day, 'booked', v_booking.id, v_booking.host_auth_uid)
    on conflict (listing_id, day) do update
      set status = 'booked',
          booking_id = excluded.booking_id;
    v_day := v_day + 1;
  end loop;

  return v_updated;
end;
$$;

grant execute on function public.confirm_booking_payment_atomic(text, text, text, text, text) to service_role, authenticated;
