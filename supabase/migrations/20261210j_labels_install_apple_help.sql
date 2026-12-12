-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- How to add the app to the Home Screen on iPhone and iPad (142eg). Apply with 20261209x.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('PWA_INSTALL_APPLE_HELP','ar','اضغط مشاركة ثم إضافة إلى الشاشة الرئيسية.'),
('PWA_INSTALL_APPLE_HELP','en','Tap Share, then Add to Home Screen.'),
('PWA_INSTALL_APPLE_HELP','ko','공유를 누른 다음 홈 화면에 추가를 누르세요.'),
('PWA_INSTALL_APPLE_HELP','ru','Нажмите «Поделиться», затем «На экран Домой».'),
('PWA_INSTALL_APPLE_HELP','zh','点按“分享”，然后选择“添加到主屏幕”。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('PWA_INSTALL_APPLE_HELP','ar','اضغط مشاركة ثم إضافة إلى الشاشة الرئيسية.'),
('PWA_INSTALL_APPLE_HELP','en','Tap Share, then Add to Home Screen.'),
('PWA_INSTALL_APPLE_HELP','ko','공유를 누른 다음 홈 화면에 추가를 누르세요.'),
('PWA_INSTALL_APPLE_HELP','ru','Нажмите «Поделиться», затем «На экран Домой».'),
('PWA_INSTALL_APPLE_HELP','zh','点按“分享”，然后选择“添加到主屏幕”。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
