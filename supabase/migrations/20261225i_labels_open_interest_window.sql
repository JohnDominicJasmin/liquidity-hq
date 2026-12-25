-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- X1 (owner, 2026-12-25): the Arena's Open Interest says the window it follows ('Open Interest (4h)'), in en, ko, zh, ru, ar. Additive: three new keys, upserts.
-- Non-English rows AI-drafted. md5(value) per row, for the check after applying:
--   COIN_MARKET_SNAPSHOT_OI_LABEL_TF     en 8e7767d34d33014261c2556fc13fe5a8
--   COIN_MARKET_SNAPSHOT_OI_LABEL_TF     ko 03c732afa6dbec891c6cfcdee8443031
--   COIN_MARKET_SNAPSHOT_OI_LABEL_TF     zh 4ef087aa400092fd691d79df55993b99
--   COIN_MARKET_SNAPSHOT_OI_LABEL_TF     ru 812373a776983d9a0326fd39eea572c9
--   COIN_MARKET_SNAPSHOT_OI_LABEL_TF     ar 4665306f2fe5b44b7baadf7468b5cb58
--   COIN_MARKET_SNAPSHOT_OI_TOOLTIP_TF   en 9653021d9aa1c5c2eb21ec7200cec75e
--   COIN_MARKET_SNAPSHOT_OI_TOOLTIP_TF   ko 4fcff9673b0ba0c5552b4f61df4b7f56
--   COIN_MARKET_SNAPSHOT_OI_TOOLTIP_TF   zh 6c704fdbf6876977134a917eeba10dcf
--   COIN_MARKET_SNAPSHOT_OI_TOOLTIP_TF   ru f413ed0f4f22b961c34dababd8b3529e
--   COIN_MARKET_SNAPSHOT_OI_TOOLTIP_TF   ar 80b9a52fb26b2c212ea18a6f0d2d33c4
--   ARENA_PHONE_OI_TF                    en 50ff3fde408cbbfb28979ef5bd04dfa4
--   ARENA_PHONE_OI_TF                    ko 50ff3fde408cbbfb28979ef5bd04dfa4
--   ARENA_PHONE_OI_TF                    zh ef47312fe117cb6d8e0d0de51017cc3f
--   ARENA_PHONE_OI_TF                    ru 50ff3fde408cbbfb28979ef5bd04dfa4
--   ARENA_PHONE_OI_TF                    ar 50ff3fde408cbbfb28979ef5bd04dfa4

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('COIN_MARKET_SNAPSHOT_OI_LABEL_TF','en','Open Interest ({tf})'),
  ('COIN_MARKET_SNAPSHOT_OI_LABEL_TF','ko','미결제약정 ({tf})'),
  ('COIN_MARKET_SNAPSHOT_OI_LABEL_TF','zh','持仓量（{tf}）'),
  ('COIN_MARKET_SNAPSHOT_OI_LABEL_TF','ru','Открытый интерес ({tf})'),
  ('COIN_MARKET_SNAPSHOT_OI_LABEL_TF','ar','الفائدة المفتوحة ({tf})'),
  ('COIN_MARKET_SNAPSHOT_OI_TOOLTIP_TF','en','Total live futures contracts, with the change over the last {tf}. Rising OI with rising price means new longs; falling OI means positions closing.'),
  ('COIN_MARKET_SNAPSHOT_OI_TOOLTIP_TF','ko','현재 열린 선물 계약의 총량과 최근 {tf} 동안의 변화입니다. 가격과 함께 미결제약정이 늘면 새 롱이 들어온 것이고, 줄면 포지션이 정리되는 것입니다.'),
  ('COIN_MARKET_SNAPSHOT_OI_TOOLTIP_TF','zh','当前未平仓期货合约总量，以及最近 {tf} 的变化。持仓量与价格同时上升表示新多单入场；持仓量下降表示仓位在平仓。'),
  ('COIN_MARKET_SNAPSHOT_OI_TOOLTIP_TF','ru','Все открытые фьючерсные контракты и их изменение за последние {tf}. Рост OI вместе с ценой — новые лонги; падение OI — закрытие позиций.'),
  ('COIN_MARKET_SNAPSHOT_OI_TOOLTIP_TF','ar','إجمالي عقود العقود الآجلة المفتوحة، مع التغير خلال آخر {tf}. ارتفاع الفائدة المفتوحة مع ارتفاع السعر يعني مراكز شراء جديدة؛ انخفاضها يعني إغلاق مراكز.'),
  ('ARENA_PHONE_OI_TF','en','OI ({tf})'),
  ('ARENA_PHONE_OI_TF','ko','OI ({tf})'),
  ('ARENA_PHONE_OI_TF','zh','OI（{tf}）'),
  ('ARENA_PHONE_OI_TF','ru','OI ({tf})'),
  ('ARENA_PHONE_OI_TF','ar','OI ({tf})')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('COIN_MARKET_SNAPSHOT_OI_LABEL_TF','en','Open Interest ({tf})'),
  ('COIN_MARKET_SNAPSHOT_OI_LABEL_TF','ko','미결제약정 ({tf})'),
  ('COIN_MARKET_SNAPSHOT_OI_LABEL_TF','zh','持仓量（{tf}）'),
  ('COIN_MARKET_SNAPSHOT_OI_LABEL_TF','ru','Открытый интерес ({tf})'),
  ('COIN_MARKET_SNAPSHOT_OI_LABEL_TF','ar','الفائدة المفتوحة ({tf})'),
  ('COIN_MARKET_SNAPSHOT_OI_TOOLTIP_TF','en','Total live futures contracts, with the change over the last {tf}. Rising OI with rising price means new longs; falling OI means positions closing.'),
  ('COIN_MARKET_SNAPSHOT_OI_TOOLTIP_TF','ko','현재 열린 선물 계약의 총량과 최근 {tf} 동안의 변화입니다. 가격과 함께 미결제약정이 늘면 새 롱이 들어온 것이고, 줄면 포지션이 정리되는 것입니다.'),
  ('COIN_MARKET_SNAPSHOT_OI_TOOLTIP_TF','zh','当前未平仓期货合约总量，以及最近 {tf} 的变化。持仓量与价格同时上升表示新多单入场；持仓量下降表示仓位在平仓。'),
  ('COIN_MARKET_SNAPSHOT_OI_TOOLTIP_TF','ru','Все открытые фьючерсные контракты и их изменение за последние {tf}. Рост OI вместе с ценой — новые лонги; падение OI — закрытие позиций.'),
  ('COIN_MARKET_SNAPSHOT_OI_TOOLTIP_TF','ar','إجمالي عقود العقود الآجلة المفتوحة، مع التغير خلال آخر {tf}. ارتفاع الفائدة المفتوحة مع ارتفاع السعر يعني مراكز شراء جديدة؛ انخفاضها يعني إغلاق مراكز.'),
  ('ARENA_PHONE_OI_TF','en','OI ({tf})'),
  ('ARENA_PHONE_OI_TF','ko','OI ({tf})'),
  ('ARENA_PHONE_OI_TF','zh','OI（{tf}）'),
  ('ARENA_PHONE_OI_TF','ru','OI ({tf})'),
  ('ARENA_PHONE_OI_TF','ar','OI ({tf})')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
