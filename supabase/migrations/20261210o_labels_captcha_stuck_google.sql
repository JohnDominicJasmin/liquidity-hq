-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- #1185 item 101: when the security check is stuck, the message offers a Continue with Google button; this is the one line under it; the Google button is the one at the top of the card.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LOGIN_CAPTCHA_STUCK_GOOGLE','ar','زر «المتابعة باستخدام Google» أعلاه لا يتطلب هذا الفحص الأمني.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','en','Continue with Google above does not use this security check.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','ko','위의 ''Google로 계속하기''는 이 보안 확인이 필요하지 않습니다.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','ru','«Продолжить через Google» выше не требует этой проверки безопасности.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','zh','上方的“使用 Google 账号继续”不需要这项安全验证。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LOGIN_CAPTCHA_STUCK_GOOGLE','ar','زر «المتابعة باستخدام Google» أعلاه لا يتطلب هذا الفحص الأمني.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','en','Continue with Google above does not use this security check.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','ko','위의 ''Google로 계속하기''는 이 보안 확인이 필요하지 않습니다.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','ru','«Продолжить через Google» выше не требует этой проверки безопасности.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','zh','上方的“使用 Google 账号继续”不需要这项安全验证。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
