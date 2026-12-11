-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; the DEV block is commented out ("-- "): uncomment it to apply it to the dev project (wdtjhrilakoitfcezxpx), and never run this file whole against prod.
-- Bounty #1651 (data integrity, PM 2026-12-09): "Liquidation events stored in mixed contract units". Binance and Bybit quote 1000x and 10000x coins per 1000 or 10000 tokens, and for sats, tag, toshi and turbo the two venues differ, so one coin's stored rows held two scales.
-- 1. A `per_token` mark on every row. The collector (lib/liqCollector.ts) now converts a row by the symbol the venue sent before writing it and marks it; this migration converts the rows already stored (21 coin and venue pairs) and marks all of them.
-- 2. lhq_liq_buckets returns the mark and groups by it, so a bucket never mixes units.
-- ORDER: apply this BEFORE the deploy that carries the collector change (the collector writes the new column). After that deploy, run the two `update` statements once more to mark the rows written in between.

-- ===================== PROD =====================
alter table lhq_liq_events add column if not exists per_token boolean not null default false;

-- ONE-OFF, safe to run again: stored rows hold the price the venue quotes, per 1000 tokens (1000PEPE), per 10000 (10000SATS on Bybit) and so on. Convert them to per-token and mark them.
-- Run it again after the new collector is live: any row an older collector wrote in between is still unmarked and is converted then; marked rows are never touched twice.
update lhq_liq_events e set price = e.price * v.f, per_token = true
from (values
  ('BONK','BB',0.001),
  ('BONK','BN',0.001),
  ('CAT','BB',0.001),
  ('CAT','BN',0.001),
  ('FLOKI','BB',0.001),
  ('FLOKI','BN',0.001),
  ('LUNC','BB',0.001),
  ('LUNC','BN',0.001),
  ('MOG','BB',0.000001),
  ('MOG','BN',0.000001),
  ('PEPE','BB',0.001),
  ('PEPE','BN',0.001),
  ('RATS','BB',0.001),
  ('RATS','BN',0.001),
  ('SATS','BB',0.0001),
  ('SATS','BN',0.001),
  ('TAG','BB',0.001),
  ('TOSHI','BB',0.001),
  ('TURBO','BB',0.001),
  ('XEC','BB',0.001),
  ('XEC','BN',0.001)
) as v(coin, source, f)
where e.coin = v.coin and e.source = v.source and not e.per_token;
update lhq_liq_events set per_token = true where not per_token;

-- The buckets never mix a marked and an unmarked row (the read converts an unmarked bucket by its venue's factor, a marked one is already per-token).
drop function if exists lhq_liq_buckets(text[], bigint, numeric);
create function lhq_liq_buckets(p_coins text[], p_since bigint, p_width numeric default 0.0025)
returns table (coin text, source text, per_token boolean, price numeric, long_usd numeric, short_usd numeric)
language sql stable security invoker set search_path = public as $$
  -- The caller is anon, so every argument is clamped here: at most 5 coin names, at most 8 days back (ts is Unix milliseconds), a bucket width between 0.1% and 5%.
  select e.coin, e.source, e.per_token,
         sum(e.price * e.usd) / nullif(sum(e.usd), 0) as price,
         sum(case when e.side = 'LONG'  then e.usd else 0 end) as long_usd,
         sum(case when e.side = 'SHORT' then e.usd else 0 end) as short_usd
  from lhq_liq_events e
  where e.coin = any(p_coins[1:5])
    and e.ts >= greatest(coalesce(p_since, 0), (extract(epoch from now()) * 1000)::bigint - 8 * 86400000)
    and e.price > 0 and e.usd > 0
  group by e.coin, e.source, e.per_token, floor(ln(e.price) / ln(1 + least(greatest(coalesce(p_width, 0.0025), 0.001), 0.05)))
  order by sum(e.usd) desc
  limit 1000
$$;
grant execute on function lhq_liq_buckets(text[], bigint, numeric) to anon, authenticated, service_role;

-- ===================== DEV (wdtjhrilakoitfcezxpx) =====================
-- alter table lhq_dev_liq_events add column if not exists per_token boolean not null default false;
--
-- -- ONE-OFF, safe to run again: stored rows hold the price the venue quotes, per 1000 tokens (1000PEPE), per 10000 (10000SATS on Bybit) and so on. Convert them to per-token and mark them.
-- -- Run it again after the new collector is live: any row an older collector wrote in between is still unmarked and is converted then; marked rows are never touched twice.
-- update lhq_dev_liq_events e set price = e.price * v.f, per_token = true
-- from (values
--   ('BONK','BB',0.001),
--   ('BONK','BN',0.001),
--   ('CAT','BB',0.001),
--   ('CAT','BN',0.001),
--   ('FLOKI','BB',0.001),
--   ('FLOKI','BN',0.001),
--   ('LUNC','BB',0.001),
--   ('LUNC','BN',0.001),
--   ('MOG','BB',0.000001),
--   ('MOG','BN',0.000001),
--   ('PEPE','BB',0.001),
--   ('PEPE','BN',0.001),
--   ('RATS','BB',0.001),
--   ('RATS','BN',0.001),
--   ('SATS','BB',0.0001),
--   ('SATS','BN',0.001),
--   ('TAG','BB',0.001),
--   ('TOSHI','BB',0.001),
--   ('TURBO','BB',0.001),
--   ('XEC','BB',0.001),
--   ('XEC','BN',0.001)
-- ) as v(coin, source, f)
-- where e.coin = v.coin and e.source = v.source and not e.per_token;
-- update lhq_dev_liq_events set per_token = true where not per_token;
--
-- -- The buckets never mix a marked and an unmarked row (the read converts an unmarked bucket by its venue's factor, a marked one is already per-token).
-- drop function if exists lhq_dev_liq_buckets(text[], bigint, numeric);
-- create function lhq_dev_liq_buckets(p_coins text[], p_since bigint, p_width numeric default 0.0025)
-- returns table (coin text, source text, per_token boolean, price numeric, long_usd numeric, short_usd numeric)
-- language sql stable security invoker set search_path = public as $$
--   -- The caller is anon, so every argument is clamped here: at most 5 coin names, at most 8 days back (ts is Unix milliseconds), a bucket width between 0.1% and 5%.
--   select e.coin, e.source, e.per_token,
--          sum(e.price * e.usd) / nullif(sum(e.usd), 0) as price,
--          sum(case when e.side = 'LONG'  then e.usd else 0 end) as long_usd,
--          sum(case when e.side = 'SHORT' then e.usd else 0 end) as short_usd
--   from lhq_dev_liq_events e
--   where e.coin = any(p_coins[1:5])
--     and e.ts >= greatest(coalesce(p_since, 0), (extract(epoch from now()) * 1000)::bigint - 8 * 86400000)
--     and e.price > 0 and e.usd > 0
--   group by e.coin, e.source, e.per_token, floor(ln(e.price) / ln(1 + least(greatest(coalesce(p_width, 0.0025), 0.001), 0.05)))
--   order by sum(e.usd) desc
--   limit 1000
-- $$;
-- grant execute on function lhq_dev_liq_buckets(text[], bigint, numeric) to anon, authenticated, service_role;
--