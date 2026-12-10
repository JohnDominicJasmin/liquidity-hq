-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Owner chart <-> chat sweep 2026-12-10: the chat's own coin picker does not move the Arena chart; when the two differ the chat panel says so. Text only.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('CHAT_COIN_DIFFERS','ar','هذه المحادثة عن {chat} بينما يعرض الرسم {chart}.'),
('CHAT_COIN_DIFFERS','en','This chat is about {chat}; the chart shows {chart}.'),
('CHAT_COIN_DIFFERS','ko','이 채팅은 {chat}에 대한 것이고, 차트는 {chart}를 보여줍니다.'),
('CHAT_COIN_DIFFERS','ru','Чат про {chat}, а на графике {chart}.'),
('CHAT_COIN_DIFFERS','zh','此聊天针对 {chat}，图表显示的是 {chart}。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('CHAT_COIN_DIFFERS','ar','هذه المحادثة عن {chat} بينما يعرض الرسم {chart}.'),
('CHAT_COIN_DIFFERS','en','This chat is about {chat}; the chart shows {chart}.'),
('CHAT_COIN_DIFFERS','ko','이 채팅은 {chat}에 대한 것이고, 차트는 {chart}를 보여줍니다.'),
('CHAT_COIN_DIFFERS','ru','Чат про {chat}, а на графике {chart}.'),
('CHAT_COIN_DIFFERS','zh','此聊天针对 {chat}，图表显示的是 {chart}。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
