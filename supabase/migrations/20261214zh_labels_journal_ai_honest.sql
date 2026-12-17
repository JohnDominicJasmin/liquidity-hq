-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Journal's Thesis Tracker and Bias Diagnostics say what they do: the thesis is checked against recent daily price data (CANNOT TELL when the data cannot show it, score only when it can judge); the bias report gives the P&L of the trades flagged for each bias, never a drag or a cost (path 10 hunt, PM 2026-12-11). 3 keys x 5 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('TRADE_JOURNAL_BIAS_PAGE_SUBTITLE2','ar','يفحص صفقاتك بحثًا عن أربعة انحيازات، مع أرباح وخسائر الصفقات المُعلَّمة لكل انحياز.'),
('TRADE_JOURNAL_BIAS_PAGE_SUBTITLE2','en','Checks your trades for four biases, with the P&L of the trades flagged for each bias.'),
('TRADE_JOURNAL_BIAS_PAGE_SUBTITLE2','ko','네 가지 편향을 확인하고, 각 편향으로 표시된 거래의 손익을 보여줍니다.'),
('TRADE_JOURNAL_BIAS_PAGE_SUBTITLE2','ru','Проверяет ваши сделки на четыре искажения и показывает P&L сделок, отмеченных для каждого.'),
('TRADE_JOURNAL_BIAS_PAGE_SUBTITLE2','zh','检查您的交易是否存在四种偏差，并显示各偏差所标记交易的盈亏。'),
('TRADE_JOURNAL_BIAS_SECTION_PNL_IMPACT2','ar','أرباح وخسائر الصفقات المُعلَّمة لكل انحياز'),
('TRADE_JOURNAL_BIAS_SECTION_PNL_IMPACT2','en','P&L of the trades flagged for each bias'),
('TRADE_JOURNAL_BIAS_SECTION_PNL_IMPACT2','ko','각 편향으로 표시된 거래의 손익'),
('TRADE_JOURNAL_BIAS_SECTION_PNL_IMPACT2','ru','P&L сделок, отмеченных для каждого искажения'),
('TRADE_JOURNAL_BIAS_SECTION_PNL_IMPACT2','zh','各偏差所标记交易的盈亏'),
('TRADE_JOURNAL_THESIS_PAGE_SUBTITLE2','ar','يفحص الذكاء الاصطناعي افتراضات فرضيتك مقابل بيانات الأسعار اليومية الحديثة. ما لا تُظهره البيانات يُعلَّم CANNOT TELL. درجة الصحة 1-10 فقط عندما يمكن الحكم.'),
('TRADE_JOURNAL_THESIS_PAGE_SUBTITLE2','en','AI checks your thesis assumptions against recent daily price data. Anything the data cannot show is marked CANNOT TELL. Health score 1-10 only when it can judge.'),
('TRADE_JOURNAL_THESIS_PAGE_SUBTITLE2','ko','AI가 최근 일봉 가격 데이터로 논지의 가정을 확인합니다. 데이터로 알 수 없는 것은 CANNOT TELL로 표시됩니다. 판단할 수 있을 때만 건강 점수(1-10)를 줍니다.'),
('TRADE_JOURNAL_THESIS_PAGE_SUBTITLE2','ru','AI проверяет допущения вашего тезиса по свежим дневным данным цены. Что данные не показывают, помечается CANNOT TELL. Оценка здоровья 1-10 только когда допущения можно оценить.'),
('TRADE_JOURNAL_THESIS_PAGE_SUBTITLE2','zh','AI 根据近期日线价格数据检查您的论点假设。数据无法体现的内容标为 CANNOT TELL。仅在能够判断时才给出 1-10 的健康评分。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('TRADE_JOURNAL_BIAS_PAGE_SUBTITLE2','ar','يفحص صفقاتك بحثًا عن أربعة انحيازات، مع أرباح وخسائر الصفقات المُعلَّمة لكل انحياز.'),
('TRADE_JOURNAL_BIAS_PAGE_SUBTITLE2','en','Checks your trades for four biases, with the P&L of the trades flagged for each bias.'),
('TRADE_JOURNAL_BIAS_PAGE_SUBTITLE2','ko','네 가지 편향을 확인하고, 각 편향으로 표시된 거래의 손익을 보여줍니다.'),
('TRADE_JOURNAL_BIAS_PAGE_SUBTITLE2','ru','Проверяет ваши сделки на четыре искажения и показывает P&L сделок, отмеченных для каждого.'),
('TRADE_JOURNAL_BIAS_PAGE_SUBTITLE2','zh','检查您的交易是否存在四种偏差，并显示各偏差所标记交易的盈亏。'),
('TRADE_JOURNAL_BIAS_SECTION_PNL_IMPACT2','ar','أرباح وخسائر الصفقات المُعلَّمة لكل انحياز'),
('TRADE_JOURNAL_BIAS_SECTION_PNL_IMPACT2','en','P&L of the trades flagged for each bias'),
('TRADE_JOURNAL_BIAS_SECTION_PNL_IMPACT2','ko','각 편향으로 표시된 거래의 손익'),
('TRADE_JOURNAL_BIAS_SECTION_PNL_IMPACT2','ru','P&L сделок, отмеченных для каждого искажения'),
('TRADE_JOURNAL_BIAS_SECTION_PNL_IMPACT2','zh','各偏差所标记交易的盈亏'),
('TRADE_JOURNAL_THESIS_PAGE_SUBTITLE2','ar','يفحص الذكاء الاصطناعي افتراضات فرضيتك مقابل بيانات الأسعار اليومية الحديثة. ما لا تُظهره البيانات يُعلَّم CANNOT TELL. درجة الصحة 1-10 فقط عندما يمكن الحكم.'),
('TRADE_JOURNAL_THESIS_PAGE_SUBTITLE2','en','AI checks your thesis assumptions against recent daily price data. Anything the data cannot show is marked CANNOT TELL. Health score 1-10 only when it can judge.'),
('TRADE_JOURNAL_THESIS_PAGE_SUBTITLE2','ko','AI가 최근 일봉 가격 데이터로 논지의 가정을 확인합니다. 데이터로 알 수 없는 것은 CANNOT TELL로 표시됩니다. 판단할 수 있을 때만 건강 점수(1-10)를 줍니다.'),
('TRADE_JOURNAL_THESIS_PAGE_SUBTITLE2','ru','AI проверяет допущения вашего тезиса по свежим дневным данным цены. Что данные не показывают, помечается CANNOT TELL. Оценка здоровья 1-10 только когда допущения можно оценить.'),
('TRADE_JOURNAL_THESIS_PAGE_SUBTITLE2','zh','AI 根据近期日线价格数据检查您的论点假设。数据无法体现的内容标为 CANNOT TELL。仅在能够判断时才给出 1-10 的健康评分。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
