-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Release review group I (PM, 25 Dec): I1 whale totals name their minutes until a full hour; I2 the whale alert text names the thresholds the route uses.
-- en, ko, zh, ru, ar; upserts only. md5 of each value:
--   WHALE_TRADES_FEED_STAT_BUYS_MIN en ba30d53c408508420867e90367457605
--   WHALE_TRADES_FEED_STAT_BUYS_MIN ko 097abed5f724e63f35a4e3567b278d2b
--   WHALE_TRADES_FEED_STAT_BUYS_MIN zh f28b86078d5048322edace91d64436af
--   WHALE_TRADES_FEED_STAT_BUYS_MIN ru 1f0f7e940a24bcc98afe960b6a1e594e
--   WHALE_TRADES_FEED_STAT_BUYS_MIN ar a49bb9f186bc9e29f37d7bfec5bd4fe1
--   WHALE_TRADES_FEED_STAT_SELLS_MIN en 6e40fe38f522048dfdc3afc205cbcb80
--   WHALE_TRADES_FEED_STAT_SELLS_MIN ko 11b6433cbf6f6f86eb79bba3bbdd6312
--   WHALE_TRADES_FEED_STAT_SELLS_MIN zh 22a3cb183f2e638808b6ff1dfd190357
--   WHALE_TRADES_FEED_STAT_SELLS_MIN ru ffc7c8f2a4bbd3e59a8b37e78b34f459
--   WHALE_TRADES_FEED_STAT_SELLS_MIN ar 84519ac9828881e38b9f9ef30660728a
--   ALERTS_WHALES_DESC2 en 94d370b70c228cfe7152fd458f4640a7
--   ALERTS_WHALES_DESC2 ko b8b0d483a530ac7b95d2cb001960aaf5
--   ALERTS_WHALES_DESC2 zh 20c47632e6c333eb79fcc11d0a24c1bf
--   ALERTS_WHALES_DESC2 ru 7c23d06702a2fb7481f5c944ede467e4
--   ALERTS_WHALES_DESC2 ar d531ff22eaf018f22658df08553775df

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('WHALE_TRADES_FEED_STAT_BUYS_MIN','en','Whale buys (last {n} min)'),
  ('WHALE_TRADES_FEED_STAT_BUYS_MIN','ko','고래 매수 (최근 {n}분)'),
  ('WHALE_TRADES_FEED_STAT_BUYS_MIN','zh','巨鲸买入（近{n}分钟）'),
  ('WHALE_TRADES_FEED_STAT_BUYS_MIN','ru','Покупки китов (за последние {n} мин)'),
  ('WHALE_TRADES_FEED_STAT_BUYS_MIN','ar','مشتريات الحيتان (آخر {n} دقيقة)'),
  ('WHALE_TRADES_FEED_STAT_SELLS_MIN','en','Whale sells (last {n} min)'),
  ('WHALE_TRADES_FEED_STAT_SELLS_MIN','ko','고래 매도 (최근 {n}분)'),
  ('WHALE_TRADES_FEED_STAT_SELLS_MIN','zh','巨鲸卖出（近{n}分钟）'),
  ('WHALE_TRADES_FEED_STAT_SELLS_MIN','ru','Продажи китов (за последние {n} мин)'),
  ('WHALE_TRADES_FEED_STAT_SELLS_MIN','ar','مبيعات الحيتان (آخر {n} دقيقة)'),
  ('ALERTS_WHALES_DESC2','en','Trades above $5M for BTC, $2M for ETH, $1M for SOL, $750K for XRP, BNB, LTC and BCH, and $250K to $500K for other coins, by size.'),
  ('ALERTS_WHALES_DESC2','ko','BTC 500만 달러, ETH 200만 달러, SOL 100만 달러, XRP·BNB·LTC·BCH 75만 달러, 기타 코인은 규모에 따라 25만~50만 달러 초과 거래.'),
  ('ALERTS_WHALES_DESC2','zh','BTC 超过 500 万美元，ETH 200 万，SOL 100 万，XRP、BNB、LTC 和 BCH 75 万，其他币种按规模 25 万至 50 万美元的成交。'),
  ('ALERTS_WHALES_DESC2','ru','Сделки выше $5 млн по BTC, $2 млн по ETH, $1 млн по SOL, $750 тыс. по XRP, BNB, LTC и BCH и от $250 тыс. до $500 тыс. по остальным, в зависимости от размера.'),
  ('ALERTS_WHALES_DESC2','ar','صفقات فوق 5 ملايين دولار لـ BTC و2 مليون لـ ETH و1 مليون لـ SOL و750 ألفًا لـ XRP وBNB وLTC وBCH، ومن 250 ألفًا إلى 500 ألف لغيرها حسب الحجم.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('WHALE_TRADES_FEED_STAT_BUYS_MIN','en','Whale buys (last {n} min)'),
  ('WHALE_TRADES_FEED_STAT_BUYS_MIN','ko','고래 매수 (최근 {n}분)'),
  ('WHALE_TRADES_FEED_STAT_BUYS_MIN','zh','巨鲸买入（近{n}分钟）'),
  ('WHALE_TRADES_FEED_STAT_BUYS_MIN','ru','Покупки китов (за последние {n} мин)'),
  ('WHALE_TRADES_FEED_STAT_BUYS_MIN','ar','مشتريات الحيتان (آخر {n} دقيقة)'),
  ('WHALE_TRADES_FEED_STAT_SELLS_MIN','en','Whale sells (last {n} min)'),
  ('WHALE_TRADES_FEED_STAT_SELLS_MIN','ko','고래 매도 (최근 {n}분)'),
  ('WHALE_TRADES_FEED_STAT_SELLS_MIN','zh','巨鲸卖出（近{n}分钟）'),
  ('WHALE_TRADES_FEED_STAT_SELLS_MIN','ru','Продажи китов (за последние {n} мин)'),
  ('WHALE_TRADES_FEED_STAT_SELLS_MIN','ar','مبيعات الحيتان (آخر {n} دقيقة)'),
  ('ALERTS_WHALES_DESC2','en','Trades above $5M for BTC, $2M for ETH, $1M for SOL, $750K for XRP, BNB, LTC and BCH, and $250K to $500K for other coins, by size.'),
  ('ALERTS_WHALES_DESC2','ko','BTC 500만 달러, ETH 200만 달러, SOL 100만 달러, XRP·BNB·LTC·BCH 75만 달러, 기타 코인은 규모에 따라 25만~50만 달러 초과 거래.'),
  ('ALERTS_WHALES_DESC2','zh','BTC 超过 500 万美元，ETH 200 万，SOL 100 万，XRP、BNB、LTC 和 BCH 75 万，其他币种按规模 25 万至 50 万美元的成交。'),
  ('ALERTS_WHALES_DESC2','ru','Сделки выше $5 млн по BTC, $2 млн по ETH, $1 млн по SOL, $750 тыс. по XRP, BNB, LTC и BCH и от $250 тыс. до $500 тыс. по остальным, в зависимости от размера.'),
  ('ALERTS_WHALES_DESC2','ar','صفقات فوق 5 ملايين دولار لـ BTC و2 مليون لـ ETH و1 مليون لـ SOL و750 ألفًا لـ XRP وBNB وLTC وBCH، ومن 250 ألفًا إلى 500 ألف لغيرها حسب الحجم.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
