-- LOCAL e2e database only (qa/localdb). The dev schema snapshot has no grant or revoke statements and the local Supabase image gives anon, authenticated and service_role ALL on every
-- public table, so anon could still write here. On the dev project the anon writes were revoked by 20261023c (liq_events delete) and 20261115a (the RLS-only tables). This file makes the
-- local database refuse anon writes by PRIVILEGE ("permission denied for table"), as dev does, so qa/e2e/anon-grants.spec.ts (G2, G3) measures the same thing in both places.
revoke insert, update, delete, truncate on all tables in schema public from anon;
-- the one deliberate anon write: the live feed records liquidation events from the browser (policy liq_events_insert_bounded is in the snapshot)
grant insert on public.lhq_dev_liq_events to anon;
