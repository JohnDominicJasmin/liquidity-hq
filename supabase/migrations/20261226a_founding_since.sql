-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- New prices (#1630, owner decision 2026-12-25): the first 50 people who EVER paid a founding plan hold the 50 founding places. A place never opens
-- again, so the count must outlive the subscription: founding_since is set once, by the payment webhook, when a founding plan payment is applied,
-- and is never cleared. ADDITIVE: one nullable column; no row is changed. Apply before the deploy that reads it.
-- The count the site reads (test and owner accounts are left out by the code, from the environment):
--   select count(*) from lhq_user_subscriptions where founding_since is not null;

-- ===================== PROD =====================
alter table public.lhq_user_subscriptions add column if not exists founding_since timestamptz;

-- ===================== DEV =====================
alter table public.lhq_dev_user_subscriptions add column if not exists founding_since timestamptz;
