-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Arena line when the AI read failed upstream (or hit the server deadline) and the use was handed back where possible: one translated line instead of the server's English sentence (AI hunt, PM 2026-12-11). 1 key x 5 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ARENA_READ_FAILED','ar','لم يكتمل تحليل الذكاء الاصطناعي. حاول مرة أخرى بعد قليل.'),
('ARENA_READ_FAILED','en','The AI read did not finish. Try again in a moment.'),
('ARENA_READ_FAILED','ko','AI 분석이 완료되지 않았습니다. 잠시 후 다시 시도하세요.'),
('ARENA_READ_FAILED','ru','AI-анализ не завершился. Попробуйте ещё раз чуть позже.'),
('ARENA_READ_FAILED','zh','AI 分析未能完成。请稍后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ARENA_READ_FAILED','ar','لم يكتمل تحليل الذكاء الاصطناعي. حاول مرة أخرى بعد قليل.'),
('ARENA_READ_FAILED','en','The AI read did not finish. Try again in a moment.'),
('ARENA_READ_FAILED','ko','AI 분석이 완료되지 않았습니다. 잠시 후 다시 시도하세요.'),
('ARENA_READ_FAILED','ru','AI-анализ не завершился. Попробуйте ещё раз чуть позже.'),
('ARENA_READ_FAILED','zh','AI 分析未能完成。请稍后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
