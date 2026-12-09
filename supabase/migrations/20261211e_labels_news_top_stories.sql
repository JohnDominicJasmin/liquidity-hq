-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Owner sweep 2026-12-10: the News tab called For You is not personal (it shows the same high-impact news and whale trades to everyone), so it is renamed Top stories. NEWS_TAB_TOP is the tab; SEO_NEWS_P2B is the News explainer paragraph naming the tab (the old key stays defined, unused). Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('NEWS_TAB_TOP','ar','أبرز الأخبار'),
('NEWS_TAB_TOP','en','Top stories'),
('SEO_NEWS_P2B','en','The Breaking tab picks out major events such as conflicts, blockades, sanctions and crashes, and the Top stories tab combines high-impact news with large whale trades. Other tabs cover war and geopolitics, crypto news and the economic calendar. Items can carry a bullish or bearish tag, and a coin buzz bar summarises which coins are mentioned most across the alerts. The headlines are filtered for market relevance, and alerts older than about six hours drop off the lists so the page shows what is recent. They report what was published and do not predict what price will do.'),
('NEWS_TAB_TOP','ko','주요 소식'),
('SEO_NEWS_P2B','ko','속보 탭은 분쟁, 봉쇄, 제재, 폭락 같은 주요 사건을 골라 보여주고, 주요 소식 탭은 영향이 큰 뉴스와 대형 고래 거래를 함께 보여줍니다. 다른 탭에서는 전쟁과 지정학, 암호화폐 뉴스, 경제 캘린더를 다룹니다. 항목에는 강세 또는 약세 태그가 붙을 수 있고, 코인 버즈 막대는 알림 전체에서 가장 많이 언급된 코인을 요약합니다. 헤드라인은 시장 관련성을 기준으로 걸러지며, 약 6시간이 지난 알림은 목록에서 사라져 페이지에는 최근 내용이 표시됩니다. 게시된 내용을 전할 뿐 가격이 어떻게 움직일지는 예측하지 않습니다.'),
('NEWS_TAB_TOP','ru','Главное'),
('SEO_NEWS_P2B','ru','Вкладка «Срочно» выбирает крупные события: конфликты, блокады, санкции и обвалы, а вкладка «Главное» объединяет важные новости с крупными сделками китов. Остальные вкладки посвящены войне и геополитике, криптоновостям и экономическому календарю. У записей может быть метка «бычья» или «медвежья», а полоса «активность монет» показывает, какие монеты чаще всего упоминаются в оповещениях. Заголовки отфильтрованы по значимости для рынка, а оповещения старше примерно шести часов исчезают из списков, поэтому страница показывает недавнее. Они сообщают о том, что опубликовано, и не предсказывают, что сделает цена.'),
('NEWS_TAB_TOP','zh','重点新闻'),
('SEO_NEWS_P2B','zh','“突发”标签页挑选冲突、封锁、制裁和暴跌等重大事件，“重点新闻”标签页把高影响新闻与大额巨鲸交易放在一起。其他标签页涵盖战争与地缘政治、加密新闻和经济日历。条目可能带有看涨或看跌标签，币种热度条汇总各条提醒中被提及最多的币种。头条会按市场相关性过滤，超过约 6 小时的提醒会从列表中移除，因此页面显示的是较新的内容。它们只报道已发布的内容，不预测价格走势。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('NEWS_TAB_TOP','ar','أبرز الأخبار'),
('NEWS_TAB_TOP','en','Top stories'),
('SEO_NEWS_P2B','en','The Breaking tab picks out major events such as conflicts, blockades, sanctions and crashes, and the Top stories tab combines high-impact news with large whale trades. Other tabs cover war and geopolitics, crypto news and the economic calendar. Items can carry a bullish or bearish tag, and a coin buzz bar summarises which coins are mentioned most across the alerts. The headlines are filtered for market relevance, and alerts older than about six hours drop off the lists so the page shows what is recent. They report what was published and do not predict what price will do.'),
('NEWS_TAB_TOP','ko','주요 소식'),
('SEO_NEWS_P2B','ko','속보 탭은 분쟁, 봉쇄, 제재, 폭락 같은 주요 사건을 골라 보여주고, 주요 소식 탭은 영향이 큰 뉴스와 대형 고래 거래를 함께 보여줍니다. 다른 탭에서는 전쟁과 지정학, 암호화폐 뉴스, 경제 캘린더를 다룹니다. 항목에는 강세 또는 약세 태그가 붙을 수 있고, 코인 버즈 막대는 알림 전체에서 가장 많이 언급된 코인을 요약합니다. 헤드라인은 시장 관련성을 기준으로 걸러지며, 약 6시간이 지난 알림은 목록에서 사라져 페이지에는 최근 내용이 표시됩니다. 게시된 내용을 전할 뿐 가격이 어떻게 움직일지는 예측하지 않습니다.'),
('NEWS_TAB_TOP','ru','Главное'),
('SEO_NEWS_P2B','ru','Вкладка «Срочно» выбирает крупные события: конфликты, блокады, санкции и обвалы, а вкладка «Главное» объединяет важные новости с крупными сделками китов. Остальные вкладки посвящены войне и геополитике, криптоновостям и экономическому календарю. У записей может быть метка «бычья» или «медвежья», а полоса «активность монет» показывает, какие монеты чаще всего упоминаются в оповещениях. Заголовки отфильтрованы по значимости для рынка, а оповещения старше примерно шести часов исчезают из списков, поэтому страница показывает недавнее. Они сообщают о том, что опубликовано, и не предсказывают, что сделает цена.'),
('NEWS_TAB_TOP','zh','重点新闻'),
('SEO_NEWS_P2B','zh','“突发”标签页挑选冲突、封锁、制裁和暴跌等重大事件，“重点新闻”标签页把高影响新闻与大额巨鲸交易放在一起。其他标签页涵盖战争与地缘政治、加密新闻和经济日历。条目可能带有看涨或看跌标签，币种热度条汇总各条提醒中被提及最多的币种。头条会按市场相关性过滤，超过约 6 小时的提醒会从列表中移除，因此页面显示的是较新的内容。它们只报道已发布的内容，不预测价格走势。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
