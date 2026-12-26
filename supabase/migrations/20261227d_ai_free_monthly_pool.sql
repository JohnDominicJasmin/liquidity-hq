-- THE PRICE RELEASE (#1630), after the early release: run order 20261227b, c, d, e BEFORE the deploy, 20261227f AFTER it (see each file). FOR THE NEXT RELEASE AFTER v2026.12.26 (not in v2026.12.25 or v2026.12.26): the monthly AI limit for free and trial users (feature/free-ai-monthly-limit, #1630). It is not
-- on dev yet; run it with the release that ships that branch. RUN ORDER: BEFORE the deploy that reads it (the new build calls lhq_ai_spend_unpaid_since; without the
-- function a free or trial call is refused as unreadable, so apply first).
-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
--
-- Owner, 25 Dec 2026: "Limit AI to $100 a month for free and trial users. Paying members are never stopped."
-- 1. Each NEW ledger row records whether its account was paying at the time of the call (`paying`), set by a trigger from the subscription row:
--    Pro with a paid period not yet over, within the app's 48-hour grace for a late renewal (lib/paidPeriod.ts PAID_GRACE_MS), or an admin grant
--    with no end, is paying; everything else (free, trial, lapsed, no row) is not. A scheduled job's row has no account and stays unmarked.
-- 2. lhq_ai_spend_unpaid_since(p_since) sums the measured cost of the rows that were NOT paying. Rows written before this migration have no
--    `paying`: they count when their account is not paying NOW (the best that can be known about them), so a busy paying member's old rows
--    never switch free users off. Rows with no account (scheduled jobs) never count toward the pool.
-- ADDITIVE: one nullable column, one trigger, one function. No row is changed.

-- ===================== PROD =====================
alter table public.lhq_ai_call_log add column if not exists paying boolean;

create or replace function public.lhq_ai_call_log_set_paying() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.paying is null and new.user_id is not null then
    select (s.role = 'pro' and (s.current_period_end is null or s.current_period_end + interval '48 hours' > now()))
      into new.paying
      from lhq_user_subscriptions s where s.user_id = new.user_id;
    new.paying := coalesce(new.paying, false);
  end if;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'lhq_ai_call_log_set_paying') then
    create trigger lhq_ai_call_log_set_paying before insert on public.lhq_ai_call_log
      for each row execute function public.lhq_ai_call_log_set_paying();
  end if;
end $$;

create or replace function public.lhq_ai_spend_unpaid_since(p_since timestamptz)
returns table(cost float8, null_search int, null_other int)
language sql stable security definer set search_path = public as $$
  select
    coalesce(sum(l.cost_usd), 0)::float8,
    count(*) filter (where l.cost_usd is null and l.call_type = 'chat_search')::int,
    count(*) filter (where l.cost_usd is null and l.call_type is distinct from 'chat_search')::int
  from lhq_ai_call_log l
  left join lhq_user_subscriptions s on s.user_id = l.user_id
  where l.created_at >= p_since
    and (l.paying = false
      or (l.paying is null and l.user_id is not null and not coalesce(s.role = 'pro' and (s.current_period_end is null or s.current_period_end + interval '48 hours' > now()), false)));
$$;
revoke execute on function public.lhq_ai_spend_unpaid_since(timestamptz) from public, anon, authenticated;
grant  execute on function public.lhq_ai_spend_unpaid_since(timestamptz) to service_role;
revoke execute on function public.lhq_ai_call_log_set_paying() from public, anon, authenticated;

-- ===================== DEV =====================
alter table public.lhq_dev_ai_call_log add column if not exists paying boolean;

create or replace function public.lhq_dev_ai_call_log_set_paying() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.paying is null and new.user_id is not null then
    select (s.role = 'pro' and (s.current_period_end is null or s.current_period_end + interval '48 hours' > now()))
      into new.paying
      from lhq_dev_user_subscriptions s where s.user_id = new.user_id;
    new.paying := coalesce(new.paying, false);
  end if;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'lhq_dev_ai_call_log_set_paying') then
    create trigger lhq_dev_ai_call_log_set_paying before insert on public.lhq_dev_ai_call_log
      for each row execute function public.lhq_dev_ai_call_log_set_paying();
  end if;
end $$;

create or replace function public.lhq_ai_spend_unpaid_since(p_since timestamptz)
returns table(cost float8, null_search int, null_other int)
language sql stable security definer set search_path = public as $$
  select
    coalesce(sum(l.cost_usd), 0)::float8,
    count(*) filter (where l.cost_usd is null and l.call_type = 'chat_search')::int,
    count(*) filter (where l.cost_usd is null and l.call_type is distinct from 'chat_search')::int
  from lhq_dev_ai_call_log l
  left join lhq_dev_user_subscriptions s on s.user_id = l.user_id
  where l.created_at >= p_since
    and (l.paying = false
      or (l.paying is null and l.user_id is not null and not coalesce(s.role = 'pro' and (s.current_period_end is null or s.current_period_end + interval '48 hours' > now()), false)));
$$;
revoke execute on function public.lhq_ai_spend_unpaid_since(timestamptz) from public, anon, authenticated;
grant  execute on function public.lhq_ai_spend_unpaid_since(timestamptz) to service_role;
revoke execute on function public.lhq_dev_ai_call_log_set_paying() from public, anon, authenticated;
