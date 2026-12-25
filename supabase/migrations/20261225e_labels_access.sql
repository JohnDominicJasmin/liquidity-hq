-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Access and payments texts. Safe with the build that is live today: new keys only, nothing the live build reads changes. Apply before the deploy that carries this PR.
-- Settings > Subscription past the paid period with a renewal Whop could not charge (SETTINGS_SUB_UNPAID_*), and the line on /upgrade for the same account (UPGRADE_RENEWAL_UNPAID); the paid-until line in Settings > Subscription (SETTINGS_SUB_PAID_UNTIL).
-- 4 keys x 4 languages. The English text equals lib/labelDefaults.en.json. ko/zh/ru are AI-drafted and not read by a native speaker. md5(value) per row, for the check after applying:
--   SETTINGS_SUB_UNPAID_DIALOG_BODY en 786e4e1004db8595a6b5ff55c3cc065c
--   SETTINGS_SUB_UNPAID_DIALOG_BODY ko ccd66cec6b507f8391285592ec0199f7
--   SETTINGS_SUB_UNPAID_DIALOG_BODY zh ba927498b6acd2f362038469ec1995d7
--   SETTINGS_SUB_UNPAID_DIALOG_BODY ru 4818ab40f784b883167f1000da9f955c
--   SETTINGS_SUB_UNPAID_DONE        en 4ec4be745544ad1f44db32b7c11a2603
--   SETTINGS_SUB_UNPAID_DONE        ko 8db22f9c0d845b2213f212c45193eca4
--   SETTINGS_SUB_UNPAID_DONE        zh a6f1d85a7613ab6ab4e74601b3859284
--   SETTINGS_SUB_UNPAID_DONE        ru adebc07c1ef0aa068a3d6dcd890a24f9
--   UPGRADE_RENEWAL_UNPAID          en 0ca9d3194acd90d8cf1ae49689a924f6
--   UPGRADE_RENEWAL_UNPAID          ko f363b965f32661bc3fef53a0f3ec078e
--   UPGRADE_RENEWAL_UNPAID          zh 3619722ebe3c12abcbf28e358f18890e
--   UPGRADE_RENEWAL_UNPAID          ru c94cc2656198e0870e9271c4ebd406d1
--   SETTINGS_SUB_PAID_UNTIL         en 24af91c572cff4e2dbf8e2613a946088
--   SETTINGS_SUB_PAID_UNTIL         ko 45cf88f068953404995a57d8207ab0a7
--   SETTINGS_SUB_PAID_UNTIL         zh f0eb28f5dc4e701aa1b861da106d21a2
--   SETTINGS_SUB_PAID_UNTIL         ru a643f86bd58eaf09d59df41edee9b206

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('SETTINGS_SUB_UNPAID_DIALOG_BODY','en','Whop stops trying to charge this subscription and won''t charge you again. Your account stays on Free.'),
  ('SETTINGS_SUB_UNPAID_DIALOG_BODY','ko','Whop이 이 구독의 결제 시도를 멈추며 다시 청구하지 않습니다. 계정은 무료 플랜으로 유지됩니다.'),
  ('SETTINGS_SUB_UNPAID_DIALOG_BODY','zh','Whop 将停止对此订阅扣款，不会再向您收费。您的账户保持免费版。'),
  ('SETTINGS_SUB_UNPAID_DIALOG_BODY','ru','Whop перестанет пытаться списать оплату за эту подписку и больше не будет взимать плату. Ваш аккаунт остаётся на бесплатном тарифе.'),
  ('SETTINGS_SUB_UNPAID_DONE','en','Cancelled. You won''t be charged again.'),
  ('SETTINGS_SUB_UNPAID_DONE','ko','취소되었습니다. 더 이상 청구되지 않습니다.'),
  ('SETTINGS_SUB_UNPAID_DONE','zh','已取消。您不会再被收费。'),
  ('SETTINGS_SUB_UNPAID_DONE','ru','Отменено. Плата больше не будет списываться.'),
  ('UPGRADE_RENEWAL_UNPAID','en','Your last renewal did not go through, and that subscription is still open. Update the card to carry on with it.'),
  ('UPGRADE_RENEWAL_UNPAID','ko','마지막 갱신 결제가 처리되지 않았지만 해당 구독은 아직 열려 있습니다. 계속 이용하려면 카드를 업데이트하세요.'),
  ('UPGRADE_RENEWAL_UNPAID','zh','您上次的续费未成功，该订阅仍处于开启状态。更新银行卡即可继续使用。'),
  ('UPGRADE_RENEWAL_UNPAID','ru','Последнее продление не прошло, и эта подписка всё ещё открыта. Обновите карту, чтобы продолжить её.'),
  ('SETTINGS_SUB_PAID_UNTIL','en','Paid until {date}'),
  ('SETTINGS_SUB_PAID_UNTIL','ko','{date}까지 결제됨'),
  ('SETTINGS_SUB_PAID_UNTIL','zh','已付费至 {date}'),
  ('SETTINGS_SUB_PAID_UNTIL','ru','Оплачено до {date}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('SETTINGS_SUB_UNPAID_DIALOG_BODY','en','Whop stops trying to charge this subscription and won''t charge you again. Your account stays on Free.'),
  ('SETTINGS_SUB_UNPAID_DIALOG_BODY','ko','Whop이 이 구독의 결제 시도를 멈추며 다시 청구하지 않습니다. 계정은 무료 플랜으로 유지됩니다.'),
  ('SETTINGS_SUB_UNPAID_DIALOG_BODY','zh','Whop 将停止对此订阅扣款，不会再向您收费。您的账户保持免费版。'),
  ('SETTINGS_SUB_UNPAID_DIALOG_BODY','ru','Whop перестанет пытаться списать оплату за эту подписку и больше не будет взимать плату. Ваш аккаунт остаётся на бесплатном тарифе.'),
  ('SETTINGS_SUB_UNPAID_DONE','en','Cancelled. You won''t be charged again.'),
  ('SETTINGS_SUB_UNPAID_DONE','ko','취소되었습니다. 더 이상 청구되지 않습니다.'),
  ('SETTINGS_SUB_UNPAID_DONE','zh','已取消。您不会再被收费。'),
  ('SETTINGS_SUB_UNPAID_DONE','ru','Отменено. Плата больше не будет списываться.'),
  ('UPGRADE_RENEWAL_UNPAID','en','Your last renewal did not go through, and that subscription is still open. Update the card to carry on with it.'),
  ('UPGRADE_RENEWAL_UNPAID','ko','마지막 갱신 결제가 처리되지 않았지만 해당 구독은 아직 열려 있습니다. 계속 이용하려면 카드를 업데이트하세요.'),
  ('UPGRADE_RENEWAL_UNPAID','zh','您上次的续费未成功，该订阅仍处于开启状态。更新银行卡即可继续使用。'),
  ('UPGRADE_RENEWAL_UNPAID','ru','Последнее продление не прошло, и эта подписка всё ещё открыта. Обновите карту, чтобы продолжить её.'),
  ('SETTINGS_SUB_PAID_UNTIL','en','Paid until {date}'),
  ('SETTINGS_SUB_PAID_UNTIL','ko','{date}까지 결제됨'),
  ('SETTINGS_SUB_PAID_UNTIL','zh','已付费至 {date}'),
  ('SETTINGS_SUB_PAID_UNTIL','ru','Оплачено до {date}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
