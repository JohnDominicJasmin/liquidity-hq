-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The About page said the 50 markets include the S&P 500. SPX in the app is the SPX6900 coin; the index is read only for the macro strip. Gold is Bybit's gold contract; both exchanges feed the prices (142qd1).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ABOUT_DATA_SOURCE_PRICES_VALUE','ar','Binance وBybit WebSocket + REST - 50 سوقًا (العملات الرئيسية، البدائل، عملات الميم، الذهب)'),
('ABOUT_DATA_SOURCE_PRICES_VALUE','en','Binance and Bybit WebSocket + REST - 50 markets (majors, alts, memes, gold)'),
('ABOUT_DATA_SOURCE_PRICES_VALUE','ko','바이낸스·바이비트 WebSocket + REST - 50개 시장 (메이저, 알트, 밈코인, 금)'),
('ABOUT_DATA_SOURCE_PRICES_VALUE','ru','Binance и Bybit WebSocket + REST - 50 рынков (основные монеты, альты, мемкоины, золото)'),
('ABOUT_DATA_SOURCE_PRICES_VALUE','zh','币安与 Bybit WebSocket + REST - 50个市场（主流币、山寨币、meme币、黄金）')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ABOUT_DATA_SOURCE_PRICES_VALUE','ar','Binance وBybit WebSocket + REST - 50 سوقًا (العملات الرئيسية، البدائل، عملات الميم، الذهب)'),
('ABOUT_DATA_SOURCE_PRICES_VALUE','en','Binance and Bybit WebSocket + REST - 50 markets (majors, alts, memes, gold)'),
('ABOUT_DATA_SOURCE_PRICES_VALUE','ko','바이낸스·바이비트 WebSocket + REST - 50개 시장 (메이저, 알트, 밈코인, 금)'),
('ABOUT_DATA_SOURCE_PRICES_VALUE','ru','Binance и Bybit WebSocket + REST - 50 рынков (основные монеты, альты, мемкоины, золото)'),
('ABOUT_DATA_SOURCE_PRICES_VALUE','zh','币安与 Bybit WebSocket + REST - 50个市场（主流币、山寨币、meme币、黄金）')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
