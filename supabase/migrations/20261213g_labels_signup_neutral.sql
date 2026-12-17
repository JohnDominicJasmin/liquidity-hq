-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Account hunt S1 (PM 2026-12-10): the sign-up answer is the same whether or not the address already has an account.
-- New keys: AUTH_SIGNUP_NEUTRAL_SENT, AUTH_SIGNUP_NEUTRAL_HAVE_ACCOUNT, AUTH_SIGNUP_NEUTRAL_RESET.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('AUTH_SIGNUP_NEUTRAL_SENT','ar','إذا كان هذا البريد صالحًا للاستخدام، فقد أرسلنا رابطًا.'),
('AUTH_SIGNUP_NEUTRAL_SENT','en','If this email can be used, we sent a link.'),
('AUTH_SIGNUP_NEUTRAL_SENT','ko','이 이메일을 사용할 수 있다면 링크를 보냈습니다.'),
('AUTH_SIGNUP_NEUTRAL_SENT','ru','Если этот адрес можно использовать, мы отправили ссылку.'),
('AUTH_SIGNUP_NEUTRAL_SENT','zh','如果该邮箱可以使用，我们已发送了链接。'),
('AUTH_SIGNUP_NEUTRAL_HAVE_ACCOUNT','ar','لديك حساب بالفعل؟'),
('AUTH_SIGNUP_NEUTRAL_HAVE_ACCOUNT','en','Already have an account?'),
('AUTH_SIGNUP_NEUTRAL_HAVE_ACCOUNT','ko','이미 계정이 있나요?'),
('AUTH_SIGNUP_NEUTRAL_HAVE_ACCOUNT','ru','Уже есть аккаунт?'),
('AUTH_SIGNUP_NEUTRAL_HAVE_ACCOUNT','zh','已有账户？'),
('AUTH_SIGNUP_NEUTRAL_RESET','ar','إعادة تعيين كلمة المرور'),
('AUTH_SIGNUP_NEUTRAL_RESET','en','Reset your password'),
('AUTH_SIGNUP_NEUTRAL_RESET','ko','비밀번호 재설정'),
('AUTH_SIGNUP_NEUTRAL_RESET','ru','Сбросить пароль'),
('AUTH_SIGNUP_NEUTRAL_RESET','zh','重置密码')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('AUTH_SIGNUP_NEUTRAL_SENT','ar','إذا كان هذا البريد صالحًا للاستخدام، فقد أرسلنا رابطًا.'),
('AUTH_SIGNUP_NEUTRAL_SENT','en','If this email can be used, we sent a link.'),
('AUTH_SIGNUP_NEUTRAL_SENT','ko','이 이메일을 사용할 수 있다면 링크를 보냈습니다.'),
('AUTH_SIGNUP_NEUTRAL_SENT','ru','Если этот адрес можно использовать, мы отправили ссылку.'),
('AUTH_SIGNUP_NEUTRAL_SENT','zh','如果该邮箱可以使用，我们已发送了链接。'),
('AUTH_SIGNUP_NEUTRAL_HAVE_ACCOUNT','ar','لديك حساب بالفعل؟'),
('AUTH_SIGNUP_NEUTRAL_HAVE_ACCOUNT','en','Already have an account?'),
('AUTH_SIGNUP_NEUTRAL_HAVE_ACCOUNT','ko','이미 계정이 있나요?'),
('AUTH_SIGNUP_NEUTRAL_HAVE_ACCOUNT','ru','Уже есть аккаунт?'),
('AUTH_SIGNUP_NEUTRAL_HAVE_ACCOUNT','zh','已有账户？'),
('AUTH_SIGNUP_NEUTRAL_RESET','ar','إعادة تعيين كلمة المرور'),
('AUTH_SIGNUP_NEUTRAL_RESET','en','Reset your password'),
('AUTH_SIGNUP_NEUTRAL_RESET','ko','비밀번호 재설정'),
('AUTH_SIGNUP_NEUTRAL_RESET','ru','Сбросить пароль'),
('AUTH_SIGNUP_NEUTRAL_RESET','zh','重置密码')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
