-- ============================================================================
-- ROVVELA — Safe Two-Phase Supabase Database Audit & Targeted Cleanup Script
-- Run in Supabase Dashboard → SQL Editor
--
-- PHASE 1 (READ-ONLY): Inspect current counts, demo/test/real records,
--   and any listing/profile tied to klapchyk@gmail.com / Klopchuk.
-- PHASE 2 (OPT-IN): Only after visually verifying exact IDs in Phase 1,
--   uncomment and run the targeted listing deletion command.
--   Admin account `klapchyk@gmail.com` and role `admin` are NEVER deleted.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- PHASE 1: READ-ONLY DIAGNOSTIC QUERIES (100% SAFE TO RUN FIRST)
-- ----------------------------------------------------------------------------

-- 1.1 Overall table counts (real vs demo vs test)
select 'profiles' as table_name,
       count(*) as total_rows,
       count(*) filter (where coalesce(is_demo, false) = true) as demo_rows,
       count(*) filter (where coalesce(is_demo, false) = false) as real_rows
from public.profiles
union all
select 'listings',
       count(*),
       count(*) filter (where coalesce(is_demo, false) = true),
       count(*) filter (where coalesce(is_demo, false) = false)
from public.listings
union all
select 'bookings',
       count(*),
       count(*) filter (where coalesce(is_test, false) = true),
       count(*) filter (where coalesce(is_test, false) = false)
from public.bookings
union all
select 'payments',
       count(*),
       count(*) filter (where mode = 'test'),
       count(*) filter (where mode = 'live')
from public.payments;

-- 1.2 Inspect admin account & profiles matching klapchyk / klopchuk (VERIFY ROLE IS INTACT)
select id,
       auth_user_id,
       full_name,
       email,
       role,
       can_host,
       status,
       is_demo,
       joined_at
from public.profiles
where lower(email) like '%klapchyk%'
   or lower(full_name) like '%klopchuk%'
   or lower(full_name) like '%клопчук%'
   or role = 'admin'
order by role, joined_at desc;

-- 1.3 Inspect ALL listings tied to klapchyk@gmail.com / Klopchuk OR non-demo test cards
select l.id,
       l.title,
       l.city,
       l.status,
       l.is_demo,
       l.host_id,
       l.host_auth_uid,
       p.email as host_email,
       p.full_name as host_name,
       (select count(*) from public.bookings b where b.listing_id = l.id) as total_bookings,
       (select count(*) from public.bookings b
        where b.listing_id = l.id
          and b.status in ('pending', 'confirmed', 'checked_in', 'awaiting_stay_confirmation')
          and coalesce(b.is_test, false) = false) as active_real_bookings,
       l.created_at
from public.listings l
left join public.profiles p
  on p.id = l.host_id or (l.host_auth_uid is not null and p.auth_user_id = l.host_auth_uid)
where l.is_demo = false
   or lower(coalesce(l.title, '')) like '%klopchuk%'
   or lower(coalesce(l.title, '')) like '%клопчук%'
   or lower(coalesce(l.title, '')) like '%klapchyk%'
   or lower(coalesce(p.email, '')) like '%klapchyk%'
order by l.created_at desc;

-- 1.4 Inspect current DEMO listings (after migration 0013 should be exactly 7 curated stays)
select id, title, city, region_id, category_id, status, price_per_night, is_demo
from public.listings
where is_demo = true
order by id;

-- 1.5 Verify `public.public_host_profiles` uses `security_invoker = true` and exposes only 5 columns
select c.relname as view_name,
       c.reloptions as view_options
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'public_host_profiles';

select column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'public_host_profiles'
order by ordinal_position;


-- ----------------------------------------------------------------------------
-- PHASE 2: OPT-IN TARGETED LISTING DELETION (RUN ONLY AFTER VERIFYING ID ABOVE)
-- ----------------------------------------------------------------------------
-- Step 1: Apply migration `supabase/migrations/202604130013_cleanup_demo_admin_delete_and_view_security.sql`.
-- Step 2: Copy the exact `l.id` of the unwanted test/Klopchuk listing from Query 1.3 above.
-- Step 3: Either delete it directly in ROVVELA Control (/control/listings -> Відкрити -> Видалити),
--         OR uncomment the single line below with the exact listing ID (never touches profiles/auth.users):
--
-- select public.admin_delete_listing_safe('PASTE_EXACT_LISTING_ID_HERE');
