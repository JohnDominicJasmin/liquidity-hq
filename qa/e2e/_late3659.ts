/* shared by qa/e2e/late-marks-3659-*.spec.ts: serves recorded real candles (re-timed) to the Arena page and reads the chart through the QA seam. */
import { readFileSync } from 'node:fs';
import { test, type Page } from '@playwright/test';
import { clearSavedStrategyOfA } from './_accountState';
import { signedInContext, gotoSignedIn, openStrategyPanel, pickStrategy } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
export const say = (s: string) => console.log(`[LM3659] ${s}`);
type Row = [number, string, string, string, string, string, number];
export const TFMS: Record<string, number> = { '15m': 900_000, '1h': 3_600_000 };
const IV: Record<string, string> = { '60': '1h', '240': '4h', '15': '15m', '1h': '1h', '4h': '4h', '15m': '15m' };
const IVB: Record<string, string> = { '1h': '60', '15m': '15' };
export const REC: Record<string, Record<string, Row[]>> = {};
for (const sym of ['BTCUSDT', 'ETHUSDT', 'SOLUSDT']) { REC[sym] = {}; for (const iv of ['15m', '1h', '4h', '1d']) REC[sym][iv] = JSON.parse(readFileSync(`qa/fixtures/btc-klines-2026-12-25/${sym.toLowerCase()}-${iv}.json`, 'utf8')) as Row[]; }
const shiftRows = (rows: Row[], sh: number): Row[] => rows.map((r) => [r[0] + sh, r[1], r[2], r[3], r[4], r[5], r[6]] as Row);
const periodStart = (tfMs: number) => Math.floor(Date.now() / tfMs) * tfMs;
/* the stretch where BTC 15m pumps and the EMA stack's Buy stands at its top (found on the recordings: the running candle index of the call) */
export const PUMP_K = 751;

type Ov = { name: string; points?: Array<{ timestamp: number; value: number }>; pixels?: Array<{ x: number | null; y: number | null }>; extendData?: { dir?: string; past?: boolean; forming?: boolean; word?: string } };
type Snap = { strategy: string | null; candles: Array<{ timestamp: number }>; overlays: Ov[] };

export async function session(browser: import('@playwright/test').Browser, width: number, height: number, opts: { throttle?: number } = {}) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width, height }, theme: 'dark' });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ }
    const w = window as unknown as { __skew: number; __vis: string; __maxGap: number; __lt: number; __mark: boolean }; w.__skew = 0; w.__vis = 'visible'; w.__maxGap = 0; w.__lt = 0; w.__mark = false;
    const realNow = Date.now.bind(Date); Date.now = () => realNow() + w.__skew;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => w.__vis }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => w.__vis !== 'visible' });
    let last = performance.now(); const tick = () => { const t = performance.now(); if (w.__mark) w.__maxGap = Math.max(w.__maxGap, t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    try { new PerformanceObserver((l) => { if (w.__mark) for (const e of l.getEntries()) w.__lt = Math.max(w.__lt, e.duration); }).observe({ type: 'longtask', buffered: false }); } catch { /* none */ }
  });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  if (opts.throttle) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: opts.throttle }); }
  let cur: { sym: string; tf: string; last: number; sh: number } | null = null;
  const socks: Array<{ send: (m: string) => void; closed: boolean }> = [];
  await page.routeWebSocket(/.*/, (ws) => { const s = { send: (m: string) => { try { ws.send(m); } catch { /* gone */ } }, closed: false }; socks.push(s); ws.onClose(() => { s.closed = true; }); });
  const served = (symbol: string, iv: string): Row[] | undefined => { const full = REC[symbol]?.[iv]; if (!full) return undefined; if (!cur || cur.tf !== iv || cur.sym !== symbol) return full; const lastTime = full[cur.last][0]; return shiftRows(full.filter((r) => r[0] <= lastTime), cur.sh); };
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const iv = IV[q.get('interval') ?? '']; const symbol = q.get('symbol') ?? ''; const full = iv ? served(symbol, iv) : undefined;
    if (!full) return r.fallback(); const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = full.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
  const push = (m: string) => { for (const s of socks) if (!s.closed) s.send(m); };
  const frame = (k: number) => { const rows = REC[cur!.sym][cur!.tf]; const r = rows[k]; const start = r[0] + cur!.sh; return JSON.stringify({ topic: `kline.${IVB[cur!.tf]}.${cur!.sym}`, data: [{ start, end: start + TFMS[cur!.tf] - 1, interval: IVB[cur!.tf], open: r[1], close: r[4], high: r[2], low: r[3], volume: r[5], confirm: false, timestamp: Date.now() }] }); };
  const probe = () => page.evaluate(() => { const w = window as unknown as { __uChart?: () => unknown }; w.__uChart = () => { const el = document.querySelector('.klc-canvas') as HTMLElement | null; if (!el) return null; const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$')); if (!key) return null; let f = (el as unknown as Record<string, unknown>)[key] as { memoizedState?: unknown; return?: unknown } | null; while (f) { let s = f.memoizedState as { memoizedState?: { current?: { getOverlays?: unknown } } | null; next?: unknown } | null; let n = 0; while (s && n < 300) { const q = s.memoizedState; if (q && typeof q === 'object' && q.current && typeof q.current.getOverlays === 'function') return q.current; s = s.next as typeof s; n++; } f = f.return as typeof f; } return null; }; });
  const snap = () => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null)) as Promise<Snap | null>;
  /** the past marks on the chart, times normalised to the RECORDED candle time */
  const marks = async () => { const s = await snap(); return (s?.overlays ?? []).filter((o) => o.name === 'strategyMarker' && o.extendData?.past === true && !o.extendData?.forming).map((o) => ({ ts: (o.points?.[0]?.timestamp ?? 0) - (cur?.sh ?? 0), dir: o.extendData?.dir ?? '?', x: o.pixels?.[0]?.x ?? null })).sort((a, b) => a.ts - b.ts); };
  async function load(coin: string, tf: string, k: number, strategy: string | null) {
    const sym = `${coin.toUpperCase()}USDT`; const sh = periodStart(TFMS[tf]) - REC[sym][tf][k][0]; cur = { sym, tf, last: k, sh }; socks.length = 0;
    await clearSavedStrategyOfA();
    await page.evaluate(() => { const w = window as unknown as { __skew?: number; __vis?: string }; w.__skew = 0; w.__vis = 'visible'; }).catch(() => {});
    await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(8000); await probe();
    if (strategy) { await openStrategyPanel(page); await pickStrategy(page, strategy); await page.waitForTimeout(3000); }
    push(frame(k)); await page.waitForTimeout(1500);
  }
  const settle = async (maxMs = 40_000) => { const t0 = Date.now(); let prev = ''; let same = 0; while (Date.now() - t0 < maxMs) { const m = (await marks()).map((x) => `${x.dir}${x.ts}`).join(','); if (m === prev && m !== '') { if (++same >= 3) return; } else same = 0; prev = m; await page.waitForTimeout(1500); } };
  const rangeNow = () => page.evaluate(() => { const c = (window as unknown as { __uChart?: () => { getVisibleRange?: () => { from: number; to: number } } | null }).__uChart?.(); const r = c?.getVisibleRange?.(); return r ? { span: r.to - r.from } : null; });
  /* zoomed out the way a person does it: the mouse wheel over the candles, until the whole loaded chart is in view or the chart stops widening */
  const zoomOut = async () => {
    const box = await page.locator('.klc-canvas').first().boundingBox(); if (!box) return { span: null, bar: null };
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.35);
    let dir = 120; let prev = (await rangeNow())?.span ?? 0; let stuck = 0;
    for (let i = 0; i < 80; i++) {
      await page.mouse.wheel(0, dir); await page.waitForTimeout(60); const sp = (await rangeNow())?.span ?? prev;
      if (i === 4 && sp <= prev) dir = -dir;   /* the wrong way: the view did not widen */
      if (sp <= prev && i > 6) { if (++stuck >= 4) break; } else stuck = 0; prev = Math.max(prev, sp);
    }
    await page.waitForTimeout(1500); const r = await rangeNow(); return { span: r?.span ?? null, bar: null as number | null };
  };
  const shot = async (name: string) => { const b = await page.locator('[data-arena-part="chart"]').first().screenshot().catch(() => null); if (b) await test.info().attach(name, { body: b, contentType: 'image/png' });
    const cb = page.locator('[data-testid="strategy-call-box"]').first(); const c2 = (await cb.count()) ? await cb.screenshot().catch(() => null) : null; if (c2) await test.info().attach(`${name}-callbox`, { body: c2, contentType: 'image/png' }); };
  return { ctx, page, load, settle, marks, snap, push, frame, shot, zoomOut, setCur: (c: typeof cur) => { cur = c; }, getCur: () => cur, close: () => ctx.close().catch(() => {}) };
}

