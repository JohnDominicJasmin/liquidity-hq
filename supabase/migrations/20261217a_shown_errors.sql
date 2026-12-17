-- NOT YET APPLIED TO PROD. DEV applied 2026-12-17 (block below). Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Errors a customer SAW on screen ("couldn't load ..."), one row each, for the admin "Customer-facing errors, last 24 h" count. Closed-set columns only: no user id, no address, no message text.

-- ===================== PROD =====================
create table if not exists lhq_shown_errors (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  area       text not null,     -- arena-read, chart, calendar, ... (lib/shownErrors.ts)
  error_key  text not null,     -- the label key of the line the customer saw
  coin       text,
  tf         text,
  source     text,
  status     integer
);
create index if not exists lhq_shown_errors_area_created_idx on lhq_shown_errors (area, created_at desc);
alter table lhq_shown_errors enable row level security;
revoke all on lhq_shown_errors from anon, authenticated;

insert into lhq_labels (key, locale, value) values
('OPS_CARDS_SHOWN_ERRORS_TITLE','en','Customer-facing errors, last 24 h'),
('OPS_CARDS_SHOWN_ERRORS_TOTAL','en','Errors seen'),
('OPS_CARDS_SHOWN_ERRORS_EMPTY','en','None in the last 24 hours'),
('OPS_CARDS_SHOWN_ERRORS_NOTE','en','Every "couldn''t load" line a customer saw, counted once per page load. Each also raises a GlitchTip issue tagged shown=1.')
on conflict (key, locale) do update set value = excluded.value;

-- ===================== DEV =====================
create table if not exists lhq_dev_shown_errors (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  area       text not null,
  error_key  text not null,
  coin       text,
  tf         text,
  source     text,
  status     integer
);
create index if not exists lhq_dev_shown_errors_area_created_idx on lhq_dev_shown_errors (area, created_at desc);
alter table lhq_dev_shown_errors enable row level security;
revoke all on lhq_dev_shown_errors from anon, authenticated;

insert into lhq_dev_labels (key, locale, value) values
('OPS_CARDS_SHOWN_ERRORS_TITLE','en','Customer-facing errors, last 24 h'),
('OPS_CARDS_SHOWN_ERRORS_TOTAL','en','Errors seen'),
('OPS_CARDS_SHOWN_ERRORS_EMPTY','en','None in the last 24 hours'),
('OPS_CARDS_SHOWN_ERRORS_NOTE','en','Every "couldn''t load" line a customer saw, counted once per page load. Each also raises a GlitchTip issue tagged shown=1.')
on conflict (key, locale) do update set value = excluded.value;
