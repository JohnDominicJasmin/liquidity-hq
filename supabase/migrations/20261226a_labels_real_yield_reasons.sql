-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Row 168: the Arena score's 10Y real yield lines in the page's language (they were English in every language).
-- en, ko, zh, ru, ar; upserts only. md5 of each value:
--   CONFLUENCE_REASON_REAL_YIELD_TIGHT en e066f5e49d03d28bde4f692f3669d1fe
--   CONFLUENCE_REASON_REAL_YIELD_TIGHT ko 83d3fcf51cd7abbe54657fd5534c03f0
--   CONFLUENCE_REASON_REAL_YIELD_TIGHT zh f3269556fe1b61e86ecdb3b06959da98
--   CONFLUENCE_REASON_REAL_YIELD_TIGHT ru d6c8ae1321e784cbcd5e158c8a488506
--   CONFLUENCE_REASON_REAL_YIELD_TIGHT ar df3c6d204acc8840810298796cc6506c
--   CONFLUENCE_REASON_REAL_YIELD_STALE en 6bc621f7ac3504e07e0f49639bc3c7e7
--   CONFLUENCE_REASON_REAL_YIELD_STALE ko bfdacf9a3f8adbc02c4a5e3f8bc4db2d
--   CONFLUENCE_REASON_REAL_YIELD_STALE zh efa2066adf277420bfd1ffb541f16e8b
--   CONFLUENCE_REASON_REAL_YIELD_STALE ru 4a203ee7665e2cae758cb1ddc6df819a
--   CONFLUENCE_REASON_REAL_YIELD_STALE ar 07174bf408a8d54466e078651c51897e
--   CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE en efc8bcfa619e865b84a11d5507228be8
--   CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE ko b3d3a1e6ca966792f060cc093aacca67
--   CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE zh 96a211cc0d1f19049988fba3796bf8e6
--   CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE ru c1e43cf9916b4eacac1665c1c92ba61c
--   CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE ar f359d190065ddfb3021395d66a5ab7a5

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('CONFLUENCE_REASON_REAL_YIELD_TIGHT','en','10Y real yield {value}% ({change}bp) - tighter conditions, headwind for risk'),
  ('CONFLUENCE_REASON_REAL_YIELD_TIGHT','ko','미국 10년 실질 금리 {value}% ({change}bp) - 긴축적 여건, 위험 자산에 역풍'),
  ('CONFLUENCE_REASON_REAL_YIELD_TIGHT','zh','美国10年期实际收益率 {value}%（{change}bp）- 条件收紧，不利于风险资产'),
  ('CONFLUENCE_REASON_REAL_YIELD_TIGHT','ru','Реальная доходность 10-летних {value}% ({change} б.п.) - условия ужесточаются, встречный ветер для риска'),
  ('CONFLUENCE_REASON_REAL_YIELD_TIGHT','ar','العائد الحقيقي لسندات 10 سنوات {value}% ({change} نقطة أساس) - ظروف أشد، رياح معاكسة للمخاطرة'),
  ('CONFLUENCE_REASON_REAL_YIELD_STALE','en','Macro risk excludes the 10Y real yield, last updated {days} days ago.'),
  ('CONFLUENCE_REASON_REAL_YIELD_STALE','ko','거시 위험에 10년 실질 금리는 포함되지 않습니다. 마지막 업데이트는 {days}일 전입니다.'),
  ('CONFLUENCE_REASON_REAL_YIELD_STALE','zh','宏观风险未计入10年期实际收益率，最后更新于 {days} 天前。'),
  ('CONFLUENCE_REASON_REAL_YIELD_STALE','ru','Макрориск не учитывает реальную доходность 10-летних: последнее обновление {days} дн. назад.'),
  ('CONFLUENCE_REASON_REAL_YIELD_STALE','ar','المخاطر الكلية لا تشمل العائد الحقيقي لسندات 10 سنوات، آخر تحديث قبل {days} يوم.'),
  ('CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE','en','Macro risk excludes the 10Y real yield.'),
  ('CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE','ko','거시 위험에 10년 실질 금리는 포함되지 않습니다.'),
  ('CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE','zh','宏观风险未计入10年期实际收益率。'),
  ('CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE','ru','Макрориск не учитывает реальную доходность 10-летних.'),
  ('CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE','ar','المخاطر الكلية لا تشمل العائد الحقيقي لسندات 10 سنوات.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('CONFLUENCE_REASON_REAL_YIELD_TIGHT','en','10Y real yield {value}% ({change}bp) - tighter conditions, headwind for risk'),
  ('CONFLUENCE_REASON_REAL_YIELD_TIGHT','ko','미국 10년 실질 금리 {value}% ({change}bp) - 긴축적 여건, 위험 자산에 역풍'),
  ('CONFLUENCE_REASON_REAL_YIELD_TIGHT','zh','美国10年期实际收益率 {value}%（{change}bp）- 条件收紧，不利于风险资产'),
  ('CONFLUENCE_REASON_REAL_YIELD_TIGHT','ru','Реальная доходность 10-летних {value}% ({change} б.п.) - условия ужесточаются, встречный ветер для риска'),
  ('CONFLUENCE_REASON_REAL_YIELD_TIGHT','ar','العائد الحقيقي لسندات 10 سنوات {value}% ({change} نقطة أساس) - ظروف أشد، رياح معاكسة للمخاطرة'),
  ('CONFLUENCE_REASON_REAL_YIELD_STALE','en','Macro risk excludes the 10Y real yield, last updated {days} days ago.'),
  ('CONFLUENCE_REASON_REAL_YIELD_STALE','ko','거시 위험에 10년 실질 금리는 포함되지 않습니다. 마지막 업데이트는 {days}일 전입니다.'),
  ('CONFLUENCE_REASON_REAL_YIELD_STALE','zh','宏观风险未计入10年期实际收益率，最后更新于 {days} 天前。'),
  ('CONFLUENCE_REASON_REAL_YIELD_STALE','ru','Макрориск не учитывает реальную доходность 10-летних: последнее обновление {days} дн. назад.'),
  ('CONFLUENCE_REASON_REAL_YIELD_STALE','ar','المخاطر الكلية لا تشمل العائد الحقيقي لسندات 10 سنوات، آخر تحديث قبل {days} يوم.'),
  ('CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE','en','Macro risk excludes the 10Y real yield.'),
  ('CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE','ko','거시 위험에 10년 실질 금리는 포함되지 않습니다.'),
  ('CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE','zh','宏观风险未计入10年期实际收益率。'),
  ('CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE','ru','Макрориск не учитывает реальную доходность 10-летних.'),
  ('CONFLUENCE_REASON_REAL_YIELD_UNAVAILABLE','ar','المخاطر الكلية لا تشمل العائد الحقيقي لسندات 10 سنوات.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
