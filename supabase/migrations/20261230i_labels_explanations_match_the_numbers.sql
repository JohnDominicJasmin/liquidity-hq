-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Explanations that say what each number is (PM 2026-12-30, next batch L): open interest and funding tips, the calendar's empty line, the liquidation map's level count and range hints, the feed tooltip, the net line's minutes, four alert settings, the correlation average. Upserts only. 88 rows.
-- New keys (no old value): LIQ_STAT_LEVELS_IN_RANGE, LIQ_DELTA_SUMMARY_MIN.
-- THE VALUES THESE ROWS REPLACE, to put back if needed (the same upsert with these values):
--   DASH_EDGE_OI1H_TIP en: (the old value holds a word these files may not carry; it is the value of this key in lib/labelDefaults.en.json at origin/dev)
--   DASH_EDGE_OI1H_TIP ko: 최근 1시간 동안 미결제 선물 총액의 변화. 상승은 신규 포지션, 하락은 포지션 청산을 뜻합니다.
--   DASH_EDGE_OI1H_TIP zh: 过去一小时未平仓期货总价值的变化。上升表示新仓位；下降表示平仓。
--   DASH_EDGE_OI1H_TIP ru: Изменение общей стоимости открытых фьючерсов за последний час. Рост — новые позиции; падение — закрытие.
--   DASH_EDGE_OI_TIP en: Open interest: total live futures contracts. Rising with price means new longs; falling means positions closing.
--   DASH_EDGE_OI_TIP ko: 미결제약정: 현재 유효한 선물 계약의 총량. 가격과 함께 상승하면 신규 롱, 하락하면 포지션 청산을 뜻합니다.
--   DASH_EDGE_OI_TIP zh: 未平仓合约：当前存续的期货合约总量。随价格上升表示新多头入场；下降表示仓位平仓。
--   DASH_EDGE_OI_TIP ru: Открытый интерес: общее число открытых фьючерсных контрактов. Рост вместе с ценой означает новые лонги; снижение — закрытие позиций.
--   FUNDING_TIP_HEAVY_POS en: Fee longs pay shorts every 8 hours. Strongly positive: longs are crowded.
--   FUNDING_TIP_HEAVY_POS ko: 롱이 숏에게 8시간마다 지불하는 수수료. 강한 양수: 롱이 쏠려 있습니다.
--   FUNDING_TIP_HEAVY_POS zh: 多头每8小时向空头支付的费用。强烈为正：多头拥挤。
--   FUNDING_TIP_HEAVY_POS ru: Комиссия, которую лонги платят шортам каждые 8 часов. Сильно положительная: лонги перегружены.
--   FUNDING_TIP_MILD_POS en: Fee longs pay shorts every 8 hours. Mildly positive: longs pay a little.
--   FUNDING_TIP_MILD_POS ko: 롱이 숏에게 8시간마다 지불하는 수수료. 약한 양수: 롱이 소액 지불합니다.
--   FUNDING_TIP_MILD_POS zh: 多头每8小时向空头支付的费用。小幅为正：多头支付少量费用。
--   FUNDING_TIP_MILD_POS ru: Комиссия, которую лонги платят шортам каждые 8 часов. Слабо положительная: лонги платят немного.
--   FUNDING_TIP_NEUTRAL en: Fee longs pay shorts every 8 hours. Near zero: no crowded side.
--   FUNDING_TIP_NEUTRAL ko: 롱이 숏에게 8시간마다 지불하는 수수료. 0 근처: 쏠린 쪽이 없습니다.
--   FUNDING_TIP_NEUTRAL zh: 多头每8小时向空头支付的费用。接近零：没有拥挤的一方。
--   FUNDING_TIP_NEUTRAL ru: Комиссия, которую лонги платят шортам каждые 8 часов. Около нуля: перекоса нет.
--   FUNDING_TIP_MILD_NEG en: Fee longs pay shorts every 8 hours. Mildly negative: shorts pay a little.
--   FUNDING_TIP_MILD_NEG ko: 롱이 숏에게 8시간마다 지불하는 수수료. 약한 음수: 숏이 소액 지불합니다.
--   FUNDING_TIP_MILD_NEG zh: 多头每8小时向空头支付的费用。小幅为负：空头支付少量费用。
--   FUNDING_TIP_MILD_NEG ru: Комиссия, которую лонги платят шортам каждые 8 часов. Слабо отрицательная: шорты платят немного.
--   FUNDING_TIP_HEAVY_NEG en: Fee longs pay shorts every 8 hours. Strongly negative: shorts are crowded.
--   FUNDING_TIP_HEAVY_NEG ko: 롱이 숏에게 8시간마다 지불하는 수수료. 강한 음수: 숏이 쏠려 있습니다.
--   FUNDING_TIP_HEAVY_NEG zh: 多头每8小时向空头支付的费用。强烈为负：空头拥挤。
--   FUNDING_TIP_HEAVY_NEG ru: Комиссия, которую лонги платят шортам каждые 8 часов. Сильно отрицательная: шорты перегружены.
--   COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP en: Fee longs pay shorts every 8 hours to hold perpetual futures. Positive means longs pay; negative means shorts pay.
--   COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP ko: 무기한 선물 보유를 위해 롱이 숏에게 8시간마다 내는 수수료. 양수는 롱이 지불, 음수는 숏이 지불.
--   COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP zh: 多头每8小时向空头支付、以持有永续合约的费用。为正表示多头付费；为负表示空头付费。
--   COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP ru: Комиссия, которую лонги платят шортам каждые 8 часов за удержание бессрочных фьючерсов. Положительный — платят лонги; отрицательный — платят шорты.
--   ECON_CALENDAR_WIDGET_NO_EVENTS en: No upcoming high-impact events
--   ECON_CALENDAR_WIDGET_NO_EVENTS ko: 예정된 고영향 이벤트 없음
--   ECON_CALENDAR_WIDGET_NO_EVENTS zh: 近期没有高影响力事件
--   ECON_CALENDAR_WIDGET_NO_EVENTS ru: Нет предстоящих событий с высоким влиянием
--   LIQ_RANGE_HINT_12H en: Short-term moves · showing clusters within ±5% of current price
--   LIQ_RANGE_HINT_12H ko: 단기 변동 · 현재가 ±5% 이내 클러스터 표시
--   LIQ_RANGE_HINT_12H zh: 短线波动 · 显示当前价格±5%范围内的清算集群
--   LIQ_RANGE_HINT_12H ru: Краткосрочные движения · кластеры в пределах ±5% от текущей цены
--   LIQ_RANGE_HINT_24H en: Day trade range · showing clusters within ±10% of current price
--   LIQ_RANGE_HINT_24H ko: 데이 트레이딩 범위 · 현재가 ±10% 이내 클러스터 표시
--   LIQ_RANGE_HINT_24H zh: 日内交易区间 · 显示当前价格±10%范围内的清算集群
--   LIQ_RANGE_HINT_24H ru: Диапазон дневной торговли · кластеры в пределах ±10% от текущей цены
--   LIQ_RANGE_HINT_48H en: 2-day swing range · showing clusters within ±13% of current price
--   LIQ_RANGE_HINT_48H ko: 2일 스윙 범위 · 현재가 ±13% 이내 클러스터 표시
--   LIQ_RANGE_HINT_48H zh: 两日波段区间 · 显示当前价格±13%范围内的清算集群
--   LIQ_RANGE_HINT_48H ru: Диапазон 2-дневного свинга · кластеры в пределах ±13% от текущей цены
--   LIQ_RANGE_HINT_3D en: Multi-day swing range · showing clusters within ±25% of current price
--   LIQ_RANGE_HINT_3D ko: 멀티데이 스윙 범위 · 현재가 ±25% 이내 클러스터 표시
--   LIQ_RANGE_HINT_3D zh: 多日波段区间 · 显示当前价格±25%范围内的清算集群
--   LIQ_RANGE_HINT_3D ru: Диапазон многодневного свинга · кластеры в пределах ±25% от текущей цены
--   LIQ_RANGE_HINT_1W en: Full week range · showing all clusters within ±50% of current price
--   LIQ_RANGE_HINT_1W ko: 주간 전체 범위 · 현재가 ±50% 이내 모든 클러스터 표시
--   LIQ_RANGE_HINT_1W zh: 完整一周区间 · 显示当前价格±50%范围内的所有清算集群
--   LIQ_RANGE_HINT_1W ru: Диапазон за всю неделю · все кластеры в пределах ±50% от текущей цены
--   LIQ_FEED_TOOLTIP en: Live forced closes over $10K on Binance and Bybit. Same-side bursts are called a cascade.
--   LIQ_FEED_TOOLTIP ko: Binance와 Bybit에서 $10K를 초과한 강제 청산을 실시간으로 표시. 같은 방향의 연속 청산을 캐스케이드라고 합니다.
--   LIQ_FEED_TOOLTIP zh: Binance 和 Bybit 上超过 $10K 的强制平仓，实时显示。同向的连续爆仓称为连环清算（cascade）。
--   LIQ_FEED_TOOLTIP ru: Принудительные закрытия свыше $10K на Binance и Bybit в реальном времени. Серии в одну сторону называют каскадом.
--   ALERTS_RAPID_MOVES_DESC2 en: Price moves of 5% in 1 hour, 10% in 4 hours or 4% in 5 minutes. Repeats wait 30 minutes to 4 hours.
--   ALERTS_RAPID_MOVES_DESC2 ko: 1시간 5%, 4시간 10% 또는 5분 4% 가격 변동. 반복 알림은 30분에서 4시간 대기합니다.
--   ALERTS_RAPID_MOVES_DESC2 zh: 1 小时涨跌 5%、4 小时 10% 或 5 分钟 4%。重复提醒需等待 30 分钟至 4 小时。
--   ALERTS_RAPID_MOVES_DESC2 ru: Движение цены на 5% за 1 час, 10% за 4 часа или 4% за 5 минут. Повторы ждут от 30 минут до 4 часов.
--   ALERTS_OI_SPIKE_DESC2 en: Open interest jumps: new positions are being opened quickly. At most once every 2 hours.
--   ALERTS_OI_SPIKE_DESC2 ko: 미결제약정이 급증: 새 포지션이 빠르게 열리고 있습니다. 최대 2시간에 한 번.
--   ALERTS_OI_SPIKE_DESC2 zh: 未平仓合约激增：新仓位正在快速开立。最多每 2 小时一次。
--   ALERTS_OI_SPIKE_DESC2 ru: Открытый интерес резко вырос: быстро открываются новые позиции. Не чаще раза в 2 часа.
--   ALERTS_FEAR_GREED_DESC2 en: Fear & Greed at 15 or below (extreme fear) or at 85 or above (extreme greed). At most once every 23 hours.
--   ALERTS_FEAR_GREED_DESC2 ko: 공포·탐욕 지수가 15 이하(극단적 공포) 또는 85 이상(극단적 탐욕). 최대 23시간에 한 번.
--   ALERTS_FEAR_GREED_DESC2 zh: 恐惧与贪婪指数在 15 以下（极度恐惧）或 85 以上（极度贪婪）。最多每 23 小时一次。
--   ALERTS_FEAR_GREED_DESC2 ru: Индекс страха и жадности 15 и ниже (крайний страх) или 85 и выше (крайняя жадность). Не чаще раза в 23 часа.
--   ALERTS_HINT_BODY en: Set price, RSI, whale and OI alerts per coin. Telegram or push; toggle each.
--   ALERTS_HINT_BODY ko: 코인별로 가격, RSI, 고래, OI 알림을 설정하세요. Telegram 또는 푸시, 항목별 토글.
--   ALERTS_HINT_BODY zh: 按币种设置价格、RSI、巨鲸和 OI 提醒。Telegram 或推送，可逐项开关。
--   ALERTS_HINT_BODY ru: Настройте алерты по цене, RSI, китам и OI для каждой монеты. Telegram или push; каждый включается отдельно.
--   CORR_SAY_AVG en: Average {avg}, where 1 is the same move.
--   CORR_SAY_AVG ko: 평균 {avg}, 1은 똑같이 움직였다는 뜻입니다.
--   CORR_SAY_AVG zh: 平均 {avg}，1 表示走势完全相同。
--   CORR_SAY_AVG ru: В среднем {avg}; 1 означает одинаковое движение.
-- md5 of each value:
--   LIQ_STAT_LEVELS_IN_RANGE en 70408b06abe52cc0ffa30d1ec6c8a056
--   LIQ_STAT_LEVELS_IN_RANGE ko 7b456fe29e9cb1e04b7a0a04fe789d24
--   LIQ_STAT_LEVELS_IN_RANGE zh 9ee2c9138ddab45228637c9e30a64c7e
--   LIQ_STAT_LEVELS_IN_RANGE ru 13717666f588372baf0dff5aa5d42a03
--   LIQ_DELTA_SUMMARY_MIN en be4903e0a2e9006211e4d16b023e7628
--   LIQ_DELTA_SUMMARY_MIN ko f9862179dc5dc406f4d6aa305f87ddc1
--   LIQ_DELTA_SUMMARY_MIN zh 2da8951d5ed92bb361ba30ca8c88cb6e
--   LIQ_DELTA_SUMMARY_MIN ru 6992c7b91b7be60b6539579c627574ec
--   DASH_EDGE_OI1H_TIP en 055466dcc6595c4a9a0739f190258a62
--   DASH_EDGE_OI1H_TIP ko b484436ef98dce1095601d1553fec008
--   DASH_EDGE_OI1H_TIP zh 5e1f7e6cedebb65329b4f0b3000e1591
--   DASH_EDGE_OI1H_TIP ru fd4155f5a98147c018d884d00b9d5da5
--   DASH_EDGE_OI_TIP en 3623661b764a8133c63f8d7a6ce4b5a5
--   DASH_EDGE_OI_TIP ko 36e449b0c913b5a0d5cd648b15fc8542
--   DASH_EDGE_OI_TIP zh be30c80cbee279d77a348e1a7ebb0d1c
--   DASH_EDGE_OI_TIP ru 20c96c78747cd82954cf0a5bedc90303
--   FUNDING_TIP_HEAVY_POS en 9bd00d2a1d6922153f7a0c05fb537241
--   FUNDING_TIP_HEAVY_POS ko 08f3f455e557eb01a0079d9870ca2acd
--   FUNDING_TIP_HEAVY_POS zh 0f38f39450b30ecc76ff5b9bd4043979
--   FUNDING_TIP_HEAVY_POS ru 5c429134096d72ffee6cbc05a961a22b
--   FUNDING_TIP_MILD_POS en 0246a6b5819c55d9f61a631d4c5af48e
--   FUNDING_TIP_MILD_POS ko e5012052979ed2253a432052f7457d52
--   FUNDING_TIP_MILD_POS zh f0ce84ef18df959e1906c9a7d791fa42
--   FUNDING_TIP_MILD_POS ru d589a25dcf1f441d13da8e0e119377f5
--   FUNDING_TIP_NEUTRAL en 497499acde7cec3eae86a8b9e33f4ca5
--   FUNDING_TIP_NEUTRAL ko 5f8f6673ffce7b80fd7c990ba06fd0b5
--   FUNDING_TIP_NEUTRAL zh cc053ef682872c4188281660076a4eed
--   FUNDING_TIP_NEUTRAL ru 0105e7ea053b7f2232824b86496bd623
--   FUNDING_TIP_MILD_NEG en 9aa3c270b2b0d00fffdb8b6c67e38e72
--   FUNDING_TIP_MILD_NEG ko db747548a323dcb02684a43aa0a6038b
--   FUNDING_TIP_MILD_NEG zh 770dd5ecd92f6fed3b14223219c800ea
--   FUNDING_TIP_MILD_NEG ru d1f86415cb7945a3e0e6ec079e02fa80
--   FUNDING_TIP_HEAVY_NEG en 4c2328475ab728835c7b2852fe0ac6a5
--   FUNDING_TIP_HEAVY_NEG ko 66fc9ad8edde6ca8eb65d8769d860867
--   FUNDING_TIP_HEAVY_NEG zh effd78134e0c2aef533b83fcb9ca1ee6
--   FUNDING_TIP_HEAVY_NEG ru 2226cc0b16ce92b20bd5eb23bb9e73b6
--   COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP en 8edeb34a58682e7a210af56e0e79dcfd
--   COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP ko 9e495851fb651f1b3917c7c089c72348
--   COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP zh dca735238f332c330a72cdb0d6266fb0
--   COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP ru 164d68ccf49650561fd426409b2428f4
--   ECON_CALENDAR_WIDGET_NO_EVENTS en 8cc5901dd4637482612374210742e4b1
--   ECON_CALENDAR_WIDGET_NO_EVENTS ko 5b6a6995b02319d75563a435ab2489ab
--   ECON_CALENDAR_WIDGET_NO_EVENTS zh 09642dc91dec0c50db3013c8873c8787
--   ECON_CALENDAR_WIDGET_NO_EVENTS ru 1df5947fe04278e1363d4290d08c0352
--   LIQ_RANGE_HINT_12H en a1ba2a944bb394ef63f7cf6a172f328f
--   LIQ_RANGE_HINT_12H ko be544668599d56cf06784275d7f66082
--   LIQ_RANGE_HINT_12H zh 3af70bde8c35275701ef0610b2607993
--   LIQ_RANGE_HINT_12H ru 44ddc3f200270def99e324972609a7c9
--   LIQ_RANGE_HINT_24H en 1c29b861ca22baf17082c1d3cb11aa56
--   LIQ_RANGE_HINT_24H ko 5b1e89f6055c50b5fdda8ed33ac3e92f
--   LIQ_RANGE_HINT_24H zh 21544cd29646ffd7afea7592dee1a406
--   LIQ_RANGE_HINT_24H ru 6eee61afc5d76e1868b953a2772f31e9
--   LIQ_RANGE_HINT_48H en b31911484e225c818eb3fddf6ea126e3
--   LIQ_RANGE_HINT_48H ko 784b0a7b2b2f354550b44ae4fd0a44e7
--   LIQ_RANGE_HINT_48H zh d2b29402d7ff58a5db98363ee16b0ffb
--   LIQ_RANGE_HINT_48H ru d02bd5a06d436f0ddc8aafa900cf739a
--   LIQ_RANGE_HINT_3D en 6e3d843e04dc9d34f5205c7273473ef1
--   LIQ_RANGE_HINT_3D ko 1c97ecf400be64debc8a69e3c17a0071
--   LIQ_RANGE_HINT_3D zh 22475c74e141235fb29a2e777d2d6c0d
--   LIQ_RANGE_HINT_3D ru eb65667ee8cb9fcc16b0e68aabf26306
--   LIQ_RANGE_HINT_1W en e2d922984f00605f188a6802cc01eac2
--   LIQ_RANGE_HINT_1W ko d0b03e588747ae45d0ba1d48390cf5a2
--   LIQ_RANGE_HINT_1W zh f74c3fd17a243fc91039b2caafd549bb
--   LIQ_RANGE_HINT_1W ru 7200c77b729256571107525b35b737a1
--   LIQ_FEED_TOOLTIP en 6b2cf190d21766cf84d86710a1090a05
--   LIQ_FEED_TOOLTIP ko 1c8512b04bfb836793d7a9131f8aecc9
--   LIQ_FEED_TOOLTIP zh 13c8f37e815fae6cb1f0360252266dfd
--   LIQ_FEED_TOOLTIP ru 8ef94c242f9d10e7323145b6001df703
--   ALERTS_RAPID_MOVES_DESC2 en a31ac5c39676b8e11def994c5cccf1e7
--   ALERTS_RAPID_MOVES_DESC2 ko 2de0992e63fc9056889af913910e50d2
--   ALERTS_RAPID_MOVES_DESC2 zh 11cf5427303aeb152e47b174c347eeb5
--   ALERTS_RAPID_MOVES_DESC2 ru 6388a0aeeea22a0e1db0ef7d31bb8665
--   ALERTS_OI_SPIKE_DESC2 en f787b86544240f6c7ed231b6f1d3a68a
--   ALERTS_OI_SPIKE_DESC2 ko 24f097ffc08ffc12c5b2b5498fb0b611
--   ALERTS_OI_SPIKE_DESC2 zh 7741acf80e4688606f88333388d8ca44
--   ALERTS_OI_SPIKE_DESC2 ru 79c890da65076acadcd15318f47947df
--   ALERTS_FEAR_GREED_DESC2 en 006160177603ef277fde29fc27359fbf
--   ALERTS_FEAR_GREED_DESC2 ko a393999b2a6e0b4fe063da9aa931bca1
--   ALERTS_FEAR_GREED_DESC2 zh 7aa3da80a98ce5dc309a469f8b0a34ff
--   ALERTS_FEAR_GREED_DESC2 ru 00db0e89a7ff41c7442a07ccbdbdfec8
--   ALERTS_HINT_BODY en 7233849c63f7de089b4621f1abcde642
--   ALERTS_HINT_BODY ko 8936fc07872375005f2b28ae677efd14
--   ALERTS_HINT_BODY zh b33e106c32321331144c06d1cfd2e954
--   ALERTS_HINT_BODY ru 03739287bc0962a93123eb859eb3f0bc
--   CORR_SAY_AVG en 8558534d1502d88876a5287217ea47f1
--   CORR_SAY_AVG ko bf4b9a212f72bf178efecc28751b7560
--   CORR_SAY_AVG zh 85c982e16b5cbe5a59721f0325e3fe70
--   CORR_SAY_AVG ru e4d88d0097a6fca1338b1623ce10a1ca

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('LIQ_STAT_LEVELS_IN_RANGE','en','{count} of {total} leverage levels in range'),
  ('LIQ_STAT_LEVELS_IN_RANGE','ko','레버리지 레벨 {total}개 중 {count}개가 범위 안'),
  ('LIQ_STAT_LEVELS_IN_RANGE','zh','{total} 个杠杆档位中有 {count} 个在范围内'),
  ('LIQ_STAT_LEVELS_IN_RANGE','ru','{count} из {total} уровней плеча в диапазоне'),
  ('LIQ_DELTA_SUMMARY_MIN','en','{netText} in the last {n} min - Longs {longUsd} · Shorts {shortUsd}'),
  ('LIQ_DELTA_SUMMARY_MIN','ko','최근 {n}분간 {netText} - 롱 {longUsd} · 숏 {shortUsd}'),
  ('LIQ_DELTA_SUMMARY_MIN','zh','过去{n}分钟{netText} - 多头 {longUsd} · 空头 {shortUsd}'),
  ('LIQ_DELTA_SUMMARY_MIN','ru','{netText} за последние {n} мин - Лонги {longUsd} · Шорты {shortUsd}'),
  ('DASH_EDGE_OI1H_TIP','en','Change in open futures contracts over the last hour, on one exchange. Rise means new positions; fall means closing.'),
  ('DASH_EDGE_OI1H_TIP','ko','최근 1시간 동안 한 거래소의 미결제 선물 계약 수 변화. 상승은 신규 포지션, 하락은 포지션 청산을 뜻합니다.'),
  ('DASH_EDGE_OI1H_TIP','zh','过去一小时内单一交易所未平仓期货合约数量的变化。上升表示新仓位；下降表示平仓。'),
  ('DASH_EDGE_OI1H_TIP','ru','Изменение числа открытых фьючерсных контрактов за последний час на одной бирже. Рост: новые позиции; падение: закрытие.'),
  ('DASH_EDGE_OI_TIP','en','Open interest: futures contracts still open, on one exchange. Rising with price means new longs; falling means positions closing.'),
  ('DASH_EDGE_OI_TIP','ko','미결제약정: 한 거래소에서 아직 열려 있는 선물 계약. 가격과 함께 상승하면 신규 롱, 하락하면 포지션 청산을 뜻합니다.'),
  ('DASH_EDGE_OI_TIP','zh','未平仓合约：单一交易所中仍未平仓的期货合约。随价格上升表示新多头入场；下降表示仓位平仓。'),
  ('DASH_EDGE_OI_TIP','ru','Открытый интерес: фьючерсные контракты, которые ещё открыты, на одной бирже. Рост вместе с ценой означает новые лонги; снижение означает закрытие позиций.'),
  ('FUNDING_TIP_HEAVY_POS','en','Fee between longs and shorts, shown per 8 hours. Strongly positive: longs are crowded.'),
  ('FUNDING_TIP_HEAVY_POS','ko','롱과 숏 사이의 수수료, 8시간 기준으로 표시. 강한 양수: 롱이 쏠려 있습니다.'),
  ('FUNDING_TIP_HEAVY_POS','zh','多空之间的费用，按每 8 小时显示。强烈为正：多头拥挤。'),
  ('FUNDING_TIP_HEAVY_POS','ru','Комиссия между лонгами и шортами, показана за 8 часов. Сильно положительная: лонги перегружены.'),
  ('FUNDING_TIP_MILD_POS','en','Fee between longs and shorts, shown per 8 hours. Mildly positive: longs pay a little.'),
  ('FUNDING_TIP_MILD_POS','ko','롱과 숏 사이의 수수료, 8시간 기준으로 표시. 약한 양수: 롱이 소액 지불합니다.'),
  ('FUNDING_TIP_MILD_POS','zh','多空之间的费用，按每 8 小时显示。小幅为正：多头支付少量费用。'),
  ('FUNDING_TIP_MILD_POS','ru','Комиссия между лонгами и шортами, показана за 8 часов. Слабо положительная: лонги платят немного.'),
  ('FUNDING_TIP_NEUTRAL','en','Fee between longs and shorts, shown per 8 hours. Near zero: no crowded side.'),
  ('FUNDING_TIP_NEUTRAL','ko','롱과 숏 사이의 수수료, 8시간 기준으로 표시. 0 근처: 쏠린 쪽이 없습니다.'),
  ('FUNDING_TIP_NEUTRAL','zh','多空之间的费用，按每 8 小时显示。接近零：没有拥挤的一方。'),
  ('FUNDING_TIP_NEUTRAL','ru','Комиссия между лонгами и шортами, показана за 8 часов. Около нуля: перекоса нет.'),
  ('FUNDING_TIP_MILD_NEG','en','Fee between longs and shorts, shown per 8 hours. Mildly negative: shorts pay a little.'),
  ('FUNDING_TIP_MILD_NEG','ko','롱과 숏 사이의 수수료, 8시간 기준으로 표시. 약한 음수: 숏이 소액 지불합니다.'),
  ('FUNDING_TIP_MILD_NEG','zh','多空之间的费用，按每 8 小时显示。小幅为负：空头支付少量费用。'),
  ('FUNDING_TIP_MILD_NEG','ru','Комиссия между лонгами и шортами, показана за 8 часов. Слабо отрицательная: шорты платят немного.'),
  ('FUNDING_TIP_HEAVY_NEG','en','Fee between longs and shorts, shown per 8 hours. Strongly negative: shorts are crowded.'),
  ('FUNDING_TIP_HEAVY_NEG','ko','롱과 숏 사이의 수수료, 8시간 기준으로 표시. 강한 음수: 숏이 쏠려 있습니다.'),
  ('FUNDING_TIP_HEAVY_NEG','zh','多空之间的费用，按每 8 小时显示。强烈为负：空头拥挤。'),
  ('FUNDING_TIP_HEAVY_NEG','ru','Комиссия между лонгами и шортами, показана за 8 часов. Сильно отрицательная: шорты перегружены.'),
  ('COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP','en','Fee between longs and shorts, shown per 8 hours. Positive means longs pay; negative means shorts pay.'),
  ('COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP','ko','롱과 숏 사이의 수수료, 8시간 기준으로 표시. 양수는 롱이 지불, 음수는 숏이 지불.'),
  ('COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP','zh','多空之间的费用，按每 8 小时显示。为正表示多头付费；为负表示空头付费。'),
  ('COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP','ru','Комиссия между лонгами и шортами, показана за 8 часов. Положительная: платят лонги; отрицательная: платят шорты.'),
  ('ECON_CALENDAR_WIDGET_NO_EVENTS','en','No upcoming events'),
  ('ECON_CALENDAR_WIDGET_NO_EVENTS','ko','예정된 이벤트 없음'),
  ('ECON_CALENDAR_WIDGET_NO_EVENTS','zh','近期没有事件'),
  ('ECON_CALENDAR_WIDGET_NO_EVENTS','ru','Нет предстоящих событий'),
  ('LIQ_RANGE_HINT_12H','en','Short-term moves · showing levels within ±5% of current price'),
  ('LIQ_RANGE_HINT_12H','ko','단기 변동 · 현재가 ±5% 이내 레벨 표시'),
  ('LIQ_RANGE_HINT_12H','zh','短线波动 · 显示当前价格±5%范围内的价位'),
  ('LIQ_RANGE_HINT_12H','ru','Краткосрочные движения · уровни в пределах ±5% от текущей цены'),
  ('LIQ_RANGE_HINT_24H','en','Day trade range · showing levels within ±10% of current price'),
  ('LIQ_RANGE_HINT_24H','ko','데이 트레이딩 범위 · 현재가 ±10% 이내 레벨 표시'),
  ('LIQ_RANGE_HINT_24H','zh','日内交易区间 · 显示当前价格±10%范围内的价位'),
  ('LIQ_RANGE_HINT_24H','ru','Диапазон дневной торговли · уровни в пределах ±10% от текущей цены'),
  ('LIQ_RANGE_HINT_48H','en','2-day swing range · showing levels within ±13% of current price'),
  ('LIQ_RANGE_HINT_48H','ko','2일 스윙 범위 · 현재가 ±13% 이내 레벨 표시'),
  ('LIQ_RANGE_HINT_48H','zh','两日波段区间 · 显示当前价格±13%范围内的价位'),
  ('LIQ_RANGE_HINT_48H','ru','Диапазон 2-дневного свинга · уровни в пределах ±13% от текущей цены'),
  ('LIQ_RANGE_HINT_3D','en','Multi-day swing range · showing levels within ±25% of current price'),
  ('LIQ_RANGE_HINT_3D','ko','멀티데이 스윙 범위 · 현재가 ±25% 이내 레벨 표시'),
  ('LIQ_RANGE_HINT_3D','zh','多日波段区间 · 显示当前价格±25%范围内的价位'),
  ('LIQ_RANGE_HINT_3D','ru','Диапазон многодневного свинга · уровни в пределах ±25% от текущей цены'),
  ('LIQ_RANGE_HINT_1W','en','Full week range · showing all levels within ±50% of current price'),
  ('LIQ_RANGE_HINT_1W','ko','주간 전체 범위 · 현재가 ±50% 이내 모든 레벨 표시'),
  ('LIQ_RANGE_HINT_1W','zh','完整一周区间 · 显示当前价格±50%范围内的所有价位'),
  ('LIQ_RANGE_HINT_1W','ru','Диапазон за всю неделю · все уровни в пределах ±50% от текущей цены'),
  ('LIQ_FEED_TOOLTIP','en','Live forced closes over $10K on Binance and Bybit. $3M or more within 30 seconds is called a cascade.'),
  ('LIQ_FEED_TOOLTIP','ko','Binance와 Bybit에서 $10K를 초과한 강제 청산을 실시간으로 표시. 30초 안에 $3M 이상이면 캐스케이드라고 합니다.'),
  ('LIQ_FEED_TOOLTIP','zh','Binance 和 Bybit 上超过 $10K 的强制平仓，实时显示。30 秒内达到 $3M 或以上称为连环清算（cascade）。'),
  ('LIQ_FEED_TOOLTIP','ru','Принудительные закрытия свыше $10K на Binance и Bybit в реальном времени. $3M и больше за 30 секунд называют каскадом.'),
  ('ALERTS_RAPID_MOVES_DESC2','en','Price moves of 5% within the current hour, 10% within the current 4 hours or 4% within the current 5 minutes. Repeats wait 30 minutes to 4 hours.'),
  ('ALERTS_RAPID_MOVES_DESC2','ko','현재 1시간 안에 5%, 현재 4시간 안에 10% 또는 현재 5분 안에 4% 가격 변동. 반복 알림은 30분에서 4시간 대기합니다.'),
  ('ALERTS_RAPID_MOVES_DESC2','zh','当前 1 小时内涨跌 5%、当前 4 小时内 10% 或当前 5 分钟内 4%。重复提醒需等待 30 分钟至 4 小时。'),
  ('ALERTS_RAPID_MOVES_DESC2','ru','Движение цены на 5% в пределах текущего часа, 10% в пределах текущих 4 часов или 4% в пределах текущих 5 минут. Повторы ждут от 30 минут до 4 часов.'),
  ('ALERTS_OI_SPIKE_DESC2','en','Open interest rises or falls sharply within an hour: positions are being opened or closed quickly. At most once every 2 hours.'),
  ('ALERTS_OI_SPIKE_DESC2','ko','미결제약정이 1시간 안에 급증하거나 급감: 포지션이 빠르게 열리거나 닫히고 있습니다. 최대 2시간에 한 번.'),
  ('ALERTS_OI_SPIKE_DESC2','zh','未平仓合约在一小时内急剧上升或下降：仓位正在快速开立或平仓。最多每 2 小时一次。'),
  ('ALERTS_OI_SPIKE_DESC2','ru','Открытый интерес резко растёт или падает в течение часа: позиции быстро открываются или закрываются. Не чаще раза в 2 часа.'),
  ('ALERTS_FEAR_GREED_DESC2','en','Fear & Greed reaches your levels from Settings (15 and 85 unless you change them). At most once every 23 hours.'),
  ('ALERTS_FEAR_GREED_DESC2','ko','공포·탐욕 지수가 설정의 내 기준에 도달 (변경하지 않으면 15와 85). 최대 23시간에 한 번.'),
  ('ALERTS_FEAR_GREED_DESC2','zh','恐惧与贪婪指数达到你在设置中的水平（未更改时为 15 和 85）。最多每 23 小时一次。'),
  ('ALERTS_FEAR_GREED_DESC2','ru','Индекс страха и жадности достигает ваших уровней из настроек (15 и 85, если вы их не меняли). Не чаще раза в 23 часа.'),
  ('ALERTS_HINT_BODY','en','Choose your coins and switch on the alerts you want, by Telegram or push. Price alerts are set per coin.'),
  ('ALERTS_HINT_BODY','ko','코인을 고르고 원하는 알림을 켜세요. Telegram 또는 푸시로 받습니다. 가격 알림은 코인별로 설정합니다.'),
  ('ALERTS_HINT_BODY','zh','选择你的币种并开启想要的提醒，通过 Telegram 或推送接收。价格提醒按币种设置。'),
  ('ALERTS_HINT_BODY','ru','Выберите монеты и включите нужные алерты, через Telegram или push. Ценовые алерты задаются для каждой монеты.'),
  ('CORR_SAY_AVG','en','Average {avg}, where 1 means always in step.'),
  ('CORR_SAY_AVG','ko','평균 {avg}, 1은 항상 같은 흐름으로 움직였다는 뜻입니다.'),
  ('CORR_SAY_AVG','zh','平均 {avg}，1 表示始终同步。'),
  ('CORR_SAY_AVG','ru','В среднем {avg}; 1 означает, что всегда синхронно.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('LIQ_STAT_LEVELS_IN_RANGE','en','{count} of {total} leverage levels in range'),
  ('LIQ_STAT_LEVELS_IN_RANGE','ko','레버리지 레벨 {total}개 중 {count}개가 범위 안'),
  ('LIQ_STAT_LEVELS_IN_RANGE','zh','{total} 个杠杆档位中有 {count} 个在范围内'),
  ('LIQ_STAT_LEVELS_IN_RANGE','ru','{count} из {total} уровней плеча в диапазоне'),
  ('LIQ_DELTA_SUMMARY_MIN','en','{netText} in the last {n} min - Longs {longUsd} · Shorts {shortUsd}'),
  ('LIQ_DELTA_SUMMARY_MIN','ko','최근 {n}분간 {netText} - 롱 {longUsd} · 숏 {shortUsd}'),
  ('LIQ_DELTA_SUMMARY_MIN','zh','过去{n}分钟{netText} - 多头 {longUsd} · 空头 {shortUsd}'),
  ('LIQ_DELTA_SUMMARY_MIN','ru','{netText} за последние {n} мин - Лонги {longUsd} · Шорты {shortUsd}'),
  ('DASH_EDGE_OI1H_TIP','en','Change in open futures contracts over the last hour, on one exchange. Rise means new positions; fall means closing.'),
  ('DASH_EDGE_OI1H_TIP','ko','최근 1시간 동안 한 거래소의 미결제 선물 계약 수 변화. 상승은 신규 포지션, 하락은 포지션 청산을 뜻합니다.'),
  ('DASH_EDGE_OI1H_TIP','zh','过去一小时内单一交易所未平仓期货合约数量的变化。上升表示新仓位；下降表示平仓。'),
  ('DASH_EDGE_OI1H_TIP','ru','Изменение числа открытых фьючерсных контрактов за последний час на одной бирже. Рост: новые позиции; падение: закрытие.'),
  ('DASH_EDGE_OI_TIP','en','Open interest: futures contracts still open, on one exchange. Rising with price means new longs; falling means positions closing.'),
  ('DASH_EDGE_OI_TIP','ko','미결제약정: 한 거래소에서 아직 열려 있는 선물 계약. 가격과 함께 상승하면 신규 롱, 하락하면 포지션 청산을 뜻합니다.'),
  ('DASH_EDGE_OI_TIP','zh','未平仓合约：单一交易所中仍未平仓的期货合约。随价格上升表示新多头入场；下降表示仓位平仓。'),
  ('DASH_EDGE_OI_TIP','ru','Открытый интерес: фьючерсные контракты, которые ещё открыты, на одной бирже. Рост вместе с ценой означает новые лонги; снижение означает закрытие позиций.'),
  ('FUNDING_TIP_HEAVY_POS','en','Fee between longs and shorts, shown per 8 hours. Strongly positive: longs are crowded.'),
  ('FUNDING_TIP_HEAVY_POS','ko','롱과 숏 사이의 수수료, 8시간 기준으로 표시. 강한 양수: 롱이 쏠려 있습니다.'),
  ('FUNDING_TIP_HEAVY_POS','zh','多空之间的费用，按每 8 小时显示。强烈为正：多头拥挤。'),
  ('FUNDING_TIP_HEAVY_POS','ru','Комиссия между лонгами и шортами, показана за 8 часов. Сильно положительная: лонги перегружены.'),
  ('FUNDING_TIP_MILD_POS','en','Fee between longs and shorts, shown per 8 hours. Mildly positive: longs pay a little.'),
  ('FUNDING_TIP_MILD_POS','ko','롱과 숏 사이의 수수료, 8시간 기준으로 표시. 약한 양수: 롱이 소액 지불합니다.'),
  ('FUNDING_TIP_MILD_POS','zh','多空之间的费用，按每 8 小时显示。小幅为正：多头支付少量费用。'),
  ('FUNDING_TIP_MILD_POS','ru','Комиссия между лонгами и шортами, показана за 8 часов. Слабо положительная: лонги платят немного.'),
  ('FUNDING_TIP_NEUTRAL','en','Fee between longs and shorts, shown per 8 hours. Near zero: no crowded side.'),
  ('FUNDING_TIP_NEUTRAL','ko','롱과 숏 사이의 수수료, 8시간 기준으로 표시. 0 근처: 쏠린 쪽이 없습니다.'),
  ('FUNDING_TIP_NEUTRAL','zh','多空之间的费用，按每 8 小时显示。接近零：没有拥挤的一方。'),
  ('FUNDING_TIP_NEUTRAL','ru','Комиссия между лонгами и шортами, показана за 8 часов. Около нуля: перекоса нет.'),
  ('FUNDING_TIP_MILD_NEG','en','Fee between longs and shorts, shown per 8 hours. Mildly negative: shorts pay a little.'),
  ('FUNDING_TIP_MILD_NEG','ko','롱과 숏 사이의 수수료, 8시간 기준으로 표시. 약한 음수: 숏이 소액 지불합니다.'),
  ('FUNDING_TIP_MILD_NEG','zh','多空之间的费用，按每 8 小时显示。小幅为负：空头支付少量费用。'),
  ('FUNDING_TIP_MILD_NEG','ru','Комиссия между лонгами и шортами, показана за 8 часов. Слабо отрицательная: шорты платят немного.'),
  ('FUNDING_TIP_HEAVY_NEG','en','Fee between longs and shorts, shown per 8 hours. Strongly negative: shorts are crowded.'),
  ('FUNDING_TIP_HEAVY_NEG','ko','롱과 숏 사이의 수수료, 8시간 기준으로 표시. 강한 음수: 숏이 쏠려 있습니다.'),
  ('FUNDING_TIP_HEAVY_NEG','zh','多空之间的费用，按每 8 小时显示。强烈为负：空头拥挤。'),
  ('FUNDING_TIP_HEAVY_NEG','ru','Комиссия между лонгами и шортами, показана за 8 часов. Сильно отрицательная: шорты перегружены.'),
  ('COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP','en','Fee between longs and shorts, shown per 8 hours. Positive means longs pay; negative means shorts pay.'),
  ('COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP','ko','롱과 숏 사이의 수수료, 8시간 기준으로 표시. 양수는 롱이 지불, 음수는 숏이 지불.'),
  ('COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP','zh','多空之间的费用，按每 8 小时显示。为正表示多头付费；为负表示空头付费。'),
  ('COIN_MARKET_SNAPSHOT_FUNDING_TOOLTIP','ru','Комиссия между лонгами и шортами, показана за 8 часов. Положительная: платят лонги; отрицательная: платят шорты.'),
  ('ECON_CALENDAR_WIDGET_NO_EVENTS','en','No upcoming events'),
  ('ECON_CALENDAR_WIDGET_NO_EVENTS','ko','예정된 이벤트 없음'),
  ('ECON_CALENDAR_WIDGET_NO_EVENTS','zh','近期没有事件'),
  ('ECON_CALENDAR_WIDGET_NO_EVENTS','ru','Нет предстоящих событий'),
  ('LIQ_RANGE_HINT_12H','en','Short-term moves · showing levels within ±5% of current price'),
  ('LIQ_RANGE_HINT_12H','ko','단기 변동 · 현재가 ±5% 이내 레벨 표시'),
  ('LIQ_RANGE_HINT_12H','zh','短线波动 · 显示当前价格±5%范围内的价位'),
  ('LIQ_RANGE_HINT_12H','ru','Краткосрочные движения · уровни в пределах ±5% от текущей цены'),
  ('LIQ_RANGE_HINT_24H','en','Day trade range · showing levels within ±10% of current price'),
  ('LIQ_RANGE_HINT_24H','ko','데이 트레이딩 범위 · 현재가 ±10% 이내 레벨 표시'),
  ('LIQ_RANGE_HINT_24H','zh','日内交易区间 · 显示当前价格±10%范围内的价位'),
  ('LIQ_RANGE_HINT_24H','ru','Диапазон дневной торговли · уровни в пределах ±10% от текущей цены'),
  ('LIQ_RANGE_HINT_48H','en','2-day swing range · showing levels within ±13% of current price'),
  ('LIQ_RANGE_HINT_48H','ko','2일 스윙 범위 · 현재가 ±13% 이내 레벨 표시'),
  ('LIQ_RANGE_HINT_48H','zh','两日波段区间 · 显示当前价格±13%范围内的价位'),
  ('LIQ_RANGE_HINT_48H','ru','Диапазон 2-дневного свинга · уровни в пределах ±13% от текущей цены'),
  ('LIQ_RANGE_HINT_3D','en','Multi-day swing range · showing levels within ±25% of current price'),
  ('LIQ_RANGE_HINT_3D','ko','멀티데이 스윙 범위 · 현재가 ±25% 이내 레벨 표시'),
  ('LIQ_RANGE_HINT_3D','zh','多日波段区间 · 显示当前价格±25%范围内的价位'),
  ('LIQ_RANGE_HINT_3D','ru','Диапазон многодневного свинга · уровни в пределах ±25% от текущей цены'),
  ('LIQ_RANGE_HINT_1W','en','Full week range · showing all levels within ±50% of current price'),
  ('LIQ_RANGE_HINT_1W','ko','주간 전체 범위 · 현재가 ±50% 이내 모든 레벨 표시'),
  ('LIQ_RANGE_HINT_1W','zh','完整一周区间 · 显示当前价格±50%范围内的所有价位'),
  ('LIQ_RANGE_HINT_1W','ru','Диапазон за всю неделю · все уровни в пределах ±50% от текущей цены'),
  ('LIQ_FEED_TOOLTIP','en','Live forced closes over $10K on Binance and Bybit. $3M or more within 30 seconds is called a cascade.'),
  ('LIQ_FEED_TOOLTIP','ko','Binance와 Bybit에서 $10K를 초과한 강제 청산을 실시간으로 표시. 30초 안에 $3M 이상이면 캐스케이드라고 합니다.'),
  ('LIQ_FEED_TOOLTIP','zh','Binance 和 Bybit 上超过 $10K 的强制平仓，实时显示。30 秒内达到 $3M 或以上称为连环清算（cascade）。'),
  ('LIQ_FEED_TOOLTIP','ru','Принудительные закрытия свыше $10K на Binance и Bybit в реальном времени. $3M и больше за 30 секунд называют каскадом.'),
  ('ALERTS_RAPID_MOVES_DESC2','en','Price moves of 5% within the current hour, 10% within the current 4 hours or 4% within the current 5 minutes. Repeats wait 30 minutes to 4 hours.'),
  ('ALERTS_RAPID_MOVES_DESC2','ko','현재 1시간 안에 5%, 현재 4시간 안에 10% 또는 현재 5분 안에 4% 가격 변동. 반복 알림은 30분에서 4시간 대기합니다.'),
  ('ALERTS_RAPID_MOVES_DESC2','zh','当前 1 小时内涨跌 5%、当前 4 小时内 10% 或当前 5 分钟内 4%。重复提醒需等待 30 分钟至 4 小时。'),
  ('ALERTS_RAPID_MOVES_DESC2','ru','Движение цены на 5% в пределах текущего часа, 10% в пределах текущих 4 часов или 4% в пределах текущих 5 минут. Повторы ждут от 30 минут до 4 часов.'),
  ('ALERTS_OI_SPIKE_DESC2','en','Open interest rises or falls sharply within an hour: positions are being opened or closed quickly. At most once every 2 hours.'),
  ('ALERTS_OI_SPIKE_DESC2','ko','미결제약정이 1시간 안에 급증하거나 급감: 포지션이 빠르게 열리거나 닫히고 있습니다. 최대 2시간에 한 번.'),
  ('ALERTS_OI_SPIKE_DESC2','zh','未平仓合约在一小时内急剧上升或下降：仓位正在快速开立或平仓。最多每 2 小时一次。'),
  ('ALERTS_OI_SPIKE_DESC2','ru','Открытый интерес резко растёт или падает в течение часа: позиции быстро открываются или закрываются. Не чаще раза в 2 часа.'),
  ('ALERTS_FEAR_GREED_DESC2','en','Fear & Greed reaches your levels from Settings (15 and 85 unless you change them). At most once every 23 hours.'),
  ('ALERTS_FEAR_GREED_DESC2','ko','공포·탐욕 지수가 설정의 내 기준에 도달 (변경하지 않으면 15와 85). 최대 23시간에 한 번.'),
  ('ALERTS_FEAR_GREED_DESC2','zh','恐惧与贪婪指数达到你在设置中的水平（未更改时为 15 和 85）。最多每 23 小时一次。'),
  ('ALERTS_FEAR_GREED_DESC2','ru','Индекс страха и жадности достигает ваших уровней из настроек (15 и 85, если вы их не меняли). Не чаще раза в 23 часа.'),
  ('ALERTS_HINT_BODY','en','Choose your coins and switch on the alerts you want, by Telegram or push. Price alerts are set per coin.'),
  ('ALERTS_HINT_BODY','ko','코인을 고르고 원하는 알림을 켜세요. Telegram 또는 푸시로 받습니다. 가격 알림은 코인별로 설정합니다.'),
  ('ALERTS_HINT_BODY','zh','选择你的币种并开启想要的提醒，通过 Telegram 或推送接收。价格提醒按币种设置。'),
  ('ALERTS_HINT_BODY','ru','Выберите монеты и включите нужные алерты, через Telegram или push. Ценовые алерты задаются для каждой монеты.'),
  ('CORR_SAY_AVG','en','Average {avg}, where 1 means always in step.'),
  ('CORR_SAY_AVG','ko','평균 {avg}, 1은 항상 같은 흐름으로 움직였다는 뜻입니다.'),
  ('CORR_SAY_AVG','zh','平均 {avg}，1 表示始终同步。'),
  ('CORR_SAY_AVG','ru','В среднем {avg}; 1 означает, что всегда синхронно.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
