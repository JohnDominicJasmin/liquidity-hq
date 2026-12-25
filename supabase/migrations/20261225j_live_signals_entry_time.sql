-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- M5 (PM's review, 2026-12-25): the EMA signal tracker judges a signal only after its ENTRY (the confirmation close, later than the cross). The entry time gets
-- its own column. ADDITIVE: a nullable column; rows logged before it keep signal_time, and no old row is recalculated. The new build writes the column and,
-- while it is missing, writes the row without it (app/api/signals/track/route.ts), so either order of deploy and migration is safe.
-- Rows it concerns (open signals that will keep the old rule), to read after applying:
--   select count(*) from lhq_live_signals where outcome = 'open' and entry_time is null;

-- ===================== PROD =====================
alter table public.lhq_live_signals add column if not exists entry_time timestamptz;

-- ===================== DEV =====================
alter table public.lhq_dev_live_signals add column if not exists entry_time timestamptz;
