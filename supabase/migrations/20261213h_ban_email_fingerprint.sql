-- NOT YET APPLIED TO ANY DATABASE. STRUCTURAL: apply the PROD block on qdpwhnvmhqgzijuwopso and the DEV block on wdtjhrilakoitfcezxpx (no app code reads these objects).
-- DEPENDS ON 20261208p_trial_fingerprints.sql (lhq_trial_fingerprint, lhq_trial_fingerprint_key): apply 20261208p first, on both projects.
-- Earlier migrations that define hook_restrict_signup_velocity (the body below replaces the latest, 20260807e): 20260725p, 20260729, 20260807c, 20260807e.
-- Account hunt S6 (PM 2026-12-10): a suspended account's address is kept as a ONE-WAY fingerprint so the sign-up check can refuse that address again.
--   * the fingerprint is lhq_trial_fingerprint(email) from 20261208p: the same keyed one-way HMAC of the normalized address the trial claims use, with the key held in the database, so it cannot be turned back into an address
--     and cannot be guessed by hashing known addresses;
--   * a database trigger on lhq_user_status stores it when a suspension starts and removes it when the suspension is lifted; the rows survive deleting the account (there is no foreign key on purpose);
--   * the existing before-user-created hook (hook_restrict_signup_velocity) refuses a fingerprinted address with the SAME neutral line the page already maps for "signups not allowed" (AUTH_ERR_SIGNUPS_CLOSED),
--     so the refusal says nothing about why.
-- The hook body below is the latest one (20260807e) plus one block. Idempotent: safe to run twice.

-- ===================== PROD =====================
create table if not exists public.lhq_banned_emails (
  fingerprint text primary key,
  banned_at   timestamptz not null default now()
);
alter table public.lhq_banned_emails enable row level security;
revoke all on table public.lhq_banned_emails from anon, authenticated, public;

create or replace function public.lhq_record_banned_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  addr text;
begin
  select email into addr from auth.users where id = new.user_id;
  if addr is null then return new; end if;
  if new.banned then
    insert into public.lhq_banned_emails (fingerprint) values (public.lhq_trial_fingerprint(addr)) on conflict (fingerprint) do nothing;
  else
    delete from public.lhq_banned_emails where fingerprint = public.lhq_trial_fingerprint(addr);
  end if;
  return new;
end;
$$;
revoke execute on function public.lhq_record_banned_email() from anon, authenticated, public;

drop trigger if exists lhq_user_status_ban_fingerprint on public.lhq_user_status;
create trigger lhq_user_status_ban_fingerprint
  after insert or update of banned on public.lhq_user_status
  for each row
  execute function public.lhq_record_banned_email();

-- Accounts that are suspended now.
insert into public.lhq_banned_emails (fingerprint)
  select public.lhq_trial_fingerprint(u.email)
  from public.lhq_user_status s join auth.users u on u.id = s.user_id
  where s.banned and u.email is not null
  on conflict (fingerprint) do nothing;

create or replace function public.hook_restrict_signup_velocity(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ip           inet;
  cnt          int;
  max_per_day  constant int := 5;
  signups_on   boolean;
begin
  begin
    select coalesce((value->>'signups')::boolean, true) into signups_on
      from lhq_app_config where key = 'feature_flags';
  exception when others then
    signups_on := true;
  end;

  if not coalesce(signups_on, true) then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'New signups are temporarily paused. Please try again later.'));
  end if;

  -- A fingerprinted address (account hunt S6): the same neutral refusal as a closed sign-up, saying nothing about why. A failed lookup never blocks a sign-up.
  begin
    if (event->'user'->>'email') is not null
       and exists (select 1 from public.lhq_banned_emails where fingerprint = public.lhq_trial_fingerprint(event->'user'->>'email')) then
      return jsonb_build_object('error', jsonb_build_object(
        'http_code', 403,
        'message', 'New signups are temporarily paused. Please try again later.'));
    end if;
  exception when others then
    null;
  end;

  begin
    ip := (event->'metadata'->>'ip_address')::inet;
  exception when others then
    return '{}'::jsonb;
  end;

  if ip is null then
    raise warning 'hook_restrict_signup_velocity: signup with no ip_address in event metadata - velocity cap skipped';
    return '{}'::jsonb;
  end if;

  if family(ip) = 6 then
    ip := network(set_masklen(ip, 64));
  end if;

  select count(*) into cnt from public.lhq_signup_ip_log
  where ip_addr = ip and created_at > now() - interval '24 hours';

  if cnt >= max_per_day then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 429,
      'message', 'Too many accounts created from this network today. Please try again later.'));
  end if;

  insert into public.lhq_signup_ip_log (ip_addr) values (ip);
  return '{}'::jsonb;
end;
$$;

grant execute on function public.hook_restrict_signup_velocity(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_restrict_signup_velocity(jsonb) from authenticated, anon, public;

-- ===================== DEV =====================
-- The DEV project names its config table lhq_dev_app_config and its status table lhq_dev_user_status (see 20260729_signups_kill_switch.sql for how the hook differs there). PM: before applying, read the DEV definitions
-- of hook_restrict_signup_velocity and lhq_sync_user_status and repeat the PROD block with those names; nothing else differs. Left as a note rather than guessed at, because a wrong hook body on DEV would block every dev sign-up.
