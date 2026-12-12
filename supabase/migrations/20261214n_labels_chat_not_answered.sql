-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Chat (#2962 142ar, picture page 2): when a question gets no answer the line says so and that the question is still in the box (it used to read "Unknown error"). Key: CHAT_NOT_ANSWERED. Idempotent upsert.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('CHAT_NOT_ANSWERED','ar','لم تتم الإجابة عن سؤالك. ما زال في مربع الإدخال.'),
('CHAT_NOT_ANSWERED','en','Your question wasn''t answered. It''s still in the box.'),
('CHAT_NOT_ANSWERED','ko','질문에 답변하지 못했습니다. 질문은 입력창에 그대로 있습니다.'),
('CHAT_NOT_ANSWERED','ru','На ваш вопрос не получен ответ. Он остался в поле ввода.'),
('CHAT_NOT_ANSWERED','zh','您的问题没有得到回答。它仍在输入框中。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('CHAT_NOT_ANSWERED','ar','لم تتم الإجابة عن سؤالك. ما زال في مربع الإدخال.'),
('CHAT_NOT_ANSWERED','en','Your question wasn''t answered. It''s still in the box.'),
('CHAT_NOT_ANSWERED','ko','질문에 답변하지 못했습니다. 질문은 입력창에 그대로 있습니다.'),
('CHAT_NOT_ANSWERED','ru','На ваш вопрос не получен ответ. Он остался в поле ввода.'),
('CHAT_NOT_ANSWERED','zh','您的问题没有得到回答。它仍在输入框中。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
