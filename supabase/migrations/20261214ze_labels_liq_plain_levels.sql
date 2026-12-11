-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- DRAFT for the owner's decision B (liquidation ladder as plain leverage levels from today's price, no dollars, no densest-cluster marker): the page subtitle, the one assumption line and the two legend lines. 4 keys x 5 languages. Do not apply before the owner chooses B.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('LIQ_SUBTITLE_PLAIN','ar','مستويات تصفية تقديرية عند الرافعات الشائعة، من سعر اليوم'),
('LIQ_SUBTITLE_PLAIN','en','Estimated liquidation levels at common leverage, from today''s price'),
('LIQ_SUBTITLE_PLAIN','ko','일반적인 레버리지에서 오늘 가격 기준으로 추정한 청산 수준'),
('LIQ_SUBTITLE_PLAIN','ru','Расчётные уровни ликвидации при типичном плече от сегодняшней цены'),
('LIQ_SUBTITLE_PLAIN','zh','按常见杠杆、以今日价格估算的爆仓价位'),
('LIQ_ASSUMPTION','ar','السعر الذي تُصفّى عنده صفقة فُتحت بسعر اليوم عند كل رافعة. هذه ليست تصفيات مقاسة: فالصفقات الفعلية فُتحت بأسعار مختلفة.'),
('LIQ_ASSUMPTION','en','Where a position opened at today''s price would be liquidated at each leverage. These are not measured liquidations: real positions were opened at many different prices.'),
('LIQ_ASSUMPTION','ko','오늘 가격에 연 포지션이 각 레버리지에서 청산되는 가격입니다. 실제 청산을 측정한 값이 아닙니다. 실제 포지션은 서로 다른 가격에서 열렸습니다.'),
('LIQ_ASSUMPTION','ru','Цена, при которой позиция, открытая по сегодняшней цене, будет ликвидирована при каждом плече. Это не измеренные ликвидации: реальные позиции открыты по разным ценам.'),
('LIQ_ASSUMPTION','zh','表示在今日价格开仓的仓位在各杠杆下的爆仓价位。这不是实测的爆仓数据：实际仓位是在许多不同价格开的。'),
('LIQ_LEGEND_SHORT_TEXT_PLAIN','ar','مستويات فوق السعر تُصفّى عندها صفقات البيع المفتوحة بسعر اليوم برافعة من 2x إلى 100x، وهي غير مقاسة.'),
('LIQ_LEGEND_SHORT_TEXT_PLAIN','en','levels above price where shorts opened at today''s price with 2x to 100x leverage would be liquidated, not measured.'),
('LIQ_LEGEND_SHORT_TEXT_PLAIN','ko','현재가보다 위에서, 오늘 가격에 2배~100배 레버리지로 연 숏이 청산되는 가격입니다. 측정한 값이 아닙니다.'),
('LIQ_LEGEND_SHORT_TEXT_PLAIN','ru','уровни выше цены, где шорты, открытые по сегодняшней цене с плечом от 2x до 100x, были бы ликвидированы; это не измерено.'),
('LIQ_LEGEND_SHORT_TEXT_PLAIN','zh','现价上方的价位：在今日价格以 2 至 100 倍杠杆开的空单会在此被爆仓，并非实测。'),
('LIQ_LEGEND_LONG_TEXT_PLAIN','ar','مستويات تحت السعر تُصفّى عندها صفقات الشراء المفتوحة بسعر اليوم برافعة من 2x إلى 100x، وهي غير مقاسة.'),
('LIQ_LEGEND_LONG_TEXT_PLAIN','en','levels below price where longs opened at today''s price with 2x to 100x leverage would be liquidated, not measured.'),
('LIQ_LEGEND_LONG_TEXT_PLAIN','ko','현재가보다 아래에서, 오늘 가격에 2배~100배 레버리지로 연 롱이 청산되는 가격입니다. 측정한 값이 아닙니다.'),
('LIQ_LEGEND_LONG_TEXT_PLAIN','ru','уровни ниже цены, где лонги, открытые по сегодняшней цене с плечом от 2x до 100x, были бы ликвидированы; это не измерено.'),
('LIQ_LEGEND_LONG_TEXT_PLAIN','zh','现价下方的价位：在今日价格以 2 至 100 倍杠杆开的多单会在此被爆仓，并非实测。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('LIQ_SUBTITLE_PLAIN','ar','مستويات تصفية تقديرية عند الرافعات الشائعة، من سعر اليوم'),
('LIQ_SUBTITLE_PLAIN','en','Estimated liquidation levels at common leverage, from today''s price'),
('LIQ_SUBTITLE_PLAIN','ko','일반적인 레버리지에서 오늘 가격 기준으로 추정한 청산 수준'),
('LIQ_SUBTITLE_PLAIN','ru','Расчётные уровни ликвидации при типичном плече от сегодняшней цены'),
('LIQ_SUBTITLE_PLAIN','zh','按常见杠杆、以今日价格估算的爆仓价位'),
('LIQ_ASSUMPTION','ar','السعر الذي تُصفّى عنده صفقة فُتحت بسعر اليوم عند كل رافعة. هذه ليست تصفيات مقاسة: فالصفقات الفعلية فُتحت بأسعار مختلفة.'),
('LIQ_ASSUMPTION','en','Where a position opened at today''s price would be liquidated at each leverage. These are not measured liquidations: real positions were opened at many different prices.'),
('LIQ_ASSUMPTION','ko','오늘 가격에 연 포지션이 각 레버리지에서 청산되는 가격입니다. 실제 청산을 측정한 값이 아닙니다. 실제 포지션은 서로 다른 가격에서 열렸습니다.'),
('LIQ_ASSUMPTION','ru','Цена, при которой позиция, открытая по сегодняшней цене, будет ликвидирована при каждом плече. Это не измеренные ликвидации: реальные позиции открыты по разным ценам.'),
('LIQ_ASSUMPTION','zh','表示在今日价格开仓的仓位在各杠杆下的爆仓价位。这不是实测的爆仓数据：实际仓位是在许多不同价格开的。'),
('LIQ_LEGEND_SHORT_TEXT_PLAIN','ar','مستويات فوق السعر تُصفّى عندها صفقات البيع المفتوحة بسعر اليوم برافعة من 2x إلى 100x، وهي غير مقاسة.'),
('LIQ_LEGEND_SHORT_TEXT_PLAIN','en','levels above price where shorts opened at today''s price with 2x to 100x leverage would be liquidated, not measured.'),
('LIQ_LEGEND_SHORT_TEXT_PLAIN','ko','현재가보다 위에서, 오늘 가격에 2배~100배 레버리지로 연 숏이 청산되는 가격입니다. 측정한 값이 아닙니다.'),
('LIQ_LEGEND_SHORT_TEXT_PLAIN','ru','уровни выше цены, где шорты, открытые по сегодняшней цене с плечом от 2x до 100x, были бы ликвидированы; это не измерено.'),
('LIQ_LEGEND_SHORT_TEXT_PLAIN','zh','现价上方的价位：在今日价格以 2 至 100 倍杠杆开的空单会在此被爆仓，并非实测。'),
('LIQ_LEGEND_LONG_TEXT_PLAIN','ar','مستويات تحت السعر تُصفّى عندها صفقات الشراء المفتوحة بسعر اليوم برافعة من 2x إلى 100x، وهي غير مقاسة.'),
('LIQ_LEGEND_LONG_TEXT_PLAIN','en','levels below price where longs opened at today''s price with 2x to 100x leverage would be liquidated, not measured.'),
('LIQ_LEGEND_LONG_TEXT_PLAIN','ko','현재가보다 아래에서, 오늘 가격에 2배~100배 레버리지로 연 롱이 청산되는 가격입니다. 측정한 값이 아닙니다.'),
('LIQ_LEGEND_LONG_TEXT_PLAIN','ru','уровни ниже цены, где лонги, открытые по сегодняшней цене с плечом от 2x до 100x, были бы ликвидированы; это не измерено.'),
('LIQ_LEGEND_LONG_TEXT_PLAIN','zh','现价下方的价位：在今日价格以 2 至 100 倍杠杆开的多单会在此被爆仓，并非实测。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
