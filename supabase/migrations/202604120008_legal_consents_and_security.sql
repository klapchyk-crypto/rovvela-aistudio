-- ============================================================================
-- ROVVELA NEXT — Legal Document Versions, Immutable User Consents & Security Hardening
-- Migration: 202604120008_legal_consents_and_security.sql
-- Safe, additive, idempotent migration (no DROP / TRUNCATE / DELETE of user data)
-- ============================================================================

-- 1. Extend profiles with host agreement & optional marketing consent metadata
alter table public.profiles
  add column if not exists host_terms_accepted_at timestamptz,
  add column if not exists host_terms_version text,
  add column if not exists marketing_consent boolean not null default false,
  add column if not exists marketing_consent_updated_at timestamptz;

-- 2. Extend platform_settings with optional operator legal requisites (filled by admin, never fabricated)
alter table public.platform_settings
  add column if not exists operator_requisites jsonb not null default '{}'::jsonb;

-- 3. Immutable legal document revision history (publishing new version never deletes previous revisions)
create table if not exists public.legal_document_versions (
  id text primary key,
  slug text not null,
  title text not null,
  version text not null,
  effective_date date not null default current_date,
  summary text not null default '',
  content text not null,
  is_mandatory boolean not null default false,
  requires_lawyer_review boolean not null default true,
  audience text not null default 'all' check (audience in ('all', 'traveler', 'host')),
  locale text not null default 'uk',
  published_by text not null default 'Адміністратор',
  created_at timestamptz not null default now()
);

create index if not exists idx_legal_doc_versions_slug_created
  on public.legal_document_versions(slug, created_at desc);

-- 4. Immutable user legal consents audit log
create table if not exists public.user_legal_consents (
  id text primary key,
  user_id text not null references public.profiles(id) on delete cascade,
  auth_user_id uuid references auth.users(id) on delete cascade,
  document_slug text not null,
  document_title text not null,
  document_version text not null,
  consent_type text not null
    check (consent_type in ('mandatory_registration', 'mandatory_host', 'mandatory_update', 'optional_marketing')),
  accepted boolean not null default true,
  effective_date date,
  accepted_at timestamptz not null default now()
);

create index if not exists idx_user_legal_consents_user
  on public.user_legal_consents(auth_user_id, accepted_at desc);
create index if not exists idx_user_legal_consents_doc
  on public.user_legal_consents(document_slug, document_version);

-- 5. Enable RLS on new legal tables
alter table public.legal_document_versions enable row level security;
alter table public.user_legal_consents enable row level security;

-- Legal document versions: public read, admin-only append (immutable — no update/delete)
drop policy if exists "legal_doc_versions_public_read" on public.legal_document_versions;
create policy "legal_doc_versions_public_read" on public.legal_document_versions
  for select using (true);

drop policy if exists "legal_doc_versions_admin_insert" on public.legal_document_versions;
create policy "legal_doc_versions_admin_insert" on public.legal_document_versions
  for insert with check (public.is_admin());

-- User legal consents: user reads & inserts own consents; admin reads all; immutable (no update/delete)
drop policy if exists "user_legal_consents_read_own_or_admin" on public.user_legal_consents;
create policy "user_legal_consents_read_own_or_admin" on public.user_legal_consents
  for select using (
    auth_user_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists "user_legal_consents_insert_own" on public.user_legal_consents;
create policy "user_legal_consents_insert_own" on public.user_legal_consents
  for insert with check (
    auth.uid() is not null
    and auth_user_id = auth.uid()
    and user_id = public.current_profile_id()
  );

-- 6. Harden handle_new_auth_user trigger: preserve existing roles & capture Google/Apple OAuth metadata
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  display_name text;
  avatar text;
begin
  display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'user'), '@', 1)
  );
  avatar := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'picture'), '')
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
    avatar,
    current_date,
    now()
  )
  on conflict (id) do update
    set auth_user_id = excluded.auth_user_id,
        email = case when excluded.email <> '' then excluded.email else public.profiles.email end,
        full_name = case when public.profiles.full_name = '' then excluded.full_name else public.profiles.full_name end,
        avatar_url = coalesce(public.profiles.avatar_url, excluded.avatar_url),
        last_active_at = now();
  -- Existing role and status are NEVER overwritten on conflict / re-login.

  return new;
end;
$$;

-- 7. Harden notifications insert RLS: users can only notify themselves or a booking/listing counterparty
drop policy if exists "notifications_insert_authenticated" on public.notifications;
create policy "notifications_insert_authenticated" on public.notifications
  for insert with check (
    public.is_admin()
    or (
      auth.uid() is not null
      and (
        user_auth_uid = auth.uid()
        or exists (
          select 1 from public.bookings b
          where (b.traveler_auth_uid = auth.uid() and b.host_auth_uid = user_auth_uid)
             or (b.host_auth_uid = auth.uid() and b.traveler_auth_uid = user_auth_uid)
        )
        or exists (
          select 1 from public.listings l
          where l.host_auth_uid = user_auth_uid
            and l.status in ('published', 'approved')
        )
      )
    )
  );

-- 8. Least-privilege table grants
grant select on table public.legal_document_versions to anon, authenticated, service_role;
grant insert on table public.legal_document_versions to authenticated, service_role;
grant select, insert on table public.user_legal_consents to authenticated, service_role;
