-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- QA new-user recording, 2026-12-09: the side menu had a group called Research whose first item is also Research, and an item called 'FR History' (jargon). The group is now 'Reference' and the item 'Funding history'. New keys (suffix 2); the old ones stay defined and unused. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('NAV_FR_HISTORY2','ar','سجل التمويل'),
('NAV_FR_HISTORY2','en','Funding history'),
('NAV_FR_HISTORY2','ko','펀딩 내역'),
('NAV_FR_HISTORY2','ru','История фандинга'),
('NAV_FR_HISTORY2','zh','资金费率历史'),
('NAV_SECTION_RESEARCH2','ar','مراجع'),
('NAV_SECTION_RESEARCH2','en','Reference'),
('NAV_SECTION_RESEARCH2','ko','참고 자료'),
('NAV_SECTION_RESEARCH2','ru','Справочник'),
('NAV_SECTION_RESEARCH2','zh','参考资料')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('NAV_FR_HISTORY2','ar','سجل التمويل'),
('NAV_FR_HISTORY2','en','Funding history'),
('NAV_FR_HISTORY2','ko','펀딩 내역'),
('NAV_FR_HISTORY2','ru','История фандинга'),
('NAV_FR_HISTORY2','zh','资金费率历史'),
('NAV_SECTION_RESEARCH2','ar','مراجع'),
('NAV_SECTION_RESEARCH2','en','Reference'),
('NAV_SECTION_RESEARCH2','ko','참고 자료'),
('NAV_SECTION_RESEARCH2','ru','Справочник'),
('NAV_SECTION_RESEARCH2','zh','参考资料')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
