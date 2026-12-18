# Local database for the e2e tests

The browser tests can run against a Supabase stack started on the GitHub runner instead of the cloud dev project, so a run sends no traffic to the cloud project (the free organisation passed its monthly data allowance on 2026-12-17; the traffic was the tests).

Run it: Actions > "Local database e2e (QA)" > Run workflow (input `spec`, default `bola|a11y-auth`), or push a `test/local-supabase-*` branch.

## What is here
- `supabase/config.toml` : the CLI workdir config (Postgres 17, auth with captcha off, the signup velocity hook, realtime on, studio/storage/mail off). Used with `supabase start --workdir qa/localdb`. It is deliberately NOT the repo-root `supabase/` folder, which holds hand-run PROD files the CLI must never auto-apply.
- `supabase/migrations/20260101000000_dev_schema_snapshot.sql` : a snapshot of the dev project's `public` schema (44 tables, sequences, constraints, indexes, RLS, 22 policies, 22 functions, 9 triggers incl. the three on `auth.users`, the realtime publication). Taken read-only from the live dev catalog with `pg_get_*def`, not replayed from the 607 migrations.
- `supabase/seed.sql` : rows that must exist before any account (the trial fingerprint key the signup trigger needs, the feature flags).
- `seed.mjs` : creates the five fixture accounts through the auth admin API with passwords generated per run (never stored, masked in the log), their rows (A Pro with a trade, a hypothesis and a price alert; B Free with one price alert; C; T with a trial date; ADMIN owner), and writes the `E2E_*` values the specs read. Refuses any URL that is not loopback.

## The app side
`NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321` works under the real CSP: next.config.ts builds http/ws connect-src entries for a loopback http URL only (#3375, pinned by `cspSupabaseLocal3375`). The CLI is pinned (`version: 3.7.0` in the workflow) so a release cannot change what a run proves.

## Regenerating the snapshot
When the dev schema changes: run the catalog queries below on the dev project (read-only) and replace the snapshot file. Tables: `format_type` per column with defaults/identity; constraints with `pg_get_constraintdef` (primary/unique/check first, foreign keys last); `pg_indexes.indexdef` for indexes that are not constraints; `pg_policies`; `pg_get_functiondef` for `public` functions; `pg_get_triggerdef` for public and `auth.users` triggers; the `supabase_realtime` publication tables.

## Grants
The snapshot carries NO grant or revoke statements, and the local Supabase image gives anon, authenticated and service_role ALL on every public table. `supabase/migrations/20260101000001_local_grants_match_dev.sql` mirrors the dev anon revokes (20261023c, 20261115a): anon loses insert, update, delete and truncate everywhere, then gets back the one deliberate write, a bounded insert on liq_events (policy liq_events_insert_bounded). `authenticated` is left as the image has it, as on dev. anon SELECT stays at the image default, which is wider than dev (20261130e narrows it); the specs run here do not depend on that.

## Not covered yet
Label rows (the app falls back to the English defaults, so English renders; other languages exist only as database rows), liquidation events, news and market snapshots. Specs that depend on those need them seeded.
