-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso (PM, at release); DEV on wdtjhrilakoitfcezxpx (after merge).
-- Wording that named the hidden pages (Setup Scanner, Journal, Calculators) as available: the About steps and intro, the Help "first look" answer and the Free vs Pro answer. 6 keys x 5 languages (the Free plan row "Squeeze score on every tracked coin" is the sixth). The Korean, Chinese, Russian and Arabic are AI-drafted, not native-reviewed.
-- The first four keys are rows that exist; the Arabic row of HELP_Q_FIRST_LOOK_A is new. Idempotent upsert.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ABOUT_STEP1_BOLD','en','Check the Dashboard'),
('ABOUT_STEP1_BOLD','ko','대시보드 확인하기'),
('ABOUT_STEP1_BOLD','zh','查看仪表盘'),
('ABOUT_STEP1_BOLD','ru','Проверьте дашборд'),
('ABOUT_STEP1_BOLD','ar','تحقق من لوحة التحكم'),
('ABOUT_STEP1_TEXT','en','scores all 50 markets for crowded positioning. A score of 65+ flags a potential squeeze setup.'),
('ABOUT_STEP1_TEXT','ko','50개 시장 전체의 과밀 포지셔닝을 점수로 보여 줍니다. 점수가 65 이상이면 잠재적 스퀴즈 셋업으로 표시됩니다.'),
('ABOUT_STEP1_TEXT','zh','为全部50个市场的过度拥挤仓位打分。评分达到65以上即标记为潜在挤压形态。'),
('ABOUT_STEP1_TEXT','ru','Оценивает все 50 рынков по перегруженности позиций. Показатель 65+ отмечает потенциальный сетап сквиза.'),
('ABOUT_STEP1_TEXT','ar','يمنح جميع الأسواق الـ50 درجة لازدحام المراكز. الدرجة 65+ تشير إلى إعداد ضغط محتمل.'),
('ABOUT_WHAT_THIS_IS_BODY','en','A crypto dashboard built around liquidity: stop clusters, funding crowding and liquidation zones, with squeeze scores, AI and alerts. The decisions are yours.'),
('ABOUT_WHAT_THIS_IS_BODY','ko','유동성을 중심으로 만든 암호화폐 대시보드: 스톱 클러스터, 펀딩 쏠림, 청산 구간과 함께 스퀴즈 점수, AI, 알림을 제공합니다. 결정은 사용자의 몫입니다.'),
('ABOUT_WHAT_THIS_IS_BODY','zh','围绕流动性构建的加密货币看板：止损聚集区、资金费率拥挤和清算区，另有挤压评分、AI和提醒。决策由你自己做出。'),
('ABOUT_WHAT_THIS_IS_BODY','ru','Крипто-дашборд вокруг ликвидности: скопления стопов, перекос фандинга и зоны ликвидаций, а также оценка сквиза, ИИ и алерты. Решения остаются за вами.'),
('ABOUT_WHAT_THIS_IS_BODY','ar','لوحة تحكم للعملات المشفرة قائمة على السيولة: تجمعات أوامر الإيقاف، وتزاحم التمويل (فاندنغ)، ومناطق التصفية، مع درجات الضغط (سكويز) والذكاء الاصطناعي والتنبيهات. القرارات لك.'),
('HELP_Q_FIRST_LOOK_A','en','Start with the Dashboard, which scores all 50 markets for crowded positioning - a score of 65 or above flags a possible squeeze. Then open the Liquidation Map for the coin you are interested in, to see where the estimated liquidation zones sit and how dense each cluster is.'),
('HELP_Q_FIRST_LOOK_A','ko','전체 50개 시장의 쏠린 포지션을 점수로 보여 주는 대시보드부터 시작하세요. 점수 65 이상이면 스퀴즈 가능성이 있다는 표시입니다. 그다음 관심 있는 코인의 청산 맵을 열어 추정 청산 구간이 어디에 있고 각 군집이 얼마나 촘촘한지 확인하세요.'),
('HELP_Q_FIRST_LOOK_A','zh','先从仪表盘开始，它会为全部 50 个市场的持仓拥挤程度打分，评分 65 及以上表示可能出现挤压。然后打开您感兴趣币种的爆仓图，查看预估爆仓区间的位置以及每个集群的密集程度。'),
('HELP_Q_FIRST_LOOK_A','ru','Начните с дашборда: он оценивает все 50 рынков на перекос позиций, оценка от 65 указывает на возможный сквиз. Затем откройте карту ликвидаций нужной монеты, чтобы увидеть, где расположены расчётные зоны ликвидаций и насколько плотен каждый кластер.'),
('HELP_Q_FIRST_LOOK_A','ar','ابدأ بلوحة التحكم التي تمنح جميع الأسواق الـ50 درجة لازدحام المراكز، فالدرجة 65 فأكثر تشير إلى ضغط محتمل. ثم افتح خريطة التصفية للعملة التي تهمك لترى أين تقع مناطق التصفية المقدّرة ومدى كثافة كل تجمّع.'),
('FAQ_Q_FREE_VS_PRO_A3','en','Free covers the Dashboard, Briefing, News and charts on 30 minute and higher timeframes, signals on {coins}, plus {fq} Quick and {fd} Deep AI reads, {fc} chat messages, {fs} live searches and {fb} briefings a day. Pro adds the faster timeframes, signals on every coin, the Confluence Score, on-chain and macro data, Telegram alerts, up to {alerts} active price alerts, and a much larger AI allowance.'),
('FAQ_Q_FREE_VS_PRO_A3','ko','무료 플랜에는 대시보드, 브리핑, 뉴스, 30분 이상 시간대의 차트, {coins}의 신호, 그리고 하루 퀵 AI 분석 {fq}회·딥 {fd}회, 채팅 {fc}회, 실시간 검색 {fs}회, 브리핑 {fb}회가 포함됩니다. Pro는 더 빠른 시간대, 모든 코인의 신호, 컨플루언스 점수, 온체인·거시 데이터, 텔레그램 알림, 활성 가격 알림 최대 {alerts}개, 훨씬 큰 AI 한도를 더합니다.'),
('FAQ_Q_FREE_VS_PRO_A3','zh','免费版包括仪表盘、简报、新闻、30 分钟及以上周期的图表、{coins} 的信号，以及每天 {fq} 次快速和 {fd} 次深度 AI 分析、{fc} 条聊天消息、{fs} 次实时搜索和 {fb} 份简报。Pro 增加更快的周期、所有币种的信号、共振评分、链上与宏观数据、Telegram 提醒、最多 {alerts} 个有效价格提醒，以及大得多的 AI 额度。'),
('FAQ_Q_FREE_VS_PRO_A3','ru','Бесплатный план включает Dashboard, брифинг, новости, графики на таймфреймах от 30 минут, сигналы по {coins} и {fq} быстрых и {fd} глубоких AI-разборов, {fc} сообщений чата, {fs} веб-поисков и {fb} брифингов в день. Pro добавляет более быстрые таймфреймы, сигналы по всем монетам, Confluence Score, ончейн- и макроданные, уведомления в Telegram, до {alerts} активных ценовых оповещений и гораздо больший лимит AI.'),
('FAQ_Q_FREE_VS_PRO_A3','ar','تشمل الخطة المجانية لوحة التحكم والملخص والأخبار والرسوم البيانية بأطر 30 دقيقة فأكثر وإشارات {coins}، بالإضافة إلى {fq} تحليلات سريعة و{fd} معمّقة و{fc} رسالة دردشة و{fs} عمليات بحث مباشر و{fb} ملخصات يوميًا. يضيف Pro الأطر الأسرع وإشارات كل العملات ودرجة التقاء المؤشرات وبيانات السلسلة والاقتصاد الكلي وتنبيهات Telegram وحتى {alerts} تنبيه سعر نشط وحدًا أكبر بكثير للذكاء الاصطناعي.'),
('UPGRADE_FREE_FEATURE_SCANNER','en','Squeeze score on every tracked coin'),
('UPGRADE_FREE_FEATURE_SCANNER','ko','추적하는 모든 코인의 스퀴즈 점수'),
('UPGRADE_FREE_FEATURE_SCANNER','zh','每个追踪币种的挤压评分'),
('UPGRADE_FREE_FEATURE_SCANNER','ru','Оценка сквиза по каждой отслеживаемой монете'),
('UPGRADE_FREE_FEATURE_SCANNER','ar','درجة الانضغاط لكل عملة متتبَّعة')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ABOUT_STEP1_BOLD','en','Check the Dashboard'),
('ABOUT_STEP1_BOLD','ko','대시보드 확인하기'),
('ABOUT_STEP1_BOLD','zh','查看仪表盘'),
('ABOUT_STEP1_BOLD','ru','Проверьте дашборд'),
('ABOUT_STEP1_BOLD','ar','تحقق من لوحة التحكم'),
('ABOUT_STEP1_TEXT','en','scores all 50 markets for crowded positioning. A score of 65+ flags a potential squeeze setup.'),
('ABOUT_STEP1_TEXT','ko','50개 시장 전체의 과밀 포지셔닝을 점수로 보여 줍니다. 점수가 65 이상이면 잠재적 스퀴즈 셋업으로 표시됩니다.'),
('ABOUT_STEP1_TEXT','zh','为全部50个市场的过度拥挤仓位打分。评分达到65以上即标记为潜在挤压形态。'),
('ABOUT_STEP1_TEXT','ru','Оценивает все 50 рынков по перегруженности позиций. Показатель 65+ отмечает потенциальный сетап сквиза.'),
('ABOUT_STEP1_TEXT','ar','يمنح جميع الأسواق الـ50 درجة لازدحام المراكز. الدرجة 65+ تشير إلى إعداد ضغط محتمل.'),
('ABOUT_WHAT_THIS_IS_BODY','en','A crypto dashboard built around liquidity: stop clusters, funding crowding and liquidation zones, with squeeze scores, AI and alerts. The decisions are yours.'),
('ABOUT_WHAT_THIS_IS_BODY','ko','유동성을 중심으로 만든 암호화폐 대시보드: 스톱 클러스터, 펀딩 쏠림, 청산 구간과 함께 스퀴즈 점수, AI, 알림을 제공합니다. 결정은 사용자의 몫입니다.'),
('ABOUT_WHAT_THIS_IS_BODY','zh','围绕流动性构建的加密货币看板：止损聚集区、资金费率拥挤和清算区，另有挤压评分、AI和提醒。决策由你自己做出。'),
('ABOUT_WHAT_THIS_IS_BODY','ru','Крипто-дашборд вокруг ликвидности: скопления стопов, перекос фандинга и зоны ликвидаций, а также оценка сквиза, ИИ и алерты. Решения остаются за вами.'),
('ABOUT_WHAT_THIS_IS_BODY','ar','لوحة تحكم للعملات المشفرة قائمة على السيولة: تجمعات أوامر الإيقاف، وتزاحم التمويل (فاندنغ)، ومناطق التصفية، مع درجات الضغط (سكويز) والذكاء الاصطناعي والتنبيهات. القرارات لك.'),
('HELP_Q_FIRST_LOOK_A','en','Start with the Dashboard, which scores all 50 markets for crowded positioning - a score of 65 or above flags a possible squeeze. Then open the Liquidation Map for the coin you are interested in, to see where the estimated liquidation zones sit and how dense each cluster is.'),
('HELP_Q_FIRST_LOOK_A','ko','전체 50개 시장의 쏠린 포지션을 점수로 보여 주는 대시보드부터 시작하세요. 점수 65 이상이면 스퀴즈 가능성이 있다는 표시입니다. 그다음 관심 있는 코인의 청산 맵을 열어 추정 청산 구간이 어디에 있고 각 군집이 얼마나 촘촘한지 확인하세요.'),
('HELP_Q_FIRST_LOOK_A','zh','先从仪表盘开始，它会为全部 50 个市场的持仓拥挤程度打分，评分 65 及以上表示可能出现挤压。然后打开您感兴趣币种的爆仓图，查看预估爆仓区间的位置以及每个集群的密集程度。'),
('HELP_Q_FIRST_LOOK_A','ru','Начните с дашборда: он оценивает все 50 рынков на перекос позиций, оценка от 65 указывает на возможный сквиз. Затем откройте карту ликвидаций нужной монеты, чтобы увидеть, где расположены расчётные зоны ликвидаций и насколько плотен каждый кластер.'),
('HELP_Q_FIRST_LOOK_A','ar','ابدأ بلوحة التحكم التي تمنح جميع الأسواق الـ50 درجة لازدحام المراكز، فالدرجة 65 فأكثر تشير إلى ضغط محتمل. ثم افتح خريطة التصفية للعملة التي تهمك لترى أين تقع مناطق التصفية المقدّرة ومدى كثافة كل تجمّع.'),
('FAQ_Q_FREE_VS_PRO_A3','en','Free covers the Dashboard, Briefing, News and charts on 30 minute and higher timeframes, signals on {coins}, plus {fq} Quick and {fd} Deep AI reads, {fc} chat messages, {fs} live searches and {fb} briefings a day. Pro adds the faster timeframes, signals on every coin, the Confluence Score, on-chain and macro data, Telegram alerts, up to {alerts} active price alerts, and a much larger AI allowance.'),
('FAQ_Q_FREE_VS_PRO_A3','ko','무료 플랜에는 대시보드, 브리핑, 뉴스, 30분 이상 시간대의 차트, {coins}의 신호, 그리고 하루 퀵 AI 분석 {fq}회·딥 {fd}회, 채팅 {fc}회, 실시간 검색 {fs}회, 브리핑 {fb}회가 포함됩니다. Pro는 더 빠른 시간대, 모든 코인의 신호, 컨플루언스 점수, 온체인·거시 데이터, 텔레그램 알림, 활성 가격 알림 최대 {alerts}개, 훨씬 큰 AI 한도를 더합니다.'),
('FAQ_Q_FREE_VS_PRO_A3','zh','免费版包括仪表盘、简报、新闻、30 分钟及以上周期的图表、{coins} 的信号，以及每天 {fq} 次快速和 {fd} 次深度 AI 分析、{fc} 条聊天消息、{fs} 次实时搜索和 {fb} 份简报。Pro 增加更快的周期、所有币种的信号、共振评分、链上与宏观数据、Telegram 提醒、最多 {alerts} 个有效价格提醒，以及大得多的 AI 额度。'),
('FAQ_Q_FREE_VS_PRO_A3','ru','Бесплатный план включает Dashboard, брифинг, новости, графики на таймфреймах от 30 минут, сигналы по {coins} и {fq} быстрых и {fd} глубоких AI-разборов, {fc} сообщений чата, {fs} веб-поисков и {fb} брифингов в день. Pro добавляет более быстрые таймфреймы, сигналы по всем монетам, Confluence Score, ончейн- и макроданные, уведомления в Telegram, до {alerts} активных ценовых оповещений и гораздо больший лимит AI.'),
('FAQ_Q_FREE_VS_PRO_A3','ar','تشمل الخطة المجانية لوحة التحكم والملخص والأخبار والرسوم البيانية بأطر 30 دقيقة فأكثر وإشارات {coins}، بالإضافة إلى {fq} تحليلات سريعة و{fd} معمّقة و{fc} رسالة دردشة و{fs} عمليات بحث مباشر و{fb} ملخصات يوميًا. يضيف Pro الأطر الأسرع وإشارات كل العملات ودرجة التقاء المؤشرات وبيانات السلسلة والاقتصاد الكلي وتنبيهات Telegram وحتى {alerts} تنبيه سعر نشط وحدًا أكبر بكثير للذكاء الاصطناعي.'),
('UPGRADE_FREE_FEATURE_SCANNER','en','Squeeze score on every tracked coin'),
('UPGRADE_FREE_FEATURE_SCANNER','ko','추적하는 모든 코인의 스퀴즈 점수'),
('UPGRADE_FREE_FEATURE_SCANNER','zh','每个追踪币种的挤压评分'),
('UPGRADE_FREE_FEATURE_SCANNER','ru','Оценка сквиза по каждой отслеживаемой монете'),
('UPGRADE_FREE_FEATURE_SCANNER','ar','درجة الانضغاط لكل عملة متتبَّعة')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
