-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Account hunt S3 (PM 2026-12-10): Settings asks for the current password before it changes the password (or a sign-in within 10 minutes when none was set yet).
-- New keys: SETTINGS_PASSWORD_CURRENT_LABEL, SETTINGS_PASSWORD_CURRENT_HINT, SETTINGS_PASSWORD_WRONG_CURRENT.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('SETTINGS_PASSWORD_CURRENT_LABEL','ar','كلمة المرور الحالية'),
('SETTINGS_PASSWORD_CURRENT_LABEL','en','Current password'),
('SETTINGS_PASSWORD_CURRENT_LABEL','ko','현재 비밀번호'),
('SETTINGS_PASSWORD_CURRENT_LABEL','ru','Текущий пароль'),
('SETTINGS_PASSWORD_CURRENT_LABEL','zh','当前密码'),
('SETTINGS_PASSWORD_CURRENT_HINT','ar','اتركه فارغًا إن لم تُعيّن كلمة مرور بعد؛ عندها يجب أن تكون قد سجّلت الدخول خلال آخر 10 دقائق.'),
('SETTINGS_PASSWORD_CURRENT_HINT','en','Leave it empty if you have not set a password yet; then you must have signed in within the last 10 minutes.'),
('SETTINGS_PASSWORD_CURRENT_HINT','ko','아직 비밀번호를 설정하지 않았다면 비워 두세요. 이 경우 최근 10분 안에 로그인해야 합니다.'),
('SETTINGS_PASSWORD_CURRENT_HINT','ru','Оставьте пустым, если пароль ещё не задан; тогда нужно было войти за последние 10 минут.'),
('SETTINGS_PASSWORD_CURRENT_HINT','zh','如果尚未设置密码，请留空；此时需要您在最近 10 分钟内登录过。'),
('SETTINGS_PASSWORD_WRONG_CURRENT','ar','هذه ليست كلمة المرور الحالية.'),
('SETTINGS_PASSWORD_WRONG_CURRENT','en','That is not your current password.'),
('SETTINGS_PASSWORD_WRONG_CURRENT','ko','현재 비밀번호가 올바르지 않습니다.'),
('SETTINGS_PASSWORD_WRONG_CURRENT','ru','Это не ваш текущий пароль.'),
('SETTINGS_PASSWORD_WRONG_CURRENT','zh','当前密码不正确。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('SETTINGS_PASSWORD_CURRENT_LABEL','ar','كلمة المرور الحالية'),
('SETTINGS_PASSWORD_CURRENT_LABEL','en','Current password'),
('SETTINGS_PASSWORD_CURRENT_LABEL','ko','현재 비밀번호'),
('SETTINGS_PASSWORD_CURRENT_LABEL','ru','Текущий пароль'),
('SETTINGS_PASSWORD_CURRENT_LABEL','zh','当前密码'),
('SETTINGS_PASSWORD_CURRENT_HINT','ar','اتركه فارغًا إن لم تُعيّن كلمة مرور بعد؛ عندها يجب أن تكون قد سجّلت الدخول خلال آخر 10 دقائق.'),
('SETTINGS_PASSWORD_CURRENT_HINT','en','Leave it empty if you have not set a password yet; then you must have signed in within the last 10 minutes.'),
('SETTINGS_PASSWORD_CURRENT_HINT','ko','아직 비밀번호를 설정하지 않았다면 비워 두세요. 이 경우 최근 10분 안에 로그인해야 합니다.'),
('SETTINGS_PASSWORD_CURRENT_HINT','ru','Оставьте пустым, если пароль ещё не задан; тогда нужно было войти за последние 10 минут.'),
('SETTINGS_PASSWORD_CURRENT_HINT','zh','如果尚未设置密码，请留空；此时需要您在最近 10 分钟内登录过。'),
('SETTINGS_PASSWORD_WRONG_CURRENT','ar','هذه ليست كلمة المرور الحالية.'),
('SETTINGS_PASSWORD_WRONG_CURRENT','en','That is not your current password.'),
('SETTINGS_PASSWORD_WRONG_CURRENT','ko','현재 비밀번호가 올바르지 않습니다.'),
('SETTINGS_PASSWORD_WRONG_CURRENT','ru','Это не ваш текущий пароль.'),
('SETTINGS_PASSWORD_WRONG_CURRENT','zh','当前密码不正确。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
