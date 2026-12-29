-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PM's hunt list of 29 Dec: the chat's two quick questions describe instead of advising (ko, zh, ru; English is the code's); in Korean the particle after a coin name fits
-- either ending (와(과), 을(를)); the /upgrade Pro row and the Confluence Score by one name per language (ko 컨플루언스 점수, ru Оценка совпадения сигналов).
-- No key here is in 20261229a to e. Upserts only. 29 rows.
-- THE VALUES THESE ROWS REPLACE, to put back if needed (the same upsert with these values):
--   CHAT_QUICK_2 ko: 최적의 진입 구간은?
--   CHAT_QUICK_2 zh: 最佳入场区间？
--   CHAT_QUICK_2 ru: Лучшая зона входа?
--   CHAT_QUICK_4 ko: 손절은 어디에?
--   CHAT_QUICK_4 zh: 止损设在哪里？
--   CHAT_QUICK_4 ru: Где ставить стоп?
--   CORR_DOT_READ ko: {coin}와 {value}
--   CORR_FEW_TITLE ko: {coin}와 비교할 코인이 너무 적습니다.
--   CORR_ROW_ARIA ko: {name} {value}, 모든 코인을 {coin}와 비교
--   CORR_SAY_ALL ko: 거의 모든 코인이 {coin}와 함께 움직였습니다
--   CORR_SAY_FEW ko: {coin}와 함께 움직인 코인은 적었습니다
--   CORR_SAY_MOST ko: 대부분의 코인이 {coin}와 함께 움직였습니다
--   CORR_SAY_SOME ko: 일부 코인이 {coin}와 함께 움직였습니다
--   CORR_PAIR_NAME ko: {a}와 {b}
--   CHAT_COIN_DIFFERS ko: 이 채팅은 {chat}에 대한 것이고, 차트는 {chart}를 보여줍니다.
--   UPGRADE_PRO_FEATURE_CONFLUENCE ko: 컨플루언스 점수, 오더 플로우, 앱소프션 디텍터
--   UPGRADE_PRO_FEATURE_CONFLUENCE zh: 共振评分、订单流与吸筹探测器
--   UPGRADE_PRO_FEATURE_CONFLUENCE ru: Confluence Score, Order Flow и Absorption Detector
--   UPGRADE_CMP_CONFLUENCE ko: Confluence Score, Order Flow, Absorption Detector
--   UPGRADE_CMP_CONFLUENCE zh: Confluence Score、Order Flow、Absorption Detector
--   UPGRADE_CMP_CONFLUENCE ru: Confluence Score, Order Flow, Absorption Detector
--   CONFLUENCE_SCORE_TITLE ko: 합류 점수
--   CONFLUENCE_SCORE_TITLE ru: Оценка совпадения факторов
--   ARENA_CONFLUENCE_GATE_TITLE ko: 합류 점수
--   ARENA_CONFLUENCE_GATE_TITLE ru: Оценка совпадения факторов
--   FAQ_Q_CONFLUENCE_SCORE_Q ko: 합류 점수란 무엇인가요?
--   FAQ_Q_CONFLUENCE_SCORE_Q ru: Что такое Confluence Score?
--   ARENA_CONFLUENCE_GATE_DESC ru: Уклон объёма ордеров, обнаружение поглощения и итоговая оценка совпадения факторов доступны в PRO.
--   EMAIL_TRIAL_LOCK_CONFLUENCE ru: Оценка конфлюэнции
-- md5 of each value:
--   CHAT_QUICK_2 ko d7da59debe99cf61cc0fd082c9136bcb
--   CHAT_QUICK_2 zh 0173d6e8a22e448385cf6c79760322f7
--   CHAT_QUICK_2 ru 11bf91d2d38098ef8faf21f7f353e254
--   CHAT_QUICK_4 ko 4e44cdfd4c6645e55c2ec2d50acb732d
--   CHAT_QUICK_4 zh c164526b940def8dfcf89bd1e63d6b96
--   CHAT_QUICK_4 ru 4717fa1f10f40e6163373515718166a6
--   CORR_DOT_READ ko 0236e66e3ce93532a6f622e4d0305427
--   CORR_FEW_TITLE ko c7b5d7a75e1bce8d7b4344a8f74559e8
--   CORR_ROW_ARIA ko 0edf84a435db804a46b6724ddf5f122b
--   CORR_SAY_ALL ko e73e4b163179484d7bb5c9cf77da5674
--   CORR_SAY_FEW ko e36df0a22bbf045914cc1f7abcfebf54
--   CORR_SAY_MOST ko 74faffffc41863756551184b4237e7f9
--   CORR_SAY_SOME ko 29439f24d3cd403c584432fd5c60deb8
--   CORR_PAIR_NAME ko 5630bca2cc5b901828bf3dbf53ca0930
--   CHAT_COIN_DIFFERS ko 75ef6f0e1176fef123e105ef43f83dab
--   UPGRADE_PRO_FEATURE_CONFLUENCE ko 725406610c3eaab99fe9cedf92a2e04e
--   UPGRADE_PRO_FEATURE_CONFLUENCE zh e9b39f9e075cdcde34f3273516ff5c6b
--   UPGRADE_PRO_FEATURE_CONFLUENCE ru 0a2611f9275b803d609a0d2230a0fcc7
--   UPGRADE_CMP_CONFLUENCE ko 725406610c3eaab99fe9cedf92a2e04e
--   UPGRADE_CMP_CONFLUENCE zh 09715aef06fc5f12ac04d90cd44bbe7f
--   UPGRADE_CMP_CONFLUENCE ru 6975d4c3cd2587d4d1678bcb082e31cd
--   CONFLUENCE_SCORE_TITLE ko ebcc668aa6cf57eee7a81bd3224a989f
--   CONFLUENCE_SCORE_TITLE ru bf26409e645164377402e7924dd9a762
--   ARENA_CONFLUENCE_GATE_TITLE ko ebcc668aa6cf57eee7a81bd3224a989f
--   ARENA_CONFLUENCE_GATE_TITLE ru bf26409e645164377402e7924dd9a762
--   FAQ_Q_CONFLUENCE_SCORE_Q ko 8b99b39957e832f345a61478fcd0fa0d
--   FAQ_Q_CONFLUENCE_SCORE_Q ru 88ecbb994ebe98ece680da525aabe59d
--   ARENA_CONFLUENCE_GATE_DESC ru 85b820bbea2b071898d408a97ae03d7e
--   EMAIL_TRIAL_LOCK_CONFLUENCE ru bf26409e645164377402e7924dd9a762

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('CHAT_QUICK_2','ko','지지와 저항은 어디에?'),
  ('CHAT_QUICK_2','zh','支撑和阻力在哪里？'),
  ('CHAT_QUICK_2','ru','Где поддержка и сопротивление?'),
  ('CHAT_QUICK_4','ko','지금 흐름을 바꿀 요인은?'),
  ('CHAT_QUICK_4','zh','什么会改变目前的格局？'),
  ('CHAT_QUICK_4','ru','Что изменит картину?'),
  ('CORR_DOT_READ','ko','{coin}와(과) {value}'),
  ('CORR_FEW_TITLE','ko','{coin}와(과) 비교할 코인이 너무 적습니다.'),
  ('CORR_ROW_ARIA','ko','{name} {value}, 모든 코인을 {coin}와(과) 비교'),
  ('CORR_SAY_ALL','ko','거의 모든 코인이 {coin}와(과) 함께 움직였습니다'),
  ('CORR_SAY_FEW','ko','{coin}와(과) 함께 움직인 코인은 적었습니다'),
  ('CORR_SAY_MOST','ko','대부분의 코인이 {coin}와(과) 함께 움직였습니다'),
  ('CORR_SAY_SOME','ko','일부 코인이 {coin}와(과) 함께 움직였습니다'),
  ('CORR_PAIR_NAME','ko','{a}와(과) {b}'),
  ('CHAT_COIN_DIFFERS','ko','이 채팅은 {chat}에 대한 것이고, 차트는 {chart}을(를) 보여줍니다.'),
  ('UPGRADE_PRO_FEATURE_CONFLUENCE','ko','컨플루언스 점수, 오더 플로우, 흡수 감지기'),
  ('UPGRADE_PRO_FEATURE_CONFLUENCE','zh','共振评分、订单流与吸筹检测'),
  ('UPGRADE_PRO_FEATURE_CONFLUENCE','ru','Оценка совпадения сигналов, поток ордеров и детектор поглощения'),
  ('UPGRADE_CMP_CONFLUENCE','ko','컨플루언스 점수, 오더 플로우, 흡수 감지기'),
  ('UPGRADE_CMP_CONFLUENCE','zh','共振评分、订单流、吸筹检测'),
  ('UPGRADE_CMP_CONFLUENCE','ru','Оценка совпадения сигналов, поток ордеров, детектор поглощения'),
  ('CONFLUENCE_SCORE_TITLE','ko','컨플루언스 점수'),
  ('CONFLUENCE_SCORE_TITLE','ru','Оценка совпадения сигналов'),
  ('ARENA_CONFLUENCE_GATE_TITLE','ko','컨플루언스 점수'),
  ('ARENA_CONFLUENCE_GATE_TITLE','ru','Оценка совпадения сигналов'),
  ('FAQ_Q_CONFLUENCE_SCORE_Q','ko','컨플루언스 점수란 무엇인가요?'),
  ('FAQ_Q_CONFLUENCE_SCORE_Q','ru','Что такое оценка совпадения сигналов?'),
  ('ARENA_CONFLUENCE_GATE_DESC','ru','Уклон объёма ордеров, обнаружение поглощения и итоговая оценка совпадения сигналов доступны в PRO.'),
  ('EMAIL_TRIAL_LOCK_CONFLUENCE','ru','Оценка совпадения сигналов')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('CHAT_QUICK_2','ko','지지와 저항은 어디에?'),
  ('CHAT_QUICK_2','zh','支撑和阻力在哪里？'),
  ('CHAT_QUICK_2','ru','Где поддержка и сопротивление?'),
  ('CHAT_QUICK_4','ko','지금 흐름을 바꿀 요인은?'),
  ('CHAT_QUICK_4','zh','什么会改变目前的格局？'),
  ('CHAT_QUICK_4','ru','Что изменит картину?'),
  ('CORR_DOT_READ','ko','{coin}와(과) {value}'),
  ('CORR_FEW_TITLE','ko','{coin}와(과) 비교할 코인이 너무 적습니다.'),
  ('CORR_ROW_ARIA','ko','{name} {value}, 모든 코인을 {coin}와(과) 비교'),
  ('CORR_SAY_ALL','ko','거의 모든 코인이 {coin}와(과) 함께 움직였습니다'),
  ('CORR_SAY_FEW','ko','{coin}와(과) 함께 움직인 코인은 적었습니다'),
  ('CORR_SAY_MOST','ko','대부분의 코인이 {coin}와(과) 함께 움직였습니다'),
  ('CORR_SAY_SOME','ko','일부 코인이 {coin}와(과) 함께 움직였습니다'),
  ('CORR_PAIR_NAME','ko','{a}와(과) {b}'),
  ('CHAT_COIN_DIFFERS','ko','이 채팅은 {chat}에 대한 것이고, 차트는 {chart}을(를) 보여줍니다.'),
  ('UPGRADE_PRO_FEATURE_CONFLUENCE','ko','컨플루언스 점수, 오더 플로우, 흡수 감지기'),
  ('UPGRADE_PRO_FEATURE_CONFLUENCE','zh','共振评分、订单流与吸筹检测'),
  ('UPGRADE_PRO_FEATURE_CONFLUENCE','ru','Оценка совпадения сигналов, поток ордеров и детектор поглощения'),
  ('UPGRADE_CMP_CONFLUENCE','ko','컨플루언스 점수, 오더 플로우, 흡수 감지기'),
  ('UPGRADE_CMP_CONFLUENCE','zh','共振评分、订单流、吸筹检测'),
  ('UPGRADE_CMP_CONFLUENCE','ru','Оценка совпадения сигналов, поток ордеров, детектор поглощения'),
  ('CONFLUENCE_SCORE_TITLE','ko','컨플루언스 점수'),
  ('CONFLUENCE_SCORE_TITLE','ru','Оценка совпадения сигналов'),
  ('ARENA_CONFLUENCE_GATE_TITLE','ko','컨플루언스 점수'),
  ('ARENA_CONFLUENCE_GATE_TITLE','ru','Оценка совпадения сигналов'),
  ('FAQ_Q_CONFLUENCE_SCORE_Q','ko','컨플루언스 점수란 무엇인가요?'),
  ('FAQ_Q_CONFLUENCE_SCORE_Q','ru','Что такое оценка совпадения сигналов?'),
  ('ARENA_CONFLUENCE_GATE_DESC','ru','Уклон объёма ордеров, обнаружение поглощения и итоговая оценка совпадения сигналов доступны в PRO.'),
  ('EMAIL_TRIAL_LOCK_CONFLUENCE','ru','Оценка совпадения сигналов')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
