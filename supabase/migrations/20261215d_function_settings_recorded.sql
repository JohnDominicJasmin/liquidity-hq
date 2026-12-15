-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- STRUCTURAL, ADDITIVE, A NO-OP ON THE LIVE DATABASES. Records in the repo the function settings both projects already carry (read-only check by PM, 2026-12-11, 08:10Z):
-- the public functions run with search_path = public (two of them also with TimeZone = UTC, one with an empty search_path). They were set from the dashboard,
-- outside the migration files, so a database rebuilt from the files alone would lose them (#1157). Each statement is `alter function ... set ...`, safe to run twice.
-- The loop finds each function by NAME in schema public and uses its own identity arguments, so no signature is guessed; a name that does not exist is skipped.

-- ===================== PROD =====================
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as fn, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.proname in (
        'hook_restrict_signup_velocity', 'increment_ai_usage', 'increment_ai_usage_impl', 'increment_global_ai_usage',
        'lhq_ai_spend_all_since', 'lhq_ai_spend_user_since', 'lhq_enforce_active_alert_cap', 'lhq_enforce_row_cap',
        'lhq_grant_signup_trial', 'lhq_normalize_trial_email', 'lhq_rate_limit_hit', 'lhq_record_api_health',
        'lhq_resolve_alert_outcomes', 'lhq_sync_user_status', 'lhq_user_id_by_email', 'refund_ai_usage', 'refund_ai_usage_impl')
  loop
    execute format('alter function %s set search_path = public', r.fn);
  end loop;

  for r in
    select p.oid::regprocedure as fn
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and p.proname in ('lhq_add_period', 'lhq_extend_subscription')
  loop
    execute format('alter function %s set search_path = public', r.fn);
    execute format('alter function %s set timezone = ''UTC''', r.fn);
  end loop;

  for r in
    select p.oid::regprocedure as fn
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and p.proname = 'lhq_password_after_confirmation'
  loop
    execute format('alter function %s set search_path = ''''', r.fn);
  end loop;
end $$;

-- ===================== DEV =====================
-- The dev project names the lhq_ functions lhq_dev_ (and has two more, lhq_dev_liq_buckets and lhq_dev_trial_fingerprint, that production does not).
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as fn
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.proname in (
        'hook_restrict_signup_velocity', 'increment_ai_usage', 'increment_ai_usage_impl', 'increment_global_ai_usage',
        'lhq_dev_ai_spend_all_since', 'lhq_dev_ai_spend_user_since', 'lhq_dev_enforce_active_alert_cap', 'lhq_dev_enforce_row_cap',
        'lhq_dev_grant_signup_trial', 'lhq_dev_normalize_trial_email', 'lhq_dev_rate_limit_hit', 'lhq_dev_record_api_health',
        'lhq_dev_resolve_alert_outcomes', 'lhq_dev_sync_user_status', 'lhq_dev_user_id_by_email', 'refund_ai_usage', 'refund_ai_usage_impl',
        'lhq_dev_liq_buckets', 'lhq_dev_trial_fingerprint')
  loop
    execute format('alter function %s set search_path = public', r.fn);
  end loop;

  for r in
    select p.oid::regprocedure as fn
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and p.proname in ('lhq_dev_add_period', 'lhq_dev_extend_subscription')
  loop
    execute format('alter function %s set search_path = public', r.fn);
    execute format('alter function %s set timezone = ''UTC''', r.fn);
  end loop;

  for r in
    select p.oid::regprocedure as fn
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and p.proname = 'lhq_dev_password_after_confirmation'
  loop
    execute format('alter function %s set search_path = ''''', r.fn);
  end loop;
end $$;
