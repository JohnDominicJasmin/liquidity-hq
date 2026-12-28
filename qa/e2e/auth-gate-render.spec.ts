import { test, expect } from '@playwright/test';
import { FIXTURES, AUTH_READY, AUTH_SKIP_REASON, signedInContext } from './_auth';
import { installPaidAiFence, assertNoUnstubbedPaidAi } from './_no-paid-ai';
import { takePlaces, givePlacesBack } from './_placesLock';

/* #1742 / #1740: THE AUTH GATES - DOES THE COPY REACH A CRAWLER, AND CAN A SUBSCRIBER REACH A BUY BUTTON?
 *
 * #1742 removed two `if (loading)` branches that returned a full-page spinner FROM THE SERVER, so neither `/`
 * nor `/upgrade` sent content to a client that does not run JavaScript. Production before the change: `/` 47
 * words and 0 h1, `/upgrade` 64 words and 0 h1, against `/learn`'s 1,548 and 1.
 *
 * ── WHY THIS SPEC EXISTS RATHER THAN A SCREENSHOT PASS ─────────────────────────────────────────────────────
 *
 * The behaviour that matters is a FLASH, and an end-state assertion cannot see it. `/upgrade` used to show a
 * Pro account checkout buttons while the subscription read was outstanding (#1309 item 12, whose own comment
 * says "fix before they open" - and Whop is what opens next). #1742 keeps that closed by disabling the reveal
 * until `purchaseReady`. An assertion that runs AFTER the entitlement read settles would pass on code that
 * flashed an enabled buy button for 400ms, which is precisely the defect.
 *
 * SO THE PRO CELL SAMPLES ON A TIMER FROM NAVIGATION, NOT AFTER A `waitFor`. It deliberately does NOT use
 * `gotoSignedIn`, which waits 4s and then waits out the onboarding loader - by which time the window being
 * measured has closed on its own and every sample reads the settled state.
 *
 * ── THE PRO INVARIANT IS BINARY, WHICH IS WHY IT IS THE ONE ASSERTED ───────────────────────────────────────
 *
 * `entitlementsLoading` is internal, so a spec cannot assert "disabled WHILE loading" without reaching into
 * React state. It does not need to: for a Pro account the correct behaviour is that a buy button NEVER enters
 * the DOM at any point - the reveal is disabled until `purchaseReady`, and once the read settles `isPro`
 * replaces the page with the redirect. So the invariant is "no billing choices in any sample, ever", which is
 * observable, has no timing assumption of its own, and fails on exactly the defect.
 *
 * Verified in source on the branch before this was written, which is what makes the invariant safe to assert:
 * `setPlansOpen(true)` has ONE call site (the reveal button), both buy-button clusters sit behind
 * `plansOpen && <>`, `choosePlan` is reachable only from those buttons, `whopUrl` requires a selected plan,
 * and no URL parameter selects one. One door, and it is the gated one.
 *
 * usage: E2E_BASE_URL=https://liquidity-hq-qa.onrender.com npx playwright test auth-gate-render --project=desktop
 *        (desktop only - the cells set their own viewports) */

/* 27 Dec (#3654): the reveal button ("Get Pro", then the plan list) is gone. /upgrade now shows the two plan rows and ONE buy button from the start; the button is DISABLED until the account
 * state is known (purchaseReady) and the prices are in, and the checkout panel opens only after a press. The rules this spec guards are the same, on the new controls:
 *   - a Pro account never has an ENABLED buy button and never has the checkout panel, at any sample from navigation (step 5);
 *   - nobody has an enabled buy button before the account read has answered; after it, a signed-in free account can press it and the panel opens, a signed-out visitor is sent to /login (steps 3-4). */
const REVEAL = '[data-testid="upgrade-buy"]';
const BILLING = '[data-testid="checkout-method-panel"]';
/* #2305: while auth or the entitlement read is outstanding the slot is a quiet PLACEHOLDER, not a disabled button, so the undecided window now reads `pending` (this selector), not `disabled`. A cell that only looked for `disabled` stopped exercising the gate and failed as NOT EXERCISED (release run 43595134120). */
const PENDING = '[data-testid="upgrade-plans-pending"]';

/* THE REVEAL DOES NOT EXIST ON AN ENVIRONMENT WITH NO CHECKOUT URL, AND THREE CELLS HERE ARE ABOUT THE REVEAL.
 *
 * `app/upgrade/page.tsx:446` wraps it in `{CHECKOUT_CONFIGURED && (`, where `CHECKOUT_CONFIGURED = isProBuyable()`
 * - the same value `/api/version` reports as `proBuyable`. So on a build with no Whop monthly URL the button is
 * not rendered at all, and steps 3, 4 and 5 are unanswerable rather than failing.
 *
 * Measured 2026-10-24: qa `fb6419e` reports proBuyable TRUE, staging `4220541` reports FALSE, production
 * `9a7fed1` reports FALSE. Run against staging without this gate, the three cells failed with "the reveal
 * button is not on the page" and "the undecided window was never observed" - correct refusals, and they read
 * exactly like product defects to anyone who did not check the flag first.
 *
 * SO THEY SKIP WITH THE REASON, WHICH IS #1413's COMPLAINT APPLIED TO MY OWN SPEC: a spec that fails for a
 * missing credential or a missing configuration costs the next person a triage pass and teaches them to ignore
 * red. Skipping names the environment; failing blames the code.
 *
 * Asked ONCE per run and cached - `/api/version` is cheap but a free-plan staging host cold-starts, and twelve
 * cells each waking it is a minute of nothing. */
let proBuyableCache: boolean | null = null;
async function checkoutConfigured(): Promise<boolean> {
  if (proBuyableCache !== null) return proBuyableCache;
  const base = (process.env.E2E_BASE_URL ?? '').replace(/\/$/, '');
  if (!base) return (proBuyableCache = true); // local run: let the cells speak for themselves
  try {
    const res = await fetch(`${base}/api/version`, { cache: 'no-store', signal: AbortSignal.timeout(180_000) });
    const v = await res.json();
    /* Undecided reads as CONFIGURED, deliberately: a flag we could not read must not silently disable three
       cells. A false negative here hides the gate test; a false positive merely fails loudly. */
    proBuyableCache = v?.configured?.proBuyable !== false;
  } catch {
    proBuyableCache = true;
  }
  return proBuyableCache;
}

const NO_CHECKOUT_REASON =
  'the reveal is gated on isProBuyable() (app/upgrade/page.tsx:446) and /api/version reports proBuyable=false '
  + 'on this environment, so the button is not rendered and steps 3-5 are unanswerable here. Run them against a '
  + 'build with the Whop monthly URL set - qa had it on 2026-10-24.';

/* The Pro cell samples every 40ms for 6s. 40ms because the thing being caught is a frame, and 6s because the
   entitlement read plus the redirect comfortably fits inside it on the qa database - the sampler stops early
   once the page has clearly left the undecided state, so a fast settle does not cost six seconds. */
const SAMPLE_MS = 40;
const SAMPLE_WINDOW_MS = 6000;

interface Shot { t: number; reveal: 'absent' | 'disabled' | 'enabled' | 'pending'; billing: boolean; buyButtons: number; offer: boolean; url: string }

async function sampleUntilSettled(page: import('@playwright/test').Page): Promise<Shot[]> {
  const shots: Shot[] = [];
  const t0 = Date.now();
  while (Date.now() - t0 < SAMPLE_WINDOW_MS) {
    let shot: Shot;
    try {
      shot = await page.evaluate(([revealSel, billingSel, pendingSel]) => {
        const r = document.querySelector(revealSel) as HTMLButtonElement | null;
        const billing = document.querySelector(billingSel);
        return {
          t: 0,
          reveal: !r ? (document.querySelector(pendingSel) ? 'pending' as const : 'absent' as const) : r.disabled ? 'disabled' as const : 'enabled' as const,
          billing: !!billing,
          offer: !!document.querySelector('.uo-top'),
          /* Any element inside the billing choices that would start a payment. Counted rather than asserted
             present/absent, so a partial render shows up as a number instead of a boolean. */
          buyButtons: billing ? billing.querySelectorAll('button, a[href]').length : 0,
          url: location.pathname,
        };
      }, [REVEAL, BILLING, PENDING]);
    } catch {
      /* A navigation mid-evaluate destroys the execution context. That is not a failure - it is the redirect
         this cell expects - so the sample is skipped rather than throwing. */
      await page.waitForTimeout(SAMPLE_MS);
      continue;
    }
    shots.push({ ...shot, t: Date.now() - t0 });
    /* Left the undecided state: either the redirect happened, or the page settled into a usable upgrade page. */
    if (shot.url !== '/upgrade' || shot.reveal === 'enabled') break;
    await page.waitForTimeout(SAMPLE_MS);
  }
  return shots;
}

/* ── STEP 5: THE ONE THAT MATTERS ─────────────────────────────────────────────────────────────────────────── */

test('#1742 step 5: a Pro account never has a buy button in the DOM on /upgrade, sampled from navigation', async ({ browser }) => {
  test.skip(test.info().project.name !== 'desktop', 'sets its own viewport');
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.skip(!(await checkoutConfigured()), NO_CHECKOUT_REASON);

  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await installPaidAiFence(page);
  try {
    /* THE ENTITLEMENT READ IS SLOWED ON PURPOSE, AND WITHOUT THIS THE CELL PROVES NOTHING.
     *
     * Measured on qa fb6419e before this was added: 70 samples over 5,966ms, billing present in 0, reveal
     * enabled in 0 - a clean pass, and a vacuous one. `reveal` read **absent** in all 70 samples, because for
     * a Pro account `isPro` replaces the whole page with the redirect, so the button never exists. The cell
     * was green whether the gate worked or whether the page had never rendered at all.
     *
     * The window that matters is `user` set AND `entitlementsLoading` true AND `isPro` not yet true, and on qa
     * it closed before the first sample at 166ms. `entitlementsLoading` is cleared by the `user_subscriptions`
     * read in components/AuthProvider.tsx, so delaying THAT request widens the window to something samplable.
     *
     * This slows the real read rather than faking a state - the page follows its own code path, just later.
     * Which is the requirement I put on #1737's control and failed to apply here: inject, do not observe. */
    const ENTITLEMENT_DELAY_MS = 2500;
    await page.route('**/rest/v1/*user_subscriptions*', async (route) => {
      await new Promise((r) => setTimeout(r, ENTITLEMENT_DELAY_MS));
      await route.continue();
    });

    /* `commit` rather than `load`: sampling must start as early as the document exists, because the defect
       lives in the first few hundred milliseconds. */
    await page.goto('/upgrade', { waitUntil: 'commit' });
    const shots = await sampleUntilSettled(page);

    expect(shots.length, 'no samples were taken - the sampler itself failed').toBeGreaterThan(3);

    /* THE CELL MUST PROVE IT SAW THE UNDECIDED STATE, or it fails as NOT EXERCISED rather than passing as NOT
       BREACHED. A reveal that is `absent` throughout means the page went straight to the redirect and the gate
       was never put to the question - which is exactly the pass this cell returned before the delay existed. */
    const sawGate = shots.filter((s) => s.url === '/upgrade' && s.offer && s.reveal !== 'enabled');
    expect(sawGate.length,
      `the undecided window was never observed: the offer was on /upgrade with the buy button not enabled in 0 samples (button ${[...new Set(shots.map((s) => s.reveal))].join('/')}, offer ${[...new Set(shots.map((s) => s.offer))].join('/')}) `
      + `across ${shots.length} samples, so this cell did not exercise the gate. Raise ENTITLEMENT_DELAY_MS, or `
      + 'check that the user_subscriptions route pattern still matches.')
      .toBeGreaterThan(0);

    const withBilling = shots.filter((s) => s.billing);
    const enabledOnUpgrade = shots.filter((s) => s.reveal === 'enabled' && s.url === '/upgrade');

    /* THE LOG HAS TO PRINT WHAT PROVES THE CELL WAS EXERCISED, not just its endpoints. The first version
       printed only the first and last sample - both `absent`, because the page starts bare and ends on the
       redirect - so a pass and the vacuous pass it replaced produced indistinguishable output. The state
       distribution is the evidence: `disabled` appearing at all is what says the gate was put to the
       question, and the reader should not have to infer it from the absence of a failure. */
    const dist = shots.reduce<Record<string, number>>((a, s) => ({ ...a, [s.reveal]: (a[s.reveal] ?? 0) + 1 }), {});
    const firstDisabled = shots.find((s) => s.url === '/upgrade' && s.offer && s.reveal !== 'enabled');
    // eslint-disable-next-line no-console
    console.log(`PRO /upgrade: ${shots.length} samples over ${shots[shots.length - 1].t}ms | `
      + `reveal states ${JSON.stringify(dist)} | billing present in ${withBilling.length} | `
      + `reveal enabled in ${enabledOnUpgrade.length} | gate observed at ${firstDisabled ? `${firstDisabled.t}ms` : 'NEVER'} | `
      + `first ${JSON.stringify(shots[0])} | last ${JSON.stringify(shots[shots.length - 1])}`);

    /* THE ASSERTION. Not "disabled while loading" - "never openable at all", which is what #1309 item 12 needs
       and what the source trace showed is achievable. */
    expect(withBilling.map((s) => `${s.t}ms: ${s.buyButtons} buttons`), 'a Pro account saw the billing choices')
      .toEqual([]);
    expect(enabledOnUpgrade.map((s) => `${s.t}ms`), 'a Pro account was offered an ENABLED "Upgrade to Pro" control on /upgrade')
      .toEqual([]);
  } finally {
    assertNoUnstubbedPaidAi(page, 'pro /upgrade');
    await ctx.close();
  }
});

/* ── STEPS 3 AND 4: THE CONTROLS MUST STILL BECOME USABLE ─────────────────────────────────────────────────── */

/* WITHOUT THIS, STEP 5 IS SATISFIED BY A PERMANENTLY BROKEN BUTTON. A reveal that is disabled for everybody
   forever passes the Pro invariant perfectly and takes the product's only purchase path with it. */
for (const [who, label] of [[null, 'signed out'], ['b', 'signed in, not Pro']] as const) {
  test(`#1742 steps 3-4: the buy button becomes enabled and opens the checkout (${label})`, async ({ browser, page: plainPage }) => {
    test.skip(test.info().project.name !== 'desktop', 'sets its own viewport');
    test.skip(who === 'b' && (!FIXTURES.bEmail || !FIXTURES.bPassword), 'no credentials for the free account');
    test.skip(!(await checkoutConfigured()), NO_CHECKOUT_REASON);

    if (who === 'b') await takePlaces();   /* the free account B is read here: not while whop-2962-proof or settings-real-pro-3654 make it Pro (see _placesLock.ts) */
    let page = plainPage;
    let ctx: Awaited<ReturnType<typeof browser.newContext>> | null = null;
    if (who) {
      ctx = await signedInContext(browser, who, { viewport: { width: 1280, height: 900 } });
      page = await ctx.newPage();
    } else {
      await page.setViewportSize({ width: 1280, height: 900 });
    }
    await installPaidAiFence(page);

    /* THE ACCOUNT READ IS SLOWED for the signed-in free account (the same injection as step 5), so "no enabled buy button before the answer" is sampled in a window that exists. */
    let readAnswered = false;
    if (who) await page.route('**/rest/v1/*user_subscriptions*', async (route) => { await new Promise((r) => setTimeout(r, 2500)); await route.continue(); readAnswered = true; });
    try {
      await page.goto('/upgrade', { waitUntil: 'commit' });
      const buy = page.locator(REVEAL);
      const before: string[] = []; let beforeSamples = 0; const t0 = Date.now();
      while (Date.now() - t0 < 6000) {
        const st = await page.evaluate((sel) => { const e = document.querySelector(sel) as HTMLButtonElement | null; return e ? (e.disabled ? 'disabled' : 'enabled') : 'absent'; }, REVEAL).catch(() => 'gone');
        if (who && !readAnswered) { beforeSamples += 1; if (st === 'enabled') before.push(`${Date.now() - t0}ms`); }
        if (st === 'enabled' && (!who || readAnswered)) break;
        await page.waitForTimeout(40);
      }
      if (who) {
        expect(beforeSamples, 'the window before the account answered was never sampled').toBeGreaterThan(3);
        expect(before, 'the buy button was ENABLED before the account read had answered (a Pro account could press it)').toEqual([]);
      }
      /* It may start disabled - that is the gate working. It must not STAY disabled. */
      await expect(buy, 'the buy button never became enabled, so nobody can buy anything').toBeEnabled({ timeout: 20_000 });
      /* The checkout panel must not be in the server render or before the press. */
      await expect(page.locator(BILLING), 'the checkout panel was present before any press').toHaveCount(0);
      await buy.click();
      if (who) await expect(page.locator(BILLING), 'the buy button did not open the checkout panel').toHaveCount(1, { timeout: 30_000 });
      else await page.waitForURL(/\/login/, { timeout: 30_000 });
    } finally {
      assertNoUnstubbedPaidAi(page, `/upgrade ${label}`);
      await ctx?.close();
      if (who === 'b') givePlacesBack();
    }
  });
}

/* ── STEPS 1 AND 6: THE COPY REACHES A CLIENT THAT DOES NOT RUN JAVASCRIPT ────────────────────────────────── */

/* THIS IS THE WHOLE POINT OF #1742 AND IT IS THE CHEAPEST THING HERE TO GET WRONG. With JavaScript ENABLED a
   passing word count proves nothing - the page would hydrate and fill in regardless, which is exactly how the
   defect survived until an SEO audit. So the measurement runs with javaScriptEnabled: false, which is what a
   link-preview bot or an AI assistant's fetcher actually is. */
for (const path of ['/', '/upgrade'] as const) {
  for (const theme of ['dark', 'light'] as const) {
    for (const width of [1280, 390] as const) {
      test(`#1742 steps 1+6: ${path} serves real copy with JS disabled (${theme}, ${width}px)`, async ({ browser }) => {
        test.skip(test.info().project.name !== 'desktop', 'sets its own viewport');

        const ctx = await browser.newContext({
          javaScriptEnabled: false,
          viewport: { width, height: width === 390 ? 844 : 900 },
          colorScheme: theme,
        });
        const page = await ctx.newPage();
        try {
          await page.goto(path, { waitUntil: 'domcontentloaded' });
          const m = await page.evaluate(() => {
            const text = (document.body.innerText || '').replace(/\s+/g, ' ').trim();
            return {
              words: (text.match(/[A-Za-z]{2,}/g) || []).length,
              h1: document.querySelectorAll('h1').length,
              /* The spinner copy the old branch served. Label-backed, so matched on the loading CONTAINER as
                 well as the word - a non-English locale would not say "Loading". */
              spinner: !!document.querySelector('.lp-loading'),
              sample: text.slice(0, 120),
            };
          });

          // eslint-disable-next-line no-console
          console.log(`NOJS ${path} ${theme} ${width}px: ${m.words} words, ${m.h1} h1, spinner=${m.spinner} | ${m.sample}`);

          /* THE SPINNER CHECK ABOVE IS THE CERTAIN ONE; THIS THRESHOLD IS CALIBRATED AGAINST A MEASUREMENT.
             The before-figures are 48 words on `/` and 63 on `/upgrade` - measured on production 2026-10-24
             with a plain fetch, not recalled - and both were entirely shared chrome. 100 is comfortably above
             both and below any plausible figure for a page that actually serves its copy, so it fails on a
             regression to a spinner rather than on a copy edit.
             It is deliberately NOT set near the post-fix figure, because that figure has not been measured
             yet: the branch is not deployed anywhere. The log line above prints the real number on the first
             qa run, and the threshold can be tightened then with the figure in hand. A bound I invented and
             a bound I measured are different things and this comment is which one this is.

             FIRST FIGURES, 2026-10-29, run 40948910258 - NOT yet usable, recorded so nobody re-derives them:
             `/` returned 42 at both widths and both themes; `/upgrade` returned 48 at 390px and 50 at 1280px.
             Every cell reproduced exactly on a second attempt, so the metric is stable and width-dependent
             rather than noisy. They still cannot tighten this threshold: the run booted the app locally
             against a dev database that was timing out, so the server render may have been an error state,
             and the before-figures came from a PLAIN FETCH rather than this innerText count. A stable number
             on the wrong scale is not a baseline. Re-measure with THIS instrument on deployed qa and on
             production before touching the 100. */

          /* ORDER MATTERS, AND IT WAS WRONG HERE UNTIL 2026-10-30. The spinner assertion is the certain one -
             it is the actual #1742 defect. The word count is the invented bound two paragraphs up. With the
             guess first, it failed in all 8 cells on 2026-10-29 and Playwright never reached the certain
             assertion, so a two-hour run proved nothing in either direction while reading as coverage.
             Certain assertions go first: an uncalibrated bound must never be able to cancel the measurement
             it was added to protect. */
          expect(m.spinner, `${path} still served the full-page loading container to a JS-less client`).toBe(false);
          expect(m.words, `${path} served ${m.words} words to a JS-less client (before #1742: 48 on / and 63 on /upgrade - measured with a plain fetch, which is a DIFFERENT instrument from this innerText count, so a smaller number here is not a regression)`)
            .toBeGreaterThan(100);
        } finally {
          await ctx.close();
        }
      });
    }
  }
}

/* ── STEP 2: THE ACCEPTED FLASH, RECORDED RATHER THAN ASSERTED ────────────────────────────────────────────── */

/* The owner approved this cost on 2026-10-24: a returning signed-in visitor may see the marketing page for a
   beat before the redirect to /arena. So this cell does NOT fail on the flash - it MEASURES it, because "brief"
   is a product judgement and the owner's, not mine. What it does assert is that the page does not SETTLE on
   the marketing copy, which would be the redirect being broken rather than the flash being accepted. */
test('#1742 step 2: a signed-in visitor leaves / for /arena, and the marketing flash is measured not judged', async ({ browser }) => {
  test.skip(test.info().project.name !== 'desktop', 'sets its own viewport');
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);

  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await installPaidAiFence(page);
  try {
    await page.goto('/', { waitUntil: 'commit' });
    /* TWENTY SECONDS, NOT TEN, AND THE REASON IS MEASURED. On a cold free-plan staging host the redirect
       had not happened inside 10s and this cell reported "left / at never" - a false failure that reads as
       a broken redirect. Warm, the same host redirects at 4.8-7.5s and production (paid plan) is faster.
       So the budget has to clear the slowest environment it runs against, or the cell fails on host speed
       rather than on behaviour. The flash DURATION is still only recorded, never asserted. */
    const t0 = Date.now();
    let sawMarketing: number | null = null;
    let leftAt: number | null = null;
    while (Date.now() - t0 < 20_000) {
      let state: { path: string; marketing: boolean } | null = null;
      try {
        state = await page.evaluate(() => ({
          path: location.pathname,
          marketing: !document.querySelector('.lp-loading') && (document.body.innerText || '').length > 400,
        }));
      } catch { /* navigating */ }
      if (state) {
        if (state.path === '/' && state.marketing && sawMarketing === null) sawMarketing = Date.now() - t0;
        if (state.path !== '/') { leftAt = Date.now() - t0; break; }
      }
      await page.waitForTimeout(50);
    }
    // eslint-disable-next-line no-console
    console.log(`SIGNED-IN /: marketing copy first visible at ${sawMarketing ?? 'never'}ms, left / at ${leftAt ?? 'never'}ms`
      + ` -> flash duration ${sawMarketing !== null && leftAt !== null ? leftAt - sawMarketing : 'n/a'}ms`);

    expect(leftAt, 'a signed-in visitor stayed on / - the redirect to /arena did not happen').not.toBeNull();
  } finally {
    assertNoUnstubbedPaidAi(page, 'signed-in /');
    await ctx.close();
  }
});
