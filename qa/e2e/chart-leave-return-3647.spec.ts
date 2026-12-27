/* #3647 (row 159): after leaving the chart and coming back, the labels keep apart and show the open coin's currency. The overlays are registered ONCE per page load, so a client-side visit that leaves /arena and returns (the app's own navigation, no reload) must draw the SECOND chart with the second chart's own data.
 *   V1 BTC first, then a HK coin (hk0700, Binance only, HKD): the S/R tags on the return say "HK$"; then back to BTC: "$"   (and the other way round, HK coin first)
 *   V2 leave and return twice: the same
 *   V3 after the return no two price tags overlap on the screen (every canvas text is recorded with its glyph box), at 1280 and 390
 * The candles are served by page routes (BTC: the recorded 1h fixture; hk0700: a generated 1h series around 400), the sockets are closed, nothing is bought or written. The leaving and returning is the app's own client navigation (window.next.router.push), never a reload. Prints "[RET3647] ..." lines; local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, setLayer, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { overlapProblems, type Drawn } from './_labelOverlap';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
const say = (s: string) => console.log(`[RET3647] ${s}`);
type Row = [number, string, string, string, string, string, number];
const REC: Row[] = JSON.parse(readFileSync('qa/fixtures/btc-klines-2026-12-25/btcusdt-1h.json', 'utf8')) as Row[];
const TF = 3_600_000; const periodStart = () => Math.floor(Date.now() / TF) * TF;
const init = () => { 
  /* WHERE EACH TEXT IS REALLY DRAWN (PM, 26 Dec: check O compared estimated anchors; the app spreads the labels apart when it draws them): every canvas fillText is recorded with its GLYPH box (measureText ascent, descent, left, right), in CSS pixels.
   * Key = canvas + text + place, so two tags with the same text at different heights are both kept. A clearRect forgets the entries of that canvas it crosses (a whole-canvas clear forgets all of them), so what is left is what is on the screen now. */
  try { const w = window as unknown as { __lhqTexts?: Map<string, { text: string; x0: number; x1: number; y0: number; y1: number }> }; w.__lhqTexts = new Map(); const proto = CanvasRenderingContext2D.prototype; const orig = proto.fillText; const origClear = proto.clearRect; let cid = 0;
    const cidOf = (c: HTMLCanvasElement & { __cid?: number }) => { if (!c.__cid) c.__cid = ++cid; return c.__cid; };
    /* SETTING A CANVAS'S width OR height WIPES IT WITHOUT A clearRect (PM, 26 Dec: the chart changed its height and the old drawing of "S $65,867" stayed in the record next to the new one): wipe that canvas's entries there too */
    for (const dim of ['width', 'height'] as const) { const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, dim); if (d?.set) { const set = d.set; Object.defineProperty(HTMLCanvasElement.prototype, dim, { ...d, set(this: HTMLCanvasElement & { __cid?: number }, v: number) { try { if (this.__cid) for (const k of [...w.__lhqTexts!.keys()]) if (k.startsWith(`${this.__cid}|`)) w.__lhqTexts!.delete(k); } catch { /* never break the page */ } return set.call(this, v); } }); } }
    proto.clearRect = function (this: CanvasRenderingContext2D, x: number, y: number, wd: number, ht: number) { try { const cv = this.canvas as HTMLCanvasElement & { __cid?: number }; if (cv.__cid) { const tr = this.getTransform(); const dpr = window.devicePixelRatio || 1; const cx0 = (tr.a * x + tr.e) / dpr, cx1 = (tr.a * (x + wd) + tr.e) / dpr, cy0 = (tr.d * y + tr.f) / dpr, cy1 = (tr.d * (y + ht) + tr.f) / dpr; for (const [k, v] of [...w.__lhqTexts!.entries()]) if (k.startsWith(`${cv.__cid}|`) && v.x0 < cx1 && v.x1 > cx0 && v.y0 < cy1 && v.y1 > cy0) w.__lhqTexts!.delete(k); } } catch { /* never break the page */ } return origClear.call(this, x, y, wd, ht); } as typeof proto.clearRect;
    proto.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, ...rest: unknown[]) {
      try { if (typeof text === 'string' && text.length > 1) { const m = this.measureText(text); const fm = /(\d+(?:\.\d+)?)px/.exec(this.font); const h = fm ? parseFloat(fm[1]) : 12; const asc = Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent : h * 0.8, desc = Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent : h * 0.2; const lft = Number.isFinite(m.actualBoundingBoxLeft) ? m.actualBoundingBoxLeft : 0, rgt = Number.isFinite(m.actualBoundingBoxRight) ? m.actualBoundingBoxRight : m.width;
        const tr = this.getTransform(); const dpr = window.devicePixelRatio || 1; const X = (v: number) => (tr.a * v + tr.e) / dpr, Y = (v: number) => (tr.d * v + tr.f) / dpr; const cv = this.canvas as HTMLCanvasElement & { __cid?: number }; const rec = { text, x0: X(x - lft), x1: X(x + rgt), y0: Y(y - asc), y1: Y(y + desc) };
        w.__lhqTexts!.set(`${cidOf(cv)}|${text}|${Math.round(rec.x0)}|${Math.round(rec.y0)}`, rec); if (w.__lhqTexts!.size > 3000) w.__lhqTexts!.clear(); } } catch { /* never break the page */ }
      return (orig as (...a: unknown[]) => void).call(this, text, x, y, ...rest);
    } as typeof proto.fillText; } catch { /* no canvas */ } try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };

const hkRows = (end: number): Row[] => Array.from({ length: 300 }, (_, i) => { const t = end - (299 - i) * TF; const w = 400 + 12 * Math.sin(i / 5) + 5 * Math.sin(i / 1.7); return [t, String(w), String(w + 3), String(w - 3), String(w + 1), '1000', t + TF - 1]; });
const btcRows = (end: number): Row[] => { const sh = end - REC[REC.length - 1][0]; return REC.map((r) => [r[0] + sh, r[1], r[2], r[3], r[4], r[5], r[6]] as Row); };
const tagsOf = (page: Page) => page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, { text: string; x0: number; x1: number; y0: number; y1: number }> }).__lhqTexts; return m ? [...m.values()] : []; }) as Promise<Drawn[]>;
const isPriceTag = (t: string) => /^[RS]\s?(HK)?\$\d/.test(t);
const push = (page: Page, url: string) => page.evaluate((u) => { const r = (window as unknown as { next?: { router?: { push: (x: string) => void } } }).next?.router; if (r) { r.push(u); return true; } return false; }, url);

for (const [W, H] of [[1280, 900], [390, 844]] as const) for (const order of [['btc', 'hk0700', 'btc', 'hk0700'], ['hk0700', 'btc', 'hk0700', 'btc']] as const) {
  test(`leave and return: ${order.join(' > ')} at ${W} x ${H}`, async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: W, height: H }, theme: 'dark', hasTouch: false, isMobile: false } as never); await ctx.addInitScript(init);
    const page = await ctx.newPage(); await installPaidAiFence(page); const end = periodStart();
    await page.routeWebSocket(/.*/, (ws) => { void ws.close(); });
    await page.route(/\/api\/market\/klines\?/, async (r) => {
      const q = new URL(r.request().url()).searchParams; const sym = q.get('symbol') ?? ''; const hk = /^HK0700/i.test(sym), btc = /^BTC/i.test(sym); if ((!hk && !btc) || !/^(60|1h)$/i.test(q.get('interval') ?? '')) return r.fallback();
      const all = hk ? hkRows(end) : btcRows(end); const e = q.get('end') ? Number(q.get('end')) : Infinity; const slice = all.filter((x) => x[0] <= e).slice(-Number(q.get('limit') ?? 500));
      if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: sym, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
      else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
    });
    await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
    try {
      await gotoSignedIn(page, `/arena?coin=${order[0]}&tf=1h`); await page.waitForTimeout(8_000); await setLayer(page, 'sr', true).catch(() => undefined); await page.waitForTimeout(2_500);
      for (let step = 0; step < order.length; step++) {
        const coin = order[step]; const want = coin === 'hk0700' ? 'HK$' : '$';
        if (step > 0) { const away = await push(page, '/briefing'); expect(away, 'the app router is not reachable: the leave would be a reload').toBe(true); await page.waitForTimeout(3_000); await push(page, `/arena?coin=${coin}&tf=1h`); await page.waitForTimeout(9_000); await setLayer(page, 'sr', true).catch(() => undefined); await page.waitForTimeout(2_500); }
        await page.evaluate(() => { (window as unknown as { __lhqTexts?: Map<string, unknown> }).__lhqTexts?.clear(); }); await page.setViewportSize({ width: W, height: H + 1 }); await page.waitForTimeout(500); await page.setViewportSize({ width: W, height: H }); await page.waitForTimeout(1_500);
        const rec = await tagsOf(page); const tags = rec.filter((d) => isPriceTag(d.text)); const probs = overlapProblems(tags);
        say(`${W}x${H} visit ${step + 1} ${coin}: ${tags.length} price tags: ${tags.map((t) => `${t.text}@y${Math.round(t.y0)}`).join(', ')}; overlaps: ${probs.length ? probs.join(' | ') : 'none'}`);
        const wrong = tags.filter((t) => want === 'HK$' ? !/^[RS]\s?HK\$/.test(t.text) : /HK\$/.test(t.text));
        expect(tags.length, `CONTROL: visit ${step + 1} (${coin}) drew price tags`).toBeGreaterThanOrEqual(1);
        expect(wrong.map((t) => t.text), `visit ${step + 1} (${coin}): a tag carries the wrong currency (want ${want})`).toEqual([]);
        expect(probs, `visit ${step + 1} (${coin}): tags overlap: ${probs.join(' | ')}`).toEqual([]);
        const shot = await page.locator('[data-arena-part="chart"]').first().screenshot().catch(() => null); if (shot) await test.info().attach(`return-${coin}-visit${step + 1}-${W}x${H}`, { body: shot, contentType: 'image/png' });
      }
    } finally { await ctx.close().catch(() => {}); }
  });
}
