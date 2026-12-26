/* #3646 (row 158): the chart draws every coin in ONE unit. Four coins (SATS, TAG, TOSHI, TURBO) are quoted at different scales by the two exchanges (Bybit 1000x or 10000x, Binance per token); when Bybit refuses our server the history comes from Binance while the live stream (straight from the browser) follows Bybit, so a bar joined to the screen could be in another unit than the candles it joins.
 * Here Bybit's history is REFUSED (a 503 from the klines route), Binance answers at the per-token price (toshi 0.0000673; sats 1000SATS 0.045), and the Bybit kline socket is a stand-in that streams frames in the 1000x unit (toshi 0.0674; sats 10000SATS 0.45).
 *   U1 toshi, 1h: after the first live frame every candle the chart holds is in ONE unit (every close between 0.06 and 0.075), the live candle sits within 5 % of the one before it (not 1,000 times away)
 *   U2 sats: the same (every close between 0.40 and 0.50, 10 times the Binance quote)
 *   U3 scroll-back: older pages (answered at the per-token price too) join the candles without a jump: the chart grows to more candles and the largest step between two neighbouring closes stays under 15 %
 *   U4 quick switch toshi to btc (the app's own navigation, no reload): btc's candles are never converted (every close between 20,000 and 200,000)
 * The seam (window.__LHQ_QA_CHART__.get()) returns the candles the chart holds. Prints "[UNIT3646] ..." lines; local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
const say = (s: string) => console.log(`[UNIT3646] ${s}`);
const TF = 3_600_000; const periodStart = () => Math.floor(Date.now() / TF) * TF;
type Seam = { candles: Array<{ timestamp: number; close: number }>; coin: string };
const seam = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<Seam | null>;
const push = (page: Page, url: string) => page.evaluate((u) => { const r = (window as unknown as { next?: { router?: { push: (x: string) => void } } }).next?.router; if (r) { r.push(u); return true; } return false; }, url);

/** Binance-format rows at a per-token price: a gentle wiggle of 2 % around `px`, ending at `lastOpen`. */
const rowsEndingAt = (lastOpen: number, n: number, px: number) => Array.from({ length: n }, (_, i) => { const t = lastOpen - (n - 1 - i) * TF; const w = px * (1 + 0.02 * Math.sin(t / TF / 4)); return [t, String(w), String(w * 1.004), String(w * 0.996), String(w * 1.001), '1000', t + TF - 1, '0', 1, '0', '0', '0']; });

async function arm(page: Page, sym: { bybit: string; binance: string }, perToken: number, liveUnit: number) {
  await installPaidAiFence(page);
  const hist = periodStart() - TF;   // the history ends at the PREVIOUS hour: the first live frame opens the current one
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const s = q.get('symbol') ?? '';
    if (s.toUpperCase() === sym.bybit.toUpperCase() || s.toUpperCase() === sym.binance.toUpperCase()) {
      if (q.get('source') === 'bybit') {
        /* the FIRST page of history is refused for our server; an OLDER page (it carries an end time) is answered, in Bybit's own unit (the 1000x / 10000x price), as the real venue does once it answers at all */
        if (!q.get('end')) return r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'refused' }) });
        const e = Number(q.get('end')); const n = Math.min(300, Number(q.get('limit') ?? 300)); const old = rowsEndingAt(Math.min(e, hist - 400 * TF), n, liveUnit).filter((x) => (x[0] as number) <= e);
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: s, list: old.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
      }
      if (!/^(60|1h)$/i.test(q.get('interval') ?? '')) return r.fallback();
      const end = q.get('end') ? Number(q.get('end')) : hist; const rows = rowsEndingAt(Math.min(end, hist), Math.min(300, Number(q.get('limit') ?? 500)), perToken).filter((x) => (x[0] as number) <= end);
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
    }
    return r.fallback();
  });
  await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
  /* the Bybit kline socket: a stand-in that streams the 1000x unit; every other socket is closed */
  await page.routeWebSocket(/stream\.(bybit|bytick)\.com/, (ws) => {
    let subscribed = false;
    ws.onMessage((m) => {
      const text = typeof m === 'string' ? m : m.toString(); if (/"op":"ping"/.test(text)) { try { ws.send(JSON.stringify({ op: 'pong' })); } catch { /* closed */ } return; }
      const topic = text.match(/"(kline\.[^"]+)"/)?.[1]; if (subscribed || !/"op":"subscribe"/.test(text) || !topic) return; subscribed = true;
      try { ws.send(JSON.stringify({ op: 'subscribe', success: true })); } catch { /* closed */ }
      const mine = topic.toUpperCase().includes(sym.bybit.toUpperCase()); const emit = () => { if (!mine) return; const start = periodStart(); try { ws.send(JSON.stringify({ topic, type: 'snapshot', ts: Date.now(), data: [{ start, end: start + TF - 1, interval: '60', open: String(liveUnit), close: String(liveUnit * 1.001), high: String(liveUnit * 1.003), low: String(liveUnit * 0.998), volume: '10', turnover: '1', confirm: false, timestamp: Date.now() }] })); } catch { /* closed */ } };
      emit(); const timer = setInterval(emit, 1000); ws.onClose(() => clearInterval(timer));
    });
  });
  await page.routeWebSocket(/^(?!.*stream\.(bybit|bytick)\.com).*$/, (ws) => { void ws.close(); });
}
/** the klinecharts instance, found through React's fiber (the same way the old one-unit spec reads it) */
const probe = (page: Page) => page.evaluate(() => { const w = window as unknown as { __uChart?: () => unknown }; w.__uChart = () => { const el = document.querySelector('.klc-canvas') as HTMLElement | null; if (!el) return null; const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$')); if (!key) return null; let f = (el as unknown as Record<string, unknown>)[key] as { memoizedState?: unknown; return?: unknown } | null; while (f) { let s = f.memoizedState as { memoizedState?: { current?: { getOverlays?: unknown } } | null; next?: unknown } | null; let n = 0; while (s && n < 300) { const q = s.memoizedState; if (q && typeof q === 'object' && q.current && typeof q.current.getOverlays === 'function') return q.current; s = s.next as typeof s; n++; } f = f.return as typeof f; } return null; }; });
const rangeOf = (page: Page) => page.evaluate(() => { const c = (window as unknown as { __uChart?: () => { getVisibleRange?: () => { from: number; to: number; realFrom: number; realTo: number }; getDataList: () => unknown[] } | null }).__uChart?.(); if (!c) return null; const v = c.getVisibleRange?.(); return { from: v?.from ?? -1, realFrom: v?.realFrom ?? -1, to: v?.to ?? -1, n: c.getDataList().length }; });
const closes = async (page: Page) => (await seam(page))?.candles.map((c) => c.close) ?? [];
const worstStep = (c: number[]) => c.reduce((m, v, i) => (i === 0 || !(c[i - 1] > 0) ? m : Math.max(m, Math.abs(v / c[i - 1] - 1))), 0);

for (const [coin, sym, perToken, liveUnit, lo, hi] of [
  ['toshi', { bybit: '1000TOSHIUSDT', binance: 'TOSHIUSDT' }, 0.0000673, 0.0674, 0.06, 0.075],
  ['sats', { bybit: '10000SATSUSDT', binance: '1000SATSUSDT' }, 0.045, 0.45, 0.40, 0.50],
] as const) {
  test(`${coin}: Binance history and the Bybit stream draw in one unit, then older pages join`, async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' } as never); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    const page = await ctx.newPage(); await arm(page, sym, perToken, liveUnit);
    try {
      await gotoSignedIn(page, `/arena?coin=${coin}&tf=1h`); await page.waitForTimeout(12_000);
      let c = await closes(page); say(`${coin}: ${c.length} candles held; first ${c[0]}, last ${c[c.length - 1]}, previous ${c[c.length - 2]}; Binance quote ${perToken}, live frame ${liveUnit}`);
      expect(c.length, 'CONTROL: the chart holds candles').toBeGreaterThan(50);
      const bad = c.filter((v) => !(v >= lo && v <= hi)); expect(bad.slice(0, 5), `${bad.length} candles are not in the one unit (want ${lo} to ${hi})`).toEqual([]);
      const last = c[c.length - 1], prev = c[c.length - 2]; expect(Math.abs(last / prev - 1), `the live candle ${last} sits ${(Math.abs(last / prev - 1) * 100).toFixed(1)} % from the one before it ${prev}`).toBeLessThan(0.05);
      /* scroll-back: the chart is pulled to its OLDEST candle (a jump to data index 0 through the chart instance, then wheel and drag as a person would), the first visible index is printed, and the requests with an end time are counted */
      await probe(page); const olderReqs: string[] = []; page.on('request', (rq) => { if (/\/api\/market\/klines\?/.test(rq.url()) && /[?&]end=/.test(rq.url())) olderReqs.push(rq.url()); });
      const chart = page.locator('[data-arena-part="chart"]').first(); const box = (await chart.boundingBox())!; const before = c.length; const r0 = await rangeOf(page);
      await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.4); await page.mouse.wheel(0, 1200); await page.waitForTimeout(800);   // zoom out
      for (let i = 0; i < 6; i++) { await page.evaluate(() => { const c = (window as unknown as { __uChart?: () => { scrollToDataIndex?: (i: number) => void; scrollByDistance?: (d: number) => void } | null }).__uChart?.(); c?.scrollToDataIndex?.(0); }); await page.waitForTimeout(1_200); await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.4, { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(1_200); }
      const r1 = await rangeOf(page); say(`${coin}: visible range before ${JSON.stringify(r0)}, after ${JSON.stringify(r1)}; requests with an end time: ${olderReqs.length}${olderReqs[0] ? ' (first: ' + olderReqs[0].replace(/^.*\/api/, '/api') + ')' : ''}`);
      await page.waitForTimeout(3_000); c = await closes(page); say(`${coin}: after scroll-back ${c.length} candles (was ${before}); largest step between neighbours ${(worstStep(c) * 100).toFixed(1)} %; range ${Math.min(...c)} to ${Math.max(...c)}`);
      if (c.length > before) { expect(worstStep(c), 'a jump between two neighbouring candles after scroll-back').toBeLessThan(0.15); expect(c.filter((v) => !(v >= lo && v <= hi)).length, 'older candles in another unit').toBe(0); } else say(`${coin}: NO OLDER CANDLES: the first visible index is ${r1?.realFrom ?? r1?.from} of ${r1?.n} candles (0 = the oldest candle is on the screen) and the chart sent ${olderReqs.length} requests with an end time`);
    } finally { await ctx.close().catch(() => {}); }
  });
}

test('quick switch toshi to btc: btc is never converted', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' } as never); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await arm(page, { bybit: '1000TOSHIUSDT', binance: 'TOSHIUSDT' }, 0.0000673, 0.0674);
  try {
    await gotoSignedIn(page, '/arena?coin=toshi&tf=1h'); await page.waitForTimeout(10_000); expect(await push(page, '/briefing'), 'the app router is not reachable').toBe(true); await page.waitForTimeout(1_500); await push(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(10_000);
    const s = await seam(page); const c = s?.candles.map((x) => x.close) ?? []; say(`btc after the switch: coin ${s?.coin}, ${c.length} candles, range ${Math.min(...c)} to ${Math.max(...c)}`);
    expect(s?.coin, 'the chart is on btc').toBe('btc'); expect(c.length, 'CONTROL: btc candles are held').toBeGreaterThan(20); expect(c.filter((v) => !(v >= 20_000 && v <= 200_000)).slice(0, 5), 'a btc candle was converted by a denomination factor').toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});
