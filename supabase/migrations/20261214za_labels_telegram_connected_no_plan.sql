-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Telegram bot's reply when a Free account (no Pro, no trial) connects a chat: it says no alerts will arrive until Pro, with the Upgrade button, instead of 'alerts will arrive' (Telegram hunt, PM 2026-12-11). 1 key x 10 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('TG_WH_CONNECTED_NO_PLAN','ar','✅ تم الاتصال. باقتك لا تشمل تنبيهات تيليجرام، لذا لن تصلك أي تنبيهات حتى تترقى إلى Pro.'),
('TG_WH_CONNECTED_NO_PLAN','en','✅ Connected. Your plan does not include Telegram alerts, so none will arrive until you upgrade to Pro.'),
('TG_WH_CONNECTED_NO_PLAN','es','✅ Conectado. Tu plan no incluye alertas de Telegram, así que no llegará ninguna hasta que pases a Pro.'),
('TG_WH_CONNECTED_NO_PLAN','id','✅ Terhubung. Paket Anda tidak termasuk peringatan Telegram, jadi tidak akan ada peringatan sampai Anda upgrade ke Pro.'),
('TG_WH_CONNECTED_NO_PLAN','ko','✅ 연결되었습니다. 현재 요금제에는 텔레그램 알림이 포함되어 있지 않아, Pro로 업그레이드하기 전에는 알림이 오지 않습니다.'),
('TG_WH_CONNECTED_NO_PLAN','pt-BR','✅ Conectado. Seu plano não inclui alertas no Telegram, então nenhum alerta chegará até você fazer upgrade para o Pro.'),
('TG_WH_CONNECTED_NO_PLAN','ru','✅ Подключено. Ваш тариф не включает оповещения в Telegram, поэтому они не придут, пока вы не перейдёте на Pro.'),
('TG_WH_CONNECTED_NO_PLAN','tr','✅ Bağlandı. Planınız Telegram uyarılarını içermiyor, bu yüzden Pro''ya geçene kadar hiçbir uyarı gelmeyecek.'),
('TG_WH_CONNECTED_NO_PLAN','vi','✅ Đã kết nối. Gói của bạn không bao gồm cảnh báo Telegram, nên bạn sẽ không nhận được cảnh báo nào cho đến khi nâng cấp lên Pro.'),
('TG_WH_CONNECTED_NO_PLAN','zh','✅ 已连接。您当前的套餐不包含 Telegram 提醒，升级到 Pro 之前不会收到提醒。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('TG_WH_CONNECTED_NO_PLAN','ar','✅ تم الاتصال. باقتك لا تشمل تنبيهات تيليجرام، لذا لن تصلك أي تنبيهات حتى تترقى إلى Pro.'),
('TG_WH_CONNECTED_NO_PLAN','en','✅ Connected. Your plan does not include Telegram alerts, so none will arrive until you upgrade to Pro.'),
('TG_WH_CONNECTED_NO_PLAN','es','✅ Conectado. Tu plan no incluye alertas de Telegram, así que no llegará ninguna hasta que pases a Pro.'),
('TG_WH_CONNECTED_NO_PLAN','id','✅ Terhubung. Paket Anda tidak termasuk peringatan Telegram, jadi tidak akan ada peringatan sampai Anda upgrade ke Pro.'),
('TG_WH_CONNECTED_NO_PLAN','ko','✅ 연결되었습니다. 현재 요금제에는 텔레그램 알림이 포함되어 있지 않아, Pro로 업그레이드하기 전에는 알림이 오지 않습니다.'),
('TG_WH_CONNECTED_NO_PLAN','pt-BR','✅ Conectado. Seu plano não inclui alertas no Telegram, então nenhum alerta chegará até você fazer upgrade para o Pro.'),
('TG_WH_CONNECTED_NO_PLAN','ru','✅ Подключено. Ваш тариф не включает оповещения в Telegram, поэтому они не придут, пока вы не перейдёте на Pro.'),
('TG_WH_CONNECTED_NO_PLAN','tr','✅ Bağlandı. Planınız Telegram uyarılarını içermiyor, bu yüzden Pro''ya geçene kadar hiçbir uyarı gelmeyecek.'),
('TG_WH_CONNECTED_NO_PLAN','vi','✅ Đã kết nối. Gói của bạn không bao gồm cảnh báo Telegram, nên bạn sẽ không nhận được cảnh báo nào cho đến khi nâng cấp lên Pro.'),
('TG_WH_CONNECTED_NO_PLAN','zh','✅ 已连接。您当前的套餐不包含 Telegram 提醒，升级到 Pro 之前不会收到提醒。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
