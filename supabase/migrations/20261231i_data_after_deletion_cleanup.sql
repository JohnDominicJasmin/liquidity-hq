-- STEPS 3 TO 6 DONE: on PROD they found no rows (2027-01-01 00:16 UTC), on DEV steps 4 and 6 ran at 00:18 UTC and 3 and 5 found no rows; step 2 is done by the hourly job of release v2027.01.01. Do not run this file; it stays as a record.
-- It went with the deploy that carries lib/accountDeletionScrub.ts (from then on the deletion and the hourly job keep these rows clean by themselves).
-- It CHANGES AND REMOVES EXISTING ROWS (two DELETE statements, three UPDATE statements; no DROP). Run step 1, read the counts, then steps 2 to 6 one by one;
-- each step's count must match step 1's.
-- PROD tables lhq_; DEV: lhq_dev_ for the fingerprints, the audit log and the payment events; the sign-up IP log is lhq_signup_ip_log on both projects.

-- ===================== PROD =====================
-- 1. Counts first (read only).
select
  (select count(*) from public.lhq_signup_ip_log where created_at < now() - interval '24 hours') as ip_rows_old,
  (select count(*) from public.lhq_whop_webhook_events where event = 'lhq.pending_claim' and received_at < now() - interval '365 days') as claims_past_window,
  (select count(*) from public.lhq_trial_fingerprints f where f.first_user_id is not null and not exists (select 1 from auth.users u where u.id = f.first_user_id)) as fingerprints_naming_deleted,
  (select count(*) from public.lhq_whop_webhook_events w where w.event = 'lhq.membership' and w.body->>'account_id' is not null and w.body->>'stop_owed' is null
     and not exists (select 1 from auth.users u where u.id::text = w.body->>'account_id')) as links_naming_deleted,
  (select count(*) from public.lhq_admin_audit_log a where a.target_user_id is not null and not exists (select 1 from auth.users u where u.id = a.target_user_id)
     and a.detail::text ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}') as audit_rows_with_an_address_for_deleted;

-- 2. Sign-up IP rows past 24 hours.
delete from public.lhq_signup_ip_log where created_at < now() - interval '24 hours';
-- 3. Pending claims past their 365-day window (nobody can claim them; the payment's delivery row stays).
delete from public.lhq_whop_webhook_events where event = 'lhq.pending_claim' and received_at < now() - interval '365 days';
-- 4. Trial fingerprints keep their hash and stop naming a deleted account.
update public.lhq_trial_fingerprints f set first_user_id = null
  where f.first_user_id is not null and not exists (select 1 from auth.users u where u.id = f.first_user_id);
-- 5. Membership links of deleted accounts stop naming them (none with a stop still owed).
update public.lhq_whop_webhook_events w set body = jsonb_set(w.body, '{account_id}', 'null'::jsonb)
  where w.event = 'lhq.membership' and w.body->>'account_id' is not null and w.body->>'stop_owed' is null
    and not exists (select 1 from auth.users u where u.id::text = w.body->>'account_id');
-- 6. Staff audit rows about deleted accounts: any email address in the detail becomes "[deleted account]" (the deleted account's own address is no longer known,
--    so every address in those rows' detail is taken out; staff addresses sit in actor_email, which is not touched).
update public.lhq_admin_audit_log a
  set detail = regexp_replace(a.detail::text, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[deleted account]', 'g')::jsonb
  where a.target_user_id is not null and not exists (select 1 from auth.users u where u.id = a.target_user_id)
    and a.detail::text ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}';

-- ===================== DEV =====================
select
  (select count(*) from public.lhq_signup_ip_log where created_at < now() - interval '24 hours') as ip_rows_old,
  (select count(*) from public.lhq_dev_whop_webhook_events where event = 'lhq.pending_claim' and received_at < now() - interval '365 days') as claims_past_window,
  (select count(*) from public.lhq_dev_trial_fingerprints f where f.first_user_id is not null and not exists (select 1 from auth.users u where u.id = f.first_user_id)) as fingerprints_naming_deleted,
  (select count(*) from public.lhq_dev_whop_webhook_events w where w.event = 'lhq.membership' and w.body->>'account_id' is not null and w.body->>'stop_owed' is null
     and not exists (select 1 from auth.users u where u.id::text = w.body->>'account_id')) as links_naming_deleted,
  (select count(*) from public.lhq_dev_admin_audit_log a where a.target_user_id is not null and not exists (select 1 from auth.users u where u.id = a.target_user_id)
     and a.detail::text ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}') as audit_rows_with_an_address_for_deleted;
delete from public.lhq_signup_ip_log where created_at < now() - interval '24 hours';
delete from public.lhq_dev_whop_webhook_events where event = 'lhq.pending_claim' and received_at < now() - interval '365 days';
update public.lhq_dev_trial_fingerprints f set first_user_id = null
  where f.first_user_id is not null and not exists (select 1 from auth.users u where u.id = f.first_user_id);
update public.lhq_dev_whop_webhook_events w set body = jsonb_set(w.body, '{account_id}', 'null'::jsonb)
  where w.event = 'lhq.membership' and w.body->>'account_id' is not null and w.body->>'stop_owed' is null
    and not exists (select 1 from auth.users u where u.id::text = w.body->>'account_id');
update public.lhq_dev_admin_audit_log a
  set detail = regexp_replace(a.detail::text, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[deleted account]', 'g')::jsonb
  where a.target_user_id is not null and not exists (select 1 from auth.users u where u.id = a.target_user_id)
    and a.detail::text ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}';
