-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- NEXT BATCH (PM 2026-12-10, #1185): the two 'setup forming' chart tips describe and no longer advise (the closing 'wait for confirmation, do not enter early' sentence is gone).
-- Keys: CHART_SETUP_FORMING_TIP_SUPPORT, CHART_SETUP_FORMING_TIP_RESISTANCE. Idempotent upsert.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('CHART_SETUP_FORMING_TIP_SUPPORT','ar','تقاطع الضغط مع الدعم (منفصل عن إشارة الشراء/البيع في الرسم البياني) - لم يتطابق الضغط مع مستوى الدعم بعد.'),
('CHART_SETUP_FORMING_TIP_SUPPORT','en','Squeeze + support confluence (separate from the chart''s own Buy/Sell signal) - the squeeze and the support level aren''t lined up yet.'),
('CHART_SETUP_FORMING_TIP_SUPPORT','ko','스퀴즈와 지지선이 겹치는 구간입니다(차트의 매수/매도 신호와는 별개). 스퀴즈와 지지선이 아직 정렬되지 않았습니다.'),
('CHART_SETUP_FORMING_TIP_SUPPORT','ru','Совпадение сквиза и поддержки (отдельно от сигнала покупки/продажи на графике): сквиз и уровень поддержки пока не совпали.'),
('CHART_SETUP_FORMING_TIP_SUPPORT','zh','挤压与支撑位的汇合（与图表自身的买入/卖出信号无关）——挤压与支撑位尚未对齐。'),
('CHART_SETUP_FORMING_TIP_RESISTANCE','ar','تقاطع الضغط مع المقاومة (منفصل عن إشارة الشراء/البيع في الرسم البياني) - لم يتطابق الضغط مع مستوى المقاومة بعد.'),
('CHART_SETUP_FORMING_TIP_RESISTANCE','en','Squeeze + resistance confluence (separate from the chart''s own Buy/Sell signal) - the squeeze and the resistance level aren''t lined up yet.'),
('CHART_SETUP_FORMING_TIP_RESISTANCE','ko','스퀴즈와 저항선이 겹치는 구간입니다(차트의 매수/매도 신호와는 별개). 스퀴즈와 저항선이 아직 정렬되지 않았습니다.'),
('CHART_SETUP_FORMING_TIP_RESISTANCE','ru','Совпадение сквиза и сопротивления (отдельно от сигнала покупки/продажи на графике): сквиз и уровень сопротивления пока не совпали.'),
('CHART_SETUP_FORMING_TIP_RESISTANCE','zh','挤压与阻力位的汇合（与图表自身的买入/卖出信号无关）——挤压与阻力位尚未对齐。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('CHART_SETUP_FORMING_TIP_SUPPORT','ar','تقاطع الضغط مع الدعم (منفصل عن إشارة الشراء/البيع في الرسم البياني) - لم يتطابق الضغط مع مستوى الدعم بعد.'),
('CHART_SETUP_FORMING_TIP_SUPPORT','en','Squeeze + support confluence (separate from the chart''s own Buy/Sell signal) - the squeeze and the support level aren''t lined up yet.'),
('CHART_SETUP_FORMING_TIP_SUPPORT','ko','스퀴즈와 지지선이 겹치는 구간입니다(차트의 매수/매도 신호와는 별개). 스퀴즈와 지지선이 아직 정렬되지 않았습니다.'),
('CHART_SETUP_FORMING_TIP_SUPPORT','ru','Совпадение сквиза и поддержки (отдельно от сигнала покупки/продажи на графике): сквиз и уровень поддержки пока не совпали.'),
('CHART_SETUP_FORMING_TIP_SUPPORT','zh','挤压与支撑位的汇合（与图表自身的买入/卖出信号无关）——挤压与支撑位尚未对齐。'),
('CHART_SETUP_FORMING_TIP_RESISTANCE','ar','تقاطع الضغط مع المقاومة (منفصل عن إشارة الشراء/البيع في الرسم البياني) - لم يتطابق الضغط مع مستوى المقاومة بعد.'),
('CHART_SETUP_FORMING_TIP_RESISTANCE','en','Squeeze + resistance confluence (separate from the chart''s own Buy/Sell signal) - the squeeze and the resistance level aren''t lined up yet.'),
('CHART_SETUP_FORMING_TIP_RESISTANCE','ko','스퀴즈와 저항선이 겹치는 구간입니다(차트의 매수/매도 신호와는 별개). 스퀴즈와 저항선이 아직 정렬되지 않았습니다.'),
('CHART_SETUP_FORMING_TIP_RESISTANCE','ru','Совпадение сквиза и сопротивления (отдельно от сигнала покупки/продажи на графике): сквиз и уровень сопротивления пока не совпали.'),
('CHART_SETUP_FORMING_TIP_RESISTANCE','zh','挤压与阻力位的汇合（与图表自身的买入/卖出信号无关）——挤压与阻力位尚未对齐。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
