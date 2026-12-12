-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx (uncomment it there).
-- Who asked not to get product emails: a fingerprint (HMAC-SHA256 of the lowercased address with a key made inside the database), never the address. No account key, so it
-- works for a payer without an account and survives account deletion. Apply BEFORE the deploy that carries it (the backup lists this table).

-- ===================== PROD =====================
-- The key: made here, once, from the database's own random source; in no file and no setting. NEVER ROTATE IT (every opt-out would stop matching). Only the service role reads it.
create table if not exists lhq_email_optout_key (id int primary key check (id = 1), key bytea not null);
alter table lhq_email_optout_key enable row level security;
revoke all on lhq_email_optout_key from public, anon, authenticated;
insert into lhq_email_optout_key (id, key) values (1, extensions.gen_random_bytes(32)) on conflict (id) do nothing;

create table if not exists lhq_email_optouts (
  fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$'),
  created_at  timestamptz not null default now()
);
alter table lhq_email_optouts enable row level security;
revoke all on lhq_email_optouts from public, anon, authenticated;

-- ===================== DEV =====================
-- create table if not exists lhq_dev_email_optout_key (id int primary key check (id = 1), key bytea not null);
-- alter table lhq_dev_email_optout_key enable row level security;
-- revoke all on lhq_dev_email_optout_key from public, anon, authenticated;
-- insert into lhq_dev_email_optout_key (id, key) values (1, extensions.gen_random_bytes(32)) on conflict (id) do nothing;
--
-- create table if not exists lhq_dev_email_optouts (
--   fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$'),
--   created_at  timestamptz not null default now()
-- );
-- alter table lhq_dev_email_optouts enable row level security;
-- revoke all on lhq_dev_email_optouts from public, anon, authenticated;
