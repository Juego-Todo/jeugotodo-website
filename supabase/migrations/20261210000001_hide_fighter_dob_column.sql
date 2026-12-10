-- Fighters' dates of birth must never be readable through the public API.
--
-- public.fighters is readable by anon/authenticated (public profiles), so the
-- date_of_birth column was exposed via REST, including minors' birthdays.
-- All app code that needs it uses the service role. Here we:
--   1. switch anon/authenticated to column-level SELECT without date_of_birth;
--   2. make fighters_public compute is_minor/age through SECURITY DEFINER
--      helpers keyed by fighter id, so the view keeps working without the column.

create or replace function public.fighter_row_age(target_fighter uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select public.fighter_age(f.date_of_birth) from public.fighters f where f.id = target_fighter;
$$;

revoke all on function public.fighter_row_age(uuid) from public;
grant execute on function public.fighter_row_age(uuid) to anon, authenticated, service_role;

create or replace view public.fighters_public
with (security_invoker = true)
as
select
  f.id,
  f.slug,
  f.first_name,
  f.last_name,
  f.display_name,
  f.nickname,
  f.gym,
  case when public.fighter_row_is_minor(f.id) then ''::text else f.hometown end as hometown,
  f.height,
  f.weight_class,
  f.photo_url,
  f.photo_source_url,
  public.fighter_row_is_minor(f.id) as is_minor,
  public.fighter_row_age(f.id) as age,
  f.user_id,
  f.claim_status,
  f.public_visibility,
  f.normalized_name,
  f.created_at,
  f.updated_at
from public.fighters f;

grant execute on function public.fighter_row_is_minor(uuid) to anon, authenticated;

do $$
declare
  cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
    into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'fighters' and column_name <> 'date_of_birth';

  execute 'revoke select on public.fighters from anon, authenticated';
  execute format('grant select (%s) on public.fighters to anon, authenticated', cols);
end
$$;
