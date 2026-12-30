-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The chart legend no longer points at the scanner, which is hidden (PM 2026-12-30, next batch H). Upserts only. 8 rows.
-- THE VALUES THESE ROWS REPLACE, to put back if needed (the same upsert with these values):
--   CHART_LEGEND_SQZ_UP en: Coins in the scanner list that are short-heavy (squeeze score 30+).
--   CHART_LEGEND_SQZ_UP ko: 스캐너 목록에서 숏 쏠림인 코인 수 (스퀴즈 점수 30 이상).
--   CHART_LEGEND_SQZ_UP zh: 扫描列表中空头偏重的币种数量（挤压评分30以上）。
--   CHART_LEGEND_SQZ_UP ru: Монеты в списке сканера с перевесом шортов (оценка сквиза 30+).
--   CHART_LEGEND_SQZ_DOWN en: Coins in the scanner list that are long-heavy (squeeze score 30+).
--   CHART_LEGEND_SQZ_DOWN ko: 스캐너 목록에서 롱 쏠림인 코인 수 (스퀴즈 점수 30 이상).
--   CHART_LEGEND_SQZ_DOWN zh: 扫描列表中多头偏重的币种数量（挤压评分30以上）。
--   CHART_LEGEND_SQZ_DOWN ru: Монеты в списке сканера с перевесом лонгов (оценка сквиза 30+).
-- md5 of each value:
--   CHART_LEGEND_SQZ_UP en 4dc15206f12f606038309626ffd593f9
--   CHART_LEGEND_SQZ_UP ko a80bd23ca892b42b324994771a82a25e
--   CHART_LEGEND_SQZ_UP zh 939bfc4ce91eaa5cd86639089641399f
--   CHART_LEGEND_SQZ_UP ru 481adc418b2dae1f08154fec18ffc0ca
--   CHART_LEGEND_SQZ_DOWN en de9ad11e1062d98d0b96e6c8d3356506
--   CHART_LEGEND_SQZ_DOWN ko 9db24bdd8a55823e57e2b44e0e2acf1c
--   CHART_LEGEND_SQZ_DOWN zh 01d790b856cda821ae07aa074cc16253
--   CHART_LEGEND_SQZ_DOWN ru e7382696df2c890e92ea1f343e65f205

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('CHART_LEGEND_SQZ_UP','en','Coins that are short-heavy (squeeze score 30+).'),
  ('CHART_LEGEND_SQZ_UP','ko','숏 쏠림인 코인 수 (스퀴즈 점수 30 이상).'),
  ('CHART_LEGEND_SQZ_UP','zh','空头偏重的币种数量（挤压评分30以上）。'),
  ('CHART_LEGEND_SQZ_UP','ru','Монеты с перевесом шортов (оценка сквиза 30+).'),
  ('CHART_LEGEND_SQZ_DOWN','en','Coins that are long-heavy (squeeze score 30+).'),
  ('CHART_LEGEND_SQZ_DOWN','ko','롱 쏠림인 코인 수 (스퀴즈 점수 30 이상).'),
  ('CHART_LEGEND_SQZ_DOWN','zh','多头偏重的币种数量（挤压评分30以上）。'),
  ('CHART_LEGEND_SQZ_DOWN','ru','Монеты с перевесом лонгов (оценка сквиза 30+).')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('CHART_LEGEND_SQZ_UP','en','Coins that are short-heavy (squeeze score 30+).'),
  ('CHART_LEGEND_SQZ_UP','ko','숏 쏠림인 코인 수 (스퀴즈 점수 30 이상).'),
  ('CHART_LEGEND_SQZ_UP','zh','空头偏重的币种数量（挤压评分30以上）。'),
  ('CHART_LEGEND_SQZ_UP','ru','Монеты с перевесом шортов (оценка сквиза 30+).'),
  ('CHART_LEGEND_SQZ_DOWN','en','Coins that are long-heavy (squeeze score 30+).'),
  ('CHART_LEGEND_SQZ_DOWN','ko','롱 쏠림인 코인 수 (스퀴즈 점수 30 이상).'),
  ('CHART_LEGEND_SQZ_DOWN','zh','多头偏重的币种数量（挤压评分30以上）。'),
  ('CHART_LEGEND_SQZ_DOWN','ru','Монеты с перевесом лонгов (оценка сквиза 30+).')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
