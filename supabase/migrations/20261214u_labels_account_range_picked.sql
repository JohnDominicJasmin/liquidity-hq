-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Settings names the account size range picked at setup, in place of a dollar figure made up from it (first-hour bug hunt #3, PM 2026-12-11). 1 key x 5 languages; {range} is the setup's own range label. The column it reads is 20261214t.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('SETTINGS_ACCOUNT_RANGE_PICKED','ar','اخترت {range} عند الإعداد.'),
('SETTINGS_ACCOUNT_RANGE_PICKED','en','You picked {range} at setup.'),
('SETTINGS_ACCOUNT_RANGE_PICKED','ko','설정할 때 {range}을(를) 선택했습니다.'),
('SETTINGS_ACCOUNT_RANGE_PICKED','ru','При настройке вы выбрали {range}.'),
('SETTINGS_ACCOUNT_RANGE_PICKED','zh','您在设置时选择了 {range}。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('SETTINGS_ACCOUNT_RANGE_PICKED','ar','اخترت {range} عند الإعداد.'),
('SETTINGS_ACCOUNT_RANGE_PICKED','en','You picked {range} at setup.'),
('SETTINGS_ACCOUNT_RANGE_PICKED','ko','설정할 때 {range}을(를) 선택했습니다.'),
('SETTINGS_ACCOUNT_RANGE_PICKED','ru','При настройке вы выбрали {range}.'),
('SETTINGS_ACCOUNT_RANGE_PICKED','zh','您在设置时选择了 {range}。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
