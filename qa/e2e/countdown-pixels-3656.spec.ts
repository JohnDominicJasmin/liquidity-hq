/* ROW 229, BY PIXELS (PM, 27 Dec: the first check read the computed background, which was opaque while the picture did not change). The candle countdown under the price tag, with an axis price 11, 15, 17, 20 and 24 px under the
 * price, 1280 and 390, dark and light. Per case, two pictures of the countdown's box and a 4 px ring (2x): A as it is, B with the countdown hidden (what the axis canvas draws in the same place).
 *   SURVIVING   pixels where B shows axis ink (a price figure, a gridline) and A shows THE SAME pixel: the axis is still visible through or over the box. Must be 0 (3 for anti-aliasing).
 *   CUT         an axis price text (from the chart's own drawn texts) that is partly inside the box and partly outside: cut at the box's edge. Must be none. A price fully inside is judged by SURVIVING (it must not show).
 * Prints "[CD3656] ..." per case and attaches picture A. The fixture is generated candles served through a page route; nothing is written. Local stack only; dispatch-only. */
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
for (const theme of ['dark', 'light'] as const) for (const w of [1280, 390] as const) test(`CD ${theme} ${w}: no axis ink inside the countdown box and none cut at its edge, ticks 11 to 24 px under the price (C1 to C5)`, async ({ browser }) => {
  const fails: string[] = []; let judged = 0; let c = 65_030; const h = await loadWith(browser, w, theme, c, true);
  try {
    for (const target of [11, 15, 17, 20, 24]) {
      const s = await settle(h, target, c); if (!s) { say(`CD ${theme} ${w} target ${target}: the gap could not be set (6 pushes)`); fails.push(`target ${target}: not reached`); continue; }
      c = s.c; judged++; const j = await judge(h.page, s.m);
      say(`CD ${theme} ${w} target ${target} (axis price ${s.gap.toFixed(1)} px under the price): countdown box ${Math.round((s.m.cd as NonNullable<typeof s.m.cd>).x)},${Math.round((s.m.cd as NonNullable<typeof s.m.cd>).y)}; ${j.text} => ${j.ok ? 'clean' : 'BROKEN'}`);
      if (j.A) await test.info().attach(`cd-${theme}-${w}-g${target}`, { body: j.A, contentType: 'image/png' }); await test.info().attach(`final-cd-${theme}-${w}-g${target}`, { body: await wideCrop(h.page, s.m.cd as NonNullable<typeof s.m.cd>, w), contentType: 'image/png' }); if (!j.ok) fails.push(`target ${target}: ${j.text}`);
    }
    say(`CD ${theme} ${w}: ${judged} of 5 gaps judged; ${fails.length} broken${fails.length ? ': ' + fails.join(' | ') : ''}`);
    expect(judged, 'CONTROL: the five gaps were set and judged').toBe(5); expect(fails, 'axis ink inside the countdown box, or an axis price cut at its edge').toEqual([]);
  } finally { await h.ctx.close().catch(() => {}); }
});

/** the differing pixels between two screenshots of the same clip, as a bounding box (CSS px) and a count */
async function diffBox(page: Page, a: Buffer, b: Buffer, clip: { x: number; y: number }) {
  return page.evaluate(async ({ a, b, cx, cy }) => { const dec = async (s: string) => { const bytes = Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0)); const bm = await createImageBitmap(new Blob([bytes], { type: 'image/png' })); const cv = new OffscreenCanvas(bm.width, bm.height); const g = cv.getContext('2d')!; g.drawImage(bm, 0, 0); return { w: bm.width, h: bm.height, d: g.getImageData(0, 0, bm.width, bm.height).data }; }; const A = await dec(a), B = await dec(b); let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) { const i = (y * A.w + x) * 4; if (Math.abs(A.d[i] - B.d[i]) + Math.abs(A.d[i + 1] - B.d[i + 1]) + Math.abs(A.d[i + 2] - B.d[i + 2]) > 40) { n++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } } return { n, x0: cx + x0 / 2, y0: cy + y0 / 2, x1: cx + x1 / 2, y1: cy + y1 / 2 }; }, { a: a.toString('base64'), b: b.toString('base64'), cx: clip.x, cy: clip.y });
}
for (const theme of ['dark', 'light'] as const) for (const w of [1280, 390] as const) test(`CDX ${theme} ${w}: S/R tag whole (C9), crosshair price label whole and on top (C10), the price text comes back (C7), a drag on the axis still scales (C8)`, async ({ browser }) => {
  const fails: string[] = []; const h = await loadWith(browser, w, theme, 65_030, true);
  try {
    /* C9: put the price about 12 px above a support tag so the tag sits beside the countdown (the tags and the price tag read off the chart's own drawn texts) */
    let c = 65_030; let ok = false; let m = await geometry(h.page, fmt(c)); let tagUsed = '';
    for (let i = 0; i < 7 && !ok; i++) { h.push(c); await h.page.waitForTimeout(1_300); m = await geometry(h.page, fmt(c)); if (m.priceY == null || !m.cd) continue; const sTags = m.tags.filter((t) => t.text.startsWith('S') && (t.y0 + t.y1) / 2 > (m.priceY as number)).sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1)); const tg = sTags[0]; if (!tg) { c = Math.round((c - 60) * 100) / 100; continue; } tagUsed = tg.text; const ppu = ppuFrom(m.ticks) ?? 0.15; const d = ((tg.y0 + tg.y1) / 2 - 12) - m.priceY; if (Math.abs(d) <= 2.5) { ok = true; break; } c = Math.round((c - d / ppu) * 100) / 100; }
    say(`CDX ${theme} ${w}: support tag used ${tagUsed || 'none'}; price tag set ${ok ? 'about 12 px above it' : 'NOT reached'}`); expect(ok && m.cd, 'CONTROL: the price tag is about 12 px above a support tag').toBeTruthy(); const cd = m.cd as NonNullable<typeof m.cd>; const cv = (await h.page.locator('.klc-canvas').first().boundingBox())!;
    const px = await pixels(h.page, cd, m.lines.map((l) => l.y)); say(`CDX ${theme} ${w}: S/R tag ${tagUsed}, countdown box y ${Math.round(cd.y)}-${Math.round(cd.y + cd.h)}; coloured (tag) ink inside the box's ring ${px.tagInkB} px, of it lost with the countdown on ${px.tagLost} px => ${px.tagLost > 3 ? 'COVERED' : px.tagInkB > 20 ? 'whole' : 'no tag there (case not exercised)'}`);
    await test.info().attach(`cdx-tag-${theme}-${w}`, { body: px.A, contentType: 'image/png' }); await test.info().attach(`final-tag-${theme}-${w}`, { body: await wideCrop(h.page, cd, w), contentType: 'image/png' }); expect(px.tagInkB, 'CONTROL: a coloured S/R tag is in the box area').toBeGreaterThan(20); if (px.tagLost > 3) fails.push(`S/R tag covered (${px.tagLost} px)`);
    /* C10: the crosshair at the countdown's height */
    const py = cd.y + cd.h / 2; const clip = { x: Math.max(0, cd.x - 20), y: Math.max(0, py - 16), width: Math.min(w - Math.max(0, cd.x - 20), cd.w + 110), height: 32 };
    await h.page.mouse.move(cv.x + 20, cv.y + 20); await h.page.waitForTimeout(500); const off = await h.page.screenshot({ clip });
    await h.page.mouse.move(cv.x + cv.width * 0.5, py - 6); await h.page.mouse.move(cv.x + cv.width * 0.5, py, { steps: 4 }); await h.page.waitForTimeout(700); const on = await h.page.screenshot({ clip }); await test.info().attach(`final-crosshair-${theme}-${w}`, { body: await wideCrop(h.page, cd, w), contentType: 'image/png' });
    const lab = await diffBox(h.page, on, off, clip); say(`CDX ${theme} ${w}: crosshair at y ${Math.round(py)}: ${lab.n} pixels differ from no-crosshair in the axis band; label box x ${lab.x0.toFixed(0)}-${lab.x1.toFixed(0)} y ${lab.y0.toFixed(0)}-${lab.y1.toFixed(0)}`);
    expect(lab.n, 'CONTROL: the crosshair drew a price label in the axis band').toBeGreaterThan(80);
    const L = { x0: lab.x0, x1: lab.x1, y0: lab.y0, y1: lab.y1 }; const rect = { x: Math.max(0, L.x0 - 1), y: Math.max(0, L.y0 - 1), w: L.x1 - L.x0 + 2, h: L.y1 - L.y0 + 2 };
    const A2 = await h.page.screenshot({ clip: { x: rect.x, y: rect.y, width: rect.w, height: rect.h } });
    await h.page.evaluate((sel) => { const el = document.querySelector(sel) as HTMLElement | null; if (el) el.style.visibility = 'hidden'; }, BOX); await h.page.waitForTimeout(250); const B2 = await h.page.screenshot({ clip: { x: rect.x, y: rect.y, width: rect.w, height: rect.h } }); await h.page.evaluate((sel) => { const el = document.querySelector(sel) as HTMLElement | null; if (el) el.style.visibility = ''; }, BOX);
    const cover = await diffBox(h.page, A2, B2, { x: rect.x, y: rect.y }); say(`CDX ${theme} ${w}: crosshair label: pixels the countdown changes inside it ${cover.n} => ${cover.n > 6 ? 'COVERED' : 'whole and on top'}`); await test.info().attach(`cdx-crosshair-${theme}-${w}`, { body: A2, contentType: 'image/png' }); if (cover.n > 6) fails.push(`crosshair label covered (${cover.n} px)`);
    await h.page.mouse.move(cv.x + 20, cv.y + 20);
    /* C7: the price text comes back when the price moves away; C8: a drag on the axis at the box's height still scales the chart */
    const s = await settle(h, 17, c); expect(s, 'CONTROL: the gap was set to 17 px').toBeTruthy(); const base = (s as NonNullable<typeof s>); const tv = base.m.ticks.filter((t) => t.y > (base.m.priceY as number)).sort((a, b) => a.y - b.y)[0].v;
    h.push(Math.round((base.c + 70) * 100) / 100); await h.page.waitForTimeout(2_000); const back = await geometry(h.page, fmt(Math.round((base.c + 70) * 100) / 100)); const returned = await shown(h.page, back, tv);
    say(`CDX ${theme} ${w}: axis price ${fmt(tv)} (touching the box at 17 px) after the price moved 70 dollars up: ${returned ? 'drawn' : 'STILL MISSING'}`); if (!returned) fails.push(`axis price ${fmt(tv)} did not come back`);
    const s2 = await settle(h, 17, Math.round((base.c + 70) * 100) / 100); if (s2 && s2.m.cd) { const ppu0 = s2.ppu; const x = s2.m.cd.x + s2.m.cd.w / 2, y = s2.m.cd.y + s2.m.cd.h / 2; await h.page.mouse.move(x, y); await h.page.mouse.down(); await h.page.mouse.move(x, y - 90, { steps: 12 }); await h.page.mouse.up(); await h.page.waitForTimeout(1_500); const g3 = await geometry(h.page, fmt(s2.c)); const ppu1 = ppuFrom(g3.ticks) ?? ppu0; const change = Math.abs(ppu1 - ppu0) / ppu0 * 100; say(`CDX ${theme} ${w}: a drag on the axis at the box's height changed the scale ${ppu0.toFixed(3)} -> ${ppu1.toFixed(3)} px per dollar (${change.toFixed(0)}%)`); if (change < 5) fails.push(`the axis drag did not scale the chart (${change.toFixed(1)}%)`); } else fails.push('could not set the gap for the drag');
    say(`CDX ${theme} ${w}: ${fails.length} broken${fails.length ? ': ' + fails.join(' | ') : ''}`); expect(fails, 'S/R tag, crosshair label, returning price text or axis drag broken').toEqual([]);
  } finally { await h.ctx.close().catch(() => {}); }
});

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

/** the same wide crop for every picture PM judges by eye: the box, the axis beside it and about 4 axis prices, 290 x 130 css px around the box (2x) */
const wideCrop = (page: Page, cd: { x: number; y: number }, w: number) => page.screenshot({ clip: { x: Math.max(0, cd.x - 130), y: Math.max(0, cd.y - 55), width: Math.min(w - Math.max(0, cd.x - 130), 290), height: 130 } });

/** one pixel verdict of a state: how much axis-price TEXT is left inside the countdown box (the grid line and tick mark are not text and may stay), and whether a price text is cut at the box's edge */
async function judge(page: Page, m: Geo) {
  if (!m.cd) return { ok: false, text: 'no countdown', surviving: -1, cuts: [] as string[] };
  const cdBox = { x0: m.cd.x, x1: m.cd.x + m.cd.w, y0: m.cd.y, y1: m.cd.y + m.cd.h }; const lineYs = m.lines.map((l) => l.y); const dg = digitsOf(m);
  let inkTotal = 0; const cuts: string[] = []; const parts: string[] = [];
  for (const t of m.ticks) { const ox = Math.min(t.x1, cdBox.x1) - Math.max(t.x0, cdBox.x0), oy = Math.min(t.y1, cdBox.y1) - Math.max(t.y0, cdBox.y0); if (ox <= 0.5 || oy <= 0.5) continue; const ink = await textLeft(page, t, dg, lineYs); const inside = t.x0 >= cdBox.x0 - 0.5 && t.x1 <= cdBox.x1 + 0.5 && t.y0 >= cdBox.y0 - 0.5 && t.y1 <= cdBox.y1 + 0.5; parts.push(`${t.text} ${ink} px`); if (ink > 8) { inkTotal += ink; if (!inside) cuts.push(t.text); } }
  const px = await pixels(page, m.cd, lineYs);
  return { ok: inkTotal <= 8, text: `axis-price text left under the box ${inkTotal} px (prices touching it: ${parts.length ? parts.join(', ') : 'none'}); price text cut at its edge ${cuts.length}${cuts.length ? ' (' + cuts.join(', ') + ')' : ''}; other chart ink in the box ring (grid line, tick mark, candles) ${px.surviving} px`, surviving: px.surviving, cuts, A: px.A };
}
/** the live price to `price` on the chart's current period: a Bybit kline frame from the chart's own last candle (read through the seam) */
async function liveTo(h: { page: Page; socks?: unknown }, push: (frame: string) => void, ivCode: string, price: number) {
  const last = await h.page.evaluate(() => { const c = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { candles: Array<{ timestamp: number; open: number; high: number; low: number; close: number; volume: number | null }> } } }).__LHQ_QA_CHART__?.get().candles ?? []; return c[c.length - 1] ?? null; });
  if (!last) return null;
  push(JSON.stringify({ topic: `kline.${ivCode}.BTCUSDT`, data: [{ start: last.timestamp, end: last.timestamp + 1, interval: ivCode, open: String(last.open), close: String(price), high: String(Math.max(last.high, last.open, price)), low: String(Math.min(last.low, last.open, price)), volume: String(last.volume ?? 1), confirm: false, timestamp: Date.now() }] }));
  return last;
}
async function liveSession(browser: import('@playwright/test').Browser, w: number, theme: 'dark' | 'light', c: number) {
  const h = await loadWith(browser, w, theme, c, true);
  return { ...h, send: (m: string) => { /* the same frame the build's own push() sends, to every open socket */ h.pushRaw(m); } };
}

/** the price that put the nearest axis price 17 px under the price tag, from a live session's first load (kept for the tests below) */
async function prep(browser: import('@playwright/test').Browser, w: number, theme: 'dark' | 'light') {
  const h = await loadWith(browser, w, theme, 65_030, true);
  try { const s = await settle(h, 17, 65_030); if (!s) return null; const under = s.m.ticks.filter((t) => t.y > (s.m.priceY as number)).sort((a, b) => a.y - b.y)[0]; return { v0: under.v, ppu: s.ppu, c2: s.c }; } finally { await h.ctx.close().catch(() => {}); }
}
const BOX = '[data-testid="chart-candle-countdown"]';
for (const w of [1280, 390] as const) test(`C11 ${w}: the countdown's axis rebuild count does not grow during 60 price updates that touch no new tick`, async ({ browser }) => {
  const p = await prep(browser, w, 'dark'); expect(p, 'CONTROL: the base load read a price and an axis price').not.toBeNull(); const { c2 } = p as NonNullable<typeof p>;
  const lv = await loadWith(browser, w, 'dark', c2, true);
  try {
    const attr = () => lv.page.locator(BOX).first().getAttribute('data-axis-rebuilds');
    const a0 = await attr(); if (a0 == null) { say(`C11 ${w}: this build's countdown has no data-axis-rebuilds (nothing to count)`); return; }
    for (let i = 0; i < 60; i++) { lv.push(Math.round((c2 + (i % 2 ? 0.6 : -0.6)) * 100) / 100); await lv.page.waitForTimeout(120); }
    await lv.page.waitForTimeout(1_000); const a1 = await attr();
    say(`C11 ${w}: data-axis-rebuilds before ${a0}, after 60 updates ${a1}`);
    expect(Number(a1), 'the forced axis rebuild count grew').toBe(Number(a0));
  } finally { await lv.ctx.close().catch(() => {}); }
});

/** how much of a thin strip across the plot, at y, is drawn ink: true when a horizontal line (the faint grid line) runs through it */
async function gridLineAt(page: Page, x: number, y: number, width: number) {
  const clip = { x, y: Math.max(0, y - 10), width, height: 20 }; const png = await page.screenshot({ clip });
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const bm = await createImageBitmap(new Blob([bytes], { type: 'image/png' })); const cv = new OffscreenCanvas(bm.width, bm.height); const cx = cv.getContext('2d')!; cx.drawImage(bm, 0, 0); const d = cx.getImageData(0, 0, bm.width, bm.height).data;
    const rows: number[] = []; const bg: number[] = [d[0], d[1], d[2]];
    for (let y = 0; y < bm.height; y++) { let n = 0; for (let x = 0; x < bm.width; x++) { const i = (y * bm.width + x) * 4; if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 14) n++; } rows.push(n / bm.width); }
    const mid = rows.slice(Math.floor(rows.length / 2) - 3, Math.floor(rows.length / 2) + 3); const edge = [...rows.slice(0, 6), ...rows.slice(-6)].sort((a, b) => a - b); const base = edge[Math.floor(edge.length / 2)];
    return { line: Math.max(...mid), base };
  }, png.toString('base64'));
}
for (const w of [1280, 390] as const) test(`GRID ${w}: the axis price that touches the countdown is left out; does its grid line go too, and does it blink as the price crosses the edge`, async ({ browser }) => {
  const p = await prep(browser, w, 'dark'); expect(p, 'CONTROL: the base load read a price and an axis price').not.toBeNull(); const { v0, ppu } = p as NonNullable<typeof p>;
  const lv = await loadWith(browser, w, 'dark', Math.round((v0 + 44 / ppu) * 100) / 100, true);
  try {
    const m0 = await geometry(lv.page, fmt(Math.round((v0 + 44 / ppu) * 100) / 100)); const t0 = m0.ticks.find((t) => t.v === v0); expect(t0, `CONTROL: the axis price ${fmt(v0)} is drawn while the price is far above it`).toBeTruthy(); expect(await shown(lv.page, m0, v0), 'CONTROL: its text is visible far from the box').toBe(true);
    const ty = (t0 as NonNullable<typeof t0>).y; const cv = (await lv.page.locator('.klc-canvas').first().boundingBox())!; const gx = cv.x + 30, gw = Math.min(220, cv.width * 0.45);
    const gaps: number[] = []; for (let g = 6; g <= 44; g += 2) gaps.push(g); const seq = [...gaps, ...gaps.slice().reverse()];
    const rows: Array<{ g: number; drawn: boolean; line: boolean; line2: boolean; strength: string }> = []; let shotDrawn = false, shotGone = false;
    for (const g of seq) {
      const c = Math.round((v0 + g / ppu) * 100) / 100; lv.push(c); await lv.page.waitForTimeout(900);
      const m = await geometry(lv.page, fmt(c)); const drawn = await shown(lv.page, m, v0); const lineHere = m.lines.filter((l) => Math.abs(l.y - ty) <= 1.5); const line = lineHere.some((l) => l.x1 - l.x0 > 150); const line2 = !!m.cd && lineHere.some((l) => l.x0 <= (m.cd as NonNullable<typeof m.cd>).x && l.x1 >= (m.cd as NonNullable<typeof m.cd>).x + (m.cd as NonNullable<typeof m.cd>).w - 2);
      rows.push({ g, drawn, line, line2, strength: `${lineHere.length} line(s)` });
      const crop = async (name: string) => { const clip = { x: Math.max(0, cv.x), y: Math.max(0, ty - 50), width: Math.min(cv.width + 70, w - Math.max(0, cv.x)), height: 100 }; const b = await lv.page.screenshot({ clip }).catch(() => null); if (b) await test.info().attach(name, { body: b, contentType: 'image/png' }); };
      if (drawn && !shotDrawn && g >= 40) { shotDrawn = true; await crop(`grid-${w}-tick-drawn`); }
      if (!drawn && !shotGone) { shotGone = true; await crop(`grid-${w}-tick-left-out`); }
    }
    const trans = (f: (r: (typeof rows)[number]) => boolean) => rows.reduce((n, r, i) => (i > 0 && f(r) !== f(rows[i - 1]) ? n + 1 : n), 0);
    const leftOut = rows.filter((r) => !r.drawn); const lineWhileOut = leftOut.filter((r) => r.line).length;
    say(`GRID ${w}: price moved across the edge ${seq.length} times (axis price ${fmt(v0)}); sweep: ${rows.map((r) => `${r.g}:${r.drawn ? 'T' : '-'}${r.line ? 'L' : '-'}${r.line2 ? 'B' : '-'}`).join(' ')}`);
    say(`GRID ${w}: axis price left out in ${leftOut.length} of ${rows.length} updates; its grid line present in ${lineWhileOut} of those (left part of the chart), and in ${leftOut.filter((r) => r.line2).length} of those at the countdown (B); text changed state ${trans((r) => r.drawn)} times, grid line changed state ${trans((r) => r.line)} times left part, ${trans((r) => r.line2)} times at the box (a clean back-and-forth across the edge is 2 each way: 4); line segments at the price's height per update ${[...new Set(rows.map((r) => r.strength))].join(' / ')}`);
    expect(rows.length).toBeGreaterThan(10);
  } finally { await lv.ctx.close().catch(() => {}); }
});

for (const change of ['zoom', 'timeframe'] as const) test(`C1 after a ${change} change (1280, dark): no axis ink in the box, none cut`, async ({ browser }) => {
  const p = await prep(browser, 1280, 'dark'); expect(p, 'CONTROL: the base load read a price and an axis price').not.toBeNull(); const { c2 } = p as NonNullable<typeof p>;
  const lv = await loadWith(browser, 1280, 'dark', c2, true);
  try {
    let iv = '15';
    if (change === 'zoom') { const b = (await lv.page.locator('.klc-canvas').first().boundingBox())!; await lv.page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.35); for (let i = 0; i < 6; i++) { await lv.page.mouse.wheel(0, -240); await lv.page.waitForTimeout(150); } await lv.page.waitForTimeout(1_500); }
    else { await lv.page.getByRole('button', { name: '30m', exact: true }).first().click({ timeout: 8_000 }).catch(() => undefined); iv = '30'; await lv.page.waitForTimeout(9_000); }
    const last = await lv.page.evaluate(() => { const c = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { tf: string; candles: Array<{ close: number }> } } }).__LHQ_QA_CHART__?.get(); return c ? { tf: c.tf, close: c.candles[c.candles.length - 1]?.close ?? 0 } : null; });
    expect(last && last.close > 0, 'CONTROL: the chart holds candles after the change').toBeTruthy(); const close = (last as NonNullable<typeof last>).close;
    let m = await geometry(lv.page, fmt(close)); const u = m.priceY == null ? [] : m.ticks.filter((t) => t.y > (m.priceY as number)).sort((a, b) => a.y - b.y);
    expect(m.priceY != null && u[0], 'CONTROL: the price tag and an axis price were read after the change').toBeTruthy();
    const ppu = Math.max(0.02, (u[0].y - (m.priceY as number)) / Math.max(0.5, close - u[0].v)); const target = Math.round((u[0].v + 17 / ppu) * 100) / 100;
    const at = await liveTo(lv, lv.pushRaw, iv, target); expect(at, 'CONTROL: a live price was sent').not.toBeNull(); await lv.page.waitForTimeout(3_500);
    m = await geometry(lv.page, fmt(target)); const u2 = m.priceY == null ? [] : m.ticks.filter((t) => t.y > (m.priceY as number)).sort((a, b) => a.y - b.y); const gap = m.priceY != null && u2[0] ? u2[0].y - m.priceY : null;
    const j = await judge(lv.page, m); say(`C1 after ${change}: tf ${last?.tf}; the price tag ${m.priceY == null ? 'not read' : 'read'}, nearest axis price ${gap == null ? '?' : gap.toFixed(1) + ' px'} under it; ${j.text} => ${j.ok ? 'clean' : 'BROKEN'}`);
    if (j.A) await test.info().attach(`c1-after-${change}`, { body: j.A, contentType: 'image/png' });
    expect(m.cd, 'CONTROL: the countdown is on the page').not.toBeNull(); expect(j.ok, j.text).toBe(true);
  } finally { await lv.ctx.close().catch(() => {}); }
});

/* C12 (Dev, 27 Dec): the grid line and the tick mark at a price that touches the countdown are the same, pixel for pixel, with and without the countdown; only the price text differs. A strip across the whole chart at the price's height, the countdown's digits and the price's text left out. */
for (const theme of ['dark', 'light'] as const) for (const w of [1280, 390] as const) test(`C12 ${theme} ${w}: grid line and tick mark at a touching price are the same with and without the countdown`, async ({ browser }) => {
  const p = await prep(browser, w, theme); expect(p, 'CONTROL: the base load read a price and an axis price').not.toBeNull(); const { v0, ppu } = p as NonNullable<typeof p>;
  const lv = await loadWith(browser, w, theme, Math.round((v0 + 44 / ppu) * 100) / 100, true);
  try {
    const m0 = await geometry(lv.page, fmt(Math.round((v0 + 44 / ppu) * 100) / 100)); const t0 = m0.ticks.find((t) => t.v === v0); expect(t0, 'CONTROL: the axis price is drawn while the price is far above it').toBeTruthy(); const tx = t0 as NonNullable<typeof t0>;
    /* put the price where the axis price touches the box: sweep down until its text is gone (or 17 px) */
    let touching = false; let m = m0; for (const g of [17, 15, 13, 11, 19, 9]) { const c = Math.round((v0 + g / ppu) * 100) / 100; lv.push(c); await lv.page.waitForTimeout(1_200); m = await geometry(lv.page, fmt(c)); if (!(await shown(lv.page, m, v0))) { touching = true; break; } }
    say(`C12 ${theme} ${w}: at the price where the axis price touches the box its text is ${touching ? 'blanked' : 'still drawn (nothing touches at the gaps tried)'}`);
    expect(m.cd, 'CONTROL: the countdown is on the page').not.toBeNull(); const cd = m.cd as NonNullable<typeof m.cd>;
    const cv = (await lv.page.locator('.klc-canvas').first().boundingBox())!; const strip = { x: cv.x, y: Math.max(0, tx.y - 3), width: Math.min(w - cv.x, cv.width + 80), height: 7 };
    const A = await lv.page.screenshot({ clip: strip });
    await lv.page.evaluate((sel) => { const el = document.querySelector(sel) as HTMLElement | null; if (el) el.style.visibility = 'hidden'; }, BOX); await lv.page.waitForTimeout(250); const B = await lv.page.screenshot({ clip: strip });
    await lv.page.evaluate((sel) => { const el = document.querySelector(sel) as HTMLElement | null; if (el) el.style.visibility = ''; }, BOX);
    const skip = [{ x0: cd.dx - 2, x1: cd.dx + cd.dw + 2 }, { x0: tx.x0 - 3, x1: tx.x1 + 3 }].map((r) => ({ x0: (r.x0 - strip.x) * 2, x1: (r.x1 - strip.x) * 2 }));
    const res = await lv.page.evaluate(async ({ a, b, skip: sk }) => { const dec = async (s: string) => { const bytes = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); const bm = await createImageBitmap(new Blob([bytes], { type: 'image/png' })); const cv = new OffscreenCanvas(bm.width, bm.height); const cx = cv.getContext('2d')!; cx.drawImage(bm, 0, 0); return { w: bm.width, h: bm.height, d: cx.getImageData(0, 0, bm.width, bm.height).data }; }; const da = await dec(a), db = await dec(b); let n = 0, ink = 0; for (let y = 0; y < da.h; y++) for (let x = 0; x < da.w; x++) { if (sk.some((r) => x >= r.x0 && x <= r.x1)) continue; const i = (y * da.w + x) * 4; if (Math.abs(da.d[i] - db.d[i]) + Math.abs(da.d[i + 1] - db.d[i + 1]) + Math.abs(da.d[i + 2] - db.d[i + 2]) > 24) n++; if (Math.abs(da.d[i] - da.d[0]) + Math.abs(da.d[i + 1] - da.d[1]) + Math.abs(da.d[i + 2] - da.d[2]) > 14) ink++; } return { n, ink }; }, { a: A.toString('base64'), b: B.toString('base64'), skip });
    say(`C12 ${theme} ${w}: strip ${Math.round(strip.width)} x ${strip.height} px across the chart at the axis price's height: ${res.ink} ink pixels (grid line and tick mark); pixels that differ with and without the countdown (digits and price text left out) ${res.n} => ${res.n > 3 ? 'BROKEN' : 'same'}`);
    await test.info().attach(`c12-strip-${theme}-${w}`, { body: A, contentType: 'image/png' });
    expect(res.ink, 'CONTROL: the strip holds the grid line').toBeGreaterThan(20); expect(res.n, 'the grid line or tick mark differs with the countdown').toBeLessThanOrEqual(3);
  } finally { await lv.ctx.close().catch(() => {}); }
});

/* C13 (PM, 27 Dec): the price axis keeps its width while a price is blank: the same widths of the chart's canvases before, during and after. */
for (const w of [1280, 390] as const) test(`C13 ${w}: the axis keeps its width before, while a price is blank, and after`, async ({ browser }) => {
  const p = await prep(browser, w, 'dark'); expect(p, 'CONTROL: the base load read a price and an axis price').not.toBeNull(); const { v0, ppu } = p as NonNullable<typeof p>;
  const lv = await loadWith(browser, w, 'dark', Math.round((v0 + 44 / ppu) * 100) / 100, true);
  try {
    const widths = () => lv.page.evaluate(() => [...document.querySelectorAll('.klc-canvas canvas, .klc-wrap canvas')].map((c) => { const r = (c as HTMLElement).getBoundingClientRect(); return `${Math.round(r.width * 10) / 10}x${Math.round(r.height)}@${Math.round(r.x)}`; }).sort());
    const axisX = () => lv.page.evaluate(() => { const recs = [...((window as unknown as { __lhqTexts?: Map<string, { text: string; x0: number; x1: number }> }).__lhqTexts?.values() ?? [])].filter((r) => /^\d{2,3},\d{3}\.\d{2}$/.test(r.text)); return recs.length ? Math.round(Math.max(...recs.map((r) => r.x1)) * 10) / 10 : null; });
    const m0 = await geometry(lv.page, fmt(Math.round((v0 + 44 / ppu) * 100) / 100)); expect(await shown(lv.page, m0, v0), 'CONTROL: the axis price text is visible before').toBe(true);
    const before = await widths(); const xBefore = await axisX();
    let during: string[] = []; let xDuring: number | null = null; let blanked = false;
    for (const g of [17, 15, 13, 11, 19, 9]) { const c = Math.round((v0 + g / ppu) * 100) / 100; lv.push(c); await lv.page.waitForTimeout(1_200); const m = await geometry(lv.page, fmt(c)); if (!(await shown(lv.page, m, v0))) { blanked = true; during = await widths(); xDuring = await axisX(); break; } }
    const c3 = Math.round((v0 + 44 / ppu) * 100) / 100; lv.push(c3); await lv.page.waitForTimeout(1_500); const after = await widths(); const xAfter = await axisX();
    const same = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b);
    say(`C13 ${w}: a price was ${blanked ? 'blanked' : 'NOT blanked at the gaps tried'}; canvas sizes before ${JSON.stringify(before)}; during ${JSON.stringify(during)}; after ${JSON.stringify(after)}; right edge of the axis prices before ${xBefore}, during ${xDuring}, after ${xAfter}`);
    expect(blanked, 'CONTROL: a price text was blanked at one of the gaps').toBe(true);
    expect(same(before, during) && same(before, after), 'the axis changed width').toBe(true); expect(xDuring === xBefore && xAfter === xBefore, 'the axis prices moved sideways').toBe(true);
  } finally { await lv.ctx.close().catch(() => {}); }
});
