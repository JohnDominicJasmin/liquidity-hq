-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PM 2026-12-10 (math hunt #1651, F7-F9): the journal's win rate leaves break-even trades out and says so; Total P&L says how many trades it does not count; the streak tiles say what order they follow.
-- New keys: TRADE_JOURNAL_STATS_NO_SIZE_NOTE, TRADE_JOURNAL_STATS_STREAK_TIP. Row replaced in place: TRADE_JOURNAL_STATS_WIN_RATE_TOOLTIP.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('TRADE_JOURNAL_STATS_WIN_RATE_TOOLTIP','ar','نسبة الصفقات الحاسمة (الرابحة والخاسرة) التي انتهت بربح. لا تُحتسب الصفقات المتعادلة. قد تعوّض الأرباح الأكبر انخفاض النسبة (انظر متوسط R).'),
('TRADE_JOURNAL_STATS_WIN_RATE_TOOLTIP','en','Share of decided trades (wins and losses) that ended in profit. Break-even trades are not counted. Larger wins can offset a low rate (see Avg R).'),
('TRADE_JOURNAL_STATS_WIN_RATE_TOOLTIP','ko','결정된 거래(수익과 손실) 중 수익으로 끝난 비율입니다. 본전 거래는 포함하지 않습니다. 큰 수익이 낮은 승률을 만회할 수 있습니다(평균 R 참고).'),
('TRADE_JOURNAL_STATS_WIN_RATE_TOOLTIP','ru','Доля решённых сделок (прибыльных и убыточных), закрытых с прибылью. Сделки в ноль не считаются. Крупные прибыли могут компенсировать низкий процент (см. средний R).'),
('TRADE_JOURNAL_STATS_WIN_RATE_TOOLTIP','zh','已分胜负的交易（盈利和亏损）中盈利所占的比例。持平交易不计入。较大的盈利可以抵消较低的胜率（见平均 R）。'),
('TRADE_JOURNAL_STATS_NO_SIZE_NOTE','ar','صفقات بلا حجم: {n}، لا تُحتسب هنا'),
('TRADE_JOURNAL_STATS_NO_SIZE_NOTE','en','Trades with no size: {n}, not counted here'),
('TRADE_JOURNAL_STATS_NO_SIZE_NOTE','ko','규모가 없는 거래: {n}건, 여기에 포함되지 않음'),
('TRADE_JOURNAL_STATS_NO_SIZE_NOTE','ru','Сделки без размера: {n}, здесь не учтены'),
('TRADE_JOURNAL_STATS_NO_SIZE_NOTE','zh','无仓位大小的交易：{n} 笔，未计入此处'),
('TRADE_JOURNAL_STATS_STREAK_TIP','ar','تتبع السلاسل ترتيب فتح الصفقات'),
('TRADE_JOURNAL_STATS_STREAK_TIP','en','Streaks follow the order trades were opened'),
('TRADE_JOURNAL_STATS_STREAK_TIP','ko','연속 기록은 거래를 연 순서를 따릅니다'),
('TRADE_JOURNAL_STATS_STREAK_TIP','ru','Серии считаются в порядке открытия сделок'),
('TRADE_JOURNAL_STATS_STREAK_TIP','zh','连续记录按开仓顺序计算')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('TRADE_JOURNAL_STATS_WIN_RATE_TOOLTIP','ar','نسبة الصفقات الحاسمة (الرابحة والخاسرة) التي انتهت بربح. لا تُحتسب الصفقات المتعادلة. قد تعوّض الأرباح الأكبر انخفاض النسبة (انظر متوسط R).'),
('TRADE_JOURNAL_STATS_WIN_RATE_TOOLTIP','en','Share of decided trades (wins and losses) that ended in profit. Break-even trades are not counted. Larger wins can offset a low rate (see Avg R).'),
('TRADE_JOURNAL_STATS_WIN_RATE_TOOLTIP','ko','결정된 거래(수익과 손실) 중 수익으로 끝난 비율입니다. 본전 거래는 포함하지 않습니다. 큰 수익이 낮은 승률을 만회할 수 있습니다(평균 R 참고).'),
('TRADE_JOURNAL_STATS_WIN_RATE_TOOLTIP','ru','Доля решённых сделок (прибыльных и убыточных), закрытых с прибылью. Сделки в ноль не считаются. Крупные прибыли могут компенсировать низкий процент (см. средний R).'),
('TRADE_JOURNAL_STATS_WIN_RATE_TOOLTIP','zh','已分胜负的交易（盈利和亏损）中盈利所占的比例。持平交易不计入。较大的盈利可以抵消较低的胜率（见平均 R）。'),
('TRADE_JOURNAL_STATS_NO_SIZE_NOTE','ar','صفقات بلا حجم: {n}، لا تُحتسب هنا'),
('TRADE_JOURNAL_STATS_NO_SIZE_NOTE','en','Trades with no size: {n}, not counted here'),
('TRADE_JOURNAL_STATS_NO_SIZE_NOTE','ko','규모가 없는 거래: {n}건, 여기에 포함되지 않음'),
('TRADE_JOURNAL_STATS_NO_SIZE_NOTE','ru','Сделки без размера: {n}, здесь не учтены'),
('TRADE_JOURNAL_STATS_NO_SIZE_NOTE','zh','无仓位大小的交易：{n} 笔，未计入此处'),
('TRADE_JOURNAL_STATS_STREAK_TIP','ar','تتبع السلاسل ترتيب فتح الصفقات'),
('TRADE_JOURNAL_STATS_STREAK_TIP','en','Streaks follow the order trades were opened'),
('TRADE_JOURNAL_STATS_STREAK_TIP','ko','연속 기록은 거래를 연 순서를 따릅니다'),
('TRADE_JOURNAL_STATS_STREAK_TIP','ru','Серии считаются в порядке открытия сделок'),
('TRADE_JOURNAL_STATS_STREAK_TIP','zh','连续记录按开仓顺序计算')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
