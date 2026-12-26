-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Row 116: the Alerts page says when the Undo of a Telegram disconnect could not put the link back.
-- en, ko, zh, ru, ar; upserts only. md5 of each value:
--   ALERTS_UNDO_DISCONNECT_FAILED en 7c00fd27d7908a445552eb5dc9083dfe
--   ALERTS_UNDO_DISCONNECT_FAILED ko fcca88acf288d64232cb1f5328f4398c
--   ALERTS_UNDO_DISCONNECT_FAILED zh 8faad8cb081f02769eb4aae590848dc3
--   ALERTS_UNDO_DISCONNECT_FAILED ru fde73142950c6e2a0aa0a2782c1c636b
--   ALERTS_UNDO_DISCONNECT_FAILED ar 1f7e1c393465453c85f4976f6a1fae19

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('ALERTS_UNDO_DISCONNECT_FAILED','en','Could not undo. Telegram stays disconnected, and you can connect it again below.'),
  ('ALERTS_UNDO_DISCONNECT_FAILED','ko','실행 취소에 실패했습니다. 텔레그램 연결은 해제된 상태이며, 아래에서 다시 연결할 수 있습니다.'),
  ('ALERTS_UNDO_DISCONNECT_FAILED','zh','无法撤销。Telegram 仍处于断开状态，你可以在下方重新连接。'),
  ('ALERTS_UNDO_DISCONNECT_FAILED','ru','Не удалось отменить. Telegram остаётся отключён, подключить его снова можно ниже.'),
  ('ALERTS_UNDO_DISCONNECT_FAILED','ar','تعذّر التراجع. يبقى Telegram غير متصل، ويمكنك ربطه من جديد أدناه.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('ALERTS_UNDO_DISCONNECT_FAILED','en','Could not undo. Telegram stays disconnected, and you can connect it again below.'),
  ('ALERTS_UNDO_DISCONNECT_FAILED','ko','실행 취소에 실패했습니다. 텔레그램 연결은 해제된 상태이며, 아래에서 다시 연결할 수 있습니다.'),
  ('ALERTS_UNDO_DISCONNECT_FAILED','zh','无法撤销。Telegram 仍处于断开状态，你可以在下方重新连接。'),
  ('ALERTS_UNDO_DISCONNECT_FAILED','ru','Не удалось отменить. Telegram остаётся отключён, подключить его снова можно ниже.'),
  ('ALERTS_UNDO_DISCONNECT_FAILED','ar','تعذّر التراجع. يبقى Telegram غير متصل، ويمكنك ربطه من جديد أدناه.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
