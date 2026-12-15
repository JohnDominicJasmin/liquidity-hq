-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Arena (#1185 PIC-3): the info tip on the confidence figure and on a history line's confidence. New key.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ARENA_CONFIDENCE_TIP','ar','تقدير الذكاء الاصطناعي نفسه، وليس نسبة إصابة مقيسة.'),
('ARENA_CONFIDENCE_TIP','en','The AI''s own estimate, not a measured hit rate.'),
('ARENA_CONFIDENCE_TIP','ko','AI가 스스로 매긴 추정치이며, 측정된 적중률이 아닙니다.'),
('ARENA_CONFIDENCE_TIP','ru','Это собственная оценка ИИ, а не измеренная доля верных прогнозов.'),
('ARENA_CONFIDENCE_TIP','zh','这是 AI 自己的估计，不是实测命中率。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ARENA_CONFIDENCE_TIP','ar','تقدير الذكاء الاصطناعي نفسه، وليس نسبة إصابة مقيسة.'),
('ARENA_CONFIDENCE_TIP','en','The AI''s own estimate, not a measured hit rate.'),
('ARENA_CONFIDENCE_TIP','ko','AI가 스스로 매긴 추정치이며, 측정된 적중률이 아닙니다.'),
('ARENA_CONFIDENCE_TIP','ru','Это собственная оценка ИИ, а не измеренная доля верных прогнозов.'),
('ARENA_CONFIDENCE_TIP','zh','这是 AI 自己的估计，不是实测命中率。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
