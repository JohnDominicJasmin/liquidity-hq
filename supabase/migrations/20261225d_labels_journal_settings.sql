-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PR 5 (PM's review, 2026-12-25): B7 the six Journal quick-add rule names in ru (they had ko and zh only); J2 the failed 'sign out of all devices' sentence; J5 the
-- expired email-change link sentence on Settings. Non-English rows AI-drafted.
-- md5(value) per row, for the check after applying:
--   TRADE_JOURNAL_RULES_PRESET_LONG_BTC_ETH      ru b356d19e6c0e95f6d01a7161fd89d3c0
--   TRADE_JOURNAL_RULES_PRESET_MAX_20X_LEVERAGE  ru b2d5ff6fb16578707556818590973806
--   TRADE_JOURNAL_RULES_PRESET_ONLY_LONG         ru 2f0aeebf2130cab68e379f12ca7ac5c6
--   TRADE_JOURNAL_RULES_PRESET_SQUEEZE_ONLY      ru f60b99163e66e8d8c4929ca330685f34
--   TRADE_JOURNAL_RULES_PRESET_NY_LONDON         ru d213828b3b7ee9f4bdccd617dff1c834
--   TRADE_JOURNAL_RULES_PRESET_NO_OTHER_SETUP    ru 4fa1f53fa00b9e10f554062b899ce1b8
--   SETTINGS_SIGN_OUT_ALL_FAILED                 en feb14b06a64b244469ef8af4df6e5b61
--   SETTINGS_SIGN_OUT_ALL_FAILED                 ko 9a07739ddd9d232c056f2fe287676723
--   SETTINGS_SIGN_OUT_ALL_FAILED                 zh 2d1b9502900698f7889a5d0fd6900d68
--   SETTINGS_SIGN_OUT_ALL_FAILED                 ru 4128fb23eaac32e5fa8d298a18836e6f
--   SETTINGS_EMAIL_LINK_EXPIRED                  en 90650c0a47a0d02cbd34f76cfd15d4a9
--   SETTINGS_EMAIL_LINK_EXPIRED                  ko d3eb3620a448329ba943936a078c37ce
--   SETTINGS_EMAIL_LINK_EXPIRED                  zh db93afe32f3e1420d650a8ed7990c8dc
--   SETTINGS_EMAIL_LINK_EXPIRED                  ru 914930739d3bfd6f2441e2c2e9a580f7

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('TRADE_JOURNAL_RULES_PRESET_LONG_BTC_ETH','ru','Только лонг BTC/ETH'),
  ('TRADE_JOURNAL_RULES_PRESET_MAX_20X_LEVERAGE','ru','Плечо не выше 20x'),
  ('TRADE_JOURNAL_RULES_PRESET_ONLY_LONG','ru','Только сделки LONG'),
  ('TRADE_JOURNAL_RULES_PRESET_SQUEEZE_ONLY','ru','Только сетапы сквиза'),
  ('TRADE_JOURNAL_RULES_PRESET_NY_LONDON','ru','Только Нью-Йорк или Лондон'),
  ('TRADE_JOURNAL_RULES_PRESET_NO_OTHER_SETUP','ru','Без сетапа «Другое»'),
  ('SETTINGS_SIGN_OUT_ALL_FAILED','en','Could not sign out the other devices. You are still signed in here. Try again.'),
  ('SETTINGS_SIGN_OUT_ALL_FAILED','ko','다른 기기에서 로그아웃하지 못했습니다. 이 기기에서는 계속 로그인되어 있습니다. 다시 시도하세요.'),
  ('SETTINGS_SIGN_OUT_ALL_FAILED','zh','未能退出其他设备。您在此设备上仍保持登录。请重试。'),
  ('SETTINGS_SIGN_OUT_ALL_FAILED','ru','Не удалось выйти на других устройствах. Здесь вы по-прежнему в системе. Попробуйте ещё раз.'),
  ('SETTINGS_EMAIL_LINK_EXPIRED','en','That email link has expired. Your email is unchanged. Send a new link below.'),
  ('SETTINGS_EMAIL_LINK_EXPIRED','ko','이메일 링크가 만료되었습니다. 이메일은 변경되지 않았습니다. 아래에서 새 링크를 보내세요.'),
  ('SETTINGS_EMAIL_LINK_EXPIRED','zh','该邮件链接已过期。您的邮箱未更改。请在下方发送新链接。'),
  ('SETTINGS_EMAIL_LINK_EXPIRED','ru','Срок действия ссылки истёк. Ваш email не изменён. Отправьте новую ссылку ниже.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('TRADE_JOURNAL_RULES_PRESET_LONG_BTC_ETH','ru','Только лонг BTC/ETH'),
  ('TRADE_JOURNAL_RULES_PRESET_MAX_20X_LEVERAGE','ru','Плечо не выше 20x'),
  ('TRADE_JOURNAL_RULES_PRESET_ONLY_LONG','ru','Только сделки LONG'),
  ('TRADE_JOURNAL_RULES_PRESET_SQUEEZE_ONLY','ru','Только сетапы сквиза'),
  ('TRADE_JOURNAL_RULES_PRESET_NY_LONDON','ru','Только Нью-Йорк или Лондон'),
  ('TRADE_JOURNAL_RULES_PRESET_NO_OTHER_SETUP','ru','Без сетапа «Другое»'),
  ('SETTINGS_SIGN_OUT_ALL_FAILED','en','Could not sign out the other devices. You are still signed in here. Try again.'),
  ('SETTINGS_SIGN_OUT_ALL_FAILED','ko','다른 기기에서 로그아웃하지 못했습니다. 이 기기에서는 계속 로그인되어 있습니다. 다시 시도하세요.'),
  ('SETTINGS_SIGN_OUT_ALL_FAILED','zh','未能退出其他设备。您在此设备上仍保持登录。请重试。'),
  ('SETTINGS_SIGN_OUT_ALL_FAILED','ru','Не удалось выйти на других устройствах. Здесь вы по-прежнему в системе. Попробуйте ещё раз.'),
  ('SETTINGS_EMAIL_LINK_EXPIRED','en','That email link has expired. Your email is unchanged. Send a new link below.'),
  ('SETTINGS_EMAIL_LINK_EXPIRED','ko','이메일 링크가 만료되었습니다. 이메일은 변경되지 않았습니다. 아래에서 새 링크를 보내세요.'),
  ('SETTINGS_EMAIL_LINK_EXPIRED','zh','该邮件链接已过期。您的邮箱未更改。请在下方发送新链接。'),
  ('SETTINGS_EMAIL_LINK_EXPIRED','ru','Срок действия ссылки истёк. Ваш email не изменён. Отправьте новую ссылку ниже.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
