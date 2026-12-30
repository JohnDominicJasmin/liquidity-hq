-- NOT YET APPLIED TO ANY DATABASE. PM applies it: DEV (wdtjhrilakoitfcezxpx) when the branch is ready, PROD (qdpwhnvmhqgzijuwopso) BEFORE the deploy of
-- the code that reads it. The code selects this column in every plan read, so a database without it fails those reads.
--
-- BB1: a cancelled plan ends at its paid end, a failed renewal keeps its 48 h (lib/paidPeriod.ts). The mark is written by the server only
-- (lib/whopGrant.ts syncCancelMark): true only when every membership link of the account is set to cancel at its period end; false with no link,
-- after a resume, and whenever a new period starts. Additive: one column, not null, default false (false = the 48 h stay).
-- 20261029a (which also added this column) was never applied; nothing else from it is taken.
--
-- Who can touch it: the table's own-row read policy ("sub_select_own") lets a signed-in user read it on their own row. Insert, update and delete
-- are revoked from anon and authenticated on the whole table (20260804h); revoked again below so a new column cannot reopen a write.

-- ===== PROD (lhq_) =====
alter table public.lhq_user_subscriptions add column if not exists cancel_at_period_end boolean not null default false;
revoke insert, update, delete, truncate on public.lhq_user_subscriptions from anon, authenticated;

-- ===== DEV (lhq_dev_) =====
alter table public.lhq_dev_user_subscriptions add column if not exists cancel_at_period_end boolean not null default false;
revoke insert, update, delete, truncate on public.lhq_dev_user_subscriptions from anon, authenticated;
