-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PM-B52: the Briefing hint promised 'AI trade ideas' and the list 'Top Setups Today' showed 'TRX Short', which reads as a call. The list is a positioning reading (the squeeze score): its title says so, and each row says what is crowded ('Shorts crowded', 'Longs crowded') instead of a trade direction. New keys (suffix 2); the old ones stay defined and unused. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('BRIEFING_HINT_BODY2','ar','ملخص السوق عند الطلب: المراكز المزدحمة والمستويات الرئيسية والإشارات الكلية ونظرة عامة بصياغة الذكاء الاصطناعي.'),
('BRIEFING_HINT_BODY2','en','Your market summary on demand: crowded positioning, key levels, macro signals and an AI-written overview.'),
('BRIEFING_HINT_BODY2','ko','요청하면 바로 보는 시장 요약: 쏠린 포지션, 주요 레벨, 거시 신호, AI가 쓴 개요.'),
('BRIEFING_HINT_BODY2','ru','Сводка рынка по запросу: перекосы позиционирования, ключевые уровни, макросигналы и обзор, написанный AI.'),
('BRIEFING_HINT_BODY2','zh','按需查看的市场摘要：拥挤的持仓、关键价位、宏观信号和 AI 撰写的概览。'),
('BRIEFING_TOP3_TITLE2','ar','أكثر المراكز ازدحامًا اليوم'),
('BRIEFING_TOP3_TITLE2','en','Most crowded positioning today'),
('BRIEFING_TOP3_TITLE2','ko','오늘 가장 쏠린 포지션'),
('BRIEFING_TOP3_TITLE2','ru','Самое перекошенное позиционирование сегодня'),
('BRIEFING_TOP3_TITLE2','zh','今日持仓最拥挤的币种'),
('BRIEFING_NO_SETUPS2','ar','لا توجد عملة مزدحمة بقوة الآن. المراكز متوازنة.'),
('BRIEFING_NO_SETUPS2','en','No coin is strongly crowded right now. Positioning is balanced.'),
('BRIEFING_NO_SETUPS2','ko','지금 뚜렷하게 쏠린 코인이 없습니다. 포지션이 균형을 이루고 있습니다.'),
('BRIEFING_NO_SETUPS2','ru','Сейчас нет сильно перекошенных монет. Позиционирование сбалансировано.'),
('BRIEFING_NO_SETUPS2','zh','目前没有明显拥挤的币种。持仓较为均衡。'),
('BRIEFING_DIR_LONG2','ar','ازدحام في البيع'),
('BRIEFING_DIR_LONG2','en','Shorts crowded'),
('BRIEFING_DIR_LONG2','ko','숏 쏠림'),
('BRIEFING_DIR_LONG2','ru','Перекос в шорты'),
('BRIEFING_DIR_LONG2','zh','空头拥挤'),
('BRIEFING_DIR_SHORT2','ar','ازدحام في الشراء'),
('BRIEFING_DIR_SHORT2','en','Longs crowded'),
('BRIEFING_DIR_SHORT2','ko','롱 쏠림'),
('BRIEFING_DIR_SHORT2','ru','Перекос в лонги'),
('BRIEFING_DIR_SHORT2','zh','多头拥挤')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('BRIEFING_HINT_BODY2','ar','ملخص السوق عند الطلب: المراكز المزدحمة والمستويات الرئيسية والإشارات الكلية ونظرة عامة بصياغة الذكاء الاصطناعي.'),
('BRIEFING_HINT_BODY2','en','Your market summary on demand: crowded positioning, key levels, macro signals and an AI-written overview.'),
('BRIEFING_HINT_BODY2','ko','요청하면 바로 보는 시장 요약: 쏠린 포지션, 주요 레벨, 거시 신호, AI가 쓴 개요.'),
('BRIEFING_HINT_BODY2','ru','Сводка рынка по запросу: перекосы позиционирования, ключевые уровни, макросигналы и обзор, написанный AI.'),
('BRIEFING_HINT_BODY2','zh','按需查看的市场摘要：拥挤的持仓、关键价位、宏观信号和 AI 撰写的概览。'),
('BRIEFING_TOP3_TITLE2','ar','أكثر المراكز ازدحامًا اليوم'),
('BRIEFING_TOP3_TITLE2','en','Most crowded positioning today'),
('BRIEFING_TOP3_TITLE2','ko','오늘 가장 쏠린 포지션'),
('BRIEFING_TOP3_TITLE2','ru','Самое перекошенное позиционирование сегодня'),
('BRIEFING_TOP3_TITLE2','zh','今日持仓最拥挤的币种'),
('BRIEFING_NO_SETUPS2','ar','لا توجد عملة مزدحمة بقوة الآن. المراكز متوازنة.'),
('BRIEFING_NO_SETUPS2','en','No coin is strongly crowded right now. Positioning is balanced.'),
('BRIEFING_NO_SETUPS2','ko','지금 뚜렷하게 쏠린 코인이 없습니다. 포지션이 균형을 이루고 있습니다.'),
('BRIEFING_NO_SETUPS2','ru','Сейчас нет сильно перекошенных монет. Позиционирование сбалансировано.'),
('BRIEFING_NO_SETUPS2','zh','目前没有明显拥挤的币种。持仓较为均衡。'),
('BRIEFING_DIR_LONG2','ar','ازدحام في البيع'),
('BRIEFING_DIR_LONG2','en','Shorts crowded'),
('BRIEFING_DIR_LONG2','ko','숏 쏠림'),
('BRIEFING_DIR_LONG2','ru','Перекос в шорты'),
('BRIEFING_DIR_LONG2','zh','空头拥挤'),
('BRIEFING_DIR_SHORT2','ar','ازدحام في الشراء'),
('BRIEFING_DIR_SHORT2','en','Longs crowded'),
('BRIEFING_DIR_SHORT2','ko','롱 쏠림'),
('BRIEFING_DIR_SHORT2','ru','Перекос в лонги'),
('BRIEFING_DIR_SHORT2','zh','多头拥挤')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
