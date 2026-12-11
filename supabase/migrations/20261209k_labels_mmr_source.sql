-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Liquidation calculator: the caption under the maintenance margin when it was filled from Bybit.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('CALC_LIQ_MMR_SOURCE','ar','Bybit، الشريحة الأولى'),
('CALC_LIQ_MMR_SOURCE','en','Bybit, first tier'),
('CALC_LIQ_MMR_SOURCE','ko','Bybit 첫 구간'),
('CALC_LIQ_MMR_SOURCE','ru','Bybit, первый уровень'),
('CALC_LIQ_MMR_SOURCE','zh','Bybit，第一档')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('CALC_LIQ_MMR_SOURCE','ar','Bybit، الشريحة الأولى'),
('CALC_LIQ_MMR_SOURCE','en','Bybit, first tier'),
('CALC_LIQ_MMR_SOURCE','ko','Bybit 첫 구간'),
('CALC_LIQ_MMR_SOURCE','ru','Bybit, первый уровень'),
('CALC_LIQ_MMR_SOURCE','zh','Bybit，第一档')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
