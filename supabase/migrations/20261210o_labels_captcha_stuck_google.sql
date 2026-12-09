-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- #1185 item 101: when the security check is stuck, the message offers a Continue with Google button; this is the sentence above it.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LOGIN_CAPTCHA_STUCK_GOOGLE','ar','تسجيل الدخول عبر Google لا يتطلب هذا الفحص الأمني.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','en','Signing in with Google does not use this security check.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','ko','Google로 로그인할 때는 이 보안 확인이 필요하지 않습니다.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','ru','Вход через Google не требует этой проверки безопасности.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','zh','使用 Google 登录不需要这项安全验证。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LOGIN_CAPTCHA_STUCK_GOOGLE','ar','تسجيل الدخول عبر Google لا يتطلب هذا الفحص الأمني.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','en','Signing in with Google does not use this security check.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','ko','Google로 로그인할 때는 이 보안 확인이 필요하지 않습니다.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','ru','Вход через Google не требует этой проверки безопасности.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','zh','使用 Google 登录不需要这项安全验证。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
