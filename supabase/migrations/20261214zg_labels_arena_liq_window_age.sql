-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- DRAFT: the Arena Liq button's tooltip says the realized look-back (24 hours or the last N days), the $10K floor and when the stored read happened (liquidation hunt, PM 2026-12-11). 3 keys x 5 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('CHART_LIQ_WINDOW_24H','ar','تغطي المستويات المنفذة آخر 24 ساعة، التصفيات بقيمة 10 آلاف دولار أو أكثر.'),
('CHART_LIQ_WINDOW_24H','en','Realized levels cover the last 24 hours, liquidations of $10K or more.'),
('CHART_LIQ_WINDOW_24H','ko','실현된 수준은 최근 24시간, $10K 이상의 청산입니다.'),
('CHART_LIQ_WINDOW_24H','ru','Реализованные уровни охватывают последние 24 часа, ликвидации от $10K.'),
('CHART_LIQ_WINDOW_24H','zh','已实现价位涵盖最近 24 小时、金额不小于 $10K 的爆仓。'),
('CHART_LIQ_WINDOW_DAYS','ar','تغطي المستويات المنفذة آخر {days} أيام، التصفيات بقيمة 10 آلاف دولار أو أكثر.'),
('CHART_LIQ_WINDOW_DAYS','en','Realized levels cover the last {days} days, liquidations of $10K or more.'),
('CHART_LIQ_WINDOW_DAYS','ko','실현된 수준은 최근 {days}일, $10K 이상의 청산입니다.'),
('CHART_LIQ_WINDOW_DAYS','ru','Реализованные уровни охватывают последние {days} дн., ликвидации от $10K.'),
('CHART_LIQ_WINDOW_DAYS','zh','已实现价位涵盖最近 {days} 天、金额不小于 $10K 的爆仓。'),
('CHART_LIQ_READ_AT','ar','قُرئ في {time}.'),
('CHART_LIQ_READ_AT','en','Read at {time}.'),
('CHART_LIQ_READ_AT','ko','조회 시각 {time}.'),
('CHART_LIQ_READ_AT','ru','Прочитано в {time}.'),
('CHART_LIQ_READ_AT','zh','读取于 {time}。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('CHART_LIQ_WINDOW_24H','ar','تغطي المستويات المنفذة آخر 24 ساعة، التصفيات بقيمة 10 آلاف دولار أو أكثر.'),
('CHART_LIQ_WINDOW_24H','en','Realized levels cover the last 24 hours, liquidations of $10K or more.'),
('CHART_LIQ_WINDOW_24H','ko','실현된 수준은 최근 24시간, $10K 이상의 청산입니다.'),
('CHART_LIQ_WINDOW_24H','ru','Реализованные уровни охватывают последние 24 часа, ликвидации от $10K.'),
('CHART_LIQ_WINDOW_24H','zh','已实现价位涵盖最近 24 小时、金额不小于 $10K 的爆仓。'),
('CHART_LIQ_WINDOW_DAYS','ar','تغطي المستويات المنفذة آخر {days} أيام، التصفيات بقيمة 10 آلاف دولار أو أكثر.'),
('CHART_LIQ_WINDOW_DAYS','en','Realized levels cover the last {days} days, liquidations of $10K or more.'),
('CHART_LIQ_WINDOW_DAYS','ko','실현된 수준은 최근 {days}일, $10K 이상의 청산입니다.'),
('CHART_LIQ_WINDOW_DAYS','ru','Реализованные уровни охватывают последние {days} дн., ликвидации от $10K.'),
('CHART_LIQ_WINDOW_DAYS','zh','已实现价位涵盖最近 {days} 天、金额不小于 $10K 的爆仓。'),
('CHART_LIQ_READ_AT','ar','قُرئ في {time}.'),
('CHART_LIQ_READ_AT','en','Read at {time}.'),
('CHART_LIQ_READ_AT','ko','조회 시각 {time}.'),
('CHART_LIQ_READ_AT','ru','Прочитано в {time}.'),
('CHART_LIQ_READ_AT','zh','读取于 {time}。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
