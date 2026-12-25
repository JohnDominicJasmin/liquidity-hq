# RSI reversal markers, before and after #3588 (QA, 25 Dec 2026)

Same candles, same functions, only the clear-divergence filter differs. Real public Binance spot candles (last 499 closed bars of each chart, read 25 Dec 2026 around 10:00 UTC), computed with the app's own `detectRSIDivergence` (before: every marker the chart drew) and `clearDivergences` (after: the markers #3588 keeps). Script: `t16-marker-count.mjs <path to a checkout of #3588 570fa3427>`.

| Coin | Timeframe | Before | After |
|---|---|---|---|
| BTC | 15m | 10 | 3 |
| BTC | 1h | 8 | 3 |
| BTC | 4h | 13 | 4 |
| ETH | 15m | 5 | 1 |
| ETH | 1h | 12 | 5 |
| ETH | 4h | 8 | 2 |
| SOL | 15m | 11 | 5 |
| SOL | 1h | 5 | 2 |
| SOL | 4h | 9 | 4 |
| **All nine charts** | | **81** | **29** (36 percent kept, 64 percent removed) |

Last 300 candles of each chart only (about what a chart shows): 46 before, 18 after.

Limits: this counts markers; it does not say which of the 29 are "good" ones (that is a judgement, and #3588 says so: "fewer markers, not more accurate ones"). The runner's synthetic candles are smooth and carry only 2 to 4 markers per chart, so the picture runs cannot show the difference; the numbers above are from real candles instead.
