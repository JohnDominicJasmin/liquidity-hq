-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Set-up style texts name no timeframe (PM item U: Free opens on 30m, so 'defaults to 5m/15m chart' was false after the trial) Upserts only. 12 rows.
-- THE VALUES THESE ROWS REPLACE, to put back if needed (the same upsert with these values):
--   ONBOARDING_FLOW_STYLE_SCALP_SUB en: Minutes to hours - defaults to 5m chart
--   ONBOARDING_FLOW_STYLE_SCALP_SUB ko: 분 단위에서 시간 단위 - 기본값은 5분봉
--   ONBOARDING_FLOW_STYLE_SCALP_SUB zh: 几分钟到几小时 - 默认使用 5m 图表
--   ONBOARDING_FLOW_STYLE_SCALP_SUB ru: От минут до часов — по умолчанию график 5m
--   ONBOARDING_FLOW_STYLE_SWING_SUB en: Days to weeks - defaults to 4h chart
--   ONBOARDING_FLOW_STYLE_SWING_SUB ko: 일 단위에서 주 단위 - 기본값은 4시간봉
--   ONBOARDING_FLOW_STYLE_SWING_SUB zh: 几天到几周 - 默认使用 4h 图表
--   ONBOARDING_FLOW_STYLE_SWING_SUB ru: От дней до недель — по умолчанию график 4h
--   ONBOARDING_FLOW_STYLE_BOTH_SUB en: Depends on the setup - defaults to 15m chart
--   ONBOARDING_FLOW_STYLE_BOTH_SUB ko: 셋업에 따라 다름 - 기본값은 15분봉
--   ONBOARDING_FLOW_STYLE_BOTH_SUB zh: 视具体行情而定 - 默认使用 15m 图表
--   ONBOARDING_FLOW_STYLE_BOTH_SUB ru: Зависит от сетапа — по умолчанию график 15m
-- md5 of each value:
--   ONBOARDING_FLOW_STYLE_SCALP_SUB en 89ead6bc16821ba64f7b2545669e989d
--   ONBOARDING_FLOW_STYLE_SCALP_SUB ko 3404001ab05a0b0d394f5b2c1a2a9e3c
--   ONBOARDING_FLOW_STYLE_SCALP_SUB zh 64415320a294b8714067f1e0e5347763
--   ONBOARDING_FLOW_STYLE_SCALP_SUB ru 185dfbde4ad8b5cc1199504c1f2969ce
--   ONBOARDING_FLOW_STYLE_SWING_SUB en c6c2277ac975f44476cc325f342e1064
--   ONBOARDING_FLOW_STYLE_SWING_SUB ko bb738ee9c3aa3a129512378c4d904fa2
--   ONBOARDING_FLOW_STYLE_SWING_SUB zh fb1f05c52dad12402d3f900e2443133c
--   ONBOARDING_FLOW_STYLE_SWING_SUB ru 7d6dbf75fad176212d73d1bf87983d12
--   ONBOARDING_FLOW_STYLE_BOTH_SUB en 49305cd9cc1a4036747441c116945949
--   ONBOARDING_FLOW_STYLE_BOTH_SUB ko 7b90a64e83e800975a6f7f027538844a
--   ONBOARDING_FLOW_STYLE_BOTH_SUB zh c43a519f55594df9c682c9b8b079f88b
--   ONBOARDING_FLOW_STYLE_BOTH_SUB ru 1d5535340d1c1bbcbb5933c30daa8061

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('ONBOARDING_FLOW_STYLE_SCALP_SUB','en','Minutes to hours'),
  ('ONBOARDING_FLOW_STYLE_SCALP_SUB','ko','분 단위에서 시간 단위'),
  ('ONBOARDING_FLOW_STYLE_SCALP_SUB','zh','几分钟到几小时'),
  ('ONBOARDING_FLOW_STYLE_SCALP_SUB','ru','От минут до часов'),
  ('ONBOARDING_FLOW_STYLE_SWING_SUB','en','Days to weeks'),
  ('ONBOARDING_FLOW_STYLE_SWING_SUB','ko','일 단위에서 주 단위'),
  ('ONBOARDING_FLOW_STYLE_SWING_SUB','zh','几天到几周'),
  ('ONBOARDING_FLOW_STYLE_SWING_SUB','ru','От дней до недель'),
  ('ONBOARDING_FLOW_STYLE_BOTH_SUB','en','Depends on the setup'),
  ('ONBOARDING_FLOW_STYLE_BOTH_SUB','ko','셋업에 따라 다름'),
  ('ONBOARDING_FLOW_STYLE_BOTH_SUB','zh','视具体行情而定'),
  ('ONBOARDING_FLOW_STYLE_BOTH_SUB','ru','Зависит от сетапа')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('ONBOARDING_FLOW_STYLE_SCALP_SUB','en','Minutes to hours'),
  ('ONBOARDING_FLOW_STYLE_SCALP_SUB','ko','분 단위에서 시간 단위'),
  ('ONBOARDING_FLOW_STYLE_SCALP_SUB','zh','几分钟到几小时'),
  ('ONBOARDING_FLOW_STYLE_SCALP_SUB','ru','От минут до часов'),
  ('ONBOARDING_FLOW_STYLE_SWING_SUB','en','Days to weeks'),
  ('ONBOARDING_FLOW_STYLE_SWING_SUB','ko','일 단위에서 주 단위'),
  ('ONBOARDING_FLOW_STYLE_SWING_SUB','zh','几天到几周'),
  ('ONBOARDING_FLOW_STYLE_SWING_SUB','ru','От дней до недель'),
  ('ONBOARDING_FLOW_STYLE_BOTH_SUB','en','Depends on the setup'),
  ('ONBOARDING_FLOW_STYLE_BOTH_SUB','ko','셋업에 따라 다름'),
  ('ONBOARDING_FLOW_STYLE_BOTH_SUB','zh','视具体行情而定'),
  ('ONBOARDING_FLOW_STYLE_BOTH_SUB','ru','Зависит от сетапа')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
