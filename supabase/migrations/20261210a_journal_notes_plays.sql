-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx (uncomment it there).
-- Starred Playbook plays saved to the account (142cm): a third list in journal_notes, so at most three rows per account. Apply AFTER 20261209p and BEFORE the deploy that carries it.
-- Row level security and the 300 kB limit of 20261209p apply unchanged.

-- ===================== PROD =====================
alter table lhq_journal_notes drop constraint if exists lhq_journal_notes_kind_check;
alter table lhq_journal_notes add constraint lhq_journal_notes_kind_check check (kind in ('theses', 'rules', 'plays'));

-- ===================== DEV =====================
-- alter table lhq_dev_journal_notes drop constraint if exists lhq_dev_journal_notes_kind_check;
-- alter table lhq_dev_journal_notes add constraint lhq_dev_journal_notes_kind_check check (kind in ('theses', 'rules', 'plays'));
