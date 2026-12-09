-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- SEO read, 2026-12-09: the About subtitle (and the Organization description in the structured data, which reads it) said "Liquidity Hunter HQ"; the product is LiquidityHQ. Only the name changes. Safe before or after the deploy.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ABOUT_PAGE_SUBTITLE','ar','LiquidityHQ - تحليلات سوق العملات المشفرة'),
('ABOUT_PAGE_SUBTITLE','en','LiquidityHQ - crypto market analytics'),
('ABOUT_PAGE_SUBTITLE','ko','LiquidityHQ - 암호화폐 시장 분석'),
('ABOUT_PAGE_SUBTITLE','ru','LiquidityHQ - аналитика криптовалютного рынка'),
('ABOUT_PAGE_SUBTITLE','zh','LiquidityHQ - 加密货币市场分析')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ABOUT_PAGE_SUBTITLE','ar','LiquidityHQ - تحليلات سوق العملات المشفرة'),
('ABOUT_PAGE_SUBTITLE','en','LiquidityHQ - crypto market analytics'),
('ABOUT_PAGE_SUBTITLE','ko','LiquidityHQ - 암호화폐 시장 분석'),
('ABOUT_PAGE_SUBTITLE','ru','LiquidityHQ - аналитика криптовалютного рынка'),
('ABOUT_PAGE_SUBTITLE','zh','LiquidityHQ - 加密货币市场分析')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
