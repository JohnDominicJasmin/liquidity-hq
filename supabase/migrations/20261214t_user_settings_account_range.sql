-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx. The DEV block is commented out so the file is never run whole against the wrong project. STRUCTURAL: additive.
--
-- The account size RANGE picked in the setup (first-hour bug hunt #3, PM 2026-12-11), kept as the range and not as a dollar figure made up from it. Null for everyone who has not picked one.
-- No backfill, no default; the existing per-owner policy on the settings table covers the column. The settings API tolerates a database without it: a write that names account_range and is refused
-- for the missing column is written again without it, so a deploy before this migration loses only the range.

-- ===================== PROD =====================
alter table lhq_user_settings add column if not exists account_range text;
alter table lhq_user_settings drop constraint if exists lhq_user_settings_account_range_check;
alter table lhq_user_settings add constraint lhq_user_settings_account_range_check check (account_range is null or account_range in ('1k5k', '5k25k', '25k100k', '100kplus'));

-- ===================== DEV (wdtjhrilakoitfcezxpx) =====================
-- alter table lhq_dev_user_settings add column if not exists account_range text;
-- alter table lhq_dev_user_settings drop constraint if exists lhq_dev_user_settings_account_range_check;
-- alter table lhq_dev_user_settings add constraint lhq_dev_user_settings_account_range_check check (account_range is null or account_range in ('1k5k', '5k25k', '25k100k', '100kplus'));
