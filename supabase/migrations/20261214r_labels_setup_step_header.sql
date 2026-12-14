-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The setup wizard's step line and titles in plain sentence case (UI avoid list, item 118, PM 2026-12-10): "Step 1 of 2" instead of "STEP 01 / 02 - PROFILE", and one-line titles without a full stop or a coloured last word. 3 keys x 5 languages. The old STEP_PREFIX and HEADLINE keys stay defined and unused.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ONBOARDING_FLOW_STEP_COUNT','ar','الخطوة {num} من {total}'),
('ONBOARDING_FLOW_STEP_COUNT','en','Step {num} of {total}'),
('ONBOARDING_FLOW_STEP_COUNT','ko','{total}단계 중 {num}단계'),
('ONBOARDING_FLOW_STEP_COUNT','ru','Шаг {num} из {total}'),
('ONBOARDING_FLOW_STEP_COUNT','zh','第 {num} 步，共 {total} 步'),
('ONBOARDING_FLOW_TITLE_PROFILE','ar','قم بإعداد ملفك الشخصي'),
('ONBOARDING_FLOW_TITLE_PROFILE','en','Set up your profile'),
('ONBOARDING_FLOW_TITLE_PROFILE','ko','프로필을 설정해 보세요'),
('ONBOARDING_FLOW_TITLE_PROFILE','ru','Настройте свой профиль'),
('ONBOARDING_FLOW_TITLE_PROFILE','zh','设置您的个人资料'),
('ONBOARDING_FLOW_TITLE_STYLE','ar','كيف تتداول بشكل أساسي؟'),
('ONBOARDING_FLOW_TITLE_STYLE','en','How do you mainly trade?'),
('ONBOARDING_FLOW_TITLE_STYLE','ko','주로 어떻게 거래하시나요?'),
('ONBOARDING_FLOW_TITLE_STYLE','ru','Как вы в основном торгуете?'),
('ONBOARDING_FLOW_TITLE_STYLE','zh','您平时主要如何交易？')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ONBOARDING_FLOW_STEP_COUNT','ar','الخطوة {num} من {total}'),
('ONBOARDING_FLOW_STEP_COUNT','en','Step {num} of {total}'),
('ONBOARDING_FLOW_STEP_COUNT','ko','{total}단계 중 {num}단계'),
('ONBOARDING_FLOW_STEP_COUNT','ru','Шаг {num} из {total}'),
('ONBOARDING_FLOW_STEP_COUNT','zh','第 {num} 步，共 {total} 步'),
('ONBOARDING_FLOW_TITLE_PROFILE','ar','قم بإعداد ملفك الشخصي'),
('ONBOARDING_FLOW_TITLE_PROFILE','en','Set up your profile'),
('ONBOARDING_FLOW_TITLE_PROFILE','ko','프로필을 설정해 보세요'),
('ONBOARDING_FLOW_TITLE_PROFILE','ru','Настройте свой профиль'),
('ONBOARDING_FLOW_TITLE_PROFILE','zh','设置您的个人资料'),
('ONBOARDING_FLOW_TITLE_STYLE','ar','كيف تتداول بشكل أساسي؟'),
('ONBOARDING_FLOW_TITLE_STYLE','en','How do you mainly trade?'),
('ONBOARDING_FLOW_TITLE_STYLE','ko','주로 어떻게 거래하시나요?'),
('ONBOARDING_FLOW_TITLE_STYLE','ru','Как вы в основном торгуете?'),
('ONBOARDING_FLOW_TITLE_STYLE','zh','您平时主要如何交易？')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
