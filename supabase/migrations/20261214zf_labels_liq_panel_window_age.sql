-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- DRAFT: the Liquidation page's realized-clusters panel says its window and its floor and when the stored history was read (liquidation hunt, PM 2026-12-11). 2 keys x 5 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LIQ_CLUSTERS_WINDOW_LABEL2','ar','آخر 24 ساعة · من 10 آلاف دولار · Binance + Bybit'),
('LIQ_CLUSTERS_WINDOW_LABEL2','en','Last 24h · from $10K · Binance + Bybit'),
('LIQ_CLUSTERS_WINDOW_LABEL2','ko','최근 24시간 · $10K 이상 · Binance + Bybit'),
('LIQ_CLUSTERS_WINDOW_LABEL2','ru','Последние 24 ч · от $10K · Binance + Bybit'),
('LIQ_CLUSTERS_WINDOW_LABEL2','zh','最近 24 小时 · $10K 起 · Binance + Bybit'),
('LIQ_CLUSTERS_READ_AT','ar','قُرئ السجل المخزن في {time}'),
('LIQ_CLUSTERS_READ_AT','en','stored history read at {time}'),
('LIQ_CLUSTERS_READ_AT','ko','저장된 기록 조회 시각 {time}'),
('LIQ_CLUSTERS_READ_AT','ru','сохранённая история прочитана в {time}'),
('LIQ_CLUSTERS_READ_AT','zh','存储历史读取于 {time}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LIQ_CLUSTERS_WINDOW_LABEL2','ar','آخر 24 ساعة · من 10 آلاف دولار · Binance + Bybit'),
('LIQ_CLUSTERS_WINDOW_LABEL2','en','Last 24h · from $10K · Binance + Bybit'),
('LIQ_CLUSTERS_WINDOW_LABEL2','ko','최근 24시간 · $10K 이상 · Binance + Bybit'),
('LIQ_CLUSTERS_WINDOW_LABEL2','ru','Последние 24 ч · от $10K · Binance + Bybit'),
('LIQ_CLUSTERS_WINDOW_LABEL2','zh','最近 24 小时 · $10K 起 · Binance + Bybit'),
('LIQ_CLUSTERS_READ_AT','ar','قُرئ السجل المخزن في {time}'),
('LIQ_CLUSTERS_READ_AT','en','stored history read at {time}'),
('LIQ_CLUSTERS_READ_AT','ko','저장된 기록 조회 시각 {time}'),
('LIQ_CLUSTERS_READ_AT','ru','сохранённая история прочитана в {time}'),
('LIQ_CLUSTERS_READ_AT','zh','存储历史读取于 {time}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
