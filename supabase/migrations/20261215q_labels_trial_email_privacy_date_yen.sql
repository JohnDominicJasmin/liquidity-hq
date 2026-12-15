-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The trial-ending email stops counting AI tools (PM-B41), the Privacy date (PM-B35), and why the yen line matters (PM-B62). New keys.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('EMAIL_TRIAL_LOCK_AI2','ar','أدوات التحليل بالذكاء الاصطناعي'),
('EMAIL_TRIAL_LOCK_AI2','en','The AI analysis tools'),
('EMAIL_TRIAL_LOCK_AI2','ko','AI 분석 도구'),
('EMAIL_TRIAL_LOCK_AI2','ru','Инструменты AI-анализа'),
('EMAIL_TRIAL_LOCK_AI2','zh','AI 分析工具'),
('PRIVACY_LAST_UPDATED2','ar','آخر تحديث: ديسمبر 2026'),
('PRIVACY_LAST_UPDATED2','en','Last updated: December 2026'),
('PRIVACY_LAST_UPDATED2','ko','최종 업데이트: 2026년 12월'),
('PRIVACY_LAST_UPDATED2','ru','Обновлено: декабрь 2026'),
('PRIVACY_LAST_UPDATED2','zh','最后更新：2026年12月'),
('MACRO_STRIP_JPY_WHY','ar','صعود مفاجئ للين قد يضرب العملات المشفرة'),
('MACRO_STRIP_JPY_WHY','en','A sudden yen rally can hit crypto'),
('MACRO_STRIP_JPY_WHY','ko','엔화 급등은 암호화폐에 타격을 줄 수 있음'),
('MACRO_STRIP_JPY_WHY','ru','Резкий рост иены может ударить по крипте'),
('MACRO_STRIP_JPY_WHY','zh','日元急升可能冲击加密货币')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('EMAIL_TRIAL_LOCK_AI2','ar','أدوات التحليل بالذكاء الاصطناعي'),
('EMAIL_TRIAL_LOCK_AI2','en','The AI analysis tools'),
('EMAIL_TRIAL_LOCK_AI2','ko','AI 분석 도구'),
('EMAIL_TRIAL_LOCK_AI2','ru','Инструменты AI-анализа'),
('EMAIL_TRIAL_LOCK_AI2','zh','AI 分析工具'),
('PRIVACY_LAST_UPDATED2','ar','آخر تحديث: ديسمبر 2026'),
('PRIVACY_LAST_UPDATED2','en','Last updated: December 2026'),
('PRIVACY_LAST_UPDATED2','ko','최종 업데이트: 2026년 12월'),
('PRIVACY_LAST_UPDATED2','ru','Обновлено: декабрь 2026'),
('PRIVACY_LAST_UPDATED2','zh','最后更新：2026年12月'),
('MACRO_STRIP_JPY_WHY','ar','صعود مفاجئ للين قد يضرب العملات المشفرة'),
('MACRO_STRIP_JPY_WHY','en','A sudden yen rally can hit crypto'),
('MACRO_STRIP_JPY_WHY','ko','엔화 급등은 암호화폐에 타격을 줄 수 있음'),
('MACRO_STRIP_JPY_WHY','ru','Резкий рост иены может ударить по крипте'),
('MACRO_STRIP_JPY_WHY','zh','日元急升可能冲击加密货币')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
