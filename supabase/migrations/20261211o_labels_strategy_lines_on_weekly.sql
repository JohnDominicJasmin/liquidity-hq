-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- QA matrix (PM, 2026-12-10): the EMA stack and the EMA cross drew nothing on 1w and 1M. They now draw every line the loaded history allows, with no call, and the strategy panel says which line needs more history. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('STRAT_LINES_ONLY_OK','ar','على {tf} تُرسم الخطوط فقط، دون إشارة شراء أو بيع.'),
('STRAT_LINES_ONLY_OK','en','On {tf} only the lines are drawn, with no buy or sell call.'),
('STRAT_LINES_ONLY_OK','ko','{tf}에서는 선만 그려지며 매수·매도 판단은 없습니다.'),
('STRAT_LINES_ONLY_OK','ru','На {tf} рисуются только линии, без сигнала на покупку или продажу.'),
('STRAT_LINES_ONLY_OK','zh','在 {tf} 周期上只绘制线条，不给出买入或卖出判断。'),
('STRAT_LINES_ONLY_MISSING','ar','على {tf} تُرسم الخطوط فقط، دون إشارة شراء أو بيع. لم تُرسم بعد: {missing}. المطلوب {need} شمعة {tf} والمحمّل {have}.'),
('STRAT_LINES_ONLY_MISSING','en','On {tf} only the lines are drawn, with no buy or sell call. Not drawn yet: {missing}. {need} {tf} candles are needed; {have} loaded.'),
('STRAT_LINES_ONLY_MISSING','ko','{tf}에서는 선만 그려지며 매수·매도 판단은 없습니다. 아직 그려지지 않은 선: {missing}. {tf} 캔들 {need}개가 필요하고 {have}개가 불러와졌습니다.'),
('STRAT_LINES_ONLY_MISSING','ru','На {tf} рисуются только линии, без сигнала на покупку или продажу. Пока не нарисованы: {missing}. Нужно свечей {tf}: {need}, загружено: {have}.'),
('STRAT_LINES_ONLY_MISSING','zh','在 {tf} 周期上只绘制线条，不给出买入或卖出判断。尚未绘制：{missing}。需要 {need} 根 {tf} K 线，已加载 {have} 根。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('STRAT_LINES_ONLY_OK','ar','على {tf} تُرسم الخطوط فقط، دون إشارة شراء أو بيع.'),
('STRAT_LINES_ONLY_OK','en','On {tf} only the lines are drawn, with no buy or sell call.'),
('STRAT_LINES_ONLY_OK','ko','{tf}에서는 선만 그려지며 매수·매도 판단은 없습니다.'),
('STRAT_LINES_ONLY_OK','ru','На {tf} рисуются только линии, без сигнала на покупку или продажу.'),
('STRAT_LINES_ONLY_OK','zh','在 {tf} 周期上只绘制线条，不给出买入或卖出判断。'),
('STRAT_LINES_ONLY_MISSING','ar','على {tf} تُرسم الخطوط فقط، دون إشارة شراء أو بيع. لم تُرسم بعد: {missing}. المطلوب {need} شمعة {tf} والمحمّل {have}.'),
('STRAT_LINES_ONLY_MISSING','en','On {tf} only the lines are drawn, with no buy or sell call. Not drawn yet: {missing}. {need} {tf} candles are needed; {have} loaded.'),
('STRAT_LINES_ONLY_MISSING','ko','{tf}에서는 선만 그려지며 매수·매도 판단은 없습니다. 아직 그려지지 않은 선: {missing}. {tf} 캔들 {need}개가 필요하고 {have}개가 불러와졌습니다.'),
('STRAT_LINES_ONLY_MISSING','ru','На {tf} рисуются только линии, без сигнала на покупку или продажу. Пока не нарисованы: {missing}. Нужно свечей {tf}: {need}, загружено: {have}.'),
('STRAT_LINES_ONLY_MISSING','zh','在 {tf} 周期上只绘制线条，不给出买入或卖出判断。尚未绘制：{missing}。需要 {need} 根 {tf} K 线，已加载 {have} 根。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
