-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PM 2026-12-10 (math hunt #1651, F14 and F15). New key MARKET_READ_TXT_NOT_AVAILABLE: a smart-money reading with no input says Not available, never Neutral.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('MARKET_READ_TXT_NOT_AVAILABLE','ar','غير متاح'),
('MARKET_READ_TXT_NOT_AVAILABLE','en','Not available'),
('MARKET_READ_TXT_NOT_AVAILABLE','ko','사용 불가'),
('MARKET_READ_TXT_NOT_AVAILABLE','ru','Нет данных'),
('MARKET_READ_TXT_NOT_AVAILABLE','zh','暂无')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('MARKET_READ_TXT_NOT_AVAILABLE','ar','غير متاح'),
('MARKET_READ_TXT_NOT_AVAILABLE','en','Not available'),
('MARKET_READ_TXT_NOT_AVAILABLE','ko','사용 불가'),
('MARKET_READ_TXT_NOT_AVAILABLE','ru','Нет данных'),
('MARKET_READ_TXT_NOT_AVAILABLE','zh','暂无')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
