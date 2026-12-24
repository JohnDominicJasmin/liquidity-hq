-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso (PM, before the deploy); DEV on wdtjhrilakoitfcezxpx.
-- The last good Hyperliquid sweep, kept so that a restart does not leave the Arena's liquidation bands empty for the first 12.5 minutes (lib/hlSweep.ts writes one row at the end of a good sweep, production only, and reads it once when a server starts).
-- One row per key (`positions`): the payload (about 0.23 MB: coin, side, whole dollars and liquidation price of each tracked position, plus the marks; no account address), `swept_at` = the time of the sweep itself, and `updated_at` = when the row was written. The reader judges `swept_at`.
-- SERVICE ROLE ONLY. Row security on, NO policy, and every grant taken away from anon, authenticated and public (new tables in this project can receive default grants on their own, so they are revoked explicitly): the row is large (0.23 MB) and only the server reads it.
-- Additive and idempotent: one new table, nothing existing is touched. Without the table the code behaves as before (a failed write or read changes nothing for a visitor and raises no alarm). Rollback: drop table.
-- AFTER APPLYING a block, run the check at its end: it must return NO rows.

-- ===================== PROD =====================
create table if not exists lhq_hl_snapshot (
  key        text        primary key,
  payload    jsonb       not null,
  swept_at   timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table lhq_hl_snapshot enable row level security;
revoke all on table lhq_hl_snapshot from anon, authenticated, public;
-- CHECK (expect no rows): who can read or write it besides the owner and the service role
select grantee, privilege_type from information_schema.role_table_grants
 where table_schema = 'public' and table_name = 'lhq_hl_snapshot' and grantee in ('anon', 'authenticated', 'PUBLIC');

-- ===================== DEV =====================
create table if not exists lhq_dev_hl_snapshot (
  key        text        primary key,
  payload    jsonb       not null,
  swept_at   timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table lhq_dev_hl_snapshot enable row level security;
revoke all on table lhq_dev_hl_snapshot from anon, authenticated, public;
-- CHECK (expect no rows):
select grantee, privilege_type from information_schema.role_table_grants
 where table_schema = 'public' and table_name = 'lhq_dev_hl_snapshot' and grantee in ('anon', 'authenticated', 'PUBLIC');
