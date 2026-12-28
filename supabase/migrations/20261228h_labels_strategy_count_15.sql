-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The prices page counts 15 strategies: Channel breakout is no longer in the list (owner, 2026-12-28). Only the count line changes; the
-- Channel texts stay in the table unread. ORDER: BEFORE the deploy (the old build briefly says 15 for 16, never 16 for 15). Upserts only. md5:
--   UPGRADE_PRO_FEATURE_STRATEGIES_ALL ar 40af33d11fe839d606e18ec5b7347f8c
--   UPGRADE_PRO_FEATURE_STRATEGIES_ALL en 8e298ce63317ba93f530f3e108da0759
--   UPGRADE_PRO_FEATURE_STRATEGIES_ALL ko 5e0c2f2761ee71c920aca87bf4c20f9c
--   UPGRADE_PRO_FEATURE_STRATEGIES_ALL ru 553288b57ce0962b715cb20d458e935b
--   UPGRADE_PRO_FEATURE_STRATEGIES_ALL zh 98597bc9bfc1eba2bd77996ff7caf0cf

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','ar','15 استراتيجية على الرسم البياني (بعضها يحتاج بيانات العقود الآجلة أو أطرًا زمنية معينة)'),
  ('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','en','15 strategies on the chart (a few need futures data or certain timeframes)'),
  ('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','ko','차트에 표시되는 전략 15개 (일부는 선물 데이터나 특정 시간대가 필요합니다)'),
  ('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','ru','15 стратегий на графике (несколько требуют данных по фьючерсам или определённых таймфреймов)'),
  ('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','zh','图表上的 15 种策略（少数需要期货数据或特定时间周期）')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','ar','15 استراتيجية على الرسم البياني (بعضها يحتاج بيانات العقود الآجلة أو أطرًا زمنية معينة)'),
  ('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','en','15 strategies on the chart (a few need futures data or certain timeframes)'),
  ('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','ko','차트에 표시되는 전략 15개 (일부는 선물 데이터나 특정 시간대가 필요합니다)'),
  ('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','ru','15 стратегий на графике (несколько требуют данных по фьючерсам или определённых таймфреймов)'),
  ('UPGRADE_PRO_FEATURE_STRATEGIES_ALL','zh','图表上的 15 种策略（少数需要期货数据或特定时间周期）')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
