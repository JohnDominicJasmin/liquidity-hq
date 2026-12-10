-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The News header names every feed the app actually reads (it left out Fox News Politics, NBC News, Politico and BBC Business). New key NEWS_SOURCE_LIST2; proper names, the same in every language. 1 key x 5 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('NEWS_SOURCE_LIST2','ar','BBC · Al Jazeera · Fox News Politics · NBC News · Politico · CoinDesk · CoinTelegraph · Decrypt · The Block · Bitcoin Magazine · Finnhub'),
('NEWS_SOURCE_LIST2','en','BBC · Al Jazeera · Fox News Politics · NBC News · Politico · CoinDesk · CoinTelegraph · Decrypt · The Block · Bitcoin Magazine · Finnhub'),
('NEWS_SOURCE_LIST2','ko','BBC · Al Jazeera · Fox News Politics · NBC News · Politico · CoinDesk · CoinTelegraph · Decrypt · The Block · Bitcoin Magazine · Finnhub'),
('NEWS_SOURCE_LIST2','ru','BBC · Al Jazeera · Fox News Politics · NBC News · Politico · CoinDesk · CoinTelegraph · Decrypt · The Block · Bitcoin Magazine · Finnhub'),
('NEWS_SOURCE_LIST2','zh','BBC · Al Jazeera · Fox News Politics · NBC News · Politico · CoinDesk · CoinTelegraph · Decrypt · The Block · Bitcoin Magazine · Finnhub')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('NEWS_SOURCE_LIST2','ar','BBC · Al Jazeera · Fox News Politics · NBC News · Politico · CoinDesk · CoinTelegraph · Decrypt · The Block · Bitcoin Magazine · Finnhub'),
('NEWS_SOURCE_LIST2','en','BBC · Al Jazeera · Fox News Politics · NBC News · Politico · CoinDesk · CoinTelegraph · Decrypt · The Block · Bitcoin Magazine · Finnhub'),
('NEWS_SOURCE_LIST2','ko','BBC · Al Jazeera · Fox News Politics · NBC News · Politico · CoinDesk · CoinTelegraph · Decrypt · The Block · Bitcoin Magazine · Finnhub'),
('NEWS_SOURCE_LIST2','ru','BBC · Al Jazeera · Fox News Politics · NBC News · Politico · CoinDesk · CoinTelegraph · Decrypt · The Block · Bitcoin Magazine · Finnhub'),
('NEWS_SOURCE_LIST2','zh','BBC · Al Jazeera · Fox News Politics · NBC News · Politico · CoinDesk · CoinTelegraph · Decrypt · The Block · Bitcoin Magazine · Finnhub')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
