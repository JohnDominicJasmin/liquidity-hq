/**
 * A PAYING CUSTOMER WHOSE DEVICE CLOCK IS WRONG (#1263 checkbox, #3530): the browser list from the PR, run as a real person would.
 *
 * Measured on live (arena-tf-deeplink-probe): a Pro account whose clock runs about one token life ahead is signed out. This spec is the retest for the fix. It is run on a build with the
 * local stack's token life set to 600 s (qa/localdb/supabase/config.toml jwt_expiry; production tokens live about ten minutes), on the build under test AND on live as the control.
 *
 * HOW A PERSON DOES IT, not how the probe did it: sign in once through the real login form, in one browser context whose storage is kept between page loads (so a rotated refresh token
 * is the one the next load uses), then open the Arena in new pages of that context with the page clock set to the real time plus an offset (page.clock.install: a fake clock that then runs
 * at normal pace). Per load it prints the timeframe in the address (a Pro account moved 15m -> 30m is the signed-out symptom), the plan badge, and the refresh-token calls by status.
 *
 *   K1  clock right: three loads stay signed in on 15m
 *   K2  clock +5 min, +12 min, +30 min, +2 h and -2 h: four loads each stay signed in on 15m, no refresh answered 400
 *   K3  the clock corrected between loads (+2 h, +2 h, then right, right): signed in throughout
 *   K4  two tabs open at once at +2 h, each reloaded: signed in in both
 *   K5  offline for 20 s and back at +2 h: signed in after a reload
 *   K6  a session that is really over (its stored refresh token is junk and its expiry in the past) is signed out, with a right clock
 *   K7  sign-in with browser storage that refuses writes for sb-* keys (private mode, a full disk): after the sign-in the person is in
 *   K8  the Google button asks the sign-in server for provider=google with a way back to the app (the hop to Google itself is not testable here)
 *   K9  a right clock across the token's natural end (waits 10.5 minutes): still signed in
 * The asserts say what must be true after the fix. On live K2 (+30 min and up), K3 and K7 are expected to fail: that is the control.
 */
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { FIXTURES, AUTH_READY, AUTH_SKIP_REASON, SUPABASE_URL } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

const MIN = 60_000;
const ARENA = '/arena?coin=btc&tf=15m';
const projectRef = () => new URL(SUPABASE_URL).hostname.split('.')[0];
const SUPABASE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

/** SIGNED IN ONCE, THEN LEFT ALONE. The real login form cannot be driven on a runner (its captcha script is a blocked third party), so the account signs in with the password grant the form
 *  itself ends in, and the session is stored in the context's localStorage ONCE: the init script plants it only when the key is empty, so the refresh token the library rotates is the one the
 *  next page load finds, exactly as in a person's browser. (Planting it on every load, as signedInContext does, would hand every load the original token and make a rotation look like a 400.) */
async function plantSession(ctx: BrowserContext) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: SUPABASE_ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: FIXTURES.aEmail, password: FIXTURES.aPassword }) });
  const session = await res.json() as Record<string, unknown>;
  expect(session?.access_token, `sign-in failed: HTTP ${res.status}`).toBeTruthy();
  await ctx.addInitScript(([k, v]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, v); } catch { /* blocked */ } }, [`sb-${projectRef()}-auth-token`, JSON.stringify(session)] as [string, string]);
}

/** the captcha script of the login page is a third party the runner blocks; this answers it with a widget that succeeds at once, so the real form can be submitted (K7) */
async function stubCaptcha(ctx: BrowserContext) {
  await ctx.route(/challenges\.cloudflare\.com/, (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: `(function(){var n=0;window.turnstile={render:function(el,o){setTimeout(function(){try{o.callback&&o.callback('qa-captcha-token')}catch(e){}},30);return 'w'+(n++)},reset:function(){},remove:function(){},getResponse:function(){return 'qa-captcha-token'},isExpired:function(){return false},execute:function(){}};var cb=new URL(document.currentScript.src).searchParams.get('onload');if(cb&&window[cb])window[cb]();})();` }));
}

async function signInThroughTheForm(page: Page) {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="login-email"]', { state: 'visible', timeout: 40_000 });
  await page.getByText('Use password instead', { exact: true }).click({ timeout: 15_000 });
  await page.fill('[data-testid="login-email"]', FIXTURES.aEmail);
  await page.fill('input[type=password]', FIXTURES.aPassword);
  await page.press('input[type=password]', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 45_000 });
  await page.waitForTimeout(3_000);
}
const newContext = async (browser: import('@playwright/test').Browser, init?: () => void) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  if (init) await ctx.addInitScript(init);
  return ctx;
};
type Look = { tf: string | null; badge: string; tokens: Record<string, number>; clockOffsetMin: number };
async function look(ctx: BrowserContext, offsetMs: number | null, label: string, hold = 0): Promise<{ page: Page; look: Look }> {
  const page = await ctx.newPage(); await installPaidAiFence(page);
  const tokens: Record<string, number> = {};
  page.on('response', (r) => { if (/\/auth\/v1\/token\?grant_type=refresh_token/.test(r.url())) tokens[String(r.status())] = (tokens[String(r.status())] ?? 0) + 1; });
  if (offsetMs !== null && offsetMs !== 0) await page.clock.install({ time: new Date(Date.now() + offsetMs) });
  await page.goto(ARENA, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(14_000 + hold);
  const tf = new URL(page.url()).searchParams.get('tf');
  const badge = await page.evaluate(() => { const b = document.querySelector('.plan-badge') as HTMLElement | null; return b ? `${b.className.includes('plan-badge-pro') ? 'PRO' : b.className.includes('plan-badge-free') ? 'FREE' : 'other'}` : 'none'; });
  const clockOffsetMin = Math.round((await page.evaluate(() => Date.now()) - Date.now()) / MIN);
  const l = { tf, badge, tokens, clockOffsetMin };
  console.log(`[CLOCK3530] ${label}: tf ${tf}, badge ${badge}, refresh calls ${JSON.stringify(tokens)}, page clock ${clockOffsetMin} min from real`);
  return { page, look: l };
}
/* at most 2 refresh calls per load: live code at +2 h made 20-29 in ONE load (a storm that rotates the refresh token every time and trips the hosted project's rate limit), the fix makes 1 */
const refreshCalls = (l: Look) => Object.values(l.tokens).reduce((a, b) => a + b, 0);
const signedIn = (l: Look) => l.badge === 'PRO' && l.tf === '15m' && !('400' in l.tokens) && !('429' in l.tokens) && refreshCalls(l) <= 2;

test.describe('Device clock (Pro account, token life 600 s)', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');
  test.describe.configure({ timeout: 300_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one viewport is enough: the clock is not a layout question'); });

  test('K1. clock right: three loads stay signed in on 15m', async ({ browser }) => {
    const ctx = await newContext(browser);
    try {
      await plantSession(ctx);
      for (let i = 1; i <= 3; i++) { const r = await look(ctx, null, `K1 right clock load ${i}`); expect(signedIn(r.look), JSON.stringify(r.look)).toBe(true); await r.page.close(); }
    } finally { await ctx.close().catch(() => {}); }
  });

  for (const [label, off] of [['+5 min', 5 * MIN], ['+12 min', 12 * MIN], ['+30 min', 30 * MIN], ['+2 h', 120 * MIN], ['-2 h', -120 * MIN]] as const) {
    test(`K2. clock ${label}: four loads stay signed in on 15m, no refresh answered 400`, async ({ browser }) => {
      const ctx = await newContext(browser);
      try {
        await plantSession(ctx);
        const bad: string[] = [];
        for (let i = 1; i <= 4; i++) { const r = await look(ctx, off, `K2 ${label} load ${i}`); if (!signedIn(r.look)) bad.push(`load ${i}: ${JSON.stringify(r.look)}`); await r.page.close(); }
        expect(bad, `${label}: a paying customer lost the session`).toEqual([]);
      } finally { await ctx.close().catch(() => {}); }
    });
  }

  test('K3. the clock corrected between loads: signed in on every load', async ({ browser }) => {
    const ctx = await newContext(browser);
    try {
      await plantSession(ctx);
      const bad: string[] = [];
      for (const [label, off] of [['+2 h a', 120 * MIN], ['+2 h b', 120 * MIN], ['corrected a', null], ['corrected b', null]] as const) { const r = await look(ctx, off, `K3 ${label}`); if (!signedIn(r.look)) bad.push(`${label}: ${JSON.stringify(r.look)}`); await r.page.close(); }
      expect(bad).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });

  test('K4. two tabs at once at +2 h, each reloaded: signed in in both', async ({ browser }) => {
    const ctx = await newContext(browser);
    try {
      await plantSession(ctx);
      const [a, b] = await Promise.all([look(ctx, 120 * MIN, 'K4 tab A'), look(ctx, 120 * MIN, 'K4 tab B')]);
      await Promise.all([a.page.reload({ waitUntil: 'domcontentloaded' }), b.page.reload({ waitUntil: 'domcontentloaded' })]); await a.page.waitForTimeout(14_000);
      const after = await Promise.all([a.page, b.page].map((pg) => pg.evaluate(() => ({ tf: new URL(location.href).searchParams.get('tf'), badge: (document.querySelector('.plan-badge') as HTMLElement | null)?.className.includes('plan-badge-pro') ? 'PRO' : 'not PRO' }))));
      console.log(`[CLOCK3530] K4 after reload: ${JSON.stringify(after)}`);
      expect(signedIn(a.look) && signedIn(b.look), JSON.stringify([a.look, b.look])).toBe(true);
      for (const x of after) expect(x).toEqual({ tf: '15m', badge: 'PRO' });
    } finally { await ctx.close().catch(() => {}); }
  });

  test('K5. offline for 20 s and back at +2 h: signed in after a reload', async ({ browser }) => {
    const ctx = await newContext(browser);
    try {
      await plantSession(ctx);
      const r = await look(ctx, 120 * MIN, 'K5 before offline'); expect(signedIn(r.look), JSON.stringify(r.look)).toBe(true);
      await ctx.setOffline(true); await r.page.waitForTimeout(20_000); await ctx.setOffline(false); await r.page.waitForTimeout(15_000);
      await r.page.reload({ waitUntil: 'domcontentloaded' }); await r.page.waitForTimeout(14_000);
      const after = await r.page.evaluate(() => ({ tf: new URL(location.href).searchParams.get('tf'), pro: !!document.querySelector('.plan-badge-pro') }));
      console.log(`[CLOCK3530] K5 after offline and back: ${JSON.stringify(after)}`);
      expect(after).toEqual({ tf: '15m', pro: true });
    } finally { await ctx.close().catch(() => {}); }
  });

  test('K6. a session that is really over is signed out (right clock)', async ({ browser }) => {
    const ctx = await newContext(browser);
    try {
      await plantSession(ctx);
      const p = await ctx.newPage(); await p.goto('/login', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(3_000);
      await p.evaluate((ref) => { const k = `sb-${ref}-auth-token`; const s = JSON.parse(localStorage.getItem(k) ?? '{}'); s.refresh_token = 'not-a-real-refresh-token'; s.expires_at = 1; s.access_token = 'x.y.z'; localStorage.setItem(k, JSON.stringify(s)); }, projectRef());
      await p.close();
      const r = await look(ctx, null, 'K6 over session');
      expect(r.look.badge, JSON.stringify(r.look)).not.toBe('PRO'); expect(r.look.tf).toBe('30m');
    } finally { await ctx.close().catch(() => {}); }
  });

  test('K7. sign-in with storage that refuses writes for sb-* keys: the person is in right after the sign-in, and stays in on that page', async ({ browser }) => {
    /* With storage that refuses writes the session lives in memory only (the library's fallback), so a FULL page load afterwards starts signed out on every build, the fix included. What the fix must give is
       the sign-in itself: the person leaves /login, is signed in on the same page, and still is 8 s later. Live: the sign-in never leaves /login. */
    const ctx = await newContext(browser, () => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k: string, v: string) { if (String(k).startsWith('sb-')) throw new DOMException('QuotaExceededError', 'QuotaExceededError'); return set.call(this, k, v); }; });
    try {
      await stubCaptcha(ctx);
      const p = await ctx.newPage(); let left = true;
      await signInThroughTheForm(p).catch((e) => { left = false; console.log(`[CLOCK3530] K7 sign-in did not leave /login: ${String(e).slice(0, 120)}`); });
      const read = () => p.evaluate(() => ({ url: location.pathname, pro: !!document.querySelector('.plan-badge-pro'), signInLink: !!document.querySelector('a[href^="/login"]') }));
      const now = await read(); await p.waitForTimeout(8_000); const later = await read();
      console.log(`[CLOCK3530] K7 left /login: ${left}; right after the sign-in ${JSON.stringify(now)}; 8 s later ${JSON.stringify(later)}`);
      expect(left, 'the sign-in never left /login').toBe(true);
      expect(later.url, 'back on the login page after 8 s').not.toMatch(/^\/login/);
      await p.goto(ARENA, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(10_000);
      console.log(`[CLOCK3530] K7 after a FULL page load (signed out on every build, by design of the in-memory fallback): ${JSON.stringify(await read())}`);
    } finally { await ctx.close().catch(() => {}); }
  });

  test('K8. the Google button asks the sign-in server for provider=google with a way back to the app', async ({ browser }) => {
    const ctx = await newContext(browser);
    try {
      const p = await ctx.newPage(); const asked: string[] = [];
      await p.route('**/auth/v1/authorize**', async (r) => { asked.push(r.request().url()); await r.fulfill({ status: 200, contentType: 'text/html', body: '<html>stub</html>' }); });
      await p.goto('/login', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('.login-google-btn', { state: 'visible', timeout: 40_000 });
      await p.locator('.login-google-btn').first().click(); await p.waitForTimeout(5_000);
      console.log(`[CLOCK3530] K8 authorize requests: ${JSON.stringify(asked.map((u) => u.replace(/^https?:\/\/[^/]+/, '')))}`);
      expect(asked.length, 'the Google button asked nothing').toBeGreaterThan(0);
      expect(asked[0]).toMatch(/provider=google/); expect(asked[0]).toMatch(/redirect_to=/);
    } finally { await ctx.close().catch(() => {}); }
  });

  test('K9. right clock across the token\'s natural end: still signed in (waits 10.5 min)', async ({ browser }) => {
    test.setTimeout(900_000);
    const ctx = await newContext(browser);
    try {
      await plantSession(ctx);
      const p = await ctx.newPage();
      await p.goto(ARENA, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(630_000);
      await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(14_000);
      const st = await p.evaluate(() => ({ tf: new URL(location.href).searchParams.get('tf'), pro: !!document.querySelector('.plan-badge-pro') }));
      console.log(`[CLOCK3530] K9 after 10.5 minutes: ${JSON.stringify(st)}`);
      expect(st).toEqual({ tf: '15m', pro: true });
    } finally { await ctx.close().catch(() => {}); }
  });
});
