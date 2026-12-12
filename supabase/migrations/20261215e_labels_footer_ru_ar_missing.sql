-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Three missing footer translations (QA page 5, PM 2026-12-11): the 'AI analysis' notice in the page footer was English on /ru (no ru row), and the footer's acknowledgement line and short Disclaimer link had no ar row.
-- No key is new and no English changes: ko and zh already carry the AI-analysis notice, ar already carries it too. The Arabic and Russian are AI-drafted (not legal text).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('DISCLAIMER_SECTION_AI_ANALYSIS_BODY','ru','Функции LiquidityAI (быстрое исследование, глубокое исследование и автоматические комментарии к оповещениям) создаются сторонней большой языковой моделью (xAI Grok). Ответ ИИ может быть неполным, устаревшим или просто неверным и никогда не должен быть единственным основанием для торгового решения. Всегда сверяйте его с исходными данными, показанными рядом.'),
('PF_ACK_NOTE','ar','باستخدامك LiquidityHQ فإنك تقرّ بأنك تفهم {disclaimer} و{terms} و{privacy} وتوافق عليها.'),
('PF_LINK_DISCLAIMER_SHORT','ar','إخلاء المسؤولية')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('DISCLAIMER_SECTION_AI_ANALYSIS_BODY','ru','Функции LiquidityAI (быстрое исследование, глубокое исследование и автоматические комментарии к оповещениям) создаются сторонней большой языковой моделью (xAI Grok). Ответ ИИ может быть неполным, устаревшим или просто неверным и никогда не должен быть единственным основанием для торгового решения. Всегда сверяйте его с исходными данными, показанными рядом.'),
('PF_ACK_NOTE','ar','باستخدامك LiquidityHQ فإنك تقرّ بأنك تفهم {disclaimer} و{terms} و{privacy} وتوافق عليها.'),
('PF_LINK_DISCLAIMER_SHORT','ar','إخلاء المسؤولية')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
