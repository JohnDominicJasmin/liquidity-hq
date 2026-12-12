-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Push on iPhone, and a test push that reaches nothing (142ci, 142ch).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('SETTINGS_PUSH_IOS_HOMESCREEN','ar','على iPhone وiPad، أضف LiquidityHQ أولًا إلى الشاشة الرئيسية (مشاركة ثم إضافة إلى الشاشة الرئيسية)، وافتحه من هناك ثم فعّل هذا.'),
('SETTINGS_PUSH_IOS_HOMESCREEN','en','On iPhone and iPad, first add LiquidityHQ to your Home Screen (Share, then Add to Home Screen), open it from there and turn this on.'),
('SETTINGS_PUSH_IOS_HOMESCREEN','ko','iPhone과 iPad에서는 먼저 LiquidityHQ를 홈 화면에 추가한 뒤(공유 > 홈 화면에 추가), 거기에서 열어 이 기능을 켜세요.'),
('SETTINGS_PUSH_IOS_HOMESCREEN','ru','На iPhone и iPad сначала добавьте LiquidityHQ на экран «Домой» (Поделиться, затем «На экран Домой»), откройте оттуда и включите.'),
('SETTINGS_PUSH_IOS_HOMESCREEN','zh','在 iPhone 和 iPad 上，请先将 LiquidityHQ 添加到主屏幕（分享，然后“添加到主屏幕”），从那里打开后再开启。'),
('SETTINGS_TEST_PUSH_NOT_DELIVERED','ar','لم يصل شيء إلى هذا الجهاز. تأكد من السماح بإشعارات LiquidityHQ في إعدادات جهازك.'),
('SETTINGS_TEST_PUSH_NOT_DELIVERED','en','Nothing reached this device. Check that notifications are allowed for LiquidityHQ in your device settings.'),
('SETTINGS_TEST_PUSH_NOT_DELIVERED','ko','이 기기에 전달되지 않았습니다. 기기 설정에서 LiquidityHQ 알림이 허용되어 있는지 확인하세요.'),
('SETTINGS_TEST_PUSH_NOT_DELIVERED','ru','На это устройство ничего не пришло. Проверьте в настройках устройства, что уведомления LiquidityHQ разрешены.'),
('SETTINGS_TEST_PUSH_NOT_DELIVERED','zh','此设备没有收到通知。请在设备设置中确认已允许 LiquidityHQ 发送通知。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('SETTINGS_PUSH_IOS_HOMESCREEN','ar','على iPhone وiPad، أضف LiquidityHQ أولًا إلى الشاشة الرئيسية (مشاركة ثم إضافة إلى الشاشة الرئيسية)، وافتحه من هناك ثم فعّل هذا.'),
('SETTINGS_PUSH_IOS_HOMESCREEN','en','On iPhone and iPad, first add LiquidityHQ to your Home Screen (Share, then Add to Home Screen), open it from there and turn this on.'),
('SETTINGS_PUSH_IOS_HOMESCREEN','ko','iPhone과 iPad에서는 먼저 LiquidityHQ를 홈 화면에 추가한 뒤(공유 > 홈 화면에 추가), 거기에서 열어 이 기능을 켜세요.'),
('SETTINGS_PUSH_IOS_HOMESCREEN','ru','На iPhone и iPad сначала добавьте LiquidityHQ на экран «Домой» (Поделиться, затем «На экран Домой»), откройте оттуда и включите.'),
('SETTINGS_PUSH_IOS_HOMESCREEN','zh','在 iPhone 和 iPad 上，请先将 LiquidityHQ 添加到主屏幕（分享，然后“添加到主屏幕”），从那里打开后再开启。'),
('SETTINGS_TEST_PUSH_NOT_DELIVERED','ar','لم يصل شيء إلى هذا الجهاز. تأكد من السماح بإشعارات LiquidityHQ في إعدادات جهازك.'),
('SETTINGS_TEST_PUSH_NOT_DELIVERED','en','Nothing reached this device. Check that notifications are allowed for LiquidityHQ in your device settings.'),
('SETTINGS_TEST_PUSH_NOT_DELIVERED','ko','이 기기에 전달되지 않았습니다. 기기 설정에서 LiquidityHQ 알림이 허용되어 있는지 확인하세요.'),
('SETTINGS_TEST_PUSH_NOT_DELIVERED','ru','На это устройство ничего не пришло. Проверьте в настройках устройства, что уведомления LiquidityHQ разрешены.'),
('SETTINGS_TEST_PUSH_NOT_DELIVERED','zh','此设备没有收到通知。请在设备设置中确认已允许 LiquidityHQ 发送通知。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
