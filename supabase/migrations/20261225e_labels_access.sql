-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Access and payments texts. Safe with the build that is live today: new keys only, nothing the live build reads changes. Apply before the deploy that carries this PR.
-- Settings > Subscription past the paid period with a renewal Whop could not charge (SETTINGS_SUB_UNPAID_*), and the line on /upgrade for the same account (UPGRADE_RENEWAL_UNPAID); the paid-until line in Settings > Subscription (SETTINGS_SUB_PAID_UNTIL).
-- Settings > Account, change email with both addresses confirming (ACCOUNT_EMAIL_CHANGE_SENT4, _PENDING2, _HELP2); the older keys stay for the live build.
-- 7 keys x 4 languages. The English text equals lib/labelDefaults.en.json. ko/zh/ru are AI-drafted and not read by a native speaker. md5(value) per row, for the check after applying:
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
--   ACCOUNT_EMAIL_CHANGE_SENT4      en b1432a3dd9abcf16bf6dc191ce819e97
--   ACCOUNT_EMAIL_CHANGE_SENT4      ko 3dc597f656a05fe1bfc8c7d784921655
--   ACCOUNT_EMAIL_CHANGE_SENT4      zh 9cb8f7106ff68a12eccbf40b4faa3ea6
--   ACCOUNT_EMAIL_CHANGE_SENT4      ru e664892d794f7ec6120cc5092898d456
--   ACCOUNT_EMAIL_CHANGE_PENDING2   en 21d39d7d9aeee2278235f7bcc2613524
--   ACCOUNT_EMAIL_CHANGE_PENDING2   ko ff4767bfe49e6f766ece6da98d5714dc
--   ACCOUNT_EMAIL_CHANGE_PENDING2   zh fa47d36d3bbbff704554dddbca6d7a76
--   ACCOUNT_EMAIL_CHANGE_PENDING2   ru 43fc11ef711d467dd8813cd57dae0fe5
--   ACCOUNT_EMAIL_CHANGE_HELP2      en d456c3501e01c34f63459fcfa49c73bb
--   ACCOUNT_EMAIL_CHANGE_HELP2      ko c2e99f3ea2479308b6db99a4a31a98f4
--   ACCOUNT_EMAIL_CHANGE_HELP2      zh 14dc1be6a1cae68600ce6a774348a4db
--   ACCOUNT_EMAIL_CHANGE_HELP2      ru 0ed647720e54aa2db32fae582b269fdc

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
  ('SETTINGS_SUB_PAID_UNTIL','ru','Оплачено до {date}'),
  ('ACCOUNT_EMAIL_CHANGE_SENT4','en','If {email} can be used, we sent a link to it and another to your current address. Your email changes once both links are opened.'),
  ('ACCOUNT_EMAIL_CHANGE_SENT4','ko','{email} 주소를 사용할 수 있다면 그 주소와 현재 주소로 각각 링크를 보냈습니다. 두 링크를 모두 열면 이메일이 변경됩니다.'),
  ('ACCOUNT_EMAIL_CHANGE_SENT4','zh','如果 {email} 可以使用，我们已向它和您当前的地址各发送了一个链接。两个链接都打开后，您的邮箱才会更改。'),
  ('ACCOUNT_EMAIL_CHANGE_SENT4','ru','Если адрес {email} можно использовать, мы отправили ссылку на него и ещё одну на ваш текущий адрес. Email изменится, когда будут открыты обе ссылки.'),
  ('ACCOUNT_EMAIL_CHANGE_PENDING2','en','Waiting to change to {email}. Open the link sent to {email} and the one sent to your current address. If you have opened one, open the other.'),
  ('ACCOUNT_EMAIL_CHANGE_PENDING2','ko','{email}(으)로 변경을 기다리는 중입니다. {email}(으)로 보낸 링크와 현재 주소로 보낸 링크를 모두 여세요. 하나를 이미 열었다면 나머지 하나를 여세요.'),
  ('ACCOUNT_EMAIL_CHANGE_PENDING2','zh','正在等待更改为 {email}。请打开发送到 {email} 的链接，以及发送到您当前地址的链接。如果已打开其中一个，请打开另一个。'),
  ('ACCOUNT_EMAIL_CHANGE_PENDING2','ru','Ожидаем смену на {email}. Откройте ссылку, отправленную на {email}, и ссылку, отправленную на ваш текущий адрес. Если одну вы уже открыли, откройте другую.'),
  ('ACCOUNT_EMAIL_CHANGE_HELP2','en','We''ll send a link to the new address and one to your current address. Your email changes when both are opened.'),
  ('ACCOUNT_EMAIL_CHANGE_HELP2','ko','새 주소와 현재 주소로 각각 링크를 보냅니다. 두 링크를 모두 열면 이메일이 변경됩니다.'),
  ('ACCOUNT_EMAIL_CHANGE_HELP2','zh','我们会向新地址和您当前的地址各发送一个链接。两个链接都打开后，您的邮箱才会更改。'),
  ('ACCOUNT_EMAIL_CHANGE_HELP2','ru','Мы отправим ссылку на новый адрес и ещё одну на ваш текущий адрес. Email изменится, когда будут открыты обе.')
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
  ('SETTINGS_SUB_PAID_UNTIL','ru','Оплачено до {date}'),
  ('ACCOUNT_EMAIL_CHANGE_SENT4','en','If {email} can be used, we sent a link to it and another to your current address. Your email changes once both links are opened.'),
  ('ACCOUNT_EMAIL_CHANGE_SENT4','ko','{email} 주소를 사용할 수 있다면 그 주소와 현재 주소로 각각 링크를 보냈습니다. 두 링크를 모두 열면 이메일이 변경됩니다.'),
  ('ACCOUNT_EMAIL_CHANGE_SENT4','zh','如果 {email} 可以使用，我们已向它和您当前的地址各发送了一个链接。两个链接都打开后，您的邮箱才会更改。'),
  ('ACCOUNT_EMAIL_CHANGE_SENT4','ru','Если адрес {email} можно использовать, мы отправили ссылку на него и ещё одну на ваш текущий адрес. Email изменится, когда будут открыты обе ссылки.'),
  ('ACCOUNT_EMAIL_CHANGE_PENDING2','en','Waiting to change to {email}. Open the link sent to {email} and the one sent to your current address. If you have opened one, open the other.'),
  ('ACCOUNT_EMAIL_CHANGE_PENDING2','ko','{email}(으)로 변경을 기다리는 중입니다. {email}(으)로 보낸 링크와 현재 주소로 보낸 링크를 모두 여세요. 하나를 이미 열었다면 나머지 하나를 여세요.'),
  ('ACCOUNT_EMAIL_CHANGE_PENDING2','zh','正在等待更改为 {email}。请打开发送到 {email} 的链接，以及发送到您当前地址的链接。如果已打开其中一个，请打开另一个。'),
  ('ACCOUNT_EMAIL_CHANGE_PENDING2','ru','Ожидаем смену на {email}. Откройте ссылку, отправленную на {email}, и ссылку, отправленную на ваш текущий адрес. Если одну вы уже открыли, откройте другую.'),
  ('ACCOUNT_EMAIL_CHANGE_HELP2','en','We''ll send a link to the new address and one to your current address. Your email changes when both are opened.'),
  ('ACCOUNT_EMAIL_CHANGE_HELP2','ko','새 주소와 현재 주소로 각각 링크를 보냅니다. 두 링크를 모두 열면 이메일이 변경됩니다.'),
  ('ACCOUNT_EMAIL_CHANGE_HELP2','zh','我们会向新地址和您当前的地址各发送一个链接。两个链接都打开后，您的邮箱才会更改。'),
  ('ACCOUNT_EMAIL_CHANGE_HELP2','ru','Мы отправим ссылку на новый адрес и ещё одну на ваш текущий адрес. Email изменится, когда будут открыты обе.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
