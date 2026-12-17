-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PAYMENTS GROUP (owner, picture page 1, via PM 2026-12-10): the Settings > Subscription line for a plan given by the team reads in plain words. Same keys, five languages.
-- Keys: SETTINGS_SUB_MANAGED (older name, no longer drawn), SETTINGS_SUB_MANAGED2 (the one Settings draws). Idempotent upsert.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('SETTINGS_SUB_MANAGED','ar','تم منحك Pro من قِبل فريقنا. لن يتم تحصيل أي رسوم منك.'),
('SETTINGS_SUB_MANAGED','en','Pro given by our team. You are not billed.'),
('SETTINGS_SUB_MANAGED','ko','저희 팀이 제공한 Pro입니다. 결제되지 않습니다.'),
('SETTINGS_SUB_MANAGED','ru','Pro предоставлен нашей командой. Оплата не взимается.'),
('SETTINGS_SUB_MANAGED','zh','由我们团队提供的 Pro。不会向您收费。'),
('SETTINGS_SUB_MANAGED2','ar','تم منحك Pro من قِبل فريقنا. لن يتم تحصيل أي رسوم منك.'),
('SETTINGS_SUB_MANAGED2','en','Pro given by our team. You are not billed.'),
('SETTINGS_SUB_MANAGED2','ko','저희 팀이 제공한 Pro입니다. 결제되지 않습니다.'),
('SETTINGS_SUB_MANAGED2','ru','Pro предоставлен нашей командой. Оплата не взимается.'),
('SETTINGS_SUB_MANAGED2','zh','由我们团队提供的 Pro。不会向您收费。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('SETTINGS_SUB_MANAGED','ar','تم منحك Pro من قِبل فريقنا. لن يتم تحصيل أي رسوم منك.'),
('SETTINGS_SUB_MANAGED','en','Pro given by our team. You are not billed.'),
('SETTINGS_SUB_MANAGED','ko','저희 팀이 제공한 Pro입니다. 결제되지 않습니다.'),
('SETTINGS_SUB_MANAGED','ru','Pro предоставлен нашей командой. Оплата не взимается.'),
('SETTINGS_SUB_MANAGED','zh','由我们团队提供的 Pro。不会向您收费。'),
('SETTINGS_SUB_MANAGED2','ar','تم منحك Pro من قِبل فريقنا. لن يتم تحصيل أي رسوم منك.'),
('SETTINGS_SUB_MANAGED2','en','Pro given by our team. You are not billed.'),
('SETTINGS_SUB_MANAGED2','ko','저희 팀이 제공한 Pro입니다. 결제되지 않습니다.'),
('SETTINGS_SUB_MANAGED2','ru','Pro предоставлен нашей командой. Оплата не взимается.'),
('SETTINGS_SUB_MANAGED2','zh','由我们团队提供的 Pro。不会向您收费。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
