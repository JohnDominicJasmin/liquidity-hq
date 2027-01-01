-- NOT YET APPLIED TO ANY DATABASE. Held with the next release (rows 322, 324, 328); NOT for this release's DEV or PROD. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Help and About describe the Dashboard and the map as they are (322); funding says per 8 h on Markets and Briefing (324); What's new's language note for a mixed list (328). Upsert only.
-- Texts: PM, 31 Dec (en); ko, zh, ru, ar by Dev. ar only where the row already exists (PM): CHANGELOG_ENGLISH_NOTE3 has no ar row.
-- New key (no old value): CHANGELOG_ENGLISH_NOTE3.
-- THE VALUES THESE ROWS REPLACE (PROD lhq_labels, read 31 Dec):
--   HELP_Q_FIRST_LOOK_A en: Start with the Dashboard, which scores all 50 markets for crowded positioning - a score of 65 or above flags a possible squeeze. Then open the Liquidation Map for the coin you are interested in, to see where the estimated liquidation zones sit and how dense each cluster is.
--   HELP_Q_FIRST_LOOK_A ko: 전체 50개 시장의 쏠린 포지션을 점수로 보여 주는 대시보드부터 시작하세요. 점수 65 이상이면 스퀴즈 가능성이 있다는 표시입니다. 그다음 관심 있는 코인의 청산 맵을 열어 추정 청산 구간이 어디에 있고 각 군집이 얼마나 촘촘한지 확인하세요.
--   HELP_Q_FIRST_LOOK_A zh: 先从仪表盘开始，它会为全部 50 个市场的持仓拥挤程度打分，评分 65 及以上表示可能出现挤压。然后打开您感兴趣币种的爆仓图，查看预估爆仓区间的位置以及每个集群的密集程度。
--   HELP_Q_FIRST_LOOK_A ru: Начните с дашборда: он оценивает все 50 рынков на перекос позиций, оценка от 65 указывает на возможный сквиз. Затем откройте карту ликвидаций нужной монеты, чтобы увидеть, где расположены расчётные зоны ликвидаций и насколько плотен каждый кластер.
--   HELP_Q_FIRST_LOOK_A ar: ابدأ بلوحة التحكم التي تمنح جميع الأسواق الـ50 درجة لازدحام المراكز، فالدرجة 65 فأكثر تشير إلى ضغط محتمل. ثم افتح خريطة التصفية للعملة التي تهمك لترى أين تقع مناطق التصفية المقدّرة ومدى كثافة كل تجمّع.
--   ABOUT_STEP1_TEXT en: scores all 50 markets for crowded positioning. A score of 65+ flags a potential squeeze setup.
--   ABOUT_STEP1_TEXT ko: 50개 시장 전체의 과밀 포지셔닝을 점수로 보여 줍니다. 점수가 65 이상이면 잠재적 스퀴즈 셋업으로 표시됩니다.
--   ABOUT_STEP1_TEXT zh: 为全部50个市场的过度拥挤仓位打分。评分达到65以上即标记为潜在挤压形态。
--   ABOUT_STEP1_TEXT ru: Оценивает все 50 рынков по перегруженности позиций. Показатель 65+ отмечает потенциальный сетап сквиза.
--   ABOUT_STEP1_TEXT ar: يمنح جميع الأسواق الـ50 درجة لازدحام المراكز. الدرجة 65+ تشير إلى إعداد ضغط محتمل.
--   ABOUT_STEP2_TEXT en: shows estimated liquidation zones and how dense each cluster is.
--   ABOUT_STEP2_TEXT ko: 추정 청산 구역과 각 구간의 밀집도를 보여줍니다.
--   ABOUT_STEP2_TEXT zh: 显示估算的清算区域以及每个集群的密集程度。
--   ABOUT_STEP2_TEXT ru: Показывает расчётные зоны ликвидаций и плотность каждого кластера.
--   ABOUT_STEP2_TEXT ar: يعرض مناطق التصفية التقديرية ومدى كثافة كل تجمع.
--   MARKETS_SIGNAL_LONGS_OVERCROWDED en: Funding {pct}: longs paying
--   MARKETS_SIGNAL_LONGS_OVERCROWDED ko: 펀딩 {pct}: 롱이 지불
--   MARKETS_SIGNAL_LONGS_OVERCROWDED zh: 资金费率 {pct}:多头支付
--   MARKETS_SIGNAL_LONGS_OVERCROWDED ru: Фандинг {pct}: платят лонги
--   MARKETS_SIGNAL_LONGS_OVERCROWDED ar: التمويل {pct}: المشترون يدفعون
--   MARKETS_SIGNAL_SHORTS_SQUEEZED en: Funding {pct}: shorts paying
--   MARKETS_SIGNAL_SHORTS_SQUEEZED ko: 펀딩 {pct}: 숏이 지불
--   MARKETS_SIGNAL_SHORTS_SQUEEZED zh: 资金费率 {pct}:空头支付
--   MARKETS_SIGNAL_SHORTS_SQUEEZED ru: Фандинг {pct}: платят шорты
--   MARKETS_SIGNAL_SHORTS_SQUEEZED ar: التمويل {pct}: البائعون يدفعون
--   MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT en: Longs paying {pct}
--   MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT ko: 롱 지불 {pct}
--   MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT zh: 多头支付 {pct}
--   MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT ru: Лонги платят {pct}
--   MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT ar: المشترون يدفعون {pct}
--   MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT en: Shorts paying {pct}
--   MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT ko: 숏 지불 {pct}
--   MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT zh: 空头支付 {pct}
--   MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT ru: Шорты платят {pct}
--   MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT ar: البائعون يدفعون {pct}
--   BRIEFING_TAG_FR_POS en: FR +{value}%
--   BRIEFING_TAG_FR_POS ko: 펀딩비 +{value}%
--   BRIEFING_TAG_FR_POS zh: 资金费率 +{value}%
--   BRIEFING_TAG_FR_POS ru: Фандинг +{value}%
--   BRIEFING_TAG_FR_POS ar: معدل التمويل +{value}%
--   BRIEFING_TAG_FR_NEG_VALUE en: FR {value}%
--   BRIEFING_TAG_FR_NEG_VALUE ko: 펀딩비 {value}%
--   BRIEFING_TAG_FR_NEG_VALUE zh: 资金费率 {value}%
--   BRIEFING_TAG_FR_NEG_VALUE ru: Фандинг {value}%
--   BRIEFING_TAG_FR_NEG_VALUE ar: معدل التمويل {value}%
--   CHANGELOG_ENGLISH_NOTE3 en: (none)
--   CHANGELOG_ENGLISH_NOTE3 ko: (none)
--   CHANGELOG_ENGLISH_NOTE3 zh: (none)
--   CHANGELOG_ENGLISH_NOTE3 ru: (none)
-- md5 of each value:
--   HELP_Q_FIRST_LOOK_A en e7453d830ec9bce21d67faa00091a88a
--   HELP_Q_FIRST_LOOK_A ko 762507b2efff84b8469a8deb4eb159a1
--   HELP_Q_FIRST_LOOK_A zh 46c72e7eb4f3ebd631f56ce053bbb0a6
--   HELP_Q_FIRST_LOOK_A ru c41b46be442dc5d1286a4a40d4c93890
--   HELP_Q_FIRST_LOOK_A ar eb7e04a6c820462ceaffb74e88e110f6
--   ABOUT_STEP1_TEXT en 03ef0adfffd1aa996bf7c6cf2bfa9e27
--   ABOUT_STEP1_TEXT ko d1d0ec3edea0dbeb13da4f5d39aec952
--   ABOUT_STEP1_TEXT zh e3430e491afe0e2af215b713390210ba
--   ABOUT_STEP1_TEXT ru b4e51104aee65ac8b277c639adeb8475
--   ABOUT_STEP1_TEXT ar 85daa24f1f1042828ba263c67d5a973a
--   ABOUT_STEP2_TEXT en dbe1ec025417ea336f840f9d0e7e8e39
--   ABOUT_STEP2_TEXT ko 59b29885d640bfe116406a51354b9dbf
--   ABOUT_STEP2_TEXT zh 4412bd99beb60ff30b7ccf33770cd620
--   ABOUT_STEP2_TEXT ru 5b1be47951e1e8f2756a864abcb358f6
--   ABOUT_STEP2_TEXT ar 2201e48e20b844b08b24f5b5d7abd776
--   MARKETS_SIGNAL_LONGS_OVERCROWDED en 946ddd52f2882d7789a6b5906cf8b144
--   MARKETS_SIGNAL_LONGS_OVERCROWDED ko 7e0a046f1831334f507e0c15b090e50f
--   MARKETS_SIGNAL_LONGS_OVERCROWDED zh 306ad3c429e3e7691abf84d3d1f8d4b6
--   MARKETS_SIGNAL_LONGS_OVERCROWDED ru ee9640fb31b30ae01ad7ba72f171d8ba
--   MARKETS_SIGNAL_LONGS_OVERCROWDED ar c6ce346393f9de375a0248921281b68f
--   MARKETS_SIGNAL_SHORTS_SQUEEZED en b407e694c50a8171169cd04b5f635d3e
--   MARKETS_SIGNAL_SHORTS_SQUEEZED ko 02ec383be6ace8d17eb0f1556cd0168f
--   MARKETS_SIGNAL_SHORTS_SQUEEZED zh 1e1320a90287bb1e6cdac7240a8eb569
--   MARKETS_SIGNAL_SHORTS_SQUEEZED ru 4d5c4699fe8a444d0bd1917e94fefbaa
--   MARKETS_SIGNAL_SHORTS_SQUEEZED ar e6a780a4ee0bcd051c65ac97d2705615
--   MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT en 9606e46b2222b323bcbc4b0c20e57527
--   MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT ko e3b72a4e2f5847bf5f6ff23b049ed110
--   MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT zh 680b227a637133ddfce3f32dd0df1639
--   MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT ru 7b7ca59a1c58bb6f57668f4ab4d0e77b
--   MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT ar 322faa67a0a143a37325567cf923643e
--   MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT en f5d76859eb935c355961f370f15b1bf3
--   MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT ko 5d8258f388b612c72865f67d72f0f654
--   MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT zh a6f4e9aa43ea646dd52387ba859aa8cd
--   MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT ru 889e61dd157895d96265214a8a042d5b
--   MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT ar fdcb36047b9af8c14a51432adcfedc91
--   BRIEFING_TAG_FR_POS en c1afcb954bf80411e0cab500d93708f1
--   BRIEFING_TAG_FR_POS ko 544f5a4f85cbb84a87f15a58ea192521
--   BRIEFING_TAG_FR_POS zh 0ff9dafc7a54fe87a5136101c6c42fc5
--   BRIEFING_TAG_FR_POS ru cec523f0fef7d944b1646df0e0d3029e
--   BRIEFING_TAG_FR_POS ar 29eec09bb0c791a0166e50e415c39873
--   BRIEFING_TAG_FR_NEG_VALUE en fbdb8d9729ba1fb898d41e33e9753249
--   BRIEFING_TAG_FR_NEG_VALUE ko ad38cf60fb536de7cd21b0104435b4c8
--   BRIEFING_TAG_FR_NEG_VALUE zh 7d2739a30da8598a956e48f62f57df41
--   BRIEFING_TAG_FR_NEG_VALUE ru ef1c37481c3575a82d7e9f0e3b0fc7c0
--   BRIEFING_TAG_FR_NEG_VALUE ar 052962a7e46428de51191dc3a9d5539b
--   CHANGELOG_ENGLISH_NOTE3 en 8048914a5596803a70cac7722ac347a5
--   CHANGELOG_ENGLISH_NOTE3 ko 5ec16f9c651d7883a49f89619b9e5f75
--   CHANGELOG_ENGLISH_NOTE3 zh eaf2a7a8b8f2b77aff89b8f61ad11d96
--   CHANGELOG_ENGLISH_NOTE3 ru 2fcb9b2a2f0be6dc4e9cdea6c305d53e

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('HELP_Q_FIRST_LOOK_A','en','Start with the Dashboard: it shows the market conditions score and how each coin is moving. Then open the Liquidation Map for the coin you are interested in, to see where the estimated liquidation levels sit and how large the measured liquidations of the last 24 hours were.'),
  ('HELP_Q_FIRST_LOOK_A','ko','대시보드부터 시작하세요. 시장 컨디션 점수와 각 코인의 움직임을 보여 줍니다. 그다음 관심 있는 코인의 청산 맵을 열어 추정 청산 레벨이 어디에 있는지, 그리고 최근 24시간 동안 측정된 청산이 얼마나 컸는지 확인하세요.'),
  ('HELP_Q_FIRST_LOOK_A','zh','请先从仪表盘开始：它显示市场条件得分以及每个币种的走势。然后打开您感兴趣币种的清算地图，查看预估清算价位所在的位置，以及过去 24 小时实测清算的规模。'),
  ('HELP_Q_FIRST_LOOK_A','ru','Начните с панели: она показывает оценку рыночных условий и то, как движется каждая монета. Затем откройте карту ликвидаций нужной монеты, чтобы увидеть, где находятся расчётные уровни ликвидаций и насколько крупными были измеренные ликвидации за последние 24 часа.'),
  ('HELP_Q_FIRST_LOOK_A','ar','ابدأ بلوحة التحكم: فهي تعرض درجة ظروف السوق وكيف تتحرك كل عملة. ثم افتح خريطة التصفية للعملة التي تهمك لترى أين تقع مستويات التصفية التقديرية، وما حجم التصفيات المقاسة خلال آخر 24 ساعة.'),
  ('ABOUT_STEP1_TEXT','en','shows the market conditions score and how each coin is moving.'),
  ('ABOUT_STEP1_TEXT','ko','시장 컨디션 점수와 각 코인의 움직임을 보여 줍니다.'),
  ('ABOUT_STEP1_TEXT','zh','显示市场条件得分以及每个币种的走势。'),
  ('ABOUT_STEP1_TEXT','ru','Показывает оценку рыночных условий и то, как движется каждая монета.'),
  ('ABOUT_STEP1_TEXT','ar','يعرض درجة ظروف السوق وكيف تتحرك كل عملة.'),
  ('ABOUT_STEP2_TEXT','en','shows estimated liquidation levels, and how large the measured liquidations of the last 24 hours were.'),
  ('ABOUT_STEP2_TEXT','ko','추정 청산 레벨과 최근 24시간 동안 측정된 청산의 규모를 보여 줍니다.'),
  ('ABOUT_STEP2_TEXT','zh','显示预估清算价位，以及过去 24 小时实测清算的规模。'),
  ('ABOUT_STEP2_TEXT','ru','Показывает расчётные уровни ликвидаций и то, насколько крупными были измеренные ликвидации за последние 24 часа.'),
  ('ABOUT_STEP2_TEXT','ar','يعرض مستويات التصفية التقديرية، وحجم التصفيات المقاسة خلال آخر 24 ساعة.'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED','en','Funding {pct} per 8 h: longs paying'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED','ko','펀딩 8시간당 {pct}: 롱이 지불'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED','zh','资金费率每 8 小时 {pct}:多头支付'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED','ru','Фандинг {pct} за 8 ч: платят лонги'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED','ar','التمويل {pct} لكل 8 ساعات: المشترون يدفعون'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED','en','Funding {pct} per 8 h: shorts paying'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED','ko','펀딩 8시간당 {pct}: 숏이 지불'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED','zh','资金费率每 8 小时 {pct}:空头支付'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED','ru','Фандинг {pct} за 8 ч: платят шорты'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED','ar','التمويل {pct} لكل 8 ساعات: البائعون يدفعون'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT','en','Longs paying {pct} / 8 h'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT','ko','롱 지불 {pct} / 8시간'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT','zh','多头支付 {pct}/8小时'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT','ru','Лонги платят {pct} / 8 ч'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT','ar','المشترون يدفعون {pct} / 8 س'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT','en','Shorts paying {pct} / 8 h'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT','ko','숏 지불 {pct} / 8시간'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT','zh','空头支付 {pct}/8小时'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT','ru','Шорты платят {pct} / 8 ч'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT','ar','البائعون يدفعون {pct} / 8 س'),
  ('BRIEFING_TAG_FR_POS','en','FR +{value}% per 8 h'),
  ('BRIEFING_TAG_FR_POS','ko','펀딩비 +{value}% / 8시간'),
  ('BRIEFING_TAG_FR_POS','zh','资金费率 +{value}% / 8小时'),
  ('BRIEFING_TAG_FR_POS','ru','Фандинг +{value}% за 8 ч'),
  ('BRIEFING_TAG_FR_POS','ar','معدل التمويل +{value}% لكل 8 ساعات'),
  ('BRIEFING_TAG_FR_NEG_VALUE','en','FR {value}% per 8 h'),
  ('BRIEFING_TAG_FR_NEG_VALUE','ko','펀딩비 {value}% / 8시간'),
  ('BRIEFING_TAG_FR_NEG_VALUE','zh','资金费率 {value}% / 8小时'),
  ('BRIEFING_TAG_FR_NEG_VALUE','ru','Фандинг {value}% за 8 ч'),
  ('BRIEFING_TAG_FR_NEG_VALUE','ar','معدل التمويل {value}% لكل 8 ساعات'),
  ('CHANGELOG_ENGLISH_NOTE3','en','Some release notes are in your language. The rest are in English.'),
  ('CHANGELOG_ENGLISH_NOTE3','ko','일부 릴리스 노트는 내 언어로 제공됩니다. 나머지는 영어입니다.'),
  ('CHANGELOG_ENGLISH_NOTE3','zh','部分发布说明提供您的语言版本，其余为英文。'),
  ('CHANGELOG_ENGLISH_NOTE3','ru','Часть заметок о выпусках написана на вашем языке. Остальные написаны на английском.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('HELP_Q_FIRST_LOOK_A','en','Start with the Dashboard: it shows the market conditions score and how each coin is moving. Then open the Liquidation Map for the coin you are interested in, to see where the estimated liquidation levels sit and how large the measured liquidations of the last 24 hours were.'),
  ('HELP_Q_FIRST_LOOK_A','ko','대시보드부터 시작하세요. 시장 컨디션 점수와 각 코인의 움직임을 보여 줍니다. 그다음 관심 있는 코인의 청산 맵을 열어 추정 청산 레벨이 어디에 있는지, 그리고 최근 24시간 동안 측정된 청산이 얼마나 컸는지 확인하세요.'),
  ('HELP_Q_FIRST_LOOK_A','zh','请先从仪表盘开始：它显示市场条件得分以及每个币种的走势。然后打开您感兴趣币种的清算地图，查看预估清算价位所在的位置，以及过去 24 小时实测清算的规模。'),
  ('HELP_Q_FIRST_LOOK_A','ru','Начните с панели: она показывает оценку рыночных условий и то, как движется каждая монета. Затем откройте карту ликвидаций нужной монеты, чтобы увидеть, где находятся расчётные уровни ликвидаций и насколько крупными были измеренные ликвидации за последние 24 часа.'),
  ('HELP_Q_FIRST_LOOK_A','ar','ابدأ بلوحة التحكم: فهي تعرض درجة ظروف السوق وكيف تتحرك كل عملة. ثم افتح خريطة التصفية للعملة التي تهمك لترى أين تقع مستويات التصفية التقديرية، وما حجم التصفيات المقاسة خلال آخر 24 ساعة.'),
  ('ABOUT_STEP1_TEXT','en','shows the market conditions score and how each coin is moving.'),
  ('ABOUT_STEP1_TEXT','ko','시장 컨디션 점수와 각 코인의 움직임을 보여 줍니다.'),
  ('ABOUT_STEP1_TEXT','zh','显示市场条件得分以及每个币种的走势。'),
  ('ABOUT_STEP1_TEXT','ru','Показывает оценку рыночных условий и то, как движется каждая монета.'),
  ('ABOUT_STEP1_TEXT','ar','يعرض درجة ظروف السوق وكيف تتحرك كل عملة.'),
  ('ABOUT_STEP2_TEXT','en','shows estimated liquidation levels, and how large the measured liquidations of the last 24 hours were.'),
  ('ABOUT_STEP2_TEXT','ko','추정 청산 레벨과 최근 24시간 동안 측정된 청산의 규모를 보여 줍니다.'),
  ('ABOUT_STEP2_TEXT','zh','显示预估清算价位，以及过去 24 小时实测清算的规模。'),
  ('ABOUT_STEP2_TEXT','ru','Показывает расчётные уровни ликвидаций и то, насколько крупными были измеренные ликвидации за последние 24 часа.'),
  ('ABOUT_STEP2_TEXT','ar','يعرض مستويات التصفية التقديرية، وحجم التصفيات المقاسة خلال آخر 24 ساعة.'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED','en','Funding {pct} per 8 h: longs paying'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED','ko','펀딩 8시간당 {pct}: 롱이 지불'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED','zh','资金费率每 8 小时 {pct}:多头支付'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED','ru','Фандинг {pct} за 8 ч: платят лонги'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED','ar','التمويل {pct} لكل 8 ساعات: المشترون يدفعون'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED','en','Funding {pct} per 8 h: shorts paying'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED','ko','펀딩 8시간당 {pct}: 숏이 지불'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED','zh','资金费率每 8 小时 {pct}:空头支付'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED','ru','Фандинг {pct} за 8 ч: платят шорты'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED','ar','التمويل {pct} لكل 8 ساعات: البائعون يدفعون'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT','en','Longs paying {pct} / 8 h'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT','ko','롱 지불 {pct} / 8시간'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT','zh','多头支付 {pct}/8小时'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT','ru','Лонги платят {pct} / 8 ч'),
  ('MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT','ar','المشترون يدفعون {pct} / 8 س'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT','en','Shorts paying {pct} / 8 h'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT','ko','숏 지불 {pct} / 8시간'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT','zh','空头支付 {pct}/8小时'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT','ru','Шорты платят {pct} / 8 ч'),
  ('MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT','ar','البائعون يدفعون {pct} / 8 س'),
  ('BRIEFING_TAG_FR_POS','en','FR +{value}% per 8 h'),
  ('BRIEFING_TAG_FR_POS','ko','펀딩비 +{value}% / 8시간'),
  ('BRIEFING_TAG_FR_POS','zh','资金费率 +{value}% / 8小时'),
  ('BRIEFING_TAG_FR_POS','ru','Фандинг +{value}% за 8 ч'),
  ('BRIEFING_TAG_FR_POS','ar','معدل التمويل +{value}% لكل 8 ساعات'),
  ('BRIEFING_TAG_FR_NEG_VALUE','en','FR {value}% per 8 h'),
  ('BRIEFING_TAG_FR_NEG_VALUE','ko','펀딩비 {value}% / 8시간'),
  ('BRIEFING_TAG_FR_NEG_VALUE','zh','资金费率 {value}% / 8小时'),
  ('BRIEFING_TAG_FR_NEG_VALUE','ru','Фандинг {value}% за 8 ч'),
  ('BRIEFING_TAG_FR_NEG_VALUE','ar','معدل التمويل {value}% لكل 8 ساعات'),
  ('CHANGELOG_ENGLISH_NOTE3','en','Some release notes are in your language. The rest are in English.'),
  ('CHANGELOG_ENGLISH_NOTE3','ko','일부 릴리스 노트는 내 언어로 제공됩니다. 나머지는 영어입니다.'),
  ('CHANGELOG_ENGLISH_NOTE3','zh','部分发布说明提供您的语言版本，其余为英文。'),
  ('CHANGELOG_ENGLISH_NOTE3','ru','Часть заметок о выпусках написана на вашем языке. Остальные написаны на английском.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
