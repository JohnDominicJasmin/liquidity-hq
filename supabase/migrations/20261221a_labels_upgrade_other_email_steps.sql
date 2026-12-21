-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Upgrade page, a signed-in buyer whose payment has not unlocked Pro after the wait (142y, #2962): the line used to say "email support and we will match it"; it now tells the in-app way (change this account's email to the one paid with, in Settings, and confirm it). 1 key x 5 languages. AI-drafted ko/zh/ru/ar, not read by a native speaker.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('UPGRADE_PURCHASE_PENDING_LATE','ar','الأمر يستغرق وقتًا أطول من المعتاد. إذا دفعت ببريد إلكتروني آخر، فغيّر بريد هذا الحساب إلى ذلك البريد في الإعدادات وأكّده. سيُفعَّل Pro بعدها تلقائيًا.'),
('UPGRADE_PURCHASE_PENDING_LATE','en','It is taking longer than usual. If you paid with another email address, change this account''s email to that one in Settings and confirm it. Pro then switches on by itself.'),
('UPGRADE_PURCHASE_PENDING_LATE','ko','평소보다 오래 걸리고 있습니다. 다른 이메일 주소로 결제하셨다면 설정에서 이 계정의 이메일을 그 주소로 바꾸고 확인해 주세요. 그러면 Pro가 자동으로 켜집니다.'),
('UPGRADE_PURCHASE_PENDING_LATE','ru','Это занимает больше времени, чем обычно. Если вы платили с другого адреса электронной почты, измените в настройках почту этого аккаунта на этот адрес и подтвердите её. После этого Pro включится автоматически.'),
('UPGRADE_PURCHASE_PENDING_LATE','zh','比平时花的时间更长。如果您用另一个邮箱付款，请在设置中把本账户的邮箱改为该邮箱并确认。之后 Pro 会自动开通。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('UPGRADE_PURCHASE_PENDING_LATE','ar','الأمر يستغرق وقتًا أطول من المعتاد. إذا دفعت ببريد إلكتروني آخر، فغيّر بريد هذا الحساب إلى ذلك البريد في الإعدادات وأكّده. سيُفعَّل Pro بعدها تلقائيًا.'),
('UPGRADE_PURCHASE_PENDING_LATE','en','It is taking longer than usual. If you paid with another email address, change this account''s email to that one in Settings and confirm it. Pro then switches on by itself.'),
('UPGRADE_PURCHASE_PENDING_LATE','ko','평소보다 오래 걸리고 있습니다. 다른 이메일 주소로 결제하셨다면 설정에서 이 계정의 이메일을 그 주소로 바꾸고 확인해 주세요. 그러면 Pro가 자동으로 켜집니다.'),
('UPGRADE_PURCHASE_PENDING_LATE','ru','Это занимает больше времени, чем обычно. Если вы платили с другого адреса электронной почты, измените в настройках почту этого аккаунта на этот адрес и подтвердите её. После этого Pro включится автоматически.'),
('UPGRADE_PURCHASE_PENDING_LATE','zh','比平时花的时间更长。如果您用另一个邮箱付款，请在设置中把本账户的邮箱改为该邮箱并确认。之后 Pro 会自动开通。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
