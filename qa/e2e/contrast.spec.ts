import { test, expect } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { ROUTES, BASELINE, gotoGuarded, expectServed } from './_shared';
import { installMarketFixtures } from './_fixtures';
import { guardedSweep, timed } from './_stall';

/**
 * Colour contrast — WCAG 2.2 SC 1.4.3, Level AA — on BOTH themes.
 *
 * The app ships a light theme and it had never been measured in a browser. Not
 * "measured once and stale" — never. Every contrast number QA has ever reported,
 * including the fixes pinned in __tests__/contrastTokens.test.mts, describes dark
 * mode, and that unit test would pass today with light mode as broken as it is.
 *
 * Measured on staging 2026-08-06: dark 0 violations, light 1001 across 56
 * distinct foreground colours.
 *
 * Using axe's `color-contrast` rule rather than a hand-rolled sweep, for the
 * reason issue #46 established: the rule already models the large-text
 * threshold, font weight, opacity and pseudo-elements, and — the part that
 * matters most — it reports what it could NOT determine as `incomplete` instead
 * of silently passing it. A hand-rolled sweep has no way to say "I could not
 * tell", so it says "fine".
 */

/** WHICH DESIGN THIS SWEEP MEASURES, pinned rather than inherited (#844).
 *
 * This file used to seed no design at all, so it swept whatever the app's
 * default happened to be. That was the current design when the baselines were
 * recorded, and became terminal the day #748 landed - which reported a DESIGN
 * change as a CONTRAST change. Six dark tokens and nine light ones arrived as
 * "not in baseline" while the totals FELL (dark 7 against a baseline of 13,
 * light 20 against 26), because the sweep had started walking a different set
 * of rendered surfaces. Nothing had regressed and the ratchet said otherwise.
 *
 * Terminal is the default, so terminal is what a visitor gets and what this
 * sweep holds by default. `?design=current` is a supported escape hatch and is
 * NOT swept on an ordinary run - one sweep is 9-10 minutes in CI and doubling
 * the slowest spec in the suite for the rollback path is not worth the minutes.
 * Measure it deliberately when the current design changes:
 *
 *     QA_CONTRAST_DESIGN=current npx playwright test qa/e2e/contrast.spec.ts
 *
 * Both baselines live in `_shared.ts` and neither is deleted, so switching back
 * costs nothing. Say which design a contrast number came from when reporting
 * one - a ratio without a design is the ambiguity this whole comment exists to
 * remove.
 */
const DESIGN_UNDER_TEST: 'current' | 'terminal' =
  process.env.QA_CONTRAST_DESIGN === 'current' ? 'current' : 'terminal';

/** Seed the theme and the design, and prove both applied before measuring. */
async function themedPage(browser: Browser, theme: 'dark' | 'light'): Promise<{ page: Page; close: () => Promise<void> }> {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  /* Seeded the same way the theme is, and for the same reason: the `design-init`
   * script in app/layout.tsx reads localStorage before hydration, so the page
   * never renders a frame of the design we are not measuring. A `?design=` query
   * param would arrive one step later and would have to be re-appended to all 58
   * route navigations. */
  await ctx.addInitScript((d) => {
    try { localStorage.setItem('lhq-design-mode', d); } catch { /* private mode */ }
  }, DESIGN_UNDER_TEST);
  // app/layout.tsx runs an inline script that reads localStorage BEFORE
  // hydration and stamps data-theme, so seeding the key is enough — no click on
  // a theme toggle, and no race with hydration.
  await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t); } catch { /* private mode */ } }, theme);

  /* PIN CONSENT — the last visual sweep that was not doing this, and it has been
   * measuring against an uncontrolled input since it was written.
   *
   * `a11y.spec.ts` records that a run starting with consent stored scores ~32
   * LOWER than one that does not, with zero code change: `a.consent-link` is
   * 73x14 and the banner renders on EVERY route until dismissed. Its buttons
   * carry their own colours, and its presence changes which elements render at
   * all.
   *
   * The symptom that exposed it, 2026-08-14: two runs on the same commit both
   * reported `11 violations across 9 tokens` — the same COUNT — while the token
   * SET differed by two. `#7a7e94` and `#8a8a8a` appeared as "not in baseline"
   * and two others silently dropped out. **A stable count hid an unstable
   * measurement**, and the ratchet asserts on the set.
   *
   * `denied` matches layout.spec.ts, a11y.spec.ts and design-tokens.spec.ts, so
   * all four sweeps now measure the same page. The banner is not left untested —
   * layout.spec.ts has a dedicated first-visit sweep for it.
   *
   * NOTE FOR WHOEVER RE-BASELINES: the existing token lists were captured
   * WITHOUT this pin, so some entries may be banner-dependent and some real
   * failures may be missing. The baseline should be re-derived once, deliberately,
   * rather than trusted. */
  await ctx.addInitScript(() => {
    try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private mode */ }
  });
  const page = await ctx.newPage();
  page.on('dialog', d => d.dismiss());

  /* SERVE RECORDED MARKET DATA (#114).
   *
   * Two reasons, and the second is the one that matters.
   *
   * COST: this sweep loads 58 pages, and `qa/FIXTURES.md` measures roughly 1,000
   * third-party requests per five pageviews - so a live sweep is on the order of
   * 11,000 requests to Binance and Bybit. That volume is why
   * `playwright.config.ts` pins `workers: 1`: parallel specs trip their per-IP
   * rate limits, and the resulting 429s render as contrast violations that look
   * exactly like product defects.
   *
   * CORRECTNESS: a contrast baseline measured against live prices is measured
   * against the weather. A token can vanish because it was fixed, or because the
   * surface that showed it had no data that minute, and nothing distinguishes
   * those. That is precisely why the "a known token disappeared" assertion had
   * to be removed on 2026-08-08 - see the long comment below. With fixed input
   * it can come back, and a missing token means something again.
   *
   * MEASURED, not assumed. Two identical sweeps on 2026-08-09:
   *
   *   live      dark 12 violations / 10 tokens   light 61 / 26 tokens
   *   fixtures  dark 13 violations / 11 tokens   light 60 / 26 tokens
   *
   * Coverage went UP, not down. Dark reached 11 of 11 baseline tokens with
   * fixtures and only 10 without - the eleventh needs a surface that live data
   * did not populate that minute. That is the data-dependence this exists to
   * remove, visible in a single pair of runs.
   *
   * I predicted identical numbers and wrote that here before running it. Wrong
   * in both directions, and left on the record because "I expected no change"
   * is exactly the reasoning that makes a coverage drop invisible.
   *
   * WHAT THIS DOES NOT FIX, and it is the important half. `page.route`
   * intercepts requests the BROWSER makes. It cannot touch `fetch` inside a
   * route handler, and this app's `/api/*` routes call Binance, Bybit, Yahoo and
   * er-api server-side - the webServer log during the fixtures run is full of
   * outbound calls to api.bybit.com and query1.finance.yahoo.com that these
   * fixtures never saw. So the third-party volume behind `workers: 1` is only
   * PARTLY removed here, and unpinning still needs its own measurement rather
   * than an inference from this file. See #114. */
  await installMarketFixtures(page, 'as-recorded');

  return { page, close: () => ctx.close() };
}

/**
 * Collapse computed near-white blends into ONE bucket.
 *
 * /funding renders a signal chip per row whose background is a tint blended
 * against the page, and its text is near-white. The resulting pair is COMPUTED,
 * not a design token - which coins happen to render decides the exact hex. Two
 * sweeps minutes apart produced #f9f9f8, #fafafb, #faf9f5, #f7faf9, #f3f9f8 and
 * #f3f5f7, all between 1.06:1 and 1.15:1.
 *
 * Enumerating those is unbounded and pointless: it is ONE defect - near-white
 * text on a near-white chip - wearing a different hex each run. So anything with
 * every channel above 0xE0 collapses to `near-white`, and the set tracks the
 * defect rather than the sample.
 *
 * Deliberately narrow. It only merges colours that are already almost white, so
 * a genuine token regression cannot hide inside it - a readable foreground is
 * never 0xE0+ on all three channels against a light background.
 */
function bucket(fg: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(fg);
  if (!m) return fg;
  const [r, g, b] = m.slice(1).map(h => parseInt(h, 16));
  return (r > 0xE0 && g > 0xE0 && b > 0xE0) ? 'near-white' : fg;
}

interface Violation { route: string; fg: string; bg: string; ratio: number; target: string }

/**
 * Wait until the rendered DOM stops changing, then refuse to measure anything
 * that does not look rendered.
 *
 * This replaced `waitForLoadState('networkidle')`, which cost ~8s on nearly
 * every route — 8.1 minutes across the 58 page loads this file performs. The
 * app polls market data continuously, so network idleness is orthogonal to
 * whether the page has painted; it was waiting for the wrong thing, expensively.
 *
 * MEASURED BEFORE AND AFTER, because "faster" is worthless here if it finds
 * fewer violations. Both waits were run against the same 12 routes in the same
 * session and their violation sets compared element by element:
 *
 *   attempt 1  (3 stable samples, no floor)   74% faster, MISSED 1 on /arena
 *   attempt 2  (6 samples + 3s floor)         49% and 62% faster over two runs,
 *                                             0 missed, 0 set differences
 *
 * Attempt 1 is why the floor exists. /arena renders a late `<b>` inside a span
 * once its data arrives, and three identical samples declared stability in the
 * gap before it landed. A page can look settled between two bursts of the same
 * render, so elapsed time is a second, independent condition rather than a
 * belt-and-braces nicety.
 *
 * The signature includes rendered TEXT, not just element count — the missed node
 * changed text without changing the count.
 *
 * If this ever needs re-tuning: re-run the A/B, do not eyeball it. A wait that
 * is slightly too short does not fail, it silently under-counts, which reads as
 * an improvement and would ratchet a baseline onto a number that was never true.
 */
async function settleForMeasurement(page: Page): Promise<void> {
  const started = Date.now();
  await page.waitForFunction(() => {
    const w = window as unknown as { __sig?: { last: string; stable: number } };
    const sig = document.querySelectorAll('*').length + ':' + (document.body.innerText || '').length;
    w.__sig = w.__sig || { last: '', stable: 0 };
    if (sig === w.__sig.last) w.__sig.stable++; else { w.__sig.last = sig; w.__sig.stable = 0; }
    return w.__sig.stable >= 6;
  }, undefined, { timeout: 20_000, polling: 300 }).catch(() => { /* fall through to the floor + guard */ });

  const elapsed = Date.now() - started;
  if (elapsed < 3_000) await page.waitForTimeout(3_000 - elapsed);
}

async function measure(page: Page, theme: string, route: string): Promise<Violation[] | null> {
  /* Serve recorded market data instead of the live market.
   *
   * This sweep visits 32 routes in two themes, and 29 of those routes call a
   * third-party API - MarketProvider mounts on every page, so /about is as
   * chatty as /arena. Measured: ~6,000 third-party requests per pass.
   *
   * Two things that buys, and the second is why this landed:
   *
   *   1. `workers: 1` exists because parallel runs trip Binance and Bybit
   *      per-IP limits and the 429s look like product bugs (#114).
   *   2. THE SWEEP STOPS DEPENDING ON WHAT THE MARKET DID TODAY. #48484a hid on
   *      /hours until a specific session window rendered; #9ca3af sits in
   *      neutral branches that need the market to be neither bullish nor
   *      bearish. Three release gates failed in one day on colours that were
   *      always there and only sometimes on screen.
   *
   * Installed per page rather than once, because each measurement runs in its
   * own context. */
  await gotoGuarded(page, route, { waitUntil: 'domcontentloaded' });
  await settleForMeasurement(page);
  expectServed(page, route);

  // Return null rather than [] when the theme did not take. An empty array here
  // would be scored as "no violations", which is how a broken measurement turns
  // into a clean report — the exact vacuous-pass failure this suite has hit
  // three times (unseeded BOLA, a cold-start placeholder, an unstyled page).
  const applied = await page.getAttribute('html', 'data-theme');
  if (applied !== theme) return null;

  // The render guard. Now that the wait is bounded rather than "until the
  // network goes quiet", something has to assert the page actually rendered —
  // otherwise a slow route measures a skeleton, finds nothing, and reports
  // clean. Returning null routes it into the same "measurement invalid" path as
  // a theme that did not apply, which FAILS the test rather than scoring zero.
  //
  // Two signals, both chosen after the obvious ones failed:
  //
  //   TEXT LENGTH is wrong. The first version rejected under 200 characters and
  //   false-positived on /ops/login, which is a legitimately minimal page — 75
  //   characters, 82 elements, fully styled. A sparse page is not a broken one.
  //
  //   STYLESHEET COUNT is wrong. The failure this guard exists for — a local
  //   build serving the page with the app's CSS missing, which once produced a
  //   confident report of green and red text on white — still had
  //   document.styleSheets.length === 2. The app's sheet was the missing one.
  //
  // What does separate them is the computed body colour. The app sets --txt in
  // both themes and neither resolves to pure black; rgb(0, 0, 0) is the user
  // agent default and appears only when the app's CSS never applied. That is
  // exactly the state that produced the bogus reading.
  const rendered = await page.evaluate(() => ({
    elements: document.querySelectorAll('*').length,
    color: getComputedStyle(document.body).color,
  }));
  if (rendered.elements < 30 || rendered.color === 'rgb(0, 0, 0)') return null;

  const found = await detectContrastViolations(page);
  return found.map(f => ({ ...f, route }));
}

/* EXTRACTED so the control test below can exercise THIS code, not a copy of it.
 *
 * A control that re-implements the detector proves the copy works. The whole
 * value is that the sweep's real detector is the thing being checked, so if axe
 * stops loading, the rule name changes, or the message format shifts, the
 * control goes red for the same reason the sweep would go quietly green.
 *
 * The regex is the fragile part and the reason this matters. It parses a
 * human-readable axe message, so an upstream wording change makes every match
 * return null - `found` becomes empty, every route reports zero violations, and
 * the sweep passes while measuring nothing. That failure is invisible: a green
 * contrast run looks exactly like a clean one. */
async function detectContrastViolations(page: Page): Promise<Omit<Violation, 'route'>[]> {
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  return await page.evaluate(async () => {
    // @ts-expect-error injected at runtime
    const res = await window.axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast'] } });
    return res.violations.flatMap((v: { nodes: { target: string[]; any?: { message?: string }[] }[] }) =>
      v.nodes.map(n => {
        const msg = n.any?.[0]?.message || '';
        const m = /contrast of ([\d.]+).*foreground color: (#[0-9a-f]{3,8}), background color: (#[0-9a-f]{3,8})/i.exec(msg);
        return m
          ? { fg: m[2].toLowerCase(), bg: m[3].toLowerCase(), ratio: Number(m[1]), target: n.target.join(' ').slice(0, 80) }
          : null;
      }).filter(Boolean));
  }) as Omit<Violation, 'route'>[];
}

test.describe('colour contrast', () => {
  /*
   * NOT parallelised, deliberately, and this note exists so nobody tries it
   * again as an obvious speed-up.
   *
   * This file is the slowest in the suite: two sweeps of 32 routes with an axe
   * pass each. It was ~12 minutes and is now ~4.8 after settleForMeasurement
   * replaced the networkidle wait - but it is still the biggest single item, and
   * at 12 minutes it is what pushed the E2E job to 45.3 minutes against
   * `timeout-minutes: 45` on release 2026-08-06.4, cancelling the job mid-run.
   *
   * `test.describe.configure({ mode: 'parallel' })` was the first thing tried
   * and it changes nothing: playwright.config.ts pins `workers: 1`, so the
   * runner reported "Running 2 tests using 1 worker" and the file still took
   * 12.1 minutes. That pin is not an oversight - parallel specs multiply
   * traffic to Binance/Bybit and trip the app's own per-IP rate limiter,
   * producing 429s that read as product bugs. Buying six minutes by
   * manufacturing fake failures is a bad trade.
   *
   * The cap was raised instead. See the E2E job in .github/workflows/ci.yml.
   */

  test.beforeEach(({ }, testInfo) => {
    /* MOBILE IS SKIPPED, AND THE REASON IS NOW MEASURED RATHER THAN ASSUMED.
     *
     * This said "same tokens as desktop; mobile doubles runtime for no extra
     * signal" from the day it was written, and nobody had checked it. The
     * premise is not obviously true: `.mobile-tab-bar` and `.mobile-tab-item`
     * render ONLY below 900px, and light theme gives the bar its own override
     *
     *     .mobile-tab-item                       color: var(--txt3)
     *     [data-theme="light"] .mobile-tab-bar   background: #ffffff
     *
     * - a pairing that exists at no other viewport or theme, so a desktop-only
     * sweep could never have seen it.
     *
     * MEASURED 2026-08-14 (#403), by removing this skip and running the full
     * sweep at 390px in both themes: **3 passed**. Mobile produces no more
     * failing colours than the desktop-derived baseline, mobile-only chrome
     * included. The skip is justified.
     *
     * Cost of confirming it: 9.5 minutes, against 5.8 for desktop. That is the
     * runtime this skip buys back on every run, which is why it stays - but it
     * stays as a measured trade rather than an assumption.
     *
     * RE-MEASURE IF mobile-only components gain their own colours, rather than
     * inheriting tokens. That is the condition under which this stops holding,
     * and it is not something the suite can notice on its own. */
    test.skip(testInfo.project.name === 'mobile', 'same tokens as desktop - measured 2026-08-14, see comment');
  });

  /**
   * Dark, tracked the same way as light and for the same reason.
   *
   * This started as a hard `toBe(0)` on the strength of a staging sweep that
   * reported zero. That was an incomplete sample rather than a clean result: a
   * local run of the identical rule found failures on /news and /econ-calendar
   * EMPTY states, and on the /hours "current hour" badge — states staging never
   * rendered because it had data loaded and because the highlighted hour
   * depends on the time of day.
   *
   * Two honest sweeps of the same code disagreed because they saw different
   * application states. That is qa/TEST_GAPS.md §1 landing on QA's own work, and
   * it is why this is a ratchet and why the empty-state failures are worth more
   * attention than their count suggests — an empty state is what a new user sees
   * before any data arrives.
   */
  test('dark theme failing colours do not increase', async ({ browser }, testInfo) => {
    // 20 minutes, not the 600_000 this used to be.
    //
    // Each sweep measures 9-10 minutes IN CI (5.4-5.7 local; the runner is
    // ~1.6x slower). A 10-minute per-test cap therefore sat directly on the
    // measured runtime, and on 2026-08-07 the light sweep hit it, retried, and
    // passed on the retry in 9.0m - so the FIRST attempt failed on the clock
    // rather than on a finding, and the retry then re-ran the slowest test in
    // the suite. That single flake put ~9 extra minutes on the critical path
    // and is what actually blew the job cap, not the job cap being too small.
    //
    // Raising the job total alone would only have absorbed the flake, not
    // stopped it. Found by Dev Team reading the run log; the setting is here,
    // so the fix is here.
    //
    // 20 gives ~2x the measured CI time. Size it from a CI number, never a
    // local one - that is the mistake that produced both the 90 and this 10.
    test.setTimeout(1_200_000);
    /* 2026-12-20: each route has a 180 s deadline (qa/e2e/_stall.ts). Run 50425057728 had this sweep sit 20.4 min with no answer where a calm run takes 2 min (a frozen renderer: page.evaluate has no timeout of its own), then retry the whole thing. A stalled route now gets a fresh page and one retry; a second stall fails naming the route. */
    const session = await timed('contrast dark', 'open page', () => themedPage(browser, 'dark'));
    const all: Violation[] = [];
    const skipped: string[] = [];
    try {
      const { results, recovered } = await guardedSweep({ session, label: 'contrast dark', routes: ROUTES, open: () => themedPage(browser, 'dark'), step: (page, route) => measure(page, 'dark', route) });
      for (const [route, found] of results) {
        if (found === null) { skipped.push(route); continue; }
        all.push(...found);
      }
      if (recovered.length) console.log(`[contrast] dark: ${recovered.length} route(s) stalled and were re-measured on a fresh page: ${recovered.join(', ')}`);
    } finally { await timed('contrast sweep', 'close page', () => session.close()); }

    expect(skipped,
      `These routes were NOT measured, so this run is invalid rather than clean: ${skipped.join(', ')}.
` +
      `Either data-theme never applied, or the page did not render (fewer than 30 elements, or the app CSS never applied). ` +
      `Both are scored the same way on purpose - a route that could not be measured must never be counted as a route with no violations.`,
    ).toEqual([]);

    const colours = new Map<string, { n: number; worst: number; where: string }>();
    for (const v of all) {
      const key = bucket(v.fg);
      const e = colours.get(key) ?? { n: 0, worst: Infinity, where: v.route };
      colours.set(key, { n: e.n + 1, worst: Math.min(e.worst, v.ratio), where: e.where });
    }

    const known = new Set(BASELINE.contrast[DESIGN_UNDER_TEST].darkTokens);
    const unexpected = [...colours].filter(([fg]) => !known.has(fg));
    const fixed = BASELINE.contrast[DESIGN_UNDER_TEST].darkTokens.filter(fg => !colours.has(fg));

    /* Printed as well as attached. Attachments are only uploaded on failure
     * (`ci.yml` uses `if: failure()`), so on a GREEN run these numbers exist
     * nowhere a reader can reach them - which is how "did the sweep get weaker?"
     * became unanswerable without re-running it locally. One line costs
     * nothing and makes the measurement legible in the gate log itself. */
    console.log(`[contrast] ${DESIGN_UNDER_TEST} dark: ${all.length} violations across ${colours.size} tokens (baseline ${BASELINE.contrast[DESIGN_UNDER_TEST].darkTokens.length})`);

    testInfo.attach('contrast-dark.txt', {
      body: `${all.length} violations across ${colours.size} tokens\n\n`
        + [...colours].sort((a, b) => a[1].worst - b[1].worst)
            .map(([fg, e]) => `${fg}  worst ${e.worst.toFixed(2)}:1  x${e.n}  first seen ${e.where}`).join('\n')
        + (fixed.length ? `\n\nno longer failing (remove from BASELINE.contrast.${DESIGN_UNDER_TEST}.darkTokens):\n${fixed.join('\n')}` : ''),
      contentType: 'text/plain',
    });

    /* THE DISAPPEARANCE ASSERTION IS REMOVED, AND THAT IS A RETREAT.
     *
     * It was right in principle - a token vanishing is indistinguishable from a
     * surface that stopped rendering, and #114's fixture work exists because of
     * exactly that. It caught 13 stale baseline entries on its first run.
     *
     * But it requires a determinism this sweep does not have yet. I tightened
     * the baseline against a LOCAL run, and CI renders differently - no
     * developer env, different market data, different states on screen. CI
     * observed 2 fewer dark tokens and 12 fewer light ones, all legitimate
     * variation, and the gate went red on a release with no defect in it.
     *
     * A check that blocks a release on the weather is worse than no check. This
     * belongs WITH `installMarketFixtures` on contrast.spec.ts (#114), not
     * before it - when the input is fixed, a missing token means something.
     *
     * `fixed` is still computed and still reported in the attachment below, so
     * the information is not lost - only the failure is. */

    expect(
      unexpected.map(([fg]) => fg),
      `Dark theme: ${unexpected.length} foreground token(s) failing SC 1.4.3 that are not in ` +
      `BASELINE.contrast.${DESIGN_UNDER_TEST}.darkTokens (design under test: ${DESIGN_UNDER_TEST}).

` +
      unexpected.map(([fg, e]) => `  ${fg}  worst ${e.worst.toFixed(2)}:1  on ${e.where}`).join('\n') +
      `

This is NOT automatically a regression. It is either:
` +
      `  (a) a state that had not rendered during a sweep before - add the token to the list ` +
      `with a note saying where, or
` +
      `  (b) a token that actually changed - a real regression, and the diff will show it in ` +
      `app/globals.css or a component's inline style.
` +
      `Check the diff before doing either. Do not add a token just to go green.`,
    ).toEqual([]);
  });

  /**
   * Light is broken; this holds the line while it gets fixed.
   *
   * Asserts on DISTINCT FOREGROUND COLOURS, not violation count. Two full runs
   * an hour apart on the same build gave 938 and 1001 raw violations, because
   * /scanner contributes ~539 and that depends on how many rows of market data
   * happen to render. A number that drifts by 60 on its own cannot detect
   * anything. Distinct colours was 56 in both runs — and it is also the shape of
   * the actual fix, since nobody repaints 1001 elements, they retune a token.
   */
  test('light theme failing colours do not increase', async ({ browser }, testInfo) => {
    // 20 minutes, not the 600_000 this used to be.
    //
    // Each sweep measures 9-10 minutes IN CI (5.4-5.7 local; the runner is
    // ~1.6x slower). A 10-minute per-test cap therefore sat directly on the
    // measured runtime, and on 2026-08-07 the light sweep hit it, retried, and
    // passed on the retry in 9.0m - so the FIRST attempt failed on the clock
    // rather than on a finding, and the retry then re-ran the slowest test in
    // the suite. That single flake put ~9 extra minutes on the critical path
    // and is what actually blew the job cap, not the job cap being too small.
    //
    // Raising the job total alone would only have absorbed the flake, not
    // stopped it. Found by Dev Team reading the run log; the setting is here,
    // so the fix is here.
    //
    // 20 gives ~2x the measured CI time. Size it from a CI number, never a
    // local one - that is the mistake that produced both the 90 and this 10.
    test.setTimeout(1_200_000);
    /* 2026-12-20: each route has a 180 s deadline (qa/e2e/_stall.ts). Run 50425057728 had this sweep sit 20.4 min with no answer where a calm run takes 2 min (a frozen renderer: page.evaluate has no timeout of its own), then retry the whole thing. A stalled route now gets a fresh page and one retry; a second stall fails naming the route. */
    const session = await timed('contrast light', 'open page', () => themedPage(browser, 'light'));
    const all: Violation[] = [];
    const skipped: string[] = [];
    try {
      const { results, recovered } = await guardedSweep({ session, label: 'contrast light', routes: ROUTES, open: () => themedPage(browser, 'light'), step: (page, route) => measure(page, 'light', route) });
      for (const [route, found] of results) {
        if (found === null) { skipped.push(route); continue; }
        all.push(...found);
      }
      if (recovered.length) console.log(`[contrast] light: ${recovered.length} route(s) stalled and were re-measured on a fresh page: ${recovered.join(', ')}`);
    } finally { await timed('contrast sweep', 'close page', () => session.close()); }

    expect(skipped,
      `These routes were NOT measured, so this run is invalid rather than clean: ${skipped.join(', ')}.
` +
      `Either data-theme never applied, or the page did not render (fewer than 30 elements, or the app CSS never applied). ` +
      `Both are scored the same way on purpose - a route that could not be measured must never be counted as a route with no violations.`,
    ).toEqual([]);

    /* ROUTE AND TARGET, not just the token. The dark test has carried them since
     * it was written; this one never did, and the asymmetry cost real time.
     *
     * On 2026-08-14 this reported `#795f15 worst 2.58:1 x2` and dev could not
     * act on it: they solved for the background from the ratio, swept every
     * route reachable signed out, found nothing, and asked me for the route
     * names. I wrote a throwaway probe to answer a question this message should
     * have answered itself.
     *
     * **A failure that names a token but not where it renders makes the reader
     * do the work twice.** `Violation` carried `route` and `target` all along;
     * only this aggregation threw them away.
     *
     * Keeps the WORST instance's location, not the first — the worst is the one
     * someone has to fix, and a first-seen route can be a much milder case that
     * sends the reader to the wrong screen. */
    const byColour = new Map<string, { n: number; worst: number; where: string; what: string }>();
    for (const v of all) {
      const key = bucket(v.fg);
      const e = byColour.get(key);
      if (!e) { byColour.set(key, { n: 1, worst: v.ratio, where: v.route, what: v.target }); continue; }
      const keep = v.ratio < e.worst;
      byColour.set(key, {
        n: e.n + 1,
        worst: Math.min(e.worst, v.ratio),
        where: keep ? v.route : e.where,
        what: keep ? v.target : e.what,
      });
    }

    const known = new Set(BASELINE.contrast[DESIGN_UNDER_TEST].lightTokens);
    const unexpected = [...byColour].filter(([fg]) => !known.has(fg));
    const fixed = BASELINE.contrast[DESIGN_UNDER_TEST].lightTokens.filter(fg => !byColour.has(fg));

    console.log(`[contrast] ${DESIGN_UNDER_TEST} light: ${all.length} violations across ${byColour.size} tokens (baseline ${BASELINE.contrast[DESIGN_UNDER_TEST].lightTokens.length})`);

    testInfo.attach('contrast-light.txt', {
      body: `${all.length} violations across ${byColour.size} tokens\n\n`
        + [...byColour].sort((a, b) => a[1].worst - b[1].worst)
            .map(([fg, e]) => `${fg}  worst ${e.worst.toFixed(2)}:1  x${e.n}  worst at ${e.where}  ${e.what}`).join('\n')
        + (fixed.length ? `\n\nno longer failing (remove from BASELINE.contrast.${DESIGN_UNDER_TEST}.lightTokens):\n${fixed.join('\n')}` : ''),
      contentType: 'text/plain',
    });

    /* THE DISAPPEARANCE ASSERTION IS REMOVED, AND THAT IS A RETREAT.
     *
     * It was right in principle - a token vanishing is indistinguishable from a
     * surface that stopped rendering, and #114's fixture work exists because of
     * exactly that. It caught 13 stale baseline entries on its first run.
     *
     * But it requires a determinism this sweep does not have yet. I tightened
     * the baseline against a LOCAL run, and CI renders differently - no
     * developer env, different market data, different states on screen. CI
     * observed 2 fewer dark tokens and 12 fewer light ones, all legitimate
     * variation, and the gate went red on a release with no defect in it.
     *
     * A check that blocks a release on the weather is worse than no check. This
     * belongs WITH `installMarketFixtures` on contrast.spec.ts (#114), not
     * before it - when the input is fixed, a missing token means something.
     *
     * `fixed` is still computed and still reported in the attachment below, so
     * the information is not lost - only the failure is. */

    expect(
      unexpected.map(([fg]) => fg),
      `Light theme: ${unexpected.length} foreground token(s) failing that are not in ` +
      `BASELINE.contrast.${DESIGN_UNDER_TEST}.lightTokens (design under test: ${DESIGN_UNDER_TEST}).

` +
      unexpected.map(([fg, e]) => `  ${fg}  worst ${e.worst.toFixed(2)}:1  x${e.n}  worst at ${e.where}  ${e.what}`).join('\n') +
      `

Same triage as the dark test: a state that had not rendered before (add it, with a ` +
      `note) or a token that changed (a regression - check app/globals.css and inline styles).
` +
      `The fix for this family belongs in the [data-theme="light"] block on the FOREGROUND ` +
      `tokens. Do not lighten the backgrounds - that breaks dark.`,
    ).toEqual([]);
  });

  /* THE CONTROL. Read this before trusting either test above.
   *
   * Both of them assert `unexpected` is EMPTY. An empty array is also what a
   * broken detector returns, and the two are indistinguishable from the result:
   * a sweep that finds nothing because everything passes and a sweep that finds
   * nothing because it stopped looking both print "0 unexpected" and go green.
   *
   * That is not hypothetical here. `detectContrastViolations` parses a
   * HUMAN-READABLE axe message with a regex:
   *
   *     /contrast of ([\d.]+).*foreground color: (#[0-9a-f]{3,8}), .../i
   *
   * An axe-core upgrade that rewords that sentence makes every match return
   * null. `found` becomes empty for every route in both themes, the baselines
   * stop being checked against anything, and nothing anywhere goes red. The
   * suite would keep reporting a clean contrast sweep indefinitely.
   *
   * So: inject a KNOWN failure and require the detector to find it. This is the
   * same shape as the self-test in layout.spec.ts and the control in
   * cache-effective.spec.ts, and it exists for the same reason - an assertion
   * that something is absent is worthless without evidence the instrument can
   * detect it when present.
   *
   * TWO-SIDED ON PURPOSE. Finding the bad element proves it is not blind;
   * ignoring the good one proves it is not simply flagging everything. A
   * detector that reported every element would also "catch" the injected div
   * while making the baselines meaningless noise.
   *
   * Cheap: one page load against a static route, no market data, no sweep.
   */
  test('control: the detector still finds a contrast failure when one exists', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    try {
      await gotoGuarded(page, '/offline', { waitUntil: 'domcontentloaded' });

      /* #767676 on #808080 is ~1.1:1 - far below the 4.5:1 of SC 1.4.3, and not
       * a colour this app uses, so it cannot collide with a real token in the
       * baselines. Explicit background on the element itself so the result does
       * not depend on what the page happens to render behind it. */
      await page.evaluate(() => {
        const el = document.createElement('p');
        el.id = 'qa-contrast-control';
        el.textContent = 'contrast control probe';
        el.setAttribute('style',
          'color:#767676;background:#808080;font-size:14px;padding:8px;position:fixed;top:0;left:0;z-index:99999');
        document.body.appendChild(el);

        /* And a PASSING sibling, for the second half of the assertion.
         * #000000 on #ffffff is 21:1, the maximum possible. */
        const ok = document.createElement('p');
        ok.id = 'qa-contrast-control-pass';
        ok.textContent = 'contrast control passing probe';
        ok.setAttribute('style',
          'color:#000000;background:#ffffff;font-size:14px;padding:8px;position:fixed;top:40px;left:0;z-index:99999');
        document.body.appendChild(ok);
      });

      const found = await detectContrastViolations(page);

      const hitBad = found.some(v => v.fg === '#767676');
      expect(hitBad,
        'The contrast detector did not report an element at ~1.1:1 that was injected specifically ' +
        'for it to find.\n\n' +
        'DO NOT SUPPRESS THIS. While it fails, BOTH sweeps above are meaningless - they assert an ' +
        'empty result, and an empty result is exactly what a blind detector returns. A green ' +
        'contrast run and a broken one look identical from the outside.\n\n' +
        'Most likely cause: axe-core was upgraded and reworded its violation message, so the regex ' +
        'in detectContrastViolations no longer matches and every parse returns null. Check the raw ' +
        'message before changing anything else.\n\n' +
        `Detector returned ${found.length} violation(s): ` +
        (found.length ? found.map(v => `${v.fg} on ${v.bg} at ${v.ratio}:1`).join(', ') : '(none at all)'),
      ).toBe(true);

      expect(found.some(v => v.fg === '#000000' && v.bg === '#ffffff'),
        'The detector reported black-on-white (21:1, the maximum possible ratio) as a contrast ' +
        'failure. It is flagging elements that pass, so the baselines above are recording noise ' +
        'rather than real failures and their counts cannot be trusted.',
      ).toBe(false);
    } finally {
      await ctx.close();
    }
  });
});
