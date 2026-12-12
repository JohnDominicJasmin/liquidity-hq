-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Page 2 review (Telegram card): the two test buttons were Send Test Message and Send test alert, two near-duplicates in different capitals. One clear pair: Check connection (checks the connection) and Send test alert (sends an alert). Text only; safe before or after the deploy.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ALERTS_SEND_TEST_BUTTON','ar','فحص الاتصال'),
('ALERTS_SEND_TEST_BUTTON','en','Check connection'),
('ALERTS_SEND_TEST_BUTTON','ko','연결 확인'),
('ALERTS_SEND_TEST_BUTTON','ru','Проверить подключение'),
('ALERTS_SEND_TEST_BUTTON','zh','检查连接')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ALERTS_SEND_TEST_BUTTON','ar','فحص الاتصال'),
('ALERTS_SEND_TEST_BUTTON','en','Check connection'),
('ALERTS_SEND_TEST_BUTTON','ko','연결 확인'),
('ALERTS_SEND_TEST_BUTTON','ru','Проверить подключение'),
('ALERTS_SEND_TEST_BUTTON','zh','检查连接')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
