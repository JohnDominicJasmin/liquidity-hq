-- APPLIED: the PROD block on 2027-01-01 00:05 UTC (release v2027.01.01); the DEV block before it, 31 Dec 2026. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The EMA stack strategy, one set of lines on every timeframe (EMA 9, 20, 50, 100 and the MA 200) and one name. The texts say which lines the signal reads: on 4h EMA 9, 20 and 100; on every other timeframe EMA 20, 50, 100 and the MA 200; the others are drawn only. en ko zh ru, and ar where the key already has an ar row. Upsert only. STRAT_EMASTACK_NAME_4H is no longer read (its rows stay).
-- THE VALUES THESE ROWS REPLACE:
--   STRAT_EMASTACK_NAME en: (none, new)
--   STRAT_EMASTACK_NAME ko: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_NAME zh: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_NAME ru: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_DESC en: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_DESC ko: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_DESC zh: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_DESC ru: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_DESC ar: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_BUY en: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_BUY ko: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_BUY zh: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_BUY ru: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_BUY ar: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_SELL en: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_SELL ko: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_SELL zh: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_SELL ru: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_SELL ar: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT en: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT ko: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT zh: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT ru: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT ar: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT_MIXED en: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT_MIXED ko: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT_MIXED zh: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT_MIXED ru: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT_MIXED ar: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT_BEAR en: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT_BEAR ko: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT_BEAR zh: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT_BEAR ru: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT_BEAR ar: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT_BULL en: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT_BULL ko: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT_BULL zh: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT_BULL ru: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_WAIT_BULL ar: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_STILL_BEAR en: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_STILL_BEAR ko: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_STILL_BEAR zh: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_STILL_BEAR ru: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_STILL_BEAR ar: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_STILL_BULL en: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_STILL_BULL ko: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_STILL_BULL zh: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_STILL_BULL ru: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_STILL_BULL ar: (the PROD row read 31 Dec)
--   STRAT_TIP_EMASTACK en: (the PROD row read 31 Dec)
--   STRAT_TIP_EMASTACK ko: (the PROD row read 31 Dec)
--   STRAT_TIP_EMASTACK zh: (the PROD row read 31 Dec)
--   STRAT_TIP_EMASTACK ru: (the PROD row read 31 Dec)
--   STRAT_TIP_EMASTACK ar: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_DESC_4H en: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_DESC_4H ko: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_DESC_4H zh: (the PROD row read 31 Dec)
--   STRAT_EMASTACK_DESC_4H ru: (the PROD row read 31 Dec)
--   STRAT_TIP_EMASTACK_4H en: (the PROD row read 31 Dec)
--   STRAT_TIP_EMASTACK_4H ko: (the PROD row read 31 Dec)
--   STRAT_TIP_EMASTACK_4H zh: (the PROD row read 31 Dec)
--   STRAT_TIP_EMASTACK_4H ru: (the PROD row read 31 Dec)
-- md5 of each value:
--   STRAT_EMASTACK_NAME en 41a5303056062716dd377f6ec253c80d
--   STRAT_EMASTACK_NAME ko 41a5303056062716dd377f6ec253c80d
--   STRAT_EMASTACK_NAME zh 41a5303056062716dd377f6ec253c80d
--   STRAT_EMASTACK_NAME ru 41a5303056062716dd377f6ec253c80d
--   STRAT_EMASTACK_DESC en 261ae443d14dc5ded26634f1ab5f1d6f
--   STRAT_EMASTACK_DESC ko c01e350f4440504c91c521f7f5b97595
--   STRAT_EMASTACK_DESC zh cf91df0bbfd2cc6b7712dadcbb4e38ea
--   STRAT_EMASTACK_DESC ru 9f48979db630bac6c911f1c2da37d650
--   STRAT_EMASTACK_DESC ar 245031d1c94cf2842caa20e00e86f836
--   STRAT_EMASTACK_BUY en 45e5dc5f0673e85eb0d7c1b7de7fe5ef
--   STRAT_EMASTACK_BUY ko 533a829c18eabe7e91d8db3e6d367745
--   STRAT_EMASTACK_BUY zh 7b2192813c4d3ab86d39b7d9ee8134fe
--   STRAT_EMASTACK_BUY ru eaf95dc135239fbe90c5827d27df3cd7
--   STRAT_EMASTACK_BUY ar cc3f5c74c42d49491bc43d365c77faa7
--   STRAT_EMASTACK_SELL en 06591e06b85665fe27af3affb43e7e06
--   STRAT_EMASTACK_SELL ko 630b32b85d5c0cde0e6bdfcd2b4e67b7
--   STRAT_EMASTACK_SELL zh b7c56aac5d15e9554fd7ddbb2e453c63
--   STRAT_EMASTACK_SELL ru e8ff9d518e5dca691871c9264ea7dcce
--   STRAT_EMASTACK_SELL ar 9d05cdc7d1a6c080a1945f146546dbdf
--   STRAT_EMASTACK_WAIT en 5e6c30b9536129cbfb5e22cc0ed3d296
--   STRAT_EMASTACK_WAIT ko ea49f571048f9acc4191c10bdded8a97
--   STRAT_EMASTACK_WAIT zh 27a45a598791818f2c83d2b4a25ae549
--   STRAT_EMASTACK_WAIT ru fc389fce2a563e22f569ef8fe1e9d14a
--   STRAT_EMASTACK_WAIT ar 3bc44db649321611091cc0304b43e4c1
--   STRAT_EMASTACK_WAIT_MIXED en eddb68c9e48067b773e69ffd1fcef99f
--   STRAT_EMASTACK_WAIT_MIXED ko 7a77db073cfd0ca1337cd72476df5f88
--   STRAT_EMASTACK_WAIT_MIXED zh bf8cd7c4e040bcb79b6ba368bc85db2e
--   STRAT_EMASTACK_WAIT_MIXED ru e69e5f887724f726e76589d538336f22
--   STRAT_EMASTACK_WAIT_MIXED ar 6f893e01a28c476f90068ddf937d8954
--   STRAT_EMASTACK_WAIT_BEAR en 38e7199c2541ad34c364e1dfc13b70e1
--   STRAT_EMASTACK_WAIT_BEAR ko 40096de66595a0e9b8bf5bbb106e46fe
--   STRAT_EMASTACK_WAIT_BEAR zh a1bc129850a2cf797762cd5050c6b70d
--   STRAT_EMASTACK_WAIT_BEAR ru e758ccff17f3332e7cadff3ceaa4bcb7
--   STRAT_EMASTACK_WAIT_BEAR ar 6ede84fdcbfc6358acd604974f56df7b
--   STRAT_EMASTACK_WAIT_BULL en 4fe99f63715ea8663eca4c1aaa84aa8d
--   STRAT_EMASTACK_WAIT_BULL ko 1f00f63ef848a83d22183ec96658697b
--   STRAT_EMASTACK_WAIT_BULL zh 7cf47d1661ff5ab361ea11acef43bf1e
--   STRAT_EMASTACK_WAIT_BULL ru 1140743318316d88c7483ac4a5b828e2
--   STRAT_EMASTACK_WAIT_BULL ar b726c9bd86f87d29f5da4bd567047464
--   STRAT_EMASTACK_STILL_BEAR en 9413a9fec179ffd655015c7960b2f5e3
--   STRAT_EMASTACK_STILL_BEAR ko dedf49ba55fdccb0ca5594fbb39cac30
--   STRAT_EMASTACK_STILL_BEAR zh 131fe88929d03b58b96a254c3d650925
--   STRAT_EMASTACK_STILL_BEAR ru c3c7b9fa4c64c564030417ad61fea50d
--   STRAT_EMASTACK_STILL_BEAR ar 2a636829aa1872e5418bae42df72b677
--   STRAT_EMASTACK_STILL_BULL en 8613ee4772b9fbe31d0d14497ebb9f55
--   STRAT_EMASTACK_STILL_BULL ko ac98fa70017a590be2f71c7a13cbcbe8
--   STRAT_EMASTACK_STILL_BULL zh dc365853646a703250a41e64c77501b2
--   STRAT_EMASTACK_STILL_BULL ru 30beb012588b86d887326daf769253e9
--   STRAT_EMASTACK_STILL_BULL ar c1a391bdd48efc90fb44d927bfc3c5df
--   STRAT_TIP_EMASTACK en f4aaf470b2eff3dec4da9f588e208eb4
--   STRAT_TIP_EMASTACK ko aeeb7b8e2b21e48e06a62a9716349a8e
--   STRAT_TIP_EMASTACK zh 487b872a4e3773a5423e2f3677351083
--   STRAT_TIP_EMASTACK ru 1d6d0ada8fc19b5b0017c67c5acfa351
--   STRAT_TIP_EMASTACK ar 1242d6206c5d609e9a620e87bb073037
--   STRAT_EMASTACK_DESC_4H en 87c52714b7b98da7ad5c91cf38f2b9d1
--   STRAT_EMASTACK_DESC_4H ko f7632c6bef038a7c980b16366c01fef4
--   STRAT_EMASTACK_DESC_4H zh 06245b128d382f6112ef0bfbbe52f379
--   STRAT_EMASTACK_DESC_4H ru 9b5caa136b162b1c28ae3074e29a57bc
--   STRAT_TIP_EMASTACK_4H en dda8215e479b54199ad512ed65d21abf
--   STRAT_TIP_EMASTACK_4H ko 8e42ec917f018d8cd47cae5847ab4788
--   STRAT_TIP_EMASTACK_4H zh dde2b4bb019ab1d66d1ca7db11556791
--   STRAT_TIP_EMASTACK_4H ru d5920baf1d0cfc3831d34e539e794c2c

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('STRAT_EMASTACK_NAME','en','EMA 9/20/50/100 + MA 200'),
  ('STRAT_EMASTACK_NAME','ko','EMA 9/20/50/100 + MA 200'),
  ('STRAT_EMASTACK_NAME','zh','EMA 9/20/50/100 + MA 200'),
  ('STRAT_EMASTACK_NAME','ru','EMA 9/20/50/100 + MA 200'),
  ('STRAT_EMASTACK_DESC','en','A pullback to the EMA 20 that resumes the trend, or the first close beyond EMA 20, 50, 100 and the MA 200 after 10 candles that did not. The EMA 9 is drawn only. Closed candles.'),
  ('STRAT_EMASTACK_DESC','ko','추세를 다시 이어가는 EMA 20 되돌림, 또는 10개 캔들 동안 없던 EMA 20, 50, 100과 MA 200 모두를 넘어선 첫 종가. EMA 9는 표시만 됩니다. 마감된 캔들 기준.'),
  ('STRAT_EMASTACK_DESC','zh','回调至 EMA 20 后趋势恢复，或在连续 10 根K线未收于 EMA 20、50、100 与 MA 200 之外后首次收于其外。EMA 9 仅作显示。基于已收盘K线。'),
  ('STRAT_EMASTACK_DESC','ru','Откат к EMA 20 с возобновлением тренда или первое закрытие за EMA 20, 50, 100 и MA 200 после 10 свечей без такого закрытия. EMA 9 только отображается. Закрытые свечи.'),
  ('STRAT_EMASTACK_DESC','ar','ارتداد إلى EMA 20 يستأنف الاتجاه، أو أول إغلاق خارج EMA 20 و50 و100 وMA 200 بعد 10 شموع لم يحدث فيها ذلك. EMA 9 للعرض فقط. شموع مغلقة.'),
  ('STRAT_EMASTACK_BUY','en','First close above EMA 20, 50, 100 and the MA 200 in 10 candles: EMA 20 {ema20}, 50 {ema50}, 100 {ema100}, MA 200 {ma200}.'),
  ('STRAT_EMASTACK_BUY','ko','10개 캔들 만에 처음으로 EMA 20, 50, 100과 MA 200 모두 위에서 마감: EMA 20 {ema20}, 50 {ema50}, 100 {ema100}, MA 200 {ma200}.'),
  ('STRAT_EMASTACK_BUY','zh','10 根K线以来首次收于 EMA 20、50、100 与 MA 200 之上：EMA 20 {ema20}，50 {ema50}，100 {ema100}，MA 200 {ma200}。'),
  ('STRAT_EMASTACK_BUY','ru','Первое за 10 свечей закрытие выше EMA 20, 50, 100 и MA 200: EMA 20 {ema20}, 50 {ema50}, 100 {ema100}, MA 200 {ma200}.'),
  ('STRAT_EMASTACK_BUY','ar','أول إغلاق فوق EMA 20 و50 و100 وMA 200 خلال 10 شموع: EMA 20 {ema20}، 50 {ema50}، 100 {ema100}، MA 200 {ma200}.'),
  ('STRAT_EMASTACK_SELL','en','First close below EMA 20, 50, 100 and the MA 200 in 10 candles: EMA 20 {ema20}, 50 {ema50}, 100 {ema100}, MA 200 {ma200}.'),
  ('STRAT_EMASTACK_SELL','ko','10개 캔들 만에 처음으로 EMA 20, 50, 100과 MA 200 모두 아래에서 마감: EMA 20 {ema20}, 50 {ema50}, 100 {ema100}, MA 200 {ma200}.'),
  ('STRAT_EMASTACK_SELL','zh','10 根K线以来首次收于 EMA 20、50、100 与 MA 200 之下：EMA 20 {ema20}，50 {ema50}，100 {ema100}，MA 200 {ma200}。'),
  ('STRAT_EMASTACK_SELL','ru','Первое за 10 свечей закрытие ниже EMA 20, 50, 100 и MA 200: EMA 20 {ema20}, 50 {ema50}, 100 {ema100}, MA 200 {ma200}.'),
  ('STRAT_EMASTACK_SELL','ar','أول إغلاق تحت EMA 20 و50 و100 وMA 200 خلال 10 شموع: EMA 20 {ema20}، 50 {ema50}، 100 {ema100}، MA 200 {ma200}.'),
  ('STRAT_EMASTACK_WAIT','en','No pullback to the EMA 20 has resumed the trend, and no fresh close beyond EMA 20, 50, 100 and the MA 200.'),
  ('STRAT_EMASTACK_WAIT','ko','추세를 다시 이어간 EMA 20 되돌림이 없고, EMA 20, 50, 100과 MA 200 모두를 넘어선 새 종가도 없음.'),
  ('STRAT_EMASTACK_WAIT','zh','没有回调至 EMA 20 后恢复趋势，也没有新的收盘越过 EMA 20、50、100 与 MA 200。'),
  ('STRAT_EMASTACK_WAIT','ru','Нет отката к EMA 20 с возобновлением тренда и нет нового закрытия за EMA 20, 50, 100 и MA 200.'),
  ('STRAT_EMASTACK_WAIT','ar','لا ارتداد إلى EMA 20 استأنف الاتجاه، ولا إغلاق جديد خارج EMA 20 و50 و100 وMA 200.'),
  ('STRAT_EMASTACK_WAIT_MIXED','en','EMA 20, 50, 100 and the MA 200 are mixed, so there is no clear trend right now.'),
  ('STRAT_EMASTACK_WAIT_MIXED','ko','EMA 20, 50, 100과 MA 200이 섞여 있어 지금은 뚜렷한 추세가 없습니다.'),
  ('STRAT_EMASTACK_WAIT_MIXED','zh','EMA 20、50、100 与 MA 200 交错，目前没有明确的趋势。'),
  ('STRAT_EMASTACK_WAIT_MIXED','ru','EMA 20, 50, 100 и MA 200 перемешаны, поэтому чёткого тренда сейчас нет.'),
  ('STRAT_EMASTACK_WAIT_MIXED','ar','EMA 20 و50 و100 وMA 200 متداخلة، لذا لا يوجد اتجاه واضح الآن.'),
  ('STRAT_EMASTACK_WAIT_BEAR','en','EMA 20, 50, 100 and the MA 200 are in bearish order. A Sell needs a bounce to the EMA 20, or a fresh close below all four.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ko','EMA 20, 50, 100과 MA 200이 하락 순서입니다. 매도 신호는 EMA 20까지의 반등, 또는 네 선 모두 아래에서의 새로운 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BEAR','zh','EMA 20、50、100 与 MA 200 呈空头排列。卖出信号需要反弹至 EMA 20，或新收盘于全部四条线之下。'),
  ('STRAT_EMASTACK_WAIT_BEAR','ru','EMA 20, 50, 100 и MA 200 в медвежьем порядке. Для продажи нужен отскок к EMA 20 или новое закрытие ниже всех четырёх.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ar','EMA 20 و50 و100 وMA 200 في ترتيب هابط. إشارة البيع تحتاج إلى ارتداد نحو EMA 20، أو إغلاق جديد تحت الخطوط الأربعة.'),
  ('STRAT_EMASTACK_WAIT_BULL','en','EMA 20, 50, 100 and the MA 200 are in bullish order. A Buy needs a pullback to the EMA 20, or a fresh close above all four.'),
  ('STRAT_EMASTACK_WAIT_BULL','ko','EMA 20, 50, 100과 MA 200이 상승 순서입니다. 매수 신호는 EMA 20까지의 되돌림, 또는 네 선 모두 위에서의 새로운 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BULL','zh','EMA 20、50、100 与 MA 200 呈多头排列。买入信号需要回调至 EMA 20，或新收盘于全部四条线之上。'),
  ('STRAT_EMASTACK_WAIT_BULL','ru','EMA 20, 50, 100 и MA 200 в бычьем порядке. Для покупки нужен откат к EMA 20 или новое закрытие выше всех четырёх.'),
  ('STRAT_EMASTACK_WAIT_BULL','ar','EMA 20 و50 و100 وMA 200 في ترتيب صاعد. إشارة الشراء تحتاج إلى تراجع نحو EMA 20، أو إغلاق جديد فوق الخطوط الأربعة.'),
  ('STRAT_EMASTACK_STILL_BEAR','en','EMA 20, 50, 100 and the MA 200 are still in bearish order.'),
  ('STRAT_EMASTACK_STILL_BEAR','ko','EMA 20, 50, 100과 MA 200이 여전히 하락 순서입니다.'),
  ('STRAT_EMASTACK_STILL_BEAR','zh','EMA 20、50、100 与 MA 200 仍呈空头排列。'),
  ('STRAT_EMASTACK_STILL_BEAR','ru','EMA 20, 50, 100 и MA 200 всё ещё в медвежьем порядке.'),
  ('STRAT_EMASTACK_STILL_BEAR','ar','EMA 20 و50 و100 وMA 200 لا تزال في ترتيب هابط.'),
  ('STRAT_EMASTACK_STILL_BULL','en','EMA 20, 50, 100 and the MA 200 are still in bullish order.'),
  ('STRAT_EMASTACK_STILL_BULL','ko','EMA 20, 50, 100과 MA 200이 여전히 상승 순서입니다.'),
  ('STRAT_EMASTACK_STILL_BULL','zh','EMA 20、50、100 与 MA 200 仍呈多头排列。'),
  ('STRAT_EMASTACK_STILL_BULL','ru','EMA 20, 50, 100 и MA 200 всё ещё в бычьем порядке.'),
  ('STRAT_EMASTACK_STILL_BULL','ar','EMA 20 و50 و100 وMA 200 لا تزال في ترتيب صاعد.'),
  ('STRAT_TIP_EMASTACK','en','Uses closing prices: EMA 20, 50, 100 and the MA 200. The EMA 9 is only drawn.'),
  ('STRAT_TIP_EMASTACK','ko','종가를 사용합니다: EMA 20, 50, 100, MA 200. EMA 9는 표시만 됩니다.'),
  ('STRAT_TIP_EMASTACK','zh','使用收盘价：EMA 20、50、100、MA 200。EMA 9 仅作显示。'),
  ('STRAT_TIP_EMASTACK','ru','Использует цены закрытия: EMA 20, 50, 100 и MA 200. EMA 9 только отображается.'),
  ('STRAT_TIP_EMASTACK','ar','يستخدم أسعار الإغلاق: EMA 20 و50 و100 وMA 200. EMA 9 للعرض فقط.'),
  ('STRAT_EMASTACK_DESC_4H','en','On 4h: a pullback to the EMA 20 while the EMA 20 and the close are beyond the EMA 100, or the first close beyond EMA 9, 20 and 100 after 10 candles that were not. The EMA 50 and the MA 200 are drawn, not used. Closed candles.'),
  ('STRAT_EMASTACK_DESC_4H','ko','4h 기준: EMA 20과 종가가 EMA 100을 넘어서 있는 동안의 EMA 20 되돌림, 또는 10개 캔들 동안 없던 EMA 9, 20, 100 모두를 넘어선 첫 종가. EMA 50과 MA 200은 표시만 되고 쓰이지 않습니다. 마감된 캔들 기준.'),
  ('STRAT_EMASTACK_DESC_4H','zh','4h：在 EMA 20 与收盘价均位于 EMA 100 之外时回调至 EMA 20，或在连续 10 根K线未收于 EMA 9、20、100 之外后首次收于其外。EMA 50 与 MA 200 仅作显示，不参与判断。基于已收盘K线。'),
  ('STRAT_EMASTACK_DESC_4H','ru','На 4h: откат к EMA 20, пока EMA 20 и закрытие за EMA 100, или первое закрытие за EMA 9, 20 и 100 после 10 свечей без такого закрытия. EMA 50 и MA 200 только отображаются и не используются. Закрытые свечи.'),
  ('STRAT_TIP_EMASTACK_4H','en','Uses closing prices: EMA 9, 20 and 100. The EMA 50 and the MA 200 are only drawn.'),
  ('STRAT_TIP_EMASTACK_4H','ko','종가를 사용합니다: EMA 9, 20, 100. EMA 50과 MA 200은 표시만 됩니다.'),
  ('STRAT_TIP_EMASTACK_4H','zh','使用收盘价：EMA 9、20、100。EMA 50 与 MA 200 仅作显示。'),
  ('STRAT_TIP_EMASTACK_4H','ru','Использует цены закрытия: EMA 9, 20 и 100. EMA 50 и MA 200 только отображаются.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('STRAT_EMASTACK_NAME','en','EMA 9/20/50/100 + MA 200'),
  ('STRAT_EMASTACK_NAME','ko','EMA 9/20/50/100 + MA 200'),
  ('STRAT_EMASTACK_NAME','zh','EMA 9/20/50/100 + MA 200'),
  ('STRAT_EMASTACK_NAME','ru','EMA 9/20/50/100 + MA 200'),
  ('STRAT_EMASTACK_DESC','en','A pullback to the EMA 20 that resumes the trend, or the first close beyond EMA 20, 50, 100 and the MA 200 after 10 candles that did not. The EMA 9 is drawn only. Closed candles.'),
  ('STRAT_EMASTACK_DESC','ko','추세를 다시 이어가는 EMA 20 되돌림, 또는 10개 캔들 동안 없던 EMA 20, 50, 100과 MA 200 모두를 넘어선 첫 종가. EMA 9는 표시만 됩니다. 마감된 캔들 기준.'),
  ('STRAT_EMASTACK_DESC','zh','回调至 EMA 20 后趋势恢复，或在连续 10 根K线未收于 EMA 20、50、100 与 MA 200 之外后首次收于其外。EMA 9 仅作显示。基于已收盘K线。'),
  ('STRAT_EMASTACK_DESC','ru','Откат к EMA 20 с возобновлением тренда или первое закрытие за EMA 20, 50, 100 и MA 200 после 10 свечей без такого закрытия. EMA 9 только отображается. Закрытые свечи.'),
  ('STRAT_EMASTACK_DESC','ar','ارتداد إلى EMA 20 يستأنف الاتجاه، أو أول إغلاق خارج EMA 20 و50 و100 وMA 200 بعد 10 شموع لم يحدث فيها ذلك. EMA 9 للعرض فقط. شموع مغلقة.'),
  ('STRAT_EMASTACK_BUY','en','First close above EMA 20, 50, 100 and the MA 200 in 10 candles: EMA 20 {ema20}, 50 {ema50}, 100 {ema100}, MA 200 {ma200}.'),
  ('STRAT_EMASTACK_BUY','ko','10개 캔들 만에 처음으로 EMA 20, 50, 100과 MA 200 모두 위에서 마감: EMA 20 {ema20}, 50 {ema50}, 100 {ema100}, MA 200 {ma200}.'),
  ('STRAT_EMASTACK_BUY','zh','10 根K线以来首次收于 EMA 20、50、100 与 MA 200 之上：EMA 20 {ema20}，50 {ema50}，100 {ema100}，MA 200 {ma200}。'),
  ('STRAT_EMASTACK_BUY','ru','Первое за 10 свечей закрытие выше EMA 20, 50, 100 и MA 200: EMA 20 {ema20}, 50 {ema50}, 100 {ema100}, MA 200 {ma200}.'),
  ('STRAT_EMASTACK_BUY','ar','أول إغلاق فوق EMA 20 و50 و100 وMA 200 خلال 10 شموع: EMA 20 {ema20}، 50 {ema50}، 100 {ema100}، MA 200 {ma200}.'),
  ('STRAT_EMASTACK_SELL','en','First close below EMA 20, 50, 100 and the MA 200 in 10 candles: EMA 20 {ema20}, 50 {ema50}, 100 {ema100}, MA 200 {ma200}.'),
  ('STRAT_EMASTACK_SELL','ko','10개 캔들 만에 처음으로 EMA 20, 50, 100과 MA 200 모두 아래에서 마감: EMA 20 {ema20}, 50 {ema50}, 100 {ema100}, MA 200 {ma200}.'),
  ('STRAT_EMASTACK_SELL','zh','10 根K线以来首次收于 EMA 20、50、100 与 MA 200 之下：EMA 20 {ema20}，50 {ema50}，100 {ema100}，MA 200 {ma200}。'),
  ('STRAT_EMASTACK_SELL','ru','Первое за 10 свечей закрытие ниже EMA 20, 50, 100 и MA 200: EMA 20 {ema20}, 50 {ema50}, 100 {ema100}, MA 200 {ma200}.'),
  ('STRAT_EMASTACK_SELL','ar','أول إغلاق تحت EMA 20 و50 و100 وMA 200 خلال 10 شموع: EMA 20 {ema20}، 50 {ema50}، 100 {ema100}، MA 200 {ma200}.'),
  ('STRAT_EMASTACK_WAIT','en','No pullback to the EMA 20 has resumed the trend, and no fresh close beyond EMA 20, 50, 100 and the MA 200.'),
  ('STRAT_EMASTACK_WAIT','ko','추세를 다시 이어간 EMA 20 되돌림이 없고, EMA 20, 50, 100과 MA 200 모두를 넘어선 새 종가도 없음.'),
  ('STRAT_EMASTACK_WAIT','zh','没有回调至 EMA 20 后恢复趋势，也没有新的收盘越过 EMA 20、50、100 与 MA 200。'),
  ('STRAT_EMASTACK_WAIT','ru','Нет отката к EMA 20 с возобновлением тренда и нет нового закрытия за EMA 20, 50, 100 и MA 200.'),
  ('STRAT_EMASTACK_WAIT','ar','لا ارتداد إلى EMA 20 استأنف الاتجاه، ولا إغلاق جديد خارج EMA 20 و50 و100 وMA 200.'),
  ('STRAT_EMASTACK_WAIT_MIXED','en','EMA 20, 50, 100 and the MA 200 are mixed, so there is no clear trend right now.'),
  ('STRAT_EMASTACK_WAIT_MIXED','ko','EMA 20, 50, 100과 MA 200이 섞여 있어 지금은 뚜렷한 추세가 없습니다.'),
  ('STRAT_EMASTACK_WAIT_MIXED','zh','EMA 20、50、100 与 MA 200 交错，目前没有明确的趋势。'),
  ('STRAT_EMASTACK_WAIT_MIXED','ru','EMA 20, 50, 100 и MA 200 перемешаны, поэтому чёткого тренда сейчас нет.'),
  ('STRAT_EMASTACK_WAIT_MIXED','ar','EMA 20 و50 و100 وMA 200 متداخلة، لذا لا يوجد اتجاه واضح الآن.'),
  ('STRAT_EMASTACK_WAIT_BEAR','en','EMA 20, 50, 100 and the MA 200 are in bearish order. A Sell needs a bounce to the EMA 20, or a fresh close below all four.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ko','EMA 20, 50, 100과 MA 200이 하락 순서입니다. 매도 신호는 EMA 20까지의 반등, 또는 네 선 모두 아래에서의 새로운 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BEAR','zh','EMA 20、50、100 与 MA 200 呈空头排列。卖出信号需要反弹至 EMA 20，或新收盘于全部四条线之下。'),
  ('STRAT_EMASTACK_WAIT_BEAR','ru','EMA 20, 50, 100 и MA 200 в медвежьем порядке. Для продажи нужен отскок к EMA 20 или новое закрытие ниже всех четырёх.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ar','EMA 20 و50 و100 وMA 200 في ترتيب هابط. إشارة البيع تحتاج إلى ارتداد نحو EMA 20، أو إغلاق جديد تحت الخطوط الأربعة.'),
  ('STRAT_EMASTACK_WAIT_BULL','en','EMA 20, 50, 100 and the MA 200 are in bullish order. A Buy needs a pullback to the EMA 20, or a fresh close above all four.'),
  ('STRAT_EMASTACK_WAIT_BULL','ko','EMA 20, 50, 100과 MA 200이 상승 순서입니다. 매수 신호는 EMA 20까지의 되돌림, 또는 네 선 모두 위에서의 새로운 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BULL','zh','EMA 20、50、100 与 MA 200 呈多头排列。买入信号需要回调至 EMA 20，或新收盘于全部四条线之上。'),
  ('STRAT_EMASTACK_WAIT_BULL','ru','EMA 20, 50, 100 и MA 200 в бычьем порядке. Для покупки нужен откат к EMA 20 или новое закрытие выше всех четырёх.'),
  ('STRAT_EMASTACK_WAIT_BULL','ar','EMA 20 و50 و100 وMA 200 في ترتيب صاعد. إشارة الشراء تحتاج إلى تراجع نحو EMA 20، أو إغلاق جديد فوق الخطوط الأربعة.'),
  ('STRAT_EMASTACK_STILL_BEAR','en','EMA 20, 50, 100 and the MA 200 are still in bearish order.'),
  ('STRAT_EMASTACK_STILL_BEAR','ko','EMA 20, 50, 100과 MA 200이 여전히 하락 순서입니다.'),
  ('STRAT_EMASTACK_STILL_BEAR','zh','EMA 20、50、100 与 MA 200 仍呈空头排列。'),
  ('STRAT_EMASTACK_STILL_BEAR','ru','EMA 20, 50, 100 и MA 200 всё ещё в медвежьем порядке.'),
  ('STRAT_EMASTACK_STILL_BEAR','ar','EMA 20 و50 و100 وMA 200 لا تزال في ترتيب هابط.'),
  ('STRAT_EMASTACK_STILL_BULL','en','EMA 20, 50, 100 and the MA 200 are still in bullish order.'),
  ('STRAT_EMASTACK_STILL_BULL','ko','EMA 20, 50, 100과 MA 200이 여전히 상승 순서입니다.'),
  ('STRAT_EMASTACK_STILL_BULL','zh','EMA 20、50、100 与 MA 200 仍呈多头排列。'),
  ('STRAT_EMASTACK_STILL_BULL','ru','EMA 20, 50, 100 и MA 200 всё ещё в бычьем порядке.'),
  ('STRAT_EMASTACK_STILL_BULL','ar','EMA 20 و50 و100 وMA 200 لا تزال في ترتيب صاعد.'),
  ('STRAT_TIP_EMASTACK','en','Uses closing prices: EMA 20, 50, 100 and the MA 200. The EMA 9 is only drawn.'),
  ('STRAT_TIP_EMASTACK','ko','종가를 사용합니다: EMA 20, 50, 100, MA 200. EMA 9는 표시만 됩니다.'),
  ('STRAT_TIP_EMASTACK','zh','使用收盘价：EMA 20、50、100、MA 200。EMA 9 仅作显示。'),
  ('STRAT_TIP_EMASTACK','ru','Использует цены закрытия: EMA 20, 50, 100 и MA 200. EMA 9 только отображается.'),
  ('STRAT_TIP_EMASTACK','ar','يستخدم أسعار الإغلاق: EMA 20 و50 و100 وMA 200. EMA 9 للعرض فقط.'),
  ('STRAT_EMASTACK_DESC_4H','en','On 4h: a pullback to the EMA 20 while the EMA 20 and the close are beyond the EMA 100, or the first close beyond EMA 9, 20 and 100 after 10 candles that were not. The EMA 50 and the MA 200 are drawn, not used. Closed candles.'),
  ('STRAT_EMASTACK_DESC_4H','ko','4h 기준: EMA 20과 종가가 EMA 100을 넘어서 있는 동안의 EMA 20 되돌림, 또는 10개 캔들 동안 없던 EMA 9, 20, 100 모두를 넘어선 첫 종가. EMA 50과 MA 200은 표시만 되고 쓰이지 않습니다. 마감된 캔들 기준.'),
  ('STRAT_EMASTACK_DESC_4H','zh','4h：在 EMA 20 与收盘价均位于 EMA 100 之外时回调至 EMA 20，或在连续 10 根K线未收于 EMA 9、20、100 之外后首次收于其外。EMA 50 与 MA 200 仅作显示，不参与判断。基于已收盘K线。'),
  ('STRAT_EMASTACK_DESC_4H','ru','На 4h: откат к EMA 20, пока EMA 20 и закрытие за EMA 100, или первое закрытие за EMA 9, 20 и 100 после 10 свечей без такого закрытия. EMA 50 и MA 200 только отображаются и не используются. Закрытые свечи.'),
  ('STRAT_TIP_EMASTACK_4H','en','Uses closing prices: EMA 9, 20 and 100. The EMA 50 and the MA 200 are only drawn.'),
  ('STRAT_TIP_EMASTACK_4H','ko','종가를 사용합니다: EMA 9, 20, 100. EMA 50과 MA 200은 표시만 됩니다.'),
  ('STRAT_TIP_EMASTACK_4H','zh','使用收盘价：EMA 9、20、100。EMA 50 与 MA 200 仅作显示。'),
  ('STRAT_TIP_EMASTACK_4H','ru','Использует цены закрытия: EMA 9, 20 и 100. EMA 50 и MA 200 только отображаются.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
