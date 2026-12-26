-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Arena: a strategy call skipped because the price had already moved too far (lib/strategies/chaseGate.ts).
-- ar, en, ko, ru, zh; upserts only. md5 of each value:
--   STRAT_WAIT_CHASED ar 6f01f41267376a024c5cd1ff59cf12a7
--   STRAT_WAIT_CHASED en 10d2ba6af053e2b8aafb921c4a003050
--   STRAT_WAIT_CHASED ko d329108c82960e784796929b882ebbcc
--   STRAT_WAIT_CHASED ru 1d65290c20ae667ebbdf2915e2002ac6
--   STRAT_WAIT_CHASED zh 4d84c1762d1bab2f56f48cbe0d2a726c

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('STRAT_WAIT_CHASED','ar','تم تخطي الإشارة: كان السعر قد تحرك كثيرًا بالفعل.'),
  ('STRAT_WAIT_CHASED','en','Signal skipped: the price had already moved too far.'),
  ('STRAT_WAIT_CHASED','ko','신호 건너뜀: 가격이 이미 너무 많이 움직였습니다.'),
  ('STRAT_WAIT_CHASED','ru','Сигнал пропущен: цена уже ушла слишком далеко.'),
  ('STRAT_WAIT_CHASED','zh','已跳过信号：价格此前已走得太远。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('STRAT_WAIT_CHASED','ar','تم تخطي الإشارة: كان السعر قد تحرك كثيرًا بالفعل.'),
  ('STRAT_WAIT_CHASED','en','Signal skipped: the price had already moved too far.'),
  ('STRAT_WAIT_CHASED','ko','신호 건너뜀: 가격이 이미 너무 많이 움직였습니다.'),
  ('STRAT_WAIT_CHASED','ru','Сигнал пропущен: цена уже ушла слишком далеко.'),
  ('STRAT_WAIT_CHASED','zh','已跳过信号：价格此前已走得太远。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
