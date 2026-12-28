-- Row 243: the chips the picked Arena strategy switched on, and on a Free account the chip it replaced (lib/strategyChips.ts), saved with arena_strategy so a
-- reload keeps them. Nullable jsonb, { "added": [...], "replaced": [...] }; null = none. ADDITIVE; nothing is written by applying it.
-- ORDER: APPLY BEFORE the deploy that sends strategy_chips to the settings route (until then the route's update of this column errors).
-- Run ONE block per project: PROD on qdpwhnvmhqgzijuwopso, the commented DEV block on wdtjhrilakoitfcezxpx (names differ, so it must not run on prod).
-- Roll back: remove the column strategy_chips (its check goes with it).

-- ── prod: qdpwhnvmhqgzijuwopso ──
alter table lhq_user_settings add column if not exists strategy_chips jsonb;
-- Own-row limit (as 20261021e for the other settings columns): the column is writable by the account itself, so it is capped in the database too, not only by the route.
alter table lhq_user_settings add constraint lhq_user_settings_strategy_chips_len check (strategy_chips is null or (jsonb_typeof(strategy_chips) = 'object' and length(strategy_chips::text) <= 2000)) not valid;
grant insert (strategy_chips), update (strategy_chips) on public.lhq_user_settings to authenticated;

-- ── dev: wdtjhrilakoitfcezxpx ──
-- alter table lhq_dev_user_settings add column if not exists strategy_chips jsonb;
-- alter table lhq_dev_user_settings add constraint lhq_dev_user_settings_strategy_chips_len check (strategy_chips is null or (jsonb_typeof(strategy_chips) = 'object' and length(strategy_chips::text) <= 2000)) not valid;
-- grant insert (strategy_chips), update (strategy_chips) on public.lhq_dev_user_settings to authenticated;
