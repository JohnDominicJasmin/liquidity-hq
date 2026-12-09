-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Page 2 review (Telegram card): the two test buttons were Send Test Message and Send test alert, two near-duplicates in different capitals. One sentence-case pair: Send test message (checks the connection) and Send sample alert (shows what an alert looks like). Text only; safe before or after the deploy.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ALERTS_SEND_TEST_BUTTON','ar','إرسال رسالة اختبار'),
('ALERTS_SEND_TEST_BUTTON','en','Send test message'),
('ALERTS_SEND_TEST_BUTTON','ko','테스트 메시지 보내기'),
('ALERTS_SEND_TEST_BUTTON','ru','Отправить тестовое сообщение'),
('ALERTS_SEND_TEST_BUTTON','zh','发送测试消息'),
('ALERTS_SEND_SAMPLE_ALERT_BUTTON','ar','إرسال تنبيه تجريبي'),
('ALERTS_SEND_SAMPLE_ALERT_BUTTON','en','Send sample alert'),
('ALERTS_SEND_SAMPLE_ALERT_BUTTON','ko','샘플 알림 보내기'),
('ALERTS_SEND_SAMPLE_ALERT_BUTTON','ru','Отправить пример оповещения'),
('ALERTS_SEND_SAMPLE_ALERT_BUTTON','zh','发送示例提醒')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ALERTS_SEND_TEST_BUTTON','ar','إرسال رسالة اختبار'),
('ALERTS_SEND_TEST_BUTTON','en','Send test message'),
('ALERTS_SEND_TEST_BUTTON','ko','테스트 메시지 보내기'),
('ALERTS_SEND_TEST_BUTTON','ru','Отправить тестовое сообщение'),
('ALERTS_SEND_TEST_BUTTON','zh','发送测试消息'),
('ALERTS_SEND_SAMPLE_ALERT_BUTTON','ar','إرسال تنبيه تجريبي'),
('ALERTS_SEND_SAMPLE_ALERT_BUTTON','en','Send sample alert'),
('ALERTS_SEND_SAMPLE_ALERT_BUTTON','ko','샘플 알림 보내기'),
('ALERTS_SEND_SAMPLE_ALERT_BUTTON','ru','Отправить пример оповещения'),
('ALERTS_SEND_SAMPLE_ALERT_BUTTON','zh','发送示例提醒')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
