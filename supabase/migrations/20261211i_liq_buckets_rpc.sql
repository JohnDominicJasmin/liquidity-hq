-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The Arena liquidation layer reads its 2h-to-1M look-back (up to 7 days) as one row per coin, venue and price bucket instead of every stored event: BTC alone holds
-- over 12,000 rows in 7 days, past what a page-by-page read can take. Buckets are 0.25% of the price wide (geometric, so one width serves every coin and every price),
-- each carries its dollar totals by side and its dollar-weighted price. Runs with the caller's own rights (same read the page already does on the table); no table changes.

-- ===================== PROD =====================
create or replace function lhq_liq_buckets(p_coins text[], p_since bigint, p_width numeric default 0.0025)
returns table (coin text, source text, price numeric, long_usd numeric, short_usd numeric)
language sql stable security invoker set search_path = public as $$
  select e.coin, e.source,
         sum(e.price * e.usd) / nullif(sum(e.usd), 0) as price,
         sum(case when e.side = 'LONG'  then e.usd else 0 end) as long_usd,
         sum(case when e.side = 'SHORT' then e.usd else 0 end) as short_usd
  from lhq_liq_events e
  where e.coin = any(p_coins) and e.ts >= p_since and e.price > 0 and e.usd > 0
  group by e.coin, e.source, floor(ln(e.price) / ln(1 + p_width))
  order by sum(e.usd) desc
  limit 1000
$$;
grant execute on function lhq_liq_buckets(text[], bigint, numeric) to anon, authenticated, service_role;

-- ===================== DEV =====================
create or replace function lhq_dev_liq_buckets(p_coins text[], p_since bigint, p_width numeric default 0.0025)
returns table (coin text, source text, price numeric, long_usd numeric, short_usd numeric)
language sql stable security invoker set search_path = public as $$
  select e.coin, e.source,
         sum(e.price * e.usd) / nullif(sum(e.usd), 0) as price,
         sum(case when e.side = 'LONG'  then e.usd else 0 end) as long_usd,
         sum(case when e.side = 'SHORT' then e.usd else 0 end) as short_usd
  from lhq_dev_liq_events e
  where e.coin = any(p_coins) and e.ts >= p_since and e.price > 0 and e.usd > 0
  group by e.coin, e.source, floor(ln(e.price) / ln(1 + p_width))
  order by sum(e.usd) desc
  limit 1000
$$;
grant execute on function lhq_dev_liq_buckets(text[], bigint, numeric) to anon, authenticated, service_role;
