/* #3631: the support and resistance price tags at the right edge of the chart no longer cover each other when two levels are close on screen. SAME CANDLES on dev and on the PR head (the recorded candles qa/fixtures/btc-klines-2026-12-25, served through the page's candle route, no live feed).
 * The chart is price scale is compressed by dragging the price axis until two S/R lines are 0 to 10 px apart on screen (the same drag steps give the same lines on both builds), (0 to 5 px: closer than a tag is high) then a full redraw is forced and every text the canvas drew is read back with its glyph box (the matrix check O, qa/e2e/_labelOverlap.ts: a price tag is judged with its padded background).
 *   T1 the moment was reached: two S/R lines 0 to 10 px apart     T2 no price tag covers another (overlapProblems is empty)     T3 the tags are all inside the chart's right edge
 * 1280 x 900 and 390 x 844, dark. Prints "[SR3631] ..." lines (steps, the gap between the lines, every overlap); the picture of the chart goes into the run's report. Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, setLayer, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { overlapProblems, isTag, type Drawn } from './_labelOverlap';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
const say = (s: string) => console.log(`[SR3631] ${s}`);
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
type Ov = { name: string; visible?: boolean; pixels?: Array<{ x: number | null; y: number | null }> };
const snap = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<{ overlays: Ov[] } | null>;
const gaps = async (page: Page) => { const s = await snap(page); const ys = (s?.overlays ?? []).filter((o) => o.name === 'srLevelLine' && o.visible !== false).map((o) => o.pixels?.[0]?.y).filter((y): y is number => typeof y === 'number').sort((a, b) => a - b); const g: number[] = []; for (let i = 1; i < ys.length; i += 1) g.push(ys[i] - ys[i - 1]); return { ys, minGap: g.length ? Math.min(...g) : Infinity }; };

for (const [W, H] of [[1280, 900], [390, 844]] as const) {
  test(`S/R tags at ${W} x ${H}: two close levels, no tag covers another`, async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: W, height: H }, theme: 'dark', hasTouch: false, isMobile: false } as never); await ctx.addInitScript(init);   /* a 390-wide WINDOW without touch emulation: the chart answers the mouse (on a touch device the price axis does not take a mouse drag); the layout follows the width */
    const page = await ctx.newPage(); await installPaidAiFence(page);
    const sh = periodStart() - REC[REC.length - 1][0]; const rows = REC.map((r) => [r[0] + sh, r[1], r[2], r[3], r[4], r[5], r[6]] as Row);
    await page.routeWebSocket(/.*/, (ws) => { void ws.close(); });
    await page.route(/\/api\/market\/klines\?/, async (r) => { const q = new URL(r.request().url()).searchParams; const sym = q.get('symbol') ?? ''; if (!/BTC/i.test(sym) || !/^(60|1h)$/i.test(q.get('interval') ?? '')) return r.fallback(); const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
      if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: sym, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) }); else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) }); });
    await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(8000); await setLayer(page, 'sr', true).catch(() => undefined); await page.waitForTimeout(2500);
      const chart = page.locator('[data-arena-part="chart"]').first(); await page.evaluate(() => { window.scrollTo(0, 0); }); await page.waitForTimeout(1500);   /* at 390 the Layers click opens the Strategy panel and the page scrolls to it: the chart sat 474 px above the window (scrollY 641) and does not redraw there, so the price scale never changed; bring the chart back first */
      const box = (await chart.boundingBox())!; const cx = box.x + box.width * 0.45, cy = box.y + box.height * 0.45;
      /* the S/R lines come closer on screen when the PRICE scale is compressed: drag the price axis (right edge) up or down in small steps, the direction that shrinks the gap */
      /* which x is the price axis differs by layout: the first candidate that changes the gap when dragged is used */
      const gap0 = (await gaps(page)).minGap; let axisX = box.x + box.width - 24; for (const dx of [24, 12, 36, 52, 70]) { const x = box.x + box.width - dx; await page.mouse.move(x, cy); await page.mouse.down(); await page.mouse.move(x, cy + 34, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(450); const g1 = (await gaps(page)).minGap; if (Math.abs(g1 - gap0) > 0.4) { axisX = x; break; } }
      let found: { step: number; minGap: number } | null = null; const trail: string[] = []; let dir = 1; let last = Infinity;
      for (let step = 0; step <= 30; step += 1) { const g = await gaps(page); trail.push(`${step}:${g.ys.length}l/${Number.isFinite(g.minGap) ? g.minGap.toFixed(1) : '-'}`); if (g.ys.length >= 2 && g.minGap > 0 && g.minGap <= 5) { found = { step, minGap: g.minGap }; break; }
        if (step > 0 && g.minGap > last + 0.5) dir = -dir; last = g.minGap; await page.mouse.move(axisX, cy); await page.mouse.down(); await page.mouse.move(axisX, cy + dir * 34, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(450); }
      say(`${W}x${H}: price-axis drag search (step:lines/min gap px) ${trail.join(' ')}`);
      /* WHEN THE AXIS DOES NOT TAKE A DRAG (390 px: no price-axis drag on a phone-width window), the price scale is widened through the chart's own pane option (axis.createRange, klinecharts' public API): the same thing a user's zoom-out does, in steps, until two S/R lines are 0 to 5 px apart */
      if (!found) {
        await page.evaluate(() => { const w = window as unknown as { __uChart?: () => unknown }; w.__uChart = () => { const el = document.querySelector('.klc-canvas') as HTMLElement | null; if (!el) return null; const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$')); if (!key) return null; let f = (el as unknown as Record<string, unknown>)[key] as { memoizedState?: unknown; return?: unknown } | null; while (f) { let s = f.memoizedState as { memoizedState?: { current?: { getOverlays?: unknown } } | null; next?: unknown } | null; let n = 0; while (s && n < 300) { const q = s.memoizedState; if (q && typeof q === 'object' && q.current && typeof q.current.getOverlays === 'function') return q.current; s = s.next as typeof s; n++; } f = f.return as typeof f; } return null; }; });
        const apiTrail: string[] = [];
        for (const factor of [2, 4, 8, 16, 32, 64, 128, 256]) {
          await page.evaluate((fa) => { const c = (window as unknown as { __uChart?: () => { setPaneOptions?: (o: unknown) => void } | null }).__uChart?.(); c?.setPaneOptions?.({ id: 'candle_pane', axis: { createRange: ({ defaultRange }: { defaultRange: { from: number; to: number } }) => { const mid = (defaultRange.from + defaultRange.to) / 2, half = (defaultRange.to - defaultRange.from) / 2 * fa; return { ...defaultRange, from: mid - half, to: mid + half, range: half * 2, realFrom: mid - half, realTo: mid + half, realRange: half * 2 }; } } }); }, factor);
          await page.waitForTimeout(700); const g = await gaps(page); apiTrail.push(`x${factor}:${g.ys.length}l/${Number.isFinite(g.minGap) ? g.minGap.toFixed(1) : '-'}`);
          if (g.ys.length >= 2 && g.minGap > 0 && g.minGap <= 5) { found = { step: 1000 + factor, minGap: g.minGap }; break; }
        }
        say(`${W}x${H}: price scale widened through the chart's pane option (factor:lines/min gap px) ${apiTrail.join(' ')}`);
      }
      expect(found, 'T1: two S/R lines 0 to 5 px apart were never reached by zooming (see the trail)').not.toBeNull(); say(`${W}x${H}: reached at wheel step ${found!.step}, the closest two lines are ${found!.minGap.toFixed(1)} px apart`);
      await page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, unknown> }).__lhqTexts; m?.clear(); }); await page.setViewportSize({ width: W, height: H + 1 }); await page.waitForTimeout(500); await page.setViewportSize({ width: W, height: H }); await page.waitForTimeout(1200);
      const rec = await page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, Drawn> }).__lhqTexts; return m ? [...m.values()] : []; }) as Drawn[]; const tags = rec.filter((d) => isTag(d.text));
      expect(tags.length, `${W}x${H}: the three S/R tags are drawn`).toBeGreaterThanOrEqual(3); expect(tags.filter((t) => !Number.isFinite(t.y0) || !Number.isFinite(t.y1 ?? t.y0)).map((t) => t.text), `${W}x${H}: every tag has a real place (a NaN place passes an overlap check by never overlapping)`).toEqual([]);
      const probs = overlapProblems(tags); say(`${W}x${H}: ${tags.length} price tags drawn: ${tags.map((t) => `${t.text}@y${Math.round(t.y0)}`).join(', ')}`); say(`${W}x${H}: overlaps: ${probs.length ? probs.join(' | ') : 'none'}`);
      const shot = await chart.screenshot().catch(() => null); if (shot) await test.info().attach(`sr-tags-${W}x${H}`, { body: shot, contentType: 'image/png' });
      expect(tags.length, 'T2 CONTROL: at least two price tags were drawn').toBeGreaterThanOrEqual(2); expect(probs, `T2: a price tag covers another: ${probs.join(' | ')}`).toEqual([]);
      const right = box.x + box.width; expect(tags.every((t) => t.x1 <= right + 1 && t.x0 >= box.x), 'T3: a tag is outside the chart').toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });
}
