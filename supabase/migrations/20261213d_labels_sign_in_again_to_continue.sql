-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Account hunt S4 (PM 2026-12-10): a step that needs a recent sign-in (delete account, change email, first password) sends the person to the sign-in page with this line as its subtitle.
-- New key: ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE','ar','سجّل الدخول مرة أخرى للمتابعة'),
('ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE','en','Sign in again to continue'),
('ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE','ko','계속하려면 다시 로그인하세요'),
('ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE','ru','Войдите снова, чтобы продолжить'),
('ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE','zh','请重新登录后继续')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE','ar','سجّل الدخول مرة أخرى للمتابعة'),
('ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE','en','Sign in again to continue'),
('ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE','ko','계속하려면 다시 로그인하세요'),
('ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE','ru','Войдите снова, чтобы продолжить'),
('ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE','zh','请重新登录后继续')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
