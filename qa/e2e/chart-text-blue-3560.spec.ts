/* QA: A STRATEGY ZONE'S LABEL HAS NO BLUE CHIP (PR #3560, "one text style for every chart text that stands on the chart ground"; owner picture 4: zone names without the blue box). Signed in as the Pro fixture (A), BTC 4h, FIXED candles, strategy
 * Fair value gap (a zone with the label "Fair value gap"), light and dark, at 1280 and at 390 px (4 tests).
 * WHY THE CANVAS IS RECORDED: the chart is a canvas, so there is no element to look at. The page's 2D context is wrapped before the first script runs and every fill or stroke done in klinecharts' default text blue (#1677ff, the library's own
 * chip and its border) is counted, together with every text drawn. The PR's words: "a blue chip with a blue border ... They now share one plain text style on the chart's own ground."
 *   B0 (control of the recorder, in the page, before anything else) a blue rectangle drawn on a scratch canvas IS counted: if this is 0 the recorder is blind and the case fails, so a silent recorder can never read as "no blue".
 *   B1 the label is drawn: the text "Fair value gap" (the English default of STRAT_OV_FVG) is among the texts the chart painted. Without it "no blue" would only mean "nothing was drawn".
 *   B2 no CHIP draw in #1677ff (or rgb(22,119,255)) was made by any canvas of the page: a fill, a strokeRect, or a stroke whose path was just made by rect/roundRect (the library's text chip and its border); the count is 0. Blue LINE strokes
 *      (a dotted run of lineTo on the 30 px time-axis canvas: 12 to 14 of them, the same on dev and on the head) are not a text chip and are printed apart.
 *   B3 the page does not scroll sideways (scrollWidth <= innerWidth) and the chart canvas is on screen with a size.
 * Printed: [BLUE3560] <w>x<h> <theme>: {blue draws, texts drawn that hold "gap", all text count, recorder control, candles asked for}.
 * CLOCK: 4h candles ending at the last CLOSED 4h bucket; the PR's fixture is qa/fixtures/strategyFixtures.ts fvgFixture('bull', true) (the same candles the oracle tests of the strategy use), preceded by quiet candles so the chart has 120 bars, all scaled to the
 * synthetic live price (70,000).
 * PLANTED DEFECT: take `text: OVERLAY_TEXT_DEFAULT` out of one theme in components/KLineProChart.tsx (or run on dev before the PR): B2 goes red in that theme (the library's blue comes back).
 * RUN (dispatched on the PR head and on dev before it; desktop project): gh workflow run local-db-e2e.yml --ref <branch> -f spec=chart-text-blue-3560 -f project=desktop -f matrix_plan=pro */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { fvgFixture } from '../fixtures/strategyFixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

const TF = 4 * 3_600_000, N = 120;
const say = (s: string) => console.log(s);

/** 120 closed 4h candles, the last one the last closed bucket, the PR's fixture at the end, scaled to the synthetic live price. [open, high, low, close] */
function build(now: number): { tEnd: number; rows: Array<[number, number, number, number]> } {
  const tEnd = Math.floor(now / TF) * TF - TF;
  const fx = fvgFixture('bull', true);
  const pre = N - fx.length;
  const rows: Array<[number, number, number, number]> = [];
  let prev = 100_000;
  for (let j = 0; j < pre; j++) { const c = 100_000 + (j % 2) * 20; rows.push([prev, Math.max(prev, c) + 150, Math.min(prev, c) - 150, c]); prev = c; }
  for (const c of fx) rows.push([c.open, c.high, c.low, c.close]);
  const scale = 70_000 / rows[rows.length - 1][3];
  return { tEnd, rows: rows.map(([o, h, l, c]) => [o * scale, h * scale, l * scale, c * scale]) };
}

async function arm(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __qa: { blue: number; chips: number; lines: number; blueKinds: string[]; blueShapes: string[]; texts: string[]; control: number } };
    w.__qa = { blue: 0, chips: 0, lines: 0, blueKinds: [], blueShapes: [], texts: [], control: 0 };
    const ring: string[] = [];   // the last path operations, so a blue stroke can be told apart: a rounded rectangle is a text chip, a lone line or an arc is something else
    const pr0 = CanvasRenderingContext2D.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    for (const op of ['rect', 'roundRect', 'arc', 'moveTo', 'lineTo', 'beginPath']) { const o = pr0[op]; if (typeof o !== 'function') continue; pr0[op] = function (this: CanvasRenderingContext2D, ...a: unknown[]) { try { ring.push(op + '(' + a.map((x) => (typeof x === 'number' ? Math.round(x) : typeof x === 'object' ? 'obj' : String(x))).join(',') + ')'); if (ring.length > 6) ring.shift(); } catch { /* ignore */ } return o.apply(this, a); }; }
    const proto = CanvasRenderingContext2D.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    const isBlue = (v: unknown) => { const s = String(v).toLowerCase().replace(/\s+/g, ''); return s === '#1677ff' || s === 'rgb(22,119,255)' || s.startsWith('rgba(22,119,255,'); };
    let scratch = false;   // the recorder's own control draws on a scratch canvas: counted apart
    const hook = (name: string, which: 'fillStyle' | 'strokeStyle') => {
      const orig = proto[name]; if (typeof orig !== 'function') return;
      proto[name] = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
        try { if (isBlue(this[which])) { if (scratch) w.__qa.control += 1; else { w.__qa.blue += 1; const chip = name.startsWith('fill') || name === 'strokeRect' || ring.slice(-4).some((o) => o.startsWith('roundRect(') || o.startsWith('rect(')); if (chip) w.__qa.chips += 1; else w.__qa.lines += 1; if (w.__qa.blueKinds.length < 8) { w.__qa.blueKinds.push(name); w.__qa.blueShapes.push(`${name} lw=${this.lineWidth} on ${this.canvas.width}x${this.canvas.height}: ${ring.join(' ')}`); } } } } catch { /* never break the page */ }
        return orig.apply(this, a);
      };
    };
    for (const n of ['fillRect', 'fill']) hook(n, 'fillStyle');
    for (const n of ['strokeRect', 'stroke']) hook(n, 'strokeStyle');
    const ft = proto.fillText;
    proto.fillText = function (this: CanvasRenderingContext2D, ...a: unknown[]) { try { if (w.__qa.texts.length < 4000) w.__qa.texts.push(String(a[0])); } catch { /* ignore */ } return ft.apply(this, a); };
    (window as unknown as { __qaControl: () => void }).__qaControl = () => { scratch = true; try { const c = document.createElement('canvas').getContext('2d')!; c.fillStyle = '#1677ff'; c.fillRect(0, 0, 4, 4); c.strokeStyle = '#1677ff'; c.strokeRect(0, 0, 4, 4); } finally { scratch = false; } };
  });
}

for (const [w, h] of [[1280, 900], [390, 844]] as const) for (const theme of ['dark', 'light'] as const) {
  test(`${w}x${h} ${theme}: the Fair value gap label has no blue chip`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { tEnd, rows } = build(Date.now()); const last = rows.length - 1;
    const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme, context: w <= 430 ? { hasTouch: true, isMobile: true } : {} });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    const page = await ctx.newPage();
    const asked: string[] = [];
    try {
      await installPaidAiFence(page); await installSyntheticSocket(page); await arm(page);
      await page.route('**/api/market/klines**', async (r) => {
        const u = new URL(r.request().url()); const iv = u.searchParams.get('interval') ?? '';
        if (u.searchParams.get('symbol') !== 'BTCUSDT' || !['240', '4h', '4H'].includes(iv)) { if (u.searchParams.get('symbol') === 'BTCUSDT' && asked.length < 6) asked.push(iv); return r.fallback(); }
        const lim = Number(u.searchParams.get('limit') ?? 1000);
        const list = rows.map(([o, hh, l, c], i) => [String(tEnd - (last - i) * TF), String(o), String(hh), String(l), String(c), '100', String(100 * c)]).reverse().slice(0, lim);
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { symbol: 'BTCUSDT', category: 'linear', list }, retExtInfo: {}, time: Date.now() }) });
      });
      await gotoSignedIn(page, '/arena?coin=btc&tf=4h');
      await pickStrategy(page, 'fvg');
      await page.waitForTimeout(9000);
      await page.evaluate(() => (window as unknown as { __qaControl: () => void }).__qaControl());
      const m = await page.evaluate(() => {
        const q = (window as unknown as { __qa: { blue: number; chips: number; lines: number; blueKinds: string[]; blueShapes: string[]; texts: string[]; control: number } }).__qa;
        const canv = Array.from(document.querySelectorAll('canvas')).map((c) => { const b = c.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; }).filter((c) => c.w > 100 && c.h > 100);
        return { blue: q.blue, chips: q.chips, lines: q.lines, blueKinds: q.blueKinds, blueShapes: q.blueShapes.slice(0, 3), control: q.control, textCount: q.texts.length, gapTexts: Array.from(new Set(q.texts.filter((t) => /gap/i.test(t)))).slice(0, 5), canvases: canv.slice(0, 3), scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth };
      });
      say(`[BLUE3560] ${w}x${h} ${theme}: ${JSON.stringify({ ...m, intervalsAskedNot4h: asked })}`);
      expect(m.control, 'B0: the recorder did not see a blue rectangle drawn on purpose: it is blind, so "no blue" would mean nothing').toBeGreaterThanOrEqual(2);
      expect(m.canvases.length, 'B3: no chart canvas is on screen').toBeGreaterThan(0);
      expect(m.gapTexts.some((t) => t.trim() === 'Fair value gap'), `B1: the label "Fair value gap" was not drawn (texts with "gap": ${JSON.stringify(m.gapTexts)}; ${m.textCount} texts in all; 4h intervals other than 240 asked: ${JSON.stringify(asked)}): the strategy did not draw its zone on these candles`).toBe(true);
      expect(m.chips, `B2: ${m.chips} blue (#1677ff) chip draws (a fill, or a stroke of a rectangle: the library's text chip and its border) were made, besides ${m.lines} blue line strokes (the time axis, on dev and on the head alike): a blue chip or border is back`).toBe(0);
      expect(m.scrollWidth, `B3: the page scrolls sideways (${m.scrollWidth} > ${m.innerWidth})`).toBeLessThanOrEqual(m.innerWidth);
    } finally { await ctx.close().catch(() => {}); }
  });
}
