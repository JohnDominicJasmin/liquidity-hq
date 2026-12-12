-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The setup wizard's Display name placeholder gives a neutral example name (trader_alex) instead of a person's first name (PM page 5). New key; the old one stays defined and unused. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ONBOARDING_FLOW_DISPLAY_NAME_PLACEHOLDER2','ar','مثال: trader_alex'),
('ONBOARDING_FLOW_DISPLAY_NAME_PLACEHOLDER2','en','e.g. trader_alex'),
('ONBOARDING_FLOW_DISPLAY_NAME_PLACEHOLDER2','ko','예: trader_alex'),
('ONBOARDING_FLOW_DISPLAY_NAME_PLACEHOLDER2','ru','например, trader_alex'),
('ONBOARDING_FLOW_DISPLAY_NAME_PLACEHOLDER2','zh','例如 trader_alex')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ONBOARDING_FLOW_DISPLAY_NAME_PLACEHOLDER2','ar','مثال: trader_alex'),
('ONBOARDING_FLOW_DISPLAY_NAME_PLACEHOLDER2','en','e.g. trader_alex'),
('ONBOARDING_FLOW_DISPLAY_NAME_PLACEHOLDER2','ko','예: trader_alex'),
('ONBOARDING_FLOW_DISPLAY_NAME_PLACEHOLDER2','ru','например, trader_alex'),
('ONBOARDING_FLOW_DISPLAY_NAME_PLACEHOLDER2','zh','例如 trader_alex')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
