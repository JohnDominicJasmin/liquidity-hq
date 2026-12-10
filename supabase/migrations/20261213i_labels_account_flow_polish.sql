-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Account flow polish (PM 2026-12-10, #1185): two sentences that reached the customer in English.
-- New keys: AUTH_ERR_SESSION_ENDED, AUTH_ERR_PASSWORD_UNCONFIRMED.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('AUTH_ERR_SESSION_ENDED','ar','انتهت صلاحية هذا الرابط أو الجلسة. سجّل الدخول مرة أخرى أو اطلب رابطًا جديدًا.'),
('AUTH_ERR_SESSION_ENDED','en','This link or session has ended. Sign in again, or ask for a new link.'),
('AUTH_ERR_SESSION_ENDED','ko','이 링크 또는 세션이 종료되었습니다. 다시 로그인하거나 새 링크를 요청하세요.'),
('AUTH_ERR_SESSION_ENDED','ru','Эта ссылка или сессия закончилась. Войдите снова или запросите новую ссылку.'),
('AUTH_ERR_SESSION_ENDED','zh','此链接或会话已失效。请重新登录，或申请新的链接。'),
('AUTH_ERR_PASSWORD_UNCONFIRMED','ar','تعذّر تأكيد تغيير كلمة المرور. تحقق من اتصالك وحاول مرة أخرى.'),
('AUTH_ERR_PASSWORD_UNCONFIRMED','en','We couldn''t confirm your password change. Check your connection and try again.'),
('AUTH_ERR_PASSWORD_UNCONFIRMED','ko','비밀번호 변경을 확인하지 못했습니다. 연결을 확인하고 다시 시도하세요.'),
('AUTH_ERR_PASSWORD_UNCONFIRMED','ru','Не удалось подтвердить смену пароля. Проверьте соединение и повторите попытку.'),
('AUTH_ERR_PASSWORD_UNCONFIRMED','zh','无法确认密码更改。请检查网络连接后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('AUTH_ERR_SESSION_ENDED','ar','انتهت صلاحية هذا الرابط أو الجلسة. سجّل الدخول مرة أخرى أو اطلب رابطًا جديدًا.'),
('AUTH_ERR_SESSION_ENDED','en','This link or session has ended. Sign in again, or ask for a new link.'),
('AUTH_ERR_SESSION_ENDED','ko','이 링크 또는 세션이 종료되었습니다. 다시 로그인하거나 새 링크를 요청하세요.'),
('AUTH_ERR_SESSION_ENDED','ru','Эта ссылка или сессия закончилась. Войдите снова или запросите новую ссылку.'),
('AUTH_ERR_SESSION_ENDED','zh','此链接或会话已失效。请重新登录，或申请新的链接。'),
('AUTH_ERR_PASSWORD_UNCONFIRMED','ar','تعذّر تأكيد تغيير كلمة المرور. تحقق من اتصالك وحاول مرة أخرى.'),
('AUTH_ERR_PASSWORD_UNCONFIRMED','en','We couldn''t confirm your password change. Check your connection and try again.'),
('AUTH_ERR_PASSWORD_UNCONFIRMED','ko','비밀번호 변경을 확인하지 못했습니다. 연결을 확인하고 다시 시도하세요.'),
('AUTH_ERR_PASSWORD_UNCONFIRMED','ru','Не удалось подтвердить смену пароля. Проверьте соединение и повторите попытку.'),
('AUTH_ERR_PASSWORD_UNCONFIRMED','zh','无法确认密码更改。请检查网络连接后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
