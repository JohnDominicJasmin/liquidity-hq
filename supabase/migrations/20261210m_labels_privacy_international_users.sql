-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- #1185 item 74: /privacy showed the "international users" paragraph in English to Korean, Chinese, Arabic and Russian visitors,
-- because those rows were deleted on purpose when the wording lost its location (20261031b). These rows restore them for the
-- current English sentence. Same meaning as the English row, no place named. Idempotent.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','ko','귀하의 데이터는 당사의 호스팅 및 서비스 제공업체에 의해 귀하의 국가 외부로 전송되어 처리될 수 있습니다. 플랫폼을 이용함으로써 귀하는 이러한 전송에 동의하게 됩니다.'),
('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','zh','我们的托管和服务提供商可能会将您的数据传输至您所在国家或地区以外并在当地进行处理。使用本平台即表示您同意此类传输。'),
('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','ar','قد يقوم مزودو الاستضافة والخدمات لدينا بنقل بياناتك ومعالجتها خارج بلدك. باستخدامك المنصة، فإنك توافق على هذا النقل.'),
('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','ru','Наши хостинг- и сервис-провайдеры могут передавать ваши данные и обрабатывать их за пределами вашей страны. Используя Платформу, вы соглашаетесь на такую передачу.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','ko','귀하의 데이터는 당사의 호스팅 및 서비스 제공업체에 의해 귀하의 국가 외부로 전송되어 처리될 수 있습니다. 플랫폼을 이용함으로써 귀하는 이러한 전송에 동의하게 됩니다.'),
('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','zh','我们的托管和服务提供商可能会将您的数据传输至您所在国家或地区以外并在当地进行处理。使用本平台即表示您同意此类传输。'),
('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','ar','قد يقوم مزودو الاستضافة والخدمات لدينا بنقل بياناتك ومعالجتها خارج بلدك. باستخدامك المنصة، فإنك توافق على هذا النقل.'),
('PRIVACY_SECTION_INTERNATIONAL_USERS_BODY','ru','Наши хостинг- и сервис-провайдеры могут передавать ваши данные и обрабатывать их за пределами вашей страны. Используя Платформу, вы соглашаетесь на такую передачу.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- VERIFY after applying, per project:
--   select locale, left(value, 40) from lhq_labels where key = 'PRIVACY_SECTION_INTERNATIONAL_USERS_BODY';  -- 5 rows
