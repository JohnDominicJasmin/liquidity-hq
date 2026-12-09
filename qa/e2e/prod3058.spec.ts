/* #3019 "How to test" on production (QA). No production account and no credential: the signed-in state is pretended inside the test browser, and every database, auth and API request is
 * answered by the test, so nothing reaches the production database or the AI. Only the site's own pages, files and public wording are really fetched. Prints [P] lines. */
import { test, expect, type Browser, type Page, type Route } from '@playwright/test';

const SITE = 'https://liquidity-hq.com';
test.describe.configure({ timeout: 300_000, retries: 0 });
const log = (t: string) => console.log(`[P] ${t}`);
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
let ID = '00000000-0000-4000-8000-000000000042';
let ONBOARDED = true;
const makeUser = (id: string) => ({ id, aud: 'authenticated', role: 'authenticated', email: 'qa-stand-in@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z', email_confirmed_at: '2026-01-01T00:00:00Z' });
const exp = Math.floor(Date.now() / 1000) + 3600;
const sessionFor = (id: string) => { const user = makeUser(id); return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, exp, role: 'authenticated', email: user.email })}.stand-in`, refresh_token: 'stand-in', token_type: 'bearer', expires_in: 3600, expires_at: exp, user }; };
const answer = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });

async function open(browser: Browser, width: number, id = '00000000-0000-4000-8000-000000000042', onboarded = true) {
  const session = sessionFor(id); const user = session.user;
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
    const rows = /subscription/.test(u.pathname) ? [{ user_id: id, role: 'pro', status: 'active', provider: 'whop', current_period_end: new Date(Date.now() + 30 * 864e5).toISOString() }]
      : /onboarding/.test(u.pathname) ? onboarded ? [{ user_id: id, profile_complete: true, tour_complete: true }] : [] : [];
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

test('version', async ({ request }) => { const v = await (await request.get(SITE + '/api/version')).json(); log('version ' + JSON.stringify(v)); expect(v.commit).toBe('1a27ace'); });

for (const width of [390, 1280]) {
  test('setup wizard keeps answers ' + width, async ({ browser }) => {
    const { ctx, page } = await open(browser, width, '00000000-0000-4000-8000-0000000000a1', false);
    await go(page, '/dashboard', 9_000);
    const root = page.locator('.obw-root');
    log(width + ' wizard shown: ' + (await root.count()) + '; text "' + (await root.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120) + '"');
    await root.getByText(/Select your country/i).first().click(); await page.waitForTimeout(500); await page.locator('.obw-menu-list > *').nth(2).click(); await page.waitForTimeout(400);
    const country = (await root.innerText()).replace(/\s+/g, ' ').slice(0, 160);
    await root.getByText('$5k - $25k').first().click();
    await root.getByRole('button', { name: /^\s*Continue\s*$/i }).first().click(); await page.waitForTimeout(1_000);
    const step2 = (await root.innerText()).replace(/\s+/g, ' ').slice(0, 140);
    await root.locator('button').filter({ hasText: /1-3 years/i }).first().click(); await page.waitForTimeout(700);
    log(width + ' before reload: step 2 text "' + step2 + '"; kept ' + JSON.stringify(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('lhq_draft_')))));
    await page.screenshot({ path: 'qa/.shots/p3058-' + width + '-wizard-before.png' });
    await go(page, '/dashboard', 9_000);
    const after = (await root.innerText().catch(() => '')).replace(/\s+/g, ' ');
    log(width + ' after reload: "' + after.slice(0, 200) + '"');
    await page.screenshot({ path: 'qa/.shots/p3058-' + width + '-wizard-after.png' });
    expect(after).toContain('trading crypto');
    log(width + ' picked experience still marked: ' + (await root.locator('button').filter({ hasText: /1-3 years/i }).first().evaluate((e) => e.className + ' aria-pressed=' + e.getAttribute('aria-pressed'))));
    await ctx.close();
  });

  test('reads stay with their account ' + width, async ({ browser }) => {
    const A = '00000000-0000-4000-8000-0000000000b1', B = '00000000-0000-4000-8000-0000000000b2';
    const rows = [{ signal: 'BULLISH', confidence: 70, coin: 'btc', time: '10:00:00', reasoning: 'QA stand-in read', session: 'Asia' }];
    const a = await open(browser, width, A);
    await a.ctx.addInitScript((r) => { try { if (!sessionStorage.getItem('qa-seeded')) { sessionStorage.setItem('qa-seeded', '1'); sessionStorage.setItem('arena-session-history-v1', JSON.stringify(r)); sessionStorage.setItem('lhq_brief', 'QA stand-in briefing text'); sessionStorage.setItem('lhq_brief_ts', String(Date.now())); } } catch { /* private */ } }, rows);
    await go(a.page, '/arena', 12_000);
    const keysA = await a.page.evaluate(() => Object.keys(localStorage).filter((k) => /arena-session-history|lhq_brief/.test(k)));
    log(width + ' account A arena: history shown ' + (await a.page.locator('main').innerText()).includes('BTC') + '; kept as ' + JSON.stringify(keysA));
    await go(a.page, '/briefing', 9_000);
    log(width + ' account A briefing shows the kept text: ' + (await a.page.locator('main').innerText()).includes('QA stand-in briefing text'));
    await a.page.screenshot({ path: 'qa/.shots/p3058-' + width + '-briefing-A.png' });
    const storage = await a.ctx.storageState();
    await a.ctx.close();
    const b = await open(browser, width, B);
    await b.ctx.addInitScript((st) => { try { for (const o of st.origins) for (const i of o.localStorage) if (/arena-session-history|lhq_brief|arena-results/.test(i.name)) localStorage.setItem(i.name, i.value); } catch { /* private */ } }, storage);
    await go(b.page, '/arena', 12_000);
    log(width + ' account B (same browser data) arena: sees A history ' + (await b.page.locator('main').innerText()).includes('QA stand-in read'));
    await go(b.page, '/briefing', 9_000);
    log(width + ' account B briefing shows A text: ' + (await b.page.locator('main').innerText()).includes('QA stand-in briefing text'));
    await b.ctx.close();
  });

  test('changelog ' + width, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
    await ctx.route(/liquidity-hq\.com\/(ingest|monitoring)/, (route) => route.abort());
    const page = await ctx.newPage(); const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
    await go(page, '/changelog');
    const text = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    const lines = ['Your setup answers are kept if you reload part way through.', 'Arena results and the briefing stay with your own account.'];
    log(width + ' changelog lines ' + lines.filter((l) => text.includes(l)).length + '/2');
    for (const l of lines) expect(text).toContain(l);
    for (const path of ['/', '/dashboard', '/arena', '/briefing', '/learn', '/login', '/about']) { await go(page, path, 4_000); log(width + ' signed out ' + path + ': ' + new URL(page.url()).pathname); }
    log(width + ' page errors ' + JSON.stringify(errors)); expect(errors).toEqual([]);
    await ctx.close();
  });
}
