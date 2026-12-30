-- NOT YET APPLIED TO ANY DATABASE. Apply ONE block per project: PROD on qdpwhnvmhqgzijuwopso; DEV on wdtjhrilakoitfcezxpx.
-- The EMA stack's own texts on 4h, where it reads EMA 9, 20 and 100 and draws the 200 simple average (owner via PM, row 296, CC7). 15m and 1h keep every current text. Upsert only.
-- New keys (no old value): STRAT_EMASTACK_NAME_4H, STRAT_TIP_EMASTACK_4H, STRAT_EMASTACK_DESC_4H, STRAT_EMASTACK_BUY_4H, STRAT_EMASTACK_SELL_4H, STRAT_EMASTACK_BUY_PULLBACK_4H, STRAT_EMASTACK_SELL_PULLBACK_4H, STRAT_EMASTACK_WAIT_4H, STRAT_EMASTACK_WAIT_BULL_4H, STRAT_EMASTACK_WAIT_BEAR_4H, STRAT_EMASTACK_WAIT_MIXED_4H, STRAT_EMASTACK_STILL_BULL_4H, STRAT_EMASTACK_STILL_BEAR_4H, STRAT_OV_MA.
-- THE VALUES THESE ROWS REPLACE: none, every key is new.
-- md5 of each value:
--   STRAT_EMASTACK_NAME_4H en b2529a77f661b23c45ffa6331d26aa6a
--   STRAT_EMASTACK_NAME_4H ko b2529a77f661b23c45ffa6331d26aa6a
--   STRAT_EMASTACK_NAME_4H zh b2529a77f661b23c45ffa6331d26aa6a
--   STRAT_EMASTACK_NAME_4H ru b2529a77f661b23c45ffa6331d26aa6a
--   STRAT_TIP_EMASTACK_4H en b3425b97b5d32983d5f70324e351b7d2
--   STRAT_TIP_EMASTACK_4H ko 366b6a0acde8a5916defa7b4a7cc8f82
--   STRAT_TIP_EMASTACK_4H zh 86c4f212c5fd10c38e9b6110dbdf3a1e
--   STRAT_TIP_EMASTACK_4H ru 4e187924a7a6f27894298f0c3844dc59
--   STRAT_EMASTACK_DESC_4H en 16e9d712aa1c376f2900e6a0cc2b0b27
--   STRAT_EMASTACK_DESC_4H ko 85faf441dc2f356a15e45ad2ebaeb9eb
--   STRAT_EMASTACK_DESC_4H zh ffdad5c34ffca634f2b9e9abbf8e7af3
--   STRAT_EMASTACK_DESC_4H ru ee1e9ba6be95ca9986e3d06685d3aecc
--   STRAT_EMASTACK_BUY_4H en 856ad361abeae77dbcffaf09b2d8835a
--   STRAT_EMASTACK_BUY_4H ko 84741f83acb085a97ab1156117109391
--   STRAT_EMASTACK_BUY_4H zh 9d875a3b60c479e76e8f8fa17fe5dcdc
--   STRAT_EMASTACK_BUY_4H ru 723d772c4440fd4afafb9fb1cf44dfa6
--   STRAT_EMASTACK_SELL_4H en 5fa93056ea4b153eef0216531b547776
--   STRAT_EMASTACK_SELL_4H ko 464d17b3557b1c4e5e31c3c7602ef94d
--   STRAT_EMASTACK_SELL_4H zh ede8b65cef91e3fecaf66608f8bd0bd5
--   STRAT_EMASTACK_SELL_4H ru 010e1cca9835ef17d0df4fed89c32cb9
--   STRAT_EMASTACK_BUY_PULLBACK_4H en 5dfa62e8c7ae732d1383ee524dcfe9da
--   STRAT_EMASTACK_BUY_PULLBACK_4H ko dbcf45571021bcbba4554a545de99770
--   STRAT_EMASTACK_BUY_PULLBACK_4H zh 418360f6fcf602335f3c6b745565953c
--   STRAT_EMASTACK_BUY_PULLBACK_4H ru 5c97a48da29eb22dc7897ba79349eb0e
--   STRAT_EMASTACK_SELL_PULLBACK_4H en c2348e0c73147e3fb9741863726c1922
--   STRAT_EMASTACK_SELL_PULLBACK_4H ko 128b4369e59413996843713089eb62ad
--   STRAT_EMASTACK_SELL_PULLBACK_4H zh 7a92431e76814b0a10b8f23452111712
--   STRAT_EMASTACK_SELL_PULLBACK_4H ru 9f53402391c34eecbd707c78471220ab
--   STRAT_EMASTACK_WAIT_4H en efd37c092f30f9888ab2124acb94a3ad
--   STRAT_EMASTACK_WAIT_4H ko dc00438a1207481e099da1023110d680
--   STRAT_EMASTACK_WAIT_4H zh c5f23f76b4b832eeb50314ec6c4f1864
--   STRAT_EMASTACK_WAIT_4H ru 81a26840c42612cf142b2c09bdb9e169
--   STRAT_EMASTACK_WAIT_BULL_4H en 65f4637d753c4384bf916be13058ea63
--   STRAT_EMASTACK_WAIT_BULL_4H ko 719615e69a6849f09576fde85483d3c9
--   STRAT_EMASTACK_WAIT_BULL_4H zh d80b8b0d5609eb6f461ef1d1318f9443
--   STRAT_EMASTACK_WAIT_BULL_4H ru d8542257ca94b644a397cfb4d9bb3ed3
--   STRAT_EMASTACK_WAIT_BEAR_4H en b1f09d101b21b859fa90852cc1de4474
--   STRAT_EMASTACK_WAIT_BEAR_4H ko 0ca202b812301ff767cac49c91077543
--   STRAT_EMASTACK_WAIT_BEAR_4H zh 8eb695a5bde9ac833da129e383e3ad84
--   STRAT_EMASTACK_WAIT_BEAR_4H ru 66a055d9e626d2cf6121cbcde2e5cbfe
--   STRAT_EMASTACK_WAIT_MIXED_4H en f8800971d2831710efb2b47a4e3a2dd1
--   STRAT_EMASTACK_WAIT_MIXED_4H ko eaf2a7a6c70d6863e0a46b6523f5c083
--   STRAT_EMASTACK_WAIT_MIXED_4H zh 355099fd99fa971db2f17f3c0a217d6b
--   STRAT_EMASTACK_WAIT_MIXED_4H ru 1bbca89f03f57c7cd474c26fe9a36848
--   STRAT_EMASTACK_STILL_BULL_4H en 94d48c2379272068269323cc3c01f20e
--   STRAT_EMASTACK_STILL_BULL_4H ko 1a43a17ec29e95265b6fdab92ebd313b
--   STRAT_EMASTACK_STILL_BULL_4H zh 1645e52380b5b4a0b43a7f0edd33bf07
--   STRAT_EMASTACK_STILL_BULL_4H ru 98afec73f76a731474b97748c6df0d2f
--   STRAT_EMASTACK_STILL_BEAR_4H en 8bb599d1fbb13e7d4802fec35f3fcc95
--   STRAT_EMASTACK_STILL_BEAR_4H ko 101f6d9b0abc8cf4a58e1faff1557af0
--   STRAT_EMASTACK_STILL_BEAR_4H zh 6827463eb6869d99ec1f0e00a9d41085
--   STRAT_EMASTACK_STILL_BEAR_4H ru a78f15b3cad79ead88134124c6aa4f82
--   STRAT_OV_MA en 88f02fefd2ade05f684f409bf374d501
--   STRAT_OV_MA ko 88f02fefd2ade05f684f409bf374d501
--   STRAT_OV_MA zh 88f02fefd2ade05f684f409bf374d501
--   STRAT_OV_MA ru 88f02fefd2ade05f684f409bf374d501

-- ===================== PROD =====================
insert into lhq_labels (key, locale, value) values
  ('STRAT_EMASTACK_NAME_4H','en','EMA 9/20/100 + MA 200'),
  ('STRAT_EMASTACK_NAME_4H','ko','EMA 9/20/100 + MA 200'),
  ('STRAT_EMASTACK_NAME_4H','zh','EMA 9/20/100 + MA 200'),
  ('STRAT_EMASTACK_NAME_4H','ru','EMA 9/20/100 + MA 200'),
  ('STRAT_TIP_EMASTACK_4H','en','Uses closing prices: EMA 9, 20 and 100. The MA 200 is only drawn.'),
  ('STRAT_TIP_EMASTACK_4H','ko','종가를 사용합니다: EMA 9, 20, 100. MA 200은 표시만 됩니다.'),
  ('STRAT_TIP_EMASTACK_4H','zh','使用收盘价：EMA 9、20、100。MA 200 仅作显示。'),
  ('STRAT_TIP_EMASTACK_4H','ru','Использует цены закрытия: EMA 9, 20 и 100. MA 200 только отображается.'),
  ('STRAT_EMASTACK_DESC_4H','en','On 4h: a pullback to the EMA 20 while the EMA 20 and the close are beyond the EMA 100, or the first close beyond EMA 9, 20 and 100 after 10 candles that were not. The MA 200 is drawn, not used. Closed candles.'),
  ('STRAT_EMASTACK_DESC_4H','ko','4h 기준: EMA 20과 종가가 EMA 100을 넘어서 있는 동안의 EMA 20 되돌림, 또는 10개 캔들 동안 없던 EMA 9, 20, 100 모두를 넘어선 첫 종가. MA 200은 표시만 되고 쓰이지 않습니다. 마감된 캔들 기준.'),
  ('STRAT_EMASTACK_DESC_4H','zh','4h：在 EMA 20 与收盘价均位于 EMA 100 之外时回调至 EMA 20，或在连续 10 根K线未收于 EMA 9、20、100 之外后首次收于其外。MA 200 仅作显示，不参与判断。基于已收盘K线。'),
  ('STRAT_EMASTACK_DESC_4H','ru','На 4h: откат к EMA 20, пока EMA 20 и закрытие за EMA 100, или первое закрытие за EMA 9, 20 и 100 после 10 свечей без такого закрытия. MA 200 только отображается и не используется. Закрытые свечи.'),
  ('STRAT_EMASTACK_BUY_4H','en','First close above EMA 9, 20 and 100 after 10 candles that were not: 9 {ema9}, 20 {ema20}, 100 {ema100}.'),
  ('STRAT_EMASTACK_BUY_4H','ko','10개 캔들 동안 없던 EMA 9, 20, 100 모두 위의 첫 마감: 9 {ema9}, 20 {ema20}, 100 {ema100}.'),
  ('STRAT_EMASTACK_BUY_4H','zh','在连续 10 根K线未收于 EMA 9、20、100 之上后首次收于其上：9 {ema9}，20 {ema20}，100 {ema100}。'),
  ('STRAT_EMASTACK_BUY_4H','ru','Первое закрытие выше EMA 9, 20 и 100 после 10 свечей без такого закрытия: 9 {ema9}, 20 {ema20}, 100 {ema100}.'),
  ('STRAT_EMASTACK_SELL_4H','en','First close below EMA 9, 20 and 100 after 10 candles that were not: 9 {ema9}, 20 {ema20}, 100 {ema100}.'),
  ('STRAT_EMASTACK_SELL_4H','ko','10개 캔들 동안 없던 EMA 9, 20, 100 모두 아래의 첫 마감: 9 {ema9}, 20 {ema20}, 100 {ema100}.'),
  ('STRAT_EMASTACK_SELL_4H','zh','在连续 10 根K线未收于 EMA 9、20、100 之下后首次收于其下：9 {ema9}，20 {ema20}，100 {ema100}。'),
  ('STRAT_EMASTACK_SELL_4H','ru','Первое закрытие ниже EMA 9, 20 и 100 после 10 свечей без такого закрытия: 9 {ema9}, 20 {ema20}, 100 {ema100}.'),
  ('STRAT_EMASTACK_BUY_PULLBACK_4H','en','Uptrend (EMA 20 above EMA 100) pullback to the EMA 20; closed back above it ({ema20}) and above the last candle''s high.'),
  ('STRAT_EMASTACK_BUY_PULLBACK_4H','ko','상승 추세(EMA 20이 EMA 100 위)에서 EMA 20까지 되돌림; 그 위({ema20})와 직전 캔들 고가 위에서 다시 마감.'),
  ('STRAT_EMASTACK_BUY_PULLBACK_4H','zh','上升趋势（EMA 20 高于 EMA 100）回调至 EMA 20；重新收于其上方（{ema20}）并高于上一根K线高点。'),
  ('STRAT_EMASTACK_BUY_PULLBACK_4H','ru','Откат в восходящем тренде (EMA 20 выше EMA 100) к EMA 20; закрытие снова выше неё ({ema20}) и выше максимума прошлой свечи.'),
  ('STRAT_EMASTACK_SELL_PULLBACK_4H','en','Downtrend (EMA 20 below EMA 100) pullback to the EMA 20; closed back below it ({ema20}) and below the last candle''s low.'),
  ('STRAT_EMASTACK_SELL_PULLBACK_4H','ko','하락 추세(EMA 20이 EMA 100 아래)에서 EMA 20까지 되돌림; 그 아래({ema20})와 직전 캔들 저가 아래에서 다시 마감.'),
  ('STRAT_EMASTACK_SELL_PULLBACK_4H','zh','下降趋势（EMA 20 低于 EMA 100）回调至 EMA 20；重新收于其下方（{ema20}）并低于上一根K线低点。'),
  ('STRAT_EMASTACK_SELL_PULLBACK_4H','ru','Откат в нисходящем тренде (EMA 20 ниже EMA 100) к EMA 20; закрытие снова ниже неё ({ema20}) и ниже минимума прошлой свечи.'),
  ('STRAT_EMASTACK_WAIT_4H','en','No pullback to the EMA 20 has resumed the trend, and no fresh close beyond EMA 9, 20 and 100.'),
  ('STRAT_EMASTACK_WAIT_4H','ko','추세를 다시 이어간 EMA 20 되돌림이 없고, EMA 9, 20, 100 모두를 넘어선 새 종가도 없음.'),
  ('STRAT_EMASTACK_WAIT_4H','zh','没有回调至 EMA 20 后恢复趋势，也没有新的收盘越过 EMA 9、20、100。'),
  ('STRAT_EMASTACK_WAIT_4H','ru','Нет отката к EMA 20 с возобновлением тренда и нет нового закрытия за EMA 9, 20 и 100.'),
  ('STRAT_EMASTACK_WAIT_BULL_4H','en','The EMA 20 and the close are above the EMA 100. A Buy needs a pullback to the EMA 20, or a fresh close above EMA 9, 20 and 100.'),
  ('STRAT_EMASTACK_WAIT_BULL_4H','ko','EMA 20과 종가가 EMA 100 위에 있습니다. 매수 신호는 EMA 20까지의 되돌림, 또는 EMA 9, 20, 100 모두 위에서의 새로운 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BULL_4H','zh','EMA 20 与收盘价均高于 EMA 100。买入信号需要回调至 EMA 20，或新收盘于 EMA 9、20、100 之上。'),
  ('STRAT_EMASTACK_WAIT_BULL_4H','ru','EMA 20 и закрытие выше EMA 100. Для покупки нужен откат к EMA 20 или новое закрытие выше EMA 9, 20 и 100.'),
  ('STRAT_EMASTACK_WAIT_BEAR_4H','en','The EMA 20 and the close are below the EMA 100. A Sell needs a bounce to the EMA 20, or a fresh close below EMA 9, 20 and 100.'),
  ('STRAT_EMASTACK_WAIT_BEAR_4H','ko','EMA 20과 종가가 EMA 100 아래에 있습니다. 매도 신호는 EMA 20까지의 반등, 또는 EMA 9, 20, 100 모두 아래에서의 새로운 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BEAR_4H','zh','EMA 20 与收盘价均低于 EMA 100。卖出信号需要反弹至 EMA 20，或新收盘于 EMA 9、20、100 之下。'),
  ('STRAT_EMASTACK_WAIT_BEAR_4H','ru','EMA 20 и закрытие ниже EMA 100. Для продажи нужен отскок к EMA 20 или новое закрытие ниже EMA 9, 20 и 100.'),
  ('STRAT_EMASTACK_WAIT_MIXED_4H','en','The EMA 20, the EMA 100 and the close do not agree, so there is no clear trend right now.'),
  ('STRAT_EMASTACK_WAIT_MIXED_4H','ko','EMA 20, EMA 100과 종가가 서로 맞지 않아 지금은 뚜렷한 추세가 없습니다.'),
  ('STRAT_EMASTACK_WAIT_MIXED_4H','zh','EMA 20、EMA 100 与收盘价方向不一致，目前没有明确的趋势。'),
  ('STRAT_EMASTACK_WAIT_MIXED_4H','ru','EMA 20, EMA 100 и закрытие не согласуются, поэтому чёткого тренда сейчас нет.'),
  ('STRAT_EMASTACK_STILL_BULL_4H','en','The EMA 20 and the close are still above the EMA 100.'),
  ('STRAT_EMASTACK_STILL_BULL_4H','ko','EMA 20과 종가가 여전히 EMA 100 위에 있습니다.'),
  ('STRAT_EMASTACK_STILL_BULL_4H','zh','EMA 20 与收盘价仍高于 EMA 100。'),
  ('STRAT_EMASTACK_STILL_BULL_4H','ru','EMA 20 и закрытие всё ещё выше EMA 100.'),
  ('STRAT_EMASTACK_STILL_BEAR_4H','en','The EMA 20 and the close are still below the EMA 100.'),
  ('STRAT_EMASTACK_STILL_BEAR_4H','ko','EMA 20과 종가가 여전히 EMA 100 아래에 있습니다.'),
  ('STRAT_EMASTACK_STILL_BEAR_4H','zh','EMA 20 与收盘价仍低于 EMA 100。'),
  ('STRAT_EMASTACK_STILL_BEAR_4H','ru','EMA 20 и закрытие всё ещё ниже EMA 100.'),
  ('STRAT_OV_MA','en','MA {n}'),
  ('STRAT_OV_MA','ko','MA {n}'),
  ('STRAT_OV_MA','zh','MA {n}'),
  ('STRAT_OV_MA','ru','MA {n}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();

-- ===================== DEV =====================
insert into lhq_dev_labels (key, locale, value) values
  ('STRAT_EMASTACK_NAME_4H','en','EMA 9/20/100 + MA 200'),
  ('STRAT_EMASTACK_NAME_4H','ko','EMA 9/20/100 + MA 200'),
  ('STRAT_EMASTACK_NAME_4H','zh','EMA 9/20/100 + MA 200'),
  ('STRAT_EMASTACK_NAME_4H','ru','EMA 9/20/100 + MA 200'),
  ('STRAT_TIP_EMASTACK_4H','en','Uses closing prices: EMA 9, 20 and 100. The MA 200 is only drawn.'),
  ('STRAT_TIP_EMASTACK_4H','ko','종가를 사용합니다: EMA 9, 20, 100. MA 200은 표시만 됩니다.'),
  ('STRAT_TIP_EMASTACK_4H','zh','使用收盘价：EMA 9、20、100。MA 200 仅作显示。'),
  ('STRAT_TIP_EMASTACK_4H','ru','Использует цены закрытия: EMA 9, 20 и 100. MA 200 только отображается.'),
  ('STRAT_EMASTACK_DESC_4H','en','On 4h: a pullback to the EMA 20 while the EMA 20 and the close are beyond the EMA 100, or the first close beyond EMA 9, 20 and 100 after 10 candles that were not. The MA 200 is drawn, not used. Closed candles.'),
  ('STRAT_EMASTACK_DESC_4H','ko','4h 기준: EMA 20과 종가가 EMA 100을 넘어서 있는 동안의 EMA 20 되돌림, 또는 10개 캔들 동안 없던 EMA 9, 20, 100 모두를 넘어선 첫 종가. MA 200은 표시만 되고 쓰이지 않습니다. 마감된 캔들 기준.'),
  ('STRAT_EMASTACK_DESC_4H','zh','4h：在 EMA 20 与收盘价均位于 EMA 100 之外时回调至 EMA 20，或在连续 10 根K线未收于 EMA 9、20、100 之外后首次收于其外。MA 200 仅作显示，不参与判断。基于已收盘K线。'),
  ('STRAT_EMASTACK_DESC_4H','ru','На 4h: откат к EMA 20, пока EMA 20 и закрытие за EMA 100, или первое закрытие за EMA 9, 20 и 100 после 10 свечей без такого закрытия. MA 200 только отображается и не используется. Закрытые свечи.'),
  ('STRAT_EMASTACK_BUY_4H','en','First close above EMA 9, 20 and 100 after 10 candles that were not: 9 {ema9}, 20 {ema20}, 100 {ema100}.'),
  ('STRAT_EMASTACK_BUY_4H','ko','10개 캔들 동안 없던 EMA 9, 20, 100 모두 위의 첫 마감: 9 {ema9}, 20 {ema20}, 100 {ema100}.'),
  ('STRAT_EMASTACK_BUY_4H','zh','在连续 10 根K线未收于 EMA 9、20、100 之上后首次收于其上：9 {ema9}，20 {ema20}，100 {ema100}。'),
  ('STRAT_EMASTACK_BUY_4H','ru','Первое закрытие выше EMA 9, 20 и 100 после 10 свечей без такого закрытия: 9 {ema9}, 20 {ema20}, 100 {ema100}.'),
  ('STRAT_EMASTACK_SELL_4H','en','First close below EMA 9, 20 and 100 after 10 candles that were not: 9 {ema9}, 20 {ema20}, 100 {ema100}.'),
  ('STRAT_EMASTACK_SELL_4H','ko','10개 캔들 동안 없던 EMA 9, 20, 100 모두 아래의 첫 마감: 9 {ema9}, 20 {ema20}, 100 {ema100}.'),
  ('STRAT_EMASTACK_SELL_4H','zh','在连续 10 根K线未收于 EMA 9、20、100 之下后首次收于其下：9 {ema9}，20 {ema20}，100 {ema100}。'),
  ('STRAT_EMASTACK_SELL_4H','ru','Первое закрытие ниже EMA 9, 20 и 100 после 10 свечей без такого закрытия: 9 {ema9}, 20 {ema20}, 100 {ema100}.'),
  ('STRAT_EMASTACK_BUY_PULLBACK_4H','en','Uptrend (EMA 20 above EMA 100) pullback to the EMA 20; closed back above it ({ema20}) and above the last candle''s high.'),
  ('STRAT_EMASTACK_BUY_PULLBACK_4H','ko','상승 추세(EMA 20이 EMA 100 위)에서 EMA 20까지 되돌림; 그 위({ema20})와 직전 캔들 고가 위에서 다시 마감.'),
  ('STRAT_EMASTACK_BUY_PULLBACK_4H','zh','上升趋势（EMA 20 高于 EMA 100）回调至 EMA 20；重新收于其上方（{ema20}）并高于上一根K线高点。'),
  ('STRAT_EMASTACK_BUY_PULLBACK_4H','ru','Откат в восходящем тренде (EMA 20 выше EMA 100) к EMA 20; закрытие снова выше неё ({ema20}) и выше максимума прошлой свечи.'),
  ('STRAT_EMASTACK_SELL_PULLBACK_4H','en','Downtrend (EMA 20 below EMA 100) pullback to the EMA 20; closed back below it ({ema20}) and below the last candle''s low.'),
  ('STRAT_EMASTACK_SELL_PULLBACK_4H','ko','하락 추세(EMA 20이 EMA 100 아래)에서 EMA 20까지 되돌림; 그 아래({ema20})와 직전 캔들 저가 아래에서 다시 마감.'),
  ('STRAT_EMASTACK_SELL_PULLBACK_4H','zh','下降趋势（EMA 20 低于 EMA 100）回调至 EMA 20；重新收于其下方（{ema20}）并低于上一根K线低点。'),
  ('STRAT_EMASTACK_SELL_PULLBACK_4H','ru','Откат в нисходящем тренде (EMA 20 ниже EMA 100) к EMA 20; закрытие снова ниже неё ({ema20}) и ниже минимума прошлой свечи.'),
  ('STRAT_EMASTACK_WAIT_4H','en','No pullback to the EMA 20 has resumed the trend, and no fresh close beyond EMA 9, 20 and 100.'),
  ('STRAT_EMASTACK_WAIT_4H','ko','추세를 다시 이어간 EMA 20 되돌림이 없고, EMA 9, 20, 100 모두를 넘어선 새 종가도 없음.'),
  ('STRAT_EMASTACK_WAIT_4H','zh','没有回调至 EMA 20 后恢复趋势，也没有新的收盘越过 EMA 9、20、100。'),
  ('STRAT_EMASTACK_WAIT_4H','ru','Нет отката к EMA 20 с возобновлением тренда и нет нового закрытия за EMA 9, 20 и 100.'),
  ('STRAT_EMASTACK_WAIT_BULL_4H','en','The EMA 20 and the close are above the EMA 100. A Buy needs a pullback to the EMA 20, or a fresh close above EMA 9, 20 and 100.'),
  ('STRAT_EMASTACK_WAIT_BULL_4H','ko','EMA 20과 종가가 EMA 100 위에 있습니다. 매수 신호는 EMA 20까지의 되돌림, 또는 EMA 9, 20, 100 모두 위에서의 새로운 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BULL_4H','zh','EMA 20 与收盘价均高于 EMA 100。买入信号需要回调至 EMA 20，或新收盘于 EMA 9、20、100 之上。'),
  ('STRAT_EMASTACK_WAIT_BULL_4H','ru','EMA 20 и закрытие выше EMA 100. Для покупки нужен откат к EMA 20 или новое закрытие выше EMA 9, 20 и 100.'),
  ('STRAT_EMASTACK_WAIT_BEAR_4H','en','The EMA 20 and the close are below the EMA 100. A Sell needs a bounce to the EMA 20, or a fresh close below EMA 9, 20 and 100.'),
  ('STRAT_EMASTACK_WAIT_BEAR_4H','ko','EMA 20과 종가가 EMA 100 아래에 있습니다. 매도 신호는 EMA 20까지의 반등, 또는 EMA 9, 20, 100 모두 아래에서의 새로운 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BEAR_4H','zh','EMA 20 与收盘价均低于 EMA 100。卖出信号需要反弹至 EMA 20，或新收盘于 EMA 9、20、100 之下。'),
  ('STRAT_EMASTACK_WAIT_BEAR_4H','ru','EMA 20 и закрытие ниже EMA 100. Для продажи нужен отскок к EMA 20 или новое закрытие ниже EMA 9, 20 и 100.'),
  ('STRAT_EMASTACK_WAIT_MIXED_4H','en','The EMA 20, the EMA 100 and the close do not agree, so there is no clear trend right now.'),
  ('STRAT_EMASTACK_WAIT_MIXED_4H','ko','EMA 20, EMA 100과 종가가 서로 맞지 않아 지금은 뚜렷한 추세가 없습니다.'),
  ('STRAT_EMASTACK_WAIT_MIXED_4H','zh','EMA 20、EMA 100 与收盘价方向不一致，目前没有明确的趋势。'),
  ('STRAT_EMASTACK_WAIT_MIXED_4H','ru','EMA 20, EMA 100 и закрытие не согласуются, поэтому чёткого тренда сейчас нет.'),
  ('STRAT_EMASTACK_STILL_BULL_4H','en','The EMA 20 and the close are still above the EMA 100.'),
  ('STRAT_EMASTACK_STILL_BULL_4H','ko','EMA 20과 종가가 여전히 EMA 100 위에 있습니다.'),
  ('STRAT_EMASTACK_STILL_BULL_4H','zh','EMA 20 与收盘价仍高于 EMA 100。'),
  ('STRAT_EMASTACK_STILL_BULL_4H','ru','EMA 20 и закрытие всё ещё выше EMA 100.'),
  ('STRAT_EMASTACK_STILL_BEAR_4H','en','The EMA 20 and the close are still below the EMA 100.'),
  ('STRAT_EMASTACK_STILL_BEAR_4H','ko','EMA 20과 종가가 여전히 EMA 100 아래에 있습니다.'),
  ('STRAT_EMASTACK_STILL_BEAR_4H','zh','EMA 20 与收盘价仍低于 EMA 100。'),
  ('STRAT_EMASTACK_STILL_BEAR_4H','ru','EMA 20 и закрытие всё ещё ниже EMA 100.'),
  ('STRAT_OV_MA','en','MA {n}'),
  ('STRAT_OV_MA','ko','MA {n}'),
  ('STRAT_OV_MA','zh','MA {n}'),
  ('STRAT_OV_MA','ru','MA {n}')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
