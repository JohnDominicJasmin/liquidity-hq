-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Path 140 (PM 2026-12-12): one Privacy sentence, problem reports are kept up to 90 days, new key, en ko zh ru ar, held.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('PRIVACY_PROBLEM_REPORTS_RETENTION','ar','تُحفظ تقارير المشكلات التي ترسلها إلينا لمدة تصل إلى 90 يومًا، ثم تُحذف.'),
('PRIVACY_PROBLEM_REPORTS_RETENTION','en','Problem reports you send us are kept for up to 90 days, then deleted.'),
('PRIVACY_PROBLEM_REPORTS_RETENTION','ko','보내 주신 문제 신고는 최대 90일간 보관한 뒤 삭제됩니다.'),
('PRIVACY_PROBLEM_REPORTS_RETENTION','ru','Отчёты о проблемах, которые вы нам отправляете, хранятся до 90 дней, затем удаляются.'),
('PRIVACY_PROBLEM_REPORTS_RETENTION','zh','您发送给我们的问题报告最多保留 90 天，之后将被删除。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('PRIVACY_PROBLEM_REPORTS_RETENTION','ar','تُحفظ تقارير المشكلات التي ترسلها إلينا لمدة تصل إلى 90 يومًا، ثم تُحذف.'),
('PRIVACY_PROBLEM_REPORTS_RETENTION','en','Problem reports you send us are kept for up to 90 days, then deleted.'),
('PRIVACY_PROBLEM_REPORTS_RETENTION','ko','보내 주신 문제 신고는 최대 90일간 보관한 뒤 삭제됩니다.'),
('PRIVACY_PROBLEM_REPORTS_RETENTION','ru','Отчёты о проблемах, которые вы нам отправляете, хранятся до 90 дней, затем удаляются.'),
('PRIVACY_PROBLEM_REPORTS_RETENTION','zh','您发送给我们的问题报告最多保留 90 天，之后将被删除。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
