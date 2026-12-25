-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- PR 6 (PM's review, 2026-12-25): C4 the /econ-calendar explainer says only what the table shows; C6 the /hours answers say London and New York follow their
-- own daylight saving; M6 the verdict, flow and signal words of the research cards in the page's language. en, ko, zh, ru; non-English rows AI-drafted. Upserts only; an old build reads the same keys, so it is safe before or after the deploy.
-- md5(value) per row, for the check after applying:
--   SEO_ECON_P2    en 78b599e8be225956ebf39e5ac65c9c71
--   SEO_ECON_P2    ko b2b7438099fd8285df54da924f5f07f4
--   SEO_ECON_P2    zh 3a7ab71f84facbc1d3c8c2ae06857bda
--   SEO_ECON_P2    ru 01a3096de7cab81a5773439c7d1e440b
--   SEO_ECON_Q2    en 0743c689dfe9e5577dfdedc3992799d7
--   SEO_ECON_Q2    ko 7ce63609cd852d37fca51d7fda5ef473
--   SEO_ECON_Q2    zh fa73d84a2c5052d099b4f0e484724f20
--   SEO_ECON_Q2    ru f3f13ca572f5c090afd29c3973a7190c
--   SEO_ECON_A2    en 1b40d1493724cf399371430ca4434195
--   SEO_ECON_A2    ko 263df739eb42a93ecebf2e7e79463bf0
--   SEO_ECON_A2    zh 0e8d567dd3a2e63a3f3ef0aef6557899
--   SEO_ECON_A2    ru efaa253098a40a8a53d5959d79fc36a2
--   SEO_ECON_Q4    en 07577169e018cd72d7f1afd914a32a33
--   SEO_ECON_Q4    ko 03472ef1f9929d74801b76f569b46e7e
--   SEO_ECON_Q4    zh 4ae3f8b5d32a4fc64797aa5ae4b8838d
--   SEO_ECON_Q4    ru c5eb9a9289b44a9157031ab6e760d625
--   SEO_ECON_A4    en 4a530c6a66f94251f2fdeb180b7c8759
--   SEO_ECON_A4    ko 227758dff75560c0ea4ca69f30a1336f
--   SEO_ECON_A4    zh 0b10949c4a416527f15aeadbaf732a20
--   SEO_ECON_A4    ru 43b6db6d23ba1367261a30ddb6d70198
--   SEO_HOURS_A1   en c09f780ae4dfe0b7bcc2fec3086ce6db
--   SEO_HOURS_A1   ko a2f3b279cb9fa642bbe91bb469b2f1c3
--   SEO_HOURS_A1   zh de0e2fc3d77b0a187ff8282b992653fc
--   SEO_HOURS_A1   ru a2fd4c9e022ae67378ae5642513dbd2a
--   SEO_HOURS_A2   en 0471e7eaf5bba67fea695fd07d382d30
--   SEO_HOURS_A2   ko 5b208c30cb1d0a7fb2f14c766a3a3756
--   SEO_HOURS_A2   zh 1d53d2a5d28c8844b3926212ad00d38c
--   SEO_HOURS_A2   ru 3fa21e268a33638b7708ff81ae090e2b
--   HYPOTHESIS_VERDICT_CONFIRMED     en 205bc73c4ab4286a1fb9d4c18322777c
--   HYPOTHESIS_VERDICT_CONFIRMED     ko 2ad860f1e7d8e662065e00cbd7285f5d
--   HYPOTHESIS_VERDICT_CONFIRMED     zh 97542b735c3036ca51a56d11d89642be
--   HYPOTHESIS_VERDICT_CONFIRMED     ru fe630d9925eeab434088f5ec6439fb33
--   HYPOTHESIS_VERDICT_DISCONFIRMED  en cfcb4f568743f2bd589c2248ac9580a1
--   HYPOTHESIS_VERDICT_DISCONFIRMED  ko 4aab699ec0a822d1ea5bfa329488dfeb
--   HYPOTHESIS_VERDICT_DISCONFIRMED  zh b46f42ba73e18c6317b5d40371d8882e
--   HYPOTHESIS_VERDICT_DISCONFIRMED  ru 5f1958e46e1a670326ee45d153e25523
--   HYPOTHESIS_VERDICT_UNCLEAR       en 71d1d682d89d890d23f44f0d6302c1a1
--   HYPOTHESIS_VERDICT_UNCLEAR       ko 02c0a1c7f8155f64eff0102e92382d46
--   HYPOTHESIS_VERDICT_UNCLEAR       zh f137962517e9f0c194f65d658117c154
--   HYPOTHESIS_VERDICT_UNCLEAR       ru f187eb407d6c828aa52e1e2335185d17
--   ONCHAIN_VERDICT_BULLISH          en 41eaaefb7fae3e988c3f96cc98996daa
--   ONCHAIN_VERDICT_BULLISH          ko 66211850c63f56d5f9b176f720ccefdc
--   ONCHAIN_VERDICT_BULLISH          zh 0c6d7f5172878e58eb024560678e75f0
--   ONCHAIN_VERDICT_BULLISH          ru 72fb437aa20dddd83ec1c740a22f970c
--   ONCHAIN_VERDICT_BEARISH          en 8d4281ab4ff3d7cbe203fcc8389aa886
--   ONCHAIN_VERDICT_BEARISH          ko 8954122703be69e8995f1c76d5c5f752
--   ONCHAIN_VERDICT_BEARISH          zh 2107b919a8cd5b7c340f32cd23b977d7
--   ONCHAIN_VERDICT_BEARISH          ru 2922da833defa7c82b69fb829881e5ca
--   ONCHAIN_VERDICT_NEUTRAL          en e9bb5320b3890b6747c91b5a71ae5a01
--   ONCHAIN_VERDICT_NEUTRAL          ko e840e2824320c69f10114701da05cd9b
--   ONCHAIN_VERDICT_NEUTRAL          zh 62731aafec029b0efffef75e83389228
--   ONCHAIN_VERDICT_NEUTRAL          ru b682afb908f0352f85bde0e55daa525d
--   ONCHAIN_FLOW_INFLOW              en 11e445a9e1615c1f795ef6b13068bb01
--   ONCHAIN_FLOW_INFLOW              ko ea64211db0dd773cca047eba32f76c26
--   ONCHAIN_FLOW_INFLOW              zh 361ffa7ffe4078ec019f277d1da4b6a5
--   ONCHAIN_FLOW_INFLOW              ru 4a5ea792ac16f9767d75ec6f90f6ea0a
--   ONCHAIN_FLOW_OUTFLOW             en ed8d17bb6b19088af6d891a82e5b1eb2
--   ONCHAIN_FLOW_OUTFLOW             ko f1bb84d1d6e02b1ca5823da3659b7802
--   ONCHAIN_FLOW_OUTFLOW             zh 37cc0a9a0c61ecbde130218271bb8ffe
--   ONCHAIN_FLOW_OUTFLOW             ru 3e9aaf377d99b5346973128e7bc7be61
--   ONCHAIN_FLOW_NEUTRAL             en e9bb5320b3890b6747c91b5a71ae5a01
--   ONCHAIN_FLOW_NEUTRAL             ko e840e2824320c69f10114701da05cd9b
--   ONCHAIN_FLOW_NEUTRAL             zh 62731aafec029b0efffef75e83389228
--   ONCHAIN_FLOW_NEUTRAL             ru b11537776eb0df25edffcd6f0af4b86e
--   DRY_POWDER_SIGNAL_EXPANDING      en 1c9861d5cf1799b46578652b62ce1d49
--   DRY_POWDER_SIGNAL_EXPANDING      ko c803c6b557b2ec7a8cc1b33107c73ab9
--   DRY_POWDER_SIGNAL_EXPANDING      zh c5ef3fdb4ee4aa3e715d228d8429e944
--   DRY_POWDER_SIGNAL_EXPANDING      ru 5052117529a6566901ce2e9f589540aa
--   DRY_POWDER_SIGNAL_CONTRACTING    en 9553d04b13de5c10f37bac13c96eea23
--   DRY_POWDER_SIGNAL_CONTRACTING    ko eaa70a3309e4ae6aead67e908609e78c
--   DRY_POWDER_SIGNAL_CONTRACTING    zh 5ee5e228a0365fc6c50017bd730c3fdf
--   DRY_POWDER_SIGNAL_CONTRACTING    ru df8b6bc87b06ee68729414a54ec25e9d
--   DRY_POWDER_SIGNAL_NEUTRAL        en e9bb5320b3890b6747c91b5a71ae5a01
--   DRY_POWDER_SIGNAL_NEUTRAL        ko e840e2824320c69f10114701da05cd9b
--   DRY_POWDER_SIGNAL_NEUTRAL        zh 62731aafec029b0efffef75e83389228
--   DRY_POWDER_SIGNAL_NEUTRAL        ru b11537776eb0df25edffcd6f0af4b86e

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('SEO_ECON_P2','en','Past events stay on the calendar for about a day after their release time. Dates follow the published schedules of the Federal Reserve and the statistics agencies.'),
  ('SEO_ECON_P2','ko','지난 이벤트는 발표 시각 이후 약 하루 동안 캘린더에 남습니다. 날짜는 연준과 통계 기관이 공표한 일정을 따릅니다.'),
  ('SEO_ECON_P2','zh','过去的事件在发布时间后约一天内保留在日历上。日期依据美联储和各统计机构公布的日程。'),
  ('SEO_ECON_P2','ru','Прошедшие события остаются в календаре примерно сутки после времени публикации. Даты следуют опубликованным графикам ФРС и статистических ведомств.'),
  ('SEO_ECON_Q2','en','What does the impact level mean?'),
  ('SEO_ECON_Q2','ko','영향도 등급은 무엇을 뜻하나요?'),
  ('SEO_ECON_Q2','zh','影响等级是什么意思？'),
  ('SEO_ECON_Q2','ru','Что означает уровень влияния?'),
  ('SEO_ECON_A2','en','It rates how widely an event is watched. Fed rate decisions, CPI and the jobs report are rated High; the other releases are rated Medium.'),
  ('SEO_ECON_A2','ko','이벤트가 얼마나 널리 주목받는지를 나타냅니다. 연준 금리 결정, CPI, 고용 보고서는 높음이고, 나머지 발표는 보통입니다.'),
  ('SEO_ECON_A2','zh','它表示一个事件受关注的广泛程度。美联储利率决议、CPI 和就业报告为高，其他发布为中。'),
  ('SEO_ECON_A2','ru','Он показывает, насколько широко следят за событием. Решения ФРС по ставке, CPI и отчёт по занятости — высокий уровень, остальные публикации — средний.'),
  ('SEO_ECON_Q4','en','How long do past events stay on the calendar?'),
  ('SEO_ECON_Q4','ko','지난 이벤트는 캘린더에 얼마나 오래 남나요?'),
  ('SEO_ECON_Q4','zh','过去的事件在日历上保留多久？'),
  ('SEO_ECON_Q4','ru','Как долго прошедшие события остаются в календаре?'),
  ('SEO_ECON_A4','en','About a day after their release time. After that they leave the list.'),
  ('SEO_ECON_A4','ko','발표 시각 이후 약 하루입니다. 그 뒤에는 목록에서 사라집니다.'),
  ('SEO_ECON_A4','zh','发布时间后约一天。之后会从列表中移除。'),
  ('SEO_ECON_A4','ru','Примерно сутки после времени публикации. После этого они уходят из списка.'),
  ('SEO_HOURS_A1','en','They are the windows of the day when a major region is most active: Asia, London and New York. London and New York follow their own daylight saving, so their windows move by an hour in UTC when the clocks change.'),
  ('SEO_HOURS_A1','ko','주요 지역이 가장 활발한 하루의 시간대입니다: 아시아, 런던, 뉴욕. 런던과 뉴욕은 각자의 서머타임을 따르므로, 시계가 바뀔 때 UTC 기준으로 한 시간씩 이동합니다.'),
  ('SEO_HOURS_A1','zh','它们是一天中主要地区最活跃的时段：亚洲、伦敦和纽约。伦敦和纽约各自实行夏令时，因此在时钟调整时，它们的时段在 UTC 中会移动一小时。'),
  ('SEO_HOURS_A1','ru','Это часы дня, когда крупный регион наиболее активен: Азия, Лондон и Нью-Йорк. Лондон и Нью-Йорк переходят на летнее время по своим правилам, поэтому при смене часов их окна сдвигаются на час по UTC.'),
  ('SEO_HOURS_A2','en','The page converts every window to your time zone, including the daylight saving moves of London and New York, so you can see when each one falls for you.'),
  ('SEO_HOURS_A2','ko','이 페이지는 런던과 뉴욕의 서머타임 이동을 포함해 모든 시간대를 사용자의 시간대로 변환하므로, 각 시간대가 언제인지 바로 볼 수 있습니다.'),
  ('SEO_HOURS_A2','zh','本页会把每个时段换算成您的时区，包括伦敦和纽约的夏令时调整，让您看到每个时段对您来说在何时。'),
  ('SEO_HOURS_A2','ru','Страница переводит каждое окно в ваш часовой пояс с учётом перехода Лондона и Нью-Йорка на летнее время, чтобы вы видели, когда каждое из них наступает для вас.'),
  ('HYPOTHESIS_VERDICT_CONFIRMED','en','Confirmed'),
  ('HYPOTHESIS_VERDICT_CONFIRMED','ko','확인됨'),
  ('HYPOTHESIS_VERDICT_CONFIRMED','zh','已证实'),
  ('HYPOTHESIS_VERDICT_CONFIRMED','ru','Подтверждено'),
  ('HYPOTHESIS_VERDICT_DISCONFIRMED','en','Disconfirmed'),
  ('HYPOTHESIS_VERDICT_DISCONFIRMED','ko','반증됨'),
  ('HYPOTHESIS_VERDICT_DISCONFIRMED','zh','已否定'),
  ('HYPOTHESIS_VERDICT_DISCONFIRMED','ru','Опровергнуто'),
  ('HYPOTHESIS_VERDICT_UNCLEAR','en','Unclear'),
  ('HYPOTHESIS_VERDICT_UNCLEAR','ko','불분명'),
  ('HYPOTHESIS_VERDICT_UNCLEAR','zh','不明确'),
  ('HYPOTHESIS_VERDICT_UNCLEAR','ru','Неясно'),
  ('ONCHAIN_VERDICT_BULLISH','en','Bullish'),
  ('ONCHAIN_VERDICT_BULLISH','ko','강세'),
  ('ONCHAIN_VERDICT_BULLISH','zh','看涨'),
  ('ONCHAIN_VERDICT_BULLISH','ru','Бычий'),
  ('ONCHAIN_VERDICT_BEARISH','en','Bearish'),
  ('ONCHAIN_VERDICT_BEARISH','ko','약세'),
  ('ONCHAIN_VERDICT_BEARISH','zh','看跌'),
  ('ONCHAIN_VERDICT_BEARISH','ru','Медвежий'),
  ('ONCHAIN_VERDICT_NEUTRAL','en','Neutral'),
  ('ONCHAIN_VERDICT_NEUTRAL','ko','중립'),
  ('ONCHAIN_VERDICT_NEUTRAL','zh','中性'),
  ('ONCHAIN_VERDICT_NEUTRAL','ru','Нейтральный'),
  ('ONCHAIN_FLOW_INFLOW','en','Inflow'),
  ('ONCHAIN_FLOW_INFLOW','ko','유입'),
  ('ONCHAIN_FLOW_INFLOW','zh','流入'),
  ('ONCHAIN_FLOW_INFLOW','ru','Приток'),
  ('ONCHAIN_FLOW_OUTFLOW','en','Outflow'),
  ('ONCHAIN_FLOW_OUTFLOW','ko','유출'),
  ('ONCHAIN_FLOW_OUTFLOW','zh','流出'),
  ('ONCHAIN_FLOW_OUTFLOW','ru','Отток'),
  ('ONCHAIN_FLOW_NEUTRAL','en','Neutral'),
  ('ONCHAIN_FLOW_NEUTRAL','ko','중립'),
  ('ONCHAIN_FLOW_NEUTRAL','zh','中性'),
  ('ONCHAIN_FLOW_NEUTRAL','ru','Нейтрально'),
  ('DRY_POWDER_SIGNAL_EXPANDING','en','Expanding'),
  ('DRY_POWDER_SIGNAL_EXPANDING','ko','확대'),
  ('DRY_POWDER_SIGNAL_EXPANDING','zh','扩张'),
  ('DRY_POWDER_SIGNAL_EXPANDING','ru','Растёт'),
  ('DRY_POWDER_SIGNAL_CONTRACTING','en','Contracting'),
  ('DRY_POWDER_SIGNAL_CONTRACTING','ko','축소'),
  ('DRY_POWDER_SIGNAL_CONTRACTING','zh','收缩'),
  ('DRY_POWDER_SIGNAL_CONTRACTING','ru','Сокращается'),
  ('DRY_POWDER_SIGNAL_NEUTRAL','en','Neutral'),
  ('DRY_POWDER_SIGNAL_NEUTRAL','ko','중립'),
  ('DRY_POWDER_SIGNAL_NEUTRAL','zh','中性'),
  ('DRY_POWDER_SIGNAL_NEUTRAL','ru','Нейтрально')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('SEO_ECON_P2','en','Past events stay on the calendar for about a day after their release time. Dates follow the published schedules of the Federal Reserve and the statistics agencies.'),
  ('SEO_ECON_P2','ko','지난 이벤트는 발표 시각 이후 약 하루 동안 캘린더에 남습니다. 날짜는 연준과 통계 기관이 공표한 일정을 따릅니다.'),
  ('SEO_ECON_P2','zh','过去的事件在发布时间后约一天内保留在日历上。日期依据美联储和各统计机构公布的日程。'),
  ('SEO_ECON_P2','ru','Прошедшие события остаются в календаре примерно сутки после времени публикации. Даты следуют опубликованным графикам ФРС и статистических ведомств.'),
  ('SEO_ECON_Q2','en','What does the impact level mean?'),
  ('SEO_ECON_Q2','ko','영향도 등급은 무엇을 뜻하나요?'),
  ('SEO_ECON_Q2','zh','影响等级是什么意思？'),
  ('SEO_ECON_Q2','ru','Что означает уровень влияния?'),
  ('SEO_ECON_A2','en','It rates how widely an event is watched. Fed rate decisions, CPI and the jobs report are rated High; the other releases are rated Medium.'),
  ('SEO_ECON_A2','ko','이벤트가 얼마나 널리 주목받는지를 나타냅니다. 연준 금리 결정, CPI, 고용 보고서는 높음이고, 나머지 발표는 보통입니다.'),
  ('SEO_ECON_A2','zh','它表示一个事件受关注的广泛程度。美联储利率决议、CPI 和就业报告为高，其他发布为中。'),
  ('SEO_ECON_A2','ru','Он показывает, насколько широко следят за событием. Решения ФРС по ставке, CPI и отчёт по занятости — высокий уровень, остальные публикации — средний.'),
  ('SEO_ECON_Q4','en','How long do past events stay on the calendar?'),
  ('SEO_ECON_Q4','ko','지난 이벤트는 캘린더에 얼마나 오래 남나요?'),
  ('SEO_ECON_Q4','zh','过去的事件在日历上保留多久？'),
  ('SEO_ECON_Q4','ru','Как долго прошедшие события остаются в календаре?'),
  ('SEO_ECON_A4','en','About a day after their release time. After that they leave the list.'),
  ('SEO_ECON_A4','ko','발표 시각 이후 약 하루입니다. 그 뒤에는 목록에서 사라집니다.'),
  ('SEO_ECON_A4','zh','发布时间后约一天。之后会从列表中移除。'),
  ('SEO_ECON_A4','ru','Примерно сутки после времени публикации. После этого они уходят из списка.'),
  ('SEO_HOURS_A1','en','They are the windows of the day when a major region is most active: Asia, London and New York. London and New York follow their own daylight saving, so their windows move by an hour in UTC when the clocks change.'),
  ('SEO_HOURS_A1','ko','주요 지역이 가장 활발한 하루의 시간대입니다: 아시아, 런던, 뉴욕. 런던과 뉴욕은 각자의 서머타임을 따르므로, 시계가 바뀔 때 UTC 기준으로 한 시간씩 이동합니다.'),
  ('SEO_HOURS_A1','zh','它们是一天中主要地区最活跃的时段：亚洲、伦敦和纽约。伦敦和纽约各自实行夏令时，因此在时钟调整时，它们的时段在 UTC 中会移动一小时。'),
  ('SEO_HOURS_A1','ru','Это часы дня, когда крупный регион наиболее активен: Азия, Лондон и Нью-Йорк. Лондон и Нью-Йорк переходят на летнее время по своим правилам, поэтому при смене часов их окна сдвигаются на час по UTC.'),
  ('SEO_HOURS_A2','en','The page converts every window to your time zone, including the daylight saving moves of London and New York, so you can see when each one falls for you.'),
  ('SEO_HOURS_A2','ko','이 페이지는 런던과 뉴욕의 서머타임 이동을 포함해 모든 시간대를 사용자의 시간대로 변환하므로, 각 시간대가 언제인지 바로 볼 수 있습니다.'),
  ('SEO_HOURS_A2','zh','本页会把每个时段换算成您的时区，包括伦敦和纽约的夏令时调整，让您看到每个时段对您来说在何时。'),
  ('SEO_HOURS_A2','ru','Страница переводит каждое окно в ваш часовой пояс с учётом перехода Лондона и Нью-Йорка на летнее время, чтобы вы видели, когда каждое из них наступает для вас.'),
  ('HYPOTHESIS_VERDICT_CONFIRMED','en','Confirmed'),
  ('HYPOTHESIS_VERDICT_CONFIRMED','ko','확인됨'),
  ('HYPOTHESIS_VERDICT_CONFIRMED','zh','已证实'),
  ('HYPOTHESIS_VERDICT_CONFIRMED','ru','Подтверждено'),
  ('HYPOTHESIS_VERDICT_DISCONFIRMED','en','Disconfirmed'),
  ('HYPOTHESIS_VERDICT_DISCONFIRMED','ko','반증됨'),
  ('HYPOTHESIS_VERDICT_DISCONFIRMED','zh','已否定'),
  ('HYPOTHESIS_VERDICT_DISCONFIRMED','ru','Опровергнуто'),
  ('HYPOTHESIS_VERDICT_UNCLEAR','en','Unclear'),
  ('HYPOTHESIS_VERDICT_UNCLEAR','ko','불분명'),
  ('HYPOTHESIS_VERDICT_UNCLEAR','zh','不明确'),
  ('HYPOTHESIS_VERDICT_UNCLEAR','ru','Неясно'),
  ('ONCHAIN_VERDICT_BULLISH','en','Bullish'),
  ('ONCHAIN_VERDICT_BULLISH','ko','강세'),
  ('ONCHAIN_VERDICT_BULLISH','zh','看涨'),
  ('ONCHAIN_VERDICT_BULLISH','ru','Бычий'),
  ('ONCHAIN_VERDICT_BEARISH','en','Bearish'),
  ('ONCHAIN_VERDICT_BEARISH','ko','약세'),
  ('ONCHAIN_VERDICT_BEARISH','zh','看跌'),
  ('ONCHAIN_VERDICT_BEARISH','ru','Медвежий'),
  ('ONCHAIN_VERDICT_NEUTRAL','en','Neutral'),
  ('ONCHAIN_VERDICT_NEUTRAL','ko','중립'),
  ('ONCHAIN_VERDICT_NEUTRAL','zh','中性'),
  ('ONCHAIN_VERDICT_NEUTRAL','ru','Нейтральный'),
  ('ONCHAIN_FLOW_INFLOW','en','Inflow'),
  ('ONCHAIN_FLOW_INFLOW','ko','유입'),
  ('ONCHAIN_FLOW_INFLOW','zh','流入'),
  ('ONCHAIN_FLOW_INFLOW','ru','Приток'),
  ('ONCHAIN_FLOW_OUTFLOW','en','Outflow'),
  ('ONCHAIN_FLOW_OUTFLOW','ko','유출'),
  ('ONCHAIN_FLOW_OUTFLOW','zh','流出'),
  ('ONCHAIN_FLOW_OUTFLOW','ru','Отток'),
  ('ONCHAIN_FLOW_NEUTRAL','en','Neutral'),
  ('ONCHAIN_FLOW_NEUTRAL','ko','중립'),
  ('ONCHAIN_FLOW_NEUTRAL','zh','中性'),
  ('ONCHAIN_FLOW_NEUTRAL','ru','Нейтрально'),
  ('DRY_POWDER_SIGNAL_EXPANDING','en','Expanding'),
  ('DRY_POWDER_SIGNAL_EXPANDING','ko','확대'),
  ('DRY_POWDER_SIGNAL_EXPANDING','zh','扩张'),
  ('DRY_POWDER_SIGNAL_EXPANDING','ru','Растёт'),
  ('DRY_POWDER_SIGNAL_CONTRACTING','en','Contracting'),
  ('DRY_POWDER_SIGNAL_CONTRACTING','ko','축소'),
  ('DRY_POWDER_SIGNAL_CONTRACTING','zh','收缩'),
  ('DRY_POWDER_SIGNAL_CONTRACTING','ru','Сокращается'),
  ('DRY_POWDER_SIGNAL_NEUTRAL','en','Neutral'),
  ('DRY_POWDER_SIGNAL_NEUTRAL','ko','중립'),
  ('DRY_POWDER_SIGNAL_NEUTRAL','zh','中性'),
  ('DRY_POWDER_SIGNAL_NEUTRAL','ru','Нейтрально')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
