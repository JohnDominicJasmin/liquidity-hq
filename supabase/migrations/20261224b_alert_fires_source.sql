-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The venue whose candles a strategy fire was judged on (PM 2026-12-24, step 1 of the candle-source plan, #1651): `binance-futures`, `bybit` or `okx`. Additive and nullable; nothing reads it yet. Rows before this column were all judged on Binance futures candles and stay null. The code that writes it retries without it if the column is missing, so a deploy before this migration does not stop the fire log.

-- ===================== PROD =====================
alter table lhq_alert_fires add column if not exists source text;
comment on column lhq_alert_fires.source is 'Venue of the candles a strategy fire was judged on (binance-futures, bybit, okx). Null before 2026-12-24: Binance futures.';

-- ===================== DEV =====================
alter table lhq_dev_alert_fires add column if not exists source text;
comment on column lhq_dev_alert_fires.source is 'Venue of the candles a strategy fire was judged on (binance-futures, bybit, okx). Null before 2026-12-24: Binance futures.';
