-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Paid but email not confirmed: the email carries a way to get a new confirmation link. Apply after 20261209l.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('EMAIL_WAITING_UNCONFIRMED','ar','استلمنا دفعتك. أكّد هذا البريد الإلكتروني وسيُفعَّل Pro تلقائيًا: افتح الرابط في رسالة التأكيد. لا تجدها؟ {link}.'),
('EMAIL_WAITING_UNCONFIRMED','en','We received your payment. Confirm this email address and Pro unlocks automatically: open the link in our confirmation email. Can''t find it? {link}.'),
('EMAIL_WAITING_UNCONFIRMED','ko','결제를 확인했습니다. 이 이메일 주소를 인증하면 Pro가 자동으로 활성화됩니다. 확인 메일의 링크를 열어 주세요. 메일을 찾을 수 없나요? {link}.'),
('EMAIL_WAITING_UNCONFIRMED','ru','Мы получили ваш платёж. Подтвердите этот адрес, и Pro откроется автоматически: перейдите по ссылке из письма с подтверждением. Не нашли письмо? {link}.'),
('EMAIL_WAITING_UNCONFIRMED','zh','我们已收到您的付款。确认此邮箱后，Pro 将自动解锁：请打开确认邮件中的链接。找不到邮件？{link}。'),
('EMAIL_WAITING_NEW_LINK','ar','احصل على رابط جديد'),
('EMAIL_WAITING_NEW_LINK','en','Get a new link'),
('EMAIL_WAITING_NEW_LINK','ko','새 링크 받기'),
('EMAIL_WAITING_NEW_LINK','ru','Получить новую ссылку'),
('EMAIL_WAITING_NEW_LINK','zh','获取新链接')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('EMAIL_WAITING_UNCONFIRMED','ar','استلمنا دفعتك. أكّد هذا البريد الإلكتروني وسيُفعَّل Pro تلقائيًا: افتح الرابط في رسالة التأكيد. لا تجدها؟ {link}.'),
('EMAIL_WAITING_UNCONFIRMED','en','We received your payment. Confirm this email address and Pro unlocks automatically: open the link in our confirmation email. Can''t find it? {link}.'),
('EMAIL_WAITING_UNCONFIRMED','ko','결제를 확인했습니다. 이 이메일 주소를 인증하면 Pro가 자동으로 활성화됩니다. 확인 메일의 링크를 열어 주세요. 메일을 찾을 수 없나요? {link}.'),
('EMAIL_WAITING_UNCONFIRMED','ru','Мы получили ваш платёж. Подтвердите этот адрес, и Pro откроется автоматически: перейдите по ссылке из письма с подтверждением. Не нашли письмо? {link}.'),
('EMAIL_WAITING_UNCONFIRMED','zh','我们已收到您的付款。确认此邮箱后，Pro 将自动解锁：请打开确认邮件中的链接。找不到邮件？{link}。'),
('EMAIL_WAITING_NEW_LINK','ar','احصل على رابط جديد'),
('EMAIL_WAITING_NEW_LINK','en','Get a new link'),
('EMAIL_WAITING_NEW_LINK','ko','새 링크 받기'),
('EMAIL_WAITING_NEW_LINK','ru','Получить новую ссылку'),
('EMAIL_WAITING_NEW_LINK','zh','获取新链接')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
