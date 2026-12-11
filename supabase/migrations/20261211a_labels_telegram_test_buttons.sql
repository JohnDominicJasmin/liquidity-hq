-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Page 2 review (Telegram card): the two test buttons were Send Test Message and Send test alert, two near-duplicates in different capitals. One sentence-case pair: Send test message (checks the connection) and the alert button keeps its existing wording, Send test alert. Text only; safe before or after the deploy.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ALERTS_SEND_TEST_BUTTON','ar','إرسال رسالة اختبار'),
('ALERTS_SEND_TEST_BUTTON','en','Send test message'),
('ALERTS_SEND_TEST_BUTTON','ko','테스트 메시지 보내기'),
('ALERTS_SEND_TEST_BUTTON','ru','Отправить тестовое сообщение'),
('ALERTS_SEND_TEST_BUTTON','zh','发送测试消息')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ALERTS_SEND_TEST_BUTTON','ar','إرسال رسالة اختبار'),
('ALERTS_SEND_TEST_BUTTON','en','Send test message'),
('ALERTS_SEND_TEST_BUTTON','ko','테스트 메시지 보내기'),
('ALERTS_SEND_TEST_BUTTON','ru','Отправить тестовое сообщение'),
('ALERTS_SEND_TEST_BUTTON','zh','发送测试消息')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
