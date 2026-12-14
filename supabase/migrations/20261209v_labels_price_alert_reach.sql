-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Price alerts say when they cannot reach the account (142ca).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ALERTS_PA_NOT_CONNECTED','ar','Telegram غير متصل، لذلك لن تصلك تنبيهات الأسعار.'),
('ALERTS_PA_NOT_CONNECTED','en','Telegram is not connected, so price alerts cannot reach you.'),
('ALERTS_PA_NOT_CONNECTED','ko','Telegram이 연결되어 있지 않아 가격 알림을 보낼 수 없습니다.'),
('ALERTS_PA_NOT_CONNECTED','ru','Telegram не подключён, поэтому ценовые оповещения до вас не дойдут.'),
('ALERTS_PA_NOT_CONNECTED','zh','Telegram 未连接，价格提醒无法发送给您。'),
('ALERTS_PA_TURNED_OFF','ar','تنبيهات الأسعار متوقفة، لذلك لن يُرسل أي منها.'),
('ALERTS_PA_TURNED_OFF','en','Price alerts are switched off, so none will be sent.'),
('ALERTS_PA_TURNED_OFF','ko','가격 알림이 꺼져 있어 아무것도 발송되지 않습니다.'),
('ALERTS_PA_TURNED_OFF','ru','Ценовые оповещения выключены, поэтому ничего не будет отправлено.'),
('ALERTS_PA_TURNED_OFF','zh','价格提醒已关闭，不会发送任何提醒。'),
('ALERTS_PA_TURN_ON','ar','تشغيل تنبيهات الأسعار'),
('ALERTS_PA_TURN_ON','en','Turn on price alerts'),
('ALERTS_PA_TURN_ON','ko','가격 알림 켜기'),
('ALERTS_PA_TURN_ON','ru','Включить ценовые оповещения'),
('ALERTS_PA_TURN_ON','zh','开启价格提醒')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ALERTS_PA_NOT_CONNECTED','ar','Telegram غير متصل، لذلك لن تصلك تنبيهات الأسعار.'),
('ALERTS_PA_NOT_CONNECTED','en','Telegram is not connected, so price alerts cannot reach you.'),
('ALERTS_PA_NOT_CONNECTED','ko','Telegram이 연결되어 있지 않아 가격 알림을 보낼 수 없습니다.'),
('ALERTS_PA_NOT_CONNECTED','ru','Telegram не подключён, поэтому ценовые оповещения до вас не дойдут.'),
('ALERTS_PA_NOT_CONNECTED','zh','Telegram 未连接，价格提醒无法发送给您。'),
('ALERTS_PA_TURNED_OFF','ar','تنبيهات الأسعار متوقفة، لذلك لن يُرسل أي منها.'),
('ALERTS_PA_TURNED_OFF','en','Price alerts are switched off, so none will be sent.'),
('ALERTS_PA_TURNED_OFF','ko','가격 알림이 꺼져 있어 아무것도 발송되지 않습니다.'),
('ALERTS_PA_TURNED_OFF','ru','Ценовые оповещения выключены, поэтому ничего не будет отправлено.'),
('ALERTS_PA_TURNED_OFF','zh','价格提醒已关闭，不会发送任何提醒。'),
('ALERTS_PA_TURN_ON','ar','تشغيل تنبيهات الأسعار'),
('ALERTS_PA_TURN_ON','en','Turn on price alerts'),
('ALERTS_PA_TURN_ON','ko','가격 알림 켜기'),
('ALERTS_PA_TURN_ON','ru','Включить ценовые оповещения'),
('ALERTS_PA_TURN_ON','zh','开启价格提醒')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
