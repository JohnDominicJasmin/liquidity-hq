-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Account flow (PM 2026-12-10, #1185 items 5 and 7): Sign out ends this device only, Settings gets Sign out of all devices (with a confirm line), and the setup wizard's first step names the account it is for.
-- New keys: SETTINGS_SIGN_OUT_ALL_BUTTON, SETTINGS_SIGN_OUT_ALL_CONFIRM, SETTINGS_SIGN_OUT_ALL_YES, SETTINGS_SIGN_OUT_ALL_CANCEL, ONBOARDING_FLOW_NEW_ACCOUNT.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('SETTINGS_SIGN_OUT_ALL_BUTTON','ar','تسجيل الخروج من جميع الأجهزة'),
('SETTINGS_SIGN_OUT_ALL_BUTTON','en','Sign out of all devices'),
('SETTINGS_SIGN_OUT_ALL_BUTTON','ko','모든 기기에서 로그아웃'),
('SETTINGS_SIGN_OUT_ALL_BUTTON','ru','Выйти на всех устройствах'),
('SETTINGS_SIGN_OUT_ALL_BUTTON','zh','退出所有设备'),
('SETTINGS_SIGN_OUT_ALL_CONFIRM','ar','سيؤدي هذا إلى تسجيل خروجك من جميع الأجهزة، بما فيها هذا الجهاز.'),
('SETTINGS_SIGN_OUT_ALL_CONFIRM','en','This signs you out on every device, including this one.'),
('SETTINGS_SIGN_OUT_ALL_CONFIRM','ko','이 기기를 포함해 모든 기기에서 로그아웃됩니다.'),
('SETTINGS_SIGN_OUT_ALL_CONFIRM','ru','Вы выйдете на всех устройствах, включая это.'),
('SETTINGS_SIGN_OUT_ALL_CONFIRM','zh','这会让您在所有设备上退出，包括当前设备。'),
('SETTINGS_SIGN_OUT_ALL_YES','ar','الخروج من كل مكان'),
('SETTINGS_SIGN_OUT_ALL_YES','en','Sign out everywhere'),
('SETTINGS_SIGN_OUT_ALL_YES','ko','모두 로그아웃'),
('SETTINGS_SIGN_OUT_ALL_YES','ru','Выйти везде'),
('SETTINGS_SIGN_OUT_ALL_YES','zh','全部退出'),
('SETTINGS_SIGN_OUT_ALL_CANCEL','ar','إلغاء'),
('SETTINGS_SIGN_OUT_ALL_CANCEL','en','Cancel'),
('SETTINGS_SIGN_OUT_ALL_CANCEL','ko','취소'),
('SETTINGS_SIGN_OUT_ALL_CANCEL','ru','Отмена'),
('SETTINGS_SIGN_OUT_ALL_CANCEL','zh','取消'),
('ONBOARDING_FLOW_NEW_ACCOUNT','ar','حساب جديد لـ {email}'),
('ONBOARDING_FLOW_NEW_ACCOUNT','en','New account for {email}'),
('ONBOARDING_FLOW_NEW_ACCOUNT','ko','{email}의 새 계정'),
('ONBOARDING_FLOW_NEW_ACCOUNT','ru','Новый аккаунт для {email}'),
('ONBOARDING_FLOW_NEW_ACCOUNT','zh','{email} 的新账户')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('SETTINGS_SIGN_OUT_ALL_BUTTON','ar','تسجيل الخروج من جميع الأجهزة'),
('SETTINGS_SIGN_OUT_ALL_BUTTON','en','Sign out of all devices'),
('SETTINGS_SIGN_OUT_ALL_BUTTON','ko','모든 기기에서 로그아웃'),
('SETTINGS_SIGN_OUT_ALL_BUTTON','ru','Выйти на всех устройствах'),
('SETTINGS_SIGN_OUT_ALL_BUTTON','zh','退出所有设备'),
('SETTINGS_SIGN_OUT_ALL_CONFIRM','ar','سيؤدي هذا إلى تسجيل خروجك من جميع الأجهزة، بما فيها هذا الجهاز.'),
('SETTINGS_SIGN_OUT_ALL_CONFIRM','en','This signs you out on every device, including this one.'),
('SETTINGS_SIGN_OUT_ALL_CONFIRM','ko','이 기기를 포함해 모든 기기에서 로그아웃됩니다.'),
('SETTINGS_SIGN_OUT_ALL_CONFIRM','ru','Вы выйдете на всех устройствах, включая это.'),
('SETTINGS_SIGN_OUT_ALL_CONFIRM','zh','这会让您在所有设备上退出，包括当前设备。'),
('SETTINGS_SIGN_OUT_ALL_YES','ar','الخروج من كل مكان'),
('SETTINGS_SIGN_OUT_ALL_YES','en','Sign out everywhere'),
('SETTINGS_SIGN_OUT_ALL_YES','ko','모두 로그아웃'),
('SETTINGS_SIGN_OUT_ALL_YES','ru','Выйти везде'),
('SETTINGS_SIGN_OUT_ALL_YES','zh','全部退出'),
('SETTINGS_SIGN_OUT_ALL_CANCEL','ar','إلغاء'),
('SETTINGS_SIGN_OUT_ALL_CANCEL','en','Cancel'),
('SETTINGS_SIGN_OUT_ALL_CANCEL','ko','취소'),
('SETTINGS_SIGN_OUT_ALL_CANCEL','ru','Отмена'),
('SETTINGS_SIGN_OUT_ALL_CANCEL','zh','取消'),
('ONBOARDING_FLOW_NEW_ACCOUNT','ar','حساب جديد لـ {email}'),
('ONBOARDING_FLOW_NEW_ACCOUNT','en','New account for {email}'),
('ONBOARDING_FLOW_NEW_ACCOUNT','ko','{email}의 새 계정'),
('ONBOARDING_FLOW_NEW_ACCOUNT','ru','Новый аккаунт для {email}'),
('ONBOARDING_FLOW_NEW_ACCOUNT','zh','{email} 的新账户')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
