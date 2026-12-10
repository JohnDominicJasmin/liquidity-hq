-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PM-B63: when the security check is asking the visitor to tick its box, the sign-in page says so plainly instead of calling the check failed. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LOGIN_CAPTCHA_TICK','ar','ضع علامة في المربع للمتابعة.'),
('LOGIN_CAPTCHA_TICK','en','Tick the box to continue.'),
('LOGIN_CAPTCHA_TICK','ko','계속하려면 상자에 체크하세요.'),
('LOGIN_CAPTCHA_TICK','ru','Поставьте галочку, чтобы продолжить.'),
('LOGIN_CAPTCHA_TICK','zh','请勾选方框以继续。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LOGIN_CAPTCHA_TICK','ar','ضع علامة في المربع للمتابعة.'),
('LOGIN_CAPTCHA_TICK','en','Tick the box to continue.'),
('LOGIN_CAPTCHA_TICK','ko','계속하려면 상자에 체크하세요.'),
('LOGIN_CAPTCHA_TICK','ru','Поставьте галочку, чтобы продолжить.'),
('LOGIN_CAPTCHA_TICK','zh','请勾选方框以继续。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
