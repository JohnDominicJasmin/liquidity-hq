-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PM 2026-12-10 (math hunt #1651, F14 and F15). Rows replaced in place: MARKET_READ_TIP (lists only what the score uses: session, weekday, Fear & Greed, funding), MARKET_READ_GOOD_TICK_TITLE, MARKET_READ_EYEBROW_Q and MARKET_READ_SCALE_GOOD (the score says how strong conditions are, not that signals agree). New key: MARKET_READ_TXT_NOT_AVAILABLE.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('MARKET_READ_TIP','ar','مدى قوة الظروف لهذه العملة: الجلسة، يوم الأسبوع، Fear & Greed، التمويل (فاندنغ). 0–100. وصف وليس نصيحة.'),
('MARKET_READ_TIP','en','How strong conditions are for this coin: session, weekday, Fear & Greed, funding. 0–100. A description, not advice.'),
('MARKET_READ_TIP','ko','이 코인의 현재 조건이 얼마나 강한지: 세션, 요일, Fear & Greed, 펀딩. 0–100. 설명일 뿐 조언이 아닙니다.'),
('MARKET_READ_TIP','ru','Насколько сильны условия по этой монете: сессия, день недели, Fear & Greed, фандинг. 0–100. Описание, а не совет.'),
('MARKET_READ_TIP','zh','该币种当前条件有多强：时段、星期、Fear & Greed、资金费率。0–100。仅为描述，不是建议。'),
('MARKET_READ_GOOD_TICK_TITLE','ar','ظروف قوية ≥70'),
('MARKET_READ_GOOD_TICK_TITLE','en','Strong conditions ≥70'),
('MARKET_READ_GOOD_TICK_TITLE','ko','강한 조건 ≥70'),
('MARKET_READ_GOOD_TICK_TITLE','ru','Сильные условия ≥70'),
('MARKET_READ_GOOD_TICK_TITLE','zh','条件较强 ≥70'),
('MARKET_READ_EYEBROW_Q','ar',' · مدى قوة الظروف'),
('MARKET_READ_EYEBROW_Q','en',' · how strong conditions are'),
('MARKET_READ_EYEBROW_Q','ko',' · 조건이 얼마나 강한지'),
('MARKET_READ_EYEBROW_Q','ru',' · насколько сильны условия'),
('MARKET_READ_EYEBROW_Q','zh',' · 条件有多强'),
('MARKET_READ_SCALE_GOOD','ar','≥ 70 قوية'),
('MARKET_READ_SCALE_GOOD','en','≥ 70 strong'),
('MARKET_READ_SCALE_GOOD','ko','≥ 70 강함'),
('MARKET_READ_SCALE_GOOD','ru','≥ 70 сильные'),
('MARKET_READ_SCALE_GOOD','zh','≥ 70 较强'),
('MARKET_READ_TXT_NOT_AVAILABLE','ar','غير متاح'),
('MARKET_READ_TXT_NOT_AVAILABLE','en','Not available'),
('MARKET_READ_TXT_NOT_AVAILABLE','ko','사용 불가'),
('MARKET_READ_TXT_NOT_AVAILABLE','ru','Нет данных'),
('MARKET_READ_TXT_NOT_AVAILABLE','zh','暂无')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('MARKET_READ_TIP','ar','مدى قوة الظروف لهذه العملة: الجلسة، يوم الأسبوع، Fear & Greed، التمويل (فاندنغ). 0–100. وصف وليس نصيحة.'),
('MARKET_READ_TIP','en','How strong conditions are for this coin: session, weekday, Fear & Greed, funding. 0–100. A description, not advice.'),
('MARKET_READ_TIP','ko','이 코인의 현재 조건이 얼마나 강한지: 세션, 요일, Fear & Greed, 펀딩. 0–100. 설명일 뿐 조언이 아닙니다.'),
('MARKET_READ_TIP','ru','Насколько сильны условия по этой монете: сессия, день недели, Fear & Greed, фандинг. 0–100. Описание, а не совет.'),
('MARKET_READ_TIP','zh','该币种当前条件有多强：时段、星期、Fear & Greed、资金费率。0–100。仅为描述，不是建议。'),
('MARKET_READ_GOOD_TICK_TITLE','ar','ظروف قوية ≥70'),
('MARKET_READ_GOOD_TICK_TITLE','en','Strong conditions ≥70'),
('MARKET_READ_GOOD_TICK_TITLE','ko','강한 조건 ≥70'),
('MARKET_READ_GOOD_TICK_TITLE','ru','Сильные условия ≥70'),
('MARKET_READ_GOOD_TICK_TITLE','zh','条件较强 ≥70'),
('MARKET_READ_EYEBROW_Q','ar',' · مدى قوة الظروف'),
('MARKET_READ_EYEBROW_Q','en',' · how strong conditions are'),
('MARKET_READ_EYEBROW_Q','ko',' · 조건이 얼마나 강한지'),
('MARKET_READ_EYEBROW_Q','ru',' · насколько сильны условия'),
('MARKET_READ_EYEBROW_Q','zh',' · 条件有多强'),
('MARKET_READ_SCALE_GOOD','ar','≥ 70 قوية'),
('MARKET_READ_SCALE_GOOD','en','≥ 70 strong'),
('MARKET_READ_SCALE_GOOD','ko','≥ 70 강함'),
('MARKET_READ_SCALE_GOOD','ru','≥ 70 сильные'),
('MARKET_READ_SCALE_GOOD','zh','≥ 70 较强'),
('MARKET_READ_TXT_NOT_AVAILABLE','ar','غير متاح'),
('MARKET_READ_TXT_NOT_AVAILABLE','en','Not available'),
('MARKET_READ_TXT_NOT_AVAILABLE','ko','사용 불가'),
('MARKET_READ_TXT_NOT_AVAILABLE','ru','Нет данных'),
('MARKET_READ_TXT_NOT_AVAILABLE','zh','暂无')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
