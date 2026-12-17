-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Path (PM 2026-12-12): the changelog's newest release is written in five languages, so the note under the title says so, new key, en ko zh ru ar, held.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('CHANGELOG_ENGLISH_NOTE2','ar','ملاحظات الإصدار الأحدث بلغتك. الملاحظات الأقدم بالإنجليزية.'),
('CHANGELOG_ENGLISH_NOTE2','en','The newest release notes are in your language. Older notes are in English.'),
('CHANGELOG_ENGLISH_NOTE2','ko','최신 릴리스 노트는 내 언어로 제공됩니다. 이전 노트는 영어입니다.'),
('CHANGELOG_ENGLISH_NOTE2','ru','Заметки о последнем выпуске — на вашем языке. Более старые заметки — на английском.'),
('CHANGELOG_ENGLISH_NOTE2','zh','最新的发布说明提供您的语言版本，较早的说明为英文。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('CHANGELOG_ENGLISH_NOTE2','ar','ملاحظات الإصدار الأحدث بلغتك. الملاحظات الأقدم بالإنجليزية.'),
('CHANGELOG_ENGLISH_NOTE2','en','The newest release notes are in your language. Older notes are in English.'),
('CHANGELOG_ENGLISH_NOTE2','ko','최신 릴리스 노트는 내 언어로 제공됩니다. 이전 노트는 영어입니다.'),
('CHANGELOG_ENGLISH_NOTE2','ru','Заметки о последнем выпуске — на вашем языке. Более старые заметки — на английском.'),
('CHANGELOG_ENGLISH_NOTE2','zh','最新的发布说明提供您的语言版本，较早的说明为英文。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
