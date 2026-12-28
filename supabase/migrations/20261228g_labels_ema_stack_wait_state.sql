-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The EMA 20/50/100/200 wait says which is true now (the four mixed, still in or newly in bearish / bullish order, beside the last signal), and the Arena header's
-- Strategy cell carries the last signal on a wait (PM 2026-12-28), and every wait with a last signal says which side can come next. en, ko, zh, ru, ar; upserts only. md5 of each value:
--   STRAT_EMASTACK_WAIT_MIXED ar 7e7a420a213c7919b49143124b9f11ad
--   STRAT_EMASTACK_WAIT_MIXED en 639e8540a2ec86ca96539db8d3270d0d
--   STRAT_EMASTACK_WAIT_MIXED ko 1b12ed42cdc1a6a123399dfdf5f75042
--   STRAT_EMASTACK_WAIT_MIXED ru d1ef1de9ba5690763916953525a42028
--   STRAT_EMASTACK_WAIT_MIXED zh d65a6af1ad29cbe78e55e5dacee31fc6
--   STRAT_EMASTACK_WAIT_BEAR ar c31618c5f09833a50be5c54fa8f98310
--   STRAT_EMASTACK_WAIT_BEAR en cbf14086baf33fddaacbadd004840258
--   STRAT_EMASTACK_WAIT_BEAR ko d83a3ffdc87a2470d8dd1bebb2b16263
--   STRAT_EMASTACK_WAIT_BEAR ru 313b1eb8a3ec6723401301db50a95ce8
--   STRAT_EMASTACK_WAIT_BEAR zh 8850450698a37ae5cacc6f7f3e698746
--   STRAT_EMASTACK_WAIT_BULL ar a9e0ff2eabcc417d0fc0c8387b98337f
--   STRAT_EMASTACK_WAIT_BULL en 8d66e7d0b4c2b78159e8f47b1c8acd83
--   STRAT_EMASTACK_WAIT_BULL ko 999cca7bdf780a485f83ee916a2f41b9
--   STRAT_EMASTACK_WAIT_BULL ru a443d4fe5f8e0805503929f344971432
--   STRAT_EMASTACK_WAIT_BULL zh f8b8064e360cf9d98367f089cb108195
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
--   STRAT_EMASTACK_STILL_BEAR ar 05d142b21b7c4c0e59b6cc26823bb87d
--   STRAT_EMASTACK_STILL_BEAR en 37f9bb4fa7da5a7e8db16d01fc6cf99c
--   STRAT_EMASTACK_STILL_BEAR ko 17e614f910a489d03acce77552ce1864
--   STRAT_EMASTACK_STILL_BEAR ru 760f25e3f2d4c3fd1056424a2c1920bf
--   STRAT_EMASTACK_STILL_BEAR zh 2b25ec28f125dd23a9c460c16c0d9788
--   STRAT_EMASTACK_STILL_BULL ar 964448cd6e57e660de1ba8d72a9978b4
--   STRAT_EMASTACK_STILL_BULL en ccdf908e8579ae2207c81f357301e69d
--   STRAT_EMASTACK_STILL_BULL ko 6586148cf1c424438aa86c79250b0ad1
--   STRAT_EMASTACK_STILL_BULL ru 1eb954b261fb30adb1bc732a952e1121
--   STRAT_EMASTACK_STILL_BULL zh 85de29fcba7a85a1e295bbfbaa71426d
--   STRAT_WAITING_FOR_BUY ar 621322ba9dde2e567b2e7a26984e9e13
--   STRAT_WAITING_FOR_BUY en 91596b5f0b9e8304fae11b4d5be6fe7c
--   STRAT_WAITING_FOR_BUY ko cd0113932722cb421b270786d676844a
--   STRAT_WAITING_FOR_BUY ru 0a8c841d5754a285cc3538071b17428a
--   STRAT_WAITING_FOR_BUY zh f827bf21b49c8ff6e81ed53ea64dcc2f
--   STRAT_WAITING_FOR_SELL ar 8365bb0d2e508eeef4b40b618a391312
--   STRAT_WAITING_FOR_SELL en 22c29842b3f71de2e01693c908c8b869
--   STRAT_WAITING_FOR_SELL ko c01a4e0faebef0c13837179d63640715
--   STRAT_WAITING_FOR_SELL ru 85f5fe9b8a746003badcc8048c893877
--   STRAT_WAITING_FOR_SELL zh 697b165a1a25c80c6eed88f50b6ee944

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('STRAT_EMASTACK_WAIT_MIXED','ar','خطوط EMA الأربعة متداخلة، لذا لا يوجد اتجاه واضح الآن.'),
  ('STRAT_EMASTACK_WAIT_MIXED','en','The four EMAs are mixed, so there is no clear trend right now.'),
  ('STRAT_EMASTACK_WAIT_MIXED','ko','네 개의 EMA가 섞여 있어 지금은 뚜렷한 추세가 없습니다.'),
  ('STRAT_EMASTACK_WAIT_MIXED','ru','Четыре EMA перемешаны, поэтому чёткого тренда сейчас нет.'),
  ('STRAT_EMASTACK_WAIT_MIXED','zh','四条 EMA 交错，目前没有明确的趋势。'),
  ('STRAT_EMASTACK_WAIT_BEAR','ar','خطوط EMA الأربعة في ترتيب هابط. إشارة البيع تحتاج أولاً إلى ارتداد نحو EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BEAR','en','The four EMAs are in bearish order. A Sell needs a bounce to the EMA 20 first.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ko','네 개의 EMA가 하락 순서입니다. 매도 신호는 먼저 EMA 20까지의 반등이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ru','Четыре EMA в медвежьем порядке. Для продажи сначала нужен отскок к EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BEAR','zh','四条 EMA 呈空头排列。卖出信号需要先反弹至 EMA 20。'),
  ('STRAT_EMASTACK_WAIT_BULL','ar','خطوط EMA الأربعة في ترتيب صاعد. إشارة الشراء تحتاج أولاً إلى تراجع نحو EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BULL','en','The four EMAs are in bullish order. A Buy needs a pullback to the EMA 20 first.'),
  ('STRAT_EMASTACK_WAIT_BULL','ko','네 개의 EMA가 상승 순서입니다. 매수 신호는 먼저 EMA 20까지의 되돌림이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BULL','ru','Четыре EMA в бычьем порядке. Для покупки сначала нужен откат к EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BULL','zh','四条 EMA 呈多头排列。买入信号需要先回调至 EMA 20。'),
  ('ARENA_LINE_WAIT_LAST_SELL','ar','انتظار، آخر بيع {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','en','Wait, last Sell {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','ko','대기, 마지막 매도 {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','ru','Ждать, последняя продажа {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','zh','观望，上次卖出 {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','ar','انتظار، آخر شراء {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','en','Wait, last Buy {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','ko','대기, 마지막 매수 {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','ru','Ждать, последняя покупка {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','zh','观望，上次买入 {time}'),
  ('STRAT_EMASTACK_STILL_BEAR','ar','خطوط EMA الأربعة لا تزال في ترتيب هابط.'),
  ('STRAT_EMASTACK_STILL_BEAR','en','The four EMAs are still in bearish order.'),
  ('STRAT_EMASTACK_STILL_BEAR','ko','네 개의 EMA가 여전히 하락 순서입니다.'),
  ('STRAT_EMASTACK_STILL_BEAR','ru','Четыре EMA всё ещё в медвежьем порядке.'),
  ('STRAT_EMASTACK_STILL_BEAR','zh','四条 EMA 仍呈空头排列。'),
  ('STRAT_EMASTACK_STILL_BULL','ar','خطوط EMA الأربعة لا تزال في ترتيب صاعد.'),
  ('STRAT_EMASTACK_STILL_BULL','en','The four EMAs are still in bullish order.'),
  ('STRAT_EMASTACK_STILL_BULL','ko','네 개의 EMA가 여전히 상승 순서입니다.'),
  ('STRAT_EMASTACK_STILL_BULL','ru','Четыре EMA всё ещё в бычьем порядке.'),
  ('STRAT_EMASTACK_STILL_BULL','zh','四条 EMA 仍呈多头排列。'),
  ('STRAT_WAITING_FOR_BUY','ar','بانتظار إشارة شراء.'),
  ('STRAT_WAITING_FOR_BUY','en','Waiting for a Buy.'),
  ('STRAT_WAITING_FOR_BUY','ko','매수 신호를 기다리는 중입니다.'),
  ('STRAT_WAITING_FOR_BUY','ru','Ждём сигнала на покупку.'),
  ('STRAT_WAITING_FOR_BUY','zh','等待买入信号。'),
  ('STRAT_WAITING_FOR_SELL','ar','بانتظار إشارة بيع.'),
  ('STRAT_WAITING_FOR_SELL','en','Waiting for a Sell.'),
  ('STRAT_WAITING_FOR_SELL','ko','매도 신호를 기다리는 중입니다.'),
  ('STRAT_WAITING_FOR_SELL','ru','Ждём сигнала на продажу.'),
  ('STRAT_WAITING_FOR_SELL','zh','等待卖出信号。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('STRAT_EMASTACK_WAIT_MIXED','ar','خطوط EMA الأربعة متداخلة، لذا لا يوجد اتجاه واضح الآن.'),
  ('STRAT_EMASTACK_WAIT_MIXED','en','The four EMAs are mixed, so there is no clear trend right now.'),
  ('STRAT_EMASTACK_WAIT_MIXED','ko','네 개의 EMA가 섞여 있어 지금은 뚜렷한 추세가 없습니다.'),
  ('STRAT_EMASTACK_WAIT_MIXED','ru','Четыре EMA перемешаны, поэтому чёткого тренда сейчас нет.'),
  ('STRAT_EMASTACK_WAIT_MIXED','zh','四条 EMA 交错，目前没有明确的趋势。'),
  ('STRAT_EMASTACK_WAIT_BEAR','ar','خطوط EMA الأربعة في ترتيب هابط. إشارة البيع تحتاج أولاً إلى ارتداد نحو EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BEAR','en','The four EMAs are in bearish order. A Sell needs a bounce to the EMA 20 first.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ko','네 개의 EMA가 하락 순서입니다. 매도 신호는 먼저 EMA 20까지의 반등이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BEAR','ru','Четыре EMA в медвежьем порядке. Для продажи сначала нужен отскок к EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BEAR','zh','四条 EMA 呈空头排列。卖出信号需要先反弹至 EMA 20。'),
  ('STRAT_EMASTACK_WAIT_BULL','ar','خطوط EMA الأربعة في ترتيب صاعد. إشارة الشراء تحتاج أولاً إلى تراجع نحو EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BULL','en','The four EMAs are in bullish order. A Buy needs a pullback to the EMA 20 first.'),
  ('STRAT_EMASTACK_WAIT_BULL','ko','네 개의 EMA가 상승 순서입니다. 매수 신호는 먼저 EMA 20까지의 되돌림이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BULL','ru','Четыре EMA в бычьем порядке. Для покупки сначала нужен откат к EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BULL','zh','四条 EMA 呈多头排列。买入信号需要先回调至 EMA 20。'),
  ('ARENA_LINE_WAIT_LAST_SELL','ar','انتظار، آخر بيع {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','en','Wait, last Sell {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','ko','대기, 마지막 매도 {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','ru','Ждать, последняя продажа {time}'),
  ('ARENA_LINE_WAIT_LAST_SELL','zh','观望，上次卖出 {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','ar','انتظار، آخر شراء {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','en','Wait, last Buy {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','ko','대기, 마지막 매수 {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','ru','Ждать, последняя покупка {time}'),
  ('ARENA_LINE_WAIT_LAST_BUY','zh','观望，上次买入 {time}'),
  ('STRAT_EMASTACK_STILL_BEAR','ar','خطوط EMA الأربعة لا تزال في ترتيب هابط.'),
  ('STRAT_EMASTACK_STILL_BEAR','en','The four EMAs are still in bearish order.'),
  ('STRAT_EMASTACK_STILL_BEAR','ko','네 개의 EMA가 여전히 하락 순서입니다.'),
  ('STRAT_EMASTACK_STILL_BEAR','ru','Четыре EMA всё ещё в медвежьем порядке.'),
  ('STRAT_EMASTACK_STILL_BEAR','zh','四条 EMA 仍呈空头排列。'),
  ('STRAT_EMASTACK_STILL_BULL','ar','خطوط EMA الأربعة لا تزال في ترتيب صاعد.'),
  ('STRAT_EMASTACK_STILL_BULL','en','The four EMAs are still in bullish order.'),
  ('STRAT_EMASTACK_STILL_BULL','ko','네 개의 EMA가 여전히 상승 순서입니다.'),
  ('STRAT_EMASTACK_STILL_BULL','ru','Четыре EMA всё ещё в бычьем порядке.'),
  ('STRAT_EMASTACK_STILL_BULL','zh','四条 EMA 仍呈多头排列。'),
  ('STRAT_WAITING_FOR_BUY','ar','بانتظار إشارة شراء.'),
  ('STRAT_WAITING_FOR_BUY','en','Waiting for a Buy.'),
  ('STRAT_WAITING_FOR_BUY','ko','매수 신호를 기다리는 중입니다.'),
  ('STRAT_WAITING_FOR_BUY','ru','Ждём сигнала на покупку.'),
  ('STRAT_WAITING_FOR_BUY','zh','等待买入信号。'),
  ('STRAT_WAITING_FOR_SELL','ar','بانتظار إشارة بيع.'),
  ('STRAT_WAITING_FOR_SELL','en','Waiting for a Sell.'),
  ('STRAT_WAITING_FOR_SELL','ko','매도 신호를 기다리는 중입니다.'),
  ('STRAT_WAITING_FOR_SELL','ru','Ждём сигнала на продажу.'),
  ('STRAT_WAITING_FOR_SELL','zh','等待卖出信号。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
