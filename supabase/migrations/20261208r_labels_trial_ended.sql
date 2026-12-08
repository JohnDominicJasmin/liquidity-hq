-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The one-time notice after the Pro trial ends.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('TRIAL_ENDED_NOTICE','ar','انتهت تجربة Pro. حسابك الآن على الخطة المجانية، لذلك بعض الميزات مقفلة من جديد.'),
('TRIAL_ENDED_NOTICE','en','Your Pro trial has ended. Your account is on the Free plan, so some features are locked again.'),
('TRIAL_ENDED_NOTICE','ko','Pro 체험이 끝났습니다. 계정이 무료 요금제로 전환되어 일부 기능이 다시 잠깁니다.'),
('TRIAL_ENDED_NOTICE','ru','Пробный период Pro закончился. Ваш аккаунт на бесплатном плане, поэтому часть функций снова закрыта.'),
('TRIAL_ENDED_NOTICE','zh','Pro 试用已结束。您的账户现为免费版，部分功能已再次锁定。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('TRIAL_ENDED_NOTICE','ar','انتهت تجربة Pro. حسابك الآن على الخطة المجانية، لذلك بعض الميزات مقفلة من جديد.'),
('TRIAL_ENDED_NOTICE','en','Your Pro trial has ended. Your account is on the Free plan, so some features are locked again.'),
('TRIAL_ENDED_NOTICE','ko','Pro 체험이 끝났습니다. 계정이 무료 요금제로 전환되어 일부 기능이 다시 잠깁니다.'),
('TRIAL_ENDED_NOTICE','ru','Пробный период Pro закончился. Ваш аккаунт на бесплатном плане, поэтому часть функций снова закрыта.'),
('TRIAL_ENDED_NOTICE','zh','Pro 试用已结束。您的账户现为免费版，部分功能已再次锁定。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
