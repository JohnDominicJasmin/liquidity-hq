-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Scanners and grades (PM 2026-12-10, #1651): a grade of A needs the signals to point the same way; mixed directions are capped below A and say so.
-- New key: COIN_HEALTH_MIXED. Changed key: MARKETS_GRADE_TIP.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('COIN_HEALTH_MIXED','ar','الإشارات تتجه في اتجاهين'),
('COIN_HEALTH_MIXED','en','Signals point both ways'),
('COIN_HEALTH_MIXED','ko','신호가 양쪽으로 갈립니다'),
('COIN_HEALTH_MIXED','ru','Сигналы указывают в разные стороны'),
('COIN_HEALTH_MIXED','zh','信号方向相反'),
('MARKETS_GRADE_TIP','ar','تقييم من A إلى F يعتمد على درجة الضغط وتطرف RSI واتجاه الفائدة المفتوحة وتباعد CVD. يتطلب A أن تتجه الإشارات في الاتجاه نفسه؛ وعند اختلاف الاتجاهات يبقى التقييم أدنى من A.'),
('MARKETS_GRADE_TIP','en','A–F grade from squeeze score, RSI extremes, OI trend and CVD divergence. A needs the signals to point the same way; mixed directions stay below A.'),
('MARKETS_GRADE_TIP','ko','스퀴즈 점수, RSI 극단, OI 추세, CVD 괴리로 매기는 A–F 등급입니다. A는 신호가 같은 방향일 때만 받으며, 방향이 엇갈리면 A 아래에 머뭅니다.'),
('MARKETS_GRADE_TIP','ru','Оценка A–F по скору сжатия, экстремумам RSI, тренду OI и дивергенции CVD. Для A сигналы должны указывать в одну сторону; при смешанных направлениях оценка остаётся ниже A.'),
('MARKETS_GRADE_TIP','zh','根据挤压分数、RSI 极值、持仓量趋势和 CVD 背离给出的 A–F 评级。A 要求信号方向一致；方向混杂时不会高于 A。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('COIN_HEALTH_MIXED','ar','الإشارات تتجه في اتجاهين'),
('COIN_HEALTH_MIXED','en','Signals point both ways'),
('COIN_HEALTH_MIXED','ko','신호가 양쪽으로 갈립니다'),
('COIN_HEALTH_MIXED','ru','Сигналы указывают в разные стороны'),
('COIN_HEALTH_MIXED','zh','信号方向相反'),
('MARKETS_GRADE_TIP','ar','تقييم من A إلى F يعتمد على درجة الضغط وتطرف RSI واتجاه الفائدة المفتوحة وتباعد CVD. يتطلب A أن تتجه الإشارات في الاتجاه نفسه؛ وعند اختلاف الاتجاهات يبقى التقييم أدنى من A.'),
('MARKETS_GRADE_TIP','en','A–F grade from squeeze score, RSI extremes, OI trend and CVD divergence. A needs the signals to point the same way; mixed directions stay below A.'),
('MARKETS_GRADE_TIP','ko','스퀴즈 점수, RSI 극단, OI 추세, CVD 괴리로 매기는 A–F 등급입니다. A는 신호가 같은 방향일 때만 받으며, 방향이 엇갈리면 A 아래에 머뭅니다.'),
('MARKETS_GRADE_TIP','ru','Оценка A–F по скору сжатия, экстремумам RSI, тренду OI и дивергенции CVD. Для A сигналы должны указывать в одну сторону; при смешанных направлениях оценка остаётся ниже A.'),
('MARKETS_GRADE_TIP','zh','根据挤压分数、RSI 极值、持仓量趋势和 CVD 背离给出的 A–F 评级。A 要求信号方向一致；方向混杂时不会高于 A。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
