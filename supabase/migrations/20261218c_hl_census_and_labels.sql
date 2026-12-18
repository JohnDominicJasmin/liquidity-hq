-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso (PM, before the release deploy); DEV on wdtjhrilakoitfcezxpx.
-- The tracked Hyperliquid accounts behind the Arena's liquidation bands (written daily by .github/workflows/hl-census.yml through /api/hl-census,
-- read by lib/hlSweep.ts), and the one label the chart shows when the bands cannot be read. Additive. Idempotent.
-- Row-level security stays ON with no policy: only the service role (the server) reads or writes the list. Addresses are public on-chain, but nothing
-- needs a browser to read them.
-- Translations are AI-drafted, not native-reviewed.

-- ===================== PROD =====================
create table if not exists lhq_hl_census (
  address     text        primary key,
  balance_usd numeric     not null,
  updated_at  timestamptz not null default now()
);
alter table lhq_hl_census enable row level security;

insert into lhq_labels (key, locale, value) values
('CHART_LIQ_HL_UNAVAILABLE','en','Hyperliquid levels are not available right now'),
('CHART_LIQ_HL_UNAVAILABLE','ko','Hyperliquid 청산 레벨을 지금은 불러올 수 없습니다'),
('CHART_LIQ_HL_UNAVAILABLE','zh','暂时无法获取 Hyperliquid 清算水平'),
('CHART_LIQ_HL_UNAVAILABLE','ru','Уровни Hyperliquid сейчас недоступны'),
('CHART_LIQ_HL_UNAVAILABLE','ar','مستويات Hyperliquid غير متاحة حاليًا')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
create table if not exists lhq_dev_hl_census (
  address     text        primary key,
  balance_usd numeric     not null,
  updated_at  timestamptz not null default now()
);
alter table lhq_dev_hl_census enable row level security;

insert into lhq_dev_labels (key, locale, value) values
('CHART_LIQ_HL_UNAVAILABLE','en','Hyperliquid levels are not available right now'),
('CHART_LIQ_HL_UNAVAILABLE','ko','Hyperliquid 청산 레벨을 지금은 불러올 수 없습니다'),
('CHART_LIQ_HL_UNAVAILABLE','zh','暂时无法获取 Hyperliquid 清算水平'),
('CHART_LIQ_HL_UNAVAILABLE','ru','Уровни Hyperliquid сейчас недоступны'),
('CHART_LIQ_HL_UNAVAILABLE','ar','مستويات Hyperliquid غير متاحة حاليًا')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
