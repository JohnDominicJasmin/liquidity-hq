-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Arena's coin lock line for a trial account (PM 2026-12-29, next batch A): the trial covers BTC, ETH and SOL; the Free line is unchanged.
-- New keys only, so there are no old values to keep. Upserts only. 4 rows.
-- md5 of each value:
--   ARENA_COIN_LOCK_LINE_TRIAL en 87ddfafcc44c98b78b21a5c49aff1f61
--   ARENA_COIN_LOCK_LINE_TRIAL ko 84f59a372c12b0a1fbb0c6f2e2addbc6
--   ARENA_COIN_LOCK_LINE_TRIAL zh 2d2c8efc2c69f5ff9da8d2fd1a18717e
--   ARENA_COIN_LOCK_LINE_TRIAL ru a42f42bb4f0b134353a31dbf3164977b

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('ARENA_COIN_LOCK_LINE_TRIAL','en','Buy/Sell signals, Quick Research and Deep Research for {coin} come with paid Pro. Your trial includes BTC, ETH and SOL.'),
  ('ARENA_COIN_LOCK_LINE_TRIAL','ko','{coin}의 매수/매도 신호, 빠른 리서치, 심층 리서치는 유료 Pro에서 이용할 수 있습니다. 체험 기간에는 BTC, ETH, SOL이 포함됩니다.'),
  ('ARENA_COIN_LOCK_LINE_TRIAL','zh','{coin} 的买入/卖出信号、快速研究和深度研究需要付费 Pro。您的试用包含 BTC、ETH 和 SOL。'),
  ('ARENA_COIN_LOCK_LINE_TRIAL','ru','Сигналы покупки/продажи, быстрое и глубокое исследование для {coin} входят в платный Pro. В ваш пробный период входят BTC, ETH и SOL.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('ARENA_COIN_LOCK_LINE_TRIAL','en','Buy/Sell signals, Quick Research and Deep Research for {coin} come with paid Pro. Your trial includes BTC, ETH and SOL.'),
  ('ARENA_COIN_LOCK_LINE_TRIAL','ko','{coin}의 매수/매도 신호, 빠른 리서치, 심층 리서치는 유료 Pro에서 이용할 수 있습니다. 체험 기간에는 BTC, ETH, SOL이 포함됩니다.'),
  ('ARENA_COIN_LOCK_LINE_TRIAL','zh','{coin} 的买入/卖出信号、快速研究和深度研究需要付费 Pro。您的试用包含 BTC、ETH 和 SOL。'),
  ('ARENA_COIN_LOCK_LINE_TRIAL','ru','Сигналы покупки/продажи, быстрое и глубокое исследование для {coin} входят в платный Pro. В ваш пробный период входят BTC, ETH и SOL.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
