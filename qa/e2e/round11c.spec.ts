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
    if (m === 'GET' && (u.pathname.includes('user_settings') || u.pathname === '/api/settings')) { const res = await route.fetch().catch(() => null); const body = res ? await res.json().catch(() => null) : null; if (body) { const set = (r: Record<string, unknown>) => ({ ...r, language: 'ko' }); await json(route, 200, Array.isArray(body) ? body.map(set) : body.settings ? { ...body, settings: set(body.settings) } : set(body)); return; } }
    if (['GET', 'HEAD', 'OPTIONS'].includes(m)) return isPaidAiPath(u.pathname + u.search) ? json(route, 503, {}) : route.fallback();
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(6_000);
  const boxes: string[] = []; page.on('dialog', (d) => { boxes.push(d.message()); void d.dismiss(); });
  return { ctx, page, boxes };
}

test('signed-in pages in Korean, loaded straight (1280)', async ({ browser }) => {
  const { ctx, page } = await open(browser, 1280);
  for (const path of ['/journal', '/calc', '/alerts', '/settings', '/arena', '/briefing']) {
    await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(10_000);
    const got = await lines(page); const eng = [...new Set(got.filter(english))];
    log(`${path} in Korean: Korean letters ${/[가-힣]/.test(got.join(' '))}; English-looking lines ${eng.length} ${JSON.stringify(eng.slice(0, 18).map((x) => x.slice(0, 80)))}`);
  }
  await ctx.close();
});
