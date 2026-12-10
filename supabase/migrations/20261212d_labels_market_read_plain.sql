-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PM-B55: the Dashboard market read showed 'Weekday effect  Wednesday  10/15' (10 of what?) and a control 'Use a different funding source' (it lets you set the funding reading by hand). The day tile now says '10 of 15 points' and the control says what it does. New keys (suffix 2 where a key was reworded); the old ones stay defined and unused. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('MARKET_READ_TXT_DAY_POINTS','ar','{n} من 15 نقطة'),
('MARKET_READ_TXT_DAY_POINTS','en','{n} of 15 points'),
('MARKET_READ_TXT_DAY_POINTS','ko','15점 중 {n}점'),
('MARKET_READ_TXT_DAY_POINTS','ru','{n} из 15 баллов'),
('MARKET_READ_TXT_DAY_POINTS','zh','{n}/15 分'),
('MARKET_READ_OVERRIDE_DEFAULT2','ar','اضبط قراءة التمويل بنفسك'),
('MARKET_READ_OVERRIDE_DEFAULT2','en','Set the funding reading yourself'),
('MARKET_READ_OVERRIDE_DEFAULT2','ko','펀딩 값을 직접 설정'),
('MARKET_READ_OVERRIDE_DEFAULT2','ru','Задать значение фандинга вручную'),
('MARKET_READ_OVERRIDE_DEFAULT2','zh','手动设置资金费率读数')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('MARKET_READ_TXT_DAY_POINTS','ar','{n} من 15 نقطة'),
('MARKET_READ_TXT_DAY_POINTS','en','{n} of 15 points'),
('MARKET_READ_TXT_DAY_POINTS','ko','15점 중 {n}점'),
('MARKET_READ_TXT_DAY_POINTS','ru','{n} из 15 баллов'),
('MARKET_READ_TXT_DAY_POINTS','zh','{n}/15 分'),
('MARKET_READ_OVERRIDE_DEFAULT2','ar','اضبط قراءة التمويل بنفسك'),
('MARKET_READ_OVERRIDE_DEFAULT2','en','Set the funding reading yourself'),
('MARKET_READ_OVERRIDE_DEFAULT2','ko','펀딩 값을 직접 설정'),
('MARKET_READ_OVERRIDE_DEFAULT2','ru','Задать значение фандинга вручную'),
('MARKET_READ_OVERRIDE_DEFAULT2','zh','手动设置资金费率读数')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
