/* Round 11b (QA): Settings every control, then the signed-in pages in Korean, on staging with the DEV-project Pro fixture. Every write is answered by the test. Prints [R11B] lines. */
import { test, type Page, type Route } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';

test.describe.configure({ timeout: 900_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
const log = (t: string) => console.log(`[R11B] ${t}`);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const lines = (page: Page, root = 'body') => page.locator(root).first().innerText().then((t) => t.split('\n').map(clean).filter(Boolean)).catch(() => [] as string[]);
const ALLOW = /^(LiquidityHQ|AI|API|BTC|ETH|USD|USDT|OI|RSI|EMA|MACD|CVD|FR|PnL|Pro|Free|UTC|Bybit|Binance|Telegram|Finnhub|Hyperliquid|Google|Whop|Supabase)$/i;
const english = (l: string) => { if (/[가-힣]/.test(l)) return false; const w = (l.match(/[A-Za-z]{3,}/g) ?? []).filter((x) => !ALLOW.test(x)); return w.length >= 2 && !/^https?:|@|^[A-Z0-9 ./%:+-]+$/.test(l); };

async function open(browser: import('@playwright/test').Browser, width: number) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  await ctx.route(/whop\.com|posthog|sentry/, (route) => route.abort());
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
    const u = new URL(route.request().url()); const m = route.request().method();
    if (u.pathname.endsWith('/auth/v1/token')) return route.fallback();
    if (['GET', 'HEAD', 'OPTIONS'].includes(m)) return isPaidAiPath(u.pathname + u.search) ? json(route, 503, {}) : route.fallback();
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(6_000);
  const boxes: string[] = []; page.on('dialog', (d) => { boxes.push(d.message()); void d.dismiss(); });
  return { ctx, page, boxes };
}

test('settings every control (English, 1280)', async ({ browser }) => {
  const { ctx, page, boxes } = await open(browser, 1280);
  await page.goto('/settings', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(10_000);
  const sel = 'body button:visible, body [role="tab"]:visible, body select:visible, body input[type="checkbox"]:visible, body [role="switch"]:visible, body input[type="text"]:visible, body input[type="email"]:visible, body textarea:visible';
  const total = Math.min(await page.locator(sel).count(), 70);
  const labelsOf = await page.locator(sel).evaluateAll((els) => els.map((e) => ((e as HTMLElement).innerText || e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.getAttribute('title') || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 30)));
  log(`controls ${total}: ${JSON.stringify(labelsOf.slice(0, 70))}`);
  const base = await lines(page);
  for (let i = 0; i < total; i++) {
    const c = page.locator(sel).nth(i); const label = labelsOf[i] ?? '';
    if (/delete|sign out|log out|disconnect|upgrade|subscribe|cancel|export|download|manage|danger|report/i.test(label)) { log(`skipped "${label}"`); continue; }
    const before = await lines(page);
    const tag = await c.evaluate((e) => e.tagName + ':' + (e as HTMLInputElement).type).catch(() => '');
    if (/INPUT:(text|email)|TEXTAREA/.test(tag)) { await c.fill('qa x').catch(() => {}); await page.waitForTimeout(400); }
    else await c.click({ timeout: 2_500 }).catch(() => {});
    await page.waitForTimeout(800);
    if (new URL(page.url()).pathname !== '/settings') { log(`"${label}" leaves to ${new URL(page.url()).pathname}`); await page.goto('/settings', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(6_000); continue; }
    const after = await lines(page);
    const fresh = after.filter((x) => !before.includes(x) && !/Backup feed|Delayed ·/.test(x)).slice(0, 4);
    if (fresh.length) log(`"${label}" -> ${JSON.stringify(fresh.map((x) => x.slice(0, 120)))}`);
    await page.keyboard.press('Escape').catch(() => {});
  }
  log(`browser boxes ${JSON.stringify(boxes)}`);
  await ctx.close();
});

test('signed-in pages in Korean (1280)', async ({ browser }) => {
  const { ctx, page } = await open(browser, 1280);
  await page.goto('/settings', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(9_000);
  const ko = page.getByRole('button', { name: /한국어/ }).or(page.getByText('한국어', { exact: true })).first();
  if (!(await ko.count())) { log('no Korean choice in Settings'); await ctx.close(); return; }
  await ko.scrollIntoViewIfNeeded(); await ko.click(); await page.waitForTimeout(4_000);
  const own = await lines(page); log(`/settings in Korean: Korean letters ${/[가-힣]/.test(own.join(' '))}; English-looking lines ${JSON.stringify([...new Set(own.filter(english))].slice(0, 16).map((x) => x.slice(0, 80)))}`);
  for (const path of ['/journal', '/alerts', '/calc', '/dashboard']) {
    const link = page.locator(`a[href="${path}"]:visible`).first();
    if (await link.count()) { await link.click().catch(() => {}); } else { log(`${path}: no link on screen`); continue; }
    await page.waitForTimeout(9_000);
    const got = await lines(page, 'main'); const eng = [...new Set(got.filter(english))];
    log(`${path} in Korean: at ${new URL(page.url()).pathname}; Korean letters ${/[가-힣]/.test(got.join(' '))}; English-looking lines ${eng.length} ${JSON.stringify(eng.slice(0, 16).map((x) => x.slice(0, 80)))}`);
  }
  await ctx.close();
});
