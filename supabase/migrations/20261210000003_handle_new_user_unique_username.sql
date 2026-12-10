-- New accounts (including Google sign-in) get a unique username: if the
-- requested one is taken, a short suffix is added instead of failing sign-up.
-- Google gives `name`/`full_name`; either fills full_name.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  base_username text;
  candidate text;
  attempt int := 0;
begin
  base_username := regexp_replace(
    lower(coalesce(
      nullif(new.raw_user_meta_data ->> 'username', ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'jt_member'
    )),
    '[^a-z0-9_]', '', 'g'
  );
  if length(base_username) < 3 then
    base_username := 'jt_member';
  end if;
  base_username := left(base_username, 20);
  candidate := base_username;

  while exists (
    select 1 from public.profiles p where lower(p.username) = candidate and p.id <> new.id
  ) and attempt < 20 loop
    attempt := attempt + 1;
    candidate := left(base_username, 15) || '_' || substr(md5(random()::text), 1, 4);
  end loop;

  insert into public.profiles (
    id, email, full_name, username, role, gender, date_of_birth,
    account_type, city, phone, country
  )
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), new.raw_user_meta_data ->> 'name', ''),
    candidate,
    case
      when lower(coalesce(new.email, '')) in ('admin@juegotodo.com', 'kiran.aames@gmail.com') then 'admin'
      else 'user'
    end,
    coalesce(new.raw_user_meta_data ->> 'gender', ''),
    coalesce(new.raw_user_meta_data ->> 'date_of_birth', ''),
    coalesce(nullif(new.raw_user_meta_data ->> 'account_type', ''), 'fan'),
    coalesce(new.raw_user_meta_data ->> 'city', ''),
    coalesce(new.raw_user_meta_data ->> 'phone', ''),
    coalesce(nullif(new.raw_user_meta_data ->> 'country', ''), 'Philippines')
  )
  on conflict (id) do update set
    email = excluded.email,
    full_name = excluded.full_name,
    username = excluded.username,
    gender = excluded.gender,
    date_of_birth = excluded.date_of_birth,
    account_type = excluded.account_type,
    city = excluded.city,
    phone = excluded.phone,
    country = excluded.country,
    updated_at = now();
  return new;
end;
$function$;
