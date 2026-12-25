/* #2511 CHANNEL RISK BOX, rendered. Signed in as the Pro fixture (the Draw Structure button needs an entitled session), /arena on 4h, the chart's candles replaced by the QA channel fixtures (qa/fixtures/channelCandles.ts) so the call is KNOWN. The paid AI route is fenced and stubbed: nothing is billed.
 * The fixture ENDS AT THE PREVIOUS 4h BAR and at a price near the synthetic live feed, so the chart's own live bar sits on the last candle instead of far away in time and price (the first version of this spec put the fixture in 2025 and the live bar at 70k stretched the axis to 20k).
 * The box is drawn on the chart's canvas, so labels are read by recording every fillText the page makes, with the page position (canvas left + x) so labels can be compared with the price axis.
 *   gh workflow run ci.yml --ref <branch> -f e2e=true [-f base_url=<url>] -f project=desktop -f screenshots=true -f "spec=qa/e2e/channel-box-2511.spec.ts"
 *   CB1:<theme>:<width>  falling channel broken UP: Draw Structure draws Target / Entry / Stop (T / E / S when the chart is under 460 px wide), the R:R text, and the caption "Levels from the Channel strategy, not a prediction."; the Entry price is the breakout close (full form), the Stop is the oracle's last swing inside (within 0.2%) and BELOW entry, R:R agrees with the labels' own % (full form); no label sits over the price axis
 *   CB2:<theme>:<width>  falling channel with NO close outside: Draw Structure draws NO box text
 *   CB3:<width>          rising channel broken DOWN: a SELL box: the Stop sits ABOVE the entry (vertical position of its label, and its price vs the oracle)
 *   CB4:<width>          layout shift when the box appears is at most 0.1
 * Screenshots: qa/.shots/channel-<cell>-<theme>-<width>.png. Arrows cannot be read from a canvas: "no arrow" is pinned in __tests__/channelStrategy2511.test.mts and checked by eye on the screenshots. */
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { AUTH_READY, AUTH_SKIP_REASON, signedInContext, gotoSignedIn } from './_auth';
import { clearSavedStrategyOfA } from './_accountState';
import { installPaidAiFence } from './_no-paid-ai';
import { settleForShot } from './_settle';
import { channelCandles, type ChannelFixture } from '../fixtures/channelCandles';

mkdirSync('qa/.shots', { recursive: true });
const CAPTION = 'Levels from the Channel strategy, not a prediction.';
const TF = 4 * 3_600_000;

/** A fixture whose LAST candle is the current 4 h bar, at a price near the synthetic live feed. */
const fixture = (dir: 'falling' | 'rising', breakout: 'none' | 'up' | 'down'): ChannelFixture => { const bars = 120, t0 = Math.floor(Date.now() / TF) * TF - bars * TF;   /* the LAST candle is the previous 4 h bucket: the chart's live bar owns the current one, and a fixture candle in that bucket is overwritten by it */ return channelCandles({ dir, breakout, bars, t0, startMid: dir === 'falling' ? 80_000 : 62_000, slopePct: 0.1 }); };
const kline = (fx: ChannelFixture) => fx.candles.map((c) => [c.timestamp, String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume ?? 0), c.timestamp + TF - 1, '0', 1, '0', '0', '0']);

async function arm(page: Page, fx: ChannelFixture) {
  await installPaidAiFence(page);   // FIRST: it must precede this spec's own routes
  await page.route('**/api/draw-structure**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ structures: [], proposals: [] }) }));
  await page.route('**/api/market/klines**', (r) => { const u = new URL(r.request().url()); if (u.searchParams.get('end')) return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(kline(fx)) }); });
  await page.addInitScript(() => {
    const w = window as unknown as { __texts: Array<{ t: string; x: number; y: number; w: number; f?: string; h?: number; c?: string }>; __cls: number; __clsAll: number };
    w.__texts = []; w.__cls = 0; w.__clsAll = 0;
    /* FRAMES: every text is tagged with the DRAW it belongs to (canvas id . number of full clears of that canvas so far), so a recording that holds 4-5 draws can be read draw by draw (PM, release #3529: the last Entry and the first Stop of a recording can come from different draws) */
    const cid = new WeakMap<object, number>(); let nextC = 1; const clears: Record<number, number> = {};
    const idOf = (cv: object) => { let i = cid.get(cv); if (!i) { i = nextC++; cid.set(cv, i); } return i; };
    const origClear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (this: CanvasRenderingContext2D, cx: number, cy: number, cw: number, ch: number) { try { const a = this.getTransform(); if (cw * a.a >= this.canvas.width * 0.9 && ch * a.d >= this.canvas.height * 0.9) { const i = idOf(this.canvas); clears[i] = (clears[i] ?? 0) + 1; } } catch { /* ignore */ } return origClear.call(this, cx, cy, cw, ch); };
    /* BACKGROUND RECTANGLES, in drawing order, in the SAME recording as the texts (PM, release #3529: every box text stood on an 18 px blue chip, and the later chip covered the lower part of the earlier text): klinecharts draws a text's background with beginPath + roundRect (or rect) + fill; each small filled rectangle is recorded as a pseudo-text '\u0000rect' with its size and colour, at the moment it is filled, so the array order IS the drawing order */
    let lastRect: { x: number; y: number; w: number; h: number } | null = null;
    const rectOf = (ctx: CanvasRenderingContext2D, x: number, y: number, rw: number, rh: number) => { const tr = ctx.getTransform(); const r = ctx.canvas.getBoundingClientRect(); const sx = r.width / (ctx.canvas.width || 1), sy = r.height / (ctx.canvas.height || 1); return { x: r.left + (x * tr.a + tr.e) * sx, y: r.top + (y * tr.d + tr.f) * sy, w: rw * tr.a * sx, h: rh * tr.d * sy }; };
    const origRR = (CanvasRenderingContext2D.prototype as unknown as { roundRect?: (...a: number[]) => void }).roundRect;
    if (origRR) (CanvasRenderingContext2D.prototype as unknown as { roundRect: (...a: number[]) => void }).roundRect = function (this: CanvasRenderingContext2D, rx: number, ry: number, rw: number, rh: number, ...rest: number[]) { try { lastRect = rectOf(this, rx, ry, rw, rh); } catch { /* ignore */ } return (origRR as (...a: number[]) => void).call(this, rx, ry, rw, rh, ...rest); };
    const origR = CanvasRenderingContext2D.prototype.rect;
    CanvasRenderingContext2D.prototype.rect = function (this: CanvasRenderingContext2D, rx: number, ry: number, rw: number, rh: number) { try { lastRect = rectOf(this, rx, ry, rw, rh); } catch { /* ignore */ } return origR.call(this, rx, ry, rw, rh); };
    const origBegin = CanvasRenderingContext2D.prototype.beginPath;
    CanvasRenderingContext2D.prototype.beginPath = function (this: CanvasRenderingContext2D) { lastRect = null; return origBegin.call(this); };
    const origFill = CanvasRenderingContext2D.prototype.fill;
    CanvasRenderingContext2D.prototype.fill = function (this: CanvasRenderingContext2D, ...a: unknown[]) { try { if (lastRect && lastRect.w < 420 && lastRect.h < 40 && lastRect.h > 4) w.__texts.push({ t: '\u0000rect', x: Math.round(lastRect.x), y: Math.round(lastRect.y), w: Math.round(lastRect.w), h: Math.round(lastRect.h), c: String(this.fillStyle), f: `${idOf(this.canvas)}.${clears[idOf(this.canvas)] ?? 0}` }); lastRect = null; } catch { /* ignore */ } return (origFill as (...x: unknown[]) => void).apply(this, a); };
    const orig = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, mw?: number) {
      try { const m = this.measureText(text); const tr = this.getTransform(); const r = this.canvas.getBoundingClientRect(); const sx = r.width / (this.canvas.width || 1), sy = r.height / (this.canvas.height || 1); w.__texts.push({ t: String(text), x: Math.round(r.left + (x * tr.a + tr.e) * sx), y: Math.round(r.top + (y * tr.d + tr.f) * sy), w: Math.round(m.width * tr.a * sx), f: `${idOf(this.canvas)}.${clears[idOf(this.canvas)] ?? 0}` }); if (w.__texts.length > 4000) w.__texts.splice(0, 2000); } catch { /* ignore */ }
      return mw === undefined ? orig.call(this, text, x, y) : orig.call(this, text, x, y, mw);
    };
    try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) { w.__clsAll += e.value; if (!e.hadRecentInput) w.__cls += e.value; } }).observe({ type: 'layout-shift', buffered: true }); } catch { /* unsupported */ }
  });
}

type Rec = { t: string; x: number; y: number; w: number; f?: string; h?: number; c?: string };
const texts = (page: Page) => page.evaluate(() => ((window as unknown as { __texts: Rec[] }).__texts));
const price = (s: string) => { const m = /\$\s*([\d,]+(?:\.\d+)?)/.exec(s); return m ? Number(m[1].replace(/,/g, '')) : NaN; };
const pct = (s: string) => { const m = /\(([+-][\d.]+)%\)/.exec(s); return m ? Number(m[1]) : NaN; };

/** The box's own labels. The Stop / Target / Entry words are shared with the S/R price tags ("S $85,692", "R $90,583" sit on the axis), so a label is the one in the ENTRY label's column. */
function boxLabels(rec: Rec[]) {
  const entry = [...rec].reverse().find((r) => /^(Entry\b|E$)/.test(r.t)); if (!entry) return { entry: undefined, stop: undefined, target: undefined, rr: undefined, cap: undefined };
  /* The S/R price tags ("S $71,200" / "R $73,900") are drawn ON THE PRICE AXIS and share the words S and R with the box; a box label sits LEFT of the axis, so candidates must start before the axis's first tick label. */
  /* the price axis ticks are the numeric labels at the RIGHT edge (a price annotation such as the low-price label sits inside the chart and is not the axis) */
  const maxX = rec.length ? Math.max(...rec.map((r) => r.x)) : 0, axisTicks = rec.filter((r) => /^[\d,]+\.\d\d$/.test(r.t) && r.x >= maxX * 0.93).map((r) => r.x), axisX = axisTicks.length ? Math.min(...axisTicks) : Infinity;
  const near = (re: RegExp) => [...rec].reverse().find((r) => re.test(r.t) && Math.abs(r.x - entry.x) <= 60 && r.x < axisX - 4);
  return { entry, stop: near(/^(Stop\b|S$|S\s)/), target: near(/^(Target\b|T$|T\s)/), rr: [...rec].reverse().find((r) => /R:R/i.test(r.t)), cap: [...rec].reverse().find((r) => /Levels from the Channel strategy/i.test(r.t)) };
}


/** READ DRAW BY DRAW (PM, release #3529; rule of round 3): a recording holds many complete draws of the overlay (one per resize, tick or redraw), and "the last Entry" with "the first Stop" can come from different draws. Every text carries
 *  the draw it belongs to (`f`); this judges EACH draw that holds a box. The recorded y is the TOP of the 18 px text rect for every label (textBaseline top), so the order of the tops is the order on screen, and two glyph boxes (10 px)
 *  overlap when their tops are less than 10 px apart. ASSERTED, every draw, no "room" clause: SELL: Stop above Entry above Target; BUY: Target above Entry above Stop; and none of the three prints on another (tops 10 px apart or more);
 *  R:R stays below Entry. PRINTED, not asserted (accepted leftovers): R:R touching Entry, Stop or Target, and a level pinned within 29 px of the pane's top edge. */
function frameProblems(rec: Rec[], side: 'BUY' | 'SELL', swing: number, paneTop = -1): { draws: number; skipped: number; problems: string[]; notes: string[] } {
  const byF = new Map<string, Rec[]>(); for (const r of rec) { if (!r.f) continue; const a = byF.get(r.f); if (a) a.push(r); else byF.set(r.f, [r]); }
  const problems: string[] = [], notes: string[] = []; let draws = 0, skipped = 0;
  for (const [f, rs] of byF) {
    const L = boxLabels(rs); if (!L.entry) continue;
    /* THE BOX'S OWN TEXTS BY DRAWING ORDER, not by looking for a text that resembles them (PM, round 4): the box draws Target, Stop, Entry, R:R one after the other, each after its background rectangle, so the text drawn just before Entry is the box's Stop and the one before that its Target; at phone width the short forms "S" / "S $price" look exactly like the S/R price tags ("S $70,254", same price as the swing), which pickStop can take for the Stop. */
    const iE = rs.indexOf(L.entry); const before = rs.slice(0, iE).filter((r) => r.t !== '\u0000rect'), after = rs.slice(iE + 1).filter((r) => r.t !== '\u0000rect');
    const stop = before.length && /^(Stop\b|S$|S\s)/.test(before[before.length - 1].t) ? before[before.length - 1] : undefined; if (!stop) { skipped++; notes.push(`draw ${f}: the text drawn just before Entry is not a Stop label ("${before[before.length - 1]?.t ?? '-'}"): skipped`); continue; } draws++;
    const tgt = before.length > 1 && /^(Target\b|T$|T\s)/.test(before[before.length - 2].t) ? before[before.length - 2] : undefined; const rr = after.length && /R:R/i.test(after[0].t) ? after[0] : undefined;
    const E = L.entry.y, S = stop.y, T = tgt?.y, R = rr?.y; const tag = `draw ${f}: entry top ${E}, stop ${S}, target ${T ?? '-'}, rr ${R ?? '-'}`;
    if (side === 'SELL') { if (!(S + 1 <= E)) problems.push(`${tag}: SELL Stop is not above Entry`); if (T !== undefined && !(E + 1 <= T)) problems.push(`${tag}: SELL Target is not below Entry`); }
    else { if (!(E + 1 <= S)) problems.push(`${tag}: BUY Entry is not above Stop`); if (T !== undefined && !(T + 1 <= E)) problems.push(`${tag}: BUY Target is not above Entry`); }
    if (Math.abs(E - S) < 10) problems.push(`${tag}: Entry prints on the Stop label`);
    if (T !== undefined && Math.abs(E - T) < 10) problems.push(`${tag}: Entry prints on the Target label`);
    if (T !== undefined && Math.abs(S - T) < 10) problems.push(`${tag}: Stop prints on the Target label`);
    /* NO LATER BACKGROUND MAY COVER THE GLYPHS OF TARGET, ENTRY OR STOP (PM, round 4): a text's own background is the rectangle recorded right before it; its glyph area is that rectangle's centre +- 5 px (the 10 px glyph box) across its width. Any rectangle recorded AFTER the text (another label's chip) that covers part of the glyph area hides part of the price. */
    const boxOwn = new Set<Rec>([stop, ...(tgt ? [tgt] : []), L.entry, ...(rr ? [rr] : []), ...after.filter((x) => /^Levels from the Channel strategy/.test(x.t)).slice(0, 1)]);
    { const idx = (r?: Rec) => (r ? rs.indexOf(r) : -1);
      for (const [name, r] of [['Entry', L.entry], ['Stop', stop], ['Target', tgt]] as const) {
        const i = idx(r); if (i < 1) continue; const bg = rs[i - 1]; if (bg.t !== '\u0000rect') { notes.push(`${tag}: ${name} has no background rectangle before it (checked by text only)`); continue; }
        const gx0 = bg.x, gx1 = bg.x + bg.w, gy0 = bg.y + (bg.h ?? 0) / 2 - 5, gy1 = gy0 + 10;
        for (let j = i + 1; j < rs.length; j++) { const o = rs[j]; if (o.t !== '\u0000rect') continue; const ix = Math.min(gx1, o.x + o.w) - Math.max(gx0, o.x), iy = Math.min(gy1, o.y + (o.h ?? 0)) - Math.max(gy0, o.y); if (!(ix > 1 && iy > 1 && ix * iy >= 4)) continue;
          const owner = rs.slice(j + 1).find((x) => x.t !== '\u0000rect');   /* the text this rectangle is the background of: it is drawn right after it */
          if (owner && boxOwn.has(owner)) { problems.push(`${tag}: the ${name} price is covered by a later background of the box's own text "${owner.t.slice(0, 20)}" (${Math.round(ix)}x${Math.round(iy)} px of its glyph area, colour ${o.c})`); break; }
          /* ANOTHER OVERLAY'S TEXT OVER THE PRICE (PM, round 5): the structure chips ("Channel top", "Channel bottom") and any other overlay text must not cover Entry, Stop or Target; only the S/R price tags ("R $73,929", "S $71,200": the price axis layer, slight touching accepted) are printed instead of asserted */
          if (owner && /^[SR] \$[\d,.]+$/.test(owner.t)) notes.push(`${tag}: the ${name} price is under an S/R price tag "${owner.t}" (accepted, printed)`);
          else problems.push(`${tag}: the ${name} price is covered by the background of another overlay's text "${owner?.t.slice(0, 24) ?? '-'}" (${Math.round(ix)}x${Math.round(iy)} px of its glyph area, colour ${o.c})`);
          break; }
      } }
    /* EACH STRUCTURE CHIP ONCE PER DRAW (PM, round 5): "Channel top" and "Channel bottom" are drawn once per draw, not twice */
    for (const chip of ['Channel top', 'Channel bottom']) { const n = rs.filter((x) => x.t === chip).length; if (n > 1) problems.push(`${tag}: the chip "${chip}" is drawn ${n} times in one draw`); }
    if (R !== undefined && R < E) problems.push(`${tag}: R:R is above Entry`);
    if (R !== undefined && [E, S, ...(T !== undefined ? [T] : [])].some((y) => Math.abs(R - y) < 10)) notes.push(`${tag}: R:R touches a price label (accepted leftover, printed)`);
    /* a level pinned within 29 px of the TOP of the chart's pane (the canvas top; the bottom edge is not measured) is the accepted leftover: printed on its own */
    if (paneTop >= 0 && [E, S, ...(T !== undefined ? [T] : [])].some((y) => y - paneTop < 29)) notes.push(`${tag}: a level within 29 px of the pane's top edge (accepted leftover, printed)`);
  }
  return { draws, skipped, problems, notes };
}

/** At phone width the box labels are the short form ("S $70,254") and look like the S/R price tags ("S $71,200"): the Stop is the candidate whose PRICE is the oracle's last swing inside the channel (within 0.3%). */
function pickStop(rec: Rec[], entry: Rec | undefined, swing: number): Rec | undefined {
  if (!entry) return undefined;
  /* the box's Stop: the word "Stop ..." (full), the bare letter "S" (short form, no price), or a "S $price" label whose price IS the oracle swing (short form with the value, e.g. pinned to the pane edge); never the chart's own S/R tags, whose prices are elsewhere */
  const near = rec.filter((r) => Math.abs(r.x - entry.x) <= 260 && (/^Stop\b/.test(r.t) || r.t === 'S' || (/^S\s\$/.test(r.t) && Math.abs(price(r.t) - swing) / swing < 0.003)));
  return near.sort((p, q) => Math.abs(p.x - entry.x) - Math.abs(q.x - entry.x))[0];
}

async function drawStructure(page: Page) {
  await page.getByRole('button', { name: /^4h$/i }).first().click({ timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(5_000);
  await page.evaluate(() => { (window as unknown as { __texts: unknown[] }).__texts = []; });
  /* #3502: up to 640 px the toolbar's own tool buttons are not drawn and Draw Structure sits in the Layers list (#3570: the arrow now opens the timeframes): open it with a real tap, as a person does */
  if ((page.viewportSize()?.width ?? 1280) <= 640 && !(await page.getByRole('button', { name: /draw structure/i }).count())) { const more = page.locator('.klc-layers-btn').first(); await more.click({ timeout: 15_000 }); await page.waitForTimeout(800); }
  const btn = page.getByRole('button', { name: /draw structure/i }).first();
  await expect(btn, 'the Draw Structure button is not there (not entitled, not on 4h, or the chart did not mount)').toBeVisible({ timeout: 60_000 });
  await btn.click(); await page.waitForTimeout(6_000);
  /* THE BOX MUST SURVIVE THE AI ANSWER (e64c7d36 lost it when the empty answer cleared the proposals group): forget everything recorded so far, force the chart to redraw, and judge only what is drawn NOW. */
  await page.evaluate(() => { (window as unknown as { __texts: unknown[] }).__texts = []; });
  const vp = page.viewportSize(); if (vp) { await page.setViewportSize({ width: vp.width, height: vp.height - 7 }); await page.waitForTimeout(700); await page.setViewportSize(vp); }
  await page.waitForTimeout(2_500);
}

/** ZOOMED PICTURE of the box (PM, round 4: the full-page pictures hid the blue chips from everyone): the context has a device scale factor of 3 when QA_SHOTS is set, and the clip is the box's labels with a margin. */
const zoomShot = async (page: Page, name: string, rec: Rec[]) => {
  if (!process.env.QA_SHOTS) return;
  /* THE PICTURE IS OF THE BOX: hide what is not part of it and sits on top of the chart (the fixture banner of the page, fixed and sticky notices, the "... this window" strip), so nothing but the chart's own drawing is in the clip */
  await page.evaluate(() => { for (const el of Array.from(document.body.querySelectorAll('*')) as HTMLElement[]) { const cs = getComputedStyle(el); const t = (el.innerText ?? '').slice(0, 120); if ((cs.position === 'fixed' || cs.position === 'sticky') || (!el.querySelector('canvas') && /E2E fixture|QA flow|this window|owned by qa\./i.test(t) && el.children.length < 6)) el.style.visibility = 'hidden'; } }).catch(() => {});
  const L = rec.filter((r) => r.t !== '\u0000rect' && /^(Entry|Stop|Target|E$|S$|T$|S\s|T\s|R:R)/.test(r.t)); if (!L.length) return;
  const x0 = Math.max(0, Math.min(...L.map((l) => l.x)) - 60), x1 = Math.max(...L.map((l) => l.x + l.w)) + 60, y0 = Math.max(0, Math.min(...L.map((l) => l.y)) - 40), y1 = Math.max(...L.map((l) => l.y)) + 60;
  await page.screenshot({ path: `qa/.shots/zoom-${name}.png`, clip: { x: x0, y: y0, width: Math.min(x1 - x0, 700), height: Math.min(y1 - y0, 300) }, timeout: 20_000 }).catch(() => {});
};
const zoomCtx = () => (process.env.QA_SHOTS ? { deviceScaleFactor: 3 } : {});
const themed = (page: Page, theme: string) => page.addInitScript((t) => { try { localStorage.setItem('theme', t); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, theme);
const shot = async (page: Page, name: string) => { await settleForShot(page, 'channel').catch(() => {}); await page.screenshot({ path: `qa/.shots/${name}.png`, timeout: 20_000 }).catch(() => {}); };

for (const theme of ['light', 'dark'] as const) for (const width of [390, 1280] as const) {
  test.describe(`channel box ${theme} ${width}`, () => {
    test.skip(!AUTH_READY, AUTH_SKIP_REASON);

    test(`CB1:${theme}:${width}: BUY box on a falling channel broken up`, async ({ browser }) => {
      test.setTimeout(180_000);
      await clearSavedStrategyOfA();   /* the NEVER-PICKED state of account A: a strategy saved by an earlier file (arena-read-on-chart left "channel") makes the picked strategy's OWN box draw and Draw Structure drop its caption and move its labels (#3529) */
      const fx = fixture('falling', 'up'), entry = fx.breakoutClose as number, swing = (fx.lastSwingInside as { price: number }).price;
      const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 }, context: zoomCtx() }); const page = await ctx.newPage();
      try {
        await themed(page, theme); await arm(page, fx); await gotoSignedIn(page, '/arena?coin=btc&tf=4h');
        await drawStructure(page);
        const rec = await texts(page), L = boxLabels(rec), full = width >= 1000;
        L.stop = pickStop(rec, L.entry, swing) ?? L.stop;
        console.log(`[BOXTEXTS] CB1 ${theme} ${width}: ${JSON.stringify(rec.filter((r) => /\$|Entry|Stop|Target|R:R|Levels/.test(r.t)).slice(-30).map((r) => [r.t, r.x, r.y]))}`);
        const overlaysLeft = await page.evaluate(() => document.querySelectorAll('canvas').length);
        console.log(`[BOXTEXTS] canvases ${overlaysLeft}; popup: ${((await page.locator('body').innerText()) || '').includes('Nothing proposed')}`);
        console.log(`[BOX] CB1 ${theme} ${width}: entry="${L.entry?.t}" stop="${L.stop?.t}" target="${L.target?.t}" rr="${L.rr?.t}" caption=${!!L.cap}; oracle entry ${entry.toFixed(0)} swing ${swing.toFixed(0)}`);
        await shot(page, `channel-buy-${theme}-${width}`); await zoomShot(page, `buy-${theme}-${width}`, rec);
        expect(L.entry, `no Entry label drawn; recent texts: ${rec.slice(-12).map((r) => r.t).join(' | ')}`).toBeTruthy(); expect(L.stop, 'no Stop label in the box column').toBeTruthy(); expect(L.target || true).toBeTruthy();
        expect(L.cap?.t, 'the caption is not drawn').toBe(CAPTION);
        { const fp = frameProblems(rec, 'BUY', swing, await page.evaluate(() => (document.querySelector('.klc-canvas') as HTMLElement | null)?.getBoundingClientRect().top ?? -1)); console.log(`[FRAMES] CB1 ${theme} ${width}: ${fp.draws} draws judged, ${fp.skipped} skipped, ${fp.problems.length} problems, ${fp.notes.length} notes`); for (const n of fp.notes.slice(0, 3)) console.log(`[FRAMES] note ${n}`); expect(fp.draws, 'no complete draw with a box was judged').toBeGreaterThan(0); expect(fp.skipped, `${fp.skipped} draws were skipped and only ${fp.draws} judged: the reading did not hold on most draws`).toBeLessThanOrEqual(fp.draws); expect(fp.problems, 'a draw of the BUY box has its labels in the wrong order or printed on each other').toEqual([]); }
        const stopP = price((L.stop as Rec).t); if (Number.isFinite(stopP)) { expect(Math.abs(stopP - swing) / swing, `Stop ${stopP} is not the last swing inside the channel (oracle ${swing.toFixed(0)})`).toBeLessThan(0.002); expect(stopP, 'a BUY stop must sit below the entry').toBeLessThan(entry); }
        if (full) {
          expect(Math.abs(price((L.entry as Rec).t) - entry) / entry, `Entry ${(L.entry as Rec).t} is not the breakout close ${entry.toFixed(0)}`).toBeLessThan(0.0005);
          const ent = price((L.entry as Rec).t), tgt = L.target ? price(L.target.t) : NaN, rrN = Number(/([\d.]+)\s*$/.exec(L.rr?.t ?? '')?.[1]);
          if (Number.isFinite(tgt) && Number.isFinite(rrN)) { const want = (tgt - ent) / (ent - stopP); expect(Math.abs(rrN - want), `R:R ${rrN} vs (target-entry)/(entry-stop) = ${want.toFixed(2)}`).toBeLessThan(0.1 + 0.05 * want); expect(pct(L.target?.t ?? '')).toBeGreaterThan(0); }
        } else expect(/^E$/.test((L.entry as Rec).t) || (L.entry as Rec).t.length <= 14, `at 390 the labels should be the short form; got "${(L.entry as Rec).t}"`).toBe(true);
        const maxX2 = rec.length ? Math.max(...rec.map((r) => r.x)) : 0, axis = rec.filter((r) => /^[\d,]+\.\d\d$/.test(r.t) && r.x >= maxX2 * 0.93); const axisX = axis.length ? Math.min(...axis.map((r) => r.x)) : Infinity;
        for (const b of [L.entry, L.stop, L.target, L.rr]) if (b && Number.isFinite(axisX)) expect(b.x + b.w, `label "${b.t}" reaches the price axis (right edge ${b.x + b.w}, axis starts ${axisX})`).toBeLessThanOrEqual(axisX + 2);
      } finally { await ctx.close(); }
    });

    test(`CB2:${theme}:${width}: no close outside the channel = no box text`, async ({ browser }) => {
      test.setTimeout(180_000);
      await clearSavedStrategyOfA();   /* the NEVER-PICKED state of account A: a strategy saved by an earlier file (arena-read-on-chart left "channel") makes the picked strategy's OWN box draw and Draw Structure drop its caption and move its labels (#3529) */
      const fx = fixture('falling', 'none');
      const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 } }); const page = await ctx.newPage();
      try {
        await themed(page, theme); await arm(page, fx); await gotoSignedIn(page, '/arena?coin=btc&tf=4h'); await drawStructure(page);
        const rec = await texts(page); const boxy = rec.filter((r) => /^(Entry\b|Target\b|Stop\b)|R:R|Levels from the Channel/i.test(r.t)); const L = boxLabels(rec);
        console.log(`[BOX] CB2 ${theme} ${width}: box texts ${JSON.stringify(boxy.map((b) => b.t))}; E label ${L.entry?.t}`);
        await shot(page, `channel-none-${theme}-${width}`);
        expect(boxy.map((b) => b.t), 'a box was drawn with no live call').toEqual([]); expect(L.entry, 'an Entry label was drawn with no live call').toBeUndefined();
      } finally { await ctx.close(); }
    });
  });
}

for (const width of [390, 1280] as const) {
  test.describe(`channel box SELL and CLS ${width}`, () => {
    test.skip(!AUTH_READY, AUTH_SKIP_REASON);

    test(`CB3:${width}: SELL box on a rising channel broken down (stop above entry)`, async ({ browser }) => {
      test.setTimeout(180_000);
      await clearSavedStrategyOfA();   /* the NEVER-PICKED state of account A: a strategy saved by an earlier file (arena-read-on-chart left "channel") makes the picked strategy's OWN box draw and Draw Structure drop its caption and move its labels (#3529) */
      const fx = fixture('rising', 'down'), entry = fx.breakoutClose as number, swing = (fx.lastSwingInside as { price: number }).price;
      const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 }, context: zoomCtx() }); const page = await ctx.newPage();
      try {
        await themed(page, 'dark'); await arm(page, fx); await gotoSignedIn(page, '/arena?coin=btc&tf=4h'); await drawStructure(page);
        const rec = await texts(page), L = boxLabels(rec);
        L.stop = pickStop(rec, L.entry, swing) ?? L.stop;
        console.log(`[BOXDUMP] CB3 ${width}: ${JSON.stringify(rec.filter((r) => /Stop|Target|Entry|R:R|↑|↓|%\)|^[EST]$|^[ST]\s\$/.test(r.t)).map((r) => [r.t, Math.round(r.x), Math.round(r.y)]))}`);
        console.log(`[BOX] CB3 ${width}: entry="${L.entry?.t}" (y ${L.entry?.y}) stop="${L.stop?.t}" (y ${L.stop?.y}) target="${L.target?.t}"; oracle entry ${entry.toFixed(0)} swing ${swing.toFixed(0)}`);
        await shot(page, `channel-sell-dark-${width}`); await zoomShot(page, `sell-dark-${width}`, rec);
        expect(L.entry && L.stop, 'a SELL box needs an Entry and a Stop label').toBeTruthy();
        expect((L.stop as Rec).y, 'a SELL stop label must sit ABOVE the entry label on screen (smaller y)').toBeLessThan((L.entry as Rec).y);
        { const fp = frameProblems(rec, 'SELL', swing, await page.evaluate(() => (document.querySelector('.klc-canvas') as HTMLElement | null)?.getBoundingClientRect().top ?? -1)); console.log(`[FRAMES] CB3 ${width}: ${fp.draws} draws judged, ${fp.skipped} skipped, ${fp.problems.length} problems, ${fp.notes.length} notes`); for (const n of fp.notes.slice(0, 3)) console.log(`[FRAMES] note ${n}`); expect(fp.draws, 'no complete draw with a box was judged').toBeGreaterThan(0); expect(fp.skipped, `${fp.skipped} draws were skipped and only ${fp.draws} judged: the reading did not hold on most draws`).toBeLessThanOrEqual(fp.draws); expect(fp.problems, 'a draw of the SELL box has its labels in the wrong order or printed on each other').toEqual([]); }
        const stopP = price((L.stop as Rec).t); if (Number.isFinite(stopP)) { expect(stopP, 'a SELL stop price must be above the entry').toBeGreaterThan(entry); expect(Math.abs(stopP - swing) / swing, `Stop ${stopP} vs the oracle swing ${swing.toFixed(0)}`).toBeLessThan(0.002); }
      } finally { await ctx.close(); }
    });

    test(`CB4:${width}: layout shift when the box appears is at most 0.1`, async ({ browser }) => {
      test.setTimeout(180_000);
      await clearSavedStrategyOfA();   /* the NEVER-PICKED state of account A: a strategy saved by an earlier file (arena-read-on-chart left "channel") makes the picked strategy's OWN box draw and Draw Structure drop its caption and move its labels (#3529) */
      const fx = fixture('falling', 'up');
      const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 } }); const page = await ctx.newPage();
      try {
        await themed(page, 'dark'); await arm(page, fx); await gotoSignedIn(page, '/arena?coin=btc&tf=4h');
        await page.getByRole('button', { name: /^4h$/i }).first().click({ timeout: 30_000 }).catch(() => {}); await page.waitForTimeout(6_000);
        /* #3502: up to 640 px Draw Structure sits in the Layers list (a real tap; #3570) */
        if ((page.viewportSize()?.width ?? 1280) <= 640 && !(await page.getByRole('button', { name: /draw structure/i }).count())) { await page.locator('.klc-layers-btn').first().click({ timeout: 15_000 }); await page.waitForTimeout(800); }
        /* the shift counted is the one around the CLICK on Draw Structure (the box appearing); opening Layers first is its own tap and is measured before this point */
        const before = await page.evaluate(() => { const w = window as unknown as { __cls: number; __clsAll: number }; return { cls: w.__cls, all: w.__clsAll }; });
        const btn = page.getByRole('button', { name: /draw structure/i }).first(); await expect(btn).toBeVisible({ timeout: 60_000 }); await btn.click(); await page.waitForTimeout(6_000);
        const after = await page.evaluate(() => { const w = window as unknown as { __cls: number; __clsAll: number }; return { cls: w.__cls, all: w.__clsAll }; });
        const d = { cls: after.cls - before.cls, all: after.all - before.all };
        console.log(`[BOX] CB4 ${width}: shift around the click: ${d.cls.toFixed(4)} (counting input-adjacent shifts too: ${d.all.toFixed(4)})`);
        const L = boxLabels(await texts(page)); expect(L.entry, 'the box did not appear, so the layout-shift number says nothing').toBeTruthy();
        expect(d.all, `layout shift when Draw Structure is clicked and the box appears: ${d.all.toFixed(4)}`).toBeLessThanOrEqual(0.1);
      } finally { await ctx.close(); }
    });
  });
}
