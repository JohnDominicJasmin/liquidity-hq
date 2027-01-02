-- NOT YET APPLIED TO ANY DATABASE. Row 388 (e) (PM 2 Jan 2027): a last signal the trend has turned against says it is over. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Two new keys, en, ko, zh, ru; 20270103a (already applied on DEV) is not changed. A new key: upsert only, nothing to restore.
-- 8 rows. md5 of each value (key locale md5), for the read-back:
--   SIGNAL_OVER_BUY en afdd07a8afd3ab211f41c2206a47ce71
--   SIGNAL_OVER_BUY ko ca918af69480fd0985a07158460f1bf3
--   SIGNAL_OVER_BUY zh c1824b93f1ebd5d8e1a6b14d5a76d028
--   SIGNAL_OVER_BUY ru 2192bc8ba14aca49617b86942c748158
--   SIGNAL_OVER_SELL en 18a1c491b0b7aadc92ff2f0b8a9511de
--   SIGNAL_OVER_SELL ko b6f9d92a9bd16d23ce06596888c43bf3
--   SIGNAL_OVER_SELL zh afce6e043b0b5856353493cb883becd1
--   SIGNAL_OVER_SELL ru 3881ad8b4fae704acd434b0a5749520a

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('SIGNAL_OVER_BUY','en','The Buy of {time} is over: the trend turned down on {time2}. No Sell was given, the price had already moved too far.'),
  ('SIGNAL_OVER_BUY','ko','{time} 매수는 끝났습니다: {time2}에 추세가 하락으로 돌아섰습니다. 가격이 이미 너무 멀리 움직여 매도는 나오지 않았습니다.'),
  ('SIGNAL_OVER_BUY','zh','{time} 的买入已结束：趋势在 {time2} 转为向下。价格已经走得太远，没有给出卖出。'),
  ('SIGNAL_OVER_BUY','ru','Покупка от {time} больше не действует: {time2} тренд развернулся вниз. Продажи не было: цена уже ушла слишком далеко.'),
  ('SIGNAL_OVER_SELL','en','The Sell of {time} is over: the trend turned up on {time2}. No Buy was given, the price had already moved too far.'),
  ('SIGNAL_OVER_SELL','ko','{time} 매도는 끝났습니다: {time2}에 추세가 상승으로 돌아섰습니다. 가격이 이미 너무 멀리 움직여 매수는 나오지 않았습니다.'),
  ('SIGNAL_OVER_SELL','zh','{time} 的卖出已结束：趋势在 {time2} 转为向上。价格已经走得太远，没有给出买入。'),
  ('SIGNAL_OVER_SELL','ru','Продажа от {time} больше не действует: {time2} тренд развернулся вверх. Покупки не было: цена уже ушла слишком далеко.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('SIGNAL_OVER_BUY','en','The Buy of {time} is over: the trend turned down on {time2}. No Sell was given, the price had already moved too far.'),
  ('SIGNAL_OVER_BUY','ko','{time} 매수는 끝났습니다: {time2}에 추세가 하락으로 돌아섰습니다. 가격이 이미 너무 멀리 움직여 매도는 나오지 않았습니다.'),
  ('SIGNAL_OVER_BUY','zh','{time} 的买入已结束：趋势在 {time2} 转为向下。价格已经走得太远，没有给出卖出。'),
  ('SIGNAL_OVER_BUY','ru','Покупка от {time} больше не действует: {time2} тренд развернулся вниз. Продажи не было: цена уже ушла слишком далеко.'),
  ('SIGNAL_OVER_SELL','en','The Sell of {time} is over: the trend turned up on {time2}. No Buy was given, the price had already moved too far.'),
  ('SIGNAL_OVER_SELL','ko','{time} 매도는 끝났습니다: {time2}에 추세가 상승으로 돌아섰습니다. 가격이 이미 너무 멀리 움직여 매수는 나오지 않았습니다.'),
  ('SIGNAL_OVER_SELL','zh','{time} 的卖出已结束：趋势在 {time2} 转为向上。价格已经走得太远，没有给出买入。'),
  ('SIGNAL_OVER_SELL','ru','Продажа от {time} больше не действует: {time2} тренд развернулся вверх. Покупки не было: цена уже ушла слишком далеко.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
