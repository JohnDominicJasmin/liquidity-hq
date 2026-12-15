-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- A price of 0 or not a number says what is wrong (142qb2).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ALERTS_PA_PRICE_ABOVE_ZERO','ar','أدخل سعرًا أكبر من 0.'),
('ALERTS_PA_PRICE_ABOVE_ZERO','en','Enter a price above 0.'),
('ALERTS_PA_PRICE_ABOVE_ZERO','ko','0보다 큰 가격을 입력하세요.'),
('ALERTS_PA_PRICE_ABOVE_ZERO','ru','Введите цену больше 0.'),
('ALERTS_PA_PRICE_ABOVE_ZERO','zh','请输入大于 0 的价格。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ALERTS_PA_PRICE_ABOVE_ZERO','ar','أدخل سعرًا أكبر من 0.'),
('ALERTS_PA_PRICE_ABOVE_ZERO','en','Enter a price above 0.'),
('ALERTS_PA_PRICE_ABOVE_ZERO','ko','0보다 큰 가격을 입력하세요.'),
('ALERTS_PA_PRICE_ABOVE_ZERO','ru','Введите цену больше 0.'),
('ALERTS_PA_PRICE_ABOVE_ZERO','zh','请输入大于 0 的价格。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
