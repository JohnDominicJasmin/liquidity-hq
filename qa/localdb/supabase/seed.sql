-- Applied by `supabase start` after the schema snapshot. Only what must exist BEFORE any account is created.
-- The signup trial trigger (lhq_dev_grant_signup_trial) hashes the email with this key; without row 1 every sign-up fails.
insert into public.lhq_dev_trial_fingerprint_key (id, key) values (1, extensions.gen_random_bytes(32)) on conflict do nothing;
insert into public.lhq_dev_email_optout_key (id, key) values (1, extensions.gen_random_bytes(32)) on conflict do nothing;
insert into public.lhq_dev_app_config (key, value, updated_by) values ('feature_flags', '{"signups": true}'::jsonb, 'local seed') on conflict do nothing;
