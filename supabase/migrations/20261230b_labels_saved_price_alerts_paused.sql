-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Alerts page tells an account without Pro that its saved price alerts are paused and start again with Pro (PM 2026-12-29, next batch B).
-- New keys only, so there are no old values to keep. Upserts only. 8 rows.
-- md5 of each value:
--   ALERTS_PRICE_SAVED_PAUSED en 2ea192830e2270bc882d3527aaf68b8f
--   ALERTS_PRICE_SAVED_PAUSED ko 6baf52ffd2960b518dbfed8fab8d79c2
--   ALERTS_PRICE_SAVED_PAUSED zh f3f8d8f38eef3f465ddda34ed87009d1
--   ALERTS_PRICE_SAVED_PAUSED ru 87241fa610cb7ff7b759cdfba1e8e0bb
--   ALERTS_PRICE_SAVED_PAUSED_ONE en b32b370f3110c95ade1d53f137df48d2
--   ALERTS_PRICE_SAVED_PAUSED_ONE ko e877b6fef22dde86218b009350fb94e7
--   ALERTS_PRICE_SAVED_PAUSED_ONE zh b55b3bc8e16e7da7d4e73b72ff579d5c
--   ALERTS_PRICE_SAVED_PAUSED_ONE ru 3e9d1f54d301449e3cc1429eebea02a1

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('ALERTS_PRICE_SAVED_PAUSED','en','Your {n} saved price alerts are paused. They start again with Pro.'),
  ('ALERTS_PRICE_SAVED_PAUSED','ko','저장된 가격 알림 {n}개가 일시 중지되었습니다. Pro에서 다시 작동합니다.'),
  ('ALERTS_PRICE_SAVED_PAUSED','zh','您保存的 {n} 个价格提醒已暂停。开通 Pro 后会重新生效。'),
  ('ALERTS_PRICE_SAVED_PAUSED','ru','Сохранённые ценовые оповещения ({n}) приостановлены. С Pro они снова заработают.'),
  ('ALERTS_PRICE_SAVED_PAUSED_ONE','en','Your saved price alert is paused. It starts again with Pro.'),
  ('ALERTS_PRICE_SAVED_PAUSED_ONE','ko','저장된 가격 알림이 일시 중지되었습니다. Pro에서 다시 작동합니다.'),
  ('ALERTS_PRICE_SAVED_PAUSED_ONE','zh','您保存的价格提醒已暂停。开通 Pro 后会重新生效。'),
  ('ALERTS_PRICE_SAVED_PAUSED_ONE','ru','Сохранённое ценовое оповещение приостановлено. С Pro оно снова заработает.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('ALERTS_PRICE_SAVED_PAUSED','en','Your {n} saved price alerts are paused. They start again with Pro.'),
  ('ALERTS_PRICE_SAVED_PAUSED','ko','저장된 가격 알림 {n}개가 일시 중지되었습니다. Pro에서 다시 작동합니다.'),
  ('ALERTS_PRICE_SAVED_PAUSED','zh','您保存的 {n} 个价格提醒已暂停。开通 Pro 后会重新生效。'),
  ('ALERTS_PRICE_SAVED_PAUSED','ru','Сохранённые ценовые оповещения ({n}) приостановлены. С Pro они снова заработают.'),
  ('ALERTS_PRICE_SAVED_PAUSED_ONE','en','Your saved price alert is paused. It starts again with Pro.'),
  ('ALERTS_PRICE_SAVED_PAUSED_ONE','ko','저장된 가격 알림이 일시 중지되었습니다. Pro에서 다시 작동합니다.'),
  ('ALERTS_PRICE_SAVED_PAUSED_ONE','zh','您保存的价格提醒已暂停。开通 Pro 后会重新生效。'),
  ('ALERTS_PRICE_SAVED_PAUSED_ONE','ru','Сохранённое ценовое оповещение приостановлено. С Pro оно снова заработает.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
