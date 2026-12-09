/* #3019 "How to test" on production (QA). No production account and no credential: the signed-in state is pretended inside the test browser, and every database, auth and API request is
 * answered by the test, so nothing reaches the production database or the AI. Only the site's own pages, files and public wording are really fetched. Prints [P] lines. */
import { test, expect, type Browser, type Page, type Route } from '@playwright/test';

const SITE = 'https://liquidity-hq.com';
test.describe.configure({ timeout: 240_000, retries: 0 });
const log = (t: string) => console.log(`[P] ${t}`);
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const ID = '00000000-0000-4000-8000-000000000042';
const user = { id: ID, aud: 'authenticated', role: 'authenticated', email: 'qa-stand-in@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z', email_confirmed_at: '2026-01-01T00:00:00Z' };
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ID, exp, role: 'authenticated', email: user.email })}.stand-in`, refresh_token: 'stand-in', token_type: 'bearer', expires_in: 3600, expires_at: exp, user };
const answer = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });

async function open(browser: Browser, width: number) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript((s) => { try { localStorage.setItem('sb-qdpwhnvmhqgzijuwopso-auth-token', JSON.stringify(s)); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }, session);
  const asked: string[] = [];
  await ctx.routeWebSocket(/supabase\.co/, () => { /* held: never connected to the server */ });
  await ctx.route(/whop\.com|posthog|sentry/, (route) => route.abort());
  await ctx.route(/supabase\.co\//, async (route) => {
    const r = route.request(); const u = new URL(r.url());
    if (r.method() === 'OPTIONS') return answer(route, {});
    if (u.pathname.includes('/auth/v1/user')) return answer(route, user);
    if (u.pathname.includes('/auth/v1/')) return answer(route, session);
    if (r.method() !== 'GET' && r.method() !== 'HEAD') return answer(route, [], 201);
    const rows = /subscription/.test(u.pathname) ? [{ user_id: ID, role: 'pro', status: 'active', provider: 'whop', current_period_end: new Date(Date.now() + 30 * 864e5).toISOString() }]
      : /onboarding/.test(u.pathname) ? [{ user_id: ID, profile_complete: true, tour_complete: true }] : [];
    return answer(route, (r.headers().accept ?? '').includes('pgrst.object') ? rows[0] ?? {} : rows);
  });
  await ctx.route(/liquidity-hq\.com\/(api|ingest|monitoring)(\/|\?|$)/, async (route) => {
    const r = route.request(); const u = new URL(r.url());
    if (r.method() === 'GET' && /^\/api\/(labels|version)/.test(u.pathname)) return route.fallback();
    asked.push(`${r.method()} ${u.pathname}`);
    if (u.pathname === '/api/price-alerts') return answer(route, { alerts: [] });
    return answer(route, {});
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(10_000);
  return { ctx, page, asked };
}
const go = async (page: Page, path: string, wait = 7_000) => { await page.goto(SITE + path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };
const drafts = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('lhq_draft_')));

test('version', async ({ request }) => { const v = await (await request.get(`${SITE}/api/version`)).json(); log(`version ${JSON.stringify(v)}`); expect(v.commit).toBe('035d83c'); });

for (const width of [390, 1280]) {
  test(`chat question ${width}`, async ({ browser }) => {
    const { ctx, page, asked } = await open(browser, width);
    await go(page, '/learn');
    const launcher = page.locator('[data-testid="grok-launcher"]').first(); await launcher.click();
    const box = page.locator('textarea.gchat-input'); await box.fill('Is open interest rising?'); await page.waitForTimeout(800);
    log(`${width} chat: kept ${JSON.stringify(await drafts(page))}`);
    await go(page, '/learn'); if (!(await box.isVisible().catch(() => false))) await launcher.click();
    await expect(box).toHaveValue('Is open interest rising?');
    log(`${width} chat: after reload "${await box.inputValue()}"`);
    await page.screenshot({ path: `qa/.shots/p3019-${width}-chat.png` });
    await box.press('Enter'); await page.waitForTimeout(2_500);
    log(`${width} chat: after send "${await box.inputValue()}"; sent ${JSON.stringify(asked.filter((a) => /chat|grok/.test(a)))}`);
    await expect(box).toHaveValue('');
    await ctx.close();
  });

  test(`thesis ${width}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width);
    const openTab = async () => { await go(page, '/journal'); await page.locator('main button:visible, main [role="tab"]:visible').filter({ hasText: /Thesis Tracker/i }).first().click(); await page.waitForTimeout(1_500); };
    await openTab();
    const fields = () => page.locator('main textarea:visible, main input[type="text"]:visible, main input:not([type]):visible');
    if (!(await fields().count())) { await page.locator('main button:visible').filter({ hasText: /new|add|\+/i }).first().click(); await page.waitForTimeout(800); }
    log(`${width} thesis: fields ${await fields().count()}`);
    const area = page.locator('main textarea:visible').first(); const field = (await area.count()) ? area : fields().first();
    await field.fill('QA thesis draft: funding cools then price follows'); await page.waitForTimeout(800);
    log(`${width} thesis: kept ${JSON.stringify(await drafts(page))}`);
    await go(page, '/learn', 3_000); await openTab();
    if (!(await fields().count())) { await page.locator('main button:visible').filter({ hasText: /new|add|\+/i }).first().click(); await page.waitForTimeout(800); }
    const back = (await page.locator('main textarea:visible').count()) ? page.locator('main textarea:visible').first() : fields().first();
    log(`${width} thesis: after leaving and coming back "${await back.inputValue()}"`);
    await page.screenshot({ path: `qa/.shots/p3019-${width}-thesis.png` });
    await expect(back).toHaveValue('QA thesis draft: funding cools then price follows');
    await ctx.close();
  });

  test(`alert price ${width}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width);
    await go(page, '/alerts', 9_000);
    const price = page.locator('main input[type="number"]').first(); await price.scrollIntoViewIfNeeded(); await price.fill('95123'); await page.waitForTimeout(800);
    log(`${width} alerts: kept ${JSON.stringify(await drafts(page))}`);
    await go(page, '/alerts', 9_000);
    await expect(price).toHaveValue('95123');
    log(`${width} alerts: after reload "${await price.inputValue()}"`);
    await price.scrollIntoViewIfNeeded(); await page.screenshot({ path: `qa/.shots/p3019-${width}-alerts.png` });
    await ctx.close();
  });

  test(`changelog and public pages ${width}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
    await ctx.route(/liquidity-hq\.com\/(ingest|monitoring)/, (route) => route.abort());
    const page = await ctx.newPage(); const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
    await go(page, '/changelog');
    const text = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    const lines = ['an ended session has a Sign in link', 'a plain sentence says why', 'still there when you leave the page and come back', 'have a button to your Alerts page', 'are kept if you leave or reload'];
    log(`${width} changelog: tag shown ${text.includes('2026.12.09.3')}; lines ${lines.filter((l) => text.includes(l)).length}/5`);
    for (const l of lines) expect(text).toContain(l);
    for (const path of ['/', '/dashboard', '/alerts', '/journal', '/briefing', '/learn', '/login']) { await go(page, path, 4_000); log(`${width} signed out ${path}: ${new URL(page.url()).pathname}`); }
    log(`${width} signed out page errors ${JSON.stringify(errors)}`);
    expect(errors).toEqual([]);
    await ctx.close();
  });
}
