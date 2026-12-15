-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- "Yearly" everywhere (owner, 2026-12-15): the Upgrade page's yearly button reads "Pro yearly". New key; the other languages already say yearly and are unchanged.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('UPGRADE_ANNUAL_CHECKOUT_BUTTON_CTA2','ar','Pro سنوي'),
('UPGRADE_ANNUAL_CHECKOUT_BUTTON_CTA2','en','Pro yearly'),
('UPGRADE_ANNUAL_CHECKOUT_BUTTON_CTA2','ko','Pro 연간'),
('UPGRADE_ANNUAL_CHECKOUT_BUTTON_CTA2','ru','Pro ежегодно'),
('UPGRADE_ANNUAL_CHECKOUT_BUTTON_CTA2','zh','Pro 年付')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('UPGRADE_ANNUAL_CHECKOUT_BUTTON_CTA2','ar','Pro سنوي'),
('UPGRADE_ANNUAL_CHECKOUT_BUTTON_CTA2','en','Pro yearly'),
('UPGRADE_ANNUAL_CHECKOUT_BUTTON_CTA2','ko','Pro 연간'),
('UPGRADE_ANNUAL_CHECKOUT_BUTTON_CTA2','ru','Pro ежегодно'),
('UPGRADE_ANNUAL_CHECKOUT_BUTTON_CTA2','zh','Pro 年付')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
