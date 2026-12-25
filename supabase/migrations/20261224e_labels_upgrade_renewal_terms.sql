-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PART 2 OF 2 OF THE UPGRADE PAGE WORDS: NEEDS THE NEW UPGRADE CODE (apply before or with its deploy, not alone; PM 2026-12-24). A renewal sentence before the pay form that names the price and period of the chosen plan (3 NEW keys, used only by the new page code) and the Whop email sentence without its cancel sentence (the renewal sentence says it instead: on today's code the cancel words would just vanish). The earlier held file 20261208j carries the old English email sentence; this later file wins once both ran. Part 1 is 20261224d.
-- ORDER ON PROD (PM, release review 2026-12-25): apply the 15 renewal rows (UPGRADE_RENEWAL_NOTE_MONTHLY, _ANNUAL, _FORTNIGHTLY) BEFORE the deploy, and the 5 UPGRADE_WHOP_EMAIL_SENTENCE rows right AFTER it. Those 5 leave out the cancel words, which only the new page says (in its renewal sentence), so applied early they would leave the page that is still live without its cancel sentence for some minutes.
-- ko, zh, ru and ar are AI-drafted from each language's existing lines for these keys. md5(value) per row, for the check after applying:
--   UPGRADE_WHOP_EMAIL_SENTENCE        en df4680d4220187873f34b1a3f636983a
--   UPGRADE_WHOP_EMAIL_SENTENCE        ko ec35780f12e7ae393f36dba209f7fef3
--   UPGRADE_WHOP_EMAIL_SENTENCE        zh 8c5c4aad3edc38f193e5204385c4e61f
--   UPGRADE_WHOP_EMAIL_SENTENCE        ru 2cc20cde9f45631b2a102b8acf015acd
--   UPGRADE_WHOP_EMAIL_SENTENCE        ar 838c861a759b471381f5e2837eb02aa2
--   UPGRADE_RENEWAL_NOTE_MONTHLY       en a62daf7c3ea0a862ae5a79fb56b3f943
--   UPGRADE_RENEWAL_NOTE_MONTHLY       ko 34435392ac3d087fb61f0b9c5f8d35f6
--   UPGRADE_RENEWAL_NOTE_MONTHLY       zh 803d30fe01944a8e60b60b4aa5d3c3bd
--   UPGRADE_RENEWAL_NOTE_MONTHLY       ru 14bece5dd31503df1e358ec8d21ee252
--   UPGRADE_RENEWAL_NOTE_MONTHLY       ar 485f169456bda97bfd70279032033538
--   UPGRADE_RENEWAL_NOTE_ANNUAL        en 28d8398c4f029530e5f9f7d4b51e469b
--   UPGRADE_RENEWAL_NOTE_ANNUAL        ko cba420906945776fc080bbc2faae06cf
--   UPGRADE_RENEWAL_NOTE_ANNUAL        zh d944383974527fd0dde1610dedffa6d1
--   UPGRADE_RENEWAL_NOTE_ANNUAL        ru 3e3e641e42d1f05624bfe7362cdb1495
--   UPGRADE_RENEWAL_NOTE_ANNUAL        ar f22582803c2362b0ddf96d005b24d2cb
--   UPGRADE_RENEWAL_NOTE_FORTNIGHTLY   en eb6261b6a09b8a80ecc2840a9904a40c
--   UPGRADE_RENEWAL_NOTE_FORTNIGHTLY   ko b3ea7ed5ea6718901f3a0d7a5ffa9d9b
--   UPGRADE_RENEWAL_NOTE_FORTNIGHTLY   zh 2cfdcdf69041770d70f5a52680778580
--   UPGRADE_RENEWAL_NOTE_FORTNIGHTLY   ru 050901f2419422e795720a7d781dc490
--   UPGRADE_RENEWAL_NOTE_FORTNIGHTLY   ar 99d13b341a2fdda492b685d1e219e7f6

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('UPGRADE_WHOP_EMAIL_SENTENCE','en','You''ll pay as {email}: Pro unlocks automatically, and Whop uses this email for receipts.'),
  ('UPGRADE_WHOP_EMAIL_SENTENCE','ko','{email}(으)로 결제됩니다. Pro는 자동으로 활성화되며, Whop은 이 이메일로 영수증을 보냅니다.'),
  ('UPGRADE_WHOP_EMAIL_SENTENCE','zh','您将以 {email} 付款：Pro 会自动开通，Whop 使用此邮箱发送收据。'),
  ('UPGRADE_WHOP_EMAIL_SENTENCE','ru','Вы платите как {email}: Pro включится автоматически, а Whop использует этот адрес для чеков.'),
  ('UPGRADE_WHOP_EMAIL_SENTENCE','ar','ستدفع بهذا البريد {email}: يتم تفعيل Pro تلقائيًا، وتستخدم Whop هذا البريد للإيصالات.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','en','Renews at {price} every month until you cancel in Settings. You keep Pro until the paid time ends.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','ko','설정에서 해지하기 전까지 매월 {price}에 갱신됩니다. 결제한 기간이 끝날 때까지 Pro를 이용할 수 있습니다.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','zh','在您于“设置”中取消之前，每月以 {price} 续订。已付费的时间结束前，您仍可使用 Pro。'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','ru','Продлевается за {price} каждый месяц, пока вы не отмените подписку в настройках. Pro сохраняется до конца оплаченного срока.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','ar','يتجدد بسعر {price} كل شهر حتى تلغي الاشتراك من الإعدادات. يبقى Pro لديك حتى ينتهي الوقت المدفوع.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','en','Renews at {price} every year until you cancel in Settings. You keep Pro until the paid time ends.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','ko','설정에서 해지하기 전까지 매년 {price}에 갱신됩니다. 결제한 기간이 끝날 때까지 Pro를 이용할 수 있습니다.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','zh','在您于“设置”中取消之前，每年以 {price} 续订。已付费的时间结束前，您仍可使用 Pro。'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','ru','Продлевается за {price} каждый год, пока вы не отмените подписку в настройках. Pro сохраняется до конца оплаченного срока.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','ar','يتجدد بسعر {price} كل سنة حتى تلغي الاشتراك من الإعدادات. يبقى Pro لديك حتى ينتهي الوقت المدفوع.'),
  ('UPGRADE_RENEWAL_NOTE_FORTNIGHTLY','en','Renews at {price} every 2 weeks until you cancel in Settings. You keep Pro until the paid time ends.'),
  ('UPGRADE_RENEWAL_NOTE_FORTNIGHTLY','ko','설정에서 해지하기 전까지 2주마다 {price}에 갱신됩니다. 결제한 기간이 끝날 때까지 Pro를 이용할 수 있습니다.'),
  ('UPGRADE_RENEWAL_NOTE_FORTNIGHTLY','zh','在您于“设置”中取消之前，每 2 周以 {price} 续订。已付费的时间结束前，您仍可使用 Pro。'),
  ('UPGRADE_RENEWAL_NOTE_FORTNIGHTLY','ru','Продлевается за {price} каждые 2 недели, пока вы не отмените подписку в настройках. Pro сохраняется до конца оплаченного срока.'),
  ('UPGRADE_RENEWAL_NOTE_FORTNIGHTLY','ar','يتجدد بسعر {price} كل أسبوعين حتى تلغي الاشتراك من الإعدادات. يبقى Pro لديك حتى ينتهي الوقت المدفوع.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('UPGRADE_WHOP_EMAIL_SENTENCE','en','You''ll pay as {email}: Pro unlocks automatically, and Whop uses this email for receipts.'),
  ('UPGRADE_WHOP_EMAIL_SENTENCE','ko','{email}(으)로 결제됩니다. Pro는 자동으로 활성화되며, Whop은 이 이메일로 영수증을 보냅니다.'),
  ('UPGRADE_WHOP_EMAIL_SENTENCE','zh','您将以 {email} 付款：Pro 会自动开通，Whop 使用此邮箱发送收据。'),
  ('UPGRADE_WHOP_EMAIL_SENTENCE','ru','Вы платите как {email}: Pro включится автоматически, а Whop использует этот адрес для чеков.'),
  ('UPGRADE_WHOP_EMAIL_SENTENCE','ar','ستدفع بهذا البريد {email}: يتم تفعيل Pro تلقائيًا، وتستخدم Whop هذا البريد للإيصالات.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','en','Renews at {price} every month until you cancel in Settings. You keep Pro until the paid time ends.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','ko','설정에서 해지하기 전까지 매월 {price}에 갱신됩니다. 결제한 기간이 끝날 때까지 Pro를 이용할 수 있습니다.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','zh','在您于“设置”中取消之前，每月以 {price} 续订。已付费的时间结束前，您仍可使用 Pro。'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','ru','Продлевается за {price} каждый месяц, пока вы не отмените подписку в настройках. Pro сохраняется до конца оплаченного срока.'),
  ('UPGRADE_RENEWAL_NOTE_MONTHLY','ar','يتجدد بسعر {price} كل شهر حتى تلغي الاشتراك من الإعدادات. يبقى Pro لديك حتى ينتهي الوقت المدفوع.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','en','Renews at {price} every year until you cancel in Settings. You keep Pro until the paid time ends.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','ko','설정에서 해지하기 전까지 매년 {price}에 갱신됩니다. 결제한 기간이 끝날 때까지 Pro를 이용할 수 있습니다.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','zh','在您于“设置”中取消之前，每年以 {price} 续订。已付费的时间结束前，您仍可使用 Pro。'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','ru','Продлевается за {price} каждый год, пока вы не отмените подписку в настройках. Pro сохраняется до конца оплаченного срока.'),
  ('UPGRADE_RENEWAL_NOTE_ANNUAL','ar','يتجدد بسعر {price} كل سنة حتى تلغي الاشتراك من الإعدادات. يبقى Pro لديك حتى ينتهي الوقت المدفوع.'),
  ('UPGRADE_RENEWAL_NOTE_FORTNIGHTLY','en','Renews at {price} every 2 weeks until you cancel in Settings. You keep Pro until the paid time ends.'),
  ('UPGRADE_RENEWAL_NOTE_FORTNIGHTLY','ko','설정에서 해지하기 전까지 2주마다 {price}에 갱신됩니다. 결제한 기간이 끝날 때까지 Pro를 이용할 수 있습니다.'),
  ('UPGRADE_RENEWAL_NOTE_FORTNIGHTLY','zh','在您于“设置”中取消之前，每 2 周以 {price} 续订。已付费的时间结束前，您仍可使用 Pro。'),
  ('UPGRADE_RENEWAL_NOTE_FORTNIGHTLY','ru','Продлевается за {price} каждые 2 недели, пока вы не отмените подписку в настройках. Pro сохраняется до конца оплаченного срока.'),
  ('UPGRADE_RENEWAL_NOTE_FORTNIGHTLY','ar','يتجدد بسعر {price} كل أسبوعين حتى تلغي الاشتراك من الإعدادات. يبقى Pro لديك حتى ينتهي الوقت المدفوع.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
