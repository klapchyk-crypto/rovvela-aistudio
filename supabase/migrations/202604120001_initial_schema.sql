-- ============================================================================
-- ROVVELA NEXT — Supabase PostgreSQL Initial Schema (20 Core Tables)
-- Migration: 202604120001_initial_schema.sql
-- ============================================================================

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- Shared updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. profiles (linked 1:1 to auth.users for real users, plus demo seed rows)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id text primary key,
  auth_user_id uuid unique references auth.users(id) on delete cascade,
  role text not null default 'traveler'
    check (role in ('traveler', 'host', 'admin')),
  status text not null default 'active'
    check (status in ('active', 'blocked')),
  full_name text not null default '',
  email text not null default '',
  phone text not null default '',
  city text not null default '',
  about text not null default '',
  avatar_url text,
  payout_settings jsonb,
  activity jsonb not null default '[]'::jsonb,
  draft jsonb,
  legal_accepted_at timestamptz,
  legal_version text,
  joined_at date not null default current_date,
  last_active_at timestamptz not null default now(),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_auth_user_id on public.profiles(auth_user_id);
create index if not exists idx_profiles_role_status on public.profiles(role, status);
create index if not exists idx_profiles_email on public.profiles(lower(email));

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. listings (all property types + demo/showcase separation + moderation)
-- ----------------------------------------------------------------------------
create table if not exists public.listings (
  id text primary key,
  host_id text not null references public.profiles(id) on delete restrict,
  host_auth_uid uuid references auth.users(id) on delete set null,
  category text not null
    check (category in (
      'apartment', 'house', 'cottage', 'guesthouse', 'glamping',
      'camping', 'tent', 'motorhome', 'caravan', 'rvpark'
    )),
  status text not null default 'draft'
    check (status in (
      'demo', 'draft', 'pending', 'moderation', 'approved',
      'published', 'needs_fixes', 'rejected', 'paused', 'blocked', 'archived'
    )),
  is_demo boolean not null default false,
  title text not null,
  description text not null default '',
  guests integer not null default 2 check (guests >= 1),
  sleeps integer not null default 2 check (sleeps >= 1),
  bedrooms integer not null default 0 check (bedrooms >= 0),
  beds integer not null default 0 check (beds >= 0),
  bathrooms integer not null default 0 check (bathrooms >= 0),
  features text[] not null default '{}'::text[],
  country text not null default 'Україна',
  region text not null,
  city text not null,
  address text not null default '',
  lat double precision not null,
  lng double precision not null,
  price numeric(12, 2) not null check (price >= 0),
  currency text not null default 'UAH' check (currency in ('UAH', 'EUR', 'USD')),
  included_guests integer not null default 2 check (included_guests >= 1),
  extra_guest_fee numeric(12, 2) not null default 0 check (extra_guest_fee >= 0),
  min_nights integer not null default 1 check (min_nights >= 1),
  deposit numeric(12, 2) not null default 0 check (deposit >= 0),
  cancellation text not null default 'moderate'
    check (cancellation in ('flexible', 'moderate', 'strict')),
  check_in_time text not null default '15:00',
  check_out_time text not null default '11:00',
  paused_by text not null default '' check (paused_by in ('', 'host', 'admin')),
  moderation_note text not null default '',
  commission_override_pct numeric(5, 2)
    check (commission_override_pct is null or (commission_override_pct >= 0 and commission_override_pct <= 50)),
  rating numeric(3, 2) not null default 0,
  reviews_count integer not null default 0,
  views integer not null default 0,
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_listings_status_region_cat on public.listings(status, region, category);
create index if not exists idx_listings_host_id on public.listings(host_id);
create index if not exists idx_listings_host_auth_uid on public.listings(host_auth_uid);
create index if not exists idx_listings_is_demo on public.listings(is_demo);
create index if not exists idx_listings_city on public.listings(lower(city));
create index if not exists idx_listings_coords on public.listings(lat, lng);

drop trigger if exists trg_listings_updated_at on public.listings;
create trigger trg_listings_updated_at
  before update on public.listings
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. listing_photos (ordered gallery backed by Supabase Storage)
-- ----------------------------------------------------------------------------
create table if not exists public.listing_photos (
  id uuid primary key default gen_random_uuid(),
  listing_id text not null references public.listings(id) on delete cascade,
  storage_bucket text not null default 'listing-photos',
  storage_path text,
  url text not null,
  sort_order integer not null default 0,
  is_cover boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_listing_photos_listing_sort
  on public.listing_photos(listing_id, sort_order);

-- ----------------------------------------------------------------------------
-- 4. listing_amenities (normalized amenities per listing)
-- ----------------------------------------------------------------------------
create table if not exists public.listing_amenities (
  id uuid primary key default gen_random_uuid(),
  listing_id text not null references public.listings(id) on delete cascade,
  amenity_code text not null,
  created_at timestamptz not null default now(),
  unique (listing_id, amenity_code)
);

create index if not exists idx_listing_amenities_listing
  on public.listing_amenities(listing_id);
create index if not exists idx_listing_amenities_code
  on public.listing_amenities(amenity_code);

-- ----------------------------------------------------------------------------
-- 5. bookings (with DB-level GIST exclusion preventing double bookings)
-- ----------------------------------------------------------------------------
create table if not exists public.bookings (
  id text primary key,
  listing_id text not null references public.listings(id) on delete restrict,
  traveler_id text not null references public.profiles(id) on delete restrict,
  traveler_auth_uid uuid references auth.users(id) on delete set null,
  host_id text not null references public.profiles(id) on delete restrict,
  host_auth_uid uuid references auth.users(id) on delete set null,
  check_in date not null,
  check_out date not null,
  stay_range daterange generated always as (daterange(check_in, check_out, '[)')) stored,
  guests integer not null check (guests >= 1),
  nights integer not null check (nights >= 1),
  total_amount numeric(12, 2) not null check (total_amount >= 0),
  commission_amount numeric(12, 2) not null default 0 check (commission_amount >= 0),
  commission_pct numeric(5, 2),
  provider_fee_pct numeric(5, 2),
  provider_fee numeric(12, 2),
  net_platform_revenue numeric(12, 2),
  currency text not null default 'UAH' check (currency in ('UAH', 'EUR', 'USD')),
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment', 'pending', 'confirmed', 'completed', 'cancelled')),
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'pending', 'paid', 'partial_refund', 'refunded', 'failed')),
  payment_order_id text,
  payment_provider text,
  payment_mode text check (payment_mode is null or payment_mode in ('test', 'live')),
  refund_amount numeric(12, 2) not null default 0 check (refund_amount >= 0),
  refund_ref text,
  refund_reason text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookings_valid_dates check (check_out > check_in),
  constraint bookings_no_overlap_active
    exclude using gist (
      listing_id with =,
      stay_range with &&
    ) where (status in ('awaiting_payment', 'pending', 'confirmed') and is_demo = false)
);

create index if not exists idx_bookings_listing_dates on public.bookings(listing_id, check_in, check_out);
create index if not exists idx_bookings_traveler_auth on public.bookings(traveler_auth_uid, created_at desc);
create index if not exists idx_bookings_host_auth on public.bookings(host_auth_uid, created_at desc);
create index if not exists idx_bookings_status on public.bookings(status, payment_status);
create index if not exists idx_bookings_payment_order_id on public.bookings(payment_order_id);

drop trigger if exists trg_bookings_updated_at on public.bookings;
create trigger trg_bookings_updated_at
  before update on public.bookings
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. availability (per-date calendar blocks & booking locks)
-- ----------------------------------------------------------------------------
create table if not exists public.availability (
  id uuid primary key default gen_random_uuid(),
  listing_id text not null references public.listings(id) on delete cascade,
  day date not null,
  status text not null check (status in ('blocked', 'booked', 'available')),
  booking_id text references public.bookings(id) on delete set null,
  host_auth_uid uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (listing_id, day)
);

create index if not exists idx_availability_listing_day on public.availability(listing_id, day);
create index if not exists idx_availability_booking_id on public.availability(booking_id);

-- ----------------------------------------------------------------------------
-- 7. seasonal_prices (date-range nightly rate overrides per listing)
-- ----------------------------------------------------------------------------
create table if not exists public.seasonal_prices (
  id text primary key,
  listing_id text not null references public.listings(id) on delete cascade,
  label text not null default '',
  start_date date not null,
  end_date date not null,
  nightly_price numeric(12, 2) not null check (nightly_price > 0),
  created_at timestamptz not null default now(),
  constraint seasonal_prices_valid_range check (end_date >= start_date)
);

create index if not exists idx_seasonal_prices_listing on public.seasonal_prices(listing_id, start_date, end_date);

-- ----------------------------------------------------------------------------
-- 8. favorites (user saved listings)
-- ----------------------------------------------------------------------------
create table if not exists public.favorites (
  user_id text not null references public.profiles(id) on delete cascade,
  listing_id text not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

create index if not exists idx_favorites_listing on public.favorites(listing_id);

-- ----------------------------------------------------------------------------
-- 9. reviews (verified after completed stay, with moderation & host reply)
-- ----------------------------------------------------------------------------
create table if not exists public.reviews (
  id text primary key,
  listing_id text not null references public.listings(id) on delete cascade,
  booking_id text references public.bookings(id) on delete set null,
  author_id text not null references public.profiles(id) on delete restrict,
  author_auth_uid uuid references auth.users(id) on delete set null,
  host_auth_uid uuid references auth.users(id) on delete set null,
  rating smallint not null check (rating between 1 and 5),
  text text not null,
  status text not null default 'published'
    check (status in ('published', 'flagged', 'hidden')),
  complaint text not null default '',
  hidden_reason text not null default '',
  reply text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reviews_listing_status on public.reviews(listing_id, status, created_at desc);
create index if not exists idx_reviews_author on public.reviews(author_auth_uid);

drop trigger if exists trg_reviews_updated_at on public.reviews;
create trigger trg_reviews_updated_at
  before update on public.reviews
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. notifications (in-app & email delivery log for travelers, hosts, admins)
-- ----------------------------------------------------------------------------
create table if not exists public.notifications (
  id text primary key,
  user_id text not null references public.profiles(id) on delete cascade,
  user_auth_uid uuid references auth.users(id) on delete set null,
  role text not null check (role in ('traveler', 'host', 'admin')),
  event text not null,
  title text not null,
  body text not null,
  channel text not null default 'in_app' check (channel in ('in_app', 'email')),
  email_status text not null default 'not_applicable'
    check (email_status in ('sent', 'queued_unconfigured', 'failed', 'not_applicable')),
  email_to text,
  booking_id text references public.bookings(id) on delete set null,
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_read
  on public.notifications(user_auth_uid, is_read, created_at desc);
create index if not exists idx_notifications_user_id
  on public.notifications(user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 11. messages (guest <-> host conversation messages grouped by thread_id)
-- ----------------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  thread_id text not null,
  listing_id text not null references public.listings(id) on delete cascade,
  traveler_id text not null references public.profiles(id) on delete cascade,
  traveler_auth_uid uuid references auth.users(id) on delete set null,
  host_id text not null references public.profiles(id) on delete cascade,
  host_auth_uid uuid references auth.users(id) on delete set null,
  sender_role text not null check (sender_role in ('guest', 'host')),
  body text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_thread on public.messages(thread_id, created_at asc);
create index if not exists idx_messages_traveler on public.messages(traveler_auth_uid, created_at desc);
create index if not exists idx_messages_host on public.messages(host_auth_uid, created_at desc);

-- ----------------------------------------------------------------------------
-- 12. payments (WebFP / WayForPay orders + financial ledger entries)
-- ----------------------------------------------------------------------------
create table if not exists public.payments (
  id text primary key,
  order_id text unique,
  idempotency_key text unique,
  booking_id text not null references public.bookings(id) on delete restrict,
  listing_id text references public.listings(id) on delete set null,
  traveler_id text references public.profiles(id) on delete set null,
  traveler_auth_uid uuid references auth.users(id) on delete set null,
  host_id text references public.profiles(id) on delete set null,
  host_auth_uid uuid references auth.users(id) on delete set null,
  payment_type text not null default 'payment'
    check (payment_type in ('payment', 'commission', 'refund', 'payout')),
  amount numeric(12, 2) not null check (amount >= 0),
  commission_pct numeric(5, 2),
  commission_amount numeric(12, 2) not null default 0,
  provider_fee_pct numeric(5, 2),
  provider_fee numeric(12, 2) not null default 0,
  host_amount numeric(12, 2) not null default 0,
  net_platform_revenue numeric(12, 2) not null default 0,
  currency text not null default 'UAH' check (currency in ('UAH', 'EUR', 'USD')),
  provider text not null default 'test_sandbox',
  mode text not null default 'test' check (mode in ('test', 'live')),
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'success', 'partial_refund', 'refunded', 'failed', 'cancelled')),
  party text not null default '',
  webhook_verified boolean not null default false,
  transaction_ref text,
  refund_amount numeric(12, 2) not null default 0,
  refund_ref text,
  refund_reason text,
  provider_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payments_booking_id on public.payments(booking_id);
create index if not exists idx_payments_order_id on public.payments(order_id);
create index if not exists idx_payments_traveler on public.payments(traveler_auth_uid, created_at desc);
create index if not exists idx_payments_host on public.payments(host_auth_uid, created_at desc);
create index if not exists idx_payments_status on public.payments(status, provider, mode);

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 13. payment_transactions (immutable webhook, status check, & refund ledger)
-- ----------------------------------------------------------------------------
create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  payment_id text references public.payments(id) on delete cascade,
  order_id text,
  booking_id text references public.bookings(id) on delete set null,
  event_id text unique,
  tx_type text not null
    check (tx_type in ('order_created', 'webhook_verified', 'status_checked', 'refund_recorded', 'payout_dispatched', 'error')),
  provider text not null,
  amount numeric(12, 2),
  currency text not null default 'UAH',
  status text not null,
  provider_ref text,
  details text not null default '',
  raw_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_payment_tx_payment on public.payment_transactions(payment_id, created_at desc);
create index if not exists idx_payment_tx_order on public.payment_transactions(order_id, created_at desc);
create index if not exists idx_payment_tx_booking on public.payment_transactions(booking_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 14. owner_payouts (host payout requests & bank / P2P_ACCOUNT transfers)
-- ----------------------------------------------------------------------------
create table if not exists public.owner_payouts (
  id text primary key,
  host_id text not null references public.profiles(id) on delete restrict,
  host_auth_uid uuid references auth.users(id) on delete set null,
  host_name text not null,
  amount numeric(12, 2) not null check (amount > 0),
  currency text not null default 'UAH' check (currency in ('UAH', 'EUR', 'USD')),
  method text not null check (method in ('iban', 'card')),
  destination text not null,
  okpo text,
  recipient_name text not null,
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'processing', 'paid', 'rejected')),
  transfer_ref text not null default '',
  note text not null default '',
  mode text not null default 'manual_bank' check (mode in ('manual_bank', 'provider_api')),
  requested_at timestamptz not null default now(),
  processed_at timestamptz,
  processed_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_owner_payouts_host on public.owner_payouts(host_auth_uid, requested_at desc);
create index if not exists idx_owner_payouts_status on public.owner_payouts(status, requested_at desc);

drop trigger if exists trg_owner_payouts_updated_at on public.owner_payouts;
create trigger trg_owner_payouts_updated_at
  before update on public.owner_payouts
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 15. platform_commissions (global, category, and per-listing fee rules)
-- ----------------------------------------------------------------------------
create table if not exists public.platform_commissions (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('global', 'category', 'listing')),
  category_id text,
  listing_id text references public.listings(id) on delete cascade,
  commission_pct numeric(5, 2) not null check (commission_pct >= 0 and commission_pct <= 50),
  provider_fee_pct numeric(5, 2) not null default 2.00 check (provider_fee_pct >= 0 and provider_fee_pct <= 15),
  active boolean not null default true,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_platform_commissions_scope
  on public.platform_commissions(scope, category_id, listing_id) where active = true;

drop trigger if exists trg_platform_commissions_updated_at on public.platform_commissions;
create trigger trg_platform_commissions_updated_at
  before update on public.platform_commissions
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 16. advertising_campaigns (monetization & partner ad campaigns)
-- ----------------------------------------------------------------------------
create table if not exists public.advertising_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  advertiser_name text not null,
  budget numeric(12, 2) not null default 0 check (budget >= 0),
  currency text not null default 'UAH' check (currency in ('UAH', 'EUR', 'USD')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft'
    check (status in ('draft', 'active', 'paused', 'completed', 'cancelled')),
  notes text not null default '',
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ad_campaigns_valid_window check (ends_at >= starts_at)
);

create index if not exists idx_ad_campaigns_status on public.advertising_campaigns(status, starts_at, ends_at);

drop trigger if exists trg_ad_campaigns_updated_at on public.advertising_campaigns;
create trigger trg_ad_campaigns_updated_at
  before update on public.advertising_campaigns
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 17. listing_promotions (featured / spotlight placements for listings)
-- ----------------------------------------------------------------------------
create table if not exists public.listing_promotions (
  id uuid primary key default gen_random_uuid(),
  listing_id text not null references public.listings(id) on delete cascade,
  campaign_id uuid references public.advertising_campaigns(id) on delete set null,
  placement text not null default 'featured_catalog'
    check (placement in ('featured_catalog', 'map_spotlight', 'category_top', 'homepage_banner')),
  priority integer not null default 10,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'active', 'paused', 'ended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint listing_promotions_valid_window check (ends_at >= starts_at)
);

create index if not exists idx_listing_promotions_active
  on public.listing_promotions(status, placement, priority desc);

drop trigger if exists trg_listing_promotions_updated_at on public.listing_promotions;
create trigger trg_listing_promotions_updated_at
  before update on public.listing_promotions
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 18. admin_logs (tamper-evident CONTROL audit trail)
-- ----------------------------------------------------------------------------
create table if not exists public.admin_logs (
  id text primary key,
  actor_id text,
  actor_auth_uid uuid references auth.users(id) on delete set null,
  actor_name text not null,
  action text not null,
  target_type text not null default 'platform',
  target_id text not null,
  result text not null default 'success' check (result in ('success', 'denied')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_logs_created_at on public.admin_logs(created_at desc);
create index if not exists idx_admin_logs_actor on public.admin_logs(actor_auth_uid);

-- ----------------------------------------------------------------------------
-- 19. support_requests (traveler & host support tickets)
-- ----------------------------------------------------------------------------
create table if not exists public.support_requests (
  id text primary key,
  user_id text not null references public.profiles(id) on delete cascade,
  user_auth_uid uuid references auth.users(id) on delete set null,
  sender_role text not null check (sender_role in ('traveler', 'host')),
  subject text not null,
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'resolved')),
  messages jsonb not null default '[]'::jsonb,
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_requests_user on public.support_requests(user_auth_uid, updated_at desc);
create index if not exists idx_support_requests_status on public.support_requests(status, updated_at desc);

drop trigger if exists trg_support_requests_updated_at on public.support_requests;
create trigger trg_support_requests_updated_at
  before update on public.support_requests
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 20. platform_settings (singleton platform configuration, regions & legal)
-- ----------------------------------------------------------------------------
create table if not exists public.platform_settings (
  id text primary key default 'platform',
  platform_name text not null default 'ROVVELA',
  support_email text not null default 'support@rovvela.com',
  default_currency text not null default 'UAH' check (default_currency in ('UAH', 'EUR', 'USD')),
  commission_pct numeric(5, 2) not null default 10.00,
  provider_fee_pct numeric(5, 2) not null default 2.00,
  category_commissions jsonb not null default '{}'::jsonb,
  premoderation boolean not null default true,
  min_photos integer not null default 3,
  max_photos integer not null default 10,
  min_description integer not null default 60,
  moderation_sla_hours integer not null default 24,
  auto_flag_complaints boolean not null default true,
  notify_new_listing boolean not null default true,
  notify_complaint boolean not null default true,
  notify_payout boolean not null default false,
  notify_digest boolean not null default true,
  show_demo_listings boolean not null default true,
  disabled_categories text[] not null default '{}'::text[],
  regions jsonb not null default '[]'::jsonb,
  legal_docs jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_platform_settings_updated_at on public.platform_settings;
create trigger trg_platform_settings_updated_at
  before update on public.platform_settings
  for each row execute function public.set_updated_at();

-- Enable Supabase Realtime publication for live tables
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.listings,
      public.bookings,
      public.availability,
      public.notifications,
      public.messages,
      public.payments,
      public.owner_payouts,
      public.support_requests,
      public.reviews;
  end if;
exception
  when duplicate_object then null;
end;
$$;
