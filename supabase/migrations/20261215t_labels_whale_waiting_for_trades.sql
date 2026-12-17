-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Whale Trades card with no trades yet: one muted line instead of a tall empty area (owner, page 14). New key.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('WHALE_TRADES_FEED_WAITING_FOR_TRADES','ar','في انتظار صفقات فوق $50K'),
('WHALE_TRADES_FEED_WAITING_FOR_TRADES','en','Waiting for trades over $50K'),
('WHALE_TRADES_FEED_WAITING_FOR_TRADES','ko','$50K 이상 거래를 기다리는 중'),
('WHALE_TRADES_FEED_WAITING_FOR_TRADES','ru','Ожидание сделок свыше $50K'),
('WHALE_TRADES_FEED_WAITING_FOR_TRADES','zh','等待超过 $50K 的交易')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('WHALE_TRADES_FEED_WAITING_FOR_TRADES','ar','في انتظار صفقات فوق $50K'),
('WHALE_TRADES_FEED_WAITING_FOR_TRADES','en','Waiting for trades over $50K'),
('WHALE_TRADES_FEED_WAITING_FOR_TRADES','ko','$50K 이상 거래를 기다리는 중'),
('WHALE_TRADES_FEED_WAITING_FOR_TRADES','ru','Ожидание сделок свыше $50K'),
('WHALE_TRADES_FEED_WAITING_FOR_TRADES','zh','等待超过 $50K 的交易')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
