-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Fired price alerts stay visible and can be set again (142cd).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ALERTS_PA_FIRED_TITLE','ar','انطلقت مؤخرًا'),
('ALERTS_PA_FIRED_TITLE','en','Recently fired'),
('ALERTS_PA_FIRED_TITLE','ko','최근 발송된 알림'),
('ALERTS_PA_FIRED_TITLE','ru','Недавно сработавшие'),
('ALERTS_PA_FIRED_TITLE','zh','最近触发'),
('ALERTS_PA_SET_AGAIN','ar','اضبطه مجددًا'),
('ALERTS_PA_SET_AGAIN','en','Set again'),
('ALERTS_PA_SET_AGAIN','ko','다시 설정'),
('ALERTS_PA_SET_AGAIN','ru','Поставить снова'),
('ALERTS_PA_SET_AGAIN','zh','重新设置')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ALERTS_PA_FIRED_TITLE','ar','انطلقت مؤخرًا'),
('ALERTS_PA_FIRED_TITLE','en','Recently fired'),
('ALERTS_PA_FIRED_TITLE','ko','최근 발송된 알림'),
('ALERTS_PA_FIRED_TITLE','ru','Недавно сработавшие'),
('ALERTS_PA_FIRED_TITLE','zh','最近触发'),
('ALERTS_PA_SET_AGAIN','ar','اضبطه مجددًا'),
('ALERTS_PA_SET_AGAIN','en','Set again'),
('ALERTS_PA_SET_AGAIN','ko','다시 설정'),
('ALERTS_PA_SET_AGAIN','ru','Поставить снова'),
('ALERTS_PA_SET_AGAIN','zh','重新设置')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
