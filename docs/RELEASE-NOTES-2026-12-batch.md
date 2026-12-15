# Batch release notes, December 2026 (DRAFT for the owner)

What customers get when this batch goes live. Everything below is merged into `dev`, checked, and, where it changes a screen, shown to the owner in the picture pages (4 to 13).
Covers everything since the last release, `v2026.12.11`. The public version of these lines is the `/changelog` entry in the same pull request, in five languages.

Nothing here is deployed. The release itself (merge to `main`, production deploy, wording rows on the production database) waits for the owner's go.

## What changes for customers

| Area | What they see |
|---|---|
| Arena chart | Buy and sell markers sit at the price where the signal fired. While a signal is still forming, a hollow marker shows on the live candle; it turns solid at the close or goes away. |
| Arena | Says why a read cannot run. "Run again" when settings changed, "Update now" when a newer version is ready. The confidence figure and the on-chain card say they are the AI's own estimate. The EMA strategies draw on weekly and monthly charts. |
| Alerts | Price alerts say when they cannot reach you, warn before a price the market already passed, can be edited in place, and a fired alert stays so it can be set again. Push follows the signed-in account and speaks its language. |
| Journal | Deleting a trade or a hypothesis asks first; the deletes that had no question can be undone. Opens on History. The log form says what is wrong. Too few trades offers a next step. |
| Sign-up and sign-in | Password sign-up asks for the email only. The sign-in wall keeps the coin and timeframe and returns to the page. A stuck security check points to Continue with Google. The reset-link screen can send again. The page language is saved at first sign-in. |
| Billing | A Pro account sees only its confirmation on Upgrade. A late payment is not offered again. A payment is drawn as a receipt. The trial-ending email lists only what opens today. |
| Learning and help | One page per glossary term. Help, FAQ and About link the pages they name. The Arena and the Correlation Heatmap explain how to read them, with a short FAQ. Report a problem opens with the topic chosen. |
| Look and feel | One plain style across News, Hours, Calculator, Funding, Markets, Briefing, Liquidation map, Correlation and Research. No decorative dots or symbols. On phones Ask AI is the sixth tab, with no floating button. Calendar time on one line. Landing page: plain headings, real facts in the hero, 44 px tap areas. |
| Data | China's 2027 holiday dates from the State Council notice. Coins without a live feed refresh their price every minute. |

## Not in this batch

| Item | Why |
|---|---|
| Cancel, download and change email inside Settings | Not yet approved on pictures. |
| Switch to yearly (#2971) | Code is on dev; its picture waits for the yearly checkout link on the dev site. |
| Small open pictures: #3315 ("Get Pro" wording), #3309, #3312, #3306 | Going to the owner as one last small page. |

## What the owner decides

| Decision | Who |
|---|---|
| Go for the release: merge to `main` and the production deploy | Owner |
| Everything else (wording rows on production, tag, the changelog date) | PM, from the apply list on #3208 |

Add to the apply list on #3208: `20261215q` (three new keys).

## Checks done

Unit tests and builds run green on every merged pull request. The screens were shot on the dev site by QA; the phone and desktop fixes after the last round were not all re-shot. The dated China holiday check turned red on 15 December and was fixed with the published notice.
