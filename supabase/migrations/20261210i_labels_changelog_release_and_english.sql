-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The changelog tells same-day releases apart and says its entries are English (142ec, 142ed).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('CHANGELOG_RELEASE_OF_DAY','ar','الإصدار {n}'),
('CHANGELOG_RELEASE_OF_DAY','en','Release {n}'),
('CHANGELOG_RELEASE_OF_DAY','ko','릴리스 {n}'),
('CHANGELOG_RELEASE_OF_DAY','ru','Релиз {n}'),
('CHANGELOG_RELEASE_OF_DAY','zh','第 {n} 次发布'),
('CHANGELOG_ENGLISH_NOTE','ar','ملاحظات الإصدار مكتوبة بالإنجليزية.'),
('CHANGELOG_ENGLISH_NOTE','en','The release notes are written in English.'),
('CHANGELOG_ENGLISH_NOTE','ko','릴리스 노트는 영어로 작성됩니다.'),
('CHANGELOG_ENGLISH_NOTE','ru','Описания релизов написаны на английском.'),
('CHANGELOG_ENGLISH_NOTE','zh','更新说明仅提供英文。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('CHANGELOG_RELEASE_OF_DAY','ar','الإصدار {n}'),
('CHANGELOG_RELEASE_OF_DAY','en','Release {n}'),
('CHANGELOG_RELEASE_OF_DAY','ko','릴리스 {n}'),
('CHANGELOG_RELEASE_OF_DAY','ru','Релиз {n}'),
('CHANGELOG_RELEASE_OF_DAY','zh','第 {n} 次发布'),
('CHANGELOG_ENGLISH_NOTE','ar','ملاحظات الإصدار مكتوبة بالإنجليزية.'),
('CHANGELOG_ENGLISH_NOTE','en','The release notes are written in English.'),
('CHANGELOG_ENGLISH_NOTE','ko','릴리스 노트는 영어로 작성됩니다.'),
('CHANGELOG_ENGLISH_NOTE','ru','Описания релизов написаны на английском.'),
('CHANGELOG_ENGLISH_NOTE','zh','更新说明仅提供英文。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
