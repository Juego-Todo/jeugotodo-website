-- Behaviour checks for migrations/20261209000000 and 20261209000001.
-- Run with supabase/tests/run-local.sh against a throwaway local Postgres (never production).
\set ON_ERROR_STOP 1
-- Fixtures (as superuser)
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'attacker@example.com'),
  ('22222222-2222-4222-8222-222222222222', 'victim@example.com')
on conflict do nothing;
insert into public.profiles (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'attacker@example.com'),
  ('22222222-2222-4222-8222-222222222222', 'victim@example.com')
on conflict (id) do nothing;
insert into public.fighters (id, slug, user_id, claim_status, date_of_birth)
values ('33333333-3333-4333-8333-333333333333', 'victim-fighter', '22222222-2222-4222-8222-222222222222', 'claimed', '1990-01-01');
insert into public.fighters (id, slug) values ('44444444-4444-4444-8444-444444444444', 'unclaimed-fighter');

create or replace function pg_temp.as_user(uid text, r text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  perform set_config('request.jwt.claim.role', r, false);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', r)::text, false);
end $$;

-- ===== Signed-in attacker =====
select pg_temp.as_user('11111111-1111-4111-8111-111111111111', 'authenticated');
set role authenticated;

-- 1. orders: direct insert must be refused
do $$ begin
  insert into public.orders (order_number, user_id, user_email, user_name, items, subtotal, discount, shipping, tax, total, status, payment, shipping_address)
  values ('X1', auth.uid(), 'a', 'a', '[]', 1, 0, 0, 0, 1, 'payment_received', '{"status":"approved"}', '{}');
  raise exception 'FAIL 1: attacker inserted an order';
exception when insufficient_privilege then raise notice 'PASS 1: order insert refused';
end $$;

-- 2. license application forged as approved -> coerced
insert into public.license_applications (id, user_id, status, application_status, payment_status, approved_at, reviewed_at, tracking_number)
values ('55555555-5555-4555-8555-555555555555', auth.uid(), 'approved', 'APPROVED', 'VERIFIED', now(), now(), 'TRK');
do $$ declare r record; begin
  select status, application_status, payment_status, approved_at, reviewed_at, tracking_number into r
  from public.license_applications where id = '55555555-5555-4555-8555-555555555555';
  if r.status <> 'pending' or r.application_status <> 'DRAFT' or r.payment_status <> 'UNPAID'
     or r.approved_at is not null or r.reviewed_at is not null or r.tracking_number <> '' then
    raise exception 'FAIL 2: %', r;
  end if;
  raise notice 'PASS 2: forged license application coerced to pending/DRAFT/UNPAID';
end $$;

-- 2b. normal submission keeps its allowed values
insert into public.license_applications (user_id, status, application_status, payment_status)
values (auth.uid(), 'pending', 'SUBMITTED', 'UNDER_VERIFICATION') returning 'PASS 2b: normal submission' as r, application_status, payment_status;

-- 2c. license application for another user refused
do $$ begin
  insert into public.license_applications (user_id) values ('22222222-2222-4222-8222-222222222222');
  raise exception 'FAIL 2c';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'PASS 2c: cannot create application for another user (%)', sqlerrm;
end $$;

-- 3. payment forged as VERIFIED -> coerced
insert into public.application_payments (application_id, payment_method, amount, verification_status, verified_at)
values ('55555555-5555-4555-8555-555555555555', 'gcash', 1, 'VERIFIED', now());
do $$ declare r record; begin
  select verification_status, verified_at into r from public.application_payments
  where application_id = '55555555-5555-4555-8555-555555555555';
  if r.verification_status <> 'UNDER_VERIFICATION' or r.verified_at is not null then raise exception 'FAIL 3: %', r; end if;
  raise notice 'PASS 3: forged payment coerced to UNDER_VERIFICATION';
end $$;

-- 4. guardian forged as approved for someone else's fighter -> pending, and cannot edit fighter
insert into public.fighter_guardians (fighter_id, guardian_user_id, status)
values ('33333333-3333-4333-8333-333333333333', auth.uid(), 'approved');
do $$ declare s text; n int; begin
  select status into s from public.fighter_guardians where guardian_user_id = auth.uid();
  if s <> 'pending' then raise exception 'FAIL 4a: guardian status %', s; end if;
  update public.fighters set user_id = auth.uid(), nickname = 'pwned' where id = '33333333-3333-4333-8333-333333333333';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL 4b: attacker updated victim fighter'; end if;
  raise notice 'PASS 4: forged guardian is pending and cannot edit the fighter';
end $$;

-- 5. forged approved claim -> pending
insert into public.fighter_claims (fighter_id, user_id, status) values ('44444444-4444-4444-8444-444444444444', auth.uid(), 'approved');
do $$ declare s text; begin
  select status into s from public.fighter_claims where user_id = auth.uid();
  if s <> 'pending' then raise exception 'FAIL 5: %', s; end if;
  raise notice 'PASS 5: forged fighter claim coerced to pending';
end $$;

-- 6. competition entry
insert into public.competition_entries (id, user_id, status) values ('66666666-6666-4666-8666-666666666666', auth.uid(), 'approved');
do $$ declare s text; begin
  select status into s from public.competition_entries where id = '66666666-6666-4666-8666-666666666666';
  if s <> 'submitted' then raise exception 'FAIL 6a: %', s; end if;
  begin
    update public.competition_entries set status = 'approved' where id = '66666666-6666-4666-8666-666666666666';
    raise exception 'FAIL 6b: self-approved entry';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  update public.competition_entries set status = 'withdrawn' where id = '66666666-6666-4666-8666-666666666666';
  raise notice 'PASS 6: entry coerced to submitted, cannot self-approve, can withdraw';
end $$;

-- 7. member document forged approved
insert into public.member_documents (user_id, document_type, title, status) values (auth.uid(), 'medical', 't', 'approved');
do $$ declare s text; begin
  select status into s from public.member_documents where user_id = auth.uid();
  if s <> 'pending' then raise exception 'FAIL 7: %', s; end if;
  raise notice 'PASS 7: member document coerced to pending';
end $$;

reset role;

select pg_temp.as_user('', '');
-- 8. claimed owner cannot change identity/ownership fields, but can edit details
update public.fighters set user_id = '11111111-1111-4111-8111-111111111111', claim_status = 'claimed'
where id = '44444444-4444-4444-8444-444444444444';
select pg_temp.as_user('11111111-1111-4111-8111-111111111111', 'authenticated');
set role authenticated;
update public.fighters set nickname = 'ok' where id = '44444444-4444-4444-8444-444444444444';
do $$ begin
  update public.fighters set slug = 'stolen-slug' where id = '44444444-4444-4444-8444-444444444444';
  raise exception 'FAIL 8';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'PASS 8: owner can edit nickname but not slug (%)', sqlerrm;
end $$;
reset role;

-- ===== Anonymous visitor =====
select pg_temp.as_user('', 'anon');
set role anon;
insert into public.consultation_bookings (user_id, service_slug, slot_start, slot_end, status, payment_status)
values ('22222222-2222-4222-8222-222222222222', 'x', now(), now(), 'confirmed', 'paid');
reset role;
do $$ declare r record; begin
  select user_id, status, payment_status into r from public.consultation_bookings;
  if r.user_id is not null or r.status <> 'pending' or r.payment_status <> 'unpaid' then raise exception 'FAIL 9: %', r; end if;
  raise notice 'PASS 9: anonymous booking cannot impersonate a user or mark itself paid';
end $$;

-- ===== Server (service role) is unaffected =====
select pg_temp.as_user('', 'service_role');
set role service_role;
insert into public.license_applications (id, user_id, status, application_status, payment_status)
values ('77777777-7777-4777-8777-777777777777', '22222222-2222-4222-8222-222222222222', 'approved', 'APPROVED', 'VERIFIED');
insert into public.orders (order_number, user_id, user_email, user_name, items, subtotal, discount, shipping, tax, total, status, payment, shipping_address)
values ('SRV1', '22222222-2222-4222-8222-222222222222', 'v', 'v', '[]', 1, 0, 0, 0, 1, 'pending', '{}', '{}');
update public.fighters set slug = 'admin-renamed' where id = '44444444-4444-4444-8444-444444444444';
reset role;
do $$ declare s text; begin
  select status into s from public.license_applications where id = '77777777-7777-4777-8777-777777777777';
  if s <> 'approved' then raise exception 'FAIL 10: %', s; end if;
  raise notice 'PASS 10: service role can still approve, create orders, and rename fighters';
end $$;
