-- NOT YET APPLIED TO PROD. DEV applied 2026-12-17 (block below). Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Markets page tip above the table, naming Grade and Signal (owner picture PIC-1, option B). New key MARKETS_HINT_BODY. The ar, ko, ru and zh lines are drafts: QA or a native reader confirms them.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('MARKETS_HINT_BODY','ar','التقييم درجة تقريبية من A إلى F مبنية على الضغط وRSI والفائدة المفتوحة وتفوق الشراء على البيع، والإشارة تُظهر ما الذي يحركه.'),
('MARKETS_HINT_BODY','en','Grade is a rule-of-thumb A to F from squeeze, RSI, open interest and buying against selling. Signal says what is driving it.'),
('MARKETS_HINT_BODY','ko','등급은 스퀴즈, RSI, 미결제약정, 매수 대 매도로 매기는 A–F 경험칙 점수이고, 신호는 그 등급을 움직이는 요인을 보여줍니다.'),
('MARKETS_HINT_BODY','ru','Оценка — ориентировочная шкала A–F по сжатию, RSI, открытому интересу и перевесу покупок или продаж; Сигнал показывает, что её вызывает.'),
('MARKETS_HINT_BODY','zh','评级是根据挤压、RSI、持仓量以及买卖力量对比得出的 A–F 经验分数；信号显示是什么在推动它。')
on conflict (key, locale) do update set value = excluded.value;

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('MARKETS_HINT_BODY','ar','التقييم درجة تقريبية من A إلى F مبنية على الضغط وRSI والفائدة المفتوحة وتفوق الشراء على البيع، والإشارة تُظهر ما الذي يحركه.'),
('MARKETS_HINT_BODY','en','Grade is a rule-of-thumb A to F from squeeze, RSI, open interest and buying against selling. Signal says what is driving it.'),
('MARKETS_HINT_BODY','ko','등급은 스퀴즈, RSI, 미결제약정, 매수 대 매도로 매기는 A–F 경험칙 점수이고, 신호는 그 등급을 움직이는 요인을 보여줍니다.'),
('MARKETS_HINT_BODY','ru','Оценка — ориентировочная шкала A–F по сжатию, RSI, открытому интересу и перевесу покупок или продаж; Сигнал показывает, что её вызывает.'),
('MARKETS_HINT_BODY','zh','评级是根据挤压、RSI、持仓量以及买卖力量对比得出的 A–F 经验分数；信号显示是什么在推动它。')
on conflict (key, locale) do update set value = excluded.value;
