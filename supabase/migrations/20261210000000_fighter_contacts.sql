-- Private contact emails for imported fighters.
--
-- public.fighters is publicly readable, so the email a fighter gave on the
-- registration form lives here instead. Only admins (and the service role,
-- which bypasses RLS) can read or write it. The admin roster uses it to
-- prefill the "Send claim email" button for each fighter.

create table if not exists public.fighter_contacts (
  fighter_id uuid primary key references public.fighters(id) on delete cascade,
  email text not null check (email = lower(email) and position('@' in email) > 1),
  source text not null default 'admin',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists fighter_contacts_email_idx on public.fighter_contacts (email);

alter table public.fighter_contacts enable row level security;

revoke all on public.fighter_contacts from anon;
revoke all on public.fighter_contacts from authenticated;
grant select, insert, update, delete on public.fighter_contacts to authenticated;

drop policy if exists fighter_contacts_admin on public.fighter_contacts;
create policy fighter_contacts_admin on public.fighter_contacts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
