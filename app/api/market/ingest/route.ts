import { NextResponse } from 'next/server';
import { checkCronAuth } from '@/lib/cronAuth';
import { recordApiHealth } from '@/lib/apiHealth';
import { MARKET_FEEDS, checkSampling } from '@/lib/marketFeeds';
import { writeSnapshot, readSnapshotChecked, mergeCoverage } from '@/lib/marketSnapshot';
import { ensureDryPowderAnalysis } from '@/lib/dryPowderAnalysis';
import { ensureDryPowderNumbers } from '@/lib/dryPowderSeries';
import { hlSnapshot, hlSweepStatus } from '@/lib/hlSweep';
import { warmMarketReads } from '@/lib/marketWarm';
import { refreshStoredBotInfo } from '@/lib/telegramBotInfo';

/* The only thing in this app that calls an exchange for the snapshot feeds (#1404).
 *
 * Every five minutes, from cron-job.org - see docs/INFRASTRUCTURE.md §2 for the
 * entry, and note the header: `x-cron-secret`, POST, fail-CLOSED. With no
 * CRON_SECRET configured `checkCronAuth` denies, so an unscheduled or
 * misconfigured caller gets 401 rather than silently driving exchange traffic.
 *
 * Page requests read `lhq_market_snapshot`; only this route writes it, and the
 * table has no insert or update policy for anon or authenticated, so that
 * division is enforced by the database rather than by everyone remembering it.
 *
 * ── THE BAN RISK GOVERNS THE DESIGN, NOT JUST THE CADENCE ───────────────────
 *
 * Moving exchange calls server-side concentrates onto ONE egress IP what used
 * to be spread over every visitor's. That is not hypothetical here:
 * app/api/market/klines' header records Binance already banning the qa and
 * staging IPs for /v3/klines - `binance:klines ok=false detail="418/429 after
 * 0/45"`. A scheduled job is the same concentration with a metronome. So:
 *
 *   - Only the registered feeds, which is the closed set in lib/marketFeeds -
 *     never a symbol or interval taken from a request.
 *   - Feeds run SEQUENTIALLY, not Promise.all. Two 49-symbol fan-outs fired
 *     together is a 98-request burst from one address every five minutes, which
 *     is what a rate limiter is built to notice. The job has 300 seconds and
 *     needs about two, so there is nothing to win by hurrying.
 *   - A rate-limited or banned run WRITES NOTHING and keeps the previous row.
 *   - And it says so: `stopped` is recorded to api_health as a FAILURE with the
 *     partial count, so a ban is visible in the data instead of looking like a
 *     quiet market. #228's lesson - an empty 200 for hours while the health
 *     table knew - is the one being avoided.
 */

type FeedOutcome = {
  key: string;
  written: boolean;
  ok: number;
  total: number;
  stopped?: true;
  /* A partial fan-out that was merged over the previous row rather than
     replacing it - coverage kept, and reported unhealthy. */
  partial?: true;
  keptFromPrevious?: number;
  /* The sampling verdict in the body as well as in api_health, so a run can be
     checked without a database read - QA asserts it from the response. */
  sampling?: string;
  error?: string;
};

export async function POST(req: Request) {
  if (!checkCronAuth(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  /* THE LIQUIDATION BANDS STAY WARM WITHOUT A VISITOR (#1263, PM 2026-12-24): the Hyperliquid sweep (lib/hlSweep.ts) used to start only when somebody asked for levels, took about 12.5 minutes, and the levels route refuses a sweep older than 40 minutes, so the first visitor after a quiet stretch met "not available" for those minutes (measured on the live site, 6 of 6 loads). This job already reaches production every five minutes; asking for the snapshot here starts a sweep when the data is old (lib/hlSweep.ts decides when: 22 minutes), and does nothing otherwise. It is not awaited (a sweep runs in the background, like the census) and it sits in a try: it can never fail or slow this run. Production only; the other services keep their 20 accounts and have no such job. */
  if (process.env.NEXT_PUBLIC_APP_ENV === 'prod') { try { hlSnapshot(); } catch { /* the ingest never fails because of the bands */ } }

  /* THE TELEGRAM BOT'S NAME IS KEPT FRESH IN THE STORE (lib/telegramBotInfo.ts): production only, at most once a day, not awaited, in a try: it can never fail or slow this run. */
  try { refreshStoredBotInfo(); } catch { /* the ingest never fails because of the bot's name */ }

  const outcomes: FeedOutcome[] = [];
  const health: Parameters<typeof recordApiHealth>[0] = [];

  for (const feed of MARKET_FEEDS) {
    try {
      const { payload, source, ok, total, stopped } = await feed.fetchLive();

      /* A run cut short by a rate limit is not a success with fewer rows (#665),
         and a fan-out that produced nothing is an outage, not an empty market.
         Either way the previous row stands: overwriting good data with a partial
         or empty payload would degrade the page for everyone on the strength of
         one bad minute, which is the rule app/api/econ-calendar/ingest already
         follows for the calendar snapshot. */
      if (stopped || ok === 0) {
        outcomes.push({ key: feed.key, written: false, ok, total, ...(stopped ? { stopped: true } : {}) });
        health.push({
          source: feed.health,
          category: 'market',
          ok: false,
          detail: stopped ? `${ok}/${total} then rate-limited - kept previous snapshot` : `${ok}/${total} - kept previous snapshot`,
          items: ok,
        });
        continue;
      }

      /* A PARTIAL run must not shrink coverage. `stopped || ok === 0` above
         catches a ban and a total failure; 37 of 49 with no 418 is neither, and
         before this it overwrote a full row and was reported healthy. Merge the
         symbols this run returned over the ones it did not, so coverage only
         grows - and a symbol that has stopped updating ages visibly in
         `dataAges` rather than disappearing. */
      const previousRead = ok < total ? await readSnapshotChecked(feed.key) : null;
      /* A FAILED READ OF THE PREVIOUS ROW IS UNKNOWN, NEVER 'NO ROW' (hunt M1): merging a partial run over an unreadable row would replace a full one with a partial one. The previous row stands. */
      if (previousRead === 'error') {
        outcomes.push({ key: feed.key, written: false, ok, total, error: 'previous snapshot unreadable - kept previous' });
        health.push({ source: feed.health, category: 'market', ok: false, detail: `${ok}/${total} - previous snapshot unreadable, kept previous`, items: ok });
        continue;
      }
      const previous = previousRead;
      const { payload: toWrite, kept } = previous
        ? mergeCoverage(previous.payload, payload)
        : { payload, kept: [] as string[] };

      await writeSnapshot(feed.key, toWrite, source);

      /* The declared sampling interval, checked against the data that just
         arrived. It does not block the write - a feed that changed shape is
         still the only data we have - but a drifted constant makes the overdue
         maths silently over-tolerant, so it is reported as unhealthy the day it
         happens rather than whenever someone notices the numbers look old. */
      const sampling = checkSampling(feed, toWrite);
      const partial = ok < total;
      outcomes.push({
        key: feed.key, written: true, ok, total,
        ...(partial ? { partial: true, keptFromPrevious: kept.length } : {}),
        sampling: (sampling.ok ? '' : 'DRIFT: ') + sampling.detail,
      });
      health.push({
        source: feed.health,
        category: 'market',
        /* A partial fan-out is NOT a healthy run with fewer items. Same rule the
           page routes already apply to `stopped` (#665): reported unhealthy, so
           twelve missing symbols cannot read as success. */
        ok: sampling.ok && !partial,
        detail: [
          `${ok}/${total}`,
          partial ? `PARTIAL - kept ${kept.length} symbol(s) from the previous snapshot` : '',
          sampling.ok ? '' : `SAMPLING DRIFT: ${sampling.detail}`,
        ].filter(Boolean).join(' - '),
        items: ok,
      });
    } catch (e) {
      /* One feed failing must not abandon the others - they are independent
         upstreams and a Bybit outage is not a reason to leave every row stale.
         The message only; no URL, which would carry parameters. */
      const message = e instanceof Error ? e.message : String(e);
      outcomes.push({ key: feed.key, written: false, ok: 0, total: 0, error: message.slice(0, 200) });
      health.push({ source: feed.health, category: 'market', ok: false, detail: message.slice(0, 200), items: 0 });
    }
  }

  /* ROW 205: THE LIQUIDATION BANDS' SWEEP SAYS HOW OLD ITS LAST GOOD ANSWER IS. A sweep that reaches fewer than half of the tracked accounts keeps the
     earlier snapshot and used to say nothing; the layer simply aged out. Its own health row now carries the age of the last good sweep and how the
     last one ended, and is not ok once the last good one is older than the bands accept (45 minutes, app/api/hl-levels/route.ts), so the health page
     and the freshness watch show it. Production only, where the sweep runs. */
  if (process.env.NEXT_PUBLIC_APP_ENV === 'prod') {
    try {
      const st = hlSweepStatus();
      const ageMin = st.lastGoodAt != null ? Math.round((Date.now() - st.lastGoodAt) / 60_000) : null;
      const last = st.lastRun ? `last run reached ${st.lastRun.reached} of ${st.lastRun.tracked}${st.lastRun.stopped ? ' (stopped: the venue kept refusing)' : ''}` : 'no run ended yet';
      health.push({
        source: 'hyperliquid:sweep', category: 'market',
        /* no good sweep yet is fine for a process up less than 30 minutes (a sweep of 3,000 accounts takes about 12.5), and a failure after that */
        ok: ageMin != null ? ageMin <= 45 : process.uptime() < 30 * 60,
        detail: `${ageMin != null ? `last good sweep ${ageMin} min ago (${st.goodAccounts} accounts)` : 'no good sweep yet'}; ${last}${st.running ? '; a sweep is running' : ''}`,
        items: st.goodAccounts ?? 0,
      });
    } catch { /* the ingest never fails because of the bands */ }
  }

  await recordApiHealth(health);

  /* THE DAILY DRY-POWDER TEXT (#1651 L103, lib/dryPowderAnalysis.ts): a cheap stored-row read on most runs; once a UTC day, after 02:00, one AI call writes it so /research never pays for it. It runs after the
     exchange feeds and never changes this job's answer: it reports its own outcome to api_health. */
  /* THE STABLECOIN NUMBERS (lib/dryPowderSeries.ts): refreshed here hourly so /research reads them from the store instead of fetching them live (#1651 L103). */
  void ensureDryPowderNumbers();   // not awaited: a read of the source takes 5-10 s once an hour and must not lengthen this job's answer (it never throws)
  /* OFF THE CRITICAL PATH (hunt M2): the once-a-day AI call can take up to 25 s plus the numbers read, which on that one run a day could pass the scheduler's time limit and mark this job failed. It starts here and
     reports its own outcome to api_health, like the numbers above; it never throws and is guarded against overlap. */
  void ensureDryPowderAnalysis();
  const dryPowder = 'background';

  /* THE SLOW FIRST ANSWERS STAY WARM (lib/marketWarm.ts): production only, not awaited, in a try: it can never fail or slow this run. It starts AFTER the feeds on purpose: the feeds run one after the other so that this address never sends a burst (see the header), and the RSI refresh is about 265 requests at once. */
  try { warmMarketReads(); } catch { /* the ingest never fails because of the warm-up */ }

  const written = outcomes.filter(o => o.written).length;
  /* 200 even when nothing was written: the job ran, and the scheduler's own
     success/failure should reflect whether the JOB is alive, not whether an
     exchange was answering. The per-feed detail is in the body and in
     api_health, which is where a failing upstream belongs. */
  return NextResponse.json({ ok: true, written, feeds: outcomes, dryPowder });
}
