-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Functions and grants for the payments and access release. `create or replace` and grants only; safe with the build that is live today (no signature, no return type
-- and no caller changes).
--
-- 1. AI refunds per day: refund_ai_usage_impl allows 20 refunds per user per UTC day (was 3). The body is 20261106a's, with only the cap changed; the app-wide daily
--    spend ceiling (AI_GLOBAL_DAILY_MAX) still bounds the cost. Before applying, compare the live body with 20261106a:
--      select pg_get_functiondef('public.refund_ai_usage_impl(uuid, date, text)'::regprocedure);
--    After applying, expect `< 20` in it:
--      select pg_get_functiondef('public.refund_ai_usage_impl(uuid, date, text)'::regprocedure) like '%refund_count, 0) < 20%';
--    The execute grants are restated, so the result does not depend on whether the function existed (see 20261106a).
--
-- 2. Muted alerts (lhq_muted_alerts / lhq_dev_muted_alerts): the signed-in role keeps SELECT only. Every write goes through /api/alert-prefs with the server
--    client (service_role), whose grants are not touched; closing an account, the alert crons and the backup use the server client too. After applying, expect only SELECT:
--      select grantee, privilege_type from information_schema.role_table_grants where table_name = 'lhq_muted_alerts' and grantee = 'authenticated';

-- ===================== PROD =====================
create or replace function public.refund_ai_usage_impl(p_user_id uuid, p_date date, p_column text)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_new  integer;
  v_pool boolean;
begin
  if p_column not in (
    'deep_count', 'quick_count', 'chat_count', 'chat_search_count', 'briefing_count',
    'thesis_check_count', 'strategy_research_count', 'shadow_account_count',
    'behavioral_bias_count', 'pine_script_count', 'hypothesis_analyze_count',
    'token_unlock_count', 'smc_snapshot_count', 'dry_powder_count',
    'macro_context_count', 'onchain_count', 'draw_structure_count'
  ) then
    raise exception 'refund_ai_usage: unknown column %', p_column using errcode = '22023';
  end if;

  v_pool := p_column in (
    'thesis_check_count', 'strategy_research_count', 'shadow_account_count',
    'behavioral_bias_count', 'pine_script_count', 'hypothesis_analyze_count',
    'token_unlock_count', 'smc_snapshot_count', 'dry_powder_count',
    'macro_context_count', 'onchain_count', 'draw_structure_count'
  );

  -- One statement, so the column and the pool move together; at most 20 refunds per user per UTC day.
  execute format(
    'update lhq_grok_usage set %I = greatest(%I - 1, 0), '
    'tool_pool_count = case when $3 then greatest(tool_pool_count - 1, 0) else tool_pool_count end, '
    'refund_count = coalesce(refund_count, 0) + 1, updated_at = now() '
    'where user_id = $1 and date = $2 and coalesce(refund_count, 0) < 20 returning %I',
    p_column, p_column, p_column
  ) into v_new using p_user_id, p_date, v_pool;

  if v_new is null then
    raise notice 'refund_ai_usage: no refund for % on % (no row, or the daily refund cap is reached)', p_user_id, p_date;
  end if;

  return v_new;
end;
$function$;

revoke all on function public.refund_ai_usage_impl(uuid, date, text) from public;
revoke all on function public.refund_ai_usage_impl(uuid, date, text) from anon;
revoke all on function public.refund_ai_usage_impl(uuid, date, text) from authenticated;
grant execute on function public.refund_ai_usage_impl(uuid, date, text) to service_role;

revoke all on public.lhq_muted_alerts from authenticated;
grant select on public.lhq_muted_alerts to authenticated;

-- ===================== DEV =====================
create or replace function public.refund_ai_usage_impl(p_user_id uuid, p_date date, p_column text)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_new  integer;
  v_pool boolean;
begin
  if p_column not in (
    'deep_count', 'quick_count', 'chat_count', 'chat_search_count', 'briefing_count',
    'thesis_check_count', 'strategy_research_count', 'shadow_account_count',
    'behavioral_bias_count', 'pine_script_count', 'hypothesis_analyze_count',
    'token_unlock_count', 'smc_snapshot_count', 'dry_powder_count',
    'macro_context_count', 'onchain_count', 'draw_structure_count'
  ) then
    raise exception 'refund_ai_usage: unknown column %', p_column using errcode = '22023';
  end if;

  v_pool := p_column in (
    'thesis_check_count', 'strategy_research_count', 'shadow_account_count',
    'behavioral_bias_count', 'pine_script_count', 'hypothesis_analyze_count',
    'token_unlock_count', 'smc_snapshot_count', 'dry_powder_count',
    'macro_context_count', 'onchain_count', 'draw_structure_count'
  );

  -- One statement, so the column and the pool move together; at most 20 refunds per user per UTC day.
  execute format(
    'update lhq_dev_grok_usage set %I = greatest(%I - 1, 0), '
    'tool_pool_count = case when $3 then greatest(tool_pool_count - 1, 0) else tool_pool_count end, '
    'refund_count = coalesce(refund_count, 0) + 1, updated_at = now() '
    'where user_id = $1 and date = $2 and coalesce(refund_count, 0) < 20 returning %I',
    p_column, p_column, p_column
  ) into v_new using p_user_id, p_date, v_pool;

  if v_new is null then
    raise notice 'refund_ai_usage: no refund for % on % (no row, or the daily refund cap is reached)', p_user_id, p_date;
  end if;

  return v_new;
end;
$function$;

revoke all on function public.refund_ai_usage_impl(uuid, date, text) from public;
revoke all on function public.refund_ai_usage_impl(uuid, date, text) from anon;
revoke all on function public.refund_ai_usage_impl(uuid, date, text) from authenticated;
grant execute on function public.refund_ai_usage_impl(uuid, date, text) to service_role;

revoke all on public.lhq_dev_muted_alerts from authenticated;
grant select on public.lhq_dev_muted_alerts to authenticated;
