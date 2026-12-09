-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- "Sign in" link after a session expired (Briefing, Alerts): back to the same page after signing in.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('SIGN_IN_AGAIN_LINK','ar','تسجيل الدخول'),
('SIGN_IN_AGAIN_LINK','en','Sign in'),
('SIGN_IN_AGAIN_LINK','ko','로그인'),
('SIGN_IN_AGAIN_LINK','ru','Войти'),
('SIGN_IN_AGAIN_LINK','zh','登录')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('SIGN_IN_AGAIN_LINK','ar','تسجيل الدخول'),
('SIGN_IN_AGAIN_LINK','en','Sign in'),
('SIGN_IN_AGAIN_LINK','ko','로그인'),
('SIGN_IN_AGAIN_LINK','ru','Войти'),
('SIGN_IN_AGAIN_LINK','zh','登录')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
