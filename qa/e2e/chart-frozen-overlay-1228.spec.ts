/* IS A CANVAS OF THE CHART FROZEN? (QA, 28 Dec; PM's order after "held right, drawn wrong"): the chart holds the strategy's marks (window.__LHQ_QA_CHART__.get()) while the picture shows an older frame. PM's reading of the chart library: when a canvas changes size while a repaint is pending, the resize is dropped and that canvas is never painted again until its size really changes; candles and overlays are two canvases, so the candles stay live while the marks are an old picture.
 * What this measures, per run (BTC 15m, EMA 20/50/100/200 picked, recorded candles, a RUNNING clock, the Bybit socket held silent, 1280 or 390, ten times each): (1) every canvas of the chart: its width / height against clientWidth / clientHeight times the pixel ratio (a canvas that does not match is frozen at an old size), (2) clearRect calls per canvas (CanvasRenderingContext2D.prototype.clearRect wrapped before the page loads) over three seconds of mouse movement over the chart: a canvas that is not cleared is not painted, (3) the overlay marks the chart holds, (4) two pictures: after the pick, and after the window is made 40 px lower (a real size change). The run FAILS when a canvas does not match its element or none of the chart's canvases is cleared while the mouse moves over it: "what is drawn equals what is held" is then false.
 * Prints one line per run: [FROZEN] <vw> run <n>: frozen yes|no, mismatched canvases, clears per canvas, marks held. Dispatch-only, local build, Pro fixture, no AI. */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 240_000 });
const DIR = 'qa/fixtures/real-2026-12-28';
const FILE: Record<string, string> = { 'BTCUSDT 5m': 'BTCUSDT-5m', 'BTCUSDT 15m': 'BTCUSDT-15m', 'BTCUSDT 1h': 'BTCUSDT-1h', 'BTCUSDT 4h': 'BTCUSDT-4h' };
const load = (k: string) => JSON.parse(readFileSync(`${DIR}/${FILE[k]}.json`, 'utf8')) as Array<[number, string, string, string, string, string, number, ...string[]]>;
const IV: Record<string, string> = { '5': '5m', '5m': '5m', '60': '1h', '240': '4h', '15': '15m', '1h': '1h', '4h': '4h', '15m': '15m' };
const RUNS = 10; const HIDE = '[data-arena-part="market-strip"], .cms-strip { visibility: hidden !important; }';
/* the cells the pictures spec froze in did one thing more than the plain pick: a style tag that hides the market strip, a scroll, a 30 s wait and a mouse move: 'hide' repeats those steps */
const CELLS: Array<[number, string, number]> = [[1280, 'plain', 4], [1280, 'hide', 10], [390, 'plain', 3], [390, 'hide', 5]];
for (const [vw, variant, runs] of CELLS) for (let n = 1; n <= runs; n++) test(`frozen canvas ${vw} ${variant} run ${n}`, async ({ browser }) => {
  const vh = vw < 500 ? 844 : 900;
  const ctx = await signedInContext(browser, 'a', { viewport: { width: vw, height: vh }, theme: 'dark', context: vw < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  /* clearRect counted per canvas, before the page loads */
  await ctx.addInitScript(() => {
    const w = window as unknown as { __clr: { n: Map<number, number>; t: Map<number, number>; seq: number } }; w.__clr = { n: new Map(), t: new Map(), seq: 0 };
    const orig = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (this: CanvasRenderingContext2D, ...a: [number, number, number, number]) { try { const c = this.canvas as HTMLCanvasElement & { __qaid?: number }; if (!c.__qaid) c.__qaid = ++w.__clr.seq; w.__clr.n.set(c.__qaid, (w.__clr.n.get(c.__qaid) ?? 0) + 1); w.__clr.t.set(c.__qaid, performance.now()); } catch { /* ignore */ } return orig.apply(this, a); };
  });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  const rows = load('BTCUSDT 15m'); const last = rows[rows.length - 1]; const lastClose = last[4];
  await page.routeWebSocket(/bybit\.com/, () => { /* connected, never answers */ });
  await installSyntheticSocket(page, { priceOverride: (x) => (x === 'BTCUSDT' ? lastClose : undefined) });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const sym = q.get('symbol') ?? ''; const iv = IV[q.get('interval') ?? '']; const key = `${sym} ${iv}`; if (!iv || !FILE[key]) return r.fallback();
    const all = load(key); const end = q.get('end') ? Number(q.get('end')) : Infinity; const closedOnly = q.get('closed') === '1'; const nowMs = Date.now();
    const slice = all.filter((x) => x[0] <= end && (!closedOnly || x[6] < nowMs)).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: sym, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: nowMs }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
  const canv = () => page.evaluate(() => {
    const w = window as unknown as { __clr: { n: Map<number, number>; t: Map<number, number> } }; const dpr = window.devicePixelRatio || 1; const now = performance.now();
    return [...document.querySelectorAll<HTMLCanvasElement & { __qaid?: number }>('canvas')].filter((c) => c.clientWidth > 200 && c.clientHeight > 100).map((c) => ({ id: c.__qaid ?? 0, w: c.width, h: c.height, cw: Math.round(c.clientWidth * dpr), ch: Math.round(c.clientHeight * dpr), z: getComputedStyle(c).zIndex, cls: (c.parentElement?.className ?? '').toString().slice(0, 30), clears: w.__clr.n.get(c.__qaid ?? -1) ?? 0, lastClearAgoMs: w.__clr.t.has(c.__qaid ?? -1) ? Math.round(now - (w.__clr.t.get(c.__qaid ?? -1) as number)) : null }));
  });
  const held = () => page.evaluate(() => { const g = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays: Array<{ name: string; groupId: string | null; points: Array<{ timestamp?: number }>; extendData: Record<string, unknown> | null }> } | null } }).__LHQ_QA_CHART__?.get(); return (g?.overlays ?? []).filter((o) => o.name === 'strategyMarker').map((o) => `${String(o.extendData?.dir ?? '?')}@${o.points[0]?.timestamp ? new Date(o.points[0].timestamp).toISOString().slice(5, 16) : '-'}`); });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000);
    expect(await enabledStrategyIds(page), 'CONTROL: the strategy is offered').toContain('ema_stack'); await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(8000);
    if (variant === 'hide') { await page.addStyleTag({ content: HIDE }); await page.waitForTimeout(1000); await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(30000); }
    const marks = await held(); const c0 = await canv();
    await page.locator('.klc-canvas').first().scrollIntoViewIfNeeded().catch(() => undefined); const box = await page.locator('.klc-canvas').first().boundingBox();
    if (box) for (let i = 0; i < 30; i++) { await page.mouse.move(box.x + 40 + i * Math.max(4, (box.width - 80) / 30), box.y + 60 + (i % 5) * 20); await page.waitForTimeout(100); }
    const c1 = await canv();
    await test.info().attach(`frozen-${vw}-${variant}-${n}-1-after-pick`, { body: await page.screenshot(), contentType: 'image/png' });
    const mismatched = c1.filter((c) => Math.abs(c.w - c.cw) > 1 || Math.abs(c.h - c.ch) > 1).map((c) => `#${c.id} ${c.w}x${c.h} vs element ${c.cw}x${c.ch}`);
    const cleared = c1.map((c) => { const b = c0.find((x) => x.id === c.id); return `#${c.id}:${c.clears - (b?.clears ?? 0)}`; });
    const notPainted = c1.filter((c) => c.clears - (c0.find((x) => x.id === c.id)?.clears ?? 0) === 0).map((c) => `#${c.id}`);
    /* a real size change: the window 40 px lower */
    await page.setViewportSize({ width: vw, height: vh - 40 }); await page.waitForTimeout(2500); const marksAfter = await held(); const c2 = await canv();
    await test.info().attach(`frozen-${vw}-${variant}-${n}-2-after-resize`, { body: await page.screenshot(), contentType: 'image/png' });
    const frozen = mismatched.length > 0 || notPainted.length === c1.length;
    console.log(`[FROZEN] ${vw} ${variant} run ${n}: frozen ${frozen ? 'YES' : 'no'}; size mismatch ${JSON.stringify(mismatched)}; clears while the mouse moved ${JSON.stringify(cleared)}; canvases ${JSON.stringify(c1.map((c) => `#${c.id} z${c.z} ${c.cls} ${c.w}x${c.h}`))}; after the resize mismatches ${JSON.stringify(c2.filter((c) => Math.abs(c.w - c.cw) > 1 || Math.abs(c.h - c.ch) > 1).map((c) => `#${c.id}`))}; marks held ${marks.length} (${marks.slice(0, 3).join(' ')}), after the resize ${marksAfter.length}`);
    expect(c1.length, 'CONTROL: the chart canvases were found').toBeGreaterThan(1);
    expect(mismatched, 'a canvas of the chart does not match the size of its element (a dropped resize: it is drawn at an old size)').toEqual([]);
    expect(notPainted.length === c1.length, 'no canvas of the chart is cleared while the mouse moves over it: the chart is not painting').toBeFalsy();
  } finally { await ctx.close().catch(() => undefined); }
});
