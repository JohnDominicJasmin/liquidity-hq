/* ROW 359 (PM 1 Jan): A NOTICE ABOVE THE ALERT CHIPS. BTC 1d at 1440 dark (and 1w at 1860), the fixture account has one alert on BTC (its chip). A stand-in notice (a box, 24 px high) is put at the TOP of the chart's top-left column (data-testid="chart-topleft") so the chips stand lower; Draw Structure is pressed; the boxes of every shape name are read: none lies under the chips or the notice; then the notice is taken away (the chips slide up with their size unchanged) and after a moment no name lies under the chips. Control: the same on the head before the fix must be red. Prints "[NOTICE359] ..." lines. Dispatch-only. */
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

const snapRec = (page: Page) => page.evaluate(() => { const d = (window as unknown as { __ds: { texts: Map<string, unknown>; lines: Map<string, unknown> } }).__ds; return { texts: [...d.texts.values()], lines: [...d.lines.values()] }; }) as Promise<{ texts: Rt[]; lines: Rl[] }>;
const sayN = (x: string) => console.log(`[NOTICE359] ${x}`);
const overlapB = (a: { x0: number; x1: number; y0: number; y1: number }, b: { x0: number; x1: number; y0: number; y1: number }) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) >= 2 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) >= 2;
for (const [coin, sym, tf, w, h] of [['btc', 'BTCUSDT', '1d', 1440, 900], ['btc', 'BTCUSDT', '1w', 1860, 1007]] as const) test(`NOTICE ${coin} ${tf} ${w}: a notice above the chips comes and goes around the read; no name under a chip or the notice`, async ({ browser }) => {
  const problems: string[] = [];
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  await ctx.addInitScript(recInit);
  const page = await ctx.newPage(); await install(page, sym, tf);
  try {
    await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(7000);
    const tfBtn = page.getByRole('button', { name: new RegExp(`^${tf}$`) }).first(); await tfBtn.click({ timeout: 10_000 }); await page.waitForTimeout(7000);
    const col = page.locator('[data-testid="chart-topleft"]').first(); const colThere = await col.count();
    sayN(`${tf} ${w}: the top-left column is in the page: ${colThere}`); if (!colThere) problems.push('the chart top-left column (data-testid chart-topleft) is not on the page (case not reached)');
    const boxes = async () => page.evaluate(() => { const one = (e: Element) => { const r = (e as HTMLElement).getBoundingClientRect(); return { t: (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40), x0: r.left, x1: r.right, y0: r.top, y1: r.bottom }; }; const chips = [...document.querySelectorAll('[data-testid="chart-alert-chips"] *')].filter((e) => e.children.length === 0 && /E2E fixture/.test(e.textContent ?? '')).map(one); const notice = [...document.querySelectorAll('[data-qa-notice]')].map(one); return { chips, notice }; });
    /* 1. the notice comes, then the read */
    await col.evaluate((el) => { const n = document.createElement('div'); n.setAttribute('data-qa-notice', '1'); n.textContent = 'QA stand-in notice above the chips'; n.style.cssText = 'display:block;height:24px;padding:0 8px;background:#442;color:#fff;font-size:12px;line-height:24px;pointer-events:none;'; el.insertBefore(n, el.firstChild); }); await page.waitForTimeout(1500);
    let btn = page.locator('.klc-draw-btn').first(); await btn.click({ timeout: 10_000 }); await page.waitForResponse((rs) => new URL(rs.url()).pathname === '/api/draw-structure', { timeout: 40_000 }).catch(() => undefined); await page.waitForTimeout(3000); await page.keyboard.press('Escape'); await page.waitForTimeout(1500);
    const check = async (label: string) => {
      const b = await boxes(); const rec = await snapRec(page); const names = rec.texts.filter((t) => /^(Ascending|Descending|Symmetrical|Double|Head|Inverse|Bullish|Bearish|Rising|Falling|Trend|Horizontal|Flag|Pennant|Rectangle)/.test(t.text) && !/^(Entry|Stop|Target) /.test(t.text));
      const under: string[] = []; for (const n of names) { const nb = { x0: n.cl + n.x0, x1: n.cl + n.x1, y0: n.ct + n.y0, y1: n.ct + n.y1 }; for (const c of [...b.chips, ...b.notice]) if (overlapB(nb, c)) under.push(`"${n.text}" lies under "${c.t}"`); }
      sayN(`${tf} ${w} ${label}: chips ${JSON.stringify(b.chips.map((c) => [Math.round(c.x0), Math.round(c.y0), Math.round(c.x1), Math.round(c.y1)]))}; notice ${JSON.stringify(b.notice.map((c) => [Math.round(c.y0), Math.round(c.y1)]))}; names ${JSON.stringify(names.map((n) => [n.text, Math.round(n.cl + n.x0), Math.round(n.ct + n.y0)]))}; under: ${under.length ? under.join('; ') : 'none'}`);
      if (b.chips.length === 0) problems.push(`${tf} ${w} ${label}: the alert chip was not found (case not reached)`); if (names.length === 0) problems.push(`${tf} ${w} ${label}: no shape name painted (case not reached)`);
      for (const u of under) problems.push(`${tf} ${w} ${label}: ${u}`);
      return names.length;
    };
    await test.info().attach(`notice-${tf}-${w}-with`, { body: await page.screenshot(), contentType: 'image/png' });
    await check('notice present');
    /* 2. the notice goes: the chips slide up, their size unchanged */
    await page.evaluate(() => { document.querySelectorAll('[data-qa-notice]').forEach((n) => n.remove()); }); await page.waitForTimeout(2500);
    await test.info().attach(`notice-${tf}-${w}-gone`, { body: await page.screenshot(), contentType: 'image/png' });
    await check('notice gone');
    expect(problems, problems.join('\n')).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});
