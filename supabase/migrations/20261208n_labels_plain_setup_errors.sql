-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Four lines that named a developer setting or a vendor now say what happened in plain words (OWNER-RULES 30).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('TRADE_JOURNAL_NO_DB_TITLE','ar','تعذّر تحميل اليوميات'),
('TRADE_JOURNAL_NO_DB_TITLE','en','Journal didn''t load'),
('TRADE_JOURNAL_NO_DB_TITLE','ko','일지를 불러오지 못했습니다'),
('TRADE_JOURNAL_NO_DB_TITLE','ru','Журнал не загрузился'),
('TRADE_JOURNAL_NO_DB_TITLE','zh','日志未能加载'),
('TRADE_JOURNAL_NO_DB_MESSAGE','ar','المشكلة من جانبنا. حاول مرة أخرى بعد قليل.'),
('TRADE_JOURNAL_NO_DB_MESSAGE','en','This is on our side. Try again in a moment.'),
('TRADE_JOURNAL_NO_DB_MESSAGE','ko','저희 쪽 문제입니다. 잠시 후 다시 시도하세요.'),
('TRADE_JOURNAL_NO_DB_MESSAGE','ru','Проблема на нашей стороне. Попробуйте ещё раз через минуту.'),
('TRADE_JOURNAL_NO_DB_MESSAGE','zh','这是我们这边的问题。请稍后重试。'),
('LOGIN_ERROR_SUPABASE_NOT_CONFIGURED','ar','تسجيل الدخول غير متاح الآن. حاول مرة أخرى بعد قليل.'),
('LOGIN_ERROR_SUPABASE_NOT_CONFIGURED','en','Sign-in isn''t available right now. Try again in a moment.'),
('LOGIN_ERROR_SUPABASE_NOT_CONFIGURED','ko','지금은 로그인할 수 없습니다. 잠시 후 다시 시도하세요.'),
('LOGIN_ERROR_SUPABASE_NOT_CONFIGURED','ru','Вход сейчас недоступен. Попробуйте ещё раз через минуту.'),
('LOGIN_ERROR_SUPABASE_NOT_CONFIGURED','zh','暂时无法登录。请稍后重试。'),
('LIVE_TRACKING_ERROR_SUPABASE_NOT_CONFIGURED','ar','التتبع المباشر غير متاح الآن. حاول مرة أخرى بعد قليل.'),
('LIVE_TRACKING_ERROR_SUPABASE_NOT_CONFIGURED','en','Live tracking isn''t available right now. Try again in a moment.'),
('LIVE_TRACKING_ERROR_SUPABASE_NOT_CONFIGURED','ko','지금은 실시간 추적을 사용할 수 없습니다. 잠시 후 다시 시도하세요.'),
('LIVE_TRACKING_ERROR_SUPABASE_NOT_CONFIGURED','ru','Отслеживание в реальном времени сейчас недоступно. Попробуйте ещё раз через минуту.'),
('LIVE_TRACKING_ERROR_SUPABASE_NOT_CONFIGURED','zh','实时追踪暂时不可用。请稍后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('TRADE_JOURNAL_NO_DB_TITLE','ar','تعذّر تحميل اليوميات'),
('TRADE_JOURNAL_NO_DB_TITLE','en','Journal didn''t load'),
('TRADE_JOURNAL_NO_DB_TITLE','ko','일지를 불러오지 못했습니다'),
('TRADE_JOURNAL_NO_DB_TITLE','ru','Журнал не загрузился'),
('TRADE_JOURNAL_NO_DB_TITLE','zh','日志未能加载'),
('TRADE_JOURNAL_NO_DB_MESSAGE','ar','المشكلة من جانبنا. حاول مرة أخرى بعد قليل.'),
('TRADE_JOURNAL_NO_DB_MESSAGE','en','This is on our side. Try again in a moment.'),
('TRADE_JOURNAL_NO_DB_MESSAGE','ko','저희 쪽 문제입니다. 잠시 후 다시 시도하세요.'),
('TRADE_JOURNAL_NO_DB_MESSAGE','ru','Проблема на нашей стороне. Попробуйте ещё раз через минуту.'),
('TRADE_JOURNAL_NO_DB_MESSAGE','zh','这是我们这边的问题。请稍后重试。'),
('LOGIN_ERROR_SUPABASE_NOT_CONFIGURED','ar','تسجيل الدخول غير متاح الآن. حاول مرة أخرى بعد قليل.'),
('LOGIN_ERROR_SUPABASE_NOT_CONFIGURED','en','Sign-in isn''t available right now. Try again in a moment.'),
('LOGIN_ERROR_SUPABASE_NOT_CONFIGURED','ko','지금은 로그인할 수 없습니다. 잠시 후 다시 시도하세요.'),
('LOGIN_ERROR_SUPABASE_NOT_CONFIGURED','ru','Вход сейчас недоступен. Попробуйте ещё раз через минуту.'),
('LOGIN_ERROR_SUPABASE_NOT_CONFIGURED','zh','暂时无法登录。请稍后重试。'),
('LIVE_TRACKING_ERROR_SUPABASE_NOT_CONFIGURED','ar','التتبع المباشر غير متاح الآن. حاول مرة أخرى بعد قليل.'),
('LIVE_TRACKING_ERROR_SUPABASE_NOT_CONFIGURED','en','Live tracking isn''t available right now. Try again in a moment.'),
('LIVE_TRACKING_ERROR_SUPABASE_NOT_CONFIGURED','ko','지금은 실시간 추적을 사용할 수 없습니다. 잠시 후 다시 시도하세요.'),
('LIVE_TRACKING_ERROR_SUPABASE_NOT_CONFIGURED','ru','Отслеживание в реальном времени сейчас недоступно. Попробуйте ещё раз через минуту.'),
('LIVE_TRACKING_ERROR_SUPABASE_NOT_CONFIGURED','zh','实时追踪暂时不可用。请稍后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
