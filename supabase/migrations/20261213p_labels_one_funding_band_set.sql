-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- Scanners and grades (PM 2026-12-10, #1651): one funding band set. The Funding page ranges follow it (neutral -0.005% to +0.02%, shorts paying below -0.005%).
-- Changed keys: FUNDING_SIG_BALANCED_ACTION, FUNDING_SIG_SHORTS_CROWDED_ACTION, FUNDING_SIG_SHORTS_CROWDED_DESC, FUNDING_CONTRARIAN_LONG_TIP.

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
('FUNDING_SIG_BALANCED_ACTION','ar','معدل التمويل بين -0.005% و+0.02% كل 8 ساعات.'),
('FUNDING_SIG_BALANCED_ACTION','en','Funding is between -0.005% and +0.02% per 8 hours.'),
('FUNDING_SIG_BALANCED_ACTION','ko','펀딩이 8시간당 -0.005%에서 +0.02% 사이입니다.'),
('FUNDING_SIG_BALANCED_ACTION','ru','Ставка финансирования от −0,005% до +0,02% за 8 часов.'),
('FUNDING_SIG_BALANCED_ACTION','zh','资金费率在每8小时 -0.005% 至 +0.02% 之间。'),
('FUNDING_SIG_SHORTS_CROWDED_ACTION','ar','معدل التمويل بين -0.03% و-0.005% كل 8 ساعات.'),
('FUNDING_SIG_SHORTS_CROWDED_ACTION','en','Funding is between -0.03% and -0.005% per 8 hours.'),
('FUNDING_SIG_SHORTS_CROWDED_ACTION','ko','펀딩이 8시간당 -0.03%에서 -0.005% 사이입니다.'),
('FUNDING_SIG_SHORTS_CROWDED_ACTION','ru','Ставка финансирования от −0,03% до −0,005% за 8 часов.'),
('FUNDING_SIG_SHORTS_CROWDED_ACTION','zh','资金费率在每8小时 -0.03% 至 -0.005% 之间。'),
('FUNDING_SIG_SHORTS_CROWDED_DESC','ar','السوق يميل إلى المراكز القصيرة: يدفع البائعون للمشترين كل 8 ساعات بين 0.005% و0.03%.'),
('FUNDING_SIG_SHORTS_CROWDED_DESC','en','The market is short-heavy: shorts are paying longs every 8 hours, between 0.005% and 0.03%.'),
('FUNDING_SIG_SHORTS_CROWDED_DESC','ko','시장이 숏 우세입니다. 숏이 8시간마다 롱에게 0.005%에서 0.03%를 지급합니다.'),
('FUNDING_SIG_SHORTS_CROWDED_DESC','ru','На рынке преобладают шорты: шорты платят лонгам каждые 8 часов от 0,005% до 0,03%.'),
('FUNDING_SIG_SHORTS_CROWDED_DESC','zh','市场偏空：空头每8小时向多头支付 0.005% 至 0.03%。'),
('FUNDING_CONTRARIAN_LONG_TIP','ar','عملات يدفع فيها البائعون لقاء الاحتفاظ: معدل التمويل أقل من -0.005% كل 8 ساعات.'),
('FUNDING_CONTRARIAN_LONG_TIP','en','Coins where shorts are paying to hold: funding below -0.005% per 8 hours.'),
('FUNDING_CONTRARIAN_LONG_TIP','ko','숏이 보유 비용을 지불하는 코인: 8시간당 펀딩이 -0.005% 미만.'),
('FUNDING_CONTRARIAN_LONG_TIP','ru','Монеты, где шорты платят за удержание: ставка ниже −0,005% за 8 часов.'),
('FUNDING_CONTRARIAN_LONG_TIP','zh','空头支付持仓费用的币种：每8小时资金费率低于 -0.005%。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
('FUNDING_SIG_BALANCED_ACTION','ar','معدل التمويل بين -0.005% و+0.02% كل 8 ساعات.'),
('FUNDING_SIG_BALANCED_ACTION','en','Funding is between -0.005% and +0.02% per 8 hours.'),
('FUNDING_SIG_BALANCED_ACTION','ko','펀딩이 8시간당 -0.005%에서 +0.02% 사이입니다.'),
('FUNDING_SIG_BALANCED_ACTION','ru','Ставка финансирования от −0,005% до +0,02% за 8 часов.'),
('FUNDING_SIG_BALANCED_ACTION','zh','资金费率在每8小时 -0.005% 至 +0.02% 之间。'),
('FUNDING_SIG_SHORTS_CROWDED_ACTION','ar','معدل التمويل بين -0.03% و-0.005% كل 8 ساعات.'),
('FUNDING_SIG_SHORTS_CROWDED_ACTION','en','Funding is between -0.03% and -0.005% per 8 hours.'),
('FUNDING_SIG_SHORTS_CROWDED_ACTION','ko','펀딩이 8시간당 -0.03%에서 -0.005% 사이입니다.'),
('FUNDING_SIG_SHORTS_CROWDED_ACTION','ru','Ставка финансирования от −0,03% до −0,005% за 8 часов.'),
('FUNDING_SIG_SHORTS_CROWDED_ACTION','zh','资金费率在每8小时 -0.03% 至 -0.005% 之间。'),
('FUNDING_SIG_SHORTS_CROWDED_DESC','ar','السوق يميل إلى المراكز القصيرة: يدفع البائعون للمشترين كل 8 ساعات بين 0.005% و0.03%.'),
('FUNDING_SIG_SHORTS_CROWDED_DESC','en','The market is short-heavy: shorts are paying longs every 8 hours, between 0.005% and 0.03%.'),
('FUNDING_SIG_SHORTS_CROWDED_DESC','ko','시장이 숏 우세입니다. 숏이 8시간마다 롱에게 0.005%에서 0.03%를 지급합니다.'),
('FUNDING_SIG_SHORTS_CROWDED_DESC','ru','На рынке преобладают шорты: шорты платят лонгам каждые 8 часов от 0,005% до 0,03%.'),
('FUNDING_SIG_SHORTS_CROWDED_DESC','zh','市场偏空：空头每8小时向多头支付 0.005% 至 0.03%。'),
('FUNDING_CONTRARIAN_LONG_TIP','ar','عملات يدفع فيها البائعون لقاء الاحتفاظ: معدل التمويل أقل من -0.005% كل 8 ساعات.'),
('FUNDING_CONTRARIAN_LONG_TIP','en','Coins where shorts are paying to hold: funding below -0.005% per 8 hours.'),
('FUNDING_CONTRARIAN_LONG_TIP','ko','숏이 보유 비용을 지불하는 코인: 8시간당 펀딩이 -0.005% 미만.'),
('FUNDING_CONTRARIAN_LONG_TIP','ru','Монеты, где шорты платят за удержание: ставка ниже −0,005% за 8 часов.'),
('FUNDING_CONTRARIAN_LONG_TIP','zh','空头支付持仓费用的币种：每8小时资金费率低于 -0.005%。')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
