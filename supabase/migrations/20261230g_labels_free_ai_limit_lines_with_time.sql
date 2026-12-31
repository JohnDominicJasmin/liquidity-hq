-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The free AI limit and the free-account pause name the time they end in the customer's own clock (PM 2026-12-30, next batch I). New keys, so an old tab never shows a raw placeholder.
-- New keys only, so there are no old values to keep. Upserts only. 8 rows.
-- md5 of each value:
--   AI_CAP_FREE_DAILY2 en f588d9ec78d1335ac11f9c8c69d716bb
--   AI_CAP_FREE_DAILY2 ko 0cc0676ee071a97711601932573bdb51
--   AI_CAP_FREE_DAILY2 zh e115ece69d312f67ef0d3cdbbfd806db
--   AI_CAP_FREE_DAILY2 ru 46ec0e1fcf44dcc8f51c37687cf5a503
--   AI_CAP_FUSE2 en 6f5fb909acca71f0424ea31b535d0e65
--   AI_CAP_FUSE2 ko 02a732440609901f4b1465eb9529561e
--   AI_CAP_FUSE2 zh 72220dca280386078ee1f1c5df0f029d
--   AI_CAP_FUSE2 ru 30a859028ddf97f370533cb16319c688

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('AI_CAP_FREE_DAILY2','en','You''ve reached today''s free AI limit. It resets at {time}. Pro has more.'),
  ('AI_CAP_FREE_DAILY2','ko','오늘의 무료 AI 한도에 도달했습니다. {time}에 초기화됩니다. Pro는 더 많이 이용할 수 있습니다.'),
  ('AI_CAP_FREE_DAILY2','zh','您已达到今日免费 AI 使用上限。将于 {time} 重置。Pro 的额度更多。'),
  ('AI_CAP_FREE_DAILY2','ru','Вы исчерпали сегодняшний бесплатный лимит ИИ. Он сбросится в {time}. В Pro лимит больше.'),
  ('AI_CAP_FUSE2','en','AI is paused for free accounts until {time}. Pro keeps working.'),
  ('AI_CAP_FUSE2','ko','무료 계정의 AI 이용이 {time}까지 일시 중지되었습니다. Pro는 계속 이용할 수 있습니다.'),
  ('AI_CAP_FUSE2','zh','免费账户的 AI 功能暂停至 {time}。Pro 不受影响。'),
  ('AI_CAP_FUSE2','ru','ИИ для бесплатных аккаунтов приостановлен до {time}. Pro продолжает работать.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('AI_CAP_FREE_DAILY2','en','You''ve reached today''s free AI limit. It resets at {time}. Pro has more.'),
  ('AI_CAP_FREE_DAILY2','ko','오늘의 무료 AI 한도에 도달했습니다. {time}에 초기화됩니다. Pro는 더 많이 이용할 수 있습니다.'),
  ('AI_CAP_FREE_DAILY2','zh','您已达到今日免费 AI 使用上限。将于 {time} 重置。Pro 的额度更多。'),
  ('AI_CAP_FREE_DAILY2','ru','Вы исчерпали сегодняшний бесплатный лимит ИИ. Он сбросится в {time}. В Pro лимит больше.'),
  ('AI_CAP_FUSE2','en','AI is paused for free accounts until {time}. Pro keeps working.'),
  ('AI_CAP_FUSE2','ko','무료 계정의 AI 이용이 {time}까지 일시 중지되었습니다. Pro는 계속 이용할 수 있습니다.'),
  ('AI_CAP_FUSE2','zh','免费账户的 AI 功能暂停至 {time}。Pro 不受影响。'),
  ('AI_CAP_FUSE2','ru','ИИ для бесплатных аккаунтов приостановлен до {time}. Pro продолжает работать.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
