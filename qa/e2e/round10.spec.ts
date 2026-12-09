/* Hand-off and claims audit round 10 (QA), on the runner's own build (localhost). Signed out. Every sign-in request is answered by the test, so no account is created and no email is sent;
 * addresses and passwords are made up. Prints [R10] lines. */
import { test, type Browser, type Page, type Route } from '@playwright/test';

test.describe.configure({ timeout: 600_000, retries: 0 });
const log = (area: string, text: string) => console.log(`[R10] ${area} | ${text}`);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
let n = 0;
const shot = (page: Page, name: string) => page.screenshot({ path: `qa/.shots/r10-${name}-${++n}.png` }).catch(() => {});
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }, body: JSON.stringify(body) });
const err = (status: number, msg: string, code?: string) => ({ status, body: { code: status, error_code: code, msg, message: msg, error_description: msg } });
type Ans = { status: number; body: unknown } | 'abort';
const made = () => `Qa-${Math.random().toString(36).slice(2, 10)}A7x!`;

async function open(browser: Browser, width: number, lang = 'en') {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); } catch { /* private */ } }, lang);
  const world: { auth: Ans; asked: string[] } = { auth: err(500, 'Internal error'), asked: [] };
  await ctx.route(/supabase\.co\/auth\/v1\//, async (route) => {
    const r = route.request(); if (r.method() === 'OPTIONS') return json(route, 200, {});
    world.asked.push(`${r.method()} ${new URL(r.url()).pathname.replace('/auth/v1/', '')}`);
    return world.auth === 'abort' ? route.abort() : json(route, world.auth.status, world.auth.body);
  });
  await ctx.route(/\/api\/auth\//, (route) => json(route, 200, {}));
  await ctx.route(/\/(ingest|monitoring)(\/|\?|$)/, (route) => route.abort());
  const page = await ctx.newPage(); page.setDefaultTimeout(8_000);
  return { ctx, page, world };
}
const go = async (page: Page, path: string, wait = 5_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };
const main = (page: Page) => page.locator('main').first().innerText().then((t) => t.split('\n').map(clean).filter(Boolean)).catch(() => [] as string[]);
const fresh = async (page: Page, before: string[]) => (await main(page)).filter((x) => !before.includes(x)).slice(0, 6);
const controls = (page: Page) => page.locator('main button:visible, main a:visible').evaluateAll((els) => els.map((e) => `${(e as HTMLElement).innerText.replace(/\s+/g, ' ').trim()}${(e as HTMLButtonElement).disabled ? ' (off)' : ''}`).filter((t) => t && t !== ' (off)').slice(0, 14));
const click = async (page: Page, name: RegExp) => { const b = page.locator('main').getByRole('button', { name }).first(); if (!(await b.count())) return false; await b.click({ timeout: 8_000 }).catch(() => {}); return true; };

test('sign in and sign up', async ({ browser }) => {
  const { ctx, page, world } = await open(browser, 390);
  const attempt = async (label: string, ans: Ans, act: () => Promise<unknown>) => {
    world.auth = ans; const before = await main(page); const start = world.asked.length;
    await act(); await page.waitForTimeout(2_500);
    log(label, `asked ${JSON.stringify(world.asked.slice(start))}; new ${JSON.stringify(await fresh(page, before))}; controls ${JSON.stringify(await controls(page))}`);
    await shot(page, label.replace(/\W+/g, '-'));
  };
  await go(page, '/login', 7_000);
  log('login', `page ${JSON.stringify(await main(page))}`);
  const email = () => page.locator('main input[type="email"]').first();
  const toPassword = async () => { await go(page, '/login', 6_000); await click(page, /password/i); await page.waitForTimeout(800); };
  for (const [label, ans] of [['magic link ok', { status: 200, body: {} }], ['magic link too soon', err(429, 'For security purposes, you can only request this after 47 seconds.', 'over_email_send_rate_limit')], ['magic link no answer', 'abort']] as [string, Ans][]) {
    await go(page, '/login', 6_000); await email().fill('qa-nobody@example.com'); await page.waitForTimeout(2_000);
    await attempt(label, ans, () => click(page, /magic link|send/i));
  }
  for (const [label, ans] of [['wrong password', err(400, 'Invalid login credentials', 'invalid_credentials')], ['too many tries', err(429, 'Request rate limit reached', 'over_request_rate_limit')], ['sign in no answer', 'abort'], ['suspended', err(400, 'User is banned', 'user_banned')], ['unconfirmed', err(400, 'Email not confirmed', 'email_not_confirmed')]] as [string, Ans][]) {
    await toPassword(); await email().fill('qa-nobody@example.com'); const pw = made(); await page.locator('main input[type="password"]').first().fill(pw); await page.waitForTimeout(2_000);
    await attempt(label, ans, () => page.locator('main button:visible').filter({ hasText: /^\s*Sign In\s*$/i }).last().click());
  }
  await attempt('resend confirmation too soon', err(429, 'For security purposes, you can only request this after 47 seconds.', 'over_email_send_rate_limit'), () => click(page, /resend/i));
  const signup = async (a: string, b: string) => { await go(page, '/login?signup=1', 6_000); await click(page, /password/i); await page.waitForTimeout(800); const tab = page.locator('main button:visible').filter({ hasText: /sign up|create/i }).first(); if (await tab.count()) await tab.click(); await email().fill('qa-nobody@example.com'); const boxes = page.locator('main input[type="password"]'); await boxes.nth(0).fill(a); if (await boxes.count() > 1) await boxes.nth(1).fill(b); await page.waitForTimeout(2_000); };
  const create = () => page.locator('main button:visible').filter({ hasText: /create account/i }).last().click();
  const good = made();
  await signup(good, `${good}x`); await attempt('sign up mismatch', 'abort', create);
  await signup('short', 'short'); await attempt('sign up weak', 'abort', create);
  await signup(good, good); await attempt('sign up address already used', { status: 200, body: { id: 'x', aud: 'authenticated', email: 'qa-nobody@example.com', identities: [] } }, create);
  await signup(good, good); await attempt('sign up check your email', { status: 200, body: { id: 'y', aud: 'authenticated', email: 'qa-nobody@example.com', identities: [{ id: 'y' }], confirmation_sent_at: new Date().toISOString() } }, create);
  await signup(good, good); await attempt('sign up server error', err(500, 'Database error saving new user', 'unexpected_failure'), create);
  await signup(good, good); await attempt('sign up no answer', 'abort', create);
  log('login', `address kept after reload: ${await (async () => { await go(page, '/login', 5_000); await email().fill('qa-keep@example.com'); await go(page, '/login', 5_000); return JSON.stringify(await email().inputValue()); })()}`);
  await ctx.close();
});

test('forgot and reset', async ({ browser }) => {
  const { ctx, page, world } = await open(browser, 390);
  for (const [label, ans] of [['forgot ok', { status: 200, body: {} }], ['forgot too soon', err(429, 'For security purposes, you can only request this after 47 seconds.', 'over_email_send_rate_limit')], ['forgot no answer', 'abort']] as [string, Ans][]) {
    await go(page, '/forgot-password', 6_000); if (label === 'forgot ok') log('forgot', `page ${JSON.stringify(await main(page))}`);
    await page.locator('main input[type="email"]').first().fill('qa-nobody@example.com'); await page.waitForTimeout(2_000);
    world.auth = ans; const before = await main(page); await page.locator('main button:visible').filter({ hasText: /send|reset/i }).first().click(); await page.waitForTimeout(2_500);
    log(label, `new ${JSON.stringify(await fresh(page, before))}; controls ${JSON.stringify(await controls(page))}`); await shot(page, label.replace(/\W+/g, '-'));
  }
  await go(page, '/reset-password', 9_000);
  log('reset without a link', `page ${JSON.stringify(await main(page))}; controls ${JSON.stringify(await controls(page))}`); await shot(page, 'reset-nolink');
  await go(page, '/reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', 9_000);
  log('reset with an expired link', `page ${JSON.stringify(await main(page))}; controls ${JSON.stringify(await controls(page))}`); await shot(page, 'reset-expired');
  await ctx.close();
});

const PAGES = ['/help', '/faq', '/about', '/status', '/contact', '/security', '/accessibility', '/terms', '/privacy', '/refund', '/disclaimer'];
test('pages text', async ({ browser }) => {
  const { ctx, page } = await open(browser, 1280);
  for (const path of PAGES) {
    await go(page, path, 6_000);
    if (path === '/faq' || path === '/help') for (const s of await page.locator('main details > summary, main [aria-expanded="false"]').all()) await s.click({ timeout: 1_500 }).catch(() => {});
    await page.waitForTimeout(800);
    const text = (await main(page)).join(' | ');
    for (let i = 0; i < text.length; i += 900) log(`TEXT ${path} ${i / 900}`, text.slice(i, i + 900));
    log(`LINKS ${path}`, JSON.stringify(await page.locator('main a').evaluateAll((els) => [...new Set(els.map((e) => `${(e as HTMLElement).innerText.replace(/\s+/g, ' ').trim().slice(0, 30)} -> ${e.getAttribute('href')}`))])));
    await shot(page, `page-${path.slice(1)}`);
  }
  await ctx.close();
});
