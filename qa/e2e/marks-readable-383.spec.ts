/* ROW 383 (PM, 2 Jan 2027): EVERY SHOWN SIGNAL IN VIEW HAS A READABLE WORD OR A VISIBLE ARROW, AND LEFT TO RIGHT IT NEVER GIVES THE SAME SIDE TWICE. BTC 15m, the EMA strategy, on RECORDED Binance futures candles (qa/fixtures/btc-klines-2027-01-01): the Sell of 1 Jan 12:15Z (49,393), the Buy of 13:15Z (49,482) and the Sell of 14:00Z (49,383).
 * It replaces what marks-visible-3800 asked: that spec counted any drawn arrow as "drawn" and never asked what the arrow lies on (on candles of its own colour it cannot be seen). Here a mark is READABLE when its word is drawn beside its candle, or when it is an arrow standing on a backing in the chart's ground colour (row 382); an arrow with neither FAILS.
 *   R1  desktop 1456 px, the newest closed candle = the 14:00Z Sell: every mark in view is a word, left to right the sides alternate, the three marks are there
 *   R3  the real case at 390 px (no regression there: the words were already words); R4  the real case at 1456 px in the LIGHT theme (ground colour light, every word readable)
 *   R2  (ONE try) ETH 15m at 390 px, Dev's window of 31 Dec: marks held and in view are printed first
 * One picture each (chart only, qa/pictures). Dispatch-only. Prints "[R383] ..." lines. */
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installSyntheticSocket } from './_fixtures';
import { TF_MS } from '../../lib/candles.ts';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const say = (s: string) => console.log(`[R383] ${s}`);
type Row = [number, string, string, string, string, string, number];
const ETH15: Row[] = JSON.parse(readFileSync('qa/fixtures/btc-klines-2027-01-01/ethusdt-15m-2026-12-31.json', 'utf8')) as Row[];
const BTC15: Row[] = JSON.parse(readFileSync('qa/fixtures/btc-klines-2027-01-01/btcusdt-15m.json', 'utf8')) as Row[];
/* the data set the page is given: BTC 15m (the real case of 1 Jan) or ETH 15m (31 Dec, Dev's phone window: a Buy of 12:30Z that dev draws as an arrow and #3814 moves) */
let DS = { sym: 'BTCUSDT', coin: 'btc', tf: '15m', keys: ['15m', '15'], rows: BTC15 };
let REC: Row[] = DS.rows; let IV15 = TF_MS['15m'];
const pickSet = (d: typeof DS) => { DS = d; REC = d.rows; IV15 = TF_MS[d.tf]; };
let cutK = REC.length - 1, shift = 0;
/** the rows up to row k re-timed so row k is the newest CLOSED candle and the next one (row k + 1, or a flat one) the running candle */
const served = () => { const nowOpen = Math.floor(Date.now() / IV15) * IV15; shift = nowOpen - IV15 - REC[cutK][0]; const rows = REC.slice(0, cutK + 2).map((r) => [r[0] + shift, r[1], r[2], r[3], r[4], r[5], r[6] + shift] as Row); return rows; };
async function install(page: Page, px: string) {
  await installSyntheticSocket(page, { priceOverride: (sym: string) => (sym === DS.sym ? px : undefined), everyMs: 500 });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== DS.sym || !DS.keys.includes(q.get('interval') ?? '')) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = served().filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 1000));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: DS.sym, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) } }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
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


type Mk = { name: string; points?: Array<{ timestamp: number }>; pixels?: Array<{ x: number | null; y: number | null }>; extendData?: { dir?: string; past?: boolean; forming?: boolean; word?: string } };
/** every strategy mark in view, left to right: its side, its word or its arrow (with or without a backing) */
async function readMarks(page: Page) {
  const s = await snap(page); const all = await words(page); const marks = (s?.overlays ?? []).filter((o) => o.name === 'strategyMarker' && !(o as Mk).extendData?.forming) as Mk[];
  const texts = all.filter((x) => x.text !== '#poly'); const polys = all.filter((x) => x.text === '#poly');
  const RED = /f0524d|240, ?82, ?77/i, GREEN = /3fb950|63, ?185, ?80/i; const ink = (p: W) => RED.test(p.fill ?? '') || GREEN.test(p.fill ?? '');
  const out: Array<{ ts: number; dir: string; x: number; y: number; readable: string }> = [];
  for (const m of marks) {
    const px = m.pixels?.[0]; if (!px || px.x == null || px.y == null) continue; const PX: number = px.x, PY: number = px.y; const cw = polys[0]?.cw ?? texts[0]?.cw ?? 0; if (PX < 0 || (cw && PX > cw)) continue;   /* not in view */
    const want = m.extendData?.dir === 'long' ? 'Buy' : 'Sell';
    /* its word: a Buy / Sell text whose right edge is at the candle (the word is drawn to the LEFT of it) and within 40 px of its price (a moved word is at most 28 px away) */
    const word = texts.filter((t) => t.text.trim().startsWith(want) && Math.abs(t.x1 - PX) <= 14 + 50 && t.x1 <= PX + 4 && Math.abs((t.y0 + t.y1) / 2 - PY) <= 40).sort((p, q) => Math.hypot((p.x1) - PX, (p.y0 + p.y1) / 2 - PY) - Math.hypot((q.x1) - PX, (q.y0 + q.y1) / 2 - PY))[0];
    if (word) { out.push({ ts: m.points![0].timestamp, dir: m.extendData!.dir!, x: PX, y: PY, readable: 'word' }); continue; }
    const arrow = polys.filter((p) => (p.n ?? 0) === 3 && ink(p) && Math.abs(p.x1 - PX) <= 24 && Math.abs((p.y0 + p.y1) / 2 - PY) <= 40)[0];
    if (!arrow) { out.push({ ts: m.points![0].timestamp, dir: m.extendData!.dir!, x: PX, y: PY, readable: 'NOTHING DRAWN' }); continue; }
    const backing = polys.find((p) => !ink(p) && (p.n ?? 0) <= 2 && p.x0 <= arrow.x0 + 0.5 && p.x1 >= arrow.x1 - 0.5 && p.y0 <= arrow.y0 + 0.5 && p.y1 >= arrow.y1 - 0.5 && p.x1 - p.x0 <= arrow.x1 - arrow.x0 + 6 && p.y1 - p.y0 <= arrow.y1 - arrow.y0 + 6);
    out.push({ ts: m.points![0].timestamp, dir: m.extendData!.dir!, x: PX, y: PY, readable: backing ? 'arrow with backing' : 'ARROW WITHOUT BACKING' });
  }
  return out.sort((p, q) => p.x - q.x);
}
async function open(browser: Parameters<typeof signedInContext>[0], width: number, height: number, strategy: string, k: number, px: string, theme: 'dark' | 'light' = 'dark') {
  cutK = k; const ctx = await signedInContext(browser, 'a', { viewport: { width, height }, theme });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }); await ctx.addInitScript(recInit);
  const page = await ctx.newPage(); await install(page, px);
  await gotoSignedIn(page, `/arena?coin=${DS.coin}&tf=${DS.tf}`); await page.waitForTimeout(5000); await pickStrategy(page, 'auto'); await page.waitForTimeout(1200); await pickStrategy(page, strategy); await page.waitForTimeout(9000);
  return { ctx, page };
}
const picture = async (page: Page, name: string) => { const el = page.locator('[data-arena-part="chart"]').first(); const shot = await el.screenshot().catch(() => page.screenshot()); await test.info().attach(name, { body: shot, contentType: 'image/png' }); const { writeFileSync } = await import('node:fs'); writeFileSync(`${DIR}/${name}.png`, shot); };
const T = (h: number, m: number) => Date.UTC(2027, 0, 1, h, m);
const verdict = (marks: Awaited<ReturnType<typeof readMarks>>, problems: string[], tag: string) => {
  say(`${tag}: marks in view, left to right: ${marks.map((m) => `${m.dir === 'long' ? 'Buy' : 'Sell'}(${m.readable})`).join(', ')}`);
  for (const m of marks) if (m.readable === 'NOTHING DRAWN' || m.readable === 'ARROW WITHOUT BACKING') problems.push(`${tag}: the ${m.dir === 'long' ? 'Buy' : 'Sell'} at x ${Math.round(m.x)} is not readable: ${m.readable}`);
  for (let i = 1; i < marks.length; i++) if (marks[i].dir === marks[i - 1].dir) problems.push(`${tag}: reading left to right the same side comes twice (${marks[i].dir === 'long' ? 'Buy' : 'Sell'}, ${marks[i].dir === 'long' ? 'Buy' : 'Sell'}) at x ${Math.round(marks[i - 1].x)} and ${Math.round(marks[i].x)}`);
};

test('R1. BTC 15m, the EMA strategy, 1 Jan 12:15 Sell, 13:15 Buy, 14:00 Sell: at 1456 px every mark in view is a readable word and the sides alternate', async ({ browser }) => {
  pickSet({ sym: 'BTCUSDT', coin: 'btc', tf: '15m', keys: ['15m', '15'], rows: BTC15 }); const k = REC.findIndex((r) => r[0] === T(14, 0)); expect(k, 'CONTROL: the 14:00Z candle is in the fixture').toBeGreaterThan(0);
  const { ctx, page } = await open(browser, 1456, 900, 'ema_stack', k, REC[k + 1][4]); const problems: string[] = [];
  try {
    const marks = await readMarks(page); const sh = (h: number, m: number) => T(h, m) + shift;
    say(`R1: the row 14:00 is the newest closed candle (re-timed by ${shift} ms); the marks the chart holds: ${marks.length}`); verdict(marks, problems, 'R1');
    for (const [h, m, d] of [[12, 15, 'short'], [13, 15, 'long'], [14, 0, 'short']] as const) { const f = marks.find((x) => x.ts === sh(h, m)); if (!f) problems.push(`R1: the ${d === 'long' ? 'Buy' : 'Sell'} of ${h}:${String(m).padStart(2, '0')}Z is not among the marks in view`); else if (f.dir !== d) problems.push(`R1: the mark of ${h}:${m} is a ${f.dir}, expected ${d}`); else if (f.readable !== 'word') problems.push(`R1: the ${d === 'long' ? 'Buy' : 'Sell'} of ${h}:${String(m).padStart(2, '0')}Z is ${f.readable}, not a word`); }
    await picture(page, 'marks383-desktop-1456');
  } finally { await ctx.close(); }
  expect(problems, problems.join('\n')).toEqual([]);
});

test('R3. the same real case at 390 px (the picture for the phone): every mark in view is a readable word or a backed arrow and the sides alternate', async ({ browser }) => {
  pickSet({ sym: 'BTCUSDT', coin: 'btc', tf: '15m', keys: ['15m', '15'], rows: BTC15 }); const k = REC.findIndex((r) => r[0] === T(14, 0)); expect(k, 'CONTROL: the 14:00Z candle is in the fixture').toBeGreaterThan(0);
  const { ctx, page } = await open(browser, 390, 844, 'ema_stack', k, REC[k + 1][4]); const problems: string[] = [];
  try {
    const marks = await readMarks(page); expect(marks.length, 'CONTROL: marks are in view at 390 px').toBeGreaterThan(0); verdict(marks, problems, 'R3');
    const newest = marks.find((x) => x.ts === T(14, 0) + shift); if (!newest) problems.push('R3: the Sell of 14:00Z is not among the marks in view'); else if (newest.readable !== 'word') problems.push(`R3: the Sell of 14:00Z is ${newest.readable}, not a word`);
    await picture(page, 'marks383-phone-390-real');
  } finally { await ctx.close(); }
  expect(problems, problems.join('\n')).toEqual([]);
});

test('R4. the real case at 1456 px in the LIGHT theme: every mark is a readable word, the sides alternate, and the chart ground the backing is filled with is a light colour', async ({ browser }) => {
  pickSet({ sym: 'BTCUSDT', coin: 'btc', tf: '15m', keys: ['15m', '15'], rows: BTC15 }); const k = REC.findIndex((r) => r[0] === T(14, 0)); expect(k, 'CONTROL: the 14:00Z candle is in the fixture').toBeGreaterThan(0);
  const { ctx, page } = await open(browser, 1456, 900, 'ema_stack', k, REC[k + 1][4], 'light'); const problems: string[] = [];
  try {
    const theme = await page.evaluate(() => ({ attr: document.documentElement.getAttribute('data-theme'), bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(), body: getComputedStyle(document.body).backgroundColor }));
    say(`R4: theme ${JSON.stringify(theme)}`); expect(theme.attr, 'CONTROL: the page is in the light theme').toBe('light');
    const probe = await page.evaluate(() => { const d = document.createElement('div'); d.style.color = 'var(--bg)'; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; }); const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(probe); const lum = m ? (0.2126 * +m[1] + 0.7152 * +m[2] + 0.0722 * +m[3]) / 255 : -1;
    say(`R4: the ground colour (var(--bg)) is ${probe}, luminance ${lum.toFixed(2)}`); if (!(lum > 0.7)) problems.push(`R4: var(--bg) in the light theme is ${probe}: a backing filled with it would show as a dark box`);
    const marks = await readMarks(page); verdict(marks, problems, 'R4'); expect(marks.length, 'CONTROL: marks are in view').toBeGreaterThanOrEqual(3);
    for (const m2 of marks) if (m2.readable !== 'word' && m2.readable !== 'arrow with backing') problems.push(`R4: a mark at x ${Math.round(m2.x)} is ${m2.readable}`);
    await picture(page, 'marks383-desktop-1456-light');
  } finally { await ctx.close(); }
  expect(problems, problems.join('\\n')).toEqual([]);
});test('R2. ETH 15m at 390 px, Dev\'s window of 31 Dec ending 20:00Z (ONE try): marks held and in view are printed; every mark in view is readable or a backed arrow, the sides alternate, the Buy of 12:30Z is a word', async ({ browser }) => {
  pickSet({ sym: 'ETHUSDT', coin: 'eth', tf: '15m', keys: ['15m', '15'], rows: ETH15 }); const k = REC.findIndex((r) => r[0] === Date.UTC(2026, 11, 31, 20, 0)); expect(k, 'CONTROL: the 20:00Z candle is in the fixture').toBeGreaterThan(0);
  const { ctx, page } = await open(browser, 390, 844, 'ema_stack', k, REC[k + 1][4]); const problems: string[] = [];
  try {
    const held = async (tag: string) => { const s2 = await snap(page); const ov = (s2?.overlays ?? []).filter((o) => o.name === 'strategyMarker'); const cw = (await words(page))[0]?.cw ?? 0; const xs = ov.map((o) => o.pixels?.[0]?.x).filter((x): x is number => typeof x === 'number'); const cands = (s2 as unknown as { candles?: Array<{ timestamp: number }> } | null)?.candles ?? []; say(`R2 ${tag}: the chart holds ${cands.length} candles (${cands.length ? new Date(cands[0].timestamp - shift).toISOString() + ' to ' + new Date(cands[cands.length - 1].timestamp - shift).toISOString() : 'none'}, un-shifted) and ${ov.length} strategy marks; mark x positions ${JSON.stringify(xs.map((x) => Math.round(x)).slice(-12))}; canvas width ${Math.round(cw)}; strategy ${JSON.stringify((s2 as unknown as { strategy?: string } | null)?.strategy ?? null)}`); return ov.length; };
    let n = await held('before zoom');
    if (n === 0 || (await readMarks(page)).length < 3) { const box = await page.locator('[data-arena-part="chart"]').first().boundingBox(); if (box) { await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(250); } await page.waitForTimeout(1500); n = await held('after a wheel zoom-out'); } }
    const marks = await readMarks(page); say(`R2: ETH 15m at 390 px: ${marks.length} marks in view`); expect(marks.length, 'CONTROL: marks are in view (0 held = the candles or the clock of the stand-in, held but out of view = the window: see the lines above)').toBeGreaterThanOrEqual(3); verdict(marks, problems, 'R2');
    const buy = marks.find((x) => x.ts === Date.UTC(2026, 11, 31, 12, 30) + shift); say(`R2: the Buy of 12:30Z: ${buy ? buy.readable + ' at x ' + Math.round(buy.x) + ' y ' + Math.round(buy.y) : 'NOT IN VIEW'}`);
    if (!buy) problems.push('R2: the Buy of 12:30Z is not among the marks in view at 390 px'); else if (buy.readable !== 'word') problems.push(`R2: the Buy of 12:30Z is ${buy.readable}, not a word`);
    await picture(page, 'marks383-phone-390-eth15m');
  } finally { await ctx.close(); pickSet({ sym: 'BTCUSDT', coin: 'btc', tf: '15m', keys: ['15m', '15'], rows: BTC15 }); }
  expect(problems, problems.join('\\n')).toEqual([]);
});

