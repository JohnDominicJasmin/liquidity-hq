/* Hand-off audit round 11, live half (QA). MODE public = production pages, signed out, as a visitor sees them (read only); MODE signed = staging with the DEV-project Pro fixture (every write answered by the test).
 * Two passes per page: Korean at 1280 (English left on a page that is not English) and English at 390 (press every control once). Prints [R11] lines. */
import { test, type Browser, type Page, type Route } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';

const MODE: string = 'signed';
const SITE = 'https://liquidity-hq.com';
test.describe.configure({ timeout: 900_000, retries: 0 });
if (MODE === 'signed') test.skip(!AUTH_READY, 'no fixtures');
const log = (page: string, text: string) => console.log(`[R11] ${page} | ${text}`);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

const PUBLIC = ['/funding', '/correlation', '/hours', '/econ-calendar', '/live-tracking', '/playbook', '/learn', '/changelog', '/status', '/help', '/liq', '/scanner'];
const SIGNED = ['/settings', '/journal', '/alerts', '/calc'];
const PAGES = MODE === 'public' ? PUBLIC : SIGNED;

async function open(browser: Browser, width: number, lang: string) {
  const viewport = { width, height: width < 500 ? 844 : 900 };
  const ctx = MODE === 'signed' ? await signedInContext(browser, 'a', { viewport, theme: 'dark' }) : await browser.newContext({ viewport, serviceWorkers: 'block' });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); } catch { /* private */ } }, lang);
  await ctx.route(/whop\.com|posthog|sentry/, (route) => route.abort());
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
    const u = new URL(route.request().url()); const m = route.request().method();
    if (u.pathname.endsWith('/auth/v1/token')) return route.fallback();
    if (['GET', 'HEAD', 'OPTIONS'].includes(m)) return isPaidAiPath(u.pathname + u.search) ? json(route, 503, {}) : route.fallback();
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(6_000);
  return { ctx, page };
}
const url = (path: string) => (MODE === 'public' ? SITE + path : path);
const go = async (page: Page, path: string, wait = 9_000) => { await page.goto(url(path), { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };
const lines = (page: Page) => page.locator('main').first().innerText().then((t) => t.split('\n').map(clean).filter(Boolean)).catch(() => [] as string[]);

/* a line of English where the page is Korean: two or more Latin words and no Hangul; tickers, numbers, brand names and units do not count */
const ALLOW = /^(LiquidityHQ|AI|API|BTC|ETH|USD|USDT|OI|RSI|EMA|MACD|CVD|FR|PnL|Pro|Free|UTC|Bybit|Binance|Telegram|Finnhub|Hyperliquid)$/i;
const english = (l: string) => { if (/[가-힣]/.test(l)) return false; const w = (l.match(/[A-Za-z]{3,}/g) ?? []).filter((x) => !ALLOW.test(x)); return w.length >= 2 && !/^https?:|@|^[A-Z0-9 ./%:+-]+$/.test(l); };

for (const path of PAGES) {
  test(`korean ${path}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 1280, 'ko');
    try {
      await go(page, path); const got = await lines(page); const eng = [...new Set(got.filter(english))].slice(0, 14);
      log(path, `KO 1280: opens at ${new URL(page.url()).pathname}; lines ${got.length}; Korean letters on page ${/[가-힣]/.test(got.join(' '))}; English-looking lines ${eng.length} ${JSON.stringify(eng.map((x) => x.slice(0, 90)))}`);
    } catch (e) { log(path, `KO STOPPED ${clean((e as Error).message).slice(0, 180)}`); }
    await ctx.close();
  });
  test(`controls ${path}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 390, 'en');
    try {
      await go(page, path); const base = await lines(page);
      const sel = 'main button:visible, main [role="tab"]:visible, main summary:visible, main select:visible, main input[type="checkbox"]:visible, main [role="switch"]:visible';
      const total = Math.min(await page.locator(sel).count(), 36);
      log(path, `EN 390: controls ${total}; opens at ${new URL(page.url()).pathname}`);
      for (let i = 0; i < total; i++) {
        const c = page.locator(sel).nth(i);
        const label = clean(await c.evaluate((e) => (e as HTMLElement).innerText || e.getAttribute('aria-label') || e.getAttribute('title') || e.tagName).catch(() => '')).slice(0, 36);
        if (/delete|remove|clear|sign out|log out|upgrade|subscribe|cancel|disconnect|reset|danger|account/i.test(label)) { log(path, `skipped "${label}" (changes or leaves)`); continue; }
        const before = await lines(page);
        await c.click({ timeout: 2_500 }).catch(() => {}); await page.waitForTimeout(700);
        if (new URL(page.url()).pathname !== path) { log(path, `"${label}" leaves to ${new URL(page.url()).pathname}`); await go(page, path, 5_000); continue; }
        const after = await lines(page);
        const fresh = after.filter((x) => !before.includes(x) && !/Backup feed|Delayed ·|^[\d.,%$+-]+$/.test(x)).slice(0, 4);
        const bad = fresh.filter((x) => /fail|error|couldn|could not|unavailable|try again|not supported|unknown|denied|invalid|\balert\b/i.test(x));
        if (bad.length) log(path, `"${label}" -> ${JSON.stringify(bad.map((x) => x.slice(0, 110)))}`);
        await page.keyboard.press('Escape').catch(() => {});
      }
    } catch (e) { log(path, `EN STOPPED ${clean((e as Error).message).slice(0, 180)}`); }
    await ctx.close();
  });
}
