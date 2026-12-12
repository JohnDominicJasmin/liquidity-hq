-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Page 2 review (price alert box): the live price is shown as a placeholder and a helper line ("BTC now $68,058"), the box stays empty so an alert cannot fire at once. Text only; the English default is in the code until applied.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ALERTS_PRICE_NOW','ar','{coin} الآن ${price}'),
('ALERTS_PRICE_NOW','en','{coin} now ${price}'),
('ALERTS_PRICE_NOW','ko','현재 {coin} ${price}'),
('ALERTS_PRICE_NOW','ru','{coin} сейчас ${price}'),
('ALERTS_PRICE_NOW','zh','{coin} 当前 ${price}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ALERTS_PRICE_NOW','ar','{coin} الآن ${price}'),
('ALERTS_PRICE_NOW','en','{coin} now ${price}'),
('ALERTS_PRICE_NOW','ko','현재 {coin} ${price}'),
('ALERTS_PRICE_NOW','ru','{coin} сейчас ${price}'),
('ALERTS_PRICE_NOW','zh','{coin} 当前 ${price}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
