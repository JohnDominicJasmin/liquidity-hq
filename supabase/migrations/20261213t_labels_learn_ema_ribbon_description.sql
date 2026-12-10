-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Glossary (#3104, PM 2026-12-10): the EMA ribbon definition reads as a description ("traders often read that as a clean trend"). The held row in 20261208e_labels_learn_glossary still has the older sentence, and a stored row wins over the shipped default,
-- so this later file carries the reworded sentence in all five languages. Apply after 20261208e. Idempotent upsert.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LEARN_DEF_EMA_RIBBON','ar','مجموعة من المتوسطات المتحركة الأسية (سريع ومتوسط وبطيء) مرسومة معاً. حين تنفرج بالترتيب ويبقى السعر فوقها أو تحتها كلها يقرأ المتداولون ذلك غالباً على أنه اتجاه واضح، وحين تتشابك يقرؤونه غالباً على أنه سعر متذبذب بلا وجهة. تنتظر «استراتيجية الشريط» عودة السعر إلى منطقة القيمة داخل الشريط مع بقاء الاتجاه قبل الدخول.'),
('LEARN_DEF_EMA_RIBBON','en','A set of exponential moving averages (fast, mid, slow) plotted together. When they fan out in order and price holds above or below all of them, traders often read that as a clean trend. When they tangle together, they often read it as choppy, directionless price. A "ribbon strategy" waits for price to pull back into the ribbon''s value zone with the trend still intact before entering.'),
('LEARN_DEF_EMA_RIBBON','ko','지수이동평균선(단기, 중기, 장기)을 함께 그린 묶음입니다. 선들이 순서대로 벌어지고 가격이 모든 선의 위나 아래를 유지하면 트레이더들은 흔히 이를 깔끔한 추세로 해석합니다. 선들이 서로 엉키면 흔히 방향 없이 출렁이는 가격으로 해석합니다. ''리본 전략''은 추세가 유지된 상태에서 가격이 리본의 가치 구간까지 되돌아오기를 기다렸다가 진입합니다.'),
('LEARN_DEF_EMA_RIBBON','ru','Набор экспоненциальных скользящих средних (быстрая, средняя, медленная) на одном графике. Когда они расходятся веером по порядку, а цена держится выше или ниже всех, трейдеры часто читают это как чистый тренд. Когда они переплетаются, это часто читают как рывки цены без направления. «Стратегия ленты» ждёт отката цены в ценовую зону ленты при сохранённом тренде и только потом входит.'),
('LEARN_DEF_EMA_RIBBON','zh','把一组指数移动平均线（快、中、慢）画在一起。当它们按顺序发散、价格稳居全部均线之上或之下时，交易者通常将其解读为趋势清晰；当它们缠绕在一起时，通常解读为价格震荡、没有方向。“均线带策略”会等价格在趋势未破的情况下回踩均线带的价值区域后再入场。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LEARN_DEF_EMA_RIBBON','ar','مجموعة من المتوسطات المتحركة الأسية (سريع ومتوسط وبطيء) مرسومة معاً. حين تنفرج بالترتيب ويبقى السعر فوقها أو تحتها كلها يقرأ المتداولون ذلك غالباً على أنه اتجاه واضح، وحين تتشابك يقرؤونه غالباً على أنه سعر متذبذب بلا وجهة. تنتظر «استراتيجية الشريط» عودة السعر إلى منطقة القيمة داخل الشريط مع بقاء الاتجاه قبل الدخول.'),
('LEARN_DEF_EMA_RIBBON','en','A set of exponential moving averages (fast, mid, slow) plotted together. When they fan out in order and price holds above or below all of them, traders often read that as a clean trend. When they tangle together, they often read it as choppy, directionless price. A "ribbon strategy" waits for price to pull back into the ribbon''s value zone with the trend still intact before entering.'),
('LEARN_DEF_EMA_RIBBON','ko','지수이동평균선(단기, 중기, 장기)을 함께 그린 묶음입니다. 선들이 순서대로 벌어지고 가격이 모든 선의 위나 아래를 유지하면 트레이더들은 흔히 이를 깔끔한 추세로 해석합니다. 선들이 서로 엉키면 흔히 방향 없이 출렁이는 가격으로 해석합니다. ''리본 전략''은 추세가 유지된 상태에서 가격이 리본의 가치 구간까지 되돌아오기를 기다렸다가 진입합니다.'),
('LEARN_DEF_EMA_RIBBON','ru','Набор экспоненциальных скользящих средних (быстрая, средняя, медленная) на одном графике. Когда они расходятся веером по порядку, а цена держится выше или ниже всех, трейдеры часто читают это как чистый тренд. Когда они переплетаются, это часто читают как рывки цены без направления. «Стратегия ленты» ждёт отката цены в ценовую зону ленты при сохранённом тренде и только потом входит.'),
('LEARN_DEF_EMA_RIBBON','zh','把一组指数移动平均线（快、中、慢）画在一起。当它们按顺序发散、价格稳居全部均线之上或之下时，交易者通常将其解读为趋势清晰；当它们缠绕在一起时，通常解读为价格震荡、没有方向。“均线带策略”会等价格在趋势未破的情况下回踩均线带的价值区域后再入场。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
