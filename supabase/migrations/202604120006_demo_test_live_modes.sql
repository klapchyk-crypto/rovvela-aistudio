-- ============================================================================
-- ROVVELA NEXT — DEMO / TEST / LIVE Separation, Tester RBAC & Safe Test Cleanup
-- Migration: 202604120006_demo_test_live_modes.sql
-- Additive & idempotent. Never drops tables or deletes real/demo records.
-- ============================================================================

-- 1. Additive mode & test-isolation columns
alter table public.profiles
  add column if not exists is_tester boolean not null default false;

alter table public.listings
  add column if not exists is_test boolean not null default false;

alter table public.bookings
  add column if not exists is_test boolean not null default false;

alter table public.payments
  add column if not exists is_test boolean not null default false;

alter table public.payment_transactions
  add column if not exists is_test boolean not null default false;

alter table public.notifications
  add column if not exists is_test boolean not null default false;

alter table public.platform_settings
  add column if not exists test_mode_enabled boolean not null default true;

alter table public.platform_settings
  add column if not exists live_payments_enabled boolean not null default false;

-- Ensure safe default platform switches (demo visible, test mode ON, live payments OFF)
update public.platform_settings
set show_demo_listings = coalesce(show_demo_listings, true),
    test_mode_enabled = coalesce(test_mode_enabled, true),
    live_payments_enabled = coalesce(live_payments_enabled, false)
where id = 'platform';

create index if not exists idx_profiles_is_tester on public.profiles (is_tester) where is_tester = true;
create index if not exists idx_listings_is_test on public.listings (is_test) where is_test = true;
create index if not exists idx_bookings_is_test on public.bookings (is_test) where is_test = true;
create index if not exists idx_payments_is_test on public.payments (is_test) where is_test = true;
create index if not exists idx_payment_tx_is_test on public.payment_transactions (is_test) where is_test = true;
create index if not exists idx_notifications_is_test on public.notifications (is_test) where is_test = true;

-- 2. Helper functions for TEST MODE & RBAC
create or replace function public.is_tester_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.auth_user_id = auth.uid()
      and p.status = 'active'
      and (p.role = 'admin' or p.is_tester = true)
  );
$$;

create or replace function public.is_test_mode_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select s.test_mode_enabled from public.platform_settings s where s.id = 'platform'),
    true
  );
$$;

-- 3. Strengthen privilege-escalation guard: also block non-admin self-grant of is_tester
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Allow service_role, direct DB admin roles, and verified platform admins
  if auth.role() = 'service_role'
     or current_user in ('postgres', 'supabase_admin')
     or public.is_admin() then
    return new;
  end if;

  if new.role = 'admin' and old.role <> 'admin' then
    raise exception 'Insufficient permissions: cannot self-assign admin role';
  end if;

  if new.status <> old.status then
    raise exception 'Insufficient permissions: cannot change account status';
  end if;

  if new.is_tester is distinct from old.is_tester then
    raise exception 'Insufficient permissions: cannot self-assign tester privileges';
  end if;

  if new.auth_user_id is distinct from old.auth_user_id then
    raise exception 'Insufficient permissions: cannot reassign auth_user_id';
  end if;

  return new;
end;
$$;

-- 4. Update listings / photos / amenities RLS to strictly hide is_test listings from regular visitors
drop policy if exists "listings_public_read" on public.listings;
create policy "listings_public_read" on public.listings
  for select using (
    (status in ('published', 'demo') and is_test = false)
    or (is_test = true and (host_auth_uid = auth.uid() or public.is_tester_or_admin()))
    or host_auth_uid = auth.uid()
    or public.is_admin()
  );

drop policy if exists "listings_host_insert" on public.listings;
create policy "listings_host_insert" on public.listings
  for insert with check (
    public.is_admin()
    or (
      auth.uid() is not null
      and host_auth_uid = auth.uid()
      and is_demo = false
      and (
        (is_test = false and status in ('draft', 'pending', 'moderation'))
        or (
          is_test = true
          and public.is_tester_or_admin()
          and public.is_test_mode_enabled()
          and status in ('draft', 'pending', 'moderation', 'published')
        )
      )
    )
  );

drop policy if exists "listings_host_or_admin_update" on public.listings;
create policy "listings_host_or_admin_update" on public.listings
  for update using (
    host_auth_uid = auth.uid()
    or public.is_admin()
  )
  with check (
    public.is_admin()
    or (
      host_auth_uid = auth.uid()
      and is_demo = false
      and (
        (is_test = false and status in ('draft', 'pending', 'moderation', 'paused', 'archived'))
        or (
          is_test = true
          and public.is_tester_or_admin()
          and status in ('draft', 'pending', 'moderation', 'published', 'paused', 'archived')
        )
      )
    )
  );

drop policy if exists "listing_photos_read" on public.listing_photos;
create policy "listing_photos_read" on public.listing_photos
  for select using (
    exists (
      select 1 from public.listings l
      where l.id = listing_id
        and (
          (l.status in ('published', 'demo') and l.is_test = false)
          or (l.is_test = true and (l.host_auth_uid = auth.uid() or public.is_tester_or_admin()))
          or l.host_auth_uid = auth.uid()
          or public.is_admin()
        )
    )
  );

drop policy if exists "listing_amenities_read" on public.listing_amenities;
create policy "listing_amenities_read" on public.listing_amenities
  for select using (
    exists (
      select 1 from public.listings l
      where l.id = listing_id
        and (
          (l.status in ('published', 'demo') and l.is_test = false)
          or (l.is_test = true and (l.host_auth_uid = auth.uid() or public.is_tester_or_admin()))
          or l.host_auth_uid = auth.uid()
          or public.is_admin()
        )
    )
  );

-- 5. Separate LIVE vs TEST booking overlap constraints so test bookings never block real users
alter table public.bookings drop constraint if exists bookings_no_overlap_active;
alter table public.bookings
  add constraint bookings_no_overlap_active
  exclude using gist (
    listing_id with =,
    daterange(check_in, check_out, '[)') with &&
  )
  where (status in ('awaiting_payment', 'pending', 'confirmed') and is_demo = false and is_test = false);

alter table public.bookings drop constraint if exists bookings_no_overlap_test;
alter table public.bookings
  add constraint bookings_no_overlap_test
  exclude using gist (
    listing_id with =,
    daterange(check_in, check_out, '[)') with &&
  )
  where (status in ('awaiting_payment', 'pending', 'confirmed') and is_test = true);

drop policy if exists "bookings_insert_traveler" on public.bookings;
create policy "bookings_insert_traveler" on public.bookings
  for insert with check (
    public.is_admin()
    or (
      auth.uid() is not null
      and traveler_auth_uid = auth.uid()
      and status in ('awaiting_payment', 'pending')
      and payment_status = 'unpaid'
      and (
        is_test = false
        or (is_test = true and public.is_tester_or_admin() and public.is_test_mode_enabled())
      )
    )
  );

-- 6. Atomic booking creation enforcing DEMO / TEST / LIVE isolation
drop function if exists public.create_booking_atomic(text, text, date, date, integer, text);
drop function if exists public.create_booking_atomic(text, text, date, date, integer, text, boolean);

create or replace function public.create_booking_atomic(
  p_booking_id text,
  p_listing_id text,
  p_check_in date,
  p_check_out date,
  p_guests integer,
  p_initial_status text default 'awaiting_payment',
  p_is_test boolean default false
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
  v_is_demo_listing boolean;
  v_is_test_listing boolean;
  v_can_test boolean;
  v_is_test boolean := false;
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

  select * into v_settings from public.platform_settings where id = 'platform';

  -- Lock listing row to serialize concurrent booking attempts
  select * into v_listing from public.listings where id = p_listing_id for update;
  if not found or v_listing.status not in ('published', 'demo') then
    raise exception 'Об''єкт недоступний для бронювання';
  end if;

  v_is_demo_listing := (v_listing.is_demo = true or v_listing.status = 'demo');
  v_is_test_listing := (v_listing.is_test = true);
  v_can_test := (
    coalesce(v_settings.test_mode_enabled, true)
    and (v_profile.role = 'admin' or coalesce(v_profile.is_tester, false))
  );

  -- Enforce strict DEMO / TEST / LIVE rules on the database layer
  if v_is_demo_listing then
    if not v_can_test then
      raise exception 'Демонстраційні оголошення доступні лише для перегляду. Бронювання та оплата вимкнені.';
    end if;
    v_is_test := true;
  elsif v_is_test_listing or coalesce(p_is_test, false) then
    if not v_can_test then
      raise exception 'Тестовий режим (TEST MODE) доступний лише адміністратору та дозволеним тестувальникам.';
    end if;
    v_is_test := true;
  else
    if v_listing.status <> 'published' or v_listing.is_demo = true or v_listing.is_test = true then
      raise exception 'Об''єкт недоступний для реального бронювання';
    end if;
    v_is_test := false;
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

  -- Check owner-blocked dates (applies to both LIVE and TEST)
  if exists (
    select 1 from public.availability a
    where a.listing_id = p_listing_id
      and a.day >= p_check_in
      and a.day < p_check_out
      and (
        a.status = 'blocked'
        or (not v_is_test and a.status = 'booked')
      )
  ) then
    raise exception 'Обрані дати вже зайняті або заблоковані власником';
  end if;

  -- Check overlapping active bookings within the same mode lane (LIVE vs TEST)
  if v_is_test then
    if exists (
      select 1 from public.bookings b
      where b.listing_id = p_listing_id
        and b.status in ('awaiting_payment', 'pending', 'confirmed')
        and b.is_test = true
        and daterange(b.check_in, b.check_out, '[)') && daterange(p_check_in, p_check_out, '[)')
    ) then
      raise exception 'Ці дати вже зайняті іншим тестовим бронюванням (TEST)';
    end if;
  else
    if exists (
      select 1 from public.bookings b
      where b.listing_id = p_listing_id
        and b.status in ('awaiting_payment', 'pending', 'confirmed')
        and b.is_demo = false
        and b.is_test = false
        and daterange(b.check_in, b.check_out, '[)') && daterange(p_check_in, p_check_out, '[)')
    ) then
      raise exception 'Ці дати щойно забронювали інші гості';
    end if;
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
    currency, status, payment_status, is_demo, is_test
  )
  values (
    p_booking_id, v_listing.id, v_profile.id, v_uid, v_listing.host_id, v_listing.host_auth_uid,
    p_check_in, p_check_out, p_guests, v_nights, v_total,
    v_commission, v_commission_pct, v_provider_fee_pct, v_provider_fee, v_net_revenue,
    v_listing.currency, v_status, 'unpaid', false, v_is_test
  )
  returning * into v_created;

  -- Reserve calendar dates in public.availability ONLY for LIVE bookings (test bookings never block live users)
  if not v_is_test then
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
  end if;

  return v_created;
end;
$$;

grant execute on function public.create_booking_atomic(text, text, date, date, integer, text, boolean) to authenticated;

-- 7. Update confirm_booking_payment_atomic & add submit_booking_pay_atomic alias with p_transaction_ref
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
  if auth.role() <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin')
     and not public.is_admin() then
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
      payment_mode = case when v_booking.is_test then 'test' else p_mode end,
      updated_at = now()
  where id = p_booking_id
  returning * into v_updated;

  -- Sync payment row if present
  update public.payments
  set status = 'paid',
      webhook_verified = true,
      transaction_ref = coalesce(p_transaction_ref, transaction_ref),
      updated_at = now()
  where order_id = p_order_id;

  -- Only lock public.availability for LIVE bookings
  if not coalesce(v_booking.is_test, false) then
    v_day := v_booking.check_in;
    while v_day < v_booking.check_out loop
      insert into public.availability (listing_id, day, status, booking_id, host_auth_uid)
      values (v_booking.listing_id, v_day, 'booked', v_booking.id, v_booking.host_auth_uid)
      on conflict (listing_id, day) do update
        set status = 'booked',
            booking_id = excluded.booking_id;
      v_day := v_day + 1;
    end loop;
  end if;

  return v_updated;
end;
$$;

grant execute on function public.confirm_booking_payment_atomic(text, text, text, text, text) to service_role, authenticated;

-- Alias RPC matching submit_booking_pay_atomic(p_booking_id, p_order_id, p_provider, p_mode, p_transaction_ref)
create or replace function public.submit_booking_pay_atomic(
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
begin
  return public.confirm_booking_payment_atomic(
    p_booking_id,
    p_order_id,
    p_provider,
    p_mode,
    p_transaction_ref
  );
end;
$$;

grant execute on function public.submit_booking_pay_atomic(text, text, text, text, text) to service_role, authenticated;

-- 8. Safe admin-only cleanup RPC: deletes ONLY is_test = true records, never touching LIVE or DEMO data
create or replace function public.cleanup_test_data_atomic()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tx_deleted integer := 0;
  v_payments_deleted integer := 0;
  v_bookings_deleted integer := 0;
  v_notifications_deleted integer := 0;
  v_listings_deleted integer := 0;
begin
  if auth.role() <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin')
     and not public.is_admin() then
    raise exception 'Тільки адміністратор може очищати тестові дані';
  end if;

  delete from public.payment_transactions
  where is_test = true
     or booking_id in (select id from public.bookings where is_test = true)
     or payment_id in (select id from public.payments where is_test = true);
  get diagnostics v_tx_deleted = row_count;

  delete from public.payments
  where is_test = true
     or booking_id in (select id from public.bookings where is_test = true);
  get diagnostics v_payments_deleted = row_count;

  delete from public.availability
  where booking_id in (select id from public.bookings where is_test = true);

  delete from public.bookings
  where is_test = true;
  get diagnostics v_bookings_deleted = row_count;

  delete from public.notifications
  where is_test = true;
  get diagnostics v_notifications_deleted = row_count;

  -- Deleting test listings cascades listing_photos, listing_amenities, seasonal_prices, availability
  delete from public.listings
  where is_test = true;
  get diagnostics v_listings_deleted = row_count;

  return jsonb_build_object(
    'ok', true,
    'deleted', jsonb_build_object(
      'payment_transactions', v_tx_deleted,
      'payments', v_payments_deleted,
      'bookings', v_bookings_deleted,
      'notifications', v_notifications_deleted,
      'listings', v_listings_deleted
    )
  );
end;
$$;

grant execute on function public.cleanup_test_data_atomic() to service_role, authenticated;
