-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PM-B60: the Economic calendar's column heads were capitals (TIME, COUNTRY, EVENT, IMPACT) and COUNTRY ran into EVENT on a phone. Sentence case, and the country column is wide enough for its head. New keys (suffix 2); the old ones stay defined and unused. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ECON_CALENDAR_COL_TIME2','ar','الوقت'),
('ECON_CALENDAR_COL_TIME2','en','Time'),
('ECON_CALENDAR_COL_TIME2','ko','시간'),
('ECON_CALENDAR_COL_TIME2','ru','Время'),
('ECON_CALENDAR_COL_TIME2','zh','时间'),
('ECON_CALENDAR_COL_COUNTRY2','ar','الدولة'),
('ECON_CALENDAR_COL_COUNTRY2','en','Country'),
('ECON_CALENDAR_COL_COUNTRY2','ko','국가'),
('ECON_CALENDAR_COL_COUNTRY2','ru','Страна'),
('ECON_CALENDAR_COL_COUNTRY2','zh','国家'),
('ECON_CALENDAR_COL_EVENT2','ar','الحدث'),
('ECON_CALENDAR_COL_EVENT2','en','Event'),
('ECON_CALENDAR_COL_EVENT2','ko','이벤트'),
('ECON_CALENDAR_COL_EVENT2','ru','Событие'),
('ECON_CALENDAR_COL_EVENT2','zh','事件'),
('ECON_CALENDAR_COL_IMPACT2','ar','التأثير'),
('ECON_CALENDAR_COL_IMPACT2','en','Impact'),
('ECON_CALENDAR_COL_IMPACT2','ko','영향'),
('ECON_CALENDAR_COL_IMPACT2','ru','Влияние'),
('ECON_CALENDAR_COL_IMPACT2','zh','影响')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ECON_CALENDAR_COL_TIME2','ar','الوقت'),
('ECON_CALENDAR_COL_TIME2','en','Time'),
('ECON_CALENDAR_COL_TIME2','ko','시간'),
('ECON_CALENDAR_COL_TIME2','ru','Время'),
('ECON_CALENDAR_COL_TIME2','zh','时间'),
('ECON_CALENDAR_COL_COUNTRY2','ar','الدولة'),
('ECON_CALENDAR_COL_COUNTRY2','en','Country'),
('ECON_CALENDAR_COL_COUNTRY2','ko','국가'),
('ECON_CALENDAR_COL_COUNTRY2','ru','Страна'),
('ECON_CALENDAR_COL_COUNTRY2','zh','国家'),
('ECON_CALENDAR_COL_EVENT2','ar','الحدث'),
('ECON_CALENDAR_COL_EVENT2','en','Event'),
('ECON_CALENDAR_COL_EVENT2','ko','이벤트'),
('ECON_CALENDAR_COL_EVENT2','ru','Событие'),
('ECON_CALENDAR_COL_EVENT2','zh','事件'),
('ECON_CALENDAR_COL_IMPACT2','ar','التأثير'),
('ECON_CALENDAR_COL_IMPACT2','en','Impact'),
('ECON_CALENDAR_COL_IMPACT2','ko','영향'),
('ECON_CALENDAR_COL_IMPACT2','ru','Влияние'),
('ECON_CALENDAR_COL_IMPACT2','zh','影响')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
