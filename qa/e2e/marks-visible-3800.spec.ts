/* ROW 372 / #3800 (PM, 1 Jan 2027): EVERY MARK CAN BE SEEN. BTC 1h on stored Binance futures candles (qa/data/sweep3794), the session sweep picked: the Sell of 11:00Z and the Buy of 12:00Z stand on neighbouring candles at nearly the same price. The DRAWN words are read (the canvas's own fillText, not the overlay list): both words are on screen, inside the pane, and their boxes do not overlap. Then the same with no strategy, on the ribbon's own marks.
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
type W = { text: string; x0: number; x1: number; y0: number; y1: number; cl: number; ct: number; cw: number; ch: number };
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
      const ws = (await words(page)).filter((x) => x.x1 > x.cl && x.x0 < x.cl + x.cw); const uniq = [...new Map(ws.map((x) => [`${x.text}|${Math.round(x.x0)}|${Math.round(x.y0)}`, x])).values()];
      say(`${w}px ${mode}: overlay marks [${marks.slice(-8).join(', ')}]; drawn words ${uniq.length}: ${uniq.map(fmt).join(' | ')}`);
      for (let i = 0; i < uniq.length; i++) for (let j = i + 1; j < uniq.length; j++) if (overlap(uniq[i], uniq[j])) problems.push(`${w}px ${mode}: the words "${fmt(uniq[i])}" and "${fmt(uniq[j])}" overlap`);
      for (const u of uniq) if (u.x0 < -1 || u.x1 > u.cw + 1 || u.y0 < -1 || u.y1 > u.ch + 1) problems.push(`${w}px ${mode}: the word "${fmt(u)}" is outside the pane (canvas ${Math.round(u.cw)} x ${Math.round(u.ch)})`);   /* the words are in the canvas's own pixels */
      if (mode === 'session_sweep') {
        const want = ['short:11:00', 'long:12:00'].filter((k) => !marks.some((m) => m.endsWith(k))); if (want.length) problems.push(`${w}px: the overlay list lacks the marks ${want.join(', ')} on these candles`);
        /* the two marks' own drawn words: the word nearest each mark's pixel, within 60 px; both must be found and must not overlap */
        const T = (h: number) => Date.UTC(2027, 0, 1, h); const pick = (h: number, dir: string) => (s?.overlays ?? []).find((o) => o.name === 'strategyMarker' && o.extendData?.dir === dir && o.points?.[0]?.timestamp === T(h));
        const near = (o: Ov | undefined) => { const px = o?.pixels?.[0]; if (!px || px.x == null || px.y == null) return null; let best: W | null = null, bd = 1e9; for (const u of uniq) { const d = Math.hypot((u.x0 + u.x1) / 2 - px.x, (u.y0 + u.y1) / 2 - px.y); if (d < bd) { bd = d; best = u; } } return bd <= 60 ? best : null; };
        const sell = near(pick(11, 'short')), buy = near(pick(12, 'long')); say(`${w}px the Sell of 11:00 is drawn as ${sell ? fmt(sell) : 'NOT FOUND'}; the Buy of 12:00 as ${buy ? fmt(buy) : 'NOT FOUND'}`);
        if (!sell) problems.push(`${w}px: the word of the Sell of 11:00 is not drawn near its candle`); if (!buy) problems.push(`${w}px: the word of the Buy of 12:00 is not drawn near its candle`); if (sell && buy && sell === buy) problems.push(`${w}px: the two marks share one drawn word`);
      }
      await page.screenshot({ path: `${DIR}/marks3800-${w}-${mode}.png`, fullPage: false }).catch(() => undefined);
    }
  } finally { await ctx.close(); }
  expect(problems, problems.join('\n')).toEqual([]);
});
