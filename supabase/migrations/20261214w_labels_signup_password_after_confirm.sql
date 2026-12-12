-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The password sign-up asks for the email only and says the password is chosen after the address is confirmed (first-hour bug hunt #6, PM 2026-12-11). 1 key x 5 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LOGIN_SIGNUP_PASSWORD_LATER','ar','تختار كلمة المرور بعد تأكيد بريدك الإلكتروني.'),
('LOGIN_SIGNUP_PASSWORD_LATER','en','You choose your password after you confirm your email.'),
('LOGIN_SIGNUP_PASSWORD_LATER','ko','이메일을 확인한 뒤에 비밀번호를 정합니다.'),
('LOGIN_SIGNUP_PASSWORD_LATER','ru','Пароль вы выберете после подтверждения почты.'),
('LOGIN_SIGNUP_PASSWORD_LATER','zh','确认邮箱后，您再设置密码。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LOGIN_SIGNUP_PASSWORD_LATER','ar','تختار كلمة المرور بعد تأكيد بريدك الإلكتروني.'),
('LOGIN_SIGNUP_PASSWORD_LATER','en','You choose your password after you confirm your email.'),
('LOGIN_SIGNUP_PASSWORD_LATER','ko','이메일을 확인한 뒤에 비밀번호를 정합니다.'),
('LOGIN_SIGNUP_PASSWORD_LATER','ru','Пароль вы выберете после подтверждения почты.'),
('LOGIN_SIGNUP_PASSWORD_LATER','zh','确认邮箱后，您再设置密码。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
