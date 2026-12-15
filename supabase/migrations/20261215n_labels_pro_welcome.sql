-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The screen after a purchase (PR #3095, page 3, owner 2026-12-14). New keys.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('UPGRADE_WELCOME_TITLE','ar','مرحبًا بك في Pro'),
('UPGRADE_WELCOME_TITLE','en','Welcome to Pro'),
('UPGRADE_WELCOME_TITLE','ko','Pro에 오신 것을 환영합니다'),
('UPGRADE_WELCOME_TITLE','ru','Добро пожаловать в Pro'),
('UPGRADE_WELCOME_TITLE','zh','欢迎使用 Pro'),
('UPGRADE_WELCOME_SUB','ar','تمت عملية الدفع. كل شيء متاح الآن.'),
('UPGRADE_WELCOME_SUB','en','Your payment went through. Everything is unlocked.'),
('UPGRADE_WELCOME_SUB','ko','결제가 완료되었습니다. 모든 기능이 열렸습니다.'),
('UPGRADE_WELCOME_SUB','ru','Оплата прошла. Всё открыто.'),
('UPGRADE_WELCOME_SUB','zh','付款成功。全部功能已解锁。'),
('UPGRADE_WELCOME_UNLOCKED','ar','ما أصبح متاحًا لك الآن'),
('UPGRADE_WELCOME_UNLOCKED','en','What you just unlocked'),
('UPGRADE_WELCOME_UNLOCKED','ko','방금 열린 기능'),
('UPGRADE_WELCOME_UNLOCKED','ru','Что теперь доступно'),
('UPGRADE_WELCOME_UNLOCKED','zh','你刚刚解锁的功能'),
('UPGRADE_WELCOME_ARENA','ar','افتح Arena'),
('UPGRADE_WELCOME_ARENA','en','Open the Arena'),
('UPGRADE_WELCOME_ARENA','ko','Arena 열기'),
('UPGRADE_WELCOME_ARENA','ru','Открыть Arena'),
('UPGRADE_WELCOME_ARENA','zh','打开 Arena'),
('UPGRADE_WELCOME_ALERTS','ar','إعداد التنبيهات'),
('UPGRADE_WELCOME_ALERTS','en','Set up alerts'),
('UPGRADE_WELCOME_ALERTS','ko','알림 설정'),
('UPGRADE_WELCOME_ALERTS','ru','Настроить уведомления'),
('UPGRADE_WELCOME_ALERTS','zh','设置提醒')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('UPGRADE_WELCOME_TITLE','ar','مرحبًا بك في Pro'),
('UPGRADE_WELCOME_TITLE','en','Welcome to Pro'),
('UPGRADE_WELCOME_TITLE','ko','Pro에 오신 것을 환영합니다'),
('UPGRADE_WELCOME_TITLE','ru','Добро пожаловать в Pro'),
('UPGRADE_WELCOME_TITLE','zh','欢迎使用 Pro'),
('UPGRADE_WELCOME_SUB','ar','تمت عملية الدفع. كل شيء متاح الآن.'),
('UPGRADE_WELCOME_SUB','en','Your payment went through. Everything is unlocked.'),
('UPGRADE_WELCOME_SUB','ko','결제가 완료되었습니다. 모든 기능이 열렸습니다.'),
('UPGRADE_WELCOME_SUB','ru','Оплата прошла. Всё открыто.'),
('UPGRADE_WELCOME_SUB','zh','付款成功。全部功能已解锁。'),
('UPGRADE_WELCOME_UNLOCKED','ar','ما أصبح متاحًا لك الآن'),
('UPGRADE_WELCOME_UNLOCKED','en','What you just unlocked'),
('UPGRADE_WELCOME_UNLOCKED','ko','방금 열린 기능'),
('UPGRADE_WELCOME_UNLOCKED','ru','Что теперь доступно'),
('UPGRADE_WELCOME_UNLOCKED','zh','你刚刚解锁的功能'),
('UPGRADE_WELCOME_ARENA','ar','افتح Arena'),
('UPGRADE_WELCOME_ARENA','en','Open the Arena'),
('UPGRADE_WELCOME_ARENA','ko','Arena 열기'),
('UPGRADE_WELCOME_ARENA','ru','Открыть Arena'),
('UPGRADE_WELCOME_ARENA','zh','打开 Arena'),
('UPGRADE_WELCOME_ALERTS','ar','إعداد التنبيهات'),
('UPGRADE_WELCOME_ALERTS','en','Set up alerts'),
('UPGRADE_WELCOME_ALERTS','ko','알림 설정'),
('UPGRADE_WELCOME_ALERTS','ru','Настроить уведомления'),
('UPGRADE_WELCOME_ALERTS','zh','设置提醒')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
