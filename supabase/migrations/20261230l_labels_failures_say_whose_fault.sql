-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Failures say whose fault they are (PM 2026-12-30, next batch O): every exchange down while online, an ended session in set-up, a read cut while online. Upserts only. 12 rows.
-- New keys (no old value): MARKET_DATA_EXCHANGES_DOWN, ONBOARDING_FLOW_SESSION_ENDED, ARENA_READ_CUT_OFF.
-- THE VALUES THESE ROWS REPLACE, to put back if needed (the same upsert with these values):
-- md5 of each value:
--   MARKET_DATA_EXCHANGES_DOWN en 25c2dd025b439defb5fe6fde2b968c93
--   MARKET_DATA_EXCHANGES_DOWN ko 7f055a471bf0f7c461387a0fa9073a5a
--   MARKET_DATA_EXCHANGES_DOWN zh 486ebbbe768fa9bfb1ac7671ee234715
--   MARKET_DATA_EXCHANGES_DOWN ru 46c422da7cdde7dbb1629d4c3736bdd5
--   ONBOARDING_FLOW_SESSION_ENDED en 29602b85ff9e4a1abeecefce6d4c5c7a
--   ONBOARDING_FLOW_SESSION_ENDED ko fe8ac7ae699c4e18bb417abbf9dd0329
--   ONBOARDING_FLOW_SESSION_ENDED zh 5ed3b6bf367a5c7eadd169c799a8acd7
--   ONBOARDING_FLOW_SESSION_ENDED ru 2bb4ee32a18e67966137e33ced167679
--   ARENA_READ_CUT_OFF en 9a5be4dd674ba211338a54195dba5063
--   ARENA_READ_CUT_OFF ko 0cbb0e34b92e4d3a60fd13d6760abb05
--   ARENA_READ_CUT_OFF zh 13a97b1cc44f68c4b31252a3a53aaaff
--   ARENA_READ_CUT_OFF ru 3069c4db3e7a12149acef33ef936b659

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('MARKET_DATA_EXCHANGES_DOWN','en','Market data isn''t coming through from the exchanges right now. This page fills in by itself when it returns.'),
  ('MARKET_DATA_EXCHANGES_DOWN','ko','지금 거래소에서 시장 데이터가 들어오지 않습니다. 다시 들어오면 이 페이지가 자동으로 채워집니다.'),
  ('MARKET_DATA_EXCHANGES_DOWN','zh','目前交易所的市场数据没有传来。恢复后此页面会自动更新。'),
  ('MARKET_DATA_EXCHANGES_DOWN','ru','Сейчас рыночные данные с бирж не поступают. Страница заполнится сама, когда они вернутся.'),
  ('ONBOARDING_FLOW_SESSION_ENDED','en','Your session has ended. Sign in to continue.'),
  ('ONBOARDING_FLOW_SESSION_ENDED','ko','세션이 종료되었습니다. 계속하려면 로그인하세요.'),
  ('ONBOARDING_FLOW_SESSION_ENDED','zh','您的会话已结束。请登录后继续。'),
  ('ONBOARDING_FLOW_SESSION_ENDED','ru','Сеанс завершён. Войдите, чтобы продолжить.'),
  ('ARENA_READ_CUT_OFF','en','The connection was cut before the read arrived. Please try again.'),
  ('ARENA_READ_CUT_OFF','ko','분석이 도착하기 전에 연결이 끊겼습니다. 다시 시도해 주세요.'),
  ('ARENA_READ_CUT_OFF','zh','分析结果送达前连接中断。请重试。'),
  ('ARENA_READ_CUT_OFF','ru','Соединение прервалось до получения разбора. Попробуйте снова.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('MARKET_DATA_EXCHANGES_DOWN','en','Market data isn''t coming through from the exchanges right now. This page fills in by itself when it returns.'),
  ('MARKET_DATA_EXCHANGES_DOWN','ko','지금 거래소에서 시장 데이터가 들어오지 않습니다. 다시 들어오면 이 페이지가 자동으로 채워집니다.'),
  ('MARKET_DATA_EXCHANGES_DOWN','zh','目前交易所的市场数据没有传来。恢复后此页面会自动更新。'),
  ('MARKET_DATA_EXCHANGES_DOWN','ru','Сейчас рыночные данные с бирж не поступают. Страница заполнится сама, когда они вернутся.'),
  ('ONBOARDING_FLOW_SESSION_ENDED','en','Your session has ended. Sign in to continue.'),
  ('ONBOARDING_FLOW_SESSION_ENDED','ko','세션이 종료되었습니다. 계속하려면 로그인하세요.'),
  ('ONBOARDING_FLOW_SESSION_ENDED','zh','您的会话已结束。请登录后继续。'),
  ('ONBOARDING_FLOW_SESSION_ENDED','ru','Сеанс завершён. Войдите, чтобы продолжить.'),
  ('ARENA_READ_CUT_OFF','en','The connection was cut before the read arrived. Please try again.'),
  ('ARENA_READ_CUT_OFF','ko','분석이 도착하기 전에 연결이 끊겼습니다. 다시 시도해 주세요.'),
  ('ARENA_READ_CUT_OFF','zh','分析结果送达前连接中断。请重试。'),
  ('ARENA_READ_CUT_OFF','ru','Соединение прервалось до получения разбора. Попробуйте снова.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
