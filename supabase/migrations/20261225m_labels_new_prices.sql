-- NOT PART OF RELEASE v2026.12.25: it belongs to the new prices (feature/new-prices, #1630) and is not on dev; do not run it with this release.
-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The new prices (#1630): the new /upgrade page (UPGRADE_OFFER_*, UPGRADE_CMP_*), the member's price in Settings (SETTINGS_SUB_PRICE_*) and the Terms
-- wording PM approved on 25 Dec 2026 (TERMS_SECTION_SUBSCRIPTIONS_BODY). en, ko, zh, ru; ko, zh and ru are AI-drafted. Upserts only. md5(value) per row:
--   UPGRADE_OFFER_TITLE en 6e014cc579178edc9a580ceee5c8df97
--   UPGRADE_OFFER_TITLE ko a75b1adc9f9723a1c19575307fc5fb7b
--   UPGRADE_OFFER_TITLE zh 5ee658476f2449e8c294961e4f0a30de
--   UPGRADE_OFFER_TITLE ru 648ed2857f84a95b02f6033e53083691
--   UPGRADE_OFFER_SUB en 44e51498ca4f1731f82c38d101c0ad90
--   UPGRADE_OFFER_SUB ko 744adc3d464fe9026d0ad579d84d11c3
--   UPGRADE_OFFER_SUB zh 04994d80250f60715fa013104bded653
--   UPGRADE_OFFER_SUB ru eb45c430126f48c0765a134f62d52820
--   UPGRADE_OFFER_YEARLY en cf5ea7953dc47105e0eb179dbefaaf46
--   UPGRADE_OFFER_YEARLY ko 427ea7dc752b52fc0721af2fadf42dcf
--   UPGRADE_OFFER_YEARLY zh 1c94852c5d4c76c6431c06efd62ba3ff
--   UPGRADE_OFFER_YEARLY ru 1d52999e54d0fec9aa433e10731dc2d6
--   UPGRADE_OFFER_YEARLY_SAVE en 2241fdef39daa35f3c0be0ab061949e3
--   UPGRADE_OFFER_YEARLY_SAVE ko e944fc5ab75aab5d9da379a320061e61
--   UPGRADE_OFFER_YEARLY_SAVE zh e5eaf902f0028f833b29d3a632880a2a
--   UPGRADE_OFFER_YEARLY_SAVE ru be7af43d0c5c5c1bb3b36b823255fcdb
--   UPGRADE_OFFER_MONTHLY en 9030e39f00132d583da4122532e509e9
--   UPGRADE_OFFER_MONTHLY ko 11c433c7fe884e1c2ecd50b377700262
--   UPGRADE_OFFER_MONTHLY zh e1497103c232abd55b5719fba2e8f84a
--   UPGRADE_OFFER_MONTHLY ru 1a8136fbb7897f823761c048e7cc2d69
--   UPGRADE_OFFER_PER_YEAR en ff6f473ea012ce08527ccd8dcb884863
--   UPGRADE_OFFER_PER_YEAR ko a48398abb479251387717a609e39b2a8
--   UPGRADE_OFFER_PER_YEAR zh 30d6f6ef53c203ce3f2227d039519c47
--   UPGRADE_OFFER_PER_YEAR ru 62dd57af7a2926f37e9cd543f9956ac9
--   UPGRADE_OFFER_PER_MONTH en 427046477925ddf010612a5a17669458
--   UPGRADE_OFFER_PER_MONTH ko 37487655909d2ab2c19a6b22a519f43c
--   UPGRADE_OFFER_PER_MONTH zh 64bbf918c116079394937fd2996cc8e3
--   UPGRADE_OFFER_PER_MONTH ru b979f26442ca973f6966fb0fe8424275
--   UPGRADE_OFFER_CTA_MONTHLY en ca8003eb360b1a27b3b8f33d8cc77193
--   UPGRADE_OFFER_CTA_MONTHLY ko 1a0bb5bab621e11963374ec6fb79c340
--   UPGRADE_OFFER_CTA_MONTHLY zh e686a320dec3cb0378c66aeb3631dc40
--   UPGRADE_OFFER_CTA_MONTHLY ru 5b6165ead52f70a825cc1463217b680a
--   UPGRADE_OFFER_CTA_YEARLY en 7f3081af84eddbcbeb4941f00bf386f9
--   UPGRADE_OFFER_CTA_YEARLY ko 503f5bb9425d3ba56207093e74d90821
--   UPGRADE_OFFER_CTA_YEARLY zh f122df9e0f3948db587aeab9d71e5fcd
--   UPGRADE_OFFER_CTA_YEARLY ru 8eb2a92e08d9faacff6161e6524e2e13
--   UPGRADE_OFFER_FOUNDING_LEAD en 111d0da6ee4ce8b0d9024ba2dd2b60b1
--   UPGRADE_OFFER_FOUNDING_LEAD ko e6cba756bc75e5fa1e7edc63d154a065
--   UPGRADE_OFFER_FOUNDING_LEAD zh 60ea03465d472bd4fe53f295ec9b4be3
--   UPGRADE_OFFER_FOUNDING_LEAD ru aac736521695608fc6d07a39cac265bb
--   UPGRADE_OFFER_PRICE_STAYS en d0124b892ceb6875d5009040fddca536
--   UPGRADE_OFFER_PRICE_STAYS ko 0502c58ee12a8d2cb8169af28c82f3ec
--   UPGRADE_OFFER_PRICE_STAYS zh da30aadc21de07b0b8d800c00ead53da
--   UPGRADE_OFFER_PRICE_STAYS ru ec0ee2ec4b5eb0e76eacc0bc343e7907
--   UPGRADE_OFFER_FOUNDING_AFTER en ac5422e31a622c309bc7c803d9c6f551
--   UPGRADE_OFFER_FOUNDING_AFTER ko 8cead433ba34a8592fcd415811e35413
--   UPGRADE_OFFER_FOUNDING_AFTER zh 72c4f0b60f3ef4a774f92ff12e70f0e7
--   UPGRADE_OFFER_FOUNDING_AFTER ru 6a146d7418fc62a0c94dfac1c96c6009
--   UPGRADE_OFFER_TRUST en a4c7a8877e1cec8ebfcb3f4c0573ace6
--   UPGRADE_OFFER_TRUST ko 345213850dd56b577132b08d80566ae4
--   UPGRADE_OFFER_TRUST zh 5adc0707e91e3429ba6820e2529aaf22
--   UPGRADE_OFFER_TRUST ru 85ce8b29cef7cabfee523d8a59fcbfec
--   UPGRADE_OFFER_PRICES_FAILED en ccfed9bd4dcbd9e46ee8aa1c58a3ed23
--   UPGRADE_OFFER_PRICES_FAILED ko 57e24ddb6e6ed6d5afbd41c72c78cb5b
--   UPGRADE_OFFER_PRICES_FAILED zh 24c2273c317b549114e878abe67e141c
--   UPGRADE_OFFER_PRICES_FAILED ru ee56fa285ba888cf625bdea9882604a4
--   UPGRADE_OFFER_RETRY en f915a95e609bbd517a8a1e7bdcceef37
--   UPGRADE_OFFER_RETRY ko 09c041942e77365f4e30f973c9fa2a2f
--   UPGRADE_OFFER_RETRY zh 132c5cdcceb0f1f17c8c088a42959aa4
--   UPGRADE_OFFER_RETRY ru 60a52bbe9c89a430b1a0a772c20c861d
--   UPGRADE_OFFER_PRICE_CHANGED en 3d26fe58b2ddf66bd80498703bf595b0
--   UPGRADE_OFFER_PRICE_CHANGED ko 03cc2c6c7e48b90f3cc7c9e407051d92
--   UPGRADE_OFFER_PRICE_CHANGED zh 848a9382e82e5a75cebd076d94a64ac5
--   UPGRADE_OFFER_PRICE_CHANGED ru f6c71a26dd7ca6de4233936144cff36b
--   UPGRADE_OFFER_TRY_AGAIN en 39148581ddd14417f03aeab152d6f3f4
--   UPGRADE_OFFER_TRY_AGAIN ko 04b95e6dde4427d112b64f56db919b5a
--   UPGRADE_OFFER_TRY_AGAIN zh b5892e2c366a7fcc5d459a4592db0914
--   UPGRADE_OFFER_TRY_AGAIN ru 8de7c931f0f895d65dcda30ad77da5ca
--   UPGRADE_OFFER_CHART_ALT en 9338d3b602a986f4d0e20469805cbb00
--   UPGRADE_OFFER_CHART_ALT ko ad7215dcf197d52ecd857bf5cb4356e1
--   UPGRADE_OFFER_CHART_ALT zh 12fef499be81af918e4930c249ffc312
--   UPGRADE_OFFER_CHART_ALT ru c48fd3469aac0fe736750d7702136622
--   UPGRADE_CMP_HEAD en 788215738840f3dd44cc910ee70d8e75
--   UPGRADE_CMP_HEAD ko 3344789499bce520e60b65a696ad6983
--   UPGRADE_CMP_HEAD zh 4a3e40a2ec0596f3bffa51e831a34905
--   UPGRADE_CMP_HEAD ru 717e863fdc82dbe28fa8e0985f4bdeac
--   UPGRADE_CMP_FREE en b24ce0cd392a5b0b8dedc66c25213594
--   UPGRADE_CMP_FREE ko 667dd4fcf17117dc8edfd08d7add2638
--   UPGRADE_CMP_FREE zh aa2c9140248b914809d04ec8db4567c6
--   UPGRADE_CMP_FREE ru 6d96fd666927fc73d925d2113fa8053d
--   UPGRADE_CMP_PRO en abd900517e55dce0437dac136a8568d7
--   UPGRADE_CMP_PRO ko abd900517e55dce0437dac136a8568d7
--   UPGRADE_CMP_PRO zh abd900517e55dce0437dac136a8568d7
--   UPGRADE_CMP_PRO ru abd900517e55dce0437dac136a8568d7
--   UPGRADE_CMP_G_SIGNALS en cadd2b2ad06d8a0caee658e3c05e615a
--   UPGRADE_CMP_G_SIGNALS ko 34671cc480826fb585308885fd8b9cb3
--   UPGRADE_CMP_G_SIGNALS zh eaaf95ff2300b84f90fb44073a8e9c27
--   UPGRADE_CMP_G_SIGNALS ru 4aed4034d6dabb1331fcb3ce83dd3566
--   UPGRADE_CMP_G_AI en 5790f7e93f2aca9178beb5d942f2acfd
--   UPGRADE_CMP_G_AI ko 20506dbd73c80eb4bfc1da04b19786cd
--   UPGRADE_CMP_G_AI zh 95901a084c44a8f778f285a21ac15f41
--   UPGRADE_CMP_G_AI ru 8f970b4dd37d6944cdc1bdbb7b27a2ed
--   UPGRADE_CMP_G_ALERTS en df583ae7ba964fd4806b55904da81813
--   UPGRADE_CMP_G_ALERTS ko d3f1b4c44f3a7a3db08f811387d5d72b
--   UPGRADE_CMP_G_ALERTS zh 4b027f3979224227ba69dafa09f4be38
--   UPGRADE_CMP_G_ALERTS ru 24b163d76021debe5350f12fd13f6578
--   UPGRADE_CMP_TIMEFRAMES en ecfc5f38f7281223ce349935875b92f1
--   UPGRADE_CMP_TIMEFRAMES ko 7696466b77c9cbc47c02c7a0d1c37d1f
--   UPGRADE_CMP_TIMEFRAMES zh c5e933be48683a1f2d1773ae2f64b980
--   UPGRADE_CMP_TIMEFRAMES ru 81ff3823c2381d851b39a69bf40c5bec
--   UPGRADE_CMP_STRATEGY en eb6a7f17a28130757a450ff158c4edac
--   UPGRADE_CMP_STRATEGY ko 566b13ad767cafad18aeb175d31b5251
--   UPGRADE_CMP_STRATEGY zh 5ff8b0edb5976f1706f58f5dc02c4a13
--   UPGRADE_CMP_STRATEGY ru 3615773ca952e48166e20db6355b983f
--   UPGRADE_CMP_LEVELS en 2a07b57845b29ba7a5ab529cb6d910eb
--   UPGRADE_CMP_LEVELS ko 77045eb66f130fe557ae977d7da5502f
--   UPGRADE_CMP_LEVELS zh 7fad1b379fb44ccfb486d8b979dffe08
--   UPGRADE_CMP_LEVELS ru 64b34d365ad115b6d9c8d65b95a2a840
--   UPGRADE_CMP_CHANNEL en 423a08dcbd0669a47119ba17702e3139
--   UPGRADE_CMP_CHANNEL ko 4716a58c1780ec70a1bd9dbabbc2c097
--   UPGRADE_CMP_CHANNEL zh 08d8af51add3529e7a7a50fb76888225
--   UPGRADE_CMP_CHANNEL ru c803ec32cab686bc0aff730c7f534e9b
--   UPGRADE_CMP_CONFLUENCE en 2e29ec9d85b7a5728c4a03d7124d1c69
--   UPGRADE_CMP_CONFLUENCE ko 2e29ec9d85b7a5728c4a03d7124d1c69
--   UPGRADE_CMP_CONFLUENCE zh 3a2c908d3f576d9331ba55ddf07bae53
--   UPGRADE_CMP_CONFLUENCE ru 2e29ec9d85b7a5728c4a03d7124d1c69
--   UPGRADE_CMP_QUICK en 4197426efccbae4344f4a21ca0b6b945
--   UPGRADE_CMP_QUICK ko f89b45702d399a96a64f61186e7cd390
--   UPGRADE_CMP_QUICK zh ef0aad9a12028155190e2b549ab91342
--   UPGRADE_CMP_QUICK ru e4b6c9982af8225631c2356f36f3d098
--   UPGRADE_CMP_DEEP en 983fd4b0f41341a63c1231ef41c637b0
--   UPGRADE_CMP_DEEP ko 8352c7b3a9883556bb7c85a1e884065f
--   UPGRADE_CMP_DEEP zh 2d94ad3b19781092a4b71165475e624e
--   UPGRADE_CMP_DEEP ru 83ee6b2b78c00220b22f0468223bf29d
--   UPGRADE_CMP_CHAT en 91659b7c7112a7c697eafa467c37064b
--   UPGRADE_CMP_CHAT ko 21dcc8b39e17fba468ec94f3a38d9682
--   UPGRADE_CMP_CHAT zh 4fab004fb3fea7828597cb8247629cbc
--   UPGRADE_CMP_CHAT ru 363c284d56019dea9412200a37c20815
--   UPGRADE_CMP_SEARCH en 3962e8443bb3ebf810b727703a1c107f
--   UPGRADE_CMP_SEARCH ko 3202c1dc5b4deb2d661600ff587a1d05
--   UPGRADE_CMP_SEARCH zh fa3b9f7c6585fe5cbf1ae1fc6cd093c9
--   UPGRADE_CMP_SEARCH ru 19a755de56e4d00ca52fc2fb0ecf8b6e
--   UPGRADE_CMP_TOOLS en 6a0e8e31ca9f5c84624858e91636b119
--   UPGRADE_CMP_TOOLS ko 2cb7dd3bec1f7888a0bee05635404552
--   UPGRADE_CMP_TOOLS zh e1042f476f5528dd4af8e2ef9e64e3df
--   UPGRADE_CMP_TOOLS ru 38b4c33f51905e9994dd7f17204355b7
--   UPGRADE_CMP_OWN_SETTINGS en 7ca65ff1d265ebd5c441673d2fa76487
--   UPGRADE_CMP_OWN_SETTINGS ko 6dae28d88d0b46e1c241cfda2bdbf604
--   UPGRADE_CMP_OWN_SETTINGS zh 8ce0b4376e2773c0f5ece763face096f
--   UPGRADE_CMP_OWN_SETTINGS ru dbdc4c4b90292e4a0c9c82ffaee8a801
--   UPGRADE_CMP_TELEGRAM en db259d01733a8df62caf0493126a83fa
--   UPGRADE_CMP_TELEGRAM ko 03a619ef990c35ca2a2543b66c87ca73
--   UPGRADE_CMP_TELEGRAM zh 53f65c6a81473bbf42d27ccde52b39b7
--   UPGRADE_CMP_TELEGRAM ru 30cd31a3a83edd4c54ad9812a90d8185
--   UPGRADE_CMP_PRICE_ALERTS en 757bd1aafb1a2fd18b8a6198457c6776
--   UPGRADE_CMP_PRICE_ALERTS ko b04abd51caee7fef04ccdd2536b8e3f4
--   UPGRADE_CMP_PRICE_ALERTS zh 0d9407b0c19a4614fe81b8b40d2de472
--   UPGRADE_CMP_PRICE_ALERTS ru 00a4316dd2ebe1eba2e94e70b22cab87
--   UPGRADE_CMP_YES en 93cba07454f06a4a960172bbd6e2a435
--   UPGRADE_CMP_YES ko d7ebe9244b18eb796825d2fca1d465fd
--   UPGRADE_CMP_YES zh 0a60ac8f02ccd2cf723f927284877851
--   UPGRADE_CMP_YES ru e04af96afe53462f72f39331b209a810
--   UPGRADE_CMP_NO en bafd7322c6e97d25b6299b5d6fe8920b
--   UPGRADE_CMP_NO ko 9691845f51d2901b94a03f60208b5e62
--   UPGRADE_CMP_NO zh c9744f45e76d885ae1c74d4f4a934b2e
--   UPGRADE_CMP_NO ru d0cd2248137f1acac2e79777d856305e
--   UPGRADE_CMP_EVERY_COIN en 7859f205b02aec09f8f4d3bdcbd21d54
--   UPGRADE_CMP_EVERY_COIN ko f415c9b179eed361347cae6f2d626f80
--   UPGRADE_CMP_EVERY_COIN zh a99adfbab47c0a1c48ae841f9b7388c9
--   UPGRADE_CMP_EVERY_COIN ru e7d1c5fc4871070fb64cc94b9034f766
--   UPGRADE_CMP_TF_FROM en 6b4a24b22c01de26dff165ea7cb2acc5
--   UPGRADE_CMP_TF_FROM ko 6b4a24b22c01de26dff165ea7cb2acc5
--   UPGRADE_CMP_TF_FROM zh 6b4a24b22c01de26dff165ea7cb2acc5
--   UPGRADE_CMP_TF_FROM ru 6b4a24b22c01de26dff165ea7cb2acc5
--   UPGRADE_CMP_BOTH en 89ff521cb66a22e0e8a69b06e26e95c4
--   UPGRADE_CMP_BOTH ko 5a75f4609d39636a18c481d6f3d7b7b2
--   UPGRADE_CMP_BOTH zh 00de9b6455441fd320c9dc79cc0a4dfc
--   UPGRADE_CMP_BOTH ru 89473832d4a537ddb82f5350ea725e95
--   SETTINGS_SUB_PRICE_MONTHLY en cfbffd226818cd8682b6748639a7f30a
--   SETTINGS_SUB_PRICE_MONTHLY ko 2d7d915192a4539b53f9f000b3a49412
--   SETTINGS_SUB_PRICE_MONTHLY zh 5b98941eb16508994ffa24ac9062d98f
--   SETTINGS_SUB_PRICE_MONTHLY ru 9521263363e10d38cf390a669a79448c
--   SETTINGS_SUB_PRICE_YEARLY en 923a08d2684646e76b603fa246cb45c3
--   SETTINGS_SUB_PRICE_YEARLY ko aac406784f2751a9490e7fac8ab246e7
--   SETTINGS_SUB_PRICE_YEARLY zh 07345afa944113aac94b4addccdb75f8
--   SETTINGS_SUB_PRICE_YEARLY ru c93182f4730f0cee53afac88629577bb
--   SETTINGS_SUB_PRICE_FORTNIGHTLY en 2116538a4b42a7f915e24a12dc380d24
--   SETTINGS_SUB_PRICE_FORTNIGHTLY ko 15dc222099d5dd9a617a5c77a6e26f76
--   SETTINGS_SUB_PRICE_FORTNIGHTLY zh 19d3ca11dd6d4b35402be8f3ba2ba0c8
--   SETTINGS_SUB_PRICE_FORTNIGHTLY ru a3daa3a1d0d9208fd7a6559f3885fbbc
--   TERMS_SECTION_SUBSCRIPTIONS_BODY en b9a9c295bbc940ba601128900d08d7e8
--   TERMS_SECTION_SUBSCRIPTIONS_BODY ko 350093b6e337e66bc7d273c3e0e4ce27
--   TERMS_SECTION_SUBSCRIPTIONS_BODY zh e40a046db51804ab9a8064a0fa539cce
--   TERMS_SECTION_SUBSCRIPTIONS_BODY ru 4edf72ed159ce6c5c83c1d8dc84c46bf

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('UPGRADE_OFFER_TITLE','en','Get Pro'),
  ('UPGRADE_OFFER_TITLE','ko','Pro 시작하기'),
  ('UPGRADE_OFFER_TITLE','zh','升级 Pro'),
  ('UPGRADE_OFFER_TITLE','ru','Получить Pro'),
  ('UPGRADE_OFFER_SUB','en','Faster timeframes, every signal and more AI in one plan'),
  ('UPGRADE_OFFER_SUB','ko','더 빠른 타임프레임, 모든 신호, 더 많은 AI를 하나의 플랜으로'),
  ('UPGRADE_OFFER_SUB','zh','更快的时间周期、全部信号和更多 AI,尽在一个方案'),
  ('UPGRADE_OFFER_SUB','ru','Быстрые таймфреймы, все сигналы и больше AI в одном плане'),
  ('UPGRADE_OFFER_YEARLY','en','Yearly'),
  ('UPGRADE_OFFER_YEARLY','ko','연간'),
  ('UPGRADE_OFFER_YEARLY','zh','按年'),
  ('UPGRADE_OFFER_YEARLY','ru','Годовой'),
  ('UPGRADE_OFFER_YEARLY_SAVE','en','2 months free'),
  ('UPGRADE_OFFER_YEARLY_SAVE','ko','2개월 무료'),
  ('UPGRADE_OFFER_YEARLY_SAVE','zh','免费 2 个月'),
  ('UPGRADE_OFFER_YEARLY_SAVE','ru','2 месяца бесплатно'),
  ('UPGRADE_OFFER_MONTHLY','en','Monthly'),
  ('UPGRADE_OFFER_MONTHLY','ko','월간'),
  ('UPGRADE_OFFER_MONTHLY','zh','按月'),
  ('UPGRADE_OFFER_MONTHLY','ru','Месячный'),
  ('UPGRADE_OFFER_PER_YEAR','en','a year'),
  ('UPGRADE_OFFER_PER_YEAR','ko','/년'),
  ('UPGRADE_OFFER_PER_YEAR','zh','/年'),
  ('UPGRADE_OFFER_PER_YEAR','ru','в год'),
  ('UPGRADE_OFFER_PER_MONTH','en','a month'),
  ('UPGRADE_OFFER_PER_MONTH','ko','/월'),
  ('UPGRADE_OFFER_PER_MONTH','zh','/月'),
  ('UPGRADE_OFFER_PER_MONTH','ru','в месяц'),
  ('UPGRADE_OFFER_CTA_MONTHLY','en','Get Pro for {price} a month'),
  ('UPGRADE_OFFER_CTA_MONTHLY','ko','월 {price}에 Pro 시작하기'),
  ('UPGRADE_OFFER_CTA_MONTHLY','zh','以每月 {price} 升级 Pro'),
  ('UPGRADE_OFFER_CTA_MONTHLY','ru','Получить Pro за {price} в месяц'),
  ('UPGRADE_OFFER_CTA_YEARLY','en','Get Pro for {price} a year'),
  ('UPGRADE_OFFER_CTA_YEARLY','ko','연 {price}에 Pro 시작하기'),
  ('UPGRADE_OFFER_CTA_YEARLY','zh','以每年 {price} 升级 Pro'),
  ('UPGRADE_OFFER_CTA_YEARLY','ru','Получить Pro за {price} в год'),
  ('UPGRADE_OFFER_FOUNDING_LEAD','en','For the first {seats} members.'),
  ('UPGRADE_OFFER_FOUNDING_LEAD','ko','첫 {seats}명의 회원 한정.'),
  ('UPGRADE_OFFER_FOUNDING_LEAD','zh','仅限前 {seats} 名会员。'),
  ('UPGRADE_OFFER_FOUNDING_LEAD','ru','Для первых {seats} участников.'),
  ('UPGRADE_OFFER_PRICE_STAYS','en','Your price stays the same for as long as you stay subscribed.'),
  ('UPGRADE_OFFER_PRICE_STAYS','ko','구독을 유지하는 동안 가격은 그대로입니다.'),
  ('UPGRADE_OFFER_PRICE_STAYS','zh','只要持续订阅,您的价格保持不变。'),
  ('UPGRADE_OFFER_PRICE_STAYS','ru','Ваша цена не меняется, пока действует ваша подписка.'),
  ('UPGRADE_OFFER_FOUNDING_AFTER','en','After that, Pro is {monthly} a month or {annual} a year.'),
  ('UPGRADE_OFFER_FOUNDING_AFTER','ko','그 이후 Pro는 월 {monthly} 또는 연 {annual}입니다.'),
  ('UPGRADE_OFFER_FOUNDING_AFTER','zh','之后,Pro 为每月 {monthly} 或每年 {annual}。'),
  ('UPGRADE_OFFER_FOUNDING_AFTER','ru','После этого Pro стоит {monthly} в месяц или {annual} в год.'),
  ('UPGRADE_OFFER_TRUST','en','Cancel anytime. Secure checkout.'),
  ('UPGRADE_OFFER_TRUST','ko','언제든지 해지 가능. 안전한 결제.'),
  ('UPGRADE_OFFER_TRUST','zh','随时取消。安全结账。'),
  ('UPGRADE_OFFER_TRUST','ru','Отмена в любой момент. Безопасная оплата.'),
  ('UPGRADE_OFFER_PRICES_FAILED','en','Prices could not load.'),
  ('UPGRADE_OFFER_PRICES_FAILED','ko','가격을 불러오지 못했습니다.'),
  ('UPGRADE_OFFER_PRICES_FAILED','zh','价格无法加载。'),
  ('UPGRADE_OFFER_PRICES_FAILED','ru','Не удалось загрузить цены.'),
  ('UPGRADE_OFFER_RETRY','en','Try again'),
  ('UPGRADE_OFFER_RETRY','ko','다시 시도'),
  ('UPGRADE_OFFER_RETRY','zh','重试'),
  ('UPGRADE_OFFER_RETRY','ru','Попробовать снова'),
  ('UPGRADE_OFFER_PRICE_CHANGED','en','The price is now {price}. Press the button again to continue.'),
  ('UPGRADE_OFFER_PRICE_CHANGED','ko','가격이 {price}(으)로 변경되었습니다. 계속하려면 버튼을 다시 누르세요.'),
  ('UPGRADE_OFFER_PRICE_CHANGED','zh','价格现在是 {price}。请再次点击按钮继续。'),
  ('UPGRADE_OFFER_PRICE_CHANGED','ru','Цена теперь {price}. Нажмите кнопку ещё раз, чтобы продолжить.'),
  ('UPGRADE_OFFER_TRY_AGAIN','en','The checkout could not open. Try again in a moment.'),
  ('UPGRADE_OFFER_TRY_AGAIN','ko','결제 창을 열지 못했습니다. 잠시 후 다시 시도하세요.'),
  ('UPGRADE_OFFER_TRY_AGAIN','zh','结账无法打开。请稍后再试。'),
  ('UPGRADE_OFFER_TRY_AGAIN','ru','Не удалось открыть оплату. Попробуйте ещё раз через минуту.'),
  ('UPGRADE_OFFER_CHART_ALT','en','Arena chart of Bitcoin with Buy and Sell signals and price levels'),
  ('UPGRADE_OFFER_CHART_ALT','ko','매수 및 매도 신호와 가격 레벨이 표시된 비트코인 Arena 차트'),
  ('UPGRADE_OFFER_CHART_ALT','zh','显示买入和卖出信号及价格水平的比特币 Arena 图表'),
  ('UPGRADE_OFFER_CHART_ALT','ru','График Arena по биткоину с сигналами покупки и продажи и ценовыми уровнями'),
  ('UPGRADE_CMP_HEAD','en','What you get'),
  ('UPGRADE_CMP_HEAD','ko','포함 내용'),
  ('UPGRADE_CMP_HEAD','zh','包含内容'),
  ('UPGRADE_CMP_HEAD','ru','Что вы получаете'),
  ('UPGRADE_CMP_FREE','en','Free'),
  ('UPGRADE_CMP_FREE','ko','무료'),
  ('UPGRADE_CMP_FREE','zh','免费'),
  ('UPGRADE_CMP_FREE','ru','Бесплатно'),
  ('UPGRADE_CMP_PRO','en','Pro'),
  ('UPGRADE_CMP_PRO','ko','Pro'),
  ('UPGRADE_CMP_PRO','zh','Pro'),
  ('UPGRADE_CMP_PRO','ru','Pro'),
  ('UPGRADE_CMP_G_SIGNALS','en','Signals'),
  ('UPGRADE_CMP_G_SIGNALS','ko','신호'),
  ('UPGRADE_CMP_G_SIGNALS','zh','信号'),
  ('UPGRADE_CMP_G_SIGNALS','ru','Сигналы'),
  ('UPGRADE_CMP_G_AI','en','AI, each day'),
  ('UPGRADE_CMP_G_AI','ko','AI, 하루 기준'),
  ('UPGRADE_CMP_G_AI','zh','AI,每天'),
  ('UPGRADE_CMP_G_AI','ru','AI, в день'),
  ('UPGRADE_CMP_G_ALERTS','en','Alerts'),
  ('UPGRADE_CMP_G_ALERTS','ko','알림'),
  ('UPGRADE_CMP_G_ALERTS','zh','提醒'),
  ('UPGRADE_CMP_G_ALERTS','ru','Оповещения'),
  ('UPGRADE_CMP_TIMEFRAMES','en','Timeframes'),
  ('UPGRADE_CMP_TIMEFRAMES','ko','타임프레임'),
  ('UPGRADE_CMP_TIMEFRAMES','zh','时间周期'),
  ('UPGRADE_CMP_TIMEFRAMES','ru','Таймфреймы'),
  ('UPGRADE_CMP_STRATEGY','en','Strategy signals'),
  ('UPGRADE_CMP_STRATEGY','ko','전략 신호'),
  ('UPGRADE_CMP_STRATEGY','zh','策略信号'),
  ('UPGRADE_CMP_STRATEGY','ru','Сигналы стратегий'),
  ('UPGRADE_CMP_LEVELS','en','Support, resistance and liquidation levels'),
  ('UPGRADE_CMP_LEVELS','ko','지지, 저항 및 청산 레벨'),
  ('UPGRADE_CMP_LEVELS','zh','支撑、阻力和清算水平'),
  ('UPGRADE_CMP_LEVELS','ru','Уровни поддержки, сопротивления и ликвидаций'),
  ('UPGRADE_CMP_CHANNEL','en','Channel breakout with entry, stop and target'),
  ('UPGRADE_CMP_CHANNEL','ko','진입, 손절, 목표가가 있는 채널 돌파'),
  ('UPGRADE_CMP_CHANNEL','zh','带入场、止损和目标的通道突破'),
  ('UPGRADE_CMP_CHANNEL','ru','Пробой канала с входом, стопом и целью'),
  ('UPGRADE_CMP_CONFLUENCE','en','Confluence Score, Order Flow, Absorption Detector'),
  ('UPGRADE_CMP_CONFLUENCE','ko','Confluence Score, Order Flow, Absorption Detector'),
  ('UPGRADE_CMP_CONFLUENCE','zh','Confluence Score、Order Flow、Absorption Detector'),
  ('UPGRADE_CMP_CONFLUENCE','ru','Confluence Score, Order Flow, Absorption Detector'),
  ('UPGRADE_CMP_QUICK','en','Quick reads'),
  ('UPGRADE_CMP_QUICK','ko','빠른 분석'),
  ('UPGRADE_CMP_QUICK','zh','快速解读'),
  ('UPGRADE_CMP_QUICK','ru','Быстрые разборы'),
  ('UPGRADE_CMP_DEEP','en','Deep reads'),
  ('UPGRADE_CMP_DEEP','ko','심층 분석'),
  ('UPGRADE_CMP_DEEP','zh','深度解读'),
  ('UPGRADE_CMP_DEEP','ru','Глубокие разборы'),
  ('UPGRADE_CMP_CHAT','en','Chat messages'),
  ('UPGRADE_CMP_CHAT','ko','채팅 메시지'),
  ('UPGRADE_CMP_CHAT','zh','聊天消息'),
  ('UPGRADE_CMP_CHAT','ru','Сообщения в чате'),
  ('UPGRADE_CMP_SEARCH','en','Live web searches'),
  ('UPGRADE_CMP_SEARCH','ko','실시간 웹 검색'),
  ('UPGRADE_CMP_SEARCH','zh','实时网络搜索'),
  ('UPGRADE_CMP_SEARCH','ru','Поиск в интернете в реальном времени'),
  ('UPGRADE_CMP_TOOLS','en','Analysis tools, on-chain and macro'),
  ('UPGRADE_CMP_TOOLS','ko','분석 도구, 온체인 및 매크로'),
  ('UPGRADE_CMP_TOOLS','zh','分析工具、链上和宏观'),
  ('UPGRADE_CMP_TOOLS','ru','Инструменты анализа, ончейн и макро'),
  ('UPGRADE_CMP_OWN_SETTINGS','en','Reads use your own settings'),
  ('UPGRADE_CMP_OWN_SETTINGS','ko','내 설정을 사용하는 분석'),
  ('UPGRADE_CMP_OWN_SETTINGS','zh','解读使用您自己的设置'),
  ('UPGRADE_CMP_OWN_SETTINGS','ru','Разборы с вашими настройками'),
  ('UPGRADE_CMP_TELEGRAM','en','Telegram alerts'),
  ('UPGRADE_CMP_TELEGRAM','ko','텔레그램 알림'),
  ('UPGRADE_CMP_TELEGRAM','zh','Telegram 提醒'),
  ('UPGRADE_CMP_TELEGRAM','ru','Оповещения в Telegram'),
  ('UPGRADE_CMP_PRICE_ALERTS','en','Price alerts'),
  ('UPGRADE_CMP_PRICE_ALERTS','ko','가격 알림'),
  ('UPGRADE_CMP_PRICE_ALERTS','zh','价格提醒'),
  ('UPGRADE_CMP_PRICE_ALERTS','ru','Ценовые оповещения'),
  ('UPGRADE_CMP_YES','en','Yes'),
  ('UPGRADE_CMP_YES','ko','예'),
  ('UPGRADE_CMP_YES','zh','是'),
  ('UPGRADE_CMP_YES','ru','Да'),
  ('UPGRADE_CMP_NO','en','No'),
  ('UPGRADE_CMP_NO','ko','아니요'),
  ('UPGRADE_CMP_NO','zh','否'),
  ('UPGRADE_CMP_NO','ru','Нет'),
  ('UPGRADE_CMP_EVERY_COIN','en','Every coin'),
  ('UPGRADE_CMP_EVERY_COIN','ko','모든 코인'),
  ('UPGRADE_CMP_EVERY_COIN','zh','所有币种'),
  ('UPGRADE_CMP_EVERY_COIN','ru','Все монеты'),
  ('UPGRADE_CMP_TF_FROM','en','{tf}+'),
  ('UPGRADE_CMP_TF_FROM','ko','{tf}+'),
  ('UPGRADE_CMP_TF_FROM','zh','{tf}+'),
  ('UPGRADE_CMP_TF_FROM','ru','{tf}+'),
  ('UPGRADE_CMP_BOTH','en','Both plans include the dashboard, market briefing, news and squeeze scores.'),
  ('UPGRADE_CMP_BOTH','ko','두 플랜 모두 대시보드, 시장 브리핑, 뉴스, 스퀴즈 점수를 포함합니다.'),
  ('UPGRADE_CMP_BOTH','zh','两个方案都包含仪表盘、市场简报、新闻和挤压评分。'),
  ('UPGRADE_CMP_BOTH','ru','Оба плана включают дашборд, рыночный брифинг, новости и оценки сквизов.'),
  ('SETTINGS_SUB_PRICE_MONTHLY','en','Your price: {price} a month'),
  ('SETTINGS_SUB_PRICE_MONTHLY','ko','내 가격: 월 {price}'),
  ('SETTINGS_SUB_PRICE_MONTHLY','zh','您的价格:每月 {price}'),
  ('SETTINGS_SUB_PRICE_MONTHLY','ru','Ваша цена: {price} в месяц'),
  ('SETTINGS_SUB_PRICE_YEARLY','en','Your price: {price} a year'),
  ('SETTINGS_SUB_PRICE_YEARLY','ko','내 가격: 연 {price}'),
  ('SETTINGS_SUB_PRICE_YEARLY','zh','您的价格:每年 {price}'),
  ('SETTINGS_SUB_PRICE_YEARLY','ru','Ваша цена: {price} в год'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','en','Your price: {price} every two weeks'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','ko','내 가격: 2주마다 {price}'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','zh','您的价格:每两周 {price}'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','ru','Ваша цена: {price} каждые две недели'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','en','LiquidityHQ offers a free tier and a paid tier, LiquidityHQ Pro. Pro is available as a monthly or annual subscription. Current prices are shown on the upgrade page before you pay, and the price you see at checkout is the price you are charged. Prices are in US dollars. The first 50 paying members get a founding price and keep it for as long as their subscription continues without a break, including when they switch between monthly and annual. If a founding subscription ends, the founding price ends with it. For everyone else, we may change prices for future billing periods, and we will tell you before a change affects you. A price change never applies to a period you have already paid for. The free tier is provided as-is and may change or be withdrawn.'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','ko','LiquidityHQ는 무료 등급과 유료 등급인 LiquidityHQ Pro를 제공합니다. Pro는 월간 또는 연간 구독으로 이용할 수 있습니다. 현재 가격은 결제 전에 업그레이드 페이지에 표시되며, 결제 화면에 보이는 가격이 청구되는 가격입니다. 가격은 미국 달러 기준입니다. 처음 50명의 유료 회원은 창립 가격을 받으며, 구독이 중단 없이 계속되는 동안(월간과 연간 사이를 전환하는 경우 포함) 그 가격을 유지합니다. 창립 구독이 종료되면 창립 가격도 함께 종료됩니다. 그 외의 모든 회원에 대해서는 향후 결제 기간의 가격을 변경할 수 있으며, 변경이 적용되기 전에 알려드립니다. 가격 변경은 이미 결제한 기간에는 적용되지 않습니다. 무료 등급은 있는 그대로 제공되며 변경되거나 중단될 수 있습니다.'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','zh','LiquidityHQ 提供免费等级和付费等级 LiquidityHQ Pro。Pro 提供按月或按年订阅。当前价格会在您付款前显示在升级页面上,您在结账时看到的价格就是您被收取的价格。价格以美元计。前 50 名付费会员享有创始价格,只要其订阅不间断地持续(包括在按月和按年之间切换),就可一直保持该价格。创始订阅一旦结束,创始价格也随之结束。对于其他所有人,我们可能会更改未来计费周期的价格,并会在更改影响您之前通知您。价格变更绝不适用于您已付款的周期。免费等级按现状提供,可能会更改或撤回。'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','ru','LiquidityHQ предлагает бесплатный уровень и платный уровень — LiquidityHQ Pro. Pro доступен как ежемесячная или годовая подписка. Текущие цены показаны на странице улучшения до оплаты, и цена, которую вы видите при оформлении, — это цена, которая с вас списывается. Цены указаны в долларах США. Первые 50 платных участников получают цену основателя и сохраняют её, пока их подписка продолжается без перерыва, в том числе при переходе между ежемесячной и годовой подпиской. Если подписка основателя заканчивается, цена основателя заканчивается вместе с ней. Для всех остальных мы можем изменить цены на будущие расчётные периоды и сообщим вам до того, как изменение вас коснётся. Изменение цены никогда не применяется к уже оплаченному периоду. Бесплатный уровень предоставляется как есть и может быть изменён или отменён.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('UPGRADE_OFFER_TITLE','en','Get Pro'),
  ('UPGRADE_OFFER_TITLE','ko','Pro 시작하기'),
  ('UPGRADE_OFFER_TITLE','zh','升级 Pro'),
  ('UPGRADE_OFFER_TITLE','ru','Получить Pro'),
  ('UPGRADE_OFFER_SUB','en','Faster timeframes, every signal and more AI in one plan'),
  ('UPGRADE_OFFER_SUB','ko','더 빠른 타임프레임, 모든 신호, 더 많은 AI를 하나의 플랜으로'),
  ('UPGRADE_OFFER_SUB','zh','更快的时间周期、全部信号和更多 AI,尽在一个方案'),
  ('UPGRADE_OFFER_SUB','ru','Быстрые таймфреймы, все сигналы и больше AI в одном плане'),
  ('UPGRADE_OFFER_YEARLY','en','Yearly'),
  ('UPGRADE_OFFER_YEARLY','ko','연간'),
  ('UPGRADE_OFFER_YEARLY','zh','按年'),
  ('UPGRADE_OFFER_YEARLY','ru','Годовой'),
  ('UPGRADE_OFFER_YEARLY_SAVE','en','2 months free'),
  ('UPGRADE_OFFER_YEARLY_SAVE','ko','2개월 무료'),
  ('UPGRADE_OFFER_YEARLY_SAVE','zh','免费 2 个月'),
  ('UPGRADE_OFFER_YEARLY_SAVE','ru','2 месяца бесплатно'),
  ('UPGRADE_OFFER_MONTHLY','en','Monthly'),
  ('UPGRADE_OFFER_MONTHLY','ko','월간'),
  ('UPGRADE_OFFER_MONTHLY','zh','按月'),
  ('UPGRADE_OFFER_MONTHLY','ru','Месячный'),
  ('UPGRADE_OFFER_PER_YEAR','en','a year'),
  ('UPGRADE_OFFER_PER_YEAR','ko','/년'),
  ('UPGRADE_OFFER_PER_YEAR','zh','/年'),
  ('UPGRADE_OFFER_PER_YEAR','ru','в год'),
  ('UPGRADE_OFFER_PER_MONTH','en','a month'),
  ('UPGRADE_OFFER_PER_MONTH','ko','/월'),
  ('UPGRADE_OFFER_PER_MONTH','zh','/月'),
  ('UPGRADE_OFFER_PER_MONTH','ru','в месяц'),
  ('UPGRADE_OFFER_CTA_MONTHLY','en','Get Pro for {price} a month'),
  ('UPGRADE_OFFER_CTA_MONTHLY','ko','월 {price}에 Pro 시작하기'),
  ('UPGRADE_OFFER_CTA_MONTHLY','zh','以每月 {price} 升级 Pro'),
  ('UPGRADE_OFFER_CTA_MONTHLY','ru','Получить Pro за {price} в месяц'),
  ('UPGRADE_OFFER_CTA_YEARLY','en','Get Pro for {price} a year'),
  ('UPGRADE_OFFER_CTA_YEARLY','ko','연 {price}에 Pro 시작하기'),
  ('UPGRADE_OFFER_CTA_YEARLY','zh','以每年 {price} 升级 Pro'),
  ('UPGRADE_OFFER_CTA_YEARLY','ru','Получить Pro за {price} в год'),
  ('UPGRADE_OFFER_FOUNDING_LEAD','en','For the first {seats} members.'),
  ('UPGRADE_OFFER_FOUNDING_LEAD','ko','첫 {seats}명의 회원 한정.'),
  ('UPGRADE_OFFER_FOUNDING_LEAD','zh','仅限前 {seats} 名会员。'),
  ('UPGRADE_OFFER_FOUNDING_LEAD','ru','Для первых {seats} участников.'),
  ('UPGRADE_OFFER_PRICE_STAYS','en','Your price stays the same for as long as you stay subscribed.'),
  ('UPGRADE_OFFER_PRICE_STAYS','ko','구독을 유지하는 동안 가격은 그대로입니다.'),
  ('UPGRADE_OFFER_PRICE_STAYS','zh','只要持续订阅,您的价格保持不变。'),
  ('UPGRADE_OFFER_PRICE_STAYS','ru','Ваша цена не меняется, пока действует ваша подписка.'),
  ('UPGRADE_OFFER_FOUNDING_AFTER','en','After that, Pro is {monthly} a month or {annual} a year.'),
  ('UPGRADE_OFFER_FOUNDING_AFTER','ko','그 이후 Pro는 월 {monthly} 또는 연 {annual}입니다.'),
  ('UPGRADE_OFFER_FOUNDING_AFTER','zh','之后,Pro 为每月 {monthly} 或每年 {annual}。'),
  ('UPGRADE_OFFER_FOUNDING_AFTER','ru','После этого Pro стоит {monthly} в месяц или {annual} в год.'),
  ('UPGRADE_OFFER_TRUST','en','Cancel anytime. Secure checkout.'),
  ('UPGRADE_OFFER_TRUST','ko','언제든지 해지 가능. 안전한 결제.'),
  ('UPGRADE_OFFER_TRUST','zh','随时取消。安全结账。'),
  ('UPGRADE_OFFER_TRUST','ru','Отмена в любой момент. Безопасная оплата.'),
  ('UPGRADE_OFFER_PRICES_FAILED','en','Prices could not load.'),
  ('UPGRADE_OFFER_PRICES_FAILED','ko','가격을 불러오지 못했습니다.'),
  ('UPGRADE_OFFER_PRICES_FAILED','zh','价格无法加载。'),
  ('UPGRADE_OFFER_PRICES_FAILED','ru','Не удалось загрузить цены.'),
  ('UPGRADE_OFFER_RETRY','en','Try again'),
  ('UPGRADE_OFFER_RETRY','ko','다시 시도'),
  ('UPGRADE_OFFER_RETRY','zh','重试'),
  ('UPGRADE_OFFER_RETRY','ru','Попробовать снова'),
  ('UPGRADE_OFFER_PRICE_CHANGED','en','The price is now {price}. Press the button again to continue.'),
  ('UPGRADE_OFFER_PRICE_CHANGED','ko','가격이 {price}(으)로 변경되었습니다. 계속하려면 버튼을 다시 누르세요.'),
  ('UPGRADE_OFFER_PRICE_CHANGED','zh','价格现在是 {price}。请再次点击按钮继续。'),
  ('UPGRADE_OFFER_PRICE_CHANGED','ru','Цена теперь {price}. Нажмите кнопку ещё раз, чтобы продолжить.'),
  ('UPGRADE_OFFER_TRY_AGAIN','en','The checkout could not open. Try again in a moment.'),
  ('UPGRADE_OFFER_TRY_AGAIN','ko','결제 창을 열지 못했습니다. 잠시 후 다시 시도하세요.'),
  ('UPGRADE_OFFER_TRY_AGAIN','zh','结账无法打开。请稍后再试。'),
  ('UPGRADE_OFFER_TRY_AGAIN','ru','Не удалось открыть оплату. Попробуйте ещё раз через минуту.'),
  ('UPGRADE_OFFER_CHART_ALT','en','Arena chart of Bitcoin with Buy and Sell signals and price levels'),
  ('UPGRADE_OFFER_CHART_ALT','ko','매수 및 매도 신호와 가격 레벨이 표시된 비트코인 Arena 차트'),
  ('UPGRADE_OFFER_CHART_ALT','zh','显示买入和卖出信号及价格水平的比特币 Arena 图表'),
  ('UPGRADE_OFFER_CHART_ALT','ru','График Arena по биткоину с сигналами покупки и продажи и ценовыми уровнями'),
  ('UPGRADE_CMP_HEAD','en','What you get'),
  ('UPGRADE_CMP_HEAD','ko','포함 내용'),
  ('UPGRADE_CMP_HEAD','zh','包含内容'),
  ('UPGRADE_CMP_HEAD','ru','Что вы получаете'),
  ('UPGRADE_CMP_FREE','en','Free'),
  ('UPGRADE_CMP_FREE','ko','무료'),
  ('UPGRADE_CMP_FREE','zh','免费'),
  ('UPGRADE_CMP_FREE','ru','Бесплатно'),
  ('UPGRADE_CMP_PRO','en','Pro'),
  ('UPGRADE_CMP_PRO','ko','Pro'),
  ('UPGRADE_CMP_PRO','zh','Pro'),
  ('UPGRADE_CMP_PRO','ru','Pro'),
  ('UPGRADE_CMP_G_SIGNALS','en','Signals'),
  ('UPGRADE_CMP_G_SIGNALS','ko','신호'),
  ('UPGRADE_CMP_G_SIGNALS','zh','信号'),
  ('UPGRADE_CMP_G_SIGNALS','ru','Сигналы'),
  ('UPGRADE_CMP_G_AI','en','AI, each day'),
  ('UPGRADE_CMP_G_AI','ko','AI, 하루 기준'),
  ('UPGRADE_CMP_G_AI','zh','AI,每天'),
  ('UPGRADE_CMP_G_AI','ru','AI, в день'),
  ('UPGRADE_CMP_G_ALERTS','en','Alerts'),
  ('UPGRADE_CMP_G_ALERTS','ko','알림'),
  ('UPGRADE_CMP_G_ALERTS','zh','提醒'),
  ('UPGRADE_CMP_G_ALERTS','ru','Оповещения'),
  ('UPGRADE_CMP_TIMEFRAMES','en','Timeframes'),
  ('UPGRADE_CMP_TIMEFRAMES','ko','타임프레임'),
  ('UPGRADE_CMP_TIMEFRAMES','zh','时间周期'),
  ('UPGRADE_CMP_TIMEFRAMES','ru','Таймфреймы'),
  ('UPGRADE_CMP_STRATEGY','en','Strategy signals'),
  ('UPGRADE_CMP_STRATEGY','ko','전략 신호'),
  ('UPGRADE_CMP_STRATEGY','zh','策略信号'),
  ('UPGRADE_CMP_STRATEGY','ru','Сигналы стратегий'),
  ('UPGRADE_CMP_LEVELS','en','Support, resistance and liquidation levels'),
  ('UPGRADE_CMP_LEVELS','ko','지지, 저항 및 청산 레벨'),
  ('UPGRADE_CMP_LEVELS','zh','支撑、阻力和清算水平'),
  ('UPGRADE_CMP_LEVELS','ru','Уровни поддержки, сопротивления и ликвидаций'),
  ('UPGRADE_CMP_CHANNEL','en','Channel breakout with entry, stop and target'),
  ('UPGRADE_CMP_CHANNEL','ko','진입, 손절, 목표가가 있는 채널 돌파'),
  ('UPGRADE_CMP_CHANNEL','zh','带入场、止损和目标的通道突破'),
  ('UPGRADE_CMP_CHANNEL','ru','Пробой канала с входом, стопом и целью'),
  ('UPGRADE_CMP_CONFLUENCE','en','Confluence Score, Order Flow, Absorption Detector'),
  ('UPGRADE_CMP_CONFLUENCE','ko','Confluence Score, Order Flow, Absorption Detector'),
  ('UPGRADE_CMP_CONFLUENCE','zh','Confluence Score、Order Flow、Absorption Detector'),
  ('UPGRADE_CMP_CONFLUENCE','ru','Confluence Score, Order Flow, Absorption Detector'),
  ('UPGRADE_CMP_QUICK','en','Quick reads'),
  ('UPGRADE_CMP_QUICK','ko','빠른 분석'),
  ('UPGRADE_CMP_QUICK','zh','快速解读'),
  ('UPGRADE_CMP_QUICK','ru','Быстрые разборы'),
  ('UPGRADE_CMP_DEEP','en','Deep reads'),
  ('UPGRADE_CMP_DEEP','ko','심층 분석'),
  ('UPGRADE_CMP_DEEP','zh','深度解读'),
  ('UPGRADE_CMP_DEEP','ru','Глубокие разборы'),
  ('UPGRADE_CMP_CHAT','en','Chat messages'),
  ('UPGRADE_CMP_CHAT','ko','채팅 메시지'),
  ('UPGRADE_CMP_CHAT','zh','聊天消息'),
  ('UPGRADE_CMP_CHAT','ru','Сообщения в чате'),
  ('UPGRADE_CMP_SEARCH','en','Live web searches'),
  ('UPGRADE_CMP_SEARCH','ko','실시간 웹 검색'),
  ('UPGRADE_CMP_SEARCH','zh','实时网络搜索'),
  ('UPGRADE_CMP_SEARCH','ru','Поиск в интернете в реальном времени'),
  ('UPGRADE_CMP_TOOLS','en','Analysis tools, on-chain and macro'),
  ('UPGRADE_CMP_TOOLS','ko','분석 도구, 온체인 및 매크로'),
  ('UPGRADE_CMP_TOOLS','zh','分析工具、链上和宏观'),
  ('UPGRADE_CMP_TOOLS','ru','Инструменты анализа, ончейн и макро'),
  ('UPGRADE_CMP_OWN_SETTINGS','en','Reads use your own settings'),
  ('UPGRADE_CMP_OWN_SETTINGS','ko','내 설정을 사용하는 분석'),
  ('UPGRADE_CMP_OWN_SETTINGS','zh','解读使用您自己的设置'),
  ('UPGRADE_CMP_OWN_SETTINGS','ru','Разборы с вашими настройками'),
  ('UPGRADE_CMP_TELEGRAM','en','Telegram alerts'),
  ('UPGRADE_CMP_TELEGRAM','ko','텔레그램 알림'),
  ('UPGRADE_CMP_TELEGRAM','zh','Telegram 提醒'),
  ('UPGRADE_CMP_TELEGRAM','ru','Оповещения в Telegram'),
  ('UPGRADE_CMP_PRICE_ALERTS','en','Price alerts'),
  ('UPGRADE_CMP_PRICE_ALERTS','ko','가격 알림'),
  ('UPGRADE_CMP_PRICE_ALERTS','zh','价格提醒'),
  ('UPGRADE_CMP_PRICE_ALERTS','ru','Ценовые оповещения'),
  ('UPGRADE_CMP_YES','en','Yes'),
  ('UPGRADE_CMP_YES','ko','예'),
  ('UPGRADE_CMP_YES','zh','是'),
  ('UPGRADE_CMP_YES','ru','Да'),
  ('UPGRADE_CMP_NO','en','No'),
  ('UPGRADE_CMP_NO','ko','아니요'),
  ('UPGRADE_CMP_NO','zh','否'),
  ('UPGRADE_CMP_NO','ru','Нет'),
  ('UPGRADE_CMP_EVERY_COIN','en','Every coin'),
  ('UPGRADE_CMP_EVERY_COIN','ko','모든 코인'),
  ('UPGRADE_CMP_EVERY_COIN','zh','所有币种'),
  ('UPGRADE_CMP_EVERY_COIN','ru','Все монеты'),
  ('UPGRADE_CMP_TF_FROM','en','{tf}+'),
  ('UPGRADE_CMP_TF_FROM','ko','{tf}+'),
  ('UPGRADE_CMP_TF_FROM','zh','{tf}+'),
  ('UPGRADE_CMP_TF_FROM','ru','{tf}+'),
  ('UPGRADE_CMP_BOTH','en','Both plans include the dashboard, market briefing, news and squeeze scores.'),
  ('UPGRADE_CMP_BOTH','ko','두 플랜 모두 대시보드, 시장 브리핑, 뉴스, 스퀴즈 점수를 포함합니다.'),
  ('UPGRADE_CMP_BOTH','zh','两个方案都包含仪表盘、市场简报、新闻和挤压评分。'),
  ('UPGRADE_CMP_BOTH','ru','Оба плана включают дашборд, рыночный брифинг, новости и оценки сквизов.'),
  ('SETTINGS_SUB_PRICE_MONTHLY','en','Your price: {price} a month'),
  ('SETTINGS_SUB_PRICE_MONTHLY','ko','내 가격: 월 {price}'),
  ('SETTINGS_SUB_PRICE_MONTHLY','zh','您的价格:每月 {price}'),
  ('SETTINGS_SUB_PRICE_MONTHLY','ru','Ваша цена: {price} в месяц'),
  ('SETTINGS_SUB_PRICE_YEARLY','en','Your price: {price} a year'),
  ('SETTINGS_SUB_PRICE_YEARLY','ko','내 가격: 연 {price}'),
  ('SETTINGS_SUB_PRICE_YEARLY','zh','您的价格:每年 {price}'),
  ('SETTINGS_SUB_PRICE_YEARLY','ru','Ваша цена: {price} в год'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','en','Your price: {price} every two weeks'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','ko','내 가격: 2주마다 {price}'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','zh','您的价格:每两周 {price}'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','ru','Ваша цена: {price} каждые две недели'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','en','LiquidityHQ offers a free tier and a paid tier, LiquidityHQ Pro. Pro is available as a monthly or annual subscription. Current prices are shown on the upgrade page before you pay, and the price you see at checkout is the price you are charged. Prices are in US dollars. The first 50 paying members get a founding price and keep it for as long as their subscription continues without a break, including when they switch between monthly and annual. If a founding subscription ends, the founding price ends with it. For everyone else, we may change prices for future billing periods, and we will tell you before a change affects you. A price change never applies to a period you have already paid for. The free tier is provided as-is and may change or be withdrawn.'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','ko','LiquidityHQ는 무료 등급과 유료 등급인 LiquidityHQ Pro를 제공합니다. Pro는 월간 또는 연간 구독으로 이용할 수 있습니다. 현재 가격은 결제 전에 업그레이드 페이지에 표시되며, 결제 화면에 보이는 가격이 청구되는 가격입니다. 가격은 미국 달러 기준입니다. 처음 50명의 유료 회원은 창립 가격을 받으며, 구독이 중단 없이 계속되는 동안(월간과 연간 사이를 전환하는 경우 포함) 그 가격을 유지합니다. 창립 구독이 종료되면 창립 가격도 함께 종료됩니다. 그 외의 모든 회원에 대해서는 향후 결제 기간의 가격을 변경할 수 있으며, 변경이 적용되기 전에 알려드립니다. 가격 변경은 이미 결제한 기간에는 적용되지 않습니다. 무료 등급은 있는 그대로 제공되며 변경되거나 중단될 수 있습니다.'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','zh','LiquidityHQ 提供免费等级和付费等级 LiquidityHQ Pro。Pro 提供按月或按年订阅。当前价格会在您付款前显示在升级页面上,您在结账时看到的价格就是您被收取的价格。价格以美元计。前 50 名付费会员享有创始价格,只要其订阅不间断地持续(包括在按月和按年之间切换),就可一直保持该价格。创始订阅一旦结束,创始价格也随之结束。对于其他所有人,我们可能会更改未来计费周期的价格,并会在更改影响您之前通知您。价格变更绝不适用于您已付款的周期。免费等级按现状提供,可能会更改或撤回。'),
  ('TERMS_SECTION_SUBSCRIPTIONS_BODY','ru','LiquidityHQ предлагает бесплатный уровень и платный уровень — LiquidityHQ Pro. Pro доступен как ежемесячная или годовая подписка. Текущие цены показаны на странице улучшения до оплаты, и цена, которую вы видите при оформлении, — это цена, которая с вас списывается. Цены указаны в долларах США. Первые 50 платных участников получают цену основателя и сохраняют её, пока их подписка продолжается без перерыва, в том числе при переходе между ежемесячной и годовой подпиской. Если подписка основателя заканчивается, цена основателя заканчивается вместе с ней. Для всех остальных мы можем изменить цены на будущие расчётные периоды и сообщим вам до того, как изменение вас коснётся. Изменение цены никогда не применяется к уже оплаченному периоду. Бесплатный уровень предоставляется как есть и может быть изменён или отменён.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
