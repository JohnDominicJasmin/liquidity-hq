-- THE PRICE RELEASE (#1630), after the early release: run order 20261227b, c, d, e BEFORE the deploy, 20261227f AFTER it (see each file).
-- RUN ORDER: BEFORE the deploy of the new prices. Only NEW keys (nothing the live site reads), so it changes nothing visible until the new
-- version is live. Its partner 20261227f runs AFTER that deploy.
-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The new prices (#1630): the new /upgrade page (UPGRADE_OFFER_*, UPGRADE_CMP_*), the member's price in Settings (SETTINGS_SUB_PRICE_*), and the switch-to-yearly sentence that names the price (SWITCH_YEARLY_PAY_BODY*, five languages: the running site reads the old SWITCH_YEARLY_BODY keys until the deploy). en, ko, zh, ru (and ar for the two new keys); ko, zh, ru and ar are AI-drafted. Upserts only.
-- en, ko, zh, ru, ar; upserts only. md5 of each value:
--   UPGRADE_OFFER_TITLE en db0ead11ba45d93f0fe6d1f804f3399a
--   UPGRADE_OFFER_TITLE ko 47f99e9df6f098f433ebfbb0fee9bd5d
--   UPGRADE_OFFER_TITLE zh f3b49b75844377efca059863024b38db
--   UPGRADE_OFFER_TITLE ru 4b15bbf87c4269011cef95a2a4539305
--   UPGRADE_OFFER_SUB en dc5a30f09cbdc89f4d8b870a47435a20
--   UPGRADE_OFFER_SUB ko 7126eadba0591516a98fac1bb0186917
--   UPGRADE_OFFER_SUB zh eb930930cb1ff739af87e83337bae0b4
--   UPGRADE_OFFER_SUB ru dc80103b94edfb1ab58696614fb81660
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
--   UPGRADE_OFFER_CHART_ALT en 27a650346522691fecd93ff7f6c325b3
--   UPGRADE_OFFER_CHART_ALT ko bc809b97e440f5e356f9ec1211567a8f
--   UPGRADE_OFFER_CHART_ALT zh 23526e4424c527f4a47647a142f0ec6d
--   UPGRADE_OFFER_CHART_ALT ru 619c4ead3b871f8e8c6a1f138a72c50d
--   UPGRADE_OFFER_PLANS_LEGEND en ee0d8fda371736eacf8ceefb5f54ec9f
--   UPGRADE_OFFER_PLANS_LEGEND ko 7293626988dcd350239c0586f7236d2b
--   UPGRADE_OFFER_PLANS_LEGEND zh e33d5dcba7e106e6a7cb154238aa1125
--   UPGRADE_OFFER_PLANS_LEGEND ru a19adf08dc6284c60b7eb8a0c0f22f77
--   UPGRADE_DEMO_BUSY en 97c2f2951877046e426ff426bd14a75b
--   UPGRADE_DEMO_BUSY ko dc5397c75a1193515933da05bcec29ef
--   UPGRADE_DEMO_BUSY zh 0073bf8c92de66456c6c15fa3f34005a
--   UPGRADE_DEMO_BUSY ru 6f4f404aef42914378d05e6e0deeedc2
--   UPGRADE_DEMO_DONE en 002f1ab0ccf9c283a50b6bc295993896
--   UPGRADE_DEMO_DONE ko 1e2b068a1a41b2c54462a93ff1670a28
--   UPGRADE_DEMO_DONE zh 0b0d0075d8427710936f5a8bf9002152
--   UPGRADE_DEMO_DONE ru af355be4eee430d696d1b890a95571a5
--   UPGRADE_DEMO_TREND en 349d789f5d11f630c282f547b568d08d
--   UPGRADE_DEMO_TREND ko 63cc5f6e466f8891b19b50bf90c79c08
--   UPGRADE_DEMO_TREND zh 009051c58408fceb5387d28e1b7570c7
--   UPGRADE_DEMO_TREND ru ecabd61205086299c29ce36cc1267356
--   UPGRADE_DEMO_TREND_VALUE en 049b9b7bd2ddbb8847d2dae6bda5ee9a
--   UPGRADE_DEMO_TREND_VALUE ko b78ccf96db5beb6e9817e479c4e96888
--   UPGRADE_DEMO_TREND_VALUE zh 3c70143aef984c45f9f2403aa3b42e28
--   UPGRADE_DEMO_TREND_VALUE ru cb725a451517fe036c79e767ff514846
--   UPGRADE_DEMO_RESISTANCE en 9db444f7a3b8ba8f817647de53b7a6fe
--   UPGRADE_DEMO_RESISTANCE ko 39f5f331041d7454fd539e2008fd74ef
--   UPGRADE_DEMO_RESISTANCE zh dcde90677a1e2dc213593315be8789c0
--   UPGRADE_DEMO_RESISTANCE ru 33c84e5d570042950dab9cbaf2822301
--   UPGRADE_DEMO_RESISTANCE_VALUE en f398d58ab9a491d3f0844642f5177d69
--   UPGRADE_DEMO_RESISTANCE_VALUE ko 7c0968330c096f125b974fa14ba83282
--   UPGRADE_DEMO_RESISTANCE_VALUE zh 16f3e2a2151032bf6664446a64225ecc
--   UPGRADE_DEMO_RESISTANCE_VALUE ru 1ba6585f722d57f4062fc1770491fe4a
--   UPGRADE_DEMO_SUPPORT en db5eb84117d06047c97c9a0191b5fffe
--   UPGRADE_DEMO_SUPPORT ko ffe445064ef097bbb4816a5a83c21dd3
--   UPGRADE_DEMO_SUPPORT zh 7e0c94158182f2aedb7cf80782e08af8
--   UPGRADE_DEMO_SUPPORT ru 662448730e42616d253de473ba48fc61
--   UPGRADE_DEMO_SUPPORT_VALUE en 26f9cb6b44150abd0e178f12c704171f
--   UPGRADE_DEMO_SUPPORT_VALUE ko e7133c803544d1a240f9d493da11d300
--   UPGRADE_DEMO_SUPPORT_VALUE zh fc442169b8ff6cc0d19a04d7e92faf9e
--   UPGRADE_DEMO_SUPPORT_VALUE ru 5d8c5c12f6ed08ec31ea8b7c96dede96
--   UPGRADE_DEMO_NEEDS en 94d6125d7990d426d35f2eeed0dbec5d
--   UPGRADE_DEMO_NEEDS ko 4c934bf65073a68779a9ec3f558f1dd8
--   UPGRADE_DEMO_NEEDS zh df16ffceb35f392f98c59737bc6f0e63
--   UPGRADE_DEMO_NEEDS ru f5b06bf4efbd9b0953f60a46bc82a695
--   UPGRADE_DEMO_NEEDS_VALUE en ae2f17f15eac88c55ed3b691846b2d6b
--   UPGRADE_DEMO_NEEDS_VALUE ko d4b1f08345e76cc25a7cd1cdcdffdbb4
--   UPGRADE_DEMO_NEEDS_VALUE zh aff9f2534756ddfef7ed77868cc509bd
--   UPGRADE_DEMO_NEEDS_VALUE ru 6455f6caed630d2d1ca015dcfac179a0
--   UPGRADE_DEMO_CAPTION en ec3d1faabe09b67d57db143b1d26a8dc
--   UPGRADE_DEMO_CAPTION ko 334d970caf3467535583976b07694ea2
--   UPGRADE_DEMO_CAPTION zh ff7ff155ae76af716fb14a3defe593de
--   UPGRADE_DEMO_CAPTION ru fb2eb0774573276cb37aa0ba189e47a5
--   UPGRADE_DEMO_AGAIN en 0a1303b1f0a5c7d57fd0b7d8e8dad356
--   UPGRADE_DEMO_AGAIN ko 639c43a460ec3b52eb848341ba122cbd
--   UPGRADE_DEMO_AGAIN zh 7e02b14e3f1596143d5faa5bedc6dc75
--   UPGRADE_DEMO_AGAIN ru e0143ea0119c214c6a0f30ccdd277ba0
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
--   SETTINGS_SUB_PRICE_MONTHLY en 39f6ba88d1ffe0c7e5648eadb2e2e601
--   SETTINGS_SUB_PRICE_MONTHLY ko 25ea45550657b40b1963aaf9ec39f198
--   SETTINGS_SUB_PRICE_MONTHLY zh bf4b7d7ad0c5f18045cd15ae8f3fee9b
--   SETTINGS_SUB_PRICE_MONTHLY ru 7414c4cf60d76594c7558c297a79bff9
--   SETTINGS_SUB_PRICE_MONTHLY ar fe9f83a6fe58214710b902d68c848295
--   SETTINGS_SUB_PRICE_YEARLY en ae7f524d94018b78723d5cf5a2249dc1
--   SETTINGS_SUB_PRICE_YEARLY ko 38220cfcd5c4520904b3b835f813776b
--   SETTINGS_SUB_PRICE_YEARLY zh 9610c319c3826b10493ee2207bfb4bf5
--   SETTINGS_SUB_PRICE_YEARLY ru 097df592fe606587bbdf64eaa51026bb
--   SETTINGS_SUB_PRICE_YEARLY ar 9e31638be336b086b17f2b01a65d6fa2
--   SETTINGS_SUB_PRICE_FORTNIGHTLY en 88b24542f4636a6479713f9fa25f97cf
--   SETTINGS_SUB_PRICE_FORTNIGHTLY ko a9849456df7d7c2d63502aaa69017c2a
--   SETTINGS_SUB_PRICE_FORTNIGHTLY zh 06f28f988a061ca9bb1ec4d5230aaccd
--   SETTINGS_SUB_PRICE_FORTNIGHTLY ru 0f3bcbcee46b703d54c1abdd411bdf89
--   SETTINGS_SUB_PRICE_FORTNIGHTLY ar 293d131eae490ba54091b6a41fc30d82
--   SWITCH_YEARLY_PAY_BODY ar 34acecb41d9d5caf107bd2513fd89ee8
--   SWITCH_YEARLY_PAY_BODY en 7dadd115b2e8df8546c65510295dad8d
--   SWITCH_YEARLY_PAY_BODY ko 04d20d69a4f6e433b0aaf286110f1784
--   SWITCH_YEARLY_PAY_BODY ru 3e4de5a702e5a53d86a61a0f76d42a87
--   SWITCH_YEARLY_PAY_BODY zh cdd58cecc4b10b27f361cbea17ccb8e5
--   SWITCH_YEARLY_PAY_BODY_NO_DATE ar 9d5ba5ef69c1fc158a0870eada686a74
--   SWITCH_YEARLY_PAY_BODY_NO_DATE en a8cf8391a3237ea90f3a5f2342f8942a
--   SWITCH_YEARLY_PAY_BODY_NO_DATE ko 5a8f4bfe7f40fc498ae80e2f74f5a99a
--   SWITCH_YEARLY_PAY_BODY_NO_DATE ru 3f5fc2e7cfd754e613289866df3652a5
--   SWITCH_YEARLY_PAY_BODY_NO_DATE zh f8fe3d20f11807e626f608128825d549

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('UPGRADE_OFFER_TITLE','en','AI-assisted trading'),
  ('UPGRADE_OFFER_TITLE','ko','AI 보조 트레이딩'),
  ('UPGRADE_OFFER_TITLE','zh','AI 辅助交易'),
  ('UPGRADE_OFFER_TITLE','ru','Трейдинг с помощью AI'),
  ('UPGRADE_OFFER_SUB','en','AI reads the chart for you. You decide every trade.'),
  ('UPGRADE_OFFER_SUB','ko','AI가 차트를 대신 읽어 드립니다. 모든 거래는 직접 결정합니다.'),
  ('UPGRADE_OFFER_SUB','zh','AI 为你解读图表，每笔交易由你决定。'),
  ('UPGRADE_OFFER_SUB','ru','AI читает график за вас. Каждую сделку решаете вы.'),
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
  ('UPGRADE_OFFER_CHART_ALT','en','Bitcoin chart from the Arena with trend lines and price levels'),
  ('UPGRADE_OFFER_CHART_ALT','ko','추세선과 가격 레벨이 표시된 Arena의 비트코인 차트'),
  ('UPGRADE_OFFER_CHART_ALT','zh','Arena 中带趋势线和价格水平的比特币图表'),
  ('UPGRADE_OFFER_CHART_ALT','ru','График биткоина из Arena с линиями тренда и ценовыми уровнями'),
  ('UPGRADE_OFFER_PLANS_LEGEND','en','Choose your plan'),
  ('UPGRADE_OFFER_PLANS_LEGEND','ko','플랜 선택'),
  ('UPGRADE_OFFER_PLANS_LEGEND','zh','选择你的方案'),
  ('UPGRADE_OFFER_PLANS_LEGEND','ru','Выберите план'),
  ('UPGRADE_DEMO_BUSY','en','AI is reading the chart'),
  ('UPGRADE_DEMO_BUSY','ko','AI가 차트를 읽는 중'),
  ('UPGRADE_DEMO_BUSY','zh','AI 正在解读图表'),
  ('UPGRADE_DEMO_BUSY','ru','AI читает график'),
  ('UPGRADE_DEMO_DONE','en','AI read: Wait'),
  ('UPGRADE_DEMO_DONE','ko','AI 판단: 대기'),
  ('UPGRADE_DEMO_DONE','zh','AI 解读：观望'),
  ('UPGRADE_DEMO_DONE','ru','Вывод AI: Ждать'),
  ('UPGRADE_DEMO_TREND','en','Trend'),
  ('UPGRADE_DEMO_TREND','ko','추세'),
  ('UPGRADE_DEMO_TREND','zh','趋势'),
  ('UPGRADE_DEMO_TREND','ru','Тренд'),
  ('UPGRADE_DEMO_TREND_VALUE','en','Price is above {n} of {m} trend lines'),
  ('UPGRADE_DEMO_TREND_VALUE','ko','가격이 추세선 {m}개 중 {n}개 위에 있음'),
  ('UPGRADE_DEMO_TREND_VALUE','zh','价格高于 {m} 条趋势线中的 {n} 条'),
  ('UPGRADE_DEMO_TREND_VALUE','ru','Цена выше {n} из {m} линий тренда'),
  ('UPGRADE_DEMO_RESISTANCE','en','Resistance'),
  ('UPGRADE_DEMO_RESISTANCE','ko','저항'),
  ('UPGRADE_DEMO_RESISTANCE','zh','阻力'),
  ('UPGRADE_DEMO_RESISTANCE','ru','Сопротивление'),
  ('UPGRADE_DEMO_RESISTANCE_VALUE','en','Price is inside {low} to {high}'),
  ('UPGRADE_DEMO_RESISTANCE_VALUE','ko','가격이 {low}~{high} 구간 안에 있음'),
  ('UPGRADE_DEMO_RESISTANCE_VALUE','zh','价格位于 {low} 至 {high} 区间内'),
  ('UPGRADE_DEMO_RESISTANCE_VALUE','ru','Цена внутри зоны от {low} до {high}'),
  ('UPGRADE_DEMO_SUPPORT','en','Support'),
  ('UPGRADE_DEMO_SUPPORT','ko','지지'),
  ('UPGRADE_DEMO_SUPPORT','zh','支撑'),
  ('UPGRADE_DEMO_SUPPORT','ru','Поддержка'),
  ('UPGRADE_DEMO_SUPPORT_VALUE','en','{low} to {high}'),
  ('UPGRADE_DEMO_SUPPORT_VALUE','ko','{low}~{high}'),
  ('UPGRADE_DEMO_SUPPORT_VALUE','zh','{low} 至 {high}'),
  ('UPGRADE_DEMO_SUPPORT_VALUE','ru','от {low} до {high}'),
  ('UPGRADE_DEMO_NEEDS','en','Needs'),
  ('UPGRADE_DEMO_NEEDS','ko','필요 조건'),
  ('UPGRADE_DEMO_NEEDS','zh','需要'),
  ('UPGRADE_DEMO_NEEDS','ru','Нужно'),
  ('UPGRADE_DEMO_NEEDS_VALUE','en','A 1h close above {price}'),
  ('UPGRADE_DEMO_NEEDS_VALUE','ko','1시간봉 종가가 {price} 위'),
  ('UPGRADE_DEMO_NEEDS_VALUE','zh','1 小时收盘价高于 {price}'),
  ('UPGRADE_DEMO_NEEDS_VALUE','ru','Закрытие 1h выше {price}'),
  ('UPGRADE_DEMO_CAPTION','en','Example on a real Bitcoin 1h chart, {date}'),
  ('UPGRADE_DEMO_CAPTION','ko','실제 비트코인 1시간 차트 예시, {date}'),
  ('UPGRADE_DEMO_CAPTION','zh','真实比特币 1 小时图表示例，{date}'),
  ('UPGRADE_DEMO_CAPTION','ru','Пример на реальном графике биткоина 1h, {date}'),
  ('UPGRADE_DEMO_AGAIN','en','Play again'),
  ('UPGRADE_DEMO_AGAIN','ko','다시 재생'),
  ('UPGRADE_DEMO_AGAIN','zh','再播放一次'),
  ('UPGRADE_DEMO_AGAIN','ru','Воспроизвести снова'),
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
  ('SETTINGS_SUB_PRICE_MONTHLY','en','Plan price: {price} a month'),
  ('SETTINGS_SUB_PRICE_MONTHLY','ko','플랜 가격: 월 {price}'),
  ('SETTINGS_SUB_PRICE_MONTHLY','zh','方案价格:每月 {price}'),
  ('SETTINGS_SUB_PRICE_MONTHLY','ru','Цена плана: {price} в месяц'),
  ('SETTINGS_SUB_PRICE_MONTHLY','ar','سعر الخطة: {price} شهريًا'),
  ('SETTINGS_SUB_PRICE_YEARLY','en','Plan price: {price} a year'),
  ('SETTINGS_SUB_PRICE_YEARLY','ko','플랜 가격: 연 {price}'),
  ('SETTINGS_SUB_PRICE_YEARLY','zh','方案价格:每年 {price}'),
  ('SETTINGS_SUB_PRICE_YEARLY','ru','Цена плана: {price} в год'),
  ('SETTINGS_SUB_PRICE_YEARLY','ar','سعر الخطة: {price} سنويًا'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','en','Plan price: {price} every two weeks'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','ko','플랜 가격: 2주마다 {price}'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','zh','方案价格:每两周 {price}'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','ru','Цена плана: {price} каждые две недели'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','ar','سعر الخطة: {price} كل أسبوعين'),
  ('SWITCH_YEARLY_PAY_BODY','ar','تدفع {price} الآن. تتوقف خطتك الشهرية عن التجديد. تبدأ خطتك السنوية في {date}، عند انتهاء هذا الشهر.'),
  ('SWITCH_YEARLY_PAY_BODY','en','You pay {price} now. Your monthly plan stops renewing. Your yearly plan starts on {date}, when this month ends.'),
  ('SWITCH_YEARLY_PAY_BODY','ko','지금 {price}를 결제합니다. 월간 플랜은 더 이상 갱신되지 않습니다. 이번 달이 끝나는 {date}에 연간 플랜이 시작됩니다.'),
  ('SWITCH_YEARLY_PAY_BODY','ru','Вы платите {price} сейчас. Месячный план перестанет продлеваться. Годовой план начнётся {date}, когда закончится этот месяц.'),
  ('SWITCH_YEARLY_PAY_BODY','zh','您现在支付 {price}。您的月度方案将停止续订。年度方案将于 {date}（本月结束时）开始。'),
  ('SWITCH_YEARLY_PAY_BODY_NO_DATE','ar','تدفع {price} الآن. تتوقف خطتك الشهرية عن التجديد. تبدأ خطتك السنوية عند انتهاء هذا الشهر.'),
  ('SWITCH_YEARLY_PAY_BODY_NO_DATE','en','You pay {price} now. Your monthly plan stops renewing. Your yearly plan starts when this month ends.'),
  ('SWITCH_YEARLY_PAY_BODY_NO_DATE','ko','지금 {price}를 결제합니다. 월간 플랜은 더 이상 갱신되지 않습니다. 이번 달이 끝나면 연간 플랜이 시작됩니다.'),
  ('SWITCH_YEARLY_PAY_BODY_NO_DATE','ru','Вы платите {price} сейчас. Месячный план перестанет продлеваться. Годовой план начнётся, когда закончится этот месяц.'),
  ('SWITCH_YEARLY_PAY_BODY_NO_DATE','zh','您现在支付 {price}。您的月度方案将停止续订。年度方案将在本月结束时开始。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('UPGRADE_OFFER_TITLE','en','AI-assisted trading'),
  ('UPGRADE_OFFER_TITLE','ko','AI 보조 트레이딩'),
  ('UPGRADE_OFFER_TITLE','zh','AI 辅助交易'),
  ('UPGRADE_OFFER_TITLE','ru','Трейдинг с помощью AI'),
  ('UPGRADE_OFFER_SUB','en','AI reads the chart for you. You decide every trade.'),
  ('UPGRADE_OFFER_SUB','ko','AI가 차트를 대신 읽어 드립니다. 모든 거래는 직접 결정합니다.'),
  ('UPGRADE_OFFER_SUB','zh','AI 为你解读图表，每笔交易由你决定。'),
  ('UPGRADE_OFFER_SUB','ru','AI читает график за вас. Каждую сделку решаете вы.'),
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
  ('UPGRADE_OFFER_CHART_ALT','en','Bitcoin chart from the Arena with trend lines and price levels'),
  ('UPGRADE_OFFER_CHART_ALT','ko','추세선과 가격 레벨이 표시된 Arena의 비트코인 차트'),
  ('UPGRADE_OFFER_CHART_ALT','zh','Arena 中带趋势线和价格水平的比特币图表'),
  ('UPGRADE_OFFER_CHART_ALT','ru','График биткоина из Arena с линиями тренда и ценовыми уровнями'),
  ('UPGRADE_OFFER_PLANS_LEGEND','en','Choose your plan'),
  ('UPGRADE_OFFER_PLANS_LEGEND','ko','플랜 선택'),
  ('UPGRADE_OFFER_PLANS_LEGEND','zh','选择你的方案'),
  ('UPGRADE_OFFER_PLANS_LEGEND','ru','Выберите план'),
  ('UPGRADE_DEMO_BUSY','en','AI is reading the chart'),
  ('UPGRADE_DEMO_BUSY','ko','AI가 차트를 읽는 중'),
  ('UPGRADE_DEMO_BUSY','zh','AI 正在解读图表'),
  ('UPGRADE_DEMO_BUSY','ru','AI читает график'),
  ('UPGRADE_DEMO_DONE','en','AI read: Wait'),
  ('UPGRADE_DEMO_DONE','ko','AI 판단: 대기'),
  ('UPGRADE_DEMO_DONE','zh','AI 解读：观望'),
  ('UPGRADE_DEMO_DONE','ru','Вывод AI: Ждать'),
  ('UPGRADE_DEMO_TREND','en','Trend'),
  ('UPGRADE_DEMO_TREND','ko','추세'),
  ('UPGRADE_DEMO_TREND','zh','趋势'),
  ('UPGRADE_DEMO_TREND','ru','Тренд'),
  ('UPGRADE_DEMO_TREND_VALUE','en','Price is above {n} of {m} trend lines'),
  ('UPGRADE_DEMO_TREND_VALUE','ko','가격이 추세선 {m}개 중 {n}개 위에 있음'),
  ('UPGRADE_DEMO_TREND_VALUE','zh','价格高于 {m} 条趋势线中的 {n} 条'),
  ('UPGRADE_DEMO_TREND_VALUE','ru','Цена выше {n} из {m} линий тренда'),
  ('UPGRADE_DEMO_RESISTANCE','en','Resistance'),
  ('UPGRADE_DEMO_RESISTANCE','ko','저항'),
  ('UPGRADE_DEMO_RESISTANCE','zh','阻力'),
  ('UPGRADE_DEMO_RESISTANCE','ru','Сопротивление'),
  ('UPGRADE_DEMO_RESISTANCE_VALUE','en','Price is inside {low} to {high}'),
  ('UPGRADE_DEMO_RESISTANCE_VALUE','ko','가격이 {low}~{high} 구간 안에 있음'),
  ('UPGRADE_DEMO_RESISTANCE_VALUE','zh','价格位于 {low} 至 {high} 区间内'),
  ('UPGRADE_DEMO_RESISTANCE_VALUE','ru','Цена внутри зоны от {low} до {high}'),
  ('UPGRADE_DEMO_SUPPORT','en','Support'),
  ('UPGRADE_DEMO_SUPPORT','ko','지지'),
  ('UPGRADE_DEMO_SUPPORT','zh','支撑'),
  ('UPGRADE_DEMO_SUPPORT','ru','Поддержка'),
  ('UPGRADE_DEMO_SUPPORT_VALUE','en','{low} to {high}'),
  ('UPGRADE_DEMO_SUPPORT_VALUE','ko','{low}~{high}'),
  ('UPGRADE_DEMO_SUPPORT_VALUE','zh','{low} 至 {high}'),
  ('UPGRADE_DEMO_SUPPORT_VALUE','ru','от {low} до {high}'),
  ('UPGRADE_DEMO_NEEDS','en','Needs'),
  ('UPGRADE_DEMO_NEEDS','ko','필요 조건'),
  ('UPGRADE_DEMO_NEEDS','zh','需要'),
  ('UPGRADE_DEMO_NEEDS','ru','Нужно'),
  ('UPGRADE_DEMO_NEEDS_VALUE','en','A 1h close above {price}'),
  ('UPGRADE_DEMO_NEEDS_VALUE','ko','1시간봉 종가가 {price} 위'),
  ('UPGRADE_DEMO_NEEDS_VALUE','zh','1 小时收盘价高于 {price}'),
  ('UPGRADE_DEMO_NEEDS_VALUE','ru','Закрытие 1h выше {price}'),
  ('UPGRADE_DEMO_CAPTION','en','Example on a real Bitcoin 1h chart, {date}'),
  ('UPGRADE_DEMO_CAPTION','ko','실제 비트코인 1시간 차트 예시, {date}'),
  ('UPGRADE_DEMO_CAPTION','zh','真实比特币 1 小时图表示例，{date}'),
  ('UPGRADE_DEMO_CAPTION','ru','Пример на реальном графике биткоина 1h, {date}'),
  ('UPGRADE_DEMO_AGAIN','en','Play again'),
  ('UPGRADE_DEMO_AGAIN','ko','다시 재생'),
  ('UPGRADE_DEMO_AGAIN','zh','再播放一次'),
  ('UPGRADE_DEMO_AGAIN','ru','Воспроизвести снова'),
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
  ('SETTINGS_SUB_PRICE_MONTHLY','en','Plan price: {price} a month'),
  ('SETTINGS_SUB_PRICE_MONTHLY','ko','플랜 가격: 월 {price}'),
  ('SETTINGS_SUB_PRICE_MONTHLY','zh','方案价格:每月 {price}'),
  ('SETTINGS_SUB_PRICE_MONTHLY','ru','Цена плана: {price} в месяц'),
  ('SETTINGS_SUB_PRICE_MONTHLY','ar','سعر الخطة: {price} شهريًا'),
  ('SETTINGS_SUB_PRICE_YEARLY','en','Plan price: {price} a year'),
  ('SETTINGS_SUB_PRICE_YEARLY','ko','플랜 가격: 연 {price}'),
  ('SETTINGS_SUB_PRICE_YEARLY','zh','方案价格:每年 {price}'),
  ('SETTINGS_SUB_PRICE_YEARLY','ru','Цена плана: {price} в год'),
  ('SETTINGS_SUB_PRICE_YEARLY','ar','سعر الخطة: {price} سنويًا'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','en','Plan price: {price} every two weeks'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','ko','플랜 가격: 2주마다 {price}'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','zh','方案价格:每两周 {price}'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','ru','Цена плана: {price} каждые две недели'),
  ('SETTINGS_SUB_PRICE_FORTNIGHTLY','ar','سعر الخطة: {price} كل أسبوعين'),
  ('SWITCH_YEARLY_PAY_BODY','ar','تدفع {price} الآن. تتوقف خطتك الشهرية عن التجديد. تبدأ خطتك السنوية في {date}، عند انتهاء هذا الشهر.'),
  ('SWITCH_YEARLY_PAY_BODY','en','You pay {price} now. Your monthly plan stops renewing. Your yearly plan starts on {date}, when this month ends.'),
  ('SWITCH_YEARLY_PAY_BODY','ko','지금 {price}를 결제합니다. 월간 플랜은 더 이상 갱신되지 않습니다. 이번 달이 끝나는 {date}에 연간 플랜이 시작됩니다.'),
  ('SWITCH_YEARLY_PAY_BODY','ru','Вы платите {price} сейчас. Месячный план перестанет продлеваться. Годовой план начнётся {date}, когда закончится этот месяц.'),
  ('SWITCH_YEARLY_PAY_BODY','zh','您现在支付 {price}。您的月度方案将停止续订。年度方案将于 {date}（本月结束时）开始。'),
  ('SWITCH_YEARLY_PAY_BODY_NO_DATE','ar','تدفع {price} الآن. تتوقف خطتك الشهرية عن التجديد. تبدأ خطتك السنوية عند انتهاء هذا الشهر.'),
  ('SWITCH_YEARLY_PAY_BODY_NO_DATE','en','You pay {price} now. Your monthly plan stops renewing. Your yearly plan starts when this month ends.'),
  ('SWITCH_YEARLY_PAY_BODY_NO_DATE','ko','지금 {price}를 결제합니다. 월간 플랜은 더 이상 갱신되지 않습니다. 이번 달이 끝나면 연간 플랜이 시작됩니다.'),
  ('SWITCH_YEARLY_PAY_BODY_NO_DATE','ru','Вы платите {price} сейчас. Месячный план перестанет продлеваться. Годовой план начнётся, когда закончится этот месяц.'),
  ('SWITCH_YEARLY_PAY_BODY_NO_DATE','zh','您现在支付 {price}。您的月度方案将停止续订。年度方案将在本月结束时开始。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
