-- NOT PART OF RELEASE v2026.12.25: it belongs to the new prices (feature/new-prices, #1630) and is not on dev; do not run it with this release.
-- RUN ORDER: AFTER the deploy of the new prices, as soon as the new version answers (/api/version). It rewrites keys the live site reads: run
-- before that deploy, today's FAQ would show {seats} and {fm} and the old page would say $29 while its checkout charges $49. Its partner
-- 20261225m runs BEFORE the deploy.
-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- No old price in any label any more (#1630, PM's site check): the six keys that still said $49, $490 or $20 in en, ko, zh, ru and ar (read on
-- the dev database, 25 Dec 2026) are rewritten: FAQ_Q_PRO_PRICE_A becomes a template filled from lib/pricing.ts, the price keys no page reads any
-- more get the standard price or '-', the old buttons say Get Pro, and the two-week
-- suffix and the weekly crypto note ("$10 every week") become '-'. And TERMS_SECTION_SUBSCRIPTIONS_BODY gets the wording PM approved on
-- 25 Dec 2026 (en, ko, zh, ru; AI-drafted translations): it names the founding price, so it goes live only with it. Upserts only.
-- md5(value) per row:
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
--   TERMS_SECTION_SUBSCRIPTIONS_BODY en b9a9c295bbc940ba601128900d08d7e8
--   TERMS_SECTION_SUBSCRIPTIONS_BODY ko 350093b6e337e66bc7d273c3e0e4ce27
--   TERMS_SECTION_SUBSCRIPTIONS_BODY zh e40a046db51804ab9a8064a0fa539cce
--   TERMS_SECTION_SUBSCRIPTIONS_BODY ru 4edf72ed159ce6c5c83c1d8dc84c46bf
--   UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA en 6e014cc579178edc9a580ceee5c8df97
--   UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA ko 003967c49d5bb9dbc9a24db1f172000a
--   UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA zh 829f95d0141c637295fcccbd549d9b78
--   UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA ru 648ed2857f84a95b02f6033e53083691
--   UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA ar 39ad8b5e19067b62888048571a0ae142
--   UPGRADE_PRICE_SUFFIX_FORTNIGHTLY en 336d5ebc5436534e61d16e63ddfca327
--   UPGRADE_PRICE_SUFFIX_FORTNIGHTLY ko 336d5ebc5436534e61d16e63ddfca327
--   UPGRADE_PRICE_SUFFIX_FORTNIGHTLY zh 336d5ebc5436534e61d16e63ddfca327
--   UPGRADE_PRICE_SUFFIX_FORTNIGHTLY ru 336d5ebc5436534e61d16e63ddfca327
--   UPGRADE_PRICE_SUFFIX_FORTNIGHTLY ar 336d5ebc5436534e61d16e63ddfca327
--   UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE en 336d5ebc5436534e61d16e63ddfca327
--   UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE ko 336d5ebc5436534e61d16e63ddfca327
--   UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE zh 336d5ebc5436534e61d16e63ddfca327
--   UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE ru 336d5ebc5436534e61d16e63ddfca327
--   UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE ar 336d5ebc5436534e61d16e63ddfca327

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
  ('UPGRADE_CHECKOUT_BUTTON_CTA2','ar','احصل على Pro'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','en','LiquidityHQ offers a free tier and a paid tier, LiquidityHQ Pro. Pro is available as a monthly or annual subscription. Current prices are shown on the upgrade page before you pay, and the price you see at checkout is the price you are charged. Prices are in US dollars. The first 50 paying members get a founding price and keep it for as long as their subscription continues without a break, including when they switch between monthly and annual. If a founding subscription ends, the founding price ends with it. For everyone else, we may change prices for future billing periods, and we will tell you before a change affects you. A price change never applies to a period you have already paid for. The free tier is provided as-is and may change or be withdrawn.'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','ko','LiquidityHQ는 무료 등급과 유료 등급인 LiquidityHQ Pro를 제공합니다. Pro는 월간 또는 연간 구독으로 이용할 수 있습니다. 현재 가격은 결제 전에 업그레이드 페이지에 표시되며, 결제 화면에 보이는 가격이 청구되는 가격입니다. 가격은 미국 달러 기준입니다. 처음 50명의 유료 회원은 창립 가격을 받으며, 구독이 중단 없이 계속되는 동안(월간과 연간 사이를 전환하는 경우 포함) 그 가격을 유지합니다. 창립 구독이 종료되면 창립 가격도 함께 종료됩니다. 그 외의 모든 회원에 대해서는 향후 결제 기간의 가격을 변경할 수 있으며, 변경이 적용되기 전에 알려드립니다. 가격 변경은 이미 결제한 기간에는 적용되지 않습니다. 무료 등급은 있는 그대로 제공되며 변경되거나 중단될 수 있습니다.'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','zh','LiquidityHQ 提供免费等级和付费等级 LiquidityHQ Pro。Pro 提供按月或按年订阅。当前价格会在您付款前显示在升级页面上,您在结账时看到的价格就是您被收取的价格。价格以美元计。前 50 名付费会员享有创始价格,只要其订阅不间断地持续(包括在按月和按年之间切换),就可一直保持该价格。创始订阅一旦结束,创始价格也随之结束。对于其他所有人,我们可能会更改未来计费周期的价格,并会在更改影响您之前通知您。价格变更绝不适用于您已付款的周期。免费等级按现状提供,可能会更改或撤回。'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','ru','LiquidityHQ предлагает бесплатный уровень и платный уровень — LiquidityHQ Pro. Pro доступен как ежемесячная или годовая подписка. Текущие цены показаны на странице улучшения до оплаты, и цена, которую вы видите при оформлении, — это цена, которая с вас списывается. Цены указаны в долларах США. Первые 50 платных участников получают цену основателя и сохраняют её, пока их подписка продолжается без перерыва, в том числе при переходе между ежемесячной и годовой подпиской. Если подписка основателя заканчивается, цена основателя заканчивается вместе с ней. Для всех остальных мы можем изменить цены на будущие расчётные периоды и сообщим вам до того, как изменение вас коснётся. Изменение цены никогда не применяется к уже оплаченному периоду. Бесплатный уровень предоставляется как есть и может быть изменён или отменён.'),
  ('UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA','en','Get Pro'),
  ('UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA','ko','Pro 시작'),
  ('UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA','zh','获取 Pro'),
  ('UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA','ru','Получить Pro'),
  ('UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA','ar','احصل على Pro'),
  ('UPGRADE_PRICE_SUFFIX_FORTNIGHTLY','en','-'),
  ('UPGRADE_PRICE_SUFFIX_FORTNIGHTLY','ko','-'),
  ('UPGRADE_PRICE_SUFFIX_FORTNIGHTLY','zh','-'),
  ('UPGRADE_PRICE_SUFFIX_FORTNIGHTLY','ru','-'),
  ('UPGRADE_PRICE_SUFFIX_FORTNIGHTLY','ar','-'),
  ('UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE','en','-'),
  ('UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE','ko','-'),
  ('UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE','zh','-'),
  ('UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE','ru','-'),
  ('UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE','ar','-')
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
  ('UPGRADE_CHECKOUT_BUTTON_CTA2','ar','احصل على Pro'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','en','LiquidityHQ offers a free tier and a paid tier, LiquidityHQ Pro. Pro is available as a monthly or annual subscription. Current prices are shown on the upgrade page before you pay, and the price you see at checkout is the price you are charged. Prices are in US dollars. The first 50 paying members get a founding price and keep it for as long as their subscription continues without a break, including when they switch between monthly and annual. If a founding subscription ends, the founding price ends with it. For everyone else, we may change prices for future billing periods, and we will tell you before a change affects you. A price change never applies to a period you have already paid for. The free tier is provided as-is and may change or be withdrawn.'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','ko','LiquidityHQ는 무료 등급과 유료 등급인 LiquidityHQ Pro를 제공합니다. Pro는 월간 또는 연간 구독으로 이용할 수 있습니다. 현재 가격은 결제 전에 업그레이드 페이지에 표시되며, 결제 화면에 보이는 가격이 청구되는 가격입니다. 가격은 미국 달러 기준입니다. 처음 50명의 유료 회원은 창립 가격을 받으며, 구독이 중단 없이 계속되는 동안(월간과 연간 사이를 전환하는 경우 포함) 그 가격을 유지합니다. 창립 구독이 종료되면 창립 가격도 함께 종료됩니다. 그 외의 모든 회원에 대해서는 향후 결제 기간의 가격을 변경할 수 있으며, 변경이 적용되기 전에 알려드립니다. 가격 변경은 이미 결제한 기간에는 적용되지 않습니다. 무료 등급은 있는 그대로 제공되며 변경되거나 중단될 수 있습니다.'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','zh','LiquidityHQ 提供免费等级和付费等级 LiquidityHQ Pro。Pro 提供按月或按年订阅。当前价格会在您付款前显示在升级页面上,您在结账时看到的价格就是您被收取的价格。价格以美元计。前 50 名付费会员享有创始价格,只要其订阅不间断地持续(包括在按月和按年之间切换),就可一直保持该价格。创始订阅一旦结束,创始价格也随之结束。对于其他所有人,我们可能会更改未来计费周期的价格,并会在更改影响您之前通知您。价格变更绝不适用于您已付款的周期。免费等级按现状提供,可能会更改或撤回。'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','ru','LiquidityHQ предлагает бесплатный уровень и платный уровень — LiquidityHQ Pro. Pro доступен как ежемесячная или годовая подписка. Текущие цены показаны на странице улучшения до оплаты, и цена, которую вы видите при оформлении, — это цена, которая с вас списывается. Цены указаны в долларах США. Первые 50 платных участников получают цену основателя и сохраняют её, пока их подписка продолжается без перерыва, в том числе при переходе между ежемесячной и годовой подпиской. Если подписка основателя заканчивается, цена основателя заканчивается вместе с ней. Для всех остальных мы можем изменить цены на будущие расчётные периоды и сообщим вам до того, как изменение вас коснётся. Изменение цены никогда не применяется к уже оплаченному периоду. Бесплатный уровень предоставляется как есть и может быть изменён или отменён.'),
  ('UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA','en','Get Pro'),
  ('UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA','ko','Pro 시작'),
  ('UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA','zh','获取 Pro'),
  ('UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA','ru','Получить Pro'),
  ('UPGRADE_FORTNIGHTLY_CHECKOUT_BUTTON_CTA','ar','احصل على Pro'),
  ('UPGRADE_PRICE_SUFFIX_FORTNIGHTLY','en','-'),
  ('UPGRADE_PRICE_SUFFIX_FORTNIGHTLY','ko','-'),
  ('UPGRADE_PRICE_SUFFIX_FORTNIGHTLY','zh','-'),
  ('UPGRADE_PRICE_SUFFIX_FORTNIGHTLY','ru','-'),
  ('UPGRADE_PRICE_SUFFIX_FORTNIGHTLY','ar','-'),
  ('UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE','en','-'),
  ('UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE','ko','-'),
  ('UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE','zh','-'),
  ('UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE','ru','-'),
  ('UPGRADE_METHOD_CRYPTO_WEEKLY_NOTE','ar','-')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
