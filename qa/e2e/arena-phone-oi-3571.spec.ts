/* QA TABLE (PM, 26 Dec, #3571): does the small line above the phone chart (VWAP, OI, Funding, Health) stay on ONE row with a REAL open-interest value, and what does the layout shift sum to?
 * The Open Interest read is /api/proxy?type=oi-hist (Binance shape; Bybit is the fallback, not needed for btc / pepe). It is STUBBED here with a fixed answer: n samples a window apart, the newest 30 s old,
 * the first at 1e9 and the last at 1e9 x (1 + pct/100). "Missing" = a 502 (failed) and a one-sample answer (short window). Pro fixture A, dark, signed in. Dispatch-only (QA_SWEEP), project desktop.
 * Per case it prints one line:  [OITABLE] build=<branch> w=<px> lang=<l> coin=<c> tf=<tf> state=<ok+0.42|ok-12.34|failed|short> rows=<1|2> stripH=<px> shift=<sum of layout shifts without recent input> text="<the strip text>"
 * One test per width (360 375 390 412 430, language en) and one per language at 390 (en ko zh ru: the languages the site ships). Nothing is asserted: it PRINTS. */
import { test, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');
const BUILD = (process.env.GITHUB_REF_NAME || 'build').replace(/^test\/zz-oi-/, '');
const WINDOW: Record<string, { period: string; samples: number; stepMs: number }> = { '15m': { period: '5m', samples: 4, stepMs: 5 * 60_000 }, '30m': { period: '5m', samples: 7, stepMs: 5 * 60_000 }, '4h': { period: '30m', samples: 9, stepMs: 30 * 60_000 } };
const STATES: Array<{ id: string; pct?: number; kind: 'ok' | 'failed' | 'short' }> = [{ id: 'ok+0.42', pct: 0.42, kind: 'ok' }, { id: 'ok-12.34', pct: -12.34, kind: 'ok' }, { id: 'failed', kind: 'failed' }, { id: 'short', kind: 'short' }];
const COINS: Array<[string, string]> = [['btc', 'BTCUSDT'], ['pepe', '1000PEPEUSDT']];

async function stubOI(page: Page, state: (typeof STATES)[number]) {
  await page.route(/\/api\/proxy\?type=oi-hist/, async (route) => {
    const u = new URL(route.request().url()); const period = u.searchParams.get('period') || '5m'; const limit = Number(u.searchParams.get('limit') || 4);
    const step = ({ '5m': 5, '15m': 15, '30m': 30, '1h': 60, '4h': 240, '1d': 1440 } as Record<string, number>)[period] * 60_000;
    if (state.kind === 'failed') return route.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"stub"}' });
    const now = Date.now() - 30_000; const n = state.kind === 'short' ? 1 : limit;
    const rows = Array.from({ length: n }, (_, i) => { const frac = n === 1 ? 1 : i / (n - 1); const v = 1e9 * (1 + ((state.pct ?? 0) / 100) * frac); return { symbol: u.searchParams.get('symbol'), sumOpenInterest: String(v / 70000), sumOpenInterestValue: String(v), timestamp: now - (n - 1 - i) * step }; });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
  });
}

async function measure(ctx: import('@playwright/test').BrowserContext, w: number, lang: string, coin: [string, string], tf: string, state: (typeof STATES)[number]) {
  const page = await ctx.newPage();
  try {
    await installPaidAiFence(page); await installSyntheticSocket(page); await stubOI(page, state);
    await gotoSignedIn(page, `/arena?coin=${coin[0]}&tf=${tf}`);
    await page.locator('[data-arena-part="verdict-row"]').first().waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {});
    const hh = () => page.evaluate(() => { const e = document.querySelector('[data-arena-part="market-strip"]') as HTMLElement | null; return e ? Math.round(e.getBoundingClientRect().height) : -1; });
    const hs = [await hh()]; for (const ms of [1500, 3500]) { await page.waitForTimeout(ms); hs.push(await hh()); }
    const m = await page.evaluate(() => { const e = document.querySelector('[data-arena-part="market-strip"]') as HTMLElement | null; const strip = document.querySelector('[data-testid="market-strip"]') as HTMLElement | null; const cw = strip?.clientWidth ?? -1; const items = strip ? ([...strip.querySelectorAll('.cms-strip-item')] as HTMLElement[]).filter((i) => i.getBoundingClientRect().width > 0) : []; const par = items[0]?.parentElement; const gap = par ? parseFloat(getComputedStyle(par).columnGap) || 0 : 0; const widths = items.map((i) => Number(i.getBoundingClientRect().width.toFixed(1))); const needed = Number((widths.reduce((a, b) => a + b, 0) + Math.max(0, items.length - 1) * gap).toFixed(1)); return { cw, needed, widths, gap, h: e ? Math.round(e.getBoundingClientRect().height) : -1, text: e ? e.innerText.replace(/\s+/g, ' ').trim().slice(0, 90) : '', shift: Number(((window as unknown as { __cls: number }).__cls || 0).toFixed(3)) }; });
    console.log(`[OITABLE] build=${BUILD} w=${w} lang=${lang} coin=${coin[0]} tf=${tf} state=${state.id} rows=${m.h > 24 ? 2 : 1} stripH=${m.h} hs=${JSON.stringify(hs)} clientWidth=${m.cw} needed=${m.needed} margin=${m.cw - m.needed} gap=${m.gap} items=${JSON.stringify(m.widths)} shift=${m.shift} text="${m.text}"`);
  } catch (e) { console.log(`[OITABLE] build=${BUILD} w=${w} lang=${lang} coin=${coin[0]} tf=${tf} state=${state.id} ERROR ${String(e).slice(0, 100)}`); }
  finally { await page.close().catch(() => {}); }
}
async function run(browser: import('@playwright/test').Browser, w: number, lang: string, coins: Array<[string, string]>, states: typeof STATES) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: 844 }, theme: 'dark' });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
  await ctx.addInitScript(() => { const win = window as unknown as { __cls: number }; win.__cls = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) win.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ } });
  try { for (const coin of coins) for (const tf of Object.keys(WINDOW)) for (const st of states) await measure(ctx, w, lang, coin, tf, st); } finally { await ctx.close().catch(() => {}); }
}
for (const w of [360, 375, 384, 390, 412, 430].filter((x) => !process.env.AUDIT_W || Number(process.env.AUDIT_W) === x)) {
  test(`OI table: width ${w}, en, btc and pepe, 15m and 30m, four answers`, async ({ browser }, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own viewport'); test.setTimeout(420_000); await run(browser, w, 'en', COINS, STATES); });
}
for (const lang of ['ko', 'zh', 'ru'].filter(() => !process.env.AUDIT_W || process.env.AUDIT_W === '390')) {
  test(`OI table: 390, ${lang}, btc, 15m and 30m, four answers`, async ({ browser }, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own viewport'); test.setTimeout(420_000); await run(browser, 390, lang, [COINS[0]], STATES); });
}
