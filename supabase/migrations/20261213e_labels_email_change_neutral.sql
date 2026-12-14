-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Account hunt S1 (PM 2026-12-10): changing the sign-in email answers the same whether or not the address already has an account.
-- New key: ACCOUNT_EMAIL_CHANGE_SENT2.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ACCOUNT_EMAIL_CHANGE_SENT2','ar','إذا كان هذا العنوان صالحًا للاستخدام، فقد أرسلنا رابطًا إليه وإلى عنوانك الحالي. افتح الرابطين لإتمام التغيير.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','en','If that address can be used, we sent a link to it and to your current address. Open them to finish.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','ko','해당 주소를 사용할 수 있다면 그 주소와 현재 주소로 링크를 보냈습니다. 링크를 열어 마무리하세요.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','ru','Если этот адрес можно использовать, мы отправили ссылки на него и на ваш текущий адрес. Откройте их, чтобы завершить.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','zh','如果该地址可以使用，我们已向它和您当前的地址发送了链接。打开链接即可完成。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ACCOUNT_EMAIL_CHANGE_SENT2','ar','إذا كان هذا العنوان صالحًا للاستخدام، فقد أرسلنا رابطًا إليه وإلى عنوانك الحالي. افتح الرابطين لإتمام التغيير.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','en','If that address can be used, we sent a link to it and to your current address. Open them to finish.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','ko','해당 주소를 사용할 수 있다면 그 주소와 현재 주소로 링크를 보냈습니다. 링크를 열어 마무리하세요.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','ru','Если этот адрес можно использовать, мы отправили ссылки на него и на ваш текущий адрес. Откройте их, чтобы завершить.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','zh','如果该地址可以使用，我们已向它和您当前的地址发送了链接。打开链接即可完成。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
