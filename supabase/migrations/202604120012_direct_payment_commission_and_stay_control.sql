-- ============================================================================
-- ROVVELA — Direct-to-Owner Payment Model, Automated Booking Confirmation,
-- Actual Stay Verification Control & Post-Stay Host Commission Ledger
-- Migration: 202604120012_direct_payment_commission_and_stay_control.sql
-- Safe, additive, idempotent migration (never drops tables or deletes existing data)
-- ============================================================================

-- 1. Extend listings with owner-defined on-site payment methods & instructions
alter table public.listings
  add column if not exists accepted_payment_methods text[] not null default array['cash', 'card_to_owner']::text[],
  add column if not exists payment_instructions text not null default '';

-- 2. Extend profiles with individual host commission override & overdue booking restriction
alter table public.profiles
  add column if not exists commission_override_pct numeric(5, 2)
    check (commission_override_pct is null or (commission_override_pct >= 0 and commission_override_pct <= 50)),
  add column if not exists new_bookings_restricted boolean not null default false,
  add column if not exists restriction_reason text not null default '',
  add column if not exists restricted_at timestamptz;

create index if not exists idx_profiles_restricted
  on public.profiles (new_bookings_restricted)
  where new_bookings_restricted = true;

-- 3. Extend platform_settings for commission settlement & stay verification windows
alter table public.platform_settings
  add column if not exists commission_due_days integer not null default 14
    check (commission_due_days >= 1 and commission_due_days <= 90),
  add column if not exists overdue_restriction_days integer not null default 14
    check (overdue_restriction_days >= 1 and overdue_restriction_days <= 180),
  add column if not exists stay_confirmation_window_days integer not null default 5
    check (stay_confirmation_window_days >= 1 and stay_confirmation_window_days <= 30),
  add column if not exists host_commission_online_pay_enabled boolean not null default false;

-- Enforce live_payments_enabled = false for stay payments (ROVVELA does not collect stay funds)
update public.platform_settings
set live_payments_enabled = false,
    host_commission_online_pay_enabled = coalesce(host_commission_online_pay_enabled, false),
    commission_due_days = coalesce(commission_due_days, 14),
    overdue_restriction_days = coalesce(overdue_restriction_days, 14),
    stay_confirmation_window_days = coalesce(stay_confirmation_window_days, 5)
where id = 'platform';

-- 4. Harden profile privilege-escalation trigger to protect financial & restriction fields
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'service_role'
     or current_user in ('postgres', 'supabase_admin')
     or public.is_admin() then
    return new;
  end if;

  if new.role = 'admin' and old.role <> 'admin' then
    raise exception 'Insufficient permissions: cannot self-assign admin role';
  end if;

  if old.role = 'admin' and new.role <> 'admin' then
    raise exception 'Active admin role cannot be downgraded from the browser client';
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

  if new.commission_override_pct is distinct from old.commission_override_pct then
    raise exception 'Insufficient permissions: only admin may change host commission rate';
  end if;

  if new.new_bookings_restricted is distinct from old.new_bookings_restricted
     or new.restriction_reason is distinct from old.restriction_reason
     or new.restricted_at is distinct from old.restricted_at then
    raise exception 'Insufficient permissions: only admin may change booking restrictions';
  end if;

  return new;
end;
$$;

-- 5. Extend bookings for direct-to-owner payment tracking, stay verification & disputes
alter table public.bookings
  add column if not exists payment_method text not null default 'cash'
    check (payment_method in ('cash', 'card_to_owner', 'other_agreed')),
  add column if not exists host_payment_status text not null default 'awaiting_onsite'
    check (host_payment_status in ('awaiting_onsite', 'owner_confirmed', 'unconfirmed', 'disputed')),
  add column if not exists host_payment_marked_at timestamptz,
  add column if not exists host_payment_note text not null default '',
  add column if not exists checked_in_at timestamptz,
  add column if not exists host_stay_confirmation text not null default 'pending'
    check (host_stay_confirmation in ('pending', 'confirmed', 'no_show', 'early_checkout', 'issue')),
  add column if not exists host_stay_confirmed_at timestamptz,
  add column if not exists host_stay_note text not null default '',
  add column if not exists traveler_stay_confirmation text not null default 'pending'
    check (traveler_stay_confirmation in ('pending', 'confirmed', 'no_show', 'issue')),
  add column if not exists traveler_stay_confirmed_at timestamptz,
  add column if not exists traveler_stay_note text not null default '',
  add column if not exists stay_confirmation_deadline_at timestamptz,
  add column if not exists stay_reminders_sent integer not null default 0,
  add column if not exists dispute_type text
    check (dispute_type is null or dispute_type in ('payment', 'stay', 'cancellation', 'other')),
  add column if not exists dispute_reason text not null default '',
  add column if not exists dispute_opened_at timestamptz,
  add column if not exists dispute_resolved_at timestamptz,
  add column if not exists dispute_resolution text not null default '',
  add column if not exists cancelled_by text
    check (cancelled_by is null or cancelled_by in ('traveler', 'host', 'admin')),
  add column if not exists actual_nights integer,
  add column if not exists actual_total_amount numeric(12, 2);

-- Expand bookings.status CHECK constraint safely
alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings
  add constraint bookings_status_check
  check (
    status in (
      'awaiting_payment',
      'pending',
      'confirmed',
      'checked_in',
      'awaiting_stay_confirmation',
      'completed',
      'needs_review',
      'no_show',
      'early_checkout',
      'rejected',
      'cancelled'
    )
  );

-- Expand GIST double-booking exclusion constraints to also cover checked_in stays
alter table public.bookings drop constraint if exists bookings_no_overlap_active;
alter table public.bookings
  add constraint bookings_no_overlap_active
  exclude using gist (
    listing_id with =,
    daterange(check_in, check_out, '[)') with &&
  )
  where (status in ('awaiting_payment', 'pending', 'confirmed', 'checked_in') and is_demo = false and is_test = false);

alter table public.bookings drop constraint if exists bookings_no_overlap_test;
alter table public.bookings
  add constraint bookings_no_overlap_test
  exclude using gist (
    listing_id with =,
    daterange(check_in, check_out, '[)') with &&
  )
  where (status in ('awaiting_payment', 'pending', 'confirmed', 'checked_in') and is_test = true);

-- Allow auto-confirmed bookings on traveler insert (still validated atomically via RPC)
drop policy if exists "bookings_insert_traveler" on public.bookings;
create policy "bookings_insert_traveler" on public.bookings
  for insert with check (
    public.is_admin()
    or (
      auth.uid() is not null
      and traveler_auth_uid = auth.uid()
      and status in ('confirmed', 'pending', 'awaiting_payment')
      and payment_status = 'unpaid'
      and (
        is_test = false
        or (is_test = true and public.is_tester_or_admin() and public.is_test_mode_enabled())
      )
    )
  );

-- 6. Post-stay commission accrual ledger (strictly 1 accrual per completed booking)
create table if not exists public.commission_entries (
  id text primary key,
  booking_id text not null unique references public.bookings(id) on delete restrict,
  listing_id text not null references public.listings(id) on delete restrict,
  host_id text not null references public.profiles(id) on delete restrict,
  host_auth_uid uuid references auth.users(id) on delete set null,
  booking_total numeric(12, 2) not null check (booking_total >= 0),
  commission_pct numeric(5, 2) not null check (commission_pct >= 0 and commission_pct <= 50),
  commission_amount numeric(12, 2) not null check (commission_amount >= 0),
  paid_amount numeric(12, 2) not null default 0 check (paid_amount >= 0),
  currency text not null default 'UAH' check (currency in ('UAH', 'EUR', 'USD')),
  status text not null default 'accrued'
    check (status in ('accrued', 'partially_paid', 'paid', 'overdue', 'waived', 'adjusted', 'disputed')),
  due_at timestamptz not null,
  paid_at timestamptz,
  last_reminder_at timestamptz,
  reminders_count integer not null default 0,
  adjustment_reason text not null default '',
  adjusted_by text not null default '',
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_commission_entries_host
  on public.commission_entries (host_id, created_at desc);
create index if not exists idx_commission_entries_status_due
  on public.commission_entries (status, due_at);

-- 7. Immutable host commission transfer receipts (admin-confirmed only, never auto-marked)
create table if not exists public.commission_payments (
  id text primary key,
  commission_entry_id text not null references public.commission_entries(id) on delete restrict,
  booking_id text not null references public.bookings(id) on delete restrict,
  host_id text not null references public.profiles(id) on delete restrict,
  host_auth_uid uuid references auth.users(id) on delete set null,
  amount numeric(12, 2) not null check (amount > 0),
  currency text not null default 'UAH' check (currency in ('UAH', 'EUR', 'USD')),
  payment_date date not null,
  reference text not null,
  note text not null default '',
  recorded_by text not null,
  recorded_by_uid uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_commission_payments_entry
  on public.commission_payments (commission_entry_id, created_at desc);
create index if not exists idx_commission_payments_host
  on public.commission_payments (host_id, payment_date desc);

-- 8. Immutable commission rate change history (applies only to future bookings)
create table if not exists public.commission_rate_history (
  id text primary key,
  scope text not null check (scope in ('global', 'category', 'host', 'listing')),
  target_id text not null default 'global',
  target_label text not null default '',
  previous_pct numeric(5, 2),
  new_pct numeric(5, 2),
  reason text not null default '',
  changed_by text not null,
  changed_by_uid uuid references auth.users(id) on delete set null,
  effective_from timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_commission_rate_history_created
  on public.commission_rate_history (created_at desc);

-- 9. Strict Row Level Security on new financial tables
alter table public.commission_entries enable row level security;
alter table public.commission_payments enable row level security;
alter table public.commission_rate_history enable row level security;

drop policy if exists "commission_entries_host_or_admin_read" on public.commission_entries;
create policy "commission_entries_host_or_admin_read" on public.commission_entries
  for select using (
    host_auth_uid = auth.uid()
    or host_id = public.current_profile_id()
    or public.is_admin()
  );

drop policy if exists "commission_entries_admin_write" on public.commission_entries;
create policy "commission_entries_admin_write" on public.commission_entries
  for all using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "commission_payments_host_or_admin_read" on public.commission_payments;
create policy "commission_payments_host_or_admin_read" on public.commission_payments
  for select using (
    host_auth_uid = auth.uid()
    or host_id = public.current_profile_id()
    or public.is_admin()
  );

drop policy if exists "commission_payments_admin_insert" on public.commission_payments;
create policy "commission_payments_admin_insert" on public.commission_payments
  for insert with check (public.is_admin());

drop policy if exists "commission_rate_history_read" on public.commission_rate_history;
create policy "commission_rate_history_read" on public.commission_rate_history
  for select using (
    public.is_admin()
    or (scope = 'host' and target_id = public.current_profile_id())
  );

drop policy if exists "commission_rate_history_admin_insert" on public.commission_rate_history;
create policy "commission_rate_history_admin_insert" on public.commission_rate_history
  for insert with check (public.is_admin());

grant select on table public.commission_entries to authenticated;
grant all on table public.commission_entries to service_role;
grant select on table public.commission_payments to authenticated;
grant all on table public.commission_payments to service_role;
grant select on table public.commission_rate_history to authenticated;
grant all on table public.commission_rate_history to service_role;

-- 10. Helper: accrue commission once for a completed stay (idempotent, never duplicates)
create or replace function public.accrue_commission_for_booking_internal(
  p_booking public.bookings,
  p_total_override numeric default null
)
returns public.commission_entries
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.commission_entries%rowtype;
  v_settings public.platform_settings%rowtype;
  v_total numeric(12, 2);
  v_pct numeric(5, 2);
  v_amount numeric(12, 2);
  v_due_days integer;
  v_entry public.commission_entries%rowtype;
begin
  -- Strict duplicate protection
  select * into v_existing
  from public.commission_entries
  where booking_id = p_booking.id
  limit 1;
  if found then
    return v_existing;
  end if;

  select * into v_settings from public.platform_settings where id = 'platform';
  v_due_days := coalesce(v_settings.commission_due_days, 14);

  v_total := round(coalesce(p_total_override, p_booking.actual_total_amount, p_booking.total_amount), 2);
  -- Always use the commission_pct locked on the booking (never retroactively re-read current rates)
  v_pct := coalesce(p_booking.commission_pct, 10.00);
  v_amount := round(v_total * v_pct / 100.0, 2);

  insert into public.commission_entries (
    id,
    booking_id,
    listing_id,
    host_id,
    host_auth_uid,
    booking_total,
    commission_pct,
    commission_amount,
    paid_amount,
    currency,
    status,
    due_at,
    is_test
  )
  values (
    'CM-' || p_booking.id,
    p_booking.id,
    p_booking.listing_id,
    p_booking.host_id,
    p_booking.host_auth_uid,
    v_total,
    v_pct,
    v_amount,
    0,
    coalesce(p_booking.currency, 'UAH'),
    case when v_amount <= 0 then 'paid' else 'accrued' end,
    now() + make_interval(days => v_due_days),
    coalesce(p_booking.is_test, false)
  )
  on conflict (booking_id) do nothing
  returning * into v_entry;

  if not found then
    select * into v_entry from public.commission_entries where booking_id = p_booking.id limit 1;
  end if;

  return v_entry;
end;
$$;

-- 11. Update create_booking_atomic: auto-confirm on free dates, direct-to-owner payment, host commission override & restriction check
drop function if exists public.create_booking_atomic(text, text, date, date, integer, text, boolean);
drop function if exists public.create_booking_atomic(text, text, date, date, integer, text, boolean, text);

create or replace function public.create_booking_atomic(
  p_booking_id text,
  p_listing_id text,
  p_check_in date,
  p_check_out date,
  p_guests integer,
  p_initial_status text default 'confirmed',
  p_is_test boolean default false,
  p_payment_method text default 'cash'
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_host_profile public.profiles%rowtype;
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
  v_commission numeric(12, 2);
  v_created public.bookings%rowtype;
  v_status text;
  v_payment_method text;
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

  select * into v_host_profile from public.profiles where id = v_listing.host_id limit 1;
  if found and coalesce(v_host_profile.new_bookings_restricted, false) = true and not coalesce(p_is_test, false) then
    raise exception 'Прийом нових бронювань для цього об''єкта тимчасово обмежено через прострочену заборгованість власника за комісією ROVVELA';
  end if;

  v_is_demo_listing := (v_listing.is_demo = true or v_listing.status = 'demo');
  v_is_test_listing := (v_listing.is_test = true);
  v_can_test := (
    coalesce(v_settings.test_mode_enabled, true)
    and (v_profile.role = 'admin' or coalesce(v_profile.is_tester, false))
  );

  if v_is_demo_listing then
    if not v_can_test then
      raise exception 'Демонстраційні оголошення доступні лише для перегляду. Бронювання вимкнені.';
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

  -- Check owner-blocked dates & booked locks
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

  -- Check overlapping active bookings
  if v_is_test then
    if exists (
      select 1 from public.bookings b
      where b.listing_id = p_listing_id
        and b.status in ('awaiting_payment', 'pending', 'confirmed', 'checked_in')
        and b.is_test = true
        and daterange(b.check_in, b.check_out, '[)') && daterange(p_check_in, p_check_out, '[)')
    ) then
      raise exception 'Ці дати вже зайняті іншим тестовим бронюванням (TEST)';
    end if;
  else
    if exists (
      select 1 from public.bookings b
      where b.listing_id = p_listing_id
        and b.status in ('awaiting_payment', 'pending', 'confirmed', 'checked_in')
        and b.is_demo = false
        and b.is_test = false
        and daterange(b.check_in, b.check_out, '[)') && daterange(p_check_in, p_check_out, '[)')
    ) then
      raise exception 'Ці дати щойно забронювали інші гості';
    end if;
  end if;

  -- Authoritative nightly pricing (single-day overrides win over period, then base)
  v_day := p_check_in;
  while v_day < p_check_out loop
    select sp.nightly_price
      into v_day_price
      from public.seasonal_prices sp
      where sp.listing_id = p_listing_id
        and v_day >= sp.start_date
        and v_day <= sp.end_date
      order by (sp.end_date - sp.start_date) asc, sp.nightly_price desc
      limit 1;

    v_base_total := v_base_total + coalesce(v_day_price, v_listing.price);
    v_day := v_day + 1;
  end loop;

  v_extra_guests := greatest(0, p_guests - v_listing.included_guests);
  v_total := round(v_base_total + (v_extra_guests * v_listing.extra_guest_fee * v_nights), 2);

  -- Effective commission priority: listing > individual host > category > global > 10%
  v_commission_pct := coalesce(
    v_listing.commission_override_pct,
    v_host_profile.commission_override_pct,
    (v_settings.category_commissions ->> v_listing.category)::numeric,
    v_settings.commission_pct,
    10.00
  );
  v_commission := round(v_total * v_commission_pct / 100.0, 2);

  -- Auto-confirm when dates are free (pay directly to owner on check-in)
  v_status := case
    when p_initial_status = 'pending' then 'pending'
    else 'confirmed'
  end;

  v_payment_method := case
    when p_payment_method in ('cash', 'card_to_owner', 'other_agreed') then p_payment_method
    else coalesce(v_listing.accepted_payment_methods[1], 'cash')
  end;

  insert into public.bookings (
    id, listing_id, traveler_id, traveler_auth_uid, host_id, host_auth_uid,
    check_in, check_out, guests, nights, total_amount,
    commission_amount, commission_pct, provider_fee_pct, provider_fee, net_platform_revenue,
    currency, status, payment_status, payment_method, host_payment_status, is_demo, is_test
  )
  values (
    p_booking_id, v_listing.id, v_profile.id, v_uid, v_listing.host_id, v_listing.host_auth_uid,
    p_check_in, p_check_out, p_guests, v_nights, v_total,
    v_commission, v_commission_pct, 0, 0, v_commission,
    v_listing.currency, v_status, 'unpaid', v_payment_method, 'awaiting_onsite', false, v_is_test
  )
  returning * into v_created;

  -- Lock calendar dates immediately on auto-confirmation (LIVE bookings)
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

grant execute on function public.create_booking_atomic(text, text, date, date, integer, text, boolean, text) to authenticated;

-- 12. Atomic check-in confirmation by host or admin
create or replace function public.mark_booking_checked_in_atomic(p_booking_id text)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings%rowtype;
  v_updated public.bookings%rowtype;
begin
  if v_uid is null and auth.role() <> 'service_role' then
    raise exception 'Authentication required';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Бронювання не знайдено';
  end if;

  if not public.is_admin() and v_booking.host_auth_uid is distinct from v_uid then
    raise exception 'Підтвердити заселення може лише власник об''єкта або адміністратор';
  end if;

  if v_booking.status not in ('confirmed', 'checked_in') then
    raise exception 'Заселення можна позначити лише для підтвердженого бронювання';
  end if;

  update public.bookings
  set status = 'checked_in',
      checked_in_at = coalesce(checked_in_at, now()),
      updated_at = now()
  where id = p_booking_id
  returning * into v_updated;

  return v_updated;
end;
$$;

grant execute on function public.mark_booking_checked_in_atomic(text) to authenticated, service_role;

-- 13. Update direct-to-host payment status (owner's mark — NOT bank confirmation)
create or replace function public.update_host_payment_status_atomic(
  p_booking_id text,
  p_status text,
  p_note text default ''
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
  v_is_host boolean;
  v_is_traveler boolean;
begin
  if v_uid is null and auth.role() <> 'service_role' then
    raise exception 'Authentication required';
  end if;

  if p_status not in ('awaiting_onsite', 'owner_confirmed', 'unconfirmed', 'disputed') then
    raise exception 'Некоректний статус прямої оплати';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Бронювання не знайдено';
  end if;

  v_is_host := (v_booking.host_auth_uid = v_uid);
  v_is_traveler := (v_booking.traveler_auth_uid = v_uid);

  if not public.is_admin() then
    if p_status = 'disputed' then
      if not v_is_host and not v_is_traveler then
        raise exception 'Недостатньо прав для відкриття спору по оплаті';
      end if;
    elsif not v_is_host then
      raise exception 'Позначати статус отримання оплати на місці може лише власник об''єкта';
    end if;
  end if;

  update public.bookings
  set host_payment_status = p_status,
      host_payment_marked_at = now(),
      host_payment_note = coalesce(nullif(trim(p_note), ''), host_payment_note),
      status = case when p_status = 'disputed' and status not in ('cancelled', 'rejected') then 'needs_review' else status end,
      dispute_type = case when p_status = 'disputed' then coalesce(dispute_type, 'payment') else dispute_type end,
      dispute_reason = case when p_status = 'disputed' and trim(coalesce(p_note, '')) <> '' then trim(p_note) else dispute_reason end,
      dispute_opened_at = case when p_status = 'disputed' then coalesce(dispute_opened_at, now()) else dispute_opened_at end,
      updated_at = now()
  where id = p_booking_id
  returning * into v_updated;

  return v_updated;
end;
$$;

grant execute on function public.update_host_payment_status_atomic(text, text, text) to authenticated, service_role;

-- 14. Dual-side actual stay verification (auto-accrues unique commission ONLY when both sides confirm)
create or replace function public.submit_stay_confirmation_atomic(
  p_booking_id text,
  p_outcome text,
  p_note text default '',
  p_actual_nights integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings%rowtype;
  v_updated public.bookings%rowtype;
  v_commission public.commission_entries%rowtype;
  v_is_host boolean;
  v_is_traveler boolean;
  v_host_conf text;
  v_trav_conf text;
  v_next_status text;
  v_actual_nights integer;
  v_actual_total numeric(12, 2);
begin
  if v_uid is null and auth.role() <> 'service_role' then
    raise exception 'Authentication required';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Бронювання не знайдено';
  end if;

  if v_booking.status in ('cancelled', 'rejected') then
    raise exception 'Неможливо підтвердити проживання для скасованого або відхиленого бронювання';
  end if;

  v_is_host := (v_booking.host_auth_uid = v_uid);
  v_is_traveler := (v_booking.traveler_auth_uid = v_uid);

  if not v_is_host and not v_is_traveler and not public.is_admin() then
    raise exception 'Недостатньо прав для підтвердження проживання';
  end if;

  if v_is_host then
    if p_outcome not in ('confirmed', 'no_show', 'early_checkout', 'issue') then
      raise exception 'Некоректний результат перевірки проживання для власника';
    end if;
    v_host_conf := p_outcome;
    v_trav_conf := v_booking.traveler_stay_confirmation;
  else
    if p_outcome not in ('confirmed', 'no_show', 'issue') then
      raise exception 'Некоректний результат перевірки проживання для мандрівника';
    end if;
    v_host_conf := v_booking.host_stay_confirmation;
    v_trav_conf := p_outcome;
  end if;

  v_actual_nights := coalesce(p_actual_nights, v_booking.actual_nights, v_booking.nights);
  if v_actual_nights < 0 then
    v_actual_nights := 0;
  elsif v_actual_nights > v_booking.nights then
    v_actual_nights := v_booking.nights;
  end if;

  v_actual_total := case
    when v_booking.nights > 0 and v_actual_nights < v_booking.nights
      then round(v_booking.total_amount * (v_actual_nights::numeric / v_booking.nights::numeric), 2)
    else v_booking.total_amount
  end;

  -- Evaluate dual-side consensus strictly (never treat missing response as confirmation)
  if v_host_conf = 'confirmed' and v_trav_conf = 'confirmed' then
    v_next_status := 'completed';
  elsif v_host_conf = 'no_show' and v_trav_conf = 'no_show' then
    v_next_status := 'no_show';
  elsif v_host_conf = 'issue' or v_trav_conf = 'issue' or v_host_conf = 'early_checkout' then
    v_next_status := 'needs_review';
  elsif v_host_conf <> 'pending' and v_trav_conf <> 'pending' and v_host_conf <> v_trav_conf then
    v_next_status := 'needs_review';
  else
    v_next_status := 'awaiting_stay_confirmation';
  end if;

  update public.bookings
  set host_stay_confirmation = v_host_conf,
      host_stay_confirmed_at = case when v_is_host then now() else host_stay_confirmed_at end,
      host_stay_note = case when v_is_host then trim(coalesce(p_note, '')) else host_stay_note end,
      traveler_stay_confirmation = v_trav_conf,
      traveler_stay_confirmed_at = case when not v_is_host then now() else traveler_stay_confirmed_at end,
      traveler_stay_note = case when not v_is_host then trim(coalesce(p_note, '')) else traveler_stay_note end,
      actual_nights = v_actual_nights,
      actual_total_amount = v_actual_total,
      status = v_next_status,
      dispute_type = case when v_next_status = 'needs_review' then coalesce(dispute_type, 'stay') else dispute_type end,
      dispute_reason = case
        when v_next_status = 'needs_review' and trim(coalesce(p_note, '')) <> ''
          then trim(p_note)
        when v_next_status = 'needs_review' and dispute_reason = ''
          then 'Розбіжність у підтвердженні фактичного проживання між власником і гостем'
        else dispute_reason
      end,
      dispute_opened_at = case when v_next_status = 'needs_review' then coalesce(dispute_opened_at, now()) else dispute_opened_at end,
      updated_at = now()
  where id = p_booking_id
  returning * into v_updated;

  -- Free future dates on no_show if any remain
  if v_next_status = 'no_show' then
    delete from public.availability
    where booking_id = p_booking_id and status = 'booked';
  end if;

  -- Accrue commission ONLY when stay is mutually confirmed as completed
  if v_next_status = 'completed' then
    v_commission := public.accrue_commission_for_booking_internal(v_updated, v_actual_total);
    return jsonb_build_object(
      'booking', to_jsonb(v_updated),
      'commission', to_jsonb(v_commission)
    );
  end if;

  return jsonb_build_object(
    'booking', to_jsonb(v_updated),
    'commission', null
  );
end;
$$;

grant execute on function public.submit_stay_confirmation_atomic(text, text, text, integer) to authenticated, service_role;

-- 15. Open dispute on booking (traveler, host, or admin)
create or replace function public.open_booking_dispute_atomic(
  p_booking_id text,
  p_dispute_type text,
  p_reason text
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
begin
  if v_uid is null and auth.role() <> 'service_role' then
    raise exception 'Authentication required';
  end if;

  if p_dispute_type not in ('payment', 'stay', 'cancellation', 'other') then
    raise exception 'Некоректний тип спору';
  end if;

  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Опишіть причину спору (щонайменше 5 символів)';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Бронювання не знайдено';
  end if;

  if not public.is_admin()
     and v_booking.traveler_auth_uid is distinct from v_uid
     and v_booking.host_auth_uid is distinct from v_uid then
    raise exception 'Недостатньо прав для відкриття спору за цим бронюванням';
  end if;

  update public.bookings
  set status = 'needs_review',
      host_payment_status = case when p_dispute_type = 'payment' then 'disputed' else host_payment_status end,
      dispute_type = p_dispute_type,
      dispute_reason = trim(p_reason),
      dispute_opened_at = coalesce(dispute_opened_at, now()),
      updated_at = now()
  where id = p_booking_id
  returning * into v_updated;

  -- Mark any existing commission entry as disputed pending admin resolution
  update public.commission_entries
  set status = case when status in ('accrued', 'overdue') then 'disputed' else status end,
      updated_at = now()
  where booking_id = p_booking_id;

  return v_updated;
end;
$$;

grant execute on function public.open_booking_dispute_atomic(text, text, text) to authenticated, service_role;

-- 16. Admin-only dispute resolution
create or replace function public.resolve_booking_dispute_atomic(
  p_booking_id text,
  p_final_status text,
  p_resolution text,
  p_accrue_commission boolean default false,
  p_adjusted_total numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
  v_updated public.bookings%rowtype;
  v_commission public.commission_entries%rowtype;
  v_has_commission boolean := false;
begin
  if auth.role() <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin')
     and not public.is_admin() then
    raise exception 'Вирішувати спори може лише адміністратор ROVVELA CONTROL';
  end if;

  if p_final_status not in ('completed', 'early_checkout', 'no_show', 'cancelled') then
    raise exception 'Некоректний фінальний статус спору';
  end if;

  if length(trim(coalesce(p_resolution, ''))) < 5 then
    raise exception 'Вкажіть обґрунтоване рішення адміністратора (щонайменше 5 символів)';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Бронювання не знайдено';
  end if;

  update public.bookings
  set status = p_final_status,
      actual_total_amount = coalesce(p_adjusted_total, actual_total_amount, total_amount),
      dispute_resolution = trim(p_resolution),
      dispute_resolved_at = now(),
      updated_at = now()
  where id = p_booking_id
  returning * into v_updated;

  if p_final_status in ('cancelled', 'no_show') then
    delete from public.availability where booking_id = p_booking_id and status = 'booked';
    update public.commission_entries
    set status = 'waived',
        adjustment_reason = trim(p_resolution),
        adjusted_by = 'Адміністратор',
        updated_at = now()
    where booking_id = p_booking_id and paid_amount = 0;
  elsif p_accrue_commission then
    v_commission := public.accrue_commission_for_booking_internal(v_updated, p_adjusted_total);
    v_has_commission := true;
  end if;

  return jsonb_build_object(
    'booking', to_jsonb(v_updated),
    'commission', case when v_has_commission then to_jsonb(v_commission) else null end
  );
end;
$$;

grant execute on function public.resolve_booking_dispute_atomic(text, text, text, boolean, numeric) to authenticated, service_role;

-- 17. Admin-only commission receipt recording (supports partial & full payments, never auto-marks)
create or replace function public.record_commission_payment_atomic(
  p_commission_entry_id text,
  p_amount numeric,
  p_payment_date date,
  p_reference text,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor public.profiles%rowtype;
  v_entry public.commission_entries%rowtype;
  v_updated public.commission_entries%rowtype;
  v_payment public.commission_payments%rowtype;
  v_new_paid numeric(12, 2);
  v_remaining numeric(12, 2);
  v_next_status text;
  v_actor_name text;
begin
  if auth.role() <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin')
     and not public.is_admin() then
    raise exception 'Підтверджувати отримання комісії може лише адміністратор';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Сума переказу комісії має бути більшою за 0';
  end if;

  if length(trim(coalesce(p_reference, ''))) < 3 then
    raise exception 'Вкажіть номер платіжного документа або референс банківського переказу';
  end if;

  select * into v_entry from public.commission_entries where id = p_commission_entry_id for update;
  if not found then
    raise exception 'Запис нарахування комісії не знайдено';
  end if;

  if v_entry.status in ('paid', 'waived') then
    raise exception 'Цю комісію вже повністю сплачено або списано';
  end if;

  v_remaining := round(v_entry.commission_amount - v_entry.paid_amount, 2);
  if p_amount > v_remaining then
    raise exception 'Сума % перевищує залишок боргу %', p_amount, v_remaining;
  end if;

  if v_uid is not null then
    select * into v_actor from public.profiles where auth_user_id = v_uid limit 1;
  end if;
  v_actor_name := coalesce(nullif(v_actor.full_name, ''), nullif(v_actor.email, ''), 'Адміністратор');

  insert into public.commission_payments (
    id,
    commission_entry_id,
    booking_id,
    host_id,
    host_auth_uid,
    amount,
    currency,
    payment_date,
    reference,
    note,
    recorded_by,
    recorded_by_uid
  )
  values (
    'CP-' || to_char(now(), 'YYYYMMDDHH24MISSMS') || '-' || substr(md5(random()::text), 1, 4),
    v_entry.id,
    v_entry.booking_id,
    v_entry.host_id,
    v_entry.host_auth_uid,
    round(p_amount, 2),
    v_entry.currency,
    coalesce(p_payment_date, current_date),
    trim(p_reference),
    trim(coalesce(p_note, '')),
    v_actor_name,
    v_uid
  )
  returning * into v_payment;

  v_new_paid := round(v_entry.paid_amount + p_amount, 2);
  v_next_status := case
    when v_new_paid >= v_entry.commission_amount then 'paid'
    when now() > v_entry.due_at then 'overdue'
    else 'partially_paid'
  end;

  update public.commission_entries
  set paid_amount = v_new_paid,
      status = v_next_status,
      paid_at = case when v_next_status = 'paid' then now() else paid_at end,
      updated_at = now()
  where id = v_entry.id
  returning * into v_updated;

  insert into public.admin_logs (id, actor_id, actor_auth_uid, actor_name, action, target_type, target_id, result)
  values (
    'au-' || to_char(now(), 'YYYYMMDDHH24MISSMS') || '-' || substr(md5(random()::text), 1, 4),
    coalesce(v_actor.id, 'admin'),
    v_uid,
    v_actor_name,
    'Підтверджено отримання комісії ' || round(p_amount, 2)::text || ' ' || v_entry.currency || ' (' || trim(p_reference) || ')',
    'commission_entry',
    v_entry.id,
    'success'
  );

  return jsonb_build_object(
    'entry', to_jsonb(v_updated),
    'payment', to_jsonb(v_payment)
  );
end;
$$;

grant execute on function public.record_commission_payment_atomic(text, numeric, date, text, text) to authenticated, service_role;

-- 18. Admin-only manual adjustment of erroneous commission accrual (mandatory reason + author)
create or replace function public.adjust_commission_entry_atomic(
  p_commission_entry_id text,
  p_new_amount numeric,
  p_reason text
)
returns public.commission_entries
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor public.profiles%rowtype;
  v_entry public.commission_entries%rowtype;
  v_updated public.commission_entries%rowtype;
  v_actor_name text;
  v_new_amount numeric(12, 2);
  v_next_status text;
begin
  if auth.role() <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin')
     and not public.is_admin() then
    raise exception 'Коригувати комісію може лише адміністратор';
  end if;

  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Вкажіть обов''язкову причину коригування комісії (щонайменше 5 символів)';
  end if;

  if p_new_amount is null or p_new_amount < 0 then
    raise exception 'Нова сума комісії не може бути від''ємною';
  end if;

  select * into v_entry from public.commission_entries where id = p_commission_entry_id for update;
  if not found then
    raise exception 'Запис нарахування комісії не знайдено';
  end if;

  v_new_amount := round(p_new_amount, 2);
  if v_new_amount < v_entry.paid_amount then
    raise exception 'Нова сума не може бути меншою за вже отриману суму %', v_entry.paid_amount;
  end if;

  if v_uid is not null then
    select * into v_actor from public.profiles where auth_user_id = v_uid limit 1;
  end if;
  v_actor_name := coalesce(nullif(v_actor.full_name, ''), nullif(v_actor.email, ''), 'Адміністратор');

  v_next_status := case
    when v_new_amount = 0 then 'waived'
    when v_entry.paid_amount >= v_new_amount then 'paid'
    else 'adjusted'
  end;

  update public.commission_entries
  set commission_amount = v_new_amount,
      status = v_next_status,
      adjustment_reason = trim(p_reason),
      adjusted_by = v_actor_name,
      paid_at = case when v_next_status = 'paid' then coalesce(paid_at, now()) else paid_at end,
      updated_at = now()
  where id = v_entry.id
  returning * into v_updated;

  insert into public.admin_logs (id, actor_id, actor_auth_uid, actor_name, action, target_type, target_id, result)
  values (
    'au-' || to_char(now(), 'YYYYMMDDHH24MISSMS') || '-' || substr(md5(random()::text), 1, 4),
    coalesce(v_actor.id, 'admin'),
    v_uid,
    v_actor_name,
    'Скориговано комісію з ' || v_entry.commission_amount::text || ' на ' || v_new_amount::text || ' (' || trim(p_reason) || ')',
    'commission_entry',
    v_entry.id,
    'success'
  );

  return v_updated;
end;
$$;

grant execute on function public.adjust_commission_entry_atomic(text, numeric, text) to authenticated, service_role;

-- 19. Admin-only individual host commission rate & overdue booking restriction RPCs
create or replace function public.set_host_commission_override_atomic(
  p_host_id text,
  p_pct numeric,
  p_reason text default ''
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor public.profiles%rowtype;
  v_host public.profiles%rowtype;
  v_updated public.profiles%rowtype;
  v_actor_name text;
begin
  if auth.role() <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin')
     and not public.is_admin() then
    raise exception 'Змінювати індивідуальну комісію власника може лише адміністратор';
  end if;

  if p_pct is not null and (p_pct < 0 or p_pct > 50) then
    raise exception 'Комісія власника повинна бути від 0% до 50%';
  end if;

  select * into v_host from public.profiles where id = p_host_id for update;
  if not found then
    raise exception 'Власника не знайдено';
  end if;

  if v_uid is not null then
    select * into v_actor from public.profiles where auth_user_id = v_uid limit 1;
  end if;
  v_actor_name := coalesce(nullif(v_actor.full_name, ''), nullif(v_actor.email, ''), 'Адміністратор');

  update public.profiles
  set commission_override_pct = case when p_pct is null then null else round(p_pct, 2) end,
      updated_at = now()
  where id = p_host_id
  returning * into v_updated;

  insert into public.commission_rate_history (
    id, scope, target_id, target_label, previous_pct, new_pct, reason, changed_by, changed_by_uid
  )
  values (
    'crh-' || to_char(now(), 'YYYYMMDDHH24MISSMS') || '-' || substr(md5(random()::text), 1, 4),
    'host',
    v_host.id,
    coalesce(nullif(v_host.full_name, ''), v_host.email, v_host.id),
    v_host.commission_override_pct,
    case when p_pct is null then null else round(p_pct, 2) end,
    trim(coalesce(p_reason, 'Застосовується лише до майбутніх бронювань')),
    v_actor_name,
    v_uid
  );

  return v_updated;
end;
$$;

grant execute on function public.set_host_commission_override_atomic(text, numeric, text) to authenticated, service_role;

create or replace function public.set_host_booking_restriction_atomic(
  p_host_id text,
  p_restricted boolean,
  p_reason text default ''
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor public.profiles%rowtype;
  v_updated public.profiles%rowtype;
  v_actor_name text;
begin
  if auth.role() <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin')
     and not public.is_admin() then
    raise exception 'Обмежувати прийом нових бронювань може лише адміністратор';
  end if;

  if v_uid is not null then
    select * into v_actor from public.profiles where auth_user_id = v_uid limit 1;
  end if;
  v_actor_name := coalesce(nullif(v_actor.full_name, ''), nullif(v_actor.email, ''), 'Адміністратор');

  -- Restricts ONLY future bookings; NEVER cancels already confirmed bookings
  update public.profiles
  set new_bookings_restricted = coalesce(p_restricted, false),
      restriction_reason = case when coalesce(p_restricted, false) then trim(coalesce(p_reason, 'Прострочена заборгованість за комісією')) else '' end,
      restricted_at = case when coalesce(p_restricted, false) then now() else null end,
      updated_at = now()
  where id = p_host_id
  returning * into v_updated;

  if not found then
    raise exception 'Власника не знайдено';
  end if;

  insert into public.admin_logs (id, actor_id, actor_auth_uid, actor_name, action, target_type, target_id, result)
  values (
    'au-' || to_char(now(), 'YYYYMMDDHH24MISSMS') || '-' || substr(md5(random()::text), 1, 4),
    coalesce(v_actor.id, 'admin'),
    v_uid,
    v_actor_name,
    case when p_restricted then 'Обмежено прийом нових бронювань власника' else 'Знято обмеження на нові бронювання власника' end,
    'profile',
    p_host_id,
    'success'
  );

  return v_updated;
end;
$$;

grant execute on function public.set_host_booking_restriction_atomic(text, boolean, text) to authenticated, service_role;

-- 20. Scheduled automation RPC (stay confirmation triggers, non-response escalation, overdue commission detection)
create or replace function public.run_stay_and_commission_automation(
  p_reference_date date default current_date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings public.platform_settings%rowtype;
  v_window_days integer;
  v_overdue_limit_days integer;
  v_prompted integer := 0;
  v_escalated integer := 0;
  v_overdue integer := 0;
  v_restricted integer := 0;
begin
  if auth.role() <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin')
     and not public.is_admin() then
    raise exception 'Запуск автоматичної перевірки доступний лише адміністратору або серверному планувальнику';
  end if;

  select * into v_settings from public.platform_settings where id = 'platform';
  v_window_days := coalesce(v_settings.stay_confirmation_window_days, 5);
  v_overdue_limit_days := coalesce(v_settings.overdue_restriction_days, 14);

  -- 1. Move checked-out stays to awaiting_stay_confirmation with explicit response deadline
  update public.bookings
  set status = 'awaiting_stay_confirmation',
      stay_confirmation_deadline_at = coalesce(
        stay_confirmation_deadline_at,
        (check_out + v_window_days)::timestamptz
      ),
      updated_at = now()
  where status in ('confirmed', 'checked_in')
    and check_out <= p_reference_date
    and is_demo = false;
  get diagnostics v_prompted = row_count;

  -- 2. Escalate unanswered stays past deadline to needs_review (silence is NEVER treated as proof of stay)
  update public.bookings
  set status = 'needs_review',
      dispute_type = coalesce(dispute_type, 'stay'),
      dispute_reason = case
        when dispute_reason = '' then 'Не отримано двостороннього підтвердження проживання у встановлений договором строк'
        else dispute_reason
      end,
      dispute_opened_at = coalesce(dispute_opened_at, now()),
      updated_at = now()
  where status = 'awaiting_stay_confirmation'
    and stay_confirmation_deadline_at is not null
    and stay_confirmation_deadline_at < p_reference_date::timestamptz;
  get diagnostics v_escalated = row_count;

  -- 3. Mark unpaid commission entries past due_at as overdue
  update public.commission_entries
  set status = 'overdue',
      updated_at = now()
  where status in ('accrued', 'partially_paid', 'adjusted')
    and paid_amount < commission_amount
    and due_at < p_reference_date::timestamptz;
  get diagnostics v_overdue = row_count;

  -- 4. Restrict NEW bookings for hosts with prolonged overdue commission (never cancels existing bookings)
  update public.profiles p
  set new_bookings_restricted = true,
      restriction_reason = 'Автоматичне обмеження нових бронювань: прострочена заборгованість за комісією понад ' || v_overdue_limit_days || ' днів',
      restricted_at = coalesce(p.restricted_at, now()),
      updated_at = now()
  where coalesce(p.new_bookings_restricted, false) = false
    and exists (
      select 1 from public.commission_entries ce
      where ce.host_id = p.id
        and ce.status = 'overdue'
        and ce.paid_amount < ce.commission_amount
        and ce.due_at + make_interval(days => v_overdue_limit_days) <= p_reference_date::timestamptz
    );
  get diagnostics v_restricted = row_count;

  return jsonb_build_object(
    'ok', true,
    'referenceDate', p_reference_date,
    'stayConfirmationPrompted', v_prompted,
    'unansweredEscalatedToReview', v_escalated,
    'commissionsMarkedOverdue', v_overdue,
    'hostsRestrictedForOverdue', v_restricted
  );
end;
$$;

grant execute on function public.run_stay_and_commission_automation(date) to authenticated, service_role;

notify pgrst, 'reload schema';
