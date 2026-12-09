-- Stop browsers (anon / authenticated, non-admin) from writing review, approval
-- or payment state directly through the public Supabase API.
--
-- Before this migration a signed-in user could, using only the public anon key:
--   * insert a license application already marked approved / paid (and so be
--     listed publicly as a licensed fighter),
--   * insert an application payment already marked VERIFIED,
--   * insert a fighter_guardians row already marked approved for ANY fighter,
--     which then allowed editing that fighter's row (including user_id), and
--   * insert approved fighter claims, member documents, competition entries
--     and confirmed / paid consultation bookings.
--
-- Server code that uses the service role is unaffected (auth.role() is
-- 'service_role'). Admins are unaffected. Untrusted inserts are coerced to the
-- safe initial state rather than rejected, so legitimate submissions keep working.

create or replace function public.is_untrusted_client_write()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(auth.role(), '') in ('anon', 'authenticated') and not public.is_admin();
$$;

-- ---------------------------------------------------------------------------
-- license_applications
-- ---------------------------------------------------------------------------
create or replace function public.guard_license_application_client_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_untrusted_client_write() then
    if new.user_id is distinct from auth.uid() then
      raise exception 'You can only create your own license applications.';
    end if;
    new.status := 'pending';
    if new.application_status is null
       or new.application_status not in ('DRAFT', 'SUBMITTED', 'PAYMENT_PENDING', 'PAYMENT_VERIFICATION') then
      new.application_status := 'DRAFT';
    end if;
    if new.payment_status is null
       or new.payment_status not in ('UNPAID', 'PAYMENT_SUBMITTED', 'UNDER_VERIFICATION') then
      new.payment_status := 'UNPAID';
    end if;
    new.reviewed_at := null;
    new.approved_at := null;
    new.rejected_at := null;
    new.completed_at := null;
    new.shipping_date := null;
    new.delivery_date := null;
    new.courier := '';
    new.tracking_number := '';
  end if;
  return new;
end;
$$;

drop trigger if exists license_applications_guard_client_insert on public.license_applications;
create trigger license_applications_guard_client_insert
before insert on public.license_applications
for each row execute function public.guard_license_application_client_insert();

-- ---------------------------------------------------------------------------
-- application_payments / application_documents
-- ---------------------------------------------------------------------------
create or replace function public.guard_application_payment_client_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_untrusted_client_write() then
    if new.verification_status is null
       or new.verification_status not in ('UNPAID', 'PAYMENT_SUBMITTED', 'UNDER_VERIFICATION') then
      new.verification_status := 'UNDER_VERIFICATION';
    end if;
    new.verified_by := null;
    new.verified_at := null;
    new.rejection_reason := '';
  end if;
  return new;
end;
$$;

drop trigger if exists application_payments_guard_client_insert on public.application_payments;
create trigger application_payments_guard_client_insert
before insert on public.application_payments
for each row execute function public.guard_application_payment_client_insert();

create or replace function public.guard_application_document_client_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_untrusted_client_write() then
    new.verification_status := 'PENDING';
    new.rejection_reason := '';
  end if;
  return new;
end;
$$;

drop trigger if exists application_documents_guard_client_insert on public.application_documents;
create trigger application_documents_guard_client_insert
before insert on public.application_documents
for each row execute function public.guard_application_document_client_insert();

-- ---------------------------------------------------------------------------
-- fighter_claims / fighter_guardians
-- ---------------------------------------------------------------------------
create or replace function public.guard_fighter_claim_client_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_untrusted_client_write() then
    new.status := 'pending';
    new.reviewed_by := null;
    new.reviewed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists fighter_claims_guard_client_insert on public.fighter_claims;
create trigger fighter_claims_guard_client_insert
before insert on public.fighter_claims
for each row execute function public.guard_fighter_claim_client_insert();

create or replace function public.guard_fighter_guardian_client_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_untrusted_client_write() then
    new.status := 'pending';
    new.reviewed_by := null;
  end if;
  return new;
end;
$$;

drop trigger if exists fighter_guardians_guard_client_insert on public.fighter_guardians;
create trigger fighter_guardians_guard_client_insert
before insert on public.fighter_guardians
for each row execute function public.guard_fighter_guardian_client_insert();

-- Owners and guardians may edit profile details, but never identity / ownership.
create or replace function public.guard_fighter_client_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_untrusted_client_write() then
    if new.id is distinct from old.id
       or new.slug is distinct from old.slug
       or new.user_id is distinct from old.user_id
       or new.claim_status is distinct from old.claim_status
       or new.date_of_birth is distinct from old.date_of_birth then
      raise exception 'Only administrators can change fighter identity or ownership fields.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists fighters_guard_client_update on public.fighters;
create trigger fighters_guard_client_update
before update on public.fighters
for each row execute function public.guard_fighter_client_update();

-- ---------------------------------------------------------------------------
-- member_documents / competition_entries / consultation_bookings
-- ---------------------------------------------------------------------------
create or replace function public.guard_member_document_client_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_untrusted_client_write() then
    new.status := 'pending';
    new.reviewed_by := null;
  end if;
  return new;
end;
$$;

drop trigger if exists member_documents_guard_client_insert on public.member_documents;
create trigger member_documents_guard_client_insert
before insert on public.member_documents
for each row execute function public.guard_member_document_client_insert();

create or replace function public.guard_competition_entry_client_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_untrusted_client_write() then
    if tg_op = 'INSERT' then
      new.status := 'submitted';
      new.reviewed_by := null;
    else
      if new.user_id is distinct from old.user_id then
        raise exception 'You cannot move a competition entry to another user.';
      end if;
      if new.reviewed_by is distinct from old.reviewed_by then
        raise exception 'Only administrators can review competition entries.';
      end if;
      if new.status is distinct from old.status and new.status <> 'withdrawn' then
        raise exception 'You can only withdraw your competition entry.';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists competition_entries_guard_client_write on public.competition_entries;
create trigger competition_entries_guard_client_write
before insert or update on public.competition_entries
for each row execute function public.guard_competition_entry_client_write();

create or replace function public.guard_consultation_booking_client_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_untrusted_client_write() then
    new.user_id := auth.uid();
    new.status := 'pending';
    new.payment_status := 'unpaid';
  end if;
  return new;
end;
$$;

drop trigger if exists consultation_bookings_guard_client_insert on public.consultation_bookings;
create trigger consultation_bookings_guard_client_insert
before insert on public.consultation_bookings
for each row execute function public.guard_consultation_booking_client_insert();
