-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Settings can change the account's time zone (#1185, PM 2026-12-29, next batch C): the row's label, the device button and the line on what the zone decides.
-- New keys only, so there are no old values to keep. Upserts only. 12 rows.
-- md5 of each value:
--   SETTINGS_TZ_LABEL en 1c96489b890acf7ccbb4bd0dc306870b
--   SETTINGS_TZ_LABEL ko 6d8a2b84cec76ef38389aa4452f05330
--   SETTINGS_TZ_LABEL zh 1220b05a052977a05451a3ecbaf8bd21
--   SETTINGS_TZ_LABEL ru 17128ae3d8dfeeb3473fdcadf671bd65
--   SETTINGS_TZ_USE_DEVICE en 105a7d217b9677c597d9778d63fac62e
--   SETTINGS_TZ_USE_DEVICE ko 963bb72e0d535115efd11693ba0a3354
--   SETTINGS_TZ_USE_DEVICE zh 957127a3cab05e7d156c73e265d5dbe8
--   SETTINGS_TZ_USE_DEVICE ru 5b158c6ff489bbda95a6efb06164ca09
--   SETTINGS_TZ_DESC en a9ce5b7f93adbda87a176c455e90f8a1
--   SETTINGS_TZ_DESC ko 85b9fe0c4d54636a93c727fc771ea4d5
--   SETTINGS_TZ_DESC zh 2e34cdc689c31be3606f8e4e2acfe4c4
--   SETTINGS_TZ_DESC ru d66480d851a096f0a1e852794c0fb12b

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('SETTINGS_TZ_LABEL','en','Time zone'),
  ('SETTINGS_TZ_LABEL','ko','시간대'),
  ('SETTINGS_TZ_LABEL','zh','时区'),
  ('SETTINGS_TZ_LABEL','ru','Часовой пояс'),
  ('SETTINGS_TZ_USE_DEVICE','en','Use this device''s time zone: {zone}'),
  ('SETTINGS_TZ_USE_DEVICE','ko','이 기기의 시간대 사용: {zone}'),
  ('SETTINGS_TZ_USE_DEVICE','zh','使用此设备的时区：{zone}'),
  ('SETTINGS_TZ_USE_DEVICE','ru','Использовать часовой пояс этого устройства: {zone}'),
  ('SETTINGS_TZ_DESC','en','Quiet hours, the daily summary and alert times follow this time zone.'),
  ('SETTINGS_TZ_DESC','ko','방해 금지 시간, 일일 요약, 알림 시간이 이 시간대를 따릅니다.'),
  ('SETTINGS_TZ_DESC','zh','免打扰时段、每日总结和提醒时间都按此时区计算。'),
  ('SETTINGS_TZ_DESC','ru','Тихие часы, ежедневная сводка и время оповещений идут по этому часовому поясу.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('SETTINGS_TZ_LABEL','en','Time zone'),
  ('SETTINGS_TZ_LABEL','ko','시간대'),
  ('SETTINGS_TZ_LABEL','zh','时区'),
  ('SETTINGS_TZ_LABEL','ru','Часовой пояс'),
  ('SETTINGS_TZ_USE_DEVICE','en','Use this device''s time zone: {zone}'),
  ('SETTINGS_TZ_USE_DEVICE','ko','이 기기의 시간대 사용: {zone}'),
  ('SETTINGS_TZ_USE_DEVICE','zh','使用此设备的时区：{zone}'),
  ('SETTINGS_TZ_USE_DEVICE','ru','Использовать часовой пояс этого устройства: {zone}'),
  ('SETTINGS_TZ_DESC','en','Quiet hours, the daily summary and alert times follow this time zone.'),
  ('SETTINGS_TZ_DESC','ko','방해 금지 시간, 일일 요약, 알림 시간이 이 시간대를 따릅니다.'),
  ('SETTINGS_TZ_DESC','zh','免打扰时段、每日总结和提醒时间都按此时区计算。'),
  ('SETTINGS_TZ_DESC','ru','Тихие часы, ежедневная сводка и время оповещений идут по этому часовому поясу.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
