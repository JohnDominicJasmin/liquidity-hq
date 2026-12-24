-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The two sentences a VWAP reclaim wait shows after its call ended (the owner's picture, PM 2026-12-24): "Buy ended: price closed back below VWAP." / "Sell ended: price closed back above VWAP." Two new keys, five languages, additive: neither key exists in any database today.
-- Shown while the strategy waits, from the candle that ended the call until the next call or the end of the UTC day; not shown when no call was active before. ko, zh, ru and ar are AI-drafted; the wording follows each language's existing VWAP lines and verdict words.
-- md5(value) per row, for the check after applying:
--   STRAT_VWAP_ENDED_BUY   en 45fc7d07e466d2dd63e611eaaab22571
--   STRAT_VWAP_ENDED_BUY   ko b0d0ffbb0a1108d72aebe25186e44e4f
--   STRAT_VWAP_ENDED_BUY   zh 118b9416f59a1e9302cebd21d5d66eac
--   STRAT_VWAP_ENDED_BUY   ru 88a00f672e82f23ff54762975cf29a3c
--   STRAT_VWAP_ENDED_BUY   ar d6227e251d427939fd8c5e4719346186
--   STRAT_VWAP_ENDED_SELL  en 7807a73d640f75a9afedaa6436e06edd
--   STRAT_VWAP_ENDED_SELL  ko b26bf9e32064ba843bc9d2ff0e89d6c7
--   STRAT_VWAP_ENDED_SELL  zh 0364e6ae0b04da3b465b1403b7e821ea
--   STRAT_VWAP_ENDED_SELL  ru aa592e9e26f652ba4e351cccc24c99de
--   STRAT_VWAP_ENDED_SELL  ar c46537d19efb700659f27ceb6abbd240

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('STRAT_VWAP_ENDED_BUY','en','Buy ended: price closed back below VWAP.'),
  ('STRAT_VWAP_ENDED_BUY','ko','매수 종료: 가격이 VWAP 아래로 복귀 마감.'),
  ('STRAT_VWAP_ENDED_BUY','zh','买入已结束：价格收盘回到 VWAP 之下。'),
  ('STRAT_VWAP_ENDED_BUY','ru','Покупка завершена: цена закрылась обратно ниже VWAP.'),
  ('STRAT_VWAP_ENDED_BUY','ar','انتهت إشارة الشراء: أُغلق السعر مجددًا تحت VWAP.'),
  ('STRAT_VWAP_ENDED_SELL','en','Sell ended: price closed back above VWAP.'),
  ('STRAT_VWAP_ENDED_SELL','ko','매도 종료: 가격이 VWAP 위로 복귀 마감.'),
  ('STRAT_VWAP_ENDED_SELL','zh','卖出已结束：价格收盘回到 VWAP 之上。'),
  ('STRAT_VWAP_ENDED_SELL','ru','Продажа завершена: цена закрылась обратно выше VWAP.'),
  ('STRAT_VWAP_ENDED_SELL','ar','انتهت إشارة البيع: أُغلق السعر مجددًا فوق VWAP.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('STRAT_VWAP_ENDED_BUY','en','Buy ended: price closed back below VWAP.'),
  ('STRAT_VWAP_ENDED_BUY','ko','매수 종료: 가격이 VWAP 아래로 복귀 마감.'),
  ('STRAT_VWAP_ENDED_BUY','zh','买入已结束：价格收盘回到 VWAP 之下。'),
  ('STRAT_VWAP_ENDED_BUY','ru','Покупка завершена: цена закрылась обратно ниже VWAP.'),
  ('STRAT_VWAP_ENDED_BUY','ar','انتهت إشارة الشراء: أُغلق السعر مجددًا تحت VWAP.'),
  ('STRAT_VWAP_ENDED_SELL','en','Sell ended: price closed back above VWAP.'),
  ('STRAT_VWAP_ENDED_SELL','ko','매도 종료: 가격이 VWAP 위로 복귀 마감.'),
  ('STRAT_VWAP_ENDED_SELL','zh','卖出已结束：价格收盘回到 VWAP 之上。'),
  ('STRAT_VWAP_ENDED_SELL','ru','Продажа завершена: цена закрылась обратно выше VWAP.'),
  ('STRAT_VWAP_ENDED_SELL','ar','انتهت إشارة البيع: أُغلق السعر مجددًا فوق VWAP.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
