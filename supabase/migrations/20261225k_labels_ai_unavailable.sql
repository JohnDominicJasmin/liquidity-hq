-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- F3 (PM's review, 2026-12-25): "AI is unavailable" without "Nothing was charged", for an answer whose use was not given back.
-- en, ko, zh, ru, ar; upserts only. md5 of each value:
--   AI_ERR_UNAVAILABLE_PLAIN en 2db02fdc81cd2eb72d472b5298043451
--   AI_ERR_UNAVAILABLE_PLAIN ko 472d409a98acfc5556985d0892743cbb
--   AI_ERR_UNAVAILABLE_PLAIN zh 381d569625a1a9b326165ec8fea50e10
--   AI_ERR_UNAVAILABLE_PLAIN ru aca74bed3cac2cec403108b7022ba36b
--   AI_ERR_UNAVAILABLE_PLAIN ar fe1d6757a012b08208570822b82d524d

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('AI_ERR_UNAVAILABLE_PLAIN','en','AI is unavailable right now. Try again in a few minutes.'),
  ('AI_ERR_UNAVAILABLE_PLAIN','ko','AI를 지금 사용할 수 없습니다. 몇 분 후 다시 시도해 주세요.'),
  ('AI_ERR_UNAVAILABLE_PLAIN','zh','AI 暂时不可用。请几分钟后再试。'),
  ('AI_ERR_UNAVAILABLE_PLAIN','ru','AI сейчас недоступен. Попробуйте снова через несколько минут.'),
  ('AI_ERR_UNAVAILABLE_PLAIN','ar','الذكاء الاصطناعي غير متاح الآن. حاول مرة أخرى بعد بضع دقائق.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('AI_ERR_UNAVAILABLE_PLAIN','en','AI is unavailable right now. Try again in a few minutes.'),
  ('AI_ERR_UNAVAILABLE_PLAIN','ko','AI를 지금 사용할 수 없습니다. 몇 분 후 다시 시도해 주세요.'),
  ('AI_ERR_UNAVAILABLE_PLAIN','zh','AI 暂时不可用。请几分钟后再试。'),
  ('AI_ERR_UNAVAILABLE_PLAIN','ru','AI сейчас недоступен. Попробуйте снова через несколько минут.'),
  ('AI_ERR_UNAVAILABLE_PLAIN','ar','الذكاء الاصطناعي غير متاح الآن. حاول مرة أخرى بعد بضع دقائق.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
