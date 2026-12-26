-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The call box and the Draw structure menu say why a strategy call has no trade box (row 219): its stop is too close to the price to cover trading costs. ar, en, ko, ru, zh; upserts only.
-- en, ko, zh, ru, ar; upserts only. md5 of each value:
--   STRAT_NO_BOX_STOP_TOO_CLOSE en 12da33b44f2e7e4f7a7c4f5d5e15fc0d
--   STRAT_NO_BOX_STOP_TOO_CLOSE ko 9c56bb740523372048892fda39e465ab
--   STRAT_NO_BOX_STOP_TOO_CLOSE zh e2e6ef2e31b3ca24687c318a3a5669b6
--   STRAT_NO_BOX_STOP_TOO_CLOSE ru 7892d386021080e12635e74562e207e6
--   STRAT_NO_BOX_STOP_TOO_CLOSE ar b2f2a90e0a4581e66e2b4acaff4517e7

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','en','No trade box: the stop is too close to the price to cover trading costs.'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','ko','거래 박스 없음: 손절가가 가격에 너무 가까워 거래 비용을 감당할 수 없습니다.'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','zh','无交易框：止损离价格太近，无法覆盖交易成本。'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','ru','Без торгового блока: стоп слишком близко к цене, чтобы покрыть торговые издержки.'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','ar','لا يوجد مربع صفقة: وقف الخسارة قريب جدًا من السعر فلا يغطي تكاليف التداول.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','en','No trade box: the stop is too close to the price to cover trading costs.'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','ko','거래 박스 없음: 손절가가 가격에 너무 가까워 거래 비용을 감당할 수 없습니다.'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','zh','无交易框：止损离价格太近，无法覆盖交易成本。'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','ru','Без торгового блока: стоп слишком близко к цене, чтобы покрыть торговые издержки.'),
  ('STRAT_NO_BOX_STOP_TOO_CLOSE','ar','لا يوجد مربع صفقة: وقف الخسارة قريب جدًا من السعر فلا يغطي تكاليف التداول.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
