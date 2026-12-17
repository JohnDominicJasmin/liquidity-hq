-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The footer of customer emails in the account's own language (142aj). Apply with or after 20261209l.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('EMAIL_FOOTER_PRODUCT','ar','تصلك هذه الرسالة لأن لديك حسابًا في {app}.'),
('EMAIL_FOOTER_PRODUCT','en','You get this because you have a {app} account.'),
('EMAIL_FOOTER_PRODUCT','ko','{app} 계정이 있어 이 이메일을 받으셨습니다.'),
('EMAIL_FOOTER_PRODUCT','ru','Вы получили это письмо, потому что у вас есть аккаунт {app}.'),
('EMAIL_FOOTER_PRODUCT','zh','您收到此邮件是因为您拥有 {app} 账户。'),
('EMAIL_FOOTER_ACCOUNT','ar','هذه الرسالة تخص دفعتك أو حسابك، لذلك تصلك في كل الأحوال.'),
('EMAIL_FOOTER_ACCOUNT','en','This email is about your payment or account, so you get it either way.'),
('EMAIL_FOOTER_ACCOUNT','ko','결제 또는 계정에 관한 이메일이므로 수신 설정과 관계없이 발송됩니다.'),
('EMAIL_FOOTER_ACCOUNT','ru','Это письмо о вашем платеже или аккаунте, поэтому оно приходит в любом случае.'),
('EMAIL_FOOTER_ACCOUNT','zh','此邮件与您的付款或账户有关，因此无论如何都会发送给您。'),
('EMAIL_FOOTER_UNSUBSCRIBE','ar','إلغاء الاشتراك في رسائل المنتج'),
('EMAIL_FOOTER_UNSUBSCRIBE','en','Unsubscribe from product emails'),
('EMAIL_FOOTER_UNSUBSCRIBE','ko','제품 이메일 수신 거부'),
('EMAIL_FOOTER_UNSUBSCRIBE','ru','Отписаться от писем о продукте'),
('EMAIL_FOOTER_UNSUBSCRIBE','zh','退订产品邮件')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('EMAIL_FOOTER_PRODUCT','ar','تصلك هذه الرسالة لأن لديك حسابًا في {app}.'),
('EMAIL_FOOTER_PRODUCT','en','You get this because you have a {app} account.'),
('EMAIL_FOOTER_PRODUCT','ko','{app} 계정이 있어 이 이메일을 받으셨습니다.'),
('EMAIL_FOOTER_PRODUCT','ru','Вы получили это письмо, потому что у вас есть аккаунт {app}.'),
('EMAIL_FOOTER_PRODUCT','zh','您收到此邮件是因为您拥有 {app} 账户。'),
('EMAIL_FOOTER_ACCOUNT','ar','هذه الرسالة تخص دفعتك أو حسابك، لذلك تصلك في كل الأحوال.'),
('EMAIL_FOOTER_ACCOUNT','en','This email is about your payment or account, so you get it either way.'),
('EMAIL_FOOTER_ACCOUNT','ko','결제 또는 계정에 관한 이메일이므로 수신 설정과 관계없이 발송됩니다.'),
('EMAIL_FOOTER_ACCOUNT','ru','Это письмо о вашем платеже или аккаунте, поэтому оно приходит в любом случае.'),
('EMAIL_FOOTER_ACCOUNT','zh','此邮件与您的付款或账户有关，因此无论如何都会发送给您。'),
('EMAIL_FOOTER_UNSUBSCRIBE','ar','إلغاء الاشتراك في رسائل المنتج'),
('EMAIL_FOOTER_UNSUBSCRIBE','en','Unsubscribe from product emails'),
('EMAIL_FOOTER_UNSUBSCRIBE','ko','제품 이메일 수신 거부'),
('EMAIL_FOOTER_UNSUBSCRIBE','ru','Отписаться от писем о продукте'),
('EMAIL_FOOTER_UNSUBSCRIBE','zh','退订产品邮件')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
