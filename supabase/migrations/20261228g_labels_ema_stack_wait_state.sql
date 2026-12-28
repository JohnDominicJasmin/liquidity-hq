-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The EMA 20/50/100/200 wait says which is true now (the four mixed, or in bearish / bullish order since a time), and the Arena header's
-- Strategy cell carries the last signal on a wait (PM 2026-12-28). en, ko, zh, ru, ar; upserts only. md5 of each value:
--   STRAT_EMASTACK_WAIT_MIXED ar 7b0998cc300dd6e43d88a3cf90511be3
--   STRAT_EMASTACK_WAIT_MIXED en 734ee62c2ff06536b33171032db83d45
--   STRAT_EMASTACK_WAIT_MIXED ko 353decbbac18941b0e6c884cb9239f81
--   STRAT_EMASTACK_WAIT_MIXED ru 6a62a97933172249a5b5fd55307a9ead
--   STRAT_EMASTACK_WAIT_MIXED zh eaefb8d9150c1281f05585f1d02dc92b
--   STRAT_EMASTACK_WAIT_BEAR ar 751d1ba12d60983284fa69e191dcfb4e
--   STRAT_EMASTACK_WAIT_BEAR en f44b5423634276da56068b94e4372a7d
--   STRAT_EMASTACK_WAIT_BEAR ko 39bed982a28e89b0b7f86714efc23def
--   STRAT_EMASTACK_WAIT_BEAR ru c20fa2629d6066dfbf13a4ce22253f09
--   STRAT_EMASTACK_WAIT_BEAR zh f0e00a8ac49504e78f9bd617e21fa94b
--   STRAT_EMASTACK_WAIT_BULL ar 6e9c6fb8bb071e18ae6c18052328b994
--   STRAT_EMASTACK_WAIT_BULL en 84da862cdae8ab81a215efd2a9ae1621
--   STRAT_EMASTACK_WAIT_BULL ko e5953cff70e76abd002e38d16a4cdd25
--   STRAT_EMASTACK_WAIT_BULL ru 7897e16f2fcf19112ef3dbce064d2373
--   STRAT_EMASTACK_WAIT_BULL zh c6d25d377918e99136a127a5599a4d98
--   ARENA_LINE_WAIT_LAST_SELL ar f92764bf824670cc607c34acb684d21a
--   ARENA_LINE_WAIT_LAST_SELL en 0be18e7ad9746be2415d8b26fe87049a
--   ARENA_LINE_WAIT_LAST_SELL ko 1161646bcde3276857aaf8084588d000
--   ARENA_LINE_WAIT_LAST_SELL ru f8de824c3833416e4a035b17cec9bff5
--   ARENA_LINE_WAIT_LAST_SELL zh 98807acee40f157bf5899f860c471c1e
--   ARENA_LINE_WAIT_LAST_BUY ar ddc88816b00efea7b81a03c8de7b4ff3
--   ARENA_LINE_WAIT_LAST_BUY en bd70451c95b123f84756eb6a287c9439
--   ARENA_LINE_WAIT_LAST_BUY ko eeacda55a92498fc9cbbae36af4b3fa6
--   ARENA_LINE_WAIT_LAST_BUY ru feb2b9f0676193691bccf3f522f34bf5
--   ARENA_LINE_WAIT_LAST_BUY zh cd0f5102eb334467ad969ce419a8b121

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('STRAT_EMASTACK_WAIT_MIXED','ar','خطوط EMA الأربعة متداخلة بلا ترتيب: لا يوجد اتجاه واضح بعد.'),
  ('STRAT_EMASTACK_WAIT_MIXED','en','The four EMAs are mixed, not in order: no trend to follow yet.'),
  ('STRAT_EMASTACK_WAIT_MIXED','ko','네 개의 EMA가 순서 없이 섞여 있습니다. 아직 따라갈 추세가 없습니다.'),
  ('STRAT_EMASTACK_WAIT_MIXED','ru','Четыре EMA перемешаны, порядка нет: тренда для входа пока нет.'),
  ('STRAT_EMASTACK_WAIT_MIXED','zh','四条 EMA 交错，没有顺序：暂无可跟随的趋势。'),
  ('STRAT_EMASTACK_WAIT_BEAR','ar','خطوط EMA في ترتيب هابط منذ {time}. فات وقت الدخول؛ إشارة البيع تحتاج أولاً إلى ارتداد نحو EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BEAR','en','EMAs in bearish order since {time}. Too late to enter; a Sell needs a bounce to the EMA 20 first.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ko','{time}부터 EMA가 하락 순서입니다. 지금 진입하기엔 늦었습니다. 매도 신호는 먼저 EMA 20까지의 반등이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ru','EMA в медвежьем порядке с {time}. Входить уже поздно; для продажи сначала нужен отскок к EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BEAR','zh','自 {time} 起 EMA 呈空头排列。现在入场已晚；卖出信号需要先反弹至 EMA 20。'),
  ('STRAT_EMASTACK_WAIT_BULL','ar','خطوط EMA في ترتيب صاعد منذ {time}. فات وقت الدخول؛ إشارة الشراء تحتاج أولاً إلى تراجع نحو EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BULL','en','EMAs in bullish order since {time}. Too late to enter; a Buy needs a pullback to the EMA 20 first.'),
  ('STRAT_EMASTACK_WAIT_BULL','ko','{time}부터 EMA가 상승 순서입니다. 지금 진입하기엔 늦었습니다. 매수 신호는 먼저 EMA 20까지의 되돌림이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BULL','ru','EMA в бычьем порядке с {time}. Входить уже поздно; для покупки сначала нужен откат к EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BULL','zh','自 {time} 起 EMA 呈多头排列。现在入场已晚；买入信号需要先回调至 EMA 20。'),
  ('ARENA_LINE_WAIT_LAST_SELL','ar','انتظار، آخر بيع {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','en','Wait, last Sell {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','ko','대기, 마지막 매도 {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','ru','Ждать, последняя продажа {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','zh','观望，上次卖出 {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','ar','انتظار، آخر شراء {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','en','Wait, last Buy {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','ko','대기, 마지막 매수 {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','ru','Ждать, последняя покупка {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','zh','观望，上次买入 {time}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('STRAT_EMASTACK_WAIT_MIXED','ar','خطوط EMA الأربعة متداخلة بلا ترتيب: لا يوجد اتجاه واضح بعد.'),
  ('STRAT_EMASTACK_WAIT_MIXED','en','The four EMAs are mixed, not in order: no trend to follow yet.'),
  ('STRAT_EMASTACK_WAIT_MIXED','ko','네 개의 EMA가 순서 없이 섞여 있습니다. 아직 따라갈 추세가 없습니다.'),
  ('STRAT_EMASTACK_WAIT_MIXED','ru','Четыре EMA перемешаны, порядка нет: тренда для входа пока нет.'),
  ('STRAT_EMASTACK_WAIT_MIXED','zh','四条 EMA 交错，没有顺序：暂无可跟随的趋势。'),
  ('STRAT_EMASTACK_WAIT_BEAR','ar','خطوط EMA في ترتيب هابط منذ {time}. فات وقت الدخول؛ إشارة البيع تحتاج أولاً إلى ارتداد نحو EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BEAR','en','EMAs in bearish order since {time}. Too late to enter; a Sell needs a bounce to the EMA 20 first.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ko','{time}부터 EMA가 하락 순서입니다. 지금 진입하기엔 늦었습니다. 매도 신호는 먼저 EMA 20까지의 반등이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ru','EMA в медвежьем порядке с {time}. Входить уже поздно; для продажи сначала нужен отскок к EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BEAR','zh','自 {time} 起 EMA 呈空头排列。现在入场已晚；卖出信号需要先反弹至 EMA 20。'),
  ('STRAT_EMASTACK_WAIT_BULL','ar','خطوط EMA في ترتيب صاعد منذ {time}. فات وقت الدخول؛ إشارة الشراء تحتاج أولاً إلى تراجع نحو EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BULL','en','EMAs in bullish order since {time}. Too late to enter; a Buy needs a pullback to the EMA 20 first.'),
  ('STRAT_EMASTACK_WAIT_BULL','ko','{time}부터 EMA가 상승 순서입니다. 지금 진입하기엔 늦었습니다. 매수 신호는 먼저 EMA 20까지의 되돌림이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BULL','ru','EMA в бычьем порядке с {time}. Входить уже поздно; для покупки сначала нужен откат к EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BULL','zh','自 {time} 起 EMA 呈多头排列。现在入场已晚；买入信号需要先回调至 EMA 20。'),
  ('ARENA_LINE_WAIT_LAST_SELL','ar','انتظار، آخر بيع {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','en','Wait, last Sell {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','ko','대기, 마지막 매도 {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','ru','Ждать, последняя продажа {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','zh','观望，上次卖出 {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','ar','انتظار، آخر شراء {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','en','Wait, last Buy {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','ko','대기, 마지막 매수 {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','ru','Ждать, последняя покупка {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','zh','观望，上次买入 {time}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
