-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Upgrade title and subtitle in plain words (#1185 AUD-5, owner's wording 2026-12-14). New keys; they replace UPGRADE_HERO_TITLE / _SUBTITLE.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('UPGRADE_HERO_TITLE2','ar','احصل على Pro'),
('UPGRADE_HERO_TITLE2','en','Get Pro'),
('UPGRADE_HERO_TITLE2','ko','Pro 이용하기'),
('UPGRADE_HERO_TITLE2','ru','Подключите Pro'),
('UPGRADE_HERO_TITLE2','zh','开通 Pro'),
('UPGRADE_HERO_SUBTITLE2','ar','أطر زمنية أسرع، وجميع الإشارات، والمزيد من الذكاء الاصطناعي في خطة واحدة.'),
('UPGRADE_HERO_SUBTITLE2','en','Faster timeframes, every signal and more AI in one plan.'),
('UPGRADE_HERO_SUBTITLE2','ko','더 빠른 타임프레임, 모든 신호, 더 많은 AI를 하나의 요금제로.'),
('UPGRADE_HERO_SUBTITLE2','ru','Более быстрые таймфреймы, все сигналы и больше ИИ в одном тарифе.'),
('UPGRADE_HERO_SUBTITLE2','zh','更快的周期、全部信号和更多 AI，一个套餐全包含。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('UPGRADE_HERO_TITLE2','ar','احصل على Pro'),
('UPGRADE_HERO_TITLE2','en','Get Pro'),
('UPGRADE_HERO_TITLE2','ko','Pro 이용하기'),
('UPGRADE_HERO_TITLE2','ru','Подключите Pro'),
('UPGRADE_HERO_TITLE2','zh','开通 Pro'),
('UPGRADE_HERO_SUBTITLE2','ar','أطر زمنية أسرع، وجميع الإشارات، والمزيد من الذكاء الاصطناعي في خطة واحدة.'),
('UPGRADE_HERO_SUBTITLE2','en','Faster timeframes, every signal and more AI in one plan.'),
('UPGRADE_HERO_SUBTITLE2','ko','더 빠른 타임프레임, 모든 신호, 더 많은 AI를 하나의 요금제로.'),
('UPGRADE_HERO_SUBTITLE2','ru','Более быстрые таймфреймы, все сигналы и больше ИИ в одном тарифе.'),
('UPGRADE_HERO_SUBTITLE2','zh','更快的周期、全部信号和更多 AI，一个套餐全包含。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
