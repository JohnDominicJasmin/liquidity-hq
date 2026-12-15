-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Realized liquidation clusters header on phones: a one-word live marker, one muted line saying what the table covers, a plain Volume column head (owner, page 14). New keys.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LIQ_CLUSTERS_WINDOW_LABEL3','ar','آخر 24 ساعة، Binance وBybit، صفقات من $10K'),
('LIQ_CLUSTERS_WINDOW_LABEL3','en','Last 24 h, Binance and Bybit, trades from $10K'),
('LIQ_CLUSTERS_WINDOW_LABEL3','ko','최근 24시간, Binance와 Bybit, $10K 이상 거래'),
('LIQ_CLUSTERS_WINDOW_LABEL3','ru','За 24 ч, Binance и Bybit, сделки от $10K'),
('LIQ_CLUSTERS_WINDOW_LABEL3','zh','最近 24 小时，Binance 和 Bybit，$10K 起的交易'),
('LIQ_CLUSTERS_COL_VOLUME3','ar','الحجم'),
('LIQ_CLUSTERS_COL_VOLUME3','en','Volume'),
('LIQ_CLUSTERS_COL_VOLUME3','ko','거래량'),
('LIQ_CLUSTERS_COL_VOLUME3','ru','Объём'),
('LIQ_CLUSTERS_COL_VOLUME3','zh','规模'),
('LIQ_CLUSTERS_LIVE_BADGE2','ar','مباشر'),
('LIQ_CLUSTERS_LIVE_BADGE2','en','Live'),
('LIQ_CLUSTERS_LIVE_BADGE2','ko','실시간'),
('LIQ_CLUSTERS_LIVE_BADGE2','ru','Онлайн'),
('LIQ_CLUSTERS_LIVE_BADGE2','zh','实时')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LIQ_CLUSTERS_WINDOW_LABEL3','ar','آخر 24 ساعة، Binance وBybit، صفقات من $10K'),
('LIQ_CLUSTERS_WINDOW_LABEL3','en','Last 24 h, Binance and Bybit, trades from $10K'),
('LIQ_CLUSTERS_WINDOW_LABEL3','ko','최근 24시간, Binance와 Bybit, $10K 이상 거래'),
('LIQ_CLUSTERS_WINDOW_LABEL3','ru','За 24 ч, Binance и Bybit, сделки от $10K'),
('LIQ_CLUSTERS_WINDOW_LABEL3','zh','最近 24 小时，Binance 和 Bybit，$10K 起的交易'),
('LIQ_CLUSTERS_COL_VOLUME3','ar','الحجم'),
('LIQ_CLUSTERS_COL_VOLUME3','en','Volume'),
('LIQ_CLUSTERS_COL_VOLUME3','ko','거래량'),
('LIQ_CLUSTERS_COL_VOLUME3','ru','Объём'),
('LIQ_CLUSTERS_COL_VOLUME3','zh','规模'),
('LIQ_CLUSTERS_LIVE_BADGE2','ar','مباشر'),
('LIQ_CLUSTERS_LIVE_BADGE2','en','Live'),
('LIQ_CLUSTERS_LIVE_BADGE2','ko','실시간'),
('LIQ_CLUSTERS_LIVE_BADGE2','ru','Онлайн'),
('LIQ_CLUSTERS_LIVE_BADGE2','zh','实时')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
