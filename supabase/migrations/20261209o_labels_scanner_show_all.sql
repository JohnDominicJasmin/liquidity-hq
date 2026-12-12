-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Scanner: the empty "strong only" result offers the way out (142ax).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('SETUP_SCANNER_SHOW_ALL','ar','عرض كل الإعدادات'),
('SETUP_SCANNER_SHOW_ALL','en','Show all setups'),
('SETUP_SCANNER_SHOW_ALL','ko','모든 셋업 보기'),
('SETUP_SCANNER_SHOW_ALL','ru','Показать все сетапы'),
('SETUP_SCANNER_SHOW_ALL','zh','显示全部形态'),
('SETUP_SCANNER_NO_MATCH_STRONG','ar','لا توجد إعدادات قوية الآن.'),
('SETUP_SCANNER_NO_MATCH_STRONG','en','No strong setups right now.'),
('SETUP_SCANNER_NO_MATCH_STRONG','ko','지금은 강한 셋업이 없습니다.'),
('SETUP_SCANNER_NO_MATCH_STRONG','ru','Сильных сетапов сейчас нет.'),
('SETUP_SCANNER_NO_MATCH_STRONG','zh','目前没有强势形态。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('SETUP_SCANNER_SHOW_ALL','ar','عرض كل الإعدادات'),
('SETUP_SCANNER_SHOW_ALL','en','Show all setups'),
('SETUP_SCANNER_SHOW_ALL','ko','모든 셋업 보기'),
('SETUP_SCANNER_SHOW_ALL','ru','Показать все сетапы'),
('SETUP_SCANNER_SHOW_ALL','zh','显示全部形态'),
('SETUP_SCANNER_NO_MATCH_STRONG','ar','لا توجد إعدادات قوية الآن.'),
('SETUP_SCANNER_NO_MATCH_STRONG','en','No strong setups right now.'),
('SETUP_SCANNER_NO_MATCH_STRONG','ko','지금은 강한 셋업이 없습니다.'),
('SETUP_SCANNER_NO_MATCH_STRONG','ru','Сильных сетапов сейчас нет.'),
('SETUP_SCANNER_NO_MATCH_STRONG','zh','目前没有强势形态。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
