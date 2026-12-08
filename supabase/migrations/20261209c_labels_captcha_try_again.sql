-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The security check line ends in "try again" (with a Try again button) instead of "reload the page".

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LOGIN_CAPTCHA_STUCK','ar','لم يتم تحميل التحقق الأمني. تحقق من اتصالك أو من مانع الإعلانات، ثم حاول مرة أخرى.'),
('LOGIN_CAPTCHA_STUCK','en','The security check did not load. Check your connection or ad blocker, then try again.'),
('LOGIN_CAPTCHA_STUCK','ko','보안 확인이 로드되지 않았습니다. 연결 상태나 광고 차단기를 확인한 뒤 다시 시도하세요.'),
('LOGIN_CAPTCHA_STUCK','ru','Проверка безопасности не загрузилась. Проверьте соединение или блокировщик рекламы и попробуйте ещё раз.'),
('LOGIN_CAPTCHA_STUCK','zh','安全验证未能加载。请检查网络或广告拦截器，然后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LOGIN_CAPTCHA_STUCK','ar','لم يتم تحميل التحقق الأمني. تحقق من اتصالك أو من مانع الإعلانات، ثم حاول مرة أخرى.'),
('LOGIN_CAPTCHA_STUCK','en','The security check did not load. Check your connection or ad blocker, then try again.'),
('LOGIN_CAPTCHA_STUCK','ko','보안 확인이 로드되지 않았습니다. 연결 상태나 광고 차단기를 확인한 뒤 다시 시도하세요.'),
('LOGIN_CAPTCHA_STUCK','ru','Проверка безопасности не загрузилась. Проверьте соединение или блокировщик рекламы и попробуйте ещё раз.'),
('LOGIN_CAPTCHA_STUCK','zh','安全验证未能加载。请检查网络或广告拦截器，然后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
