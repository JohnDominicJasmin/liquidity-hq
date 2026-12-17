-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Alerts: one step at the price alert limit (remove the oldest and add the new one).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ALERTS_REMOVE_OLDEST_AND_ADD','ar','إزالة أقدم تنبيه ({alert}) وإضافة هذا'),
('ALERTS_REMOVE_OLDEST_AND_ADD','en','Remove the oldest alert ({alert}) and add this one'),
('ALERTS_REMOVE_OLDEST_AND_ADD','ko','가장 오래된 알림({alert})을 지우고 이것을 추가'),
('ALERTS_REMOVE_OLDEST_AND_ADD','ru','Удалить самое старое оповещение ({alert}) и добавить это'),
('ALERTS_REMOVE_OLDEST_AND_ADD','zh','删除最旧的提醒（{alert}）并添加此提醒'),
('ALERTS_REPLACE_OLDEST_BUTTON','ar','استبدال أقدم تنبيه'),
('ALERTS_REPLACE_OLDEST_BUTTON','en','Replace oldest alert'),
('ALERTS_REPLACE_OLDEST_BUTTON','ko','가장 오래된 알림 교체'),
('ALERTS_REPLACE_OLDEST_BUTTON','ru','Заменить самое старое оповещение'),
('ALERTS_REPLACE_OLDEST_BUTTON','zh','替换最早的提醒'),
('ALERTS_REPLACE_OLDEST_NOTE','ar','سيحذف {alert} ثم يضيف هذا التنبيه.'),
('ALERTS_REPLACE_OLDEST_NOTE','en','Removes {alert}, then adds this one.'),
('ALERTS_REPLACE_OLDEST_NOTE','ko','{alert}을(를) 삭제하고 이 알림을 추가합니다.'),
('ALERTS_REPLACE_OLDEST_NOTE','ru','Удалит {alert} и добавит это оповещение.'),
('ALERTS_REPLACE_OLDEST_NOTE','zh','将删除 {alert}，然后添加此提醒。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ALERTS_REMOVE_OLDEST_AND_ADD','ar','إزالة أقدم تنبيه ({alert}) وإضافة هذا'),
('ALERTS_REMOVE_OLDEST_AND_ADD','en','Remove the oldest alert ({alert}) and add this one'),
('ALERTS_REMOVE_OLDEST_AND_ADD','ko','가장 오래된 알림({alert})을 지우고 이것을 추가'),
('ALERTS_REMOVE_OLDEST_AND_ADD','ru','Удалить самое старое оповещение ({alert}) и добавить это'),
('ALERTS_REMOVE_OLDEST_AND_ADD','zh','删除最旧的提醒（{alert}）并添加此提醒'),
('ALERTS_REPLACE_OLDEST_BUTTON','ar','استبدال أقدم تنبيه'),
('ALERTS_REPLACE_OLDEST_BUTTON','en','Replace oldest alert'),
('ALERTS_REPLACE_OLDEST_BUTTON','ko','가장 오래된 알림 교체'),
('ALERTS_REPLACE_OLDEST_BUTTON','ru','Заменить самое старое оповещение'),
('ALERTS_REPLACE_OLDEST_BUTTON','zh','替换最早的提醒'),
('ALERTS_REPLACE_OLDEST_NOTE','ar','سيحذف {alert} ثم يضيف هذا التنبيه.'),
('ALERTS_REPLACE_OLDEST_NOTE','en','Removes {alert}, then adds this one.'),
('ALERTS_REPLACE_OLDEST_NOTE','ko','{alert}을(를) 삭제하고 이 알림을 추가합니다.'),
('ALERTS_REPLACE_OLDEST_NOTE','ru','Удалит {alert} и добавит это оповещение.'),
('ALERTS_REPLACE_OLDEST_NOTE','zh','将删除 {alert}，然后添加此提醒。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
