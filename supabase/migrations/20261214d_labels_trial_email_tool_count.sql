-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Payments group (PM ruling 2026-12-10, #1185 claims audit): the trial-ending email counts the AI tools from the limits table ({n}, 12 today) instead of saying 11, and it no longer lists Backtesting (owner chose B on B41: those tools moved to Research; the stats page stays hidden).
-- Later than 20261209l_labels_emails_in_language, which holds the older row. EMAIL_TRIAL_LOCK_BACKTEST is no longer used by the email. Idempotent upsert.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('EMAIL_TRIAL_LOCK_AI','ar','أدوات التحليل الـ {n} بالذكاء الاصطناعي'),
('EMAIL_TRIAL_LOCK_AI','en','The {n} AI analysis tools'),
('EMAIL_TRIAL_LOCK_AI','ko','AI 분석 도구 {n}개'),
('EMAIL_TRIAL_LOCK_AI','ru','{n} инструментов AI-анализа'),
('EMAIL_TRIAL_LOCK_AI','zh','{n} 个 AI 分析工具')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('EMAIL_TRIAL_LOCK_AI','ar','أدوات التحليل الـ {n} بالذكاء الاصطناعي'),
('EMAIL_TRIAL_LOCK_AI','en','The {n} AI analysis tools'),
('EMAIL_TRIAL_LOCK_AI','ko','AI 분석 도구 {n}개'),
('EMAIL_TRIAL_LOCK_AI','ru','{n} инструментов AI-анализа'),
('EMAIL_TRIAL_LOCK_AI','zh','{n} 个 AI 分析工具')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
