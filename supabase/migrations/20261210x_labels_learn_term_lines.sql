-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The two short lines on a glossary term page (/learn/<term>): where the term is seen in the app, and related terms. New keys only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LEARN_TERM_WHERE','ar','أين تراه:'),
('LEARN_TERM_WHERE','en','Where you see it:'),
('LEARN_TERM_WHERE','ko','표시되는 곳:'),
('LEARN_TERM_WHERE','ru','Где это видно:'),
('LEARN_TERM_WHERE','zh','可在这里看到:'),
('LEARN_TERM_RELATED','ar','مصطلحات ذات صلة:'),
('LEARN_TERM_RELATED','en','Related:'),
('LEARN_TERM_RELATED','ko','관련 용어:'),
('LEARN_TERM_RELATED','ru','Связанные термины:'),
('LEARN_TERM_RELATED','zh','相关术语:')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LEARN_TERM_WHERE','ar','أين تراه:'),
('LEARN_TERM_WHERE','en','Where you see it:'),
('LEARN_TERM_WHERE','ko','표시되는 곳:'),
('LEARN_TERM_WHERE','ru','Где это видно:'),
('LEARN_TERM_WHERE','zh','可在这里看到:'),
('LEARN_TERM_RELATED','ar','مصطلحات ذات صلة:'),
('LEARN_TERM_RELATED','en','Related:'),
('LEARN_TERM_RELATED','ko','관련 용어:'),
('LEARN_TERM_RELATED','ru','Связанные термины:'),
('LEARN_TERM_RELATED','zh','相关术语:')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
