-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PM-B58: the News header ended '... Finnhub · 40 alerts' (40 of what?). It now ends 'Stories loaded: 40'. New key; the old one stays defined and unused. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('NEWS_ALERT_COUNT2','ar','المقالات المحمّلة: {count}'),
('NEWS_ALERT_COUNT2','en','Stories loaded: {count}'),
('NEWS_ALERT_COUNT2','ko','불러온 기사: {count}'),
('NEWS_ALERT_COUNT2','ru','Загружено материалов: {count}'),
('NEWS_ALERT_COUNT2','zh','已加载文章：{count}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('NEWS_ALERT_COUNT2','ar','المقالات المحمّلة: {count}'),
('NEWS_ALERT_COUNT2','en','Stories loaded: {count}'),
('NEWS_ALERT_COUNT2','ko','불러온 기사: {count}'),
('NEWS_ALERT_COUNT2','ru','Загружено материалов: {count}'),
('NEWS_ALERT_COUNT2','zh','已加载文章：{count}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
