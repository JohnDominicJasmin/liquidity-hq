-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Alerts: confirm before disconnecting Telegram; the bot warning no longer says to try later (142au, 142av).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ALERTS_DISCONNECT_CONFIRM','ar','هل تريد إيقاف إرسال التنبيهات إلى Telegram؟'),
('ALERTS_DISCONNECT_CONFIRM','en','Stop sending alerts to Telegram?'),
('ALERTS_DISCONNECT_CONFIRM','ko','Telegram으로 알림 보내기를 중단할까요?'),
('ALERTS_DISCONNECT_CONFIRM','ru','Перестать отправлять оповещения в Telegram?'),
('ALERTS_DISCONNECT_CONFIRM','zh','要停止向 Telegram 发送提醒吗？'),
('ALERTS_DISCONNECT_KEEP','ar','إبقاء الاتصال'),
('ALERTS_DISCONNECT_KEEP','en','Keep connected'),
('ALERTS_DISCONNECT_KEEP','ko','연결 유지'),
('ALERTS_DISCONNECT_KEEP','ru','Оставить подключённым'),
('ALERTS_DISCONNECT_KEEP','zh','保持连接'),
('ALERTS_CONNECT_WEBHOOK_WARNING','ar','البوت لا يستجيب كما ينبغي الآن، لذا قد لا يرد عند الضغط على Start. يختفي هذا التنبيه عند عودته.'),
('ALERTS_CONNECT_WEBHOOK_WARNING','en','The bot is not responding properly right now, so it may not reply when you press Start. This notice goes away when it is back.'),
('ALERTS_CONNECT_WEBHOOK_WARNING','ko','지금 봇이 제대로 응답하지 않아 Start를 눌러도 답이 없을 수 있습니다. 봇이 복구되면 이 안내는 사라집니다.'),
('ALERTS_CONNECT_WEBHOOK_WARNING','ru','Бот сейчас отвечает с перебоями и может не откликнуться на Start. Это сообщение исчезнет, когда он заработает.'),
('ALERTS_CONNECT_WEBHOOK_WARNING','zh','机器人当前响应异常，按下 Start 后可能没有回复。恢复后此提示会自动消失。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ALERTS_DISCONNECT_CONFIRM','ar','هل تريد إيقاف إرسال التنبيهات إلى Telegram؟'),
('ALERTS_DISCONNECT_CONFIRM','en','Stop sending alerts to Telegram?'),
('ALERTS_DISCONNECT_CONFIRM','ko','Telegram으로 알림 보내기를 중단할까요?'),
('ALERTS_DISCONNECT_CONFIRM','ru','Перестать отправлять оповещения в Telegram?'),
('ALERTS_DISCONNECT_CONFIRM','zh','要停止向 Telegram 发送提醒吗？'),
('ALERTS_DISCONNECT_KEEP','ar','إبقاء الاتصال'),
('ALERTS_DISCONNECT_KEEP','en','Keep connected'),
('ALERTS_DISCONNECT_KEEP','ko','연결 유지'),
('ALERTS_DISCONNECT_KEEP','ru','Оставить подключённым'),
('ALERTS_DISCONNECT_KEEP','zh','保持连接'),
('ALERTS_CONNECT_WEBHOOK_WARNING','ar','البوت لا يستجيب كما ينبغي الآن، لذا قد لا يرد عند الضغط على Start. يختفي هذا التنبيه عند عودته.'),
('ALERTS_CONNECT_WEBHOOK_WARNING','en','The bot is not responding properly right now, so it may not reply when you press Start. This notice goes away when it is back.'),
('ALERTS_CONNECT_WEBHOOK_WARNING','ko','지금 봇이 제대로 응답하지 않아 Start를 눌러도 답이 없을 수 있습니다. 봇이 복구되면 이 안내는 사라집니다.'),
('ALERTS_CONNECT_WEBHOOK_WARNING','ru','Бот сейчас отвечает с перебоями и может не откликнуться на Start. Это сообщение исчезнет, когда он заработает.'),
('ALERTS_CONNECT_WEBHOOK_WARNING','zh','机器人当前响应异常，按下 Start 后可能没有回复。恢复后此提示会自动消失。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
