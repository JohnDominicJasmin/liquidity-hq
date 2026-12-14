-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- 142ge, 142gf, 142gg: a page that could not load says so in a plain sentence with Try again. ECON_CALENDAR_LOAD_ERROR is reworded (it says the page retries by itself); the other two are new.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LIVE_TRACKING_ERROR_PLAIN','ar','تعذّر تحميل التتبع المباشر.'),
('LIVE_TRACKING_ERROR_PLAIN','en','Live tracking could not load.'),
('LIVE_TRACKING_ERROR_PLAIN','ko','실시간 추적을 불러오지 못했습니다.'),
('LIVE_TRACKING_ERROR_PLAIN','ru','Не удалось загрузить живое отслеживание.'),
('LIVE_TRACKING_ERROR_PLAIN','zh','实时追踪未能加载。'),
('ECON_CALENDAR_LOAD_ERROR','ar','تعذّر تحميل التقويم. يعيد المحاولة تلقائيًا.'),
('ECON_CALENDAR_LOAD_ERROR','en','The calendar could not load. It tries again by itself.'),
('ECON_CALENDAR_LOAD_ERROR','ko','캘린더를 불러오지 못했습니다. 자동으로 다시 시도합니다.'),
('ECON_CALENDAR_LOAD_ERROR','ru','Не удалось загрузить календарь. Он пробует снова сам.'),
('ECON_CALENDAR_LOAD_ERROR','zh','日历未能加载。它会自动重试。'),
('CORRELATION_LOAD_FAILED','ar','تعذّر تحميل الارتباطات. تعيد المحاولة تلقائيًا.'),
('CORRELATION_LOAD_FAILED','en','Correlations could not load. They try again by themselves.'),
('CORRELATION_LOAD_FAILED','ko','상관관계를 불러오지 못했습니다. 자동으로 다시 시도합니다.'),
('CORRELATION_LOAD_FAILED','ru','Не удалось загрузить корреляции. Они пробуют снова сами.'),
('CORRELATION_LOAD_FAILED','zh','相关性未能加载。它们会自动重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LIVE_TRACKING_ERROR_PLAIN','ar','تعذّر تحميل التتبع المباشر.'),
('LIVE_TRACKING_ERROR_PLAIN','en','Live tracking could not load.'),
('LIVE_TRACKING_ERROR_PLAIN','ko','실시간 추적을 불러오지 못했습니다.'),
('LIVE_TRACKING_ERROR_PLAIN','ru','Не удалось загрузить живое отслеживание.'),
('LIVE_TRACKING_ERROR_PLAIN','zh','实时追踪未能加载。'),
('ECON_CALENDAR_LOAD_ERROR','ar','تعذّر تحميل التقويم. يعيد المحاولة تلقائيًا.'),
('ECON_CALENDAR_LOAD_ERROR','en','The calendar could not load. It tries again by itself.'),
('ECON_CALENDAR_LOAD_ERROR','ko','캘린더를 불러오지 못했습니다. 자동으로 다시 시도합니다.'),
('ECON_CALENDAR_LOAD_ERROR','ru','Не удалось загрузить календарь. Он пробует снова сам.'),
('ECON_CALENDAR_LOAD_ERROR','zh','日历未能加载。它会自动重试。'),
('CORRELATION_LOAD_FAILED','ar','تعذّر تحميل الارتباطات. تعيد المحاولة تلقائيًا.'),
('CORRELATION_LOAD_FAILED','en','Correlations could not load. They try again by themselves.'),
('CORRELATION_LOAD_FAILED','ko','상관관계를 불러오지 못했습니다. 자동으로 다시 시도합니다.'),
('CORRELATION_LOAD_FAILED','ru','Не удалось загрузить корреляции. Они пробуют снова сами.'),
('CORRELATION_LOAD_FAILED','zh','相关性未能加载。它们会自动重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
