-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: DEV on wdtjhrilakoitfcezxpx FIRST (PM applies it only after the author has shown the SQL); PROD on qdpwhnvmhqgzijuwopso only after QA's proof on dev.
-- Mode B of the backup check (#1413): `lhq_backup_verify_table(p_table, p_rows)` is called by GET /api/backup?mode=verify&restore=1, one table at a time. It writes the dump's rows of ONE table into a TEMPORARY copy of the live table
-- (constraints and indexes only: no defaults, no identity, no triggers, no foreign keys) and answers {ok, rows} or {ok:false, code}; the copy disappears when the call ends. It proves every row is accepted by the live column types and constraints now.
-- Limits (PM, 2026-12-23): fixed list of the 19 tables of that project (a name outside the list is refused), SECURITY INVOKER, empty search_path, statement_timeout 20 s, EXECUTE for service_role only. It never touches a live table and never calls a live sequence.
-- A column added to a live table AFTER the dump was taken, NOT NULL, shows up as NOT_NULL (the dump is older than the schema): the next export fixes it.

-- ===================== PROD =====================
create or replace function public.lhq_backup_verify_table(p_table text, p_rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
set statement_timeout = '20s'
as $fn$
declare
  v_allowed constant text[] := array[
      'lhq_user_subscriptions',
      'lhq_whop_webhook_events',
      'lhq_email_optouts',
      'lhq_email_optout_key',
      'lhq_ls_webhook_events',
      'lhq_boomfi_webhook_events',
      'lhq_user_settings',
      'lhq_muted_alerts',
      'lhq_user_onboarding',
      'lhq_user_status',
      'lhq_price_alerts',
      'lhq_push_subscriptions',
      'lhq_hypotheses',
      'lhq_hypothesis_evidence',
      'lhq_journal_notes',
      'lhq_labels',
      'lhq_app_config',
      'lhq_admin_users',
      'lhq_admin_audit_log'
  ];
  v_n bigint;
  v_extra bigint;
begin
  /* The table name is checked against the fixed list BEFORE it is used anywhere: nothing a caller sends is ever run as SQL except a name from this list, quoted with %I. */
  if p_table is null or not (p_table = any (v_allowed)) then
    return jsonb_build_object('ok', false, 'code', 'TABLE_NOT_ALLOWED');
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    return jsonb_build_object('ok', false, 'code', 'NOT_AN_ARRAY');
  end if;

  /* A key in the dump that the live table no longer has: a restore through the API would be refused for it. jsonb_populate_recordset ignores such keys silently, so they are counted here (a number, never the key). */
  execute format(
    'select count(*) from jsonb_array_elements($1) e(r), lateral jsonb_object_keys(e.r) k(name) where k.name not in (select a.attname from pg_catalog.pg_attribute a where a.attrelid = %L::pg_catalog.regclass and a.attnum > 0 and not a.attisdropped)',
    'public.' || quote_ident(p_table)) into v_extra using p_rows;
  if v_extra > 0 then
    return jsonb_build_object('ok', false, 'code', 'EXTRA_KEYS', 'extraKeys', v_extra);
  end if;

  /* THE COPY: the live table's constraints (NOT NULL, CHECK, primary key, unique) and indexes, and NOTHING ELSE: no defaults and no identity, so no live sequence is ever called, no trigger exists, no foreign key is followed.
     A temporary table lives in this session only and is dropped when this call's transaction ends, even if it fails. */
  execute format('create temporary table lhq_verify_copy (like public.%I including constraints including indexes) on commit drop', p_table);

  begin
    execute format('insert into pg_temp.lhq_verify_copy select * from jsonb_populate_recordset(null::public.%I, $1)', p_table) using p_rows;
  exception when others then
    /* A fixed code from the error class, never the message: a message can quote the value that failed. A statement timeout (20 s) is not caught here: it ends the call and the route reports RPC_FAILED. */
    return jsonb_build_object('ok', false, 'code', case sqlstate
      when '23502' then 'NOT_NULL'
      when '23505' then 'DUPLICATE_KEY'
      when '23514' then 'CHECK_FAILED'
      when '22P02' then 'BAD_VALUE'
      when '22003' then 'OUT_OF_RANGE'
      when '22007' then 'BAD_VALUE'
      when '22008' then 'BAD_VALUE'
      else 'INSERT_FAILED' end);
  end;

  execute 'select count(*) from pg_temp.lhq_verify_copy' into v_n;
  return jsonb_build_object('ok', true, 'rows', v_n);
end
$fn$;

revoke all on function public.lhq_backup_verify_table(text, jsonb) from public, anon, authenticated;
grant execute on function public.lhq_backup_verify_table(text, jsonb) to service_role;

-- ===================== DEV =====================
create or replace function public.lhq_backup_verify_table(p_table text, p_rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
set statement_timeout = '20s'
as $fn$
declare
  v_allowed constant text[] := array[
      'lhq_dev_user_subscriptions',
      'lhq_dev_whop_webhook_events',
      'lhq_dev_email_optouts',
      'lhq_dev_email_optout_key',
      'lhq_dev_ls_webhook_events',
      'lhq_dev_boomfi_webhook_events',
      'lhq_dev_user_settings',
      'lhq_dev_muted_alerts',
      'lhq_dev_user_onboarding',
      'lhq_dev_user_status',
      'lhq_dev_price_alerts',
      'lhq_dev_push_subscriptions',
      'lhq_dev_hypotheses',
      'lhq_dev_hypothesis_evidence',
      'lhq_dev_journal_notes',
      'lhq_dev_labels',
      'lhq_dev_app_config',
      'lhq_dev_admin_users',
      'lhq_dev_admin_audit_log'
  ];
  v_n bigint;
  v_extra bigint;
begin
  /* The table name is checked against the fixed list BEFORE it is used anywhere: nothing a caller sends is ever run as SQL except a name from this list, quoted with %I. */
  if p_table is null or not (p_table = any (v_allowed)) then
    return jsonb_build_object('ok', false, 'code', 'TABLE_NOT_ALLOWED');
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    return jsonb_build_object('ok', false, 'code', 'NOT_AN_ARRAY');
  end if;

  /* A key in the dump that the live table no longer has: a restore through the API would be refused for it. jsonb_populate_recordset ignores such keys silently, so they are counted here (a number, never the key). */
  execute format(
    'select count(*) from jsonb_array_elements($1) e(r), lateral jsonb_object_keys(e.r) k(name) where k.name not in (select a.attname from pg_catalog.pg_attribute a where a.attrelid = %L::pg_catalog.regclass and a.attnum > 0 and not a.attisdropped)',
    'public.' || quote_ident(p_table)) into v_extra using p_rows;
  if v_extra > 0 then
    return jsonb_build_object('ok', false, 'code', 'EXTRA_KEYS', 'extraKeys', v_extra);
  end if;

  /* THE COPY: the live table's constraints (NOT NULL, CHECK, primary key, unique) and indexes, and NOTHING ELSE: no defaults and no identity, so no live sequence is ever called, no trigger exists, no foreign key is followed.
     A temporary table lives in this session only and is dropped when this call's transaction ends, even if it fails. */
  execute format('create temporary table lhq_verify_copy (like public.%I including constraints including indexes) on commit drop', p_table);

  begin
    execute format('insert into pg_temp.lhq_verify_copy select * from jsonb_populate_recordset(null::public.%I, $1)', p_table) using p_rows;
  exception when others then
    /* A fixed code from the error class, never the message: a message can quote the value that failed. A statement timeout (20 s) is not caught here: it ends the call and the route reports RPC_FAILED. */
    return jsonb_build_object('ok', false, 'code', case sqlstate
      when '23502' then 'NOT_NULL'
      when '23505' then 'DUPLICATE_KEY'
      when '23514' then 'CHECK_FAILED'
      when '22P02' then 'BAD_VALUE'
      when '22003' then 'OUT_OF_RANGE'
      when '22007' then 'BAD_VALUE'
      when '22008' then 'BAD_VALUE'
      else 'INSERT_FAILED' end);
  end;

  execute 'select count(*) from pg_temp.lhq_verify_copy' into v_n;
  return jsonb_build_object('ok', true, 'rows', v_n);
end
$fn$;

revoke all on function public.lhq_backup_verify_table(text, jsonb) from public, anon, authenticated;
grant execute on function public.lhq_backup_verify_table(text, jsonb) to service_role;
