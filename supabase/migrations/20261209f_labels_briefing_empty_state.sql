-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The empty Briefing says what the briefing is, with no "best setup".

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('BRIEFING_EMPTY_STATE','ar','اضغط «إنشاء» للحصول على ملخص قصير للسوق الآن: الأوضاع العامة، وما يلفت النظر في بيانات العملات، والأحداث والأخبار القادمة.'),
('BRIEFING_EMPTY_STATE','en','Press Generate for a short summary of the market right now: overall conditions, what stands out in the coin data, and the events and news coming up.'),
('BRIEFING_EMPTY_STATE','ko','생성을 눌러 지금 시장의 짧은 요약을 받으세요: 전반적인 상황, 코인 데이터에서 눈에 띄는 점, 예정된 이벤트와 뉴스.'),
('BRIEFING_EMPTY_STATE','ru','Нажмите «Создать», чтобы получить краткую сводку по рынку: общая картина, что выделяется в данных по монетам, ближайшие события и новости.'),
('BRIEFING_EMPTY_STATE','zh','点击“生成”即可获得当前市场的简短摘要：整体状况、币种数据中的突出点，以及即将到来的事件和新闻。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('BRIEFING_EMPTY_STATE','ar','اضغط «إنشاء» للحصول على ملخص قصير للسوق الآن: الأوضاع العامة، وما يلفت النظر في بيانات العملات، والأحداث والأخبار القادمة.'),
('BRIEFING_EMPTY_STATE','en','Press Generate for a short summary of the market right now: overall conditions, what stands out in the coin data, and the events and news coming up.'),
('BRIEFING_EMPTY_STATE','ko','생성을 눌러 지금 시장의 짧은 요약을 받으세요: 전반적인 상황, 코인 데이터에서 눈에 띄는 점, 예정된 이벤트와 뉴스.'),
('BRIEFING_EMPTY_STATE','ru','Нажмите «Создать», чтобы получить краткую сводку по рынку: общая картина, что выделяется в данных по монетам, ближайшие события и новости.'),
('BRIEFING_EMPTY_STATE','zh','点击“生成”即可获得当前市场的简短摘要：整体状况、币种数据中的突出点，以及即将到来的事件和新闻。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
