/* THE ARENA MATRIX RUNNER (owner, 2026-12-21; tracker #3454). Runs the cases of qa/e2e/_arenaMatrix.ts, one shard per job, on the runner's local database with synthetic candles.
 * Env: MATRIX_PLAN pro|free, MATRIX_SHARD i/n, MATRIX_KINDS a,b (empty = all), MATRIX_LIMIT N (first N cases, for calibration).
 * Each case: open /arena?coin=&tf= as the plan's fixture, set the strategy, layers and indicators through the page's own controls, let the chart settle, then check, through the page and through the chart's read-only seam (window.__LHQ_QA_CHART__, dev builds only):
 *   E  no page error and no console error beyond the runner's known noise
 *   C  the chart holds candles for THIS coin and timeframe
 *   T  the timeframe button is on (a Free account's locked timeframes answer with the upgrade state instead)
 *   S  the picked strategy is the chart's strategy, and what it draws is there or its stated empty state is
 *   L  every switch reads as it was set, and a layer that is OFF has nothing of it on the chart
 *   I  every indicator that was switched on is on the chart with one result per candle (Free: the second one is refused)
 *   O  the texts the chart really draws (canvas glyph boxes; S/R price tags with their padded background) do not hide each other; strict on every pair, NO exception list (qa/e2e/_labelOverlap.ts)
 *      DATA: the page gets NO live feed and no live candle or price read (sockets closed, kline-batch / coinbase-price / price-backup / agg-trades refused), so the last candle is the served series' own. With the runner's test feed the last candle falls to about 49,400 next to a 69,000 series, the price scale is squeezed, and the S/R price tags at the right edge sit on top of each other in nearly every cell: that would turn almost the whole matrix red for ONE old fault and hide a new one. That old tag fault on a squeezed scale (R/R and S/S tags touching by 4 to 6 px, the same on live and on the release, QA 26 Dec) is a row for the next release, not an exception here.
 * A failed check is NOT an exception: it is written as a [MATRIXFAIL] line (coin, tf, strategy, layers, indicators, the check, what was seen) with a screenshot, so one run lists every failure; the test fails at the end. Duplicates are grouped by the check and the symptom in the table. */
import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { signedInContext, gotoSignedIn, openStrategyPanel, pickStrategy } from './_auth';
import { stallGuard, STALLED } from './_stall';
import { allCells, shard, LAYER_PRESETS, type Cell } from './_arenaMatrix';
import { overlapProblems, isTag } from './_labelOverlap';
import { FREE_SIGNAL_COINS } from '../../lib/signalCoinGate.ts';

/* A QA SWEEP, NEVER PART OF THE DEFAULT SUITE (the 16-shard regression runs every spec file: this one would run the whole sweep in each shard). It runs only when the matrix_* inputs of local-db-e2e.yml are used, which set QA_SWEEP. */
test.skip(!process.env.QA_SWEEP, 'a QA sweep: dispatch local-db-e2e.yml with the matrix_* inputs (matrix_plan / matrix_shard / matrix_only)');

const PLAN = (process.env.MATRIX_PLAN === 'free' ? 'free' : 'pro') as 'pro' | 'free';
const [SI, SN] = (process.env.MATRIX_SHARD ?? '1/1').split('/').map(Number);
const KINDS = (process.env.MATRIX_KINDS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const LIMIT = Number(process.env.MATRIX_LIMIT ?? 0);
const VW = Number(process.env.MATRIX_VW || 1280);   /* 390 = the phone pass: the same cells, plus no sideways scroll */
const ONLY = process.env.MATRIX_ONLY ? new RegExp(process.env.MATRIX_ONLY) : null;
const CELL_MS = Number(process.env.MATRIX_CELL_MS ?? 240_000);
let lastBeat = Date.now();
let step = 'start';
/* runner noise, not product (no live market feed, no AI key, no sockets) */
const NOISE = /WebSocket connection to 'wss:\/\/stream\.binance|status of 50[023]|status of 40[134]|ERR_(NAME_NOT_RESOLVED|INTERNET_DISCONNECTED|CONNECTION)|Failed to load resource: net::|favicon|\/api\/(cmc|news|funding-calendar)/i;

const init = () => { setInterval(() => console.log('[beat]'), 1000);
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
type Snap = { coin: string; tf: string; strategy: string | null; candles: Array<{ close: number }>; indicators: Array<{ name: string; result: unknown[] }>; overlays: Array<{ id: string; name: string; groupId: string | null; label: string | null; visible: boolean; pixels: Array<{ x: number | null; y: number | null }>; extendData: unknown }>; layers: Record<string, boolean> };
const snapOf = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<Snap | null>;

interface Fail { cell: string; plan: string; coin: string; tf: string; strategy: string; layers: string; indicators: string; check: string; saw: string; shot?: string }
const fails: Fail[] = []; const notes = new Map<string, number>(); const taxonomy = new Map<string, Map<string, number>>();
const note = (k: string) => notes.set(k, (notes.get(k) ?? 0) + 1);

/** A LAYER, THE WAY A PERSON PRESSES IT (#3498): from 981 px the layers are buttons in the chart toolbar (aria-pressed); below that they are the switches in the Strategy tab. The old version always looked for the panel switch; at 1280 that switch sits in the CLOSED panel, the click waited for it to become visible and every non-default layer cell hung 90 s (run 51820089492 and 11 more). */
const LAYER_TOOLBAR: Record<string, RegExp> = { 'S/R': /^\s*S\/R/i, 'EMA ribbon': /^\s*EMA ribbon/i, RSI: /^\s*RSI/i, 'Liq clusters': /^\s*Liq/i };
async function setSwitch(page: Page, name: string, want: boolean): Promise<string | null> {
  const tb = page.locator('[data-arena-part="chart-controls"] button, .klc-tool-btn').filter({ hasText: LAYER_TOOLBAR[name] }).first();
  let chip = tb; let inToolbar = true;
  if (!(await tb.isVisible().catch(() => false))) { await openStrategyPanel(page); inToolbar = false; chip = page.locator('button[role="switch"]').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'i') }).first(); }
  if (!(await chip.count())) return `no ${name} switch`;
  if (/arena-deep-locked/.test((await chip.getAttribute('class')) ?? '')) { note(`locked-switch:${name}`); return 'LOCKED'; }
  if (await chip.isDisabled()) return want ? `${name} switch disabled (not drawn on this coin)` : null;
  const on = ((await chip.getAttribute('aria-pressed')) ?? (await chip.getAttribute('aria-checked'))) === 'true';
  note(inToolbar ? 'layer-via-toolbar' : 'layer-via-panel');
  if (on !== want) { await chip.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {}); await chip.click({ timeout: 10_000 }); await page.waitForTimeout(250); }   /* a covered or hidden button fails in 10 s with the reason, it does not hang the cell */
  return null;
}
/** A LOCKED LAYER ON A FREE ACCOUNT (PM, 26 Dec; arena/page.tsx: a press on S/R or Liq goes to openLayersGate when layersLocked): the press must OPEN THE UPGRADE WINDOW, the layer stays off (the caller treats it as locked: no line may be on the chart), and Escape must close the window and bring the page back, so the cell goes on with the other layers. */
async function pressLockedLayer(page: Page, name: string, problems: string[]): Promise<string | null> {
  const tb = page.locator('[data-arena-part="chart-controls"] button, .klc-tool-btn').filter({ hasText: LAYER_TOOLBAR[name] }).first();
  let chip = tb; if (!(await tb.isVisible().catch(() => false))) { await openStrategyPanel(page); chip = page.locator('button[role="switch"]').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'i') }).first(); }
  if (!(await chip.count())) return `no ${name} switch`;
  if (/arena-deep-locked/.test((await chip.getAttribute('class')) ?? '')) { note(`locked-switch:${name}`); return 'LOCKED'; }
  if (await chip.isDisabled()) { note(`locked-disabled:${name}`); return 'LOCKED'; }
  const gate = page.locator('[role="dialog"][aria-modal="true"]').first();
  try { await chip.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {}); await chip.click({ timeout: 10_000 }); } catch (e) { problems.push(`L|${name} on a locked coin cannot be pressed: ${String(e).replace(/\u001b\[[0-9;]*m/g, '').replace(/\s+/g, ' ').slice(0, 300)}`); return 'LOCKED'; }
  const opened = await gate.waitFor({ state: 'visible', timeout: 6_000 }).then(() => true, () => false);
  if (!opened) problems.push(`L|pressing ${name} on a locked coin (Free) did not open the upgrade window`);
  else { await page.keyboard.press('Escape'); const closed = await gate.waitFor({ state: 'hidden', timeout: 6_000 }).then(() => true, () => false); if (!closed) { problems.push(`L|Escape did not close the upgrade window opened by ${name}`); await page.reload().catch(() => {}); } note(`locked-gate-ok:${name}`); }
  await page.waitForTimeout(300); return 'LOCKED';
}
async function setStructure(page: Page, want: boolean) {
  const b = page.locator('button.klc-tool-btn[title="Toggle market structure breaks"]').first();
  if (!(await b.count())) return 'no Structure button';
  if (!(await b.isVisible())) { note('phone-no-structure-button'); return null; }   /* on a phone the chart toolbar hides S/R, Structure and Draw by design (globals.css: .klc-tool-btn:not(.klc-tf-btn)... display:none) */
  if (await b.isDisabled()) { note('structure-button-disabled'); return want ? 'Structure button disabled (not drawn on this coin or plan)' : null; }
  if (((await b.getAttribute('aria-pressed')) === 'true') !== want) {
    /* a button a person cannot press fails in 10 s WITH THE REASON (covered by what, not enabled, ...), it does not hang the cell for 90 s */
    try { await b.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {}); await b.click({ timeout: 10_000 }); } catch (e) { return `Structure button cannot be pressed: ${String(e).replace(/\u001b\[[0-9;]*m/g, '').replace(/\s+/g, ' ').slice(0, 420)}`; }
    await page.waitForTimeout(250);
  }
  return null;
}
async function run(page: Page, c: Cell, problems: string[]) {
  const seen: string[] = []; const onErr = (e: Error) => seen.push(`pageerror ${e.message}`.slice(0, 160)); const onCon = (m: { type(): string; text(): string }) => { if (m.type() === 'error' && !NOISE.test(m.text())) seen.push(`console ${m.text()}`.slice(0, 160)); };
  page.on('pageerror', onErr); page.on('console', onCon);
  page.on('response', (r) => { if (r.status() >= 400 && !/stream\.binance|fstream|favicon/.test(r.url())) console.log('[ARENAMATRIX] http ' + r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/([?&](?:token|key|apikey)=)[^&]+/gi, '$1x').slice(0, 220)); });
  try {
    step = 'open'; await gotoSignedIn(page, `/arena?coin=${c.coin}&tf=${c.tf}`); await openStrategyPanel(page);
    const tfBtn = page.locator('button.klc-tf-btn', { hasText: new RegExp(`^${c.tf}$`) }).first();
    await tfBtn.waitFor({ state: 'visible', timeout: 60_000 });
    const locked = /pro/i.test((await tfBtn.getAttribute('title')) ?? '') && c.plan === 'free';
    /* T: timeframe */
    if (!locked) { await expect.poll(async () => /\bon\b/.test((await tfBtn.getAttribute('class')) ?? ''), { timeout: 20_000 }).toBe(true).catch(() => problems.push(`T|timeframe button ${c.tf} is not on after opening the page`)); }
    else note(`free-locked-tf:${c.tf}`);
    /* strategy */
    /* THE STRATEGY ROW IS THE ONE PICKER (#3496 / #3498, 22 Dec: the dropdown is gone; this step still waited for it, so every cell of the first final run died here after 30 s, 25 Dec) */
    step = 'strategy'; const rowBtns = page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]'); await rowBtns.first().waitFor({ state: 'visible', timeout: 30_000 });
    let strategyLocked = false;
    if (c.strategy !== 'auto') {
      const sb = page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${c.strategy}"]`).first();
      if (!(await sb.count())) { problems.push(`S|${c.strategy} is not in the strategy row`); strategyLocked = true; }
      else if (await sb.isDisabled()) { strategyLocked = true; note(`strategy-greyed:${c.strategy}:${c.tf}`); const why = `${(await sb.getAttribute('title')) ?? ''} ${(await sb.getAttribute('aria-label')) ?? ''}`.trim(); if (why.length < 12) problems.push(`S|${c.strategy} is greyed out at ${c.tf} on ${c.coin} with no reason shown`); }
      else { await pickStrategy(page, c.strategy).catch((e) => problems.push(`S|could not pick ${c.strategy}: ${String(e).slice(0, 80)}`)); await page.waitForTimeout(600); }
    }
    /* layers */
    const L = LAYER_PRESETS[c.layers]; const FREE_LOCKED = c.plan === 'free' && !(FREE_SIGNAL_COINS as readonly string[]).includes(c.coin);   /* a Free account on a coin outside FREE_SIGNAL_COINS: S/R and Liq are locked (arena/page.tsx layersLocked) */
    step = 'layers'; const lockedLayers = new Set<string>();
    for (const [layer, name] of [['sr', 'S/R'], ['ema', 'EMA ribbon'], ['rsi', 'RSI'], ['liq', 'Liq clusters']] as const) { const r = FREE_LOCKED && L[layer] && (layer === 'sr' || layer === 'liq') ? await pressLockedLayer(page, name, problems) : await setSwitch(page, name, L[layer]); if (r === 'LOCKED') lockedLayers.add(layer); else if (r && !/not drawn/.test(r)) problems.push(`L|${r}`); else if (r) note(`liq-unavailable:${c.coin}`); }
    const sr = await setStructure(page, L.structure); if (sr) problems.push(`L|${sr}`);
    /* indicators */
    const want = c.indicators === 'none' ? [] : c.indicators.split('+').flatMap((id) => (id === 'all-on' || id.length > 4 ? [] : [id.toUpperCase()]));
    const ids = c.indicators === 'none' ? [] : c.indicators.includes('+') ? c.indicators.split('+') : [c.indicators];
    const sets: Record<string, string[]> = { 'all-on': ['SMA', 'SAR', 'MACD', 'BOLL'], 'sma-boll': ['SMA', 'BOLL'], 'macd-sar': ['MACD', 'SAR'] }; void want;
    const target = ids.flatMap((i) => sets[i] ?? [i.toUpperCase()]);
    step = 'indicators';
    for (const id of ['SMA', 'SAR', 'MACD', 'BOLL']) {
      const chip = page.locator(`[data-testid="strategy-indicator-${id}"]`); if (!(await chip.count())) { problems.push(`I|no chip for ${id}`); continue; }
      const on = (await chip.getAttribute('aria-pressed')) === 'true'; const w = target.includes(id);
      if (on !== w) { await chip.click(); await page.waitForTimeout(350); }
    }
    step = 'settle'; await page.waitForTimeout(1500);
    /* the strategy's call box names the picked strategy and is in one of its stated states (not stuck loading) */
    if (c.strategy !== 'auto' && !strategyLocked) {
      const box = page.locator('[data-testid="strategy-call-box"]');
      const ok = await expect.poll(async () => (await box.count()) > 0 && (await box.first().getAttribute('data-strategy')) === c.strategy && (await page.locator('[data-testid="strategy-call-loading"]').count()) === 0, { timeout: 45_000 }).toBe(true).then(() => true, () => false);
      if (!ok) { const have = (await box.count()) ? await box.first().getAttribute('data-strategy') : 'no call box'; const loading = (await page.locator('[data-testid="strategy-call-loading"]').count()) > 0; problems.push(`S|the strategy call box ${loading ? 'is still loading after 45 s' : `says ${have}, not ${c.strategy}`}`); }
      else { const st = await page.evaluate(() => { const g = (id: string) => !!document.querySelector(`[data-testid="${id}"]`); return g('strategy-call-verdict') ? 'verdict' : g('strategy-call-cant-run') ? 'cant-run' : g('strategy-call-lines-only') ? 'lines-only' : g('strategy-call-unavailable') ? 'unavailable' : g('strategy-call-tf-unavailable') ? 'tf-unavailable' : 'none'; }); note(`call-state:${st}`); if (st === 'none') problems.push('S|the strategy call box is up but shows none of its states'); }
    }
    step = 'read'; const snap = await expect.poll(() => snapOf(page), { timeout: 30_000 }).not.toBeNull().then(() => snapOf(page)).catch(() => null);
    if (!snap) { problems.push('C|the chart seam returned nothing: the chart did not start'); return; }
    /* C */
    if (snap.candles.length < 30) problems.push(`C|the chart holds ${snap.candles.length} candles`);
    if (snap.coin !== c.coin) problems.push(`C|the chart is on ${snap.coin}, not ${c.coin}`);
    if (!locked && snap.tf !== c.tf) problems.push(`T|the chart is on ${snap.tf}, not ${c.tf}`);
    /* L */
    /* THE RSI LAYER IS SHOWN WHEN THE PICKED STRATEGY NEEDS IT, whatever the person's own switch says (arena/page.tsx: showRsi={showRsi || pickedStrategyId === 'rsi_divergence'}; the Layers list names the strategy as the reason). So with rsi_divergence picked the chart MUST hold RSI and read the layer as on; with any other strategy it follows the switch (PM, 26 Dec; the first final run read this as a fault in 3 cells). */
    const rsiForced = c.strategy === 'rsi_divergence'; const wantLayer = (k: string, v: boolean) => (k === 'rsi' ? v || rsiForced : v);
    for (const [k, v] of Object.entries(L)) if (k !== 'liq' && !lockedLayers.has(k) && snap.layers[k] !== wantLayer(k, v)) problems.push(`L|layer ${k} reads ${snap.layers[k]} on the chart, set to ${v}${k === 'rsi' && rsiForced ? ' (the strategy forces it on)' : ''}`);
    /* what each layer draws: names found by calibration (srLevelLine, structureBreak, emaRibbonLine, the RSI pane); OFF = none of it, ON = some of it (sr, ema ribbon, rsi) */
    const has = (n: string) => snap.overlays.some((o) => o.name === n); const rsiHeld = snap.indicators.some((i) => i.name === 'RSI');
    if (!lockedLayers.has('sr') && !L.sr && has('srLevelLine')) problems.push('L|S/R is off but support/resistance lines are on the chart');
    if (!lockedLayers.has('sr') && L.sr && !has('srLevelLine')) problems.push('L|S/R is on but no support/resistance line is on the chart');
    if (!L.structure && has('structureBreak')) problems.push('L|Structure is off but structure breaks are on the chart');
    if (!lockedLayers.has('ema') && !L.ema && has('emaRibbonLine')) problems.push('L|EMA ribbon is off but its lines are on the chart');
    if (!lockedLayers.has('ema') && L.ema && !has('emaRibbonLine')) problems.push('L|EMA ribbon is on but its lines are not on the chart');
    if (!lockedLayers.has('rsi') && !L.rsi && !rsiForced && rsiHeld) problems.push('L|RSI is off but the chart still holds the RSI indicator');
    if (!lockedLayers.has('rsi') && (L.rsi || rsiForced) && !rsiHeld) problems.push(rsiForced && !L.rsi ? 'L|the strategy rsi_divergence needs RSI but the chart holds no RSI indicator' : 'L|RSI is on but the chart holds no RSI indicator');
    if (lockedLayers.has('sr') && has('srLevelLine')) problems.push('L|S/R is locked for this plan and coin but its lines are drawn');
    /* I */
    const held = new Map(snap.indicators.map((i) => [i.name, i]));
    for (const id of target) { const h = held.get(id); if (!h) { if (c.plan === 'free' && target.length > 1) continue; problems.push(`I|${id} is on but the chart holds no ${id}`); } else if (h.result.length !== snap.candles.length) problems.push(`I|${id} holds ${h.result.length} results for ${snap.candles.length} candles`); }
    for (const id of ['SMA', 'SAR', 'MACD', 'BOLL']) if (!target.includes(id) && held.has(id) && !(c.plan === 'free')) problems.push(`I|${id} is on the chart but was switched off`);
    /* L: a layer that is off has nothing of it on the chart (names are printed for calibration) */
    { const key = `layers=${c.layers} strategy=${c.strategy} ind=${c.indicators}`; const m = taxonomy.get(key) ?? new Map<string, number>(); for (const o of snap.overlays) { const k = `${o.name}${o.groupId ? '/' + o.groupId.replace(/[0-9_]{6,}/g, '#') : ''}`; m.set(k, (m.get(k) ?? 0) + 1); } taxonomy.set(key, m); }
    /* O: THE TEXTS THE CHART REALLY DREW must not hide each other (qa/e2e/_labelOverlap.ts: glyph boxes; an S/R price tag is judged with its padded background; NO exception list, every pair). The old check compared the labels' ANCHOR points with an estimated width, but the app moves the labels apart when it draws them (15 px steps), so it flagged readable pairs (PM, 26 Dec). */
    /* THE RECORD IS EMPTIED, ONE FULL REDRAW IS FORCED (a 1 px resize of the window and back), AND ONLY THAT DRAWING IS READ (PM, 26 Dec: a drawing from before the chart changed its height stayed in the record next to the new one, a pair of the same tag with itself 8 px apart) */
    { const vh = VW < 500 ? 844 : 900; await page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, unknown> }).__lhqTexts; m?.clear(); }); await page.setViewportSize({ width: VW, height: vh + 1 }); await page.waitForTimeout(500); await page.setViewportSize({ width: VW, height: vh }); await page.waitForTimeout(900); }
    { const rec = await page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, { text: string; x0: number; x1: number; y0: number; y1: number }> }).__lhqTexts; return m ? [...m.values()] : []; });
      const wanted = new Set([...snap.overlays.filter((o) => o.visible && o.label).map((o) => o.label as string)]); const items = rec.filter((d) => wanted.has(d.text) || isTag(d.text)); note(`O-items:${items.length >= 2 ? 'two-or-more' : 'fewer-than-two'}`);
      if (ONLY) { const pane = await page.evaluate(() => { const c = Array.from(document.querySelectorAll('.klc-canvas canvas, canvas')).map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(r.top)}`; }); return c.slice(0, 6).join(' '); }); console.log(`[ODUMP] ${c.id}: canvases ${pane}; drawn texts (y0-y1): ${items.map((d) => `${d.text.slice(0, 18)} ${d.y0.toFixed(1)}-${d.y1.toFixed(1)} x${d.x0.toFixed(0)}`).join(' | ')}`); }
      const probs = overlapProblems(items); if (probs.length) problems.push(`O|${probs[0]}${probs.length > 1 ? ` (+${probs.length - 1} more)` : ''}`); }
    /* W: no sideways scroll (the phone pass) */
    { const sw = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, i: innerWidth })); if (VW < 700 && sw.s > sw.i) problems.push(`W|the page is ${sw.s} px wide in a ${sw.i} px window`); }
    /* E */
    if (seen.length) problems.push(`E|${[...new Set(seen)].slice(0, 3).join(' ; ')}`);
  } finally { page.off('pageerror', onErr); page.off('console', onCon); }
}

test(`arena matrix ${PLAN} shard ${SI}/${SN}`, async ({ browser }, ti) => {
  test.setTimeout(150 * 60_000);
  let cells = shard(allCells().filter((c) => c.plan === PLAN && (KINDS.length === 0 || KINDS.includes(c.kind)) && (ONLY ? ONLY.test(c.id) : c.kind !== 'number' && c.kind !== 'invalid')), SI, SN);
  if (LIMIT > 0) cells = cells.slice(0, LIMIT);
  console.log(`[ARENAMATRIX] plan ${PLAN} shard ${SI}/${SN}: ${cells.length} cases`);
  const open = async (): Promise<{ ctx: BrowserContext; page: Page }> => { const ctx = await signedInContext(browser, PLAN === 'pro' ? 'a' : 'b', { viewport: { width: VW, height: VW < 500 ? 844 : 900 }, theme: 'dark' }); await ctx.addInitScript(init); const page = await ctx.newPage(); await page.routeWebSocket(/stream\.binance\.com|fstream\.binance\.com|stream\.bybit\.com|stream\.bytick\.com/, (ws) => { void ws.close(); }); await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());   /* FIT DATA: no live feed and no live candle or price read, so the last candle is the served series' own (see the header) */ page.on('crash', () => console.log('[ARENAMATRIX] the page CRASHED')); page.on('console', (m) => { if (m.text() === '[beat]') lastBeat = Date.now(); }); page.on('console', (m) => { if (/Maximum call stack|out of memory|Invalid array length|too much recursion|RangeError/i.test(m.text())) console.log(`[ARENAMATRIX] console: ${m.text().slice(0, 200)}`); }); return { ctx, page }; };
  let s = await open(); let n = 0; let finished = 0; const firstSteps: string[] = [];
  for (const c of cells) {
    if (n > 0 && n % 40 === 0) { await s.ctx.close().catch(() => {}); s = await open(); }
    n++; const problems: string[] = [];
    step = 'start'; const out = await stallGuard(CELL_MS, () => run(s.page, c, problems).catch((e) => { problems.push(`X|the case threw at step ${step}: ${String(e).slice(0, 140)}`); }));
    if (out === STALLED) { problems.push(`X|the case did not finish in ${CELL_MS / 1000} s (stuck at step ${step}; the page's own heartbeat last ticked ${Math.round((Date.now() - lastBeat) / 1000)} s ago: ${Date.now() - lastBeat > 8000 ? 'THE PAGE WAS FROZEN' : 'the page was alive, something never answered'})`); await s.ctx.close().catch(() => {}); s = await open(); }
    if (problems.length) {
      let shot: string | undefined; try { shot = `${c.id}`.replace(/[^a-z0-9._=+-]/gi, '_').slice(0, 120) + '.png'; await ti.attach(shot, { body: await s.page.screenshot({ animations: 'disabled' }), contentType: 'image/png' }); } catch { shot = undefined; }
      for (const p of problems) { const [check, saw] = [p.slice(0, p.indexOf('|')), p.slice(p.indexOf('|') + 1)]; fails.push({ cell: c.id, plan: c.plan, coin: c.coin, tf: c.tf, strategy: c.strategy, layers: c.layers, indicators: c.indicators, check, saw, shot }); console.log(`[MATRIXFAIL] ${JSON.stringify({ cell: c.id, check, saw })}`); }
    }
    finished++;
    console.log(`[CELLDONE] ${n}/${cells.length} ${c.id} ${problems.length ? 'FAIL ' + [...new Set(problems.map((x) => x.slice(0, x.indexOf('|'))))].join(',') : 'OK'}`);
    if (ONLY && !problems.length) { try { await ti.attach(`ok-${c.id}`.replace(/[^a-z0-9._=+-]/gi, '_').slice(0, 120) + '.png', { body: await s.page.screenshot({ animations: 'disabled' }), contentType: 'image/png' }); } catch { /* none */ } }
    /* A RUN WHERE EVERY CELL FAILS AT THE SAME STEP ENDS RED AT ONCE (PM, 25 Dec: the first final run lost 60 minutes on 75 cells that all died at the strategy step, and the cap cancelled the job): after the first 8 cells, if every one of them threw at the same step, stop and say so */
    if (n <= 8) { const m = problems.map((x) => /the case threw at step (\w+)/.exec(x)?.[1]).find(Boolean); firstSteps.push(m ?? ''); if (n === 8 && firstSteps.every((x) => x && x === firstSteps[0])) throw new Error(`[ARENAMATRIX] ABORT: the first 8 cells all failed at the same step (${firstSteps[0]}): the matrix cannot drive the page, so it stops here instead of running into the job cap`); }
    if (n % 25 === 0) console.log(`[ARENAMATRIX] ${n}/${cells.length} done, ${fails.length} failure lines so far`);
  }
  await s.ctx.close().catch(() => {});
  console.log(`[ARENAMATRIX] notes ${JSON.stringify(Object.fromEntries([...notes.entries()].slice(0, 80)))}`);
  for (const [k, m] of [...taxonomy.entries()].slice(0, 60)) console.log(`[ARENAMATRIX] overlays ${k}: ${JSON.stringify(Object.fromEntries(m))}`);
  await ti.attach('matrix-failures.json', { body: JSON.stringify(fails, null, 1), contentType: 'application/json' });
  console.log(`[ARENAMATRIX] DONE ${PLAN} ${SI}/${SN}: ${cells.length} cases, ${new Set(fails.map((f) => f.cell)).size} with a failure, ${fails.length} failure lines`);
  /* FEWER CELLS RUN THAN PLANNED IS A FAILURE (PM, 25 Dec): a shard that ends early or covers nothing must not read as a pass; a CANCELLED job (the 60-minute cap) never counts as passed, it has no result */
  expect(cells.length, 'this shard has no cells: the plan or the shard number is wrong').toBeGreaterThan(0);
  expect(finished, `only ${finished} of the ${cells.length} planned cells of this shard ran`).toBe(cells.length);
  expect(fails, 'the matrix found failures: see [MATRIXFAIL] lines and matrix-failures.json').toEqual([]);
});
