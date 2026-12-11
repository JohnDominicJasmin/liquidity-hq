-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- #2998 (PM 2026-12-12): when the held space of a data block (the Macro strip, the funding Regime Overview) ends with no data, the block keeps its height and says so inside it. New key, en ko zh ru ar, held.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('HOLD_NO_DATA_NOW','ar','لا توجد بيانات الآن'),
('HOLD_NO_DATA_NOW','en','No data right now'),
('HOLD_NO_DATA_NOW','ko','지금은 데이터가 없습니다'),
('HOLD_NO_DATA_NOW','ru','Сейчас нет данных'),
('HOLD_NO_DATA_NOW','zh','暂时没有数据')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('HOLD_NO_DATA_NOW','ar','لا توجد بيانات الآن'),
('HOLD_NO_DATA_NOW','en','No data right now'),
('HOLD_NO_DATA_NOW','ko','지금은 데이터가 없습니다'),
('HOLD_NO_DATA_NOW','ru','Сейчас нет данных'),
('HOLD_NO_DATA_NOW','zh','暂时没有数据')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
