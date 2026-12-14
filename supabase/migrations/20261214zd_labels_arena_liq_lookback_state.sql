-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Arena Liq button when the longer realized look-back (2h to 1M charts) has not arrived or could not be read: it says loading or n/a instead of drawing the 24 h clusters under the Realized label (liquidation hunt, PM 2026-12-11). 3 keys x 5 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('CHART_LIQ_LOADING','ar','جارٍ تحميل سجل التصفيات المنفذة لآخر {days} أيام.'),
('CHART_LIQ_LOADING','en','Loading the {days}-day look-back of realized liquidations.'),
('CHART_LIQ_LOADING','ko','실현된 청산의 {days}일 조회 기간을 불러오는 중입니다.'),
('CHART_LIQ_LOADING','ru','Загружается история реализованных ликвидаций за {days} дн.'),
('CHART_LIQ_LOADING','zh','正在加载已实现爆仓的 {days} 天回溯数据。'),
('CHART_LIQ_UNAVAILABLE','ar','سجل {days} أيام غير متاح الآن، لذا لا تُرسم المستويات المنفذة.'),
('CHART_LIQ_UNAVAILABLE','en','The {days}-day look-back is not available right now, so no realized levels are drawn.'),
('CHART_LIQ_UNAVAILABLE','ko','{days}일 조회 기간을 지금은 불러올 수 없어 실현된 청산 수준을 그리지 않습니다.'),
('CHART_LIQ_UNAVAILABLE','ru','История за {days} дн. сейчас недоступна, поэтому реализованные уровни не рисуются.'),
('CHART_LIQ_UNAVAILABLE','zh','目前无法获取 {days} 天回溯数据，因此不绘制已实现的爆仓价位。'),
('CHART_LIQ_NA','ar','غير متاح'),
('CHART_LIQ_NA','en','n/a'),
('CHART_LIQ_NA','ko','없음'),
('CHART_LIQ_NA','ru','н/д'),
('CHART_LIQ_NA','zh','无数据')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('CHART_LIQ_LOADING','ar','جارٍ تحميل سجل التصفيات المنفذة لآخر {days} أيام.'),
('CHART_LIQ_LOADING','en','Loading the {days}-day look-back of realized liquidations.'),
('CHART_LIQ_LOADING','ko','실현된 청산의 {days}일 조회 기간을 불러오는 중입니다.'),
('CHART_LIQ_LOADING','ru','Загружается история реализованных ликвидаций за {days} дн.'),
('CHART_LIQ_LOADING','zh','正在加载已实现爆仓的 {days} 天回溯数据。'),
('CHART_LIQ_UNAVAILABLE','ar','سجل {days} أيام غير متاح الآن، لذا لا تُرسم المستويات المنفذة.'),
('CHART_LIQ_UNAVAILABLE','en','The {days}-day look-back is not available right now, so no realized levels are drawn.'),
('CHART_LIQ_UNAVAILABLE','ko','{days}일 조회 기간을 지금은 불러올 수 없어 실현된 청산 수준을 그리지 않습니다.'),
('CHART_LIQ_UNAVAILABLE','ru','История за {days} дн. сейчас недоступна, поэтому реализованные уровни не рисуются.'),
('CHART_LIQ_UNAVAILABLE','zh','目前无法获取 {days} 天回溯数据，因此不绘制已实现的爆仓价位。'),
('CHART_LIQ_NA','ar','غير متاح'),
('CHART_LIQ_NA','en','n/a'),
('CHART_LIQ_NA','ko','없음'),
('CHART_LIQ_NA','ru','н/д'),
('CHART_LIQ_NA','zh','无数据')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
