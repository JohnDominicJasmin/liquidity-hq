-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Arena AI read that did not finish and whose use was handed back (row 214): the same 'not counted' sentence the cut-short read uses. Built from the live ARENA_READ_FAILED and ARENA_READ_CUT_SHORT wording in each language.
-- ar, en, ko, ru, zh; upserts only. md5 of each value:
--   ARENA_READ_FAILED_NOT_COUNTED ar 3adb24009022375f05b2c4ca390ab65e
--   ARENA_READ_FAILED_NOT_COUNTED en 57a5d15e6b4336324720cece1bd311a0
--   ARENA_READ_FAILED_NOT_COUNTED ko e4bbcf6f420cdc9a848f957b9019ba26
--   ARENA_READ_FAILED_NOT_COUNTED ru 20bf9306727ef9abdbafcf058fa349f0
--   ARENA_READ_FAILED_NOT_COUNTED zh 3318944434ac3491a5aead63b0a674ff

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('ARENA_READ_FAILED_NOT_COUNTED','ar','لم يكتمل تحليل الذكاء الاصطناعي. لم تُحتسب هذه القراءة - حاول مرة أخرى بعد قليل.'),
  ('ARENA_READ_FAILED_NOT_COUNTED','en','The AI read did not finish. This read was not counted - try again in a moment.'),
  ('ARENA_READ_FAILED_NOT_COUNTED','ko','AI 분석이 완료되지 않았습니다. 이번 분석은 횟수에 포함되지 않았습니다. 잠시 후 다시 시도하세요.'),
  ('ARENA_READ_FAILED_NOT_COUNTED','ru','AI-анализ не завершился. Он не засчитан - попробуйте ещё раз чуть позже.'),
  ('ARENA_READ_FAILED_NOT_COUNTED','zh','AI 分析未能完成。本次分析未计入次数，请稍后再试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('ARENA_READ_FAILED_NOT_COUNTED','ar','لم يكتمل تحليل الذكاء الاصطناعي. لم تُحتسب هذه القراءة - حاول مرة أخرى بعد قليل.'),
  ('ARENA_READ_FAILED_NOT_COUNTED','en','The AI read did not finish. This read was not counted - try again in a moment.'),
  ('ARENA_READ_FAILED_NOT_COUNTED','ko','AI 분석이 완료되지 않았습니다. 이번 분석은 횟수에 포함되지 않았습니다. 잠시 후 다시 시도하세요.'),
  ('ARENA_READ_FAILED_NOT_COUNTED','ru','AI-анализ не завершился. Он не засчитан - попробуйте ещё раз чуть позже.'),
  ('ARENA_READ_FAILED_NOT_COUNTED','zh','AI 分析未能完成。本次分析未计入次数，请稍后再试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
