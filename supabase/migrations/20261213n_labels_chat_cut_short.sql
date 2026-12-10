-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- AI read integrity (PM 2026-12-10, #1651): a chat answer stopped at the output limit is shown with this line, and counts as a use.
-- New key: CHAT_ANSWER_CUT_SHORT. Apply after 20261213l (its anchor key).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('CHAT_ANSWER_CUT_SHORT','ar','تم قطع هذه الإجابة. اطرح سؤالًا لاحقًا للمتابعة.'),
('CHAT_ANSWER_CUT_SHORT','en','This answer was cut short. Ask a follow-up to continue.'),
('CHAT_ANSWER_CUT_SHORT','ko','답변이 중간에 끊겼습니다. 이어서 후속 질문을 해 주세요.'),
('CHAT_ANSWER_CUT_SHORT','ru','Ответ оборвался. Задайте уточняющий вопрос, чтобы продолжить.'),
('CHAT_ANSWER_CUT_SHORT','zh','此回答被中途截断。请继续追问以获取后续内容。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('CHAT_ANSWER_CUT_SHORT','ar','تم قطع هذه الإجابة. اطرح سؤالًا لاحقًا للمتابعة.'),
('CHAT_ANSWER_CUT_SHORT','en','This answer was cut short. Ask a follow-up to continue.'),
('CHAT_ANSWER_CUT_SHORT','ko','답변이 중간에 끊겼습니다. 이어서 후속 질문을 해 주세요.'),
('CHAT_ANSWER_CUT_SHORT','ru','Ответ оборвался. Задайте уточняющий вопрос, чтобы продолжить.'),
('CHAT_ANSWER_CUT_SHORT','zh','此回答被中途截断。请继续追问以获取后续内容。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
