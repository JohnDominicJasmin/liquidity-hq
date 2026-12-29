-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Strategy texts that say what each rule does (PM 2026-12-30, next batch J): the Range tip, the Range and Session descriptions, the EMA stack waiting lines, and a Supply/demand reason for an unreadable BTC trend. Upserts only. 24 rows.
-- New keys (no old value): STRAT_SD_WAIT_BTC_UNKNOWN.
-- THE VALUES THESE ROWS REPLACE, to put back if needed (the same upsert with these values):
--   STRAT_TIP_RANGE en: Uses closed candles: a flat range with 3+ touches on each side.
--   STRAT_TIP_RANGE ko: 마감 캔들을 사용합니다: 양쪽 3회 이상 터치한 평평한 레인지.
--   STRAT_TIP_RANGE zh: 使用已收盘 K 线：每侧至少 3 次触及的平坦区间。
--   STRAT_TIP_RANGE ru: Использует закрытые свечи: боковой диапазон с 3+ касаниями с каждой стороны.
--   STRAT_EMASTACK_WAIT_BULL en: The four EMAs are in bullish order. A Buy needs a pullback to the EMA 20 first.
--   STRAT_EMASTACK_WAIT_BULL ko: 네 개의 EMA가 상승 순서입니다. 매수 신호는 먼저 EMA 20까지의 되돌림이 필요합니다.
--   STRAT_EMASTACK_WAIT_BULL zh: 四条 EMA 呈多头排列。买入信号需要先回调至 EMA 20。
--   STRAT_EMASTACK_WAIT_BULL ru: Четыре EMA в бычьем порядке. Для покупки сначала нужен откат к EMA 20.
--   STRAT_EMASTACK_WAIT_BEAR en: The four EMAs are in bearish order. A Sell needs a bounce to the EMA 20 first.
--   STRAT_EMASTACK_WAIT_BEAR ko: 네 개의 EMA가 하락 순서입니다. 매도 신호는 먼저 EMA 20까지의 반등이 필요합니다.
--   STRAT_EMASTACK_WAIT_BEAR zh: 四条 EMA 呈空头排列。卖出信号需要先反弹至 EMA 20。
--   STRAT_EMASTACK_WAIT_BEAR ru: Четыре EMA в медвежьем порядке. Для продажи сначала нужен отскок к EMA 20.
--   STRAT_RANGE_DESC en: A touch of a range edge that closes back inside. Range: 30 candles within 4 ATR.
--   STRAT_RANGE_DESC ko: 박스권 가장자리를 터치하고 다시 안쪽으로 마감. 박스권: 4 ATR 이내의 30캔들.
--   STRAT_RANGE_DESC zh: 触及区间边缘后收回区间内。区间：4 ATR 以内的 30 根 K 线。
--   STRAT_RANGE_DESC ru: Касание границы диапазона с закрытием внутри. Диапазон: 30 свечей в пределах 4 ATR.
--   STRAT_SESSION_DESC en: A wick through the Asia or London session high or low that closes back inside. Uses this strategy's own windows (Asia 00:00-08:00 UTC, London 07:00-12:00 UTC), not the Hours page windows. 5m-1h.
--   STRAT_SESSION_DESC ko: 아시아 또는 런던 세션 고점/저점을 꼬리로 넘기고 안쪽으로 마감. 이 전략 자체의 시간대(아시아 UTC 00:00-08:00, 런던 UTC 07:00-12:00)를 쓰며 시간 페이지의 시간대와는 다릅니다. 5분~1시간.
--   STRAT_SESSION_DESC zh: 影线穿过亚洲或伦敦时段高点/低点并收回区间内。使用本策略自己的时段（亚洲 UTC 00:00-08:00，伦敦 UTC 07:00-12:00），与时间页面的时段不同。5 分钟-1 小时。
--   STRAT_SESSION_DESC ru: Тень за максимум или минимум азиатской/лондонской сессии с закрытием внутри. Используются собственные окна стратегии (Азия 00:00-08:00 UTC, Лондон 07:00-12:00 UTC), а не окна со страницы часов. 5м-1ч.
-- md5 of each value:
--   STRAT_TIP_RANGE en 39ebcfd2e8e0e86993795749b8eda551
--   STRAT_TIP_RANGE ko 2543bcdc35cea84acd5ed5d610497bf7
--   STRAT_TIP_RANGE zh d315fdde7c385c3ccc9d6208ab861d54
--   STRAT_TIP_RANGE ru fceb385aa5b3811ac18df4351fb11ec4
--   STRAT_SD_WAIT_BTC_UNKNOWN en 5e5cdb7821996cdc51d772a039a0b0a6
--   STRAT_SD_WAIT_BTC_UNKNOWN ko ad1f2eb53b79a8764b1dfe1a3404f73c
--   STRAT_SD_WAIT_BTC_UNKNOWN zh 48bf966f0f91b64d500eefec31ac470d
--   STRAT_SD_WAIT_BTC_UNKNOWN ru 22b2ace5b665d9353d392c692a0da12d
--   STRAT_EMASTACK_WAIT_BULL en e5574832ddc788a73fdb88185d4f5b24
--   STRAT_EMASTACK_WAIT_BULL ko 20db3f4ca95be39e3a769fc1afcaaeed
--   STRAT_EMASTACK_WAIT_BULL zh 1f40e8666cc95d60479e946de0da7570
--   STRAT_EMASTACK_WAIT_BULL ru a77d68930cae9099e3c7737e6c271371
--   STRAT_EMASTACK_WAIT_BEAR en f182614bdbd94136e4f077adae154201
--   STRAT_EMASTACK_WAIT_BEAR ko 2a4b11ec82d3dfdddb46b460f260d0ca
--   STRAT_EMASTACK_WAIT_BEAR zh 02112940afb5e494b9a3121043a1cd9a
--   STRAT_EMASTACK_WAIT_BEAR ru d02e6df11377050e4c8d37dd36e42c84
--   STRAT_RANGE_DESC en 9aaadb00b54570e71d7005ba3f5b0c61
--   STRAT_RANGE_DESC ko d42d48d1965a2fcc1d4884587448bbb9
--   STRAT_RANGE_DESC zh 0ea7cbd69f1497ba371649a14c9142da
--   STRAT_RANGE_DESC ru e0abccc5d6899094d10ab3a9a95fddf1
--   STRAT_SESSION_DESC en 37d158279ec491772890c1357097331e
--   STRAT_SESSION_DESC ko 217ca708bf9961f7966f7dbac74143d8
--   STRAT_SESSION_DESC zh 48987f707b2997a71c821762f1a8b606
--   STRAT_SESSION_DESC ru a57e9efe4994cce7f81fb64ee4bdba37

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('STRAT_TIP_RANGE','en','Uses closed candles: a flat range with 2+ touches on each side.'),
  ('STRAT_TIP_RANGE','ko','마감 캔들을 사용합니다: 양쪽 2회 이상 터치한 평평한 레인지.'),
  ('STRAT_TIP_RANGE','zh','使用已收盘 K 线：每侧至少 2 次触及的平坦区间。'),
  ('STRAT_TIP_RANGE','ru','Использует закрытые свечи: боковой диапазон с 2+ касаниями с каждой стороны.'),
  ('STRAT_SD_WAIT_BTC_UNKNOWN','en','Zone retested ({zoneLo}-{zoneHi}), but BTC''s trend could not be read, so there is no call.'),
  ('STRAT_SD_WAIT_BTC_UNKNOWN','ko','구간 재테스트({zoneLo}-{zoneHi}), 그러나 BTC 추세를 읽을 수 없어 신호가 없습니다.'),
  ('STRAT_SD_WAIT_BTC_UNKNOWN','zh','已回测区域 ({zoneLo}-{zoneHi})，但无法读取 BTC 的趋势，因此没有信号。'),
  ('STRAT_SD_WAIT_BTC_UNKNOWN','ru','Зона протестирована ({zoneLo}-{zoneHi}), но тренд BTC прочитать не удалось, поэтому сигнала нет.'),
  ('STRAT_EMASTACK_WAIT_BULL','en','The four EMAs are in bullish order. A Buy needs a pullback to the EMA 20, or a fresh close above all four.'),
  ('STRAT_EMASTACK_WAIT_BULL','ko','네 개의 EMA가 상승 순서입니다. 매수 신호는 EMA 20까지의 되돌림, 또는 네 EMA 모두 위에서의 새로운 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BULL','zh','四条 EMA 呈多头排列。买入信号需要回调至 EMA 20，或新收盘于全部四条之上。'),
  ('STRAT_EMASTACK_WAIT_BULL','ru','Четыре EMA в бычьем порядке. Для покупки нужен откат к EMA 20 или новое закрытие выше всех четырёх.'),
  ('STRAT_EMASTACK_WAIT_BEAR','en','The four EMAs are in bearish order. A Sell needs a bounce to the EMA 20, or a fresh close below all four.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ko','네 개의 EMA가 하락 순서입니다. 매도 신호는 EMA 20까지의 반등, 또는 네 EMA 모두 아래에서의 새로운 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BEAR','zh','四条 EMA 呈空头排列。卖出信号需要反弹至 EMA 20，或新收盘于全部四条之下。'),
  ('STRAT_EMASTACK_WAIT_BEAR','ru','Четыре EMA в медвежьем порядке. Для продажи нужен отскок к EMA 20 или новое закрытие ниже всех четырёх.'),
  ('STRAT_RANGE_DESC','en','A touch of a range edge that closes back inside, near that edge. Range: 30 candles within 4 ATR.'),
  ('STRAT_RANGE_DESC','ko','박스권 가장자리를 터치하고 그 가장자리 가까이에서 다시 안쪽으로 마감. 박스권: 4 ATR 이내의 30캔들.'),
  ('STRAT_RANGE_DESC','zh','触及区间边缘后收回区间内，收盘靠近该边缘。区间：4 ATR 以内的 30 根 K 线。'),
  ('STRAT_RANGE_DESC','ru','Касание границы диапазона с закрытием внутри, рядом с этой границей. Диапазон: 30 свечей в пределах 4 ATR.'),
  ('STRAT_SESSION_DESC','en','A wick through the Asia or London session high or low that closes back inside, within 4 hours after that session ends. First sweep of each side only. Uses this strategy''s own windows (Asia 00:00-08:00 UTC, London 07:00-12:00 UTC), not the Hours page windows. 5m-1h.'),
  ('STRAT_SESSION_DESC','ko','아시아 또는 런던 세션 고점/저점을 꼬리로 넘기고 안쪽으로 마감, 해당 세션이 끝난 뒤 4시간 이내. 각 방향의 첫 스윕만. 이 전략 자체의 시간대(아시아 UTC 00:00-08:00, 런던 UTC 07:00-12:00)를 쓰며 시간 페이지의 시간대와는 다릅니다. 5분~1시간.'),
  ('STRAT_SESSION_DESC','zh','影线穿过亚洲或伦敦时段高点/低点并收回区间内，须在该时段结束后 4 小时内。每一侧只取第一次扫荡。使用本策略自己的时段（亚洲 UTC 00:00-08:00，伦敦 UTC 07:00-12:00），与时间页面的时段不同。5 分钟-1 小时。'),
  ('STRAT_SESSION_DESC','ru','Тень за максимум или минимум азиатской/лондонской сессии с закрытием внутри, в течение 4 часов после конца этой сессии. Только первый свип каждой стороны. Используются собственные окна стратегии (Азия 00:00-08:00 UTC, Лондон 07:00-12:00 UTC), а не окна со страницы часов. 5м-1ч.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('STRAT_TIP_RANGE','en','Uses closed candles: a flat range with 2+ touches on each side.'),
  ('STRAT_TIP_RANGE','ko','마감 캔들을 사용합니다: 양쪽 2회 이상 터치한 평평한 레인지.'),
  ('STRAT_TIP_RANGE','zh','使用已收盘 K 线：每侧至少 2 次触及的平坦区间。'),
  ('STRAT_TIP_RANGE','ru','Использует закрытые свечи: боковой диапазон с 2+ касаниями с каждой стороны.'),
  ('STRAT_SD_WAIT_BTC_UNKNOWN','en','Zone retested ({zoneLo}-{zoneHi}), but BTC''s trend could not be read, so there is no call.'),
  ('STRAT_SD_WAIT_BTC_UNKNOWN','ko','구간 재테스트({zoneLo}-{zoneHi}), 그러나 BTC 추세를 읽을 수 없어 신호가 없습니다.'),
  ('STRAT_SD_WAIT_BTC_UNKNOWN','zh','已回测区域 ({zoneLo}-{zoneHi})，但无法读取 BTC 的趋势，因此没有信号。'),
  ('STRAT_SD_WAIT_BTC_UNKNOWN','ru','Зона протестирована ({zoneLo}-{zoneHi}), но тренд BTC прочитать не удалось, поэтому сигнала нет.'),
  ('STRAT_EMASTACK_WAIT_BULL','en','The four EMAs are in bullish order. A Buy needs a pullback to the EMA 20, or a fresh close above all four.'),
  ('STRAT_EMASTACK_WAIT_BULL','ko','네 개의 EMA가 상승 순서입니다. 매수 신호는 EMA 20까지의 되돌림, 또는 네 EMA 모두 위에서의 새로운 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BULL','zh','四条 EMA 呈多头排列。买入信号需要回调至 EMA 20，或新收盘于全部四条之上。'),
  ('STRAT_EMASTACK_WAIT_BULL','ru','Четыре EMA в бычьем порядке. Для покупки нужен откат к EMA 20 или новое закрытие выше всех четырёх.'),
  ('STRAT_EMASTACK_WAIT_BEAR','en','The four EMAs are in bearish order. A Sell needs a bounce to the EMA 20, or a fresh close below all four.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ko','네 개의 EMA가 하락 순서입니다. 매도 신호는 EMA 20까지의 반등, 또는 네 EMA 모두 아래에서의 새로운 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BEAR','zh','四条 EMA 呈空头排列。卖出信号需要反弹至 EMA 20，或新收盘于全部四条之下。'),
  ('STRAT_EMASTACK_WAIT_BEAR','ru','Четыре EMA в медвежьем порядке. Для продажи нужен отскок к EMA 20 или новое закрытие ниже всех четырёх.'),
  ('STRAT_RANGE_DESC','en','A touch of a range edge that closes back inside, near that edge. Range: 30 candles within 4 ATR.'),
  ('STRAT_RANGE_DESC','ko','박스권 가장자리를 터치하고 그 가장자리 가까이에서 다시 안쪽으로 마감. 박스권: 4 ATR 이내의 30캔들.'),
  ('STRAT_RANGE_DESC','zh','触及区间边缘后收回区间内，收盘靠近该边缘。区间：4 ATR 以内的 30 根 K 线。'),
  ('STRAT_RANGE_DESC','ru','Касание границы диапазона с закрытием внутри, рядом с этой границей. Диапазон: 30 свечей в пределах 4 ATR.'),
  ('STRAT_SESSION_DESC','en','A wick through the Asia or London session high or low that closes back inside, within 4 hours after that session ends. First sweep of each side only. Uses this strategy''s own windows (Asia 00:00-08:00 UTC, London 07:00-12:00 UTC), not the Hours page windows. 5m-1h.'),
  ('STRAT_SESSION_DESC','ko','아시아 또는 런던 세션 고점/저점을 꼬리로 넘기고 안쪽으로 마감, 해당 세션이 끝난 뒤 4시간 이내. 각 방향의 첫 스윕만. 이 전략 자체의 시간대(아시아 UTC 00:00-08:00, 런던 UTC 07:00-12:00)를 쓰며 시간 페이지의 시간대와는 다릅니다. 5분~1시간.'),
  ('STRAT_SESSION_DESC','zh','影线穿过亚洲或伦敦时段高点/低点并收回区间内，须在该时段结束后 4 小时内。每一侧只取第一次扫荡。使用本策略自己的时段（亚洲 UTC 00:00-08:00，伦敦 UTC 07:00-12:00），与时间页面的时段不同。5 分钟-1 小时。'),
  ('STRAT_SESSION_DESC','ru','Тень за максимум или минимум азиатской/лондонской сессии с закрытием внутри, в течение 4 часов после конца этой сессии. Только первый свип каждой стороны. Используются собственные окна стратегии (Азия 00:00-08:00 UTC, Лондон 07:00-12:00 UTC), а не окна со страницы часов. 5м-1ч.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
