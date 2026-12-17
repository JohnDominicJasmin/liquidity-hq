-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- NEXT BATCH, not in the 2026-12 release (PM 2026-12-10, #1651 journal hunt): the close time of a trade, the exit-price message, the streak tooltip.
-- New keys: TRADE_JOURNAL_CLOSE_EXIT_INVALID, TRADE_JOURNAL_STATS_NO_CLOSE_TIME_NOTE. Reworded: TRADE_JOURNAL_STATS_STREAK_TIP (earlier file holds the older row). Idempotent upsert.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('TRADE_JOURNAL_CLOSE_EXIT_INVALID','ar','أدخل سعر خروج أكبر من 0.'),
('TRADE_JOURNAL_CLOSE_EXIT_INVALID','en','Enter an exit price above 0.'),
('TRADE_JOURNAL_CLOSE_EXIT_INVALID','ko','0보다 큰 청산 가격을 입력하세요.'),
('TRADE_JOURNAL_CLOSE_EXIT_INVALID','ru','Введите цену выхода больше 0.'),
('TRADE_JOURNAL_CLOSE_EXIT_INVALID','zh','请输入大于 0 的平仓价格。'),
('TRADE_JOURNAL_STATS_NO_CLOSE_TIME_NOTE','ar','الصفقات التي أُغلقت قبل حفظ أوقات الإغلاق: {n}. تُرتَّب حسب وقت فتحها.'),
('TRADE_JOURNAL_STATS_NO_CLOSE_TIME_NOTE','en','Trades closed before close times were kept: {n}. They are ordered by when they were opened.'),
('TRADE_JOURNAL_STATS_NO_CLOSE_TIME_NOTE','ko','청산 시각을 기록하기 전에 청산된 거래: {n}건. 이 거래들은 진입한 순서로 정렬됩니다.'),
('TRADE_JOURNAL_STATS_NO_CLOSE_TIME_NOTE','ru','Сделки, закрытые до того, как стало сохраняться время закрытия: {n}. Они упорядочены по времени открытия.'),
('TRADE_JOURNAL_STATS_NO_CLOSE_TIME_NOTE','zh','在记录平仓时间之前已平仓的交易：{n} 笔。这些交易按开仓时间排序。'),
('TRADE_JOURNAL_STATS_STREAK_TIP','ar','تُحسب السلاسل بترتيب إغلاق الصفقات. أما الصفقات التي لا يوجد لها وقت إغلاق مسجّل فبترتيب فتحها.'),
('TRADE_JOURNAL_STATS_STREAK_TIP','en','Streaks follow the order trades were closed. Trades with no recorded close time follow the order they were opened.'),
('TRADE_JOURNAL_STATS_STREAK_TIP','ko','연속 기록은 거래를 청산한 순서를 따릅니다. 청산 시각이 기록되지 않은 거래는 진입한 순서를 따릅니다.'),
('TRADE_JOURNAL_STATS_STREAK_TIP','ru','Серии считаются в порядке закрытия сделок. Сделки без записанного времени закрытия идут в порядке открытия.'),
('TRADE_JOURNAL_STATS_STREAK_TIP','zh','连续记录按交易的平仓顺序计算。没有记录平仓时间的交易按开仓顺序计算。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('TRADE_JOURNAL_CLOSE_EXIT_INVALID','ar','أدخل سعر خروج أكبر من 0.'),
('TRADE_JOURNAL_CLOSE_EXIT_INVALID','en','Enter an exit price above 0.'),
('TRADE_JOURNAL_CLOSE_EXIT_INVALID','ko','0보다 큰 청산 가격을 입력하세요.'),
('TRADE_JOURNAL_CLOSE_EXIT_INVALID','ru','Введите цену выхода больше 0.'),
('TRADE_JOURNAL_CLOSE_EXIT_INVALID','zh','请输入大于 0 的平仓价格。'),
('TRADE_JOURNAL_STATS_NO_CLOSE_TIME_NOTE','ar','الصفقات التي أُغلقت قبل حفظ أوقات الإغلاق: {n}. تُرتَّب حسب وقت فتحها.'),
('TRADE_JOURNAL_STATS_NO_CLOSE_TIME_NOTE','en','Trades closed before close times were kept: {n}. They are ordered by when they were opened.'),
('TRADE_JOURNAL_STATS_NO_CLOSE_TIME_NOTE','ko','청산 시각을 기록하기 전에 청산된 거래: {n}건. 이 거래들은 진입한 순서로 정렬됩니다.'),
('TRADE_JOURNAL_STATS_NO_CLOSE_TIME_NOTE','ru','Сделки, закрытые до того, как стало сохраняться время закрытия: {n}. Они упорядочены по времени открытия.'),
('TRADE_JOURNAL_STATS_NO_CLOSE_TIME_NOTE','zh','在记录平仓时间之前已平仓的交易：{n} 笔。这些交易按开仓时间排序。'),
('TRADE_JOURNAL_STATS_STREAK_TIP','ar','تُحسب السلاسل بترتيب إغلاق الصفقات. أما الصفقات التي لا يوجد لها وقت إغلاق مسجّل فبترتيب فتحها.'),
('TRADE_JOURNAL_STATS_STREAK_TIP','en','Streaks follow the order trades were closed. Trades with no recorded close time follow the order they were opened.'),
('TRADE_JOURNAL_STATS_STREAK_TIP','ko','연속 기록은 거래를 청산한 순서를 따릅니다. 청산 시각이 기록되지 않은 거래는 진입한 순서를 따릅니다.'),
('TRADE_JOURNAL_STATS_STREAK_TIP','ru','Серии считаются в порядке закрытия сделок. Сделки без записанного времени закрытия идут в порядке открытия.'),
('TRADE_JOURNAL_STATS_STREAK_TIP','zh','连续记录按交易的平仓顺序计算。没有记录平仓时间的交易按开仓顺序计算。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
