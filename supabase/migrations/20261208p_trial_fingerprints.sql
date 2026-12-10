-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx (uncomment it there).
-- Trial abuse control without a plain email: a one-way fingerprint (HMAC-SHA256 with a key made inside the database) of the normalised address replaces
-- lhq_trial_claims, whose rows hold the address itself. No foreign key to the account, so deleting an account never frees its address for a second trial.
-- first_user_id is kept (no key, nullable) only so the unconfirmed-account purge can release the claim of an account that never used its trial.
-- BEFORE APPLYING: compare the live lhq_grant_signup_trial() with 20260805e_disposable_email_blocklist.sql (normalised, comments stripped): this replaces it.
-- Needs the extensions schema (pgcrypto: hmac, gen_random_bytes), which Supabase has by default.
-- Later drop: lhq_trial_claims (empty after this).

-- ===================== PROD =====================
begin;

-- 1. The key. Made here, once, from the database's own random source; it is in no file and no setting. NEVER ROTATE IT: every fingerprint would change and every address could take a new trial.
create table if not exists lhq_trial_fingerprint_key (id int primary key check (id = 1), key bytea not null);
alter table lhq_trial_fingerprint_key enable row level security;
revoke all on lhq_trial_fingerprint_key from public, anon, authenticated;
insert into lhq_trial_fingerprint_key (id, key) values (1, extensions.gen_random_bytes(32)) on conflict (id) do nothing;

-- 2. The fingerprints. No plain address, and no foreign key, so deleting an account does not hand its address a new trial.
create table if not exists lhq_trial_fingerprints (
  fingerprint   text primary key,
  first_user_id uuid,
  claimed_at    timestamptz not null default now()
);
alter table lhq_trial_fingerprints enable row level security;
revoke all on lhq_trial_fingerprints from public, anon, authenticated;

-- 3. One-way fingerprint of the normalised address (+tag and Gmail dots already folded by lhq_normalize_trial_email).
create or replace function lhq_trial_fingerprint(p_email text)
returns text language sql stable security definer set search_path = public as $$
  select encode(extensions.hmac(convert_to(lhq_normalize_trial_email(p_email), 'utf8'), k.key, 'sha256'), 'hex')
  from lhq_trial_fingerprint_key k where k.id = 1
$$;
revoke execute on function lhq_trial_fingerprint(text) from public, anon, authenticated;

-- 4. Carry over every existing claim, then check before anything else changes.
insert into lhq_trial_fingerprints (fingerprint, first_user_id, claimed_at)
select lhq_trial_fingerprint(normalized_email), first_user_id, claimed_at from lhq_trial_claims
on conflict (fingerprint) do nothing;

do $$
declare old_n int; new_n int;
begin
  select count(*) into old_n from lhq_trial_claims;
  select count(*) into new_n from lhq_trial_fingerprints;
  if new_n < old_n then raise exception 'trial fingerprints: % carried of %', new_n, old_n; end if;
  if length(lhq_trial_fingerprint('A.b+c@Gmail.com')) <> 64 then raise exception 'trial fingerprints: not a sha256 hex'; end if;
  if lhq_trial_fingerprint('a.b+c@gmail.com') <> lhq_trial_fingerprint('ab@gmail.com') then raise exception 'trial fingerprints: aliases differ'; end if;
end $$;

-- 5. The sign-up trigger function, as before (disposable domains get none), but the claim is the fingerprint.
create or replace function lhq_grant_signup_trial()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  norm_email    text;
  domain_part   text;
  is_disposable boolean := false;
  grant_trial   boolean := false;
begin
  if new.email is not null then
    norm_email  := lhq_normalize_trial_email(new.email);
    domain_part := split_part(norm_email, '@', 2);
    select exists(select 1 from lhq_disposable_email_domains where domain = domain_part) into is_disposable;
    if not is_disposable then
      insert into lhq_trial_fingerprints (fingerprint, first_user_id)
        values (lhq_trial_fingerprint(new.email), new.id)
        on conflict (fingerprint) do nothing
        returning true into grant_trial;
      grant_trial := coalesce(grant_trial, false);
    end if;
  end if;
  insert into lhq_user_subscriptions (user_id, role, trial_ends_at, updated_at)
  values (new.id, 'free', case when grant_trial then now() + interval '14 days' else null end, now())
  on conflict (user_id) do nothing;
  return new;
end;
$$;
revoke execute on function lhq_grant_signup_trial() from public;

-- 6. No plain address is kept: the old claims are cleared (their fingerprints are carried above). The empty table stays until a later drop.
delete from lhq_trial_claims;

commit;

-- ===================== DEV =====================
-- begin;
--
-- -- 1. The key. Made here, once, from the database's own random source; it is in no file and no setting. NEVER ROTATE IT: every fingerprint would change and every address could take a new trial.
-- create table if not exists lhq_dev_trial_fingerprint_key (id int primary key check (id = 1), key bytea not null);
-- alter table lhq_dev_trial_fingerprint_key enable row level security;
-- revoke all on lhq_dev_trial_fingerprint_key from public, anon, authenticated;
-- insert into lhq_dev_trial_fingerprint_key (id, key) values (1, extensions.gen_random_bytes(32)) on conflict (id) do nothing;
--
-- -- 2. The fingerprints. No plain address, and no foreign key, so deleting an account does not hand its address a new trial.
-- create table if not exists lhq_dev_trial_fingerprints (
--   fingerprint   text primary key,
--   first_user_id uuid,
--   claimed_at    timestamptz not null default now()
-- );
-- alter table lhq_dev_trial_fingerprints enable row level security;
-- revoke all on lhq_dev_trial_fingerprints from public, anon, authenticated;
--
-- -- 3. One-way fingerprint of the normalised address (+tag and Gmail dots already folded by lhq_dev_normalize_trial_email).
-- create or replace function lhq_dev_trial_fingerprint(p_email text)
-- returns text language sql stable security definer set search_path = public as $$
--   select encode(extensions.hmac(convert_to(lhq_dev_normalize_trial_email(p_email), 'utf8'), k.key, 'sha256'), 'hex')
--   from lhq_dev_trial_fingerprint_key k where k.id = 1
-- $$;
-- revoke execute on function lhq_dev_trial_fingerprint(text) from public, anon, authenticated;
--
-- -- 4. Carry over every existing claim, then check before anything else changes.
-- insert into lhq_dev_trial_fingerprints (fingerprint, first_user_id, claimed_at)
-- select lhq_dev_trial_fingerprint(normalized_email), first_user_id, claimed_at from lhq_dev_trial_claims
-- on conflict (fingerprint) do nothing;
--
-- do $$
-- declare old_n int; new_n int;
-- begin
--   select count(*) into old_n from lhq_dev_trial_claims;
--   select count(*) into new_n from lhq_dev_trial_fingerprints;
--   if new_n < old_n then raise exception 'trial fingerprints: % carried of %', new_n, old_n; end if;
--   if length(lhq_dev_trial_fingerprint('A.b+c@Gmail.com')) <> 64 then raise exception 'trial fingerprints: not a sha256 hex'; end if;
--   if lhq_dev_trial_fingerprint('a.b+c@gmail.com') <> lhq_dev_trial_fingerprint('ab@gmail.com') then raise exception 'trial fingerprints: aliases differ'; end if;
-- end $$;
--
-- -- 5. The sign-up trigger function, as before (disposable domains get none), but the claim is the fingerprint.
-- create or replace function lhq_dev_grant_signup_trial()
-- returns trigger language plpgsql security definer set search_path = public as $$
-- declare
--   norm_email    text;
--   domain_part   text;
--   is_disposable boolean := false;
--   grant_trial   boolean := false;
-- begin
--   if new.email is not null then
--     norm_email  := lhq_dev_normalize_trial_email(new.email);
--     domain_part := split_part(norm_email, '@', 2);
--     select exists(select 1 from lhq_dev_disposable_email_domains where domain = domain_part) into is_disposable;
--     if not is_disposable then
--       insert into lhq_dev_trial_fingerprints (fingerprint, first_user_id)
--         values (lhq_dev_trial_fingerprint(new.email), new.id)
--         on conflict (fingerprint) do nothing
--         returning true into grant_trial;
--       grant_trial := coalesce(grant_trial, false);
--     end if;
--   end if;
--   insert into lhq_dev_user_subscriptions (user_id, role, trial_ends_at, updated_at)
--   values (new.id, 'free', case when grant_trial then now() + interval '14 days' else null end, now())
--   on conflict (user_id) do nothing;
--   return new;
-- end;
-- $$;
-- revoke execute on function lhq_dev_grant_signup_trial() from public;
--
-- -- 6. No plain address is kept: the old claims are cleared (their fingerprints are carried above). The empty table stays until a later drop.
-- delete from lhq_dev_trial_claims;
--
-- commit;
--
