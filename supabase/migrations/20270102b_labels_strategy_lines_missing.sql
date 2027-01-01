-- NOT YET APPLIED TO ANY DATABASE. Held with the next release (row 368, PM 1 Jan 2027); PM applies it after reading. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The line under the EMA 9/20/50/100 + MA 200 strategy's call on 1W and 1M that names the lines without enough history there. en, ko, zh, ru. A new key: upsert only, nothing to restore.
-- 4 rows. md5 of each value (key locale md5), for the read-back:
--   STRAT_LINES_MISSING en dda03331416fac9da125b56b93116f16
--   STRAT_LINES_MISSING ko d4526e7cf13efa4401d4ca8cc236381c
--   STRAT_LINES_MISSING zh 872cae33ab6a8d9c5437881fa7a353ba
--   STRAT_LINES_MISSING ru 6870bb4cdad83e2c519569363c3210d5

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('STRAT_LINES_MISSING','en','Not drawn yet on {tf}: {missing}. {need} {tf} candles are needed; {have} loaded.'),
  ('STRAT_LINES_MISSING','ko','{tf}에서 아직 그려지지 않음: {missing}. {tf} 캔들 {need}개가 필요하며, {have}개를 불러왔습니다.'),
  ('STRAT_LINES_MISSING','zh','{tf} 上尚未绘制：{missing}。需要 {need} 根 {tf} K线；已加载 {have} 根。'),
  ('STRAT_LINES_MISSING','ru','На {tf} ещё не нарисовано: {missing}. Нужно {need} свечей {tf}; загружено {have}.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('STRAT_LINES_MISSING','en','Not drawn yet on {tf}: {missing}. {need} {tf} candles are needed; {have} loaded.'),
  ('STRAT_LINES_MISSING','ko','{tf}에서 아직 그려지지 않음: {missing}. {tf} 캔들 {need}개가 필요하며, {have}개를 불러왔습니다.'),
  ('STRAT_LINES_MISSING','zh','{tf} 上尚未绘制：{missing}。需要 {need} 根 {tf} K线；已加载 {have} 根。'),
  ('STRAT_LINES_MISSING','ru','На {tf} ещё не нарисовано: {missing}. Нужно {need} свечей {tf}; загружено {have}.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
