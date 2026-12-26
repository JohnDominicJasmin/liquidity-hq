-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Public pages and Dashboard review (PR 6). Updates only (existing keys, new values) unless a line below says a key is new. ko, zh and ru are AI-drafted and follow each language's existing wording on the same page.
-- C4 /econ-calendar explainer: the table has no previous, forecast or actual columns, so P2, Q2/A2 and Q4/A4 now say only what the page does (past events stay about a day; the impact level).
-- md5(value) per row, for the check after applying:
--   SEO_ECON_P2 en 78b599e8be225956ebf39e5ac65c9c71
--   SEO_ECON_P2 ko 80534a26765e70b9e61d5ac4abf397bf
--   SEO_ECON_P2 zh 8d4cadbbfb7dbc09e7f7cc0a3804fdd1
--   SEO_ECON_P2 ru 90a728b7a2b9d526b6561d4c10c60f69
--   SEO_ECON_Q2 en 0743c689dfe9e5577dfdedc3992799d7
--   SEO_ECON_Q2 ko 712cb6e5bea03288b5eed10a35543423
--   SEO_ECON_Q2 zh ff1db321377e29cd63207391f63b2055
--   SEO_ECON_Q2 ru db150c3d634ac94da7e73d1cf0e9fcbc
--   SEO_ECON_A2 en 1b40d1493724cf399371430ca4434195
--   SEO_ECON_A2 ko 03f6773c934e73efa9bc5bbbf6178254
--   SEO_ECON_A2 zh 805d9984c74fe46e27ebb141b7558ef7
--   SEO_ECON_A2 ru f23b7316027ebe8913403fa235110888
--   SEO_ECON_Q4 en 07577169e018cd72d7f1afd914a32a33
--   SEO_ECON_Q4 ko bd0770e49582883647e939b53e32ead7
--   SEO_ECON_Q4 zh 1beb87fd4950f23aea034347ecf67215
--   SEO_ECON_Q4 ru c5eb9a9289b44a9157031ab6e760d625
--   SEO_ECON_A4 en 4a530c6a66f94251f2fdeb180b7c8759
--   SEO_ECON_A4 ko 26026460c8cb6005c004bedd9fcf27fb
--   SEO_ECON_A4 zh 4b000a587761fd4fb5aee5e50d760236
--   SEO_ECON_A4 ru 88e030b87343df21a9f99a1cb982477d

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('SEO_ECON_P2','en','Past events stay on the calendar for about a day after their release time. Dates follow the published schedules of the Federal Reserve and the statistics agencies.'),
  ('SEO_ECON_P2','ko','지난 이벤트는 발표 시각 이후 약 하루 동안 캘린더에 남아 있습니다. 날짜는 연준과 통계 기관이 발표한 일정을 따릅니다.'),
  ('SEO_ECON_P2','zh','过去的事件会在发布时间之后在日历上保留约一天。日期遵循美联储和统计机构公布的日程。'),
  ('SEO_ECON_P2','ru','Прошедшие события остаются в календаре примерно сутки после времени выхода. Даты следуют опубликованным расписаниям ФРС и статистических ведомств.'),
  ('SEO_ECON_Q2','en','What does the impact level mean?'),
  ('SEO_ECON_Q2','ko','영향도는 무엇을 뜻하나요?'),
  ('SEO_ECON_Q2','zh','影响力等级是什么意思？'),
  ('SEO_ECON_Q2','ru','Что означает уровень важности?'),
  ('SEO_ECON_A2','en','It rates how widely an event is watched. Fed rate decisions, CPI and the jobs report are rated High; the other releases are rated Medium.'),
  ('SEO_ECON_A2','ko','이벤트가 얼마나 널리 주목받는지를 나타내는 등급입니다. 연준 금리 결정, CPI, 고용 보고서는 ''높음'', 그 밖의 발표는 ''보통''입니다.'),
  ('SEO_ECON_A2','zh','它是对事件受关注程度的评级。美联储利率决议、CPI 和就业报告为「高」，其他发布为「中」。'),
  ('SEO_ECON_A2','ru','Это оценка того, насколько широко за событием следят. Решения ФРС по ставке, CPI и отчёт по занятости отмечены как «Высокое», остальные релизы — как «Среднее».'),
  ('SEO_ECON_Q4','en','How long do past events stay on the calendar?'),
  ('SEO_ECON_Q4','ko','지난 이벤트는 캘린더에 얼마나 남아 있나요?'),
  ('SEO_ECON_Q4','zh','过去的事件会在日历上保留多久？'),
  ('SEO_ECON_Q4','ru','Как долго прошедшие события остаются в календаре?'),
  ('SEO_ECON_A4','en','About a day after their release time. After that they leave the list.'),
  ('SEO_ECON_A4','ko','발표 시각 이후 약 하루 동안이며, 그 뒤에는 목록에서 사라집니다.'),
  ('SEO_ECON_A4','zh','发布时间之后约一天，之后会从列表中移除。'),
  ('SEO_ECON_A4','ru','Примерно сутки после времени выхода, затем они исчезают из списка.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('SEO_ECON_P2','en','Past events stay on the calendar for about a day after their release time. Dates follow the published schedules of the Federal Reserve and the statistics agencies.'),
  ('SEO_ECON_P2','ko','지난 이벤트는 발표 시각 이후 약 하루 동안 캘린더에 남아 있습니다. 날짜는 연준과 통계 기관이 발표한 일정을 따릅니다.'),
  ('SEO_ECON_P2','zh','过去的事件会在发布时间之后在日历上保留约一天。日期遵循美联储和统计机构公布的日程。'),
  ('SEO_ECON_P2','ru','Прошедшие события остаются в календаре примерно сутки после времени выхода. Даты следуют опубликованным расписаниям ФРС и статистических ведомств.'),
  ('SEO_ECON_Q2','en','What does the impact level mean?'),
  ('SEO_ECON_Q2','ko','영향도는 무엇을 뜻하나요?'),
  ('SEO_ECON_Q2','zh','影响力等级是什么意思？'),
  ('SEO_ECON_Q2','ru','Что означает уровень важности?'),
  ('SEO_ECON_A2','en','It rates how widely an event is watched. Fed rate decisions, CPI and the jobs report are rated High; the other releases are rated Medium.'),
  ('SEO_ECON_A2','ko','이벤트가 얼마나 널리 주목받는지를 나타내는 등급입니다. 연준 금리 결정, CPI, 고용 보고서는 ''높음'', 그 밖의 발표는 ''보통''입니다.'),
  ('SEO_ECON_A2','zh','它是对事件受关注程度的评级。美联储利率决议、CPI 和就业报告为「高」，其他发布为「中」。'),
  ('SEO_ECON_A2','ru','Это оценка того, насколько широко за событием следят. Решения ФРС по ставке, CPI и отчёт по занятости отмечены как «Высокое», остальные релизы — как «Среднее».'),
  ('SEO_ECON_Q4','en','How long do past events stay on the calendar?'),
  ('SEO_ECON_Q4','ko','지난 이벤트는 캘린더에 얼마나 남아 있나요?'),
  ('SEO_ECON_Q4','zh','过去的事件会在日历上保留多久？'),
  ('SEO_ECON_Q4','ru','Как долго прошедшие события остаются в календаре?'),
  ('SEO_ECON_A4','en','About a day after their release time. After that they leave the list.'),
  ('SEO_ECON_A4','ko','발표 시각 이후 약 하루 동안이며, 그 뒤에는 목록에서 사라집니다.'),
  ('SEO_ECON_A4','zh','发布时间之后约一天，之后会从列表中移除。'),
  ('SEO_ECON_A4','ru','Примерно сутки после времени выхода, затем они исчезают из списка.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
