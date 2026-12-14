-- ============================================================================
-- ROVVELA — Migration 0011: Calendar Block Reasons & Atomic Booking Workflow
-- ============================================================================
-- Safe, additive, idempotent migration.
-- Preserves ALL existing tables, data, profiles, listings, bookings, and RLS.
-- Adds:
--   1. `public.availability.reason` (optional owner reason for closed dates)
--   2. `public.bookings.expires_at` (optional hold expiration for pending/unpaid requests)
--   3. `'rejected'` booking status alongside existing statuses + updated GIST exclusion
--   4. Atomic RPCs:
--      - `public.confirm_booking_atomic(p_booking_id text)`
--      - `public.reject_booking_atomic(p_booking_id text, p_reason text default null)`
--      - `public.release_expired_booking_holds()`
-- ============================================================================

-- 1. Optional owner reason on availability rows
alter table public.availability
  add column if not exists reason text not null default '';

-- 2. Optional expiration timestamp on pending/awaiting_payment booking holds
alter table public.bookings
  add column if not exists expires_at timestamptz;

-- 3. Allow 'rejected' in bookings.status check constraint safely (without touching payment_status constraint)
do $$
declare
  v_constraint text;
begin
  for v_constraint in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'bookings'
      and con.contype = 'c'
      and (
        con.conname = 'bookings_status_check'
        or (
          pg_get_constraintdef(con.oid) like '%awaiting_payment%'
          and pg_get_constraintdef(con.oid) not like '%payment_status%'
        )
      )
  loop
    execute format('alter table public.bookings drop constraint %I', v_constraint);
  end loop;
end $$;

alter table public.bookings
  add constraint bookings_status_check
  check (status in ('awaiting_payment', 'pending', 'confirmed', 'completed', 'rejected', 'cancelled'));

-- Ensure exclusion constraints ignore rejected/cancelled/completed bookings while preserving DEMO/TEST isolation
alter table public.bookings
  drop constraint if exists bookings_no_overlap_active;

alter table public.bookings
  drop constraint if exists bookings_no_overlap_active_live;

alter table public.bookings
  add constraint bookings_no_overlap_active_live
  exclude using gist (
    listing_id with =,
    daterange(check_in, check_out, '[)') with &&
  )
  where (
    status in ('awaiting_payment', 'pending', 'confirmed')
    and coalesce(is_demo, false) = false
    and coalesce(is_test, false) = false
  );

-- Keep host RLS update policy aligned with the new 'rejected' status
drop policy if exists "bookings_update_party_or_admin" on public.bookings;
create policy "bookings_update_party_or_admin" on public.bookings
  for update using (
    traveler_auth_uid = auth.uid()
    or host_auth_uid = auth.uid()
    or public.is_admin()
  )
  with check (
    public.is_admin()
    or (traveler_auth_uid = auth.uid() and status in ('awaiting_payment', 'pending', 'cancelled'))
    or (host_auth_uid = auth.uid() and status in ('pending', 'confirmed', 'completed', 'rejected', 'cancelled'))
  );

-- 4. Atomic host/admin booking confirmation with row locking, overlap & blocked-date verification
create or replace function public.confirm_booking_atomic(
  p_booking_id text
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings%rowtype;
  v_day date;
  v_conflict_count int;
begin
  if v_uid is null then
    raise exception 'Потрібна авторизація для підтвердження бронювання';
  end if;

  select * into v_booking
  from public.bookings
  where id = p_booking_id
  for update;

  if not found then
    raise exception 'Бронювання не знайдено';
  end if;

  if not (v_booking.host_auth_uid = v_uid or public.is_admin()) then
    raise exception 'Недостатньо прав для підтвердження цього бронювання';
  end if;

  if v_booking.status in ('cancelled', 'rejected', 'completed') then
    raise exception 'Неможливо підтвердити скасоване, відхилене або завершене бронювання';
  end if;

  -- Lock listing row to serialize concurrent confirmation attempts
  perform 1 from public.listings where id = v_booking.listing_id for update;

  if coalesce(v_booking.is_test, false) = false then
    -- Check owner-blocked dates across stay nights [check_in, check_out)
    select count(*) into v_conflict_count
    from public.availability
    where listing_id = v_booking.listing_id
      and status = 'blocked'
      and day >= v_booking.check_in
      and day < v_booking.check_out;

    if v_conflict_count > 0 then
      raise exception 'Частина обраних дат закрита власником у календарі';
    end if;

    -- Check overlapping confirmed bookings (half-open interval allows check_out = next check_in)
    select count(*) into v_conflict_count
    from public.bookings
    where listing_id = v_booking.listing_id
      and id <> v_booking.id
      and coalesce(is_demo, false) = false
      and coalesce(is_test, false) = false
      and status = 'confirmed'
      and check_in < v_booking.check_out
      and check_out > v_booking.check_in;

    if v_conflict_count > 0 then
      raise exception 'Ці дати вже зайняті іншим підтвердженим бронюванням';
    end if;
  end if;

  update public.bookings
  set status = 'confirmed',
      expires_at = null,
      updated_at = now()
  where id = p_booking_id
  returning * into v_booking;

  if coalesce(v_booking.is_test, false) = false then
    v_day := v_booking.check_in;
    while v_day < v_booking.check_out loop
      insert into public.availability (listing_id, day, status, booking_id, host_auth_uid, reason)
      values (v_booking.listing_id, v_day, 'booked', v_booking.id, v_booking.host_auth_uid, '')
      on conflict (listing_id, day) do update
        set status = 'booked',
            booking_id = excluded.booking_id,
            host_auth_uid = excluded.host_auth_uid,
            reason = '';
      v_day := v_day + 1;
    end loop;
  end if;

  return v_booking;
end;
$$;

grant execute on function public.confirm_booking_atomic(text) to authenticated;

-- 5. Atomic host/admin booking rejection (sets status='rejected' and frees availability locks)
create or replace function public.reject_booking_atomic(
  p_booking_id text,
  p_reason text default null
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings%rowtype;
begin
  if v_uid is null then
    raise exception 'Потрібна авторизація для відхилення бронювання';
  end if;

  select * into v_booking
  from public.bookings
  where id = p_booking_id
  for update;

  if not found then
    raise exception 'Бронювання не знайдено';
  end if;

  if not (v_booking.host_auth_uid = v_uid or public.is_admin()) then
    raise exception 'Недостатньо прав для відхилення цього бронювання';
  end if;

  if v_booking.status in ('completed', 'cancelled') and not public.is_admin() then
    raise exception 'Завершене або скасоване бронювання неможливо відхилити';
  end if;

  update public.bookings
  set status = 'rejected',
      refund_reason = coalesce(nullif(trim(p_reason), ''), refund_reason, 'Відхилено власником'),
      expires_at = null,
      updated_at = now()
  where id = p_booking_id
  returning * into v_booking;

  delete from public.availability
  where booking_id = p_booking_id
    and status = 'booked';

  return v_booking;
end;
$$;

grant execute on function public.reject_booking_atomic(text, text) to authenticated;

-- 6. Auto-release expired unpaid booking holds (callable via cron or server maintenance)
create or replace function public.release_expired_booking_holds()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_released int := 0;
  v_rec record;
begin
  for v_rec in
    select id
    from public.bookings
    where status in ('awaiting_payment', 'pending')
      and coalesce(payment_status, 'unpaid') in ('unpaid', 'pending', 'failed')
      and expires_at is not null
      and expires_at < now()
    for update skip locked
  loop
    update public.bookings
    set status = 'cancelled',
        refund_reason = coalesce(refund_reason, 'Термін очікування підтвердження/оплати вичерпано'),
        updated_at = now()
    where id = v_rec.id;

    delete from public.availability
    where booking_id = v_rec.id
      and status = 'booked';

    v_released := v_released + 1;
  end loop;

  return v_released;
end;
$$;

grant execute on function public.release_expired_booking_holds() to service_role;

notify pgrst, 'reload schema';
