-- NOT YET APPLIED TO ANY DATABASE. Held with the next release (row 357, PM 1 Jan 2027); PM applies it after reading. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Arena's score and factor names in Korean and Russian use the panel's own words in the tooltip, the FAQ and Help answers, the upgrade lines, the alerts
-- title and the Telegram note. Upsert only, ko and ru only; every other word, placeholder and number of each value stays as it was on PROD.
-- 23 rows. md5 of each new value (key|locale md5), for the read-back:
--   ARENA_CONFLUENCE_GATE_DESC ko f15d62058000b47cefb50554047441e2
--   ARENA_VERDICT_CONFLUENCE ko cdba030991215402af4c1c6ef8dd8518
--   CONFLUENCE_SCORE_TOOLTIP ko 45f36c45158fc0079da4a04c88d33d54
--   CONFLUENCE_SCORE_VERDICT_STRONG_BEAR ko 6fa0462342e9f0fd8406a45010ebfa84
--   CONFLUENCE_SCORE_VERDICT_STRONG_BULL ko 28f003b37cb84b9dec67e4de3a135160
--   FAQ_Q_CONFLUENCE_SCORE_A ko 94dbe3243c97c08f6b503624989fb185
--   FAQ_Q_FREE_VS_PRO_A ko 6854e503602a9223f0da1914bc49d3ef
--   FAQ_Q_WHAT_IS_LHQ_A ko 398c5ff756fc55a3f39d1af88d3189f9
--   HELP_Q_CONFLUENCE_A ko 40bfed7eca6833b11db2aa2082c95c1a
--   LEARN_TERM_CHOPPINESS_INDEX ko fb0e56e05af117600bb3102dce09095a
--   UPGRADE_CMP_CONFLUENCE ko ebd9300e9af2b0543f047c67145ac5a5
--   UPGRADE_GATE_BULLET_2 ko cdd03b5590c0f76e6ce8a069c0d5001a
--   UPGRADE_PRO_FEATURE_CONFLUENCE ko ebd9300e9af2b0543f047c67145ac5a5
--   ALERTS_CONFLUENCE_ALERT_TITLE ru f66d37fc8d81d36eb9cca127d71df9ca
--   ARENA_CONFLUENCE_GATE_DESC ru 64336a465751f76821ce70c174d37b79
--   CONFLUENCE_SCORE_TOOLTIP ru d96e482b4da8c7a87ac1616c06ec237f
--   FAQ_Q_CONFLUENCE_SCORE_A ru b7743936bce9bd26d723a89953e12dff
--   FAQ_Q_FREE_VS_PRO_A ru 2360a3e2a328f6b81a43cce4d0201136
--   FAQ_Q_WHAT_IS_LHQ_A ru f41edf74d4c7d28e1cf947f2148687e8
--   HELP_Q_CONFLUENCE_A ru 8197ac0abc2f9a351f562bed54977798
--   LEARN_TERM_CHOPPINESS_INDEX ru 1c209486cde21b182b5ea3db4ead49ac
--   TG_EMA_NOTE ru bedfc1bfd1619f1cf22918670c02f05b
--   UPGRADE_GATE_BULLET_2 ru 117b2d92169ea0efeebd548885dac367
-- The values these rows replace, and the statement that puts them back, are kept outside the repository (.work/row357-way-back.sql).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('ARENA_CONFLUENCE_GATE_DESC','ko','주문 흐름 편향, 흡수 감지, 컨플루언스 점수는 Pro 전용 기능입니다.'),
  ('ARENA_VERDICT_CONFLUENCE','ko','컨플루언스'),
  ('CONFLUENCE_SCORE_TOOLTIP','ko','EMA 리본 판정, 주문 흐름 편향, 멀티 타임프레임 RSI 정렬(15m/1h/4h)을 종합한 값. 횡보 지수와 RSI 다이버전스는 점수를 낮춥니다.'),
  ('CONFLUENCE_SCORE_VERDICT_STRONG_BEAR','ko','강한 약세 컨플루언스'),
  ('CONFLUENCE_SCORE_VERDICT_STRONG_BULL','ko','강한 강세 컨플루언스'),
  ('FAQ_Q_CONFLUENCE_SCORE_A','ko','EMA 리본, 주문 흐름, 멀티 타임프레임 RSI 정렬, 횡보 지수, RSI 다이버전스를 하나의 방향성 점수로 결합하는 Pro 기능으로, 다섯 가지 지표를 직접 따져볼 필요가 없습니다.'),
  ('FAQ_Q_FREE_VS_PRO_A','ko','무료 플랜에는 대시보드, 브리핑, 뉴스, 스캐너, 전체 차트 기능과 매일 제한된 양의 AI 분석이 포함됩니다. Pro에서는 더 빠른 타임프레임, 컨플루언스 점수, 온체인 및 매크로 데이터, 텔레그램 알림, 활성 가격 알림 최대 50개, 그리고 훨씬 더 많은 AI 사용량이 추가됩니다.'),
  ('FAQ_Q_WHAT_IS_LHQ_A','ko','활발하게 거래하는 암호화폐 트레이더를 위한 시장 인텔리전스 - 십여 개의 탭을 오가는 대신, 가격 움직임, 주문 흐름, 시장 심리, AI 지원 신호를 하나의 대시보드에서 확인하세요.'),
  ('HELP_Q_CONFLUENCE_A','ko','EMA 리본, 주문 흐름, 멀티 타임프레임 RSI 정렬, 횡보 지수, RSI 다이버전스를 하나의 방향성 점수로 결합하는 Pro 기능으로, 다섯 가지 지표를 직접 따져볼 필요가 없습니다. 예측이 아니라 이 입력들이 얼마나 일치하는지를 나타내는 값으로 읽으세요.'),
  ('LEARN_TERM_CHOPPINESS_INDEX','ko','횡보 지수'),
  ('UPGRADE_CMP_CONFLUENCE','ko','컨플루언스 점수, 주문 흐름, 흡수 감지기'),
  ('UPGRADE_GATE_BULLET_2','ko','흡수 감지기, 주문 흐름, 컨플루언스 점수'),
  ('UPGRADE_PRO_FEATURE_CONFLUENCE','ko','컨플루언스 점수, 주문 흐름, 흡수 감지기'),
  ('ALERTS_CONFLUENCE_ALERT_TITLE','ru','Оповещение о совпадении сигналов'),
  ('ARENA_CONFLUENCE_GATE_DESC','ru','Перекос потока ордеров, обнаружение поглощения и итоговая оценка совпадения сигналов доступны в PRO.'),
  ('CONFLUENCE_SCORE_TOOLTIP','ru','Сочетание вердикта EMA Ribbon, перекоса потока ордеров и согласования RSI на разных таймфреймах (15m/1h/4h). Индекс изменчивости и дивергенция RSI снижают значение.'),
  ('FAQ_Q_CONFLUENCE_SCORE_A','ru','Функция Pro, которая объединяет EMA Ribbon, поток ордеров, согласование RSI на разных таймфреймах, индекс изменчивости и дивергенцию RSI в единую направленную оценку, чтобы вам не приходилось самостоятельно взвешивать пять индикаторов.'),
  ('FAQ_Q_FREE_VS_PRO_A','ru','Free включает панель управления, брифинг, новости, сканеры и полноценные графики, а также ограниченный объём AI-анализа в день. Pro добавляет более быстрые таймфреймы, оценку совпадения сигналов, ончейн- и макроданные, оповещения в Telegram, до 50 активных ценовых оповещений и гораздо больший лимит AI.'),
  ('FAQ_Q_WHAT_IS_LHQ_A','ru','Рыночная аналитика для активных криптотрейдеров - одна панель для ценового движения, потока ордеров, настроений рынка и сигналов с поддержкой ИИ вместо десятка открытых вкладок.'),
  ('HELP_Q_CONFLUENCE_A','ru','Это функция Pro, которая объединяет EMA Ribbon, поток ордеров, согласование RSI на разных таймфреймах, индекс изменчивости и дивергенцию RSI в единую направленную оценку, чтобы вам не приходилось самостоятельно взвешивать пять индикаторов. Читайте её как степень согласованности этих входных данных, а не как прогноз.'),
  ('LEARN_TERM_CHOPPINESS_INDEX','ru','Индекс изменчивости'),
  ('TG_EMA_NOTE','ru','Стандартный сигнал EMA Ribbon - не ваш набор индикаторов на графике.'),
  ('UPGRADE_GATE_BULLET_2','ru','Детектор поглощения, поток ордеров и оценка совпадения сигналов')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('ARENA_CONFLUENCE_GATE_DESC','ko','주문 흐름 편향, 흡수 감지, 컨플루언스 점수는 Pro 전용 기능입니다.'),
  ('ARENA_VERDICT_CONFLUENCE','ko','컨플루언스'),
  ('CONFLUENCE_SCORE_TOOLTIP','ko','EMA 리본 판정, 주문 흐름 편향, 멀티 타임프레임 RSI 정렬(15m/1h/4h)을 종합한 값. 횡보 지수와 RSI 다이버전스는 점수를 낮춥니다.'),
  ('CONFLUENCE_SCORE_VERDICT_STRONG_BEAR','ko','강한 약세 컨플루언스'),
  ('CONFLUENCE_SCORE_VERDICT_STRONG_BULL','ko','강한 강세 컨플루언스'),
  ('FAQ_Q_CONFLUENCE_SCORE_A','ko','EMA 리본, 주문 흐름, 멀티 타임프레임 RSI 정렬, 횡보 지수, RSI 다이버전스를 하나의 방향성 점수로 결합하는 Pro 기능으로, 다섯 가지 지표를 직접 따져볼 필요가 없습니다.'),
  ('FAQ_Q_FREE_VS_PRO_A','ko','무료 플랜에는 대시보드, 브리핑, 뉴스, 스캐너, 전체 차트 기능과 매일 제한된 양의 AI 분석이 포함됩니다. Pro에서는 더 빠른 타임프레임, 컨플루언스 점수, 온체인 및 매크로 데이터, 텔레그램 알림, 활성 가격 알림 최대 50개, 그리고 훨씬 더 많은 AI 사용량이 추가됩니다.'),
  ('FAQ_Q_WHAT_IS_LHQ_A','ko','활발하게 거래하는 암호화폐 트레이더를 위한 시장 인텔리전스 - 십여 개의 탭을 오가는 대신, 가격 움직임, 주문 흐름, 시장 심리, AI 지원 신호를 하나의 대시보드에서 확인하세요.'),
  ('HELP_Q_CONFLUENCE_A','ko','EMA 리본, 주문 흐름, 멀티 타임프레임 RSI 정렬, 횡보 지수, RSI 다이버전스를 하나의 방향성 점수로 결합하는 Pro 기능으로, 다섯 가지 지표를 직접 따져볼 필요가 없습니다. 예측이 아니라 이 입력들이 얼마나 일치하는지를 나타내는 값으로 읽으세요.'),
  ('LEARN_TERM_CHOPPINESS_INDEX','ko','횡보 지수'),
  ('UPGRADE_CMP_CONFLUENCE','ko','컨플루언스 점수, 주문 흐름, 흡수 감지기'),
  ('UPGRADE_GATE_BULLET_2','ko','흡수 감지기, 주문 흐름, 컨플루언스 점수'),
  ('UPGRADE_PRO_FEATURE_CONFLUENCE','ko','컨플루언스 점수, 주문 흐름, 흡수 감지기'),
  ('ALERTS_CONFLUENCE_ALERT_TITLE','ru','Оповещение о совпадении сигналов'),
  ('ARENA_CONFLUENCE_GATE_DESC','ru','Перекос потока ордеров, обнаружение поглощения и итоговая оценка совпадения сигналов доступны в PRO.'),
  ('CONFLUENCE_SCORE_TOOLTIP','ru','Сочетание вердикта EMA Ribbon, перекоса потока ордеров и согласования RSI на разных таймфреймах (15m/1h/4h). Индекс изменчивости и дивергенция RSI снижают значение.'),
  ('FAQ_Q_CONFLUENCE_SCORE_A','ru','Функция Pro, которая объединяет EMA Ribbon, поток ордеров, согласование RSI на разных таймфреймах, индекс изменчивости и дивергенцию RSI в единую направленную оценку, чтобы вам не приходилось самостоятельно взвешивать пять индикаторов.'),
  ('FAQ_Q_FREE_VS_PRO_A','ru','Free включает панель управления, брифинг, новости, сканеры и полноценные графики, а также ограниченный объём AI-анализа в день. Pro добавляет более быстрые таймфреймы, оценку совпадения сигналов, ончейн- и макроданные, оповещения в Telegram, до 50 активных ценовых оповещений и гораздо больший лимит AI.'),
  ('FAQ_Q_WHAT_IS_LHQ_A','ru','Рыночная аналитика для активных криптотрейдеров - одна панель для ценового движения, потока ордеров, настроений рынка и сигналов с поддержкой ИИ вместо десятка открытых вкладок.'),
  ('HELP_Q_CONFLUENCE_A','ru','Это функция Pro, которая объединяет EMA Ribbon, поток ордеров, согласование RSI на разных таймфреймах, индекс изменчивости и дивергенцию RSI в единую направленную оценку, чтобы вам не приходилось самостоятельно взвешивать пять индикаторов. Читайте её как степень согласованности этих входных данных, а не как прогноз.'),
  ('LEARN_TERM_CHOPPINESS_INDEX','ru','Индекс изменчивости'),
  ('TG_EMA_NOTE','ru','Стандартный сигнал EMA Ribbon - не ваш набор индикаторов на графике.'),
  ('UPGRADE_GATE_BULLET_2','ru','Детектор поглощения, поток ордеров и оценка совпадения сигналов')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
