-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Skill review of the Upgrade polish (#3068): the cross beside a feature the Free plan lacks was hidden from screen readers, so only sighted visitors learned it was not included. It now has the name Not included. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('UPGRADE_FEATURE_NOT_INCLUDED','ar','غير مشمول'),
('UPGRADE_FEATURE_NOT_INCLUDED','en','Not included'),
('UPGRADE_FEATURE_NOT_INCLUDED','ko','포함되지 않음'),
('UPGRADE_FEATURE_NOT_INCLUDED','ru','Не входит'),
('UPGRADE_FEATURE_NOT_INCLUDED','zh','不包含')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('UPGRADE_FEATURE_NOT_INCLUDED','ar','غير مشمول'),
('UPGRADE_FEATURE_NOT_INCLUDED','en','Not included'),
('UPGRADE_FEATURE_NOT_INCLUDED','ko','포함되지 않음'),
('UPGRADE_FEATURE_NOT_INCLUDED','ru','Не входит'),
('UPGRADE_FEATURE_NOT_INCLUDED','zh','不包含')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
