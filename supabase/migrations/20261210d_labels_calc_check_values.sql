-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Calculators say what is wrong with values they cannot use (142dj).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('CALC_CHECK_VALUES','ar','تحقق من القيم: يجب أن تكون الأسعار والمبالغ أكبر من 0، وألا يساوي وقف الخسارة سعر الدخول.'),
('CALC_CHECK_VALUES','en','Check the values: prices and amounts must be above 0, and the stop cannot equal the entry.'),
('CALC_CHECK_VALUES','ko','값을 확인하세요. 가격과 금액은 0보다 커야 하며 손절가는 진입가와 같을 수 없습니다.'),
('CALC_CHECK_VALUES','ru','Проверьте значения: цены и суммы должны быть больше 0, а стоп не может равняться входу.'),
('CALC_CHECK_VALUES','zh','请检查数值：价格和金额必须大于 0，止损价不能等于入场价。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('CALC_CHECK_VALUES','ar','تحقق من القيم: يجب أن تكون الأسعار والمبالغ أكبر من 0، وألا يساوي وقف الخسارة سعر الدخول.'),
('CALC_CHECK_VALUES','en','Check the values: prices and amounts must be above 0, and the stop cannot equal the entry.'),
('CALC_CHECK_VALUES','ko','값을 확인하세요. 가격과 금액은 0보다 커야 하며 손절가는 진입가와 같을 수 없습니다.'),
('CALC_CHECK_VALUES','ru','Проверьте значения: цены и суммы должны быть больше 0, а стоп не может равняться входу.'),
('CALC_CHECK_VALUES','zh','请检查数值：价格和金额必须大于 0，止损价不能等于入场价。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
