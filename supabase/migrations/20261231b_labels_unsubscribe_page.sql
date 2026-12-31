-- NOT YET APPLIED TO ANY DATABASE. Held with the next release (row 312); NOT for this release's DEV or PROD (PM 31 Dec). Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The unsubscribe page in the reader's language. The same words ship in lib/unsubscribeCopy.ts, so the page works without these rows; a row here wins once applied. Upsert only.
-- New keys (no old value): EMAIL_UNSUB_PAGE_TITLE, EMAIL_UNSUB_BAD_TITLE, EMAIL_UNSUB_BAD_BODY, EMAIL_UNSUB_SETTINGS_LINK, EMAIL_UNSUB_ASK_TITLE, EMAIL_UNSUB_ASK_BODY, EMAIL_UNSUB_BUTTON, EMAIL_UNSUB_BUTTON_AGAIN, EMAIL_UNSUB_TOO_MANY_TITLE, EMAIL_UNSUB_TOO_MANY_BODY, EMAIL_UNSUB_FAILED_TITLE, EMAIL_UNSUB_FAILED_BODY, EMAIL_UNSUB_AGAIN_TITLE, EMAIL_UNSUB_AGAIN_BODY, EMAIL_UNSUB_DONE_TITLE, EMAIL_UNSUB_DONE_BODY.
-- THE VALUES THESE ROWS REPLACE: none, every key is new.
-- md5 of each value:
--   EMAIL_UNSUB_PAGE_TITLE en 7e102dbb7e7af9287a32f2a8acc3d1fc
--   EMAIL_UNSUB_PAGE_TITLE ko 03ec87473eba1c7450fd4a20df9dc833
--   EMAIL_UNSUB_PAGE_TITLE zh 8a0c44ac1b888e59e18ef6f84a89377d
--   EMAIL_UNSUB_PAGE_TITLE ru cbae01b7f3f7d5099e9a4ed66632534f
--   EMAIL_UNSUB_BAD_TITLE en 82150b52ea41d5e57896a5e8aba00806
--   EMAIL_UNSUB_BAD_TITLE ko 9ea3a21191f913eea0c52b2b28fbfd9c
--   EMAIL_UNSUB_BAD_TITLE zh a2d01f3ed334c2918e730819c1854e56
--   EMAIL_UNSUB_BAD_TITLE ru 85432e7b3947e679bec51430b8820451
--   EMAIL_UNSUB_BAD_BODY en f52f6558085b066e9dd5578491a091e5
--   EMAIL_UNSUB_BAD_BODY ko 20263277f9527aa2f23f83cc82ff6412
--   EMAIL_UNSUB_BAD_BODY zh 52ca9dd5079d96a1ef6398550891e6ad
--   EMAIL_UNSUB_BAD_BODY ru fbf27ecb3dd439d8c3f76f979d902095
--   EMAIL_UNSUB_SETTINGS_LINK en f4f70727dc34561dfde1a3c529b6205c
--   EMAIL_UNSUB_SETTINGS_LINK ko 109cc06de1ce5b61d19278da27f68cc7
--   EMAIL_UNSUB_SETTINGS_LINK zh e366ccf1556c0672dcecba135ed5472e
--   EMAIL_UNSUB_SETTINGS_LINK ru c919d65bd95698af8f15fa8133bf490d
--   EMAIL_UNSUB_ASK_TITLE en 291556dc320f385066c4e66c813e920b
--   EMAIL_UNSUB_ASK_TITLE ko 1cf1b3783ad4a5b5934479af02d421d7
--   EMAIL_UNSUB_ASK_TITLE zh 6d0c57fad3dc4902fb279c3ae06c5d89
--   EMAIL_UNSUB_ASK_TITLE ru 5488daa22fe63353b2da5b280b5890d5
--   EMAIL_UNSUB_ASK_BODY en c1ca05801cf2b879bce7ae91a4ac803d
--   EMAIL_UNSUB_ASK_BODY ko 9d36eb3356846fb379c1fe2408a7a938
--   EMAIL_UNSUB_ASK_BODY zh 00d9cc35857c55a150e4124013e7aa51
--   EMAIL_UNSUB_ASK_BODY ru db4cf4216902fb3f2d45ef511ee21854
--   EMAIL_UNSUB_BUTTON en 4182c8f19d40c7ca236a5f4f83faeb6b
--   EMAIL_UNSUB_BUTTON ko bac9442513c4699a5a0d92fc0735b4d1
--   EMAIL_UNSUB_BUTTON zh b30d52d620f2e9f370a5da0e67068603
--   EMAIL_UNSUB_BUTTON ru ee2df20dd2abec8671f9918165687b77
--   EMAIL_UNSUB_BUTTON_AGAIN en a6598659b992ea9afac3e524a9529407
--   EMAIL_UNSUB_BUTTON_AGAIN ko 86713df4d769f3a72d8f3e98cddc7e5e
--   EMAIL_UNSUB_BUTTON_AGAIN zh 0507f73e03d2f280a1bbce16cafedc2a
--   EMAIL_UNSUB_BUTTON_AGAIN ru a165a34dd41b6922473cb7dd321b65be
--   EMAIL_UNSUB_TOO_MANY_TITLE en e2804a902b38595003b714feae3f0523
--   EMAIL_UNSUB_TOO_MANY_TITLE ko 28d6f4cbb5164e353c0ebe2e1f927f3c
--   EMAIL_UNSUB_TOO_MANY_TITLE zh f754277733657c04e2b690e9c3c37352
--   EMAIL_UNSUB_TOO_MANY_TITLE ru 90be9d38cc0efcf60549f301245cc7de
--   EMAIL_UNSUB_TOO_MANY_BODY en 5ea253198ad23e6c87c285a3bf5b2cd3
--   EMAIL_UNSUB_TOO_MANY_BODY ko 2fcdf3be75edb785ccb99f35c78dfd90
--   EMAIL_UNSUB_TOO_MANY_BODY zh 39b9dd877b01b6500fd74b76d64daf47
--   EMAIL_UNSUB_TOO_MANY_BODY ru fcd327c4c127e411a288f162407383b0
--   EMAIL_UNSUB_FAILED_TITLE en 5ff970a81d0a922ee4d6986208576b15
--   EMAIL_UNSUB_FAILED_TITLE ko 0084a3102cfe95a1b3f18d8673c85b1d
--   EMAIL_UNSUB_FAILED_TITLE zh 5e6cfe800ae7dd5cebd1e2ea09af742c
--   EMAIL_UNSUB_FAILED_TITLE ru 4d86bed39cdb74ca3fb53fea10b7177f
--   EMAIL_UNSUB_FAILED_BODY en fb1c518398712d86cba05ca6a05f4d6d
--   EMAIL_UNSUB_FAILED_BODY ko eaffffc83c32729b46baf9b302812a8a
--   EMAIL_UNSUB_FAILED_BODY zh 80d06669fdc92b10fc78aae9c4925acd
--   EMAIL_UNSUB_FAILED_BODY ru bf8a5e21c6c43e898ee89fc871f8a64a
--   EMAIL_UNSUB_AGAIN_TITLE en 208ba6eb8a969a2919ee4de2aad97060
--   EMAIL_UNSUB_AGAIN_TITLE ko 8383e5d5fc23549ac52be5ba816bb199
--   EMAIL_UNSUB_AGAIN_TITLE zh 15f4beee9bfc787f7252f978f5809464
--   EMAIL_UNSUB_AGAIN_TITLE ru 3d08e15f28b7264c090989d3bedd6f0c
--   EMAIL_UNSUB_AGAIN_BODY en fd07b0f355966255c216cb5ee1d4f24f
--   EMAIL_UNSUB_AGAIN_BODY ko 709714c8e6853f20e8e085d933458733
--   EMAIL_UNSUB_AGAIN_BODY zh 6f9cd2913e7547c7ee133bce992bf343
--   EMAIL_UNSUB_AGAIN_BODY ru e1647d0806445c4750382d2830b4b791
--   EMAIL_UNSUB_DONE_TITLE en f2ab5e9ffa7a88b3ee47a6bd994e07d0
--   EMAIL_UNSUB_DONE_TITLE ko 9effa19aa45538515894ffa85af50a33
--   EMAIL_UNSUB_DONE_TITLE zh a7e17d20ce050e6a1b4d0e2b96741399
--   EMAIL_UNSUB_DONE_TITLE ru 5ad03c9943a706d4125a9b7b3b0f7bae
--   EMAIL_UNSUB_DONE_BODY en babb4ecb6907fd4935b05469b3d23cbb
--   EMAIL_UNSUB_DONE_BODY ko 5a6d600e9a6d1a64e17eec23eb79a305
--   EMAIL_UNSUB_DONE_BODY zh 2de6d2a0475ee6fe48d8a7bddbde0ff2
--   EMAIL_UNSUB_DONE_BODY ru cd3839d0c98180538262624f2b40a62b

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('EMAIL_UNSUB_PAGE_TITLE','en','Email preferences'),
  ('EMAIL_UNSUB_PAGE_TITLE','ko','이메일 설정'),
  ('EMAIL_UNSUB_PAGE_TITLE','zh','电子邮件设置'),
  ('EMAIL_UNSUB_PAGE_TITLE','ru','Настройки писем'),
  ('EMAIL_UNSUB_BAD_TITLE','en','This link is not valid'),
  ('EMAIL_UNSUB_BAD_TITLE','ko','이 링크는 유효하지 않습니다'),
  ('EMAIL_UNSUB_BAD_TITLE','zh','此链接无效'),
  ('EMAIL_UNSUB_BAD_TITLE','ru','Эта ссылка недействительна'),
  ('EMAIL_UNSUB_BAD_BODY','en','Open the link in our email again, or turn product emails off in {settings}.'),
  ('EMAIL_UNSUB_BAD_BODY','ko','이메일의 링크를 다시 열거나, {settings}에서 제품 이메일을 끄세요.'),
  ('EMAIL_UNSUB_BAD_BODY','zh','请重新打开我们邮件中的链接，或在{settings}中关闭产品邮件。'),
  ('EMAIL_UNSUB_BAD_BODY','ru','Откройте ссылку из нашего письма ещё раз или отключите письма о продукте в разделе {settings}.'),
  ('EMAIL_UNSUB_SETTINGS_LINK','en','Settings'),
  ('EMAIL_UNSUB_SETTINGS_LINK','ko','설정'),
  ('EMAIL_UNSUB_SETTINGS_LINK','zh','设置'),
  ('EMAIL_UNSUB_SETTINGS_LINK','ru','Настройки'),
  ('EMAIL_UNSUB_ASK_TITLE','en','Unsubscribe from product emails?'),
  ('EMAIL_UNSUB_ASK_TITLE','ko','제품 이메일 수신을 해지할까요?'),
  ('EMAIL_UNSUB_ASK_TITLE','zh','要退订产品邮件吗？'),
  ('EMAIL_UNSUB_ASK_TITLE','ru','Отписаться от писем о продукте?'),
  ('EMAIL_UNSUB_ASK_BODY','en','You will stop getting our welcome and trial emails. Emails about your payment or account are still sent.'),
  ('EMAIL_UNSUB_ASK_BODY','ko','환영 이메일과 체험판 이메일을 더 이상 받지 않습니다. 결제나 계정에 관한 이메일은 계속 발송됩니다.'),
  ('EMAIL_UNSUB_ASK_BODY','zh','您将不再收到我们的欢迎邮件和试用邮件。有关付款或账户的邮件仍会发送。'),
  ('EMAIL_UNSUB_ASK_BODY','ru','Вы перестанете получать приветственные письма и письма о пробном периоде. Письма об оплате и аккаунте по-прежнему будут приходить.'),
  ('EMAIL_UNSUB_BUTTON','en','Unsubscribe'),
  ('EMAIL_UNSUB_BUTTON','ko','수신 해지'),
  ('EMAIL_UNSUB_BUTTON','zh','退订'),
  ('EMAIL_UNSUB_BUTTON','ru','Отписаться'),
  ('EMAIL_UNSUB_BUTTON_AGAIN','en','Subscribe again'),
  ('EMAIL_UNSUB_BUTTON_AGAIN','ko','다시 구독'),
  ('EMAIL_UNSUB_BUTTON_AGAIN','zh','重新订阅'),
  ('EMAIL_UNSUB_BUTTON_AGAIN','ru','Подписаться снова'),
  ('EMAIL_UNSUB_TOO_MANY_TITLE','en','Too many tries'),
  ('EMAIL_UNSUB_TOO_MANY_TITLE','ko','시도가 너무 많습니다'),
  ('EMAIL_UNSUB_TOO_MANY_TITLE','zh','尝试次数过多'),
  ('EMAIL_UNSUB_TOO_MANY_TITLE','ru','Слишком много попыток'),
  ('EMAIL_UNSUB_TOO_MANY_BODY','en','Press the button again in a minute.'),
  ('EMAIL_UNSUB_TOO_MANY_BODY','ko','1분 후에 버튼을 다시 누르세요.'),
  ('EMAIL_UNSUB_TOO_MANY_BODY','zh','请一分钟后再按一次按钮。'),
  ('EMAIL_UNSUB_TOO_MANY_BODY','ru','Нажмите кнопку ещё раз через минуту.'),
  ('EMAIL_UNSUB_FAILED_TITLE','en','We could not save that'),
  ('EMAIL_UNSUB_FAILED_TITLE','ko','저장하지 못했습니다'),
  ('EMAIL_UNSUB_FAILED_TITLE','zh','我们无法保存此设置'),
  ('EMAIL_UNSUB_FAILED_TITLE','ru','Не удалось сохранить'),
  ('EMAIL_UNSUB_FAILED_BODY','en','Your choice has not changed.'),
  ('EMAIL_UNSUB_FAILED_BODY','ko','선택은 바뀌지 않았습니다.'),
  ('EMAIL_UNSUB_FAILED_BODY','zh','您的选择没有改变。'),
  ('EMAIL_UNSUB_FAILED_BODY','ru','Ваш выбор не изменился.'),
  ('EMAIL_UNSUB_AGAIN_TITLE','en','You are subscribed again'),
  ('EMAIL_UNSUB_AGAIN_TITLE','ko','다시 구독되었습니다'),
  ('EMAIL_UNSUB_AGAIN_TITLE','zh','您已重新订阅'),
  ('EMAIL_UNSUB_AGAIN_TITLE','ru','Вы снова подписаны'),
  ('EMAIL_UNSUB_AGAIN_BODY','en','You will get our product emails.'),
  ('EMAIL_UNSUB_AGAIN_BODY','ko','제품 이메일을 받게 됩니다.'),
  ('EMAIL_UNSUB_AGAIN_BODY','zh','您将收到我们的产品邮件。'),
  ('EMAIL_UNSUB_AGAIN_BODY','ru','Вы будете получать письма о продукте.'),
  ('EMAIL_UNSUB_DONE_TITLE','en','You are unsubscribed'),
  ('EMAIL_UNSUB_DONE_TITLE','ko','수신이 해지되었습니다'),
  ('EMAIL_UNSUB_DONE_TITLE','zh','您已退订'),
  ('EMAIL_UNSUB_DONE_TITLE','ru','Вы отписаны'),
  ('EMAIL_UNSUB_DONE_BODY','en','You will not get our product emails. Emails about your payment or account are still sent.'),
  ('EMAIL_UNSUB_DONE_BODY','ko','제품 이메일은 더 이상 받지 않습니다. 결제나 계정에 관한 이메일은 계속 발송됩니다.'),
  ('EMAIL_UNSUB_DONE_BODY','zh','您将不再收到我们的产品邮件。有关付款或账户的邮件仍会发送。'),
  ('EMAIL_UNSUB_DONE_BODY','ru','Вы больше не будете получать письма о продукте. Письма об оплате и аккаунте по-прежнему будут приходить.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('EMAIL_UNSUB_PAGE_TITLE','en','Email preferences'),
  ('EMAIL_UNSUB_PAGE_TITLE','ko','이메일 설정'),
  ('EMAIL_UNSUB_PAGE_TITLE','zh','电子邮件设置'),
  ('EMAIL_UNSUB_PAGE_TITLE','ru','Настройки писем'),
  ('EMAIL_UNSUB_BAD_TITLE','en','This link is not valid'),
  ('EMAIL_UNSUB_BAD_TITLE','ko','이 링크는 유효하지 않습니다'),
  ('EMAIL_UNSUB_BAD_TITLE','zh','此链接无效'),
  ('EMAIL_UNSUB_BAD_TITLE','ru','Эта ссылка недействительна'),
  ('EMAIL_UNSUB_BAD_BODY','en','Open the link in our email again, or turn product emails off in {settings}.'),
  ('EMAIL_UNSUB_BAD_BODY','ko','이메일의 링크를 다시 열거나, {settings}에서 제품 이메일을 끄세요.'),
  ('EMAIL_UNSUB_BAD_BODY','zh','请重新打开我们邮件中的链接，或在{settings}中关闭产品邮件。'),
  ('EMAIL_UNSUB_BAD_BODY','ru','Откройте ссылку из нашего письма ещё раз или отключите письма о продукте в разделе {settings}.'),
  ('EMAIL_UNSUB_SETTINGS_LINK','en','Settings'),
  ('EMAIL_UNSUB_SETTINGS_LINK','ko','설정'),
  ('EMAIL_UNSUB_SETTINGS_LINK','zh','设置'),
  ('EMAIL_UNSUB_SETTINGS_LINK','ru','Настройки'),
  ('EMAIL_UNSUB_ASK_TITLE','en','Unsubscribe from product emails?'),
  ('EMAIL_UNSUB_ASK_TITLE','ko','제품 이메일 수신을 해지할까요?'),
  ('EMAIL_UNSUB_ASK_TITLE','zh','要退订产品邮件吗？'),
  ('EMAIL_UNSUB_ASK_TITLE','ru','Отписаться от писем о продукте?'),
  ('EMAIL_UNSUB_ASK_BODY','en','You will stop getting our welcome and trial emails. Emails about your payment or account are still sent.'),
  ('EMAIL_UNSUB_ASK_BODY','ko','환영 이메일과 체험판 이메일을 더 이상 받지 않습니다. 결제나 계정에 관한 이메일은 계속 발송됩니다.'),
  ('EMAIL_UNSUB_ASK_BODY','zh','您将不再收到我们的欢迎邮件和试用邮件。有关付款或账户的邮件仍会发送。'),
  ('EMAIL_UNSUB_ASK_BODY','ru','Вы перестанете получать приветственные письма и письма о пробном периоде. Письма об оплате и аккаунте по-прежнему будут приходить.'),
  ('EMAIL_UNSUB_BUTTON','en','Unsubscribe'),
  ('EMAIL_UNSUB_BUTTON','ko','수신 해지'),
  ('EMAIL_UNSUB_BUTTON','zh','退订'),
  ('EMAIL_UNSUB_BUTTON','ru','Отписаться'),
  ('EMAIL_UNSUB_BUTTON_AGAIN','en','Subscribe again'),
  ('EMAIL_UNSUB_BUTTON_AGAIN','ko','다시 구독'),
  ('EMAIL_UNSUB_BUTTON_AGAIN','zh','重新订阅'),
  ('EMAIL_UNSUB_BUTTON_AGAIN','ru','Подписаться снова'),
  ('EMAIL_UNSUB_TOO_MANY_TITLE','en','Too many tries'),
  ('EMAIL_UNSUB_TOO_MANY_TITLE','ko','시도가 너무 많습니다'),
  ('EMAIL_UNSUB_TOO_MANY_TITLE','zh','尝试次数过多'),
  ('EMAIL_UNSUB_TOO_MANY_TITLE','ru','Слишком много попыток'),
  ('EMAIL_UNSUB_TOO_MANY_BODY','en','Press the button again in a minute.'),
  ('EMAIL_UNSUB_TOO_MANY_BODY','ko','1분 후에 버튼을 다시 누르세요.'),
  ('EMAIL_UNSUB_TOO_MANY_BODY','zh','请一分钟后再按一次按钮。'),
  ('EMAIL_UNSUB_TOO_MANY_BODY','ru','Нажмите кнопку ещё раз через минуту.'),
  ('EMAIL_UNSUB_FAILED_TITLE','en','We could not save that'),
  ('EMAIL_UNSUB_FAILED_TITLE','ko','저장하지 못했습니다'),
  ('EMAIL_UNSUB_FAILED_TITLE','zh','我们无法保存此设置'),
  ('EMAIL_UNSUB_FAILED_TITLE','ru','Не удалось сохранить'),
  ('EMAIL_UNSUB_FAILED_BODY','en','Your choice has not changed.'),
  ('EMAIL_UNSUB_FAILED_BODY','ko','선택은 바뀌지 않았습니다.'),
  ('EMAIL_UNSUB_FAILED_BODY','zh','您的选择没有改变。'),
  ('EMAIL_UNSUB_FAILED_BODY','ru','Ваш выбор не изменился.'),
  ('EMAIL_UNSUB_AGAIN_TITLE','en','You are subscribed again'),
  ('EMAIL_UNSUB_AGAIN_TITLE','ko','다시 구독되었습니다'),
  ('EMAIL_UNSUB_AGAIN_TITLE','zh','您已重新订阅'),
  ('EMAIL_UNSUB_AGAIN_TITLE','ru','Вы снова подписаны'),
  ('EMAIL_UNSUB_AGAIN_BODY','en','You will get our product emails.'),
  ('EMAIL_UNSUB_AGAIN_BODY','ko','제품 이메일을 받게 됩니다.'),
  ('EMAIL_UNSUB_AGAIN_BODY','zh','您将收到我们的产品邮件。'),
  ('EMAIL_UNSUB_AGAIN_BODY','ru','Вы будете получать письма о продукте.'),
  ('EMAIL_UNSUB_DONE_TITLE','en','You are unsubscribed'),
  ('EMAIL_UNSUB_DONE_TITLE','ko','수신이 해지되었습니다'),
  ('EMAIL_UNSUB_DONE_TITLE','zh','您已退订'),
  ('EMAIL_UNSUB_DONE_TITLE','ru','Вы отписаны'),
  ('EMAIL_UNSUB_DONE_BODY','en','You will not get our product emails. Emails about your payment or account are still sent.'),
  ('EMAIL_UNSUB_DONE_BODY','ko','제품 이메일은 더 이상 받지 않습니다. 결제나 계정에 관한 이메일은 계속 발송됩니다.'),
  ('EMAIL_UNSUB_DONE_BODY','zh','您将不再收到我们的产品邮件。有关付款或账户的邮件仍会发送。'),
  ('EMAIL_UNSUB_DONE_BODY','ru','Вы больше не будете получать письма о продукте. Письма об оплате и аккаунте по-прежнему будут приходить.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
