-- NOT YET APPLIED TO ANY DATABASE. Row 388 (PM 2 Jan 2027): the stricter-signals switch also covers the EMA strategy. DEV only: wdtjhrilakoitfcezxpx (lhq_dev_labels). The DEV file is applied first.
-- New keys only (the switch's label and tip, the line shown when another strategy is picked, and the EMA strategy's texts for the strict rule); the old keys stay untouched,
-- so this can go in before the deploy and live never describes a rule it does not have yet. en, ko, zh, ru. Upsert only, nothing to restore.
-- 32 rows. md5 of each value (key locale md5), for the read-back:
--   ARENA_STRICT_SWITCH_LABEL en cd8f5a5c97f0eb0168e6387288e13110
--   ARENA_STRICT_SWITCH_LABEL ko c4c8f716075cbe276519115e9f015517
--   ARENA_STRICT_SWITCH_LABEL zh d178486ec92772fda4aad9c56d22a190
--   ARENA_STRICT_SWITCH_LABEL ru dbba024accaa35d6184e8b804a418962
--   ARENA_STRICT_SWITCH_TIP en af79fb6e651beb48c313d18f8f81c398
--   ARENA_STRICT_SWITCH_TIP ko f429f2d02b94299c800c51ae86c69f9c
--   ARENA_STRICT_SWITCH_TIP zh f1918506244c3411e135d16aab2ac9a0
--   ARENA_STRICT_SWITCH_TIP ru 5fd172a64f3ca43e4c128933828fb6b7
--   ARENA_STRICT_SWITCH_OTHER_STRATEGY en c296f094c1850534d894a5d9a9740ea8
--   ARENA_STRICT_SWITCH_OTHER_STRATEGY ko 1d338f49ee1b2ab802d4eb8533533d3c
--   ARENA_STRICT_SWITCH_OTHER_STRATEGY zh 644df6e8f238aadedf18f103c2e4accb
--   ARENA_STRICT_SWITCH_OTHER_STRATEGY ru 9b781cb0929eded09e1d97069d3e16e1
--   STRAT_EMASTACK_BUY_STRICT en b86b064315be4d689ebbb3045df665cf
--   STRAT_EMASTACK_BUY_STRICT ko 8a27d60c8126d71f3cc060e5e07fcfd2
--   STRAT_EMASTACK_BUY_STRICT zh 9e31669a6de79f13ed0c300427e9af60
--   STRAT_EMASTACK_BUY_STRICT ru 1b2c8389897e58d5220eb75659b457c9
--   STRAT_EMASTACK_SELL_STRICT en 1ea97892a5b0294bdf514123f98b483a
--   STRAT_EMASTACK_SELL_STRICT ko ce0904c94006f632bcb72dea5abc501b
--   STRAT_EMASTACK_SELL_STRICT zh e51325ac81d246b6878a6bc50499a3dd
--   STRAT_EMASTACK_SELL_STRICT ru 00c6183a5249e90e8d528380c9873778
--   STRAT_EMASTACK_WAIT_STRICT en 2d6bf7a4c78902248968325522889fe9
--   STRAT_EMASTACK_WAIT_STRICT ko 6f2a06dfdb2909c1a672a5e3e079df10
--   STRAT_EMASTACK_WAIT_STRICT zh 90dff0d607d52076e70efef45dcd1792
--   STRAT_EMASTACK_WAIT_STRICT ru b54984050cdf2cbdfbe93414483a04cc
--   STRAT_EMASTACK_WAIT_BULL_STRICT en 32354d04b2b4265933c50291d7c99743
--   STRAT_EMASTACK_WAIT_BULL_STRICT ko 9da788d62fce9fd5e2d6c1103dd3294a
--   STRAT_EMASTACK_WAIT_BULL_STRICT zh 9d534baa189747589da089095fb5bf2d
--   STRAT_EMASTACK_WAIT_BULL_STRICT ru 715430aa2c465e7dfa5e6af5291a2bb4
--   STRAT_EMASTACK_WAIT_BEAR_STRICT en 17337139cb40ef0b3f0dd39a4c1d32a3
--   STRAT_EMASTACK_WAIT_BEAR_STRICT ko 873e00d6963d48e8075e6ace01ead108
--   STRAT_EMASTACK_WAIT_BEAR_STRICT zh b0f4a138956a6ef9952b7a17699e2f7f
--   STRAT_EMASTACK_WAIT_BEAR_STRICT ru 61814301328f399e3a125a0590604e22

insert into lhq_dev_labels (key, locale, value) values
  ('ARENA_STRICT_SWITCH_LABEL','en','Fewer, stricter EMA signals'),
  ('ARENA_STRICT_SWITCH_LABEL','ko','더 적고 엄격한 EMA 신호'),
  ('ARENA_STRICT_SWITCH_LABEL','zh','更少、更严格的 EMA 信号'),
  ('ARENA_STRICT_SWITCH_LABEL','ru','Сигналы EMA: меньше, но строже'),
  ('ARENA_STRICT_SWITCH_TIP','en','Changes the EMA ribbon and the EMA 9/20/50/100 + MA 200 strategy. Stricter: the close must also be beyond the EMA 50, with the EMA 9 beyond the EMA 20.'),
  ('ARENA_STRICT_SWITCH_TIP','ko','EMA 리본과 EMA 9/20/50/100 + MA 200 전략에 적용됩니다. 더 엄격함: 종가가 EMA 50도 넘어야 하고, EMA 9가 EMA 20을 넘어 있어야 합니다.'),
  ('ARENA_STRICT_SWITCH_TIP','zh','作用于 EMA 均线带和 EMA 9/20/50/100 + MA 200 策略。更严格：收盘还须越过 EMA 50，且 EMA 9 位于 EMA 20 之外。'),
  ('ARENA_STRICT_SWITCH_TIP','ru','Действует на EMA-ленту и стратегию EMA 9/20/50/100 + MA 200. Строже: закрытие должно быть и за EMA 50, а EMA 9 за EMA 20.'),
  ('ARENA_STRICT_SWITCH_OTHER_STRATEGY','en','The chart shows {strategy}. This switch changes only the EMA ribbon and the EMA strategy.'),
  ('ARENA_STRICT_SWITCH_OTHER_STRATEGY','ko','차트에 표시 중: {strategy}. 이 스위치는 EMA 리본과 EMA 전략에만 적용됩니다.'),
  ('ARENA_STRICT_SWITCH_OTHER_STRATEGY','zh','图表显示的是 {strategy}。此开关只作用于 EMA 均线带和 EMA 策略。'),
  ('ARENA_STRICT_SWITCH_OTHER_STRATEGY','ru','На графике: {strategy}. Переключатель меняет только EMA-ленту и стратегию EMA.'),
  ('STRAT_EMASTACK_BUY_STRICT','en','Closed above the EMA 9, the EMA 20 ({ema20}) and the EMA 50 ({ema50}), with the EMA 9 above the EMA 20.'),
  ('STRAT_EMASTACK_BUY_STRICT','ko','EMA 9, EMA 20({ema20}), EMA 50({ema50}) 위에서 마감했고, EMA 9가 EMA 20 위에 있습니다.'),
  ('STRAT_EMASTACK_BUY_STRICT','zh','收于 EMA 9、EMA 20（{ema20}）和 EMA 50（{ema50}）之上，且 EMA 9 在 EMA 20 之上。'),
  ('STRAT_EMASTACK_BUY_STRICT','ru','Закрытие выше EMA 9, EMA 20 ({ema20}) и EMA 50 ({ema50}), EMA 9 выше EMA 20.'),
  ('STRAT_EMASTACK_SELL_STRICT','en','Closed below the EMA 9, the EMA 20 ({ema20}) and the EMA 50 ({ema50}), with the EMA 9 below the EMA 20.'),
  ('STRAT_EMASTACK_SELL_STRICT','ko','EMA 9, EMA 20({ema20}), EMA 50({ema50}) 아래에서 마감했고, EMA 9가 EMA 20 아래에 있습니다.'),
  ('STRAT_EMASTACK_SELL_STRICT','zh','收于 EMA 9、EMA 20（{ema20}）和 EMA 50（{ema50}）之下，且 EMA 9 在 EMA 20 之下。'),
  ('STRAT_EMASTACK_SELL_STRICT','ru','Закрытие ниже EMA 9, EMA 20 ({ema20}) и EMA 50 ({ema50}), EMA 9 ниже EMA 20.'),
  ('STRAT_EMASTACK_WAIT_STRICT','en','Waiting for a close beyond the EMA 9, the EMA 20 and the EMA 50, with the EMA 9 on that side of the EMA 20.'),
  ('STRAT_EMASTACK_WAIT_STRICT','ko','EMA 9, EMA 20, EMA 50을 넘는 종가를 기다리는 중입니다. 이때 EMA 9는 EMA 20의 같은 쪽에 있어야 합니다.'),
  ('STRAT_EMASTACK_WAIT_STRICT','zh','等待收盘越过 EMA 9、EMA 20 和 EMA 50，且 EMA 9 在 EMA 20 的同一侧。'),
  ('STRAT_EMASTACK_WAIT_STRICT','ru','Ждём закрытия за EMA 9, EMA 20 и EMA 50, при EMA 9 с той же стороны от EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BULL_STRICT','en','EMA 20, 50, 100 and the MA 200 are in bullish order. A Buy needs a close above the EMA 9, the EMA 20 and the EMA 50, with the EMA 9 above the EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BULL_STRICT','ko','EMA 20, 50, 100과 MA 200이 상승 순서입니다. 매수 신호는 EMA 9가 EMA 20 위에 있는 상태에서 EMA 9, EMA 20, EMA 50 위의 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BULL_STRICT','zh','EMA 20、50、100 与 MA 200 呈多头排列。买入信号需要收于 EMA 9、EMA 20 和 EMA 50 之上，且 EMA 9 在 EMA 20 之上。'),
  ('STRAT_EMASTACK_WAIT_BULL_STRICT','ru','EMA 20, 50, 100 и MA 200 в бычьем порядке. Для покупки нужно закрытие выше EMA 9, EMA 20 и EMA 50 при EMA 9 выше EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BEAR_STRICT','en','EMA 20, 50, 100 and the MA 200 are in bearish order. A Sell needs a close below the EMA 9, the EMA 20 and the EMA 50, with the EMA 9 below the EMA 20.'),
  ('STRAT_EMASTACK_WAIT_BEAR_STRICT','ko','EMA 20, 50, 100과 MA 200이 하락 순서입니다. 매도 신호는 EMA 9가 EMA 20 아래에 있는 상태에서 EMA 9, EMA 20, EMA 50 아래의 마감이 필요합니다.'),
  ('STRAT_EMASTACK_WAIT_BEAR_STRICT','zh','EMA 20、50、100 与 MA 200 呈空头排列。卖出信号需要收于 EMA 9、EMA 20 和 EMA 50 之下，且 EMA 9 在 EMA 20 之下。'),
  ('STRAT_EMASTACK_WAIT_BEAR_STRICT','ru','EMA 20, 50, 100 и MA 200 в медвежьем порядке. Для продажи нужно закрытие ниже EMA 9, EMA 20 и EMA 50 при EMA 9 ниже EMA 20.')
on conflict (key, locale) do update set value = excluded.value, updated_at = now();
