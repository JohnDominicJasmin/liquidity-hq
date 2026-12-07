-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Puts the tour's example words back to what they were before 20261130o (owner: no visual change he has not seen). Russian had no row then and
-- showed the English text, so its row holds the English words.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('SPOTLIGHT_TOUR_ALERT_FIRED','ar','تم إطلاق التنبيه - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','en','Alert fired - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','ko','알림 발생 - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','ru','Alert fired - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','zh','提醒已触发 - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_CARD3_SUB','ar','تشكّل نمط SHORT_SQ'),
('SPOTLIGHT_TOUR_CARD3_SUB','en','SHORT_SQ forming'),
('SPOTLIGHT_TOUR_CARD3_SUB','ko','SHORT_SQ 형성 중'),
('SPOTLIGHT_TOUR_CARD3_SUB','ru','SHORT_SQ forming'),
('SPOTLIGHT_TOUR_CARD3_SUB','zh','SHORT_SQ 形态成形中'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','ar','BTC SHORT_SQ 82/100 - سكويز آخذ في التشكل'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','en','BTC SHORT_SQ 82/100 - squeeze forming'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','ko','BTC SHORT_SQ 82/100 - 스퀴즈 형성 중'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','ru','BTC SHORT_SQ 82/100 - squeeze forming'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','zh','BTC SHORT_SQ 82/100 - 挤压正在形成')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('SPOTLIGHT_TOUR_ALERT_FIRED','ar','تم إطلاق التنبيه - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','en','Alert fired - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','ko','알림 발생 - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','ru','Alert fired - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_ALERT_FIRED','zh','提醒已触发 - BTC LONG_SQ 87/100'),
('SPOTLIGHT_TOUR_CARD3_SUB','ar','تشكّل نمط SHORT_SQ'),
('SPOTLIGHT_TOUR_CARD3_SUB','en','SHORT_SQ forming'),
('SPOTLIGHT_TOUR_CARD3_SUB','ko','SHORT_SQ 형성 중'),
('SPOTLIGHT_TOUR_CARD3_SUB','ru','SHORT_SQ forming'),
('SPOTLIGHT_TOUR_CARD3_SUB','zh','SHORT_SQ 形态成形中'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','ar','BTC SHORT_SQ 82/100 - سكويز آخذ في التشكل'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','en','BTC SHORT_SQ 82/100 - squeeze forming'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','ko','BTC SHORT_SQ 82/100 - 스퀴즈 형성 중'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','ru','BTC SHORT_SQ 82/100 - squeeze forming'),
('SPOTLIGHT_TOUR_TELEGRAM_BODY','zh','BTC SHORT_SQ 82/100 - 挤压正在形成')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
