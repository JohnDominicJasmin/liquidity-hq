-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The line shown when a whole page has no market data (#2875 items 10 and 13).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('MARKET_DATA_FAILED_LINE','ar','تعذّر تحميل بيانات السوق. تحقق من اتصالك ثم حاول مرة أخرى.'),
('MARKET_DATA_FAILED_LINE','en','Market data didn''t load. Check your connection, then try again.'),
('MARKET_DATA_FAILED_LINE','ko','시장 데이터를 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도하세요.'),
('MARKET_DATA_FAILED_LINE','ru','Рыночные данные не загрузились. Проверьте подключение и попробуйте ещё раз.'),
('MARKET_DATA_FAILED_LINE','zh','市场数据未能加载。请检查网络连接后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('MARKET_DATA_FAILED_LINE','ar','تعذّر تحميل بيانات السوق. تحقق من اتصالك ثم حاول مرة أخرى.'),
('MARKET_DATA_FAILED_LINE','en','Market data didn''t load. Check your connection, then try again.'),
('MARKET_DATA_FAILED_LINE','ko','시장 데이터를 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도하세요.'),
('MARKET_DATA_FAILED_LINE','ru','Рыночные данные не загрузились. Проверьте подключение и попробуйте ещё раз.'),
('MARKET_DATA_FAILED_LINE','zh','市场数据未能加载。请检查网络连接后重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
