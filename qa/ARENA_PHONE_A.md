# Arena Phone A (below 641 px): the contract the spec tests

Source: the owner's parts list (Parts.dc.html, column "Phone A"), PM 2026-12-21. Every part of today's Arena stays; Phone A only MOVES parts. Spec: `qa/e2e/arena-phone-tabs.spec.ts` (written before the build; it is red on a build without the phone tabs, and it is pinned onto the Phone A PR, not into `dev` ahead of it). Desktop (641 px and up) is unchanged and measured against the build before Phone A (`qa/tools/arena-1280-diff.mjs`).

## What the build must expose (so a part is found by name, not by its words)
Each part's root element carries `data-arena-part="<id>"`. Tabs: `role="tablist"` with four `role="tab"` buttons carrying `data-arena-tab="ai-read|signals|market|history"` in that order; the open tab's panel is the one visible `role="tabpanel"`; the panels of the other tabs are hidden (not rendered or `hidden`). Strategy options are buttons `[data-arena-strategy="<key>"]` inside the strategy picker, the chosen one `aria-pressed="true"`. The chart part carries `data-strategy="<key of the chosen strategy>"`. Existing test ids stay (`tradfi-note`, `arena-sound-prompt`, `read-price-moved`, `arena-more-details`).

## Where each part sits (360, 390 and 430 px wide, light and dark, Pro account unless the row says otherwise)
| id | part | place |
|---|---|---|
| `title-howto` | Page title and "How this page works" | Top, above the coin bar |
| `first-visit-hint` | First-visit hint box | Top, shown once (gone on the next visit) |
| `coin-picker` | Coin picker and watchlist (search, categories) | Coin bar |
| `coin-grade` | Coin health grade | Coin bar |
| `coin-alert-bell` | Alert bell for this coin | Coin bar |
| `tradfi-note` (test id) | Stocks and forex note | Under the coin bar, only for a stock or forex coin |
| `chart-controls` | Timeframes, Liq, Indicators | Directly above the chart |
| `chart` | Chart with entry, stop, target and Liq bands | Top (first block under the coin bar and its controls) |
| `signin-notice` | Sign-in notice for visitors | Under the chart, visitors only |
| `ema-strict` | Stricter EMA signals switch | Under the chart |
| `strategy-picker` | Strategy picker | A row under the chart (not in a tab) |
| `chart-layers` | Chart layers (levels, liquidations, EMA, RSI) | A Layers button next to the strategy row |
| `strategy-vs-market` | Strategy vs market line | Under the strategy row |
| `read-buttons` | Quick read, Deep read, Set alert | AI read tab |
| `read-counts` | Daily read counts | AI read tab |
| `price-alert-form` | Price alert form | AI read tab |
| `read-result` | Read result: signal, plan, reasons, More details | AI read tab (after a read) |
| `htf-move-note` (`read-price-moved`) | Higher-timeframe move note | Inside the read result |
| `sound-question` (`arena-sound-prompt`) | Sound question, first visit | AI read tab, once |
| `ema-ribbon` | EMA ribbon card and timeframe agreement | Signals tab |
| `confluence` | Confluence score (locked card on Free) | Signals tab |
| `market-snapshot` | VWAP, open interest, funding | Market tab |
| `pullback-warning` | Pullback warning | Market tab (when shown) |
| `liq-feed` | Liquidation feed | Market tab |
| `session-history` | Session history and Undo | History tab |
| `how-to-read` | How to read the Arena | History tab, at the end |
| (popup) | Pro upgrade popup | Unchanged |

## What the spec asserts
- **P1 parts in place:** every part above is present and in its place at 360, 390 and 430, light and dark; the four tabs are in order; opening a tab shows exactly its parts and hides the other tabs' parts; the non-tab parts keep their top-to-bottom order (title, coin bar, controls, chart, under-chart, strategy row, strategy line, tabs). The first-visit hint shows once. A visitor sees the sign-in notice under the chart; a signed-in account does not.
- **P2 the chart never scrolls off:** switching tabs and switching strategy leaves the chart where it was (top within 1 px, page scroll within 2 px) and at least 60 % of it in the viewport; a page scrolled down a little does not jump when a tab changes.
- **P3 no sideways scroll:** at every width, theme and tab, `scrollWidth <= innerWidth`.
- **P4 layout shift:** loading the page and then going through every tab and three strategies adds at most 0.1 of layout shift in total (the owner's rule for the Arena, #cls-arena-gate).
- **P5 the chosen strategy is live everywhere:** after choosing another strategy, the picker shows it chosen, the chart part says so, a Quick read request carries it (the AI route is stubbed, nothing is billed) and Set alert sends it.
- **P6 desktop unchanged:** at 1280 the fingerprint (rectangles of the Arena's named blocks, light and dark) and the screenshot equal the build before Phone A. The spec prints `[ARENA1280]` lines and attaches the screenshots; `qa/tools/arena-1280-diff.mjs` compares a base run with a Phone A run (same stubbed market data on both).

Not covered: how the tabs look (PM's visual pass at 390, light and dark, on a deployed build), and the read's content (AI is never called).
