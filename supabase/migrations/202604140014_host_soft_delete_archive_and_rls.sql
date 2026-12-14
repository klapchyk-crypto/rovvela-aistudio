-- ============================================================================
-- ROVVELA — Migration 0014:
--   1. Consistent Listing Soft-Delete (`deleted_at`, `deleted_by`, status `'deleted'`)
--      and Owner Safe Delete RPC (`public.host_delete_listing_safe`)
--   2. Owner Safe Archive / Unarchive RPC (`public.host_archive_listing`)
--   3. RLS Hardening so deleted listings (`deleted_at is not null` or `status = 'deleted'`)
--      NEVER reappear in public catalog, map, search, or owner dashboard queries,
--      while preserving historical bookings, payments, and commission records.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Schema additions on public.listings (additive & idempotent)
-- ----------------------------------------------------------------------------
alter table public.listings
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by text;

create index if not exists idx_listings_not_deleted
  on public.listings (status, host_id)
  where deleted_at is null;

create index if not exists idx_listings_deleted_at
  on public.listings (deleted_at)
  where deleted_at is not null;

-- Expand listings.status CHECK constraint safely to include 'deleted'
do $$
declare
  v_constraint_name text;
begin
  select c.conname
  into v_constraint_name
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public'
    and t.relname = 'listings'
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) ilike '%status%archived%'
  limit 1;

  if v_constraint_name is not null then
    execute format('alter table public.listings drop constraint %I', v_constraint_name);
  end if;

  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'listings'
      and c.conname = 'listings_status_check'
  ) then
    alter table public.listings
      add constraint listings_status_check
      check (status in (
        'demo', 'draft', 'pending', 'moderation', 'approved',
        'published', 'needs_fixes', 'rejected', 'paused', 'blocked',
        'archived', 'deleted'
      ));
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. RLS Policies: Deleted listings are NEVER visible to anon, travelers, or hosts
-- ----------------------------------------------------------------------------
drop policy if exists "listings_public_read" on public.listings;
create policy "listings_public_read" on public.listings
  for select using (
    deleted_at is null
    and status <> 'deleted'
    and (
      status in ('published', 'demo')
      or host_auth_uid = auth.uid()
      or public.is_admin()
    )
  );

drop policy if exists listings_host_or_admin_update on public.listings;
create policy listings_host_or_admin_update on public.listings
  for update
  using (
    public.is_admin()
    or (
      auth.uid() is not null
      and host_auth_uid = auth.uid()
      and is_demo = false
      and deleted_at is null
      and status <> 'deleted'
    )
  )
  with check (
    public.is_admin()
    or (
      auth.uid() is not null
      and host_auth_uid = auth.uid()
      and is_demo = false
      and status in ('draft', 'pending', 'moderation', 'published', 'paused', 'archived')
      and deleted_at is null
    )
  );

-- Update public host profiles helper so deleted listings never qualify a host as public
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
          and l.deleted_at is null
          and l.status in ('published', 'demo')
      )
    );
$$;

revoke all on function public.get_public_host_profiles() from public;
grant execute on function public.get_public_host_profiles() to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Owner Safe Archive / Unarchive RPC (`public.host_archive_listing`)
-- ----------------------------------------------------------------------------
create or replace function public.host_archive_listing(
  p_listing_id text,
  p_archive boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := public.is_admin();
  v_listing record;
  v_owns boolean := false;
  v_active_bookings integer := 0;
  v_next_status text;
  v_action_label text;
  v_actor_name text := 'Власник';
begin
  if v_uid is null then
    raise exception 'Потрібна авторизація для керування об''єктом'
      using errcode = '42501';
  end if;

  if p_listing_id is null or btrim(p_listing_id) = '' then
    raise exception 'Не вказано ідентифікатор об''єкта'
      using errcode = '22023';
  end if;

  select *
  into v_listing
  from public.listings
  where id = p_listing_id
    and deleted_at is null
    and status <> 'deleted'
  for update;

  if not found then
    raise exception 'Об''єкт не знайдено або його вже видалено'
      using errcode = 'P0002';
  end if;

  v_owns := (v_listing.host_auth_uid = v_uid)
    or exists (
      select 1 from public.profiles p
      where p.id = v_listing.host_id
        and (p.auth_user_id = v_uid or p.id = v_uid::text)
    );

  if not v_is_admin and (not v_owns or coalesce(v_listing.is_demo, false)) then
    raise exception 'У вас немає прав для зміни статусу цього об''єкта'
      using errcode = '42501';
  end if;

  if not v_is_admin and v_listing.status = 'blocked' then
    raise exception 'Заблоковане оголошення може змінити або відновити лише адміністратор'
      using errcode = '42501';
  end if;

  if not v_is_admin and not p_archive and v_listing.status = 'paused' and coalesce(v_listing.paused_by, '') = 'admin' then
    raise exception 'Оголошення призупинено адміністратором і потребує перевірки перед відновленням'
      using errcode = '42501';
  end if;

  if p_archive then
    select count(*)
    into v_active_bookings
    from public.bookings b
    where b.listing_id = p_listing_id
      and b.status in ('pending', 'confirmed', 'checked_in', 'awaiting_stay_confirmation')
      and coalesce(b.is_test, false) = false;

    if v_active_bookings > 0 then
      raise exception 'Неможливо перемістити в архів об''єкт із активними бронюваннями (% шт.). Спочатку завершіть або скасуйте їх.',
        v_active_bookings
        using errcode = '23503';
    end if;

    v_next_status := 'archived';
    v_action_label := 'Власник перемістив об''єкт в архів';
  else
    v_next_status := 'published';
    v_action_label := 'Власник відновив об''єкт з архіву';
  end if;

  select coalesce(nullif(btrim(full_name), ''), email, 'Власник')
  into v_actor_name
  from public.profiles
  where auth_user_id = v_uid or id = v_uid::text
  limit 1;

  update public.listings
     set status = v_next_status,
         paused_by = '',
         updated_at = now(),
         history = coalesce(history, '[]'::jsonb) || jsonb_build_array(
           jsonb_build_object(
             'at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
             'actor', coalesce(v_actor_name, 'Власник'),
             'action', v_action_label,
             'note', ''
           )
         )
   where id = p_listing_id;

  return jsonb_build_object(
    'ok', true,
    'listing_id', p_listing_id,
    'status', v_next_status
  );
end;
$$;

revoke all on function public.host_archive_listing(text, boolean) from public;
grant execute on function public.host_archive_listing(text, boolean) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Owner Safe Listing Deletion RPC (`public.host_delete_listing_safe`)
--    - Enforces strict owner/admin check
--    - Blocks deletion if active non-test bookings exist
--    - Soft-deletes (`status = 'deleted'`, `deleted_at = now()`) when historical
--      bookings/payments/commissions exist (preserving financial & trip history)
--    - Hard-deletes cleanly when zero bookings/payments/commissions exist
-- ----------------------------------------------------------------------------
create or replace function public.host_delete_listing_safe(
  p_listing_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := public.is_admin();
  v_listing record;
  v_owns boolean := false;
  v_active_bookings integer := 0;
  v_history_records integer := 0;
  v_actor_name text := 'Власник';
begin
  if v_uid is null then
    raise exception 'Потрібна авторизація для видалення об''єкта'
      using errcode = '42501';
  end if;

  if p_listing_id is null or btrim(p_listing_id) = '' then
    raise exception 'Не вказано ідентифікатор об''єкта'
      using errcode = '22023';
  end if;

  select *
  into v_listing
  from public.listings
  where id = p_listing_id
  for update;

  if not found or v_listing.deleted_at is not null or v_listing.status = 'deleted' then
    return jsonb_build_object(
      'ok', true,
      'mode', 'already_deleted',
      'deleted_listing_id', p_listing_id
    );
  end if;

  v_owns := (v_listing.host_auth_uid = v_uid)
    or exists (
      select 1 from public.profiles p
      where p.id = v_listing.host_id
        and (p.auth_user_id = v_uid or p.id = v_uid::text)
    );

  if not v_is_admin and (not v_owns or coalesce(v_listing.is_demo, false)) then
    raise exception 'У вас немає прав для видалення цього об''єкта'
      using errcode = '42501';
  end if;

  -- Strictly block deletion if active real bookings exist
  select count(*)
  into v_active_bookings
  from public.bookings b
  where b.listing_id = p_listing_id
    and b.status in ('pending', 'confirmed', 'checked_in', 'awaiting_stay_confirmation')
    and coalesce(b.is_test, false) = false;

  if v_active_bookings > 0 then
    raise exception 'Неможливо видалити об''єкт із активними бронюваннями (% шт.). Спочатку завершіть або скасуйте їх.',
      v_active_bookings
      using errcode = '23503';
  end if;

  -- Count historical bookings / payments / commission entries referencing this listing
  select
    (select count(*) from public.bookings where listing_id = p_listing_id)
    + (select count(*) from public.payments where listing_id = p_listing_id)
  into v_history_records;

  if to_regclass('public.commission_entries') is not null then
    v_history_records := v_history_records + (
      select count(*) from public.commission_entries where listing_id = p_listing_id
    );
  end if;

  select coalesce(nullif(btrim(full_name), ''), email, 'Власник')
  into v_actor_name
  from public.profiles
  where auth_user_id = v_uid or id = v_uid::text
  limit 1;

  if v_history_records > 0 then
    -- Preserve historical bookings/payments/commissions via consistent soft delete
    delete from public.favorites where listing_id = p_listing_id;
    delete from public.availability where listing_id = p_listing_id and status = 'blocked';

    update public.listings
       set status = 'deleted',
           deleted_at = now(),
           deleted_by = v_uid::text,
           paused_by = '',
           updated_at = now(),
           history = coalesce(history, '[]'::jsonb) || jsonb_build_array(
             jsonb_build_object(
               'at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
               'actor', coalesce(v_actor_name, 'Власник'),
               'action', 'Власник видалив об''єкт (архів історії збережено)',
               'note', ''
             )
           )
     where id = p_listing_id;

    return jsonb_build_object(
      'ok', true,
      'mode', 'soft_deleted',
      'deleted_listing_id', p_listing_id,
      'preserved_history_records', v_history_records
    );
  end if;

  -- Zero bookings/payments/commissions -> clean physical deletion
  delete from public.listings
  where id = p_listing_id;

  return jsonb_build_object(
    'ok', true,
    'mode', 'hard_deleted',
    'deleted_listing_id', p_listing_id,
    'preserved_history_records', 0
  );
end;
$$;

revoke all on function public.host_delete_listing_safe(text) from public;
grant execute on function public.host_delete_listing_safe(text) to authenticated;

-- Reload PostgREST schema cache so new columns & RPCs are immediately visible
notify pgrst, 'reload schema';
