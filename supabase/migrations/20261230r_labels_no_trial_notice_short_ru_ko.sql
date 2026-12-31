-- NOT YET APPLIED TO ANY DATABASE. For THIS release's night, step 3, LAST (RELEASE-NIGHT-DB-1231.md), after 20261230o, which writes this key's first wording. QA rendered it at 390 and 360: ko fits; ru was shortened after that render (33 characters, two lines at 360). Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The no-trial notice in shorter ru and ko, so it fits the two lines the live build allows at 390 and 360 (QA's measure, PM 31 Dec). Same meaning as the shipped English, which fits and is not changed. Upsert only. One key, NO_TRIAL_NOTICE, ru and ko. The next release's 20261231e replaces both with the owner's new words.
-- THE VALUES THESE ROWS REPLACE:
--   NO_TRIAL_NOTICE ko: 지금은 Free입니다: 이 이메일 주소로는 무료 체험을 받을 수 없습니다. (20261230o)
--   NO_TRIAL_NOTICE ru: Вы на тарифе Free: для этого адреса электронной почты бесплатный пробный период не предоставляется. (20261230o)
-- md5 of each value:
--   NO_TRIAL_NOTICE ko 0f4ddad4381a0d25ba9cb79663260905
--   NO_TRIAL_NOTICE ru 4d909dadae12fe159151c70407f90974

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('NO_TRIAL_NOTICE','ko','Free 플랜입니다. 이 이메일은 무료 체험 대상이 아닙니다.'),
  ('NO_TRIAL_NOTICE','ru','У вас Free: пробного периода нет.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('NO_TRIAL_NOTICE','ko','Free 플랜입니다. 이 이메일은 무료 체험 대상이 아닙니다.'),
  ('NO_TRIAL_NOTICE','ru','У вас Free: пробного периода нет.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
