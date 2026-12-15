-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Research, on-chain score (#1185 PIC-4): where the figures come from. New key.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ON_CHAIN_SCORE_AI_ESTIMATED','ar','تقدير بالذكاء الاصطناعي من مصادر عامة'),
('ON_CHAIN_SCORE_AI_ESTIMATED','en','AI-estimated from public sources'),
('ON_CHAIN_SCORE_AI_ESTIMATED','ko','공개 자료를 바탕으로 한 AI 추정치'),
('ON_CHAIN_SCORE_AI_ESTIMATED','ru','Оценка ИИ по открытым источникам'),
('ON_CHAIN_SCORE_AI_ESTIMATED','zh','AI 根据公开来源估算')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ON_CHAIN_SCORE_AI_ESTIMATED','ar','تقدير بالذكاء الاصطناعي من مصادر عامة'),
('ON_CHAIN_SCORE_AI_ESTIMATED','en','AI-estimated from public sources'),
('ON_CHAIN_SCORE_AI_ESTIMATED','ko','공개 자료를 바탕으로 한 AI 추정치'),
('ON_CHAIN_SCORE_AI_ESTIMATED','ru','Оценка ИИ по открытым источникам'),
('ON_CHAIN_SCORE_AI_ESTIMATED','zh','AI 根据公开来源估算')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
