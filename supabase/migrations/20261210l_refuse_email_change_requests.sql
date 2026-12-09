-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The app has no email-change screen, so the request is refused server-side: a change-email request (a new pending address being set) is rejected.
-- auth.users.email itself is never touched here, so a sign-in that refreshes the address, an administrator's change and a confirmed change already in progress are not affected.
-- Additive and reversible: drop trigger lhq_refuse_email_change_request on auth.users; drop function public.lhq_refuse_email_change_request();

-- ===================== PROD =====================
create or replace function public.lhq_refuse_email_change_request()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'email change is not available' using errcode = '42501';
end $$;

revoke execute on function public.lhq_refuse_email_change_request() from public, anon, authenticated;

drop trigger if exists lhq_refuse_email_change_request on auth.users;
create trigger lhq_refuse_email_change_request
  before update of email_change on auth.users
  for each row
  when (coalesce(new.email_change, '') <> '' and new.email_change is distinct from old.email_change)
  execute function public.lhq_refuse_email_change_request();

-- ===================== DEV =====================
-- create or replace function public.lhq_dev_refuse_email_change_request()
-- returns trigger
-- language plpgsql
-- set search_path = ''
-- as $$
-- begin
--   raise exception 'email change is not available' using errcode = '42501';
-- end $$;
--
-- revoke execute on function public.lhq_dev_refuse_email_change_request() from public, anon, authenticated;
--
-- drop trigger if exists lhq_dev_refuse_email_change_request on auth.users;
-- create trigger lhq_dev_refuse_email_change_request
--   before update of email_change on auth.users
--   for each row
--   when (coalesce(new.email_change, '') <> '' and new.email_change is distinct from old.email_change)
--   execute function public.lhq_dev_refuse_email_change_request();
