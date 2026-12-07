-- NOT YET APPLIED TO ANY DATABASE. Further hardening (PM holds the detail). Run ONE block per project: PROD on qdpwhnvmhqgzijuwopso,
-- DEV on wdtjhrilakoitfcezxpx. Only the server writes these tables, with the service role, which this does not touch.
-- Rollback: grant insert, update, delete on <table> to authenticated;

-- ===================== PROD =====================
begin;
revoke insert, update, delete, truncate on public.lhq_ai_call_log from authenticated;
revoke insert, update, delete, truncate on public.lhq_alert_fires from authenticated;
revoke insert, update, delete, truncate on public.lhq_alert_grok_log from authenticated;
revoke insert, update, delete, truncate on public.lhq_labels from authenticated;
revoke insert, update, delete, truncate on public.lhq_live_signals from authenticated;
commit;
-- check (expect no rows):
-- select table_name, privilege_type from information_schema.role_table_grants
--  where grantee = 'authenticated' and table_schema = 'public' and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')
--    and table_name in ('lhq_ai_call_log', 'lhq_alert_fires', 'lhq_alert_grok_log', 'lhq_labels', 'lhq_live_signals');

-- ===================== DEV =====================
begin;
revoke insert, update, delete, truncate on public.lhq_dev_ai_call_log from authenticated;
revoke insert, update, delete, truncate on public.lhq_dev_alert_fires from authenticated;
revoke insert, update, delete, truncate on public.lhq_dev_alert_grok_log from authenticated;
revoke insert, update, delete, truncate on public.lhq_dev_labels from authenticated;
revoke insert, update, delete, truncate on public.lhq_dev_live_signals from authenticated;
commit;
-- check (expect no rows):
-- select table_name, privilege_type from information_schema.role_table_grants
--  where grantee = 'authenticated' and table_schema = 'public' and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')
--    and table_name in ('lhq_dev_ai_call_log', 'lhq_dev_alert_fires', 'lhq_dev_alert_grok_log', 'lhq_dev_labels', 'lhq_dev_live_signals');
