/* ROW 359 (PM, 1 Jan 2027): the pictures of Draw Structure on the built chart. Runner build of feature/draw-structure-more-patterns, Pro fixture account A, the chart's klines routed to the RECORDED candles (row359-recorded-candles.json, moved so the last recorded candle is the last closed one), the real /api/draw-structure route (no AI call), the real finder. Nothing written.
 * Cells: BTC 1d, ETH 1d, SOL 1d, PEPE 1d, BTC 4h, BTC 1w; each at 1860x1007, 1440x900 and 390x844, dark and light. Per cell: Draw Structure pressed, the answer read (shapes, names, tooFew), a picture with the menu open and one after Escape (shapes stay).
 * Prints "[DS359] ..." lines with the answer; attaches the pictures. Dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const say = (s: string) => console.log(`[DS359] ${s}`);
type Rt = { text: string; x0: number; x1: number; y0: number; y1: number; fill: string; ga: number; cl: number; ct: number; cw: number };
type Rl = { x0: number; x1: number; y: number; color: string; dash: boolean; ga: number; cl: number; ct: number };
/* the drawn-text and line recorder (after qa/e2e/_textRecorder.ts, with fill colour, global alpha and the dashed horizontal strokes); wiped per canvas when the canvas is cleared or resized */
const recInit = () => {
  try {
    const w = window as unknown as { __ds: { texts: Map<string, unknown>; lines: Map<string, unknown> } }; w.__ds = { texts: new Map(), lines: new Map() };
    const proto = CanvasRenderingContext2D.prototype as CanvasRenderingContext2D & { __segs?: number[][]; __cur?: number[] }; let cid = 0;
    const cidOf = (c: HTMLCanvasElement & { __cid?: number }) => { if (!c.__cid) c.__cid = ++cid; return c.__cid; };
    const wipe = (c: HTMLCanvasElement & { __cid?: number }) => { const id = c.__cid; if (!id) return; for (const m of [w.__ds.texts, w.__ds.lines]) for (const k of [...m.keys()]) if (k.startsWith(id + '|')) m.delete(k); };
    for (const dim of ['width', 'height'] as const) { const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, dim); if (d?.set) { const set = d.set; Object.defineProperty(HTMLCanvasElement.prototype, dim, { ...d, set(this: HTMLCanvasElement, v: number) { try { wipe(this); } catch { /* ignore */ } set.call(this, v); } }); } }
    const clr = proto.clearRect; proto.clearRect = function (this: CanvasRenderingContext2D, x: number, y: number, wd: number, ht: number) { try { const cv = this.canvas; if (wd >= cv.width * 0.9 && ht >= cv.height * 0.9) wipe(cv); } catch { /* ignore */ } return clr.call(this, x, y, wd, ht); };
    const ft = proto.fillText;
    proto.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, ...rest: unknown[]) {
      try {
        if (typeof text === 'string' && text.length > 1) {
          const m = this.measureText(text); const fm = /(\d+(?:\.\d+)?)px/.exec(this.font); const h = fm ? parseFloat(fm[1]) : 12; const tr = this.getTransform(); const dpr = window.devicePixelRatio || 1;
          const X = (v: number) => (tr.a * v + tr.e) / dpr, Y = (v: number) => (tr.d * v + tr.f) / dpr; const cv = this.canvas; const r = cv.getBoundingClientRect(); const al = this.textAlign, bl = this.textBaseline;
          const xx = al === 'right' || al === 'end' ? x - m.width : al === 'center' ? x - m.width / 2 : x; const yy = bl === 'top' || bl === 'hanging' ? y : bl === 'middle' ? y - h / 2 : bl === 'bottom' ? y - h : y - h * 0.8;
          const rec = { text, x0: X(xx), x1: X(xx + m.width), y0: Y(yy), y1: Y(yy + h), fill: String(this.fillStyle), ga: this.globalAlpha, cl: r.left, ct: r.top, cw: r.width };
          w.__ds.texts.set(`${cidOf(cv)}|t|${text}|${Math.round(rec.x0)}|${Math.round(rec.y0)}`, rec);
        }
      } catch { /* never break the page */ }
      return (ft as (...a: unknown[]) => void).call(this, text, x, y, ...rest);
    } as typeof proto.fillText;
    const bp = proto.beginPath; proto.beginPath = function (this: typeof proto) { this.__segs = []; this.__cur = undefined; return bp.call(this); };
    const mv = proto.moveTo; proto.moveTo = function (this: typeof proto, x: number, y: number) { this.__cur = [x, y]; return mv.call(this, x, y); };
    const lt = proto.lineTo; proto.lineTo = function (this: typeof proto, x: number, y: number) { if (this.__cur) (this.__segs ??= []).push([this.__cur[0], this.__cur[1], x, y]); this.__cur = [x, y]; return lt.call(this, x, y); };
    const st = proto.stroke; proto.stroke = function (this: typeof proto, ...a: unknown[]) {
      try {
        const tr = this.getTransform(); const dpr = window.devicePixelRatio || 1; const cv = this.canvas; const r = cv.getBoundingClientRect(); const dash = this.getLineDash().length > 0;
        for (const s of this.__segs ?? []) { if (Math.abs(s[1] - s[3]) < 0.6 && Math.abs(s[0] - s[2]) >= 6) { const a0 = (tr.a * s[0] + tr.e) / dpr, a1 = (tr.a * s[2] + tr.e) / dpr, yy = (tr.d * s[1] + tr.f) / dpr; const rec = { x0: Math.min(a0, a1), x1: Math.max(a0, a1), y: yy, color: String(this.strokeStyle), dash, ga: this.globalAlpha, cl: r.left, ct: r.top }; w.__ds.lines.set(`${cidOf(cv)}|l|${Math.round(rec.x0)}|${Math.round(yy)}|${Math.round(rec.x1)}|${rec.color}`, rec); } }
      } catch { /* ignore */ }
      return (st as (...a: unknown[]) => void).call(this, ...a);
    } as typeof proto.stroke;
  } catch { /* no canvas */ }
};
/** [r, g, b, a] of any CSS colour, read by painting it */
const rgbaOf = (css: string): [number, number, number, number] => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d')!; x.clearRect(0, 0, 1, 1); x.fillStyle = css; x.fillRect(0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
/** the chart's pixel column of a timestamp, fitted on every overlay point that has both (pane pixels; the offset is the canvas's own left) */
const fitX = () => {
  const seam = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { candles: Array<{ timestamp: number }>; overlays: Array<{ points: Array<{ timestamp?: number }>; pixels: Array<{ x: number | null }> }> } | null } }).__LHQ_QA_CHART__?.get(); if (!seam) return null;
  const pts: Array<[number, number]> = []; for (const o of seam.overlays) o.points.forEach((p, i) => { const px = o.pixels[i]?.x; if (typeof p?.timestamp === 'number' && typeof px === 'number') pts.push([p.timestamp, px]); });
  const ts = [...new Set(pts.map((p) => p[0]))]; if (ts.length < 2) return null;
  const n = pts.length, sx = pts.reduce((a, p) => a + p[0], 0), sy = pts.reduce((a, p) => a + p[1], 0), sxx = pts.reduce((a, p) => a + p[0] * p[0], 0), sxy = pts.reduce((a, p) => a + p[0] * p[1], 0);
  const b = (n * sxy - sx * sy) / (n * sxx - sx * sx), a = (sy - b * sx) / n; const last = seam.candles[seam.candles.length - 1].timestamp;
  return { b, a, xLast: a + b * last, lastTs: last };
};

type Cndl = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
const REC = (JSON.parse(readFileSync('qa/data/row359-recorded-candles.json', 'utf8')) as { candles: Record<string, Record<string, Cndl[]>> }).candles;
const TFMS: Record<string, number> = { '4h': 14_400_000, '1d': 86_400_000, '1w': 604_800_000 };
const TF_OF: Record<string, string> = { '4h': '4h', '240': '4h', '1d': '1d', D: '1d', '1w': '1w', W: '1w' };

function moved(sym: string, tf: string, factor: number): Cndl[] {
  const a = REC[sym][tf]; const ms = TFMS[tf]; const last = a[a.length - 1].timestamp; const k = Math.floor((Date.now() - last) / ms); const shift = Math.max(0, k - 1) * ms;
  return a.map((c) => ({ timestamp: c.timestamp + shift, open: c.open * factor, high: c.high * factor, low: c.low * factor, close: c.close * factor, volume: c.volume }));
}
async function install(page: Page, sym: string, tf: string) {
  const lastClose = moved(sym, tf, 1)[moved(sym, tf, 1).length - 1].close;
  await installSyntheticSocket(page, { priceOverride: (s) => (s.replace(/^1000/, '') === sym ? String(s.startsWith('1000') ? lastClose * 1000 : lastClose) : undefined) });
  const asked: string[] = [];
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const reqSym = q.get('symbol') ?? ''; const itv = TF_OF[q.get('interval') ?? ''];
    if (reqSym.replace(/^1000/, '') !== sym || !itv) return r.fallback();
    asked.push(`${reqSym} ${q.get('interval')} ${q.get('source') ?? ''}`);
    const factor = reqSym.startsWith('1000') ? 1000 : 1; const all = moved(sym, itv, factor); const end = q.get('end') ? Number(q.get('end')) : Infinity;
    const slice = all.filter((c) => c.timestamp <= end).slice(-Number(q.get('limit') ?? 1000)); const ms = TFMS[itv];
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: reqSym, list: slice.slice().reverse().map((c) => [String(c.timestamp), String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume), '1000']) } }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice.map((c) => [c.timestamp, String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume), c.timestamp + ms - 1])) });
  });
  return asked;
}
const CELLS: Array<[string, string, string]> = [['btc', 'BTCUSDT', '1d'], ['eth', 'ETHUSDT', '1d'], ['sol', 'SOLUSDT', '1d'], ['pepe', 'PEPEUSDT', '1d'], ['btc', 'BTCUSDT', '4h'], ['btc', 'BTCUSDT', '1w']];
const overlap = (a: { x0: number; x1: number; y0: number; y1: number }, b: { x0: number; x1: number; y0: number; y1: number }) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) >= 2 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) >= 2;
const snapRec = (page: Page) => page.evaluate(() => { const d = (window as unknown as { __ds: { texts: Map<string, unknown>; lines: Map<string, unknown> } }).__ds; return { texts: [...d.texts.values()], lines: [...d.lines.values()] }; }) as Promise<{ texts: Rt[]; lines: Rl[] }>;
for (const [coin, sym, tf] of CELLS) test(`DS ${coin} ${tf}: Draw Structure on the recorded candles, 3 sizes, dark and light, measured`, async ({ browser }) => {
  const problems: string[] = [];
  for (const [w, h] of [[1860, 1007], [1440, 900], [390, 844]] as const) for (const theme of ['dark', 'light'] as const) {
    const tag = `${coin}-${tf}-${w}-${theme}`;
    const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    await ctx.addInitScript(recInit);
    const page = await ctx.newPage(); const asked = await install(page, sym, tf);
    let answer: { shapes?: Array<Record<string, unknown>>; tooFew?: boolean; error?: string } | null = null; let status = 0; let sentCandles = 0;
    page.on('request', (rq) => { if (new URL(rq.url()).pathname === '/api/draw-structure' && rq.method() === 'POST') { try { sentCandles = (JSON.parse(rq.postData() ?? '{}') as { candles?: unknown[] }).candles?.length ?? 0; } catch { /* ignore */ } } });
    page.on('response', async (rs) => { if (new URL(rs.url()).pathname === '/api/draw-structure') { status = rs.status(); answer = await rs.json().catch(() => null); } });
    try {
      await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(7000);
      const tfBtn = page.getByRole('button', { name: new RegExp(`^${tf}$`) }).first(); if (await tfBtn.count()) { await tfBtn.click({ timeout: 10_000 }); } else { await page.locator('.klc-tf-btn', { hasText: new RegExp(`^${tf}$`) }).first().click({ timeout: 10_000 }); }   /* no swallow: a timeframe that was not selected makes every number below about another chart */
      await page.waitForTimeout(7000);
      const activeTf = (await page.locator('.klc-tf-btn.on').allInnerTexts()).join(',');
      if (!activeTf.split(',').includes(tf)) problems.push(`${tag}: the chart is on [${activeTf}], not ${tf}`);
      const fitBefore = await page.evaluate(fitX);
      let btn = page.locator('.klc-draw-btn').first();
      if (w <= 640 || !(await btn.count())) { const more = page.locator('.klc-layers-btn').first(); if (await more.isVisible().catch(() => false)) { await more.click({ timeout: 8_000 }); await page.waitForTimeout(800); } btn = page.getByRole('button', { name: /Draw Structure/i }).first(); }
      if (!(await btn.count())) { say(`${tag}: no Draw Structure button`); problems.push(`${tag}: no Draw Structure button`); continue; }
      await btn.scrollIntoViewIfNeeded({ timeout: 10_000 }).catch(() => undefined); await btn.click({ timeout: 10_000 });
      await page.waitForResponse((rs) => new URL(rs.url()).pathname === '/api/draw-structure', { timeout: 40_000 }).catch(() => undefined); await page.waitForTimeout(2500);
      const a = answer as { shapes?: Array<Record<string, unknown>>; tooFew?: boolean; error?: string } | null; const names = (a?.shapes ?? []).map((s) => String(s.kind ?? '?'));
      const menuItems = await page.locator('.klc-draw-item').allInnerTexts().then((t) => t.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean));
      say(`${tag}: active tf [${activeTf}]; klines ${[...new Set(asked)].join(' / ')}; status ${status}; candles sent ${sentCandles}; shapes ${names.length} [${names.join(', ')}]; menu ${JSON.stringify(menuItems)}`);
      await test.info().attach(`ds359-${tag}-menu`, { body: await page.screenshot(), contentType: 'image/png' });
      await page.keyboard.press('Escape'); await page.waitForTimeout(1200);
      await test.info().attach(`ds359-${tag}-shapes`, { body: await page.screenshot(), contentType: 'image/png' });
      /* ── the measured part ── */
      const rec = await snapRec(page); const fit = await page.evaluate(fitX);
      const lw = rec.texts.filter((t) => /^(Entry|Stop|Target) /.test(t.text)); const cl = lw[0]?.cl ?? 0;
      /* NO SHAPE NAME UNDER THE PRICE-ALERT CHIPS at the chart's top left: the fixture account has an alert on BTC, so chips must exist (case reached); the control is this spec on the head before the fix */
      const chips = await page.getByText(/E2E fixture|\$4200/).evaluateAll((els) => els.map((e) => { const r = (e as HTMLElement).getBoundingClientRect(); return { x0: r.left, x1: r.right, y0: r.top, y1: r.bottom, t: (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 50), n: e.children.length }; }).filter((b) => b.x1 - b.x0 > 20 && b.y1 - b.y0 > 8 && b.n === 0));
      const nameTexts = rec.texts.filter((t) => menuItems.some((m) => m === t.text));
      const under: string[] = []; for (const n of nameTexts) for (const c of chips) if (overlap({ x0: n.cl + n.x0, x1: n.cl + n.x1, y0: n.ct + n.y0, y1: n.ct + n.y1 }, c)) under.push(`"${n.text}" lies under the chip "${c.t}"`);
      const nb = (t: Rt) => ({ x0: t.cl + t.x0, x1: t.cl + t.x1, y0: t.ct + t.y0, y1: t.ct + t.y1 });
      const nameBoxes = nameTexts.map((n) => ({ text: n.text, ...nb(n) })).sort((a, b) => a.text.localeCompare(b.text));
      say(`${tag}: NAMEBOXES ${JSON.stringify(nameBoxes.map((b) => [b.text, Math.round(b.x0), Math.round(b.y0), Math.round(b.x1), Math.round(b.y1)]))}`);
      const clash: string[] = []; for (let i = 0; i < nameBoxes.length; i++) { for (let j = i + 1; j < nameBoxes.length; j++) if (overlap(nameBoxes[i], nameBoxes[j])) clash.push(`"${nameBoxes[i].text}" lies on "${nameBoxes[j].text}"`); for (const w2 of lw) if (overlap(nameBoxes[i], nb(w2))) clash.push(`"${nameBoxes[i].text}" lies on the level word "${w2.text}"`); }
      if (clash.length) { say(`${tag}: MEASURED name clashes: ${clash.join('; ')}`); for (const m of clash) problems.push(`${tag}: ${m}`); }
      say(`${tag}: MEASURED alert chips ${chips.length} [${chips.map((c) => c.t).join(' | ')}]; shape names painted ${nameTexts.length}; under a chip: ${under.length ? under.join('; ') : 'none'}`); for (const m of under) problems.push(`${tag}: ${m}`); if (coin === 'btc' && chips.length === 0) problems.push(`${tag}: the fixture alert chip was not found on the page (case not reached)`);
      if (lw.length === 0) { say(`${tag}: MEASURED: no level word on this read (no level set), geometry cells skipped`); }
      else {
        const box = (t: Rt) => ({ x0: t.cl + t.x0 - cl, x1: t.cl + t.x1 - cl, y0: t.ct + t.y0, y1: t.ct + t.y1 });
        const lb = lw.map((t) => ({ t, b: box(t) }));
        const others = rec.texts.filter((t) => !/^(Entry|Stop|Target) /.test(t.text)).map((t) => ({ t, b: box(t) }));
        const hit: string[] = [];
        for (const x of lb) for (const o of others) if (overlap(x.b, o.b)) hit.push(`"${x.t.text}" meets "${o.t.text}"`);
        for (let i = 0; i < lb.length; i++) for (let j = i + 1; j < lb.length; j++) if (overlap(lb[i].b, lb[j].b)) hit.push(`"${lb[i].t.text}" meets "${lb[j].t.text}"`);
        /* no other line (gamma flip, max pain, the options line, S/R lines) crosses a level word */
        /* the options lines are the ones at the height of the gamma-flip / max-pain tag; an S/R line passing behind a word is not counted (the tag steps off, the line stays) */
        const gexY = rec.texts.filter((t) => /FLIP|MAX PAIN/i.test(t.text)).map((t) => t.ct + (t.y0 + t.y1) / 2);
        const passing: string[] = [];
        for (const x of lb) for (const l of rec.lines) { const ly = l.ct + l.y; if (ly > x.b.y0 + 2 && ly < x.b.y1 - 2 && l.cl + l.x1 > x.b.x0 + cl + 2 && l.cl + l.x0 < x.b.x1 + cl - 2) { const isGex = gexY.some((g) => Math.abs(g - ly) <= 4); (isGex ? hit : passing).push(`${isGex ? 'the options line' : 'a line'} (${l.dash ? 'dashed' : 'solid'}, ${Math.round(l.cl + l.x0)} to ${Math.round(l.cl + l.x1)}, ${l.color}) crosses "${x.t.text}"`); } }
        if (passing.length) say(`${tag}: note, lines that pass behind a level word (allowed): ${passing.slice(0, 3).join('; ')}`);
        const room = fit ? { xLast: fit.xLast, spacing: fit.b * (tf === '1d' ? 86_400_000 : tf === '4h' ? 14_400_000 : 604_800_000) } : null;
        /* a level dash: dashed, at the height of a level word, and one that BEGINS in the last bars (a dashed line that runs in from the left edge is an S/R line, not a level) */
        const dashes = rec.lines.filter((l) => l.dash && lw.some((t) => Math.abs((t.ct + (t.y0 + t.y1) / 2) - (l.ct + l.y)) <= 9) && (room ? l.cl + l.x0 >= cl + room.xLast - 3 * Math.abs(room.spacing) : true));
        const edge = room ? cl + room.xLast + 0.3 * room.spacing : null;
        const left: string[] = [];
        if (edge != null) { for (const x of lb) if (x.b.x0 < edge - 1) left.push(`"${x.t.text}" starts at ${Math.round(x.b.x0)} left of ${Math.round(edge)}`); for (const d of dashes) if (d.cl + d.x0 < edge - 1) left.push(`a level dash starts at ${Math.round(d.cl + d.x0)} left of ${Math.round(edge)}`); }
        const col = await page.evaluate(([cs, fn]) => { const f = new Function('css', `return (${fn})(css)`) as (c: string) => [number, number, number, number]; return cs.map((c) => f(c)); }, [lw.map((t) => t.fill), rgbaOf.toString()] as [string[], string]);
        const entryI = lw.findIndex((t) => /^Entry/.test(t.text)), stopI = lw.findIndex((t) => /^Stop/.test(t.text));
        const colourMsg: string[] = [];
        const hue = (r: number, g: number, b: number) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx === mn) return -1; const d = mx - mn; const hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (hh * 60 + 360) % 360; };
        if (entryI >= 0) { const [r, g, b] = col[entryI]; const hu = hue(r, g, b); if (!(hu >= 200 && hu <= 250)) colourMsg.push(`Entry is not blue (${[r, g, b].join(',')}, hue ${Math.round(hu)})`); }
        if (stopI >= 0) { const [r, g, b] = col[stopI]; const hu = hue(r, g, b); if (!(hu >= 30 && hu <= 55)) colourMsg.push(`Stop is not amber (${[r, g, b].join(',')}, hue ${Math.round(hu)})`); }
        if (entryI >= 0 && stopI >= 0 && JSON.stringify(col[entryI].slice(0, 3)) === JSON.stringify(col[stopI].slice(0, 3))) colourMsg.push('Entry and Stop have the same colour');
        say(`${tag}: MEASURED level words ${lw.length} [${lw.map((t) => t.text).join(' | ')}]; dashes ${dashes.length}; last candle x ${room ? Math.round(cl + room.xLast) : 'n/a'} spacing ${room ? room.spacing.toFixed(1) : 'n/a'}; meets: ${hit.length ? hit.join('; ') : 'none'}; left of the last candle: ${left.length ? left.join('; ') : 'none'}; colours ${JSON.stringify(col.map((c) => c.map((v) => Math.round(v * 100) / 100)))}; ${colourMsg.join('; ') || 'Entry blue, Stop amber'}`);
        for (const m of hit) problems.push(`${tag}: ${m}`); for (const m of left) problems.push(`${tag}: ${m}`); for (const m of colourMsg) problems.push(`${tag}: ${m}`);
        if (dashes.length === 0) say(`${tag}: note, no level dash was recognised beside the level words (the dash rule of this spec is a note)`);
        /* finished shapes are paler than current ones: the alpha of the chip text */
        const fin = rec.texts.filter((t) => /, finished$/.test(t.text)); const cur = rec.texts.filter((t) => menuItems.some((m) => m === t.text) && !/, finished$/.test(t.text));
        if (fin.length && cur.length) { const af = await page.evaluate(([cs, fn]) => { const f = new Function('css', `return (${fn})(css)`) as (c: string) => [number, number, number, number]; return cs.map((c) => f(c)); }, [[fin[0].fill, cur[0].fill], rgbaOf.toString()] as [string[], string]); const ef = af[0][3] * fin[0].ga, ec = af[1][3] * cur[0].ga; say(`${tag}: MEASURED alpha finished "${fin[0].text}" ${ef.toFixed(2)} vs current "${cur[0].text}" ${ec.toFixed(2)}`); if (!(ef < ec)) problems.push(`${tag}: a finished shape is not paler than a current one (${ef.toFixed(2)} vs ${ec.toFixed(2)})`); }
        if (w <= 640 && fit) { const share = fit.xLast / (lb[0].t.cw - 60); say(`${tag}: MEASURED candles keep ${(share * 100).toFixed(0)} % of the plot width`); if (share < 0.55) problems.push(`${tag}: the candles keep only ${(share * 100).toFixed(0)} % of the plot width at ${w} px`); }
        /* Clear gives the room back; a scroll after the read is not undone by Clear */
        if (theme === 'dark' && (w === 1440 || w === 390)) { await page.mouse.move(w / 2, h / 2.6); await page.mouse.down(); await page.mouse.move(w / 2 - 160, h / 2.6, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(1200); }
        const fitMoved = await page.evaluate(fitX);
        if (!(await page.locator('.klc-draw-menu').isVisible().catch(() => false))) { await btn.click({ timeout: 8_000 }).catch(() => undefined); await page.waitForTimeout(800); }
        /* the visible Clear (at 390 the menu is in the page twice: the desktop toolbar's copy is hidden), pressed without a swallow */
        if (w <= 640) { const more = page.locator('.klc-layers-btn').first(); if (!(await page.locator('.klc-draw-clear:visible').count()) && (await more.isVisible().catch(() => false))) { await more.click({ timeout: 8_000 }); await page.waitForTimeout(800); } if (!(await page.locator('.klc-draw-clear:visible').count())) { await page.getByRole('button', { name: /Draw Structure/i }).first().click({ timeout: 8_000 }); await page.waitForTimeout(800); } }
        await page.locator('.klc-draw-clear:visible').first().click({ timeout: 8_000 }); await page.waitForTimeout(1500);
        const after = await snapRec(page); const still = after.texts.filter((t) => /^(Entry|Stop|Target) /.test(t.text) || menuItems.some((m) => m === t.text));
        say(`${tag}: MEASURED after Clear: level words and shape names still painted: ${still.length}`); if (still.length) problems.push(`${tag}: Clear was pressed but ${still.length} level word(s) or shape name(s) are still painted (${still.slice(0, 3).map((t) => t.text).join(' | ')})`);
        const fitAfter = await page.evaluate(fitX);
        const ref = theme === 'dark' && (w === 1440 || w === 390) ? fitMoved : fitBefore;
        if (ref && fitAfter) { const dx = Math.abs(fitAfter.xLast - ref.xLast), db = Math.abs(fitAfter.b - ref.b) / Math.abs(ref.b || 1); say(`${tag}: MEASURED after Clear: last candle x ${fitAfter.xLast.toFixed(1)} vs ${theme === 'dark' && (w === 1440 || w === 390) ? 'after the scroll' : 'before the read'} ${ref.xLast.toFixed(1)} (${dx.toFixed(1)} px), spacing change ${(db * 100).toFixed(1)} %`); if (dx > 2.5 || db > 0.01) problems.push(`${tag}: after Clear the chart is not where it was (${dx.toFixed(1)} px, spacing ${(db * 100).toFixed(1)} %)`); } else say(`${tag}: after Clear no fit (before ${!!ref}, after ${!!fitAfter})`);
      }
    } finally { await ctx.close().catch(() => {}); }
  }
  expect(problems, problems.join('\n')).toEqual([]);
});
