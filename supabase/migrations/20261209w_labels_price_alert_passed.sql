-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- A price the market has already passed is said before saving (142cb).

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('ALERTS_PA_ALREADY_ABOVE','ar','السعر أعلى من هذا بالفعل، لذلك سينطلق التنبيه فورًا.'),
('ALERTS_PA_ALREADY_ABOVE','en','The price is already above this, so the alert would fire at once.'),
('ALERTS_PA_ALREADY_ABOVE','ko','현재 가격이 이미 이 값보다 높아서 알림이 바로 발송됩니다.'),
('ALERTS_PA_ALREADY_ABOVE','ru','Цена уже выше этой, поэтому оповещение сработает сразу.'),
('ALERTS_PA_ALREADY_ABOVE','zh','当前价格已高于此值，提醒会立即触发。'),
('ALERTS_PA_ALREADY_BELOW','ar','السعر أدنى من هذا بالفعل، لذلك سينطلق التنبيه فورًا.'),
('ALERTS_PA_ALREADY_BELOW','en','The price is already below this, so the alert would fire at once.'),
('ALERTS_PA_ALREADY_BELOW','ko','현재 가격이 이미 이 값보다 낮아서 알림이 바로 발송됩니다.'),
('ALERTS_PA_ALREADY_BELOW','ru','Цена уже ниже этой, поэтому оповещение сработает сразу.'),
('ALERTS_PA_ALREADY_BELOW','zh','当前价格已低于此值，提醒会立即触发。'),
('ALERTS_PA_USE_BELOW','ar','نبّهني عندما ينخفض إلى هذا بدلًا من ذلك'),
('ALERTS_PA_USE_BELOW','en','Alert when it falls to this instead'),
('ALERTS_PA_USE_BELOW','ko','이 가격까지 내려오면 알림받기'),
('ALERTS_PA_USE_BELOW','ru','Сообщить, когда опустится до этой цены'),
('ALERTS_PA_USE_BELOW','zh','改为跌到此价时提醒'),
('ALERTS_PA_USE_ABOVE','ar','نبّهني عندما يرتفع إلى هذا بدلًا من ذلك'),
('ALERTS_PA_USE_ABOVE','en','Alert when it rises to this instead'),
('ALERTS_PA_USE_ABOVE','ko','이 가격까지 오르면 알림받기'),
('ALERTS_PA_USE_ABOVE','ru','Сообщить, когда поднимется до этой цены'),
('ALERTS_PA_USE_ABOVE','zh','改为涨到此价时提醒')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('ALERTS_PA_ALREADY_ABOVE','ar','السعر أعلى من هذا بالفعل، لذلك سينطلق التنبيه فورًا.'),
('ALERTS_PA_ALREADY_ABOVE','en','The price is already above this, so the alert would fire at once.'),
('ALERTS_PA_ALREADY_ABOVE','ko','현재 가격이 이미 이 값보다 높아서 알림이 바로 발송됩니다.'),
('ALERTS_PA_ALREADY_ABOVE','ru','Цена уже выше этой, поэтому оповещение сработает сразу.'),
('ALERTS_PA_ALREADY_ABOVE','zh','当前价格已高于此值，提醒会立即触发。'),
('ALERTS_PA_ALREADY_BELOW','ar','السعر أدنى من هذا بالفعل، لذلك سينطلق التنبيه فورًا.'),
('ALERTS_PA_ALREADY_BELOW','en','The price is already below this, so the alert would fire at once.'),
('ALERTS_PA_ALREADY_BELOW','ko','현재 가격이 이미 이 값보다 낮아서 알림이 바로 발송됩니다.'),
('ALERTS_PA_ALREADY_BELOW','ru','Цена уже ниже этой, поэтому оповещение сработает сразу.'),
('ALERTS_PA_ALREADY_BELOW','zh','当前价格已低于此值，提醒会立即触发。'),
('ALERTS_PA_USE_BELOW','ar','نبّهني عندما ينخفض إلى هذا بدلًا من ذلك'),
('ALERTS_PA_USE_BELOW','en','Alert when it falls to this instead'),
('ALERTS_PA_USE_BELOW','ko','이 가격까지 내려오면 알림받기'),
('ALERTS_PA_USE_BELOW','ru','Сообщить, когда опустится до этой цены'),
('ALERTS_PA_USE_BELOW','zh','改为跌到此价时提醒'),
('ALERTS_PA_USE_ABOVE','ar','نبّهني عندما يرتفع إلى هذا بدلًا من ذلك'),
('ALERTS_PA_USE_ABOVE','en','Alert when it rises to this instead'),
('ALERTS_PA_USE_ABOVE','ko','이 가격까지 오르면 알림받기'),
('ALERTS_PA_USE_ABOVE','ru','Сообщить, когда поднимется до этой цены'),
('ALERTS_PA_USE_ABOVE','zh','改为涨到此价时提醒')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
