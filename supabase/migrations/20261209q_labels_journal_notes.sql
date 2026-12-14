-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Journal: the line shown when theses or rules could not be saved to the account (142ao).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('TRADE_JOURNAL_NOTES_NOT_SAVED','en','Couldn''t save to your account. Your changes are kept on this device.'),
('TRADE_JOURNAL_NOTES_NOT_SAVED','ar','تعذّر الحفظ في حسابك. تغييراتك محفوظة على هذا الجهاز.'),
('TRADE_JOURNAL_NOTES_NOT_SAVED','ko','계정에 저장하지 못했습니다. 변경 내용은 이 기기에 보관됩니다.'),
('TRADE_JOURNAL_NOTES_NOT_SAVED','ru','Не удалось сохранить в аккаунт. Изменения остаются на этом устройстве.'),
('TRADE_JOURNAL_NOTES_NOT_SAVED','zh','无法保存到您的账户。更改已保留在此设备上。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('TRADE_JOURNAL_NOTES_NOT_SAVED','en','Couldn''t save to your account. Your changes are kept on this device.'),
('TRADE_JOURNAL_NOTES_NOT_SAVED','ar','تعذّر الحفظ في حسابك. تغييراتك محفوظة على هذا الجهاز.'),
('TRADE_JOURNAL_NOTES_NOT_SAVED','ko','계정에 저장하지 못했습니다. 변경 내용은 이 기기에 보관됩니다.'),
('TRADE_JOURNAL_NOTES_NOT_SAVED','ru','Не удалось сохранить в аккаунт. Изменения остаются на этом устройстве.'),
('TRADE_JOURNAL_NOTES_NOT_SAVED','zh','无法保存到您的账户。更改已保留在此设备上。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
