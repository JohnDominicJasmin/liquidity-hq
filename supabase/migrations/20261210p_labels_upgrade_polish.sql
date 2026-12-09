-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Upgrade page polish (#2875): no arrow glued to the Back link or the Get Pro button, no full stop on the Pro-gate headline. Same meaning in every language.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('UPGRADE_BACK_LABEL','ar','رجوع'),
('UPGRADE_BACK_LABEL','en','Back'),
('UPGRADE_BACK_LABEL','ko','뒤로'),
('UPGRADE_BACK_LABEL','ru','Назад'),
('UPGRADE_BACK_LABEL','zh','返回'),
('UPGRADE_CHECKOUT_BUTTON_CTA','ar','احصل على Pro، $49/شهريًا'),
('UPGRADE_CHECKOUT_BUTTON_CTA','en','Get Pro, $49/mo'),
('UPGRADE_CHECKOUT_BUTTON_CTA','ko','Pro 시작, $49/월'),
('UPGRADE_CHECKOUT_BUTTON_CTA','ru','Получить Pro, $49/мес'),
('UPGRADE_CHECKOUT_BUTTON_CTA','zh','获取 Pro,$49/月'),
('UPGRADE_GATE_HEADLINE_FEATURE','ar','{feature} ضمن خطة Pro'),
('UPGRADE_GATE_HEADLINE_FEATURE','en','{feature} is part of Pro'),
('UPGRADE_GATE_HEADLINE_FEATURE','ko','{feature}은(는) Pro 전용 기능입니다'),
('UPGRADE_GATE_HEADLINE_FEATURE','ru','{feature} входит в Pro'),
('UPGRADE_GATE_HEADLINE_FEATURE','zh','{feature} 为 Pro 专属功能'),
('UPGRADE_GATE_HEADLINE_DEFAULT','ar','هذه الميزة ضمن خطة Pro'),
('UPGRADE_GATE_HEADLINE_DEFAULT','en','This is part of Pro'),
('UPGRADE_GATE_HEADLINE_DEFAULT','ko','이 기능은 Pro 전용입니다'),
('UPGRADE_GATE_HEADLINE_DEFAULT','ru','Это входит в Pro'),
('UPGRADE_GATE_HEADLINE_DEFAULT','zh','此功能为 Pro 专属')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- Trial account: the Pro card says it is their plan, with the end date in their own clock.
insert into lhq_labels (key, locale, value) values
('UPGRADE_PRO_CARD_TRIAL','ar','خطتك الحالية، تنتهي التجربة في {date}'),
('UPGRADE_PRO_CARD_TRIAL','en','Your plan, trial ends {date}'),
('UPGRADE_PRO_CARD_TRIAL','ko','현재 요금제, 체험 종료 {date}'),
('UPGRADE_PRO_CARD_TRIAL','ru','Ваш тариф, пробный период до {date}'),
('UPGRADE_PRO_CARD_TRIAL','zh','您的方案,试用于 {date} 结束')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('UPGRADE_BACK_LABEL','ar','رجوع'),
('UPGRADE_BACK_LABEL','en','Back'),
('UPGRADE_BACK_LABEL','ko','뒤로'),
('UPGRADE_BACK_LABEL','ru','Назад'),
('UPGRADE_BACK_LABEL','zh','返回'),
('UPGRADE_CHECKOUT_BUTTON_CTA','ar','احصل على Pro، $49/شهريًا'),
('UPGRADE_CHECKOUT_BUTTON_CTA','en','Get Pro, $49/mo'),
('UPGRADE_CHECKOUT_BUTTON_CTA','ko','Pro 시작, $49/월'),
('UPGRADE_CHECKOUT_BUTTON_CTA','ru','Получить Pro, $49/мес'),
('UPGRADE_CHECKOUT_BUTTON_CTA','zh','获取 Pro,$49/月'),
('UPGRADE_GATE_HEADLINE_FEATURE','ar','{feature} ضمن خطة Pro'),
('UPGRADE_GATE_HEADLINE_FEATURE','en','{feature} is part of Pro'),
('UPGRADE_GATE_HEADLINE_FEATURE','ko','{feature}은(는) Pro 전용 기능입니다'),
('UPGRADE_GATE_HEADLINE_FEATURE','ru','{feature} входит в Pro'),
('UPGRADE_GATE_HEADLINE_FEATURE','zh','{feature} 为 Pro 专属功能'),
('UPGRADE_GATE_HEADLINE_DEFAULT','ar','هذه الميزة ضمن خطة Pro'),
('UPGRADE_GATE_HEADLINE_DEFAULT','en','This is part of Pro'),
('UPGRADE_GATE_HEADLINE_DEFAULT','ko','이 기능은 Pro 전용입니다'),
('UPGRADE_GATE_HEADLINE_DEFAULT','ru','Это входит в Pro'),
('UPGRADE_GATE_HEADLINE_DEFAULT','zh','此功能为 Pro 专属')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

insert into lhq_dev_labels (key, locale, value) values
('UPGRADE_PRO_CARD_TRIAL','ar','خطتك الحالية، تنتهي التجربة في {date}'),
('UPGRADE_PRO_CARD_TRIAL','en','Your plan, trial ends {date}'),
('UPGRADE_PRO_CARD_TRIAL','ko','현재 요금제, 체험 종료 {date}'),
('UPGRADE_PRO_CARD_TRIAL','ru','Ваш тариф, пробный период до {date}'),
('UPGRADE_PRO_CARD_TRIAL','zh','您的方案,试用于 {date} 结束')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
