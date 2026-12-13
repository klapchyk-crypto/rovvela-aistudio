-- ============================================================================
-- ROVVELA — Migration 0010: Three Roles, Admin+Owner Capability & Auth Hardening
-- ============================================================================
-- 1. Adds `can_host` capability to `public.profiles` so admins (including
--    klapchyk@gmail.com) can manage their own listings in /host without ever
--    losing their `admin` role, and travelers can upgrade on the same account.
-- 2. Preserves klapchyk@gmail.com's existing UUID, profile, listings, bookings,
--    and history while ensuring role = 'admin' and can_host = true.
-- 3. Hardens `handle_new_auth_user()` so registration honors only 'traveler'
--    or 'host' (NEVER 'admin'), prevents duplicate profiles on Google/email
--    re-login, and never overwrites an existing 'admin' or 'host' role.
-- 4. Hardens `prevent_profile_privilege_escalation()` to block both self-
--    promotion to 'admin' and accidental client self-demotion of an admin.
-- 5. Clears deprecated `requires_lawyer_review` warning flag in stored legal
--    metadata without removing any legal documents or consent records.
--
-- Safe, additive, idempotent — NEVER disables RLS, NEVER deletes user data.
-- ============================================================================

-- 1. Add `can_host` column to public.profiles and backfill existing hosts/admins/listing owners
alter table public.profiles
  add column if not exists can_host boolean not null default false;

update public.profiles p
   set can_host = true
 where p.can_host = false
   and (
     p.role in ('host', 'admin')
     or exists (
       select 1
       from public.listings l
       where l.host_id = p.id
          or (p.auth_user_id is not null and l.host_auth_uid = p.auth_user_id)
     )
   );

-- 2. Preserve existing klapchyk@gmail.com account (NEVER create duplicate, NEVER alter UUID)
do $$
declare
  v_auth_id uuid;
  v_existing_profile_id text;
begin
  select u.id
    into v_auth_id
    from auth.users u
   where lower(u.email) = 'klapchyk@gmail.com'
   order by u.created_at asc
   limit 1;

  if v_auth_id is not null then
    select p.id
      into v_existing_profile_id
      from public.profiles p
     where p.auth_user_id = v_auth_id
        or p.id = v_auth_id::text
        or lower(p.email) = 'klapchyk@gmail.com'
     order by
       case when p.auth_user_id = v_auth_id then 0 when p.id = v_auth_id::text then 1 else 2 end
     limit 1;

    if v_existing_profile_id is not null then
      update public.profiles
         set auth_user_id = coalesce(auth_user_id, v_auth_id),
             role = 'admin',
             can_host = true,
             status = 'active',
             updated_at = now()
       where id = v_existing_profile_id;
    end if;
  end if;
end;
$$;

-- 3. Ensure helper functions match both auth_user_id and legacy id = auth.uid()::text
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
    where (p.auth_user_id = auth.uid() or p.id = auth.uid()::text)
      and p.role = 'admin'
      and p.status = 'active'
  );
$$;

create or replace function public.current_profile_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select p.id
      from public.profiles p
      where p.auth_user_id = auth.uid() or p.id = auth.uid()::text
      order by case when p.auth_user_id = auth.uid() then 0 else 1 end
      limit 1
    ),
    auth.uid()::text
  );
$$;

-- 4. Update auth signup trigger:
--    - Supports traveler | host self-registration via raw_user_meta_data->>'requested_role'
--    - Strictly FORBIDS self-registering as 'admin'
--    - Prevents duplicate profiles and NEVER overwrites existing 'admin' or 'host' role
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  display_name text;
  requested_role text;
  existing_id text;
begin
  display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'user'), '@', 1)
  );

  requested_role := case
    when lower(coalesce(new.raw_user_meta_data ->> 'requested_role', '')) = 'host' then 'host'
    else 'traveler'
  end;

  -- Check for an already-linked or unlinked matching profile to prevent duplicates
  select p.id
    into existing_id
    from public.profiles p
   where p.auth_user_id = new.id
      or p.id = new.id::text
      or (
        p.auth_user_id is null
        and coalesce(new.email, '') <> ''
        and lower(p.email) = lower(new.email)
      )
   order by
     case when p.auth_user_id = new.id then 0 when p.id = new.id::text then 1 else 2 end
   limit 1;

  if existing_id is not null then
    update public.profiles
       set auth_user_id = new.id,
           email = case when coalesce(new.email, '') <> '' then new.email else email end,
           full_name = case when coalesce(trim(full_name), '') = '' then display_name else full_name end,
           avatar_url = coalesce(avatar_url, nullif(new.raw_user_meta_data ->> 'avatar_url', ''), nullif(new.raw_user_meta_data ->> 'picture', '')),
           can_host = can_host or role in ('host', 'admin') or requested_role = 'host',
           last_active_at = now(),
           updated_at = now()
     where id = existing_id;
    return new;
  end if;

  insert into public.profiles (
    id,
    auth_user_id,
    role,
    can_host,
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
    requested_role,
    requested_role = 'host',
    'active',
    display_name,
    coalesce(new.email, ''),
    coalesce(
      nullif(new.raw_user_meta_data ->> 'avatar_url', ''),
      nullif(new.raw_user_meta_data ->> 'picture', '')
    ),
    current_date,
    now()
  )
  on conflict (id) do update
    set auth_user_id = excluded.auth_user_id,
        email = case when excluded.email <> '' then excluded.email else public.profiles.email end,
        full_name = case when coalesce(trim(public.profiles.full_name), '') = '' then excluded.full_name else public.profiles.full_name end,
        can_host = public.profiles.can_host or public.profiles.role in ('host', 'admin'),
        last_active_at = now(),
        updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- 5. Harden profile privilege escalation & prevent accidental client self-demotion of active admins
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Always allow backend service_role / direct SQL migrations
  if auth.role() = 'service_role' or auth.uid() is null then
    return new;
  end if;

  -- Prevent accidental client-side self-demotion of an active admin when browsing /host or /
  if old.role = 'admin'
     and (old.auth_user_id = auth.uid() or old.id = auth.uid()::text)
     and new.role <> 'admin' then
    raise exception 'Active admin role cannot be downgraded from the browser client';
  end if;

  -- Allow verified admins to manage other accounts
  if public.is_admin() then
    return new;
  end if;

  -- Non-admins cannot self-assign admin, change account status, or reassign auth_user_id
  if new.role = 'admin' and old.role <> 'admin' then
    raise exception 'Insufficient permissions: cannot self-assign admin role';
  end if;

  if new.status <> old.status then
    raise exception 'Insufficient permissions: cannot change account status';
  end if;

  if new.auth_user_id is distinct from old.auth_user_id then
    raise exception 'Insufficient permissions: cannot reassign auth_user_id';
  end if;

  -- Keep can_host synchronized when a traveler upgrades to host
  if new.role = 'host' then
    new.can_host := true;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_escalation on public.profiles;
create trigger trg_prevent_profile_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_privilege_escalation();

-- 6. Ensure profiles RLS select/update also supports rows matched by id = auth.uid()::text
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select using (
    auth.uid() = auth_user_id
    or id = auth.uid()::text
    or public.is_admin()
  );

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin" on public.profiles
  for update using (
    auth.uid() = auth_user_id
    or id = auth.uid()::text
    or public.is_admin()
  )
  with check (
    public.is_admin()
    or ((auth.uid() = auth_user_id or id = auth.uid()::text) and role in ('traveler', 'host'))
  );

-- 7. Keep public_host_profiles inclusive of admins/owners with can_host = true
create or replace view public.public_host_profiles as
  select id, full_name, city, avatar_url, joined_at
  from public.profiles
  where role in ('host', 'admin') or can_host = true or is_demo = true;

grant select on public.public_host_profiles to anon, authenticated;

-- 8. Clear deprecated lawyer-review warning flag on legal document metadata (keeps all docs & consents intact)
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'legal_document_versions'
      and column_name = 'requires_lawyer_review'
  ) then
    alter table public.legal_document_versions
      alter column requires_lawyer_review set default false;

    update public.legal_document_versions
       set requires_lawyer_review = false
     where requires_lawyer_review = true;
  end if;
end;
$$;

-- Reload PostgREST schema cache
notify pgrst, 'reload schema';
