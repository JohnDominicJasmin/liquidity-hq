# Batch release notes, December 2026 (DRAFT for the owner)

What customers get when this batch goes live. Everything below is merged into `dev` and checked. Where it changes a screen, the owner has seen it on the picture pages (4 to 16) and approved it.
Covers everything since 8 December: all of `qa` that is not in `main` (`main` is still the `v2026.12.11` hotfix). The public version of these lines is the `/changelog` entry in the same pull request, in five languages.

Nothing here is deployed. The release itself (merge to `main`, production deploy, wording rows on the production database) waits for the owner's go.

## What changes for customers

| Area | What they see |
|---|---|
| Arena chart | Buy and sell markers sit at the price where the signal fired. While a signal is still forming, a hollow marker shows on the live candle; it turns solid at the close or goes away. |
| Arena | The signal checklist is a table: Check, Reading, Verdict, and how many checks agree. Says why a read cannot run. "Run again" when settings changed, "Update now" when a newer version is ready. The confidence figure and the on-chain card say they are the AI's own estimate. The EMA strategies draw on weekly and monthly charts, and the EMA ribbon extends as older candles load. The chart draws every indicator your picked strategy uses. A question the AI did not answer goes back into the box with Try again, and a question sent before the chat opens is kept. |
| Alerts | Price alerts say when they cannot reach you, warn before a price the market already passed, can be edited in place, and a fired alert stays so it can be set again. Push follows the signed-in account and speaks its language. Disconnecting Telegram is one button that asks a clear question first, with Undo for six seconds. The Check Alerts Now button is gone; alerts check on their own. Tapping an alert notification opens the right page. Blocked notifications show the steps for the customer's own browser. At the alert limit the oldest alert can be replaced in one step. The Telegram bot has a command menu. |
| Journal | Deleting a trade or a hypothesis asks first; the deletes that had no question can be undone. Opens on History. The log form says what is wrong. Too few trades offers a next step. A trade with an unexpected result no longer breaks the Journal. |
| Setup and everyday tools | Setup keeps country, account size range and trading style, and the country starts as the browser's. The calculator's maintenance margin starts at the exchange's first-tier rate. Coin search finds names; Markets keeps search, sort and page. Calculators and half-written notes keep what was typed. The Scanner offers to show all setups when the strong-only list is empty. Live tracking, the economic calendar and Correlation say when they could not load, with Try again. A timeframe locked by the plan says why. You edit the watchlist right where it shows. |
| Sign-up and sign-in | Password sign-up asks for the email only. The sign-in wall keeps the coin and timeframe and returns to the page. A stuck security check points to Continue with Google. The reset-link screen can send again. The page language is saved at first sign-in. The welcome email goes only to an address the customer confirmed. Research no longer shows "sign in" to a signed-in visitor while the page loads. |
| Account in Settings | Cancel the subscription: asks first, access stays until the paid period ends, can be undone. Delete the account: a clear question that says what goes. Download everything we hold as one file. The sign-in email can be changed in Settings (a confirmation link goes to the new address). Monthly Pro can switch to Pro yearly, starting when the month ends. Settings shows the saved choices straight away after a reload. |
| Billing notices | A failed renewal and an ended trial are each said once at the top of the page, with the way to fix it. The trial-ending email lists only what opens today. |
| Upgrade | After paying, a "Welcome to Pro" screen shows what was just unlocked, and the payment is drawn as a receipt. A Pro account sees only its confirmation. A late payment is not offered again and the page offers support. |
| Learning and help | One page per glossary term. Help, FAQ and About link the pages they name. The Arena and the Correlation Heatmap explain how to read them, with a short FAQ. Report a problem opens with the topic chosen. |
| Look and feel | One plain style across News, Hours, Calculator, Funding, Markets, Briefing, Liquidation map, Correlation and Research. No decorative dots or symbols. The error and offline screens and the empty News page have a small drawing. On phones Ask AI is the sixth tab, with no floating button, and the calendar time stays on one line. The Funding page fits a phone. Dashboard panels have even margins. Landing page: plain headings, real facts in the hero, 44 px tap areas. |
| Data | Liquidation levels are kept per coin, so numbers from different coins never mix. Market grades say "Partial read" when an input was not read. The Briefing's macro figures carry their date and age. Funding rates show for FET, BONK and PEPE. Playbook plays are worded as ideas traders use, not as promises. A reading that has not arrived shows a gap, not a figure, and the Funding 7-day chart fits its data. Scanner and Markets show how old their figures are. The liquidation cluster table says when its 24-hour history is incomplete. The Briefing says when positioning data is not in yet. China's 2027 holiday dates from the State Council notice. Coins without a live feed refresh their price every minute. The Korean footer line on Disclaimer, Privacy and Terms is in Korean. |

## Before and after the deploy (PM)

| Item | Detail |
|---|---|
| After the deploy: confirm in-app cancel | `WHOP_API_KEY` is already set on production (created 8 December, with permission to cancel memberships). After the deploy PM confirms the cancel on the live site with a test membership. |
| Wording rows | The held label migrations on the apply list on #3208. |

## Not in this batch

| Item | Why |
|---|---|
| Small open pictures that are not yet approved | They go to the owner as one last small page. |

## What the owner decides

| Decision | Who |
|---|---|
| Go for the release: merge to `main` and the production deploy | Owner |
| Everything else (wording rows on production, tag, the changelog date) | PM |

## Checks

Unit tests and builds ran green on every merged pull request, and QA shot the screens on the dev site. Not everything after the last round was shot again. The full test run on staging, including the browser suite, comes before the release, not after: nothing goes to `main` until it is green on the release pull request.
