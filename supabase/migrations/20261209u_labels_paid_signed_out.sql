-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Back from a successful payment while signed out: what to do (142qa2).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('UPGRADE_RETURN_SIGNED_OUT','ar','تم استلام الدفعة. سجّل الدخول أو أنشئ حسابًا بالبريد الإلكتروني الذي دفعت به، وسيُفعَّل Pro تلقائيًا.'),
('UPGRADE_RETURN_SIGNED_OUT','en','Payment received. Sign in or create an account with the email you paid with; Pro unlocks automatically.'),
('UPGRADE_RETURN_SIGNED_OUT','ko','결제를 확인했습니다. 결제에 사용한 이메일로 로그인하거나 계정을 만들면 Pro가 자동으로 활성화됩니다.'),
('UPGRADE_RETURN_SIGNED_OUT','ru','Платёж получен. Войдите или создайте аккаунт с той почтой, с которой платили, и Pro откроется автоматически.'),
('UPGRADE_RETURN_SIGNED_OUT','zh','已收到付款。请用付款时的邮箱登录或注册账户，Pro 会自动解锁。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('UPGRADE_RETURN_SIGNED_OUT','ar','تم استلام الدفعة. سجّل الدخول أو أنشئ حسابًا بالبريد الإلكتروني الذي دفعت به، وسيُفعَّل Pro تلقائيًا.'),
('UPGRADE_RETURN_SIGNED_OUT','en','Payment received. Sign in or create an account with the email you paid with; Pro unlocks automatically.'),
('UPGRADE_RETURN_SIGNED_OUT','ko','결제를 확인했습니다. 결제에 사용한 이메일로 로그인하거나 계정을 만들면 Pro가 자동으로 활성화됩니다.'),
('UPGRADE_RETURN_SIGNED_OUT','ru','Платёж получен. Войдите или создайте аккаунт с той почтой, с которой платили, и Pro откроется автоматически.'),
('UPGRADE_RETURN_SIGNED_OUT','zh','已收到付款。请用付款时的邮箱登录或注册账户，Pro 会自动解锁。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
