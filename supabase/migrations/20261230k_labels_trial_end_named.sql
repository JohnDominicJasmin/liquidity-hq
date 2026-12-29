-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The trial's end is named, not counted (PM 2026-12-30, next batch N): the reminder mail's subject, title and end line, and the banner's last day and hover. Upserts only. 24 rows.
-- New keys (no old value): EMAIL_TRIAL_SUBJECT_ON, EMAIL_TRIAL_TITLE_ON, EMAIL_TRIAL_ENDS_AT, TRIAL_BANNER_ENDS_TODAY, TRIAL_BANNER_ENDS_TOMORROW, TRIAL_BANNER_ENDS_ON.
-- THE VALUES THESE ROWS REPLACE, to put back if needed (the same upsert with these values):
-- md5 of each value:
--   EMAIL_TRIAL_SUBJECT_ON en 990b11b40501e1fe3419d1e7ae81a826
--   EMAIL_TRIAL_SUBJECT_ON ko 7a3baabc86d3234d17b20484aba35eba
--   EMAIL_TRIAL_SUBJECT_ON zh be4a0eefbd272337f9855e4a0acde054
--   EMAIL_TRIAL_SUBJECT_ON ru d546395ef591175ebd438c8a0708c95d
--   EMAIL_TRIAL_TITLE_ON en bdf3eb96c24d0520c2a2bbe7cc7ba4c9
--   EMAIL_TRIAL_TITLE_ON ko f4331e39e15592c4f29f70bea4b942d4
--   EMAIL_TRIAL_TITLE_ON zh a4e332314cb308f4a636cb6ec24cf724
--   EMAIL_TRIAL_TITLE_ON ru c5a267718899b0a309797834d156306f
--   EMAIL_TRIAL_ENDS_AT en 204cd7b51c173aa1058c144f9c1787e7
--   EMAIL_TRIAL_ENDS_AT ko 40cf0587f5f47d8336631dc784f7af55
--   EMAIL_TRIAL_ENDS_AT zh 490cc4970787b99bea171a53b1ac70bc
--   EMAIL_TRIAL_ENDS_AT ru 88c968165759e2cc4120da01dcd47445
--   TRIAL_BANNER_ENDS_TODAY en 2fde57c21de1cc8b1fccd689607362e8
--   TRIAL_BANNER_ENDS_TODAY ko dbd67494d25881ce0f483f558428a370
--   TRIAL_BANNER_ENDS_TODAY zh 8ead3f48f279c0c10ff6aedd842ee43c
--   TRIAL_BANNER_ENDS_TODAY ru f776ed41416c619cd89562c28f234f37
--   TRIAL_BANNER_ENDS_TOMORROW en b5872c5b4352f66d8c6a4c3ca79dcb58
--   TRIAL_BANNER_ENDS_TOMORROW ko 8e361cc6efad04d960a641d354a5913f
--   TRIAL_BANNER_ENDS_TOMORROW zh d093d417398742304596bf82d1b0ba5d
--   TRIAL_BANNER_ENDS_TOMORROW ru 79029b69da9a14173c751e2ce60d0e92
--   TRIAL_BANNER_ENDS_ON en 9b0a319f68b1703f048fa44b55be89f1
--   TRIAL_BANNER_ENDS_ON ko 0fddc3a4633fbb606a0cc3fcfa5f0ed9
--   TRIAL_BANNER_ENDS_ON zh 93e9b10e41d77f4840270cd1bd5c48ed
--   TRIAL_BANNER_ENDS_ON ru 6a295ccdc415ff16690688df6a93a2dc

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('EMAIL_TRIAL_SUBJECT_ON','en','Your {app} Pro trial ends {day}'),
  ('EMAIL_TRIAL_SUBJECT_ON','ko','{app} Pro 체험이 {day}에 끝납니다'),
  ('EMAIL_TRIAL_SUBJECT_ON','zh','您的 {app} Pro 试用将于{day}结束'),
  ('EMAIL_TRIAL_SUBJECT_ON','ru','Пробный период {app} Pro заканчивается: {day}'),
  ('EMAIL_TRIAL_TITLE_ON','en','Your Pro trial ends {day}'),
  ('EMAIL_TRIAL_TITLE_ON','ko','Pro 체험이 {day}에 끝납니다'),
  ('EMAIL_TRIAL_TITLE_ON','zh','您的 Pro 试用将于{day}结束'),
  ('EMAIL_TRIAL_TITLE_ON','ru','Пробный период Pro заканчивается: {day}'),
  ('EMAIL_TRIAL_ENDS_AT','en','It ends on {day} at {time}.'),
  ('EMAIL_TRIAL_ENDS_AT','ko','{day} {time}에 종료됩니다.'),
  ('EMAIL_TRIAL_ENDS_AT','zh','将于{day} {time}结束。'),
  ('EMAIL_TRIAL_ENDS_AT','ru','Он заканчивается: {day}, {time}.'),
  ('TRIAL_BANNER_ENDS_TODAY','en','ends today at {time}'),
  ('TRIAL_BANNER_ENDS_TODAY','ko','오늘 {time}에 종료'),
  ('TRIAL_BANNER_ENDS_TODAY','zh','今天 {time} 结束'),
  ('TRIAL_BANNER_ENDS_TODAY','ru','заканчивается сегодня в {time}'),
  ('TRIAL_BANNER_ENDS_TOMORROW','en','ends tomorrow at {time}'),
  ('TRIAL_BANNER_ENDS_TOMORROW','ko','내일 {time}에 종료'),
  ('TRIAL_BANNER_ENDS_TOMORROW','zh','明天 {time} 结束'),
  ('TRIAL_BANNER_ENDS_TOMORROW','ru','заканчивается завтра в {time}'),
  ('TRIAL_BANNER_ENDS_ON','en','Ends {day} at {time}'),
  ('TRIAL_BANNER_ENDS_ON','ko','{day} {time}에 종료'),
  ('TRIAL_BANNER_ENDS_ON','zh','{day} {time} 结束'),
  ('TRIAL_BANNER_ENDS_ON','ru','Заканчивается: {day}, {time}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('EMAIL_TRIAL_SUBJECT_ON','en','Your {app} Pro trial ends {day}'),
  ('EMAIL_TRIAL_SUBJECT_ON','ko','{app} Pro 체험이 {day}에 끝납니다'),
  ('EMAIL_TRIAL_SUBJECT_ON','zh','您的 {app} Pro 试用将于{day}结束'),
  ('EMAIL_TRIAL_SUBJECT_ON','ru','Пробный период {app} Pro заканчивается: {day}'),
  ('EMAIL_TRIAL_TITLE_ON','en','Your Pro trial ends {day}'),
  ('EMAIL_TRIAL_TITLE_ON','ko','Pro 체험이 {day}에 끝납니다'),
  ('EMAIL_TRIAL_TITLE_ON','zh','您的 Pro 试用将于{day}结束'),
  ('EMAIL_TRIAL_TITLE_ON','ru','Пробный период Pro заканчивается: {day}'),
  ('EMAIL_TRIAL_ENDS_AT','en','It ends on {day} at {time}.'),
  ('EMAIL_TRIAL_ENDS_AT','ko','{day} {time}에 종료됩니다.'),
  ('EMAIL_TRIAL_ENDS_AT','zh','将于{day} {time}结束。'),
  ('EMAIL_TRIAL_ENDS_AT','ru','Он заканчивается: {day}, {time}.'),
  ('TRIAL_BANNER_ENDS_TODAY','en','ends today at {time}'),
  ('TRIAL_BANNER_ENDS_TODAY','ko','오늘 {time}에 종료'),
  ('TRIAL_BANNER_ENDS_TODAY','zh','今天 {time} 结束'),
  ('TRIAL_BANNER_ENDS_TODAY','ru','заканчивается сегодня в {time}'),
  ('TRIAL_BANNER_ENDS_TOMORROW','en','ends tomorrow at {time}'),
  ('TRIAL_BANNER_ENDS_TOMORROW','ko','내일 {time}에 종료'),
  ('TRIAL_BANNER_ENDS_TOMORROW','zh','明天 {time} 结束'),
  ('TRIAL_BANNER_ENDS_TOMORROW','ru','заканчивается завтра в {time}'),
  ('TRIAL_BANNER_ENDS_ON','en','Ends {day} at {time}'),
  ('TRIAL_BANNER_ENDS_ON','ko','{day} {time}에 종료'),
  ('TRIAL_BANNER_ENDS_ON','zh','{day} {time} 结束'),
  ('TRIAL_BANNER_ENDS_ON','ru','Заканчивается: {day}, {time}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
