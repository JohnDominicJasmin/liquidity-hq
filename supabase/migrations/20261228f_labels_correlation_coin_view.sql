-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Correlation page, one coin at a time (owner-approved picture, 28 Dec 2026): its texts and the texts of its loading, failed, too-few and
-- missing-coin states (those states wait for the owner's word before going live). en, ko, ru, zh; upserts only. md5 of each value:
--   CORR_MOVES_WITH en a1e2edb3eb223cf998f708fe06f8ce7b
--   CORR_MOVES_WITH ko ab15360940a0e3a3d91f5b8e952171c2
--   CORR_MOVES_WITH ru 4e9961a04f5e60457728ea0ce6a5f1f1
--   CORR_MOVES_WITH zh 39ce6dc664fefd33fb0026ece5c7fcfa
--   CORR_COIN_PICK_ARIA en ab9ef77eac577f29b9e71ae38e8f7677
--   CORR_COIN_PICK_ARIA ko a0493da27e91ada371030645d92b9b17
--   CORR_COIN_PICK_ARIA ru 27ffd3bafb15c72e45dcff4118f8d1f3
--   CORR_COIN_PICK_ARIA zh d9b17e47d9362652e0a81dccea5c6301
--   CORR_RANGE_ARIA en 8ae4a627e28635267b1fc532c618e41b
--   CORR_RANGE_ARIA ko 7bc7c5c4241a57e9a9f6e4d71cdfd281
--   CORR_RANGE_ARIA ru f90bfbcc0897050f9db1ba4decb693b6
--   CORR_RANGE_ARIA zh cd649f76d42355e6aef72227f9152feb
--   CORR_SAY_FEW en 96ec0532dfa007b89159d2cc26ffc2d2
--   CORR_SAY_FEW ko 618f0f3f54ff3841b434070d14a72a95
--   CORR_SAY_FEW ru 328eaa8693aa3afb8b7f383541e62f46
--   CORR_SAY_FEW zh f2ccdd0ceed6d1a752e60a92f46bca79
--   CORR_SAY_SOME en aabcb68fc181cd985e3007819668b596
--   CORR_SAY_SOME ko c579d095fe3ba177d12567906c7fe18c
--   CORR_SAY_SOME ru 86790a60038a07a72336aa42fdcc018f
--   CORR_SAY_SOME zh a33d80e693b67c5614edc881028e3bbe
--   CORR_SAY_MOST en 4e7dd901c161b1d9d4bf2ab3be7733c4
--   CORR_SAY_MOST ko 9b53950b58213f75f90b632be6ad10c3
--   CORR_SAY_MOST ru 44e56b22ba252098d4e4d7f6f5868ba5
--   CORR_SAY_MOST zh 3cc8f03dbf0368019b5c45bd81c83aa2
--   CORR_SAY_ALL en e1e588f5e2b2a14d310776d872e1bbb5
--   CORR_SAY_ALL ko 5666c7bd65c6cd71e96739b028db40a1
--   CORR_SAY_ALL ru 94fd1715e6e19ace3b88cc07d702ee10
--   CORR_SAY_ALL zh 7f2faf09c58c6327d20fd6daee389147
--   CORR_SAY_RANGE_24H en c26489764c7ed7d039a88b2f86247f8e
--   CORR_SAY_RANGE_24H ko 2b180c4dc435a61b62de9bca42cd5fa2
--   CORR_SAY_RANGE_24H ru 45ad7298da6c9ed3519f4f139c08289b
--   CORR_SAY_RANGE_24H zh 530898d785c3e771d01edc3acfa081a0
--   CORR_SAY_RANGE_7D en 86236923bee58ded8759b2ac8cf6554a
--   CORR_SAY_RANGE_7D ko 766e80214d3639c2e354170df040e26e
--   CORR_SAY_RANGE_7D ru 518f6fedab31a3c9ac25220fa546baad
--   CORR_SAY_RANGE_7D zh 0438669e63800f8c1f57e2653dea13e7
--   CORR_SAY_RANGE_30D en 96711cbb79e8efdefd438443a20d6f42
--   CORR_SAY_RANGE_30D ko 1198c0ad44e31a2663072ebc58b92a37
--   CORR_SAY_RANGE_30D ru b7cb1124dc2d9663d716e5355b6eda79
--   CORR_SAY_RANGE_30D zh 9b2913e32b6862c843509643a72702e6
--   CORR_SAY_AVG en 6b8e07da3d79fe30ddec22c2a3e8ff34
--   CORR_SAY_AVG ko 8b029a8627cc68fbdbbcc3b382c6fe3d
--   CORR_SAY_AVG ru fbfbf8d9b41efa923640d232e7f4b9db
--   CORR_SAY_AVG zh 877b972cad525b80e60eb3c5e34e7cdd
--   CORR_PLOT_ARIA en 632aa0006f6d467d9ba5afdbc77585b9
--   CORR_PLOT_ARIA ko 5ad26da8a98dcc5aed3817c2cfbbc72e
--   CORR_PLOT_ARIA ru 4463b9ad49691fe4c2ca26de46745f76
--   CORR_PLOT_ARIA zh 53ef173afeee64f9fc33b3c5c93da1d2
--   CORR_AXIS_OPPOSITE en d8d76e03141ed1cf0d5704df71efbfef
--   CORR_AXIS_OPPOSITE ko a2f72b2a8d73f165fa9ad8cca13e4a3b
--   CORR_AXIS_OPPOSITE ru aababb80aaba7fadcfbe408542f54a81
--   CORR_AXIS_OPPOSITE zh 123adf145ef17a520a2463cca59882c0
--   CORR_AXIS_NONE en 5e71a8f17341dac06da15ad46a988123
--   CORR_AXIS_NONE ko a5aeb1d1f7bd3c3634495e51c798ed1e
--   CORR_AXIS_NONE ru 816a06184aa71174b803d3858d901dc3
--   CORR_AXIS_NONE zh dc13f512ec8d22b06d8de253f4711f4c
--   CORR_AXIS_SAME en 8a748ee22d4fff4ae0fb95a1ff9f091b
--   CORR_AXIS_SAME ko 4a823d41f9971acee6f7c92ecaa46a2f
--   CORR_AXIS_SAME ru d00a1979d8897b259d834e94ae629b23
--   CORR_AXIS_SAME zh a0b07d4a2e4d822525c3058d5a65f6d1
--   CORR_DOT_HINT en 5205b9ad207185ed44db2aecfca1fcb9
--   CORR_DOT_HINT ko b686c84779844271cdde3357800d5447
--   CORR_DOT_HINT ru 487d1af03845013ac700fedce74e3627
--   CORR_DOT_HINT zh 68ea937bc7db9e45c622adc36b281724
--   CORR_DOT_READ en 51fd66372fa2bfdb06dfee94bd85308d
--   CORR_DOT_READ ko f7b16ee713bd09c5b553502090a49254
--   CORR_DOT_READ ru c818e6de240414acb433a0873abbee83
--   CORR_DOT_READ zh cb59c7da67a1c1aeceba7511a6fa03c9
--   CORR_MOST_ALIKE en 5dfd81a724963fc44251106f676306d8
--   CORR_MOST_ALIKE ko be54b0ec1a4f64ba8708057c5d8f4e8d
--   CORR_MOST_ALIKE ru b98cf8af97d0af998bb4723d1dfe5681
--   CORR_MOST_ALIKE zh 2fd5e63305e1df890b0b96782513b65b
--   CORR_LEAST_ALIKE en 172a0a0dab3bf764abef1dd90f1dc6f4
--   CORR_LEAST_ALIKE ko d8d553066fca56c521ea453e49abf4ac
--   CORR_LEAST_ALIKE ru 7bcb8cf193a328ea13a34a709a3f7ebf
--   CORR_LEAST_ALIKE zh e1d18e602522bd3bbf0817643fde9c2a
--   CORR_ROW_ARIA en 1e9b80c681f7391cc9f70f5545b0a58b
--   CORR_ROW_ARIA ko 31e3858cb53b30985f7b18d070e4331c
--   CORR_ROW_ARIA ru 556c8ed53c693f703b7890369453cae6
--   CORR_ROW_ARIA zh a5b125f7b3ba514bf1712686a971f71f
--   CORR_SHOW_ALL en 40ef1634bd432fd86f8fedd89363893c
--   CORR_SHOW_ALL ko 5d8169a3525334e8a676a3417ccd0646
--   CORR_SHOW_ALL ru de9bcacddd70eaad7af86532db7a1d5f
--   CORR_SHOW_ALL zh f67b1620088d56e55449af8cd285e135
--   CORR_SHOW_FEWER en b9a769673697ce1da14fba27ddb9532d
--   CORR_SHOW_FEWER ko 68c9040dec8cacb5e618d1c7b2056713
--   CORR_SHOW_FEWER ru 124476779f0aa0a713de61aa15c79a9a
--   CORR_SHOW_FEWER zh def9e98b60e3bfc493bcd7693e702096
--   CORR_GRID_TITLE en 94a1d3130ff0106f8b2f7ad080517006
--   CORR_GRID_TITLE ko a94e74b49f7264e1b43aa78cc2cd51fe
--   CORR_GRID_TITLE ru 47ca9a969b79439d0df480226a4f5b74
--   CORR_GRID_TITLE zh 5a7a8da9547bf14b7d7fe44d1be28126
--   CORR_GRID_ARIA en 5463490c5996dda28cd9abb2f9b96c00
--   CORR_GRID_ARIA ko 0302d1da8847885de7dde8db8e3e96de
--   CORR_GRID_ARIA ru 686c001a46b4035910781603e22f8e4c
--   CORR_GRID_ARIA zh 4537cc0b0b5ae878c27b580925f0bcd9
--   CORR_GRID_HINT_POINT en f4810f740532a96a7b00a6f585de8909
--   CORR_GRID_HINT_POINT ko 6d939ca1d3c3858c3ba40de7f7a3dcff
--   CORR_GRID_HINT_POINT ru 58c75409d21427e06e7d72a558af05ca
--   CORR_GRID_HINT_POINT zh 74381631e64159cb373838fa06352c22
--   CORR_GRID_HINT_TAP en 01e65f5830b94200a13690dcc3b69034
--   CORR_GRID_HINT_TAP ko ee7d8217686a87794cf27991bd8b6ce8
--   CORR_GRID_HINT_TAP ru 718ca61c1c1f823146027ac63f26eacb
--   CORR_GRID_HINT_TAP zh b6a7d207fda15655732636388325a5cf
--   CORR_PAIR_NAME en 83ea842282fc20370bfb956fecad40f0
--   CORR_PAIR_NAME ko 4068bd202f9b2addde5a0312173b0435
--   CORR_PAIR_NAME ru bc97b18deeb818391d42b2b1bb6220da
--   CORR_PAIR_NAME zh f7b6aa052ab3267e1c5f6f83993033e1
--   CORR_PAIRS_TITLE en 3c88ae524d612484c418e0b881ea22c3
--   CORR_PAIRS_TITLE ko a79df7af548beeb1458eca1fdbd66a59
--   CORR_PAIRS_TITLE ru 6bfa0e343544a386769a1d62730ef328
--   CORR_PAIRS_TITLE zh f40f259cbc94b191913eb8444f1cee80
--   CORR_PRICES_READ en d0f9d6b63d699753f4f1a5e3e5c0ec30
--   CORR_PRICES_READ ko 44f4967b768d15df544b91e07ce5eabb
--   CORR_PRICES_READ ru 1b9c60e636c0406a95e6a4ae3c5799a0
--   CORR_PRICES_READ zh 8f2092b56dc60df09297f96bda7f6517
--   CORR_COINS_READ en d3abd595758bfea62b308674c68269fa
--   CORR_COINS_READ ko 4bf7c2fef350cd81988ce2f8d178e089
--   CORR_COINS_READ ru 9f62c33b96c59a58f94f09c90f0df464
--   CORR_COINS_READ zh c4a1c51dccdd3bf552b54c63e895c86d
--   CORR_LOADING en 09eabde800332d6ccf4b3cc57cc31ba4
--   CORR_LOADING ko d31437661a10fa198c68ac5b2f7b8a11
--   CORR_LOADING ru f7a424ffe77ae0de9367033c7374fe3b
--   CORR_LOADING zh f6465de32169d45cc756f87cbd361afb
--   CORR_MISSING_TITLE en 1722d2df5166df5c04c4698737673ed1
--   CORR_MISSING_TITLE ko c924a0186813767aa633d8db8cbde54b
--   CORR_MISSING_TITLE ru 182ef82793df65927af7d5408ae69757
--   CORR_MISSING_TITLE zh 70060698fc36ffaecad78de9a04b13b0
--   CORR_MISSING_BODY en 8c0c9a52e4a7bd05822703f77fb28775
--   CORR_MISSING_BODY ko dba997aaa32d7f5af6f5294cd03b9eab
--   CORR_MISSING_BODY ru 4d15246c2884c0fd1aaa2c680f61d52a
--   CORR_MISSING_BODY zh e48ce8d60c33ea8aa3b328a85f280a60
--   CORR_FEW_TITLE en dc5586625b239a6c99e588d78f9abc22
--   CORR_FEW_TITLE ko 14c9d62ddddb39d30a4311e9ec8bedfa
--   CORR_FEW_TITLE ru 6ed4ae29d458227ba512011c234c031e
--   CORR_FEW_TITLE zh 386aa6d623b1c8a069e8d62b2ce63ab4
--   CORR_FEW_BODY en 895f60af03a15de76f1b34d139c690f9
--   CORR_FEW_BODY ko 6f0e26e12a70236b0388b6ec161333da
--   CORR_FEW_BODY ru 4db2aff462980fb057936769d22046f6
--   CORR_FEW_BODY zh c9672666586e8d26ce89973496b2f0c9

-- The help text under the page (SEO_CORRELATION_*) rewritten for this page (PM 2026-12-28); md5 of each value:
--   SEO_CORRELATION_TITLE en 991d9bd1c09900d2ab2ee713828d3488
--   SEO_CORRELATION_TITLE ko 7258c17d61b5be2562e3a7fa9281fac8
--   SEO_CORRELATION_TITLE ru 438bca51e51eefd48e194019e0e3a0d0
--   SEO_CORRELATION_TITLE zh 4954d935397f1addf68dba46f80abfb8
--   SEO_CORRELATION_P1 en 5edd8cf234a02d44a897a90530763ca5
--   SEO_CORRELATION_P1 ko 7547327ff75965372527de8c880556c0
--   SEO_CORRELATION_P1 ru f92bca4a4448cd1ec4eedba0c9fdbe8b
--   SEO_CORRELATION_P1 zh 8659fc293b77e4a392efbd8e570fcd48
--   SEO_CORRELATION_P2 en 736922cebfea52e586f36eb1c62bca54
--   SEO_CORRELATION_P2 ko 9abe209a83397ee6350b8ed65f8250ef
--   SEO_CORRELATION_P2 ru 9bb97c258ac84703874257085cf8e574
--   SEO_CORRELATION_P2 zh 2527bf382a9db3a54cd4b557d0ed982a
--   SEO_CORRELATION_Q2 en b7fe79f25d8d37368bee61ca32b8f957
--   SEO_CORRELATION_Q2 ko a279a1adc6cca2dd7edf9707de82ab9d
--   SEO_CORRELATION_Q2 ru 25ed5e39a0852bfbd76454703bee5cc0
--   SEO_CORRELATION_Q2 zh 061ae892bf108ccaea1caad8ea67b5aa
--   SEO_CORRELATION_Q3 en 3ed65037967f0abf43894aeffcfd88da
--   SEO_CORRELATION_Q3 ko 99bc55d20eb8ccbfd386f86b0d74be4b
--   SEO_CORRELATION_Q3 ru d639dc82bfa3852b043813b171664aff
--   SEO_CORRELATION_Q3 zh 6d600d27b881ff8663ae0155f9533ed8
--   SEO_CORRELATION_A3 en a6ddb5f604ebc4231c37307b049d6050
--   SEO_CORRELATION_A3 ko c364c1fc1735eef302695d77d1ed4330
--   SEO_CORRELATION_A3 ru ea35f0f4d8d974e3e51c422c45e5fd72
--   SEO_CORRELATION_A3 zh 6b1117ac5aaf94f639fecb263af3c830
--   SEO_CORRELATION_Q4 en 8b656f8bcac9a8d106c06b7472ce4d6e
--   SEO_CORRELATION_Q4 ko e5ec71323785613d3aeb61995f79e16b
--   SEO_CORRELATION_Q4 ru 12feb4d2fcb78f36e39d7d0b440d3947
--   SEO_CORRELATION_Q4 zh c975b0a7003f4d5ba939c2dc400defff
--   SEO_CORRELATION_A4 en 9eae2800014759504fbb7e0ba162d75c
--   SEO_CORRELATION_A4 ko 54c02ab4a1ac30f75f7a963429d77b74
--   SEO_CORRELATION_A4 ru 74fb38cf4cdcad582845303192484bf7
--   SEO_CORRELATION_A4 zh c40de3130fd3f88f784b36d9c9b7493f

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('CORR_MOVES_WITH','en','Moves with'),
  ('CORR_MOVES_WITH','ko','함께 움직임'),
  ('CORR_MOVES_WITH','ru','Движется вместе с'),
  ('CORR_MOVES_WITH','zh','联动'),
  ('CORR_COIN_PICK_ARIA','en','Coin to compare with'),
  ('CORR_COIN_PICK_ARIA','ko','비교할 코인'),
  ('CORR_COIN_PICK_ARIA','ru','Монета для сравнения'),
  ('CORR_COIN_PICK_ARIA','zh','要比较的币种'),
  ('CORR_RANGE_ARIA','en','Time range'),
  ('CORR_RANGE_ARIA','ko','기간'),
  ('CORR_RANGE_ARIA','ru','Период'),
  ('CORR_RANGE_ARIA','zh','时间范围'),
  ('CORR_SAY_FEW','en','Few coins moved with {coin}'),
  ('CORR_SAY_FEW','ko','{coin}와 함께 움직인 코인은 적었습니다'),
  ('CORR_SAY_FEW','ru','Мало монет двигалось вместе с {coin}'),
  ('CORR_SAY_FEW','zh','很少有币种与 {coin} 同向变动'),
  ('CORR_SAY_SOME','en','Some coins moved with {coin}'),
  ('CORR_SAY_SOME','ko','일부 코인이 {coin}와 함께 움직였습니다'),
  ('CORR_SAY_SOME','ru','Часть монет двигалась вместе с {coin}'),
  ('CORR_SAY_SOME','zh','部分币种与 {coin} 同向变动'),
  ('CORR_SAY_MOST','en','Most coins moved with {coin}'),
  ('CORR_SAY_MOST','ko','대부분의 코인이 {coin}와 함께 움직였습니다'),
  ('CORR_SAY_MOST','ru','Большинство монет двигалось вместе с {coin}'),
  ('CORR_SAY_MOST','zh','多数币种与 {coin} 同向变动'),
  ('CORR_SAY_ALL','en','Almost all coins moved with {coin}'),
  ('CORR_SAY_ALL','ko','거의 모든 코인이 {coin}와 함께 움직였습니다'),
  ('CORR_SAY_ALL','ru','Почти все монеты двигались вместе с {coin}'),
  ('CORR_SAY_ALL','zh','几乎所有币种都与 {coin} 同向变动'),
  ('CORR_SAY_RANGE_24H','en','in the last 24 hours.'),
  ('CORR_SAY_RANGE_24H','ko','(최근 24시간).'),
  ('CORR_SAY_RANGE_24H','ru','за последние 24 часа.'),
  ('CORR_SAY_RANGE_24H','zh','（过去 24 小时）。'),
  ('CORR_SAY_RANGE_7D','en','in the last 7 days.'),
  ('CORR_SAY_RANGE_7D','ko','(최근 7일).'),
  ('CORR_SAY_RANGE_7D','ru','за последние 7 дней.'),
  ('CORR_SAY_RANGE_7D','zh','（过去 7 天）。'),
  ('CORR_SAY_RANGE_30D','en','in the last 30 days.'),
  ('CORR_SAY_RANGE_30D','ko','(최근 30일).'),
  ('CORR_SAY_RANGE_30D','ru','за последние 30 дней.'),
  ('CORR_SAY_RANGE_30D','zh','（过去 30 天）。'),
  ('CORR_SAY_AVG','en','Average {avg}, where 1 is the same move.'),
  ('CORR_SAY_AVG','ko','평균 {avg}, 1은 똑같이 움직였다는 뜻입니다.'),
  ('CORR_SAY_AVG','ru','В среднем {avg}; 1 означает одинаковое движение.'),
  ('CORR_SAY_AVG','zh','平均 {avg}，1 表示走势完全相同。'),
  ('CORR_PLOT_ARIA','en','Every coin as a dot, placed by how closely it moved'),
  ('CORR_PLOT_ARIA','ko','각 코인을 함께 움직인 정도에 따라 점으로 표시'),
  ('CORR_PLOT_ARIA','ru','Каждая монета точкой по тому, насколько похоже она двигалась'),
  ('CORR_PLOT_ARIA','zh','每个币种是一个点，位置表示联动程度'),
  ('CORR_AXIS_OPPOSITE','en','Opposite'),
  ('CORR_AXIS_OPPOSITE','ko','반대'),
  ('CORR_AXIS_OPPOSITE','ru','Наоборот'),
  ('CORR_AXIS_OPPOSITE','zh','反向'),
  ('CORR_AXIS_NONE','en','No link'),
  ('CORR_AXIS_NONE','ko','관련 없음'),
  ('CORR_AXIS_NONE','ru','Нет связи'),
  ('CORR_AXIS_NONE','zh','无关联'),
  ('CORR_AXIS_SAME','en','Same moves'),
  ('CORR_AXIS_SAME','ko','같은 움직임'),
  ('CORR_AXIS_SAME','ru','Одинаково'),
  ('CORR_AXIS_SAME','zh','同向'),
  ('CORR_DOT_HINT','en','Each dot is a coin. Tap one for its name.'),
  ('CORR_DOT_HINT','ko','점 하나가 코인 하나입니다. 눌러서 이름을 보세요.'),
  ('CORR_DOT_HINT','ru','Каждая точка: монета. Нажмите на точку, чтобы увидеть название.'),
  ('CORR_DOT_HINT','zh','每个点代表一个币种。点一下查看名称。'),
  ('CORR_DOT_READ','en','{value} with {coin}'),
  ('CORR_DOT_READ','ko','{coin}와 {value}'),
  ('CORR_DOT_READ','ru','{value} с {coin}'),
  ('CORR_DOT_READ','zh','与 {coin} 为 {value}'),
  ('CORR_MOST_ALIKE','en','Most alike'),
  ('CORR_MOST_ALIKE','ko','가장 비슷함'),
  ('CORR_MOST_ALIKE','ru','Самые похожие'),
  ('CORR_MOST_ALIKE','zh','最相似'),
  ('CORR_LEAST_ALIKE','en','Least alike'),
  ('CORR_LEAST_ALIKE','ko','가장 다름'),
  ('CORR_LEAST_ALIKE','ru','Наименее похожие'),
  ('CORR_LEAST_ALIKE','zh','最不相似'),
  ('CORR_ROW_ARIA','en','{name} {value}, compare every coin with {coin}'),
  ('CORR_ROW_ARIA','ko','{name} {value}, 모든 코인을 {coin}와 비교'),
  ('CORR_ROW_ARIA','ru','{name} {value}, сравнить все монеты с {coin}'),
  ('CORR_ROW_ARIA','zh','{name} {value}，将所有币种与 {coin} 比较'),
  ('CORR_SHOW_ALL','en','Show all {n} coins'),
  ('CORR_SHOW_ALL','ko','코인 {n}개 모두 보기'),
  ('CORR_SHOW_ALL','ru','Показать все монеты ({n})'),
  ('CORR_SHOW_ALL','zh','显示全部 {n} 个币种'),
  ('CORR_SHOW_FEWER','en','Show fewer coins'),
  ('CORR_SHOW_FEWER','ko','적게 보기'),
  ('CORR_SHOW_FEWER','ru','Показать меньше'),
  ('CORR_SHOW_FEWER','zh','收起'),
  ('CORR_GRID_TITLE','en','Every coin against every coin'),
  ('CORR_GRID_TITLE','ko','모든 코인 쌍'),
  ('CORR_GRID_TITLE','ru','Каждая монета с каждой'),
  ('CORR_GRID_TITLE','zh','所有币种两两对比'),
  ('CORR_GRID_ARIA','en','Colour grid of all coin pairs'),
  ('CORR_GRID_ARIA','ko','모든 코인 쌍의 색상 격자'),
  ('CORR_GRID_ARIA','ru','Цветная сетка всех пар монет'),
  ('CORR_GRID_ARIA','zh','所有币对的颜色网格'),
  ('CORR_GRID_HINT_POINT','en','Brighter green means closer. Point at a square to read it.'),
  ('CORR_GRID_HINT_POINT','ko','초록색이 밝을수록 더 비슷합니다. 칸에 마우스를 올려 값을 보세요.'),
  ('CORR_GRID_HINT_POINT','ru','Чем ярче зелёный, тем ближе. Наведите на клетку, чтобы увидеть значение.'),
  ('CORR_GRID_HINT_POINT','zh','绿色越亮表示越接近。将鼠标指向方格查看数值。'),
  ('CORR_GRID_HINT_TAP','en','Brighter green means closer. Tap a square to read it.'),
  ('CORR_GRID_HINT_TAP','ko','초록색이 밝을수록 더 비슷합니다. 칸을 눌러 값을 보세요.'),
  ('CORR_GRID_HINT_TAP','ru','Чем ярче зелёный, тем ближе. Нажмите на клетку, чтобы увидеть значение.'),
  ('CORR_GRID_HINT_TAP','zh','绿色越亮表示越接近。点一下方格查看数值。'),
  ('CORR_PAIR_NAME','en','{a} and {b}'),
  ('CORR_PAIR_NAME','ko','{a}와 {b}'),
  ('CORR_PAIR_NAME','ru','{a} и {b}'),
  ('CORR_PAIR_NAME','zh','{a} 与 {b}'),
  ('CORR_PAIRS_TITLE','en','Closest pairs in the market'),
  ('CORR_PAIRS_TITLE','ko','시장에서 가장 가까운 쌍'),
  ('CORR_PAIRS_TITLE','ru','Самые близкие пары на рынке'),
  ('CORR_PAIRS_TITLE','zh','市场中最接近的币对'),
  ('CORR_PRICES_READ','en','Prices read {time}.'),
  ('CORR_PRICES_READ','ko','가격 기준 시각: {time}.'),
  ('CORR_PRICES_READ','ru','Цены получены {time}.'),
  ('CORR_PRICES_READ','zh','价格读取于 {time}。'),
  ('CORR_COINS_READ','en','{n} of {m} coins have prices.'),
  ('CORR_COINS_READ','ko','코인 {m}개 중 {n}개의 가격을 읽었습니다.'),
  ('CORR_COINS_READ','ru','Цены есть у {n} из {m} монет.'),
  ('CORR_COINS_READ','zh','{m} 个币种中有 {n} 个有价格。'),
  ('CORR_LOADING','en','Reading prices: {n} of {m} coins.'),
  ('CORR_LOADING','ko','가격을 읽는 중: 코인 {m}개 중 {n}개.'),
  ('CORR_LOADING','ru','Читаем цены: {n} из {m} монет.'),
  ('CORR_LOADING','zh','正在读取价格：{n}/{m} 个币种。'),
  ('CORR_MISSING_TITLE','en','No prices for {coin} in this range right now.'),
  ('CORR_MISSING_TITLE','ko','지금 이 기간의 {coin} 가격이 없습니다.'),
  ('CORR_MISSING_TITLE','ru','Сейчас нет цен {coin} за этот период.'),
  ('CORR_MISSING_TITLE','zh','目前没有 {coin} 在此时间范围的价格。'),
  ('CORR_MISSING_BODY','en','Pick another coin. This page reads prices again by itself.'),
  ('CORR_MISSING_BODY','ko','다른 코인을 고르세요. 이 페이지는 가격을 자동으로 다시 읽습니다.'),
  ('CORR_MISSING_BODY','ru','Выберите другую монету. Страница сама прочитает цены снова.'),
  ('CORR_MISSING_BODY','zh','请选择其他币种。本页会自动重新读取价格。'),
  ('CORR_FEW_TITLE','en','Too few coins to compare with {coin}.'),
  ('CORR_FEW_TITLE','ko','{coin}와 비교할 코인이 너무 적습니다.'),
  ('CORR_FEW_TITLE','ru','Слишком мало монет для сравнения с {coin}.'),
  ('CORR_FEW_TITLE','zh','可与 {coin} 比较的币种太少。'),
  ('CORR_FEW_BODY','en','{n} of {m} have prices for this range. This page reads them again by itself.'),
  ('CORR_FEW_BODY','ko','이 기간에 가격이 있는 코인은 {m}개 중 {n}개입니다. 이 페이지는 자동으로 다시 읽습니다.'),
  ('CORR_FEW_BODY','ru','Цены за этот период есть у {n} из {m}. Страница сама прочитает их снова.'),
  ('CORR_FEW_BODY','zh','此时间范围内 {m} 个中有 {n} 个有价格。本页会自动重新读取。'),
  ('SEO_CORRELATION_TITLE','en','How to read the Correlation page'),
  ('SEO_CORRELATION_TITLE','ko','상관관계 페이지 보는 법'),
  ('SEO_CORRELATION_TITLE','ru','Как читать страницу корреляций'),
  ('SEO_CORRELATION_TITLE','zh','如何阅读相关性页面'),
  ('SEO_CORRELATION_P1','en','Pick a coin and a range of 24 hours, 7 days or 30 days. The page compares that coin with every other coin it tracks and places each one as a dot by how closely the two moved: to the right when they moved together, to the left when they moved in opposite directions. Below the dots are the five coins most alike and the five least alike for the coin you picked, and you can list them all. Tap any of them to compare everything with that coin instead.'),
  ('SEO_CORRELATION_P1','ko','코인 하나와 24시간, 7일 또는 30일 기간을 고르세요. 페이지는 그 코인을 추적하는 다른 모든 코인과 비교해, 두 코인이 얼마나 비슷하게 움직였는지에 따라 각 코인을 점으로 놓습니다. 함께 움직였으면 오른쪽, 반대로 움직였으면 왼쪽입니다. 점 아래에는 고른 코인과 가장 비슷한 코인 다섯 개와 가장 다른 코인 다섯 개가 있고, 전부 펼쳐 볼 수도 있습니다. 그중 하나를 누르면 모든 코인을 그 코인과 비교합니다.'),
  ('SEO_CORRELATION_P1','ru','Выберите монету и период: 24 часа, 7 дней или 30 дней. Страница сравнивает эту монету со всеми остальными отслеживаемыми монетами и ставит каждую точкой по тому, насколько похоже они двигались: правее, если вместе, левее, если в разные стороны. Под точками пять самых похожих и пять наименее похожих на выбранную монету, весь список можно раскрыть. Нажмите на любую, чтобы сравнить все монеты с ней.'),
  ('SEO_CORRELATION_P1','zh','选择一个币种和 24 小时、7 天或 30 天的时间范围。页面把该币种与其追踪的其他每个币种比较，并按两者走势的接近程度把每个币种放成一个点：同向变动靠右，反向变动靠左。点的下方列出与所选币种最相似和最不相似的各五个币种，也可以展开全部。点任意一个，即改为把所有币种与它比较。'),
  ('SEO_CORRELATION_P2','en','The grid shows every pair of coins at once, brighter green for pairs that moved more closely, and the closest pairs in the whole market are listed beside it. Each number is a correlation of the two coins'' percentage price changes, from hourly candles (4-hour candles for 30 days), worked out only on the candles both coins have, from +1 for the same moves to -1 for opposite moves. It describes the window you picked and says nothing certain about what happens next.'),
  ('SEO_CORRELATION_P2','ko','격자는 모든 코인 쌍을 한 번에 보여 주며, 더 비슷하게 움직인 쌍일수록 초록색이 밝습니다. 그 옆에는 시장 전체에서 가장 가까운 쌍이 나옵니다. 각 숫자는 두 코인의 가격 변동률 사이의 상관계수로, 1시간 캔들(30일은 4시간 캔들)에서 두 코인 모두에 있는 캔들만으로 계산하며, 같은 움직임은 +1, 반대 움직임은 -1입니다. 고른 기간을 설명할 뿐, 앞으로의 움직임에 대해 확실한 것은 말하지 않습니다.'),
  ('SEO_CORRELATION_P2','ru','Сетка показывает сразу все пары монет: чем ярче зелёный, тем ближе двигалась пара, а рядом перечислены самые близкие пары всего рынка. Каждое число это корреляция процентных изменений цены двух монет по часовым свечам (по 4-часовым для 30 дней), посчитанная только по свечам, которые есть у обеих монет: +1 одинаковое движение, -1 противоположное. Оно описывает выбранный период и ничего не говорит наверняка о том, что будет дальше.'),
  ('SEO_CORRELATION_P2','zh','网格一次显示所有币对，走势越接近的币对绿色越亮，旁边列出整个市场中最接近的币对。每个数字是两个币种价格变动百分比之间的相关系数，基于 1 小时 K 线（30 天为 4 小时 K 线），只用两个币种都有的 K 线计算，同向变动为 +1，反向变动为 -1。它描述的是你选择的时间段，对之后的走势不作任何确定的判断。'),
  ('SEO_CORRELATION_Q2','en','Why do the numbers change when I change the range?'),
  ('SEO_CORRELATION_Q2','ko','기간을 바꾸면 숫자가 왜 달라지나요?'),
  ('SEO_CORRELATION_Q2','ru','Почему числа меняются, когда я меняю период?'),
  ('SEO_CORRELATION_Q2','zh','为什么切换时间范围后数字会变？'),
  ('SEO_CORRELATION_Q3','en','What does the average under the coin''s name mean?'),
  ('SEO_CORRELATION_Q3','ko','코인 이름 아래의 평균은 무엇을 뜻하나요?'),
  ('SEO_CORRELATION_Q3','ru','Что значит среднее под названием монеты?'),
  ('SEO_CORRELATION_Q3','zh','币种名称下方的平均值是什么意思？'),
  ('SEO_CORRELATION_A3','en','It is the average correlation between the coin you picked and every other coin with prices in that range. A high value means most coins moved with it; a low value means most moved on their own.'),
  ('SEO_CORRELATION_A3','ko','고른 코인과 그 기간에 가격이 있는 다른 모든 코인 사이의 평균 상관계수입니다. 값이 높으면 대부분의 코인이 함께 움직였고, 낮으면 대부분 따로 움직였다는 뜻입니다.'),
  ('SEO_CORRELATION_A3','ru','Это средняя корреляция выбранной монеты со всеми остальными монетами, у которых есть цены за этот период. Высокое значение значит, что большинство монет двигалось вместе с ней; низкое, что большинство двигалось само по себе.'),
  ('SEO_CORRELATION_A3','zh','它是所选币种与该时间范围内有价格的其他所有币种之间的平均相关系数。数值高表示多数币种与它同向变动；数值低表示多数币种各自变动。'),
  ('SEO_CORRELATION_Q4','en','Are both coins compared over the same time?'),
  ('SEO_CORRELATION_Q4','ko','두 코인은 같은 시간으로 비교되나요?'),
  ('SEO_CORRELATION_Q4','ru','Сравниваются ли обе монеты за одно и то же время?'),
  ('SEO_CORRELATION_Q4','zh','两个币种是在同一时间段上比较的吗？'),
  ('SEO_CORRELATION_A4','en','Yes. A pair is compared only on the candles both coins have, matched by their time, so a coin whose prices arrived a candle late is not paired with the wrong hour. A coin without enough history in the range is left out.'),
  ('SEO_CORRELATION_A4','ko','네. 한 쌍은 두 코인 모두에 있는 캔들만, 시간을 맞춰 비교합니다. 그래서 가격이 캔들 하나 늦게 들어온 코인도 엉뚱한 시간과 짝지어지지 않습니다. 그 기간에 이력이 충분하지 않은 코인은 빠집니다.'),
  ('SEO_CORRELATION_A4','ru','Да. Пара сравнивается только по свечам, которые есть у обеих монет, сопоставленным по времени, поэтому монета, чьи цены пришли на свечу позже, не попадает в пару с чужим часом. Монета без достаточной истории за период не учитывается.'),
  ('SEO_CORRELATION_A4','zh','是的。一对币种只按时间对齐、用两者都有的 K 线比较，因此价格晚到一根 K 线的币种不会与错误的时段配对。该时间范围内历史不足的币种会被排除。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('CORR_MOVES_WITH','en','Moves with'),
  ('CORR_MOVES_WITH','ko','함께 움직임'),
  ('CORR_MOVES_WITH','ru','Движется вместе с'),
  ('CORR_MOVES_WITH','zh','联动'),
  ('CORR_COIN_PICK_ARIA','en','Coin to compare with'),
  ('CORR_COIN_PICK_ARIA','ko','비교할 코인'),
  ('CORR_COIN_PICK_ARIA','ru','Монета для сравнения'),
  ('CORR_COIN_PICK_ARIA','zh','要比较的币种'),
  ('CORR_RANGE_ARIA','en','Time range'),
  ('CORR_RANGE_ARIA','ko','기간'),
  ('CORR_RANGE_ARIA','ru','Период'),
  ('CORR_RANGE_ARIA','zh','时间范围'),
  ('CORR_SAY_FEW','en','Few coins moved with {coin}'),
  ('CORR_SAY_FEW','ko','{coin}와 함께 움직인 코인은 적었습니다'),
  ('CORR_SAY_FEW','ru','Мало монет двигалось вместе с {coin}'),
  ('CORR_SAY_FEW','zh','很少有币种与 {coin} 同向变动'),
  ('CORR_SAY_SOME','en','Some coins moved with {coin}'),
  ('CORR_SAY_SOME','ko','일부 코인이 {coin}와 함께 움직였습니다'),
  ('CORR_SAY_SOME','ru','Часть монет двигалась вместе с {coin}'),
  ('CORR_SAY_SOME','zh','部分币种与 {coin} 同向变动'),
  ('CORR_SAY_MOST','en','Most coins moved with {coin}'),
  ('CORR_SAY_MOST','ko','대부분의 코인이 {coin}와 함께 움직였습니다'),
  ('CORR_SAY_MOST','ru','Большинство монет двигалось вместе с {coin}'),
  ('CORR_SAY_MOST','zh','多数币种与 {coin} 同向变动'),
  ('CORR_SAY_ALL','en','Almost all coins moved with {coin}'),
  ('CORR_SAY_ALL','ko','거의 모든 코인이 {coin}와 함께 움직였습니다'),
  ('CORR_SAY_ALL','ru','Почти все монеты двигались вместе с {coin}'),
  ('CORR_SAY_ALL','zh','几乎所有币种都与 {coin} 同向变动'),
  ('CORR_SAY_RANGE_24H','en','in the last 24 hours.'),
  ('CORR_SAY_RANGE_24H','ko','(최근 24시간).'),
  ('CORR_SAY_RANGE_24H','ru','за последние 24 часа.'),
  ('CORR_SAY_RANGE_24H','zh','（过去 24 小时）。'),
  ('CORR_SAY_RANGE_7D','en','in the last 7 days.'),
  ('CORR_SAY_RANGE_7D','ko','(최근 7일).'),
  ('CORR_SAY_RANGE_7D','ru','за последние 7 дней.'),
  ('CORR_SAY_RANGE_7D','zh','（过去 7 天）。'),
  ('CORR_SAY_RANGE_30D','en','in the last 30 days.'),
  ('CORR_SAY_RANGE_30D','ko','(최근 30일).'),
  ('CORR_SAY_RANGE_30D','ru','за последние 30 дней.'),
  ('CORR_SAY_RANGE_30D','zh','（过去 30 天）。'),
  ('CORR_SAY_AVG','en','Average {avg}, where 1 is the same move.'),
  ('CORR_SAY_AVG','ko','평균 {avg}, 1은 똑같이 움직였다는 뜻입니다.'),
  ('CORR_SAY_AVG','ru','В среднем {avg}; 1 означает одинаковое движение.'),
  ('CORR_SAY_AVG','zh','平均 {avg}，1 表示走势完全相同。'),
  ('CORR_PLOT_ARIA','en','Every coin as a dot, placed by how closely it moved'),
  ('CORR_PLOT_ARIA','ko','각 코인을 함께 움직인 정도에 따라 점으로 표시'),
  ('CORR_PLOT_ARIA','ru','Каждая монета точкой по тому, насколько похоже она двигалась'),
  ('CORR_PLOT_ARIA','zh','每个币种是一个点，位置表示联动程度'),
  ('CORR_AXIS_OPPOSITE','en','Opposite'),
  ('CORR_AXIS_OPPOSITE','ko','반대'),
  ('CORR_AXIS_OPPOSITE','ru','Наоборот'),
  ('CORR_AXIS_OPPOSITE','zh','反向'),
  ('CORR_AXIS_NONE','en','No link'),
  ('CORR_AXIS_NONE','ko','관련 없음'),
  ('CORR_AXIS_NONE','ru','Нет связи'),
  ('CORR_AXIS_NONE','zh','无关联'),
  ('CORR_AXIS_SAME','en','Same moves'),
  ('CORR_AXIS_SAME','ko','같은 움직임'),
  ('CORR_AXIS_SAME','ru','Одинаково'),
  ('CORR_AXIS_SAME','zh','同向'),
  ('CORR_DOT_HINT','en','Each dot is a coin. Tap one for its name.'),
  ('CORR_DOT_HINT','ko','점 하나가 코인 하나입니다. 눌러서 이름을 보세요.'),
  ('CORR_DOT_HINT','ru','Каждая точка: монета. Нажмите на точку, чтобы увидеть название.'),
  ('CORR_DOT_HINT','zh','每个点代表一个币种。点一下查看名称。'),
  ('CORR_DOT_READ','en','{value} with {coin}'),
  ('CORR_DOT_READ','ko','{coin}와 {value}'),
  ('CORR_DOT_READ','ru','{value} с {coin}'),
  ('CORR_DOT_READ','zh','与 {coin} 为 {value}'),
  ('CORR_MOST_ALIKE','en','Most alike'),
  ('CORR_MOST_ALIKE','ko','가장 비슷함'),
  ('CORR_MOST_ALIKE','ru','Самые похожие'),
  ('CORR_MOST_ALIKE','zh','最相似'),
  ('CORR_LEAST_ALIKE','en','Least alike'),
  ('CORR_LEAST_ALIKE','ko','가장 다름'),
  ('CORR_LEAST_ALIKE','ru','Наименее похожие'),
  ('CORR_LEAST_ALIKE','zh','最不相似'),
  ('CORR_ROW_ARIA','en','{name} {value}, compare every coin with {coin}'),
  ('CORR_ROW_ARIA','ko','{name} {value}, 모든 코인을 {coin}와 비교'),
  ('CORR_ROW_ARIA','ru','{name} {value}, сравнить все монеты с {coin}'),
  ('CORR_ROW_ARIA','zh','{name} {value}，将所有币种与 {coin} 比较'),
  ('CORR_SHOW_ALL','en','Show all {n} coins'),
  ('CORR_SHOW_ALL','ko','코인 {n}개 모두 보기'),
  ('CORR_SHOW_ALL','ru','Показать все монеты ({n})'),
  ('CORR_SHOW_ALL','zh','显示全部 {n} 个币种'),
  ('CORR_SHOW_FEWER','en','Show fewer coins'),
  ('CORR_SHOW_FEWER','ko','적게 보기'),
  ('CORR_SHOW_FEWER','ru','Показать меньше'),
  ('CORR_SHOW_FEWER','zh','收起'),
  ('CORR_GRID_TITLE','en','Every coin against every coin'),
  ('CORR_GRID_TITLE','ko','모든 코인 쌍'),
  ('CORR_GRID_TITLE','ru','Каждая монета с каждой'),
  ('CORR_GRID_TITLE','zh','所有币种两两对比'),
  ('CORR_GRID_ARIA','en','Colour grid of all coin pairs'),
  ('CORR_GRID_ARIA','ko','모든 코인 쌍의 색상 격자'),
  ('CORR_GRID_ARIA','ru','Цветная сетка всех пар монет'),
  ('CORR_GRID_ARIA','zh','所有币对的颜色网格'),
  ('CORR_GRID_HINT_POINT','en','Brighter green means closer. Point at a square to read it.'),
  ('CORR_GRID_HINT_POINT','ko','초록색이 밝을수록 더 비슷합니다. 칸에 마우스를 올려 값을 보세요.'),
  ('CORR_GRID_HINT_POINT','ru','Чем ярче зелёный, тем ближе. Наведите на клетку, чтобы увидеть значение.'),
  ('CORR_GRID_HINT_POINT','zh','绿色越亮表示越接近。将鼠标指向方格查看数值。'),
  ('CORR_GRID_HINT_TAP','en','Brighter green means closer. Tap a square to read it.'),
  ('CORR_GRID_HINT_TAP','ko','초록색이 밝을수록 더 비슷합니다. 칸을 눌러 값을 보세요.'),
  ('CORR_GRID_HINT_TAP','ru','Чем ярче зелёный, тем ближе. Нажмите на клетку, чтобы увидеть значение.'),
  ('CORR_GRID_HINT_TAP','zh','绿色越亮表示越接近。点一下方格查看数值。'),
  ('CORR_PAIR_NAME','en','{a} and {b}'),
  ('CORR_PAIR_NAME','ko','{a}와 {b}'),
  ('CORR_PAIR_NAME','ru','{a} и {b}'),
  ('CORR_PAIR_NAME','zh','{a} 与 {b}'),
  ('CORR_PAIRS_TITLE','en','Closest pairs in the market'),
  ('CORR_PAIRS_TITLE','ko','시장에서 가장 가까운 쌍'),
  ('CORR_PAIRS_TITLE','ru','Самые близкие пары на рынке'),
  ('CORR_PAIRS_TITLE','zh','市场中最接近的币对'),
  ('CORR_PRICES_READ','en','Prices read {time}.'),
  ('CORR_PRICES_READ','ko','가격 기준 시각: {time}.'),
  ('CORR_PRICES_READ','ru','Цены получены {time}.'),
  ('CORR_PRICES_READ','zh','价格读取于 {time}。'),
  ('CORR_COINS_READ','en','{n} of {m} coins have prices.'),
  ('CORR_COINS_READ','ko','코인 {m}개 중 {n}개의 가격을 읽었습니다.'),
  ('CORR_COINS_READ','ru','Цены есть у {n} из {m} монет.'),
  ('CORR_COINS_READ','zh','{m} 个币种中有 {n} 个有价格。'),
  ('CORR_LOADING','en','Reading prices: {n} of {m} coins.'),
  ('CORR_LOADING','ko','가격을 읽는 중: 코인 {m}개 중 {n}개.'),
  ('CORR_LOADING','ru','Читаем цены: {n} из {m} монет.'),
  ('CORR_LOADING','zh','正在读取价格：{n}/{m} 个币种。'),
  ('CORR_MISSING_TITLE','en','No prices for {coin} in this range right now.'),
  ('CORR_MISSING_TITLE','ko','지금 이 기간의 {coin} 가격이 없습니다.'),
  ('CORR_MISSING_TITLE','ru','Сейчас нет цен {coin} за этот период.'),
  ('CORR_MISSING_TITLE','zh','目前没有 {coin} 在此时间范围的价格。'),
  ('CORR_MISSING_BODY','en','Pick another coin. This page reads prices again by itself.'),
  ('CORR_MISSING_BODY','ko','다른 코인을 고르세요. 이 페이지는 가격을 자동으로 다시 읽습니다.'),
  ('CORR_MISSING_BODY','ru','Выберите другую монету. Страница сама прочитает цены снова.'),
  ('CORR_MISSING_BODY','zh','请选择其他币种。本页会自动重新读取价格。'),
  ('CORR_FEW_TITLE','en','Too few coins to compare with {coin}.'),
  ('CORR_FEW_TITLE','ko','{coin}와 비교할 코인이 너무 적습니다.'),
  ('CORR_FEW_TITLE','ru','Слишком мало монет для сравнения с {coin}.'),
  ('CORR_FEW_TITLE','zh','可与 {coin} 比较的币种太少。'),
  ('CORR_FEW_BODY','en','{n} of {m} have prices for this range. This page reads them again by itself.'),
  ('CORR_FEW_BODY','ko','이 기간에 가격이 있는 코인은 {m}개 중 {n}개입니다. 이 페이지는 자동으로 다시 읽습니다.'),
  ('CORR_FEW_BODY','ru','Цены за этот период есть у {n} из {m}. Страница сама прочитает их снова.'),
  ('CORR_FEW_BODY','zh','此时间范围内 {m} 个中有 {n} 个有价格。本页会自动重新读取。'),
  ('SEO_CORRELATION_TITLE','en','How to read the Correlation page'),
  ('SEO_CORRELATION_TITLE','ko','상관관계 페이지 보는 법'),
  ('SEO_CORRELATION_TITLE','ru','Как читать страницу корреляций'),
  ('SEO_CORRELATION_TITLE','zh','如何阅读相关性页面'),
  ('SEO_CORRELATION_P1','en','Pick a coin and a range of 24 hours, 7 days or 30 days. The page compares that coin with every other coin it tracks and places each one as a dot by how closely the two moved: to the right when they moved together, to the left when they moved in opposite directions. Below the dots are the five coins most alike and the five least alike for the coin you picked, and you can list them all. Tap any of them to compare everything with that coin instead.'),
  ('SEO_CORRELATION_P1','ko','코인 하나와 24시간, 7일 또는 30일 기간을 고르세요. 페이지는 그 코인을 추적하는 다른 모든 코인과 비교해, 두 코인이 얼마나 비슷하게 움직였는지에 따라 각 코인을 점으로 놓습니다. 함께 움직였으면 오른쪽, 반대로 움직였으면 왼쪽입니다. 점 아래에는 고른 코인과 가장 비슷한 코인 다섯 개와 가장 다른 코인 다섯 개가 있고, 전부 펼쳐 볼 수도 있습니다. 그중 하나를 누르면 모든 코인을 그 코인과 비교합니다.'),
  ('SEO_CORRELATION_P1','ru','Выберите монету и период: 24 часа, 7 дней или 30 дней. Страница сравнивает эту монету со всеми остальными отслеживаемыми монетами и ставит каждую точкой по тому, насколько похоже они двигались: правее, если вместе, левее, если в разные стороны. Под точками пять самых похожих и пять наименее похожих на выбранную монету, весь список можно раскрыть. Нажмите на любую, чтобы сравнить все монеты с ней.'),
  ('SEO_CORRELATION_P1','zh','选择一个币种和 24 小时、7 天或 30 天的时间范围。页面把该币种与其追踪的其他每个币种比较，并按两者走势的接近程度把每个币种放成一个点：同向变动靠右，反向变动靠左。点的下方列出与所选币种最相似和最不相似的各五个币种，也可以展开全部。点任意一个，即改为把所有币种与它比较。'),
  ('SEO_CORRELATION_P2','en','The grid shows every pair of coins at once, brighter green for pairs that moved more closely, and the closest pairs in the whole market are listed beside it. Each number is a correlation of the two coins'' percentage price changes, from hourly candles (4-hour candles for 30 days), worked out only on the candles both coins have, from +1 for the same moves to -1 for opposite moves. It describes the window you picked and says nothing certain about what happens next.'),
  ('SEO_CORRELATION_P2','ko','격자는 모든 코인 쌍을 한 번에 보여 주며, 더 비슷하게 움직인 쌍일수록 초록색이 밝습니다. 그 옆에는 시장 전체에서 가장 가까운 쌍이 나옵니다. 각 숫자는 두 코인의 가격 변동률 사이의 상관계수로, 1시간 캔들(30일은 4시간 캔들)에서 두 코인 모두에 있는 캔들만으로 계산하며, 같은 움직임은 +1, 반대 움직임은 -1입니다. 고른 기간을 설명할 뿐, 앞으로의 움직임에 대해 확실한 것은 말하지 않습니다.'),
  ('SEO_CORRELATION_P2','ru','Сетка показывает сразу все пары монет: чем ярче зелёный, тем ближе двигалась пара, а рядом перечислены самые близкие пары всего рынка. Каждое число это корреляция процентных изменений цены двух монет по часовым свечам (по 4-часовым для 30 дней), посчитанная только по свечам, которые есть у обеих монет: +1 одинаковое движение, -1 противоположное. Оно описывает выбранный период и ничего не говорит наверняка о том, что будет дальше.'),
  ('SEO_CORRELATION_P2','zh','网格一次显示所有币对，走势越接近的币对绿色越亮，旁边列出整个市场中最接近的币对。每个数字是两个币种价格变动百分比之间的相关系数，基于 1 小时 K 线（30 天为 4 小时 K 线），只用两个币种都有的 K 线计算，同向变动为 +1，反向变动为 -1。它描述的是你选择的时间段，对之后的走势不作任何确定的判断。'),
  ('SEO_CORRELATION_Q2','en','Why do the numbers change when I change the range?'),
  ('SEO_CORRELATION_Q2','ko','기간을 바꾸면 숫자가 왜 달라지나요?'),
  ('SEO_CORRELATION_Q2','ru','Почему числа меняются, когда я меняю период?'),
  ('SEO_CORRELATION_Q2','zh','为什么切换时间范围后数字会变？'),
  ('SEO_CORRELATION_Q3','en','What does the average under the coin''s name mean?'),
  ('SEO_CORRELATION_Q3','ko','코인 이름 아래의 평균은 무엇을 뜻하나요?'),
  ('SEO_CORRELATION_Q3','ru','Что значит среднее под названием монеты?'),
  ('SEO_CORRELATION_Q3','zh','币种名称下方的平均值是什么意思？'),
  ('SEO_CORRELATION_A3','en','It is the average correlation between the coin you picked and every other coin with prices in that range. A high value means most coins moved with it; a low value means most moved on their own.'),
  ('SEO_CORRELATION_A3','ko','고른 코인과 그 기간에 가격이 있는 다른 모든 코인 사이의 평균 상관계수입니다. 값이 높으면 대부분의 코인이 함께 움직였고, 낮으면 대부분 따로 움직였다는 뜻입니다.'),
  ('SEO_CORRELATION_A3','ru','Это средняя корреляция выбранной монеты со всеми остальными монетами, у которых есть цены за этот период. Высокое значение значит, что большинство монет двигалось вместе с ней; низкое, что большинство двигалось само по себе.'),
  ('SEO_CORRELATION_A3','zh','它是所选币种与该时间范围内有价格的其他所有币种之间的平均相关系数。数值高表示多数币种与它同向变动；数值低表示多数币种各自变动。'),
  ('SEO_CORRELATION_Q4','en','Are both coins compared over the same time?'),
  ('SEO_CORRELATION_Q4','ko','두 코인은 같은 시간으로 비교되나요?'),
  ('SEO_CORRELATION_Q4','ru','Сравниваются ли обе монеты за одно и то же время?'),
  ('SEO_CORRELATION_Q4','zh','两个币种是在同一时间段上比较的吗？'),
  ('SEO_CORRELATION_A4','en','Yes. A pair is compared only on the candles both coins have, matched by their time, so a coin whose prices arrived a candle late is not paired with the wrong hour. A coin without enough history in the range is left out.'),
  ('SEO_CORRELATION_A4','ko','네. 한 쌍은 두 코인 모두에 있는 캔들만, 시간을 맞춰 비교합니다. 그래서 가격이 캔들 하나 늦게 들어온 코인도 엉뚱한 시간과 짝지어지지 않습니다. 그 기간에 이력이 충분하지 않은 코인은 빠집니다.'),
  ('SEO_CORRELATION_A4','ru','Да. Пара сравнивается только по свечам, которые есть у обеих монет, сопоставленным по времени, поэтому монета, чьи цены пришли на свечу позже, не попадает в пару с чужим часом. Монета без достаточной истории за период не учитывается.'),
  ('SEO_CORRELATION_A4','zh','是的。一对币种只按时间对齐、用两者都有的 K 线比较，因此价格晚到一根 K 线的币种不会与错误的时段配对。该时间范围内历史不足的币种会被排除。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
