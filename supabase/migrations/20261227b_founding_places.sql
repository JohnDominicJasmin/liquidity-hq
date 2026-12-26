-- THE PRICE RELEASE (#1630), after the early release: run order 20261227b, c, d, e BEFORE the deploy, 20261227f AFTER it (see each file).
-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- New prices (#1630, owner decision 2026-12-25): the first 50 people who EVER paid a founding plan hold the 50 founding places, and a place never
-- opens again. The places are kept in their own APPEND-ONLY table with NO link to the account (no foreign key, no user id), so neither leaving
-- nor deleting the account can give a place back (security review of 2026-12-25). One row per PERSON, keyed by a one-way hash of the account id
-- (the row holds no account id), written by the payment grant when a founding payment is applied; a plan switch, a renewal or a repeated
-- delivery finds the same row and adds nothing.
-- `excluded` marks a test or owner account's place (PRICING_EXCLUDED_ACCOUNT_IDS at the time of writing); it is never counted.
-- RLS on with no policy, and every right taken from anon and authenticated: only the service role reads or writes it. Additive; apply before
-- the deploy that reads it.
-- The count the site reads:
--   select count(*) from lhq_founding_places where not excluded;

-- ===================== PROD =====================
create table if not exists public.lhq_founding_places (
  place_key  text primary key,
  taken_at   timestamptz not null default now(),
  excluded   boolean not null default false
);
alter table public.lhq_founding_places enable row level security;
revoke all on table public.lhq_founding_places from anon, authenticated;

-- ===================== DEV =====================
create table if not exists public.lhq_dev_founding_places (
  place_key  text primary key,
  taken_at   timestamptz not null default now(),
  excluded   boolean not null default false
);
alter table public.lhq_dev_founding_places enable row level security;
revoke all on table public.lhq_dev_founding_places from anon, authenticated;
