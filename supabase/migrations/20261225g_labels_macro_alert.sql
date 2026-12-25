-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The macro event alert in each chat's language (PM's review, 2026-12-25: it was always English). Four new keys, en, ko, zh, ru; ko, zh and ru are AI-drafted. The event name stays as the calendar gives it.
-- md5(value) per row, for the check after applying:
--   TG_MACRO_EVENT_SOON    en dd9f414763252313954cc5ce20d02b8b
--   TG_MACRO_EVENT_SOON    ko f25615e4fbc3b0f4ecdb162c97b89631
--   TG_MACRO_EVENT_SOON    zh 096f5553d5b23235b4e8a9e03ed1541b
--   TG_MACRO_EVENT_SOON    ru c7e620117951b06b6bbfb40a76ea5145
--   TG_MACRO_ESTIMATE      en 9a6720352802653ad38c1a6c4960b0a3
--   TG_MACRO_ESTIMATE      ko 9b76a2d972de02d6a66c38689dd04d58
--   TG_MACRO_ESTIMATE      zh 408a5ce6e6661fead90b9a33ed166a58
--   TG_MACRO_ESTIMATE      ru 627ff2055eba154bac68009fb246fcd0
--   TG_MACRO_PREV          en 5d34eddc635cec6a648025cc8c57f8fa
--   TG_MACRO_PREV          ko 8cd0e939d4f554bd7a1e36ddf02583bc
--   TG_MACRO_PREV          zh 86c230fdfd432df34d4870b2a3fa14bc
--   TG_MACRO_PREV          ru b7faa523085447796caf6091f2debd9f
--   TG_MACRO_HIGH_IMPACT   en ef79545e2fb96d134dfdaabd3508821b
--   TG_MACRO_HIGH_IMPACT   ko 3a89f0da3cc869a8bd18461c482a9105
--   TG_MACRO_HIGH_IMPACT   zh 1ab3c56334fbed6a6f302af16cc1d33d
--   TG_MACRO_HIGH_IMPACT   ru ca3cda103cb13f5ad0b7e704e11e2566

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('TG_MACRO_EVENT_SOON','en','<b>Macro event in ~{mins} min</b>'),
  ('TG_MACRO_EVENT_SOON','ko','<b>~{mins}분 후 거시 이벤트</b>'),
  ('TG_MACRO_EVENT_SOON','zh','<b>约 {mins} 分钟后宏观事件</b>'),
  ('TG_MACRO_EVENT_SOON','ru','<b>Макрособытие через ~{mins} мин</b>'),
  ('TG_MACRO_ESTIMATE','en','Estimate: <b>{value}</b>'),
  ('TG_MACRO_ESTIMATE','ko','예상: <b>{value}</b>'),
  ('TG_MACRO_ESTIMATE','zh','预期：<b>{value}</b>'),
  ('TG_MACRO_ESTIMATE','ru','Прогноз: <b>{value}</b>'),
  ('TG_MACRO_PREV','en','Prev: {value}'),
  ('TG_MACRO_PREV','ko','이전: {value}'),
  ('TG_MACRO_PREV','zh','前值：{value}'),
  ('TG_MACRO_PREV','ru','Пред.: {value}'),
  ('TG_MACRO_HIGH_IMPACT','en','<i>High-impact release</i>'),
  ('TG_MACRO_HIGH_IMPACT','ko','<i>영향이 큰 발표</i>'),
  ('TG_MACRO_HIGH_IMPACT','zh','<i>高影响发布</i>'),
  ('TG_MACRO_HIGH_IMPACT','ru','<i>Важная публикация</i>')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('TG_MACRO_EVENT_SOON','en','<b>Macro event in ~{mins} min</b>'),
  ('TG_MACRO_EVENT_SOON','ko','<b>~{mins}분 후 거시 이벤트</b>'),
  ('TG_MACRO_EVENT_SOON','zh','<b>约 {mins} 分钟后宏观事件</b>'),
  ('TG_MACRO_EVENT_SOON','ru','<b>Макрособытие через ~{mins} мин</b>'),
  ('TG_MACRO_ESTIMATE','en','Estimate: <b>{value}</b>'),
  ('TG_MACRO_ESTIMATE','ko','예상: <b>{value}</b>'),
  ('TG_MACRO_ESTIMATE','zh','预期：<b>{value}</b>'),
  ('TG_MACRO_ESTIMATE','ru','Прогноз: <b>{value}</b>'),
  ('TG_MACRO_PREV','en','Prev: {value}'),
  ('TG_MACRO_PREV','ko','이전: {value}'),
  ('TG_MACRO_PREV','zh','前值：{value}'),
  ('TG_MACRO_PREV','ru','Пред.: {value}'),
  ('TG_MACRO_HIGH_IMPACT','en','<i>High-impact release</i>'),
  ('TG_MACRO_HIGH_IMPACT','ko','<i>영향이 큰 발표</i>'),
  ('TG_MACRO_HIGH_IMPACT','zh','<i>高影响发布</i>'),
  ('TG_MACRO_HIGH_IMPACT','ru','<i>Важная публикация</i>')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
