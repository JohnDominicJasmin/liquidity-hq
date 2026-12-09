/* #3096 matrix (QA): every strategy in the set, BTC / ETH / SOL / one small coin, one timeframe per run, Chart layers all OFF. The chart's candles are the PRODUCTION site's real candles (proxied by the test);
 * funding, open interest and the like are the CI stand-ins. The chart object is read through a handle added in this throwaway ref only (never merged). Prints [MX] lines. */
import { test, type Page, type Route } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const SIDE: string = 'before';
const TF: string = '5m';
const COINS = ['btc', 'eth', 'sol', 'near'];
test.describe.configure({ timeout: 1_500_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
const log = (t: string) => console.log(`[MX] ${t}`);
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

async function setup(browser: import('@playwright/test').Browser, width: number, theme: 'dark' | 'light') {
  const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 }, theme });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  await ctx.route(/whop\.com|posthog|sentry/, (route) => route.abort());
  /* the real candles: the same address asked of production, which has no password */
  await ctx.route('**/api/market/klines**', async (route) => {
    const u = new URL(route.request().url());
    try { const r = await fetch(`https://liquidity-hq.com${u.pathname}${u.search}`, { signal: AbortSignal.timeout(25_000) }); const body = await r.text(); await route.fulfill({ status: r.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body }); }
    catch { await route.fallback(); }
  });
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
    const u = new URL(route.request().url()); const m = route.request().method();
    if (u.pathname.endsWith('/auth/v1/token')) return route.fallback();
    if (['GET', 'HEAD', 'OPTIONS'].includes(m)) return isPaidAiPath(u.pathname + u.search) ? json(route, 503, {}) : route.fallback();
    return json(route, 200, { ok: true });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
  return { ctx, page };
}

const read = (page: Page) => page.evaluate(() => {
  const c = (window as unknown as { __qaChart?: { getOverlays: (f: object) => Array<{ name: string; points?: unknown[]; extendData?: unknown }>; getIndicators?: (f?: object) => Array<{ name: string }>; getDataList?: () => unknown[] } }).__qaChart;
  if (!c) return { handle: false } as const;
  const ov = c.getOverlays({ groupId: 'strategy_overlay' }) ?? [];
  const names: Record<string, number> = {}; for (const o of ov) names[o.name] = (names[o.name] ?? 0) + 1;
  const texts = ov.map((o) => { const e = o.extendData as { text?: string; label?: string } | undefined; return e?.text ?? e?.label ?? ''; }).filter(Boolean).slice(0, 6);
  let ind: string[] = []; try { ind = (c.getIndicators?.() ?? []).map((i) => i.name); } catch { /* none */ }
  return { handle: true, overlays: ov.length, names, texts, indicators: ind, bars: c.getDataList?.().length ?? 0 } as const;
});

for (const coin of COINS) {
  test(`strategies ${coin} ${TF}`, async ({ browser }) => {
    const { ctx, page } = await setup(browser, 1280, 'dark');
    try {
      await page.goto(`/arena?coin=${coin}&tf=${TF}`, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(16_000);
      for (const name of ['EMA ribbon', 'RSI', 'S/R', 'Liq clusters']) { const b = page.locator('main button:visible').filter({ hasText: new RegExp(`^\\s*${name.replace('/', '\\/')}\\s*$`) }).first(); if (await b.count() && (await b.getAttribute('aria-pressed')) === 'true') { await b.click().catch(() => {}); await page.waitForTimeout(500); } }
      const sel = page.locator('[data-testid="strategy-set-select"]').first();
      const opts = await sel.locator('option').evaluateAll((os) => os.map((o) => ({ v: (o as HTMLOptionElement).value, t: (o.textContent ?? '').trim() }))).catch(() => []);
      const base = await read(page);
      log(`${SIDE} ${coin} ${TF}: handle ${base.handle}; bars ${'bars' in base ? base.bars : 0}; base overlays ${'overlays' in base ? base.overlays : '-'}; ${opts.length} strategies`);
      let prev = '';
      for (const o of opts) {
        await sel.selectOption(o.v).catch(() => {}); await page.waitForTimeout(2_200);
        const r = await read(page);
        log(`${SIDE} ${coin} ${TF} | ${o.t.slice(0, 34)} | ${JSON.stringify(r)}`);
        prev = o.t;
      }
      void prev;
    } catch (e) { log(`${SIDE} ${coin} ${TF} STOPPED ${(e as Error).message.replace(/\s+/g, ' ').slice(0, 200)}`); }
    await ctx.close();
  });
}

if (TF === '1h') {
  for (const [width, theme] of [[1280, 'dark'], [390, 'dark'], [1280, 'light'], [390, 'light']] as const) {
    test(`picture ema stack btc 1h ${width} ${theme}`, async ({ browser }) => {
      const { ctx, page } = await setup(browser, width, theme);
      try {
        await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(16_000);
        for (const name of ['EMA ribbon', 'RSI', 'S/R', 'Liq clusters']) { const b = page.locator('main button:visible').filter({ hasText: new RegExp(`^\\s*${name.replace('/', '\\/')}\\s*$`) }).first(); if (await b.count() && (await b.getAttribute('aria-pressed')) === 'true') { await b.click().catch(() => {}); await page.waitForTimeout(500); } }
        const sel = page.locator('[data-testid="strategy-set-select"]').first();
        const o = (await sel.locator('option').evaluateAll((os) => os.map((x) => ({ v: (x as HTMLOptionElement).value, t: (x.textContent ?? '').trim() })))).find((x) => /EMA 20\/50\/100\/200/.test(x.t));
        if (o) { await sel.selectOption(o.v); await page.waitForTimeout(3_500); }
        const chart = page.locator('canvas').first(); await chart.scrollIntoViewIfNeeded().catch(() => {});
        await page.screenshot({ path: `qa/.shots/mx-ema-stack-btc-1h-${SIDE}-${width}-${theme}.png`, timeout: 20_000 });
        log(`${SIDE} picture ${width} ${theme}: ${JSON.stringify(await read(page))}`);
      } catch (e) { log(`${SIDE} picture ${width} ${theme} STOPPED ${(e as Error).message.slice(0, 160)}`); }
      await ctx.close();
    });
  }
}
