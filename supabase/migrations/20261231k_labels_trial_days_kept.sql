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
--   UPGRADE_TRIAL_DAYS_LEFT_ADDED en 33837c91b98d48fe98014600189deda8
--   UPGRADE_TRIAL_DAYS_LEFT_ADDED ko 9b381f9be9d5319b6c178a7e4f0674e4
--   UPGRADE_TRIAL_DAYS_LEFT_ADDED zh ecb3b9dfb7187e457bbf70f8c1b8356d
--   UPGRADE_TRIAL_DAYS_LEFT_ADDED ru 3af604ac723aec819a2180e36fbe25cc
--   UPGRADE_TRIAL_DAY_LEFT_ADDED en 880d10d5650c0dde667401cdcd1375f0
--   UPGRADE_TRIAL_DAY_LEFT_ADDED ko 9c8fe45a0ac673b2df629b63f90091f2
--   UPGRADE_TRIAL_DAY_LEFT_ADDED zh 50fc80c7045233f09a751f53a1595c08
--   UPGRADE_TRIAL_DAY_LEFT_ADDED ru c749f58b18b85281a06b84a9dcc6a045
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
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','en','You have {n} trial days left. Pay now and the rest of your trial is added to your paid time.'),
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','ko','무료 체험이 {n}일 남았습니다. 지금 결제하시면 남은 체험 기간이 결제한 기간에 더해집니다.'),
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','zh','您的试用还剩 {n} 天。现在付款，剩余的试用时间会加到您的付费时长中。'),
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','ru','До конца пробного периода осталось дней: {n}. Оплатите сейчас, и остаток пробного периода добавится к оплаченному времени.'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','en','You have 1 trial day left. Pay now and the rest of your trial is added to your paid time.'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','ko','무료 체험이 1일 남았습니다. 지금 결제하시면 남은 체험 기간이 결제한 기간에 더해집니다.'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','zh','您的试用还剩 1 天。现在付款，剩余的试用时间会加到您的付费时长中。'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','ru','До конца пробного периода остался 1 день. Оплатите сейчас, и остаток пробного периода добавится к оплаченному времени.'),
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
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','en','You have {n} trial days left. Pay now and the rest of your trial is added to your paid time.'),
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','ko','무료 체험이 {n}일 남았습니다. 지금 결제하시면 남은 체험 기간이 결제한 기간에 더해집니다.'),
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','zh','您的试用还剩 {n} 天。现在付款，剩余的试用时间会加到您的付费时长中。'),
  ('UPGRADE_TRIAL_DAYS_LEFT_ADDED','ru','До конца пробного периода осталось дней: {n}. Оплатите сейчас, и остаток пробного периода добавится к оплаченному времени.'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','en','You have 1 trial day left. Pay now and the rest of your trial is added to your paid time.'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','ko','무료 체험이 1일 남았습니다. 지금 결제하시면 남은 체험 기간이 결제한 기간에 더해집니다.'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','zh','您的试用还剩 1 天。现在付款，剩余的试用时间会加到您的付费时长中。'),
  ('UPGRADE_TRIAL_DAY_LEFT_ADDED','ru','До конца пробного периода остался 1 день. Оплатите сейчас, и остаток пробного периода добавится к оплаченному времени.'),
  ('SETTINGS_SUB_TRIAL_DAYS_ADDED','en','Pro until {date}, including {n} days left from your trial.'),
  ('SETTINGS_SUB_TRIAL_DAYS_ADDED','ko','{date}까지 Pro, 무료 체험에서 남은 {n}일 포함.'),
  ('SETTINGS_SUB_TRIAL_DAYS_ADDED','zh','Pro 有效期至 {date}，包含试用剩余的 {n} 天。'),
  ('SETTINGS_SUB_TRIAL_DAYS_ADDED','ru','Pro до {date}, включая оставшиеся от пробного периода дни: {n}.'),
  ('SETTINGS_SUB_TRIAL_DAY_ADDED','en','Pro until {date}, including 1 day left from your trial.'),
  ('SETTINGS_SUB_TRIAL_DAY_ADDED','ko','{date}까지 Pro, 무료 체험에서 남은 1일 포함.'),
  ('SETTINGS_SUB_TRIAL_DAY_ADDED','zh','Pro 有效期至 {date}，包含试用剩余的 1 天。'),
  ('SETTINGS_SUB_TRIAL_DAY_ADDED','ru','Pro до {date}, включая 1 день, оставшийся от пробного периода.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
