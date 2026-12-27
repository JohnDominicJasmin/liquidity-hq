-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Arena strategy texts (rows 240 and 241): a call skipped because its stop would sit at the entry; the NY open, session sweep and VWAP wait texts without
-- the "Needs" clause the time frame already guarantees, and the VWAP variant for the first candles of the UTC day; the channel text on 1h and slower; the
-- ribbon's value zone said to be at the last close.
-- ar, en, ko, ru, zh; upserts only. md5 of each value:
--   STRAT_WAIT_STOP_AT_ENTRY ar 78f4caa9c3a0e05e707efbc343bc78d9
--   STRAT_WAIT_STOP_AT_ENTRY en a1aaf23c5c2d43d9794d6719436d83d6
--   STRAT_WAIT_STOP_AT_ENTRY ko 0dcaf3597e934016799b4eec9c35fee3
--   STRAT_WAIT_STOP_AT_ENTRY ru bed08cb0db243a7809945af766f284e9
--   STRAT_WAIT_STOP_AT_ENTRY zh fe10ec2cde5b6049e09f137019a64676
--   STRAT_NYOPEN_WAIT ar b20e25e17b28da155a827204fa9ae013
--   STRAT_NYOPEN_WAIT en fb933cd45598d8c9b67cb6fa7fc4f829
--   STRAT_NYOPEN_WAIT ko 21296f8e5546fc06d219021cfd3a09ac
--   STRAT_NYOPEN_WAIT ru c2db863aed0c378598dcb52e073cd220
--   STRAT_NYOPEN_WAIT zh 93cbb3753bb20391d97dab54a752407a
--   STRAT_SESSION_WAIT ar a071a6cf2346540ce609a0a7047f1f56
--   STRAT_SESSION_WAIT en d63478358251f3eea5917c9895e610a3
--   STRAT_SESSION_WAIT ko cfbab73a57641ebe449617ee09271ece
--   STRAT_SESSION_WAIT ru fd2c0170ec6bb369e6df2c186113d919
--   STRAT_SESSION_WAIT zh dbf230a74e2130857752cf7901b2fbd2
--   STRAT_VWAP_WAIT ar 5ed101f7da81f0b70aec95ffb54b49c9
--   STRAT_VWAP_WAIT en c6aac3ae2571b05ee68fcf1372288733
--   STRAT_VWAP_WAIT ko 90d3c01c0ee204136a9a4f4f26735f46
--   STRAT_VWAP_WAIT ru 1b528f98230e0d20f088f2255ecc0c05
--   STRAT_VWAP_WAIT zh b748fc8d84bdea1bb28f917779b6bb31
--   STRAT_VWAP_WAIT_EARLY ar d4e86d19c0de8296e42c9bf37868dc54
--   STRAT_VWAP_WAIT_EARLY en e192c7a7c1a19110a7c367cffbbc7fa4
--   STRAT_VWAP_WAIT_EARLY ko 77335da46cb12df6d1050b7dac88a9bd
--   STRAT_VWAP_WAIT_EARLY ru e122d5ef35b0dae686bc97e290f3f033
--   STRAT_VWAP_WAIT_EARLY zh df81f0e07a0748435436b96284316aa8
--   STRAT_CHANNEL_WAIT_NONE_SLOW ar e966b342a4077cf11efe87b203d833b0
--   STRAT_CHANNEL_WAIT_NONE_SLOW en 911a6b11b3f08938ad97b72a81085107
--   STRAT_CHANNEL_WAIT_NONE_SLOW ko 826250bdfbb66f4fc108e74d7ac39cea
--   STRAT_CHANNEL_WAIT_NONE_SLOW ru 4bde29816a95ac7497f7db7f90618c8c
--   STRAT_CHANNEL_WAIT_NONE_SLOW zh d3f1c5d3fddeeae7f6a2b22f5ce5631e
--   EMA_PHASE_VALUE_ZONE_LONG ar 263b99fb6785ef4701a84272acc98ca4
--   EMA_PHASE_VALUE_ZONE_LONG en ba2d04f789c545f1022d7a640a830a9a
--   EMA_PHASE_VALUE_ZONE_LONG ko 5e4646734a597ed9f97ffb6ccd9160fb
--   EMA_PHASE_VALUE_ZONE_LONG ru 3d213b50a0b30b8f29a56dcc2c88b7ad
--   EMA_PHASE_VALUE_ZONE_LONG zh 426f95c72cf415d56f918a69e9cd05c0
--   EMA_PHASE_VALUE_ZONE_SHORT ar 1ca4be1352991e417cdc65b4172e2ebe
--   EMA_PHASE_VALUE_ZONE_SHORT en 91cb443fa2b832869534c478f3711464
--   EMA_PHASE_VALUE_ZONE_SHORT ko 06965aa00e27e527726f325040a8c2bb
--   EMA_PHASE_VALUE_ZONE_SHORT ru c20fa3b51e96cc778fad83bfbe36c9f3
--   EMA_PHASE_VALUE_ZONE_SHORT zh e8d5b98da5a4fdd877f5f4b54f1a16a3

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('STRAT_WAIT_STOP_AT_ENTRY','ar','تم تخطي الإشارة: سيكون وقف الخسارة عند سعر الدخول تمامًا.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','en','Signal skipped: the stop would sit right at the entry price.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','ko','신호 건너뜀: 손절가가 진입가와 같은 위치에 놓이게 됩니다.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','ru','Сигнал пропущен: стоп оказался бы прямо на цене входа.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','zh','已跳过信号：止损将恰好位于入场价。'),
  ('STRAT_NYOPEN_WAIT','ar','لا اختراق أول لنطاق افتتاح نيويورك بعد.'),
  ('STRAT_NYOPEN_WAIT','en','No first break of the NY opening range yet.'),
  ('STRAT_NYOPEN_WAIT','ko','아직 뉴욕 시가 범위 첫 돌파 없음.'),
  ('STRAT_NYOPEN_WAIT','ru','Первого пробоя диапазона открытия NY ещё нет.'),
  ('STRAT_NYOPEN_WAIT','zh','纽约开盘区间尚未首次突破。'),
  ('STRAT_SESSION_WAIT','ar','لا يوجد كسح جلسة الآن.'),
  ('STRAT_SESSION_WAIT','en','No session sweep right now.'),
  ('STRAT_SESSION_WAIT','ko','현재 세션 스윕 없음.'),
  ('STRAT_SESSION_WAIT','ru','Сейчас нет свипа сессии.'),
  ('STRAT_SESSION_WAIT','zh','目前没有时段扫荡。'),
  ('STRAT_VWAP_WAIT','ar','لا تقاطع جديد مع VWAP.'),
  ('STRAT_VWAP_WAIT','en','No fresh VWAP cross.'),
  ('STRAT_VWAP_WAIT','ko','새로운 VWAP 교차 없음.'),
  ('STRAT_VWAP_WAIT','ru','Нет свежего пересечения VWAP.'),
  ('STRAT_VWAP_WAIT','zh','没有新的 VWAP 穿越。'),
  ('STRAT_VWAP_WAIT_EARLY','ar','لا تقاطع جديد مع VWAP. يتطلب 6+ شموع من بداية يوم UTC.'),
  ('STRAT_VWAP_WAIT_EARLY','en','No fresh VWAP cross. Needs 6+ candles into the UTC day.'),
  ('STRAT_VWAP_WAIT_EARLY','ko','새로운 VWAP 교차 없음. UTC 하루 6개 이상 캔들 필요.'),
  ('STRAT_VWAP_WAIT_EARLY','ru','Нет свежего пересечения VWAP. Нужно 6+ свечей с начала дня UTC.'),
  ('STRAT_VWAP_WAIT_EARLY','zh','没有新的 VWAP 穿越。需要已进入 UTC 日 6 根以上K线。'),
  ('STRAT_CHANNEL_WAIT_NONE_SLOW','ar','لم يتم العثور على قناة في الشموع الأخيرة. القنوات نادرة على الرسوم البيانية لساعة واحدة والأطول.'),
  ('STRAT_CHANNEL_WAIT_NONE_SLOW','en','No channel found on the last candles. Channels are rare on 1h and slower charts.'),
  ('STRAT_CHANNEL_WAIT_NONE_SLOW','ko','최근 캔들에서 채널이 발견되지 않았습니다. 1시간 이상 차트에서는 채널이 드뭅니다.'),
  ('STRAT_CHANNEL_WAIT_NONE_SLOW','ru','На последних свечах канал не найден. На графиках от 1 часа и выше каналы встречаются редко.'),
  ('STRAT_CHANNEL_WAIT_NONE_SLOW','zh','最近的K线中未发现通道。在1小时及更长周期的图表上，通道很少见。'),
  ('EMA_PHASE_VALUE_ZONE_LONG','ar','منطقة القيمة عند آخر إغلاق - السعر ارتد إلى EMA 20'),
  ('EMA_PHASE_VALUE_ZONE_LONG','en','In Value Zone at the last close - price pulled back to 20 EMA'),
  ('EMA_PHASE_VALUE_ZONE_LONG','ko','직전 종가 기준 밸류 존 - 가격이 20 EMA로 되돌림'),
  ('EMA_PHASE_VALUE_ZONE_LONG','ru','Зона стоимости на последнем закрытии - цена откатилась к 20 EMA'),
  ('EMA_PHASE_VALUE_ZONE_LONG','zh','上一收盘价处于价值区 - 价格回落至 20 EMA'),
  ('EMA_PHASE_VALUE_ZONE_SHORT','ar','منطقة القيمة عند آخر إغلاق - السعر ارتفع إلى EMA 20'),
  ('EMA_PHASE_VALUE_ZONE_SHORT','en','In Value Zone at the last close - price bounced to 20 EMA'),
  ('EMA_PHASE_VALUE_ZONE_SHORT','ko','직전 종가 기준 밸류 존 - 가격이 20 EMA로 반등'),
  ('EMA_PHASE_VALUE_ZONE_SHORT','ru','Зона стоимости на последнем закрытии - цена отскочила к 20 EMA'),
  ('EMA_PHASE_VALUE_ZONE_SHORT','zh','上一收盘价处于价值区 - 价格反弹至 20 EMA')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('STRAT_WAIT_STOP_AT_ENTRY','ar','تم تخطي الإشارة: سيكون وقف الخسارة عند سعر الدخول تمامًا.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','en','Signal skipped: the stop would sit right at the entry price.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','ko','신호 건너뜀: 손절가가 진입가와 같은 위치에 놓이게 됩니다.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','ru','Сигнал пропущен: стоп оказался бы прямо на цене входа.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','zh','已跳过信号：止损将恰好位于入场价。'),
  ('STRAT_NYOPEN_WAIT','ar','لا اختراق أول لنطاق افتتاح نيويورك بعد.'),
  ('STRAT_NYOPEN_WAIT','en','No first break of the NY opening range yet.'),
  ('STRAT_NYOPEN_WAIT','ko','아직 뉴욕 시가 범위 첫 돌파 없음.'),
  ('STRAT_NYOPEN_WAIT','ru','Первого пробоя диапазона открытия NY ещё нет.'),
  ('STRAT_NYOPEN_WAIT','zh','纽约开盘区间尚未首次突破。'),
  ('STRAT_SESSION_WAIT','ar','لا يوجد كسح جلسة الآن.'),
  ('STRAT_SESSION_WAIT','en','No session sweep right now.'),
  ('STRAT_SESSION_WAIT','ko','현재 세션 스윕 없음.'),
  ('STRAT_SESSION_WAIT','ru','Сейчас нет свипа сессии.'),
  ('STRAT_SESSION_WAIT','zh','目前没有时段扫荡。'),
  ('STRAT_VWAP_WAIT','ar','لا تقاطع جديد مع VWAP.'),
  ('STRAT_VWAP_WAIT','en','No fresh VWAP cross.'),
  ('STRAT_VWAP_WAIT','ko','새로운 VWAP 교차 없음.'),
  ('STRAT_VWAP_WAIT','ru','Нет свежего пересечения VWAP.'),
  ('STRAT_VWAP_WAIT','zh','没有新的 VWAP 穿越。'),
  ('STRAT_VWAP_WAIT_EARLY','ar','لا تقاطع جديد مع VWAP. يتطلب 6+ شموع من بداية يوم UTC.'),
  ('STRAT_VWAP_WAIT_EARLY','en','No fresh VWAP cross. Needs 6+ candles into the UTC day.'),
  ('STRAT_VWAP_WAIT_EARLY','ko','새로운 VWAP 교차 없음. UTC 하루 6개 이상 캔들 필요.'),
  ('STRAT_VWAP_WAIT_EARLY','ru','Нет свежего пересечения VWAP. Нужно 6+ свечей с начала дня UTC.'),
  ('STRAT_VWAP_WAIT_EARLY','zh','没有新的 VWAP 穿越。需要已进入 UTC 日 6 根以上K线。'),
  ('STRAT_CHANNEL_WAIT_NONE_SLOW','ar','لم يتم العثور على قناة في الشموع الأخيرة. القنوات نادرة على الرسوم البيانية لساعة واحدة والأطول.'),
  ('STRAT_CHANNEL_WAIT_NONE_SLOW','en','No channel found on the last candles. Channels are rare on 1h and slower charts.'),
  ('STRAT_CHANNEL_WAIT_NONE_SLOW','ko','최근 캔들에서 채널이 발견되지 않았습니다. 1시간 이상 차트에서는 채널이 드뭅니다.'),
  ('STRAT_CHANNEL_WAIT_NONE_SLOW','ru','На последних свечах канал не найден. На графиках от 1 часа и выше каналы встречаются редко.'),
  ('STRAT_CHANNEL_WAIT_NONE_SLOW','zh','最近的K线中未发现通道。在1小时及更长周期的图表上，通道很少见。'),
  ('EMA_PHASE_VALUE_ZONE_LONG','ar','منطقة القيمة عند آخر إغلاق - السعر ارتد إلى EMA 20'),
  ('EMA_PHASE_VALUE_ZONE_LONG','en','In Value Zone at the last close - price pulled back to 20 EMA'),
  ('EMA_PHASE_VALUE_ZONE_LONG','ko','직전 종가 기준 밸류 존 - 가격이 20 EMA로 되돌림'),
  ('EMA_PHASE_VALUE_ZONE_LONG','ru','Зона стоимости на последнем закрытии - цена откатилась к 20 EMA'),
  ('EMA_PHASE_VALUE_ZONE_LONG','zh','上一收盘价处于价值区 - 价格回落至 20 EMA'),
  ('EMA_PHASE_VALUE_ZONE_SHORT','ar','منطقة القيمة عند آخر إغلاق - السعر ارتفع إلى EMA 20'),
  ('EMA_PHASE_VALUE_ZONE_SHORT','en','In Value Zone at the last close - price bounced to 20 EMA'),
  ('EMA_PHASE_VALUE_ZONE_SHORT','ko','직전 종가 기준 밸류 존 - 가격이 20 EMA로 반등'),
  ('EMA_PHASE_VALUE_ZONE_SHORT','ru','Зона стоимости на последнем закрытии - цена отскочила к 20 EMA'),
  ('EMA_PHASE_VALUE_ZONE_SHORT','zh','上一收盘价处于价值区 - 价格反弹至 20 EMA')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
