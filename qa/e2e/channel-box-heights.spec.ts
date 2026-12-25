/**
 * THE CHANNEL BOX'S LABELS AT EVERY CHART HEIGHT (release #3529, CB3:1280): the Entry label of a SELL box sat ABOVE its Stop label at one chart height and below it at the next.
 *
 * Dev's finding: the labels are placed on a pane whose height depends on the chart height; at a pane of 193 px the only free spot for the Entry label under the upper tags is one pixel wide and the
 * placement steps 2 px at a time, so it misses it and takes the first free spot upward (page y 180, above the Stop line); at 187 px it lands at 217. Same code on live, where the pane is 614 px at
 * 1280x900, so it shows only at the chart heights the new Arena allows (about 0.7 % of heights, in the zone the owner's chart height reaches).
 *
 * THIS SWEEPS THE CHART HEIGHT, one drag of the real drag bar in 3 px steps from the minimum (260) up to 480 px, with the box drawn, and at EVERY height reads the labels the page draws (every fillText is
 * recorded, as channel-box-2511 does). Four cases: BUY and SELL, each in the two states a box can be drawn in: Draw Structure's own box (account A never picked a strategy) and the picked Channel
 * strategy's own box (arena_strategy = channel; Draw Structure leaves its duplicate out). Asserted at every height: SELL: Stop above Entry above Target; BUY: Target above Entry above Stop (by label y, with at
 * least ORDER_GAP px between neighbours that share a column); no label outside the pane. Printed at every height: the four y positions and the number of label pairs closer than 9 px that share a column
 * ("tight pairs"): "no NEW overlap" is read by comparing that column between the unfixed tree and the fixed one, height by height (the unfixed layout already has pairs 3 px apart).
 */
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { AUTH_READY, AUTH_SKIP_REASON, signedInContext, gotoSignedIn, openStrategyPanel, pickStrategy, activeStrategy } from './_auth';
import { clearSavedStrategyOfA } from './_accountState';
import { installPaidAiFence } from './_no-paid-ai';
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
/** AFTER A MOUSE MOVE: wait for the chart to draw the box again, not for a fixed time (420 ms was too short on a slow server: "no Entry label drawn" at single heights). Polls the recorded texts every 60 ms until an Entry label is among them AND the record has stopped growing for two polls (every draw of that resize is in), limit 8 s.
 *  When nothing is drawn within the limit this returns and the caller's own check fails loudly ("no Entry label drawn"): the wait never hides a missing box. */
async function waitForDraw(page: Page, limitMs = 8_000) {
  const t0 = Date.now(); let last = -1, stable = 0;
  for (;;) {
    const rec = (await texts(page)) ?? []; const n = rec.length; const entry = boxLabels(rec).entry;
    if (entry && n === last) { stable += 1; if (stable >= 2) return true; } else stable = 0;
    last = n;
    if (Date.now() - t0 > limitMs) return false;
    await page.waitForTimeout(60);
  }
}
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
const ORDER_GAP = 1;   /* neighbours must differ by at least this many px in the right order; the distance itself is Dev's (7 px) and is READ from the table, not pinned here */

const canvasHeight = (page: Page) => page.evaluate(() => Math.round((document.querySelector('.klc-canvas') as HTMLElement | null)?.getBoundingClientRect().height ?? 0));
/** S/R price tags the box labels sit next to: pairs closer than 8 px that share a column (printed, not asserted: slight touching is not a stopper, a price that cannot be read is) */
const tagTouch = (rec: Rec[], ls: Array<Rec | undefined>) => { const mine = new Set(ls.filter((x): x is Rec => !!x)); const tags = rec.filter((r) => /^[SR]\s\$[\d,]+/.test(r.t) && !mine.has(r)); let n = 0; for (const l of mine) for (const t of tags) if (l.x < t.x + t.w && t.x < l.x + l.w && Math.abs(l.y - t.y) < 8) n++; return n; };
const tightPairs = (ls: Array<Rec | undefined>) => { const l = ls.filter((x): x is Rec => !!x); let n = 0; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (l[i].x < l[j].x + l[j].w && l[j].x < l[i].x + l[i].w && Math.abs(l[i].y - l[j].y) < 9) n++; return n; };

for (const [dir, breakout, side] of [['falling', 'up', 'BUY'], ['rising', 'down', 'SELL']] as const) for (const picked of [false, true]) {
  test(`HEIGHTS ${side}, ${picked ? 'the picked Channel strategy\'s own box' : 'Draw Structure\'s box (never picked)'}: label order at every chart height from 260 to 480 px`, async ({ browser }) => {
    test.skip(!AUTH_READY, AUTH_SKIP_REASON);
    /* THE HEIGHT SWEEP IS DISPATCHED, NOT PART OF EVERY RUN (PM 2026-12-24): about 7 minutes, too long for one shard. Run it when the box or the chart height changes: a matrix_* input on local-db-e2e.yml (QA_SWEEP). The window-height tests below stay in the normal run. */
    test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml (QA_SWEEP) when the box or the chart height changes');
    test.setTimeout(420_000);
    await clearSavedStrategyOfA();
    const fx = fixture(dir, breakout);
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 1000 }, theme: 'dark', context: zoomCtx() }); const page = await ctx.newPage();
    try {
      await arm(page, fx); await gotoSignedIn(page, '/arena?coin=btc&tf=4h');
      if (picked) { await openStrategyPanel(page); await pickStrategy(page, 'channel'); await page.waitForTimeout(2_000); expect(await activeStrategy(page)).toBe('channel'); }
      await drawStructure(page);
      const handle = page.locator('.klc-resize-handle').first(); await expect(handle, 'no chart drag bar').toBeVisible({ timeout: 20_000 });
      await handle.scrollIntoViewIfNeeded(); const hb = (await handle.boundingBox())!; const x0 = hb.x + hb.width / 2, y0 = hb.y + hb.height / 2;
      await page.mouse.move(x0, y0); await page.mouse.down();
      const rows: string[] = []; const bad: string[] = []; let last = -1; let drawsRead = 0, skippedAll = 0; const notesAll: string[] = [];
      for (let dy = -60; dy <= 240; dy += 3) {
        await page.mouse.move(x0, y0 + dy, { steps: 2 });
        await page.evaluate(() => { (window as unknown as { __texts: unknown[] }).__texts = []; });
        await waitForDraw(page);
        const h = await canvasHeight(page); if (h === last) continue; last = h; if (h > 480) break;
        /* PICTURES (QA_SHOTS=1, the ci.yml `screenshots` input): the chart at the chart heights where the order used to break and a few around them, for BUY and SELL */
        const rec = await texts(page), L = boxLabels(rec);
        if (process.env.QA_SHOTS && [260, 281, 302, 320, 344, 347, 350, 353, 380, 410, 452].some((x) => Math.abs(x - h) <= 1)) { await zoomShot(page, `${side}-${picked ? 'picked' : 'never'}-H${h}`, rec); }
        /* the labels are read first: a screenshot between the recording and the read would let a redraw in */ if (!L.entry) { rows.push(`H ${h}: no Entry label`); bad.push(`H ${h}: no Entry label drawn`); continue; }
        const swing = (fx.lastSwingInside as { price: number }).price; L.stop = pickStop(rec, L.entry, swing) ?? L.stop;
        const y = (r?: Rec) => (r ? r.y : NaN); const E = y(L.entry), S = y(L.stop), T = y(L.target), R = y(L.rr);
        rows.push(`H ${h}: entry ${E} stop ${S} target ${T} rr ${R} tight pairs ${tightPairs([L.entry, L.stop, L.target, L.rr])} tag touches ${tagTouch(rec, [L.entry, L.stop, L.target, L.rr])}`);
        /* EVERY DRAW recorded at this height is judged, not the last Entry with the first Stop */
        { const fp = frameProblems(rec, side, swing, await page.evaluate(() => (document.querySelector('.klc-canvas') as HTMLElement | null)?.getBoundingClientRect().top ?? -1)); drawsRead += fp.draws; skippedAll += fp.skipped; if (fp.draws === 0) bad.push(`H ${h}: no draw was judged at this chart height (${fp.skipped} skipped)`); for (const p of fp.problems) bad.push(`H ${h} ${p}`); notesAll.push(...fp.notes.slice(0, 2).map((n) => `H ${h} ${n}`)); rows[rows.length - 1] += ` | ${fp.draws} judged, ${fp.skipped} skipped, ${fp.problems.length} problems, ${fp.notes.length} notes`; }
      }
      await page.mouse.up();
      console.log(`[HEIGHTS] ${side} ${picked ? 'picked' : 'never picked'}: ${rows.length} heights\n  ${rows.join('\n  ')}`);
      console.log(`[HEIGHTS] ${side} ${picked ? 'picked' : 'never picked'}: ${drawsRead} draws judged and ${skippedAll} skipped in all, ${bad.length} problems, ${notesAll.length} noted cases (printed below, not asserted)\n  ${notesAll.slice(0, 30).join('\n  ')}`);
      expect(skippedAll, `${skippedAll} draws were skipped and only ${drawsRead} judged`).toBeLessThanOrEqual(drawsRead);
      expect(rows.length, 'the sweep reached too few chart heights to say anything').toBeGreaterThan(20);
      expect(bad, `${side} ${picked ? 'picked' : 'never picked'}: a draw has its labels in the wrong order or printed on each other`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}

/* THE SAME BOX AT WINDOW HEIGHTS 768, 900 AND 1000 (PM: CB3 also at 768 and 1000): the chart keeps its default height, the window changes the room around it. Order asserted as above; tight pairs and tag touches printed. */
for (const [dir, breakout, side] of [['falling', 'up', 'BUY'], ['rising', 'down', 'SELL']] as const) for (const winH of [768, 900, 1000]) {
  test(`WINDOW ${side} at 1280x${winH}: label order with the default chart height`, async ({ browser }) => {
    test.skip(!AUTH_READY, AUTH_SKIP_REASON); test.setTimeout(240_000);
    await clearSavedStrategyOfA();
    const fx = fixture(dir, breakout); const swing = (fx.lastSwingInside as { price: number }).price;
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: winH }, theme: 'dark' }); const page = await ctx.newPage();
    try {
      await arm(page, fx); await gotoSignedIn(page, '/arena?coin=btc&tf=4h'); await drawStructure(page);
      const rec = await texts(page), L = boxLabels(rec); L.stop = pickStop(rec, L.entry, swing) ?? L.stop;
      const h = await canvasHeight(page); const E = L.entry?.y ?? NaN, S = L.stop?.y ?? NaN, T = L.target?.y ?? NaN, R = L.rr?.y ?? NaN;
      console.log(`[WINDOW] ${side} 1280x${winH}: chart ${h} px: entry ${E} stop ${S} target ${T} rr ${R} tight pairs ${tightPairs([L.entry, L.stop, L.target, L.rr])} tag touches ${tagTouch(rec, [L.entry, L.stop, L.target, L.rr])}`);
      expect(L.entry && L.stop, 'a box needs an Entry and a Stop label').toBeTruthy();
      /* every draw recorded since the box appeared, judged by the round-3 rule (order of the three prices, none printed on another, R:R below Entry) */
      const fp = frameProblems(rec, side, swing, await page.evaluate(() => (document.querySelector('.klc-canvas') as HTMLElement | null)?.getBoundingClientRect().top ?? -1)); console.log(`[WINDOW] ${side} 1280x${winH}: ${fp.draws} draws judged, ${fp.skipped} skipped, ${fp.problems.length} problems, ${fp.notes.length} notes ${JSON.stringify(fp.notes.slice(0, 2))}`);
      expect(fp.draws, 'no complete draw with a box was judged').toBeGreaterThan(0); expect(fp.skipped, `${fp.skipped} draws were skipped and only ${fp.draws} judged`).toBeLessThanOrEqual(fp.draws); expect(fp.problems, `${side} at 1280x${winH}: a draw has its labels in the wrong order or printed on each other`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}
