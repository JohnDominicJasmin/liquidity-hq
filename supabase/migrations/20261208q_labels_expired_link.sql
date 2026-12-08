-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- An expired or used sign-in link: plain words and a Send a new link button.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('AUTH_CALLBACK_LINK_EXPIRED','ar','انتهت صلاحية رابط تسجيل الدخول هذا أو سبق استخدامه. أرسل لنفسك رابطًا جديدًا.'),
('AUTH_CALLBACK_LINK_EXPIRED','en','This sign-in link has expired or was already used. Send yourself a new one.'),
('AUTH_CALLBACK_LINK_EXPIRED','ko','이 로그인 링크는 만료되었거나 이미 사용되었습니다. 새 링크를 받아 보세요.'),
('AUTH_CALLBACK_LINK_EXPIRED','ru','Эта ссылка для входа устарела или уже использована. Отправьте себе новую.'),
('AUTH_CALLBACK_LINK_EXPIRED','zh','此登录链接已过期或已被使用。请重新发送一个新链接。'),
('AUTH_CALLBACK_NEW_LINK','ar','إرسال رابط جديد'),
('AUTH_CALLBACK_NEW_LINK','en','Send a new link'),
('AUTH_CALLBACK_NEW_LINK','ko','새 링크 보내기'),
('AUTH_CALLBACK_NEW_LINK','ru','Отправить новую ссылку'),
('AUTH_CALLBACK_NEW_LINK','zh','发送新链接')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('AUTH_CALLBACK_LINK_EXPIRED','ar','انتهت صلاحية رابط تسجيل الدخول هذا أو سبق استخدامه. أرسل لنفسك رابطًا جديدًا.'),
('AUTH_CALLBACK_LINK_EXPIRED','en','This sign-in link has expired or was already used. Send yourself a new one.'),
('AUTH_CALLBACK_LINK_EXPIRED','ko','이 로그인 링크는 만료되었거나 이미 사용되었습니다. 새 링크를 받아 보세요.'),
('AUTH_CALLBACK_LINK_EXPIRED','ru','Эта ссылка для входа устарела или уже использована. Отправьте себе новую.'),
('AUTH_CALLBACK_LINK_EXPIRED','zh','此登录链接已过期或已被使用。请重新发送一个新链接。'),
('AUTH_CALLBACK_NEW_LINK','ar','إرسال رابط جديد'),
('AUTH_CALLBACK_NEW_LINK','en','Send a new link'),
('AUTH_CALLBACK_NEW_LINK','ko','새 링크 보내기'),
('AUTH_CALLBACK_NEW_LINK','ru','Отправить новую ссылку'),
('AUTH_CALLBACK_NEW_LINK','zh','发送新链接')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
