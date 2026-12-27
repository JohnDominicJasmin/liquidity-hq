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
    } as typeof proto.fillText; } catch { /* no canvas */ }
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
  const tags = recs.filter((r) => /^[RS]\s?\$[\d,]+$/.test(r.text)).map((r) => ({ text: r.text, v: Number(r.text.replace(/[^\d]/g, '')), x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y1 }));
  const ticks = recs.filter((r) => /^\d{2,3},\d{3}\.\d{2}$/.test(r.text) && r.text !== pt).map((r) => ({ text: r.text, v: Number(r.text.replace(/,/g, '')), x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y1, y: yc(r) }));
  const cd = (document.querySelector('[data-testid="chart-candle-countdown"]') ?? [...document.querySelectorAll('div')].find((d) => d.children.length === 0 && /^\d+\s?[hms](\s?\d+\s?[hms])*$/.test((d.textContent || '').trim()) && getComputedStyle(d).fontFamily.includes('mono'))) as HTMLElement | undefined;
  if (!cd) return { priceY: price ? yc(price) : null, ticks, tags, cd: null };
  const rc = cd.getBoundingClientRect(); const rg = document.createRange(); rg.selectNodeContents(cd); const dg = rg.getBoundingClientRect();
  return { priceY: price ? yc(price) : null, ticks, tags, cd: { text: (cd.textContent || '').trim(), x: rc.x, y: rc.y, w: rc.width, h: rc.height, dx: dg.x, dy: dg.y, dw: dg.width, dh: dg.height, bg: getComputedStyle(cd).backgroundColor } };
}, priceText);
type Geo = Awaited<ReturnType<typeof geometry>>;
/** the two pictures and the pixel verdict, read in the page */
async function pixels(page: Page, g: NonNullable<Geo['cd']>) {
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
    let surviving = 0, inkB = 0; const dx0 = (c.dx - c.x + c.pad) * sc - 1, dx1 = dx0 + c.dw * sc + 2, dy0 = (c.dy - c.y + c.pad) * sc - 1, dy1 = dy0 + c.dh * sc + 2;
    for (let y = inset; y < A.h - inset; y++) for (let x = inset; x < A.w - inset; x++) { const i = (y * A.w + x) * 4; if (diff(B.d, i) > 60) { inkB++; if (Math.abs(A.d[i] - B.d[i]) + Math.abs(A.d[i + 1] - B.d[i + 1]) + Math.abs(A.d[i + 2] - B.d[i + 2]) < 24) surviving++; } }
    void dx0; void dx1; void dy0; void dy1;
    return { surviving, inkB, bg };
  }, { a: A.toString('base64'), b: B.toString('base64'), c: { x: g.x, y: g.y, w: g.w, dx: g.dx, dw: g.dw, dy: g.dy, dh: g.dh, pad } });
  return { ...verdict, A };
}
for (const theme of ['dark', 'light'] as const) for (const w of [1280, 390] as const) test(`CD ${theme} ${w}: no axis ink inside the countdown box and none cut at its edge, ticks 11 to 24 px under the price`, async ({ browser }) => {
  const fails: string[] = []; let judged = 0;
  const base = await loadWith(browser, w, theme, 65_020); let below: { v: number } | null = null; let ppu = 0.2;
  try {
    const m = await geometry(base.page, fmt(65_020)); const under = m.priceY == null ? [] : m.ticks.filter((t) => t.y > (m.priceY as number)).sort((a, b) => a.y - b.y);
    if (m.priceY == null || !under[0]) { say(`CD ${theme} ${w}: the price tag or the axis prices could not be read`); expect(false, 'CONTROL: the price tag and axis prices were read').toBe(true); return; }
    below = { v: under[0].v }; ppu = (under[0].y - m.priceY) / Math.max(0.5, 65_020 - under[0].v); if (!(ppu > 0.02)) ppu = 0.2; say(`CD ${theme} ${w}: base: axis price ${under[0].v} is ${(under[0].y - m.priceY).toFixed(1)} px under the price; ${ppu.toFixed(3)} px per dollar`);
  } finally { await base.ctx.close().catch(() => {}); }
  for (const target of [11, 15, 17, 20, 24]) {
    let c = Math.round(((below as { v: number }).v + target / ppu) * 100) / 100;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const h = await loadWith(browser, w, theme, c);
      try {
        const m = await geometry(h.page, fmt(c)); const under = m.priceY == null ? [] : m.ticks.filter((t) => t.y > (m.priceY as number)).sort((a, b) => a.y - b.y); const gap = m.priceY != null && under[0] ? under[0].y - m.priceY : null;
        if (gap == null || !m.cd) { say(`CD ${theme} ${w} target ${target}: could not read (gap ${gap}, countdown ${m.cd ? 'found' : 'NOT FOUND'})`); fails.push(`target ${target}: not read`); break; }
        if (Math.abs(gap - target) > 1.6 && attempt === 1) { const p = (under[0].y - (m.priceY as number)) / Math.max(0.5, c - under[0].v); if (p > 0.02) c = Math.round((under[0].v + target / p) * 100) / 100; continue; }
        judged++; const cdBox = { x0: m.cd.x, x1: m.cd.x + m.cd.w, y0: m.cd.y, y1: m.cd.y + m.cd.h };
        const cuts = m.ticks.filter((t) => { const ox = Math.min(t.x1, cdBox.x1) - Math.max(t.x0, cdBox.x0), oy = Math.min(t.y1, cdBox.y1) - Math.max(t.y0, cdBox.y0); if (ox <= 0.5 || oy <= 0.5) return false; const inside = t.x0 >= cdBox.x0 - 0.5 && t.x1 <= cdBox.x1 + 0.5 && t.y0 >= cdBox.y0 - 0.5 && t.y1 <= cdBox.y1 + 0.5; return !inside; });
        const px = await pixels(h.page, m.cd);
        const bad = px.surviving > 3 || cuts.length > 0;
        say(`CD ${theme} ${w} target ${target} (axis price ${gap.toFixed(1)} px under the price): countdown box ${Math.round(m.cd.x)},${Math.round(m.cd.y)} ${Math.round(m.cd.w)}x${Math.round(m.cd.h)}; axis ink in the box's ring ${px.inkB} px, of it STILL VISIBLE with the countdown on: ${px.surviving} px; axis prices cut by the box's edge: ${cuts.length}${cuts.length ? ' (' + cuts.map((t) => `${t.text} y ${t.y0.toFixed(0)}-${t.y1.toFixed(0)}`).join(', ') + ')' : ''} => ${bad ? 'BROKEN' : 'clean'}`);
        await test.info().attach(`cd-${theme}-${w}-g${target}`, { body: px.A, contentType: 'image/png' });
        if (bad) fails.push(`target ${target}: ${px.surviving} px of axis ink visible, ${cuts.length} cut`);
        break;
      } finally { await h.ctx.close().catch(() => {}); }
    }
  }
  say(`CD ${theme} ${w}: ${judged} of 5 gaps judged; ${fails.length} broken${fails.length ? ': ' + fails.join(' | ') : ''}`);
  expect(judged, 'CONTROL: the five gaps were judged').toBeGreaterThanOrEqual(4); expect(fails, 'axis ink inside the countdown box, or an axis price cut at its edge').toEqual([]);
});

/** is the countdown covering this rect? A (as it is) against B (the countdown hidden): the same picture means the box covers nothing there */
async function coverDiff(page: Page, r: { x0: number; x1: number; y0: number; y1: number }) {
  const pad = 3; const clip = { x: Math.max(0, r.x0 - pad), y: Math.max(0, r.y0 - pad), width: r.x1 - r.x0 + 2 * pad, height: r.y1 - r.y0 + 2 * pad };
  const A = await page.screenshot({ clip });
  const set = (v: string) => page.evaluate((vis) => { const cd = (document.querySelector('[data-testid="chart-candle-countdown"]') ?? [...document.querySelectorAll('div')].find((d) => d.children.length === 0 && /^\d+\s?[hms](\s?\d+\s?[hms])*$/.test((d.textContent || '').trim()) && getComputedStyle(d).fontFamily.includes('mono'))) as HTMLElement | undefined; if (cd) cd.style.visibility = vis; }, v);
  await set('hidden'); await page.waitForTimeout(250); const B = await page.screenshot({ clip }); await set('');
  const differing = await page.evaluate(async ({ a, b }) => { const dec = async (s: string) => { const bytes = Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0)); const bm = await createImageBitmap(new Blob([bytes], { type: 'image/png' })); const cv = new OffscreenCanvas(bm.width, bm.height); const cx = cv.getContext('2d')!; cx.drawImage(bm, 0, 0); return cx.getImageData(0, 0, bm.width, bm.height).data; }; const da = await dec(a), db = await dec(b); let n = 0; for (let i = 0; i < da.length; i += 4) if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 24) n++; return n; }, { a: A.toString('base64'), b: B.toString('base64') });
  return { differing, A };
}
for (const theme of ['dark', 'light'] as const) for (const w of [1280, 390] as const) test(`CD-extra ${theme} ${w}: the S/R tag beside the countdown is whole, the crosshair price label at its height is whole, the axis price comes back when the price moves away`, async ({ browser }) => {
  const fails: string[] = [];
  /* a level about 90 dollars under the price: read the support tags the chart draws, put the price 90 above the nearest one under 65,020 */
  const probe = await loadWith(browser, w, theme, 65_020); let sLevel = 0;
  try { const m = await geometry(probe.page, fmt(65_020)); const under = m.tags.filter((t) => t.text.startsWith('S') && t.v < 65_020).sort((a, b) => b.v - a.v)[0]; sLevel = under?.v ?? 0; say(`CDX ${theme} ${w}: support tags drawn ${JSON.stringify(m.tags.map((t) => t.text))}; the one under the price: ${sLevel || 'none'}`); } finally { await probe.ctx.close().catch(() => {}); }
  expect(sLevel, 'CONTROL: the chart draws a support level under the price').toBeGreaterThan(0);
  /* 1 and 2: the S/R tag and the crosshair label, with the price 90 above the support level */
  const c1 = sLevel + 90; const h = await loadWith(browser, w, theme, c1);
  try {
    const m = await geometry(h.page, fmt(c1)); const tag = m.tags.find((t) => t.v === sLevel); expect(m.cd, 'CONTROL: the countdown is on the page').not.toBeNull(); expect(tag, `CONTROL: the S $${sLevel} tag is drawn`).toBeTruthy();
    const cd = m.cd as NonNullable<typeof m.cd>; const t1 = tag as NonNullable<typeof tag>; const near = Math.abs((t1.y0 + t1.y1) / 2 - (cd.y + cd.h / 2));
    const d1 = await coverDiff(h.page, t1); say(`CDX ${theme} ${w}: S/R tag "${t1.text}" ${Math.round(t1.x0)}-${Math.round(t1.x1)} x ${Math.round(t1.y0)}-${Math.round(t1.y1)}, ${near.toFixed(0)} px from the countdown's middle; pixels the countdown changes inside the tag: ${d1.differing} => ${d1.differing > 3 ? 'COVERED' : 'whole'}`); await test.info().attach(`cdx-tag-${theme}-${w}`, { body: d1.A, contentType: 'image/png' }); if (d1.differing > 3) fails.push(`S/R tag covered (${d1.differing} px)`);
    /* the crosshair at the countdown's height, over the chart */
    const before = new Set(await h.page.evaluate(() => [...((window as unknown as { __lhqTexts?: Map<string, { text: string }> }).__lhqTexts?.keys() ?? [])]));
    const canvas = (await h.page.locator('.klc-canvas').first().boundingBox())!; const py = cd.y + cd.h / 2; await h.page.mouse.move(canvas.x + canvas.width * 0.5, py - 6); await h.page.mouse.move(canvas.x + canvas.width * 0.5, py, { steps: 4 }); await h.page.waitForTimeout(700);
    const labels = await h.page.evaluate((y) => [...((window as unknown as { __lhqTexts?: Map<string, { text: string; x0: number; x1: number; y0: number; y1: number }> }).__lhqTexts?.entries() ?? [])].filter(([, v]) => /^\d{2,3},\d{3}\.\d{2}$/.test(v.text) && Math.abs((v.y0 + v.y1) / 2 - y) < 8).map(([k, v]) => ({ k, ...v })), py);
    const fresh = labels.filter((l) => !before.has(l.k));
    say(`CDX ${theme} ${w}: crosshair at y ${Math.round(py)}: ${fresh.length} new axis label(s) at that height: ${JSON.stringify(fresh.map((l) => l.text))}`);
    expect(fresh.length, 'CONTROL: the crosshair drew a price label at the countdown height').toBeGreaterThan(0);
    const l1 = fresh[0]; const d2 = await coverDiff(h.page, l1); say(`CDX ${theme} ${w}: crosshair label "${l1.text}" pixels the countdown changes inside it: ${d2.differing} => ${d2.differing > 3 ? 'COVERED' : 'whole and on top'}`); await test.info().attach(`cdx-crosshair-${theme}-${w}`, { body: d2.A, contentType: 'image/png' }); if (d2.differing > 3) fails.push(`crosshair label covered (${d2.differing} px)`);
  } finally { await h.ctx.close().catch(() => {}); }
  /* 3: the axis price that touches the box is left out, and comes back when the price moves away (live frames) */
  const pb = await loadWith(browser, w, theme, 65_020); let v0 = 0; let ppu = 0.2;
  try { const m = await geometry(pb.page, fmt(65_020)); const u = m.priceY == null ? [] : m.ticks.filter((t) => t.y > (m.priceY as number)).sort((a, b) => a.y - b.y); if (u[0] && m.priceY != null) { v0 = u[0].v; ppu = (u[0].y - m.priceY) / Math.max(0.5, 65_020 - u[0].v); if (!(ppu > 0.02)) ppu = 0.2; } } finally { await pb.ctx.close().catch(() => {}); }
  expect(v0, 'CONTROL: an axis price under the price was read').toBeGreaterThan(0);
  const c2 = Math.round((v0 + 17 / ppu) * 100) / 100; const c3 = Math.round((c2 + 70) * 100) / 100; const lv = await loadWith(browser, w, theme, c2, true);
  try {
    const g1 = await geometry(lv.page, fmt(c2)); const has1 = g1.ticks.some((t) => t.v === v0);
    lv.push(c3); await lv.page.waitForTimeout(4_000); const g2 = await geometry(lv.page, fmt(c3)); const has2 = g2.ticks.some((t) => t.v === v0); const moved = g2.priceY != null && g1.priceY != null ? g1.priceY - g2.priceY : null;
    say(`CDX ${theme} ${w}: axis price ${fmt(v0)} with the price at ${fmt(c2)} (touching the box): ${has1 ? 'drawn' : 'left out'}; after the live price moved to ${fmt(c3)} (price tag ${moved == null ? '?' : moved.toFixed(0)} px higher): ${has2 ? 'drawn again' : 'STILL LEFT OUT'}; price tag read after the move: ${g2.priceY != null}`);
    expect(g2.priceY, 'CONTROL: the live price moved the price tag').not.toBeNull(); expect(moved ?? 0, 'CONTROL: the price tag moved up').toBeGreaterThan(5);
    if (!has2) fails.push(`axis price ${fmt(v0)} did not come back`);
  } finally { await lv.ctx.close().catch(() => {}); }
  say(`CDX ${theme} ${w}: ${fails.length} broken${fails.length ? ': ' + fails.join(' | ') : ''}`);
  expect(fails, 'S/R tag, crosshair label or axis price broken').toEqual([]);
});

/** one pixel verdict of a state: axis ink still visible in the countdown's box, an axis price cut at its edge */
async function judge(page: Page, m: Geo) {
  if (!m.cd) return { ok: false, text: 'no countdown', surviving: -1, cuts: [] as string[] };
  const cdBox = { x0: m.cd.x, x1: m.cd.x + m.cd.w, y0: m.cd.y, y1: m.cd.y + m.cd.h };
  const cuts = m.ticks.filter((t) => { const ox = Math.min(t.x1, cdBox.x1) - Math.max(t.x0, cdBox.x0), oy = Math.min(t.y1, cdBox.y1) - Math.max(t.y0, cdBox.y0); if (ox <= 0.5 || oy <= 0.5) return false; const inside = t.x0 >= cdBox.x0 - 0.5 && t.x1 <= cdBox.x1 + 0.5 && t.y0 >= cdBox.y0 - 0.5 && t.y1 <= cdBox.y1 + 0.5; return !inside; }).map((t) => t.text);
  const px = await pixels(page, m.cd);
  return { ok: px.surviving <= 3 && cuts.length === 0, text: `axis ink still visible in the box ${px.surviving} px, axis prices cut ${cuts.length}${cuts.length ? ' (' + cuts.join(', ') + ')' : ''}`, surviving: px.surviving, cuts, A: px.A };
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

/** the price (and the px-per-dollar) that put the nearest axis price 17 px under the price tag, from a base load */
async function prep(browser: import('@playwright/test').Browser, w: number, theme: 'dark' | 'light') {
  const pb = await loadWith(browser, w, theme, 65_020);
  try { const m = await geometry(pb.page, fmt(65_020)); const u = m.priceY == null ? [] : m.ticks.filter((t) => t.y > (m.priceY as number)).sort((a, b) => a.y - b.y); if (!u[0] || m.priceY == null) return null; let ppu = (u[0].y - m.priceY) / Math.max(0.5, 65_020 - u[0].v); if (!(ppu > 0.02)) ppu = 0.2; return { v0: u[0].v, ppu, c2: Math.round((u[0].v + 17 / ppu) * 100) / 100 }; } finally { await pb.ctx.close().catch(() => {}); }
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
    const m0 = await geometry(lv.page, fmt(Math.round((v0 + 44 / ppu) * 100) / 100)); const t0 = m0.ticks.find((t) => t.v === v0); expect(t0, `CONTROL: the axis price ${fmt(v0)} is drawn while the price is far above it`).toBeTruthy();
    const ty = (t0 as NonNullable<typeof t0>).y; const cv = (await lv.page.locator('.klc-canvas').first().boundingBox())!; const gx = cv.x + 30, gw = Math.min(220, cv.width * 0.45);
    const gaps: number[] = []; for (let g = 6; g <= 44; g += 2) gaps.push(g); const seq = [...gaps, ...gaps.slice().reverse()];
    const rows: Array<{ g: number; drawn: boolean; line: boolean; line2: boolean; strength: string }> = []; let shotDrawn = false, shotGone = false;
    for (const g of seq) {
      const c = Math.round((v0 + g / ppu) * 100) / 100; lv.push(c); await lv.page.waitForTimeout(900);
      const m = await geometry(lv.page, fmt(c)); const drawn = m.ticks.some((t) => t.v === v0); const gl = await gridLineAt(lv.page, gx, ty, gw); const line = gl.line > Math.max(0.12, gl.base * 1.6);
      const bx = m.cd ? Math.max(0, m.cd.x - 110) : cv.x + cv.width * 0.6; const g2 = await gridLineAt(lv.page, bx, ty, Math.min(150, w - bx - 2)); const line2 = g2.line > Math.max(0.12, g2.base * 1.6);
      rows.push({ g, drawn, line, line2, strength: `${gl.line.toFixed(2)}/${gl.base.toFixed(2)}` });
      const crop = async (name: string) => { const clip = { x: Math.max(0, cv.x), y: Math.max(0, ty - 50), width: Math.min(cv.width + 70, w - Math.max(0, cv.x)), height: 100 }; const b = await lv.page.screenshot({ clip }).catch(() => null); if (b) await test.info().attach(name, { body: b, contentType: 'image/png' }); };
      if (drawn && !shotDrawn && g >= 40) { shotDrawn = true; await crop(`grid-${w}-tick-drawn`); }
      if (!drawn && !shotGone) { shotGone = true; await crop(`grid-${w}-tick-left-out`); }
    }
    const trans = (f: (r: (typeof rows)[number]) => boolean) => rows.reduce((n, r, i) => (i > 0 && f(r) !== f(rows[i - 1]) ? n + 1 : n), 0);
    const leftOut = rows.filter((r) => !r.drawn); const lineWhileOut = leftOut.filter((r) => r.line).length;
    say(`GRID ${w}: price moved across the edge ${seq.length} times (axis price ${fmt(v0)}); sweep: ${rows.map((r) => `${r.g}:${r.drawn ? 'T' : '-'}${r.line ? 'L' : '-'}${r.line2 ? 'B' : '-'}`).join(' ')}`);
    say(`GRID ${w}: axis price left out in ${leftOut.length} of ${rows.length} updates; its grid line present in ${lineWhileOut} of those (left part of the chart), and in ${leftOut.filter((r) => r.line2).length} of those at the countdown (B); text changed state ${trans((r) => r.drawn)} times, grid line changed state ${trans((r) => r.line)} times left part, ${trans((r) => r.line2)} times at the box (a clean back-and-forth across the edge is 2 each way: 4); line strengths (line row / plain rows) ${rows.slice(0, 6).map((r) => r.strength).join(', ')} ...`);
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
    let touching = false; let m = m0; for (const g of [17, 15, 13, 11, 19, 9]) { const c = Math.round((v0 + g / ppu) * 100) / 100; lv.push(c); await lv.page.waitForTimeout(1_200); m = await geometry(lv.page, fmt(c)); if (!m.ticks.some((t) => t.v === v0)) { touching = true; break; } }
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
    const m0 = await geometry(lv.page, fmt(Math.round((v0 + 44 / ppu) * 100) / 100)); expect(m0.ticks.some((t) => t.v === v0), 'CONTROL: the axis price is drawn before').toBe(true);
    const before = await widths(); const xBefore = await axisX();
    let during: string[] = []; let xDuring: number | null = null; let blanked = false;
    for (const g of [17, 15, 13, 11, 19, 9]) { const c = Math.round((v0 + g / ppu) * 100) / 100; lv.push(c); await lv.page.waitForTimeout(1_200); const m = await geometry(lv.page, fmt(c)); if (!m.ticks.some((t) => t.v === v0)) { blanked = true; during = await widths(); xDuring = await axisX(); break; } }
    const c3 = Math.round((v0 + 44 / ppu) * 100) / 100; lv.push(c3); await lv.page.waitForTimeout(1_500); const after = await widths(); const xAfter = await axisX();
    const same = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b);
    say(`C13 ${w}: a price was ${blanked ? 'blanked' : 'NOT blanked at the gaps tried'}; canvas sizes before ${JSON.stringify(before)}; during ${JSON.stringify(during)}; after ${JSON.stringify(after)}; right edge of the axis prices before ${xBefore}, during ${xDuring}, after ${xAfter}`);
    expect(blanked, 'CONTROL: a price text was blanked at one of the gaps').toBe(true);
    expect(same(before, during) && same(before, after), 'the axis changed width').toBe(true); expect(xDuring === xBefore && xAfter === xBefore, 'the axis prices moved sideways').toBe(true);
  } finally { await lv.ctx.close().catch(() => {}); }
});
