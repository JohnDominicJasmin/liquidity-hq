-- NOT YET APPLIED TO ANY DATABASE. Held with the next release (PM, 31 Dec); NOT for this release's DEV or PROD. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- About's data sources: the Bybit row names the coins Binance does not list instead of a list of coins, and the prices row names OKX and Hyperliquid as backups, as the FAQ does. Rewritten in place (true for the code before this release too). Upsert only, en ko zh ru ar (both keys have ar rows).
-- THE VALUES THESE ROWS REPLACE:
--   ABOUT_DATA_SOURCE_ALTCOINS_LABEL en: HYPE, PEPE, BONK (all five locales)
--   ABOUT_DATA_SOURCE_ALTCOINS_LABEL ko: (none, new)
--   ABOUT_DATA_SOURCE_ALTCOINS_LABEL zh: (none, new)
--   ABOUT_DATA_SOURCE_ALTCOINS_LABEL ru: (none, new)
--   ABOUT_DATA_SOURCE_ALTCOINS_LABEL ar: (none, new)
--   ABOUT_DATA_SOURCE_PRICES_VALUE en: Binance and Bybit WebSocket + REST - 50 markets (majors, alts, memes, gold)
--   ABOUT_DATA_SOURCE_PRICES_VALUE ko: (none, new)
--   ABOUT_DATA_SOURCE_PRICES_VALUE zh: (none, new)
--   ABOUT_DATA_SOURCE_PRICES_VALUE ru: (none, new)
--   ABOUT_DATA_SOURCE_PRICES_VALUE ar: (none, new)
-- md5 of each value:
--   ABOUT_DATA_SOURCE_ALTCOINS_LABEL en cacbdf061586837f2091f02c9b67cb41
--   ABOUT_DATA_SOURCE_ALTCOINS_LABEL ko bfe6c37fda96a6f02762c2e78068d05b
--   ABOUT_DATA_SOURCE_ALTCOINS_LABEL zh 9fe2a99db1d4580aa0eaa543d98fdf3a
--   ABOUT_DATA_SOURCE_ALTCOINS_LABEL ru cbaaf97cc6753dd9e986c8ab97c154a4
--   ABOUT_DATA_SOURCE_ALTCOINS_LABEL ar c4ea5d5eb547b41ab4bfc594f7efe8e2
--   ABOUT_DATA_SOURCE_PRICES_VALUE en 8f68800bb3a995fe0ee20aa445fae110
--   ABOUT_DATA_SOURCE_PRICES_VALUE ko 91d57b6bd0ec1e87299109ee0496088b
--   ABOUT_DATA_SOURCE_PRICES_VALUE zh 5d40c8aa5786313c7da6c8aac96868e8
--   ABOUT_DATA_SOURCE_PRICES_VALUE ru fc9f992b684230163ee7d74d04abee6b
--   ABOUT_DATA_SOURCE_PRICES_VALUE ar ce54d6c96a146c2f69ed3533796b309a

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('ABOUT_DATA_SOURCE_ALTCOINS_LABEL','en','Coins Binance does not list'),
  ('ABOUT_DATA_SOURCE_ALTCOINS_LABEL','ko','Binance에 없는 코인'),
  ('ABOUT_DATA_SOURCE_ALTCOINS_LABEL','zh','Binance 未上线的币种'),
  ('ABOUT_DATA_SOURCE_ALTCOINS_LABEL','ru','Монеты, которых нет на Binance'),
  ('ABOUT_DATA_SOURCE_ALTCOINS_LABEL','ar','العملات غير المدرجة في Binance'),
  ('ABOUT_DATA_SOURCE_PRICES_VALUE','en','Binance and Bybit WebSocket + REST - 50 markets (majors, alts, memes, gold). OKX is a backup for chart candles, Hyperliquid for a few prices.'),
  ('ABOUT_DATA_SOURCE_PRICES_VALUE','ko','바이낸스·바이비트 WebSocket + REST - 50개 시장 (메이저, 알트, 밈코인, 금). OKX는 차트 캔들, Hyperliquid는 일부 가격의 보조 소스입니다.'),
  ('ABOUT_DATA_SOURCE_PRICES_VALUE','zh','币安与 Bybit WebSocket + REST - 50个市场（主流币、山寨币、meme币、黄金）。OKX 是图表 K 线的备用来源，Hyperliquid 是少数价格的备用来源。'),
  ('ABOUT_DATA_SOURCE_PRICES_VALUE','ru','Binance и Bybit WebSocket + REST - 50 рынков (основные монеты, альты, мемкоины, золото). OKX служит запасным источником свечей графика, Hyperliquid запасным источником некоторых цен.'),
  ('ABOUT_DATA_SOURCE_PRICES_VALUE','ar','Binance وBybit WebSocket + REST - 50 سوقًا (العملات الرئيسية، البدائل، عملات الميم، الذهب). ويُعد OKX مصدرًا احتياطيًا لشموع الرسم البياني، وHyperliquid لبعض الأسعار.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('ABOUT_DATA_SOURCE_ALTCOINS_LABEL','en','Coins Binance does not list'),
  ('ABOUT_DATA_SOURCE_ALTCOINS_LABEL','ko','Binance에 없는 코인'),
  ('ABOUT_DATA_SOURCE_ALTCOINS_LABEL','zh','Binance 未上线的币种'),
  ('ABOUT_DATA_SOURCE_ALTCOINS_LABEL','ru','Монеты, которых нет на Binance'),
  ('ABOUT_DATA_SOURCE_ALTCOINS_LABEL','ar','العملات غير المدرجة في Binance'),
  ('ABOUT_DATA_SOURCE_PRICES_VALUE','en','Binance and Bybit WebSocket + REST - 50 markets (majors, alts, memes, gold). OKX is a backup for chart candles, Hyperliquid for a few prices.'),
  ('ABOUT_DATA_SOURCE_PRICES_VALUE','ko','바이낸스·바이비트 WebSocket + REST - 50개 시장 (메이저, 알트, 밈코인, 금). OKX는 차트 캔들, Hyperliquid는 일부 가격의 보조 소스입니다.'),
  ('ABOUT_DATA_SOURCE_PRICES_VALUE','zh','币安与 Bybit WebSocket + REST - 50个市场（主流币、山寨币、meme币、黄金）。OKX 是图表 K 线的备用来源，Hyperliquid 是少数价格的备用来源。'),
  ('ABOUT_DATA_SOURCE_PRICES_VALUE','ru','Binance и Bybit WebSocket + REST - 50 рынков (основные монеты, альты, мемкоины, золото). OKX служит запасным источником свечей графика, Hyperliquid запасным источником некоторых цен.'),
  ('ABOUT_DATA_SOURCE_PRICES_VALUE','ar','Binance وBybit WebSocket + REST - 50 سوقًا (العملات الرئيسية، البدائل، عملات الميم، الذهب). ويُعد OKX مصدرًا احتياطيًا لشموع الرسم البياني، وHyperliquid لبعض الأسعار.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
