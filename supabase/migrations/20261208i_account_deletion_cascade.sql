-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Deleting an account removes its rows in these seven tables too (the privacy page promises deletion).
-- Production was read on 2026-12-08: these seven had no cascade. On dev, two of them had no key at all, so DEV adds it.
-- Safe to run twice. Nothing else changes.

-- ===================== PROD =====================
do $$
declare
  wanted text;
  link record;
begin
  foreach wanted in array array['public.lhq_price_alerts', 'public.lhq_grok_usage', 'public.lhq_user_settings', 'public.lhq_user_onboarding', 'public.lhq_user_subscriptions', 'public.lhq_hypotheses', 'public.lhq_hypothesis_evidence']
  loop
    for link in
      select c.conname, a.attname
        from pg_constraint c
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
       where c.contype = 'f' and c.conrelid = wanted::regclass and c.confrelid = 'auth.users'::regclass
         and c.confdeltype <> 'c' and cardinality(c.conkey) = 1
    loop
      execute format('alter table %s drop constraint %I, add constraint %I foreign key (%I) references auth.users (id) on delete cascade',
                     wanted::regclass, link.conname, link.conname, link.attname);
      raise notice 'now cascades: % (%)', wanted, link.conname;
    end loop;

    -- Fails the whole block, changing nothing, if a table is left without exactly this rule.
    if not exists (select 1 from pg_constraint where contype = 'f' and conrelid = wanted::regclass and confrelid = 'auth.users'::regclass and confdeltype = 'c')
       or exists (select 1 from pg_constraint where contype = 'f' and conrelid = wanted::regclass and confrelid = 'auth.users'::regclass and confdeltype <> 'c') then
      raise exception 'not as expected: %', wanted;
    end if;
  end loop;
end $$;

-- ===================== DEV =====================
-- do $$
-- declare
--   wanted text;
--   link record;
-- begin
--   -- These have no such key at all here, so it is added (a row with no account would stop the whole block).
--   foreach wanted in array array['public.lhq_dev_hypotheses', 'public.lhq_dev_hypothesis_evidence']
--   loop
--     if not exists (select 1 from pg_constraint where contype = 'f' and conrelid = wanted::regclass and confrelid = 'auth.users'::regclass) then
--       execute format('alter table %s add constraint %I foreign key (user_id) references auth.users (id) on delete cascade',
--                      wanted::regclass, split_part(wanted, '.', 2) || '_user_id_fkey');
--       raise notice 'added: %', wanted;
--     end if;
--   end loop;
--
--   foreach wanted in array array['public.lhq_dev_price_alerts', 'public.lhq_dev_grok_usage', 'public.lhq_dev_user_settings', 'public.lhq_dev_user_onboarding', 'public.lhq_dev_user_subscriptions', 'public.lhq_dev_hypotheses', 'public.lhq_dev_hypothesis_evidence']
--   loop
--     for link in
--       select c.conname, a.attname
--         from pg_constraint c
--         join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
--        where c.contype = 'f' and c.conrelid = wanted::regclass and c.confrelid = 'auth.users'::regclass
--          and c.confdeltype <> 'c' and cardinality(c.conkey) = 1
--     loop
--       execute format('alter table %s drop constraint %I, add constraint %I foreign key (%I) references auth.users (id) on delete cascade',
--                      wanted::regclass, link.conname, link.conname, link.attname);
--       raise notice 'now cascades: % (%)', wanted, link.conname;
--     end loop;
--
--     -- Fails the whole block, changing nothing, if a table is left without exactly this rule.
--     if not exists (select 1 from pg_constraint where contype = 'f' and conrelid = wanted::regclass and confrelid = 'auth.users'::regclass and confdeltype = 'c')
--        or exists (select 1 from pg_constraint where contype = 'f' and conrelid = wanted::regclass and confrelid = 'auth.users'::regclass and confdeltype <> 'c') then
--       raise exception 'not as expected: %', wanted;
--     end if;
--   end loop;
-- end $$;
