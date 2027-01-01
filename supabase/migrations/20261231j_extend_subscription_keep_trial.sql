-- APPLIED: the PROD block on 2026-12-31 17:36 UTC (release v2027.01.01); the DEV block before it, 31 Dec 2026. Apply BEFORE the deploy that calls it: the PROD block on
-- qdpwhnvmhqgzijuwopso, the DEV block on wdtjhrilakoitfcezxpx. Additive only: one nullable column and one NEW function; no DROP, no DELETE, and
-- lhq_extend_subscription / lhq_dev_extend_subscription (20261106b) are NOT touched, so the running site's six-argument call works throughout.
-- The new code calls *_extend_subscription_keep_trial and falls back to the old function while this one is missing (lib/extendSubscription.ts).
-- Check after applying (read only): select proname, pronargs from pg_proc where proname like 'lhq%extend_subscription%';  -- both names, 6 arguments each.

-- ===================== PROD =====================
BEGIN;

/* The trial time left at the payment, kept for the Settings line "Pro until {date}, including {n} days left from your trial". Additive; null = none. */
alter table public.lhq_user_subscriptions add column if not exists trial_added_seconds integer;

/* THE GRANT THAT KEEPS THE TRIAL TIME LEFT (PM, 31 Dec). A NEW NAME on purpose: lhq_extend_subscription (six arguments, migration 20261106b) stays exactly
   as it is, so the running site's calls keep working while this is deployed. Same arguments, same lock, same admin-grant rule, one addition:
   when the payment is made while the trial runs (trial_ends_at later than p_now, the payment's own time) and no paid period is running, the exact
   time left (trial_ends_at - p_now) is added after the paid period, the trial ends at the payment, and the added seconds are recorded. A later
   payment finds the trial already ended, so the time is added once. */
CREATE OR REPLACE FUNCTION public.lhq_extend_subscription_keep_trial(
  p_user_id uuid, p_months int, p_days int, p_plan text, p_provider text, p_now timestamptz
) RETURNS TABLE (outcome text, period_end timestamptz, trial_added_seconds integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET TimeZone TO 'UTC'
AS $function$
declare
  v_end timestamptz;
  v_trial timestamptz;
  v_bonus interval := interval '0';
begin
  if exists (
    select 1 from lhq_user_subscriptions
    where user_id = p_user_id and role = 'pro' and current_period_end is null and billing_provider is null
  ) then
    return query select 'admin_grant'::text, null::timestamptz, null::integer;
    return;
  end if;

  /* The row is locked before it is read, so two payments landing together serialise here and the second finds the first one's result. */
  select s.current_period_end, s.trial_ends_at into v_end, v_trial
    from lhq_user_subscriptions s where s.user_id = p_user_id for update;
  /* Only a payment made INSIDE the trial counts: p_now is the payment's own time and can be earlier than the trial (a payment claimed later by an
     account made after it). The sign-up trigger gives 14 days (20261208p), so the trial began at trial_ends_at - 14 days, and the time added is
     never more than 14 days. */
  if v_trial is not null and v_trial > p_now and p_now >= v_trial - interval '14 days' and (v_end is null or v_end <= p_now) then
    v_bonus := v_trial - p_now;
  end if;

  return query
  insert into lhq_user_subscriptions as s
    (user_id, role, current_period_end, billing_provider, plan, updated_at)
  values
    (p_user_id, 'pro', lhq_add_period(p_now, p_months, p_days), p_provider, p_plan, p_now)
  on conflict (user_id) do update set
    role = 'pro',
    current_period_end = lhq_add_period(greatest(coalesce(s.current_period_end, p_now), p_now), p_months, p_days) + v_bonus,
    trial_ends_at = case when v_bonus > interval '0' then p_now else s.trial_ends_at end,
    trial_added_seconds = case when v_bonus > interval '0' then extract(epoch from v_bonus)::integer else s.trial_added_seconds end,
    billing_provider = p_provider,
    plan = coalesce(p_plan, s.plan),
    updated_at = p_now
  returning 'granted'::text, s.current_period_end, extract(epoch from v_bonus)::integer;   -- what THIS grant added (0 for a renewal)
end;
$function$;

revoke all on function public.lhq_extend_subscription_keep_trial(uuid, int, int, text, text, timestamptz) from public;
revoke all on function public.lhq_extend_subscription_keep_trial(uuid, int, int, text, text, timestamptz) from anon;
revoke all on function public.lhq_extend_subscription_keep_trial(uuid, int, int, text, text, timestamptz) from authenticated;
grant execute on function public.lhq_extend_subscription_keep_trial(uuid, int, int, text, text, timestamptz) to service_role;

COMMIT;

-- ===================== DEV =====================
BEGIN;

/* The trial time left at the payment, kept for the Settings line "Pro until {date}, including {n} days left from your trial". Additive; null = none. */
alter table public.lhq_dev_user_subscriptions add column if not exists trial_added_seconds integer;

/* THE GRANT THAT KEEPS THE TRIAL TIME LEFT (PM, 31 Dec). A NEW NAME on purpose: lhq_dev_extend_subscription (six arguments, migration 20261106b) stays exactly
   as it is, so the running site's calls keep working while this is deployed. Same arguments, same lock, same admin-grant rule, one addition:
   when the payment is made while the trial runs (trial_ends_at later than p_now, the payment's own time) and no paid period is running, the exact
   time left (trial_ends_at - p_now) is added after the paid period, the trial ends at the payment, and the added seconds are recorded. A later
   payment finds the trial already ended, so the time is added once. */
CREATE OR REPLACE FUNCTION public.lhq_dev_extend_subscription_keep_trial(
  p_user_id uuid, p_months int, p_days int, p_plan text, p_provider text, p_now timestamptz
) RETURNS TABLE (outcome text, period_end timestamptz, trial_added_seconds integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET TimeZone TO 'UTC'
AS $function$
declare
  v_end timestamptz;
  v_trial timestamptz;
  v_bonus interval := interval '0';
begin
  if exists (
    select 1 from lhq_dev_user_subscriptions
    where user_id = p_user_id and role = 'pro' and current_period_end is null and billing_provider is null
  ) then
    return query select 'admin_grant'::text, null::timestamptz, null::integer;
    return;
  end if;

  /* The row is locked before it is read, so two payments landing together serialise here and the second finds the first one's result. */
  select s.current_period_end, s.trial_ends_at into v_end, v_trial
    from lhq_dev_user_subscriptions s where s.user_id = p_user_id for update;
  /* Only a payment made INSIDE the trial counts: p_now is the payment's own time and can be earlier than the trial (a payment claimed later by an
     account made after it). The sign-up trigger gives 14 days (20261208p), so the trial began at trial_ends_at - 14 days, and the time added is
     never more than 14 days. */
  if v_trial is not null and v_trial > p_now and p_now >= v_trial - interval '14 days' and (v_end is null or v_end <= p_now) then
    v_bonus := v_trial - p_now;
  end if;

  return query
  insert into lhq_dev_user_subscriptions as s
    (user_id, role, current_period_end, billing_provider, plan, updated_at)
  values
    (p_user_id, 'pro', lhq_dev_add_period(p_now, p_months, p_days), p_provider, p_plan, p_now)
  on conflict (user_id) do update set
    role = 'pro',
    current_period_end = lhq_dev_add_period(greatest(coalesce(s.current_period_end, p_now), p_now), p_months, p_days) + v_bonus,
    trial_ends_at = case when v_bonus > interval '0' then p_now else s.trial_ends_at end,
    trial_added_seconds = case when v_bonus > interval '0' then extract(epoch from v_bonus)::integer else s.trial_added_seconds end,
    billing_provider = p_provider,
    plan = coalesce(p_plan, s.plan),
    updated_at = p_now
  returning 'granted'::text, s.current_period_end, extract(epoch from v_bonus)::integer;   -- what THIS grant added (0 for a renewal)
end;
$function$;

revoke all on function public.lhq_dev_extend_subscription_keep_trial(uuid, int, int, text, text, timestamptz) from public;
revoke all on function public.lhq_dev_extend_subscription_keep_trial(uuid, int, int, text, text, timestamptz) from anon;
revoke all on function public.lhq_dev_extend_subscription_keep_trial(uuid, int, int, text, text, timestamptz) from authenticated;
grant execute on function public.lhq_dev_extend_subscription_keep_trial(uuid, int, int, text, text, timestamptz) to service_role;

COMMIT;
