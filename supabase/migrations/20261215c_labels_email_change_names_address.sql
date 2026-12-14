-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Settings > Account (PM 2026-12-11, owner-approved picture of #2977): after Change email the confirmation names the typed address and stays true when the address cannot be used. New key; it replaces the sentence of 20261213e and 20261214o (ACCOUNT_EMAIL_CHANGE_SENT2 is no longer read), en ko zh ru ar, held.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ACCOUNT_EMAIL_CHANGE_SENT3','ar','إذا كان بالإمكان استخدام {email}، فقد أرسلنا رابطًا إليه وإشعارًا إلى عنوانك الحالي. يتغيّر بريدك الإلكتروني عند النقر على الرابط.'),
('ACCOUNT_EMAIL_CHANGE_SENT3','en','If {email} can be used, we sent a link to it, and a note to your current address. Your email changes when you click the link.'),
('ACCOUNT_EMAIL_CHANGE_SENT3','ko','{email} 주소를 사용할 수 있다면 해당 주소로 링크를 보냈고, 현재 주소로도 안내를 보냈습니다. 링크를 클릭하면 이메일이 변경됩니다.'),
('ACCOUNT_EMAIL_CHANGE_SENT3','ru','Если адрес {email} можно использовать, мы отправили на него ссылку, а на ваш текущий адрес — уведомление. Почта изменится, когда вы перейдёте по ссылке.'),
('ACCOUNT_EMAIL_CHANGE_SENT3','zh','如果 {email} 可以使用，我们已向该地址发送了链接，并向您当前的地址发送了通知。点击链接后，您的邮箱将更改。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ACCOUNT_EMAIL_CHANGE_SENT3','ar','إذا كان بالإمكان استخدام {email}، فقد أرسلنا رابطًا إليه وإشعارًا إلى عنوانك الحالي. يتغيّر بريدك الإلكتروني عند النقر على الرابط.'),
('ACCOUNT_EMAIL_CHANGE_SENT3','en','If {email} can be used, we sent a link to it, and a note to your current address. Your email changes when you click the link.'),
('ACCOUNT_EMAIL_CHANGE_SENT3','ko','{email} 주소를 사용할 수 있다면 해당 주소로 링크를 보냈고, 현재 주소로도 안내를 보냈습니다. 링크를 클릭하면 이메일이 변경됩니다.'),
('ACCOUNT_EMAIL_CHANGE_SENT3','ru','Если адрес {email} можно использовать, мы отправили на него ссылку, а на ваш текущий адрес — уведомление. Почта изменится, когда вы перейдёте по ссылке.'),
('ACCOUNT_EMAIL_CHANGE_SENT3','zh','如果 {email} 可以使用，我们已向该地址发送了链接，并向您当前的地址发送了通知。点击链接后，您的邮箱将更改。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
