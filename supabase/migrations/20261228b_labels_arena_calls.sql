-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Arena: a strategy call skipped because its stop would sit right at the entry price (row 240, lib/strategies/chaseGate.ts).
-- ar, en, ko, ru, zh; upserts only. md5 of each value:
--   STRAT_WAIT_STOP_AT_ENTRY ar 78f4caa9c3a0e05e707efbc343bc78d9
--   STRAT_WAIT_STOP_AT_ENTRY en a1aaf23c5c2d43d9794d6719436d83d6
--   STRAT_WAIT_STOP_AT_ENTRY ko 0dcaf3597e934016799b4eec9c35fee3
--   STRAT_WAIT_STOP_AT_ENTRY ru bed08cb0db243a7809945af766f284e9
--   STRAT_WAIT_STOP_AT_ENTRY zh fe10ec2cde5b6049e09f137019a64676

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('STRAT_WAIT_STOP_AT_ENTRY','ar','تم تخطي الإشارة: سيكون وقف الخسارة عند سعر الدخول تمامًا.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','en','Signal skipped: the stop would sit right at the entry price.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','ko','신호 건너뜀: 손절가가 진입가와 같은 위치에 놓이게 됩니다.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','ru','Сигнал пропущен: стоп оказался бы прямо на цене входа.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','zh','已跳过信号：止损将恰好位于入场价。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('STRAT_WAIT_STOP_AT_ENTRY','ar','تم تخطي الإشارة: سيكون وقف الخسارة عند سعر الدخول تمامًا.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','en','Signal skipped: the stop would sit right at the entry price.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','ko','신호 건너뜀: 손절가가 진입가와 같은 위치에 놓이게 됩니다.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','ru','Сигнал пропущен: стоп оказался бы прямо на цене входа.'),
  ('STRAT_WAIT_STOP_AT_ENTRY','zh','已跳过信号：止损将恰好位于入场价。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
