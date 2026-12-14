-- ============================================================================
-- ROVVELA NEXT — Migration 0013:
--   1. Safe Admin Listing Deletion RPC (`public.admin_delete_listing_safe`)
--      fixing FK `ON DELETE RESTRICT` failures when deleting unwanted/test/demo cards
--      while strictly preserving real active bookings and all user/admin accounts.
--   2. Security Advisor Remediation for `public.public_host_profiles`
--      (converts view to `security_invoker = true` backed by a tightly scoped
--       `SECURITY DEFINER` function exposing ONLY public non-PII host display columns
--       for active hosts who have published/demo listings — never exposing private
--       admin profiles or PII).
--   3. Safe, idempotent cleanup of excess DEMO listings (reducing 42 -> 7 curated
--      geographically diverse Ukrainian demo stays) without touching ANY real
--      (`is_demo = false`) listings, bookings, users, or admin accounts.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Safe Admin Listing Deletion RPC (audited, FK-safe, never touches profiles)
-- ----------------------------------------------------------------------------
create or replace function public.admin_delete_listing_safe(
  p_listing_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_listing record;
  v_active_real_bookings integer := 0;
  v_deleted_bookings integer := 0;
  v_deleted_payments integer := 0;
  v_deleted_comm_entries integer := 0;
  v_deleted_comm_payments integer := 0;
  v_actor_name text := 'Адміністратор';
  v_actor_id text := coalesce(auth.uid()::text, 'admin');
begin
  if not public.is_admin() then
    raise exception 'Лише активний адміністратор може видаляти об''єкти через панель керування'
      using errcode = '42501';
  end if;

  if p_listing_id is null or btrim(p_listing_id) = '' then
    raise exception 'Не вказано ідентифікатор об''єкта'
      using errcode = '22023';
  end if;

  select id, title, host_id, status, coalesce(is_demo, false) as is_demo
  into v_listing
  from public.listings
  where id = p_listing_id
  for update;

  if not found then
    raise exception 'Об''єкт із таким ідентифікатором не знайдено'
      using errcode = 'P0002';
  end if;

  -- Prevent deleting a real (non-demo) listing that still has active real bookings
  if not v_listing.is_demo then
    select count(*)
    into v_active_real_bookings
    from public.bookings b
    where b.listing_id = p_listing_id
      and b.status in ('pending', 'confirmed', 'checked_in', 'awaiting_stay_confirmation')
      and coalesce(b.is_test, false) = false;

    if v_active_real_bookings > 0 then
      raise exception 'Неможливо видалити об''єкт із активними реальними бронюваннями (% шт.). Спочатку завершіть або скасуйте їх.',
        v_active_real_bookings
        using errcode = '23503';
    end if;
  end if;

  select coalesce(nullif(btrim(full_name), ''), email, 'Адміністратор'), id
  into v_actor_name, v_actor_id
  from public.profiles
  where auth_user_id = auth.uid() or id = auth.uid()::text
  limit 1;

  -- Remove dependent records in strict foreign-key order (commission_payments -> commission_entries -> payments -> bookings -> listing)
  if to_regclass('public.commission_payments') is not null then
    delete from public.commission_payments
    where booking_id in (select id from public.bookings where listing_id = p_listing_id);
    get diagnostics v_deleted_comm_payments = row_count;
  end if;

  if to_regclass('public.commission_entries') is not null then
    delete from public.commission_entries
    where listing_id = p_listing_id
       or booking_id in (select id from public.bookings where listing_id = p_listing_id);
    get diagnostics v_deleted_comm_entries = row_count;
  end if;

  delete from public.payments
  where listing_id = p_listing_id
     or booking_id in (select id from public.bookings where listing_id = p_listing_id);
  get diagnostics v_deleted_payments = row_count;

  delete from public.bookings
  where listing_id = p_listing_id;
  get diagnostics v_deleted_bookings = row_count;

  -- Cascades to listing_photos, listing_amenities, availability, seasonal_prices, favorites,
  -- reviews, messages, platform_commissions, listing_promotions, advertising_campaigns.
  -- NEVER touches public.profiles or auth.users.
  delete from public.listings
  where id = p_listing_id;

  insert into public.admin_logs (
    id,
    actor_id,
    actor_auth_uid,
    actor_name,
    action,
    target_type,
    target_id,
    result,
    metadata
  )
  values (
    'au-del-' || replace(gen_random_uuid()::text, '-', ''),
    coalesce(v_actor_id, auth.uid()::text, 'admin'),
    auth.uid(),
    coalesce(v_actor_name, 'Адміністратор'),
    'Видалив об''єкт',
    'listing',
    p_listing_id,
    'success',
    jsonb_build_object(
      'title', v_listing.title,
      'host_id', v_listing.host_id,
      'was_demo', v_listing.is_demo,
      'deleted_bookings', v_deleted_bookings,
      'deleted_payments', v_deleted_payments,
      'deleted_commission_entries', v_deleted_comm_entries,
      'deleted_commission_payments', v_deleted_comm_payments
    )
  );

  return jsonb_build_object(
    'ok', true,
    'deleted_listing_id', p_listing_id,
    'deleted_bookings', v_deleted_bookings,
    'deleted_payments', v_deleted_payments,
    'deleted_commission_entries', v_deleted_comm_entries,
    'deleted_commission_payments', v_deleted_comm_payments
  );
end;
$$;

revoke all on function public.admin_delete_listing_safe(text) from public;
grant execute on function public.admin_delete_listing_safe(text) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Remediate Supabase Security Advisor `Security Definer View` warning on
--    `public.public_host_profiles` while keeping `public.profiles` PII private
-- ----------------------------------------------------------------------------
create or replace function public.get_public_host_profiles()
returns table (
  id text,
  full_name text,
  city text,
  avatar_url text,
  joined_at date
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.full_name,
    p.city,
    p.avatar_url,
    p.joined_at
  from public.profiles p
  where p.status = 'active'
    and (
      p.is_demo = true
      or exists (
        select 1
        from public.listings l
        where (
            l.host_id = p.id
            or (p.auth_user_id is not null and l.host_auth_uid = p.auth_user_id)
          )
          and l.status in ('published', 'demo')
      )
    );
$$;

revoke all on function public.get_public_host_profiles() from public;
grant execute on function public.get_public_host_profiles() to anon, authenticated;

drop view if exists public.public_host_profiles;

create view public.public_host_profiles
with (security_invoker = true)
as
  select
    id,
    full_name,
    city,
    avatar_url,
    joined_at
  from public.get_public_host_profiles();

grant select on public.public_host_profiles to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Safe, idempotent cleanup of excess DEMO listings (keep 7 curated UA stays)
--    Strictly restricted to `is_demo = true`. Real listings (`is_demo = false`),
--    real bookings, real users, and admin accounts are NEVER touched.
-- ----------------------------------------------------------------------------
do $$
declare
  v_keep_ids text[] := array['l-1', 'l-2', 'l-7', 'l-8', 'l-11', 'l-12', 'l-21'];
begin
  if to_regclass('public.commission_payments') is not null then
    delete from public.commission_payments cp
    using public.bookings b, public.listings l
    where cp.booking_id = b.id
      and b.listing_id = l.id
      and l.is_demo = true
      and not (l.id = any(v_keep_ids));
  end if;

  if to_regclass('public.commission_entries') is not null then
    delete from public.commission_entries ce
    using public.listings l
    where ce.listing_id = l.id
      and l.is_demo = true
      and not (l.id = any(v_keep_ids));
  end if;

  delete from public.payments p
  using public.bookings b, public.listings l
  where p.booking_id = b.id
    and b.listing_id = l.id
    and l.is_demo = true
    and not (l.id = any(v_keep_ids));

  delete from public.bookings b
  using public.listings l
  where b.listing_id = l.id
    and l.is_demo = true
    and not (l.id = any(v_keep_ids));

  delete from public.listings
  where is_demo = true
    and not (id = any(v_keep_ids));
end;
$$;
