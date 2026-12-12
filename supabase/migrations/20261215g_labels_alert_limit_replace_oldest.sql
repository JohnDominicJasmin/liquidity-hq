-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Alerts at the price alert limit: the line names both ways out (delete one, or replace the oldest) to match the button beside it (#2875, PM page 2 re-shoot). New key; ALERTS_ERR_LIMIT stays for the other callers. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ALERTS_ERR_LIMIT2','ar','يمكنك الاحتفاظ بما يصل إلى {max} تنبيه سعر نشط. احذف واحدًا أو استبدل الأقدم.'),
('ALERTS_ERR_LIMIT2','en','You can have up to {max} active price alerts. Delete one or replace the oldest.'),
('ALERTS_ERR_LIMIT2','ko','활성 가격 알림은 최대 {max}개입니다. 하나를 삭제하거나 가장 오래된 것을 바꾸세요.'),
('ALERTS_ERR_LIMIT2','ru','Можно иметь до {max} активных оповещений о цене. Удалите одно или замените самое старое.'),
('ALERTS_ERR_LIMIT2','zh','最多可有 {max} 个有效价格提醒。请删除一个，或替换最旧的一个。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ALERTS_ERR_LIMIT2','ar','يمكنك الاحتفاظ بما يصل إلى {max} تنبيه سعر نشط. احذف واحدًا أو استبدل الأقدم.'),
('ALERTS_ERR_LIMIT2','en','You can have up to {max} active price alerts. Delete one or replace the oldest.'),
('ALERTS_ERR_LIMIT2','ko','활성 가격 알림은 최대 {max}개입니다. 하나를 삭제하거나 가장 오래된 것을 바꾸세요.'),
('ALERTS_ERR_LIMIT2','ru','Можно иметь до {max} активных оповещений о цене. Удалите одно или замените самое старое.'),
('ALERTS_ERR_LIMIT2','zh','最多可有 {max} 个有效价格提醒。请删除一个，或替换最旧的一个。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
