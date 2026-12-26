-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- ADDITIVE: the label rows production lacks for the four languages the site offers (compared 2026-12-24 against /api/labels): ko 3 rows (ALERTS_BOT_STATUS_UNAVAILABLE, LOGIN_CAPTCHA_STUCK_GOOGLE, TNAV_WORDMARK2), zh and ru 4 rows each (the same three plus LEARN_CONTENT_RESULTS_COUNT; ko already has that one).
-- The usual upsert (the pin labelMigrationsRelease1117b Y4 requires it): the rows below do not exist in production today (the compared list above), so nothing is overwritten. No English rows: the shipped English default is the text. TNAV_WORDMARK2 is the product name, the same in every language. ko, zh and ru are AI-drafted.
-- NOT written, on purpose: ARENA_PAGE_SUBTITLE (zh and ru lack it, ko has it): no code reads the key any more, the row would never be shown.
-- md5(value) per row, for the check after applying (select locale, key, md5(value) from lhq_labels where key in (...) and locale in ('ko','zh','ru')):
--   ALERTS_BOT_STATUS_UNAVAILABLE  ko d91f655fbca6e2f67728585696563fa3
--   ALERTS_BOT_STATUS_UNAVAILABLE  zh 2fcda308ee4db9662618b241437a1c36
--   ALERTS_BOT_STATUS_UNAVAILABLE  ru 883296bb7e36e49d8731ad0c27e6ce86
--   LOGIN_CAPTCHA_STUCK_GOOGLE     ko 86a61c8e7e259d1276b8913c13b84eac
--   LOGIN_CAPTCHA_STUCK_GOOGLE     zh f11697fd15da461ba48b390403678e2d
--   LOGIN_CAPTCHA_STUCK_GOOGLE     ru 6d0b87e95905a86238c5bd2c55c06afd
--   TNAV_WORDMARK2                 ko ceab99b30ace388d06700a39adb9cb23
--   TNAV_WORDMARK2                 zh ceab99b30ace388d06700a39adb9cb23
--   TNAV_WORDMARK2                 ru ceab99b30ace388d06700a39adb9cb23
--   LEARN_CONTENT_RESULTS_COUNT    zh 63ea1e7d8c08132b6197f0131647b27f
--   LEARN_CONTENT_RESULTS_COUNT    ru 70863f93488186be12fcfc6fc16f9486

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('ALERTS_BOT_STATUS_UNAVAILABLE','ko','텔레그램 상태를 확인할 수 없습니다'),
  ('ALERTS_BOT_STATUS_UNAVAILABLE','zh','Telegram 状态不可用'),
  ('ALERTS_BOT_STATUS_UNAVAILABLE','ru','Статус Telegram недоступен'),
  ('LOGIN_CAPTCHA_STUCK_GOOGLE','ko','위의 Google로 계속하기를 사용할 수도 있습니다. 이 확인이 필요하지 않습니다.'),
  ('LOGIN_CAPTCHA_STUCK_GOOGLE','zh','也可以使用上方的“使用 Google 账号继续”，无需此项验证。'),
  ('LOGIN_CAPTCHA_STUCK_GOOGLE','ru','Можно также нажать «Продолжить через Google» выше: эта проверка не нужна.'),
  ('TNAV_WORDMARK2','ko','LiquidityHQ'),
  ('TNAV_WORDMARK2','zh','LiquidityHQ'),
  ('TNAV_WORDMARK2','ru','LiquidityHQ'),
  ('LEARN_CONTENT_RESULTS_COUNT','zh','共 {total} 个术语，匹配 {count} 个'),
  ('LEARN_CONTENT_RESULTS_COUNT','ru','{count} из {total} терминов')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('ALERTS_BOT_STATUS_UNAVAILABLE','ko','텔레그램 상태를 확인할 수 없습니다'),
  ('ALERTS_BOT_STATUS_UNAVAILABLE','zh','Telegram 状态不可用'),
  ('ALERTS_BOT_STATUS_UNAVAILABLE','ru','Статус Telegram недоступен'),
  ('LOGIN_CAPTCHA_STUCK_GOOGLE','ko','위의 Google로 계속하기를 사용할 수도 있습니다. 이 확인이 필요하지 않습니다.'),
  ('LOGIN_CAPTCHA_STUCK_GOOGLE','zh','也可以使用上方的“使用 Google 账号继续”，无需此项验证。'),
  ('LOGIN_CAPTCHA_STUCK_GOOGLE','ru','Можно также нажать «Продолжить через Google» выше: эта проверка не нужна.'),
  ('TNAV_WORDMARK2','ko','LiquidityHQ'),
  ('TNAV_WORDMARK2','zh','LiquidityHQ'),
  ('TNAV_WORDMARK2','ru','LiquidityHQ'),
  ('LEARN_CONTENT_RESULTS_COUNT','zh','共 {total} 个术语，匹配 {count} 个'),
  ('LEARN_CONTENT_RESULTS_COUNT','ru','{count} из {total} терминов')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
