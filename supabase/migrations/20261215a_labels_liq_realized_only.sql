-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- DRAFT A (held for the owner's decision): the Liquidation Map shows only realized levels, so it has a new subtitle and one line saying where the levels come from. New keys, en ko zh ru ar, not applied.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LIQ_SUBTITLE_REALIZED','ar','مستويات التصفية الفعلية، الأقرب إلى السعر أولاً'),
('LIQ_SUBTITLE_REALIZED','en','Realized liquidation levels, nearest to the price first'),
('LIQ_SUBTITLE_REALIZED','ko','실제 청산 수준, 현재가에 가까운 순서'),
('LIQ_SUBTITLE_REALIZED','ru','Реальные уровни ликвидаций, ближайшие к цене первыми'),
('LIQ_SUBTITLE_REALIZED','zh','已实现的清算价位，按距现价由近到远排列'),
('LIQ_REALIZED_NOTE','ar','المستويات مأخوذة من تصفيات فعلية خلال آخر 24 ساعة.'),
('LIQ_REALIZED_NOTE','en','Levels come from real liquidations in the last 24h.'),
('LIQ_REALIZED_NOTE','ko','수준은 지난 24시간의 실제 청산에서 가져옵니다.'),
('LIQ_REALIZED_NOTE','ru','Уровни взяты из реальных ликвидаций за последние 24 часа.'),
('LIQ_REALIZED_NOTE','zh','价位来自过去 24 小时的真实清算。'),
('CHART_LIQ_TITLE_REALIZED','ar','تبديل مستويات التصفية. هذه تصفيات حدثت فعلاً، وفترة الرجوع تزداد مع الإطار الزمني.'),
('CHART_LIQ_TITLE_REALIZED','en','Toggle liquidation levels. These are liquidations that already happened, over a look-back that grows with the timeframe.'),
('CHART_LIQ_TITLE_REALIZED','ko','청산 수준 켜기/끄기. 이미 발생한 청산이며, 조회 기간은 시간대에 따라 길어집니다.'),
('CHART_LIQ_TITLE_REALIZED','ru','Показать или скрыть уровни ликвидаций. Это уже произошедшие ликвидации; период просмотра растёт вместе с таймфреймом.'),
('CHART_LIQ_TITLE_REALIZED','zh','切换清算价位。这些是已经发生的清算，回看时长随周期增加。'),
('SEO_LIQ_P2_REALIZED','ar','المستويات في هذه الصفحة كلها تصفيات حدثت فعلاً. يعرض الخيط المباشر عمليات الإغلاق القسري التي تزيد عن 10 آلاف دولار كما تبلغ عنها Binance وBybit لحظة وقوعها، وتجمع عناقيد التصفية الفعلية آخر 24 ساعة منها بحسب السعر. كل مستوى هو سعر تراكمت عنده عمليات إغلاق قسري بالفعل، فهو سجل لما حدث وليس توقعاً. اختر عملة لترى مستوياتها؛ والنطاق يحدد مدى بُعد المستويات عن السعر الحالي.'),
('SEO_LIQ_P2_REALIZED','en','The levels on this page are realized: the live feed lists forced closes over $10K that Binance and Bybit report as they happen, and the realized clusters group the last 24 hours of them by price. Each level is a price where forced closes already piled up, so it records what happened, not a forecast. Pick a coin to see its own levels; the range changes how far from the current price they reach.'),
('SEO_LIQ_P2_REALIZED','ko','이 페이지의 수준은 모두 실제로 일어난 청산입니다. 실시간 피드는 바이낸스와 바이빗이 보고하는 1만 달러 이상의 강제 청산을 발생 즉시 보여주고, 실제 청산 클러스터는 그중 지난 24시간분을 가격별로 묶습니다. 각 수준은 강제 청산이 이미 쌓인 가격이므로, 예측이 아니라 일어난 일의 기록입니다. 코인을 고르면 그 코인의 수준을 볼 수 있으며, 범위는 현재가에서 얼마나 먼 곳까지 보여줄지를 정합니다.'),
('SEO_LIQ_P2_REALIZED','ru','Все уровни на этой странице — реальные ликвидации. Живая лента показывает принудительные закрытия свыше $10K, о которых Binance и Bybit сообщают по мере их появления, а кластеры реальных ликвидаций группируют по цене последние 24 часа этих событий. Каждый уровень — цена, где принудительные закрытия уже накопились, поэтому он фиксирует произошедшее, а не прогноз. Выберите монету, чтобы увидеть её уровни; диапазон задаёт, как далеко от текущей цены они показаны.'),
('SEO_LIQ_P2_REALIZED','zh','本页的价位都是已经发生的清算。实时动态列出 Binance 和 Bybit 实时报告的超过 1 万美元的强制平仓，已实现清算集群则把其中最近 24 小时的记录按价格归并。每个价位都是强制平仓已经集中出现的价格，所以它记录的是已经发生的事，而不是预测。选择一个币种即可查看它自己的价位；范围决定价位离现价多远。'),
('SEO_LIQ_A2_REALIZED','ar','نعم. الخيط المباشر والعناقيد الفعلية يأتيان من عمليات الإغلاق القسري التي تبلغ عنها Binance وBybit، للأحداث التي تزيد عن 10 آلاف دولار، وتغطي العناقيد آخر 24 ساعة. لا شيء في الصفحة محسوب بنموذج.'),
('SEO_LIQ_A2_REALIZED','en','Yes. The live feed and the realized clusters come from forced closes that Binance and Bybit report, for events over $10K, and the clusters cover the last 24 hours. Nothing on the page is modelled.'),
('SEO_LIQ_A2_REALIZED','ko','네. 실시간 피드와 실제 청산 클러스터는 바이낸스와 바이빗이 보고한 1만 달러 이상의 강제 청산에서 나오며, 클러스터는 지난 24시간을 다룹니다. 이 페이지에서 모델로 계산한 값은 없습니다.'),
('SEO_LIQ_A2_REALIZED','ru','Да. Живая лента и кластеры реальных ликвидаций строятся по принудительным закрытиям, о которых сообщают Binance и Bybit, для событий свыше $10K; кластеры охватывают последние 24 часа. На странице нет расчётных значений.'),
('SEO_LIQ_A2_REALIZED','zh','是的。实时动态和已实现清算集群都来自 Binance 和 Bybit 报告的、超过 1 万美元的强制平仓，集群覆盖最近 24 小时。本页没有任何模型估算的内容。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LIQ_SUBTITLE_REALIZED','ar','مستويات التصفية الفعلية، الأقرب إلى السعر أولاً'),
('LIQ_SUBTITLE_REALIZED','en','Realized liquidation levels, nearest to the price first'),
('LIQ_SUBTITLE_REALIZED','ko','실제 청산 수준, 현재가에 가까운 순서'),
('LIQ_SUBTITLE_REALIZED','ru','Реальные уровни ликвидаций, ближайшие к цене первыми'),
('LIQ_SUBTITLE_REALIZED','zh','已实现的清算价位，按距现价由近到远排列'),
('LIQ_REALIZED_NOTE','ar','المستويات مأخوذة من تصفيات فعلية خلال آخر 24 ساعة.'),
('LIQ_REALIZED_NOTE','en','Levels come from real liquidations in the last 24h.'),
('LIQ_REALIZED_NOTE','ko','수준은 지난 24시간의 실제 청산에서 가져옵니다.'),
('LIQ_REALIZED_NOTE','ru','Уровни взяты из реальных ликвидаций за последние 24 часа.'),
('LIQ_REALIZED_NOTE','zh','价位来自过去 24 小时的真实清算。'),
('CHART_LIQ_TITLE_REALIZED','ar','تبديل مستويات التصفية. هذه تصفيات حدثت فعلاً، وفترة الرجوع تزداد مع الإطار الزمني.'),
('CHART_LIQ_TITLE_REALIZED','en','Toggle liquidation levels. These are liquidations that already happened, over a look-back that grows with the timeframe.'),
('CHART_LIQ_TITLE_REALIZED','ko','청산 수준 켜기/끄기. 이미 발생한 청산이며, 조회 기간은 시간대에 따라 길어집니다.'),
('CHART_LIQ_TITLE_REALIZED','ru','Показать или скрыть уровни ликвидаций. Это уже произошедшие ликвидации; период просмотра растёт вместе с таймфреймом.'),
('CHART_LIQ_TITLE_REALIZED','zh','切换清算价位。这些是已经发生的清算，回看时长随周期增加。'),
('SEO_LIQ_P2_REALIZED','ar','المستويات في هذه الصفحة كلها تصفيات حدثت فعلاً. يعرض الخيط المباشر عمليات الإغلاق القسري التي تزيد عن 10 آلاف دولار كما تبلغ عنها Binance وBybit لحظة وقوعها، وتجمع عناقيد التصفية الفعلية آخر 24 ساعة منها بحسب السعر. كل مستوى هو سعر تراكمت عنده عمليات إغلاق قسري بالفعل، فهو سجل لما حدث وليس توقعاً. اختر عملة لترى مستوياتها؛ والنطاق يحدد مدى بُعد المستويات عن السعر الحالي.'),
('SEO_LIQ_P2_REALIZED','en','The levels on this page are realized: the live feed lists forced closes over $10K that Binance and Bybit report as they happen, and the realized clusters group the last 24 hours of them by price. Each level is a price where forced closes already piled up, so it records what happened, not a forecast. Pick a coin to see its own levels; the range changes how far from the current price they reach.'),
('SEO_LIQ_P2_REALIZED','ko','이 페이지의 수준은 모두 실제로 일어난 청산입니다. 실시간 피드는 바이낸스와 바이빗이 보고하는 1만 달러 이상의 강제 청산을 발생 즉시 보여주고, 실제 청산 클러스터는 그중 지난 24시간분을 가격별로 묶습니다. 각 수준은 강제 청산이 이미 쌓인 가격이므로, 예측이 아니라 일어난 일의 기록입니다. 코인을 고르면 그 코인의 수준을 볼 수 있으며, 범위는 현재가에서 얼마나 먼 곳까지 보여줄지를 정합니다.'),
('SEO_LIQ_P2_REALIZED','ru','Все уровни на этой странице — реальные ликвидации. Живая лента показывает принудительные закрытия свыше $10K, о которых Binance и Bybit сообщают по мере их появления, а кластеры реальных ликвидаций группируют по цене последние 24 часа этих событий. Каждый уровень — цена, где принудительные закрытия уже накопились, поэтому он фиксирует произошедшее, а не прогноз. Выберите монету, чтобы увидеть её уровни; диапазон задаёт, как далеко от текущей цены они показаны.'),
('SEO_LIQ_P2_REALIZED','zh','本页的价位都是已经发生的清算。实时动态列出 Binance 和 Bybit 实时报告的超过 1 万美元的强制平仓，已实现清算集群则把其中最近 24 小时的记录按价格归并。每个价位都是强制平仓已经集中出现的价格，所以它记录的是已经发生的事，而不是预测。选择一个币种即可查看它自己的价位；范围决定价位离现价多远。'),
('SEO_LIQ_A2_REALIZED','ar','نعم. الخيط المباشر والعناقيد الفعلية يأتيان من عمليات الإغلاق القسري التي تبلغ عنها Binance وBybit، للأحداث التي تزيد عن 10 آلاف دولار، وتغطي العناقيد آخر 24 ساعة. لا شيء في الصفحة محسوب بنموذج.'),
('SEO_LIQ_A2_REALIZED','en','Yes. The live feed and the realized clusters come from forced closes that Binance and Bybit report, for events over $10K, and the clusters cover the last 24 hours. Nothing on the page is modelled.'),
('SEO_LIQ_A2_REALIZED','ko','네. 실시간 피드와 실제 청산 클러스터는 바이낸스와 바이빗이 보고한 1만 달러 이상의 강제 청산에서 나오며, 클러스터는 지난 24시간을 다룹니다. 이 페이지에서 모델로 계산한 값은 없습니다.'),
('SEO_LIQ_A2_REALIZED','ru','Да. Живая лента и кластеры реальных ликвидаций строятся по принудительным закрытиям, о которых сообщают Binance и Bybit, для событий свыше $10K; кластеры охватывают последние 24 часа. На странице нет расчётных значений.'),
('SEO_LIQ_A2_REALIZED','zh','是的。实时动态和已实现清算集群都来自 Binance 和 Bybit 报告的、超过 1 万美元的强制平仓，集群覆盖最近 24 小时。本页没有任何模型估算的内容。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
