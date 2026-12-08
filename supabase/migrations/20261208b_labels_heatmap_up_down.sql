-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The heatmap's up and down counts as words (#2875 Scanners item 3).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('COIN_HEATMAP_DOWN_COUNT','ar','{n} هابطة'),
('COIN_HEATMAP_DOWN_COUNT','en','{n} down'),
('COIN_HEATMAP_DOWN_COUNT','ko','하락 {n}'),
('COIN_HEATMAP_DOWN_COUNT','ru','{n} падают'),
('COIN_HEATMAP_DOWN_COUNT','zh','{n} 下跌'),
('COIN_HEATMAP_UP_COUNT','ar','{n} صاعدة'),
('COIN_HEATMAP_UP_COUNT','en','{n} up'),
('COIN_HEATMAP_UP_COUNT','ko','상승 {n}'),
('COIN_HEATMAP_UP_COUNT','ru','{n} растут'),
('COIN_HEATMAP_UP_COUNT','zh','{n} 上涨')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('COIN_HEATMAP_DOWN_COUNT','ar','{n} هابطة'),
('COIN_HEATMAP_DOWN_COUNT','en','{n} down'),
('COIN_HEATMAP_DOWN_COUNT','ko','하락 {n}'),
('COIN_HEATMAP_DOWN_COUNT','ru','{n} падают'),
('COIN_HEATMAP_DOWN_COUNT','zh','{n} 下跌'),
('COIN_HEATMAP_UP_COUNT','ar','{n} صاعدة'),
('COIN_HEATMAP_UP_COUNT','en','{n} up'),
('COIN_HEATMAP_UP_COUNT','ko','상승 {n}'),
('COIN_HEATMAP_UP_COUNT','ru','{n} растут'),
('COIN_HEATMAP_UP_COUNT','zh','{n} 上涨')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
