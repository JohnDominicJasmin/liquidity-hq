import { test, expect } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, signedInContext, gotoSignedIn } from './_auth';
import { installPaidAiFence, assertNoUnstubbedPaidAi } from './_no-paid-ai';

/* #1767 / #1263: DOES THE ARENA SIGNAL'S BINANCE FALLBACK ACTUALLY RUN?
 *
 * Owner-reported: "Signal unavailable right now" under the Arena chart, intermittently. The Binance fallback
 * that was supposed to prevent it had never executed - `if (bySym) return fetchBybitKlines(...)` returns on
 * success and THROWS on failure, so the Binance line below it ran only for a coin Bybit does not list, which
 * is the one case where it is not a fallback. 44 of 49 coins are on both venues.
 *
 * ── WHY THIS HAS TO INJECT THE FAILURE ─────────────────────────────────────────────────────────────────────
 *
 * Loading /arena while Bybit is healthy exercises nothing: the primary answers and the fallback is never
 * reached, so the page looks identical before and after the fix. The only way to see the repair is to make
 * the primary fail. So the Bybit klines request is forced to 502 and Binance is left alone.
 *
 * Measured before writing this, so a failure here reads as a product defect rather than an egress problem:
 * `/api/market/klines?source=binance-futures` answers HTTP 200 from BOTH the production and the qa egress
 * (BTCUSDT, 15m and 1h). Binance futures 502/418 from this address is what #1059 recorded; it does not
 * reproduce today.
 *
 * ── THE THREE CASES, AND THE SECOND IS THE ONE THAT KEEPS THIS HONEST ──────────────────────────────────────
 *
 *   1. BOTH-VENUE COIN, Bybit down    -> a signal still renders, and the fallback says so in the console.
 *   2. BOTH VENUES DOWN               -> the failure message MUST still appear. A fix that made a real
 *                                        outage look like a working signal would be worse than the bug.
 *   3. BYBIT-ONLY COIN, Bybit down    -> the failure message, NOT a signal, and ZERO fallback log lines.
 *                                        The log count is what separates this from case 2: both end in the
 *                                        failure message, but only case 2 had a second venue to try. Without
 *                                        it, case 3 passes on any path that fails for any reason.
 *
 * WHAT CASE 3 DOES *NOT* PROVE, SINCE AN EARLIER VERSION OF THIS COMMENT CLAIMED IT DID. It read "a Binance
 * price for a 1000x-denominated symbol would be wrong by 1000x rather than merely absent", and used `hype`.
 * `BYBIT_SYMS.hype` is `HYPEUSDT` - not a 1000x symbol at all, so the cell proved the Bybit-only path and
 * nothing whatever about the price factor. It is `pepe` now, which is `1000PEPEUSDT` and so carries both
 * properties at once.
 *
 * The honest footnote is that there is no live 1000x risk to catch EITHER WAY: `BINANCE_SYMS` has no `pepe`
 * or `bonk` entry (lib/coins.ts - "Binance uses 1000x denomination - kept Bybit-only to avoid display
 * confusion"), so for the only two 1000x coins there is no second attempt for a wrong factor to apply to.
 * `symbolDenominationFactor` therefore stays unexercised by this spec BY DESIGN. That makes case 3 a
 * regression guard for whoever adds `pepe: '1000PEPEUSDT'` to the Binance map - a useful thing to be, and a
 * different claim from the one it used to make.
 *
 * usage: E2E_BASE_URL=https://liquidity-hq-qa.onrender.com npx playwright test arena-venue-fallback --project=desktop */

const FAILURE_TEXT = 'Signal unavailable right now';   // EMA_SIGNAL_FAILED, rendered at components/EMASignal.tsx:409
/* THE FALLBACK LINE, NOT THE PREFIX. This was '[useEMAStrategy]', which matches THREE lines in that
   file - the real fallback at :232 ("klines failed for X, falling back to Y"), plus 'compute failed:'
   at :848 and 'kline fetch failed:' at :913. So case 3, which asserts NO fallback was attempted,
   could see an unrelated error line and read it as a fallback. Matching the sentence that only the
   fallback emits is the fix; a prefix is a namespace, not an event. */
const FALLBACK_LOG = 'falling back to';                 // lib/useEMAStrategy.ts:232

/** Force one or both venues to fail on the klines route the hook calls. */
async function breakVenues(page: import('@playwright/test').Page, venues: Array<'bybit' | 'binance-futures' | 'okx'>) {
  await page.route('**/api/market/klines**', async (route) => {
    const src = new URL(route.request().url()).searchParams.get('source') ?? '';
    if (venues.some((v) => src.includes(v))) {
      /* 502 rather than an abort: the hook's own retry treats a 5xx as a venue failure, which is the
         condition #1080 recorded live. An aborted request is a different failure mode. */
      await route.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"forced by QA"}' });
      return;
    }
    try { await route.continue(); } catch { /* teardown race */ }
  });
}

async function arenaSignalState(page: import('@playwright/test').Page) {
  /* Read the card's own text rather than a screenshot: the failure state and a rendered signal are different
     strings in the same element, which is what makes this assertable at all. */
  return page.evaluate((failureText) => {
    const body = document.body.textContent ?? '';
    return { showsFailure: body.includes(failureText), bodyLength: body.length };
  }, FAILURE_TEXT);
}

for (const scenario of [
  /* 2 Jan 2027 (PM, full check 53184190013): since rows 346 and 366 BTC reads BINANCE FUTURES FIRST, so breaking only Bybit never reaches a handover (showsFailure false was right, but nothing was handed over). The venue that is broken is the first one: the handover goes to Bybit and a signal still renders. */
  { name: '1. both-venue coin with Binance futures (the first venue) down: the handover to Bybit runs and a signal renders', coin: 'btc', broken: ['binance-futures'] as const, expectFailure: false, expectLogs: 'some' as const },
  /* OKX IS A THIRD VENUE NOW (#1948/#1985), so "both venues down" no longer means every venue down.
     btc is BTC-USDT-SWAP on OKX, so leaving it up let the hook succeed there and no failure message
     appeared - the cell measured a fallback working rather than the failure path it names. */
  { name: '2. every venue down: the failure message must STILL appear', coin: 'btc', broken: ['bybit', 'binance-futures', 'okx'] as const, expectFailure: true, expectLogs: 'some' as const },
  /* PEPE IS NO LONGER BYBIT-ONLY, so this cell's PREMISE changed and not just its venue list.
     OKX lists it as `PEPE-USDT-SWAP` (#1948), measured - so a Bybit failure now DOES attempt a
     fallback, and `expectLogs: 'none'` asserted the opposite of what the code does. Breaking okx
     too makes the failure path reachable again, but the attempt is still made and still logged,
     so this is now 'some'.
     THE 1000x HALF IS WHY THIS COIN IS STILL RIGHT: `1000PEPEUSDT` is 1000x-denominated on Bybit,
     so one cell carries both the no-Binance-source case and the scaling guard. See the header -
     that half is a guard for a future Binance entry, not a measurement of today's code.
     There is no Binance source for pepe (BINANCE_HOLD), so it is absent from `broken` by fact
     rather than by choice. */
  { name: '3. coin with no Binance source, Bybit and OKX down: the failure message after a fallback attempt', coin: 'pepe', broken: ['bybit', 'okx'] as const, expectFailure: true, expectLogs: 'some' as const },
]) {
  test(`#1767 ${scenario.name}`, async ({ browser }) => {
    test.skip(test.info().project.name !== 'desktop', 'sets its own viewport');
    test.skip(!AUTH_READY, AUTH_SKIP_REASON);

    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const logs: string[] = [];
    page.on('console', (m) => { const t = m.text(); if (t.includes(FALLBACK_LOG)) logs.push(t); });

    await installPaidAiFence(page);
    /* After the fence, so these win: /arena polls the paid macro routes on load (#1632) and the fence is
       right to abort an unstubbed one. Stub rather than remove the fence. */
    for (const seg of ['macro-context', 'dry-powder', 'onchain']) {
      await page.route(`**/api/${seg}**`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    }
    await breakVenues(page, [...scenario.broken]);

    try {
      await gotoSignedIn(page, `/arena?coin=${scenario.coin}&tf=15m`);
      /* The hook retries before giving up, so the card's final state is not immediate. */
      await page.waitForTimeout(12_000);
      const state = await arenaSignalState(page);

      // eslint-disable-next-line no-console
      console.log(`#1767 ${scenario.coin} broken=[${scenario.broken.join(',')}] `
        + `showsFailure=${state.showsFailure} (expected ${scenario.expectFailure}) `
        + `fallbackLogs=${logs.length}${logs.length ? ' | ' + logs[0].slice(0, 120) : ''}`);

      if (scenario.expectFailure) {
        expect(state.showsFailure,
          `with ${scenario.broken.join(' and ')} down the card must still say "${FAILURE_TEXT}" - a fix that `
          + 'makes a real outage look like a working signal is worse than the bug it replaced')
          .toBe(true);

        /* THE 'none' BRANCH IS GONE, BECAUSE NO COIN CAN REACH IT ANY MORE.
           It asserted that a coin with only one venue logs no handover. Measured against lib/coins.ts
           after OKX landed (#1948/#1985): of 50 coins, 45 have THREE venues and 5 have two.
           ZERO have one. So "nothing to fall back to" is not a state the app has, and a branch for it
           is dead code asserting an impossible case - which TypeScript said out loud once case 3
           became 'some' (TS2367: '"some"' and '"none"' have no overlap).
           Removed rather than kept for symmetry: a case that cannot occur reads to the next person as
           a case that is covered. If a single-venue coin is ever added, this branch comes back WITH it
           and with a coin that exercises it.
           What remains is still a discriminator: every scenario now expects the handover to be
           announced, so an empty log means the break did not take and the cell measured nothing. */
        {
          expect(logs.length, 'both venues were broken, so the handover to the second must still have been '
            + 'announced before it failed too - no line means the Bybit break did not take')
            .toBeGreaterThan(0);
        }
      } else {
        expect(state.showsFailure,
          `with only Bybit down a signal must render: the Binance fallback should have answered. `
          + `"${FAILURE_TEXT}" on screen means the fallback still does not run`)
          .toBe(false);
        /* And it must have fallen back rather than merely succeeded - if the Bybit break did not take, the
           primary answered and this cell proves nothing. The console line is the evidence that the second
           venue was used. */
        expect(logs.length,
          'no [useEMAStrategy] fallback line was logged, so either the Bybit break did not take or the '
          + 'fallback did not run - in both cases this cell measured nothing')
          .toBeGreaterThan(0);
      }
    } finally {
      assertNoUnstubbedPaidAi(page, `#1767 ${scenario.coin}`);
      await ctx.close();
    }
  });
}
