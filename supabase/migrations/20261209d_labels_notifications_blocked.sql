-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Notification permission blocked: the steps for the visitor's browser, shown in the app instead of a browser alert box.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('NOTIFS_BLOCKED_CHROMIUM','ar','الإشعارات محظورة لهذا الموقع. انقر على أيقونة القفل بجوار العنوان، واضبط الإشعارات على السماح، ثم فعّل هذا مرة أخرى.'),
('NOTIFS_BLOCKED_CHROMIUM','en','Notifications are blocked for this site. Click the lock icon next to the address, set Notifications to Allow, then turn this on again.'),
('NOTIFS_BLOCKED_CHROMIUM','ko','이 사이트의 알림이 차단되어 있습니다. 주소 옆 자물쇠 아이콘을 눌러 알림을 허용으로 바꾼 뒤 다시 켜 주세요.'),
('NOTIFS_BLOCKED_CHROMIUM','ru','Уведомления для этого сайта заблокированы. Нажмите на значок замка рядом с адресом, разрешите уведомления и включите это снова.'),
('NOTIFS_BLOCKED_CHROMIUM','zh','此网站的通知已被屏蔽。请点击地址栏旁的锁形图标，将“通知”设为允许，然后再次开启。'),
('NOTIFS_BLOCKED_FIREFOX','ar','الإشعارات محظورة لهذا الموقع. انقر على أيقونة القفل بجوار العنوان، وأزل حظر إذن الإشعارات، ثم فعّل هذا مرة أخرى.'),
('NOTIFS_BLOCKED_FIREFOX','en','Notifications are blocked for this site. Click the lock icon next to the address, clear the blocked Notifications permission, then turn this on again.'),
('NOTIFS_BLOCKED_FIREFOX','ko','이 사이트의 알림이 차단되어 있습니다. 주소 옆 자물쇠 아이콘을 눌러 차단된 알림 권한을 해제한 뒤 다시 켜 주세요.'),
('NOTIFS_BLOCKED_FIREFOX','ru','Уведомления для этого сайта заблокированы. Нажмите на значок замка рядом с адресом, снимите блокировку уведомлений и включите это снова.'),
('NOTIFS_BLOCKED_FIREFOX','zh','此网站的通知已被屏蔽。请点击地址栏旁的锁形图标，清除被屏蔽的通知权限，然后再次开启。'),
('NOTIFS_BLOCKED_SAFARI','ar','الإشعارات محظورة لهذا الموقع. افتح Safari > الإعدادات > مواقع الويب > الإشعارات، واسمح لهذا الموقع، ثم فعّل هذا مرة أخرى.'),
('NOTIFS_BLOCKED_SAFARI','en','Notifications are blocked for this site. Open Safari > Settings > Websites > Notifications, allow this site, then turn this on again.'),
('NOTIFS_BLOCKED_SAFARI','ko','이 사이트의 알림이 차단되어 있습니다. Safari > 설정 > 웹사이트 > 알림에서 이 사이트를 허용한 뒤 다시 켜 주세요.'),
('NOTIFS_BLOCKED_SAFARI','ru','Уведомления для этого сайта заблокированы. Откройте Safari > Настройки > Веб-сайты > Уведомления, разрешите этот сайт и включите это снова.'),
('NOTIFS_BLOCKED_SAFARI','zh','此网站的通知已被屏蔽。请打开 Safari > 设置 > 网站 > 通知，允许此网站，然后再次开启。'),
('NOTIFS_BLOCKED_OTHER','ar','الإشعارات محظورة لهذا الموقع. اسمح بها من إعدادات المواقع في متصفحك، ثم فعّل هذا مرة أخرى.'),
('NOTIFS_BLOCKED_OTHER','en','Notifications are blocked for this site. Allow them in your browser''s site settings, then turn this on again.'),
('NOTIFS_BLOCKED_OTHER','ko','이 사이트의 알림이 차단되어 있습니다. 브라우저의 사이트 설정에서 허용한 뒤 다시 켜 주세요.'),
('NOTIFS_BLOCKED_OTHER','ru','Уведомления для этого сайта заблокированы. Разрешите их в настройках сайтов вашего браузера и включите это снова.'),
('NOTIFS_BLOCKED_OTHER','zh','此网站的通知已被屏蔽。请在浏览器的网站设置中允许，然后再次开启。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('NOTIFS_BLOCKED_CHROMIUM','ar','الإشعارات محظورة لهذا الموقع. انقر على أيقونة القفل بجوار العنوان، واضبط الإشعارات على السماح، ثم فعّل هذا مرة أخرى.'),
('NOTIFS_BLOCKED_CHROMIUM','en','Notifications are blocked for this site. Click the lock icon next to the address, set Notifications to Allow, then turn this on again.'),
('NOTIFS_BLOCKED_CHROMIUM','ko','이 사이트의 알림이 차단되어 있습니다. 주소 옆 자물쇠 아이콘을 눌러 알림을 허용으로 바꾼 뒤 다시 켜 주세요.'),
('NOTIFS_BLOCKED_CHROMIUM','ru','Уведомления для этого сайта заблокированы. Нажмите на значок замка рядом с адресом, разрешите уведомления и включите это снова.'),
('NOTIFS_BLOCKED_CHROMIUM','zh','此网站的通知已被屏蔽。请点击地址栏旁的锁形图标，将“通知”设为允许，然后再次开启。'),
('NOTIFS_BLOCKED_FIREFOX','ar','الإشعارات محظورة لهذا الموقع. انقر على أيقونة القفل بجوار العنوان، وأزل حظر إذن الإشعارات، ثم فعّل هذا مرة أخرى.'),
('NOTIFS_BLOCKED_FIREFOX','en','Notifications are blocked for this site. Click the lock icon next to the address, clear the blocked Notifications permission, then turn this on again.'),
('NOTIFS_BLOCKED_FIREFOX','ko','이 사이트의 알림이 차단되어 있습니다. 주소 옆 자물쇠 아이콘을 눌러 차단된 알림 권한을 해제한 뒤 다시 켜 주세요.'),
('NOTIFS_BLOCKED_FIREFOX','ru','Уведомления для этого сайта заблокированы. Нажмите на значок замка рядом с адресом, снимите блокировку уведомлений и включите это снова.'),
('NOTIFS_BLOCKED_FIREFOX','zh','此网站的通知已被屏蔽。请点击地址栏旁的锁形图标，清除被屏蔽的通知权限，然后再次开启。'),
('NOTIFS_BLOCKED_SAFARI','ar','الإشعارات محظورة لهذا الموقع. افتح Safari > الإعدادات > مواقع الويب > الإشعارات، واسمح لهذا الموقع، ثم فعّل هذا مرة أخرى.'),
('NOTIFS_BLOCKED_SAFARI','en','Notifications are blocked for this site. Open Safari > Settings > Websites > Notifications, allow this site, then turn this on again.'),
('NOTIFS_BLOCKED_SAFARI','ko','이 사이트의 알림이 차단되어 있습니다. Safari > 설정 > 웹사이트 > 알림에서 이 사이트를 허용한 뒤 다시 켜 주세요.'),
('NOTIFS_BLOCKED_SAFARI','ru','Уведомления для этого сайта заблокированы. Откройте Safari > Настройки > Веб-сайты > Уведомления, разрешите этот сайт и включите это снова.'),
('NOTIFS_BLOCKED_SAFARI','zh','此网站的通知已被屏蔽。请打开 Safari > 设置 > 网站 > 通知，允许此网站，然后再次开启。'),
('NOTIFS_BLOCKED_OTHER','ar','الإشعارات محظورة لهذا الموقع. اسمح بها من إعدادات المواقع في متصفحك، ثم فعّل هذا مرة أخرى.'),
('NOTIFS_BLOCKED_OTHER','en','Notifications are blocked for this site. Allow them in your browser''s site settings, then turn this on again.'),
('NOTIFS_BLOCKED_OTHER','ko','이 사이트의 알림이 차단되어 있습니다. 브라우저의 사이트 설정에서 허용한 뒤 다시 켜 주세요.'),
('NOTIFS_BLOCKED_OTHER','ru','Уведомления для этого сайта заблокированы. Разрешите их в настройках сайтов вашего браузера и включите это снова.'),
('NOTIFS_BLOCKED_OTHER','zh','此网站的通知已被屏蔽。请在浏览器的网站设置中允许，然后再次开启。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
