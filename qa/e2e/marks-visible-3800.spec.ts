/* ROW 372 / #3800 (PM, 1 Jan 2027): EVERY MARK CAN BE SEEN. BTC 1h on stored Binance futures candles (qa/data/sweep3794), the session sweep picked: the Sell of 11:00Z and the Buy of 12:00Z stand on neighbouring candles at nearly the same price. The DRAWN words are read (the canvas's own fillText, not the overlay list): both words are on screen, inside the pane, and their boxes do not overlap. Then the same with no strategy, on the ribbon's own marks.
 * WHAT EACH WIDTH SHOWS: at 768 and 1280 px the Sell of 11:00 is an ARROW that lies on the Buy box before the fix and stands just clear of it (2 px) after; at 390 px both marks are boxes and do not meet on either side of the fix, so 390 is a "nothing moves" case (it guards against moving what should stay).
 * Cells: 390, 768 and 1280 px, dark. One picture each. Prints "[MV3800] ..." lines. Dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const say = (s: string) => console.log(`[MV3800] ${s}`);
type Cn = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
const ROWS: Cn[] = (() => { const a = JSON.parse(readFileSync('qa/data/sweep3794/BTCUSDT-1h-binance-futures.json', 'utf8')) as Cn[]; const last = a[a.length - 1]; const open = Math.floor(Date.now() / 3_600_000) * 3_600_000; return open > last.timestamp ? [...a, { timestamp: open, open: last.close, high: last.close, low: last.close, close: last.close, volume: 1 }] : a; })();
async function install(page: Page) {
  await installSyntheticSocket(page);
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== 'BTCUSDT' || !['1h', '60'].includes(q.get('interval') ?? '')) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = ROWS.filter((x) => x.timestamp <= end).slice(-Number(q.get('limit') ?? 1000));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: slice.slice().reverse().map((x) => [String(x.timestamp), String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), '0']) } }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice.map((x) => [x.timestamp, String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), x.timestamp + 3_599_999])) });
  });
}
/** the canvas's drawn words, wiped when a canvas is cleared: text, box in page pixels, the canvas's own rect */
const recInit = () => {
  try {
    const w = window as unknown as { __mv: Map<string, unknown> }; w.__mv = new Map(); const proto = CanvasRenderingContext2D.prototype; let cid = 0;
    const cidOf = (c: HTMLCanvasElement & { __cid?: number }) => { if (!c.__cid) c.__cid = ++cid; return c.__cid; };
    const clr = proto.clearRect; proto.clearRect = function (this: CanvasRenderingContext2D, x: number, y: number, wd: number, ht: number) { try { const cv = this.canvas as HTMLCanvasElement & { __cid?: number }; if (wd >= cv.width * 0.9 && ht >= cv.height * 0.9 && cv.__cid) for (const k of [...w.__mv.keys()]) if (k.startsWith(cv.__cid + '|')) w.__mv.delete(k); } catch { /* never break the page */ } return clr.call(this, x, y, wd, ht); };
    const pr = proto as CanvasRenderingContext2D & { __pts?: Array<[number, number]> };
    const addPt = (c: CanvasRenderingContext2D & { __pts?: Array<[number, number]> }, x: number, y: number) => { const tr = c.getTransform(); const dpr = window.devicePixelRatio || 1; (c.__pts ??= []).push([(tr.a * x + tr.c * y + tr.e) / dpr, (tr.b * x + tr.d * y + tr.f) / dpr]); };
    const bp = proto.beginPath; proto.beginPath = function (this: typeof pr) { this.__pts = []; return bp.call(this); };
    const mv = proto.moveTo; proto.moveTo = function (this: typeof pr, x: number, y: number) { try { addPt(this, x, y); } catch { /* */ } return mv.call(this, x, y); };
    const ln = proto.lineTo; proto.lineTo = function (this: typeof pr, x: number, y: number) { try { addPt(this, x, y); } catch { /* */ } return ln.call(this, x, y); };
    const rc = proto.rect; proto.rect = function (this: typeof pr, x: number, y: number, wd: number, ht: number) { try { addPt(this, x, y); addPt(this, x + wd, y + ht); } catch { /* */ } return rc.call(this, x, y, wd, ht); };
    const rrp = proto as unknown as { roundRect?: (...a: unknown[]) => void }; const rr = rrp.roundRect; if (rr) rrp.roundRect = function (this: typeof pr, ...a: unknown[]) { try { const [x, y, wd, ht] = a as number[]; addPt(this, x, y); addPt(this, x + wd, y + ht); } catch { /* */ } return rr.apply(this, a); };
    const emit = (c: CanvasRenderingContext2D, pts: Array<[number, number]>) => { try { if (pts.length < 2) return; const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); if (x1 - x0 > 120 || y1 - y0 > 40) return; const cv = c.canvas; const r = cv.getBoundingClientRect(); w.__mv.set(`${cidOf(cv)}|poly|${Math.round(x0)}|${Math.round(y0)}|${Math.round(x1)}|${Math.round(y1)}|${String(c.fillStyle)}`, { text: '#poly', x0, x1, y0, y1, cl: r.left, ct: r.top, cw: r.width, ch: r.height, fill: String(c.fillStyle), n: pts.length, ga: c.globalAlpha }); } catch { /* */ } };
    const fl = proto.fill as (...a: unknown[]) => void; (proto as unknown as { fill: (...a: unknown[]) => void }).fill = function (this: typeof pr, ...a: unknown[]) { emit(this, this.__pts ?? []); return fl.call(this, ...a); };
    const fr = proto.fillRect; proto.fillRect = function (this: CanvasRenderingContext2D, x: number, y: number, wd: number, ht: number) { try { const tr = this.getTransform(); const dpr = window.devicePixelRatio || 1; emit(this, [[(tr.a * x + tr.e) / dpr, (tr.d * y + tr.f) / dpr], [(tr.a * (x + wd) + tr.e) / dpr, (tr.d * (y + ht) + tr.f) / dpr]]); } catch { /* */ } return fr.call(this, x, y, wd, ht); };
    const ft = proto.fillText;
    proto.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, ...rest: unknown[]) {
      try {
        if (typeof text === 'string' && /^(Buy|Sell)\b/.test(text.trim())) {
          const m = this.measureText(text); const fm = /(\d+(?:\.\d+)?)px/.exec(this.font); const h = fm ? parseFloat(fm[1]) : 12; const tr = this.getTransform(); const dpr = window.devicePixelRatio || 1; const cv = this.canvas; const r = cv.getBoundingClientRect();
          const X = (v: number) => (tr.a * v + tr.e) / dpr, Y = (v: number) => (tr.d * v + tr.f) / dpr; const al = this.textAlign, bl = this.textBaseline;
          const xx = al === 'right' || al === 'end' ? x - m.width : al === 'center' ? x - m.width / 2 : x; const yy = bl === 'top' || bl === 'hanging' ? y : bl === 'middle' ? y - h / 2 : bl === 'bottom' ? y - h : y - h * 0.8;
          w.__mv.set(`${cidOf(cv)}|${text}|${Math.round(X(xx))}|${Math.round(Y(yy))}`, { text, x0: X(xx), x1: X(xx + m.width), y0: Y(yy), y1: Y(yy + h), cl: r.left, ct: r.top, cw: r.width, ch: r.height });
        }
      } catch { /* never break the page */ }
      return (ft as (...a: unknown[]) => void).call(this, text, x, y, ...rest);
    } as typeof proto.fillText;
  } catch { /* never break the page */ }
};
type W = { text: string; x0: number; x1: number; y0: number; y1: number; cl: number; ct: number; cw: number; ch: number; fill?: string; n?: number; ga?: number };
const words = (page: Page) => page.evaluate(() => [...((window as unknown as { __mv: Map<string, unknown> }).__mv?.values() ?? [])]) as Promise<W[]>;
const overlap = (a: W, b: W) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) >= 2 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) >= 2;
const fmt = (w: W) => `${w.text} x ${Math.round(w.x0)}-${Math.round(w.x1)} y ${Math.round(w.y0)}-${Math.round(w.y1)}`;
type Ov = { name: string; points?: Array<{ timestamp: number }>; pixels?: Array<{ x: number | null; y: number | null }>; extendData?: { dir?: string; past?: boolean; forming?: boolean } };
const snap = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<{ overlays: Ov[]; tf: string } | null>;

for (const w of [390, 768, 1280]) test(`marks at ${w} px: the Sell of 11:00 and the Buy of 12:00 are both drawn, inside the pane, not overlapping`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: w < 500 ? 844 : 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }); await ctx.addInitScript(recInit);
  const page = await ctx.newPage(); await install(page); const problems: string[] = [];
  try {
    for (const mode of ['session_sweep', 'auto'] as const) {
      await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(5000);
      await pickStrategy(page, 'auto'); await page.waitForTimeout(1200); if (mode !== 'auto') await pickStrategy(page, mode); await page.waitForTimeout(9000);
      const s = await snap(page); const marks = (s?.overlays ?? []).filter((o) => /Marker|emaSignal/.test(o.name)).map((o) => `${o.name}:${o.extendData?.dir}:${new Date(o.points?.[0]?.timestamp ?? 0).toISOString().slice(11, 16)}`);
      const all = await words(page); const uniq = [...new Map(all.filter((x) => x.text !== '#poly').map((x) => [`${x.text}|${Math.round(x.x0)}|${Math.round(x.y0)}`, x])).values()];
      say(`${w}px ${mode}: overlay marks [${marks.slice(-8).join(', ')}]; words drawn anywhere on the canvas ${uniq.length}`);
      /* every mark drawn is a filled shape of its colour: a word box (5 points) or an arrow (3 points); candle bodies and price labels are 2-point rectangles and are not marks */
      const RED = /f0524d|240, ?82, ?77/i, GREEN = /3fb950|63, ?185, ?80/i; const inPane = (u: W) => u.x0 >= -1 && u.x1 <= u.cw + 1 && u.y0 >= -1 && u.y1 <= u.ch + 1;
      const shapes = all.filter((p) => p.text === '#poly' && (p.n ?? 0) >= 3 && (RED.test(p.fill ?? '') || GREEN.test(p.fill ?? '')) && p.x1 - p.x0 >= 6 && p.x1 - p.x0 <= 70 && p.y1 - p.y0 >= 6 && p.y1 - p.y0 <= 30);
      const sh = (p: W) => `${RED.test(p.fill ?? '') ? 'red' : 'green'} ${p.n === 3 ? 'arrow' : 'box'} x ${Math.round(p.x0)}-${Math.round(p.x1)} y ${Math.round(p.y0)}-${Math.round(p.y1)} (${Math.round(p.x1 - p.x0)}x${Math.round(p.y1 - p.y0)})`;
      const meet = (p: W, q: W) => Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0) > 0 && Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0) > 0;
      const inside = shapes.filter(inPane); say(`${w}px ${mode}: mark shapes drawn inside the pane ${inside.length}`);
      for (let i = 0; i < inside.length; i++) for (let j = i + 1; j < inside.length; j++) if (meet(inside[i], inside[j])) problems.push(`${w}px ${mode}: the drawn marks [${sh(inside[i])}] and [${sh(inside[j])}] lie on each other`);
      if (mode === 'session_sweep') {
        const want = ['short:11:00', 'long:12:00'].filter((k) => !marks.some((m) => m.endsWith(k))); if (want.length) problems.push(`${w}px: the overlay list lacks the marks ${want.join(', ')} on these candles`);
        const T = (h: number) => Date.UTC(2027, 0, 1, h); const ov = (h: number, dir: string) => (s?.overlays ?? []).find((o) => o.name === 'strategyMarker' && o.extendData?.dir === dir && o.points?.[0]?.timestamp === T(h));
        const mine = (o: Ov | undefined, re: RegExp) => { const px = o?.pixels?.[0]; if (!px || px.x == null || px.y == null) return null; let best: W | null = null, bd = 1e9; for (const p of shapes) { if (!re.test(p.fill ?? '')) continue; const d = Math.hypot((p.x0 + p.x1) / 2 - px.x, (p.y0 + p.y1) / 2 - px.y); if (d < bd) { bd = d; best = p; } } return bd <= 60 ? best : null; };
        const sell = mine(ov(11, 'short'), RED), buy = mine(ov(12, 'long'), GREEN);
        say(`${w}px the Sell of 11:00 (pixel ${JSON.stringify(ov(11, 'short')?.pixels?.[0])}) is drawn as ${sell ? sh(sell) : 'NOT FOUND'}; the Buy of 12:00 (pixel ${JSON.stringify(ov(12, 'long')?.pixels?.[0])}) as ${buy ? sh(buy) : 'NOT FOUND'}; gap between them ${sell && buy ? `x ${Math.round(Math.max(sell.x0, buy.x0) - Math.min(sell.x1, buy.x1))} y ${Math.round(Math.max(sell.y0, buy.y0) - Math.min(sell.y1, buy.y1))} (negative = overlap on that axis)` : '-'}`);
        if (!sell) problems.push(`${w}px: the Sell of 11:00 is not drawn (no box and no arrow near its candle)`); else if (!inPane(sell)) problems.push(`${w}px: the Sell of 11:00 is drawn outside the pane [${sh(sell)}]`);
        if (!buy) problems.push(`${w}px: the Buy of 12:00 is not drawn (no box and no arrow near its candle)`); else if (!inPane(buy)) problems.push(`${w}px: the Buy of 12:00 is drawn outside the pane [${sh(buy)}]`);
        if (sell && buy && sell === buy) problems.push(`${w}px: the two marks share one drawn shape`);
        if (sell && buy && meet(sell, buy)) problems.push(`${w}px: the Sell of 11:00 [${sh(sell)}] and the Buy of 12:00 [${sh(buy)}] lie on each other`);
      }
      const shot = await page.screenshot({ fullPage: false }).catch(() => null); if (shot) await test.info().attach(`marks3800-${w}-${mode}`, { body: shot, contentType: 'image/png' });
    }
  } finally { await ctx.close(); }
  expect(problems, problems.join('\n')).toEqual([]);
});
