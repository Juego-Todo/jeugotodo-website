-- Fixes from the Supabase security advisor.

-- 1. Trigger functions are only meant to run from their triggers. Postgres
--    checks EXECUTE when a trigger is created, not when it fires, so revoking
--    it from API roles keeps the triggers working while removing the
--    /rest/v1/rpc/<name> endpoints.
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.guard_application_document_client_insert()',
    'public.guard_application_payment_client_insert()',
    'public.guard_competition_entry_client_write()',
    'public.guard_consultation_booking_client_insert()',
    'public.guard_fighter_claim_client_insert()',
    'public.guard_fighter_client_update()',
    'public.guard_fighter_guardian_client_insert()',
    'public.guard_license_application_client_insert()',
    'public.guard_license_application_self_update()',
    'public.guard_member_document_client_insert()',
    'public.guard_profile_self_update()',
    'public.handle_new_user()',
    'public.sync_license_application_legacy_status()'
  ]
  loop
    if to_regprocedure(fn) is not null then
      execute format('revoke execute on function %s from public, anon, authenticated', fn);
    end if;
  end loop;
end $$;

-- Application numbers are only issued to signed-in applicants.
revoke execute on function public.next_membership_application_number() from public, anon;
grant execute on function public.next_membership_application_number() to authenticated;

-- 2. fighter_records: respect RLS on fighters (hidden fighters stay hidden)
--    and make the view read-only for API roles.
alter view public.fighter_records set (security_invoker = true);
revoke insert, update, delete, truncate, references, trigger on public.fighter_records from anon, authenticated;
grant select on public.fighter_records to anon, authenticated;

-- 3. Pin search_path on helper functions.
alter function public.set_updated_at() set search_path = public;
alter function public.touch_updated_at() set search_path = public;
alter function public.set_pro_memberships_updated_at() set search_path = public;
alter function public.slugify_fighter_name(text) set search_path = public;
alter function public.fighter_is_minor(date) set search_path = public;
alter function public.fighter_age(date) set search_path = public;
