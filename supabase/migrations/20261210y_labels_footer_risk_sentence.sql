-- NOT YET APPLIED TO ANY DATABASE. DRAFT: legal footer text, needs the owner's yes before it is applied. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- 142qe2 (QA round 11): the sentence above "Show full risk disclosures" is English on every /ko, /zh and /ru page because PF_DISCLAIMER_TEXT has no ko, zh or ru row. The English row is unchanged; the three translations say the same four sentences. Safe before or after any deploy (the label is read live).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('PF_DISCLAIMER_TEXT','ko','LiquidityHQ는 정보 제공만을 목적으로 데이터 분석과 소프트웨어 도구를 제공합니다. 금융, 투자 또는 거래에 대한 조언이 아닙니다. 과거 실적이 미래 결과를 보장하지 않습니다. 거래에 대한 책임은 본인에게 있습니다.'),
('PF_DISCLAIMER_TEXT','zh','LiquidityHQ 提供的数据分析和软件工具仅供参考。这不构成金融、投资或交易建议。过去的表现不代表未来的结果。交易风险自负。'),
('PF_DISCLAIMER_TEXT','ru','LiquidityHQ предоставляет аналитику данных и программные инструменты только в информационных целях. Это не финансовая, инвестиционная или торговая рекомендация. Прошлые результаты не гарантируют будущих. Вы торгуете на свой риск.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('PF_DISCLAIMER_TEXT','ko','LiquidityHQ는 정보 제공만을 목적으로 데이터 분석과 소프트웨어 도구를 제공합니다. 금융, 투자 또는 거래에 대한 조언이 아닙니다. 과거 실적이 미래 결과를 보장하지 않습니다. 거래에 대한 책임은 본인에게 있습니다.'),
('PF_DISCLAIMER_TEXT','zh','LiquidityHQ 提供的数据分析和软件工具仅供参考。这不构成金融、投资或交易建议。过去的表现不代表未来的结果。交易风险自负。'),
('PF_DISCLAIMER_TEXT','ru','LiquidityHQ предоставляет аналитику данных и программные инструменты только в информационных целях. Это не финансовая, инвестиционная или торговая рекомендация. Прошлые результаты не гарантируют будущих. Вы торгуете на свой риск.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
