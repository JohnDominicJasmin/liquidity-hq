-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- DRAFT for picture page 8 (S1, path 11 hunt): a field nobody set shows empty with an example, and the alert thresholds say that an empty field uses the standard value. 2 keys x 5 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('SETTINGS_EXAMPLE','ar','مثال: {value}'),
('SETTINGS_EXAMPLE','en','e.g. {value}'),
('SETTINGS_EXAMPLE','ko','예: {value}'),
('SETTINGS_EXAMPLE','ru','например, {value}'),
('SETTINGS_EXAMPLE','zh','例如 {value}'),
('SETTINGS_THRESHOLDS_DEFAULT_NOTE','ar','الحقل الذي يُترك فارغًا يستخدم القيمة القياسية المعروضة فيه كمثال.'),
('SETTINGS_THRESHOLDS_DEFAULT_NOTE','en','A field left empty uses the standard value shown in it as an example.'),
('SETTINGS_THRESHOLDS_DEFAULT_NOTE','ko','비워 둔 항목은 예시로 표시된 기본값을 사용합니다.'),
('SETTINGS_THRESHOLDS_DEFAULT_NOTE','ru','Пустое поле использует стандартное значение, показанное в нём как пример.'),
('SETTINGS_THRESHOLDS_DEFAULT_NOTE','zh','留空的项目使用其中作为示例显示的标准值。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('SETTINGS_EXAMPLE','ar','مثال: {value}'),
('SETTINGS_EXAMPLE','en','e.g. {value}'),
('SETTINGS_EXAMPLE','ko','예: {value}'),
('SETTINGS_EXAMPLE','ru','например, {value}'),
('SETTINGS_EXAMPLE','zh','例如 {value}'),
('SETTINGS_THRESHOLDS_DEFAULT_NOTE','ar','الحقل الذي يُترك فارغًا يستخدم القيمة القياسية المعروضة فيه كمثال.'),
('SETTINGS_THRESHOLDS_DEFAULT_NOTE','en','A field left empty uses the standard value shown in it as an example.'),
('SETTINGS_THRESHOLDS_DEFAULT_NOTE','ko','비워 둔 항목은 예시로 표시된 기본값을 사용합니다.'),
('SETTINGS_THRESHOLDS_DEFAULT_NOTE','ru','Пустое поле использует стандартное значение, показанное в нём как пример.'),
('SETTINGS_THRESHOLDS_DEFAULT_NOTE','zh','留空的项目使用其中作为示例显示的标准值。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
