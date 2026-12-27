-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Row 225: the two tooltips that named the old CVD window (the last 200 trades) now name the last closed hour; CVD_UNAVAILABLE and SETUP_SCANNER_CVD_UNAVAILABLE for coins without Binance candles.
-- ar, en, ko, ru, zh; upserts only. md5 of each value:
--   MARKETS_SIGNAL_TIP ar d8d9b17f2e2ccd459da14051b7435cde
--   MARKETS_SIGNAL_TIP en 1f4c25e3cf56ff65a43ec83e0561fdb8
--   MARKETS_SIGNAL_TIP ko 1df409f7cecad477ed56e14552cb49c3
--   MARKETS_SIGNAL_TIP ru 79561239f0f758008773b295defe9586
--   MARKETS_SIGNAL_TIP zh af19f3f19b97c3b89fa8e00a5846d311
--   ACCUMULATION_TRACKER_TOOLTIP ar 102b31254c524755f505276fc552f679
--   ACCUMULATION_TRACKER_TOOLTIP en ff68c477d21aad72e11048a809ac2bdd
--   ACCUMULATION_TRACKER_TOOLTIP ko 0f8d4c2d78a1c6b1a421b61f4d2d30e8
--   ACCUMULATION_TRACKER_TOOLTIP ru a3e138e9929ad70262a1c7f861de15ee
--   ACCUMULATION_TRACKER_TOOLTIP zh 947f05f228bbe3b20512f720c69ac0ce
--   CVD_UNAVAILABLE ar eaec5eff8d43756beaef48599379628c
--   CVD_UNAVAILABLE en 7060e0481896e00b3f7d20f1e8e2749a
--   CVD_UNAVAILABLE ko e9c0ce0e95c11e3743890846d17df228
--   CVD_UNAVAILABLE ru 74ea205b5898ced71e3fc0122a19242e
--   CVD_UNAVAILABLE zh d1e4a7e9ab5902ee5c645e01e23cde23
--   SETUP_SCANNER_CVD_UNAVAILABLE ar 61c9523b4ae74b62140d353d95c52668
--   SETUP_SCANNER_CVD_UNAVAILABLE en ed68052b3619819e9abdc4012f669d86
--   SETUP_SCANNER_CVD_UNAVAILABLE ko 6c763a6f4d28711e4312a585006544a6
--   SETUP_SCANNER_CVD_UNAVAILABLE ru e4d510da359dba09c0badca6ad201882
--   SETUP_SCANNER_CVD_UNAVAILABLE zh 2879260009aae71cb8a33813322646cc

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('MARKETS_SIGNAL_TIP','ar','أبرز إشارة مشتقات الآن: تمويل مزدحم، أو تفوق الشراء أو البيع الأخير عكس حركة السعر (آخر ساعة مكتملة)، أو تحوّل في الفائدة المفتوحة. الأخضر صاعد والأحمر هابط.'),
  ('MARKETS_SIGNAL_TIP','en','The most notable derivatives signal now: crowded funding, recent buying or selling outpacing the other while price moves the opposite way (the last closed hour), or an open-interest shift. Green bullish, red bearish.'),
  ('MARKETS_SIGNAL_TIP','ko','지금 가장 눈에 띄는 파생상품 신호: 쏠린 펀딩, 가격과 반대로 움직이는 최근 매수·매도 우위(최근 마감된 1시간), 또는 미결제약정 변화. 초록은 강세, 빨강은 약세.'),
  ('MARKETS_SIGNAL_TIP','ru','Самый заметный сигнал по деривативам сейчас: перекос финансирования, перевес недавних покупок или продаж против движения цены (последний закрытый час) или сдвиг открытого интереса. Зелёный — рост, красный — падение.'),
  ('MARKETS_SIGNAL_TIP','zh','当前最值得注意的衍生品信号：拥挤的资金费率、与价格反向的近期买卖优势（最近一个完整小时），或持仓量变化。绿色看涨，红色看跌。'),
  ('ACCUMULATION_TRACKER_TOOLTIP','ar','يقيّم كل عملة بحثًا عن شراء هادئ: سعر مستقر، وتفوق الشراء على البيع (آخر ساعة مكتملة)، وشراء المتلقين، وارتفاع الفائدة المفتوحة، وتمويل هادئ. تُدرج العملة فقط عند وجود إشارتين على الأقل غير الأساسيتين (السعر المستقر والتمويل الهادئ).'),
  ('ACCUMULATION_TRACKER_TOOLTIP','en','Scores each coin for quiet buying: flat price, buying outpacing selling (the last closed hour), taker buys, rising open interest, calm funding. A coin is listed only with at least two signals beyond the baseline (flat price, calm funding).'),
  ('ACCUMULATION_TRACKER_TOOLTIP','ko','조용한 매수 흐름을 점수화합니다: 횡보 가격, 매수가 매도를 앞섬(최근 마감된 1시간), 테이커 매수, 미결제약정 증가, 안정적인 펀딩. 기본 조건(횡보 가격, 안정적인 펀딩) 외에 신호가 2개 이상일 때만 표시합니다.'),
  ('ACCUMULATION_TRACKER_TOOLTIP','ru','Оценивает тихие покупки: плоская цена, покупки преобладают над продажами (последний закрытый час), покупки тейкеров, рост открытого интереса, спокойное финансирование. Монета попадает в список, только если есть минимум два сигнала сверх базовых (плоская цена, спокойное финансирование).'),
  ('ACCUMULATION_TRACKER_TOOLTIP','zh','为安静的买入迹象评分：价格横盘、买入多于卖出（最近一个完整小时）、主动买入、持仓量上升、资金费率平稳。除基础条件（价格横盘、资金费率平稳）外，至少有两个信号才会列出。'),
  ('CVD_UNAVAILABLE','ar','غير متاح'),
  ('CVD_UNAVAILABLE','en','unavailable'),
  ('CVD_UNAVAILABLE','ko','사용 불가'),
  ('CVD_UNAVAILABLE','ru','недоступно'),
  ('CVD_UNAVAILABLE','zh','不可用'),
  ('SETUP_SCANNER_CVD_UNAVAILABLE','ar','التدفق غير متاح'),
  ('SETUP_SCANNER_CVD_UNAVAILABLE','en','Net flow unavailable'),
  ('SETUP_SCANNER_CVD_UNAVAILABLE','ko','순흐름 사용 불가'),
  ('SETUP_SCANNER_CVD_UNAVAILABLE','ru','Поток недоступен'),
  ('SETUP_SCANNER_CVD_UNAVAILABLE','zh','净流向 不可用')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('MARKETS_SIGNAL_TIP','ar','أبرز إشارة مشتقات الآن: تمويل مزدحم، أو تفوق الشراء أو البيع الأخير عكس حركة السعر (آخر ساعة مكتملة)، أو تحوّل في الفائدة المفتوحة. الأخضر صاعد والأحمر هابط.'),
  ('MARKETS_SIGNAL_TIP','en','The most notable derivatives signal now: crowded funding, recent buying or selling outpacing the other while price moves the opposite way (the last closed hour), or an open-interest shift. Green bullish, red bearish.'),
  ('MARKETS_SIGNAL_TIP','ko','지금 가장 눈에 띄는 파생상품 신호: 쏠린 펀딩, 가격과 반대로 움직이는 최근 매수·매도 우위(최근 마감된 1시간), 또는 미결제약정 변화. 초록은 강세, 빨강은 약세.'),
  ('MARKETS_SIGNAL_TIP','ru','Самый заметный сигнал по деривативам сейчас: перекос финансирования, перевес недавних покупок или продаж против движения цены (последний закрытый час) или сдвиг открытого интереса. Зелёный — рост, красный — падение.'),
  ('MARKETS_SIGNAL_TIP','zh','当前最值得注意的衍生品信号：拥挤的资金费率、与价格反向的近期买卖优势（最近一个完整小时），或持仓量变化。绿色看涨，红色看跌。'),
  ('ACCUMULATION_TRACKER_TOOLTIP','ar','يقيّم كل عملة بحثًا عن شراء هادئ: سعر مستقر، وتفوق الشراء على البيع (آخر ساعة مكتملة)، وشراء المتلقين، وارتفاع الفائدة المفتوحة، وتمويل هادئ. تُدرج العملة فقط عند وجود إشارتين على الأقل غير الأساسيتين (السعر المستقر والتمويل الهادئ).'),
  ('ACCUMULATION_TRACKER_TOOLTIP','en','Scores each coin for quiet buying: flat price, buying outpacing selling (the last closed hour), taker buys, rising open interest, calm funding. A coin is listed only with at least two signals beyond the baseline (flat price, calm funding).'),
  ('ACCUMULATION_TRACKER_TOOLTIP','ko','조용한 매수 흐름을 점수화합니다: 횡보 가격, 매수가 매도를 앞섬(최근 마감된 1시간), 테이커 매수, 미결제약정 증가, 안정적인 펀딩. 기본 조건(횡보 가격, 안정적인 펀딩) 외에 신호가 2개 이상일 때만 표시합니다.'),
  ('ACCUMULATION_TRACKER_TOOLTIP','ru','Оценивает тихие покупки: плоская цена, покупки преобладают над продажами (последний закрытый час), покупки тейкеров, рост открытого интереса, спокойное финансирование. Монета попадает в список, только если есть минимум два сигнала сверх базовых (плоская цена, спокойное финансирование).'),
  ('ACCUMULATION_TRACKER_TOOLTIP','zh','为安静的买入迹象评分：价格横盘、买入多于卖出（最近一个完整小时）、主动买入、持仓量上升、资金费率平稳。除基础条件（价格横盘、资金费率平稳）外，至少有两个信号才会列出。'),
  ('CVD_UNAVAILABLE','ar','غير متاح'),
  ('CVD_UNAVAILABLE','en','unavailable'),
  ('CVD_UNAVAILABLE','ko','사용 불가'),
  ('CVD_UNAVAILABLE','ru','недоступно'),
  ('CVD_UNAVAILABLE','zh','不可用'),
  ('SETUP_SCANNER_CVD_UNAVAILABLE','ar','التدفق غير متاح'),
  ('SETUP_SCANNER_CVD_UNAVAILABLE','en','Net flow unavailable'),
  ('SETUP_SCANNER_CVD_UNAVAILABLE','ko','순흐름 사용 불가'),
  ('SETUP_SCANNER_CVD_UNAVAILABLE','ru','Поток недоступен'),
  ('SETUP_SCANNER_CVD_UNAVAILABLE','zh','净流向 不可用')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
