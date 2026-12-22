-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The RSI layer chip says why it is on when the RSI divergence strategy forces the pane (QA matrix 2026-12-21): 'RSI (used by RSI divergence)'. 1 key x 5 languages. ko/zh/ru/ar are AI-drafted and not read by a native speaker.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('STRATEGY_PANEL_LAYER_RSI_BY_STRATEGY','en','RSI (used by {strategy})'),
('STRATEGY_PANEL_LAYER_RSI_BY_STRATEGY','ko','RSI ({strategy} 사용 중)'),
('STRATEGY_PANEL_LAYER_RSI_BY_STRATEGY','zh','RSI（{strategy}使用中）'),
('STRATEGY_PANEL_LAYER_RSI_BY_STRATEGY','ru','RSI (используется: {strategy})'),
('STRATEGY_PANEL_LAYER_RSI_BY_STRATEGY','ar','RSI (يستخدمه {strategy})')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('STRATEGY_PANEL_LAYER_RSI_BY_STRATEGY','en','RSI (used by {strategy})'),
('STRATEGY_PANEL_LAYER_RSI_BY_STRATEGY','ko','RSI ({strategy} 사용 중)'),
('STRATEGY_PANEL_LAYER_RSI_BY_STRATEGY','zh','RSI（{strategy}使用中）'),
('STRATEGY_PANEL_LAYER_RSI_BY_STRATEGY','ru','RSI (используется: {strategy})'),
('STRATEGY_PANEL_LAYER_RSI_BY_STRATEGY','ar','RSI (يستخدمه {strategy})')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
