-- NOT YET APPLIED TO ANY DATABASE. Held with the next release (PM order 31 Dec, item 1); NOT for this release's DEV or PROD. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The set-up step's line now that country and account range are optional (PM's words). New key ONBOARDING_FLOW_DESC_PROFILE2, so a rollback to the old code (which still requires both) keeps the old line. Upsert only, en ko zh ru.
-- THE VALUES THESE ROWS REPLACE:
--   ONBOARDING_FLOW_DESC_PROFILE2 en: (none, new)
--   ONBOARDING_FLOW_DESC_PROFILE2 ko: (none, new)
--   ONBOARDING_FLOW_DESC_PROFILE2 zh: (none, new)
--   ONBOARDING_FLOW_DESC_PROFILE2 ru: (none, new)
-- md5 of each value:
--   ONBOARDING_FLOW_DESC_PROFILE2 en ed82f635f12606227083f7e1f67472c0
--   ONBOARDING_FLOW_DESC_PROFILE2 ko c4ce22009e0df1bcbc73aed51c31dc08
--   ONBOARDING_FLOW_DESC_PROFILE2 zh 9411b24b37cabf53613f23f9e9cd6c3e
--   ONBOARDING_FLOW_DESC_PROFILE2 ru 351b8283ab9e8550babb5449fa98c3a5

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('ONBOARDING_FLOW_DESC_PROFILE2','en','Everything on this step is optional.'),
  ('ONBOARDING_FLOW_DESC_PROFILE2','ko','이 단계의 모든 항목은 선택 사항입니다.'),
  ('ONBOARDING_FLOW_DESC_PROFILE2','zh','此步骤中的所有内容均为选填。'),
  ('ONBOARDING_FLOW_DESC_PROFILE2','ru','Всё на этом шаге необязательно.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('ONBOARDING_FLOW_DESC_PROFILE2','en','Everything on this step is optional.'),
  ('ONBOARDING_FLOW_DESC_PROFILE2','ko','이 단계의 모든 항목은 선택 사항입니다.'),
  ('ONBOARDING_FLOW_DESC_PROFILE2','zh','此步骤中的所有内容均为选填。'),
  ('ONBOARDING_FLOW_DESC_PROFILE2','ru','Всё на этом шаге необязательно.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
