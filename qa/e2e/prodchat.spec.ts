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

for (const width of [390, 1280]) {
  test(`chat send ${width}`, async ({ browser }) => {
    const { ctx, page, asked } = await open(browser, width);
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 200))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    const state = async (label: string) => { const panel = (await page.locator('[class*="gchat"]').first().innerText().catch(() => '')).replace(/s+/g, ' ').slice(0, 400); log(`${width} ${label}: box "${await page.locator('textarea.gchat-input').inputValue()}"; disabled ${await page.locator('textarea.gchat-input').isDisabled()}; posts ${JSON.stringify(asked.filter((a) => a.startsWith('POST')))}; panel "${panel}"`); };
    await go(page, '/learn');
    const launcher = page.locator('[data-testid="grok-launcher"]').first(); await launcher.click();
    const box = page.locator('textarea.gchat-input'); await page.waitForTimeout(2_000);
    await box.fill('fresh question, no reload'); await box.press('Enter'); await page.waitForTimeout(3_000); await state('fresh + Enter');
    await go(page, '/learn'); if (!(await box.isVisible().catch(() => false))) await launcher.click(); await page.waitForTimeout(2_000); await state('opened after the send, reload');
    await box.fill('Is open interest rising?'); await page.waitForTimeout(800);
    await go(page, '/learn'); if (!(await box.isVisible().catch(() => false))) await launcher.click(); await page.waitForTimeout(3_000); await state('kept question after reload');
    await page.locator('button.gchat-send').click().catch((e) => log(`${width} send button: ${(e as Error).message.slice(0, 120)}`)); await page.waitForTimeout(4_000); await state('after the send button');
    log(`${width} errors ${JSON.stringify([...new Set(errors)].slice(0, 6))}; storage ${JSON.stringify(await drafts(page))}`);
    await ctx.close();
  });
}
