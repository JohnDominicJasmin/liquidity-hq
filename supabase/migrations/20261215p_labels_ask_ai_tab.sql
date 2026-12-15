-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The short name of the Ask AI tab on phones (#3320). The full name stays the tab's accessible name. New key.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('TNAV_ASK_AI_TAB_LABEL','ar','اسأل'),
('TNAV_ASK_AI_TAB_LABEL','en','Ask AI'),
('TNAV_ASK_AI_TAB_LABEL','ko','AI 질문'),
('TNAV_ASK_AI_TAB_LABEL','ru','ИИ'),
('TNAV_ASK_AI_TAB_LABEL','zh','问AI')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('TNAV_ASK_AI_TAB_LABEL','ar','اسأل'),
('TNAV_ASK_AI_TAB_LABEL','en','Ask AI'),
('TNAV_ASK_AI_TAB_LABEL','ko','AI 질문'),
('TNAV_ASK_AI_TAB_LABEL','ru','ИИ'),
('TNAV_ASK_AI_TAB_LABEL','zh','问AI')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
