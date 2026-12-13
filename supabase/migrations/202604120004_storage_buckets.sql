-- ============================================================================
-- ROVVELA NEXT — Supabase Storage Buckets & Access Policies
-- Migration: 202604120004_storage_buckets.sql
-- Buckets: listing-photos, user-avatars, documents, support-attachments
-- ============================================================================

-- 1. Create buckets (idempotent)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'listing-photos',
    'listing-photos',
    true,
    10485760, -- 10 MB
    array['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'user-avatars',
    'user-avatars',
    true,
    5242880, -- 5 MB
    array['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'documents',
    'documents',
    false,
    10485760, -- 10 MB
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'support-attachments',
    'support-attachments',
    false,
    10485760, -- 10 MB
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
  )
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ============================================================================
-- Policies for listing-photos (public read; owner writes under {uid}/...; admin all)
-- ============================================================================
drop policy if exists "listing_photos_bucket_public_read" on storage.objects;
create policy "listing_photos_bucket_public_read"
  on storage.objects for select
  using (bucket_id = 'listing-photos');

drop policy if exists "listing_photos_bucket_owner_insert" on storage.objects;
create policy "listing_photos_bucket_owner_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'listing-photos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "listing_photos_bucket_owner_update" on storage.objects;
create policy "listing_photos_bucket_owner_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'listing-photos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "listing_photos_bucket_owner_delete" on storage.objects;
create policy "listing_photos_bucket_owner_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'listing-photos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

-- ============================================================================
-- Policies for user-avatars (public read; owner writes under {uid}/...)
-- ============================================================================
drop policy if exists "user_avatars_bucket_public_read" on storage.objects;
create policy "user_avatars_bucket_public_read"
  on storage.objects for select
  using (bucket_id = 'user-avatars');

drop policy if exists "user_avatars_bucket_owner_write" on storage.objects;
create policy "user_avatars_bucket_owner_write"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'user-avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  )
  with check (
    bucket_id = 'user-avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

-- ============================================================================
-- Policies for documents (private: only owner {uid}/... or admin)
-- ============================================================================
drop policy if exists "documents_bucket_owner_or_admin_read" on storage.objects;
create policy "documents_bucket_owner_or_admin_read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'documents'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "documents_bucket_owner_or_admin_write" on storage.objects;
create policy "documents_bucket_owner_or_admin_write"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'documents'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  )
  with check (
    bucket_id = 'documents'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

-- ============================================================================
-- Policies for support-attachments (private: only owner {uid}/... or admin)
-- ============================================================================
drop policy if exists "support_attachments_owner_or_admin_read" on storage.objects;
create policy "support_attachments_owner_or_admin_read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'support-attachments'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "support_attachments_owner_or_admin_write" on storage.objects;
create policy "support_attachments_owner_or_admin_write"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'support-attachments'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  )
  with check (
    bucket_id = 'support-attachments'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );
