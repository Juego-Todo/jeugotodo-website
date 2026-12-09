-- TEMPORARY: the previously deployed /api/auth/register created pre-confirmed
-- accounts, and admin@juegotodo.com is granted admin by email but had no
-- account. Block any account from being created with (or changed to) that
-- address until the owner provisions it deliberately. Applied to production
-- on 2026-12-09. To lift (e.g. to create the owner account):
--   drop trigger if exists block_reserved_owner_email on auth.users;
--   drop function if exists public.block_reserved_owner_email();

create or replace function public.block_reserved_owner_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if lower(coalesce(new.email, '')) = 'admin@juegotodo.com'
     and (tg_op = 'INSERT' or lower(coalesce(old.email, '')) <> 'admin@juegotodo.com') then
    raise exception 'An account with this email already exists. Sign in or reset your password.';
  end if;
  return new;
end;
$$;

revoke execute on function public.block_reserved_owner_email() from public, anon, authenticated;

drop trigger if exists block_reserved_owner_email on auth.users;
create trigger block_reserved_owner_email
before insert or update of email on auth.users
for each row execute function public.block_reserved_owner_email();
