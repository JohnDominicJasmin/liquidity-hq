-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The app says when a paid Pro plan has ended, as it does for the trial (PM 2026-12-30, next batch F).
-- New keys only, so there are no old values to keep. Upserts only. 4 rows.
-- md5 of each value:
--   PAID_ENDED_NOTICE en cd0a39f28071ea3456732e712c2b5494
--   PAID_ENDED_NOTICE ko 7bec1aaec4a0481c01422e02c6d02728
--   PAID_ENDED_NOTICE zh 273d671a262008c29ac91e98eb49ec3f
--   PAID_ENDED_NOTICE ru d7e4fa5737e736dbed89a2a7852c7f3c

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('PAID_ENDED_NOTICE','en','Your Pro plan has ended. You''re on Free.'),
  ('PAID_ENDED_NOTICE','ko','Pro 요금제가 끝났습니다. 지금은 Free입니다.'),
  ('PAID_ENDED_NOTICE','zh','您的 Pro 方案已结束。您现在使用 Free。'),
  ('PAID_ENDED_NOTICE','ru','Ваш тариф Pro закончился. Вы на тарифе Free.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('PAID_ENDED_NOTICE','en','Your Pro plan has ended. You''re on Free.'),
  ('PAID_ENDED_NOTICE','ko','Pro 요금제가 끝났습니다. 지금은 Free입니다.'),
  ('PAID_ENDED_NOTICE','zh','您的 Pro 方案已结束。您现在使用 Free。'),
  ('PAID_ENDED_NOTICE','ru','Ваш тариф Pro закончился. Вы на тарифе Free.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
