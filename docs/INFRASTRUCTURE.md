# LiquidityHQ — Infrastructure & Operations

This file exists because the codebase alone doesn't tell the whole story. `docs/ARCHITECTURE.md` documents what's *in* the repo; this file documents what runs *around* it — external services, scheduled jobs, API accounts, and hosting that a `grep` across the codebase cannot find. Several routes in this app (`api/telegram/alert`, `api/macro-alert`, `api/signals/track`, `api/alert-outcomes/resolve`) are written to run on a schedule but contain zero code that schedules them — the scheduler lives entirely outside the repo, on cron-job.org or n8n. Anyone (including an AI assistant) reading only the source code will wrongly conclude these routes are dead. They are not. Check this file first.

**Keep this file honest:** any time a new external cron job, API key, or hosted service is added for this project, add it here in the same pass. A stale version of this file is worse than no file — it actively misleads.

---

## 1. Hosting — Render

Five services, one Render account, org workspace shared with unrelated projects (`n8n workflows` is also used by other automations, not exclusive to LHQ).

**Four branches, four LHQ services, and since 2026-08-07 the hostname finally
tells you the branch** — `dev`, `qa`, `staging` and `main` each have their own.
This table said the opposite until 2026-08-08: it claimed `staging` was "a
release-candidate branch with no environment of its own" and called
`liquidity-hq-qa` "the QA test environment". Both were true for about six hours
on 2026-08-07 and were corrected in `render.yaml` the same day but not here — so
this table, which is where people actually look, kept asserting it. QA wrote a
doc from it on 2026-08-08 and put the wrong host in front of the test plan.
Anything created outside this repo has to be recorded in THIS table, not only in
`render.yaml`.

| Service | Render ID | Plan | Region | Branch | URL | Purpose |
|---|---|---|---|---|---|---|
| `liquidity-hq-prod` | `srv-d8aluf6l51nc73e1ijp0` | starter | Singapore | `main` | `liquidity-hq.onrender.com` | Production. `npm install; npm run build` → `npm start`. Health check path `/api/version` (set by the owner 2026-10-20 17:16 UTC; see "Health, monitoring and alerts" below). |
| `liquidity-hq-dev` | `srv-d8prs6po3t8c739aepdg` | free | Singapore | `dev` | `liquidity-hq-dev.onrender.com` | Dev integration. Free plan — spins down after inactivity, first request after idle is slow/can fail. Deployed by **PM/DevOps** only when a deployed check is genuinely needed (assigned 2026-09-07; ~500 build-hour/month cap). |
| `liquidity-hq-staging` | `srv-d9qskniju40c73brtqgg` | free | Singapore | `staging` | `liquidity-hq-staging.onrender.com` | **The environment QA tests and signs off on.** Created 2026-08-07 12:06. Serves the release candidate, so what QA tests IS the release rather than a branch dev keeps advancing. `autoDeploy: no` — **QA promotes `qa` → `staging` and deploys it** (both halves; see the promotion table below). Uses the **dev** Supabase project. Free plan, sleeps when idle. |
| `liquidity-hq-qa` | `srv-d9p42ke1egvs73f8car0` | free | Singapore | `qa` | `liquidity-hq-qa.onrender.com` | **Dev's integration site, not QA's.** Serves `qa`, which dev promotes into freely; it exists so dev can confirm a promotion before QA sees it. `autoDeploy: no` — dev promotes `dev` → `qa`, **QA triggers the deploy** and says so. Uses the **dev** Supabase project (free plan caps the account at 2 active projects, so neither non-prod service has one of its own). Free plan, sleeps when idle. |
| `n8n-workflows` | `srv-d6e4fkq4d50c73b8dpk0` | starter | Singapore | n/a (Docker image `n8nio/n8n:latest`) | `n8n-workflows-6ig6.onrender.com` | Self-hosted n8n instance, 5GB persistent disk. Shared across projects, not LHQ-exclusive. |

**All four LHQ services have `autoDeploy: no`. No service in this project auto-deploys.** Pushing to any branch deploys nothing; every deploy is triggered by a person (Render dashboard, or the `mcp__render__trigger_deploy` tool).

That applies to each hop, and the person differs:

| Promotion | Who promotes | Who deploys | Which service |
|---|---|---|---|
| `dev` → `qa` | dev | **QA**, and says so | `liquidity-hq-qa` |
| `qa` → `staging` | **QA** | **QA** | `liquidity-hq-staging` |
| `staging` → `main` | **PM/DevOps**, with the owner's approval for that release | **PM/DevOps**, with the owner's approval for that release. Never dev. | `liquidity-hq-prod` |
| (no promotion) | — | **PM/DevOps**, only when a deployed check is needed | `liquidity-hq-dev` |

**Updated 2026-10-21 to match `CLAUDE.md` ("Who DEPLOYS", "Who MERGES"), which is
the authority.** Until then this table said dev deploys `qa` and `staging` and QA
merges and deploys production. All three changed: on 2026-09-03 dev came under a
standing owner instruction to deploy no environment without the owner's go each
time; QA has deployed `qa` and `staging` since (QA has the Render tools too, so the
2026-08-10 premise that only dev could deploy was wrong); and on 2026-09-05 the
owner gave the `staging` → `main` merge and the production deploy to PM/DevOps.
The 2026-08-09 lesson still holds: a branch that moved while its service did not
serves old code under a new commit message, so whoever promotes says so and the
deploy follows at once, checked against `/api/version`.

Production is the exception that keeps the gate meaningful: PM/DevOps merges and
deploys it only with the owner's approval for that release, and only after QA's
sign-off. Dev deploys nothing, even if asked through GitHub.

**A promotion into `qa` or `staging` fires no CI at all**, and that is deliberate — `.github/workflows/ci.yml` lists `push` branches as `[dev, main]` only. Both promotions are fast-forward, so the commit landing is bit-identical to one already tested on `dev`, and re-running would bill a second full suite for the same tree. Do not read a quiet Actions tab after a promotion as a failure to run.

### Credentials with an expiry date

| Secret | Purpose | **Expires** |
|---|---|---|
| `RELEASE_PAT` | Lets `release-signals.yml` open the `staging` → `main` release PR | **2027-08-09** |

**Why a PAT rather than the built-in token.** GitHub does not trigger workflows
on events created by `GITHUB_TOKEN` — a deliberate loop-breaker. A release PR
opened by the bot therefore never fires `pull_request`, so `CI Gate` is **absent
rather than failing**, and `main` requires it. The PR sits unmergeable with
nothing red to explain why. Diagnosed on 2026-08-08 (issue #126) after a
promotion looked entirely successful and the checks never queued.

**What happens when it expires.** The release PR stops opening. The step **fails
rather than falling back** — `release-pr-failed` then opens an issue carrying the
release body it had already built, on a **different credential** (`github.token`)
so one expiry cannot silence the primary and the announcement together. That
separation is deliberate and load-bearing; see the comment on that job before
"tidying" the PAT up to a workflow-level `env:`.

Loud, and non-blocking: QA opens the PR by hand from that issue while the token is
rotated. But **the symptom is "the release PR did not appear", and this table is
the only place that connects that to a date.**

Fine-grained, scoped to this repository only: contents read, pull requests
read+write, issues read+write. Issues write is load-bearing — it is what lets the
fallback announce itself.

### The URL is fixed at creation and a rename cannot change it

**Render derives a service's hostname from its slug when the service is created, and renaming the service afterwards does not move the URL.** A renamed service keeps serving on its original hostname indefinitely.

This is recorded because acting on the opposite belief cost real time on 2026-08-07: `liquidity-hq-qa` was renamed rather than replaced, the rename was assumed to have moved the hostname with it, and `NEXT_PUBLIC_APP_URL` was pointed at a host that returned 404. The fix was a new service — `liquidity-hq-staging`, created 2026-08-07 12:06 — because that is the only way to get a different hostname.

So when a hostname and a service name disagree, **the hostname is the older fact.** Read the URL column of the table above, never the service name, and never infer either from the branch.

### Health, monitoring and alerts (recorded 2026-10-21)

- **Render health check (production):** `healthCheckPath` = `/api/version`, set by the owner on 2026-10-20 at 17:16 UTC and verified by PM via the Render API. Render stops routing to, and restarts, an instance that stops answering. Before that, Render only checked that the port accepted a connection.
- **Outside uptime alert:** the cron-job.org job `liquidity hq` (id 7680800, `GET https://liquidity-hq.com/` every 5 min, §2) notifies all of the owner's notification channels when the check fails twice in a row (~5-10 min down), when it recovers, when the job would be disabled, and when the TLS certificate expires within 7 days. Set by PM, owner-approved, 2026-10-21 09:43 UTC (#1594). **This is the check that catches a crash:** the out-of-memory abort of 2026-10-21 05:55 UTC never reached GlitchTip, because a crashed process cannot report itself.
- **Mail alerts depend on the mail sender (found 2026-12-23).** The data-source sweep, the AI spend and cap alerts, the usage check, the trial reminder and every customer mail go out through one sender. From 2026-09-15 it answered 401 on every send (row `brevo:smtp` in `lhq_api_health`), so all of them were lost for three months, the warning about the sender included, and the sweep recorded each lost mail as delivered. Since #3536: a refused alert mail is retried on the next run, the sender is never reported by mail, `/api/health` carries `alerting_ok` (`false` when the sender or the usage check has failed twice in a row), and the daily health workflow opens one generic GitHub issue (label `alerting-check`). The sign-up confirmation mail is a separate path (the auth provider's own) and was not affected. **Fixing the sender is an account step (key or allowed addresses) at the mail provider, the owner's login.**
- **GlitchTip is not used for uptime:** the free plan allows 1,000 events/month, and a 60-second monitor would use ~43,200, which would stop production error reporting.
- **Dependabot alerts:** switched on 2026-10-21 09:26 UTC at the owner's request (#1632). 59 open alerts at 09:55 UTC (`next` x17, 3 of them critical). PM files High and Critical ones on #1632. Secret scanning is a paid GitHub product and is off.
- **Node version:** Render builds use **Node 24.14.1**, Render's default; `NODE_VERSION` is **not pinned** (read from a build log, 2026-10-21; pinning is an env-var change, the owner's call).
- **The outbound IP is shared:** "Outbound IP ranges are shared across all services in the same region" (render.com/docs/static-outbound-ip-addresses). Every per-IP limit we depend on (Binance, Bybit, OKX, Hyperliquid) is shared with other Render customers. Dedicated outbound IPs are a paid option and are not taken (#1649).

`render.yaml` in this repo has **no cron job definitions** — Render's own Cron Jobs feature is not used anywhere for this project (it has no free tier, unlike the alternatives below).

---

## 2. External Scheduling — cron-job.org

Account: `console.cron-job.org` (external, separate login — not in this repo, not in Render, not discoverable by reading code). Login is the user's own; an AI assistant working on this repo has no visibility into this dashboard unless explicitly given the URL and asked to check it.

**Every job in this table that carries the `x-cron-secret` header targets `liquidity-hq.com`, and
no non-production service has a secret-bearing job — by decision, 2026-09-26: a production secret
must never be copied to `dev`, `qa` or `staging`.** That decision is minuted on the
**market-ingest** row below, and it applies to every secret-bearing row; for the others it is
otherwise inferable only from the hostname, which has now been re-derived twice.

**The practical consequence, because it has produced a false conclusion:** a `CRON_SECRET`-gated
route **cannot** be observed firing on `qa` or `staging` — not "has not fired yet", but *is never
called there*. On 2026-10-27 a seven-day search of `qa` logs for an ingest log line found nothing
and was read as a pending observation; the line can only ever appear in **production** logs. The two
rows below that do point at non-production hosts (`n8nreq`, `dev liquidity hq environment`) are
both **Inactive** and were unauthenticated keep-alive pings, so they are not exceptions to the rule
— they carried no secret to leak.

| Job name | Target | Schedule | Status | Auth | Purpose |
|---|---|---|---|---|---|
| `liquidity hq` | `https://liquidity-hq.com/` | every 5 min | **Active**, succeeding | none | Keep-alive and **uptime alert** for prod root (id 7680800). Since 2026-10-21 09:43 UTC it notifies the owner on 2 failures in a row, on recovery, before auto-disable, and on TLS expiry within 7 days (#1594). |
| `LiquidityHQ` | `https://liquidity-hq.com/api/telegram/alert` | every 5 min (`*/5 * * * *`, tz UTC) | **Active**, succeeding | `x-cron-secret` header (the route answers 401 without it; checked 2026-12-23, the old cell said none) | The actual Telegram/Web Push alert scanner — RSI, EMA crosses, whale trades, OI spikes, news, fear/greed. See `docs/ARCHITECTURE.md` §7. |
| `LiquidityHQ - macro-alert` | `https://liquidity-hq.com/api/macro-alert` | every 5 min (`*/5 * * * *`, tz UTC) | **Active**, confirmed succeeding (200 OK, first tick 2026-07-19 6:25 PM) | `x-cron-secret` header (the route answers 401 without it; checked 2026-12-23, the old cell said none) | Economic-calendar event alerts (FOMC/NFP/CPI/etc). Wired 2026-07-19 — see §8, was previously the confirmed gap. |
| `LiquidityHQ - signals/track` | `https://liquidity-hq.com/api/signals/track` | every 15 min (`*/15 * * * *`, tz UTC) | **SWITCHED OFF ON PURPOSE on 2026-12-21** (PM, with the hidden Live Tracking page; its last heartbeat row is 2026-12-21 09:18 UTC, `signals_s` in `/api/health` keeps growing). It is left out of the freshness check's ages line meanwhile. **To bring it back:** re-enable the job on cron-job.org, then restore `signal tracker $(mins "$SIGNALS")` in `AGES` in `.github/workflows/data-freshness.yml` and, to alarm on it, the two lines its comment describes (limit 3600). Originally: route confirmed live via direct curl (200 OK) 2026-07-19 | `x-cron-secret` header (the route answers 401 without it; checked 2026-12-23, the old cell said none) | Live EMA Ribbon signal detection + resolution (majors, 1h/4h) feeding `/live-tracking`. Wired 2026-07-19 — see §8, was previously the confirmed gap. |
| `LiquidityHQ - strategies/track` | `https://liquidity-hq.com/api/strategies/track` | every 15 min (`*/15 * * * *`, tz UTC) | **Active** (named in the route's own comment; this row was missing from the table until 2026-12-24, and the row in the owner's account should be checked against it) | `x-cron-secret` header | The Arena strategy fire log: every strategy on every tracked coin and logged timeframe is evaluated on closed candles and a fresh buy or sell is written to `lhq_alert_fires` as `strat_<id>_<tf>`. Writes the health row `strategies-track` at every run (the age is `strategy_log_s` in `/api/health`). |
| `LiquidityHQ - jobs-watch` | `https://liquidity-hq.com/api/jobs-watch` | every 5 min (`*/5 * * * *`, tz UTC) | **NOT CREATED YET** (planned 2026-12-24: the owner's account; PM asks him once the route is live) | `x-cron-secret` header, **GET** | The job watch that keeps time. 200 when every job with a limit in `lib/scheduledJobs.json` (news, calendar, usage alarm, alert scan and the heartbeat jobs alike) shows life inside it, by the same ages `/api/health` reports; 503 with the names of the stale jobs, or when any one of those ages cannot be read; 401 without the secret. cron-job.org's own failure notification (two failures in a row, and recovery) reaches the owner without the app's email. A job with no run recorded yet counts as stale only once the server has been up longer than that job's own limit. Writes the health row `jobs-watch` at every run (`jobwatch_s` in `/api/health`); GitHub's freshness run watches that age, so the two watch each other. |
| `LiquidityHQ - trial reminder` | `https://liquidity-hq.com/api/trial-reminder` | daily 01:00 UTC (`0 1 * * *`, tz UTC; was 09:00 Asia/Manila, the same instant) | **Active**, created 2026-08-07; endpoint verified by direct curl the same day (no header → 401, wrong header → 401, real header → `200 {"ok":true,"sent":0}`) | `x-cron-secret` header | Emails anyone within 2 days of their 14-day trial expiring. Trial START was announced twice (welcome email + countdown banner) but the END was silent - this is the only notice that reaches a user who is not signed in. Route is `checkCronAuth`-gated and fails CLOSED, so without this job it silently never runs. |
| `n8nreq` | `https://n8n-workflows-6ig6.onrender.com` | (was recurring) | **Inactive** (disabled) | none | Old keep-alive ping for the n8n service. Last ran 2026-03-10. |
| `dev liquidity hq environment` | `https://liquidity-hq-dev.onrender.com/` | (was recurring) | **Inactive** (disabled), last run **failed** | none | Old keep-alive ping for dev (free-tier spin-down mitigation). Last ran 2026-07-01, failed. |
| **`LiquidityHQ - news ingest`** | `https://liquidity-hq.com/api/news/ingest` (**POST**) | every 1 min (`* * * * *`) | **Active** - verified 2026-08-01 against prod: newest `lhq_news` row 1.3 min old, and 11 of 12 feeds reported a fresh per-source health result 30 seconds prior. (This row previously read "Needs creating" long after the job existed.) | `x-cron-secret` header | Fetches the RSS feeds + Finnhub news once and writes new rows to `lhq_news`. Clients no longer poll for news at all; they subscribe to that table over Supabase Realtime (`components/NewsProvider.tsx`). Without this job the ticker only ever shows whatever was last ingested. |
| **`LiquidityHQ - market ingest`** | `https://liquidity-hq.com/api/market/ingest` (**POST**) | every 5 min (`*/5 * * * *`) | **Active** - created 2026-09-26 by cloning the news-ingest job, so the production secret header was copied inside the browser and never typed or read. **Verified against prod the same day:** `lhq_market_snapshot` went from empty to two rows (`bybit:account-ratio:1h`, `bybit:open-interest:1h:3`), written 18 s after the first 05:20:00Z run, and the routes stopped logging "no snapshot row yet - serving live". | `x-cron-secret` header | Refreshes the saved market data that visitors read instead of calling the exchange (#1404, #1412). It also keeps the Hyperliquid liquidation-band sweep warm on production (`hlSnapshot()`, not awaited, cannot fail the run; since 2026-12-24). Without it production keeps working but calls the exchange live every time (slower, more upstream calls). **`qa` has no such job, by decision (2026-09-26):** the saved-data protection matters for production under traffic, and a production secret must never be copied to `qa`. |
| **`LiquidityHQ - econ snapshot`** | `https://liquidity-hq.com/api/econ-calendar/ingest` (**POST**) | hourly (`0 * * * *`) | **Active** | `x-cron-secret` header | Two jobs. (1) Writes the economic calendar into `lhq_econ_snapshot` for push delivery - `/api/econ-calendar` itself stays live, since `/econ-calendar`, `EconCalendarWidget` and `api/macro-alert` read it directly. (2) **Runs the API-health alert sweep** (`lib/healthAlert.ts`) - emails the owner when a tracked dependency has failed 3 checks in a row, and again when it recovers. The sweep rides this job because it needs an hourly schedule and this is the only hourly cron; giving it its own route would have repeated `api/ops/spike-alert`, which was built 2026-07-25 and sat unwired for two weeks (it is wired now, via n8n — see §3). If this job is ever deleted or repointed, health alerting silently stops - the calendar snapshot going stale would be the visible symptom, the missing alerts would not be. |
| **`LiquidityHQ - alert history purge`** | `https://liquidity-hq.com/api/alert-fires/purge` (**POST**) | daily `0 4 * * *`, **tz UTC** | **Active since 2026-11-19** (job id 8898614, created by PM in the owner's browser by cloning `LiquidityHQ - liq purge`, so the secret header was copied, never typed or read; responses saved in job history) - added by #2585 (#1651). Check after the first run: the response is `{"deleted":N,"cutoff":"...","retainDays":90}` and the Render log has one `[alert-fires-purge]` line. | `x-cron-secret` header (**header only**: the route deletes, so `?secret=` is refused) | Keeps 90 days of `lhq_alert_fires` (PM decision 2026-11-18) and deletes older fires. Without it the table keeps every fire forever. The readers take the newest rows (Track Record 500, /ops accuracy up to 3,000). |
| **`LiquidityHQ - usage alarm`** | `https://liquidity-hq.com/api/usage-alarm` (**GET**) | daily, **tz UTC** | **Active since 2026-12-17** (created by PM in the owner's browser) | `x-cron-secret` header | Emails the owner (`SPIKE_ALERT_RECIPIENTS`) when the **database size** is at 80% or more of the plan's limit (500 MB, Free plan), or when the size cannot be read (once per streak). **No token** since 2026-12-23: see the usage-alarm section at the end of this file. Outgoing traffic is not measured. |
| **`LiquidityHQ - AI refund retry`** | `https://liquidity-hq.com/api/ai-refunds/retry` (**POST**) | hourly, **tz UTC** | **Active since 2026-12-17** (created by PM in the owner's browser) | `x-cron-secret` header | Retries the refund of an AI read that was charged and then failed, so the customer is never charged for our failure (OWNER-RULES 30). Must be POST. A call without the header answers 401. |

**EVERY SCHEDULED ROUTE IS LISTED, WITH ITS LIMIT, IN ONE FILE: `lib/scheduledJobs.json`** (added 2026-12-24). Each job has how often it runs, the age key `/api/health` reports (`data_age`, ages only, in seconds) and how old its last run may get before it counts as stopped (its schedule plus one missed run). `.github/workflows/data-freshness.yml` reads that file and opens ONE issue when a limit is passed or an age cannot be read; the strategy fire log, the outcome resolver, the AI refund retry and the trial reminder write a health row at every run, also when nothing was due, so a stopped scheduler is seen although the site answers. **THE 15 MINUTES IN THAT WORKFLOW ARE A REQUEST, NOT A CLOCK.** GitHub runs a `schedule` trigger when it has room: between 8 and 24 December 2026 it started this workflow 49 times, a median of 6 h 8 min apart and up to 20 h apart. A job with a 1-hour limit can therefore be down for most of a day before this run notices it; treat the workflow as the second net. A trigger that keeps time (a scheduler or an uptime monitor calling something that answers with an error when a job is stale) is a separate decision, tracked on #1413. A job switched off on purpose carries `hidden: true` and a `staleAfterS` of null (the signal tracker today): the workflow leaves it out of its ages line, because a figure that is always old hides a real one. `hidden` is only allowed where there is no limit, so a stopped job cannot go silent; remove the flag and give it a limit when the job is switched on again.

A route that checks the cron secret must be an entry in that file (a job, or `notScheduled` with a reason); jobs listed with no age key are not watched yet and say why. After any outage of the scheduler or of the site, check in the scheduler's dashboard that every job is switched on.

**Every cron-job.org job runs in UTC since 2026-11-19 (OWNER-RULES 27, worldwide).** PM switched all 11 active jobs from `Asia/Manila` in the owner's browser, keeping each run at the same instant: `LiquidityHQ - backup` daily 19:00 UTC (was 03:00 Manila), `LiquidityHQ - liq purge` daily 20:00 UTC (was 04:00), `LiquidityHQ - trial reminder` daily 01:00 UTC (was 09:00), the rest are interval jobs whose times do not depend on the zone. The two inactive jobs (`n8nreq`, `dev liquidity hq environment`) were left as they are. New jobs are created in UTC.

**`lhq_alert_fires` size: revisit retention at 100 MB** (PM, 2026-11-18, #1651). Measured 13 MB in a 32 MB database (2026-10). The 90-day purge above bounds it by time; if the table still reaches 100 MB, revisit the window, not the date.

**Both new jobs must be POST, not GET** - cron-job.org defaults to GET, and these
routes only export `POST`, so a GET returns 405 and the job will look "successful"
in some dashboards while never ingesting anything. Set the method explicitly and
confirm the response body is `{"ok":true,...}`.

**Target hostnames corrected in the rows themselves 2026-08-08.** Every active job
uses the custom domain `https://liquidity-hq.com`. Four rows previously said
`liquidity-hq.onrender.com` and carried a footnote saying "the rows above are
wrong" — the rows are now right and the footnote is gone, because a table nobody
can trust without reading a correction underneath it is worse than no table.
Note the asymmetry with §3: **cron-job.org jobs use `liquidity-hq.com`, the n8n
workflows use `liquidity-hq.onrender.com`.** Both resolve to prod. Copy whichever
the tool next to it already uses.

All active jobs above target **prod only** — re-verified 2026-08-08 by reading the
full job list in the dashboard (9 rows returned; the dashboard counter
independently reports 7 enabled + 2 disabled = 9, so nothing is hidden behind a
folder filter). `macro-alert` and `signals/track` were both verified working on
dev too via direct curl (`liquidity-hq-dev.onrender.com`, both `200 OK`,
`signals/track` genuinely logged a real signal) - the routes work fine there,
there's just no cron pointed at dev for them. Confirmed intentional with the user
2026-07-19: dev is staging, doesn't need production alert cadence. Don't re-flag
this as a gap.

**Nothing is scheduled against `liquidity-hq-qa.onrender.com` or
`liquidity-hq-staging.onrender.com`, in either tool.** Checked 2026-08-08 because
`CRON_SECRET` turned up set on qa (§4c) and the answer decided whether that was
cheap to remove or needed a dedicated bot first. It was cheap.

**`CRON_SECRET` IS set on prod, as of the security-audit fixes (`pendings/PENDING.md`: "Cron auth fail-closed, CRON_SECRET set, verified 200 on a live cron run").** This section previously said it was unset — stale, corrected 2026-07-25. `lib/cronAuth.ts`'s `checkCronAuth()` fails CLOSED with no secret configured, so every job in the table above must send a matching `x-cron-secret` header (or `?secret=` query param) or it 401s. Any NEW cron-job.org job or n8n workflow hitting a `checkCronAuth`-gated route needs this header from the start - it will not silently work unauthenticated the way the original jobs briefly did before the fail-closed change shipped.

**`api/macro-alert` and `api/signals/track` schedule gap — CLOSED 2026-07-19.** Both wired to cron-job.org (see rows above), matching `telegram/alert`'s existing pattern rather than adding a third scheduling tool. `signals/track`'s route has no Binance→Bybit failover on fetch failure (unlike `alert-outcomes/resolve`, which tries both concurrently) — a pre-existing code characteristic, not something this wiring pass touched; worth hardening later if Binance rate-limiting becomes a recurring problem for that route specifically.

---

## 2b. Production backups: runbook (written 2026-11-14 from the code; release-day P3)

Read from `app/api/backup/route.ts`, `lib/backupTables.ts` and `.github/workflows/backup-restore-test.yml` (and `scripts/restore-test/run.mjs`). **Nothing here has been run against production by the author; the "good response" examples below are what the code returns, with placeholders where a number depends on live data.** No secret values appear in this file or may be added to it (the repository is public).

**What it is.** `GET /api/backup` exports the 19 tables that cannot be recreated (payment records, user settings, alerts, research, labels, app config, admin users and audit log: `BACKUP_TABLES`) as one JSON file into a **private** Supabase Storage bucket. 16 tables that regenerate or are telemetry are deliberately excluded (`EXCLUDED_TABLES`; `alert_fires`, the largest at about 13 MB, is among them). It issues SELECT only. It protects against our own mistakes (a destructive migration, a bad delete, a dropped column), **not** against losing the Supabase account itself: the bucket is in the same vendor as the database.

### 1. Environment variables on the PROD service (names only)

| Name | State | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | already set | the prod project's URL |
| `SUPABASE_SERVICE_ROLE_KEY` | already set | the route reads and writes Storage with the prod service-role client, so the bucket must live in the **same project as this key** |
| `CRON_SECRET` | already set | the route is fail-closed without it (401) and accepts the **header only** (`x-cron-secret`); `?secret=` is refused because the route reads payment and customer rows |
| `BACKUP_BUCKET` | **new** | the NAME of the bucket (not a URL) |

**What `BACKUP_BUCKET` must be:** a bucket in the **production** Supabase project (`qdpwhnvmhqgzijuwopso`), created **private** (Storage, new bucket, "Public bucket" OFF). The route checks this on every run, not just at setup. Its refusal rules, in the order they apply:

| Condition | Result |
|---|---|
| no / wrong `x-cron-secret` | 401, nothing read |
| `mode` is not `count` or `export` | 400 |
| any table fails its count, its order key, or reads short (fewer rows than the count) or has duplicate keys | 500, `written:false`, `reason:"short_read"`; **no file is written** |
| `BACKUP_BUCKET` unset | 200, `written:false`, `reason:"BACKUP_BUCKET not set"`, with `bytes` and `sha256` (safe to deploy before the bucket exists) |
| bucket not found / unreadable | 502, `written:false`, `reason:"bucket unreadable: ..."` |
| **bucket is public** | **500, `written:false`, `reason:"REFUSED - bucket is public"`**: the payload is customer and payment data and `push_subscriptions` carries credentials |
| upload fails | 502, `written:false`, `reason:"upload failed: ..."` |

Files are named `backup-<UTC timestamp>.json`; an upload never overwrites an existing file (`upsert:false`).

### 2. The cron-job.org schedule entry

Add one job beside the others in §2:

| Field | Value |
|---|---|
| Job name | `LiquidityHQ - backup` |
| URL | `https://liquidity-hq.com/api/backup?mode=export` (production hostname only, like every secret-bearing job) |
| Method | **GET** (the route exports only GET) |
| Header | name `x-cron-secret`, value = the prod `CRON_SECRET` (never in the URL) |
| Frequency | **once a day**, off-peak (for example `30 19 * * *`, tz UTC like every job: OWNER-RULES 27) |

Why once a day: retention counts DAYS (see §5), so a burst of extra runs occupies one slot rather than ageing out good copies, but there is nothing to gain from more than one. **Timeouts:** Render closes a request after about 30 seconds and cron-job.org has its own per-request timeout (check the job's setting). Take the real duration from the first manual run (`finishedAt` minus `startedAt` in the response). With about 32 MB in the whole database and the largest table excluded it should be seconds; if it is ever close to 30 s, say so on #1413 before relying on the schedule. Enable the cron-job.org failure notification for this job, because the route fails loudly (500/502) and a silent schedule is how a backup stops existing.

### 3. The first run, by hand

Use the real secret from your own shell; do not paste it anywhere.

**Step 1: count (the default mode; reads nothing into memory, writes nothing).**

```
curl -s -H "x-cron-secret: $CRON_SECRET" "https://liquidity-hq.com/api/backup?mode=count"
```

A good response: HTTP 200, `"ok": true`, `"mode": "count"`, `"tables"` with **19 entries**, each `{ "table": "lhq_...", "rows": N, "expected": N, "ok": true }` (rows equal expected), `"totalRows"` their sum, `"excluded"` listing the 16 excluded table names, and **`"unclassified": []`** (a table in `lib/tables.ts` that is in neither list would appear here; it is empty as of this writing). Any `"ok": false` entry carries a `note` ("count failed", "orderBy ... rejected") and means the config or the database needs a look before exporting.

**Step 2: export, before the bucket exists (optional dry run).** With `BACKUP_BUCKET` unset, `?mode=export` reads everything and returns `"written": false, "reason": "BACKUP_BUCKET not set"` with `bytes` and `sha256`: proves the read and gives the real size without writing anywhere.

**Step 3: export for real** (after the bucket exists and `BACKUP_BUCKET` is set on the service):

```
curl -s -H "x-cron-secret: $CRON_SECRET" "https://liquidity-hq.com/api/backup?mode=export"
```

A good response: HTTP 200, `"ok": true`, all 19 `tables` entries with `rows` equal to `expected` and no `note`, **`"written": true`**, `"file": "backup-<timestamp>.json"`, `"bytes"` (record this number on #1413: it is the real dump size), `"sha256"`, `"keepDays": 14`, `"kept"` (1 on the first day), `"listed"` (1), **`"pruned": 0`**. Then confirm in Supabase Storage that the file is there and the bucket still says Private.

### 4. The restore drill (a backup nobody has restored is not a backup)

GitHub, Actions, **"Backup restore test"**, "Run workflow". It restores into a throwaway Postgres service container on the runner (no Supabase project, free CI), and the run log is public by design (it prints table names and integers only).

1. **Synthetic first (no secrets, no real data):** `synthetic = true` (the default). **It passed if:** the job is green, the step "Restore the synthetic dump (must PASS)" ends `RESTORE_TEST PASS`, and the control step prints `CONTROL_OK` (a repeated primary key must be rejected; `CONTROL_FAILED` means the uniqueness check cannot fail and the drill proves nothing). QA's proof that the log leaks nothing: grep the log for `SENTINEL`: **zero hits**; and a run with `leaky_control = true` MUST show one (otherwise the grep cannot be trusted).
2. **Real dump:** after step 3 above wrote a file, run with `synthetic = false`. This uses the GitHub Environment `backup-restore` (main branch only, the owner as required reviewer, so the owner approves the run). One-time setup of that Environment: secrets `BACKUP_S3_ACCESS_KEY_ID` and `BACKUP_S3_SECRET_ACCESS_KEY` (S3-compatible access keys for the prod project's Storage); variables `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_BUCKET`. **It passed if** the log shows `dump: backup-<timestamp>.json` (the newest file), then **19 lines of the form `<table>: expected N restored N OK`**, then `RESTORE_TEST PASS` and a green job. Any of `COUNT_MISMATCH`, `DUPLICATE_KEYS`, `RESTORE_TEST FAIL` or `RESTORE_TEST_FAILED <CODE>` (`NO_DUMP` = the bucket is empty or the variables point at the wrong bucket; `DOWNLOAD` = the keys cannot read it) is a failure. Leave Actions step debug logging OFF for this workflow (it could expose the Postgres container log in a public log).
3. **What the drill does not prove:** the typed schema. Five of the nineteen tables (`muted_alerts`, `price_alerts`, `hypotheses`, `hypothesis_evidence`, `app_config`) are defined in the repo only by a reconstruction made after they existed (`20260616a_define_five_tables_if_missing.sql`), so rows are restored as jsonb: it proves the dump is valid, every row loads, counts match and no primary key repeats. It does not prove a restore into the real column types.

### 4b. The server checks its own backup: `?mode=verify` (read only)

`GET /api/backup?mode=verify` with the same `x-cron-secret` header reads the NEWEST `backup-*.json` from the bucket and checks it (`lib/backupVerify.ts`). It writes nothing and returns no row: the answer holds table names, integers and fixed codes only. It passes (HTTP 200, `"ok": true`) only if all of these hold, and any failure is an error status (500, or 502 when the bucket or the download fails) so a scheduler shows the job red:

- there is a file, it is JSON of the expected shape, and `takenAt` is less than **36 hours** old (`too_old`, `bad_taken_at`);
- every table of `BACKUP_TABLES` is present as an array of objects (`TABLE_MISSING`, `NOT_AN_ARRAY`, `BAD_ROW`);
- each table's row count equals the count in the file's own **manifest** (`counts`, written by `mode=export` since this change): `COUNT_MISMATCH`; a file without a manifest answers `no_manifest` (every file written before the change: the first export after the deploy writes one, so run the export once before the first verify);
- no primary-key tuple repeats (`DUPLICATE_KEYS`).

A good answer lists one line per table: `{ "table", "rows", "manifest", "ok": true, "code": "OK" }`, plus `file`, `bytes`, `takenAt`, `ageHours`, `totalRows`. **What it does not prove:** that the rows fit the live column types (the temporary-table restore of the next step does), or that the file is readable by anyone but this server. It is the way production tests its own backup: no storage key, no GitHub Environment, no customer row outside Supabase and the server. Memory: the 4.3 MB file is parsed once and each table is released as it is checked.

### 5. Free-plan storage limits and retention

- **Size of one dump:** the whole database is about 32 MB (route header). The dump covers 19 of the 35 classified tables and leaves out `alert_fires` (about 13 MB), `ai_call_log` and the other large regenerating tables, so it is a few MB. **The exact figure is `bytes` in the first real export: record it on #1413.**
- **Limits to check against (vendor figures for the Supabase free plan, confirm in the project's Storage settings):** 1 GB of Storage in total and a 50 MB cap per uploaded file. One dump is far below the per-file cap; the cap would only matter if the database grew by an order of magnitude.
- **How many are kept:** `KEEP_DAYS = 14` in the route: the newest file for each of the last 14 UTC days is protected, and a file may only be deleted if it is also older than 7 days. Counting days (not files) means extra runs in one day cannot push good copies out. So at most about 14 files, a few MB each: tens of MB against the 1 GB, no action needed. The response's `kept`, `listed` and `pruned` fields show what retention did; `listTruncated: true` appears only if the bucket ever holds more than 100,000 objects (it should not).
- **Residual risk to state to the owner:** same vendor and same account as the database. A second destination (another provider or the owner's own storage) is the next step if the owner wants protection against losing the account.

## 2c. The liquidation collector (a process, not a cron job)

Liquidations are collected by the **production Node process itself** (`lib/liqCollector.ts`, started from `instrumentation.ts`), not by cron-job.org or n8n: they arrive over WebSocket and neither exchange has a history endpoint, so nothing scheduled could fetch them.

| | |
|---|---|
| Switch | `LIQ_COLLECTOR=1` on the **production** service only. Unset = nothing runs. Not set on dev, qa or staging (free plan: the service sleeps, so a collector there would write a few minutes a day and look healthy). |
| Writes | `lhq_liq_events`, service role, batches of up to 500 every 5 s, rows of at least $10K. |
| Health | `lhq_api_health` sources `liq:collect`, `liq:binance`, `liq:bybit`. |
| Known gap | A deploy or restart drops both sockets for the seconds it takes to reconnect; that window is not backfilled (no history exists to fetch). |
| Before the release that removes the browser insert | set the variable, deploy, then confirm `liq:collect` is ok and `max(ts)` moves. Only then apply `20261116g` (revokes the anonymous INSERT). Retention is the existing `/api/liq-events/purge`. |

## 2d. The exchange breaker survives a restart (#2571)

When an exchange rate-limits or bans the server, `lib/exchangeGuard.ts` stops calling it for a while. That stop is saved in `app_config` and read back at server start, so a deploy does not forget a ban (`lib/exchangeBreakerStore.ts`).

| | |
|---|---|
| Where | One `app_config` row per service: key `exchange_breaker:<env>`, where `<env>` is Render's `RENDER_SERVICE_NAME` (e.g. `liquidity-hq-qa`), else `NEXT_PUBLIC_SENTRY_ENV`, else `NEXT_PUBLIC_APP_ENV`, else `local`. Per service because dev, qa and staging share one database. Value: `{ binance: { openUntil, strikes, lastTripAt }, ... }` in epoch ms. |
| Limit | A saved stop never runs past 6 h from the moment it is read. Expired entries are ignored. |
| Stuck open by mistake | Set `EXCHANGE_BREAKER_IGNORE_SAVED=1` on the service and restart: the saved row is not read (the next trip overwrites it). Remove the variable afterwards. Or delete the row: `delete from <prefix>app_config where key = 'exchange_breaker:<env>';` then restart. |

## 3. Workflow Automation — n8n

Self-hosted, see §1. Login is separate from Render/Supabase/cron-job.org — another credential silo an assistant can't see into without being handed the URL.

Project: **Personal** → folder **`liquidityhq`**, on the n8n host in §1.

> The full admin deep link used to sit here, project and folder IDs included.
> Trimmed 2026-09-05: **this repo is public**, and a direct link into the
> workflow editor is a starting point rather than a maintainer's need — the
> host is already in §1 and anyone with a login reaches the folder by name in
> two clicks. Nothing operational is lost; the reconnaissance shortcut is.

| Workflow | Trigger | Action | Status |
|---|---|---|---|
| `LHQ - Resolve Alert Outcomes (hourly)` | Schedule Trigger, Custom Cron `0 0 * * * *` (top of every hour) | HTTP Request `GET https://liquidity-hq.onrender.com/api/alert-outcomes/resolve` | Published/active as of 2026-07-19. Resolves the 24h/48h alert-outcome windows for `lhq_alert_fires` (Tier 2 backlog item #10). |
| `LHQ - AI Spike Alert` | Schedule Trigger | HTTP Request `GET https://liquidity-hq.onrender.com/api/ops/spike-alert` | **Published**, confirmed 2026-08-08. **Emails** the owner (`SPIKE_ALERT_RECIPIENTS`, through the mail sender; the doc said Telegram until 2026-12-23) once today's xAI spend crosses 80% of `AI_GLOBAL_DAILY_MAX`. Closes the last open item in §8 — that entry claimed this route was "genuinely dead" for two weeks after it had been wired. |

**These are the only two LHQ workflows.** The instance holds 38 in total; the other
36 belong to unrelated projects (`avmoto-*`, Vapi, Proposal Tracker, Solar ROI,
demos) and are not LiquidityHQ's. Both LHQ workflows live in the folder linked
above and both target **prod**.

Scope of that check, stated so it is not over-read: the two LHQ workflows were
opened and their HTTP Request node URLs read directly. The other 36 were matched
by name and project only, not opened. A workflow in someone else's project could
in principle call an LHQ host without saying so in its name.

**Read the node URL from the DOM, not the canvas.** n8n truncates the node
subtitle to `GET: https://liquidity-hq.onre...` — and a **qa** URL truncates to a
near-identical string. Anyone eyeballing the canvas to confirm "it points at prod"
will confirm it either way.

Why n8n over a Render cron job or cron-job.org for this one: Render cron jobs have no free tier (cheapest is a paid `starter` plan); n8n was already running and paid for, so this added zero new billable infrastructure. cron-job.org was the other free option but n8n was chosen since it was already open in this session — no strong reason either way, could be moved to cron-job.org later for consistency with `telegram/alert`.

A local Claude Code **scheduled-tasks** entry (`mcp__scheduled-tasks`, `lhq-alert-outcomes-resolve`) briefly filled this gap as a stopgap before the n8n workflow was built. It has since been **deleted** — it depended on this machine's Claude Code instance staying alive, which is not a real production guarantee. Its prompt is preserved at `C:\Users\Dominic\.claude\scheduled-tasks\lhq-alert-outcomes-resolve\SKILL.md` if it's ever needed as a reference.

---

## 4. Database — Supabase

**The organization has 4 Supabase projects. LHQ deliberately uses TWO of them — one per deploy tier, not one real / one stale.**

> **Corrected 2026-07-20 (twice — see history below).** Confirmed directly by
> the app owner: the **`liquidity-hq-prod`** Supabase project is the
> **production** database (used by the `liquidity-hq-prod` Render service and
> local `.env.local`), and **`liquidity-hq-dev`** is the **deployed-dev**
> database (used by the `liquidity-hq-dev` Render service). Both
> are live and actively used — this is intentional isolation (dev testing can
> never touch prod data, since it's a separate physical project, not just a
> different table prefix), not a stale/decoy situation. (Project display names
> corrected 2026-08-01 below — this paragraph uses the current names; the
> owner's confirmation and the prod/dev mapping it established still stand.)
>
> History: a 2026-07-17 audit had this backwards (called the dev project "the
> real one", the prod project an "empty decoy"). A same-day 2026-07-20 fix
> over-corrected it, calling the dev project "stale/superseded" — also wrong.
> This version is the owner-confirmed final state.

| Project name | Region | Status | Used by LHQ? |
|---|---|---|---|
| **`liquidity-hq-prod`** | ap-northeast-2 | Active | **Yes — production only.** The `liquidity-hq-prod` Render service points here. Holds `lhq_*` (prod) tables. |
| **`liquidity-hq-dev`** | ap-northeast-1 | Active | **Yes — all dev.** Both the `liquidity-hq-dev` Render service AND local `.env.local` point here. Holds the parallel `lhq_dev_*` table set. |

**Refs are deliberately not listed here.** They are public by design — a
Supabase ref is the hostname in every `NEXT_PUBLIC_SUPABASE_URL`, so it ships in
the browser bundle and hiding it would achieve nothing. What is worth not
publishing is this file **telling a reader which ref is production**, on a page
that also documents that production has no backups. Read the ref off
`NEXT_PUBLIC_SUPABASE_URL` for the environment you are actually in — the Render
service's env vars, or `.env.local` locally. That is one lookup, it cannot go
stale, and it answers for the environment in front of you rather than for a
table someone edited months ago.

> **Corrected 2026-08-01:** the two rows above were named `LiquidityHq` and
> `Automations` — stale. Confirmed directly against the Supabase API
> (`list_projects`/`get_project`, not a guess): the projects behind these two
> refs are actually named `liquidity-hq-prod` and `liquidity-hq-dev` — same
> refs, same prod/dev mapping, only the display names were wrong. This is a
> genuine naming collision to watch for: the **Supabase projects** and the
> **Render services** now share the exact names `liquidity-hq-prod` /
> `liquidity-hq-dev`. When it matters which system you mean, say "Supabase
> project" or "Render service" — don't rely on the bare name. Identify
> Supabase unambiguously by ref — read from `NEXT_PUBLIC_SUPABASE_URL`, not from
> this file — and Render by service id, which is in the §1 table.
>
> **Corrected 2026-07-30:** the row above previously said local `.env.local`
> pointed at prod. It does not - verified by reading
> `NEXT_PUBLIC_SUPABASE_URL` in `.env.local`, which resolves to the **dev**
> project, with `NEXT_PUBLIC_APP_ENV=dev` so it uses the `lhq_dev_` prefix. Local development has never touched the prod database. Check the env
> file rather than this table if it matters - that is what made the old claim
> detectable.
| `MotoTracker` | `bseewwodijmuvpbqdgcc` | ap-northeast-2 | Inactive | No - unrelated project. |
| `Solar ROI tracker` | `trpubozqrgjllwyukfol` | ap-northeast-2 | Inactive | No - unrelated project. |

Table naming convention (enforced in code, see `docs/ARCHITECTURE.md` §8): always reference tables via `T.xxx` from `lib/tables.ts`, never a literal string. Note this only controls the `lhq_` vs `lhq_dev_` prefix *within* a project — it does NOT make dev and prod share one database; they are two separate Supabase projects entirely. Any new table needed by the deployed dev service must be created in the `liquidity-hq-dev` Supabase project, not `liquidity-hq-prod` — a "table not found in schema cache" error on the `liquidity-hq-dev` Render service after creating a table is often this, not a PostgREST cache lag.

---

## 4b. `NEXT_PUBLIC_APP_ENV` — a switch, not a label

**It has exactly two states: `dev`, and everything else. Anything that is not
the literal string `dev` selects production behaviour.**

```ts
// lib/tables.ts
const p = process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? 'lhq_dev_' : 'lhq_';
```

Same test in `app/api/lemonsqueezy/webhook/route.ts` (`!== 'dev'` means treat as
production), `lib/apiHealth.ts`, and `app/api/auth/ban-reason/route.ts`.

So setting it to a plausible-looking environment name — `qa`, `staging`,
`test`, `preview` — silently gives that deployment **production table names and
production webhook handling**. Nothing errors. It is a value that looks correct
and is not.

This is not hypothetical: the `liquidity-hq-qa` service was first created with
`NEXT_PUBLIC_APP_ENV=qa`, which pointed it at `lhq_*` tables. Corrected to `dev`
on 2026-08-05.

**Rule: any non-production deployment sets it to `dev`, whatever the service is
called.** It names the *data set*, not the environment. If a third value is ever
genuinely needed, change the comparisons in all four files first — a new value
without that is a silent switch to production.

It is a `NEXT_PUBLIC_*` variable, so it is **inlined at build time**. Changing it
requires a rebuild, not a restart.

### Consequence: the error tracker needs its own variable

Because `qa` must run with `NEXT_PUBLIC_APP_ENV=dev`, everything that reads that
variable as a *label* reports qa as dev. GlitchTip did exactly this — qa's errors
and dev's errors arrived under the same `dev` environment, and since the two
services also share one Supabase project, nothing else distinguished them.

The fix is **not** to change `NEXT_PUBLIC_APP_ENV`. It is
`NEXT_PUBLIC_SENTRY_ENV`, read by `lib/monitoring.ts`, falling back to
`NEXT_PUBLIC_APP_ENV` and then `production`:

| Service | `NEXT_PUBLIC_APP_ENV` | `NEXT_PUBLIC_SENTRY_ENV` | Reports as |
|---|---|---|---|
| `liquidity-hq-prod` | `prod` | unset | `prod` |
| `liquidity-hq-qa` | `dev` (required) | **`qa`** | `qa` |
| `liquidity-hq-dev` | `dev` | unset | `dev` |

The same rule applies to anything else that ever wants an environment *name*:
add a variable, do not reuse the switch.

**Note as of 2026-08-06: that label is currently inert**, because only production
reports at all — see §4c below. Keep it; it becomes live the day non-prod gets its
own GlitchTip project.

---

## 4b-2. Error reporting is production-only — and why a tag was not enough

All three services pointed at **one** GlitchTip project (`25983`) sharing **one**
1,000-event/month free quota. Dev and qa spent it. Measured 2026-08-06: a forced
error from **both** `liquidity-hq.com` and `liquidity-hq-qa.onrender.com`
returned **HTTP 429**, so *production* error reporting was dead — and nothing
said so.

`environment` does not solve this. It is a **tag**: it makes events filterable
after they arrive. It does not stop them arriving and it does not give them
separate quotas.

Structurally the same compromise as qa and dev sharing one Supabase project, and
it fails the same way — the noisy environments starve the one that matters. The
difference is that the Supabase one is documented and consciously accepted, and
this one just looked like it worked.

Two layers, on purpose:

| | |
|---|---|
| **Config** | `NEXT_PUBLIC_SENTRY_DSN` set on `liquidity-hq-prod` only |
| **Code** | `lib/monitoring.ts` returns no DSN when `NEXT_PUBLIC_APP_ENV === 'dev'` |

The code layer exists because config alone is one dashboard edit from
regressing, and the regression is **silent** — nobody discovers monitoring is off
until they need it, which is precisely when they cannot afford it to be off. A
DSN that is present but suppressed logs once at startup, so it is answerable from
the logs either way.

Because both variables are `NEXT_PUBLIC_*` and therefore inlined at build time,
the guard resolves during the build: on a non-prod build the DSN is **not in the
bundle at all**, not merely unused.

**⚠️ Clearing the variable in the dashboard does nothing to an existing build.**
Each service needs a **rebuild**, or it keeps posting from the bundle it already
has.

---

## 4c. QA service environment variables

`liquidity-hq-qa` is configured from `liquidity-hq-dev`'s values, with
deliberate exceptions. Set as of 2026-08-05:

| Variable | Value | Why |
|---|---|---|
| `NEXT_PUBLIC_APP_ENV` | `dev` | **Not `qa`** — see §4b |
| `NEXT_PUBLIC_SENTRY_ENV` | `qa` | The one place qa may call itself qa. Separates its errors from dev's in GlitchTip without touching table selection — see §4b. **Set — confirmed in the dashboard 2026-08-08** (this row previously read "not yet set") |
| `NEXT_PUBLIC_APP_URL` | `https://liquidity-hq-qa.onrender.com` | Its own URL, never dev's. Telegram webhook registration and email links build absolute URLs from this |
| `NEXT_PUBLIC_SUPABASE_URL` / `_ANON_KEY` | the **dev** Supabase project | Shares the dev database — see §1 |
| `SUPABASE_SERVICE_ROLE_KEY` | dev project's | Server routes return empty results without it. `/api/labels` answered `{}` until it was set |
| `AI_GLOBAL_DAILY_MAX` | `25` | Low cap. QA testing spends real xAI credit |
| `CMC_API_KEY`, `FINNHUB_KEY`, `GROK_API_KEY` | copied from dev | Shares dev's quota |

**Deliberately unset, do not "fix" these:**

| Variable | Why not |
|---|---|
| `NEXT_PUBLIC_POSTHOG_KEY` | QA test runs would land in product analytics and corrupt the numbers. **Also enforced in code since 2026-08-08** — `analyticsKey()` in `lib/analytics.ts` returns `''` whenever `NEXT_PUBLIC_APP_ENV` is `dev`, so a non-prod build cannot write into the single shared PostHog project even if someone sets the variable. dev and prod were found serving the *same* key that day |
| `NEXT_PUBLIC_SENTRY_DSN` | Prod only. All environments share one GlitchTip project on the free tier; non-prod traffic exhausted the quota once and production reported nothing at all — every envelope came back 429 |
| `LEMONSQUEEZY_WEBHOOK_SECRET` etc. | Payments. **This row is about the QA service and is still true there.** It said "staging has no business holding these" until 2026-08-11, which stopped being true that day: staging now holds a **test-mode** secret and checkout URL for the #243 purchase run. Test mode, on a service using the dev database — see §4d |
| `CRON_SECRET` | Cron routes fail **closed** without it (`lib/cronAuth.ts`), which is the desired state on any non-prod host. Was wrongly set on qa 2026-08-05 → 2026-08-08; removed, see below |

### Brevo is set on EVERY environment, on purpose

`BREVO_API_KEY` and `BREVO_SENDER_EMAIL` are on prod, dev, qa **and** staging.
Decided 2026-08-08. That is a deliberate exception to the usual "non-prod holds
as little as possible" rule, and the reason is worth keeping:

**`lib/email.ts` fails silently.** Every sender returns `false` when the keys are
missing rather than throwing, so an unconfigured environment is indistinguishable
from "nobody was due". QA hit exactly this: the trial-reminder path could only be
proven on a deployed environment, because local `.env.local` has no Brevo keys
and the route reported success while sending nothing.

So an environment without the keys cannot test email *and cannot tell that it is
not testing email*. Dev needs them to verify its own work before promoting;
staging needs them because that is where QA signs off. qa keeps them because
removing them buys nothing once the other three have them.

**What this costs, stated so it is not a surprise:** one Brevo account, one
sending quota, one sender reputation, shared by all four. Test-run bounces would
count against the reputation production depends on. If prod email ever starts
landing in spam, check what non-prod has been sending before looking anywhere
else.

**What limits the blast radius:** of the six senders, four go to the owner or
admins (`sendSpikeAlertEmail`, `sendHealthAlertEmail`, `sendAdminAddedEmail`, and
`sendBanEmail` in practice). Only welcome, ban and trial-ending reach ordinary
users — and on dev, qa and staging those tables are the **dev** Supabase project,
so the recipients are test accounts rather than real customers.

### `SPIKE_ALERT_RECIPIENTS` — a second way to send nothing and look fine

Added 2026-09-05 (#824). The AI-spend spike alert used to hold its two recipient
addresses in `lib/email.ts`; this repo is public, so they moved to an env var:
**comma-separated, server-only, NOT `NEXT_PUBLIC_`** — that prefix inlines the
value into the browser bundle and would publish them again by a longer route.

| Service | Needs it | Why |
|---|---|---|
| `liquidity-hq-prod` | **Yes** | The only service that runs the alert. n8n triggers `LHQ - AI Spike Alert` against the prod host — see §3. |
| dev / qa / staging | No | They do not run it. Setting it is harmless and buys nothing. |

**Unset means the alert is built and sent to an empty list.** It does not throw
and it does not warn: `sendSpikeAlertEmail` returns the same way it would if the
send had worked.

That is deliberate — an alert going nowhere beats one hardcoded to a person's
inbox in a public repo — but read it against the paragraphs above, because it is
**the same failure shape as a missing `BREVO_API_KEY`, one layer in.** Brevo
missing means no environment can send; this missing means one environment sends
to nobody. Both are indistinguishable from "nobody was due", and the spike alert
is the one that only fires when something has already gone wrong with spend.

If the alert is what you are relying on to notice a runaway xAI bill, **check the
variable is set rather than inferring it from silence.**

### Telegram on QA — currently dev's bot, safe only by accident

**`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` and `TELEGRAM_WEBHOOK_SECRET` on the
qa service are copies of dev's.** That is not the intended end state.

Registering a webhook goes through `/api/telegram/setup-webhook`, which is gated
by `checkCronAuth`. That guard is **all-or-nothing**: `lib/cronAuth.ts` returns
false when `CRON_SECRET` is unset, so the variable's presence unlocks **all
nine** `CRON_SECRET`-guarded routes at once, not just this one —
`telegram/{setup-webhook,alert}`, `alert-outcomes/resolve`,
`econ-calendar/ingest`, `macro-alert`, `news/ingest`, `ops/spike-alert`,
`signals/track`, `trial-reminder`. Count it with
`grep -rln "checkCronAuth(" app/api --include=route.ts` — **with the paren.**

**`api/telegram/webhook` is guarded, but not by this secret.** It checks
`TELEGRAM_WEBHOOK_SECRET` against the `x-telegram-bot-api-secret-token` header
Telegram echoes back. Different secret, different rotation story: rotating an
environment's `CRON_SECRET` changes what nine routes accept, rotating its
`TELEGRAM_WEBHOOK_SECRET` changes one and only after `setup-webhook` is called
again. Worth keeping straight now that staging has its own of both.

**This number was wrong twice before it was right.** Eleven (counted from a
too-loose grep), then ten. The ten came from `grep -rl checkCronAuth` without the
paren, which matched a **comment** in `telegram/webhook/route.ts` reading "same
as checkCronAuth". A grep that matches prose looks exactly like a grep that
matches code — which is also how `api/version/route.ts` gets miscounted, since
its comment mentions gating it behind `checkCronAuth` if it ever grows.

`api/telegram/bot-info` is **not** in that set and should not be added to it. It
is public and rate-limited, and deliberately **read-only** — it reports a webhook
mismatch rather than fixing one. It used to call `setWebhook` itself, which made
an unauthenticated GET fired by every `/alerts` page load able to repoint where
Telegram delivers updates; that was the 2026-08-03 hijack. Registration lives in
`setup-webhook` behind the secret precisely so this route does not need it.

> ### ✅ Resolved 2026-08-08 — `CRON_SECRET` removed from qa
>
> It had been **set** on qa while this section claimed it was unset, from
> 2026-08-05 until 2026-08-08. The whole safety argument below rested on that
> claim. Removed by the owner and redeployed (`dep-d9r0mvn40ujc73986dfg`, live
> 16:46 UTC); confirmed absent in the Render dashboard afterwards — 22 variables
> where there were 23, with Telegram, VAPID and Brevo untouched.
>
> **How it was found, since the same trap will recur.** Not by a test and not by
> the app — by reading the dashboard directly after two external probes of mine
> returned confident nonsense. There is no automated check that any environment's
> variables match what this file says, which is the gap issue #78 exists to close.
>
> **Why the route could not tell us.** `checkCronAuth` fails closed, so
> `/api/telegram/setup-webhook` answers `401` whether the secret is absent, wrong,
> or the wrong length. Before and after removal look identical from outside. Any
> future check of this has to read the dashboard — probing the endpoint proves
> nothing in either direction.

**The rule, stated so it does not need re-deriving.** An environment should have
`CRON_SECRET` only when **both** hold:

1. **Something on that host legitimately needs to call a cron-guarded route** —
   either a scheduler pointed at it, or a deliberate one-off operation such as
   registering that environment's *own* Telegram webhook.
2. **The environment owns its own side-effect credentials** — bot token, chat id,
   database, mail sender.

qa fails both today. Nothing is scheduled against it (§2), and the one manual
operation that would need the secret — webhook registration — is precisely the
thing that must not happen while the bot belongs to dev. And it borrows dev's bot,
dev's Supabase and dev's Brevo, so anything its cron routes trigger produces
effects attributed to **dev**: messages into the real dev chat, rows in the shared
database, mail from the real sender.

This is a restatement of the older phrasing, *"qa must not have `CRON_SECRET`
while it shares dev's bot token"* — same conclusion, but that version described
only condition (2), so it read as though owning a bot were sufficient on its own.

**The one path where qa should get a `CRON_SECRET`** is option B in
`pendings/PENDING.md` — give qa its own bot, then set a fresh secret different
from dev's and prod's, then register qa's own webhook. That flips both conditions
at once and is internally consistent. It is a deliberate migration with an
accepted consequence (QA runs can then fire real alerts), not a reason to leave a
secret sitting there today. **Today's state is neither: the secret is set and the
bot is still dev's — the worst of both.**

The worst case if both parts are ignored: qa points dev's bot at itself and
silently swallows every alert. That is the bug that already cost a day on this
project.

What qa can still do today: send outbound messages into the real dev chat during
test runs. Noisy, not destructive. It cannot receive anything - the webhook
points at dev - so `/start`, account linking and bot commands are untestable on
qa either way. A dedicated QA bot is still worth having for that reason (see
`pendings/PENDING.md`) — just not as a precondition for the removal above.

**Same rule, same answer, for `staging`**: nothing scheduled against it, no
side-effect credentials of its own. `CRON_SECRET` is correctly unset there
(confirmed 2026-08-08); leave it that way.

`NEXT_PUBLIC_TURNSTILE_SITE_KEY` is domain-locked. Copying dev's value is not
enough — add `liquidity-hq-qa.onrender.com` to that widget's allowed domains in
Cloudflare, or the login captcha fails on the qa host only.

---

## 4d. Staging has almost no integrations, and that shrank QA's coverage

**`liquidity-hq-staging` was created with a fraction of the env vars the app
reads.** The app reads **32** distinct variables
(`grep -rhoE "process\.env\.[A-Z0-9_]+" app lib components proxy.ts | sort -u`);
staging was stood up with the core config and little else.

**Why this is not a tidiness problem.** QA's sign-off target moved from the qa
service to the staging service when the fourth branch landed. The qa service
shares dev's Telegram bot, so it can at least deliver an alert; **staging cannot
deliver anything.** Adding `staging` therefore *reduced* what QA is able to
verify before a release, and it did so silently — nothing failed, a class of
tests simply stopped being runnable on the environment that signs off.

**The named gap: alert delivery is verified on no environment that matters.** A
Telegram or push test passing on `qa` is evidence about dev's bot, not about the
release candidate. That should be a decision, not a leftover of how the services
were created. Asked on issue #280.

### What is set, and how much of that is actually known

`NEXT_PUBLIC_*` is inlined into the client bundle at build time, so its presence
can be read off the **deployed** build without a dashboard or a secret. Measured
2026-08-11:

| | Sentry | PostHog | LemonSqueezy checkout |
|---|---|---|---|
| `qa` | – | – | – |
| `staging` | – | – | **set** |
| `prod` | **set** | **set** | – |

**Read a blank as "not detected", never as "not set".** Bundle coverage differs
per service (356 KB scanned on qa against 1 MB on prod), and a first pass using
tighter patterns reported prod as having **no Sentry**, which a looser probe
immediately disproved. The technique is sound for a positive and weak for a
negative.

Server-side secrets — `TELEGRAM_BOT_TOKEN`, `BREVO_*`, `ADMIN_EMAILS`,
`COINGLASS_API_KEY` — cannot be read this way at all. **The Render dashboard is
the only authority**, and the Render MCP integration can *write* environment
variables but not read them, so no session can produce this table from the API.

### Payments on staging, since 2026-08-11

`LEMONSQUEEZY_WEBHOOK_SECRET`, `NEXT_PUBLIC_LEMONSQUEEZY_CHECKOUT_URL` and
`E2E_USER_C_PASSWORD` are set on staging for the #243 test-mode purchase run.
**Test mode**, a separate webhook object from any live one, on a service pointed
at the dev database. §4c's "staging has no business holding these" was written
before this and describes the qa service.

**`NEXT_PUBLIC_*` is inlined at build time**, so setting the checkout URL did
nothing until the service rebuilt — and `/api/version` reports the same commit
either side of an env-only rebuild, so it cannot distinguish "deployed" from
"deployed with the new value". That gap is real for every `NEXT_PUBLIC_*` change
and cost a false "the URL has not landed" report on #243.

### Turning any of these on

| Integration | Prerequisite |
|---|---|
| Web Push | `npx web-push generate-vapid-keys`, set the trio. Free, self-generated, no third party |
| `/ops` console | `ADMIN_EMAILS` — a list of addresses. Grants admin access, so treat it as a permission change |
| Telegram | **A SECOND bot via BotFather.** A bot has one webhook: share dev's and whoever registers last silently steals the other's messages. It fails in the direction of "the test passed because someone else's message arrived" |
| Brevo / PostHog / Coinglass | Real sends, polluted analytics, shared quota respectively. Leave off unless a test plan names the flow |

---

## 5. Third-Party APIs

From `.env.example` — the authoritative list of what needs a key. Whether each key is actually *set* on Render (prod/dev) is not visible to an assistant; only that the app expects it.

| Service | Env var(s) | Used for | Tier |
|---|---|---|---|
| Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | DB, auth. Without these, Arena signal history + Cluster Tracker are disabled but the rest of the app works. | — |
| CoinMarketCap | `CMC_API_KEY` | BTC/ETH dominance, Alt Season Index | — |
| PostHog | `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` | Product analytics | — |
| Grok (xAI) | `GROK_API_KEY` | AI chat/analysis features (Ask AI, briefing generation, dry-powder/macro-context routes) | — |
| Coinglass | `COINGLASS_API_KEY` | BTC liquidation heatmap (Arena), exchange net flow — **both DISABLED, see below** | **No free API tier** ($29–699/mo) |
| Finnhub | `FINNHUB_KEY` | (economic calendar / macro data) | — |
| Telegram Bot API | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_WEBHOOK_SECRET` | Alert delivery channel | — |
| Web Push (VAPID) | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_EMAIL` | Browser push notifications | — |
| Binance / Bybit public REST (OKX and Hyperliquid planned) | none (no key) | Market data: prices, candles, funding, open interest, long/short, trades. **On `dev`, shipping in the release after v2026.10.21 (not on production yet):** every server call goes through one shared breaker and request budget (`lib/exchangeGuard.ts`, #1659), which stops all calls to an exchange for the ban period after a ban answer. The fallback chain is on #1649: Bybit WebSocket (phase 2), OKX + our own snapshots (phase 3), Hyperliquid as third source (phase 4, owner 2026-10-21). Bybit answered 403 to production's candle requests 15 times between 2026-10-16 and 2026-10-21 (GlitchTip); whether that is its rate limit or a block is not yet confirmed (#1649). | Public, per-IP limits on a shared Render IP (§1). Terms: most exchanges restrict commercial use without written permission; the requests wait until after launch (owner, 2026-10-21 09:36 UTC) |
| Whop | `NEXT_PUBLIC_WHOP_CHECKOUT_MONTHLY` / `_ANNUAL` / `_FORTNIGHTLY`, `WHOP_WEBHOOK_SECRET`, `WHOP_COMPANY_ID`, `WHOP_PLAN_ID_*` | Payments, Whop only since 2026-10-17 (#1567). The monthly link alone decides whether Pro is on sale (`lib/checkout.ts`, `isProBuyable`); the webhook refuses everything without its secret (`lib/whop.ts`). | **All set on production since go-live 2026-10-28.** `/api/version` reported every Whop flag `true`, with `proBuyable` and `whopWebhook` on, read 2026-11-07. *(This cell said "None set on production" from a 2026-10-21 read until 2026-11-07, which is how a stale row nearly sent a hotfix to `main`.)* Set them all together, then rebuild; never the links alone. **Prod's webhook is PINNED to Whop's older payload shape** by its creation date: `api_version_date` NULL on prod vs `2026-11-07` on dev, both `api_version` v1. So the same payment arrives as `plan.id` / numeric `total` / `user.email` on prod and `variant_id` / `{amount}` / `customer_email` on dev. **Do NOT rotate prod's secret or re-create its endpoint until #2043 (the reader for both shapes) is on `main`.** Doing so silently switches prod to a shape the live reader cannot parse: buyers are charged and stay Free. Found by Dev and QA, 2026-11-07, #2045 |
| `CRON_SECRET` | `CRON_SECRET` | Protects `telegram/alert`, `macro-alert`, `signals/track`, `telegram/setup-webhook`, `alert-outcomes/resolve` and the ingest routes from unauthenticated triggering. **Set on prod** (named in production's Render environment and reported by `/api/version` as `cronSecret: true`, 2026-10-21); this row said "unset" until then, long after §2 was corrected. | — |

**THE `update_environment_variables` MCP TOOL DEPLOYS. RENDER ITSELF DOES NOT DEPLOY ON AN ENV
CHANGE.** Two different mechanisms, and the difference decides what the next person should expect.

Measured on `liquidity-hq-dev`, 2026-11-07/08. One `mcp__render__update_environment_variables` call
and NO `trigger_deploy` call produced exactly one build - `dep-dbnm5qu7bikc73cuiqjg`, 17:42:03Z,
live 17:44:59Z, on `de590642`. The tool's own response said so: *"Environment variables updated. A
new deploy has been triggered to pick up the changes."*

**But Render's event record attributes it to the API caller, not to the env change.** The
`build_started` event carries:

    trigger: { envUpdated: false, manual: false, rollback: false,
               deployedByRender: false, firstBuild: false, user: <the account> }

**`envUpdated: false` AND `manual: false` together are the discriminator, and it takes both.** Those
are three distinguishable categories - platform-triggered by an env change, a dashboard click, and
a plain API deploy call - and this build is the third. `envUpdated: false` alone only rules out the
first; `manual: false` rules out the second, which is what makes "an MCP tool called the deploy
endpoint itself" the remaining explanation rather than merely a plausible one. QA's addition.

`trigger: "api"` on the DEPLOY record is not a discriminator at all. Every event in the window
carries `envUpdated: false` and `manual: false`, so this service has only ever been deployed by the
API - the string is the transport, the event object is the cause.

**What that means in practice:**

- **Via the MCP tool, an env write IS a deploy.** Set every variable a change needs in ONE call,
  and do NOT also call `trigger_deploy` - the build is already running. A variable someone else must
  set (a secret that should not pass through a transcript) is therefore a second build by
  construction; plan for two rather than trying to merge them.
- **Via the Render dashboard or the raw API, this is UNMEASURED - genuinely, not just unverified by
  us.** `envUpdated` and `manual` both exist as flags, so Render can clearly attribute a build to an
  env update and to a dashboard click, and a dashboard "Manual Deploy" would presumably set
  `manual: true`. Neither path has been observed here. Do not assume either way.
- **It did not cost an extra build.** Only one build ran and that build was needed anyway, since
  `autoDeploy: "no"` means the #2038 merge to `dev` shipped nothing on its own. An earlier draft of
  this note claimed a wasted build hour on the ~500/month cap; that was wrong, and QA caught it by
  reading the deploy list and finding one deploy where two were implied.
- **Expect the intermediate build to go LIVE half-configured, and decide beforehand whether that is
  safe to serve.** This is the practical teeth of the "never the links alone" rule in the Whop row
  above: on 2026-11-07 the build came up with `proBuyable: true` and `whopWebhook: false` - a product
  that looked buyable on `/upgrade` and could not grant Pro, because `isProBuyable` keys off the
  monthly link and never consults the plan mapping (`lib/checkout.ts:214`). Nobody paid, because the
  gate required all four Whop flags on `/api/version` before anyone was told to click.
- **Verify from the running service, never from the write.** `/api/version` reports `commit` plus
  the `configured` flags; a write's response only proves a build started.

**Read `list_events`, not just `list_deploys`, when you need to know WHY a build ran.** The deploy
record's `trigger` string does not discriminate between a manual trigger, a tool-initiated one and
an env-initiated one on this service. The event's `trigger` OBJECT does. The first version of this
note asserted a cause from the deploy record and a response message, and got the cause wrong while
getting the observation right.

Dev's own Whop state as of 2026-11-08, since the row above reads as though Whop is configured
nowhere: `liquidity-hq-dev` has the monthly link, `WHOP_PLAN_ID_MONTHLY` and
`WHOP_TEST_PLAN_GRANTS_PRO` all pointing at the hidden $1 plan (#1567), for the owner's own
end-to-end purchase. `WHOP_WEBHOOK_SECRET` is his to set. Production is unchanged and cannot grant
on that plan - see `whopTestPlanIds()` in `lib/whopEntitlement.ts` for why the restrictive case is
the default.

**Coinglass is dead upstream (2026-07-30).** The row above previously claimed a
free tier; that was wrong and it cost real debugging time. What is actually true:

- The app called `open-api.coinglass.com/public/v2/{exchange_amount_chart,liquidation_chart}`.
  Coinglass retired that API. Both return HTTP 500 for every symbol, **including
  with `COINGLASS_API_KEY` attached** - confirmed through prod's own proxy.
- The v4 replacement (`open-api-v4.coinglass.com`) is live and the key is valid,
  but this account's tier returns `{"code":"401","msg":"Upgrade plan"}`. An
  invalid key returns `400 Invalid API key provided`, which is how we know the
  key itself is fine.
- **There is no free Coinglass API tier.** Plans run $29/mo (Hobbyist) to
  $699/mo, and Coinglass does not publish which tier includes the
  exchange-balance or liquidation endpoints - so ask their support which tier
  covers `/api/exchange/balance/chart` *before* paying.

Both features failed soft and still do: `btcExchangeNetFlow` stays null, and the
Arena liquidation card renders conditionally on `btcLiqLevels.length` so it just
does not appear. No user ever saw a wrong number. `fetchCoinglassData` and its
15-minute interval were removed from `components/MarketProvider.tsx` so the two
doomed requests per tab stop firing; the store fields, prompt lines, proxy
branches and heatmap component are all still wired, so restoring is a URL and
parsing change, not a rebuild.

---

## 6. Native App — Android (Capacitor)

`android/` at the repo root is a Capacitor-wrapped native Android shell around the Next.js PWA, not a separate codebase.

- Application ID: `com.liquidityhq.app`, version `1.0` (`android/app/build.gradle`)
- Framework: Capacitor 8 (`@capacitor/core`, `@capacitor/android`, `@capacitor/cli` — devDependencies in `package.json`)
- Push notifications wired via `google-services.json` if present (Firebase) — the build gracefully skips the Google Services Gradle plugin if that file is absent, so push notifications silently don't work in that case rather than failing the build.

---

## 7. Core Framework & Key Dependencies

From `package.json`. **Next.js 16.2.6 is explicitly called out in `AGENTS.md` as not matching an AI assistant's training data** — read `node_modules/next/dist/docs/` before using any App Router API that hasn't been touched in this repo before.

- Next.js `16.2.6`, React `19.2.4` / React DOM `19.2.4`
- `@supabase/supabase-js` `^2.106.2`
- `klinecharts` `^10.0.0-beta3` (the Arena candlestick chart)
- `web-push` `^3.6.7`
- `posthog-js` `^1.404.1`
- `gsap` / `motion` (animation)
- Tailwind CSS v4 (`@tailwindcss/postcss`)
- TypeScript `^5`

---

## 8. Known Automation Gaps (last reviewed 2026-08-08)

- ~~`api/macro-alert` and `api/signals/track` have no confirmed scheduler anywhere~~ — **CLOSED same day**, both wired to cron-job.org. See §2.
- ~~7 of the 11 `DASHBOARD_SECTIONS` toggles in Settings are inert~~ — **RESOLVED 2026-07-21**. Investigated each of the 7: `session` was a real gating bug (fixed, then removed along with the rest below); the other 6 (`accumulation`, `distribution`, `catalysts`, `gex`, `macro`, `commandments`) referenced widgets that either live on other pages entirely or were never built. Rather than build 6 new dashboard widgets or leave non-functional checkboxes, the user chose to remove the whole "Dashboard Sections" toggle feature - `DASHBOARD_SECTIONS`, `hidden_sections`, and the Settings UI for it no longer exist. `/dashboard` now always renders all its sections unconditionally.
- ~~**`api/ops/spike-alert` — built 2026-07-25, NOT YET SCHEDULED**~~ — **CLOSED.**
  Wired via n8n as `LHQ - AI Spike Alert` (Schedule Trigger → `GET
  https://liquidity-hq.onrender.com/api/ops/spike-alert`), Published. See §3.
  Emails the owner (`SPIKE_ALERT_RECIPIENTS`; not Telegram, corrected 2026-12-23) once today's xAI usage crosses 80% of
  `AI_GLOBAL_DAILY_MAX` — `pendings/SECURITY_AUDIT.md`'s last open item.

  **This entry ended with "don't leave it stale" and was left stale anyway**, for
  long enough that a later reader (correctly following the instruction at the top
  of this file) still concluded the route was dead. The instruction was not the
  weak link — nothing connects wiring a scheduler to editing this file, because
  the scheduler lives in a tool this repo cannot see. Anything wired outside the
  repo has to be written down by the person who wired it, in the same sitting, or
  it is not recorded at all.

---

## 9. Instrument traps found on 2026-10-30, each of which returns a confident wrong answer

None of these fails loudly. Each produces a result that looks like data. **§9e is the rule they all
collapse to; read that one if you read nothing else.** §9f sits after it because it was found after
it, and is two more instances of it rather than a new trap. **§9g is a new trap and sits last for the
same reason: found later.** Lettering records when something was found, not how important it is.

**This heading counted the traps - "Four instrument traps" - and appending §9f made the number
wrong in the title of the section about figures that rot. The count is gone rather than corrected: a
heading that does not count cannot go stale. §9e carries the same lesson about its own table, which
it learned by breaking twice - so this is the third time one section has caught itself.**

### 9a. `grep -i` COMBINED WITH `-F` **CRASHES** HERE (SIGABRT, exit 134)

**It does not fail to match. The process dies.** Verified independently by two sessions, 3 for 3:

```
grep -cF   LiquidityHQ file   ->  exit 0      correct   (control)
grep -ci   LiquidityHQ file   ->  exit 0      correct   (control)
grep -oF / -oi                ->  correct
grep -ciF  LiquidityHQ file   ->  exit 134    SIGABRT, also under LC_ALL=C
grep -oiF  LiquidityHQ file   ->  exit 134    SIGABRT
```

**grep prints NOTHING to its own stderr.** The familiar `Aborted` line comes from the interactive
shell's job control, so inside a subshell, a command substitution or a script there is **no
diagnostic at all** — an empty result and an exit code nobody reads.

Because the process dies before printing, **`-ciF` yields an empty string, not `0`.**

**Three consequences, and the third is the dangerous one:**

1. **`set -e` scripts DIE at exit 134.** A `set -e` script running `grep -ciF` never reaches the
   next line. This is the one loud case and the only good news here.
2. **A command substitution leaves the variable EMPTY**, so an `-gt` test fails with *integer
   expression expected* and exit 2 rather than evaluating false. Inside an `if`, or behind
   `2>/dev/null`, that error is swallowed and the branch simply is not taken.
3. **A `|| echo 0` fallback CONVERTS THE CRASH INTO A FABRICATED ZERO**, and it is the most natural
   way anyone writes this. Verified against a file that *does* contain the string: the variable
   comes back `0` while the string is present.

   **The defensive idiom that exists to stop a non-match aborting a script is exactly what turns
   this crash into clean, plausible, wrong data.**

**Use `-F` or `-i`, never both.** And pair every absence check with a string that MUST be present.

**How it was found, and why that matters more than the bug:** a positive control came back `0` on a
file the string was plainly visible in. The run before it had reported eight markers absent across
production and dev — coherent, plausible, entirely fabricated. In the output the failures printed
as **blank cells rather than zeros**, and that was first read as a formatting quirk.

**Both sweeps are clean AND both were controlled.** Dev: a repo-wide search for any grep combining
`-i` and `-F`, excluding `node_modules`, zero hits, pattern shown to fire on a planted `grep -oiF`.
QA: `qa/`, `__tests__/`, `scripts/`, `.github/`, `.githooks/` — 14 invocations, none using `-i`.
**QA's sweep needed TWO patterns:** against a planted file holding `grep -ciF`, `grep -i -F` and
`grep --ignore-case --fixed-strings`, the combined-letter regex missed the separated form and the
separated one missed `-ciF`. A single-pattern sweep returns clean for the wrong reason.

### 9b. A DEPENDENCY BEING DOWN READS AS "FINE"

Three instances in one day, each looking like a pass and each a missing measurement:

| What read as fine | What was actually happening |
|---|---|
| A sign-in failure naming a database schema bug | The body was not JSON at all — the hint printed unconditionally and its condition was false |
| `/api/labels` resolving, so labels "work" | File defaults were serving; the database behind them was unreachable |
| `/upgrade` showing no unconfirmed-placeholder string | The entire purchase block fails to mount against the degraded database — the defect is real and in the code, and the environment hides it |

**The third is the dangerous one.** A spec asserting the placeholder is ABSENT would have passed
there, confidently green, certifying a fix that had not happened.

> **An absence assertion needs a positive control proving the CONTAINER rendered**, because "the bad
> string is gone" and "the section is missing" are indistinguishable without one.

**Markup alone could not discriminate.** Those strings are absent from **production's** HTML too,
because the block is client-rendered on both hosts — so "absent server-side on dev" was true and
proved nothing. The control that settled it was the same probe against production, post-hydration:

```
                      prod              dev (degraded db)
purchase controls     3                 0
prices visible        yes               no
rendered words        587               301
footer links          11                16
```

Where a defect is "wrong content present", prefer asserting on **source** — a source-reading check
cannot be fooled by the environment. But see §9d for how it can be fooled instead.

### 9c. `execFileSync('npx', ...)` CANNOT RUN ON WINDOWS WITHOUT `shell: true`

`npx` is `npx.cmd` here, and `execFileSync` does not resolve `.cmd` without a shell. The call
throws, so **every invocation looks like the command failed.**

Found while mutation-testing a gate: `tsc` never ran once, every mutation reported "tsc failed",
and **the mutation expected to PASS produced a false confirmation** — the gate looked like it was
catching something it had never been given.

**The tell was a non-zero exit with zero `error TS` lines.** A compiler that rejects your code says
why; one that never started cannot.

### 9d. A SOURCE-READING GATE THAT MATCHES RAW TEXT CANNOT TELL CODE FROM PROSE

**Two directions and a third path, one defect. The second was found a day after the first and is the
nastier of the two, because it arrives looking like the gate doing its job - and the third needs no
gate at all.**

The first version of the legal-name gate (#1825) tested whether the file text contained
`LEGAL_NAME_CONFIRMED` — over the whole file, **including comments**. So a planted mutation that
removed the import *and* the guard, while leaving the explanatory comment behind, **compiled clean
and kept the gate green.**

**The comment that defeated the gate was a correct, useful comment** written in the fix it was
guarding (#1824). Good documentation acting as a false positive for a checker that cannot parse.

This is the repository's own grep-matches-comment-prose trap, promoted into a gate. **The fix is to
ask the AST whether the name appears as an identifier**, which excludes comments *by construction*.
Stripping comments first is a second instrument with its own failure modes — it has to decide where
a comment ends, including `//` inside a string literal — guarding the first.

#### The same defect with the sign flipped: the gate demands the deletion of good documentation

**2026-10-31, found by QA while writing the replacement for the gate above — which is the same gate,
one day later, failing the other way.** Worth recording because the first direction is the one
everybody anticipates and this one arrives looking like the gate working.

The replacement asserts that a retired mechanism has not come back. Its first version flagged the
placeholder string **wherever it appeared, comments included** — while a sibling assertion in the
same file held that *a comment recalling the retired mechanism is history, not a revival.* **Those
two cannot both be true**, and the file that would have failed is `app/(main)/upgrade/page.tsx`,
whose comment carries the clearest account anyone wrote of the #1824 defect: the one line whose
entire job is to say who is selling had read `Sold by PLACEHOLDER - LEGAL NAME NOT YET CONFIRMED`
directly above the checkout buttons.

> **A text-matching gate does not only go green on prose. It also goes RED on prose — and the
> obvious way to make it pass is to delete the documentation.**

**That is the worse direction, because the first one fails silently and this one recruits you.** A
red gate is believed. The cheapest fix is to remove the offending sentence, the suite goes green,
and the loss never appears in a diff as a loss — it appears as a cleanup.

**Same remedy, applied one level more precisely: read the AST for what the file would SHIP** — string
literals, template text, JSX text — **and ignore comments.** A real string literal is still caught;
prose about the thing is not. **Pin the distinction in both directions**, or it is one well-meaning
edit away from being lost again.

**And it was found by running the gate against the real tree rather than a fixture.** On a tree where
the mechanism still existed it went red naming all eight genuine traces, which is a positive control
taken from the code rather than written by the gate's own author — the difference between a control
and a mirror (§9f).

#### THE THIRD PATH, and it needs no gate at all

**The warning not to delete that comment arrived after it had already been deleted — and not
defensively.** Dev removed it while writing the change, for a reason that sounds like good hygiene:
**the comment described a mechanism that no longer existed.** The switch was gone, the warning block
was gone, so the prose about them looked like dead weight.

> **A comment about a removed mechanism still carries WHY the thing it guarded mattered. Delete it
> for describing dead code and you keep the code and lose the reason.**

What would have been lost here is the account of the #1824 defect: `/security` warned about the
unconfirmed name and `/upgrade` did not, so **the one line whose entire job is to say who is selling
printed a placeholder directly above the checkout buttons** — and dropping the seller line instead
was considered and rejected, because its absence is the exact thing the disclosure rule is about.
**None of that is inferable from the code that remains**, before or after the change.

**So the same loss has three routes, and only one of them involves a gate:** a checker that goes red
on the prose; someone deleting the prose to make the checker green; and **someone deleting it simply
because its subject is gone.** The third needs no tooling and no pressure, which makes it the one
most likely to happen on an ordinary day.

**The test, when a comment's subject is being removed: does it explain a MECHANISM, or does it
explain a CONSEQUENCE that was paid for once?** The first can go with the mechanism. The second is
the only record that the consequence ever happened, and the code never contained it.

**Restored in full substance here, in its own paragraph**, and checked to stay a comment: the string
appears exactly once across `app/`, `lib/` and `components/`, inside a JSX `{/* … */}` block — not
a string literal, not JSX text, so the AST gate above does not see it. **Both halves verified rather
than assumed**, which is what makes it safe to keep prose that quotes a forbidden string.

#### A THIRD DIRECTION, and it is about WHICH FILES get read

**Asked whether the AST remedy had a failure direction of its own, QA measured instead of reasoning
and found one — in their own gate, not in the remedy.** The scan covered `.ts/.tsx/.mts/.js`, so it
**skipped `lib/labelDefaults.en.json` entirely — which is where the user-facing sentences actually
live.** The TypeScript constants were only the values interpolated into them.

> **A revival delivered through a label would have passed in silence while rendering on the page.**

**That is not a flaw in reading the AST. It is a flaw in which surfaces the reader was pointed at**,
and the AST fix was still right for both prose directions. The two are independent: getting the
parser right does nothing about a file the walk never opens.

**The obvious repair was also wrong, and in the familiar way.** "No label may contain `{name}`" is
the nearest-helper rule, and `{name}` appears in **five** labels of which only two are operator
identity — the other three are market-session labels where `{name}` is a trading session, not a
person:

```
SECURITY_SECTION_OPERATOR_BODY   "...operated by {name}, an individual based in {country}..."   operator
UPGRADE_SELLER_IDENTITY_NOTE     "Sold by {name}, {country}..."                                 operator
HOURS_WINDOW_ACTIVE_NOW          "{name} - Active now"                                          session
HOURS_WINDOW_ACTIVE_RIGHT_NOW    "{name} is active RIGHT NOW"                                   session
SESSION_COUNTDOWN_HOLIDAY_ITEM   "{region} closed - {name}"                                     session
```

**So the gate is scoped BY KEY, never by value, and the three session labels are held as a control:**
a future broadening that takes their `{name}` away turns that cell red and names them. The
planted-wrong-repair shape (§9g, #1837) — **except this time the wrong repair was the one the gate's
own author was about to write**, and running it against the real tree is what stopped it.

**The general form — and the first version of it under-reached, which QA demonstrated using the same
gate.** It said "different file types". **The variable is SCOPE, and that gate had TWO scope limits
of different kinds:**

| Filter | What it skipped | Found by |
|---|---|---|
| Extension list — `.ts/.tsx/.mts/.js` | `lib/labelDefaults.en.json`, where the sentences live | the question "does the remedy have its own direction?" |
| Directory list — `app`, `components`, `lib` | `supabase/migrations/`, **130 files that insert into `lhq_labels`** | enumerating what the gate opens |

The second matters because `lib/labelOverrides.ts:4` says it plainly: **a row in `lhq_labels`
silently wins over the shipped default in `lib/labelDefaults.en.json`.** So a migration seeding an
operator label would override the very JSON the new check reads, and **neither filter would see it.**

> **When a check and the thing it protects can live in different places, the check's file filter is a
> silent scope limit — by extension AND by directory.** It produces a clean pass over the half it can
> see. **Ask what the gate does not open before asking whether its predicate is right** — then ask
> where the protected thing can live, because the answer is usually more places than the gate opens.

#### Some scope limits cannot be closed by a test, and those get NAMED

QA closed the migration half. **The other half cannot be closed from this repository at all: a row
written directly to `lhq_labels`, outside any migration, is invisible to every test here.** There is
no file to read.

**So it is stated as a limit in the gate's own header**, with the measurement and its date — zero
rows for all three retired keys on production on 2026-10-30, against a 198-row `NAV_%` control that
shows the query can find rows.

> **A gate that silently does not cover something is worse than one that says so.**

#### The mechanical test, which is cheaper than the insight

**Enumerate what the gate opens. List where the protected thing can live. Compare the two lists.**

That would have found both scope limits in about a minute, and it needs no judgement — which is why
it is the part to keep. The author of that gate had not done it for their own gate until the
question was asked directly.

**And the fix for the file-filter lesson needed the file-filter lesson applied to itself.** The new
migration scan carries its own positive control: a key that genuinely appears in migrations, taken
from the tree. **Without it the migration cell passes if the glob misses, if the reads come back
empty, or if the needle is simply never present anywhere — three distinct ways to be green over

#### A FOURTH DIRECTION: a BANNED-substring control has the same blind spot as a required one

**Found while shipping the 404 page's empty-chart graphic (#1895), by the author's own pre-merge
control.** Every direction above is about a check that must find something. This one is the same
defect on a check that must find NOTHING, and the comment that defeats it is explaining the very
constraint the control exists to enforce.

The chart was required to be static — no `fetch`, no `<canvas>`, no `Math.random`, no `animate` —
so the pre-merge control asserted those strings are **absent** from the file. `Math.random` was not
absent. **It is in the comment explaining why the component does not call it**, the same sentence
this section is paraphrasing. The control cannot tell "the code calls it" from "the comment says it
does not" — the exact failure 9d opened with, arrived from the other side.

> **A required-substring gate goes green on a comment that merely mentions the right word. A
> banned-substring gate goes red on a comment that correctly explains why the word does not appear
> in the code. Same blindness, opposite direction.**

**The merge was confirmed by reading the line, not by the control** — `NotFoundContent.tsx` was
opened and the call site checked by eye. The control still ran and still logged a false positive,
which is the point: **a banned-substring check needs the AST exclusion as much as a required one
does**, and skipping it because "it only ever needs to find zero" is how this one shipped unguarded.
No fix was written here — the chart has no behaviour to regress and the file is small enough to
read — but a banned-substring control on a larger surface inherits this blind spot exactly as
written above for the required kind.

### 9e. THE RULE ALL OF §9 COLLAPSES TO

> **A control must be shown to FIRE before its silence means anything.**

Narrower and more useful than "add controls". Eight instances in one day, in eight different
instruments — and **the last two are instruments nobody here built**, which is why §9f exists:

| Instrument | Looked like | Actually |
|---|---|---|
| `grep -iF` | eight markers absent on two hosts | the process aborted; it can never match |
| `git show` under MSYS path mangling | `continue-on-error` already removed from `dev` | the command never ran; the piped `grep -c` printed `0` |
| `execFileSync('npx', ...)` | every mutation caught by the gate | `tsc` never started |
| A spec asserting a string is ABSENT | the placeholder fix verified | the whole section failed to mount |
| A range-scoped `sed` read of this file | the abort correction was never written | it was written further down, outside the range |
| `gh pr checks <n>` | "no checks reported on the branch" | a run was PENDING on the same head the whole time |
| A pull request's own API view | a 2-commit, 2-file branch ready to merge | `git ls-remote` had a THIRD commit — the suite that gated the work — and a merge would have taken the view |
| githubstatus.com | "all systems operational", no incidents | six write failures across three sessions in ~40 minutes |

**The `sed` row is this document being read with an instrument scoped narrower than the question**, and
it was caught by checking the whole file before claiming an absence — which is §9a's own advice
applied to §9a.

**Every one of them returns a clean, plausible, confidently wrong answer, and none of them looks
wrong on the page.**

**A note on maintaining this table, learned by breaking it twice.** Both sentences below it once
read "the last row", and appending a row silently repointed one of them at the wrong entry —
correct new material invalidating something above it that nobody re-read. **Prose that indexes a
table BY POSITION is the hazard itself.** Name the row, as these two now do, and the next row
appended breaks nothing.

**The `gh pr checks` row carries the nastiest variant of the whole family, and it is worth stating on its
own.** `gh pr checks` reported no checks while `gh run list` showed a run pending on the same
commit. What made that dangerous was not the stale instrument - it was that **a TRUE fact about
this repository stood ready to justify the wrong reading.** `ci.yml` really does carry a docs path
filter, so "docs-only, no checks needed" is plausible and the file can be cited for it. The filter
is on `push` and deliberately NOT on `pull_request`.

A wrong fact gets checked. **A correct fact that happens to explain a stale reading does not**, and
it supplies the confidence to stop looking. When two channels disagree about whether something ran,
wait for both rather than picking the one a known fact can explain - and prefer **watching the run**
over polling the checks API, which is the practical form of this.

### 9f. A VENDOR'S OWN STATUS PAGE IS A CONTROL THAT HAS NOT FIRED

**§9e's seventh and eighth instances, and the only two from instruments this project did not build.**
Placed after the rule rather than before it because that is when they were found; §9e's table is read
by row name, not by position, so adding them above would have been the hazard that section already
documents.

**2026-10-30. Six GitHub write failures across three sessions in about forty minutes:** a `git push`
rejected with `Internal Server Error` (twice in one session, once in another), a `502` on
`gh pr create`, a GraphQL error on `gh pr edit`, a GraphQL error on `gh pr close`, and a branch
delete that only went through over REST. **githubstatus.com, fetched directly during the window,
reported every component operational — Git Operations, API Requests, Actions, Pull Requests — with
no active or recent incidents.**

> **"The status page is green" is not a measurement. It is a detector that has not fired, and
> somebody else owns the detector.**

A status page is a *downstream* instrument: it reports what the vendor has decided to declare, after
they have noticed and decided to say so. **Our own six failures were the measurement.** They
outranked the page, and they were available the whole time.

### The expensive instance, and it is not the failed writes

The failed writes were loud. **The dangerous one was silent: a pull request's own view disagreed with
the branch it claimed to show.**

```
gh pr view 1831 --json headRefOid              ->  e29ec943   (2 commits, 2 files)
git ls-remote origin test/chart-structure-fixtures ->  0b8387fd
```

The missing third commit was the binding test suite — **the half that gated the feature it was
written for.** Nothing looked wrong. The PR was green, the branch was correct, and **a merge would
have taken what the view held**: the work would have landed, the gate would have been absent, and
the issue would have been ticked on a passing merge.

**It was caught because the author checked a ref against the view six times over several minutes
rather than accepting one refresh as lag.** That is the only reason.

**And the author's own account of why they kept going is worth more than the catch, so it is recorded
in their words rather than cleaned up:** *"my six checks were luck in the sense that I only kept
going because the first three agreed with each other; I had no principle saying to."* **A catch that
depended on a hunch is not a procedure.** That is precisely why practice item 1 below had to become
a rule — the next person will not have the hunch.

### Which pull requests are affected — a control, and a hypothesis that is NOT recency

The first reading was "the two most recently pushed branches". **That is checkable and it is wrong.**
Measured across every open pull request within the hour, with the matching rows as the control that
makes the mismatching ones mean anything:

| PR | view `headRefOid` | `git ls-remote` | |
|---|---|---|---|
| #1829 | `5dc385a2` | `dfea5924` | **MISMATCH** |
| #1831 | `e29ec943` | `0b8387fd` | **MISMATCH** |
| #1834 | `11bd7686` | `11bd7686` | MATCH |
| #1835 | `30efa234` | `30efa234` | MATCH |

**#1835 was pushed AFTER #1829 and its view is correct**, so recency does not discriminate. What the
two mismatching branches share is their push history: **both had a `git push` rejected with
`Internal Server Error` and succeeded only on a retry.** #1835's push was accepted first time.

> **Hypothesis, labelled as one because n is small: a push that fails and then succeeds on retry can
> leave the pull request's view pointing at the PRE-FAILURE head while the ref advances.** The failed
> write is the marker, not the clock.

**NARROWED, and it was first stated too broadly as "a failed write".** Two of that day's failures were
not pushes at all — a 502 on `gh pr create` and a GraphQL error on `gh pr edit`. **#1833 was created
on a retry after that 502 and its view MATCHED**, which is the row that discriminates: a retried
pull-request-object write did not produce a stale view. On the evidence the marker is specifically
**a failed PUSH**.

**That fits the remedy rather than fighting it.** PR-object writes are what *rebuilds* a stale view
(below), so it would be odd if they were also what caused one. Two findings from two sessions,
arrived at separately, pointing the same way.

**If it holds, it is better than the recency reading in the one way that matters — it tells you WHICH
pull requests to distrust.** The one you retried. It is also consistent with the rest of that day's
weather: GitHub refused its own merge of #1829 with *"Head branch is out of date"*, and
`update-branch` then failed with *"head sha didn't match the current head ref"* — the service
disagreeing with itself about a single branch.

**Do not promote this to a rule on this evidence:** four pull requests, two mismatching, one
known-clean push as the control. **The practice below does not depend on the hypothesis being right**,
which is the reason the practice is the part to follow.

### LAG IS NOT STALENESS — and this is where the first remedy claim fell over

**First this subsection claimed "tested twice rather than reasoned". It was not. It was measured
twice within a second of a push, which measures something else.**

**Immediately after the push that added this very subsection, #1835's own view read `1868e1cb`
while the ref read `e9d53634` — a MISMATCH. Re-measured after some elapsed time: both
`e9d53634`.** It had simply not propagated yet.

> **A view read within seconds of a push is measuring ordinary lag. The defect is a mismatch that
> PERSISTS — across minutes and across repeated checks.**

That distinction is the whole entry, and the first draft of this subsection did not have it. Both
"clean data points" above were instant reads: one of them would have resolved on its own, and the
other was never given the chance to.

**So what survives, stated at the strength the evidence supports:**

- **The persistent cases are real.** #1831 was checked six times over several minutes. #1829 held a
  stale view long enough for GitHub to refuse its own merge for *"Head branch is out of date"* and
  then fail `update-branch` on *"head sha didn't match the current head ref"*. Neither was lag.
- **That a push fixes a persistent one is ONE observation.** #1829 matched immediately after a
  single commit. **With no control for elapsed time**, "the push fixed it" and "it caught up anyway"
  are not distinguishable from that one run. It is worth trying because it is one commit, not
  because it is established.
- **The retry hypothesis is untouched by this.** It is about which branches go stale, not about how
  to measure them, and the table's MISMATCH rows were persistent ones.

**How to measure it properly, which is the part to actually follow:** read the view and the ref
**twice, with time between**, before concluding anything. One disagreement is lag. The same
disagreement minutes later, or after a refresh, is the defect.

### WHAT ACTUALLY REBUILDS THE VIEW — no push needed

**#1831 was fixed by `gh pr close` followed by `gh pr reopen`. No new commit, no write to the
branch at all.** Its ref had sat at `0b8387fd` for over an hour and never moved; view and ref agreed
afterwards, verified three times after a fetch, with all three files listed including the binding
suite. Found by QA.

**So "it takes one clean push" was wrong in a way that costs something.** A reader following it
would manufacture a commit they do not need, and **an empty commit on an already-reviewed pull
request is its own small harm** — it re-opens review state and adds a commit that explains nothing.

> **Any mutation of the pull-request object rebuilds the view. Prefer the one that touches no code:
> close, then reopen.**

**And it narrows the mechanism without supplying a cause: the stale record was DERIVED, not waiting
on anything from the branch side.** A close/reopen changed no commit and still produced a correct
view. That is a property of the remedy and it must not be allowed to grow into an explanation of
what GitHub was doing — see the evidence caveat above.

**One ordering detail that belongs next to the remedy rather than in a footnote:** `gh pr close` was
tried on #1831 **during** the write-failure window and failed with a GraphQL error. **The remedy
existed and was unavailable.** So: **retry the remedy once the write path is healthy**, and do not
read one failed attempt at it as the remedy not working.

**This does not touch the retry hypothesis.** #1831 was already in the stale set, so it adds no data
point to the question of *which* branches go stale. What it does is separate the **remedy** from the
**marker**, which had been travelling together in the first draft and did not belong together.

### What the earlier claim was, kept rather than deleted

**One clean push to the branch resyncs the view.** The hypothesis predicted it and it appeared to
work both times it was tried — and the second of those two is the observation that undid it:

- **#1835**, already matching, took a second commit on a push accepted first time - and its view
  read the PREVIOUS head for a moment before catching up on its own. **This is the row that
  falsified the subsection above it**, and it only did so because it was re-measured instead of
  being recorded once.
- **#1829**, stale at `view=5dc385a2` / `remote=dfea5924`, with its own merge refused for
  *"Head branch is out of date"* and `update-branch` failing on *"head sha didn't match the current head
  ref"*, took one commit: **view and ref both `be63dd12` immediately afterwards.**

**That claim is SUPERSEDED and is kept only as a record of how it failed. Do not follow it.**
#1831 was fixed with no push at all, so the commit was never the active ingredient — and the
instruction would have had readers manufacturing empty commits on reviewed pull requests. Follow
*WHAT ACTUALLY REBUILDS THE VIEW* above instead.

**Both of its failure modes arrived within the hour, and they are different in kind:**

- **Measurement:** #1835's "clean data point" was an instant read that resolved on its own. The
  claim was built on a measurement that could not tell lag from staleness.
- **Mechanism:** #1831's close/reopen fixed a stale view without touching the branch, so the push
  was never doing the work the claim credited it with.

**It is kept rather than deleted because a wrong remedy that was briefly recommended by this file is
worth more as a worked example than as a gap.** It was written confidently, with two observations
and a hypothesis that had just predicted something correctly — which is precisely the state in
which this section's own failures get written. The thing that undid it was re-measuring and someone
else trying a different remedy, not more care at the time of writing.

**Two caveats about the table itself.** The #1835 row is the state of this entry's own pull request at
the commit BEFORE the one that added the table, so it reports a past head rather than a current one -
every row here is an observation with a timestamp, including the row describing the file you are
reading. And the push that carried this table was itself a further test: on the hypothesis, a push
accepted first time should leave #1835 matching.

### What to do, stated as practice rather than principle

1. **Before merging anything whose contents matter, read the view and the ref TWICE, with time
   between.** One disagreement is propagation lag; the same disagreement minutes later is the
   defect. Compare `git ls-remote` against the PR's
   `headRefOid`.** They should be the same object. **A green PR is not evidence that the view holds
   what you pushed**, and neither is a passing CI run — both describe whatever the view has.
2. **Check the artifact before retrying any failed write.** Every failure that day genuinely had not
   landed, so no duplicates were created — but a write that both errors and lands turns a blind
   retry into a duplicate PR, a double comment, or a second branch.
3. **Never close out an incident on a status page.** It can confirm a vendor's own account of
   something you already measured. It cannot tell you nothing happened.
4. **Two channels disagreeing is a measurement, not noise.** This is §9e's `gh pr checks` row in a
   second tool, and the response is the same: wait for both, prefer watching the thing itself, and
   do not pick the channel that a known true fact can explain.

### 9g. A TEST ACCOUNT WITH ENTITLEMENTS CANNOT SEE AN ENTITLEMENT BUG

**Found 2026-10-30 by Dev, before commit, on #1631 item 5. Nothing shipped — and it would have
passed every green run on the account the team actually tests with.**

The change moved prompt assembly server-side so the coin and timeframe gates read the values the
prompt is built from. The gate was given `ctx.coin`. **`ctx.coin` is not a coin id:**
`gatherContext` writes `selectedCoin.toUpperCase() + '/USDT'`, so it holds `BTC/USDT`, and
`normalizeCoinId` only trims and lowercases — producing `btc/usdt`, which is not on the Free list.

**Consequence: every Free and trial account locked out of BTC, ETH and SOL** — the three coins that
tier is *for* — **while a Pro account saw nothing at all**, because `aiCoinAllowed` returns true for
Pro before it ever looks at the coin.

> **The entitlement check short-circuits for the highest tier, so the highest tier is blind to every
> bug in it.**

**This is §9e's rule with the ACCOUNT as the instrument.** A green run proves the gate allowed
*this* account; it says nothing about the gate. And the control is not available by accident: you
have to deliberately run as the restricted tier, because the unrestricted one cannot fail.

**What this costs when it escapes:** not an error. Free and trial users would simply find the
product's advertised coins unavailable, with a correct-looking "not on your plan" refusal. **A
defect that presents as the product working as designed does not generate a report.** Today that
means it would have produced no signal at all — not a complaint, not a support message, nothing to
notice it by. Once there are paying users it means the same silence, with churn behind it that
nobody can attribute.

**The first version of that sentence ended "it generates a cancellation", and QA sent it back.** It
was wrong twice: there are no paying users to cancel — payments went live 2026-10-28, and on prod
today `lhq_whop_webhook_events` is empty while `lhq_user_subscriptions` holds no row with an active or
trialing status — and **the affected tiers have nothing to cancel anyway.** A free user leaves
and a trial lapses; the one tier that could cancel is Pro, which is exactly the tier the bug cannot
touch. **`docs/OWNER-RULES.md` carries "do not argue urgency from user harm" as a standing rule,
because the bugs are real and the users are not yet** — and that sentence was this file breaking it.
The silence is the cost, and it is the cost today as well as later.

**And the first version of the CORRECTION carried a rotted figure, inside the entry about figures that
rot.** It said "both Whop tables at zero rows". Re-read on production 2026-10-30:
`lhq_whop_webhook_events` is 0, but **`lhq_user_subscriptions` holds 5 rows** - every one with a NULL
status, last touched 2026-10-02, so they pre-date payments going live. `active_or_trial` is 0, so the
conclusion never moved; **the stated measurement was simply wrong, and a reader who checked that table
would have found this file wrong on its own subject.**

**The load-bearing fact was a STATUS and what was reported was a ROW COUNT** - the cheaper measurement
answering a near-enough question, which is §9e one more time, this time inside a sentence correcting a
§9g claim about instruments. The replacement above is also harder to falsify by accident: a row
appearing does not break it, because the claim is about status. Caught by QA re-reading a figure they
had supplied themselves.

### What to do

1. **Every gate check runs as the RESTRICTED tier, and as each tier that differs.** Free, trial and
   Pro are three instruments here, not one feature with three skins. A Pro-only pass on anything
   touching entitlement is a pass on nothing.
2. **Assert the negative, with a control.** A cell that fails if a Free account is ever *allowed* a
   non-Free coin, and a control proving that cell can fail — otherwise it is an absence assertion
   with no evidence it is wired up (§9b).
3. **Suspect every value whose NAME reads like an id.** `ctx.coin` sounds like `btc`. It holds a
   display pair. The trap is written at the function now, which is the right place: a comment at
   the producer reaches the next reader, a note in this file does not.
4. **Short-circuits deserve a second look wherever they exist.** Any `if (isPro) return true` is a
   place where the most-tested path is the least-informative one.
5. **The early return is VISIBLE IN THE SOURCE, so look for it on purpose.** `aiCoinAllowed`
   short-circuits on `pro` before it reads the coin, which makes the blindness **structural rather
   than incidental** — and structural means greppable. A gate whose highest tier returns early is a
   gate where a privileged test account is an instrument, and that can be found deliberately instead
   of by a near-miss. QA's addition, and it is the one item here that turns the trap into a search.

### 9h. WHEN A CHECK DISAGREES WITH THE ARTIFACT IT CHECKS, SUSPECT THE CHECK FIRST

> **9e is about a control whose silence means nothing. This is its mirror: a check that SPEAKS
> and is wrong.**

**A CONTROL ONLY FIRES IF THE CHECK CAN BE WRONG IN THE DIRECTION YOU TESTED.** That is the
general statement; everything below is an instance of it. A positive control proving a grep *can*
match proves the regex compiles - not that it is the right regex, and not that it is reading the
right file. **Eight checks on one day were working instruments asking the wrong question**, and a
control aimed at that same wrong question agrees with them.

**Nine instances on 2026-10-31, in nine different checks, across two sessions** - six below, then
two more in the subsection at the end, which were found while correcting the first six. **In every
one the artifact was right and the check was wrong.** None resembled a tooling fault at the time;
each read as a finding.

| The check | Said | Actually |
|---|---|---|
| `grep -cE '^✖ [A-Z]'` over `node --test` | 2 failures | ONE failure. `node:test` prints each failing cell twice - inline and in the summary block - so every count was doubled |
| A mutation harness's own extraction filter | `red=[]` for both mutations | both mutations HAD fired; the filter could not see its own cells |
| `grep -c` in an `&&` chain | a bare `0`, reading as "no payment words on the page" | `grep -c` **exits 1 on zero matches**, which broke the chain and killed the controls before they printed. Real answer 3 |
| `grep -c "do not merge or rebase"` | 0, reading as "the edit did not land" | the row says **"Do not"**. Case-sensitive miss, and the exit-1 ALSO broke the chain so the next check never ran |
| A hand-written table validator | "must be 4 pipes", got 5 | the table has **four columns**, so five pipes is correct. Every sibling row agreed |
| `grep -c "held for the next window"` after a rewrite | 1, reading as "the stale claim survived" | it survives inside the **quotation of what the row used to say** - the record of the error, not a live claim |

**The fourth row is the worst of the family: a failure that hid its own second failure.** The case
error produced the wrong number, and the same non-zero exit suppressed the check that would have
caught it. One mistake, two silences.

**The last two rows are the ones that generalise beyond `grep`.** Both are a check encoding an
assumption the artifact never agreed to - a column count, and the idea that a string appears only
as an assertion. **A quotation is not a claim, and a deleted quotation is a deleted record.**

**How to apply, in order:**

1. **Read the lines, not the count.** Every row above is survivable by printing what matched.
2. **Never put a counting command in an `&&` chain.** `grep -c` exits 1 on zero matches; so does
   `grep` itself. Run it, capture `$?`, read the output anyway - the same rule as a gate
   (`cmd > out 2>&1; echo "EXIT=$?"`).
3. **Prefer the runner's own summary** - `node --test`'s `ℹ fail N` - over counting matched
   lines. The runner knows how many cells failed; a regex over its prose does not.
4. **Give a counting filter a positive control**: feed it a run you KNOW fails and confirm it says
   so. A harness that cannot report red is not evidence when it reports green.
5. **Check case and anchors against the artifact** before believing an absence, and prefer `-F`
   for a literal - subject to §9a, which is why `-iF` is not the answer here.

**THE COMMON FACTOR UNDER ALL SIX, AND THE REASON STEP 4 GENERALISES PAST `grep` ENTIRELY: every
one of these checks was written by the person who wanted the answer.** Not one was an
independent instrument. A check built to confirm a result inherits the author's expectation of
what it will find - the double-count went unnoticed because "2 failures" was plausible, the
`red=[]` went unnoticed because "my cells do not detect this" was the feared answer, and the
case-sensitive miss went unnoticed because "the edit did not land" was the thing being checked
for. **So a positive control is not optional hygiene on a self-written check; it is the only
thing standing in for the independence the check does not have.**

**Why this belongs beside §9e rather than inside it.** §9e's table is controls that never fired, and
its own maintenance note warns against prose that indexes that table by position. This is a
different failure with the same consequence - **a confident wrong answer that looks like data** -
so it gets its own heading and its own table, and nothing above it needs re-reading.

#### THREE MORE FROM THE SAME DAY, AND THE ONE-LINE TEST THAT COVERS THE FIRST TWO

**Nine instances now, not six.** The first two added here are the same failure wearing different
clothes, and together they produce the test worth memorising. The third is its own thing and is at
the end.

**A grep over one file answers "does this file contain X". It never answers "does this code path
do X".**

Three findings on 2026-10-31 were that single mistake with three different subjects, and each was
reported before being withdrawn:

| The check | What it said | What was true |
|---|---|---|
| `grep cached\( app/api/market/agg-trades/route.ts` | no cache on that feed | the cache is in `lib/bybitFanout.ts`, which the route calls - 60 s and 120 s |
| `git grep NOT_ENABLED` | the string is in one route only | `git grep` searches **tracked** files; the file was new and untracked, so the search could not have found it |
| union of `LABEL_KEYS` vs `labelDefaults.en.json` | three keys have no label | `TradeJournal.tsx:55`'s `ariaName` supplies English at the call site; the keys are fine |

**Each was a true sentence about a file, reported as a claim about behaviour.** *"No `cached(` in
the route file"* is true. *"No cache"* is a different statement. The remedy is mechanical: **when
the question is about behaviour, follow the call, or say what you actually searched.**

**And the second instrument: reviewing from a diff is reviewing a DESCRIPTION of the file.**

A review of a test PR flagged a positive control as being placed *after* the assertions it was
meant to guard, which would have let them pass vacuously. **The guard was sixteen lines above
them.** In the patch the two hunks were separated and the guard read as a replacement for the code
it sat next to; in the assembled file it plainly dominated the assertion.

**Ordering is the property a diff shows worst** - it shows what changed, not what surrounds it -
and ordering is exactly what a guard depends on. So: **a review finding about sequence, scope or
dominance is checked against the file, never against the patch.**

**AND A THIRD: THE WORKING TREE IS NOT THE RECORD.**

A script added an eight-line header to eight SQL files. It decided their line endings by reading
the checked-out copy, which git serves as CRLF on this machine, and wrote that back. **The repo
stores those files as LF.** So every line of every file changed: **7,501 insertions for 64 lines of
intended change**, 4,758 of them in each of three translation files.

**Caught by reading `git show --stat` after committing, not by the commit succeeding.** The commit
was clean, the content was right, and the diff was unreviewable.

**The fix is to take the original bytes from git rather than from disk:** `git show <ref>:<path>`,
assert the ending you expect, prepend in **binary**. No text-mode round-trip, so nothing can be
re-encoded on the way through. Verified by diffing the result against the ORIGINAL - **+8 lines, 0
deletions per file** - rather than against the previous commit, whose diff is also whole-file
because it is undoing one.

**Why it belongs in 9h rather than beside it:** the check that spoke was the script's own line-ending
detection, and it was confidently wrong about the artifact it was editing. It is the same sentence as
the rest of this section with a different subject - **the thing in front of you is not the thing of
record** - and it is the third form of that today, after a page sweep that could not see a cron route
and a partial file listing that nearly struck a correct note.


**AND THE REASON TWO CLEAN REVIEWS KEEP MEETING A RED BUILD:**

> **A review reads the change. CI reads the change plus everything that was pointed at it.**

Twice on 2026-10-31 a change was cleared field by field by a second reader and then failed CI, both
times because a source-reading test elsewhere was anchored on a token the change had moved. **Neither
reader could have seen it by reading the diff**, because the thing that broke was not in it:

| the change | what broke | the anchor it used |
|---|---|---|
| an RSI data layer moved to `lib/` | `rsiWilderOracle:54` | the route's file PATH |
| thirteen prompt fields moved into a shared module | `aiFeedsUnknownNotEmpty:38` | the `rsi14` token that happened to FOLLOW the field it wanted |

**That is four source-pin breaks on provably-safe changes in one day** - also a rename and a
declaration style - and every one fired on the safe case while being blind to the dangerous one. A
pin on a neighbour cannot tell a move from a deletion, and stays green through a behaviour change
that keeps the text.

**What follows for a reviewer: clearing a diff is not clearing a change.** The question a reader
cannot answer is *what else names this?* - so for a move or a rename, grep the OLD name across
`__tests__` and `qa/` before claiming it is safe, or say plainly that you cleared the content and
not the references.


**What makes these 9h rather than 9j.** Each check SPOKE - it produced a confident finding that
was wrong - where 9j's checks stayed silent. The shared remedy is unchanged and is 9i's step 4: a
positive control, because a self-written check has no independence to borrow - subject to the
statement under this section's heading, which is what these two added.

### 9i. A STATISTIC MAXIMISED OVER MANY CANDIDATES, AND A NUMBER AN LLM REPORTS

> **Two instruments that return a confident wrong answer for structural reasons rather than by
> accident. Both cost real paid calls to learn, on #1818.**

#### A goodness-of-fit chosen as best-of-N is ~1.0 by construction

`lib/chartStructures.ts` already warns that a 2-point line is exact and says nothing. **The same
defect survives at 3 points once you search for the best triple:** fitting every 3-pivot
combination in a 200-candle window - about a thousand of them, both sides - and keeping the best
returned **r2 = 0.99998**. That is the multiple-comparisons problem wearing a goodness-of-fit
badge. It carried no information at all, and a fabrication test built on it would have produced a
complete, confident, meaningless result.

**Raw touch count failed identically.** Across 78 windows and 26 coin/timeframe pairs the best
line's touch count ran **36 to 109 out of 200, median 52** - every window contained a line a
quarter of its candles touched. Two classifier versions therefore found **zero** structureless
windows in real market data.

**THE FIX IS A NULL MODEL, NOT A BETTER THRESHOLD.** Score the real window against surrogates
built from its own volatility - shuffle the bar-to-bar returns, keep each bar's wicks and body -
and report how many surrogate standard deviations the real result sits above the surrogate mean.
That spread windows from **-1.01 to 6.35** where both earlier metrics saw no variation.

**And do not quote the grouping as evidence for the grouping.** "Group A is z>=3 and group B is
z<=0.5, and they do not overlap" is a tautology, and it is the sentence a reader will lift. The
non-circular evidence is the **spread**, and that a naive metric **disagrees** - the three noise
windows had 70, 83 and 91 touches against their own nulls of 82.9, 87.3 and 87.4.

#### Any absolute level an LLM reports is promptable; a ranking is not

Asking for structures with one added sentence - *"an empty list is a valid and correct answer"* -
produced **0 structures on a structured window AND 0 on a noise window**. Removing that sentence
produced **3 on both**. One neutral-looking line decided the entire output; the chart content did
not.

Scoring the reported **confidence level** has the same defect one layer down. Measured: a stern
preamble and a loose one moved mean confidence **0.68 to 0.76** while the separation statistic
stayed at chance.

**So pre-register a RANK statistic.** A prompt that shifts confidence globally moves both groups
together and leaves the ranking untouched - prompt-robust by construction. Fix the output length
too (always N candidates), so list length carries no signal and a permission sentence has nothing
to act on.

**How to apply:**

1. Before trusting any "best" fit, ask **how many candidates were searched**. More than a handful
   means the statistic needs a null, not a cutoff.
2. **Test prompt-robustness before committing spend** - two preambles over one group is a few
   calls and it is what tells a real effect from a wording effect.
3. **Retire a protocol for non-discrimination, in writing, while no outcome exists to favour.** On
   #1818 the first rule was retired when the second engine had produced zero results, and the
   0/0-and-3/3 table is recorded as the reason. A rule retired after the numbers arrive is
   indistinguishable from excusing whichever side lost.
4. **Blind the human check too.** A chart shown with our verdict on it measures agreement with a
   label, not judgement - which is why `scripts/bakeoff/render-blind.mjs` strips the group letter,
   the z, the symbol and even the price axis.
5. **ASSERT THE BALANCE OF EVERY NUISANCE VARIABLE. Do not eyeball it.** This is the most
   transferable lesson of the exercise and it cost two rounds.

   Round 1's group A was **entirely 4-hour**. So the timeframe label alone predicted the group, and
   the whole comparison measured nothing about structure: **hide the label and a trader cannot
   answer; show it and you have handed over the key.** The owner found it in one sentence, having
   already raised it in the original proposal - which is the part worth recording, because it was
   knowable before any spend.

   **Fixing it created two more confounds, and that is the real warning.** Balancing timeframes
   let 15m fill every group before the daily windows were reached, so no group contained a daily
   chart at all; the next attempt put 1h in exactly one group. **Both were caught only by
   assertions added after the first confound** - neither was visible in a summary table, and
   neither would have been noticed by looking at the fixtures.

   So: for every variable that is not the thing under test - timeframe, symbol, **position in the
   presentation order**, anything the subject can see - write an assertion that each group holds
   the same mix, and fail the run rather than the analysis. Round 2 balanced position as well as
   timeframe, which is the version worth copying. **A confound is not a flaw in the result; it
   means there is no result.**

### 9j. A ZERO IS A MEASUREMENT OF THE INSTRUMENT UNTIL A CONTROL SAYS OTHERWISE

Two findings from 2026-10-31, on #1818's Draw Structure work. They look unrelated - one is about
Postgres, one about `git grep` - and they are the same failure: **a check reported an absence, the
absence was the check's own blind spot, and the number it printed was identical to the number a
true absence would print.**

#### A PROD FUNCTION BODY CANNOT BE DIFFED AGAINST ITS REPO MIGRATION DIRECTLY

Before replacing `increment_ai_usage_impl` - the function that meters every Pro tool - the live
definition was dumped with `pg_get_functiondef` and compared against
`supabase/migrations/20260727e_ai_tool_pool.sql`. **It differed.** The live body was missing
comments the repo body has, and no migration in the repo explained it: `20260807b` only renames
the function (a rename preserves the body verbatim) and `20260907b` mentions it in a comment. That
is the exact shape of "someone edited this by hand in the dashboard", and the correct response to
that reading is to stop.

**It was not a hand-edit. Something in the apply path strips SQL comments before Postgres sees
them**, so `prosrc` comes back comment-free for everything:

| Check | Result |
|---|---|
| Functions in prod `public` carrying a `--` in `prosrc` | **0 of 14** |
| ^ re-measured 2026-11-08 (#2082) | **1 of 16** — `increment_ai_usage_impl` |
| `--` lines in the repo source of `lhq_grant_signup_trial` | 21 |
| `--` lines in the repo source of `lhq_record_api_health` | 3 |
| Normalised md5, prod live body vs repo body | **identical**, 7646 chars each side |
| Functions carrying a `/* ... */` block comment | **0 of 14** (QA) |
| Functions whose `prosrc` still contains newlines | **14 of 14** (QA) |

**CORRECTED 2026-11-08 (#2082): THE ZERO ABOVE NO LONGER HOLDS, AND THE REASON IS THE POINT.** The
owner later pasted `increment_ai_usage_impl` through the Supabase SQL editor, which does **not** strip
comments the way the apply path measured here does. So prod now has 1 function of 16 carrying a `--`.
**The stripping is a property of the apply path, not of Postgres** — which this section read as a
property of the database, and that reading is what expired. The newline control re-measured at 16 of
16, so `prosrc` is still the body; only the comment row moved. A raw body comparison would now flag
that one function as modified for a reason that is not a code change, and #2082 hit exactly that.

**THE NEWLINE ROW IS THE CONTROL AND IT IS NOT DECORATION.** Without it, "0 of 14 carry a
comment" is equally consistent with *`prosrc` is not the body you think it is* - a path that
flattened or re-serialised bodies wholesale would produce the same zero, and would make the md5
match above uninterpretable rather than convincing. Newlines survive in all 14, so formatting is
preserved and **only comments are removed**. That is what licenses the conclusion.

**BOTH COMMENT STYLES ARE STRIPPED, so a normaliser that only handles `--` will disagree with the
database in the other direction** - it will leave a block comment in the repo side that the live
side does not have, and report a difference that is not one. Strip `--` to end of line AND
`/* ... */` spans. (The hash recorded in `20261031a_draw_structure_usage.sql` is unaffected: that
body contains no block comments, so both normalisers agree on it. Checked, not assumed.)

**Postgres does not do this** - it stores a function body as given. So the stripping is ours, and
the consequence is that **every function in the database looks modified** when compared to its
migration. Anyone auditing a function against its source will reach the same wrong conclusion.

**The control is what separated the two readings, and it was nearly skipped.** "Prod differs from
the repo" and "every function in the database differs the same way" lead to opposite actions, and
only the second reading is available if you look at **one** function. The question that produced
it was *do the other instances show this too* - not *let me read the body more carefully*, which
is what the first reading invites.

**So, to compare a live function against a migration:** strip BOTH comment styles and collapse
whitespace on both sides, then hash - or compare only the statements. And **give that normalisation a positive
control**: a one-character code change must flip the hash while removing a comment must not. Both
were verified before the hash match above was believed.

**A corollary that bites the other way.** A comment stripper cannot tell `--` in code from `--`
inside a string literal, so a `--` in a `format()` template or an error message would be truncated
at that point, silently, and the function would still be created. Check for `--` inside string
literals before applying DDL here. Same family as 9d, pointed the other direction.

#### `git grep` RETURNS THE SAME ZERO BEFORE AND AFTER A PUSH

Two sessions independently searched for a string and both got a reassuring zero, **for unrelated
reasons, neither of which was the string being absent**:

| Who searched | What they searched | Why the zero was meaningless |
|---|---|---|
| Dev | `git grep` over the working directory | `git grep` searches **tracked** files; the file was new and untracked |
| QA | `git grep` over `origin/feature/draw-structure` | the pushed ref **predated the work** - the route did not exist on it |

The claim being checked happened to be true, which is the worst outcome: a false method agreed with
reality and would have been trusted the next time.

**QA's search carried a positive control and dev's did not**, which is the only reason one of the
two zeros was caught in the act: searching `RATE_LIMIT` in the same command returned 5 files, so
the mechanism was known to work and the absence was known to be real for that ref. Without that
line QA would have sent a false confirmation.

**The trap is that the command does not change, only the truth does.** `git grep X` is wrong
before a commit and right after it, with no change in output format and no error. So:

1. **To search code you have just written, search the working tree** - `rg`, or the Grep tool -
   never `git grep`.
2. **To search a ref, first prove the file is on that ref**: `git ls-tree -r <ref> -- <path>`. An
   empty listing means the search could not have found anything.
3. **Never chain on a grep's exit code.** `git grep` and `grep -c` exit 1 on zero matches, so
   `grep ... && npx tsc` silently skips the typecheck and `$?` reports the grep. This happened in
   the same session that wrote rule 1, and the printed "exit" was the grep's.

**Why this sits beside 9h rather than inside it.** 9h is *when a check disagrees with the artifact,
suspect the check first* - a check that **speaks**. This is a check that **stays silent**, which is
harder, because disagreement prompts investigation and agreement does not. The shared remedy is
9i's step 4: **a positive control, because a self-written check has no independence to borrow.**

### 9k. A PARTIAL CHECK THAT AGREES WITH YOU IS HOW A CORRECT RECORD GETS "CORRECTED"

> **9h is a check that speaks and is wrong. 9j is a check that stays silent. This is a check that is
> RIGHT about what it examined, and examined the wrong half of the answer.**

**And it is worse than a wrong check, because it destroys information rather than producing noise.**
A failed grep leaves the record standing and someone re-runs it. **A partial confirmation deletes
the record**, and nothing afterwards says a deletion happened.

#### The instance, 2026-10-31

A note recorded that the 404 page is permanently dark - it renders outside both root layouts, so it
never gets `RootDocument`'s `beforeInteractive` theme script and keeps its hardcoded
`data-theme="dark"` whatever the user stored.

Asked to add a graphic to that page, the obvious first step was to check whether the claim still
held. `app/(main)/not-found.tsx` was found, read, and **is** correctly themed - it sits inside
`app/(main)/layout.tsx`, which renders `RootDocument`. Conclusion drawn: the note is stale, strike
it.

**The note was about `app/global-not-found.tsx`, a second file that was never listed.** It serves
URLs outside the route tree, carries no theme script, and is still dark-only. PM measured it on
production while the correction was being written: the theme-init script occurs **0** times on
`/page-does-not-exist` and **2** times on `/faq` as the control.

**THIS PROJECT HAS TWO 404 FILES AND THEY DO NOT BEHAVE THE SAME.** That is the specific fact; the
general one is below.

#### The test

**Before striking a record, establish that you enumerated everything it could be about.** Not "I
found the thing it mentions and it is fine" - *"this is the complete set of files/routes/rows this
claim could refer to, and I checked all of them."*

1. **An `ls` of one guessed path is not an enumeration.** `app/not-found.tsx` and
   `app/(main)/not-found.tsx` were listed; `app/global-not-found.tsx` was not, because nothing
   prompted the third guess. Glob the pattern, do not list the candidates you thought of.
2. **A record that names a file is a lead, not a boundary.** The note said "outside both root
   layouts" - a description that matches a CLASS, and the class had a member nobody had seen.
3. **Agreement is the dangerous outcome, not disagreement.** A check that contradicts a record
   invites a second look. One that confirms your suspicion ends the enquiry, which is the same
   asymmetry as 9h's *"none of them resembled a tooling fault at the time"*.

**Why it belongs in this section rather than being a one-off.** Every other entry here is about a
check producing a wrong ANSWER. This one produced a right answer to a question that was not the one
being asked - and the cost lands on the record rather than on the work, which is the only failure
mode in §9 that is silent, permanent and self-congratulatory at the same time.

### 9l. A TOOL THAT NEVER RAN REPORTS THE SAME SILENCE AS A TOOL THAT PASSED

> **This is NOT 9d's mechanism and filing it there sends the reader to the wrong fix.** 9d's four
> instances are all *the check read the wrong text* - a real subject, and a matcher that cannot tell
> code from prose. The remedy is to strip comments or read the AST. **This one is the check
> reporting the wrong result of running at all**, and comment-stripping has nothing to do with it.

**Both halves happened within twenty minutes on 2026-10-31, on the same change, to the same person.**

**ONE: the gate failed and the wrapper said success.**

```
npx tsc --noEmit > out.txt 2>&1; echo "TSC_EXIT=$?"  &&  echo "--- errors ---"  &&  grep ...
```

`tsc` exited **2** with a real error. The harness summary for the whole command read **"exit code
0"** - correctly, because the last `echo` in the `&&` chain succeeded. **The compiler's failure was
true, recorded, and invisible to the line a reader would glance at.**

**TWO: the gate never started and the counter found nothing.**

```
npx next lint --max-warnings 9999
error: unknown option '--max-warnings'
LINT_EXIT=1   ...   "0 error lines"
```

`--max-warnings` is not a valid flag for this project's lint entry point. **eslint never ran**, so
the output held one usage error and no findings - and a filter counting `error` lines in that output
reported **zero**. *"0 errors"* from a tool that did not execute is byte-identical to *"0 errors"*
from a clean run.

**WHY THE PAIR MATTERS MORE THAN EITHER.** The first is a wrapper masking a real exit code; the
second is a counter measuring empty output. **They are opposite causes with the same symptom**, so
"check the exit code" fixes only the first and "read the output" fixes only the second.

**THE RULE: a tool's own exit code belongs in the text you read, and a count of findings is never
evidence the tool ran.** Print `EXIT=$?` immediately after the tool, before any pipe, filter or
`&&`, and read that line - not the harness summary, not a downstream count, not the absence of
output.

```bash
npx tsc --noEmit > out.txt 2>&1; echo "TSC_EXIT=$?"   # the tool's own status, first
grep -c "error TS" out.txt                            # the count, which is only meaningful after it
```

**Neither of these was caught by care.** Both were caught because the command happened to print
`EXIT=$?` into its own output and that line was read. The habit is cheap and nobody in this project
had it by default - QA hit the third instance the same day, with a `sed` edit that silently did not
apply while the suite went on reporting **16/16**, which would have shipped a report of a fix that
was never made.

**What this shares with the rest of §9**, and why it is here rather than in a tooling note: the
reported result was *consistent with success* and nothing about it looked like a tooling fault at
the time - 9h's *"none of them resembled a tooling fault"*, arriving one layer further out. The
subject was never measured, and the measurement said so in a place nobody reads.

**FOUR MORE INSTANCES, ONE DAY LATER (2026-11-05), ACROSS BOTH PM/DevOps AND Dev - "NOT YET" READ
AS "NOTHING."**

| who | the field | "not yet" | misread as |
|---|---|---|---|
| PM/DevOps | `gh pr ... .conclusion` | `null` while the run is `IN_PROGRESS` | no failure |
| Dev | `gh run list --branch` | empty, run created seconds earlier | no run exists |
| Dev | a pre-written echo, `(empty = none, so the gap is theoretical)` | the probe hadn't been re-run against current code | the gap stayed theoretical |
| QA | a single-file test count reported without the file list | file-scoped number, tree not yet re-run as a whole | a tree-scoped number |

**Same mechanism as the pair above, one field over.** There, a wrapper's own exit code was never
read. Here, a *second* field exists that distinguishes "the check has not run yet" from "the check
ran and found nothing" - `.status` next to `.conclusion`, a retry next to an empty list, a fresh run
next to a stale comment, a file list next to a count - and none of the four readers looked at it
before reporting the first field's silence as an answer.

**THE REMEDY, as a rule rather than four separate fixes: when a field can be null or empty for two
different reasons, read the field that tells you which reason, before reporting the first one.**
`gh pr checks` has one; a cumulative counter has its reset time ([[feedback_counters_need_their_window]]
elsewhere); a scoped measurement has its scope. The fix in every row above was not more care - it
was one more field, read before the claim was made.

### `app/api/usage-alarm` - the daily Supabase usage check (added 2026-12-17, changed 2026-12-23)

Cron-only (`x-cron-secret`, like the others), **one scheduled GET a day** from cron-job.org: `https://liquidity-hq.com/api/usage-alarm`. **This route looks cron-only with no in-app caller: it is not dead. It is scheduled by the cron-job.org job `LiquidityHQ - usage alarm` (section 2), live since 2026-12-17.**

**What it checks now (PM, 2026-12-23): the database size, with no token.** It reads the size with the service key the app already has (`lib/dbSize.ts`, the project's own metrics page) and emails the owner (`SPIKE_ALERT_RECIPIENTS`) at **80% of the plan's limit**: 500 MB, the Free plan's database size per project, from https://supabase.com/pricing (read 2026-12-23). If the size cannot be read it emails **once per failure streak**, not daily; the row (`usage-alarm`) and the freshness issue keep carrying the state. Every run leaves one row, "database N MB of 500 MB (P%); traffic: not measured".

**Outgoing traffic (egress) is NOT measured. Look at it by hand on the Supabase dashboard** (organisation, Usage; the Free plan allows 5 GB a month, and the organisation passed it on 2026-12-17 at 5.96 GB). The earlier version read the organisation usage through `SUPABASE_MGMT_TOKEN` and Supabase's Management API; that token was refused (organisations and projects: 403), the exact figure came from an undocumented dashboard endpoint, and a full-access token in an environment variable is not worth a usage warning. The route no longer reads `SUPABASE_MGMT_TOKEN`; the variable on `liquidity-hq-prod` can be removed. `lib/supabaseUsage.ts` stays for the row-over-threshold helper and as the starting point if Supabase ever documents an organisation usage endpoint that a limited token can read.

### The labels cache is 10 minutes, and an admin can flush it (added 2026-12-18)

The page words come from the label tables and are cached in the server for **10 minutes** (`LABELS_TTL_MS` in `lib/labelsServer.ts`, was shorter). A label row changed in the database therefore shows on the site within 10 minutes, or at once after an admin calls `POST /api/ops/labels-refresh` (admin-gated like the rest of `/api/ops`), which clears the cache. After applying a label migration on prod, call it once instead of waiting. On the dev environment only (`NEXT_PUBLIC_APP_ENV` is `dev`) the server warms English only, to keep the first request small.

**Since 2026-12-23 (#1651, `lib/labelsServer.ts`) a refresh reads only what changed.** English is read once and shared by every language; every 10 minutes the server asks for a row count and the rows whose `updated_at` is newer than the newest it holds, and reads a language whole on the first read, after a flush, after a failed or odd answer, when the count disagrees (a deleted or renamed key) and once a day. The trigger in `20261223a_touch_updated_at_on_label_edits.sql` stamps `updated_at` on every value change, so a hand-made fix in the database is seen at the next refresh. **After a hand-made label fix, the admin "refresh screen text" flush shows it at once** (a flush also makes the next read whole); without it the new word shows within about 10 minutes.

### A migration file's "NOT YET APPLIED" header is not the applied state (added 2026-12-23)

The header is written when the file is created and is not edited when the block is applied: 387 migration files carry "NOT YET APPLIED TO ANY DATABASE" and 47 test files read that phrase, so it is left as it is. **The applied state is what the database returns**: a `select key, locale, value from lhq_labels` (production) or `lhq_dev_labels` (dev) for the file's keys, and the list of what is held for a release is the migration table of its release PR. **The dev database can lack blocks that production has** (found 2026-12-23: 168 rows of seven files, `20261214n`, `20261215e`, `20261215g`, `20261221b`, `d`, `e`, `f`, were live on production and missing on dev): compare by parsing the file's DEV block tuples, reading the same keys from `lhq_dev_labels`, and comparing every value byte for byte (a row that differs because a later migration changed it is left alone); the production side is the same read on `lhq_labels`.

### Browser tests run on a local Supabase, not the cloud dev project (added 2026-12-18)

`.github/workflows/local-db-e2e.yml` starts a Supabase stack on the GitHub runner from `qa/localdb` (a snapshot of the dev `public` schema, a seed for the five fixture accounts, and the site labels in all ten languages copied from the live site's public `/api/labels`), builds the app against `http://127.0.0.1:54321` and runs the specs there. **A run sends 0 bytes to the cloud Supabase**, so test runs no longer spend the free organisation's egress. The app allows that loopback address in its Content Security Policy only for a loopback `http` URL (`next.config.ts`, `supabaseLocal`); a cloud URL still gets `https` and `wss` only. How to run it: Actions, "Local database e2e (QA)", Run workflow, input `spec` (a pattern), input `project` (`desktop` or `mobile`). Details and the regeneration steps for the snapshot: `qa/localdb/README.md`.

Measured on 2026-12-18 against the whole suite: Payments, News and alerts, AI, Arena (desktop 150 passed, mobile 109 passed) and Landing all ran with 0 failures except one News spec under investigation. The skips are rules in the specs (deployed-site only, billed AI calls, the reverted Arena redesign, fixture-A writers skipped on mobile), not missing data.

### Supabase free-organisation egress: what happened in December 2026 (added 2026-12-18)

The free organisation reached **119% of its monthly egress allowance** in December 2026. What we measured, so nobody re-derives it:
- The biggest single source was **re-reading the label tables** (about 5.2 GB in the month), not storage and not user data. Every cache miss re-read all labels in all languages.
- The browser tests added to it, because every run read the cloud dev project.
- The fixes: the labels cache above (10 minutes), English-only warm-up on dev, the daily usage alarm (warns at 70%), and the tests moving to the local Supabase above.

The lesson: **find which table or route the bytes come from before paying for a bigger plan**, and give anything that reads a table on every request a cache with a written lifetime. A usage figure on the dashboard is a month-to-date total, so read it with its window.
