/* Picture set 5 for the owner's page (QA): 390 and 1280, dark and light, English, on the runner's own build. GROUP L = #3063 sign-in screens, B = #3061 disabled buttons, K = landing keyboard focus.
 * SIDE before = dev 48ceda29, after = the PR heads. Every sign-in, database and AI request is answered by the test (nothing is created, sent or billed). Files in qa/.shots: <group>-<state>-<side>-<width>-<theme>.png. Prints [PIC] lines. */
import { test, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const GROUP: string = 'S';
const SIDE: string = 'before';
test.describe.configure({ timeout: 600_000, retries: 0 });
const log = (t: string) => console.log(`[PIC] ${t}`);
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const VIEWS = [[390, 'dark'], [390, 'light'], [1280, 'dark'], [1280, 'light']] as const;
const user = { id: '00000000-0000-4000-8000-000000000077', aud: 'authenticated', role: 'authenticated', email: 'account@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z', email_confirmed_at: '2026-01-01T00:00:00Z' };
const exp = Math.floor(Date.now() / 1000) + 3600;
const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp, role: 'authenticated' })}.stand-in`;
const session = { access_token: token, refresh_token: 'stand-in', token_type: 'bearer', expires_in: 3600, expires_at: exp, user };

async function context(browser: Browser, width: number, theme: 'dark' | 'light', signedIn: boolean, answer: (route: Route, path: string, method: string) => Promise<boolean>): Promise<BrowserContext> {
  const viewport = { width, height: width < 500 ? 844 : 900 };
  const ctx = signedIn ? await signedInContext(browser, 'a', { viewport, theme }) : await browser.newContext({ viewport, colorScheme: theme, serviceWorkers: 'block' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); } catch { /* private */ } }, theme);
  await ctx.route(/whop\.com|posthog|sentry/, (route) => route.abort());
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
    const u = new URL(route.request().url()); const m = route.request().method();
    if (m === 'OPTIONS') return json(route, 200, {});
    if (await answer(route, u.pathname, m)) return;
    if (signedIn && u.pathname.endsWith('/auth/v1/token')) return route.fallback();
    if (['GET', 'HEAD'].includes(m)) return isPaidAiPath(u.pathname + u.search) ? json(route, 503, {}) : route.fallback();
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  return ctx;
}
const go = async (page: Page, path: string, wait = 6_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };
const name = (group: string, state: string, width: number, theme: string) => `qa/.shots/${group}-${state}-${SIDE}-${width}-${theme}.png`;

/* L: the sign-in screens */
const authAnswer = (hold = false) => async (route: Route, path: string, method: string) => {
  if (!path.includes('/auth/v1/')) return false;
  if (hold) return true;
  if (path.endsWith('/user')) return json(route, 200, user).then(() => true);
  if (path.endsWith('/otp') || path.endsWith('/recover')) return json(route, 200, {}).then(() => true);
  if (path.endsWith('/signup')) return json(route, 200, { ...user, identities: [{ id: 'y' }], confirmation_sent_at: new Date().toISOString() }).then(() => true);
  if (method === 'PUT') return json(route, 200, user).then(() => true);
  if (path.endsWith('/logout')) return json(route, 204, {}).then(() => true);
  return json(route, 200, session).then(() => true);
};
if (GROUP === 'L') {
  for (const [width, theme] of VIEWS) {
    test(`login screens ${width} ${theme}`, async ({ browser }) => {
      const ctx = await context(browser, width, theme, false, authAnswer());
      const page = await ctx.newPage(); page.setDefaultTimeout(8_000);
      const shot = async (state: string) => { await page.waitForTimeout(500); await page.screenshot({ path: name('L', state, width, theme) }); };
      const email = () => page.locator('body input[type="email"]').first();
      try {
        await go(page, '/login'); await shot('login');
        await email().fill('account@example.com'); await page.waitForTimeout(2_500);
        await page.locator('body button:visible').filter({ hasText: /magic link/i }).first().click(); await page.waitForTimeout(2_000); await shot('login-sent');
        await go(page, '/login?signup=1'); await page.locator('body button:visible').filter({ hasText: /password/i }).first().click().catch(() => {}); await page.waitForTimeout(800);
        const tab = page.locator('body button:visible').filter({ hasText: /^\s*Create account\s*$/i }).first(); if (await tab.count()) await tab.click();
        await email().fill('account@example.com'); const boxes = page.locator('body input[type="password"]'); await boxes.nth(0).fill('Qa-Stand1n-Pass9x'); if (await boxes.count() > 1) await boxes.nth(1).fill('Qa-Stand1n-Pass9x'); await page.waitForTimeout(2_500);
        await page.locator('body button:visible').filter({ hasText: /create account/i }).last().click(); await page.waitForTimeout(2_000); await shot('signup-sent');
        await go(page, '/forgot-password'); await shot('forgot');
        await email().fill('account@example.com'); await page.waitForTimeout(2_500);
        await page.locator('body button:visible').filter({ hasText: /send|reset/i }).first().click(); await page.waitForTimeout(2_000); await shot('forgot-sent');
        await go(page, `/reset-password#access_token=${token}&refresh_token=stand-in&expires_in=3600&token_type=bearer&type=recovery`, 6_000);
        const pw = page.locator('body input[type="password"]'); await shot('reset');
        await pw.nth(0).fill('Qa-Stand1n-Pass9x'); await pw.nth(1).fill('Qa-Stand1n-Pass9x');
        await page.locator('body button:visible').filter({ hasText: /save|update|reset|set/i }).last().click(); await page.waitForTimeout(500); await shot('reset-saved');
        log(`L ${SIDE} ${width} ${theme}: done`);
      } catch (e) { log(`L ${SIDE} ${width} ${theme}: STOPPED ${(e as Error).message.replace(/\s+/g, ' ').slice(0, 260)}`); await shot('stopped').catch(() => {}); }
      await ctx.close();
    });
  }
}

/* B: disabled buttons */
if (GROUP === 'B') {
  for (const [width, theme] of VIEWS) {
    test(`login disabled ${width} ${theme}`, async ({ browser }) => {
      const ctx = await context(browser, width, theme, false, authAnswer(true));
      const page = await ctx.newPage(); page.setDefaultTimeout(8_000);
      try {
        await go(page, '/login'); await page.waitForTimeout(1_000);
        log(`B ${SIDE} ${width} ${theme} login: Send Magic Link disabled ${await page.locator('body button:visible').filter({ hasText: /magic link/i }).first().isDisabled()}`);
        await meas(page, '.login-email-btn', 'login-email'); await page.screenshot({ path: name('B', 'login-email-empty', width, theme) });
        await page.locator('body button:visible').filter({ hasText: /google/i }).first().click().catch(() => {}); await page.waitForTimeout(1_200);
        await meas(page, '.login-google-btn', 'login-google'); await page.screenshot({ path: name('B', 'login-google-busy', width, theme), timeout: 4000 }).catch(() => {});
      } catch (e) { log(`B ${SIDE} ${width} ${theme} login: STOPPED ${(e as Error).message.slice(0, 200)}`); }
      await ctx.close();
    });
    test(`app disabled ${width} ${theme}`, async ({ browser }) => {
      test.skip(!AUTH_READY, 'no fixtures');
      const hold: { on: boolean } = { on: true };
      const ctx = await context(browser, width, theme, true, async (route, path, method) => {
        if (method === 'POST' && /^\/api\/(grok|grok-chat|briefing)/.test(path)) return hold.on; /* never answered: the button stays in its busy state */
        return false;
      });
      const page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
      const off = (sel: string) => page.locator(`${sel}:disabled:visible`).count();
      const shot = async (state: string) => { await page.waitForTimeout(600); await page.screenshot({ path: name('B', state, width, theme) }); };
      try {
        await go(page, '/arena', 14_000);
        await page.locator('main').getByRole('button', { name: /^\W*Quick/i }).first().click().catch(() => {}); await page.waitForTimeout(1_500);
        log(`B ${SIDE} ${width} ${theme} arena: fire buttons off ${await off('.arena-fire-btn')}`); await meas(page, '.arena-fire-btn', 'arena-fire'); await shot('arena-fire-busy');
        await go(page, '/briefing', 8_000);
        await page.locator('main').getByRole('button', { name: /generate/i }).first().click().catch(() => {}); await page.waitForTimeout(1_500);
        log(`B ${SIDE} ${width} ${theme} briefing: button off ${await off('.mb-brief-btn')}`); await meas(page, '.mb-brief-btn', 'briefing'); await shot('briefing-busy');
        await go(page, '/learn', 5_000);
        await page.locator('[data-testid="grok-launcher"]').first().click(); await page.waitForTimeout(1_500);
        log(`B ${SIDE} ${width} ${theme} chat empty: send off ${await off('.gchat-send')}`); await meas(page, '.gchat-send', 'chat-send'); await shot('chat-send-off');
        const quick = page.locator('.gchat-quick:visible').first();
        if (await quick.count()) { await quick.click().catch(() => {}); await page.waitForTimeout(1_500); }
        log(`B ${SIDE} ${width} ${theme} chat busy: quick off ${await off('.gchat-quick')}`); await meas(page, '.gchat-quick', 'chat-quick'); await shot('chat-quick-busy');
        await go(page, '/alerts', 9_000);
        log(`B ${SIDE} ${width} ${theme} alerts: telegram action buttons off ${await off('.tg-action-btn')}`); await meas(page, '.tg-action-btn', 'alerts-telegram'); await shot('alerts-telegram');
      } catch (e) { log(`B ${SIDE} ${width} ${theme} app: STOPPED ${(e as Error).message.replace(/\s+/g, ' ').slice(0, 220)}`); await shot('stopped').catch(() => {}); }
      await ctx.close();
    });
  }
}

/* K: landing keyboard focus, as it is today (item 127) */
if (GROUP === 'K') {
  for (const [width, theme] of VIEWS) {
    test(`landing focus ${width} ${theme}`, async ({ browser }) => {
      const ctx = await context(browser, width, theme, false, async () => false);
      const page = await ctx.newPage(); page.setDefaultTimeout(8_000);
      await go(page, '/', 7_000);
      for (let i = 1; i <= 6; i++) {
        await page.keyboard.press('Tab'); await page.waitForTimeout(350);
        const where = await page.evaluate(() => { const e = document.activeElement as HTMLElement | null; if (!e) return 'none'; const cs = getComputedStyle(e); return `${e.tagName.toLowerCase()} "${(e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 28)}" outline ${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}; shadow ${cs.boxShadow.slice(0, 40)}`; });
        log(`K ${SIDE} ${width} ${theme} tab ${i}: ${where}`);
        if (i === 1 || i === 3 || i === 6) await page.screenshot({ path: name('K', `tab${i}`, width, theme) });
      }
      await ctx.close();
    });
  }
}

/* C: the security check cannot load (#3067): challenges.cloudflare.com is blocked, 6 s on /login, Email and Password tabs */
if (GROUP === 'C') {
  for (const [width, theme] of VIEWS) {
    test(`stuck check ${width} ${theme}`, async ({ browser }) => {
      const ctx = await context(browser, width, theme, false, authAnswer());
      await ctx.route(/challenges\.cloudflare\.com/, (route) => route.abort());
      const page = await ctx.newPage(); page.setDefaultTimeout(8_000);
      try {
        await go(page, '/login', 6_000);
        await page.locator('body input[type="email"]').first().fill('account@example.com').catch(() => {}); await page.waitForTimeout(6_000);
        log(`C ${SIDE} ${width} ${theme} email tab: "${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 330)}"`);
        await page.screenshot({ path: name('C', 'email-tab', width, theme), fullPage: true });
        await page.locator('body button:visible').filter({ hasText: /use password/i }).first().click(); await page.waitForTimeout(6_000);
        log(`C ${SIDE} ${width} ${theme} password tab: "${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 330)}"`);
        await page.screenshot({ path: name('C', 'password-tab', width, theme), fullPage: true });
      } catch (e) { log(`C ${SIDE} ${width} ${theme}: STOPPED ${(e as Error).message.replace(/\s+/g, ' ').slice(0, 200)}`); }
      await ctx.close();
    });
  }
}

/* the label against its own fill at full strength, and as drawn (the button faded over the page) */
const nums = (c: string) => c.replace(/[^0-9.,]/g, '').split(',').map(Number);
const lum = (r: number, g: number, b: number) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a: number[], b: number[]) => { const x = lum(a[0], a[1], a[2]), y = lum(b[0], b[1], b[2]); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
async function meas(page: Page, sel: string, label: string) {
  const m = await page.locator(sel + ':disabled:visible').first().evaluate((e) => { const cs = getComputedStyle(e as HTMLElement); return { color: cs.color, bg: cs.backgroundColor, border: cs.borderTopColor, opacity: cs.opacity, page: getComputedStyle(document.body).backgroundColor }; }).catch(() => null);
  if (!m) { log(`M ${SIDE} ${label}: no disabled button found`); return; }
  const pg = nums(m.page); const over = (c: number[]) => { const al = c.length > 3 ? c[3] : 1; return [0, 1, 2].map((i) => c[i] * al + pg[i] * (1 - al)); }; const fg = over(nums(m.color)), bg = over(nums(m.bg)); const o = parseFloat(m.opacity);
  const mix = (a: number[]) => a.slice(0, 3).map((v, i) => v * o + pg[i] * (1 - o));
  log(`M ${SIDE} ${label}: label ${m.color}; fill ${m.bg}; border ${m.border}; opacity ${m.opacity}; label vs fill ${ratio(fg, bg).toFixed(2)}; as drawn ${ratio(mix(fg), mix(bg)).toFixed(2)}`);
}

/* S: the sign-up "Confirm your email" screen, nothing else (release 5). Built from the ref on the runner: no typing into any hosted site. */
if (GROUP === 'S') {
  for (const [width, theme] of VIEWS) {
    test(`confirm email ${width} ${theme}`, async ({ browser }) => {
      const ctx = await context(browser, width, theme, false, authAnswer());
      const page = await ctx.newPage(); page.setDefaultTimeout(8_000);
      try {
        await go(page, '/login?signup=1'); await page.locator('body button:visible').filter({ hasText: /password/i }).first().click().catch(() => {}); await page.waitForTimeout(800);
        const tab = page.locator('body button:visible').filter({ hasText: /^\s*Create account\s*$/i }).first(); if (await tab.count()) await tab.click();
        await page.locator('body input[type="email"]').first().fill('account@example.com');
        const boxes = page.locator('body input[type="password"]'); await boxes.nth(0).fill('Qa-Stand1n-Pass9x'); if (await boxes.count() > 1) await boxes.nth(1).fill('Qa-Stand1n-Pass9x'); await page.waitForTimeout(2_500);
        await page.locator('body button:visible').filter({ hasText: /create account/i }).last().click(); await page.waitForTimeout(2_500);
        log(`S ${SIDE} ${width} ${theme}: "${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 260)}"`);
        await page.screenshot({ path: name('S', 'confirm-email', width, theme) });
      } catch (e) { log(`S ${SIDE} ${width} ${theme}: STOPPED ${(e as Error).message.replace(/\s+/g, ' ').slice(0, 200)}`); }
      await ctx.close();
    });
  }
}
