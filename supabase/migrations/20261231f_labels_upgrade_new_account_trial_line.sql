-- NOT YET APPLIED TO ANY DATABASE. Held with the next release (PM order 31 Dec, item 2); NOT for this release's DEV or PROD. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The line under the plans on /upgrade for a signed-out visitor (owner's words, via PM). Upsert only. New key: UPGRADE_NEW_ACCOUNT_TRIAL_LINE, en ko zh ru.
-- THE VALUES THESE ROWS REPLACE:
--   UPGRADE_NEW_ACCOUNT_TRIAL_LINE en: (none, new)
--   UPGRADE_NEW_ACCOUNT_TRIAL_LINE ko: (none, new)
--   UPGRADE_NEW_ACCOUNT_TRIAL_LINE zh: (none, new)
--   UPGRADE_NEW_ACCOUNT_TRIAL_LINE ru: (none, new)
-- md5 of each value:
--   UPGRADE_NEW_ACCOUNT_TRIAL_LINE en 8ce4efec21d714eaa461b4b74fa87602
--   UPGRADE_NEW_ACCOUNT_TRIAL_LINE ko 00a1bc48e67589b7203673390ad115aa
--   UPGRADE_NEW_ACCOUNT_TRIAL_LINE zh c84da9e3263786c1f1ed706be24a8f9a
--   UPGRADE_NEW_ACCOUNT_TRIAL_LINE ru 07e01486e6a30b91f5085b9fe413cf60

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('UPGRADE_NEW_ACCOUNT_TRIAL_LINE','en','New accounts get 14 days of Pro free, no card needed.'),
  ('UPGRADE_NEW_ACCOUNT_TRIAL_LINE','ko','새 계정은 카드 없이 14일 동안 Pro를 무료로 이용할 수 있습니다.'),
  ('UPGRADE_NEW_ACCOUNT_TRIAL_LINE','zh','新账户可免费使用 Pro 14 天，无需银行卡。'),
  ('UPGRADE_NEW_ACCOUNT_TRIAL_LINE','ru','Новые аккаунты получают 14 дней Pro бесплатно, карта не нужна.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('UPGRADE_NEW_ACCOUNT_TRIAL_LINE','en','New accounts get 14 days of Pro free, no card needed.'),
  ('UPGRADE_NEW_ACCOUNT_TRIAL_LINE','ko','새 계정은 카드 없이 14일 동안 Pro를 무료로 이용할 수 있습니다.'),
  ('UPGRADE_NEW_ACCOUNT_TRIAL_LINE','zh','新账户可免费使用 Pro 14 天，无需银行卡。'),
  ('UPGRADE_NEW_ACCOUNT_TRIAL_LINE','ru','Новые аккаунты получают 14 дней Pro бесплатно, карта не нужна.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
