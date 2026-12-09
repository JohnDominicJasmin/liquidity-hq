-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- "Check your inbox" screens say to look in spam too (142qd6).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LOGIN_CHECK_SPAM','ar','لم تجدها؟ تحقق من مجلد الرسائل غير المرغوب فيها.'),
('LOGIN_CHECK_SPAM','en','Not there? Check your spam folder.'),
('LOGIN_CHECK_SPAM','ko','메일이 보이지 않나요? 스팸 폴더를 확인해 보세요.'),
('LOGIN_CHECK_SPAM','ru','Нет письма? Загляните в папку «Спам».'),
('LOGIN_CHECK_SPAM','zh','没收到？请查看垃圾邮件文件夹。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LOGIN_CHECK_SPAM','ar','لم تجدها؟ تحقق من مجلد الرسائل غير المرغوب فيها.'),
('LOGIN_CHECK_SPAM','en','Not there? Check your spam folder.'),
('LOGIN_CHECK_SPAM','ko','메일이 보이지 않나요? 스팸 폴더를 확인해 보세요.'),
('LOGIN_CHECK_SPAM','ru','Нет письма? Загляните в папку «Спам».'),
('LOGIN_CHECK_SPAM','zh','没收到？请查看垃圾邮件文件夹。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
