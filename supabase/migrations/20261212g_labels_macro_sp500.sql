-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PM-B59: the Correlation page's macro tile was headed 'SPX', which is also the SPX6900 coin elsewhere in the app. It reads 'S&P 500'. New key. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('MACRO_STRIP_SPX_LABEL','ar','S&P 500'),
('MACRO_STRIP_SPX_LABEL','en','S&P 500'),
('MACRO_STRIP_SPX_LABEL','ko','S&P 500'),
('MACRO_STRIP_SPX_LABEL','ru','S&P 500'),
('MACRO_STRIP_SPX_LABEL','zh','标普 500')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('MACRO_STRIP_SPX_LABEL','ar','S&P 500'),
('MACRO_STRIP_SPX_LABEL','en','S&P 500'),
('MACRO_STRIP_SPX_LABEL','ko','S&P 500'),
('MACRO_STRIP_SPX_LABEL','ru','S&P 500'),
('MACRO_STRIP_SPX_LABEL','zh','标普 500')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
