-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- #1185 item 101: when the security check is stuck, the message offers a Continue with Google button; this is the one line under it; the Google button is the one at the top of the card.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LOGIN_CAPTCHA_STUCK_GOOGLE','ar','يمكنك أيضًا استخدام «المتابعة باستخدام Google» أعلاه، فهو لا يتطلب هذا الفحص.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','en','You can also use Continue with Google above. It does not need this check.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','ko','위의 ''Google로 계속하기''를 사용할 수도 있습니다. 이 확인이 필요하지 않습니다.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','ru','Можно также нажать «Продолжить через Google» выше: эта проверка не нужна.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','zh','也可以使用上方的“使用 Google 账号继续”，它不需要这项验证。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LOGIN_CAPTCHA_STUCK_GOOGLE','ar','يمكنك أيضًا استخدام «المتابعة باستخدام Google» أعلاه، فهو لا يتطلب هذا الفحص.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','en','You can also use Continue with Google above. It does not need this check.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','ko','위의 ''Google로 계속하기''를 사용할 수도 있습니다. 이 확인이 필요하지 않습니다.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','ru','Можно также нажать «Продолжить через Google» выше: эта проверка не нужна.'),
('LOGIN_CAPTCHA_STUCK_GOOGLE','zh','也可以使用上方的“使用 Google 账号继续”，它不需要这项验证。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
