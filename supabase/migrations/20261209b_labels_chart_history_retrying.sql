-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The chart history line says it is trying again (the chart already retries by itself).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('CHART_HISTORY_FAILED','ar','تعذّر تحميل سجل الأسعار لـ {coin}. نحاول مرة أخرى.'),
('CHART_HISTORY_FAILED','en','Couldn''t load price history for {coin}. Trying again.'),
('CHART_HISTORY_FAILED','ko','{coin}의 가격 기록을 불러오지 못했습니다. 다시 시도하는 중입니다.'),
('CHART_HISTORY_FAILED','ru','Не удалось загрузить историю цен {coin}. Пробуем снова.'),
('CHART_HISTORY_FAILED','zh','无法加载 {coin} 的价格历史。正在重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('CHART_HISTORY_FAILED','ar','تعذّر تحميل سجل الأسعار لـ {coin}. نحاول مرة أخرى.'),
('CHART_HISTORY_FAILED','en','Couldn''t load price history for {coin}. Trying again.'),
('CHART_HISTORY_FAILED','ko','{coin}의 가격 기록을 불러오지 못했습니다. 다시 시도하는 중입니다.'),
('CHART_HISTORY_FAILED','ru','Не удалось загрузить историю цен {coin}. Пробуем снова.'),
('CHART_HISTORY_FAILED','zh','无法加载 {coin} 的价格历史。正在重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
