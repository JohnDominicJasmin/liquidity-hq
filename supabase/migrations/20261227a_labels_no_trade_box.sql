-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The call box and the Draw structure menu say why a strategy call has no trade box (row 219): its stop is too close to the price to cover trading costs. ar, en, ko, ru, zh; upserts only.
-- en, ko, zh, ru, ar; upserts only. md5 of each value:
--   STRAT_NO_BOX_STOP_TOO_CLOSE en d3dfda5219578b88b3111f814579e541
--   STRAT_NO_BOX_STOP_TOO_CLOSE ko 5057e5fb0be3b2bad0c782e260230e9a
--   STRAT_NO_BOX_STOP_TOO_CLOSE zh 0c8e36d6c9475469d03c35a52c433c0c
--   STRAT_NO_BOX_STOP_TOO_CLOSE ru 3224f03f8c10ff55cd237d5dd1c1efc7
--   STRAT_NO_BOX_STOP_TOO_CLOSE ar cf4e6bf90bf6e69184bc6ed3246baede

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','en','No trade box: stop too close to cover costs.'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','ko','거래 박스 없음: 손절이 너무 가까워 비용을 못 덮음.'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','zh','无交易框：止损太近，不足以覆盖成本。'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','ru','Без блока сделки: стоп близко, издержки велики.'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','ar','لا مربع صفقة: الوقف قريب جدًا لتغطية التكاليف.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','en','No trade box: stop too close to cover costs.'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','ko','거래 박스 없음: 손절이 너무 가까워 비용을 못 덮음.'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','zh','无交易框：止损太近，不足以覆盖成本。'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','ru','Без блока сделки: стоп близко, издержки велики.'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','ar','لا مربع صفقة: الوقف قريب جدًا لتغطية التكاليف.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
