-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Account flow (PM 2026-12-10, #1185 item 6): a change of sign-in email that waits for its link says so after a reload.
-- New key: ACCOUNT_EMAIL_CHANGE_PENDING.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ACCOUNT_EMAIL_CHANGE_PENDING','ar','في انتظار تأكيدك لـ {email}. افتح الرابط الذي أرسلناه.'),
('ACCOUNT_EMAIL_CHANGE_PENDING','en','Waiting for you to confirm {email}. Open the link we sent.'),
('ACCOUNT_EMAIL_CHANGE_PENDING','ko','{email} 확인을 기다리고 있습니다. 보내드린 링크를 열어 주세요.'),
('ACCOUNT_EMAIL_CHANGE_PENDING','ru','Ждём подтверждения {email}. Откройте отправленную ссылку.'),
('ACCOUNT_EMAIL_CHANGE_PENDING','zh','正在等待您确认 {email}。请打开我们发送的链接。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ACCOUNT_EMAIL_CHANGE_PENDING','ar','في انتظار تأكيدك لـ {email}. افتح الرابط الذي أرسلناه.'),
('ACCOUNT_EMAIL_CHANGE_PENDING','en','Waiting for you to confirm {email}. Open the link we sent.'),
('ACCOUNT_EMAIL_CHANGE_PENDING','ko','{email} 확인을 기다리고 있습니다. 보내드린 링크를 열어 주세요.'),
('ACCOUNT_EMAIL_CHANGE_PENDING','ru','Ждём подтверждения {email}. Откройте отправленную ссылку.'),
('ACCOUNT_EMAIL_CHANGE_PENDING','zh','正在等待您确认 {email}。请打开我们发送的链接。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
