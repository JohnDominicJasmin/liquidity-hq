-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Path 12 hunt (QA, #3254): the accessible name of a partial grade does not announce a letter that is not drawn. 1 key x 5 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('COIN_HEALTH_PARTIAL_ARIA','ar','تقييم الصحة غير معروض، {label}'),
('COIN_HEALTH_PARTIAL_ARIA','en','Health grade not shown, {label}'),
('COIN_HEALTH_PARTIAL_ARIA','ko','건강 등급 표시 안 됨, {label}'),
('COIN_HEALTH_PARTIAL_ARIA','ru','Оценка состояния не показана, {label}'),
('COIN_HEALTH_PARTIAL_ARIA','zh','健康评级未显示，{label}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('COIN_HEALTH_PARTIAL_ARIA','ar','تقييم الصحة غير معروض، {label}'),
('COIN_HEALTH_PARTIAL_ARIA','en','Health grade not shown, {label}'),
('COIN_HEALTH_PARTIAL_ARIA','ko','건강 등급 표시 안 됨, {label}'),
('COIN_HEALTH_PARTIAL_ARIA','ru','Оценка состояния не показана, {label}'),
('COIN_HEALTH_PARTIAL_ARIA','zh','健康评级未显示，{label}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
