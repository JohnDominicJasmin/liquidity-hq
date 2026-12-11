-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Settings > Account (#2962 142f, picture page 2): after Change email the confirmation names the new address, says a second link went to the current address, and says the change happens when both are opened. Key: ACCOUNT_EMAIL_CHANGE_SENT2 (placeholder {email}). The older ACCOUNT_EMAIL_CHANGE_SENT is no longer read. Idempotent upsert.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ACCOUNT_EMAIL_CHANGE_SENT2','ar','أرسلنا رابطًا إلى {email} وآخر إلى عنوانك الحالي. يتغير بريد تسجيل الدخول عند فتح الرابطين.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','en','We sent a link to {email} and one to your current address. Your sign-in email changes when you open both.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','ko','{email}과(와) 현재 주소로 각각 링크를 보냈습니다. 두 링크를 모두 열면 로그인 이메일이 바뀝니다.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','ru','Мы отправили ссылку на {email} и ещё одну на ваш текущий адрес. Почта для входа изменится, когда вы откроете обе.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','zh','我们已向 {email} 和您当前的邮箱各发送了一个链接。两个链接都打开后，您的登录邮箱才会更改。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ACCOUNT_EMAIL_CHANGE_SENT2','ar','أرسلنا رابطًا إلى {email} وآخر إلى عنوانك الحالي. يتغير بريد تسجيل الدخول عند فتح الرابطين.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','en','We sent a link to {email} and one to your current address. Your sign-in email changes when you open both.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','ko','{email}과(와) 현재 주소로 각각 링크를 보냈습니다. 두 링크를 모두 열면 로그인 이메일이 바뀝니다.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','ru','Мы отправили ссылку на {email} и ещё одну на ваш текущий адрес. Почта для входа изменится, когда вы откроете обе.'),
('ACCOUNT_EMAIL_CHANGE_SENT2','zh','我们已向 {email} 和您当前的邮箱各发送了一个链接。两个链接都打开后，您的登录邮箱才会更改。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
