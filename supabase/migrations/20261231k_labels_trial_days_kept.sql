-- NOT YET APPLIED TO ANY DATABASE. Held with the next release (PM, 31 Dec); NOT for this release's DEV or PROD. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The lines about the trial time a payment keeps: before paying (/upgrade, Pro card) and after (Settings, plan). PM's words; one and many. Four new keys, en ko zh ru. Upsert only. Needs 20261231j applied first (the grant that adds the time).
-- THE VALUES THESE ROWS REPLACE:
--   UPGRADE_TRIAL_DAYS_LEFT_ADDED en: (none, new)
--   UPGRADE_TRIAL_DAYS_LEFT_ADDED ko: (none, new)
--   UPGRADE_TRIAL_DAYS_LEFT_ADDED zh: (none, new)
--   UPGRADE_TRIAL_DAYS_LEFT_ADDED ru: (none, new)
--   UPGRADE_TRIAL_DAY_LEFT_ADDED en: (none, new)
--   UPGRADE_TRIAL_DAY_LEFT_ADDED ko: (none, new)
--   UPGRADE_TRIAL_DAY_LEFT_ADDED zh: (none, new)
--   UPGRADE_TRIAL_DAY_LEFT_ADDED ru: (none, new)
--   SETTINGS_SUB_TRIAL_DAYS_ADDED en: (none, new)
--   SETTINGS_SUB_TRIAL_DAYS_ADDED ko: (none, new)
--   SETTINGS_SUB_TRIAL_DAYS_ADDED zh: (none, new)
--   SETTINGS_SUB_TRIAL_DAYS_ADDED ru: (none, new)
--   SETTINGS_SUB_TRIAL_DAY_ADDED en: (none, new)
--   SETTINGS_SUB_TRIAL_DAY_ADDED ko: (none, new)
--   SETTINGS_SUB_TRIAL_DAY_ADDED zh: (none, new)
--   SETTINGS_SUB_TRIAL_DAY_ADDED ru: (none, new)
-- md5 of each value:
--   UPGRADE_TRIAL_DAYS_LEFT_ADDED en 26f108aa8426ee26ccb72e87ca86c62d
--   UPGRADE_TRIAL_DAYS_LEFT_ADDED ko 5e0d51f6190409b0b4597ddb52a1211f
--   UPGRADE_TRIAL_DAYS_LEFT_ADDED zh 3138aa21b0e5ba460eb2fe19d4547f55
--   UPGRADE_TRIAL_DAYS_LEFT_ADDED ru 655f5688fe37e2962c0f4eebcdb0aa44
--   UPGRADE_TRIAL_DAY_LEFT_ADDED en 44789614e63aca4f7c556e80576867bd
--   UPGRADE_TRIAL_DAY_LEFT_ADDED ko 269916644c2f31667f047f79ab949228
--   UPGRADE_TRIAL_DAY_LEFT_ADDED zh 0980b7460b1d462a5c18a69d6ab5e11b
--   UPGRADE_TRIAL_DAY_LEFT_ADDED ru c4cf9a31fb28a3fa898c76a59e1ea3aa
--   SETTINGS_SUB_TRIAL_DAYS_ADDED en 70e41154c7dfaef800550cbb304c1864
--   SETTINGS_SUB_TRIAL_DAYS_ADDED ko d6eac9765902322d205f4d8856940aaa
--   SETTINGS_SUB_TRIAL_DAYS_ADDED zh 8e3125f4e518748b2b4054bbc9b46d14
--   SETTINGS_SUB_TRIAL_DAYS_ADDED ru fbb4c73e954349133f7c958fec03f87c
--   SETTINGS_SUB_TRIAL_DAY_ADDED en 8f86dd49c5a10850de3d28d000c0fa62
--   SETTINGS_SUB_TRIAL_DAY_ADDED ko 50a3fbe97ac71f1d4c55f2b8559e66e5
--   SETTINGS_SUB_TRIAL_DAY_ADDED zh 1d2149a54b0fb0b69caae9a3c64e353b
--   SETTINGS_SUB_TRIAL_DAY_ADDED ru 8bef5a3912c9e5f4e7e4ebb578232ef1

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','en','You have {n} trial days left. Pay now and they are added to your paid time.'),
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','ko','무료 체험이 {n}일 남았습니다. 지금 결제하시면 남은 기간이 결제한 기간에 더해집니다.'),
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','zh','您的试用还剩 {n} 天。现在付款，剩余天数会加到您的付费时长中。'),
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','ru','До конца пробного периода осталось дней: {n}. Оплатите сейчас, и они добавятся к оплаченному времени.'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','en','You have 1 trial day left. Pay now and it is added to your paid time.'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','ko','무료 체험이 1일 남았습니다. 지금 결제하시면 남은 하루가 결제한 기간에 더해집니다.'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','zh','您的试用还剩 1 天。现在付款，这一天会加到您的付费时长中。'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','ru','До конца пробного периода остался 1 день. Оплатите сейчас, и он добавится к оплаченному времени.'),
  ('SETTINGS_SUB_TRIAL_DAYS_ADDED','en','Pro until {date}, including {n} days left from your trial.'),
  ('SETTINGS_SUB_TRIAL_DAYS_ADDED','ko','{date}까지 Pro, 무료 체험에서 남은 {n}일 포함.'),
  ('SETTINGS_SUB_TRIAL_DAYS_ADDED','zh','Pro 有效期至 {date}，包含试用剩余的 {n} 天。'),
  ('SETTINGS_SUB_TRIAL_DAYS_ADDED','ru','Pro до {date}, включая оставшиеся от пробного периода дни: {n}.'),
  ('SETTINGS_SUB_TRIAL_DAY_ADDED','en','Pro until {date}, including 1 day left from your trial.'),
  ('SETTINGS_SUB_TRIAL_DAY_ADDED','ko','{date}까지 Pro, 무료 체험에서 남은 1일 포함.'),
  ('SETTINGS_SUB_TRIAL_DAY_ADDED','zh','Pro 有效期至 {date}，包含试用剩余的 1 天。'),
  ('SETTINGS_SUB_TRIAL_DAY_ADDED','ru','Pro до {date}, включая 1 день, оставшийся от пробного периода.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','en','You have {n} trial days left. Pay now and they are added to your paid time.'),
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','ko','무료 체험이 {n}일 남았습니다. 지금 결제하시면 남은 기간이 결제한 기간에 더해집니다.'),
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','zh','您的试用还剩 {n} 天。现在付款，剩余天数会加到您的付费时长中。'),
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','ru','До конца пробного периода осталось дней: {n}. Оплатите сейчас, и они добавятся к оплаченному времени.'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','en','You have 1 trial day left. Pay now and it is added to your paid time.'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','ko','무료 체험이 1일 남았습니다. 지금 결제하시면 남은 하루가 결제한 기간에 더해집니다.'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','zh','您的试用还剩 1 天。现在付款，这一天会加到您的付费时长中。'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','ru','До конца пробного периода остался 1 день. Оплатите сейчас, и он добавится к оплаченному времени.'),
  ('SETTINGS_SUB_TRIAL_DAYS_ADDED','en','Pro until {date}, including {n} days left from your trial.'),
  ('SETTINGS_SUB_TRIAL_DAYS_ADDED','ko','{date}까지 Pro, 무료 체험에서 남은 {n}일 포함.'),
  ('SETTINGS_SUB_TRIAL_DAYS_ADDED','zh','Pro 有效期至 {date}，包含试用剩余的 {n} 天。'),
  ('SETTINGS_SUB_TRIAL_DAYS_ADDED','ru','Pro до {date}, включая оставшиеся от пробного периода дни: {n}.'),
  ('SETTINGS_SUB_TRIAL_DAY_ADDED','en','Pro until {date}, including 1 day left from your trial.'),
  ('SETTINGS_SUB_TRIAL_DAY_ADDED','ko','{date}까지 Pro, 무료 체험에서 남은 1일 포함.'),
  ('SETTINGS_SUB_TRIAL_DAY_ADDED','zh','Pro 有效期至 {date}，包含试用剩余的 1 天。'),
  ('SETTINGS_SUB_TRIAL_DAY_ADDED','ru','Pro до {date}, включая 1 день, оставшийся от пробного периода.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
