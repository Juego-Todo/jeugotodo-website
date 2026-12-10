-- Shared promo codes: usable by anyone signed in, any number of times.
-- The codes themselves are inserted directly in the database, never committed.
alter table public.promo_codes add column if not exists reusable boolean not null default false;
alter table public.promo_codes add column if not exists label text;
comment on column public.promo_codes.reusable is 'Shared code anyone signed in can use any number of times; never marked redeemed.';
