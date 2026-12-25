# Strategy marks follow the picked strategy: before and after (QA, 25 Dec 2026)

BEFORE = dev (runner build, commit ff4f83a9c). AFTER = #3596 at 82c36f02a (runner build). Dark theme, signed in as the Pro test account on a throwaway database, synthetic candles (not market data). The yellow "E2E fixture" line is a test alert.

- btc-4h-*-0-auto: BTC 4h, no strategy picked ("Let the read choose"): the EMA ribbon's marks, as today, before and after.
- btc-1h-*-vwap_reclaim: VWAP reclaim picked. VWAP reclaim needs 1h or finer, so it is shown on BTC 1h (the runner does not offer it on 4h). BEFORE: the ribbon's Buy/Sell marks (16 of them) stay on the chart although VWAP reclaim is picked. AFTER: none; the chart holds only VWAP reclaim's own marks (3 past ones) and the call box says Wait.
- btc-4h-*-live-liq_sweep_mss: a strategy with a live mark (Liquidity sweep + structure shift on BTC 4h): BEFORE 19 ribbon marks plus 1 strategy mark; AFTER the one strategy mark only.
- btc-1h-*-range_bounce: Range bounce, the strategy with the most marks (6 past marks, close together): AFTER, a word is drawn only where it fits before the next mark.

The run lines (ribbon mark counts per picture) are in run 51778726265 (BEFORE) and 51778721839 (AFTER).
