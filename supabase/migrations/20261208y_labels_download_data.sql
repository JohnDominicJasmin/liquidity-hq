-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Settings > Account: Download my data.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ACCOUNT_EXPORT_LABEL','ar','بياناتك'),
('ACCOUNT_EXPORT_LABEL','en','Your data'),
('ACCOUNT_EXPORT_LABEL','ko','내 데이터'),
('ACCOUNT_EXPORT_LABEL','ru','Ваши данные'),
('ACCOUNT_EXPORT_LABEL','zh','您的数据'),
('ACCOUNT_EXPORT_HINT','ar','ملف بالبيانات التي نحتفظ بها لحسابك: الإعدادات والتنبيهات وإدخالات اليومية والفرضيات والاشتراك.'),
('ACCOUNT_EXPORT_HINT','en','A file with the account data we hold: settings, alerts, journal entries, hypotheses and subscription.'),
('ACCOUNT_EXPORT_HINT','ko','계정에 대해 보관 중인 데이터(설정, 알림, 일지 항목, 가설, 구독)가 담긴 파일입니다.'),
('ACCOUNT_EXPORT_HINT','ru','Файл с данными аккаунта, которые мы храним: настройки, оповещения, записи журнала, гипотезы и подписка.'),
('ACCOUNT_EXPORT_HINT','zh','包含我们为您账户保存的数据的文件：设置、提醒、日志条目、假设和订阅。'),
('ACCOUNT_EXPORT_BUTTON','ar','تنزيل بياناتي'),
('ACCOUNT_EXPORT_BUTTON','en','Download my data'),
('ACCOUNT_EXPORT_BUTTON','ko','내 데이터 다운로드'),
('ACCOUNT_EXPORT_BUTTON','ru','Скачать мои данные'),
('ACCOUNT_EXPORT_BUTTON','zh','下载我的数据'),
('ACCOUNT_EXPORT_WORKING','ar','جارٍ التحضير…'),
('ACCOUNT_EXPORT_WORKING','en','Preparing…'),
('ACCOUNT_EXPORT_WORKING','ko','준비 중…'),
('ACCOUNT_EXPORT_WORKING','ru','Готовим…'),
('ACCOUNT_EXPORT_WORKING','zh','正在准备…'),
('ACCOUNT_EXPORT_ERROR','ar','تعذّر تجهيز ملفك. حاول مرة أخرى.'),
('ACCOUNT_EXPORT_ERROR','en','We couldn''t prepare your file. Try again.'),
('ACCOUNT_EXPORT_ERROR','ko','파일을 준비하지 못했습니다. 다시 시도하세요.'),
('ACCOUNT_EXPORT_ERROR','ru','Не удалось подготовить файл. Попробуйте ещё раз.'),
('ACCOUNT_EXPORT_ERROR','zh','无法准备您的文件。请重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ACCOUNT_EXPORT_LABEL','ar','بياناتك'),
('ACCOUNT_EXPORT_LABEL','en','Your data'),
('ACCOUNT_EXPORT_LABEL','ko','내 데이터'),
('ACCOUNT_EXPORT_LABEL','ru','Ваши данные'),
('ACCOUNT_EXPORT_LABEL','zh','您的数据'),
('ACCOUNT_EXPORT_HINT','ar','ملف بالبيانات التي نحتفظ بها لحسابك: الإعدادات والتنبيهات وإدخالات اليومية والفرضيات والاشتراك.'),
('ACCOUNT_EXPORT_HINT','en','A file with the account data we hold: settings, alerts, journal entries, hypotheses and subscription.'),
('ACCOUNT_EXPORT_HINT','ko','계정에 대해 보관 중인 데이터(설정, 알림, 일지 항목, 가설, 구독)가 담긴 파일입니다.'),
('ACCOUNT_EXPORT_HINT','ru','Файл с данными аккаунта, которые мы храним: настройки, оповещения, записи журнала, гипотезы и подписка.'),
('ACCOUNT_EXPORT_HINT','zh','包含我们为您账户保存的数据的文件：设置、提醒、日志条目、假设和订阅。'),
('ACCOUNT_EXPORT_BUTTON','ar','تنزيل بياناتي'),
('ACCOUNT_EXPORT_BUTTON','en','Download my data'),
('ACCOUNT_EXPORT_BUTTON','ko','내 데이터 다운로드'),
('ACCOUNT_EXPORT_BUTTON','ru','Скачать мои данные'),
('ACCOUNT_EXPORT_BUTTON','zh','下载我的数据'),
('ACCOUNT_EXPORT_WORKING','ar','جارٍ التحضير…'),
('ACCOUNT_EXPORT_WORKING','en','Preparing…'),
('ACCOUNT_EXPORT_WORKING','ko','준비 중…'),
('ACCOUNT_EXPORT_WORKING','ru','Готовим…'),
('ACCOUNT_EXPORT_WORKING','zh','正在准备…'),
('ACCOUNT_EXPORT_ERROR','ar','تعذّر تجهيز ملفك. حاول مرة أخرى.'),
('ACCOUNT_EXPORT_ERROR','en','We couldn''t prepare your file. Try again.'),
('ACCOUNT_EXPORT_ERROR','ko','파일을 준비하지 못했습니다. 다시 시도하세요.'),
('ACCOUNT_EXPORT_ERROR','ru','Не удалось подготовить файл. Попробуйте ещё раз.'),
('ACCOUNT_EXPORT_ERROR','zh','无法准备您的文件。请重试。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
