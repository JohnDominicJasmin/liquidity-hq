-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PM 2026-12-10 (math hunt #1651, F1-F4): the calculators say when a leverage is above the maximum for the margin rate, that the liquidation price is an estimate, that a loss past liquidation is capped, and what the funding breakeven is in dollars.
-- New keys: CALC_LIQ_OVER_MAX_LEV, CALC_LIQ_ESTIMATE_NOTE, CALC_PNL_LIQUIDATED. Row replaced in place: CALC_FUNDING_BREAKEVEN_TIP.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('CALC_LIQ_OVER_MAX_LEV','ar','أعلى من الحد الأقصى للرافعة لنسبة الهامش هذه'),
('CALC_LIQ_OVER_MAX_LEV','en','Above the maximum leverage for this margin rate'),
('CALC_LIQ_OVER_MAX_LEV','ko','이 유지 증거금률의 최대 레버리지를 초과했습니다'),
('CALC_LIQ_OVER_MAX_LEV','ru','Выше максимального плеча для этой ставки маржи'),
('CALC_LIQ_OVER_MAX_LEV','zh','超过该维持保证金率的最大杠杆'),
('CALC_LIQ_ESTIMATE_NOTE','ar','تقدير؛ قد يختلف السعر الدقيق في منصتك قليلًا.'),
('CALC_LIQ_ESTIMATE_NOTE','en','Estimate; your exchange''s exact price can differ slightly.'),
('CALC_LIQ_ESTIMATE_NOTE','ko','추정치입니다. 거래소의 정확한 가격은 약간 다를 수 있습니다.'),
('CALC_LIQ_ESTIMATE_NOTE','ru','Оценка; точная цена на вашей бирже может немного отличаться.'),
('CALC_LIQ_ESTIMATE_NOTE','zh','为估算值；交易所的确切价格可能略有不同。'),
('CALC_PNL_LIQUIDATED','ar','ستتم التصفية قبل هذا السعر'),
('CALC_PNL_LIQUIDATED','en','Liquidated before this price'),
('CALC_PNL_LIQUIDATED','ko','이 가격에 도달하기 전에 청산됩니다'),
('CALC_PNL_LIQUIDATED','ru','Ликвидация наступит раньше этой цены'),
('CALC_PNL_LIQUIDATED','zh','在此价格之前已被强平'),
('CALC_FUNDING_BREAKEVEN_TIP','ar','الربح بالدولار اللازم لتغطية التمويل الذي تدفعه خلال هذه المدة.'),
('CALC_FUNDING_BREAKEVEN_TIP','en','The profit in dollars needed to cover the funding you pay over this hold.'),
('CALC_FUNDING_BREAKEVEN_TIP','ko','이 보유 기간에 지불하는 펀딩비를 메우는 데 필요한 수익(달러)입니다.'),
('CALC_FUNDING_BREAKEVEN_TIP','ru','Прибыль в долларах, нужная, чтобы покрыть фандинг, который вы платите за это время.'),
('CALC_FUNDING_BREAKEVEN_TIP','zh','要抵消本次持仓期间所付资金费所需的盈利（美元）。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('CALC_LIQ_OVER_MAX_LEV','ar','أعلى من الحد الأقصى للرافعة لنسبة الهامش هذه'),
('CALC_LIQ_OVER_MAX_LEV','en','Above the maximum leverage for this margin rate'),
('CALC_LIQ_OVER_MAX_LEV','ko','이 유지 증거금률의 최대 레버리지를 초과했습니다'),
('CALC_LIQ_OVER_MAX_LEV','ru','Выше максимального плеча для этой ставки маржи'),
('CALC_LIQ_OVER_MAX_LEV','zh','超过该维持保证金率的最大杠杆'),
('CALC_LIQ_ESTIMATE_NOTE','ar','تقدير؛ قد يختلف السعر الدقيق في منصتك قليلًا.'),
('CALC_LIQ_ESTIMATE_NOTE','en','Estimate; your exchange''s exact price can differ slightly.'),
('CALC_LIQ_ESTIMATE_NOTE','ko','추정치입니다. 거래소의 정확한 가격은 약간 다를 수 있습니다.'),
('CALC_LIQ_ESTIMATE_NOTE','ru','Оценка; точная цена на вашей бирже может немного отличаться.'),
('CALC_LIQ_ESTIMATE_NOTE','zh','为估算值；交易所的确切价格可能略有不同。'),
('CALC_PNL_LIQUIDATED','ar','ستتم التصفية قبل هذا السعر'),
('CALC_PNL_LIQUIDATED','en','Liquidated before this price'),
('CALC_PNL_LIQUIDATED','ko','이 가격에 도달하기 전에 청산됩니다'),
('CALC_PNL_LIQUIDATED','ru','Ликвидация наступит раньше этой цены'),
('CALC_PNL_LIQUIDATED','zh','在此价格之前已被强平'),
('CALC_FUNDING_BREAKEVEN_TIP','ar','الربح بالدولار اللازم لتغطية التمويل الذي تدفعه خلال هذه المدة.'),
('CALC_FUNDING_BREAKEVEN_TIP','en','The profit in dollars needed to cover the funding you pay over this hold.'),
('CALC_FUNDING_BREAKEVEN_TIP','ko','이 보유 기간에 지불하는 펀딩비를 메우는 데 필요한 수익(달러)입니다.'),
('CALC_FUNDING_BREAKEVEN_TIP','ru','Прибыль в долларах, нужная, чтобы покрыть фандинг, который вы платите за это время.'),
('CALC_FUNDING_BREAKEVEN_TIP','zh','要抵消本次持仓期间所付资金费所需的盈利（美元）。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
