-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Arena: the factor chip that read "Whale CVD" says "CVD divergence" (row 230): it shows price against net buying of all trades, not whales; the same
-- words the Alerts page already uses for this reading (ALERTS_CVD_TITLE; Russian takes the word its CVD definition already uses). The key is unchanged.
-- ar, en, ko, ru, zh; upserts only. md5 of each value:
--   ARENA_FCHIP_WHALE_CVD ar d3bf5cb85cf09aec43c99a559145bc57
--   ARENA_FCHIP_WHALE_CVD en a366962e06c5d3bb6cddc04024d6b6e3
--   ARENA_FCHIP_WHALE_CVD ko bad1d0851892e488a2fce3f49584ed0a
--   ARENA_FCHIP_WHALE_CVD ru 2952256f97f41db6fab1b047d16d5b67
--   ARENA_FCHIP_WHALE_CVD zh 0703e57061362a676b9f136cf8edc79e

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('ARENA_FCHIP_WHALE_CVD','ar','تباعد CVD'),
  ('ARENA_FCHIP_WHALE_CVD','en','CVD divergence'),
  ('ARENA_FCHIP_WHALE_CVD','ko','CVD 다이버전스'),
  ('ARENA_FCHIP_WHALE_CVD','ru','Дивергенция CVD'),
  ('ARENA_FCHIP_WHALE_CVD','zh','CVD 背离')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('ARENA_FCHIP_WHALE_CVD','ar','تباعد CVD'),
  ('ARENA_FCHIP_WHALE_CVD','en','CVD divergence'),
  ('ARENA_FCHIP_WHALE_CVD','ko','CVD 다이버전스'),
  ('ARENA_FCHIP_WHALE_CVD','ru','Дивергенция CVD'),
  ('ARENA_FCHIP_WHALE_CVD','zh','CVD 背离')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
