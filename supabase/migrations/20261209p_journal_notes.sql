-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx (uncomment it there).
-- Journal theses and trading rules saved to the account (142ao): one row per account per list. Own rows only. Additive; apply BEFORE the deploy that carries it.
-- At most two rows per account (the primary key and the kind check), each list at most 300 kB.

-- ===================== PROD =====================
create table if not exists lhq_journal_notes (
  user_id    uuid not null references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('theses', 'rules')),
  data       jsonb not null default '[]'::jsonb check (jsonb_typeof(data) = 'array' and octet_length(data::text) <= 300000),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);
alter table lhq_journal_notes enable row level security;
revoke all on lhq_journal_notes from public, anon, authenticated;
grant select, insert, update, delete on lhq_journal_notes to authenticated;
drop policy if exists journal_notes_own on lhq_journal_notes;
create policy journal_notes_own on lhq_journal_notes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ===================== DEV =====================
-- create table if not exists lhq_dev_journal_notes (
--   user_id    uuid not null references auth.users (id) on delete cascade,
--   kind       text not null check (kind in ('theses', 'rules')),
--   data       jsonb not null default '[]'::jsonb check (jsonb_typeof(data) = 'array' and octet_length(data::text) <= 300000),
--   updated_at timestamptz not null default now(),
--   primary key (user_id, kind)
-- );
-- alter table lhq_dev_journal_notes enable row level security;
-- revoke all on lhq_dev_journal_notes from public, anon, authenticated;
-- grant select, insert, update, delete on lhq_dev_journal_notes to authenticated;
-- drop policy if exists journal_notes_own on lhq_dev_journal_notes;
-- create policy journal_notes_own on lhq_dev_journal_notes for all to authenticated
--   using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
