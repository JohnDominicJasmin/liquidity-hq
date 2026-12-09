-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Owner sweep 2026-12-10: the Settings note said RSI and Squeeze/Flush apply to push and Telegram and the others to push only. Code read: the Squeeze/Flush score is used by Telegram only (the browser push has no squeeze alert), and Fear & Greed is used by both. New note says what each setting does. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('SETTINGS_NOTIF_SCOPE_NOTE','ar','الإشعارات فقط: حد معدل التمويل. تيليجرام فقط: درجة الضغط/التصفية. الإشعارات وتيليجرام: RSI والخوف والطمع.'),
('SETTINGS_NOTIF_SCOPE_NOTE','en','Push only: Funding rate trigger. Telegram only: Squeeze/Flush score. Push and Telegram: RSI and Fear & Greed.'),
('SETTINGS_NOTIF_SCOPE_NOTE','ko','푸시만: 펀딩비 트리거. 텔레그램만: 스퀴즈/플러시 점수. 푸시와 텔레그램: RSI와 공포·탐욕.'),
('SETTINGS_NOTIF_SCOPE_NOTE','ru','Только push: порог ставки финансирования. Только Telegram: балл сквиза/флаша. Push и Telegram: RSI и «Страх и жадность».'),
('SETTINGS_NOTIF_SCOPE_NOTE','zh','仅推送：资金费率触发值。仅 Telegram：挤压/冲刷分数。推送和 Telegram：RSI 与恐惧贪婪指数。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('SETTINGS_NOTIF_SCOPE_NOTE','ar','الإشعارات فقط: حد معدل التمويل. تيليجرام فقط: درجة الضغط/التصفية. الإشعارات وتيليجرام: RSI والخوف والطمع.'),
('SETTINGS_NOTIF_SCOPE_NOTE','en','Push only: Funding rate trigger. Telegram only: Squeeze/Flush score. Push and Telegram: RSI and Fear & Greed.'),
('SETTINGS_NOTIF_SCOPE_NOTE','ko','푸시만: 펀딩비 트리거. 텔레그램만: 스퀴즈/플러시 점수. 푸시와 텔레그램: RSI와 공포·탐욕.'),
('SETTINGS_NOTIF_SCOPE_NOTE','ru','Только push: порог ставки финансирования. Только Telegram: балл сквиза/флаша. Push и Telegram: RSI и «Страх и жадность».'),
('SETTINGS_NOTIF_SCOPE_NOTE','zh','仅推送：资金费率触发值。仅 Telegram：挤压/冲刷分数。推送和 Telegram：RSI 与恐惧贪婪指数。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
