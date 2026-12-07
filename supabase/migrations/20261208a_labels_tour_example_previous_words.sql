-- NOT YET APPLIED TO ANY DATABASE. Run the DEV block only (wdtjhrilakoitfcezxpx).
-- DO NOT APPLY THE PROD BLOCK: production never had 20261130o. Its rows are production's own, read from /api/labels on 2026-12-08, kept so
-- the two blocks match; running it would change nothing.
-- Puts the tour's example words on dev back to what production serves (owner: no visual change he has not seen).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('SPOTLIGHT_TOUR_ALERT_FIRED','ar','تم إطلاق التنبيه - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','en','Alert fired - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','ko','알림 발생 - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','ru','Сработал сигнал - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','zh','提醒已触发 - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_CARD3_SUB','ar','تشكّل نمط SHORT_SQ'),
('SPOTLIGHT_TOUR_CARD3_SUB','en','SHORT_SQ forming'),
('SPOTLIGHT_TOUR_CARD3_SUB','ko','SHORT_SQ 형성 중'),
('SPOTLIGHT_TOUR_CARD3_SUB','ru','Формируется SHORT_SQ'),
('SPOTLIGHT_TOUR_CARD3_SUB','zh','SHORT_SQ 形态成形中'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','ar','BTC SHORT_SQ 82/100 - سكويز آخذ في التشكل'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','en','BTC SHORT_SQ 82/100 - squeeze forming'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','ko','BTC SHORT_SQ 82/100 - 스퀴즈 형성 중'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','ru','BTC SHORT_SQ 82/100 - формируется сквиз'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','zh','BTC SHORT_SQ 82/100 - 挤压正在形成')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('SPOTLIGHT_TOUR_ALERT_FIRED','ar','تم إطلاق التنبيه - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','en','Alert fired - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','ko','알림 발생 - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','ru','Сработал сигнал - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','zh','提醒已触发 - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_CARD3_SUB','ar','تشكّل نمط SHORT_SQ'),
('SPOTLIGHT_TOUR_CARD3_SUB','en','SHORT_SQ forming'),
('SPOTLIGHT_TOUR_CARD3_SUB','ko','SHORT_SQ 형성 중'),
('SPOTLIGHT_TOUR_CARD3_SUB','ru','Формируется SHORT_SQ'),
('SPOTLIGHT_TOUR_CARD3_SUB','zh','SHORT_SQ 形态成形中'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','ar','BTC SHORT_SQ 82/100 - سكويز آخذ في التشكل'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','en','BTC SHORT_SQ 82/100 - squeeze forming'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','ko','BTC SHORT_SQ 82/100 - 스퀴즈 형성 중'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','ru','BTC SHORT_SQ 82/100 - формируется сквиз'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','zh','BTC SHORT_SQ 82/100 - 挤压正在形成')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
