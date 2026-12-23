/**
 * THE BOX MUST NOT TAKE THE CHART AWAY FROM THE USER (PM, release #3529 round 5): the position box (Draw Structure's or the picked strategy's own) is drawn over the chart; what lies under it must still work.
 *   R   the channel's two rails (overlay strategyPolyline, one chip each: "Channel top", "Channel bottom") exist exactly once each, in every state where a channel exists, after a change of timeframe,
 *       of coin and (picked) of strategy, with and without the Channel strategy picked
 *   A   the user's price alert on the chart (overlay horizontalStraightLine, lock false) can be grabbed where the box is drawn and dragged: the alert is saved at the new price (PATCH /api/price-alerts)
 *   D   a drawing of the user (horizontal line, saved in localStorage lhq_chart_drawings_<coin>) can be grabbed where the box is drawn and dragged; the new place is saved and still there after a reload
 * Run on a build without the PR (qa 2bd411e1f) and on the PR head; a failure that is the same on both is not the PR's (reported, not held).
 */
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { AUTH_READY, AUTH_SKIP_REASON, signedInContext, gotoSignedIn, openStrategyPanel, pickStrategy } from './_auth';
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
  /* #3502: up to 640 px the toolbar's own tool buttons are not drawn and Draw Structure sits behind More: open it with a real tap, as a person does */
  if ((page.viewportSize()?.width ?? 1280) <= 640 && !(await page.getByRole('button', { name: /draw structure/i }).count())) { const more = page.locator('.klc-more-btn').first(); await more.click({ timeout: 15_000 }); await page.waitForTimeout(800); }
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

type Ov = { id: string; name: string; groupId: string | null; paneId: string; lock: boolean; extendData: unknown; points: Array<{ value?: number }>; pixels: Array<{ x: number | null; y: number | null }> };
const overlays = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays: unknown[] } | null } }).__LHQ_QA_CHART__?.get()?.overlays ?? []) as Ov[]);
const canvasBox = (page: Page) => page.evaluate(() => { const r = (document.querySelector('.klc-canvas') as HTMLElement | null)?.getBoundingClientRect(); return r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null; });
const ENTRY = 71_966, STOP = 70_254;   /* the BUY fixture's box: an alert / a drawing at 71,000 lies INSIDE it */
const INSIDE = 71_000;

async function openBox(page: Page, fx: ChannelFixture, opts: { picked: boolean; alert?: boolean; drawing?: boolean }) {
  const patches: number[] = [];
  if (opts.alert) {
    await page.route('**/api/price-alerts*', async (r) => {
      const m = r.request().method(); const u = new URL(r.request().url());
      if (m === 'GET' && !u.searchParams.get('id')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [{ id: 'qa-chart-alert-1', coin: 'btc', target_price: INSIDE, direction: 'above', label: 'qa' }] }) });
      if (m === 'PATCH') { try { patches.push(Number(JSON.parse(r.request().postData() ?? '{}').target_price)); } catch { /* ignore */ } return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) }); }
      return r.fallback();
    });
  }
  if (opts.drawing) await page.addInitScript((v) => { try { if (!localStorage.getItem('lhq_chart_drawings_btc')) localStorage.setItem('lhq_chart_drawings_btc', JSON.stringify([{ name: 'horizontalStraightLine', points: [{ value: v }], lock: false }])); } catch { /* private */ } }, INSIDE);
  await arm(page, fx); await gotoSignedIn(page, '/arena?coin=btc&tf=4h');
  if (opts.picked) { await openStrategyPanel(page); await pickStrategy(page, 'channel'); await page.waitForTimeout(2_000); }
  await drawStructure(page);
  return { patches };
}

/** The user's lines on the chart that can be moved: horizontal lines with lock false, by kind. */
const movable = async (page: Page) => (await overlays(page)).filter((o) => o.name === 'horizontalStraightLine' && o.lock === false && o.paneId === 'candle_pane');

async function dragLine(page: Page, yPage: number, x: number, dy: number) {
  await page.mouse.move(x, yPage); await page.waitForTimeout(250); await page.mouse.down();
  for (let i = 1; i <= 10; i++) { await page.mouse.move(x, yPage + (dy * i) / 10); await page.waitForTimeout(40); }
  await page.mouse.up(); await page.waitForTimeout(800);
}

const railState = async (page: Page) => {
  const ov = (await overlays(page)).filter((o) => o.name === 'strategyPolyline');
  const rec = await texts(page); const frames = new Map<string, Rec[]>(); for (const r of rec) if (r.f) { const a = frames.get(r.f); if (a) a.push(r); else frames.set(r.f, [r]); }
  const last = [...frames.entries()].filter(([, rs]) => rs.some((r) => /^Channel (top|bottom)$/.test(r.t))).pop();
  const chips = (t: string) => (last ? last[1].filter((r) => r.t === t).length : 0);
  return { lines: ov.length, groups: [...new Set(ov.map((o) => o.groupId))], top: chips('Channel top'), bottom: chips('Channel bottom') };
};
const railsMsg = (s: Awaited<ReturnType<typeof railState>>) => `lines ${s.lines} (groups ${JSON.stringify(s.groups)}), chip "Channel top" x${s.top}, "Channel bottom" x${s.bottom}`;

test.describe('The box does not take the chart away', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.describe.configure({ timeout: 720_000 });   /* the rails test makes six changes with 12 s of waiting each, twice per state: it ended at the 300 s limit ("locator.click: Test ended") on the first run */
  const fx = () => fixture('falling', 'up');

  for (const picked of [false, true]) test(`R. rails once each after a change of timeframe, coin${picked ? ' and strategy' : ''} (${picked ? 'Channel picked' : 'Draw Structure, nothing picked'})`, async ({ browser }) => {
    await clearSavedStrategyOfA();
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); const page = await ctx.newPage();
    try {
      await openBox(page, fx(), { picked }); await page.waitForTimeout(3_000);
      const bad: string[] = [];
      /* WHAT A CHANGE DOES (PM, round 5): after every change the Draw Structure click is made again in BOTH states (the doubling needs "picked AND Draw Structure": picking Channel and then clicking Draw Structure draws the strategy's rails a second time); the change itself is asserted before anything is counted. */
      const check = async (step: string, expectUrl?: RegExp) => {
        await page.waitForTimeout(3_000);
        if (expectUrl && !expectUrl.test(page.url())) bad.push(`${step}: the change did not happen (address ${page.url().replace(/^https?:\/\/[^/]+/, '')})`);
        await drawStructure(page);   /* the click that makes the doubling possible when a strategy is picked */
        await page.evaluate(() => { (window as unknown as { __texts: unknown[] }).__texts = []; });
        await page.setViewportSize({ width: 1280, height: 897 }); await page.waitForTimeout(600); await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(1_200);   /* force a redraw so the chips are in the recording */
        const s = await railState(page); console.log(`[RAILS] ${picked ? 'picked' : 'never'} ${step}: ${railsMsg(s)}; address ${page.url().replace(/^https?:\/\/[^/]+/, '')}`);
        if (s.lines !== 2) bad.push(`${step}: ${s.lines} rail lines (want 2)`); if (s.top !== 1) bad.push(`${step}: chip "Channel top" drawn ${s.top} times (want 1)`); if (s.bottom !== 1) bad.push(`${step}: chip "Channel bottom" drawn ${s.bottom} times (want 1)`);
      };
      const changeCoin = async (id: 'eth' | 'btc') => { await page.locator('[data-testid="scanner-trigger"] button').first().click({ timeout: 10_000 }).catch(() => {}); await page.waitForTimeout(800); const row = page.getByTestId(`scanner-row-${id}`); if (await row.count()) await row.click({ timeout: 8_000 }).catch(() => {}); else bad.push(`coin: no row scanner-row-${id} in the coin list`); };
      await check('opened');
      await page.getByRole('button', { name: /^1h$/i }).first().click({ timeout: 20_000 }); await check('timeframe 1h');
      await page.getByRole('button', { name: /^4h$/i }).first().click({ timeout: 20_000 }); await check('timeframe back to 4h');
      await changeCoin('eth'); await check('coin ETH', /coin=eth/i);
      await changeCoin('btc'); await check('coin back to BTC', /coin=btc/i);
      if (picked) { await pickStrategy(page, 'ema_cross'); await page.waitForTimeout(2_000); await pickStrategy(page, 'channel'); await check('strategy ema_cross and back to channel'); }
      expect(bad, 'the channel rails are missing or doubled in some state').toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });

  for (const picked of [false, true]) test(`A. the chart alert under the box can be dragged (${picked ? 'Channel picked' : 'Draw Structure'})`, async ({ browser }) => {
    await clearSavedStrategyOfA();
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); const page = await ctx.newPage();
    try {
      const { patches } = await openBox(page, fx(), { picked, alert: true }); await page.waitForTimeout(3_000);
      const mv = await movable(page); console.log(`[ALERT] ${picked ? 'picked' : 'never'}: movable horizontal lines ${mv.length}: ${JSON.stringify(mv.map((o) => ({ g: o.groupId, v: o.points[0]?.value, y: o.pixels[0]?.y })))}`);
      const alert = mv.find((o) => Math.abs((o.points[0]?.value ?? 0) - INSIDE) < 1); expect(alert, 'the chart alert line is not on the chart (the alert fixture did not load)').toBeTruthy();
      const cb = (await canvasBox(page))!; const rec = await texts(page); const L = boxLabels(rec); const boxX = L.entry ? L.entry.x + 20 : cb.x + cb.w * 0.6;
      const y = cb.y + (alert!.pixels[0].y as number); await dragLine(page, y, boxX, 30);
      console.log(`[ALERT] ${picked ? 'picked' : 'never'}: dragged at the box column x ${Math.round(boxX)}, y ${Math.round(y)} by +30 px: PATCH prices ${JSON.stringify(patches)}`);
      expect(patches.length, 'dragging the alert line where the box is drawn saved nothing: the box takes the mouse').toBeGreaterThan(0); expect(patches[patches.length - 1], 'the alert did not move down with the drag').toBeLessThan(INSIDE);
    } finally { await ctx.close().catch(() => {}); }
  });

  for (const picked of [false, true]) test(`D. a drawing of the user under the box can be dragged and stays after a reload (${picked ? 'Channel picked' : 'Draw Structure'})`, async ({ browser }) => {
    await clearSavedStrategyOfA();
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); const page = await ctx.newPage();
    try {
      await openBox(page, fx(), { picked, drawing: true }); await page.waitForTimeout(3_000);
      const mv = (await movable(page)).filter((o) => o.groupId !== null && Math.abs((o.points[0]?.value ?? 0) - INSIDE) < 1); console.log(`[DRAWING] ${picked ? 'picked' : 'never'}: drawings at ${INSIDE}: ${mv.length}`);
      expect(mv.length, 'the seeded drawing is not on the chart').toBeGreaterThan(0);
      const cb = (await canvasBox(page))!; const rec = await texts(page); const L = boxLabels(rec); const boxX = L.entry ? L.entry.x + 20 : cb.x + cb.w * 0.6;
      const y = cb.y + (mv[0].pixels[0].y as number); await dragLine(page, y, boxX, 30);
      const saved = await page.evaluate(() => localStorage.getItem('lhq_chart_drawings_btc')); const v1 = Number((JSON.parse(saved ?? '[]') as Array<{ points: Array<{ value?: number }> }>)[0]?.points[0]?.value);
      console.log(`[DRAWING] ${picked ? 'picked' : 'never'}: after the drag the saved drawing is at ${v1}`);
      expect(v1, 'the drag did not move the drawing (the box takes the mouse)').toBeLessThan(INSIDE - 1);
      await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(12_000);
      const after = (await movable(page)).filter((o) => o.groupId !== null).map((o) => o.points[0]?.value); console.log(`[DRAWING] ${picked ? 'picked' : 'never'}: after a reload the drawings are at ${JSON.stringify(after)}`);
      expect(after.some((v) => Math.abs((v ?? 0) - v1) < 1), 'the moved place did not survive a reload').toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });
});
