-- NOT YET APPLIED TO PROD. DEV applied 2026-12-18 (block below). Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Buy and Sell text inside the Arena chart's EMA signal markers (QA #74 follow-up): two new short words that fit the marker's 25 px arrow. New keys CHART_EMA_MARK_BUY and CHART_EMA_MARK_SELL.
-- English keeps Buy and Sell. Russian uses the 4 to 5 letter long and short words (Лонг, Шорт) because ПОКУПКА does not fit the arrow; Arabic uses the same word for long and buy, as the rest of the app does.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('CHART_EMA_MARK_BUY','ar','شراء'),
('CHART_EMA_MARK_SELL','ar','بيع'),
('CHART_EMA_MARK_BUY','en','Buy'),
('CHART_EMA_MARK_SELL','en','Sell'),
('CHART_EMA_MARK_BUY','ko','매수'),
('CHART_EMA_MARK_SELL','ko','매도'),
('CHART_EMA_MARK_BUY','ru','Лонг'),
('CHART_EMA_MARK_SELL','ru','Шорт'),
('CHART_EMA_MARK_BUY','zh','买入'),
('CHART_EMA_MARK_SELL','zh','卖出')
on conflict (key, locale) do update set value = excluded.value;

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('CHART_EMA_MARK_BUY','ar','شراء'),
('CHART_EMA_MARK_SELL','ar','بيع'),
('CHART_EMA_MARK_BUY','en','Buy'),
('CHART_EMA_MARK_SELL','en','Sell'),
('CHART_EMA_MARK_BUY','ko','매수'),
('CHART_EMA_MARK_SELL','ko','매도'),
('CHART_EMA_MARK_BUY','ru','Лонг'),
('CHART_EMA_MARK_SELL','ru','Шорт'),
('CHART_EMA_MARK_BUY','zh','买入'),
('CHART_EMA_MARK_SELL','zh','卖出')
on conflict (key, locale) do update set value = excluded.value;
