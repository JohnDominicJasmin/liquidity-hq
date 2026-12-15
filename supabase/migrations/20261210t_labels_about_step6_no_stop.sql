-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- 142hc: the sixth About step name has no full stop, like the other five (it is a link now, #3074). Only the stop is removed.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ABOUT_STEP6_BOLD','ar','سجّل الصفقة'),
('ABOUT_STEP6_BOLD','en','Log the trade'),
('ABOUT_STEP6_BOLD','ko','매매일지 기록하기'),
('ABOUT_STEP6_BOLD','ru','Запишите сделку'),
('ABOUT_STEP6_BOLD','zh','记录交易')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ABOUT_STEP6_BOLD','ar','سجّل الصفقة'),
('ABOUT_STEP6_BOLD','en','Log the trade'),
('ABOUT_STEP6_BOLD','ko','매매일지 기록하기'),
('ABOUT_STEP6_BOLD','ru','Запишите сделку'),
('ABOUT_STEP6_BOLD','zh','记录交易')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
