-- THE PRICE RELEASE (#1630), after the early release: run order 20261227b, c, d, e BEFORE the deploy, 20261227f AFTER it (see each file). FOR THE NEXT RELEASE AFTER v2026.12.26 (not in v2026.12.25 or v2026.12.26): the monthly AI limit for free and trial users (feature/free-ai-monthly-limit, #1630). It is not
-- on dev yet; run it with the release that ships that branch. RUN ORDER: BEFORE the deploy (a new key only, nothing the live site reads).
-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The sentence a free or trial visitor sees when the month's pool is used up; English approved by PM on 25 Dec 2026, ko, zh and ru AI-drafted.
-- Upserts only. md5(value) per row:
--   AI_CAP_FREE_MONTHLY en 90483eae4ebade96a5437e124d9407e1
--   AI_CAP_FREE_MONTHLY ko 2590958256ded624aba17b084418ecee
--   AI_CAP_FREE_MONTHLY zh 8e48ef2168aa8f536b802e315f83b272
--   AI_CAP_FREE_MONTHLY ru 4099c7c3b106f715905367cd7542f063

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('AI_CAP_FREE_MONTHLY','en','Free AI has reached its limit for this month. It starts again on {date}. This try did not use one of your reads.'),
  ('AI_CAP_FREE_MONTHLY','ko','무료 AI가 이번 달 한도에 도달했습니다. {date}에 다시 시작됩니다. 이번 시도는 분석 횟수에서 차감되지 않았습니다.'),
  ('AI_CAP_FREE_MONTHLY','zh','免费 AI 已达到本月上限。将于 {date} 重新开放。本次尝试未占用您的解读次数。'),
  ('AI_CAP_FREE_MONTHLY','ru','Бесплатный AI исчерпал лимит этого месяца. Он снова заработает {date}. Эта попытка не израсходовала ни одного вашего разбора.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('AI_CAP_FREE_MONTHLY','en','Free AI has reached its limit for this month. It starts again on {date}. This try did not use one of your reads.'),
  ('AI_CAP_FREE_MONTHLY','ko','무료 AI가 이번 달 한도에 도달했습니다. {date}에 다시 시작됩니다. 이번 시도는 분석 횟수에서 차감되지 않았습니다.'),
  ('AI_CAP_FREE_MONTHLY','zh','免费 AI 已达到本月上限。将于 {date} 重新开放。本次尝试未占用您的解读次数。'),
  ('AI_CAP_FREE_MONTHLY','ru','Бесплатный AI исчерпал лимит этого месяца. Он снова заработает {date}. Эта попытка не израсходовала ни одного вашего разбора.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
