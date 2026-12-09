/* #3105 / #3131 pictures and measures (QA): the Liq layer ON, BTC / PEPE (seeded) and ETH (not seeded), timeframes 1h 4h 1d 1w; reads the chart's own overlays (throwaway handle). Prints [L] lines; shoots 390/768/1280 x dark/light on BTC 1d and 1w and PEPE 1d. */
import { test, type Page } from '@playwright/test';
import { installSyntheticSocket } from './_fixtures';
import { AUTH_READY, signedInContext } from './_auth';

test.describe.configure({ timeout: 1_800_000, retries: 0 });
const log = (t: string) => console.log(`[L] ${t}`);
const COINS = ['pepe', 'btc', 'eth'];
const TFS = ['1d', '1w'];

async function setup(browser: import('@playwright/test').Browser, width: number, theme: 'dark' | 'light') {
  test.skip(!AUTH_READY, 'no fixtures');
  const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 }, theme });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  await ctx.route(/whop\.com|posthog|sentry|\/(ingest|monitoring)(\/|\?|$)/, (r) => r.abort());
  await ctx.route(/\/(rest\/v1|api)(\/|\?|$)/, async (route) => {
    const m = route.request().method();
    if (['GET', 'HEAD', 'OPTIONS'].includes(m) || /\/rpc\//.test(route.request().url())) return route.fallback();
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
  return { ctx, page };
}
const chip = (page: Page, name: string) => page.locator('button.strat-layer-chip:visible').filter({ hasText: name }).first();
async function liqOn(page: Page) { const b = chip(page, 'Liq clusters'); const n0 = await b.count(); const before = n0 ? await b.getAttribute('aria-checked') : 'none'; if (n0 && before !== 'true') { await b.click().catch((e) => log(`liq click error ${String(e).slice(0, 80)}`)); } const t: string[] = []; for (const w of [500, 1500, 3000]) { await page.waitForTimeout(w); t.push(String(await b.getAttribute('aria-checked').catch(() => 'gone'))); } log(`LIQ CHIP count ${n0}; before ${before}; after click at +0.5/+2/+5 s: ${t.join(',')}`); }
async function read(page: Page) {
  return page.evaluate(() => {
    type O = { groupId?: string; name?: string; points?: Array<{ value?: number }>; extendData?: unknown };
    const c = (window as unknown as { __qaChart?: { getOverlays: () => O[]; getDataList?: () => unknown[] } }).__qaChart;
    if (!c) return { handle: false } as const;
    const dl = (c.getDataList?.() ?? []) as Array<{ close?: number }>; const last = dl.length ? dl[dl.length - 1].close ?? null : null;
    const ov = c.getOverlays().filter((o) => o.groupId === 'liq_clusters'); const ex = (ov[0]?.extendData ?? {}) as { levels?: Array<{ price: number; kind?: string; side?: string }>; texts?: Record<string, string>; sr?: unknown[] };
    const lv = ex.levels ?? []; const prices = lv.map((l) => l.price).filter((p) => typeof p === 'number'); const byKind: Record<string, number> = {}; for (const l of lv) { const k = `${l.kind ?? '?'}`; byKind[k] = (byKind[k] ?? 0) + 1; }
    const groups: Record<string, number> = {}; for (const o of c.getOverlays()) { const g = o.groupId ?? '(none)'; const k = g.startsWith('overlay_') ? 'unnamed' : g; groups[k] = (groups[k] ?? 0) + 1; }
    const lo = prices.length ? Math.min(...prices) : null, hi = prices.length ? Math.max(...prices) : null;
    return { handle: true, last, overlays: ov.length, levels: lv.length, byKind, lo, hi, loPct: lo != null && last ? Math.round((lo / last - 1) * 100) : null, hiPct: hi != null && last ? Math.round((hi / last - 1) * 100) : null, sample: lv[0] ?? null, bars: c.getDataList?.().length ?? 0 } as const;
  });
}

for (const coin of COINS) {
  test(`liq measure ${coin}`, async ({ browser }) => {
    const { ctx, page } = await setup(browser, 1280, 'dark');
    const errs: string[] = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 100))); page.on('response', async (rs) => { if (/liq_buckets|liq/i.test(new URL(rs.url()).pathname) && !/.(js|css|png|woff2?)$/.test(rs.url())) { const t = await rs.text().catch(() => ''); log(`resp ${rs.request().method()} ${new URL(rs.url()).pathname.slice(-40)} -> ${rs.status()} ${t.length} bytes ${t.slice(0, 90)}`); } });
    for (const tf of TFS) {
      await page.goto(`/arena?coin=${coin}&tf=${tf}`, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(14_000);
      const early = await page.evaluate(() => (window as unknown as { __qaLiq?: unknown }).__qaLiq); const off = await read(page); await liqOn(page); await page.waitForTimeout(5_000); const on = await read(page); await page.waitForTimeout(25_000); const late = await read(page); const lateIn = await page.evaluate(() => (window as unknown as { __qaLiq?: unknown }).__qaLiq); const chipInfo = await page.locator('button.strat-layer-chip').evaluateAll((els) => els.map((e) => `${(e.textContent ?? '').trim().slice(0, 14)}:${e.getAttribute('aria-checked')}:${(e as HTMLElement).offsetParent ? 'shown' : 'hidden'}`)); log(`${coin} ${tf} CHIPS ${JSON.stringify(chipInfo)}`); log(`${coin} ${tf} PAGE early ${JSON.stringify(early)} | late ${JSON.stringify(lateIn)} | LATE chart levels ${late.handle ? (late as { levels?: number }).levels : '-'} lo ${(late as { lo?: number | null }).lo} hi ${(late as { hi?: number | null }).hi}`);
      log(`${coin} ${tf}: off ${JSON.stringify(off)} | ON ${JSON.stringify(on)} | errors ${errs.splice(0).join(';') || 'none'}`);
    }
    await ctx.close();
  });
}
for (const [coin, tf] of [] as unknown as Array<readonly [string, string]>) {
  for (const width of [390, 768, 1280]) {
    for (const theme of ['dark', 'light'] as const) {
      test(`liq picture ${coin} ${tf} ${width} ${theme}`, async ({ browser }) => {
        const { ctx, page } = await setup(browser, width, theme);
        await page.goto(`/arena?coin=${coin}&tf=${tf}`, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(14_000);
        await liqOn(page); await page.waitForTimeout(5_000);
        const info = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, vw: window.innerWidth }));
        log(`pic ${coin} ${tf} ${width} ${theme}: page ${info.scroll}/${info.vw}`);
        await page.screenshot({ path: `qa/.shots/liq-${coin}-${tf}-${width}-${theme}.png`, timeout: 20_000 });
        await ctx.close();
      });
    }
  }
}
