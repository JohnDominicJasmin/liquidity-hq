-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- One line for the password screen after an email is confirmed. Apply only after merge.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('AUTH_CONFIRMED_CHOOSE_PASSWORD','ar','تم تأكيد بريدك الإلكتروني. اختر كلمة المرور.'),
('AUTH_CONFIRMED_CHOOSE_PASSWORD','en','Your email is confirmed. Choose your password.'),
('AUTH_CONFIRMED_CHOOSE_PASSWORD','ko','이메일이 확인되었습니다. 비밀번호를 설정하세요.'),
('AUTH_CONFIRMED_CHOOSE_PASSWORD','ru','Ваш адрес подтверждён. Задайте пароль.'),
('AUTH_CONFIRMED_CHOOSE_PASSWORD','zh','邮箱已验证。请设置密码。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('AUTH_CONFIRMED_CHOOSE_PASSWORD','ar','تم تأكيد بريدك الإلكتروني. اختر كلمة المرور.'),
('AUTH_CONFIRMED_CHOOSE_PASSWORD','en','Your email is confirmed. Choose your password.'),
('AUTH_CONFIRMED_CHOOSE_PASSWORD','ko','이메일이 확인되었습니다. 비밀번호를 설정하세요.'),
('AUTH_CONFIRMED_CHOOSE_PASSWORD','ru','Ваш адрес подтверждён. Задайте пароль.'),
('AUTH_CONFIRMED_CHOOSE_PASSWORD','zh','邮箱已验证。请设置密码。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
