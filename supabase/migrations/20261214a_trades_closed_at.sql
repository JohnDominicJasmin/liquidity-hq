-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx. The DEV block is commented out so the file is never run whole against the wrong project. NEXT BATCH, not in the 2026-12 release (PM 2026-12-10, #1651 journal hunt). Structural and ADDITIVE: apply to the project's table before the deploy that carries this code.
--
-- When a trade was closed, set by the Journal when a trade is closed (and when an open trade is edited to a closed result) from now on. Null on every older trade: their close time is not known, and the Bias report and the
-- streaks say so and fall back to the order the trades were opened. No backfill, no default, no new policy (the existing per-owner row policy covers the column). The app tolerates a database without it: the close is written
-- again without the column when the database answers with a missing-column error (lib/journalStats.ts isMissingColumnError), so a deploy before this migration loses only the close time.
-- ===================== PROD =====================
alter table lhq_trades add column if not exists closed_at timestamptz;

-- ===================== DEV (wdtjhrilakoitfcezxpx) =====================
-- alter table lhq_dev_trades add column if not exists closed_at timestamptz;
