-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Claims audit (PM ruling 2026-12-10, #1185): alert timeframes are 1 minute to 1 day, the strategy line no longer says 'on every coin', the news alert states its real cooldown (15 minutes, 5 in New York hours).
-- Later than 20261118r..., the files that hold the older rows of these keys. Keys: FAQ_Q_ALERT_TF_CAP_A, HELP_Q_SET_ALERTS_A, UPGRADE_PRO_FEATURE_STRATEGIES_ALL, ALERTS_NEWS_DESC, ALERTS_NEWS_DESC2. Idempotent upsert.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('FAQ_Q_ALERT_TF_CAP_A','ar','حتى 3 في الوقت نفسه، من بين 8 أطر زمنية (من دقيقة واحدة إلى يوم واحد). يمكنك تبديلها في أي وقت من صفحة التنبيهات.'),
('FAQ_Q_ALERT_TF_CAP_A','en','Up to 3 at a time, from 8 timeframes (1 minute to 1 day). Switch them anytime from the Alerts page.'),
('FAQ_Q_ALERT_TF_CAP_A','ko','한 번에 최대 3개까지, 8개 시간대(1분~1일) 중에서 고를 수 있습니다. 알림 페이지에서 언제든 바꿀 수 있습니다.'),
('FAQ_Q_ALERT_TF_CAP_A','ru','До 3 одновременно, из 8 таймфреймов (от 1 минуты до 1 дня). Их можно менять в любой момент на странице оповещений.'),
('FAQ_Q_ALERT_TF_CAP_A','zh','最多同时 3 个，可从 8 个时间周期（1 分钟至 1 天）中选择。随时可在提醒页面切换。'),
('HELP_Q_SET_ALERTS_A','ar','افتح صفحة التنبيهات. يمكنك متابعة ما يصل إلى 3 أطر زمنية في الوقت نفسه، من دقيقة واحدة إلى يوم واحد، وتبديلها متى شئت.'),
('HELP_Q_SET_ALERTS_A','en','Open the Alerts page. You can follow up to 3 timeframes at a time, from 1 minute to 1 day, and you can switch them whenever you like.'),
('HELP_Q_SET_ALERTS_A','ko','알림 페이지를 여세요. 한 번에 최대 3개의 시간대(1분~1일)를 따라갈 수 있으며 언제든 바꿀 수 있습니다.'),
('HELP_Q_SET_ALERTS_A','ru','Откройте страницу оповещений. Можно следить сразу за 3 таймфреймами (от 1 минуты до 1 дня) и менять их в любой момент.'),
('HELP_Q_SET_ALERTS_A','zh','打开提醒页面。您可同时关注最多 3 个时间周期（1 分钟至 1 天），并可随时切换。'),
('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','ar','16 استراتيجية على الرسم البياني (بعضها يحتاج بيانات العقود الآجلة أو أطرًا زمنية معينة)'),
('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','en','16 strategies on the chart (a few need futures data or certain timeframes)'),
('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','ko','차트에 표시되는 전략 16개 (일부는 선물 데이터나 특정 시간대가 필요합니다)'),
('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','ru','16 стратегий на графике (несколько требуют данных по фьючерсам или определённых таймфреймов)'),
('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','zh','图表上的 16 种策略（少数需要期货数据或特定时间周期）'),
('ALERTS_NEWS_DESC','ar','عناوين Finnhub الجيوسياسية / الاقتصادية الكلية · تهدئة 15 دقيقة (5 دقائق في ساعات نيويورك)'),
('ALERTS_NEWS_DESC','en','Geopolitical / macro Finnhub headlines · 15min cooldown (5min in New York hours)'),
('ALERTS_NEWS_DESC','ko','지정학/거시 Finnhub 헤드라인 · 쿨다운 15분(뉴욕 시간대에는 5분)'),
('ALERTS_NEWS_DESC','ru','Геополитические / макро-новости Finnhub · пауза 15 мин (5 мин в часы Нью-Йорка)'),
('ALERTS_NEWS_DESC','zh','地缘政治/宏观 Finnhub 头条 · 冷却 15 分钟（纽约时段为 5 分钟）'),
('ALERTS_NEWS_DESC2','ar','عناوين جيوسياسية واقتصادية كلية من Finnhub. مرة واحدة كل 15 دقيقة على الأكثر، أو كل 5 دقائق خلال ساعات نيويورك (08:00-16:00 بتوقيت نيويورك).'),
('ALERTS_NEWS_DESC2','en','Geopolitical and macro headlines from Finnhub. At most once every 15 minutes, or every 5 minutes during New York hours (08:00-16:00 New York time).'),
('ALERTS_NEWS_DESC2','ko','Finnhub의 지정학·거시 헤드라인. 최대 15분에 한 번, 뉴욕 시간대(뉴욕 시간 08:00-16:00)에는 5분에 한 번.'),
('ALERTS_NEWS_DESC2','ru','Геополитические и макро-новости от Finnhub. Не чаще одного раза в 15 минут, а в часы Нью-Йорка (08:00-16:00 по нью-йоркскому времени) — раз в 5 минут.'),
('ALERTS_NEWS_DESC2','zh','来自 Finnhub 的地缘政治与宏观头条。最多每 15 分钟一次；纽约时段（纽约时间 08:00-16:00）为每 5 分钟一次。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('FAQ_Q_ALERT_TF_CAP_A','ar','حتى 3 في الوقت نفسه، من بين 8 أطر زمنية (من دقيقة واحدة إلى يوم واحد). يمكنك تبديلها في أي وقت من صفحة التنبيهات.'),
('FAQ_Q_ALERT_TF_CAP_A','en','Up to 3 at a time, from 8 timeframes (1 minute to 1 day). Switch them anytime from the Alerts page.'),
('FAQ_Q_ALERT_TF_CAP_A','ko','한 번에 최대 3개까지, 8개 시간대(1분~1일) 중에서 고를 수 있습니다. 알림 페이지에서 언제든 바꿀 수 있습니다.'),
('FAQ_Q_ALERT_TF_CAP_A','ru','До 3 одновременно, из 8 таймфреймов (от 1 минуты до 1 дня). Их можно менять в любой момент на странице оповещений.'),
('FAQ_Q_ALERT_TF_CAP_A','zh','最多同时 3 个，可从 8 个时间周期（1 分钟至 1 天）中选择。随时可在提醒页面切换。'),
('HELP_Q_SET_ALERTS_A','ar','افتح صفحة التنبيهات. يمكنك متابعة ما يصل إلى 3 أطر زمنية في الوقت نفسه، من دقيقة واحدة إلى يوم واحد، وتبديلها متى شئت.'),
('HELP_Q_SET_ALERTS_A','en','Open the Alerts page. You can follow up to 3 timeframes at a time, from 1 minute to 1 day, and you can switch them whenever you like.'),
('HELP_Q_SET_ALERTS_A','ko','알림 페이지를 여세요. 한 번에 최대 3개의 시간대(1분~1일)를 따라갈 수 있으며 언제든 바꿀 수 있습니다.'),
('HELP_Q_SET_ALERTS_A','ru','Откройте страницу оповещений. Можно следить сразу за 3 таймфреймами (от 1 минуты до 1 дня) и менять их в любой момент.'),
('HELP_Q_SET_ALERTS_A','zh','打开提醒页面。您可同时关注最多 3 个时间周期（1 分钟至 1 天），并可随时切换。'),
('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','ar','16 استراتيجية على الرسم البياني (بعضها يحتاج بيانات العقود الآجلة أو أطرًا زمنية معينة)'),
('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','en','16 strategies on the chart (a few need futures data or certain timeframes)'),
('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','ko','차트에 표시되는 전략 16개 (일부는 선물 데이터나 특정 시간대가 필요합니다)'),
('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','ru','16 стратегий на графике (несколько требуют данных по фьючерсам или определённых таймфреймов)'),
('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','zh','图表上的 16 种策略（少数需要期货数据或特定时间周期）'),
('ALERTS_NEWS_DESC','ar','عناوين Finnhub الجيوسياسية / الاقتصادية الكلية · تهدئة 15 دقيقة (5 دقائق في ساعات نيويورك)'),
('ALERTS_NEWS_DESC','en','Geopolitical / macro Finnhub headlines · 15min cooldown (5min in New York hours)'),
('ALERTS_NEWS_DESC','ko','지정학/거시 Finnhub 헤드라인 · 쿨다운 15분(뉴욕 시간대에는 5분)'),
('ALERTS_NEWS_DESC','ru','Геополитические / макро-новости Finnhub · пауза 15 мин (5 мин в часы Нью-Йорка)'),
('ALERTS_NEWS_DESC','zh','地缘政治/宏观 Finnhub 头条 · 冷却 15 分钟（纽约时段为 5 分钟）'),
('ALERTS_NEWS_DESC2','ar','عناوين جيوسياسية واقتصادية كلية من Finnhub. مرة واحدة كل 15 دقيقة على الأكثر، أو كل 5 دقائق خلال ساعات نيويورك (08:00-16:00 بتوقيت نيويورك).'),
('ALERTS_NEWS_DESC2','en','Geopolitical and macro headlines from Finnhub. At most once every 15 minutes, or every 5 minutes during New York hours (08:00-16:00 New York time).'),
('ALERTS_NEWS_DESC2','ko','Finnhub의 지정학·거시 헤드라인. 최대 15분에 한 번, 뉴욕 시간대(뉴욕 시간 08:00-16:00)에는 5분에 한 번.'),
('ALERTS_NEWS_DESC2','ru','Геополитические и макро-новости от Finnhub. Не чаще одного раза в 15 минут, а в часы Нью-Йорка (08:00-16:00 по нью-йоркскому времени) — раз в 5 минут.'),
('ALERTS_NEWS_DESC2','zh','来自 Finnhub 的地缘政治与宏观头条。最多每 15 分钟一次；纽约时段（纽约时间 08:00-16:00）为每 5 分钟一次。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
