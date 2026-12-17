-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- 142qd6: the magic-link "Check your inbox" screen can send the link again. The failure line reuses LOGIN_RESEND_CONFIRM_FAILED.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LOGIN_RESEND_LINK_BUTTON','ar','إرسال مرة أخرى'),
('LOGIN_RESEND_LINK_BUTTON','en','Send again'),
('LOGIN_RESEND_LINK_BUTTON','ko','다시 보내기'),
('LOGIN_RESEND_LINK_BUTTON','ru','Отправить ещё раз'),
('LOGIN_RESEND_LINK_BUTTON','zh','再次发送'),
('LOGIN_RESEND_LINK_SENT','ar','تم إرسال الرابط مرة أخرى. تحقق من بريدك.'),
('LOGIN_RESEND_LINK_SENT','en','Link sent again. Check your inbox.'),
('LOGIN_RESEND_LINK_SENT','ko','링크를 다시 보냈습니다. 받은편지함을 확인하세요.'),
('LOGIN_RESEND_LINK_SENT','ru','Ссылка отправлена ещё раз. Проверьте почту.'),
('LOGIN_RESEND_LINK_SENT','zh','链接已重新发送。请查看收件箱。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LOGIN_RESEND_LINK_BUTTON','ar','إرسال مرة أخرى'),
('LOGIN_RESEND_LINK_BUTTON','en','Send again'),
('LOGIN_RESEND_LINK_BUTTON','ko','다시 보내기'),
('LOGIN_RESEND_LINK_BUTTON','ru','Отправить ещё раз'),
('LOGIN_RESEND_LINK_BUTTON','zh','再次发送'),
('LOGIN_RESEND_LINK_SENT','ar','تم إرسال الرابط مرة أخرى. تحقق من بريدك.'),
('LOGIN_RESEND_LINK_SENT','en','Link sent again. Check your inbox.'),
('LOGIN_RESEND_LINK_SENT','ko','링크를 다시 보냈습니다. 받은편지함을 확인하세요.'),
('LOGIN_RESEND_LINK_SENT','ru','Ссылка отправлена ещё раз. Проверьте почту.'),
('LOGIN_RESEND_LINK_SENT','zh','链接已重新发送。请查看收件箱。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
