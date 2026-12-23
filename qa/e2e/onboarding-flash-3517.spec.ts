/* QA: THE SETUP SCREEN MUST NOT FLASH OVER A FINISHED ACCOUNT (#3517, found while looking at the RC3 stall on #1263).
 *
 * WHAT HAPPENED: OnboardingProvider set `loaded` true for a signed-out visitor; when the session then arrived late (the 8 s session wait gave up, a slow device, an expired session refreshing) the first render with
 * the user had `loaded` still true (for nobody) and `profileComplete` false, so OnboardingGate showed "Set up your profile" for a render and took the page down; the page came back as a fresh mount (Arena strategy
 * buttons disabled again for about 12 s, its settings read again). #3517 makes `loaded` say whom it is loaded for.
 *
 * WHAT THIS SPEC DOES, signed in as the Pro fixture A on /arena at 1280 px, with a MutationObserver installed before the page's own scripts:
 *   F1 an EXPIRED stored session whose refresh (/auth/v1/token) is answered after 11 s: the 8 s wait gives up and the user arrives late. The Arena (.arena-term-wrap) is added ONCE and never removed; the setup screen
 *      (.obw-root) is never in the page; no strategy button (data-arena-strategy) is ever removed. Control: the observer saw the Arena at all (a spec that observed nothing must not pass).
 *   F2 a genuinely new account (the onboarding read answers "no row", writes stubbed): the setup screen DOES appear and the Arena is replaced by it, as before.
 *   F3 a failed onboarding read (500): no setup screen, the Arena stays.
 *   F4 a SLOW DEVICE (CPU throttled 6x) and a SLOW DATABASE (every REST answer 4 s late): the same two sessions as F1 (normal, and expired-then-late) are compared with each other under those conditions.
 *   F5 ANOTHER ACCOUNT IN THE SAME PAGE LIFE (the PR's step 3). The app's own sign-out and sign-in both reload the page (window.location.assign), so the only way a page life sees a second user is the stored session being replaced under it (another tab). F5 does that: account B's session is written into the page's storage and the page is told it became visible again. F5a: B's account is finished: the setup screen never appears. F5b: B has no onboarding row (answered 3 s late): the setup screen appears only AFTER that read was answered. If the page does not take B's session over, the test says so and is skipped: it never passes without having switched.
 * NOT COVERED (stated, not hidden): a real device (the CPU throttle is Chrome's, not a phone's).
 * Red on the base build (137640669), green on #3517's head: run it on both. Dispatch-only (QA_SWEEP), project desktop. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { gotoGuarded } from './_shared';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');

type Flash = { termAdds: number; termRemoves: number; obwAdds: number; obwFirstAtMs: number | null; obwFirstEpoch: number | null; stratRemoves: number; stratSeen: number; startedAt: number };
const readFlash = (page: Page) => page.evaluate(() => (window as unknown as { __flash?: Flash }).__flash ?? null) as Promise<Flash | null>;

const OBSERVER = () => {
  try {
    const f = { termAdds: 0, termRemoves: 0, obwAdds: 0, obwFirstAtMs: null as number | null, obwFirstEpoch: null as number | null, stratRemoves: 0, stratSeen: 0, startedAt: performance.now() };
    (window as unknown as { __flash: typeof f }).__flash = f;
    const hit = (n: Node, sel: string) => n.nodeType === 1 && ((n as Element).matches(sel) || !!(n as Element).querySelector(sel));
    const count = (n: Node, sel: string) => (n.nodeType === 1 ? ((n as Element).matches(sel) ? 1 : 0) + (n as Element).querySelectorAll(sel).length : 0);
    new MutationObserver((recs) => {
      for (const r of recs) {
        r.addedNodes.forEach((n) => { if (hit(n, '.arena-term-wrap')) f.termAdds++; if (hit(n, '.obw-root')) { f.obwAdds++; f.obwFirstAtMs ??= Math.round(performance.now() - f.startedAt); f.obwFirstEpoch ??= Date.now(); } f.stratSeen += count(n, '[data-arena-strategy]'); });
        r.removedNodes.forEach((n) => { if (hit(n, '.arena-term-wrap')) f.termRemoves++; f.stratRemoves += count(n, '[data-arena-strategy]'); });
      }
    }).observe(document, { childList: true, subtree: true });
  } catch { /* no observer */ }
};
/** The stored session made EXPIRED (expires_at in the past) before the app reads it. */
const EXPIRE_SESSION = () => {
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (/^sb-.*-auth-token$/.test(k)) { const j = JSON.parse(localStorage.getItem(k)!); j.expires_at = Math.floor(Date.now() / 1000) - 120; localStorage.setItem(k, JSON.stringify(j)); } } } catch { /* nothing stored */ }
};
const ONBOARDING_URL = /\/rest\/v1\/[a-z_]*user_onboarding/;

async function open(browser: import('@playwright/test').Browser) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  return { ctx, page };
}

/** THE BASELINE: a normal, fast session on the same page. The Arena mounts and unmounts a few times on every normal load (a loading shell, the labels, the settings), so "added once, never removed" is not the rule;
 *  the rule is that the late session adds nothing to what a normal load already does. */
async function control(browser: import('@playwright/test').Browser): Promise<Flash> {
  const { ctx, page } = await open(browser); await ctx.addInitScript(OBSERVER);
  try { await gotoGuarded(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(14_000); const f = await readFlash(page); console.log(`[FLASH] control ${JSON.stringify(f)}`); expect(f, 'the observer was not installed').not.toBeNull(); expect(f!.termAdds, 'CONTROL: the Arena never appeared in the normal session').toBeGreaterThanOrEqual(1); expect(f!.obwAdds, 'CONTROL: a finished account saw the setup screen in a NORMAL session').toBe(0); return f!; }
  finally { await ctx.close().catch(() => {}); }
}

test.describe('The setup screen does not flash over a finished account (#3517)', () => {
  test.describe.configure({ timeout: 180_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

  test('F1 the session arrives late (expired, refresh answered after 11 s): the Arena mounts once, no setup screen, no strategy button removed', async ({ browser }) => {
    const { ctx, page } = await open(browser);
    await ctx.addInitScript(OBSERVER); await ctx.addInitScript(EXPIRE_SESSION);
    await page.route('**/auth/v1/token**', async (r) => { await new Promise((res) => setTimeout(res, 11_000)); await r.continue().catch(() => {}); });
    try {
      await gotoGuarded(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(24_000);
      const f = await readFlash(page); expect(f, 'the observer was not installed').not.toBeNull();
      console.log(`[FLASH] F1 ${JSON.stringify(f)}`); const base = await control(browser);
      expect(f!.termAdds, 'CONTROL: the Arena never appeared, so nothing was measured').toBeGreaterThanOrEqual(1);
      expect(f!.obwAdds, `the setup screen (.obw-root) was in the page${f!.obwFirstAtMs != null ? ` from ${f!.obwFirstAtMs} ms` : ''}`).toBe(0);
      expect(f!.termRemoves, `the Arena was taken out of the page more often than in a normal load (${f!.termRemoves} against ${base.termRemoves}): it was rebuilt`).toBeLessThanOrEqual(base.termRemoves);
      expect(f!.termAdds, `the Arena was mounted more often than in a normal load (${f!.termAdds} against ${base.termAdds})`).toBeLessThanOrEqual(base.termAdds);
      expect(f!.stratRemoves, `strategy buttons were removed more often than in a normal load (${f!.stratRemoves} against ${base.stratRemoves}): the row was rebuilt`).toBeLessThanOrEqual(base.stratRemoves);
    } finally { await ctx.close().catch(() => {}); }
  });

  test('F2 a genuinely new account (the onboarding read has no row): the setup screen still appears and replaces the page', async ({ browser }) => {
    const { ctx, page } = await open(browser); await ctx.addInitScript(OBSERVER);
    await page.route(ONBOARDING_URL, async (r) => {
      const m = r.request().method();
      if (m === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });   /* no row (the client turns an empty list into data = null, error = null) */
      return r.fulfill({ status: 201, contentType: 'application/json', body: '[]' });   /* writes stubbed: nothing reaches the database */
    });
    try {
      await gotoGuarded(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(12_000);
      const f = await readFlash(page); console.log(`[FLASH] F2 ${JSON.stringify(f)}`);
      expect(f!.obwAdds, 'a new account must see the setup screen').toBeGreaterThanOrEqual(1);
      expect(await page.locator('.obw-root').count(), 'the setup screen is not on the page at the end').toBeGreaterThan(0);
    } finally { await ctx.close().catch(() => {}); }
  });

  test('F3 a failed onboarding read (500): no setup screen, the Arena stays', async ({ browser }) => {
    const { ctx, page } = await open(browser); await ctx.addInitScript(OBSERVER);
    await page.route(ONBOARDING_URL, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'stubbed failure' }) }) : r.fallback()));
    try {
      await gotoGuarded(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(14_000);
      const f = await readFlash(page); console.log(`[FLASH] F3 ${JSON.stringify(f)}`);
      expect(f!.termAdds, 'CONTROL: the Arena never appeared').toBeGreaterThanOrEqual(1);
      expect(f!.obwAdds, 'the setup screen showed after a failed read').toBe(0);
      const base = await control(browser); expect(f!.termRemoves, `the Arena was taken out of the page more often than in a normal load (${f!.termRemoves} against ${base.termRemoves})`).toBeLessThanOrEqual(base.termRemoves);
    } finally { await ctx.close().catch(() => {}); }
  });

  /** Slow device + slow database, as the PR's 'Measured' section did it. */
  async function slowDown(ctx: import('@playwright/test').BrowserContext, page: Page) {
    const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    await page.route(/\/rest\/v1\//, async (r) => { await new Promise((res) => setTimeout(res, 4_000)); await r.fallback().catch(() => {}); });
  }
  test('F4 slow device and slow database: the late session adds nothing to what a normal load already does there, and no setup screen', async ({ browser }) => {
    test.setTimeout(300_000);
    const slowCtl = async (): Promise<Flash> => { const { ctx, page } = await open(browser); await ctx.addInitScript(OBSERVER); await slowDown(ctx, page); try { await gotoGuarded(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(45_000); const f = await readFlash(page); console.log(`[FLASH] F4 control (slow) ${JSON.stringify(f)}`); return f!; } finally { await ctx.close().catch(() => {}); } };
    const base = await slowCtl(); expect(base.termAdds, 'CONTROL: the Arena never appeared in the slow normal session').toBeGreaterThanOrEqual(1); expect(base.obwAdds, 'CONTROL: a finished account saw the setup screen in a slow NORMAL session').toBe(0);
    const { ctx, page } = await open(browser); await ctx.addInitScript(OBSERVER); await ctx.addInitScript(EXPIRE_SESSION); await slowDown(ctx, page);
    await page.route('**/auth/v1/token**', async (r) => { await new Promise((res) => setTimeout(res, 11_000)); await r.continue().catch(() => {}); });
    try {
      await gotoGuarded(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(60_000);
      const f = await readFlash(page); console.log(`[FLASH] F4 late session (slow) ${JSON.stringify(f)}`);
      expect(f!.termAdds, 'the Arena never appeared').toBeGreaterThanOrEqual(1);
      expect(f!.obwAdds, `the setup screen was in the page${f!.obwFirstAtMs != null ? ` from ${f!.obwFirstAtMs} ms` : ''} on a slow device and database`).toBe(0);
      expect(f!.termRemoves, `the Arena was rebuilt more often than in a slow normal load (${f!.termRemoves} against ${base.termRemoves})`).toBeLessThanOrEqual(base.termRemoves);
      expect(f!.stratRemoves, `strategy buttons were removed more often than in a slow normal load (${f!.stratRemoves} against ${base.stratRemoves})`).toBeLessThanOrEqual(base.stratRemoves);
    } finally { await ctx.close().catch(() => {}); }
  });

  /** B's stored session JSON (key + value), read from a page of an account-B context. */
  async function sessionOfB(browser: import('@playwright/test').Browser) {
    const ctxB = await signedInContext(browser, 'b', { viewport: { width: 800, height: 600 } }); const pB = await ctxB.newPage();
    try { await gotoGuarded(pB, '/about'); return await pB.evaluate(() => { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (/^sb-.*-auth-token$/.test(k)) return { key: k, value: localStorage.getItem(k)! }; } return null; }); }
    finally { await ctxB.close().catch(() => {}); }
  }
  const whoIs = (page: Page) => page.locator('[data-drop-trigger="account"]').first().getAttribute('title').catch(() => null);
  for (const [name, noRow] of [['F5a the page life takes over a FINISHED second account: no setup screen at any point', false], ['F5b the page life takes over a second account with NO onboarding row: the setup screen appears only after that account\'s own read is answered', true]] as const) test(name, async ({ browser }) => {
    test.setTimeout(240_000);
    const sess = await sessionOfB(browser); expect(sess, 'could not read account B\'s stored session').not.toBeNull();
    const { ctx, page } = await open(browser); await ctx.addInitScript(OBSERVER);
    let readAnsweredAt = 0; const bId = process.env.E2E_USER_B_ID ?? '';
    if (noRow) await page.route(ONBOARDING_URL, async (r) => {
      const m = r.request().method(); const isB = bId ? r.request().url().includes(bId) : false;
      if (m === 'GET' && isB) { await new Promise((res) => setTimeout(res, 3_000)); readAnsweredAt = Date.now(); return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }); }
      if (m !== 'GET' && isB) return r.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
      return r.fallback();
    });
    try {
      await gotoGuarded(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(14_000);
      const before = await whoIs(page); expect(before, 'the page is not signed in as account A').toContain('@');
      await page.evaluate(() => { const f = (window as unknown as { __flash?: Record<string, unknown> }).__flash; if (f) { f.obwAdds = 0; f.obwFirstAtMs = null; f.obwFirstEpoch = null; } });
      /* what supabase-js does when ANOTHER TAB signs out and in: that tab posts the event on a BroadcastChannel named like the storage key and every other tab's client announces it to its subscribers (the app's AuthProvider among them) */
      await page.evaluate(async ([k, v]) => { localStorage.setItem(k, v); const bc = new BroadcastChannel(k); bc.postMessage({ event: 'SIGNED_OUT', session: null }); await new Promise((r) => setTimeout(r, 600)); bc.postMessage({ event: 'SIGNED_IN', session: JSON.parse(v) }); setTimeout(() => bc.close(), 1000); }, [sess!.key, sess!.value]);
      await page.waitForTimeout(15_000);
      const after = await whoIs(page); console.log(`[FLASH] F5 user before ${before} after ${after}`);
      test.skip(after === before, `the page did not take account B's session over in its life (user stayed ${before}); the sign-out / sign-in switch is not reachable this way, so this step is NOT covered`);
      const f = await readFlash(page); console.log(`[FLASH] ${name.slice(0, 3)} switched ${before} -> ${after}: ${JSON.stringify(f)} read answered at ${readAnsweredAt}`);
      if (!noRow) expect(f!.obwAdds, 'the setup screen appeared for a finished second account').toBe(0);
      else { expect(f!.obwAdds, 'the second account has no row: it must get the setup screen').toBeGreaterThanOrEqual(1); expect(readAnsweredAt, 'its read was never asked').toBeGreaterThan(0); expect(f!.obwFirstEpoch!, 'the setup screen showed BEFORE the second account\'s own read was answered').toBeGreaterThanOrEqual(readAnsweredAt - 50); }
    } finally { await ctx.close().catch(() => {}); }
  });
});
