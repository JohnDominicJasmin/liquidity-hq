-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Telegram test message failure says what happened instead of "Unknown error".

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ALERTS_UNKNOWN_ERROR','ar','تعذّر إرسال الرسالة التجريبية. حاول مرة أخرى بعد قليل.'),
('ALERTS_UNKNOWN_ERROR','en','We couldn''t send the test message. Try again in a moment.'),
('ALERTS_UNKNOWN_ERROR','ko','테스트 메시지를 보내지 못했습니다. 잠시 후 다시 시도하세요.'),
('ALERTS_UNKNOWN_ERROR','ru','Не удалось отправить тестовое сообщение. Попробуйте ещё раз через минуту.'),
('ALERTS_UNKNOWN_ERROR','zh','无法发送测试消息。请稍后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ALERTS_UNKNOWN_ERROR','ar','تعذّر إرسال الرسالة التجريبية. حاول مرة أخرى بعد قليل.'),
('ALERTS_UNKNOWN_ERROR','en','We couldn''t send the test message. Try again in a moment.'),
('ALERTS_UNKNOWN_ERROR','ko','테스트 메시지를 보내지 못했습니다. 잠시 후 다시 시도하세요.'),
('ALERTS_UNKNOWN_ERROR','ru','Не удалось отправить тестовое сообщение. Попробуйте ещё раз через минуту.'),
('ALERTS_UNKNOWN_ERROR','zh','无法发送测试消息。请稍后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
