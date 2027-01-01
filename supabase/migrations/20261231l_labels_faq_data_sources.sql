-- NOT YET APPLIED TO ANY DATABASE. Held with the next release (PM, 31 Dec); NOT for this release's DEV or PROD. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The FAQ's data-sources answer names each exchange for what the code takes from it. Rewritten in place: true for the code before this release too. Upsert only, en ko zh ru ar (the key has an ar row).
-- THE VALUES THESE ROWS REPLACE:
--   FAQ_Q_DATA_SOURCES_A2 en: Price, funding and open interest come from Binance and Bybit (funding falls back to Binance when Bybit's is missing). Long/short ratios ... (PROD lhq_labels, read 31 Dec; the ko, zh, ru and ar rows likewise)
--   FAQ_Q_DATA_SOURCES_A2 ko: (none, new)
--   FAQ_Q_DATA_SOURCES_A2 zh: (none, new)
--   FAQ_Q_DATA_SOURCES_A2 ru: (none, new)
--   FAQ_Q_DATA_SOURCES_A2 ar: (none, new)
-- md5 of each value:
--   FAQ_Q_DATA_SOURCES_A2 en e84b5f1f8b11b2c8edec2aca910f69e8
--   FAQ_Q_DATA_SOURCES_A2 ko db23183331f68c34eeb671bcbce37238
--   FAQ_Q_DATA_SOURCES_A2 zh f778d2f9f32cb004ca2b1cc6c66c4618
--   FAQ_Q_DATA_SOURCES_A2 ru f2e777fce1384498b48109dd2441a6ac
--   FAQ_Q_DATA_SOURCES_A2 ar 1b10faf02be6e545511313e083ee5d7d

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('FAQ_Q_DATA_SOURCES_A2','en','Prices, chart candles, funding, open interest, long/short ratios and liquidations come from the exchanges Binance and Bybit. OKX is a backup for chart candles, and Hyperliquid a backup for a few prices and the source of the Arena''s liquidation bands. News comes from Finnhub and the RSS feeds of news publishers, and the Fear & Greed index from Alternative.me. The Privacy Policy lists every provider. We do not guarantee the accuracy, completeness, or availability of any third-party feed.'),
  ('FAQ_Q_DATA_SOURCES_A2','ko','가격, 차트 캔들, 펀딩, 미결제약정, 롱/숏 비율, 청산 데이터는 Binance와 Bybit 거래소에서 가져옵니다. OKX는 차트 캔들의 보조 소스이고, Hyperliquid는 일부 가격의 보조 소스이자 Arena 청산 구간의 출처입니다. 뉴스는 Finnhub와 언론사 RSS 피드에서, 공포·탐욕 지수는 Alternative.me에서 가져옵니다. 모든 제공처는 개인정보 처리방침에 나와 있습니다. 제3자 피드의 정확성, 완전성, 가용성은 보장하지 않습니다.'),
  ('FAQ_Q_DATA_SOURCES_A2','zh','价格、图表 K 线、资金费率、持仓量、多空比例和爆仓数据来自 Binance 和 Bybit 交易所。OKX 是图表 K 线的备用来源，Hyperliquid 是少数价格的备用来源，也是 Arena 清算区间的数据来源。新闻来自 Finnhub 和新闻机构的 RSS 源，恐惧与贪婪指数来自 Alternative.me。隐私政策列出了所有数据提供方。我们不保证任何第三方数据源的准确性、完整性或可用性。'),
  ('FAQ_Q_DATA_SOURCES_A2','ru','Цены, свечи графика, финансирование, открытый интерес, доля лонгов и шортов и ликвидации берутся с бирж Binance и Bybit. OKX служит запасным источником свечей графика, а Hyperliquid запасным источником некоторых цен и источником зон ликвидаций в Arena. Новости приходят от Finnhub и из RSS-лент издателей, индекс страха и жадности от Alternative.me. Все поставщики перечислены в Политике конфиденциальности. Мы не гарантируем точность, полноту и доступность сторонних источников.'),
  ('FAQ_Q_DATA_SOURCES_A2','ar','تأتي الأسعار وشموع الرسم البياني والتمويل والفائدة المفتوحة ونسب الشراء/البيع والتصفيات من منصتي Binance وBybit. ويُعد OKX مصدرًا احتياطيًا لشموع الرسم البياني، وHyperliquid مصدرًا احتياطيًا لبعض الأسعار ومصدر نطاقات التصفية في Arena. الأخبار من Finnhub وتغذيات RSS للناشرين، ومؤشر الخوف والطمع من Alternative.me. تسرد سياسة الخصوصية كل المزودين. لا نضمن دقة أي مصدر خارجي أو اكتماله أو توفره.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('FAQ_Q_DATA_SOURCES_A2','en','Prices, chart candles, funding, open interest, long/short ratios and liquidations come from the exchanges Binance and Bybit. OKX is a backup for chart candles, and Hyperliquid a backup for a few prices and the source of the Arena''s liquidation bands. News comes from Finnhub and the RSS feeds of news publishers, and the Fear & Greed index from Alternative.me. The Privacy Policy lists every provider. We do not guarantee the accuracy, completeness, or availability of any third-party feed.'),
  ('FAQ_Q_DATA_SOURCES_A2','ko','가격, 차트 캔들, 펀딩, 미결제약정, 롱/숏 비율, 청산 데이터는 Binance와 Bybit 거래소에서 가져옵니다. OKX는 차트 캔들의 보조 소스이고, Hyperliquid는 일부 가격의 보조 소스이자 Arena 청산 구간의 출처입니다. 뉴스는 Finnhub와 언론사 RSS 피드에서, 공포·탐욕 지수는 Alternative.me에서 가져옵니다. 모든 제공처는 개인정보 처리방침에 나와 있습니다. 제3자 피드의 정확성, 완전성, 가용성은 보장하지 않습니다.'),
  ('FAQ_Q_DATA_SOURCES_A2','zh','价格、图表 K 线、资金费率、持仓量、多空比例和爆仓数据来自 Binance 和 Bybit 交易所。OKX 是图表 K 线的备用来源，Hyperliquid 是少数价格的备用来源，也是 Arena 清算区间的数据来源。新闻来自 Finnhub 和新闻机构的 RSS 源，恐惧与贪婪指数来自 Alternative.me。隐私政策列出了所有数据提供方。我们不保证任何第三方数据源的准确性、完整性或可用性。'),
  ('FAQ_Q_DATA_SOURCES_A2','ru','Цены, свечи графика, финансирование, открытый интерес, доля лонгов и шортов и ликвидации берутся с бирж Binance и Bybit. OKX служит запасным источником свечей графика, а Hyperliquid запасным источником некоторых цен и источником зон ликвидаций в Arena. Новости приходят от Finnhub и из RSS-лент издателей, индекс страха и жадности от Alternative.me. Все поставщики перечислены в Политике конфиденциальности. Мы не гарантируем точность, полноту и доступность сторонних источников.'),
  ('FAQ_Q_DATA_SOURCES_A2','ar','تأتي الأسعار وشموع الرسم البياني والتمويل والفائدة المفتوحة ونسب الشراء/البيع والتصفيات من منصتي Binance وBybit. ويُعد OKX مصدرًا احتياطيًا لشموع الرسم البياني، وHyperliquid مصدرًا احتياطيًا لبعض الأسعار ومصدر نطاقات التصفية في Arena. الأخبار من Finnhub وتغذيات RSS للناشرين، ومؤشر الخوف والطمع من Alternative.me. تسرد سياسة الخصوصية كل المزودين. لا نضمن دقة أي مصدر خارجي أو اكتماله أو توفره.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
