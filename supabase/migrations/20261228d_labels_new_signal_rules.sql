-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Arena strategy texts for the new rules of EMA 20/50/100/200, the golden / death cross, and for the alternating Buy / Sell rule
-- (the repeated-direction wait and the "Last signal" line; owner's yes 2026-12-28).
-- en, ko, ru, zh, and ar for the keys whose rule changes (PM 28 Dec); upserts only. md5 of each value:
--   STRAT_EMASTACK_DESC en 7842da1c1672d9d53c190b2bbdd9f609
--   STRAT_EMASTACK_DESC ko 07ff2ecd241fb44a0c9a426ba6a695d1
--   STRAT_EMASTACK_DESC ru 2b4df2584b0967e3ed860bf5785be802
--   STRAT_EMASTACK_DESC zh 5b5bccc3194e17e087ea3f2818de0738
--   STRAT_EMASTACK_DESC ar 5b486a35cec20324c5760ec5bcf809db
--   STRAT_EMASTACK_BUY en 62c755565a0ef53ec8e1a80c10df99d6
--   STRAT_EMASTACK_BUY ko ac9256d8aed414e77d4d8c809cebb710
--   STRAT_EMASTACK_BUY ru d80f4151067c6fe37cdced1838a5c176
--   STRAT_EMASTACK_BUY zh 2b6598c93c7f55047780d4f7ecedbe46
--   STRAT_EMASTACK_BUY ar e1ccf1fd7fe3c517d76fe546e7bbf22b
--   STRAT_EMASTACK_SELL en 64bafe56fcccdd4276ccfeed1a348223
--   STRAT_EMASTACK_SELL ko e65e57d028c383a3836441f57fb14533
--   STRAT_EMASTACK_SELL ru f72e60ec5e6df4b18b3b89f258362554
--   STRAT_EMASTACK_SELL zh e715ae01e27421aaf486de718ea8e749
--   STRAT_EMASTACK_SELL ar 95d7f55041de2994f4466290b60dd2a3
--   STRAT_EMASTACK_BUY_PULLBACK en 85645c0ec68aa42828dd39773d2f61d5
--   STRAT_EMASTACK_BUY_PULLBACK ko 69b57733c85d474fb8d30aa5e861e323
--   STRAT_EMASTACK_BUY_PULLBACK ru 2c79b73444ea56e8d4189bfa4846e8c2
--   STRAT_EMASTACK_BUY_PULLBACK zh 32231725d01e4f4de104bcc496a2f75b
--   STRAT_EMASTACK_BUY_PULLBACK ar acb7e7570b3955ff443bdade99394212
--   STRAT_EMASTACK_SELL_PULLBACK en 33398ede127d13ffaae757d0e185b805
--   STRAT_EMASTACK_SELL_PULLBACK ko 9e37bee6e52537dea31b508c22485dac
--   STRAT_EMASTACK_SELL_PULLBACK ru 5757184aa8b76150d2275c2375d158ac
--   STRAT_EMASTACK_SELL_PULLBACK zh 658b53375409407cff2fda71d56aad41
--   STRAT_EMASTACK_SELL_PULLBACK ar df0d7b9f267bc4807036ed77168fd6b9
--   STRAT_EMASTACK_WAIT en 25da8a00de5f077557c97647ab657ecc
--   STRAT_EMASTACK_WAIT ko 5fa40b45cfbb9741a43ad51924cc2adb
--   STRAT_EMASTACK_WAIT ru a654923424df7c3b9d745d130014847e
--   STRAT_EMASTACK_WAIT zh 3a0a641a712e5b2e13f212c971edf8a9
--   STRAT_EMASTACK_WAIT ar ec7c64ad714e306b72c5fd3f648a6203
--   STRAT_CROSS_DESC en 15267358ef7097229de87ff70aa016c7
--   STRAT_CROSS_DESC ko afe4b09c30caa7d5e0fbc6873b793291
--   STRAT_CROSS_DESC ru aa24f249f55f955974b11342589dc066
--   STRAT_CROSS_DESC zh 5c8af641d7f9e6ebcd7a05388276684c
--   STRAT_CROSS_DESC ar 3150468192fd9325644ae016757c4eef
--   STRAT_CROSS_WAIT en 74eff72d86604aa364a89cde77f1ccd2
--   STRAT_CROSS_WAIT ko 80883e1b08c000d34c68f45c30531344
--   STRAT_CROSS_WAIT ru 40901e968f66c3a3dd99000769488d46
--   STRAT_CROSS_WAIT zh e11429e78543ffc8f51b7a7f7588c0f0
--   STRAT_CROSS_WAIT ar 7cf639a54e93a88393fdf78601049fb4
--   STRAT_CROSS_BUY_PULLBACK en 8c3ea0d58c61c7923df3a1a2e236a49e
--   STRAT_CROSS_BUY_PULLBACK ko e5cf4f0f947216beef15d4a1b9dd6c96
--   STRAT_CROSS_BUY_PULLBACK ru f4d9615ee63c438005b2cd9f6e935c2f
--   STRAT_CROSS_BUY_PULLBACK zh 1ff9a8f7e49d90b850c799a73114cd86
--   STRAT_CROSS_SELL_PULLBACK en d6749a3e874845bd1f0ded20b2aaeade
--   STRAT_CROSS_SELL_PULLBACK ko e1670b7d0f00895eefe5ae74cd4c4cd4
--   STRAT_CROSS_SELL_PULLBACK ru a140553430aad500152a25aaff588c8d
--   STRAT_CROSS_SELL_PULLBACK zh f4716346e9aaf7e1b03855435687ff11
--   STRAT_WAIT_REPEAT en c9a4d3bbd0ca47f1c1a19521f7233ec9
--   STRAT_WAIT_REPEAT ko 53c4e263848750eac810e268eb1494c3
--   STRAT_WAIT_REPEAT ru d41eab183f5e598bdb72bf66da499e22
--   STRAT_WAIT_REPEAT zh ddaa8e536a48245cab4784d70223f0ef
--   STRAT_LAST_SIGNAL_BUY en fb08c05c7a3d5728bbd7b2057e5be90b
--   STRAT_LAST_SIGNAL_BUY ko 0d8568978bee9b7c791d1debffe2bb1c
--   STRAT_LAST_SIGNAL_BUY ru dff3c177428388e561c46d7274f5ca70
--   STRAT_LAST_SIGNAL_BUY zh 080ffcf0ca78d5ac02ea2690e5850798
--   STRAT_LAST_SIGNAL_SELL en d436f14fa1e8ca80d69fc100f6953c27
--   STRAT_LAST_SIGNAL_SELL ko cc8324ef05f8cba89243c0372cf895e6
--   STRAT_LAST_SIGNAL_SELL ru 85fefb0c7cb80efa8e4542699a40427d
--   STRAT_LAST_SIGNAL_SELL zh 62c8fdaef65a1fb737f299dddb77511d
--   STRAT_LAST_SIGNAL_BUY_NOTIME en d83cb64772cdd9fae430dc62fbf1b91e
--   STRAT_LAST_SIGNAL_BUY_NOTIME ko f410949b25160186c72d1fb0bf4422db
--   STRAT_LAST_SIGNAL_BUY_NOTIME ru ee6db18773add4950924beabb6f094dd
--   STRAT_LAST_SIGNAL_BUY_NOTIME zh 548bf836026a3536ca70d2d329b85371
--   STRAT_LAST_SIGNAL_SELL_NOTIME en 742f5cfd75b2ee8a06cd69351a7ee6b4
--   STRAT_LAST_SIGNAL_SELL_NOTIME ko 20a7186eeaf6ff9a7c60dae1e5f4da8d
--   STRAT_LAST_SIGNAL_SELL_NOTIME ru ce9a24703d72a5ab16c539cfc2197963
--   STRAT_LAST_SIGNAL_SELL_NOTIME zh fe2f7d7ba0a97202f4e15c5231988b42

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('STRAT_EMASTACK_DESC','en','A pullback to the 20 EMA that resumes the trend, or the first close beyond all four EMAs after 10 candles that did not. Closed candles.'),
  ('STRAT_EMASTACK_DESC','ko','추세를 다시 이어가는 20 EMA 되돌림, 또는 10개 캔들 동안 없던 네 EMA 모두를 넘어선 첫 종가. 마감된 캔들 기준.'),
  ('STRAT_EMASTACK_DESC','ru','Откат к EMA 20 с возобновлением тренда или первое закрытие за всеми четырьмя EMA после 10 свечей без такого закрытия. Закрытые свечи.'),
  ('STRAT_EMASTACK_DESC','zh','回调至 20 EMA 后趋势恢复，或在连续 10 根K线未收于四条 EMA 之外后首次收于其外。基于已收盘K线。'),
  ('STRAT_EMASTACK_DESC','ar','ارتداد إلى EMA 20 يستأنف الاتجاه، أو أول إغلاق خارج المتوسطات الأربعة بعد 10 شموع لم يحدث فيها ذلك. شموع مغلقة.'),
  ('STRAT_EMASTACK_BUY','en','First close above all four EMAs in 10 candles: 20 {ema20}, 50 {ema50}, 100 {ema100}, 200 {ema200}.'),
  ('STRAT_EMASTACK_BUY','ko','10개 캔들 만에 처음으로 네 EMA 모두 위에서 마감: 20 {ema20}, 50 {ema50}, 100 {ema100}, 200 {ema200}.'),
  ('STRAT_EMASTACK_BUY','ru','Первое за 10 свечей закрытие выше всех четырёх EMA: 20 {ema20}, 50 {ema50}, 100 {ema100}, 200 {ema200}.'),
  ('STRAT_EMASTACK_BUY','zh','10 根K线以来首次收于四条 EMA 之上：20 {ema20}，50 {ema50}，100 {ema100}，200 {ema200}。'),
  ('STRAT_EMASTACK_BUY','ar','أول إغلاق فوق المتوسطات الأربعة خلال 10 شموع: 20 {ema20}، 50 {ema50}، 100 {ema100}، 200 {ema200}.'),
  ('STRAT_EMASTACK_SELL','en','First close below all four EMAs in 10 candles: 20 {ema20}, 50 {ema50}, 100 {ema100}, 200 {ema200}.'),
  ('STRAT_EMASTACK_SELL','ko','10개 캔들 만에 처음으로 네 EMA 모두 아래에서 마감: 20 {ema20}, 50 {ema50}, 100 {ema100}, 200 {ema200}.'),
  ('STRAT_EMASTACK_SELL','ru','Первое за 10 свечей закрытие ниже всех четырёх EMA: 20 {ema20}, 50 {ema50}, 100 {ema100}, 200 {ema200}.'),
  ('STRAT_EMASTACK_SELL','zh','10 根K线以来首次收于四条 EMA 之下：20 {ema20}，50 {ema50}，100 {ema100}，200 {ema200}。'),
  ('STRAT_EMASTACK_SELL','ar','أول إغلاق تحت المتوسطات الأربعة خلال 10 شموع: 20 {ema20}، 50 {ema50}، 100 {ema100}، 200 {ema200}.'),
  ('STRAT_EMASTACK_BUY_PULLBACK','en','Uptrend pullback to the {tag} EMA; closed back above it ({ema20}) and above the last candle''s high.'),
  ('STRAT_EMASTACK_BUY_PULLBACK','ko','상승 추세에서 {tag} EMA까지 되돌림; 그 위({ema20})와 직전 캔들 고가 위에서 다시 마감.'),
  ('STRAT_EMASTACK_BUY_PULLBACK','ru','Откат в восходящем тренде к EMA {tag}; закрытие снова выше неё ({ema20}) и выше максимума прошлой свечи.'),
  ('STRAT_EMASTACK_BUY_PULLBACK','zh','上升趋势回调至 {tag} EMA；重新收于其上方（{ema20}）并高于上一根K线高点。'),
  ('STRAT_EMASTACK_BUY_PULLBACK','ar','تراجع في اتجاه صاعد إلى EMA {tag}؛ أغلق فوقه مجددًا ({ema20}) وفوق أعلى سعر للشمعة السابقة.'),
  ('STRAT_EMASTACK_SELL_PULLBACK','en','Downtrend pullback to the {tag} EMA; closed back below it ({ema20}) and below the last candle''s low.'),
  ('STRAT_EMASTACK_SELL_PULLBACK','ko','하락 추세에서 {tag} EMA까지 되돌림; 그 아래({ema20})와 직전 캔들 저가 아래에서 다시 마감.'),
  ('STRAT_EMASTACK_SELL_PULLBACK','ru','Откат в нисходящем тренде к EMA {tag}; закрытие снова ниже неё ({ema20}) и ниже минимума прошлой свечи.'),
  ('STRAT_EMASTACK_SELL_PULLBACK','zh','下降趋势回调至 {tag} EMA；重新收于其下方（{ema20}）并低于上一根K线低点。'),
  ('STRAT_EMASTACK_SELL_PULLBACK','ar','ارتداد في اتجاه هابط إلى EMA {tag}؛ أغلق تحته مجددًا ({ema20}) وتحت أدنى سعر للشمعة السابقة.'),
  ('STRAT_EMASTACK_WAIT','en','No pullback to the 20 EMA has resumed the trend, and no fresh close beyond all four EMAs.'),
  ('STRAT_EMASTACK_WAIT','ko','추세를 다시 이어간 20 EMA 되돌림이 없고, 네 EMA 모두를 넘어선 새 종가도 없음.'),
  ('STRAT_EMASTACK_WAIT','ru','Нет отката к EMA 20 с возобновлением тренда и нет нового закрытия за всеми четырьмя EMA.'),
  ('STRAT_EMASTACK_WAIT','zh','没有回调至 20 EMA 后恢复趋势，也没有新的收盘越过全部四条 EMA。'),
  ('STRAT_EMASTACK_WAIT','ar','لا ارتداد إلى EMA 20 استأنف الاتجاه، ولا إغلاق جديد خارج المتوسطات الأربعة.'),
  ('STRAT_CROSS_DESC','en','The 50 EMA crossing the 200 EMA: a call at the cross when the close is near the 50 EMA, else at the first pullback to the 20 EMA. Closed candles.'),
  ('STRAT_CROSS_DESC','ko','50 EMA가 200 EMA를 교차: 종가가 50 EMA 근처이면 교차 시점에, 아니면 20 EMA로의 첫 되돌림에서 신호. 마감된 캔들 기준.'),
  ('STRAT_CROSS_DESC','ru','Пересечение EMA 50 и EMA 200: сигнал на пересечении, если закрытие рядом с EMA 50, иначе на первом откате к EMA 20. Закрытые свечи.'),
  ('STRAT_CROSS_DESC','zh','50 EMA 穿越 200 EMA：收盘价接近 50 EMA 时在交叉处发出，否则在首次回调至 20 EMA 时发出。基于已收盘K线。'),
  ('STRAT_CROSS_DESC','ar','تقاطع EMA 50 مع EMA 200: إشارة عند التقاطع إذا كان الإغلاق قريبًا من EMA 50، وإلا عند أول ارتداد إلى EMA 20. شموع مغلقة.'),
  ('STRAT_CROSS_WAIT','en','No new 50/200 cross call: no fresh cross, or its pullback to the 20 EMA has not come.'),
  ('STRAT_CROSS_WAIT','ko','새 50/200 교차 신호 없음: 새 교차가 없거나, 교차 후 20 EMA 되돌림이 아직 없음.'),
  ('STRAT_CROSS_WAIT','ru','Нового сигнала пересечения 50/200 нет: нового пересечения нет или отката к EMA 20 после него ещё не было.'),
  ('STRAT_CROSS_WAIT','zh','没有新的 50/200 交叉信号：没有新的交叉，或交叉后尚未回调至 20 EMA。'),
  ('STRAT_CROSS_WAIT','ar','لا إشارة جديدة لتقاطع 50/200: لا تقاطع جديد، أو لم يأتِ الارتداد إلى EMA 20 بعد.'),
  ('STRAT_CROSS_BUY_PULLBACK','en','After the 50 EMA crossed above the 200, a pullback to the 20 EMA closed back above it ({ema20}).'),
  ('STRAT_CROSS_BUY_PULLBACK','ko','50 EMA가 200 위로 교차한 뒤, 20 EMA까지 되돌림 후 그 위({ema20})에서 다시 마감.'),
  ('STRAT_CROSS_BUY_PULLBACK','ru','После пересечения EMA 50 выше 200 откат к EMA 20 закрылся снова выше неё ({ema20}).'),
  ('STRAT_CROSS_BUY_PULLBACK','zh','50 EMA 上穿 200 后，回调至 20 EMA 并重新收于其上方（{ema20}）。'),
  ('STRAT_CROSS_SELL_PULLBACK','en','After the 50 EMA crossed below the 200, a pullback to the 20 EMA closed back below it ({ema20}).'),
  ('STRAT_CROSS_SELL_PULLBACK','ko','50 EMA가 200 아래로 교차한 뒤, 20 EMA까지 되돌림 후 그 아래({ema20})에서 다시 마감.'),
  ('STRAT_CROSS_SELL_PULLBACK','ru','После пересечения EMA 50 ниже 200 откат к EMA 20 закрылся снова ниже неё ({ema20}).'),
  ('STRAT_CROSS_SELL_PULLBACK','zh','50 EMA 下穿 200 后，回调至 20 EMA 并重新收于其下方（{ema20}）。'),
  ('STRAT_WAIT_REPEAT','en','Same direction as the last signal, so it is not shown again.'),
  ('STRAT_WAIT_REPEAT','ko','마지막 신호와 같은 방향이라 다시 표시하지 않음.'),
  ('STRAT_WAIT_REPEAT','ru','То же направление, что и у последнего сигнала, поэтому он не показан снова.'),
  ('STRAT_WAIT_REPEAT','zh','与上一个信号方向相同，因此不再显示。'),
  ('STRAT_LAST_SIGNAL_BUY','en','Last signal: Buy, {time}'),
  ('STRAT_LAST_SIGNAL_BUY','ko','마지막 신호: 매수, {time}'),
  ('STRAT_LAST_SIGNAL_BUY','ru','Последний сигнал: покупка, {time}'),
  ('STRAT_LAST_SIGNAL_BUY','zh','上一个信号：买入，{time}'),
  ('STRAT_LAST_SIGNAL_SELL','en','Last signal: Sell, {time}'),
  ('STRAT_LAST_SIGNAL_SELL','ko','마지막 신호: 매도, {time}'),
  ('STRAT_LAST_SIGNAL_SELL','ru','Последний сигнал: продажа, {time}'),
  ('STRAT_LAST_SIGNAL_SELL','zh','上一个信号：卖出，{time}'),
  ('STRAT_LAST_SIGNAL_BUY_NOTIME','en','Last signal: Buy'),
  ('STRAT_LAST_SIGNAL_BUY_NOTIME','ko','마지막 신호: 매수'),
  ('STRAT_LAST_SIGNAL_BUY_NOTIME','ru','Последний сигнал: покупка'),
  ('STRAT_LAST_SIGNAL_BUY_NOTIME','zh','上一个信号：买入'),
  ('STRAT_LAST_SIGNAL_SELL_NOTIME','en','Last signal: Sell'),
  ('STRAT_LAST_SIGNAL_SELL_NOTIME','ko','마지막 신호: 매도'),
  ('STRAT_LAST_SIGNAL_SELL_NOTIME','ru','Последний сигнал: продажа'),
  ('STRAT_LAST_SIGNAL_SELL_NOTIME','zh','上一个信号：卖出')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('STRAT_EMASTACK_DESC','en','A pullback to the 20 EMA that resumes the trend, or the first close beyond all four EMAs after 10 candles that did not. Closed candles.'),
  ('STRAT_EMASTACK_DESC','ko','추세를 다시 이어가는 20 EMA 되돌림, 또는 10개 캔들 동안 없던 네 EMA 모두를 넘어선 첫 종가. 마감된 캔들 기준.'),
  ('STRAT_EMASTACK_DESC','ru','Откат к EMA 20 с возобновлением тренда или первое закрытие за всеми четырьмя EMA после 10 свечей без такого закрытия. Закрытые свечи.'),
  ('STRAT_EMASTACK_DESC','zh','回调至 20 EMA 后趋势恢复，或在连续 10 根K线未收于四条 EMA 之外后首次收于其外。基于已收盘K线。'),
  ('STRAT_EMASTACK_DESC','ar','ارتداد إلى EMA 20 يستأنف الاتجاه، أو أول إغلاق خارج المتوسطات الأربعة بعد 10 شموع لم يحدث فيها ذلك. شموع مغلقة.'),
  ('STRAT_EMASTACK_BUY','en','First close above all four EMAs in 10 candles: 20 {ema20}, 50 {ema50}, 100 {ema100}, 200 {ema200}.'),
  ('STRAT_EMASTACK_BUY','ko','10개 캔들 만에 처음으로 네 EMA 모두 위에서 마감: 20 {ema20}, 50 {ema50}, 100 {ema100}, 200 {ema200}.'),
  ('STRAT_EMASTACK_BUY','ru','Первое за 10 свечей закрытие выше всех четырёх EMA: 20 {ema20}, 50 {ema50}, 100 {ema100}, 200 {ema200}.'),
  ('STRAT_EMASTACK_BUY','zh','10 根K线以来首次收于四条 EMA 之上：20 {ema20}，50 {ema50}，100 {ema100}，200 {ema200}。'),
  ('STRAT_EMASTACK_BUY','ar','أول إغلاق فوق المتوسطات الأربعة خلال 10 شموع: 20 {ema20}، 50 {ema50}، 100 {ema100}، 200 {ema200}.'),
  ('STRAT_EMASTACK_SELL','en','First close below all four EMAs in 10 candles: 20 {ema20}, 50 {ema50}, 100 {ema100}, 200 {ema200}.'),
  ('STRAT_EMASTACK_SELL','ko','10개 캔들 만에 처음으로 네 EMA 모두 아래에서 마감: 20 {ema20}, 50 {ema50}, 100 {ema100}, 200 {ema200}.'),
  ('STRAT_EMASTACK_SELL','ru','Первое за 10 свечей закрытие ниже всех четырёх EMA: 20 {ema20}, 50 {ema50}, 100 {ema100}, 200 {ema200}.'),
  ('STRAT_EMASTACK_SELL','zh','10 根K线以来首次收于四条 EMA 之下：20 {ema20}，50 {ema50}，100 {ema100}，200 {ema200}。'),
  ('STRAT_EMASTACK_SELL','ar','أول إغلاق تحت المتوسطات الأربعة خلال 10 شموع: 20 {ema20}، 50 {ema50}، 100 {ema100}، 200 {ema200}.'),
  ('STRAT_EMASTACK_BUY_PULLBACK','en','Uptrend pullback to the {tag} EMA; closed back above it ({ema20}) and above the last candle''s high.'),
  ('STRAT_EMASTACK_BUY_PULLBACK','ko','상승 추세에서 {tag} EMA까지 되돌림; 그 위({ema20})와 직전 캔들 고가 위에서 다시 마감.'),
  ('STRAT_EMASTACK_BUY_PULLBACK','ru','Откат в восходящем тренде к EMA {tag}; закрытие снова выше неё ({ema20}) и выше максимума прошлой свечи.'),
  ('STRAT_EMASTACK_BUY_PULLBACK','zh','上升趋势回调至 {tag} EMA；重新收于其上方（{ema20}）并高于上一根K线高点。'),
  ('STRAT_EMASTACK_BUY_PULLBACK','ar','تراجع في اتجاه صاعد إلى EMA {tag}؛ أغلق فوقه مجددًا ({ema20}) وفوق أعلى سعر للشمعة السابقة.'),
  ('STRAT_EMASTACK_SELL_PULLBACK','en','Downtrend pullback to the {tag} EMA; closed back below it ({ema20}) and below the last candle''s low.'),
  ('STRAT_EMASTACK_SELL_PULLBACK','ko','하락 추세에서 {tag} EMA까지 되돌림; 그 아래({ema20})와 직전 캔들 저가 아래에서 다시 마감.'),
  ('STRAT_EMASTACK_SELL_PULLBACK','ru','Откат в нисходящем тренде к EMA {tag}; закрытие снова ниже неё ({ema20}) и ниже минимума прошлой свечи.'),
  ('STRAT_EMASTACK_SELL_PULLBACK','zh','下降趋势回调至 {tag} EMA；重新收于其下方（{ema20}）并低于上一根K线低点。'),
  ('STRAT_EMASTACK_SELL_PULLBACK','ar','ارتداد في اتجاه هابط إلى EMA {tag}؛ أغلق تحته مجددًا ({ema20}) وتحت أدنى سعر للشمعة السابقة.'),
  ('STRAT_EMASTACK_WAIT','en','No pullback to the 20 EMA has resumed the trend, and no fresh close beyond all four EMAs.'),
  ('STRAT_EMASTACK_WAIT','ko','추세를 다시 이어간 20 EMA 되돌림이 없고, 네 EMA 모두를 넘어선 새 종가도 없음.'),
  ('STRAT_EMASTACK_WAIT','ru','Нет отката к EMA 20 с возобновлением тренда и нет нового закрытия за всеми четырьмя EMA.'),
  ('STRAT_EMASTACK_WAIT','zh','没有回调至 20 EMA 后恢复趋势，也没有新的收盘越过全部四条 EMA。'),
  ('STRAT_EMASTACK_WAIT','ar','لا ارتداد إلى EMA 20 استأنف الاتجاه، ولا إغلاق جديد خارج المتوسطات الأربعة.'),
  ('STRAT_CROSS_DESC','en','The 50 EMA crossing the 200 EMA: a call at the cross when the close is near the 50 EMA, else at the first pullback to the 20 EMA. Closed candles.'),
  ('STRAT_CROSS_DESC','ko','50 EMA가 200 EMA를 교차: 종가가 50 EMA 근처이면 교차 시점에, 아니면 20 EMA로의 첫 되돌림에서 신호. 마감된 캔들 기준.'),
  ('STRAT_CROSS_DESC','ru','Пересечение EMA 50 и EMA 200: сигнал на пересечении, если закрытие рядом с EMA 50, иначе на первом откате к EMA 20. Закрытые свечи.'),
  ('STRAT_CROSS_DESC','zh','50 EMA 穿越 200 EMA：收盘价接近 50 EMA 时在交叉处发出，否则在首次回调至 20 EMA 时发出。基于已收盘K线。'),
  ('STRAT_CROSS_DESC','ar','تقاطع EMA 50 مع EMA 200: إشارة عند التقاطع إذا كان الإغلاق قريبًا من EMA 50، وإلا عند أول ارتداد إلى EMA 20. شموع مغلقة.'),
  ('STRAT_CROSS_WAIT','en','No new 50/200 cross call: no fresh cross, or its pullback to the 20 EMA has not come.'),
  ('STRAT_CROSS_WAIT','ko','새 50/200 교차 신호 없음: 새 교차가 없거나, 교차 후 20 EMA 되돌림이 아직 없음.'),
  ('STRAT_CROSS_WAIT','ru','Нового сигнала пересечения 50/200 нет: нового пересечения нет или отката к EMA 20 после него ещё не было.'),
  ('STRAT_CROSS_WAIT','zh','没有新的 50/200 交叉信号：没有新的交叉，或交叉后尚未回调至 20 EMA。'),
  ('STRAT_CROSS_WAIT','ar','لا إشارة جديدة لتقاطع 50/200: لا تقاطع جديد، أو لم يأتِ الارتداد إلى EMA 20 بعد.'),
  ('STRAT_CROSS_BUY_PULLBACK','en','After the 50 EMA crossed above the 200, a pullback to the 20 EMA closed back above it ({ema20}).'),
  ('STRAT_CROSS_BUY_PULLBACK','ko','50 EMA가 200 위로 교차한 뒤, 20 EMA까지 되돌림 후 그 위({ema20})에서 다시 마감.'),
  ('STRAT_CROSS_BUY_PULLBACK','ru','После пересечения EMA 50 выше 200 откат к EMA 20 закрылся снова выше неё ({ema20}).'),
  ('STRAT_CROSS_BUY_PULLBACK','zh','50 EMA 上穿 200 后，回调至 20 EMA 并重新收于其上方（{ema20}）。'),
  ('STRAT_CROSS_SELL_PULLBACK','en','After the 50 EMA crossed below the 200, a pullback to the 20 EMA closed back below it ({ema20}).'),
  ('STRAT_CROSS_SELL_PULLBACK','ko','50 EMA가 200 아래로 교차한 뒤, 20 EMA까지 되돌림 후 그 아래({ema20})에서 다시 마감.'),
  ('STRAT_CROSS_SELL_PULLBACK','ru','После пересечения EMA 50 ниже 200 откат к EMA 20 закрылся снова ниже неё ({ema20}).'),
  ('STRAT_CROSS_SELL_PULLBACK','zh','50 EMA 下穿 200 后，回调至 20 EMA 并重新收于其下方（{ema20}）。'),
  ('STRAT_WAIT_REPEAT','en','Same direction as the last signal, so it is not shown again.'),
  ('STRAT_WAIT_REPEAT','ko','마지막 신호와 같은 방향이라 다시 표시하지 않음.'),
  ('STRAT_WAIT_REPEAT','ru','То же направление, что и у последнего сигнала, поэтому он не показан снова.'),
  ('STRAT_WAIT_REPEAT','zh','与上一个信号方向相同，因此不再显示。'),
  ('STRAT_LAST_SIGNAL_BUY','en','Last signal: Buy, {time}'),
  ('STRAT_LAST_SIGNAL_BUY','ko','마지막 신호: 매수, {time}'),
  ('STRAT_LAST_SIGNAL_BUY','ru','Последний сигнал: покупка, {time}'),
  ('STRAT_LAST_SIGNAL_BUY','zh','上一个信号：买入，{time}'),
  ('STRAT_LAST_SIGNAL_SELL','en','Last signal: Sell, {time}'),
  ('STRAT_LAST_SIGNAL_SELL','ko','마지막 신호: 매도, {time}'),
  ('STRAT_LAST_SIGNAL_SELL','ru','Последний сигнал: продажа, {time}'),
  ('STRAT_LAST_SIGNAL_SELL','zh','上一个信号：卖出，{time}'),
  ('STRAT_LAST_SIGNAL_BUY_NOTIME','en','Last signal: Buy'),
  ('STRAT_LAST_SIGNAL_BUY_NOTIME','ko','마지막 신호: 매수'),
  ('STRAT_LAST_SIGNAL_BUY_NOTIME','ru','Последний сигнал: покупка'),
  ('STRAT_LAST_SIGNAL_BUY_NOTIME','zh','上一个信号：买入'),
  ('STRAT_LAST_SIGNAL_SELL_NOTIME','en','Last signal: Sell'),
  ('STRAT_LAST_SIGNAL_SELL_NOTIME','ko','마지막 신호: 매도'),
  ('STRAT_LAST_SIGNAL_SELL_NOTIME','ru','Последний сигнал: продажа'),
  ('STRAT_LAST_SIGNAL_SELL_NOTIME','zh','上一个信号：卖出')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
