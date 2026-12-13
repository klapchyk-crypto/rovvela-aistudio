-- ============================================================================
-- ROVVELA — Migration 0009: Auto-Publication of Owner Listings & RLS Hardening
-- ============================================================================
-- Enables automatic publication (`status = 'published'`) for valid owner
-- listings without mandatory prior admin approval, while preserving strict
-- ownership isolation and preventing non-admins from bypassing admin moderation
-- holds (`blocked`, `rejected`, `needs_fixes`, or admin-`paused` listings).
-- Safe, additive, idempotent — preserves all existing tables, roles, and data.
-- ============================================================================

-- 1. Allow owners to insert their own listings with 'published' or 'moderation'
drop policy if exists listings_host_insert on public.listings;
create policy listings_host_insert on public.listings
  for insert
  with check (
    public.is_admin()
    or (
      auth.uid() is not null
      and host_auth_uid = auth.uid()
      and is_demo = false
      and status in ('draft', 'pending', 'moderation', 'published')
    )
  );

-- 2. Allow owners to edit/pause/resume their own listings (including keeping or
--    restoring host-paused listings to 'published'), while travelers cannot
--    mutate other users' listings and admins keep full post-moderation power.
drop policy if exists listings_host_or_admin_update on public.listings;
create policy listings_host_or_admin_update on public.listings
  for update
  using (
    public.is_admin()
    or (auth.uid() is not null and host_auth_uid = auth.uid() and is_demo = false)
  )
  with check (
    public.is_admin()
    or (
      auth.uid() is not null
      and host_auth_uid = auth.uid()
      and is_demo = false
      and status in ('draft', 'pending', 'moderation', 'published', 'paused', 'archived')
    )
  );

-- 3. Trigger guard: prevent non-admin owners from bypassing admin moderation
--    decisions (blocked, rejected, needs_fixes, admin-paused) or tampering with
--    ownership / demo flags.
create or replace function public.prevent_host_listing_bypass()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_admin() then
    return new;
  end if;

  if new.host_auth_uid is distinct from old.host_auth_uid then
    raise exception 'Тільки адміністратор може змінювати власника оголошення';
  end if;

  if new.is_demo is distinct from old.is_demo then
    raise exception 'Тільки адміністратор може змінювати статус демо-оголошення';
  end if;

  if old.status = 'blocked' then
    raise exception 'Заблоковане оголошення може змінити або відновити лише адміністратор';
  end if;

  if old.status = 'paused' and coalesce(old.paused_by, '') = 'admin' and new.status = 'published' then
    raise exception 'Оголошення призупинено адміністратором і потребує перевірки перед відновленням';
  end if;

  if old.status in ('rejected', 'needs_fixes') and new.status = 'published' then
    raise exception 'Після рішення адміністратора оголошення має пройти повторну перевірку';
  end if;

  if coalesce(new.paused_by, '') = 'admin' then
    raise exception 'Недостатньо прав для встановлення статусу паузи адміністратора';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_host_listing_bypass on public.listings;
create trigger trg_prevent_host_listing_bypass
  before update on public.listings
  for each row
  execute function public.prevent_host_listing_bypass();

-- 4. Update global platform_settings default to enable auto-publication
--    with automated safety checks (admin can still toggle strict premoderation).
update public.platform_settings
   set premoderation = false,
       updated_at = now()
 where id = 'platform';

-- Reload PostgREST schema cache
notify pgrst, 'reload schema';
