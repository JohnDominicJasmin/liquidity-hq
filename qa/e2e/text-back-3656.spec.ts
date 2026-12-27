/* ROW 229, "the axis price text comes back" (PM, 27 Dec): two pictures per width, dark: the price at a 17 px gap (the text blank under the box) and the price 60 px away (the text back at the same tick). Prints [TEXTBACK3656]. Local stack only; dispatch-only. */
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
mkdirSync('qa/.shots', { recursive: true });
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 3_000_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const say = (s: string) => console.log(`[CD3656] ${s}`);
const INIT = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };
const TF = 900_000;
type C = { time: number; open: number; high: number; low: number; close: number; volume: number };
function candles(end: number, lastClose: number, n = 300): C[] {
  let s = 77; const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; const base = end - (n - 1) * TF; const out: C[] = []; let prev = 65_000;
  for (let i = 0; i < n; i++) { const target = i === n - 1 ? lastClose : 65_000 + 380 * Math.sin(i / 17) + (rnd() - 0.5) * 120; const o = prev; const c = target; out.push({ time: base + i * TF, open: o, high: Math.max(o, c) + rnd() * 25, low: Math.min(o, c) - rnd() * 25, close: c, volume: 100 + i }); prev = c; }
  return out;
}
/* every canvas fillText with its glyph box in VIEWPORT px (the canvas's own offset added) */
const RECORDER = () => {
  try { const w = window as unknown as { __lhqTexts?: Map<string, { text: string; x0: number; x1: number; y0: number; y1: number }> }; w.__lhqTexts = new Map(); const proto = CanvasRenderingContext2D.prototype; const orig = proto.fillText; const origClear = proto.clearRect; let cid = 0;
    const cidOf = (c: HTMLCanvasElement & { __cid?: number }) => { if (!c.__cid) c.__cid = ++cid; return c.__cid; };
    proto.clearRect = function (this: CanvasRenderingContext2D, x: number, y: number, wd: number, ht: number) { try { const cv = this.canvas as HTMLCanvasElement & { __cid?: number }; if (cv.__cid) { const tr = this.getTransform(); const dpr = window.devicePixelRatio || 1; const b = cv.getBoundingClientRect(); const cx0 = (tr.a * x + tr.e) / dpr + b.x, cx1 = (tr.a * (x + wd) + tr.e) / dpr + b.x, cy0 = (tr.d * y + tr.f) / dpr + b.y, cy1 = (tr.d * (y + ht) + tr.f) / dpr + b.y; for (const [k, v] of [...w.__lhqTexts!.entries()]) if (k.startsWith(`${cv.__cid}|`) && v.x0 < cx1 && v.x1 > cx0 && v.y0 < cy1 && v.y1 > cy0) w.__lhqTexts!.delete(k); } } catch { /* never break the page */ } return origClear.call(this, x, y, wd, ht); } as typeof proto.clearRect;
    proto.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, ...rest: unknown[]) {
      try { if (typeof text === 'string' && text.length > 1) { const m = this.measureText(text); const asc = Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent : 9, desc = Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent : 2; const lft = Number.isFinite(m.actualBoundingBoxLeft) ? m.actualBoundingBoxLeft : 0, rgt = Number.isFinite(m.actualBoundingBoxRight) ? m.actualBoundingBoxRight : m.width;
        const tr = this.getTransform(); const dpr = window.devicePixelRatio || 1; const cv = this.canvas as HTMLCanvasElement & { __cid?: number }; const b = cv.getBoundingClientRect(); const X = (v: number) => (tr.a * v + tr.e) / dpr + b.x, Y = (v: number) => (tr.d * v + tr.f) / dpr + b.y; const rec = { text, x0: X(x - lft), x1: X(x + rgt), y0: Y(y - asc), y1: Y(y + desc) };
        w.__lhqTexts!.set(`${cidOf(cv)}|${text}|${Math.round(rec.x0)}|${Math.round(rec.y0)}`, rec); if (w.__lhqTexts!.size > 3000) w.__lhqTexts!.clear(); } } catch { /* never break the page */ }
      return (orig as (...a: unknown[]) => void).call(this, text, x, y, ...rest);
    } as typeof proto.fillText;
    /* horizontal line segments the chart strokes (the grid lines, the tick marks): viewport px, forgotten when their canvas is cleared */
    const L = new Map<string, { y: number; x0: number; x1: number }>(); (w as unknown as { __lhqLines?: typeof L }).__lhqLines = L;
    const st = new WeakMap<object, { pts: number[][]; last: number[] | null }>(); const S = (c: object) => { let s = st.get(c); if (!s) { s = { pts: [], last: null }; st.set(c, s); } return s; };
    const ob = proto.beginPath, om = proto.moveTo, ol = proto.lineTo, os = proto.stroke, oc = proto.clearRect;
    proto.beginPath = function (this: CanvasRenderingContext2D) { const s = S(this); s.pts = []; s.last = null; return ob.call(this); } as typeof proto.beginPath;
    proto.moveTo = function (this: CanvasRenderingContext2D, x: number, y: number) { S(this).last = [x, y]; return om.call(this, x, y); } as typeof proto.moveTo;
    proto.lineTo = function (this: CanvasRenderingContext2D, x: number, y: number) { const s = S(this); if (s.last) s.pts.push([s.last[0], s.last[1], x, y]); s.last = [x, y]; return ol.call(this, x, y); } as typeof proto.lineTo;
    proto.stroke = function (this: CanvasRenderingContext2D, ...a: unknown[]) { try { const s = S(this); const cv = this.canvas as HTMLCanvasElement & { __cid?: number }; const tr = this.getTransform(); const dpr = window.devicePixelRatio || 1; const b = cv.getBoundingClientRect(); for (const [x0, y0, x1, y1] of s.pts) if (Math.abs(y0 - y1) < 0.01) { const Y = (tr.d * y0 + tr.f) / dpr + b.y, X0 = (tr.a * x0 + tr.e) / dpr + b.x, X1 = (tr.a * x1 + tr.e) / dpr + b.x; if (Math.abs(X1 - X0) > 60) L.set(`${cidOf(cv)}|${Math.round(Y * 2)}|${Math.round(Math.min(X0, X1))}`, { y: Y, x0: Math.min(X0, X1), x1: Math.max(X0, X1) }); } s.pts = []; } catch { /* never break the page */ } return (os as (...x: unknown[]) => void).apply(this, a); } as typeof proto.stroke;
    proto.clearRect = function (this: CanvasRenderingContext2D, x: number, y: number, wd: number, ht: number) { try { const cv = this.canvas as HTMLCanvasElement & { __cid?: number }; if (cv.__cid) for (const k of [...L.keys()]) if (k.startsWith(`${cv.__cid}|`)) L.delete(k); } catch { /* never break the page */ } return oc.call(this, x, y, wd, ht); } as typeof proto.clearRect;
  } catch { /* no canvas */ }
};
const fmt = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
async function loadWith(browser: import('@playwright/test').Browser, w: number, theme: 'dark' | 'light', lastClose: number, live = false) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: w < 500 ? 844 : 900 }, theme, context: { hasTouch: false, deviceScaleFactor: 2 } }); await ctx.addInitScript(INIT); await ctx.addInitScript(RECORDER);
  const page = await ctx.newPage(); await installPaidAiFence(page);
  const end = Math.floor(Date.now() / TF) * TF; const rows = candles(end, lastClose);
  const socks: Array<{ send: (m: string) => void; closed: boolean }> = [];
  await page.routeWebSocket(/.*/, (ws) => { if (!live) { void ws.close(); return; } const s = { send: (m: string) => { try { ws.send(m); } catch { /* gone */ } }, closed: false }; socks.push(s); ws.onClose(() => { s.closed = true; }); });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const sym = q.get('symbol') ?? ''; if (!/BTC/i.test(sym) || !/^(15|15m)$/i.test(q.get('interval') ?? '')) return r.fallback();
    const e = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x.time <= e).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: sym, list: slice.slice().reverse().map((x) => [String(x.time), String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice.map((x) => [x.time, String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), x.time + TF - 1, '0', 0, '0', '0', '0'])) });
  });
  await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
  await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(11_000);
  const last = rows[rows.length - 1];
  /** the running candle moves to `price`: a Bybit kline frame to every open socket */
  const push = (price: number) => { const m = JSON.stringify({ topic: 'kline.15.BTCUSDT', data: [{ start: last.time, end: last.time + TF - 1, interval: '15', open: String(last.open), close: String(price), high: String(Math.max(last.open, price, last.high)), low: String(Math.min(last.open, price, last.low)), volume: String(last.volume), confirm: false, timestamp: Date.now() }] }); for (const s of socks) if (!s.closed) s.send(m); };
  const pushRaw = (m: string) => { for (const s of socks) if (!s.closed) s.send(m); };
  return { ctx, page, push, pushRaw };
}
type Page = import('@playwright/test').Page;
const geometry = (page: Page, priceText: string) => page.evaluate((pt) => {
  const recs = [...((window as unknown as { __lhqTexts?: Map<string, { text: string; x0: number; x1: number; y0: number; y1: number }> }).__lhqTexts?.values() ?? [])];
  const yc = (r: { y0: number; y1: number }) => (r.y0 + r.y1) / 2; const price = recs.find((r) => r.text === pt) ?? null;
  const lines = [...((window as unknown as { __lhqLines?: Map<string, { y: number; x0: number; x1: number }> }).__lhqLines?.values() ?? [])];
  const tags = recs.filter((r) => /^[RS]\s?\$[\d,]+$/.test(r.text)).map((r) => ({ text: r.text, v: Number(r.text.replace(/[^\d]/g, '')), x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y1 }));
  const ticks = recs.filter((r) => /^\d{2,3},\d{3}\.\d{2}$/.test(r.text) && r.text !== pt).map((r) => ({ text: r.text, v: Number(r.text.replace(/,/g, '')), x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y1, y: yc(r) }));
  const cd = (document.querySelector('[data-testid="chart-candle-countdown"]') ?? [...document.querySelectorAll('div')].find((d) => d.children.length === 0 && /^\d+\s?[hms](\s?\d+\s?[hms])*$/.test((d.textContent || '').trim()) && getComputedStyle(d).fontFamily.includes('mono'))) as HTMLElement | undefined;
  if (!cd) return { priceY: price ? yc(price) : null, ticks, tags, lines, cd: null };
  const rc = cd.getBoundingClientRect(); const rg = document.createRange(); rg.selectNodeContents(cd); const dg = rg.getBoundingClientRect();
  return { priceY: price ? yc(price) : null, ticks, tags, lines, cd: { text: (cd.textContent || '').trim(), x: rc.x, y: rc.y, w: rc.width, h: rc.height, dx: dg.x, dy: dg.y, dw: dg.width, dh: dg.height, bg: getComputedStyle(cd).backgroundColor } };
}, priceText);
type Geo = Awaited<ReturnType<typeof geometry>>;
/** the two pictures and the pixel verdict, read in the page */
async function pixels(page: Page, g: NonNullable<Geo['cd']>, lineYs: number[] = []) {
  const pad = 4; const clip = { x: Math.max(0, g.x - pad), y: Math.max(0, g.y - pad), width: g.w + 2 * pad, height: g.h + 2 * pad };
  const A = await page.screenshot({ clip });
  await page.evaluate(() => { const cd = (document.querySelector('[data-testid="chart-candle-countdown"]') ?? [...document.querySelectorAll('div')].find((d) => d.children.length === 0 && /^\d+\s?[hms](\s?\d+\s?[hms])*$/.test((d.textContent || '').trim()) && getComputedStyle(d).fontFamily.includes('mono'))) as HTMLElement | undefined; if (cd) cd.style.visibility = 'hidden'; });
  await page.waitForTimeout(250); const B = await page.screenshot({ clip });
  await page.evaluate(() => { const cd = (document.querySelector('[data-testid="chart-candle-countdown"]') ?? [...document.querySelectorAll('div')].find((d) => d.children.length === 0 && /^\d+\s?[hms](\s?\d+\s?[hms])*$/.test((d.textContent || '').trim()) && getComputedStyle(d).fontFamily.includes('mono'))) as HTMLElement | undefined; if (cd) cd.style.visibility = ''; });
  const verdict = await page.evaluate(async ({ a, b, c }) => {
    const dec = async (s: string) => { const bytes = Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0)); const bm = await createImageBitmap(new Blob([bytes], { type: 'image/png' })); const cv = new OffscreenCanvas(bm.width, bm.height); const cx = cv.getContext('2d')!; cx.drawImage(bm, 0, 0); return { w: bm.width, h: bm.height, d: cx.getImageData(0, 0, bm.width, bm.height).data }; };
    const A = await dec(a), B = await dec(b); const sc = A.w / (c.w + 2 * c.pad); const inset = Math.round(3 * sc);
    const bgIdx = (inset + 2) * A.w * 4 + (inset + 2) * 4; const bg = [A.d[bgIdx], A.d[bgIdx + 1], A.d[bgIdx + 2]];
    const diff = (d: Uint8ClampedArray, i: number) => Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]);
    let surviving = 0, inkB = 0, tagInkB = 0, tagLost = 0; const dx0 = (c.dx - c.x + c.pad) * sc - 1, dx1 = dx0 + c.dw * sc + 2, dy0 = (c.dy - c.y + c.pad) * sc - 1, dy1 = dy0 + c.dh * sc + 2;
    for (let y = inset; y < A.h - inset; y++) for (let x = inset; x < A.w - inset; x++) { const yy = c.y - c.pad + y / sc; if (c.ex.some((e: number) => Math.abs(yy - e) <= 1.6)) continue; const i = (y * A.w + x) * 4; if (diff(B.d, i) > 60) { const same = Math.abs(A.d[i] - B.d[i]) + Math.abs(A.d[i + 1] - B.d[i + 1]) + Math.abs(A.d[i + 2] - B.d[i + 2]) < 24; const sat = Math.max(B.d[i], B.d[i + 1], B.d[i + 2]) - Math.min(B.d[i], B.d[i + 1], B.d[i + 2]) > 70; if (sat) { tagInkB++; if (!same) tagLost++; } else { inkB++; if (same) surviving++; } } }
    void dx0; void dx1; void dy0; void dy1;
    return { surviving, inkB, tagInkB, tagLost, bg };
  }, { a: A.toString('base64'), b: B.toString('base64'), c: { ex: lineYs, x: g.x, y: g.y, w: g.w, dx: g.dx, dw: g.dw, dy: g.dy, dh: g.dh, pad } });
  return { ...verdict, A };
}
const ppuFrom = (ticks: Array<{ v: number; y: number }>) => { const s = [...ticks].sort((a, b) => a.v - b.v); const r: number[] = []; for (let i = 1; i < s.length; i++) { const dv = s[i].v - s[i - 1].v, dy = s[i - 1].y - s[i].y; if (dv > 0 && dy > 0) r.push(dy / dv); } r.sort((a, b) => a - b); return r.length ? r[Math.floor(r.length / 2)] : null; };
/** move the live price until the nearest axis price under the price tag is `target` px under it (the price tag read off the chart's own drawn texts); at most 6 pushes */
async function settle(h: { page: Page; push: (p: number) => void }, target: number, c0: number) {
  let c = c0; let ppu = 0.15;
  for (let i = 0; i < 6; i++) {
    h.push(c); await h.page.waitForTimeout(1_300); const m = await geometry(h.page, fmt(c)); const under = m.priceY == null ? [] : m.ticks.filter((t) => t.y > (m.priceY as number)).sort((a, b) => a.y - b.y);
    if (!m.cd || m.priceY == null || !under[0]) continue; const gap = under[0].y - m.priceY; ppu = ppuFrom(m.ticks) ?? ppu;
    if (Math.abs(gap - target) <= 1.2) return { m, gap, c, ppu };
    c = Math.round((c + (target - gap) / ppu) * 100) / 100;
  }
  return null;
}
/** is a price's TEXT drawn in this rect? ink pixels (not coloured tags) left in its glyph rect, with the countdown's own digits and every grid line's rows left out; a blanked price leaves none */
type Digits = { x0: number; y0: number; x1: number; y1: number } | null;
async function textLeft(page: Page, r: { x0: number; x1: number; y0: number; y1: number }, dg: Digits, lineYs: number[]) {
  const clip = { x: Math.max(0, r.x0 - 1), y: Math.max(0, r.y0 - 1), width: r.x1 - r.x0 + 2, height: r.y1 - r.y0 + 2 }; const png = await page.screenshot({ clip });
  return page.evaluate(async ({ b64, dg: d0, ys, cx, cy }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const bm = await createImageBitmap(new Blob([bytes], { type: 'image/png' })); const cv = new OffscreenCanvas(bm.width, bm.height); const g = cv.getContext('2d')!; g.drawImage(bm, 0, 0); const d = g.getImageData(0, 0, bm.width, bm.height).data;
    const modes = new Map<number, number>(); for (let i = 0; i < d.length; i += 4) { const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3); modes.set(k, (modes.get(k) ?? 0) + 1); } let best = 0, bk = 0; for (const [k, v] of modes) if (v > best) { best = v; bk = k; } const bg = [((bk >> 10) & 31) << 3, ((bk >> 5) & 31) << 3, (bk & 31) << 3];
    let n = 0; for (let y = 0; y < bm.height; y++) { const vy = cy + y / 2; if (ys.some((e: number) => Math.abs(vy - e) <= 1.6)) continue; for (let x = 0; x < bm.width; x++) { const vx = cx + x / 2; if (d0 && vx >= d0.x0 - 1.5 && vx <= d0.x1 + 1.5 && vy >= d0.y0 - 1.5 && vy <= d0.y1 + 1.5) continue; const i = (y * bm.width + x) * 4; const sat = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 70; if (sat) continue; if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 60) n++; } } return n;
  }, { b64: png.toString('base64'), dg, ys: lineYs, cx: clip.x, cy: clip.y });
}
const digitsOf = (m: Geo): Digits => (m.cd ? { x0: m.cd.dx, y0: m.cd.dy, x1: m.cd.dx + m.cd.dw, y1: m.cd.dy + m.cd.dh } : null);
const shown = async (page: Page, m: Geo, v: number) => { const rec = m.ticks.find((t) => t.v === v); if (!rec) return false; return (await textLeft(page, rec, digitsOf(m), m.lines.map((l) => l.y))) > 8; };


/* the axis price that sits 17 px under the price tag (a ROUND axis price only, so the chart's own low/high-price labels are not taken for a tick) is blank under the box; the price 60 px further away leaves the text back at the same place */
const sayt = (s: string) => console.log(`[TEXTBACK3656] ${s}`);
const roundTick = (m: Geo, below: number) => m.ticks.filter((t) => t.v % 10 === 0 && m.priceY != null && t.y > (m.priceY as number) - below).sort((a, b) => a.y - b.y);
for (const w of [1280, 390] as const) test(`TEXTBACK ${w}: price at a 17 px gap (text blank), then 60 px away (text back at the same tick)`, async ({ browser }) => {
  const h = await loadWith(browser, w, 'dark', 65_030, true);
  try {
    let c = 65_030; let tick: { v: number; y: number; x0: number; x1: number; y0: number; y1: number } | null = null; let m = await geometry(h.page, fmt(c)); let ppu = 0.15;
    for (let i = 0; i < 8; i++) { h.push(c); await h.page.waitForTimeout(1_300); m = await geometry(h.page, fmt(c)); if (m.priceY == null || !m.cd) continue; ppu = ppuFrom(m.ticks.filter((t) => t.v % 10 === 0)) ?? ppu; const under = roundTick(m, 0).filter((t) => t.y > (m.priceY as number)); const t0 = under[0]; if (!t0) { c = Math.round((c - 60) * 100) / 100; continue; } const gap = t0.y - (m.priceY as number); if (Math.abs(gap - 17) <= 1.5) { tick = t0; break; } c = Math.round((c + (17 - gap) / ppu) * 100) / 100; }
    expect(tick, 'CONTROL: a round axis price was set 17 px under the price tag').toBeTruthy(); const t1 = tick as NonNullable<typeof tick>; const cd = m.cd as NonNullable<typeof m.cd>;
    const crop = () => h.page.screenshot({ clip: { x: Math.max(0, cd.x - 130), y: Math.max(0, t1.y - 60), width: Math.min(w - Math.max(0, cd.x - 130), 290), height: 130 } });
    const blankInk = await textLeft(h.page, t1, digitsOf(m), m.lines.map((l) => l.y)); await test.info().attach(`textback-${w}-1-gap17`, { body: await crop(), contentType: 'image/png' });
    sayt(`${w}: axis price ${fmt(t1.v)} at y ${Math.round(t1.y)}, price tag ${Math.round(m.priceY as number)}: gap ${(t1.y - (m.priceY as number)).toFixed(1)} px; text ink left in its place (grid line rows and the countdown digits left out) ${blankInk} px`);
    const c2 = Math.round((c + 60 / ppu) * 100) / 100; h.push(c2); await h.page.waitForTimeout(2_000); const m2 = await geometry(h.page, fmt(c2)); const back = m2.ticks.find((t) => t.v === t1.v);
    const backInk = back ? await textLeft(h.page, back, digitsOf(m2), m2.lines.map((l) => l.y)) : -1; await test.info().attach(`textback-${w}-2-gap77`, { body: await crop(), contentType: 'image/png' });
    sayt(`${w}: price moved 60 px up (${fmt(c)} -> ${fmt(c2)}); price tag ${m2.priceY == null ? '?' : Math.round(m2.priceY)}; the same axis price ${back ? `recorded at y ${Math.round(back.y)}` : 'NOT recorded'}; text ink in its place ${backInk} px; gap now ${back && m2.priceY != null ? (back.y - m2.priceY).toFixed(1) : '?'} px`);
    expect(backInk, 'the axis price text is back').toBeGreaterThan(8); expect(blankInk, 'the text was blank at the 17 px gap').toBeLessThanOrEqual(8);
  } finally { await h.ctx.close().catch(() => {}); }
});
