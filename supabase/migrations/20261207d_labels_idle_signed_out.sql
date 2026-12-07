-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The notice after a session ended for idleness (#2875 item 12).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('SESSION_IDLE_SIGNED_OUT','ar','تم تسجيل خروجك بعد 7 أيام من عدم النشاط.'),
('SESSION_IDLE_SIGNED_OUT','en','You were signed out after 7 days away.'),
('SESSION_IDLE_SIGNED_OUT','ko','7일 동안 접속하지 않아 로그아웃되었습니다.'),
('SESSION_IDLE_SIGNED_OUT','ru','Вы вышли из аккаунта после 7 дней без активности.'),
('SESSION_IDLE_SIGNED_OUT','zh','由于 7 天未使用，您已退出登录。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('SESSION_IDLE_SIGNED_OUT','ar','تم تسجيل خروجك بعد 7 أيام من عدم النشاط.'),
('SESSION_IDLE_SIGNED_OUT','en','You were signed out after 7 days away.'),
('SESSION_IDLE_SIGNED_OUT','ko','7일 동안 접속하지 않아 로그아웃되었습니다.'),
('SESSION_IDLE_SIGNED_OUT','ru','Вы вышли из аккаунта после 7 дней без активности.'),
('SESSION_IDLE_SIGNED_OUT','zh','由于 7 天未使用，您已退出登录。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
