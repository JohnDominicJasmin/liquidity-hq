-- NOT PART OF RELEASE v2026.12.25: it belongs to the new prices (feature/new-prices, #1630) and is not on dev; do not run it with this release.
-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- No old price in any label any more (#1630, PM's site check): the six keys that still said $49, $490 or $20 in en, ko, zh, ru and ar (read on the dev
-- database, 25 Dec 2026) are rewritten. FAQ_Q_PRO_PRICE_A becomes a template filled from lib/pricing.ts; the price keys no page reads any more get
-- the standard price, or '-' for the two-week one; the two old buttons say Get Pro. Upserts only. md5(value) per row:
--   FAQ_Q_PRO_PRICE_A en 784994215f15985d2b40e11e7e622d99
--   FAQ_Q_PRO_PRICE_A ko 9474916b495ccbd283786aef658c91ff
--   FAQ_Q_PRO_PRICE_A zh 7720f3ec1641cd443ea8db3a2346ec6d
--   FAQ_Q_PRO_PRICE_A ru 88947429b1cbe96cba0100bfbb9dde3b
--   FAQ_Q_PRO_PRICE_A ar 4069c2b17653963601556291ea3bbd29
--   UPGRADE_PRICE_MONTHLY en 37f2784f61b54e7b4d4dde946e1ff6c0
--   UPGRADE_PRICE_MONTHLY ko 37f2784f61b54e7b4d4dde946e1ff6c0
--   UPGRADE_PRICE_MONTHLY zh 37f2784f61b54e7b4d4dde946e1ff6c0
--   UPGRADE_PRICE_MONTHLY ru 37f2784f61b54e7b4d4dde946e1ff6c0
--   UPGRADE_PRICE_MONTHLY ar 1fc59fef7940b8d3f43b670f1453e1e4
--   UPGRADE_PRICE_ANNUAL en 774d74798a56b5140f4604da627193ee
--   UPGRADE_PRICE_ANNUAL ko 774d74798a56b5140f4604da627193ee
--   UPGRADE_PRICE_ANNUAL zh 774d74798a56b5140f4604da627193ee
--   UPGRADE_PRICE_ANNUAL ru 774d74798a56b5140f4604da627193ee
--   UPGRADE_PRICE_ANNUAL ar 340607c351392eb8f355f4604b6255a0
--   UPGRADE_PRICE_FORTNIGHTLY en 336d5ebc5436534e61d16e63ddfca327
--   UPGRADE_PRICE_FORTNIGHTLY ko 336d5ebc5436534e61d16e63ddfca327
--   UPGRADE_PRICE_FORTNIGHTLY zh 336d5ebc5436534e61d16e63ddfca327
--   UPGRADE_PRICE_FORTNIGHTLY ru 336d5ebc5436534e61d16e63ddfca327
--   UPGRADE_PRICE_FORTNIGHTLY ar 336d5ebc5436534e61d16e63ddfca327
--   UPGRADE_CHECKOUT_BUTTON_CTA en 6e014cc579178edc9a580ceee5c8df97
--   UPGRADE_CHECKOUT_BUTTON_CTA ko 003967c49d5bb9dbc9a24db1f172000a
--   UPGRADE_CHECKOUT_BUTTON_CTA zh 829f95d0141c637295fcccbd549d9b78
--   UPGRADE_CHECKOUT_BUTTON_CTA ru 648ed2857f84a95b02f6033e53083691
--   UPGRADE_CHECKOUT_BUTTON_CTA ar 39ad8b5e19067b62888048571a0ae142
--   UPGRADE_CHECKOUT_BUTTON_CTA2 en 6e014cc579178edc9a580ceee5c8df97
--   UPGRADE_CHECKOUT_BUTTON_CTA2 ko 003967c49d5bb9dbc9a24db1f172000a
--   UPGRADE_CHECKOUT_BUTTON_CTA2 zh 829f95d0141c637295fcccbd549d9b78
--   UPGRADE_CHECKOUT_BUTTON_CTA2 ru 648ed2857f84a95b02f6033e53083691
--   UPGRADE_CHECKOUT_BUTTON_CTA2 ar 39ad8b5e19067b62888048571a0ae142

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('FAQ_Q_PRO_PRICE_A','en','The first {seats} paying members pay {fm} a month or {fa} a year and keep that price for as long as they stay subscribed. After that, Pro is {sm} a month or {sa} a year.'),
  ('FAQ_Q_PRO_PRICE_A','ko','처음 {seats}명의 유료 회원은 월 {fm} 또는 연 {fa}를 내며, 구독을 유지하는 동안 그 가격이 유지됩니다. 그 이후 Pro는 월 {sm} 또는 연 {sa}입니다.'),
  ('FAQ_Q_PRO_PRICE_A','zh','前 {seats} 名付费会员每月支付 {fm} 或每年支付 {fa},只要持续订阅就保持该价格。之后,Pro 为每月 {sm} 或每年 {sa}。'),
  ('FAQ_Q_PRO_PRICE_A','ru','Первые {seats} платных участников платят {fm} в месяц или {fa} в год и сохраняют эту цену, пока остаются подписанными. После этого Pro стоит {sm} в месяц или {sa} в год.'),
  ('FAQ_Q_PRO_PRICE_A','ar','يدفع أول {seats} عضوًا مشتركًا {fm} شهريًا أو {fa} سنويًا، ويحتفظون بهذا السعر طالما استمر اشتراكهم. بعد ذلك، يصبح سعر Pro {sm} شهريًا أو {sa} سنويًا.'),
  ('UPGRADE_PRICE_MONTHLY','en','$29'),
  ('UPGRADE_PRICE_MONTHLY','ko','$29'),
  ('UPGRADE_PRICE_MONTHLY','zh','$29'),
  ('UPGRADE_PRICE_MONTHLY','ru','$29'),
  ('UPGRADE_PRICE_MONTHLY','ar','29$'),
  ('UPGRADE_PRICE_ANNUAL','en','$290'),
  ('UPGRADE_PRICE_ANNUAL','ko','$290'),
  ('UPGRADE_PRICE_ANNUAL','zh','$290'),
  ('UPGRADE_PRICE_ANNUAL','ru','$290'),
  ('UPGRADE_PRICE_ANNUAL','ar','290$'),
  ('UPGRADE_PRICE_FORTNIGHTLY','en','-'),
  ('UPGRADE_PRICE_FORTNIGHTLY','ko','-'),
  ('UPGRADE_PRICE_FORTNIGHTLY','zh','-'),
  ('UPGRADE_PRICE_FORTNIGHTLY','ru','-'),
  ('UPGRADE_PRICE_FORTNIGHTLY','ar','-'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA','en','Get Pro'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA','ko','Pro 시작'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA','zh','获取 Pro'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA','ru','Получить Pro'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA','ar','احصل على Pro'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA2','en','Get Pro'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA2','ko','Pro 시작'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA2','zh','获取 Pro'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA2','ru','Получить Pro'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA2','ar','احصل على Pro')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('FAQ_Q_PRO_PRICE_A','en','The first {seats} paying members pay {fm} a month or {fa} a year and keep that price for as long as they stay subscribed. After that, Pro is {sm} a month or {sa} a year.'),
  ('FAQ_Q_PRO_PRICE_A','ko','처음 {seats}명의 유료 회원은 월 {fm} 또는 연 {fa}를 내며, 구독을 유지하는 동안 그 가격이 유지됩니다. 그 이후 Pro는 월 {sm} 또는 연 {sa}입니다.'),
  ('FAQ_Q_PRO_PRICE_A','zh','前 {seats} 名付费会员每月支付 {fm} 或每年支付 {fa},只要持续订阅就保持该价格。之后,Pro 为每月 {sm} 或每年 {sa}。'),
  ('FAQ_Q_PRO_PRICE_A','ru','Первые {seats} платных участников платят {fm} в месяц или {fa} в год и сохраняют эту цену, пока остаются подписанными. После этого Pro стоит {sm} в месяц или {sa} в год.'),
  ('FAQ_Q_PRO_PRICE_A','ar','يدفع أول {seats} عضوًا مشتركًا {fm} شهريًا أو {fa} سنويًا، ويحتفظون بهذا السعر طالما استمر اشتراكهم. بعد ذلك، يصبح سعر Pro {sm} شهريًا أو {sa} سنويًا.'),
  ('UPGRADE_PRICE_MONTHLY','en','$29'),
  ('UPGRADE_PRICE_MONTHLY','ko','$29'),
  ('UPGRADE_PRICE_MONTHLY','zh','$29'),
  ('UPGRADE_PRICE_MONTHLY','ru','$29'),
  ('UPGRADE_PRICE_MONTHLY','ar','29$'),
  ('UPGRADE_PRICE_ANNUAL','en','$290'),
  ('UPGRADE_PRICE_ANNUAL','ko','$290'),
  ('UPGRADE_PRICE_ANNUAL','zh','$290'),
  ('UPGRADE_PRICE_ANNUAL','ru','$290'),
  ('UPGRADE_PRICE_ANNUAL','ar','290$'),
  ('UPGRADE_PRICE_FORTNIGHTLY','en','-'),
  ('UPGRADE_PRICE_FORTNIGHTLY','ko','-'),
  ('UPGRADE_PRICE_FORTNIGHTLY','zh','-'),
  ('UPGRADE_PRICE_FORTNIGHTLY','ru','-'),
  ('UPGRADE_PRICE_FORTNIGHTLY','ar','-'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA','en','Get Pro'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA','ko','Pro 시작'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA','zh','获取 Pro'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA','ru','Получить Pro'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA','ar','احصل على Pro'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA2','en','Get Pro'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA2','ko','Pro 시작'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA2','zh','获取 Pro'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA2','ru','Получить Pro'),
  ('UPGRADE_CHECKOUT_BUTTON_CTA2','ar','احصل على Pro')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
