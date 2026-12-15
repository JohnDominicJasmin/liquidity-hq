# Batch release notes, December 2026 (DRAFT for the owner)

What customers get when this batch goes live. Everything below is merged into `dev` and checked. Where it changes a screen, the owner has seen it on the picture pages (4 to 13) and approved it.
Covers everything since the last release, `v2026.12.11`. The public version of these lines is the `/changelog` entry in the same pull request, in five languages.

Nothing here is deployed. The release itself (merge to `main`, production deploy, wording rows on the production database) waits for the owner's go.

## What changes for customers

| Area | What they see |
|---|---|
| Arena chart | Buy and sell markers sit at the price where the signal fired. While a signal is still forming, a hollow marker shows on the live candle; it turns solid at the close or goes away. |
| Arena | The signal checklist is a table: Check, Reading, Verdict, and how many checks agree. Says why a read cannot run. "Run again" when settings changed, "Update now" when a newer version is ready. The confidence figure and the on-chain card say they are the AI's own estimate. The EMA strategies draw on weekly and monthly charts. |
| Alerts | Price alerts say when they cannot reach you, warn before a price the market already passed, can be edited in place, and a fired alert stays so it can be set again. Push follows the signed-in account and speaks its language. |
| Journal | Deleting a trade or a hypothesis asks first; the deletes that had no question can be undone. Opens on History. The log form says what is wrong. Too few trades offers a next step. |
| Sign-up and sign-in | Password sign-up asks for the email only. The sign-in wall keeps the coin and timeframe and returns to the page. A stuck security check points to Continue with Google. The reset-link screen can send again. The page language is saved at first sign-in. The welcome email goes only to an address the customer confirmed. Research no longer shows "sign in" to a signed-in visitor while the page loads. |
| Account in Settings | Cancel the subscription: asks first, access stays until the paid period ends, can be undone. Delete the account: a clear question that says what goes. Download everything we hold as one file. |
| Billing notices | A failed renewal and an ended trial are each said once at the top of the page, with the way to fix it. The trial-ending email lists only what opens today. |
| Upgrade | After paying, a "Welcome to Pro" screen shows what was just unlocked, and the payment is drawn as a receipt. A Pro account sees only its confirmation. A late payment is not offered again and the page offers support. |
| Learning and help | One page per glossary term. Help, FAQ and About link the pages they name. The Arena and the Correlation Heatmap explain how to read them, with a short FAQ. Report a problem opens with the topic chosen. |
| Look and feel | One plain style across News, Hours, Calculator, Funding, Markets, Briefing, Liquidation map, Correlation and Research. No decorative dots or symbols. The error and offline screens and the empty News page have a small drawing. On phones Ask AI is the sixth tab, with no floating button, and the calendar time stays on one line. The Funding page fits a phone. Dashboard panels have even margins. Landing page: plain headings, real facts in the hero, 44 px tap areas. |
| Data | The Briefing says when positioning data is not in yet. China's 2027 holiday dates from the State Council notice. Coins without a live feed refresh their price every minute. The Korean footer line on Disclaimer, Privacy and Terms is in Korean. |

## Before this goes live (PM)

| Item | Detail |
|---|---|
| In-app cancel needs the Whop API key on production | Cancel in Settings only works where `WHOP_API_KEY` (with permission to cancel memberships) is set. Without it Settings keeps today's link to Whop, so the cancel lines above would not be true on production. Set it before the release deploy, or take the cancel line out of the changelog. |
| Change email in Settings | It is in dev (Settings, Account; a confirmation link goes to the new address; hidden for Google accounts) but was never on a picture. The owner decides: show it on a picture, or switch it off for this release. The changelog does not mention it. |
| Wording rows | The held label migrations on the apply list on #3208. |

## Not in this batch

| Item | Why |
|---|---|
| Switch to yearly | The code is on dev; its picture waits for the yearly checkout link on the dev site. The changelog does not mention it. |
| Small open pictures: "Get Pro" wording, liquidation history note, one reading look, a missing-figure gap | Going to the owner as one last small page. |

## What the owner decides

| Decision | Who |
|---|---|
| Go for the release: merge to `main` and the production deploy | Owner |
| Change email: show it or switch it off | Owner |
| Everything else (wording rows on production, tag, the changelog date) | PM |

## Checks

Unit tests and builds ran green on every merged pull request, and QA shot the screens on the dev site. Not everything after the last round was shot again. The full test run on staging, including the browser suite, comes before the release, not after: nothing goes to `main` until it is green on the release pull request.
