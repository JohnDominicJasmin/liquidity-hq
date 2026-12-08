-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Sign-up confirmation hardening: after an emailed confirmation the password is chosen again, on the existing password screen.
-- APPLY BEFORE THE DEPLOY that carries the matching screen change, in the same release window.
-- Accounts made by an administrator, invited accounts and accounts already confirmed are not touched.

-- ===================== PROD =====================
create or replace function public.lhq_password_after_confirmation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.encrypted_password := '';
  return new;
end $$;

revoke execute on function public.lhq_password_after_confirmation() from public, anon, authenticated;

drop trigger if exists lhq_password_after_confirmation on auth.users;
create trigger lhq_password_after_confirmation
  before update on auth.users
  for each row
  when (old.email_confirmed_at is null and new.email_confirmed_at is not null
        and old.confirmation_sent_at is not null and old.invited_at is null)
  execute function public.lhq_password_after_confirmation();

-- ===================== DEV =====================
-- create or replace function public.lhq_dev_password_after_confirmation()
-- returns trigger
-- language plpgsql
-- set search_path = ''
-- as $$
-- begin
--   new.encrypted_password := '';
--   return new;
-- end $$;
--
-- revoke execute on function public.lhq_dev_password_after_confirmation() from public, anon, authenticated;
--
-- drop trigger if exists lhq_dev_password_after_confirmation on auth.users;
-- create trigger lhq_dev_password_after_confirmation
--   before update on auth.users
--   for each row
--   when (old.email_confirmed_at is null and new.email_confirmed_at is not null
--         and old.confirmation_sent_at is not null and old.invited_at is null)
--   execute function public.lhq_dev_password_after_confirmation();
