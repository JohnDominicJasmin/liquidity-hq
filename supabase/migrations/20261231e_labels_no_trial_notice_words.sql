-- NOT YET APPLIED TO ANY DATABASE. For THIS release's night, as the last step after the fifteen label files (RELEASE-NIGHT-DB-1231.md); the code stays frozen, the words change through this row only. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Free notice for an account that got no trial, in the words the owner accepted (PM, 31 Dec). Upsert only. One key: NO_TRIAL_NOTICE, en ko zh ru (it has no ar row anywhere).
-- MUST RUN AFTER 20261230o_labels_renewal_alerts_no_trial (which writes the first wording of this key); a later run of 20261230o would put the old words back.
-- The shipped default carries the same words only on join/next-release-1231 (next release); until then the live build's default is the old wording, and this row wins.
-- THE VALUES THESE ROWS REPLACE (20261230o; PROD has no row for this key before release night):
--   NO_TRIAL_NOTICE en: You're on Free: this email address does not get a free trial.
--   NO_TRIAL_NOTICE ko: 지금은 Free입니다: 이 이메일 주소로는 무료 체험을 받을 수 없습니다.
--   NO_TRIAL_NOTICE zh: 您现在使用 Free：此邮箱地址不提供免费试用。
--   NO_TRIAL_NOTICE ru: Вы на тарифе Free: для этого адреса электронной почты бесплатный пробный период не предоставляется.
-- md5 of each value:
--   NO_TRIAL_NOTICE en 0c2f7f51ac311523e92c35ae16910463
--   NO_TRIAL_NOTICE ko 2e865cd2b3636e08604ece890a9a6a63
--   NO_TRIAL_NOTICE zh ee622c5150a45d362ff2be8157e41674
--   NO_TRIAL_NOTICE ru 11412a68bd1e3841396b2202b27c4e31

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('NO_TRIAL_NOTICE','en','You''re on Free. The free trial is given once per person and not to temporary emails.'),
  ('NO_TRIAL_NOTICE','ko','지금은 Free입니다. 무료 체험은 1인 1회이며 임시 이메일은 제외됩니다.'),
  ('NO_TRIAL_NOTICE','zh','您现在使用 Free。免费试用每人仅限一次，不提供给临时邮箱。'),
  ('NO_TRIAL_NOTICE','ru','У вас Free. Пробный период: один раз на человека, не для временных адресов.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('NO_TRIAL_NOTICE','en','You''re on Free. The free trial is given once per person and not to temporary emails.'),
  ('NO_TRIAL_NOTICE','ko','지금은 Free입니다. 무료 체험은 1인 1회이며 임시 이메일은 제외됩니다.'),
  ('NO_TRIAL_NOTICE','zh','您现在使用 Free。免费试用每人仅限一次，不提供给临时邮箱。'),
  ('NO_TRIAL_NOTICE','ru','У вас Free. Пробный период: один раз на человека, не для временных адресов.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
