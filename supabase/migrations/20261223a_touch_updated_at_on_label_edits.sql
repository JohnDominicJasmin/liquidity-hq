-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx. Apply BEFORE the deploy that carries lib/labelsServer.ts (this file is deliberately not named *_labels_*: it holds no label rows, and the label-migration checks read every file with that pattern) (#1651, egress).
-- The server now reads only the label rows whose updated_at is newer than the newest one it holds. Every label migration since December sets updated_at = now() on conflict, but older ones (July to October seeds) and any hand-run
-- SQL do not, and a corrected word written without a new updated_at would not be seen until the once-a-day full read. This trigger makes it true for EVERY change to a value: the database stamps the row itself.
-- No data changes; no row is touched now. Idempotent: create or replace, for the function and for the trigger (one statement each; create or replace trigger needs Postgres 14 or later).

-- ===================== PROD =====================
create or replace function lhq_labels_touch_updated_at() returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace trigger lhq_labels_touch
  before update on lhq_labels
  for each row
  when (old.value is distinct from new.value)
  execute function lhq_labels_touch_updated_at();

-- ===================== DEV =====================
create or replace function lhq_dev_labels_touch_updated_at() returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace trigger lhq_dev_labels_touch
  before update on lhq_dev_labels
  for each row
  when (old.value is distinct from new.value)
  execute function lhq_dev_labels_touch_updated_at();
