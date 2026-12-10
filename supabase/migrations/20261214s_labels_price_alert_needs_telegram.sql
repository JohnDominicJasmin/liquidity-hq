-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The price alert form says where alerts arrive when Telegram is not connected (first-hour bug hunt #1, PM 2026-12-11). 1 key x 5 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ALERTS_PRICE_NEEDS_TELEGRAM','ar','تصل تنبيهات الأسعار عبر تيليجرام. اربط تيليجرام لتستقبلها.'),
('ALERTS_PRICE_NEEDS_TELEGRAM','en','Price alerts arrive on Telegram. Connect Telegram to receive them.'),
('ALERTS_PRICE_NEEDS_TELEGRAM','ko','가격 알림은 텔레그램으로 전달됩니다. 받으려면 텔레그램을 연결하세요.'),
('ALERTS_PRICE_NEEDS_TELEGRAM','ru','Ценовые оповещения приходят в Telegram. Подключите Telegram, чтобы их получать.'),
('ALERTS_PRICE_NEEDS_TELEGRAM','zh','价格提醒通过 Telegram 发送。请先连接 Telegram 才能收到。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ALERTS_PRICE_NEEDS_TELEGRAM','ar','تصل تنبيهات الأسعار عبر تيليجرام. اربط تيليجرام لتستقبلها.'),
('ALERTS_PRICE_NEEDS_TELEGRAM','en','Price alerts arrive on Telegram. Connect Telegram to receive them.'),
('ALERTS_PRICE_NEEDS_TELEGRAM','ko','가격 알림은 텔레그램으로 전달됩니다. 받으려면 텔레그램을 연결하세요.'),
('ALERTS_PRICE_NEEDS_TELEGRAM','ru','Ценовые оповещения приходят в Telegram. Подключите Telegram, чтобы их получать.'),
('ALERTS_PRICE_NEEDS_TELEGRAM','zh','价格提醒通过 Telegram 发送。请先连接 Telegram 才能收到。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
