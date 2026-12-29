-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Arena, Quick and Deep by the names the app gives them in the reader's language (PM 2026-12-29, part 1: the Arena, settings, tours and plan rows):
-- ko 아레나 / 빠른 / 심층, zh 竞技场 / 快速 / 深度, ru Арена / Быстрый / Глубокий; and in ru, ИИ for AI in every rendered app label (the app says ИИ in 316).
-- ko, zh and ru only; the en rows are unchanged. Upserts only. 120 rows.
-- THE VALUES THESE ROWS REPLACE, to put back if needed (the same upsert with these values):
--   ARENA_HINT_BODY ko: 코인과 시간대를 선택한 후 Quick 또는 Deep을 실행해 방향성 분석을 확인하세요.
--   ARENA_HINT_BODY zh: 选择币种和时间周期，然后运行 Quick 或 Deep 获取方向判断。
--   ARENA_HINT_BODY ru: Выберите монету и таймфрейм, затем запустите Quick или Deep для оценки направления.
--   ARENA_OVERRIDE_NOTICE_PRE ko: Deep가 Quick를 대체함 - 웹 검색에서 신호를 아래에서
--   ARENA_OVERRIDE_NOTICE_TO ko: (으)로
--   ARENA_OVERRIDE_NOTICE_POST ko: 전환시킨 촉매를 발견했습니다. 아래 촉매 항목을 확인하세요.
--   ARENA_TABS_LABEL zh: Arena 分区
--   ARENA_UNKNOWN_COIN_NOTE ko: "{coin}"은(는) 지원하지 않는 종목이라 Arena가 BTC를 열었습니다.
--   ARENA_UNKNOWN_COIN_NOTE zh: 我们没有“{coin}”这个品种，所以 Arena 打开了 BTC。
--   ARENA_UNKNOWN_COIN_NOTE ru: Инструмента «{coin}» у нас нет, поэтому Arena открыла BTC.
--   BRIEFING_SEE_ALL_ARENA2 ko: Arena에서 전체 보기
--   BRIEFING_SEE_ALL_ARENA2 ru: Смотреть все в Arena
--   CHAT_LOGIN_BODY ko: AI 분석에는 API 크레딧이 사용됩니다. 무료 계정을 만들면 채팅과 Arena 분석을 이용할 수 있습니다.
--   CHAT_LOGIN_BODY zh: AI 分析会消耗 API 额度。创建免费账户即可使用聊天和 Arena 分析。
--   CHAT_LOGIN_BODY ru: ИИ-анализ расходует API-кредиты. Создайте бесплатный аккаунт, чтобы открыть чат и анализ Arena.
--   DASH_SELECTED_COIN_OPEN_ARENA ko: Arena에서 {coin} 열기
--   DASH_SELECTED_COIN_OPEN_ARENA zh: 在 Arena 中打开 {coin}
--   DASH_SELECTED_COIN_OPEN_ARENA ru: Открыть {coin} в Arena
--   EMAIL_TRIAL_ALLOWANCE ko: 일일 퀵·딥 분석, 채팅, 브리핑은 달라지지 않습니다. 체험 기간에도 이미 무료 요금제와 같은 한도를 사용합니다.
--   EMAIL_TRIAL_ALLOWANCE zh: 您每日的快速分析、深度分析、聊天和简报不变：试用期间已经使用与免费方案相同的额度。
--   EMAIL_TRIAL_ALLOWANCE ru: Ваши дневные Quick- и Deep-разборы, чат и брифинги не меняются: в пробный период уже действуют те же лимиты, что и на бесплатном тарифе.
--   ONBOARDING_FLOW_DESC_STYLE ko: Arena의 기본 차트 시간대를 미리 선택합니다.
--   ONBOARDING_FLOW_DESC_STYLE zh: 预设 Arena 中默认的图表时间周期。
--   ONBOARDING_FLOW_DESC_STYLE ru: Задаёт таймфрейм графика по умолчанию в разделе Arena.
--   SETTINGS_ARENA_SOUND_DESC ko: Arena에서 전략 신호가 매수 또는 매도로 바뀔 때, 그리고 거래량 2배와 함께 2× 변동이 나올 때 짧은 알림음이 납니다. 첫 클릭 이후 재생됩니다.
--   SETTINGS_ARENA_SOUND_DESC zh: 当 Arena 的策略信号转为买入或卖出，以及出现 2× 涨跌幅且 2× 成交量时，播放短提示音。首次点击后生效。
--   SETTINGS_ARENA_SOUND_TITLE ko: Arena 소리 알림
--   SETTINGS_ARENA_SOUND_TITLE zh: Arena 声音提醒
--   SETTINGS_ARENA_SOUND_TITLE ru: Звуковые оповещения Arena
--   SETTINGS_FIELD_FUNDING_TRIGGER3 ko: 펀딩비 트리거 (Arena 페이지 알림)
--   SETTINGS_FIELD_FUNDING_TRIGGER3 zh: 资金费率触发值（Arena 页面提醒）
--   SETTINGS_FIELD_FUNDING_TRIGGER3 ru: Порог финансирования (оповещения на странице Arena)
--   SETTINGS_NOTIF_NOTE2 ko: RSI와 스퀴즈/플러시 기준은 푸시와 텔레그램에 적용됩니다. 공포·탐욕 수준은 텔레그램과 Arena 페이지의 알림에 적용됩니다. 펀딩 트리거는 Arena 페이지가 열려 있는 동안 표시되는 알림에만 적용됩니다.
--   SETTINGS_NOTIF_NOTE2 zh: RSI 和挤压/清洗阈值适用于推送和 Telegram。恐惧与贪婪水平适用于 Telegram 和 Arena 页面上显示的提醒。资金费率触发值仅适用于 Arena 页面打开期间显示的提醒。
--   SETTINGS_NOTIF_NOTE2 ru: Пороги RSI и сжатия/сброса действуют для push и Telegram. Уровни страха и жадности — для Telegram и оповещений на странице Arena. Порог финансирования — только для оповещений, пока открыта страница Arena.
--   SETTINGS_SECTION_ARENA_DEFAULTS2 ru: Настройки AI Arena по умолчанию
--   SETUP_CL_ARENA ko: Arena 둘러보기
--   SETUP_CL_ARENA zh: 探索 Arena
--   SETUP_CL_ARENA ru: Изучить Arena
--   SPOTLIGHT_TOUR_OPEN_ARENA_BTN2 ko: Arena 열기
--   SPOTLIGHT_TOUR_OPEN_ARENA_BTN2 zh: 打开 Arena
--   SPOTLIGHT_TOUR_OPEN_ARENA_BTN2 ru: Открыть Arena
--   SPOTLIGHT_TOUR_STEP5_BODY ko: 주요 코인을 몇 분마다 확인합니다. Arena를 열어 점수를 보고 AI 분석을 실행하세요.
--   SPOTLIGHT_TOUR_STEP5_BODY zh: 主要币种每隔几分钟检查一次。打开 Arena 查看得分并运行 AI 解读。
--   SPOTLIGHT_TOUR_STEP5_BODY ru: Основные монеты проверяются каждые несколько минут. Откройте Arena, чтобы увидеть оценки и запустить AI-разбор.
--   UPGRADE_BACK_TO_ARENA_LINK zh: 返回 Arena
--   UPGRADE_BACK_TO_ARENA_LINK ru: Назад в Arena
--   UPGRADE_OFFER_CHART_ALT ko: 추세선과 가격 레벨이 표시된 Arena의 비트코인 차트
--   UPGRADE_OFFER_CHART_ALT zh: Arena 中带趋势线和价格水平的比特币图表
--   UPGRADE_OFFER_CHART_ALT ru: График биткоина из Arena с линиями тренда и ценовыми уровнями
--   UPGRADE_PRO_FEATURE_AI_SETTINGS ko: Quick·Deep 분석이 내 전략과 지표 설정을 사용
--   UPGRADE_PRO_FEATURE_AI_SETTINGS zh: Quick 与 Deep 解读使用您的策略和指标设置
--   UPGRADE_PRO_FEATURE_AI_SETTINGS ru: Quick и Deep используют вашу стратегию и настройки индикаторов
--   UPGRADE_WELCOME_ARENA ko: Arena 열기
--   UPGRADE_WELCOME_ARENA zh: 打开 Arena
--   UPGRADE_WELCOME_ARENA ru: Открыть Arena
--   ABOUT_STEP4_BOLD zh: 运行AI Arena
--   ABOUT_STEP4_BOLD ru: Запустите AI Arena
--   UPGRADE_FREE_FEATURE_AI_ANALYSES ru: {quick} быстрых + {deep} глубоких AI-анализов в день
--   UPGRADE_PRO_FEATURE_AI_ANALYSES ru: {quick} быстрых + {deep} глубоких AI-анализов в день
--   ABOUT_DATA_SOURCE_AI_SIGNAL_LABEL ru: AI-сигнал
--   ABOUT_STEP4_TEXT2 ru: получите разбор десятков живых сигналов простым языком от AI. Он описывает рынок, решения остаются за вами.
--   AI_CAP_FREE_DAILY ru: Вы исчерпали сегодняшний бесплатный лимит AI. Перейдите на Pro, чтобы получить больше, или попробуйте снова завтра.
--   AI_CAP_FREE_MONTHLY ru: Бесплатный AI исчерпал лимит этого месяца. Он снова заработает {date}. Эта попытка не израсходовала ни одного вашего разбора.
--   AI_CAP_FUSE ru: AI для бесплатных аккаунтов сегодня приостановлен. Попробуйте снова завтра или перейдите на Pro.
--   AI_CAP_PRO_DAILY ru: Вы исчерпали сегодняшний лимит AI. Он сбрасывается в полночь по UTC.
--   AI_CAP_PRO_DAILY2 ru: Вы достигли сегодняшнего лимита AI. Он сбросится в {time}.
--   AI_CAP_PRO_MONTHLY ru: Вы исчерпали лимит AI на этот месяц. Он сбрасывается 1-го числа.
--   AI_ERR_BUSY2 ru: AI на сегодня приостановлен из-за высокого спроса. Возобновится в {time}.
--   AI_ERR_INCOMPLETE ru: Ответ AI оказался неполным. Попробуйте ещё раз.
--   AI_ERR_INCOMPLETE_NOT_CHARGED ru: Ответ AI оказался неполным. Лимит не потрачен. Попробуйте ещё раз.
--   AI_ERR_UNAVAILABLE ru: AI сейчас недоступен. Ничего не списано. Попробуйте снова через несколько минут.
--   AI_ERR_UNAVAILABLE_PLAIN ru: AI сейчас недоступен. Попробуйте снова через несколько минут.
--   ARENA_AI_READ_EYEBROW ru: AI-анализ · {coin}/USDT · {tf}
--   ARENA_READ_BAD_ANSWER ru: AI не смог дать чёткий вывод, поэтому ничего не показано. Этот анализ не засчитан - попробуйте ещё раз чуть позже.
--   ARENA_READ_COIN_NOT_TRACKED ru: AI-анализ охватывает монеты из основного списка. {coin} здесь доступна для торговли, её цена и график обновляются в реальном времени, но мы пока её не анализируем.
--   ARENA_READ_FAILED ru: AI-анализ не завершился. Попробуйте ещё раз чуть позже.
--   ARENA_READ_FAILED_NOT_COUNTED ru: AI-анализ не завершился. Он не засчитан - попробуйте ещё раз чуть позже.
--   ARENA_READ_TIMEOUT ru: AI-анализ занял слишком много времени и был остановлен. Попробуйте ещё раз.
--   ARENA_SCANNER_KIND_NO_AI_READ ru: {kind} · без AI-анализа
--   ARENA_SCANNER_NO_AI_READ ru: USDT Perp · без AI-анализа
--   BACKTEST_AI_RESEARCH_TITLE ru: AI-исследование стратегии
--   BACKTEST_SMC_SUBTITLE ru: Выберите актив и таймфрейм - AI проанализирует недавнее движение цены по методике Smart Money Concepts: Break of Structure, Fair Value Gaps, Order Blocks и зоны ликвидности.
--   BACKTEST_TOOL_RESEARCH_DESC ru: Опишите стратегию простыми словами. AI оценит её преимущество, риски и условия входа.
--   BACKTEST_TOOL_SMC_DESC ru: Выберите монету и таймфрейм. AI отмечает слом структуры, имбалансы (FVG), ордер-блоки и ликвидность.
--   BACKTEST_TOOL_UNLOCK_DESC ru: Введите тикер токена. AI оценит давление продаж за 30 и 90 дней от вестинга и анлоков.
--   BACKTEST_UL_SUBTITLE ru: Введите тикер токена - AI проанализирует предстоящие события вестинга (cliff) и оценит давление продаж на ближайшие 30 и 90 дней.
--   BACKTEST_UPGRADE_DESC ru: Прогон сигнального движка на годах свечей: все монеты и таймфреймы, Anti-Chop вкл/выкл, плюс ордерфлоу и AI-исследование.
--   BRIEFING_AI_TITLE ru: AI-брифинг перед сессией
--   CHAT_TIMEOUT ru: AI отвечал слишком долго, ответ был остановлен. Попробуйте ещё раз.
--   EMAIL_TRIAL_LOCK_AI2 ru: Инструменты AI-анализа
--   GLOBAL_MACRO_CONTEXT_PREPARING ru: Готовим AI-обзор…
--   GLOBAL_MACRO_CONTEXT_TOOLTIP2 ru: DXY, VIX, золото, нефть и доходность 10-летних облигаций с Yahoo Finance и макро-обзор от AI. Данные читаются заново через 2 часа или по кнопке «Обновить».
--   HYPOTHESIS_TRACKER_AI_VERDICT_PREFIX ru: AI: {verdict}
--   HYPOTHESIS_TRACKER_ANALYZING ru: AI анализирует доказательства…
--   HYPOTHESIS_TRACKER_RUN_ANALYSIS_BUTTON ru: Запустить анализ AI
--   ON_CHAIN_SCORE_EMPTY_STATE ru: Нажмите «Анализировать», чтобы получить актуальные ончейн-метрики через веб-поиск AI.
--   PF_ITEM_AI ru: AI-анализ
--   RESEARCH_TOOLS_SMC_SUB ru: Выберите актив и таймфрейм. AI описывает недавнее движение цены по концепциям умных денег: слом структуры, гэпы справедливой стоимости, ордер-блоки и зоны ликвидности.
--   RESEARCH_TOOLS_SR_SUB ru: Опишите торговую стратегию простыми словами. AI описывает её преимущество, риски, лучшие условия и параметры для крипторынка.
--   RESEARCH_TOOLS_SUBTITLE ru: Три инструмента на основе AI: исследование стратегии, разбор графика по концепциям умных денег и превращение стратегии в оповещение TradingView. Они описывают, решения остаются за вами.
--   RESEARCH_TOOLS_TITLE ru: AI-инструменты
--   STOP_LOSS_ZONE_CONFLICT_PREFIX ru: AI-анализ склоняется к
--   STOP_LOSS_ZONE_CONFLICT_SUFFIX ru: - индикаторы могут не учитывать недавние катализаторы. Проверьте результат AI ниже.
--   TRADE_JOURNAL_BIAS_LOCKED_DESC ru: AI-проверка привычек: ранний выход из прибыли, овертрейдинг, погоня за движением. Pro.
--   TRADE_JOURNAL_SHADOW_LOCKED_DESC ru: AI-разбор стратегии, которой следуют ваши сделки, включая соблюдённые и нарушенные правила. Pro.
--   TRADE_JOURNAL_SHADOW_PAGE_SUBTITLE ru: AI находит в истории сделок ваши неявные правила и паттерны.
--   TRADE_JOURNAL_THESIS_LOCKED_DESC ru: Запишите обоснование сделки; AI оценит, остаются ли допущения в силе. Pro.
--   TRADE_JOURNAL_THESIS_PAGE_SUBTITLE2 ru: AI проверяет допущения вашего тезиса по свежим дневным данным цены. Что данные не показывают, помечается CANNOT TELL. Оценка здоровья 1-10 только когда допущения можно оценить.
--   UPGRADE_CMP_G_AI ru: AI, в день
--   UPGRADE_DEMO_BUSY ru: AI читает график
--   UPGRADE_DEMO_DONE ru: Вывод AI: Ждать
--   UPGRADE_FREE_FEATURE_AI_CHAT ru: {chat} сообщений в AI-чате в день
--   UPGRADE_GATE_BULLET_4 ru: AI-анализ ончейн-данных и глобальной макроэкономики
--   UPGRADE_OFFER_SUB ru: AI читает график за вас. Каждую сделку решаете вы.
--   UPGRADE_OFFER_TITLE ru: Трейдинг с помощью AI
--   UPGRADE_PRO_FEATURE_AI_CHAT_SEARCH ru: {chat} сообщений в AI-чате + {search} живых поисков в день
--   UPGRADE_PRO_FEATURE_ONCHAIN_MACRO ru: AI-анализ ончейн-данных и глобальной макроэкономики
--   UPGRADE_PRO_FEATURE_TOOL_POOL ru: {tools} запусков AI-инструментов в день (общий лимит на все инструменты)
--   USAGE_RINGS_HEADER ru: Осталось AI-запросов сегодня
-- md5 of each value:
--   ARENA_HINT_BODY ko b953b4fc584d0d1a751fa846fd22b729
--   ARENA_HINT_BODY zh d28c007740c2e8b2db6055636c26c796
--   ARENA_HINT_BODY ru 6f8b1611706f21ae11420724fa04162e
--   ARENA_OVERRIDE_NOTICE_PRE ko daf3a6dd35bf2ac865eb108fcdf42cf7
--   ARENA_OVERRIDE_NOTICE_TO ko 420e118c0f4e6ae907e16005d8665038
--   ARENA_OVERRIDE_NOTICE_POST ko 1abfefeef9905b1f6188f2c0603c0e79
--   ARENA_TABS_LABEL zh 44bf7f3e0898107328bf3a8b374690fd
--   ARENA_UNKNOWN_COIN_NOTE ko 55308351146d536a4adf25555fe00235
--   ARENA_UNKNOWN_COIN_NOTE zh aa561f6359399c2347e09327aa07da86
--   ARENA_UNKNOWN_COIN_NOTE ru dfdb4a947e70b0634b495ff0635beebf
--   BRIEFING_SEE_ALL_ARENA2 ko 2142c7b264c2bda78fc33121ffd9dfb1
--   BRIEFING_SEE_ALL_ARENA2 ru 1e3ebbc3b836a47c32f7a9ddb46a9f6c
--   CHAT_LOGIN_BODY ko 8ed35f0b48f18c14424596060604ed2f
--   CHAT_LOGIN_BODY zh 42ea3373af44e1311747414c19badb0d
--   CHAT_LOGIN_BODY ru 2e69ab939548a724ae5e0455a8fa2431
--   DASH_SELECTED_COIN_OPEN_ARENA ko d3c43fb5fd8e3443e89915459847e8da
--   DASH_SELECTED_COIN_OPEN_ARENA zh 2a9d962149047abd642f846310dce2d4
--   DASH_SELECTED_COIN_OPEN_ARENA ru 74a60173dd12040082b5cab6d25dfac0
--   EMAIL_TRIAL_ALLOWANCE ko 35920f89cb60060f43dffd4db7b259a1
--   EMAIL_TRIAL_ALLOWANCE zh 64719bb40a895378ba4e8807b26409f0
--   EMAIL_TRIAL_ALLOWANCE ru 37f03215172c3868395231955254415e
--   ONBOARDING_FLOW_DESC_STYLE ko 3869043d362e29fd1965e5cdc7aa4f7b
--   ONBOARDING_FLOW_DESC_STYLE zh e3f3a42bf012b5c491fb6e0b41d95fe8
--   ONBOARDING_FLOW_DESC_STYLE ru 1b3ebe120ff1b8381c5863fc4762446f
--   SETTINGS_ARENA_SOUND_DESC ko 224d19a61f08f4c1a7988783c0bc9536
--   SETTINGS_ARENA_SOUND_DESC zh 7bcfc7e814d16950bff6e3f54b58686c
--   SETTINGS_ARENA_SOUND_TITLE ko 7ec571f6e98a1ac6c296706011af2cb3
--   SETTINGS_ARENA_SOUND_TITLE zh f88dd4430e5f14c4ca9341bce8beee33
--   SETTINGS_ARENA_SOUND_TITLE ru 2e6bbaf7e33f5e0f2b11ea0393f74075
--   SETTINGS_FIELD_FUNDING_TRIGGER3 ko 49b10749d69a42cf1d9f69656b8e2191
--   SETTINGS_FIELD_FUNDING_TRIGGER3 zh 2eac78721a33a4422c7a989b69ed145d
--   SETTINGS_FIELD_FUNDING_TRIGGER3 ru 8cbb693dd0236ac300911e32aad95000
--   SETTINGS_NOTIF_NOTE2 ko 34d34b15d00455c1ad20acc19f5cbfae
--   SETTINGS_NOTIF_NOTE2 zh 3e69a6c9a1c1c030849588ce03c87484
--   SETTINGS_NOTIF_NOTE2 ru 0e22346959c9d625a772b122a9fa4171
--   SETTINGS_SECTION_ARENA_DEFAULTS2 ru f702ffd43836ef0ef66858333417ae13
--   SETUP_CL_ARENA ko b693b92c5626a4d8d1d6dabd9953fb7e
--   SETUP_CL_ARENA zh 2ce3c1d43a903f145769726c08a07083
--   SETUP_CL_ARENA ru 02e37d1abac43525739301f4793ffad5
--   SPOTLIGHT_TOUR_OPEN_ARENA_BTN2 ko ddc021990bbe2492be568d83c7b3b123
--   SPOTLIGHT_TOUR_OPEN_ARENA_BTN2 zh b0d1724b94f5fcdccadb55b2e7da7164
--   SPOTLIGHT_TOUR_OPEN_ARENA_BTN2 ru 5eb11b4368e1cdf7d411728bf403d65d
--   SPOTLIGHT_TOUR_STEP5_BODY ko 7ffa758a523e8dcc46810a3d5ca6cb3c
--   SPOTLIGHT_TOUR_STEP5_BODY zh 09a2756dd06eaf05ccb3920e3e8f908c
--   SPOTLIGHT_TOUR_STEP5_BODY ru 2686e13dd64884703a5ef8a06ae696a5
--   UPGRADE_BACK_TO_ARENA_LINK zh d41316ae07be823bb78bc607853e2d7c
--   UPGRADE_BACK_TO_ARENA_LINK ru 848397a5ae8b675fbdbf2240b94a5a72
--   UPGRADE_OFFER_CHART_ALT ko 4152d799e5eb751e9578325f18c5bacf
--   UPGRADE_OFFER_CHART_ALT zh 57b62303fe6a3478ab61e80c80a3be23
--   UPGRADE_OFFER_CHART_ALT ru aecad94bc86ed645a941fb406eb2c18e
--   UPGRADE_PRO_FEATURE_AI_SETTINGS ko fa7777557f59701a1fe29eda16d79527
--   UPGRADE_PRO_FEATURE_AI_SETTINGS zh 12a9f0c2943b6b0ff70aeccd35d19d30
--   UPGRADE_PRO_FEATURE_AI_SETTINGS ru 67d43fd4e2f22d1c10c6142158f8a299
--   UPGRADE_WELCOME_ARENA ko ddc021990bbe2492be568d83c7b3b123
--   UPGRADE_WELCOME_ARENA zh b0d1724b94f5fcdccadb55b2e7da7164
--   UPGRADE_WELCOME_ARENA ru 5eb11b4368e1cdf7d411728bf403d65d
--   ABOUT_STEP4_BOLD zh f46e78a651f0f99253c65e85ea4e68b0
--   ABOUT_STEP4_BOLD ru b7f348c6cfd91529477d17799400074c
--   UPGRADE_FREE_FEATURE_AI_ANALYSES ru 3bd04dd12d8982afb1b45bb465346d76
--   UPGRADE_PRO_FEATURE_AI_ANALYSES ru 3bd04dd12d8982afb1b45bb465346d76
--   ABOUT_DATA_SOURCE_AI_SIGNAL_LABEL ru b42ba6bb5f556afb44a229a34386d2a6
--   ABOUT_STEP4_TEXT2 ru e302a2c66ec1c0adca6109ac2cbd5046
--   AI_CAP_FREE_DAILY ru 8f021ec1061b79f0c811464a97bd2972
--   AI_CAP_FREE_MONTHLY ru 7761c74208b84f6a116bb51c8c937dac
--   AI_CAP_FUSE ru ed92d1331045d6ae1741dc1b33741bf5
--   AI_CAP_PRO_DAILY ru d80ac25601d6b025c201ccb3d9ceb85a
--   AI_CAP_PRO_DAILY2 ru 2f21e2c1c2d0de0a95bf315ad9907392
--   AI_CAP_PRO_MONTHLY ru 9dd860f312e01c6cbdea742641494c49
--   AI_ERR_BUSY2 ru 7a7119f5c7cb00737598af0bac233ece
--   AI_ERR_INCOMPLETE ru 9138cbe90b9e1f86ad4f635163692b57
--   AI_ERR_INCOMPLETE_NOT_CHARGED ru ff44b160bda7e2e7845761d46550905b
--   AI_ERR_UNAVAILABLE ru ff74f034b6c35c98195eb9744ad46f54
--   AI_ERR_UNAVAILABLE_PLAIN ru 55d4579572f9db321e37fbb36734b0eb
--   ARENA_AI_READ_EYEBROW ru 799207a4731b8a7e2261ae318f212cc2
--   ARENA_READ_BAD_ANSWER ru 15e747439481b7ee4854a77323b25bd9
--   ARENA_READ_COIN_NOT_TRACKED ru 1971032e298841f27caa1c75a238d15c
--   ARENA_READ_FAILED ru a697dffbdc0e0a50423115be780503e6
--   ARENA_READ_FAILED_NOT_COUNTED ru a4fd4a897aead7a7fc51dad014a81a62
--   ARENA_READ_TIMEOUT ru 5526ebcd0ff55565880b99e3a664701d
--   ARENA_SCANNER_KIND_NO_AI_READ ru ba7ef7f74be7201f58b4c1954ec1588a
--   ARENA_SCANNER_NO_AI_READ ru acd4c4c23bbf32dfa865975c9e4123e2
--   BACKTEST_AI_RESEARCH_TITLE ru 885409236e03e752c1174c90cf6fe44b
--   BACKTEST_SMC_SUBTITLE ru 252fe6aac56a921e7e14a25cd9628bd0
--   BACKTEST_TOOL_RESEARCH_DESC ru fb32f50a4a20a794431fde2d4ca5f564
--   BACKTEST_TOOL_SMC_DESC ru 1fdde3be10322d81ac3d467b4398bb6d
--   BACKTEST_TOOL_UNLOCK_DESC ru 8203d73495c93a27f7be6806c5efa591
--   BACKTEST_UL_SUBTITLE ru d22e99e37009721bee0d3cc8d028f456
--   BACKTEST_UPGRADE_DESC ru 18f799fb937c577cb589be36568349e2
--   BRIEFING_AI_TITLE ru d7d119a1140ff641e78ed1e6eec027df
--   CHAT_TIMEOUT ru f115c028b77127f5ecc4d701ff29547b
--   EMAIL_TRIAL_LOCK_AI2 ru 3f9302854dd2d84ec2abb6b6c7444c89
--   GLOBAL_MACRO_CONTEXT_PREPARING ru ca9c406ab47eb82111c27d36deee5cfa
--   GLOBAL_MACRO_CONTEXT_TOOLTIP2 ru 45072753b5c808d9b197daae654c62d2
--   HYPOTHESIS_TRACKER_AI_VERDICT_PREFIX ru 5b126fa0b3036ee245e3141f7f76cdad
--   HYPOTHESIS_TRACKER_ANALYZING ru bd43034867843c042af85b0bde2e4015
--   HYPOTHESIS_TRACKER_RUN_ANALYSIS_BUTTON ru 54670526a32c4f23ab17d5f432545870
--   ON_CHAIN_SCORE_EMPTY_STATE ru 69ddf9ed616956ca829e94f230780404
--   PF_ITEM_AI ru 43c31cc309f31f11814653b10e887050
--   RESEARCH_TOOLS_SMC_SUB ru e815eadb58e6c3d89e36e788e725460b
--   RESEARCH_TOOLS_SR_SUB ru 75dc904f8c7d8d180299389e98aafc64
--   RESEARCH_TOOLS_SUBTITLE ru e80479d8de312972315150749ed5622d
--   RESEARCH_TOOLS_TITLE ru 9d6eda61710a95052202c858ae35db29
--   STOP_LOSS_ZONE_CONFLICT_PREFIX ru 791016331200eb4807118da1aa0c522b
--   STOP_LOSS_ZONE_CONFLICT_SUFFIX ru 2c33f445512c03d5184740a40aa29e7c
--   TRADE_JOURNAL_BIAS_LOCKED_DESC ru b3f53308fb4cc326624364defe9e2477
--   TRADE_JOURNAL_SHADOW_LOCKED_DESC ru bb6f90893ce39c56dea457f94f8e71b0
--   TRADE_JOURNAL_SHADOW_PAGE_SUBTITLE ru 9720d8f36ac7e7cfbfa140c554ee7dc7
--   TRADE_JOURNAL_THESIS_LOCKED_DESC ru 8372f1c1524c1150918a2023fa64f69e
--   TRADE_JOURNAL_THESIS_PAGE_SUBTITLE2 ru 3415576a29a2593de233be23dfb50195
--   UPGRADE_CMP_G_AI ru 4eff0d8aa5e0f275e21673056c66236e
--   UPGRADE_DEMO_BUSY ru 6e443f2cccf9eefcb0d45feb064fdee0
--   UPGRADE_DEMO_DONE ru dac6cadfb39b8b5b2ae0c5cc0fddd07a
--   UPGRADE_FREE_FEATURE_AI_CHAT ru 3999b45afddd1c082a09226f7386c608
--   UPGRADE_GATE_BULLET_4 ru f011191ec8503898745bb90854147ab7
--   UPGRADE_OFFER_SUB ru bf9889d21cb0994de2e2ab8479ed4583
--   UPGRADE_OFFER_TITLE ru a9842b252f5a08e6c1eeea0d18da1646
--   UPGRADE_PRO_FEATURE_AI_CHAT_SEARCH ru ce2ab89ff644c367d9f20c053af63311
--   UPGRADE_PRO_FEATURE_ONCHAIN_MACRO ru f011191ec8503898745bb90854147ab7
--   UPGRADE_PRO_FEATURE_TOOL_POOL ru 80abd8636450ebcb58ead80676bad980
--   USAGE_RINGS_HEADER ru 4418a336f21de3295e1e42281a08756a

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('ARENA_HINT_BODY','ko','코인과 시간대를 고른 뒤 빠른 또는 심층을 눌러 방향성 분석을 받아 보세요.'),
  ('ARENA_HINT_BODY','zh','选择币种和时间周期，然后点击“快速”或“深度”获取方向判断。'),
  ('ARENA_HINT_BODY','ru','Выберите монету и таймфрейм, затем нажмите «Быстрый» или «Глубокий», чтобы получить оценку направления.'),
  ('ARENA_OVERRIDE_NOTICE_PRE','ko','심층 분석이 빠른 분석을 대신합니다 - 웹 검색에서 찾은 촉매로 신호가'),
  ('ARENA_OVERRIDE_NOTICE_TO','ko','에서'),
  ('ARENA_OVERRIDE_NOTICE_POST','ko','(으)로 바뀌었습니다. 아래 촉매 항목을 확인하세요.'),
  ('ARENA_TABS_LABEL','zh','竞技场分区'),
  ('ARENA_UNKNOWN_COIN_NOTE','ko','"{coin}"은(는) 지원하지 않는 종목이라 아레나가 BTC를 열었습니다.'),
  ('ARENA_UNKNOWN_COIN_NOTE','zh','我们没有“{coin}”这个品种，所以竞技场打开了 BTC。'),
  ('ARENA_UNKNOWN_COIN_NOTE','ru','Инструмента «{coin}» у нас нет, поэтому Арена открыла BTC.'),
  ('BRIEFING_SEE_ALL_ARENA2','ko','아레나에서 전체 보기'),
  ('BRIEFING_SEE_ALL_ARENA2','ru','Смотреть все на Арене'),
  ('CHAT_LOGIN_BODY','ko','AI 분석에는 API 크레딧이 사용됩니다. 무료 계정을 만들면 채팅과 아레나 분석을 이용할 수 있습니다.'),
  ('CHAT_LOGIN_BODY','zh','AI 分析会消耗 API 额度。创建免费账户即可使用聊天和竞技场分析。'),
  ('CHAT_LOGIN_BODY','ru','ИИ-анализ расходует API-кредиты. Создайте бесплатный аккаунт, чтобы открыть чат и анализ на Арене.'),
  ('DASH_SELECTED_COIN_OPEN_ARENA','ko','아레나에서 {coin} 열기'),
  ('DASH_SELECTED_COIN_OPEN_ARENA','zh','在竞技场中打开 {coin}'),
  ('DASH_SELECTED_COIN_OPEN_ARENA','ru','Открыть {coin} на Арене'),
  ('EMAIL_TRIAL_ALLOWANCE','ko','일일 빠른·심층 분석, 채팅, 브리핑은 달라지지 않습니다. 체험 기간에도 이미 무료 요금제와 같은 한도를 사용합니다.'),
  ('EMAIL_TRIAL_ALLOWANCE','zh','您每日的快速解读、深度解读、聊天和简报不变：试用期间已经使用与免费方案相同的额度。'),
  ('EMAIL_TRIAL_ALLOWANCE','ru','Ваши дневные быстрые и глубокие разборы, чат и брифинги не меняются: в пробный период уже действуют те же лимиты, что и на бесплатном тарифе.'),
  ('ONBOARDING_FLOW_DESC_STYLE','ko','아레나의 기본 차트 시간대를 미리 선택합니다.'),
  ('ONBOARDING_FLOW_DESC_STYLE','zh','预设竞技场中默认的图表时间周期。'),
  ('ONBOARDING_FLOW_DESC_STYLE','ru','Задаёт таймфрейм графика по умолчанию на Арене.'),
  ('SETTINGS_ARENA_SOUND_DESC','ko','아레나에서 전략 신호가 매수 또는 매도로 바뀔 때, 그리고 거래량 2배와 함께 2× 변동이 나올 때 짧은 알림음이 납니다. 첫 클릭 이후 재생됩니다.'),
  ('SETTINGS_ARENA_SOUND_DESC','zh','当竞技场的策略信号转为买入或卖出，以及出现 2× 涨跌幅且 2× 成交量时，播放短提示音。首次点击后生效。'),
  ('SETTINGS_ARENA_SOUND_TITLE','ko','아레나 소리 알림'),
  ('SETTINGS_ARENA_SOUND_TITLE','zh','竞技场声音提醒'),
  ('SETTINGS_ARENA_SOUND_TITLE','ru','Звуковые оповещения Арены'),
  ('SETTINGS_FIELD_FUNDING_TRIGGER3','ko','펀딩비 트리거 (아레나 페이지 알림)'),
  ('SETTINGS_FIELD_FUNDING_TRIGGER3','zh','资金费率触发值（竞技场页面提醒）'),
  ('SETTINGS_FIELD_FUNDING_TRIGGER3','ru','Порог финансирования (оповещения на странице Арены)'),
  ('SETTINGS_NOTIF_NOTE2','ko','RSI와 스퀴즈/플러시 기준은 푸시와 텔레그램에 적용됩니다. 공포·탐욕 수준은 텔레그램과 아레나 페이지의 알림에 적용됩니다. 펀딩비 트리거는 아레나 페이지가 열려 있는 동안 표시되는 알림에만 적용됩니다.'),
  ('SETTINGS_NOTIF_NOTE2','zh','RSI 和挤压/清洗阈值适用于推送和 Telegram。恐惧与贪婪水平适用于 Telegram 和竞技场页面上显示的提醒。资金费率触发值仅适用于竞技场页面打开期间显示的提醒。'),
  ('SETTINGS_NOTIF_NOTE2','ru','Пороги RSI и сжатия/сброса действуют для push и Telegram. Уровни страха и жадности действуют для Telegram и оповещений на странице Арены. Порог финансирования действует только для оповещений, пока открыта страница Арены.'),
  ('SETTINGS_SECTION_ARENA_DEFAULTS2','ru','Настройки ИИ-арены по умолчанию'),
  ('SETUP_CL_ARENA','ko','아레나 둘러보기'),
  ('SETUP_CL_ARENA','zh','探索竞技场'),
  ('SETUP_CL_ARENA','ru','Изучить Арену'),
  ('SPOTLIGHT_TOUR_OPEN_ARENA_BTN2','ko','아레나 열기'),
  ('SPOTLIGHT_TOUR_OPEN_ARENA_BTN2','zh','打开竞技场'),
  ('SPOTLIGHT_TOUR_OPEN_ARENA_BTN2','ru','Открыть Арену'),
  ('SPOTLIGHT_TOUR_STEP5_BODY','ko','주요 코인을 몇 분마다 확인합니다. 아레나를 열어 점수를 보고 AI 분석을 실행하세요.'),
  ('SPOTLIGHT_TOUR_STEP5_BODY','zh','主要币种每隔几分钟检查一次。打开竞技场查看得分并运行 AI 解读。'),
  ('SPOTLIGHT_TOUR_STEP5_BODY','ru','Основные монеты проверяются каждые несколько минут. Откройте Арену, чтобы увидеть оценки и запустить ИИ-разбор.'),
  ('UPGRADE_BACK_TO_ARENA_LINK','zh','返回竞技场'),
  ('UPGRADE_BACK_TO_ARENA_LINK','ru','Назад на Арену'),
  ('UPGRADE_OFFER_CHART_ALT','ko','추세선과 가격 레벨이 표시된 아레나의 비트코인 차트'),
  ('UPGRADE_OFFER_CHART_ALT','zh','竞技场中带趋势线和价格水平的比特币图表'),
  ('UPGRADE_OFFER_CHART_ALT','ru','График биткоина с Арены с линиями тренда и ценовыми уровнями'),
  ('UPGRADE_PRO_FEATURE_AI_SETTINGS','ko','빠른·심층 분석이 내 전략과 지표 설정을 사용'),
  ('UPGRADE_PRO_FEATURE_AI_SETTINGS','zh','快速与深度解读使用您的策略和指标设置'),
  ('UPGRADE_PRO_FEATURE_AI_SETTINGS','ru','Быстрый и Глубокий разборы используют вашу стратегию и настройки индикаторов'),
  ('UPGRADE_WELCOME_ARENA','ko','아레나 열기'),
  ('UPGRADE_WELCOME_ARENA','zh','打开竞技场'),
  ('UPGRADE_WELCOME_ARENA','ru','Открыть Арену'),
  ('ABOUT_STEP4_BOLD','zh','运行 AI 竞技场'),
  ('ABOUT_STEP4_BOLD','ru','Запустите ИИ-арену'),
  ('UPGRADE_FREE_FEATURE_AI_ANALYSES','ru','{quick} быстрых + {deep} глубоких ИИ-разборов в день'),
  ('UPGRADE_PRO_FEATURE_AI_ANALYSES','ru','{quick} быстрых + {deep} глубоких ИИ-разборов в день'),
  ('ABOUT_DATA_SOURCE_AI_SIGNAL_LABEL','ru','ИИ-сигнал'),
  ('ABOUT_STEP4_TEXT2','ru','получите разбор десятков живых сигналов простым языком от ИИ. Он описывает рынок, решения остаются за вами.'),
  ('AI_CAP_FREE_DAILY','ru','Вы исчерпали сегодняшний бесплатный лимит ИИ. Перейдите на Pro, чтобы получить больше, или попробуйте снова завтра.'),
  ('AI_CAP_FREE_MONTHLY','ru','Бесплатный ИИ исчерпал лимит этого месяца. Он снова заработает {date}. Эта попытка не израсходовала ни одного вашего разбора.'),
  ('AI_CAP_FUSE','ru','ИИ для бесплатных аккаунтов сегодня приостановлен. Попробуйте снова завтра или перейдите на Pro.'),
  ('AI_CAP_PRO_DAILY','ru','Вы исчерпали сегодняшний лимит ИИ. Он сбрасывается в полночь по UTC.'),
  ('AI_CAP_PRO_DAILY2','ru','Вы достигли сегодняшнего лимита ИИ. Он сбросится в {time}.'),
  ('AI_CAP_PRO_MONTHLY','ru','Вы исчерпали лимит ИИ на этот месяц. Он сбрасывается 1-го числа.'),
  ('AI_ERR_BUSY2','ru','ИИ на сегодня приостановлен из-за высокого спроса. Возобновится в {time}.'),
  ('AI_ERR_INCOMPLETE','ru','Ответ ИИ оказался неполным. Попробуйте ещё раз.'),
  ('AI_ERR_INCOMPLETE_NOT_CHARGED','ru','Ответ ИИ оказался неполным. Лимит не потрачен. Попробуйте ещё раз.'),
  ('AI_ERR_UNAVAILABLE','ru','ИИ сейчас недоступен. Ничего не списано. Попробуйте снова через несколько минут.'),
  ('AI_ERR_UNAVAILABLE_PLAIN','ru','ИИ сейчас недоступен. Попробуйте снова через несколько минут.'),
  ('ARENA_AI_READ_EYEBROW','ru','ИИ-анализ · {coin}/USDT · {tf}'),
  ('ARENA_READ_BAD_ANSWER','ru','ИИ не смог дать чёткий вывод, поэтому ничего не показано. Этот анализ не засчитан - попробуйте ещё раз чуть позже.'),
  ('ARENA_READ_COIN_NOT_TRACKED','ru','ИИ-анализ охватывает монеты из основного списка. {coin} здесь доступна для торговли, её цена и график обновляются в реальном времени, но мы пока её не анализируем.'),
  ('ARENA_READ_FAILED','ru','ИИ-анализ не завершился. Попробуйте ещё раз чуть позже.'),
  ('ARENA_READ_FAILED_NOT_COUNTED','ru','ИИ-анализ не завершился. Он не засчитан - попробуйте ещё раз чуть позже.'),
  ('ARENA_READ_TIMEOUT','ru','ИИ-анализ занял слишком много времени и был остановлен. Попробуйте ещё раз.'),
  ('ARENA_SCANNER_KIND_NO_AI_READ','ru','{kind} · без ИИ-анализа'),
  ('ARENA_SCANNER_NO_AI_READ','ru','USDT Perp · без ИИ-анализа'),
  ('BACKTEST_AI_RESEARCH_TITLE','ru','ИИ-исследование стратегии'),
  ('BACKTEST_SMC_SUBTITLE','ru','Выберите актив и таймфрейм - ИИ проанализирует недавнее движение цены по методике Smart Money Concepts: Break of Structure, Fair Value Gaps, Order Blocks и зоны ликвидности.'),
  ('BACKTEST_TOOL_RESEARCH_DESC','ru','Опишите стратегию простыми словами. ИИ оценит её преимущество, риски и условия входа.'),
  ('BACKTEST_TOOL_SMC_DESC','ru','Выберите монету и таймфрейм. ИИ отмечает слом структуры, имбалансы (FVG), ордер-блоки и ликвидность.'),
  ('BACKTEST_TOOL_UNLOCK_DESC','ru','Введите тикер токена. ИИ оценит давление продаж за 30 и 90 дней от вестинга и анлоков.'),
  ('BACKTEST_UL_SUBTITLE','ru','Введите тикер токена - ИИ проанализирует предстоящие события вестинга (cliff) и оценит давление продаж на ближайшие 30 и 90 дней.'),
  ('BACKTEST_UPGRADE_DESC','ru','Прогон сигнального движка на годах свечей: все монеты и таймфреймы, Anti-Chop вкл/выкл, плюс ордерфлоу и ИИ-исследование.'),
  ('BRIEFING_AI_TITLE','ru','ИИ-брифинг перед сессией'),
  ('CHAT_TIMEOUT','ru','ИИ отвечал слишком долго, ответ был остановлен. Попробуйте ещё раз.'),
  ('EMAIL_TRIAL_LOCK_AI2','ru','Инструменты ИИ-анализа'),
  ('GLOBAL_MACRO_CONTEXT_PREPARING','ru','Готовим ИИ-обзор…'),
  ('GLOBAL_MACRO_CONTEXT_TOOLTIP2','ru','DXY, VIX, золото, нефть и доходность 10-летних облигаций с Yahoo Finance и макро-обзор от ИИ. Данные читаются заново через 2 часа или по кнопке «Обновить».'),
  ('HYPOTHESIS_TRACKER_AI_VERDICT_PREFIX','ru','ИИ: {verdict}'),
  ('HYPOTHESIS_TRACKER_ANALYZING','ru','ИИ анализирует доказательства…'),
  ('HYPOTHESIS_TRACKER_RUN_ANALYSIS_BUTTON','ru','Запустить анализ ИИ'),
  ('ON_CHAIN_SCORE_EMPTY_STATE','ru','Нажмите «Анализировать», чтобы получить актуальные ончейн-метрики через веб-поиск ИИ.'),
  ('PF_ITEM_AI','ru','ИИ-анализ'),
  ('RESEARCH_TOOLS_SMC_SUB','ru','Выберите актив и таймфрейм. ИИ описывает недавнее движение цены по концепциям умных денег: слом структуры, гэпы справедливой стоимости, ордер-блоки и зоны ликвидности.'),
  ('RESEARCH_TOOLS_SR_SUB','ru','Опишите торговую стратегию простыми словами. ИИ описывает её преимущество, риски, лучшие условия и параметры для крипторынка.'),
  ('RESEARCH_TOOLS_SUBTITLE','ru','Три инструмента на основе ИИ: исследование стратегии, разбор графика по концепциям умных денег и превращение стратегии в оповещение TradingView. Они описывают, решения остаются за вами.'),
  ('RESEARCH_TOOLS_TITLE','ru','ИИ-инструменты'),
  ('STOP_LOSS_ZONE_CONFLICT_PREFIX','ru','ИИ-анализ склоняется к'),
  ('STOP_LOSS_ZONE_CONFLICT_SUFFIX','ru','- индикаторы могут не учитывать недавние катализаторы. Проверьте результат ИИ ниже.'),
  ('TRADE_JOURNAL_BIAS_LOCKED_DESC','ru','ИИ-проверка привычек: ранний выход из прибыли, овертрейдинг, погоня за движением. Pro.'),
  ('TRADE_JOURNAL_SHADOW_LOCKED_DESC','ru','ИИ-разбор стратегии, которой следуют ваши сделки, включая соблюдённые и нарушенные правила. Pro.'),
  ('TRADE_JOURNAL_SHADOW_PAGE_SUBTITLE','ru','ИИ находит в истории сделок ваши неявные правила и паттерны.'),
  ('TRADE_JOURNAL_THESIS_LOCKED_DESC','ru','Запишите обоснование сделки; ИИ оценит, остаются ли допущения в силе. Pro.'),
  ('TRADE_JOURNAL_THESIS_PAGE_SUBTITLE2','ru','ИИ проверяет допущения вашего тезиса по свежим дневным данным цены. Что данные не показывают, помечается CANNOT TELL. Оценка здоровья 1-10 только когда допущения можно оценить.'),
  ('UPGRADE_CMP_G_AI','ru','ИИ, в день'),
  ('UPGRADE_DEMO_BUSY','ru','ИИ читает график'),
  ('UPGRADE_DEMO_DONE','ru','Вывод ИИ: Ждать'),
  ('UPGRADE_FREE_FEATURE_AI_CHAT','ru','{chat} сообщений в ИИ-чате в день'),
  ('UPGRADE_GATE_BULLET_4','ru','ИИ-анализ ончейн-данных и глобальной макроэкономики'),
  ('UPGRADE_OFFER_SUB','ru','ИИ читает график за вас. Каждую сделку решаете вы.'),
  ('UPGRADE_OFFER_TITLE','ru','Трейдинг с помощью ИИ'),
  ('UPGRADE_PRO_FEATURE_AI_CHAT_SEARCH','ru','{chat} сообщений в ИИ-чате + {search} живых поисков в день'),
  ('UPGRADE_PRO_FEATURE_ONCHAIN_MACRO','ru','ИИ-анализ ончейн-данных и глобальной макроэкономики'),
  ('UPGRADE_PRO_FEATURE_TOOL_POOL','ru','{tools} запусков ИИ-инструментов в день (общий лимит на все инструменты)'),
  ('USAGE_RINGS_HEADER','ru','Осталось ИИ-запросов сегодня')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('ARENA_HINT_BODY','ko','코인과 시간대를 고른 뒤 빠른 또는 심층을 눌러 방향성 분석을 받아 보세요.'),
  ('ARENA_HINT_BODY','zh','选择币种和时间周期，然后点击“快速”或“深度”获取方向判断。'),
  ('ARENA_HINT_BODY','ru','Выберите монету и таймфрейм, затем нажмите «Быстрый» или «Глубокий», чтобы получить оценку направления.'),
  ('ARENA_OVERRIDE_NOTICE_PRE','ko','심층 분석이 빠른 분석을 대신합니다 - 웹 검색에서 찾은 촉매로 신호가'),
  ('ARENA_OVERRIDE_NOTICE_TO','ko','에서'),
  ('ARENA_OVERRIDE_NOTICE_POST','ko','(으)로 바뀌었습니다. 아래 촉매 항목을 확인하세요.'),
  ('ARENA_TABS_LABEL','zh','竞技场分区'),
  ('ARENA_UNKNOWN_COIN_NOTE','ko','"{coin}"은(는) 지원하지 않는 종목이라 아레나가 BTC를 열었습니다.'),
  ('ARENA_UNKNOWN_COIN_NOTE','zh','我们没有“{coin}”这个品种，所以竞技场打开了 BTC。'),
  ('ARENA_UNKNOWN_COIN_NOTE','ru','Инструмента «{coin}» у нас нет, поэтому Арена открыла BTC.'),
  ('BRIEFING_SEE_ALL_ARENA2','ko','아레나에서 전체 보기'),
  ('BRIEFING_SEE_ALL_ARENA2','ru','Смотреть все на Арене'),
  ('CHAT_LOGIN_BODY','ko','AI 분석에는 API 크레딧이 사용됩니다. 무료 계정을 만들면 채팅과 아레나 분석을 이용할 수 있습니다.'),
  ('CHAT_LOGIN_BODY','zh','AI 分析会消耗 API 额度。创建免费账户即可使用聊天和竞技场分析。'),
  ('CHAT_LOGIN_BODY','ru','ИИ-анализ расходует API-кредиты. Создайте бесплатный аккаунт, чтобы открыть чат и анализ на Арене.'),
  ('DASH_SELECTED_COIN_OPEN_ARENA','ko','아레나에서 {coin} 열기'),
  ('DASH_SELECTED_COIN_OPEN_ARENA','zh','在竞技场中打开 {coin}'),
  ('DASH_SELECTED_COIN_OPEN_ARENA','ru','Открыть {coin} на Арене'),
  ('EMAIL_TRIAL_ALLOWANCE','ko','일일 빠른·심층 분석, 채팅, 브리핑은 달라지지 않습니다. 체험 기간에도 이미 무료 요금제와 같은 한도를 사용합니다.'),
  ('EMAIL_TRIAL_ALLOWANCE','zh','您每日的快速解读、深度解读、聊天和简报不变：试用期间已经使用与免费方案相同的额度。'),
  ('EMAIL_TRIAL_ALLOWANCE','ru','Ваши дневные быстрые и глубокие разборы, чат и брифинги не меняются: в пробный период уже действуют те же лимиты, что и на бесплатном тарифе.'),
  ('ONBOARDING_FLOW_DESC_STYLE','ko','아레나의 기본 차트 시간대를 미리 선택합니다.'),
  ('ONBOARDING_FLOW_DESC_STYLE','zh','预设竞技场中默认的图表时间周期。'),
  ('ONBOARDING_FLOW_DESC_STYLE','ru','Задаёт таймфрейм графика по умолчанию на Арене.'),
  ('SETTINGS_ARENA_SOUND_DESC','ko','아레나에서 전략 신호가 매수 또는 매도로 바뀔 때, 그리고 거래량 2배와 함께 2× 변동이 나올 때 짧은 알림음이 납니다. 첫 클릭 이후 재생됩니다.'),
  ('SETTINGS_ARENA_SOUND_DESC','zh','当竞技场的策略信号转为买入或卖出，以及出现 2× 涨跌幅且 2× 成交量时，播放短提示音。首次点击后生效。'),
  ('SETTINGS_ARENA_SOUND_TITLE','ko','아레나 소리 알림'),
  ('SETTINGS_ARENA_SOUND_TITLE','zh','竞技场声音提醒'),
  ('SETTINGS_ARENA_SOUND_TITLE','ru','Звуковые оповещения Арены'),
  ('SETTINGS_FIELD_FUNDING_TRIGGER3','ko','펀딩비 트리거 (아레나 페이지 알림)'),
  ('SETTINGS_FIELD_FUNDING_TRIGGER3','zh','资金费率触发值（竞技场页面提醒）'),
  ('SETTINGS_FIELD_FUNDING_TRIGGER3','ru','Порог финансирования (оповещения на странице Арены)'),
  ('SETTINGS_NOTIF_NOTE2','ko','RSI와 스퀴즈/플러시 기준은 푸시와 텔레그램에 적용됩니다. 공포·탐욕 수준은 텔레그램과 아레나 페이지의 알림에 적용됩니다. 펀딩비 트리거는 아레나 페이지가 열려 있는 동안 표시되는 알림에만 적용됩니다.'),
  ('SETTINGS_NOTIF_NOTE2','zh','RSI 和挤压/清洗阈值适用于推送和 Telegram。恐惧与贪婪水平适用于 Telegram 和竞技场页面上显示的提醒。资金费率触发值仅适用于竞技场页面打开期间显示的提醒。'),
  ('SETTINGS_NOTIF_NOTE2','ru','Пороги RSI и сжатия/сброса действуют для push и Telegram. Уровни страха и жадности действуют для Telegram и оповещений на странице Арены. Порог финансирования действует только для оповещений, пока открыта страница Арены.'),
  ('SETTINGS_SECTION_ARENA_DEFAULTS2','ru','Настройки ИИ-арены по умолчанию'),
  ('SETUP_CL_ARENA','ko','아레나 둘러보기'),
  ('SETUP_CL_ARENA','zh','探索竞技场'),
  ('SETUP_CL_ARENA','ru','Изучить Арену'),
  ('SPOTLIGHT_TOUR_OPEN_ARENA_BTN2','ko','아레나 열기'),
  ('SPOTLIGHT_TOUR_OPEN_ARENA_BTN2','zh','打开竞技场'),
  ('SPOTLIGHT_TOUR_OPEN_ARENA_BTN2','ru','Открыть Арену'),
  ('SPOTLIGHT_TOUR_STEP5_BODY','ko','주요 코인을 몇 분마다 확인합니다. 아레나를 열어 점수를 보고 AI 분석을 실행하세요.'),
  ('SPOTLIGHT_TOUR_STEP5_BODY','zh','主要币种每隔几分钟检查一次。打开竞技场查看得分并运行 AI 解读。'),
  ('SPOTLIGHT_TOUR_STEP5_BODY','ru','Основные монеты проверяются каждые несколько минут. Откройте Арену, чтобы увидеть оценки и запустить ИИ-разбор.'),
  ('UPGRADE_BACK_TO_ARENA_LINK','zh','返回竞技场'),
  ('UPGRADE_BACK_TO_ARENA_LINK','ru','Назад на Арену'),
  ('UPGRADE_OFFER_CHART_ALT','ko','추세선과 가격 레벨이 표시된 아레나의 비트코인 차트'),
  ('UPGRADE_OFFER_CHART_ALT','zh','竞技场中带趋势线和价格水平的比特币图表'),
  ('UPGRADE_OFFER_CHART_ALT','ru','График биткоина с Арены с линиями тренда и ценовыми уровнями'),
  ('UPGRADE_PRO_FEATURE_AI_SETTINGS','ko','빠른·심층 분석이 내 전략과 지표 설정을 사용'),
  ('UPGRADE_PRO_FEATURE_AI_SETTINGS','zh','快速与深度解读使用您的策略和指标设置'),
  ('UPGRADE_PRO_FEATURE_AI_SETTINGS','ru','Быстрый и Глубокий разборы используют вашу стратегию и настройки индикаторов'),
  ('UPGRADE_WELCOME_ARENA','ko','아레나 열기'),
  ('UPGRADE_WELCOME_ARENA','zh','打开竞技场'),
  ('UPGRADE_WELCOME_ARENA','ru','Открыть Арену'),
  ('ABOUT_STEP4_BOLD','zh','运行 AI 竞技场'),
  ('ABOUT_STEP4_BOLD','ru','Запустите ИИ-арену'),
  ('UPGRADE_FREE_FEATURE_AI_ANALYSES','ru','{quick} быстрых + {deep} глубоких ИИ-разборов в день'),
  ('UPGRADE_PRO_FEATURE_AI_ANALYSES','ru','{quick} быстрых + {deep} глубоких ИИ-разборов в день'),
  ('ABOUT_DATA_SOURCE_AI_SIGNAL_LABEL','ru','ИИ-сигнал'),
  ('ABOUT_STEP4_TEXT2','ru','получите разбор десятков живых сигналов простым языком от ИИ. Он описывает рынок, решения остаются за вами.'),
  ('AI_CAP_FREE_DAILY','ru','Вы исчерпали сегодняшний бесплатный лимит ИИ. Перейдите на Pro, чтобы получить больше, или попробуйте снова завтра.'),
  ('AI_CAP_FREE_MONTHLY','ru','Бесплатный ИИ исчерпал лимит этого месяца. Он снова заработает {date}. Эта попытка не израсходовала ни одного вашего разбора.'),
  ('AI_CAP_FUSE','ru','ИИ для бесплатных аккаунтов сегодня приостановлен. Попробуйте снова завтра или перейдите на Pro.'),
  ('AI_CAP_PRO_DAILY','ru','Вы исчерпали сегодняшний лимит ИИ. Он сбрасывается в полночь по UTC.'),
  ('AI_CAP_PRO_DAILY2','ru','Вы достигли сегодняшнего лимита ИИ. Он сбросится в {time}.'),
  ('AI_CAP_PRO_MONTHLY','ru','Вы исчерпали лимит ИИ на этот месяц. Он сбрасывается 1-го числа.'),
  ('AI_ERR_BUSY2','ru','ИИ на сегодня приостановлен из-за высокого спроса. Возобновится в {time}.'),
  ('AI_ERR_INCOMPLETE','ru','Ответ ИИ оказался неполным. Попробуйте ещё раз.'),
  ('AI_ERR_INCOMPLETE_NOT_CHARGED','ru','Ответ ИИ оказался неполным. Лимит не потрачен. Попробуйте ещё раз.'),
  ('AI_ERR_UNAVAILABLE','ru','ИИ сейчас недоступен. Ничего не списано. Попробуйте снова через несколько минут.'),
  ('AI_ERR_UNAVAILABLE_PLAIN','ru','ИИ сейчас недоступен. Попробуйте снова через несколько минут.'),
  ('ARENA_AI_READ_EYEBROW','ru','ИИ-анализ · {coin}/USDT · {tf}'),
  ('ARENA_READ_BAD_ANSWER','ru','ИИ не смог дать чёткий вывод, поэтому ничего не показано. Этот анализ не засчитан - попробуйте ещё раз чуть позже.'),
  ('ARENA_READ_COIN_NOT_TRACKED','ru','ИИ-анализ охватывает монеты из основного списка. {coin} здесь доступна для торговли, её цена и график обновляются в реальном времени, но мы пока её не анализируем.'),
  ('ARENA_READ_FAILED','ru','ИИ-анализ не завершился. Попробуйте ещё раз чуть позже.'),
  ('ARENA_READ_FAILED_NOT_COUNTED','ru','ИИ-анализ не завершился. Он не засчитан - попробуйте ещё раз чуть позже.'),
  ('ARENA_READ_TIMEOUT','ru','ИИ-анализ занял слишком много времени и был остановлен. Попробуйте ещё раз.'),
  ('ARENA_SCANNER_KIND_NO_AI_READ','ru','{kind} · без ИИ-анализа'),
  ('ARENA_SCANNER_NO_AI_READ','ru','USDT Perp · без ИИ-анализа'),
  ('BACKTEST_AI_RESEARCH_TITLE','ru','ИИ-исследование стратегии'),
  ('BACKTEST_SMC_SUBTITLE','ru','Выберите актив и таймфрейм - ИИ проанализирует недавнее движение цены по методике Smart Money Concepts: Break of Structure, Fair Value Gaps, Order Blocks и зоны ликвидности.'),
  ('BACKTEST_TOOL_RESEARCH_DESC','ru','Опишите стратегию простыми словами. ИИ оценит её преимущество, риски и условия входа.'),
  ('BACKTEST_TOOL_SMC_DESC','ru','Выберите монету и таймфрейм. ИИ отмечает слом структуры, имбалансы (FVG), ордер-блоки и ликвидность.'),
  ('BACKTEST_TOOL_UNLOCK_DESC','ru','Введите тикер токена. ИИ оценит давление продаж за 30 и 90 дней от вестинга и анлоков.'),
  ('BACKTEST_UL_SUBTITLE','ru','Введите тикер токена - ИИ проанализирует предстоящие события вестинга (cliff) и оценит давление продаж на ближайшие 30 и 90 дней.'),
  ('BACKTEST_UPGRADE_DESC','ru','Прогон сигнального движка на годах свечей: все монеты и таймфреймы, Anti-Chop вкл/выкл, плюс ордерфлоу и ИИ-исследование.'),
  ('BRIEFING_AI_TITLE','ru','ИИ-брифинг перед сессией'),
  ('CHAT_TIMEOUT','ru','ИИ отвечал слишком долго, ответ был остановлен. Попробуйте ещё раз.'),
  ('EMAIL_TRIAL_LOCK_AI2','ru','Инструменты ИИ-анализа'),
  ('GLOBAL_MACRO_CONTEXT_PREPARING','ru','Готовим ИИ-обзор…'),
  ('GLOBAL_MACRO_CONTEXT_TOOLTIP2','ru','DXY, VIX, золото, нефть и доходность 10-летних облигаций с Yahoo Finance и макро-обзор от ИИ. Данные читаются заново через 2 часа или по кнопке «Обновить».'),
  ('HYPOTHESIS_TRACKER_AI_VERDICT_PREFIX','ru','ИИ: {verdict}'),
  ('HYPOTHESIS_TRACKER_ANALYZING','ru','ИИ анализирует доказательства…'),
  ('HYPOTHESIS_TRACKER_RUN_ANALYSIS_BUTTON','ru','Запустить анализ ИИ'),
  ('ON_CHAIN_SCORE_EMPTY_STATE','ru','Нажмите «Анализировать», чтобы получить актуальные ончейн-метрики через веб-поиск ИИ.'),
  ('PF_ITEM_AI','ru','ИИ-анализ'),
  ('RESEARCH_TOOLS_SMC_SUB','ru','Выберите актив и таймфрейм. ИИ описывает недавнее движение цены по концепциям умных денег: слом структуры, гэпы справедливой стоимости, ордер-блоки и зоны ликвидности.'),
  ('RESEARCH_TOOLS_SR_SUB','ru','Опишите торговую стратегию простыми словами. ИИ описывает её преимущество, риски, лучшие условия и параметры для крипторынка.'),
  ('RESEARCH_TOOLS_SUBTITLE','ru','Три инструмента на основе ИИ: исследование стратегии, разбор графика по концепциям умных денег и превращение стратегии в оповещение TradingView. Они описывают, решения остаются за вами.'),
  ('RESEARCH_TOOLS_TITLE','ru','ИИ-инструменты'),
  ('STOP_LOSS_ZONE_CONFLICT_PREFIX','ru','ИИ-анализ склоняется к'),
  ('STOP_LOSS_ZONE_CONFLICT_SUFFIX','ru','- индикаторы могут не учитывать недавние катализаторы. Проверьте результат ИИ ниже.'),
  ('TRADE_JOURNAL_BIAS_LOCKED_DESC','ru','ИИ-проверка привычек: ранний выход из прибыли, овертрейдинг, погоня за движением. Pro.'),
  ('TRADE_JOURNAL_SHADOW_LOCKED_DESC','ru','ИИ-разбор стратегии, которой следуют ваши сделки, включая соблюдённые и нарушенные правила. Pro.'),
  ('TRADE_JOURNAL_SHADOW_PAGE_SUBTITLE','ru','ИИ находит в истории сделок ваши неявные правила и паттерны.'),
  ('TRADE_JOURNAL_THESIS_LOCKED_DESC','ru','Запишите обоснование сделки; ИИ оценит, остаются ли допущения в силе. Pro.'),
  ('TRADE_JOURNAL_THESIS_PAGE_SUBTITLE2','ru','ИИ проверяет допущения вашего тезиса по свежим дневным данным цены. Что данные не показывают, помечается CANNOT TELL. Оценка здоровья 1-10 только когда допущения можно оценить.'),
  ('UPGRADE_CMP_G_AI','ru','ИИ, в день'),
  ('UPGRADE_DEMO_BUSY','ru','ИИ читает график'),
  ('UPGRADE_DEMO_DONE','ru','Вывод ИИ: Ждать'),
  ('UPGRADE_FREE_FEATURE_AI_CHAT','ru','{chat} сообщений в ИИ-чате в день'),
  ('UPGRADE_GATE_BULLET_4','ru','ИИ-анализ ончейн-данных и глобальной макроэкономики'),
  ('UPGRADE_OFFER_SUB','ru','ИИ читает график за вас. Каждую сделку решаете вы.'),
  ('UPGRADE_OFFER_TITLE','ru','Трейдинг с помощью ИИ'),
  ('UPGRADE_PRO_FEATURE_AI_CHAT_SEARCH','ru','{chat} сообщений в ИИ-чате + {search} живых поисков в день'),
  ('UPGRADE_PRO_FEATURE_ONCHAIN_MACRO','ru','ИИ-анализ ончейн-данных и глобальной макроэкономики'),
  ('UPGRADE_PRO_FEATURE_TOOL_POOL','ru','{tools} запусков ИИ-инструментов в день (общий лимит на все инструменты)'),
  ('USAGE_RINGS_HEADER','ru','Осталось ИИ-запросов сегодня')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
