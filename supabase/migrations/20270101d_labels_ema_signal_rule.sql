-- NOT YET APPLIED TO ANY DATABASE. Held with the next release (rows 364/365, PM 1 Jan 2027); PM applies it after reading. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The texts that describe the EMA ribbon's Buy / Sell rule and the EMA 9/20/50/100 + MA 200 strategy: the strategy's description, tip, Buy, Sell and wait
-- lines, the strict switch's tip and hint, and the FAQ and Help answers (en, ko, zh, ru and the stored ar rows); and two new lines, the strict
-- switch's note on the chart and the strategy note when the last read is for another timeframe (en, ko, zh, ru). Upsert only; the way back is kept outside the repository.
-- 68 rows. md5 of each value (key locale md5), for the read-back:
--   STRAT_EMASTACK_DESC en 4acdbee4aecfa431b259fa29d96d13b6
--   STRAT_EMASTACK_DESC ko f54c70045b5a8203e82916aca8fa28d1
--   STRAT_EMASTACK_DESC zh c979e8b5797032896a9b4d16e02fffa1
--   STRAT_EMASTACK_DESC ru e95941204f7ce2d305943d3ff2dddffa
--   STRAT_EMASTACK_DESC ar e91bbaf3b6ff2443550355f5cb210ac7
--   STRAT_EMASTACK_BUY en d3f3d553c1b5d548e1429ab267b350e6
--   STRAT_EMASTACK_BUY ko d6e994cac13176dce33033e5d01623d7
--   STRAT_EMASTACK_BUY zh a984aeb06cc60660846e90ac72434fbd
--   STRAT_EMASTACK_BUY ru 03b7198a530b967b3c6c47d47fcac3db
--   STRAT_EMASTACK_BUY ar fbfa824d7b7341e39d16c79d06d00810
--   STRAT_EMASTACK_SELL en 66dd10b24f9fa0b240e6924849416510
--   STRAT_EMASTACK_SELL ko b7255cc174d7f680a72ed24cd2c0e9e2
--   STRAT_EMASTACK_SELL zh 8b91ef72b23641be01080d868dec5f68
--   STRAT_EMASTACK_SELL ru 6ad6460d2bd87a15874320d67e271aa6
--   STRAT_EMASTACK_SELL ar f1008dc2eeda8851798db229684adecf
--   STRAT_EMASTACK_WAIT en e5e9ac4110bb60dcfbacae7d15a64bb9
--   STRAT_EMASTACK_WAIT ko c03467e68a401056959fdaa25c4f7e03
--   STRAT_EMASTACK_WAIT zh bd12b7fe122952c12d0a620a8457b079
--   STRAT_EMASTACK_WAIT ru 69cafaffef10181028666c2df4be1011
--   STRAT_EMASTACK_WAIT ar 9df30510a5c1485f191254dbf1abb985
--   STRAT_EMASTACK_WAIT_BULL en 64d6e4eaf4466e1211bbfc51b692a362
--   STRAT_EMASTACK_WAIT_BULL ko ab0c19222cfe7ea584735cde5f5fdc99
--   STRAT_EMASTACK_WAIT_BULL zh 32ca81ca98416e02d746d4250f4d5546
--   STRAT_EMASTACK_WAIT_BULL ru dcf578719174c2b0bb3d63a7aa59ad69
--   STRAT_EMASTACK_WAIT_BULL ar 49b1a8e57b9ac1aa47837be57d1a36cb
--   STRAT_EMASTACK_WAIT_BEAR en 67c359e20afa76b33573b547bdb65546
--   STRAT_EMASTACK_WAIT_BEAR ko 966d890a769726edcdf21c97c1306303
--   STRAT_EMASTACK_WAIT_BEAR zh 2725aef46eb0685e8036dcca85d2af55
--   STRAT_EMASTACK_WAIT_BEAR ru add5208f2778ae6851c11270b048fa7d
--   STRAT_EMASTACK_WAIT_BEAR ar 73f4e8f54a8b27d3f8fa08594c4429b1
--   STRAT_TIP_EMASTACK en 97877b5b495417452ccf469117e73f5e
--   STRAT_TIP_EMASTACK ko f50cbe2f5ad1cb9484b8e2879255a719
--   STRAT_TIP_EMASTACK zh c38355f12cb96cfd61725361b368fab8
--   STRAT_TIP_EMASTACK ru 829a45bd4357306a1ab7257f48e95600
--   STRAT_TIP_EMASTACK ar ccfbca1451e01795b30c982d6a3bb49a
--   ARENA_ANTICHOP_TIP en 9e97fbc8de6401c196610726358c4b34
--   ARENA_ANTICHOP_TIP ko 7536aada6278b1d4b60e46c214a17fad
--   ARENA_ANTICHOP_TIP zh b442720f5e17ce9bfc83a26776b3dd4b
--   ARENA_ANTICHOP_TIP ru bd4920aaf908eb772c8a348afe0581d7
--   ARENA_ANTICHOP_TIP ar e879d3b6a88023642a3d7cf3dd7585b0
--   ARENA_ANTICHOP_OFF_HINT en 7ae75d31cbc560428bcf7f0be3b09732
--   ARENA_ANTICHOP_OFF_HINT ko dbc1df7bf483a4d7a92494c9d4b6f157
--   ARENA_ANTICHOP_OFF_HINT zh c3997b524484e8ff2ffe9764ee69f16f
--   ARENA_ANTICHOP_OFF_HINT ru 4e4e7211c814a70ccb0ca66a6e2af95d
--   ARENA_ANTICHOP_OFF_HINT ar 41306a8ff5f8a6c12073034dd5575f32
--   FAQ_Q_BUYSELL_SIGNAL_A2 en 700c1cbdc21b2da12c91db8bdcd10fb5
--   FAQ_Q_BUYSELL_SIGNAL_A2 ko b95e0466f0736c04765bdac433d85784
--   FAQ_Q_BUYSELL_SIGNAL_A2 zh a3eba377f556abc23779eb02cb39b297
--   FAQ_Q_BUYSELL_SIGNAL_A2 ru 66958c369601e660eddae5a91473c31b
--   FAQ_Q_BUYSELL_SIGNAL_A2 ar 42cb9aaf2170d290c22724f39611e7fd
--   HELP_Q_READ_MARKER_A en 700c1cbdc21b2da12c91db8bdcd10fb5
--   HELP_Q_READ_MARKER_A ko b95e0466f0736c04765bdac433d85784
--   HELP_Q_READ_MARKER_A zh a3eba377f556abc23779eb02cb39b297
--   HELP_Q_READ_MARKER_A ru 66958c369601e660eddae5a91473c31b
--   HELP_Q_READ_MARKER_A ar 42cb9aaf2170d290c22724f39611e7fd
--   FAQ_Q_BUYSELL_SIGNAL_A en 85ceec89190d95cea56cd7e3854b2188
--   FAQ_Q_BUYSELL_SIGNAL_A ko a6e8dd7aab33da1a925abe04d2eeaf46
--   FAQ_Q_BUYSELL_SIGNAL_A zh 7e16c46dffa95117c67beed53a37430a
--   FAQ_Q_BUYSELL_SIGNAL_A ru d6b4fb5ceceaf2708f77d612e9da5347
--   FAQ_Q_BUYSELL_SIGNAL_A ar 0795c618f318a4aac1ec3d6bd0bbab6b
--   CHART_MARKERS_STRICT en 5458e31c1592a318a63a77f63b1fa4cc
--   CHART_MARKERS_STRICT ko 8ea94aac4e57ef5f6dad875e7a20e4c1
--   CHART_MARKERS_STRICT zh 7b925bcc16b4343c32e04012778f879d
--   CHART_MARKERS_STRICT ru a1f4bc82ca8e823f19f20d97209aebde
--   ARENA_STRATEGY_NOTE_AUTO_OTHER_TF en 2e1e659811315983096551094366374f
--   ARENA_STRATEGY_NOTE_AUTO_OTHER_TF ko db39af6655347b0afeae525b2a56cf31
--   ARENA_STRATEGY_NOTE_AUTO_OTHER_TF zh 1e94f64a56f8b3a734f12571c0ed17b6
--   ARENA_STRATEGY_NOTE_AUTO_OTHER_TF ru 914c9c46c611a6b94c2cf69f0d24bd49

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('STRAT_EMASTACK_DESC','en','A Buy when a candle closes above the EMA 9 and the EMA 20 and the EMA 9 has turned up; a Sell the mirror. The EMA 50, EMA 100 and MA 200 show the larger trend and do not decide the signal. Closed candles.'),
  ('STRAT_EMASTACK_DESC','ko','캔들이 EMA 9와 EMA 20 위에서 마감하고 EMA 9가 위로 돌아서면 매수, 그 반대면 매도입니다. EMA 50, EMA 100과 MA 200은 큰 추세를 보여 줄 뿐 신호를 결정하지 않습니다. 마감된 캔들 기준.'),
  ('STRAT_EMASTACK_DESC','zh','当一根 K 线收于 EMA 9 和 EMA 20 之上且 EMA 9 已向上拐头时为买入，反之为卖出。EMA 50、EMA 100 与 MA 200 显示更大的趋势，不决定信号。基于已收盘 K 线。'),
  ('STRAT_EMASTACK_DESC','ru','Покупка, когда свеча закрывается выше EMA 9 и EMA 20 и EMA 9 развернулась вверх; продажа зеркально. EMA 50, EMA 100 и MA 200 показывают более крупный тренд и не решают сигнал. Закрытые свечи.'),
  ('STRAT_EMASTACK_DESC','ar','شراء عندما تُغلق شمعة فوق EMA 9 وEMA 20 ويتجه EMA 9 إلى الأعلى، والبيع بالعكس. تُظهر EMA 50 وEMA 100 وMA 200 الاتجاه الأكبر ولا تحدد الإشارة. شموع مغلقة.'),
  ('STRAT_EMASTACK_BUY','en','Closed above the EMA 9 ({ema9}) and the EMA 20 ({ema20}), with the EMA 9 turned up.'),
  ('STRAT_EMASTACK_BUY','ko','EMA 9({ema9})와 EMA 20({ema20}) 위에서 마감했고 EMA 9가 위로 돌아섰습니다.'),
  ('STRAT_EMASTACK_BUY','zh','收于 EMA 9（{ema9}）和 EMA 20（{ema20}）之上，且 EMA 9 已向上拐头。'),
  ('STRAT_EMASTACK_BUY','ru','Закрытие выше EMA 9 ({ema9}) и EMA 20 ({ema20}), EMA 9 развернулась вверх.'),
  ('STRAT_EMASTACK_BUY','ar','إغلاق فوق EMA 9 ({ema9}) وEMA 20 ({ema20})، مع اتجاه EMA 9 إلى الأعلى.'),
  ('STRAT_EMASTACK_SELL','en','Closed below the EMA 9 ({ema9}) and the EMA 20 ({ema20}), with the EMA 9 turned down.'),
  ('STRAT_EMASTACK_SELL','ko','EMA 9({ema9})와 EMA 20({ema20}) 아래에서 마감했고 EMA 9가 아래로 돌아섰습니다.'),
  ('STRAT_EMASTACK_SELL','zh','收于 EMA 9（{ema9}）和 EMA 20（{ema20}）之下，且 EMA 9 已向下拐头。'),
  ('STRAT_EMASTACK_SELL','ru','Закрытие ниже EMA 9 ({ema9}) и EMA 20 ({ema20}), EMA 9 развернулась вниз.'),
  ('STRAT_EMASTACK_SELL','ar','إغلاق تحت EMA 9 ({ema9}) وEMA 20 ({ema20})، مع اتجاه EMA 9 إلى الأسفل.'),
  ('STRAT_EMASTACK_WAIT','en','No new close beyond the EMA 9 and the EMA 20 with the EMA 9 turned the same way.'),
  ('STRAT_EMASTACK_WAIT','ko','EMA 9가 같은 방향으로 돌아선 상태에서 EMA 9와 EMA 20을 넘어선 새 종가가 없습니다.'),
  ('STRAT_EMASTACK_WAIT','zh','没有在 EMA 9 同向拐头的情况下，新的收盘越过 EMA 9 和 EMA 20。'),
  ('STRAT_EMASTACK_WAIT','ru','Нет нового закрытия за EMA 9 и EMA 20 с разворотом EMA 9 в ту же сторону.'),
  ('STRAT_EMASTACK_WAIT','ar','لا إغلاق جديد خارج EMA 9 وEMA 20 مع اتجاه EMA 9 في الاتجاه نفسه.'),
  ('STRAT_EMASTACK_WAIT_BULL','en','EMA 20, 50, 100 and the MA 200 are in bullish order. A Buy needs a close above the EMA 9 and the EMA 20 with the EMA 9 turned up.'),
  ('STRAT_EMASTACK_WAIT_BULL','ko','EMA 20, 50, 100과 MA 200이 상승 순서입니다. 매수 신호는 EMA 9가 위로 돌아선 상태에서 EMA 9와 EMA 20 위의 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BULL','zh','EMA 20、50、100 与 MA 200 呈多头排列。买入信号需要收于 EMA 9 和 EMA 20 之上，且 EMA 9 向上拐头。'),
  ('STRAT_EMASTACK_WAIT_BULL','ru','EMA 20, 50, 100 и MA 200 в бычьем порядке. Для покупки нужно закрытие выше EMA 9 и EMA 20 с разворотом EMA 9 вверх.'),
  ('STRAT_EMASTACK_WAIT_BULL','ar','EMA 20 و50 و100 وMA 200 في ترتيب صاعد. إشارة الشراء تحتاج إلى إغلاق فوق EMA 9 وEMA 20 مع اتجاه EMA 9 إلى الأعلى.'),
  ('STRAT_EMASTACK_WAIT_BEAR','en','EMA 20, 50, 100 and the MA 200 are in bearish order. A Sell needs a close below the EMA 9 and the EMA 20 with the EMA 9 turned down.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ko','EMA 20, 50, 100과 MA 200이 하락 순서입니다. 매도 신호는 EMA 9가 아래로 돌아선 상태에서 EMA 9와 EMA 20 아래의 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BEAR','zh','EMA 20、50、100 与 MA 200 呈空头排列。卖出信号需要收于 EMA 9 和 EMA 20 之下，且 EMA 9 向下拐头。'),
  ('STRAT_EMASTACK_WAIT_BEAR','ru','EMA 20, 50, 100 и MA 200 в медвежьем порядке. Для продажи нужно закрытие ниже EMA 9 и EMA 20 с разворотом EMA 9 вниз.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ar','EMA 20 و50 و100 وMA 200 في ترتيب هابط. إشارة البيع تحتاج إلى إغلاق تحت EMA 9 وEMA 20 مع اتجاه EMA 9 إلى الأسفل.'),
  ('STRAT_TIP_EMASTACK','en','Uses closing prices: the EMA 9 and 20 decide; the EMA 50, 100 and the MA 200 are drawn for the larger trend.'),
  ('STRAT_TIP_EMASTACK','ko','종가를 사용합니다: EMA 9와 20이 결정하고, EMA 50, 100과 MA 200은 큰 추세를 위해 표시됩니다.'),
  ('STRAT_TIP_EMASTACK','zh','使用收盘价：由 EMA 9 和 20 决定；EMA 50、100 与 MA 200 用于显示更大的趋势。'),
  ('STRAT_TIP_EMASTACK','ru','Использует цены закрытия: решают EMA 9 и 20; EMA 50, 100 и MA 200 отображаются для более крупного тренда.'),
  ('STRAT_TIP_EMASTACK','ar','يستخدم أسعار الإغلاق: يحدد EMA 9 و20؛ وتُعرض EMA 50 و100 وMA 200 للاتجاه الأكبر.'),
  ('ARENA_ANTICHOP_TIP','en','Only changes the EMA ribbon signal. Stricter: the close must also be beyond the EMA 50, with the EMA 9 beyond the EMA 20.'),
  ('ARENA_ANTICHOP_TIP','ko','EMA 리본 신호에만 적용됩니다. 더 엄격함: 종가가 EMA 50도 넘어야 하고, EMA 9가 EMA 20을 넘어 있어야 합니다.'),
  ('ARENA_ANTICHOP_TIP','zh','仅影响 EMA 均线带信号。更严格：收盘还须越过 EMA 50，且 EMA 9 位于 EMA 20 之外。'),
  ('ARENA_ANTICHOP_TIP','ru','Меняет только сигнал EMA-ленты. Строже: закрытие должно быть и за EMA 50, а EMA 9 за EMA 20.'),
  ('ARENA_ANTICHOP_TIP','ar','يغيّر إشارة شريط EMA فقط. أكثر صرامة: يجب أن يكون الإغلاق أيضًا خلف EMA 50، مع EMA 9 خلف EMA 20.'),
  ('ARENA_ANTICHOP_OFF_HINT','en','Signals on a close beyond EMA 9 and 20, with the EMA 9 turned that way'),
  ('ARENA_ANTICHOP_OFF_HINT','ko','EMA 9가 같은 방향으로 돌아선 상태에서 EMA 9와 20을 넘어선 종가에 신호'),
  ('ARENA_ANTICHOP_OFF_HINT','zh','收盘越过 EMA 9 和 20 且 EMA 9 同向拐头时发出信号'),
  ('ARENA_ANTICHOP_OFF_HINT','ru','Сигналы при закрытии за EMA 9 и 20 с разворотом EMA 9 в ту же сторону'),
  ('ARENA_ANTICHOP_OFF_HINT','ar','إشارات عند إغلاق خارج EMA 9 و20 مع اتجاه EMA 9 في الاتجاه نفسه'),
  ('FAQ_Q_BUYSELL_SIGNAL_A2','en','By default it''s the EMA ribbon rule: a Buy prints on the first candle that closes above the EMA 9 and the EMA 20 with the EMA 9 turned up (a Sell the mirror), with an entry, stop and target shown. No marker is printed when the price had already moved too far before it. If you pick another strategy in the Arena, the chart and the call box follow that strategy''s own rule instead. Telegram and push alerts always use the EMA ribbon rule, whatever strategy is picked. Extra indicators you add (RSI, MACD, etc.) are for your own reading and don''t change what triggers an alert.'),
  ('FAQ_Q_BUYSELL_SIGNAL_A2','ko','기본값은 EMA 리본 규칙입니다. EMA 9가 위로 돌아선 상태에서 EMA 9와 EMA 20 위에서 마감한 첫 캔들에 매수가 표시되고(매도는 그 반대), 진입, 손절, 목표가 함께 나옵니다. 그 전에 가격이 이미 너무 많이 움직였다면 표시가 나타나지 않습니다. 아레나에서 다른 전략을 고르면 차트와 콜 박스는 그 전략의 규칙을 따릅니다. 텔레그램과 푸시 알림은 어떤 전략을 골랐든 항상 EMA 리본 규칙을 사용합니다. 추가한 지표(RSI, MACD 등)는 직접 참고용이며 알림 조건을 바꾸지 않습니다.'),
  ('FAQ_Q_BUYSELL_SIGNAL_A2','zh','默认是 EMA 彩带规则：第一根收于 EMA 9 和 EMA 20 之上且 EMA 9 向上拐头的 K 线标出买入（卖出反之），同时显示入场、止损和目标。若此前价格已走得太远，则不显示标记。如果您在竞技场中选择了其他策略，图表和信号框会改用该策略自己的规则。无论选择哪种策略，Telegram 和推送提醒始终使用 EMA 彩带规则。您添加的额外指标（RSI、MACD 等）仅供自己参考，不会改变提醒的触发条件。'),
  ('FAQ_Q_BUYSELL_SIGNAL_A2','ru','По умолчанию это правило EMA-ленты: покупка ставится на первой свече, закрывшейся выше EMA 9 и EMA 20 с разворотом EMA 9 вверх (продажа зеркально), с входом, стопом и целью. Метка не ставится, если цена до неё уже ушла слишком далеко. Если вы выберете на Арене другую стратегию, график и блок прогноза будут следовать её собственному правилу. Оповещения в Telegram и push всегда используют правило EMA-ленты, какая бы стратегия ни была выбрана. Добавленные индикаторы (RSI, MACD и др.) нужны для вашего собственного анализа и не меняют условий оповещения.'),
  ('FAQ_Q_BUYSELL_SIGNAL_A2','ar','الافتراضي هو قاعدة شريط EMA: تظهر إشارة الشراء على أول شمعة تُغلق فوق EMA 9 وEMA 20 مع اتجاه EMA 9 إلى الأعلى (والبيع بالعكس)، مع الدخول ووقف الخسارة والهدف. لا تظهر العلامة إذا كان السعر قد تحرك كثيرًا قبلها. إذا اخترت استراتيجية أخرى في Arena، فإن الرسم البياني ومربع التوصية يتبعان قاعدة تلك الاستراتيجية. تنبيهات تيليجرام والإشعارات تستخدم دائمًا قاعدة شريط EMA مهما كانت الاستراتيجية المختارة. المؤشرات الإضافية (RSI وMACD وغيرها) لقراءتك الخاصة ولا تغيّر ما يطلق التنبيه.'),
  ('HELP_Q_READ_MARKER_A','en','By default it''s the EMA ribbon rule: a Buy prints on the first candle that closes above the EMA 9 and the EMA 20 with the EMA 9 turned up (a Sell the mirror), with an entry, stop and target shown. No marker is printed when the price had already moved too far before it. If you pick another strategy in the Arena, the chart and the call box follow that strategy''s own rule instead. Telegram and push alerts always use the EMA ribbon rule, whatever strategy is picked. Extra indicators you add (RSI, MACD, etc.) are for your own reading and don''t change what triggers an alert.'),
  ('HELP_Q_READ_MARKER_A','ko','기본값은 EMA 리본 규칙입니다. EMA 9가 위로 돌아선 상태에서 EMA 9와 EMA 20 위에서 마감한 첫 캔들에 매수가 표시되고(매도는 그 반대), 진입, 손절, 목표가 함께 나옵니다. 그 전에 가격이 이미 너무 많이 움직였다면 표시가 나타나지 않습니다. 아레나에서 다른 전략을 고르면 차트와 콜 박스는 그 전략의 규칙을 따릅니다. 텔레그램과 푸시 알림은 어떤 전략을 골랐든 항상 EMA 리본 규칙을 사용합니다. 추가한 지표(RSI, MACD 등)는 직접 참고용이며 알림 조건을 바꾸지 않습니다.'),
  ('HELP_Q_READ_MARKER_A','zh','默认是 EMA 彩带规则：第一根收于 EMA 9 和 EMA 20 之上且 EMA 9 向上拐头的 K 线标出买入（卖出反之），同时显示入场、止损和目标。若此前价格已走得太远，则不显示标记。如果您在竞技场中选择了其他策略，图表和信号框会改用该策略自己的规则。无论选择哪种策略，Telegram 和推送提醒始终使用 EMA 彩带规则。您添加的额外指标（RSI、MACD 等）仅供自己参考，不会改变提醒的触发条件。'),
  ('HELP_Q_READ_MARKER_A','ru','По умолчанию это правило EMA-ленты: покупка ставится на первой свече, закрывшейся выше EMA 9 и EMA 20 с разворотом EMA 9 вверх (продажа зеркально), с входом, стопом и целью. Метка не ставится, если цена до неё уже ушла слишком далеко. Если вы выберете на Арене другую стратегию, график и блок прогноза будут следовать её собственному правилу. Оповещения в Telegram и push всегда используют правило EMA-ленты, какая бы стратегия ни была выбрана. Добавленные индикаторы (RSI, MACD и др.) нужны для вашего собственного анализа и не меняют условий оповещения.'),
  ('HELP_Q_READ_MARKER_A','ar','الافتراضي هو قاعدة شريط EMA: تظهر إشارة الشراء على أول شمعة تُغلق فوق EMA 9 وEMA 20 مع اتجاه EMA 9 إلى الأعلى (والبيع بالعكس)، مع الدخول ووقف الخسارة والهدف. لا تظهر العلامة إذا كان السعر قد تحرك كثيرًا قبلها. إذا اخترت استراتيجية أخرى في Arena، فإن الرسم البياني ومربع التوصية يتبعان قاعدة تلك الاستراتيجية. تنبيهات تيليجرام والإشعارات تستخدم دائمًا قاعدة شريط EMA مهما كانت الاستراتيجية المختارة. المؤشرات الإضافية (RSI وMACD وغيرها) لقراءتك الخاصة ولا تغيّر ما يطلق التنبيه.'),
  ('FAQ_Q_BUYSELL_SIGNAL_A','en','It''s the EMA ribbon rule: a Buy prints on the first candle that closes above the EMA 9 and the EMA 20 with the EMA 9 turned up (a Sell the mirror), with an entry, stop and target shown. The same rule runs on the chart and in every alert. Extra indicators you add to the chart (RSI, MACD, etc.) are for your own reading and don''t change what triggers an alert.'),
  ('FAQ_Q_BUYSELL_SIGNAL_A','ko','EMA 리본 규칙입니다. EMA 9가 위로 돌아선 상태에서 EMA 9와 EMA 20 위에서 마감한 첫 캔들에 매수가 표시되고(매도는 그 반대), 진입가, 손절가, 목표가가 함께 표시됩니다. 차트와 모든 알림에서 동일한 규칙이 적용됩니다. 차트에 추가한 다른 지표(RSI, MACD 등)는 사용자가 참고용으로 보는 것일 뿐, 알림이 발생하는 기준을 바꾸지 않습니다.'),
  ('FAQ_Q_BUYSELL_SIGNAL_A','zh','这是 EMA 带规则：第一根收于 EMA 9 和 EMA 20 之上且 EMA 9 向上拐头的 K 线打印买入标记（卖出反之），同时显示入场价、止损和目标位。图表和每条提醒使用的是同一套规则。您在图表上额外添加的指标（RSI、MACD 等）仅供您自己参考，不会改变提醒的触发条件。'),
  ('FAQ_Q_BUYSELL_SIGNAL_A','ru','Это правило EMA-ленты: покупка ставится на первой свече, закрывшейся выше EMA 9 и EMA 20 с разворотом EMA 9 вверх (продажа зеркально), с точкой входа, стопом и целью. На графике и в каждом уведомлении действует одно и то же правило. Дополнительные индикаторы, которые вы добавляете на график (RSI, MACD и т.д.), нужны только для вашего собственного анализа и не влияют на то, что запускает уведомление.'),
  ('FAQ_Q_BUYSELL_SIGNAL_A','ar','إنها قاعدة شريط EMA: تظهر إشارة الشراء على أول شمعة تُغلق فوق EMA 9 وEMA 20 مع اتجاه EMA 9 إلى الأعلى (والبيع بالعكس)، مع عرض نقطة الدخول ووقف الخسارة والهدف. تُطبَّق نفس القاعدة على الرسم البياني وفي كل تنبيه. المؤشرات الإضافية التي تضيفها إلى الرسم البياني (RSI، MACD، إلخ) هي لقراءتك الخاصة فقط ولا تغيّر ما يُشغّل التنبيه.'),
  ('CHART_MARKERS_STRICT','en','Fewer, stricter signals is on: some Buy and Sell marks are not shown'),
  ('CHART_MARKERS_STRICT','ko','더 적고 엄격한 신호가 켜져 있어 일부 매수·매도 표시가 보이지 않습니다'),
  ('CHART_MARKERS_STRICT','zh','已开启“更少、更严格的信号”：部分买入和卖出标记未显示'),
  ('CHART_MARKERS_STRICT','ru','Включены более редкие и строгие сигналы: часть меток покупки и продажи не показана'),
  ('ARENA_STRATEGY_NOTE_AUTO_OTHER_TF','en','The last read is for {tf}. Run Quick Research on this timeframe and the read picks the strategy.'),
  ('ARENA_STRATEGY_NOTE_AUTO_OTHER_TF','ko','마지막 분석은 {tf} 기준입니다. 이 시간 프레임에서 퀵 리서치를 실행하면 분석이 전략을 고릅니다.'),
  ('ARENA_STRATEGY_NOTE_AUTO_OTHER_TF','zh','最近的解读针对 {tf}。在此周期运行快速研究后，由解读选择策略。'),
  ('ARENA_STRATEGY_NOTE_AUTO_OTHER_TF','ru','Последний разбор сделан для {tf}. Запустите быстрое исследование на этом таймфрейме, и разбор выберет стратегию.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('STRAT_EMASTACK_DESC','en','A Buy when a candle closes above the EMA 9 and the EMA 20 and the EMA 9 has turned up; a Sell the mirror. The EMA 50, EMA 100 and MA 200 show the larger trend and do not decide the signal. Closed candles.'),
  ('STRAT_EMASTACK_DESC','ko','캔들이 EMA 9와 EMA 20 위에서 마감하고 EMA 9가 위로 돌아서면 매수, 그 반대면 매도입니다. EMA 50, EMA 100과 MA 200은 큰 추세를 보여 줄 뿐 신호를 결정하지 않습니다. 마감된 캔들 기준.'),
  ('STRAT_EMASTACK_DESC','zh','当一根 K 线收于 EMA 9 和 EMA 20 之上且 EMA 9 已向上拐头时为买入，反之为卖出。EMA 50、EMA 100 与 MA 200 显示更大的趋势，不决定信号。基于已收盘 K 线。'),
  ('STRAT_EMASTACK_DESC','ru','Покупка, когда свеча закрывается выше EMA 9 и EMA 20 и EMA 9 развернулась вверх; продажа зеркально. EMA 50, EMA 100 и MA 200 показывают более крупный тренд и не решают сигнал. Закрытые свечи.'),
  ('STRAT_EMASTACK_DESC','ar','شراء عندما تُغلق شمعة فوق EMA 9 وEMA 20 ويتجه EMA 9 إلى الأعلى، والبيع بالعكس. تُظهر EMA 50 وEMA 100 وMA 200 الاتجاه الأكبر ولا تحدد الإشارة. شموع مغلقة.'),
  ('STRAT_EMASTACK_BUY','en','Closed above the EMA 9 ({ema9}) and the EMA 20 ({ema20}), with the EMA 9 turned up.'),
  ('STRAT_EMASTACK_BUY','ko','EMA 9({ema9})와 EMA 20({ema20}) 위에서 마감했고 EMA 9가 위로 돌아섰습니다.'),
  ('STRAT_EMASTACK_BUY','zh','收于 EMA 9（{ema9}）和 EMA 20（{ema20}）之上，且 EMA 9 已向上拐头。'),
  ('STRAT_EMASTACK_BUY','ru','Закрытие выше EMA 9 ({ema9}) и EMA 20 ({ema20}), EMA 9 развернулась вверх.'),
  ('STRAT_EMASTACK_BUY','ar','إغلاق فوق EMA 9 ({ema9}) وEMA 20 ({ema20})، مع اتجاه EMA 9 إلى الأعلى.'),
  ('STRAT_EMASTACK_SELL','en','Closed below the EMA 9 ({ema9}) and the EMA 20 ({ema20}), with the EMA 9 turned down.'),
  ('STRAT_EMASTACK_SELL','ko','EMA 9({ema9})와 EMA 20({ema20}) 아래에서 마감했고 EMA 9가 아래로 돌아섰습니다.'),
  ('STRAT_EMASTACK_SELL','zh','收于 EMA 9（{ema9}）和 EMA 20（{ema20}）之下，且 EMA 9 已向下拐头。'),
  ('STRAT_EMASTACK_SELL','ru','Закрытие ниже EMA 9 ({ema9}) и EMA 20 ({ema20}), EMA 9 развернулась вниз.'),
  ('STRAT_EMASTACK_SELL','ar','إغلاق تحت EMA 9 ({ema9}) وEMA 20 ({ema20})، مع اتجاه EMA 9 إلى الأسفل.'),
  ('STRAT_EMASTACK_WAIT','en','No new close beyond the EMA 9 and the EMA 20 with the EMA 9 turned the same way.'),
  ('STRAT_EMASTACK_WAIT','ko','EMA 9가 같은 방향으로 돌아선 상태에서 EMA 9와 EMA 20을 넘어선 새 종가가 없습니다.'),
  ('STRAT_EMASTACK_WAIT','zh','没有在 EMA 9 同向拐头的情况下，新的收盘越过 EMA 9 和 EMA 20。'),
  ('STRAT_EMASTACK_WAIT','ru','Нет нового закрытия за EMA 9 и EMA 20 с разворотом EMA 9 в ту же сторону.'),
  ('STRAT_EMASTACK_WAIT','ar','لا إغلاق جديد خارج EMA 9 وEMA 20 مع اتجاه EMA 9 في الاتجاه نفسه.'),
  ('STRAT_EMASTACK_WAIT_BULL','en','EMA 20, 50, 100 and the MA 200 are in bullish order. A Buy needs a close above the EMA 9 and the EMA 20 with the EMA 9 turned up.'),
  ('STRAT_EMASTACK_WAIT_BULL','ko','EMA 20, 50, 100과 MA 200이 상승 순서입니다. 매수 신호는 EMA 9가 위로 돌아선 상태에서 EMA 9와 EMA 20 위의 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BULL','zh','EMA 20、50、100 与 MA 200 呈多头排列。买入信号需要收于 EMA 9 和 EMA 20 之上，且 EMA 9 向上拐头。'),
  ('STRAT_EMASTACK_WAIT_BULL','ru','EMA 20, 50, 100 и MA 200 в бычьем порядке. Для покупки нужно закрытие выше EMA 9 и EMA 20 с разворотом EMA 9 вверх.'),
  ('STRAT_EMASTACK_WAIT_BULL','ar','EMA 20 و50 و100 وMA 200 في ترتيب صاعد. إشارة الشراء تحتاج إلى إغلاق فوق EMA 9 وEMA 20 مع اتجاه EMA 9 إلى الأعلى.'),
  ('STRAT_EMASTACK_WAIT_BEAR','en','EMA 20, 50, 100 and the MA 200 are in bearish order. A Sell needs a close below the EMA 9 and the EMA 20 with the EMA 9 turned down.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ko','EMA 20, 50, 100과 MA 200이 하락 순서입니다. 매도 신호는 EMA 9가 아래로 돌아선 상태에서 EMA 9와 EMA 20 아래의 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BEAR','zh','EMA 20、50、100 与 MA 200 呈空头排列。卖出信号需要收于 EMA 9 和 EMA 20 之下，且 EMA 9 向下拐头。'),
  ('STRAT_EMASTACK_WAIT_BEAR','ru','EMA 20, 50, 100 и MA 200 в медвежьем порядке. Для продажи нужно закрытие ниже EMA 9 и EMA 20 с разворотом EMA 9 вниз.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ar','EMA 20 و50 و100 وMA 200 في ترتيب هابط. إشارة البيع تحتاج إلى إغلاق تحت EMA 9 وEMA 20 مع اتجاه EMA 9 إلى الأسفل.'),
  ('STRAT_TIP_EMASTACK','en','Uses closing prices: the EMA 9 and 20 decide; the EMA 50, 100 and the MA 200 are drawn for the larger trend.'),
  ('STRAT_TIP_EMASTACK','ko','종가를 사용합니다: EMA 9와 20이 결정하고, EMA 50, 100과 MA 200은 큰 추세를 위해 표시됩니다.'),
  ('STRAT_TIP_EMASTACK','zh','使用收盘价：由 EMA 9 和 20 决定；EMA 50、100 与 MA 200 用于显示更大的趋势。'),
  ('STRAT_TIP_EMASTACK','ru','Использует цены закрытия: решают EMA 9 и 20; EMA 50, 100 и MA 200 отображаются для более крупного тренда.'),
  ('STRAT_TIP_EMASTACK','ar','يستخدم أسعار الإغلاق: يحدد EMA 9 و20؛ وتُعرض EMA 50 و100 وMA 200 للاتجاه الأكبر.'),
  ('ARENA_ANTICHOP_TIP','en','Only changes the EMA ribbon signal. Stricter: the close must also be beyond the EMA 50, with the EMA 9 beyond the EMA 20.'),
  ('ARENA_ANTICHOP_TIP','ko','EMA 리본 신호에만 적용됩니다. 더 엄격함: 종가가 EMA 50도 넘어야 하고, EMA 9가 EMA 20을 넘어 있어야 합니다.'),
  ('ARENA_ANTICHOP_TIP','zh','仅影响 EMA 均线带信号。更严格：收盘还须越过 EMA 50，且 EMA 9 位于 EMA 20 之外。'),
  ('ARENA_ANTICHOP_TIP','ru','Меняет только сигнал EMA-ленты. Строже: закрытие должно быть и за EMA 50, а EMA 9 за EMA 20.'),
  ('ARENA_ANTICHOP_TIP','ar','يغيّر إشارة شريط EMA فقط. أكثر صرامة: يجب أن يكون الإغلاق أيضًا خلف EMA 50، مع EMA 9 خلف EMA 20.'),
  ('ARENA_ANTICHOP_OFF_HINT','en','Signals on a close beyond EMA 9 and 20, with the EMA 9 turned that way'),
  ('ARENA_ANTICHOP_OFF_HINT','ko','EMA 9가 같은 방향으로 돌아선 상태에서 EMA 9와 20을 넘어선 종가에 신호'),
  ('ARENA_ANTICHOP_OFF_HINT','zh','收盘越过 EMA 9 和 20 且 EMA 9 同向拐头时发出信号'),
  ('ARENA_ANTICHOP_OFF_HINT','ru','Сигналы при закрытии за EMA 9 и 20 с разворотом EMA 9 в ту же сторону'),
  ('ARENA_ANTICHOP_OFF_HINT','ar','إشارات عند إغلاق خارج EMA 9 و20 مع اتجاه EMA 9 في الاتجاه نفسه'),
  ('FAQ_Q_BUYSELL_SIGNAL_A2','en','By default it''s the EMA ribbon rule: a Buy prints on the first candle that closes above the EMA 9 and the EMA 20 with the EMA 9 turned up (a Sell the mirror), with an entry, stop and target shown. No marker is printed when the price had already moved too far before it. If you pick another strategy in the Arena, the chart and the call box follow that strategy''s own rule instead. Telegram and push alerts always use the EMA ribbon rule, whatever strategy is picked. Extra indicators you add (RSI, MACD, etc.) are for your own reading and don''t change what triggers an alert.'),
  ('FAQ_Q_BUYSELL_SIGNAL_A2','ko','기본값은 EMA 리본 규칙입니다. EMA 9가 위로 돌아선 상태에서 EMA 9와 EMA 20 위에서 마감한 첫 캔들에 매수가 표시되고(매도는 그 반대), 진입, 손절, 목표가 함께 나옵니다. 그 전에 가격이 이미 너무 많이 움직였다면 표시가 나타나지 않습니다. 아레나에서 다른 전략을 고르면 차트와 콜 박스는 그 전략의 규칙을 따릅니다. 텔레그램과 푸시 알림은 어떤 전략을 골랐든 항상 EMA 리본 규칙을 사용합니다. 추가한 지표(RSI, MACD 등)는 직접 참고용이며 알림 조건을 바꾸지 않습니다.'),
  ('FAQ_Q_BUYSELL_SIGNAL_A2','zh','默认是 EMA 彩带规则：第一根收于 EMA 9 和 EMA 20 之上且 EMA 9 向上拐头的 K 线标出买入（卖出反之），同时显示入场、止损和目标。若此前价格已走得太远，则不显示标记。如果您在竞技场中选择了其他策略，图表和信号框会改用该策略自己的规则。无论选择哪种策略，Telegram 和推送提醒始终使用 EMA 彩带规则。您添加的额外指标（RSI、MACD 等）仅供自己参考，不会改变提醒的触发条件。'),
  ('FAQ_Q_BUYSELL_SIGNAL_A2','ru','По умолчанию это правило EMA-ленты: покупка ставится на первой свече, закрывшейся выше EMA 9 и EMA 20 с разворотом EMA 9 вверх (продажа зеркально), с входом, стопом и целью. Метка не ставится, если цена до неё уже ушла слишком далеко. Если вы выберете на Арене другую стратегию, график и блок прогноза будут следовать её собственному правилу. Оповещения в Telegram и push всегда используют правило EMA-ленты, какая бы стратегия ни была выбрана. Добавленные индикаторы (RSI, MACD и др.) нужны для вашего собственного анализа и не меняют условий оповещения.'),
  ('FAQ_Q_BUYSELL_SIGNAL_A2','ar','الافتراضي هو قاعدة شريط EMA: تظهر إشارة الشراء على أول شمعة تُغلق فوق EMA 9 وEMA 20 مع اتجاه EMA 9 إلى الأعلى (والبيع بالعكس)، مع الدخول ووقف الخسارة والهدف. لا تظهر العلامة إذا كان السعر قد تحرك كثيرًا قبلها. إذا اخترت استراتيجية أخرى في Arena، فإن الرسم البياني ومربع التوصية يتبعان قاعدة تلك الاستراتيجية. تنبيهات تيليجرام والإشعارات تستخدم دائمًا قاعدة شريط EMA مهما كانت الاستراتيجية المختارة. المؤشرات الإضافية (RSI وMACD وغيرها) لقراءتك الخاصة ولا تغيّر ما يطلق التنبيه.'),
  ('HELP_Q_READ_MARKER_A','en','By default it''s the EMA ribbon rule: a Buy prints on the first candle that closes above the EMA 9 and the EMA 20 with the EMA 9 turned up (a Sell the mirror), with an entry, stop and target shown. No marker is printed when the price had already moved too far before it. If you pick another strategy in the Arena, the chart and the call box follow that strategy''s own rule instead. Telegram and push alerts always use the EMA ribbon rule, whatever strategy is picked. Extra indicators you add (RSI, MACD, etc.) are for your own reading and don''t change what triggers an alert.'),
  ('HELP_Q_READ_MARKER_A','ko','기본값은 EMA 리본 규칙입니다. EMA 9가 위로 돌아선 상태에서 EMA 9와 EMA 20 위에서 마감한 첫 캔들에 매수가 표시되고(매도는 그 반대), 진입, 손절, 목표가 함께 나옵니다. 그 전에 가격이 이미 너무 많이 움직였다면 표시가 나타나지 않습니다. 아레나에서 다른 전략을 고르면 차트와 콜 박스는 그 전략의 규칙을 따릅니다. 텔레그램과 푸시 알림은 어떤 전략을 골랐든 항상 EMA 리본 규칙을 사용합니다. 추가한 지표(RSI, MACD 등)는 직접 참고용이며 알림 조건을 바꾸지 않습니다.'),
  ('HELP_Q_READ_MARKER_A','zh','默认是 EMA 彩带规则：第一根收于 EMA 9 和 EMA 20 之上且 EMA 9 向上拐头的 K 线标出买入（卖出反之），同时显示入场、止损和目标。若此前价格已走得太远，则不显示标记。如果您在竞技场中选择了其他策略，图表和信号框会改用该策略自己的规则。无论选择哪种策略，Telegram 和推送提醒始终使用 EMA 彩带规则。您添加的额外指标（RSI、MACD 等）仅供自己参考，不会改变提醒的触发条件。'),
  ('HELP_Q_READ_MARKER_A','ru','По умолчанию это правило EMA-ленты: покупка ставится на первой свече, закрывшейся выше EMA 9 и EMA 20 с разворотом EMA 9 вверх (продажа зеркально), с входом, стопом и целью. Метка не ставится, если цена до неё уже ушла слишком далеко. Если вы выберете на Арене другую стратегию, график и блок прогноза будут следовать её собственному правилу. Оповещения в Telegram и push всегда используют правило EMA-ленты, какая бы стратегия ни была выбрана. Добавленные индикаторы (RSI, MACD и др.) нужны для вашего собственного анализа и не меняют условий оповещения.'),
  ('HELP_Q_READ_MARKER_A','ar','الافتراضي هو قاعدة شريط EMA: تظهر إشارة الشراء على أول شمعة تُغلق فوق EMA 9 وEMA 20 مع اتجاه EMA 9 إلى الأعلى (والبيع بالعكس)، مع الدخول ووقف الخسارة والهدف. لا تظهر العلامة إذا كان السعر قد تحرك كثيرًا قبلها. إذا اخترت استراتيجية أخرى في Arena، فإن الرسم البياني ومربع التوصية يتبعان قاعدة تلك الاستراتيجية. تنبيهات تيليجرام والإشعارات تستخدم دائمًا قاعدة شريط EMA مهما كانت الاستراتيجية المختارة. المؤشرات الإضافية (RSI وMACD وغيرها) لقراءتك الخاصة ولا تغيّر ما يطلق التنبيه.'),
  ('FAQ_Q_BUYSELL_SIGNAL_A','en','It''s the EMA ribbon rule: a Buy prints on the first candle that closes above the EMA 9 and the EMA 20 with the EMA 9 turned up (a Sell the mirror), with an entry, stop and target shown. The same rule runs on the chart and in every alert. Extra indicators you add to the chart (RSI, MACD, etc.) are for your own reading and don''t change what triggers an alert.'),
  ('FAQ_Q_BUYSELL_SIGNAL_A','ko','EMA 리본 규칙입니다. EMA 9가 위로 돌아선 상태에서 EMA 9와 EMA 20 위에서 마감한 첫 캔들에 매수가 표시되고(매도는 그 반대), 진입가, 손절가, 목표가가 함께 표시됩니다. 차트와 모든 알림에서 동일한 규칙이 적용됩니다. 차트에 추가한 다른 지표(RSI, MACD 등)는 사용자가 참고용으로 보는 것일 뿐, 알림이 발생하는 기준을 바꾸지 않습니다.'),
  ('FAQ_Q_BUYSELL_SIGNAL_A','zh','这是 EMA 带规则：第一根收于 EMA 9 和 EMA 20 之上且 EMA 9 向上拐头的 K 线打印买入标记（卖出反之），同时显示入场价、止损和目标位。图表和每条提醒使用的是同一套规则。您在图表上额外添加的指标（RSI、MACD 等）仅供您自己参考，不会改变提醒的触发条件。'),
  ('FAQ_Q_BUYSELL_SIGNAL_A','ru','Это правило EMA-ленты: покупка ставится на первой свече, закрывшейся выше EMA 9 и EMA 20 с разворотом EMA 9 вверх (продажа зеркально), с точкой входа, стопом и целью. На графике и в каждом уведомлении действует одно и то же правило. Дополнительные индикаторы, которые вы добавляете на график (RSI, MACD и т.д.), нужны только для вашего собственного анализа и не влияют на то, что запускает уведомление.'),
  ('FAQ_Q_BUYSELL_SIGNAL_A','ar','إنها قاعدة شريط EMA: تظهر إشارة الشراء على أول شمعة تُغلق فوق EMA 9 وEMA 20 مع اتجاه EMA 9 إلى الأعلى (والبيع بالعكس)، مع عرض نقطة الدخول ووقف الخسارة والهدف. تُطبَّق نفس القاعدة على الرسم البياني وفي كل تنبيه. المؤشرات الإضافية التي تضيفها إلى الرسم البياني (RSI، MACD، إلخ) هي لقراءتك الخاصة فقط ولا تغيّر ما يُشغّل التنبيه.'),
  ('CHART_MARKERS_STRICT','en','Fewer, stricter signals is on: some Buy and Sell marks are not shown'),
  ('CHART_MARKERS_STRICT','ko','더 적고 엄격한 신호가 켜져 있어 일부 매수·매도 표시가 보이지 않습니다'),
  ('CHART_MARKERS_STRICT','zh','已开启“更少、更严格的信号”：部分买入和卖出标记未显示'),
  ('CHART_MARKERS_STRICT','ru','Включены более редкие и строгие сигналы: часть меток покупки и продажи не показана'),
  ('ARENA_STRATEGY_NOTE_AUTO_OTHER_TF','en','The last read is for {tf}. Run Quick Research on this timeframe and the read picks the strategy.'),
  ('ARENA_STRATEGY_NOTE_AUTO_OTHER_TF','ko','마지막 분석은 {tf} 기준입니다. 이 시간 프레임에서 퀵 리서치를 실행하면 분석이 전략을 고릅니다.'),
  ('ARENA_STRATEGY_NOTE_AUTO_OTHER_TF','zh','最近的解读针对 {tf}。在此周期运行快速研究后，由解读选择策略。'),
  ('ARENA_STRATEGY_NOTE_AUTO_OTHER_TF','ru','Последний разбор сделан для {tf}. Запустите быстрое исследование на этом таймфрейме, и разбор выберет стратегию.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
