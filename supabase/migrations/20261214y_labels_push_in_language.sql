-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The phone push alert in the subscriber's language: the two fixed lines of the push-only text ('{label}: {n} signals aligned' and 'standard EMA'), same label system as the Telegram alerts (alerts hunt, PM 2026-12-11). 2 keys x 5 languages.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('TG_PUSH_ALIGNED','ar','{label}: توافق {n} إشارات'),
('TG_PUSH_ALIGNED','en','{label}: {n} signals aligned'),
('TG_PUSH_ALIGNED','ko','{label}: 신호 {n}개 일치'),
('TG_PUSH_ALIGNED','ru','{label}: совпало сигналов — {n}'),
('TG_PUSH_ALIGNED','zh','{label}：{n} 个信号一致'),
('TG_PUSH_STANDARD_EMA','ar','EMA القياسي'),
('TG_PUSH_STANDARD_EMA','en','standard EMA'),
('TG_PUSH_STANDARD_EMA','ko','표준 EMA'),
('TG_PUSH_STANDARD_EMA','ru','стандартная EMA'),
('TG_PUSH_STANDARD_EMA','zh','标准 EMA'),
('TG_PUSH_ALIGNED','vi','{label}: {n} tín hiệu đồng thuận'),
('TG_PUSH_ALIGNED','pt-BR','{label}: {n} sinais alinhados'),
('TG_PUSH_ALIGNED','tr','{label}: {n} sinyal uyumlu'),
('TG_PUSH_ALIGNED','es','{label}: {n} señales alineadas'),
('TG_PUSH_ALIGNED','id','{label}: {n} sinyal selaras'),
('TG_PUSH_STANDARD_EMA','vi','EMA tiêu chuẩn'),
('TG_PUSH_STANDARD_EMA','pt-BR','EMA padrão'),
('TG_PUSH_STANDARD_EMA','tr','standart EMA'),
('TG_PUSH_STANDARD_EMA','es','EMA estándar'),
('TG_PUSH_STANDARD_EMA','id','EMA standar')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('TG_PUSH_ALIGNED','ar','{label}: توافق {n} إشارات'),
('TG_PUSH_ALIGNED','en','{label}: {n} signals aligned'),
('TG_PUSH_ALIGNED','ko','{label}: 신호 {n}개 일치'),
('TG_PUSH_ALIGNED','ru','{label}: совпало сигналов — {n}'),
('TG_PUSH_ALIGNED','zh','{label}：{n} 个信号一致'),
('TG_PUSH_STANDARD_EMA','ar','EMA القياسي'),
('TG_PUSH_STANDARD_EMA','en','standard EMA'),
('TG_PUSH_STANDARD_EMA','ko','표준 EMA'),
('TG_PUSH_STANDARD_EMA','ru','стандартная EMA'),
('TG_PUSH_STANDARD_EMA','zh','标准 EMA'),
('TG_PUSH_ALIGNED','vi','{label}: {n} tín hiệu đồng thuận'),
('TG_PUSH_ALIGNED','pt-BR','{label}: {n} sinais alinhados'),
('TG_PUSH_ALIGNED','tr','{label}: {n} sinyal uyumlu'),
('TG_PUSH_ALIGNED','es','{label}: {n} señales alineadas'),
('TG_PUSH_ALIGNED','id','{label}: {n} sinyal selaras'),
('TG_PUSH_STANDARD_EMA','vi','EMA tiêu chuẩn'),
('TG_PUSH_STANDARD_EMA','pt-BR','EMA padrão'),
('TG_PUSH_STANDARD_EMA','tr','standart EMA'),
('TG_PUSH_STANDARD_EMA','es','EMA estándar'),
('TG_PUSH_STANDARD_EMA','id','EMA standar')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
