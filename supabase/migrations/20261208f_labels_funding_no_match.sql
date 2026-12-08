-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Funding search says when no coin matches (#2875, QA audit 116). Apply only after merge.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('FUNDING_NO_MATCH','ar','لا توجد عملة مطابقة لـ "{search}"'),
('FUNDING_NO_MATCH','en','No coin matches "{search}"'),
('FUNDING_NO_MATCH','ko','"{search}"와 일치하는 코인이 없습니다'),
('FUNDING_NO_MATCH','ru','Монеты по запросу "{search}" не найдены'),
('FUNDING_NO_MATCH','zh','未找到与“{search}”匹配的币种')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('FUNDING_NO_MATCH','ar','لا توجد عملة مطابقة لـ "{search}"'),
('FUNDING_NO_MATCH','en','No coin matches "{search}"'),
('FUNDING_NO_MATCH','ko','"{search}"와 일치하는 코인이 없습니다'),
('FUNDING_NO_MATCH','ru','Монеты по запросу "{search}" не найдены'),
('FUNDING_NO_MATCH','zh','未找到与“{search}”匹配的币种')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
