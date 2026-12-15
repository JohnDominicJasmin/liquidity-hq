-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Telegram disconnect on Alerts: one quiet 'Disconnect Telegram' button at rest; its question 'Stop Telegram alerts? You can reconnect any time.' with Cancel and Disconnect; no 'Keep connected' (owner, page 14). New keys.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ALERTS_DISCONNECT_TELEGRAM_BUTTON','ar','افصل Telegram'),
('ALERTS_DISCONNECT_TELEGRAM_BUTTON','en','Disconnect Telegram'),
('ALERTS_DISCONNECT_TELEGRAM_BUTTON','ko','텔레그램 연결 해제'),
('ALERTS_DISCONNECT_TELEGRAM_BUTTON','ru','Отключить Telegram'),
('ALERTS_DISCONNECT_TELEGRAM_BUTTON','zh','断开 Telegram'),
('ALERTS_DISCONNECT_CONFIRM2','ar','إيقاف تنبيهات Telegram؟ يمكنك إعادة الاتصال في أي وقت.'),
('ALERTS_DISCONNECT_CONFIRM2','en','Stop Telegram alerts? You can reconnect any time.'),
('ALERTS_DISCONNECT_CONFIRM2','ko','텔레그램 알림을 중단할까요? 언제든 다시 연결할 수 있습니다.'),
('ALERTS_DISCONNECT_CONFIRM2','ru','Остановить оповещения в Telegram? Подключить снова можно в любое время.'),
('ALERTS_DISCONNECT_CONFIRM2','zh','停止 Telegram 提醒？你随时可以重新连接。'),
('ALERTS_DISCONNECT_CANCEL','ar','إلغاء'),
('ALERTS_DISCONNECT_CANCEL','en','Cancel'),
('ALERTS_DISCONNECT_CANCEL','ko','취소'),
('ALERTS_DISCONNECT_CANCEL','ru','Отмена'),
('ALERTS_DISCONNECT_CANCEL','zh','取消')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ALERTS_DISCONNECT_TELEGRAM_BUTTON','ar','افصل Telegram'),
('ALERTS_DISCONNECT_TELEGRAM_BUTTON','en','Disconnect Telegram'),
('ALERTS_DISCONNECT_TELEGRAM_BUTTON','ko','텔레그램 연결 해제'),
('ALERTS_DISCONNECT_TELEGRAM_BUTTON','ru','Отключить Telegram'),
('ALERTS_DISCONNECT_TELEGRAM_BUTTON','zh','断开 Telegram'),
('ALERTS_DISCONNECT_CONFIRM2','ar','إيقاف تنبيهات Telegram؟ يمكنك إعادة الاتصال في أي وقت.'),
('ALERTS_DISCONNECT_CONFIRM2','en','Stop Telegram alerts? You can reconnect any time.'),
('ALERTS_DISCONNECT_CONFIRM2','ko','텔레그램 알림을 중단할까요? 언제든 다시 연결할 수 있습니다.'),
('ALERTS_DISCONNECT_CONFIRM2','ru','Остановить оповещения в Telegram? Подключить снова можно в любое время.'),
('ALERTS_DISCONNECT_CONFIRM2','zh','停止 Telegram 提醒？你随时可以重新连接。'),
('ALERTS_DISCONNECT_CANCEL','ar','إلغاء'),
('ALERTS_DISCONNECT_CANCEL','en','Cancel'),
('ALERTS_DISCONNECT_CANCEL','ko','취소'),
('ALERTS_DISCONNECT_CANCEL','ru','Отмена'),
('ALERTS_DISCONNECT_CANCEL','zh','取消')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
