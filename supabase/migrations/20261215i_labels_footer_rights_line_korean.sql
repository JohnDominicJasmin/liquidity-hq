-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The 'All rights reserved' line of the Disclaimer, Privacy and Terms footers in Korean (it was English there; Arabic, Russian and Chinese were already translated). New keys; the old ones stay defined and unused. The other four languages repeat their current text. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('DISCLAIMER_FOOTER_COPYRIGHT2','ar','© {year} LiquidityHQ. جميع الحقوق محفوظة.'),
('DISCLAIMER_FOOTER_COPYRIGHT2','en','© {year} LiquidityHQ. All rights reserved.'),
('DISCLAIMER_FOOTER_COPYRIGHT2','ko','© {year} LiquidityHQ. 모든 권리 보유.'),
('DISCLAIMER_FOOTER_COPYRIGHT2','ru','© {year} LiquidityHQ. Все права защищены.'),
('DISCLAIMER_FOOTER_COPYRIGHT2','zh','© {year} LiquidityHQ 保留所有权利。'),
('PRIVACY_FOOTER_COPYRIGHT2','ar','© {year} LiquidityHQ. جميع الحقوق محفوظة.'),
('PRIVACY_FOOTER_COPYRIGHT2','en','© {year} LiquidityHQ. All rights reserved.'),
('PRIVACY_FOOTER_COPYRIGHT2','ko','© {year} LiquidityHQ. 모든 권리 보유.'),
('PRIVACY_FOOTER_COPYRIGHT2','ru','© {year} LiquidityHQ. Все права защищены.'),
('PRIVACY_FOOTER_COPYRIGHT2','zh','© {year} LiquidityHQ 保留所有权利。'),
('TERMS_FOOTER_COPYRIGHT2','ar','© {year} LiquidityHQ. جميع الحقوق محفوظة.'),
('TERMS_FOOTER_COPYRIGHT2','en','© {year} LiquidityHQ. All rights reserved.'),
('TERMS_FOOTER_COPYRIGHT2','ko','© {year} LiquidityHQ. 모든 권리 보유.'),
('TERMS_FOOTER_COPYRIGHT2','ru','© {year} LiquidityHQ. Все права защищены.'),
('TERMS_FOOTER_COPYRIGHT2','zh','© {year} LiquidityHQ 保留所有权利。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('DISCLAIMER_FOOTER_COPYRIGHT2','ar','© {year} LiquidityHQ. جميع الحقوق محفوظة.'),
('DISCLAIMER_FOOTER_COPYRIGHT2','en','© {year} LiquidityHQ. All rights reserved.'),
('DISCLAIMER_FOOTER_COPYRIGHT2','ko','© {year} LiquidityHQ. 모든 권리 보유.'),
('DISCLAIMER_FOOTER_COPYRIGHT2','ru','© {year} LiquidityHQ. Все права защищены.'),
('DISCLAIMER_FOOTER_COPYRIGHT2','zh','© {year} LiquidityHQ 保留所有权利。'),
('PRIVACY_FOOTER_COPYRIGHT2','ar','© {year} LiquidityHQ. جميع الحقوق محفوظة.'),
('PRIVACY_FOOTER_COPYRIGHT2','en','© {year} LiquidityHQ. All rights reserved.'),
('PRIVACY_FOOTER_COPYRIGHT2','ko','© {year} LiquidityHQ. 모든 권리 보유.'),
('PRIVACY_FOOTER_COPYRIGHT2','ru','© {year} LiquidityHQ. Все права защищены.'),
('PRIVACY_FOOTER_COPYRIGHT2','zh','© {year} LiquidityHQ 保留所有权利。'),
('TERMS_FOOTER_COPYRIGHT2','ar','© {year} LiquidityHQ. جميع الحقوق محفوظة.'),
('TERMS_FOOTER_COPYRIGHT2','en','© {year} LiquidityHQ. All rights reserved.'),
('TERMS_FOOTER_COPYRIGHT2','ko','© {year} LiquidityHQ. 모든 권리 보유.'),
('TERMS_FOOTER_COPYRIGHT2','ru','© {year} LiquidityHQ. Все права защищены.'),
('TERMS_FOOTER_COPYRIGHT2','zh','© {year} LiquidityHQ 保留所有权利。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
