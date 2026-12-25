-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Four nullable columns on the fire log for strategy fires (PM 2026-12-24, #1651), additive, nothing reads them yet: `source` = the venue whose candles the fire was judged on (`binance-futures`, `bybit` or `okx`; rows before it were judged on Binance futures and stay null); `entry`, `stop`, `target` = the call as the Arena showed it (a rule that shows no entry or no target stores null, never a made-up one; `price_at_fire` stays what the 24 h / 48 h outcome is measured from). The code that writes it retries without it if the column is missing, so a deploy before this migration does not stop the fire log.

-- ===================== PROD =====================
alter table lhq_alert_fires add column if not exists source text, add column if not exists entry numeric, add column if not exists stop numeric, add column if not exists target numeric;
comment on column lhq_alert_fires.source is 'Venue of the candles a strategy fire was judged on (binance-futures, bybit, okx). Null before 2026-12-24: Binance futures.';

-- ===================== DEV =====================
alter table lhq_dev_alert_fires add column if not exists source text, add column if not exists entry numeric, add column if not exists stop numeric, add column if not exists target numeric;
comment on column lhq_dev_alert_fires.source is 'Venue of the candles a strategy fire was judged on (binance-futures, bybit, okx). Null before 2026-12-24: Binance futures.';
