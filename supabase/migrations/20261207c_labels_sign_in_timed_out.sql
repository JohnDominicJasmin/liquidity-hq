-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The sign-in time-limit message (#2875 item 14).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('AUTH_ERR_TIMED_OUT','ar','تسجيل الدخول يستغرق وقتًا طويلًا. تحقق من اتصالك ثم حاول مرة أخرى.'),
('AUTH_ERR_TIMED_OUT','en','Sign-in is taking too long. Check your connection, then try again.'),
('AUTH_ERR_TIMED_OUT','ko','로그인이 너무 오래 걸립니다. 인터넷 연결을 확인한 뒤 다시 시도하세요.'),
('AUTH_ERR_TIMED_OUT','ru','Вход занимает слишком много времени. Проверьте подключение и попробуйте ещё раз.'),
('AUTH_ERR_TIMED_OUT','zh','登录耗时过长。请检查网络连接后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('AUTH_ERR_TIMED_OUT','ar','تسجيل الدخول يستغرق وقتًا طويلًا. تحقق من اتصالك ثم حاول مرة أخرى.'),
('AUTH_ERR_TIMED_OUT','en','Sign-in is taking too long. Check your connection, then try again.'),
('AUTH_ERR_TIMED_OUT','ko','로그인이 너무 오래 걸립니다. 인터넷 연결을 확인한 뒤 다시 시도하세요.'),
('AUTH_ERR_TIMED_OUT','ru','Вход занимает слишком много времени. Проверьте подключение и попробуйте ещё раз.'),
('AUTH_ERR_TIMED_OUT','zh','登录耗时过长。请检查网络连接后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
