-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The one-time notice after the Pro trial ends.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('TRIAL_ENDED_NOTICE','ar','انتهت تجربة Pro. أنت الآن على Free.'),
('TRIAL_ENDED_NOTICE','en','Pro trial ended. You''re on Free.'),
('TRIAL_ENDED_NOTICE','ko','Pro 체험이 끝났습니다. 지금은 Free입니다.'),
('TRIAL_ENDED_NOTICE','ru','Пробный период Pro закончился. Вы на тарифе Free.'),
('TRIAL_ENDED_NOTICE','zh','Pro 试用已结束。您现在使用 Free。'),
('TRIAL_ENDED_UPGRADE','ar','ترقية'),
('TRIAL_ENDED_UPGRADE','en','Upgrade'),
('TRIAL_ENDED_UPGRADE','ko','업그레이드'),
('TRIAL_ENDED_UPGRADE','ru','Улучшить'),
('TRIAL_ENDED_UPGRADE','zh','升级')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('TRIAL_ENDED_NOTICE','ar','انتهت تجربة Pro. أنت الآن على Free.'),
('TRIAL_ENDED_NOTICE','en','Pro trial ended. You''re on Free.'),
('TRIAL_ENDED_NOTICE','ko','Pro 체험이 끝났습니다. 지금은 Free입니다.'),
('TRIAL_ENDED_NOTICE','ru','Пробный период Pro закончился. Вы на тарифе Free.'),
('TRIAL_ENDED_NOTICE','zh','Pro 试用已结束。您现在使用 Free。'),
('TRIAL_ENDED_UPGRADE','ar','ترقية'),
('TRIAL_ENDED_UPGRADE','en','Upgrade'),
('TRIAL_ENDED_UPGRADE','ko','업그레이드'),
('TRIAL_ENDED_UPGRADE','ru','Улучшить'),
('TRIAL_ENDED_UPGRADE','zh','升级')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
