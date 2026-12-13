-- ============================================================================
-- ROVVELA — Migration 0007: Least-Privilege Table Grants & RLS Hardening
-- ============================================================================
-- Ensures PostgREST (anon / authenticated) has exact least-privilege table
-- grants matching the 46 RLS policies from migrations 0002 & 0006, revokes
-- unnecessary TRUNCATE/TRIGGER/REFERENCES privileges, and locks down internal
-- migration tracking table `_rovvela_migrations`.
-- ============================================================================

grant usage on schema public to anon, authenticated, service_role;

-- 1. Lock down internal migration table completely from anon & authenticated
alter table if exists public._rovvela_migrations enable row level security;
revoke all on table public._rovvela_migrations from public, anon, authenticated;
grant all on table public._rovvela_migrations to service_role;

-- 2. Revoke excessive default privileges (e.g. TRUNCATE) from anon & authenticated
revoke all on all tables in schema public from anon, authenticated;

-- 3. Public read-only catalog grants for `anon` (all rows strictly filtered by RLS)
grant select on table
  public.listings,
  public.listing_photos,
  public.listing_amenities,
  public.availability,
  public.seasonal_prices,
  public.reviews,
  public.listing_promotions,
  public.platform_settings,
  public.public_host_profiles
to anon;

-- 4. Authenticated user grants (every table has ENABLE ROW LEVEL SECURITY + policies)
grant select, insert, update, delete on table
  public.listings,
  public.listing_photos,
  public.listing_amenities,
  public.availability,
  public.seasonal_prices,
  public.favorites,
  public.support_requests,
  public.platform_settings,
  public.advertising_campaigns,
  public.listing_promotions,
  public.platform_commissions
to authenticated;

grant select, insert, update on table
  public.profiles,
  public.bookings,
  public.reviews,
  public.messages,
  public.notifications,
  public.owner_payouts,
  public.payments,
  public.payment_transactions
to authenticated;

grant select, insert on table
  public.admin_logs
to authenticated;

grant select on table
  public.public_host_profiles
to authenticated;

grant usage, select on all sequences in schema public to authenticated;

-- 5. Full service_role grants for trusted server-side operations
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- 6. Explicit RPC execute permissions (exact function signatures)
revoke execute on function public.create_booking_atomic(text, text, date, date, integer, text, boolean) from public, anon;
grant execute on function public.create_booking_atomic(text, text, date, date, integer, text, boolean) to authenticated, service_role;

revoke execute on function public.cancel_booking_atomic(text, numeric, text, text) from public, anon;
grant execute on function public.cancel_booking_atomic(text, numeric, text, text) to authenticated, service_role;

revoke execute on function public.confirm_booking_payment_atomic(text, text, text, text, text) from public, anon;
grant execute on function public.confirm_booking_payment_atomic(text, text, text, text, text) to authenticated, service_role;

revoke execute on function public.submit_booking_pay_atomic(text, text, text, text, text) from public, anon;
grant execute on function public.submit_booking_pay_atomic(text, text, text, text, text) to authenticated, service_role;

revoke execute on function public.cleanup_test_data_atomic() from public, anon;
grant execute on function public.cleanup_test_data_atomic() to authenticated, service_role;

grant execute on function public.current_profile_id() to anon, authenticated, service_role;
grant execute on function public.is_admin() to anon, authenticated, service_role;
grant execute on function public.is_tester_or_admin() to anon, authenticated, service_role;
grant execute on function public.is_test_mode_enabled() to anon, authenticated, service_role;

notify pgrst, 'reload schema';
