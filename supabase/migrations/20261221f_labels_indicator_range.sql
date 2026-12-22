-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Edit settings box says the range when a typed number is outside it ("Use a number from 2 to 400"), and says once when a saved number was out of range and went back to its default. 2 keys x 5 languages. ko/zh/ru/ar are AI-drafted and not read by a native speaker.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('STRATEGY_PARAM_RANGE_HINT','en','Use a number from {min} to {max}'),
('STRATEGY_PARAM_RANGE_HINT','ko','{min}에서 {max} 사이의 숫자를 입력하세요'),
('STRATEGY_PARAM_RANGE_HINT','zh','请输入 {min} 到 {max} 之间的数字'),
('STRATEGY_PARAM_RANGE_HINT','ru','Введите число от {min} до {max}'),
('STRATEGY_PARAM_RANGE_HINT','ar','أدخل رقمًا من {min} إلى {max}'),
('STRATEGY_PARAM_RESET_NOTICE','en','A saved setting was out of range and went back to its default'),
('STRATEGY_PARAM_RESET_NOTICE','ko','저장된 설정이 허용 범위를 벗어나 기본값으로 되돌렸습니다'),
('STRATEGY_PARAM_RESET_NOTICE','zh','已保存的设置超出范围，已恢复为默认值'),
('STRATEGY_PARAM_RESET_NOTICE','ru','Сохранённая настройка была вне допустимого диапазона и возвращена к значению по умолчанию'),
('STRATEGY_PARAM_RESET_NOTICE','ar','كان أحد الإعدادات المحفوظة خارج النطاق وأُعيد إلى قيمتها الافتراضية')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('STRATEGY_PARAM_RANGE_HINT','en','Use a number from {min} to {max}'),
('STRATEGY_PARAM_RANGE_HINT','ko','{min}에서 {max} 사이의 숫자를 입력하세요'),
('STRATEGY_PARAM_RANGE_HINT','zh','请输入 {min} 到 {max} 之间的数字'),
('STRATEGY_PARAM_RANGE_HINT','ru','Введите число от {min} до {max}'),
('STRATEGY_PARAM_RANGE_HINT','ar','أدخل رقمًا من {min} إلى {max}'),
('STRATEGY_PARAM_RESET_NOTICE','en','A saved setting was out of range and went back to its default'),
('STRATEGY_PARAM_RESET_NOTICE','ko','저장된 설정이 허용 범위를 벗어나 기본값으로 되돌렸습니다'),
('STRATEGY_PARAM_RESET_NOTICE','zh','已保存的设置超出范围，已恢复为默认值'),
('STRATEGY_PARAM_RESET_NOTICE','ru','Сохранённая настройка была вне допустимого диапазона и возвращена к значению по умолчанию'),
('STRATEGY_PARAM_RESET_NOTICE','ar','كان أحد الإعدادات المحفوظة خارج النطاق وأُعيد إلى قيمتها الافتراضية')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
