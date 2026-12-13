-- ============================================================================
-- ROVVELA NEXT — Row Level Security (RLS), Auth Profile Trigger & RBAC
-- Migration: 202604120002_rls_and_security.sql
-- ============================================================================

-- Helper: check verified admin role strictly from public.profiles (NEVER trust client role)
create or replace function public.is_admin()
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
      and p.role = 'admin'
      and p.status = 'active'
  );
$$;

-- Helper: current authenticated user's profile id (equals auth.uid()::text for real users)
create or replace function public.current_profile_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.id from public.profiles p where p.auth_user_id = auth.uid() limit 1),
    auth.uid()::text
  );
$$;

-- Auto-create profile when a user registers in auth.users (always defaults to 'traveler')
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  display_name text;
begin
  display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'user'), '@', 1)
  );

  insert into public.profiles (
    id,
    auth_user_id,
    role,
    status,
    full_name,
    email,
    avatar_url,
    joined_at,
    last_active_at
  )
  values (
    new.id::text,
    new.id,
    'traveler',
    'active',
    display_name,
    coalesce(new.email, ''),
    nullif(new.raw_user_meta_data ->> 'avatar_url', ''),
    current_date,
    now()
  )
  on conflict (id) do update
    set auth_user_id = excluded.auth_user_id,
        email = excluded.email,
        full_name = case when public.profiles.full_name = '' then excluded.full_name else public.profiles.full_name end,
        last_active_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Prevent privilege escalation: non-admins cannot grant themselves 'admin' or unblock themselves
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Allow service_role / postgres migrations and verified admins
  if auth.role() = 'service_role' or public.is_admin() then
    return new;
  end if;

  if new.role = 'admin' and old.role <> 'admin' then
    raise exception 'Insufficient permissions: cannot self-assign admin role';
  end if;

  if new.status <> old.status then
    raise exception 'Insufficient permissions: cannot change account status';
  end if;

  if new.auth_user_id is distinct from old.auth_user_id then
    raise exception 'Insufficient permissions: cannot reassign auth_user_id';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_escalation on public.profiles;
create trigger trg_prevent_profile_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_privilege_escalation();

-- Enable RLS on ALL 20 tables
alter table public.profiles enable row level security;
alter table public.listings enable row level security;
alter table public.listing_photos enable row level security;
alter table public.listing_amenities enable row level security;
alter table public.bookings enable row level security;
alter table public.availability enable row level security;
alter table public.seasonal_prices enable row level security;
alter table public.favorites enable row level security;
alter table public.reviews enable row level security;
alter table public.notifications enable row level security;
alter table public.messages enable row level security;
alter table public.payments enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.owner_payouts enable row level security;
alter table public.platform_commissions enable row level security;
alter table public.advertising_campaigns enable row level security;
alter table public.listing_promotions enable row level security;
alter table public.admin_logs enable row level security;
alter table public.support_requests enable row level security;
alter table public.platform_settings enable row level security;

-- ============================================================================
-- 1. profiles policies
-- ============================================================================
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select using (
    auth.uid() = auth_user_id
    or public.is_admin()
  );

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (
    auth.uid() = auth_user_id
    and role in ('traveler', 'host')
    and status = 'active'
  );

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin" on public.profiles
  for update using (
    auth.uid() = auth_user_id
    or public.is_admin()
  )
  with check (
    public.is_admin()
    or (auth.uid() = auth_user_id and role in ('traveler', 'host'))
  );

-- Public minimal host display view (name + city + avatar) without exposing PII/emails/payouts
create or replace view public.public_host_profiles as
  select id, full_name, city, avatar_url, joined_at
  from public.profiles
  where role in ('host', 'admin') or is_demo = true;

grant select on public.public_host_profiles to anon, authenticated;

-- ============================================================================
-- 2. listings policies
-- ============================================================================
drop policy if exists "listings_public_read" on public.listings;
create policy "listings_public_read" on public.listings
  for select using (
    status in ('published', 'demo')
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
      and status in ('draft', 'pending', 'moderation')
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
      and status in ('draft', 'pending', 'moderation', 'paused', 'archived')
    )
  );

drop policy if exists "listings_host_or_admin_delete" on public.listings;
create policy "listings_host_or_admin_delete" on public.listings
  for delete using (
    host_auth_uid = auth.uid()
    or public.is_admin()
  );

-- ============================================================================
-- 3. listing_photos policies
-- ============================================================================
drop policy if exists "listing_photos_read" on public.listing_photos;
create policy "listing_photos_read" on public.listing_photos
  for select using (
    exists (
      select 1 from public.listings l
      where l.id = listing_id
        and (l.status in ('published', 'demo') or l.host_auth_uid = auth.uid() or public.is_admin())
    )
  );

drop policy if exists "listing_photos_write_owner_or_admin" on public.listing_photos;
create policy "listing_photos_write_owner_or_admin" on public.listing_photos
  for all using (
    public.is_admin()
    or exists (
      select 1 from public.listings l
      where l.id = listing_id and l.host_auth_uid = auth.uid()
    )
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.listings l
      where l.id = listing_id and l.host_auth_uid = auth.uid()
    )
  );

-- ============================================================================
-- 4. listing_amenities policies
-- ============================================================================
drop policy if exists "listing_amenities_read" on public.listing_amenities;
create policy "listing_amenities_read" on public.listing_amenities
  for select using (
    exists (
      select 1 from public.listings l
      where l.id = listing_id
        and (l.status in ('published', 'demo') or l.host_auth_uid = auth.uid() or public.is_admin())
    )
  );

drop policy if exists "listing_amenities_write_owner_or_admin" on public.listing_amenities;
create policy "listing_amenities_write_owner_or_admin" on public.listing_amenities
  for all using (
    public.is_admin()
    or exists (
      select 1 from public.listings l
      where l.id = listing_id and l.host_auth_uid = auth.uid()
    )
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.listings l
      where l.id = listing_id and l.host_auth_uid = auth.uid()
    )
  );

-- ============================================================================
-- 5. bookings policies (TRAVEL sees own, HOST sees own listings, ADMIN all)
-- ============================================================================
drop policy if exists "bookings_read_party_or_admin" on public.bookings;
create policy "bookings_read_party_or_admin" on public.bookings
  for select using (
    traveler_auth_uid = auth.uid()
    or host_auth_uid = auth.uid()
    or public.is_admin()
  );

drop policy if exists "bookings_insert_traveler" on public.bookings;
create policy "bookings_insert_traveler" on public.bookings
  for insert with check (
    public.is_admin()
    or (
      auth.uid() is not null
      and traveler_auth_uid = auth.uid()
      and status in ('awaiting_payment', 'pending')
      and payment_status = 'unpaid'
    )
  );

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
    or (host_auth_uid = auth.uid() and status in ('pending', 'confirmed', 'completed', 'cancelled'))
  );

-- ============================================================================
-- 6. availability policies (public date locks readable; host/admin writable)
-- ============================================================================
drop policy if exists "availability_public_read" on public.availability;
create policy "availability_public_read" on public.availability
  for select using (true);

drop policy if exists "availability_host_or_admin_write" on public.availability;
create policy "availability_host_or_admin_write" on public.availability
  for all using (
    public.is_admin()
    or exists (
      select 1 from public.listings l
      where l.id = listing_id and l.host_auth_uid = auth.uid()
    )
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.listings l
      where l.id = listing_id and l.host_auth_uid = auth.uid()
    )
  );

-- ============================================================================
-- 7. seasonal_prices policies
-- ============================================================================
drop policy if exists "seasonal_prices_public_read" on public.seasonal_prices;
create policy "seasonal_prices_public_read" on public.seasonal_prices
  for select using (true);

drop policy if exists "seasonal_prices_owner_or_admin_write" on public.seasonal_prices;
create policy "seasonal_prices_owner_or_admin_write" on public.seasonal_prices
  for all using (
    public.is_admin()
    or exists (
      select 1 from public.listings l
      where l.id = listing_id and l.host_auth_uid = auth.uid()
    )
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.listings l
      where l.id = listing_id and l.host_auth_uid = auth.uid()
    )
  );

-- ============================================================================
-- 8. favorites policies (strictly own user)
-- ============================================================================
drop policy if exists "favorites_own_all" on public.favorites;
create policy "favorites_own_all" on public.favorites
  for all using (
    user_id = public.current_profile_id()
    or public.is_admin()
  )
  with check (
    user_id = public.current_profile_id()
    or public.is_admin()
  );

-- ============================================================================
-- 9. reviews policies (published readable; insert ONLY after completed booking)
-- ============================================================================
drop policy if exists "reviews_read_public_or_party" on public.reviews;
create policy "reviews_read_public_or_party" on public.reviews
  for select using (
    status = 'published'
    or author_auth_uid = auth.uid()
    or host_auth_uid = auth.uid()
    or public.is_admin()
  );

drop policy if exists "reviews_insert_after_completed_booking" on public.reviews;
create policy "reviews_insert_after_completed_booking" on public.reviews
  for insert with check (
    public.is_admin()
    or (
      auth.uid() is not null
      and author_auth_uid = auth.uid()
      and status = 'published'
      and exists (
        select 1 from public.bookings b
        where b.listing_id = listing_id
          and b.traveler_auth_uid = auth.uid()
          and b.status = 'completed'
      )
    )
  );

drop policy if exists "reviews_update_host_reply_or_admin" on public.reviews;
create policy "reviews_update_host_reply_or_admin" on public.reviews
  for update using (
    host_auth_uid = auth.uid()
    or public.is_admin()
  )
  with check (
    public.is_admin()
    or host_auth_uid = auth.uid()
  );

-- ============================================================================
-- 10. notifications policies
-- ============================================================================
drop policy if exists "notifications_read_own_or_admin" on public.notifications;
create policy "notifications_read_own_or_admin" on public.notifications
  for select using (
    user_auth_uid = auth.uid()
    or public.is_admin()
  );

drop policy if exists "notifications_update_own_read" on public.notifications;
create policy "notifications_update_own_read" on public.notifications
  for update using (
    user_auth_uid = auth.uid()
    or public.is_admin()
  )
  with check (
    user_auth_uid = auth.uid()
    or public.is_admin()
  );

drop policy if exists "notifications_insert_authenticated" on public.notifications;
create policy "notifications_insert_authenticated" on public.notifications
  for insert with check (
    auth.uid() is not null
  );

-- ============================================================================
-- 11. messages policies (participants + admin)
-- ============================================================================
drop policy if exists "messages_read_participants" on public.messages;
create policy "messages_read_participants" on public.messages
  for select using (
    traveler_auth_uid = auth.uid()
    or host_auth_uid = auth.uid()
    or public.is_admin()
  );

drop policy if exists "messages_insert_participants" on public.messages;
create policy "messages_insert_participants" on public.messages
  for insert with check (
    public.is_admin()
    or (sender_role = 'guest' and traveler_auth_uid = auth.uid())
    or (sender_role = 'host' and host_auth_uid = auth.uid())
  );

drop policy if exists "messages_update_read_flag" on public.messages;
create policy "messages_update_read_flag" on public.messages
  for update using (
    traveler_auth_uid = auth.uid()
    or host_auth_uid = auth.uid()
    or public.is_admin()
  );

-- ============================================================================
-- 12. payments & 13. payment_transactions (read by party/admin; writes server-only/admin)
-- ============================================================================
drop policy if exists "payments_read_party_or_admin" on public.payments;
create policy "payments_read_party_or_admin" on public.payments
  for select using (
    traveler_auth_uid = auth.uid()
    or host_auth_uid = auth.uid()
    or public.is_admin()
  );

drop policy if exists "payments_admin_write" on public.payments;
create policy "payments_admin_write" on public.payments
  for all using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "payment_transactions_read_admin" on public.payment_transactions;
create policy "payment_transactions_read_admin" on public.payment_transactions
  for select using (public.is_admin());

drop policy if exists "payment_transactions_admin_write" on public.payment_transactions;
create policy "payment_transactions_admin_write" on public.payment_transactions
  for all using (public.is_admin())
  with check (public.is_admin());

-- ============================================================================
-- 14. owner_payouts (host reads/requests own; admin manages all)
-- ============================================================================
drop policy if exists "owner_payouts_read_host_or_admin" on public.owner_payouts;
create policy "owner_payouts_read_host_or_admin" on public.owner_payouts
  for select using (
    host_auth_uid = auth.uid()
    or public.is_admin()
  );

drop policy if exists "owner_payouts_insert_host" on public.owner_payouts;
create policy "owner_payouts_insert_host" on public.owner_payouts
  for insert with check (
    public.is_admin()
    or (
      auth.uid() is not null
      and host_auth_uid = auth.uid()
      and status = 'requested'
    )
  );

drop policy if exists "owner_payouts_update_admin" on public.owner_payouts;
create policy "owner_payouts_update_admin" on public.owner_payouts
  for update using (public.is_admin())
  with check (public.is_admin());

-- ============================================================================
-- 15. platform_commissions (public read active rules; admin write)
-- ============================================================================
drop policy if exists "platform_commissions_read" on public.platform_commissions;
create policy "platform_commissions_read" on public.platform_commissions
  for select using (true);

drop policy if exists "platform_commissions_admin_write" on public.platform_commissions;
create policy "platform_commissions_admin_write" on public.platform_commissions
  for all using (public.is_admin())
  with check (public.is_admin());

-- ============================================================================
-- 16. advertising_campaigns & 17. listing_promotions
-- ============================================================================
drop policy if exists "ad_campaigns_admin_all" on public.advertising_campaigns;
create policy "ad_campaigns_admin_all" on public.advertising_campaigns
  for all using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "listing_promotions_public_active_read" on public.listing_promotions;
create policy "listing_promotions_public_active_read" on public.listing_promotions
  for select using (
    status = 'active'
    or public.is_admin()
  );

drop policy if exists "listing_promotions_admin_write" on public.listing_promotions;
create policy "listing_promotions_admin_write" on public.listing_promotions
  for all using (public.is_admin())
  with check (public.is_admin());

-- ============================================================================
-- 18. admin_logs (strictly admin only)
-- ============================================================================
drop policy if exists "admin_logs_admin_all" on public.admin_logs;
create policy "admin_logs_admin_all" on public.admin_logs
  for all using (public.is_admin())
  with check (public.is_admin());

-- ============================================================================
-- 19. support_requests (own tickets + admin)
-- ============================================================================
drop policy if exists "support_requests_read_own_or_admin" on public.support_requests;
create policy "support_requests_read_own_or_admin" on public.support_requests
  for select using (
    user_auth_uid = auth.uid()
    or public.is_admin()
  );

drop policy if exists "support_requests_insert_own" on public.support_requests;
create policy "support_requests_insert_own" on public.support_requests
  for insert with check (
    auth.uid() is not null
    and user_auth_uid = auth.uid()
    and status = 'open'
  );

drop policy if exists "support_requests_update_own_or_admin" on public.support_requests;
create policy "support_requests_update_own_or_admin" on public.support_requests
  for update using (
    user_auth_uid = auth.uid()
    or public.is_admin()
  )
  with check (
    public.is_admin()
    or user_auth_uid = auth.uid()
  );

-- ============================================================================
-- 20. platform_settings (public read; admin write)
-- ============================================================================
drop policy if exists "platform_settings_public_read" on public.platform_settings;
create policy "platform_settings_public_read" on public.platform_settings
  for select using (true);

drop policy if exists "platform_settings_admin_write" on public.platform_settings;
create policy "platform_settings_admin_write" on public.platform_settings
  for all using (public.is_admin())
  with check (public.is_admin());
