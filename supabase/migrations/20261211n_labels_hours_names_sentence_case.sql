-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Bounty PM-B20 (#1185): the five window names on Best Hours in sentence case (LOW VOLUME is now Low volume). New keys; the old *_BADGE keys stay defined and unused. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('HOURS_WIN_GOD_BADGE2','ar','حجم تداول منخفض'),
('HOURS_WIN_GOD_BADGE2','en','Low volume'),
('HOURS_WIN_GOD_BADGE2','ko','낮은 거래량'),
('HOURS_WIN_GOD_BADGE2','ru','Низкий объём'),
('HOURS_WIN_GOD_BADGE2','zh','低成交量'),
('HOURS_WIN_PRIME_BADGE2','ar','نيويورك بعد الظهر'),
('HOURS_WIN_PRIME_BADGE2','en','New York afternoon'),
('HOURS_WIN_PRIME_BADGE2','ko','뉴욕 오후'),
('HOURS_WIN_PRIME_BADGE2','ru','Нью-Йорк, день'),
('HOURS_WIN_PRIME_BADGE2','zh','纽约下午盘'),
('HOURS_WIN_MON_EVE_BADGE2','ar','مساء الاثنين'),
('HOURS_WIN_MON_EVE_BADGE2','en','Monday evening'),
('HOURS_WIN_MON_EVE_BADGE2','ko','월요일 저녁'),
('HOURS_WIN_MON_EVE_BADGE2','ru','Вечер понедельника'),
('HOURS_WIN_MON_EVE_BADGE2','zh','周一晚间'),
('HOURS_WIN_LONDON_BADGE2','ar','افتتاح لندن'),
('HOURS_WIN_LONDON_BADGE2','en','London open'),
('HOURS_WIN_LONDON_BADGE2','ko','런던 오픈'),
('HOURS_WIN_LONDON_BADGE2','ru','Открытие Лондона'),
('HOURS_WIN_LONDON_BADGE2','zh','伦敦开盘'),
('HOURS_WIN_DEAD_BADGE2','ar','ساعات هادئة'),
('HOURS_WIN_DEAD_BADGE2','en','Quiet hours'),
('HOURS_WIN_DEAD_BADGE2','ko','조용한 시간'),
('HOURS_WIN_DEAD_BADGE2','ru','Тихие часы'),
('HOURS_WIN_DEAD_BADGE2','zh','清淡时段')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('HOURS_WIN_GOD_BADGE2','ar','حجم تداول منخفض'),
('HOURS_WIN_GOD_BADGE2','en','Low volume'),
('HOURS_WIN_GOD_BADGE2','ko','낮은 거래량'),
('HOURS_WIN_GOD_BADGE2','ru','Низкий объём'),
('HOURS_WIN_GOD_BADGE2','zh','低成交量'),
('HOURS_WIN_PRIME_BADGE2','ar','نيويورك بعد الظهر'),
('HOURS_WIN_PRIME_BADGE2','en','New York afternoon'),
('HOURS_WIN_PRIME_BADGE2','ko','뉴욕 오후'),
('HOURS_WIN_PRIME_BADGE2','ru','Нью-Йорк, день'),
('HOURS_WIN_PRIME_BADGE2','zh','纽约下午盘'),
('HOURS_WIN_MON_EVE_BADGE2','ar','مساء الاثنين'),
('HOURS_WIN_MON_EVE_BADGE2','en','Monday evening'),
('HOURS_WIN_MON_EVE_BADGE2','ko','월요일 저녁'),
('HOURS_WIN_MON_EVE_BADGE2','ru','Вечер понедельника'),
('HOURS_WIN_MON_EVE_BADGE2','zh','周一晚间'),
('HOURS_WIN_LONDON_BADGE2','ar','افتتاح لندن'),
('HOURS_WIN_LONDON_BADGE2','en','London open'),
('HOURS_WIN_LONDON_BADGE2','ko','런던 오픈'),
('HOURS_WIN_LONDON_BADGE2','ru','Открытие Лондона'),
('HOURS_WIN_LONDON_BADGE2','zh','伦敦开盘'),
('HOURS_WIN_DEAD_BADGE2','ar','ساعات هادئة'),
('HOURS_WIN_DEAD_BADGE2','en','Quiet hours'),
('HOURS_WIN_DEAD_BADGE2','ko','조용한 시간'),
('HOURS_WIN_DEAD_BADGE2','ru','Тихие часы'),
('HOURS_WIN_DEAD_BADGE2','zh','清淡时段')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
