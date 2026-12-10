-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- AI read integrity (PM 2026-12-10, #1651): a chat answer or briefing whose prices match nothing sent is not shown and the use goes back.
-- New key: API_ERR_MISMATCH.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('API_ERR_MISMATCH','ar','لم تتطابق هذه الإجابة مع بيانات السوق، لذا لا يتم عرضها. تم إرجاع استخدامك. حاول مرة أخرى بعد قليل.'),
('API_ERR_MISMATCH','en','This answer didn''t match the market data, so it isn''t shown. Your use was given back. Try again in a moment.'),
('API_ERR_MISMATCH','ko','이 답변이 시장 데이터와 맞지 않아 표시하지 않습니다. 사용 횟수는 돌려드렸습니다. 잠시 후 다시 시도하세요.'),
('API_ERR_MISMATCH','ru','Ответ не совпал с рыночными данными, поэтому он не показан. Попытка возвращена. Повторите через минуту.'),
('API_ERR_MISMATCH','zh','此回答与市场数据不符，因此不予显示。您的使用次数已退还。请稍后再试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('API_ERR_MISMATCH','ar','لم تتطابق هذه الإجابة مع بيانات السوق، لذا لا يتم عرضها. تم إرجاع استخدامك. حاول مرة أخرى بعد قليل.'),
('API_ERR_MISMATCH','en','This answer didn''t match the market data, so it isn''t shown. Your use was given back. Try again in a moment.'),
('API_ERR_MISMATCH','ko','이 답변이 시장 데이터와 맞지 않아 표시하지 않습니다. 사용 횟수는 돌려드렸습니다. 잠시 후 다시 시도하세요.'),
('API_ERR_MISMATCH','ru','Ответ не совпал с рыночными данными, поэтому он не показан. Попытка возвращена. Повторите через минуту.'),
('API_ERR_MISMATCH','zh','此回答与市场数据不符，因此不予显示。您的使用次数已退还。请稍后再试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
