-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Journal's log form says what is wrong instead of doing nothing: a missing or zero price, and a stop loss on the wrong side of the entry (paying customer bug hunt, PM 2026-12-11). 3 keys x 5 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('TRADE_JOURNAL_LOG_ERR_PRICES','ar','أدخل سعر دخول ووقف خسارة أكبر من 0.'),
('TRADE_JOURNAL_LOG_ERR_PRICES','en','Enter an entry price and a stop loss above 0.'),
('TRADE_JOURNAL_LOG_ERR_PRICES','ko','진입가와 손절가를 0보다 큰 값으로 입력하세요.'),
('TRADE_JOURNAL_LOG_ERR_PRICES','ru','Введите цену входа и стоп-лосс больше 0.'),
('TRADE_JOURNAL_LOG_ERR_PRICES','zh','请输入大于 0 的入场价和止损价。'),
('TRADE_JOURNAL_LOG_ERR_STOP_LONG','ar','في الصفقة الشرائية يكون وقف الخسارة أدنى من سعر الدخول.'),
('TRADE_JOURNAL_LOG_ERR_STOP_LONG','en','For a long, the stop loss goes below the entry price.'),
('TRADE_JOURNAL_LOG_ERR_STOP_LONG','ko','롱은 손절가가 진입가보다 낮아야 합니다.'),
('TRADE_JOURNAL_LOG_ERR_STOP_LONG','ru','Для лонга стоп-лосс ниже цены входа.'),
('TRADE_JOURNAL_LOG_ERR_STOP_LONG','zh','做多时，止损价应低于入场价。'),
('TRADE_JOURNAL_LOG_ERR_STOP_SHORT','ar','في الصفقة البيعية يكون وقف الخسارة أعلى من سعر الدخول.'),
('TRADE_JOURNAL_LOG_ERR_STOP_SHORT','en','For a short, the stop loss goes above the entry price.'),
('TRADE_JOURNAL_LOG_ERR_STOP_SHORT','ko','숏은 손절가가 진입가보다 높아야 합니다.'),
('TRADE_JOURNAL_LOG_ERR_STOP_SHORT','ru','Для шорта стоп-лосс выше цены входа.'),
('TRADE_JOURNAL_LOG_ERR_STOP_SHORT','zh','做空时，止损价应高于入场价。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('TRADE_JOURNAL_LOG_ERR_PRICES','ar','أدخل سعر دخول ووقف خسارة أكبر من 0.'),
('TRADE_JOURNAL_LOG_ERR_PRICES','en','Enter an entry price and a stop loss above 0.'),
('TRADE_JOURNAL_LOG_ERR_PRICES','ko','진입가와 손절가를 0보다 큰 값으로 입력하세요.'),
('TRADE_JOURNAL_LOG_ERR_PRICES','ru','Введите цену входа и стоп-лосс больше 0.'),
('TRADE_JOURNAL_LOG_ERR_PRICES','zh','请输入大于 0 的入场价和止损价。'),
('TRADE_JOURNAL_LOG_ERR_STOP_LONG','ar','في الصفقة الشرائية يكون وقف الخسارة أدنى من سعر الدخول.'),
('TRADE_JOURNAL_LOG_ERR_STOP_LONG','en','For a long, the stop loss goes below the entry price.'),
('TRADE_JOURNAL_LOG_ERR_STOP_LONG','ko','롱은 손절가가 진입가보다 낮아야 합니다.'),
('TRADE_JOURNAL_LOG_ERR_STOP_LONG','ru','Для лонга стоп-лосс ниже цены входа.'),
('TRADE_JOURNAL_LOG_ERR_STOP_LONG','zh','做多时，止损价应低于入场价。'),
('TRADE_JOURNAL_LOG_ERR_STOP_SHORT','ar','في الصفقة البيعية يكون وقف الخسارة أعلى من سعر الدخول.'),
('TRADE_JOURNAL_LOG_ERR_STOP_SHORT','en','For a short, the stop loss goes above the entry price.'),
('TRADE_JOURNAL_LOG_ERR_STOP_SHORT','ko','숏은 손절가가 진입가보다 높아야 합니다.'),
('TRADE_JOURNAL_LOG_ERR_STOP_SHORT','ru','Для шорта стоп-лосс выше цены входа.'),
('TRADE_JOURNAL_LOG_ERR_STOP_SHORT','zh','做空时，止损价应高于入场价。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
