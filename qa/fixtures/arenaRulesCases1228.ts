/* THE HAND-MADE CASES FOR THE NEW ARENA SIGNAL RULES (QA, 28 Dec). Each case is a list of candles and the answer the build order's words give at its LAST candle (a Buy, a Sell, or none), with the oracle (arenaRules1228.ts) as the check that the case does what it was built for:
 *   - a positive case: the oracle says signal, and says the expected stop;
 *   - a negative case "just outside a limit": the oracle says none, AND with the one condition it is built to break switched off (`off`) the oracle says signal, so the case fails for that reason and no other.
 * Every case is also used mirrored (a Sell): prices reflected around the base price, taker flow swapped. Exactly-on-the-edge is not asserted by equality (float arithmetic of two programs may differ in the last digit): "just inside" is the limit less a millionth, "just outside" the limit plus a millionth.
 * Written from the words only. */
import { ema, sma, atrAt, fromCloses, flat, lin, mirror, emaStackSignals, crossSignals, cvdSignals, lastOnly, type C } from './arenaRules1228.ts';

export const P0 = 10_000;
export type RuleId = 'ema_stack' | 'ema_cross' | 'cvd_absorption';
export interface Case { id: string; rule: RuleId; what: string; candles: C[]; expect: { dir: 1 | -1; stop: number } | null; off?: string[] }
const EPS = 1e-6;
/** the flat stretch every EMA stack case opens with: the stack answers only after it has read enough candles */
const PRE = 700;
const solve = (f: (x: number) => number, lo: number, hi: number): number => { for (let k = 0; k < 220; k++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m; } return (lo + hi) / 2; };
const maxLine = (c: readonly C[], i: number) => { const cl = c.map((x) => x.close); return Math.max(...[...[20, 50, 100].map((n) => ema(cl, n)[i]), sma(cl, 200)[i]]); };

/* ======== EMA 20/50/100/200 ======== */
/** 1a: flat, a dip, `hold` candles below the slowest line, `extra` candles that closed beyond all four and fell back, then the breaking candle at `ratio` ATR beyond the last line */
function brk(ratio: number, opts: { quiet?: number; beyondEarlier?: boolean; against?: boolean } = {}): C[] {
  const quiet = opts.quiet ?? 12;
  const base = [...flat(P0, PRE), ...lin(P0, P0 - 60, 40), ...flat(P0 - 60, 12)];
  const pre = opts.beyondEarlier ? [...base, P0 + 40, ...flat(P0 - 60, quiet)] : [...base, ...flat(P0 - 60, quiet - 12 > 0 ? quiet - 12 : 0)];
  const mk = (x: number) => fromCloses([...pre, x], 3);
  const f = (x: number) => { const c = mk(x); const i = c.length - 1; return (c[i].close - maxLine(c, i)) / atrAt(c, i); };
  return mk(solve((v) => f(v) - ratio, P0 - 59, P0 + 400));
}
/** 1a where the EMA 20 does NOT move in the direction against its value 3 candles before: a fast fall just before the breaking candle (wide candles keep the jump inside 1 ATR) */
function brkEma20Down(): C[] {
  const base = [...flat(P0, PRE), ...lin(P0, P0 - 30, 20), ...lin(P0 - 30, P0 + 25, 25), ...flat(P0 + 25, 3)];
  // price above EMA 20 early, then well below the slowest line for 11+ candles, falling candle by candle, then a jump just beyond all four
  const path = [...base, ...lin(P0 + 25, P0 - 55, 8), ...Array.from({ length: 5 }, (_, j) => P0 - 55 - 6 * (j + 1))];
  const mk = (x: number) => fromCloses([...path, x], 40);
  const f = (x: number) => { const c = mk(x); const i = c.length - 1; return (c[i].close - maxLine(c, i)) / atrAt(c, i); };
  return mk(solve((v) => f(v) - 0.6, P0 - 100, P0 + 400));
}
/** 1b: a steady rise (armed), a pull-back, the EMA 20 touched on candle T, `k` candles after T the turning candle at `ratio` ATR beyond the EMA 20 */
const rise = Array.from({ length: 80 }, (_, j) => P0 + (j + 1)); const TOP = rise[79];
function pull(k: number, ratio: number | null, o: { lowT?: number } = {}): C[] {
  const base = [...flat(P0, PRE), ...rise, TOP - 3];
  const mk = (x: number): C[] => {
    const closes = [...base]; if (k === 0) closes.push(x); else { closes.push(TOP - 6); for (let h = 1; h < k; h++) closes.push(TOP - 6 - h); closes.push(x); }
    const c = fromCloses(closes, 3); if (k === 0) c[c.length - 1].low = TOP - 12; if (k >= 1 && o.lowT) c[base.length].low = o.lowT; return c;
  };
  const f = (x: number) => { const c = mk(x); const i = c.length - 1; const cl = c.map((y) => y.close); return (cl[i] - ema(cl, 20)[i]) / atrAt(c, i); };
  const r = ratio ?? (k <= 1 ? 1.9 : 1.0);
  return mk(solve((v) => f(v) - r, TOP - 3, TOP + 400));
}

/** 1b as a FIRST signal of its run: the rise starts with a jump (a first close far beyond the lines, so no break is given at its start), then rises on; the pull-back is the only raw signal in the last 500 candles, so Buy and Sell alternation does not hide it. Used where a drawn price label is needed. */
const riseFresh = [P0 + 70, ...Array.from({ length: 79 }, (_, j) => P0 + 70 + (j + 1))]; const TOPF = riseFresh[riseFresh.length - 1];
function pullFresh(k: number, ratio: number | null): C[] {
  const base = [...flat(P0, PRE), ...riseFresh, TOPF - 3];
  const mk = (x: number): C[] => { const cs = [...base]; if (k === 0) cs.push(x); else { cs.push(TOPF - 6); for (let h = 1; h < k; h++) cs.push(TOPF - 6 - h); cs.push(x); } const c = fromCloses(cs, 3); if (k === 0) c[c.length - 1].low = TOPF - 12; return c; };
  const f = (x: number) => { const c = mk(x); const i = c.length - 1; const cl = c.map((y) => y.close); return (cl[i] - ema(cl, 20)[i]) / atrAt(c, i); };
  return mk(solve((v) => f(v) - (ratio ?? (k <= 1 ? 1.9 : 1.0)), TOPF - 3, TOPF + 400));
}

/** 1a where the EMA 20 is higher than 3 candles earlier but NOT higher than 4 candles earlier (a fall on the candle 3 back, then a recovery): the limit is 3 candles, not 4 */
function brkAgainstThree(): C[] {
  const tail = [9932.7, 9979.1, 9892.1, 9924.2, 9912.2];
  const mk = (x: number) => fromCloses([...flat(P0, PRE), ...lin(P0, P0 - 60, 40), ...flat(P0 - 60, 14), ...tail, x], 3);
  const f = (x: number) => { const c = mk(x); const i = c.length - 1; return (c[i].close - maxLine(c, i)) / atrAt(c, i); };
  return mk(solve((v) => f(v) - 0.6, P0 - 130, P0 + 400));
}
/** 1b where the trend has held for exactly `run` candles when the arming close comes (a short steady rise, a pull-back, a turning candle) */
function heldRun(run: number): C[] {
  const rise = Array.from({ length: run }, (_, j) => P0 + 3 * (j + 1)); const top = rise[run - 1];
  return fromCloses([...flat(P0, PRE), ...rise, top - 12, top - 12 + 18], 3);
}

/** 1a where the slowest-but-one line, the EMA 100, is the LAST of the four lines to be beaten (the highest of them): found by a fixed, seeded search over random-walk legs, so the case is the same every run; the break closes 0.3 ATR beyond that line. Used where a price label must sit next to the EMA 100 name. */
let ema100Memo: C[] | null = null;
export function brkEma100(): C[] {
  if (ema100Memo) return ema100Memo;
  let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  for (let trial = 0; trial < 4000; trial++) {
    const legs = 5 + Math.floor(rnd() * 2); const closes: number[] = [...flat(P0, PRE)]; let p = P0;
    for (let l = 0; l < legs; l++) { const len = 20 + Math.floor(rnd() * 60); const target = P0 + (rnd() - 0.5) * 300; for (let j = 1; j <= len; j++) closes.push(p + ((target - p) * j) / len); p = target; }
    const mk = (x: number) => fromCloses([...closes, x], 3);
    const lines = (c: C[]) => { const cl = c.map((y) => y.close); const i = c.length - 1; return [...[20, 50, 100].map((n) => ema(cl, n)[i]), sma(cl, 200)[i]]; };
    const f = (x: number) => { const c = mk(x); const i = c.length - 1; return (c[i].close - Math.max(...lines(c))) / atrAt(c, i); };
    const c = mk(solve((v) => f(v) - 0.3, p - 300, p + 600)); const L = lines(c);
    if (L.indexOf(Math.max(...L)) === 2 && emaStackSignals(c).some((s) => s.i === c.length - 1 && s.kind === 'break')) { ema100Memo = c; return c; }
  }
  throw new Error('no case with the EMA 100 as the highest line');
}

/* ======== Golden / death cross ======== */
/** a decline, a rise to a plateau, then flat until the cross of the EMA 50 over the EMA 200 would come by itself; the cross candle is the LAST candle and its close is set so that it stands `ratio` ATR beyond the EMA 50 */
const crossBase = (): { pre: number[]; j: number } => { const p0 = [...flat(P0, 400), ...lin(P0, P0 - 60, 80), ...lin(P0 - 60, P0 - 20, 8)]; const path = [...p0, ...flat(P0 - 20, 400)]; const e50 = ema(path, 50), e200 = ema(path, 200); let j = -1; for (let i = 481; i < path.length; i++) if (e50[i] > e200[i] && !(e50[i - 1] > e200[i - 1])) { j = i; break; } return { pre: path.slice(0, j), j }; };
function crossAt(ratio: number, o: { lowExt?: 'cross' | 'oldest' | 'outside'; after?: number[] } = {}): C[] {
  const { pre } = crossBase();
  const mk = (x: number): C[] => { const c = fromCloses([...pre, x, ...(o.after ?? [])], 3); const n = pre.length + 1; if (o.lowExt === 'cross') c[n - 1].low = P0 - 400; if (o.lowExt === 'oldest') c[n - 20].low = P0 - 400; if (o.lowExt === 'outside') c[n - 21].low = P0 - 400; return c; };
  const f = (x: number) => { const c = mk(x).slice(0, pre.length + 1); const i = c.length - 1; const cl = c.map((y) => y.close); return (cl[i] - ema(cl, 50)[i]) / atrAt(c, i); };
  return mk(solve((v) => f(v) - ratio, P0 - 20, P0 + 900));
}
/** the cross candle stands far beyond (no signal at once); price then rises on, and the EMA 20 is touched by a hammer candle `touchAt` candles after the cross; that candle also turns (close beyond the EMA 20 and the previous high) at `turnRatio` ATR (null = a plain hammer) */
function crossWait(touchAt: number, turnRatio: number | null): C[] {
  const first = crossAt(2.0); const last = first[first.length - 1].close;
  const closes = first.map((x) => x.close); for (let q = 1; q < touchAt; q++) closes.push(last + q);
  const lastClose = closes[closes.length - 1];
  const mk = (x: number): C[] => { const c = fromCloses([...closes, x], 3); const cl = c.map((y) => y.close); c[c.length - 1].low = ema(cl, 20)[c.length - 1] - 1; return c; };
  const f = (x: number) => { const c = mk(x); const i = c.length - 1; const cl = c.map((y) => y.close); return (cl[i] - ema(cl, 20)[i]) / atrAt(c, i); };
  const r = turnRatio ?? 1.5; return mk(solve((v) => f(v) - r, lastClose + 3.01, lastClose + 400));
}

/** the cross stands far beyond; price rises on; a pull-back candle touches the EMA 20 (it does not turn); `k` candles after the touch the turning candle (k = 6: still inside; 7: too late) */
function crossWaitK(k: number, ratio = 1.5): C[] {
  const first = crossAt(2.0); const last = first[first.length - 1].close;
  const closes = first.map((x) => x.close); for (let q = 1; q <= 10; q++) closes.push(last + q);
  const top = closes[closes.length - 1];
  const mk = (x: number): C[] => { const cs = [...closes, top - 3]; for (let h = 1; h < k; h++) cs.push(top - 3 - h); cs.push(x); const c = fromCloses(cs, 3); const t = closes.length; const cl = c.map((y) => y.close); c[t].low = ema(cl, 20)[t] - 1; return c; };
  const f = (x: number) => { const c = mk(x); const i = c.length - 1; const cl = c.map((y) => y.close); return (cl[i] - ema(cl, 20)[i]) / atrAt(c, i); };
  return mk(solve((v) => f(v) - ratio, top + 2, top + 400));
}

/* ======== CVD absorption ======== */
const rnd = (n: number) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
/** a quiet history, a one-sided taker window of 8 candles whose z is set by bisection to `z` sigma, `gap` candles after the window that do not close beyond the previous extreme, then the trigger candle. voidBy: a gap candle that trades `voidBy` price units below the window's low (0 = exactly at it, negative = inside) */
function cvd(o: { z: number; gap?: number; voidBy?: number | null; extraGap?: number }): C[] {
  const gap = o.gap ?? 0;
  const build = (delta: number): C[] => {
    const out: C[] = []; let i = 0;
    const push = (open: number, hi: number, lo: number, close: number, buy: number, sell: number) => out.push({ time: 1_760_000_000_000 + (i++) * 3_600_000, open, high: hi, low: lo, close, volume: 1000, takerBuy: buy, takerSell: sell });
    for (let j = 0; j < 132; j++) { const p = P0 + Math.sin(j / 5) * 300, c = p + (rnd(j) - 0.5) * 120; push(p, Math.max(p, c) + 80, Math.min(p, c) - 80, c, 500 + rnd(j + 1) * 300, 500 + rnd(j + 2) * 300); }
    const base = out[out.length - 1].close;
    for (let j = 0; j < 8; j++) { const c = base + (rnd(300 + j) - 0.5) * 60; const o0 = j === 0 ? base : out[out.length - 1].close; push(o0, Math.max(o0, c) + 70, Math.min(o0, c) - 70, c, 600 - delta / 8 / 2 + rnd(j + 7) * 10, 600 + delta / 8 / 2 + rnd(j + 9) * 10); }
    const w = out[out.length - 1]; const winLow = Math.min(...out.slice(-8).map((x) => x.low));
    for (let g = 0; g < gap; g++) { const p = out[out.length - 1]; const touch = o.voidBy != null && g === gap - 1 ? winLow - o.voidBy : p.low + 30; push(p.close, p.high - 10, Math.min(touch, p.close - 20), p.close + (g % 2 ? 6 : -6), 1000, 300); }   /* flow opposite to the window: a window shifted onto these candles is no longer one-sided */
    const pH = out[out.length - 1].high; const pc = out[out.length - 1].close;
    push(pc, pH + 400, Math.min(pc - 40, winLow + 5), pH + 250, 700, 600);
    return out;
  };
  // z is measured on the window ending just before the trigger/gap; bisect on the taker imbalance (the sign gives a Buy-side window: sellers hit the bid)
  const zOf = (delta: number): number => { const c = build(delta); const end = c.length - 2 - gap; const d = c.map((x) => (x.takerBuy ?? 0) - (x.takerSell ?? 0)); const sumAt = (e: number) => { let s = 0; for (let k = e - 7; k <= e; k++) s += d[k]; return s; }; const prev: number[] = []; for (let e = end - 100; e < end; e++) prev.push(sumAt(e)); const m = prev.reduce((a, v) => a + v, 0) / prev.length; const sd = Math.sqrt(prev.reduce((a, v) => a + (v - m) ** 2, 0) / prev.length); return (sumAt(end) - m) / sd; };
  let lo = 0, hi = 20000; for (let k = 0; k < 200; k++) { const m = (lo + hi) / 2; if (zOf(m) > -o.z) lo = m; else hi = m; }
  return build((lo + hi) / 2);
}

/* ======== the catalog ======== */
const sg = (rule: 'ema_stack' | 'ema_cross', c: C[]) => lastOnly(rule === 'ema_stack' ? emaStackSignals(c) : crossSignals(c), c.length);
const minLow = (c: C[], n: number) => Math.min(...c.slice(-n).map((x) => x.low));
export function buyCases(): Case[] {
  const out: Case[] = [];
  const add = (x: Case) => out.push(x);
  const e = (id: string, what: string, c: C[], expectStop: number | null, off?: string[]) => add({ id, rule: 'ema_stack', what, candles: c, expect: expectStop == null ? null : { dir: 1, stop: expectStop }, off });
  const k = (id: string, what: string, c: C[], expectStop: number | null, off?: string[]) => add({ id, rule: 'ema_cross', what, candles: c, expect: expectStop == null ? null : { dir: 1, stop: expectStop }, off });
  /* 1a */
  let c = brk(0.5); e('1a-signal', 'the first close beyond all four lines, within the distance limit', c, minLow(c, 6));
  c = brk(1 - EPS); e('1a-dist-in', 'just inside the distance limit', c, minLow(c, 6));
  c = brk(1 + EPS); e('1a-dist-out', 'just outside the distance limit', c, null, ['breakDist']);
  c = brk(0.5, { beyondEarlier: true, quiet: 10 }); e('1a-quiet-in', 'the previous candles all quiet (long enough)', c, minLow(c, 6));
  c = brk(0.5, { beyondEarlier: true, quiet: 9 }); e('1a-quiet-out', 'one candle short of the quiet stretch', c, null, ['quiet']);
  c = brkEma20Down(); e('1a-against-out', 'the EMA 20 did not move with the signal against its value three candles earlier', c, null, ['against']);
  c = pullFresh(1, null); e('1b-fresh-turn-1', 'a pull-back that is the first raw signal of its run (nothing earlier in the last 500 candles)', c, sg('ema_stack', c)?.stop ?? -1);
  c = pullFresh(3, null); e('1b-fresh-stop-ema50', 'a pull-back that is the first raw signal of its run, its stop on the EMA 50', c, sg('ema_stack', c)?.stop ?? -1);
  c = brkEma100(); e('1a-ema100-last', 'the EMA 100 is the last line beaten (the price of the call lies next to the EMA 100)', c, minLow(c, 6));
  c = brkAgainstThree(); e('1a-against-in', 'the EMA 20 is above its value 3 candles earlier (and not above its value 4 earlier)', c, minLow(c, 6));
  /* 1b */
  c = heldRun(5); e('1b-held-in', 'the trend held long enough when the arming close came', c, sg('ema_stack', c)?.stop ?? -1);
  c = heldRun(4); e('1b-held-out', 'the trend had held one candle too short when the arming close came', c, null, ['held']);
  for (const kk of [0, 1, 6]) { c = pull(kk, null); const s = sg('ema_stack', c); e(`1b-turn-${kk}`, `the turning candle ${kk} candles after the touch`, c, s ? s.stop : -1); }
  c = pull(7, null); e('1b-turn-7', 'the turning candle too late', c, null, ['touchWindow']);
  c = pull(3, 2 - EPS); e('1b-turn-dist-in', 'turning close just inside the distance limit', c, sg('ema_stack', c)?.stop ?? -1);
  c = pull(3, 2 + EPS); e('1b-turn-dist-out', 'turning close just outside the distance limit (the setup is used up)', c, null, ['turnDist']);
  c = pull(3, 1.0, { lowT: TOP - 70 }); e('1b-stop-extreme', 'the extreme since the touch is farther than the EMA 50: it is the stop', c, TOP - 70);
  c = pull(3, 1.0); e('1b-stop-ema50', 'the EMA 50 is farther than the extreme since the touch: it is the stop', c, sg('ema_stack', c)?.stop ?? -1);
  /* 2 */
  c = crossAt(0.5); k('2-now', 'the cross candle closes beyond the EMA 50 within the distance limit', c, minLow(c, 20));
  c = crossAt(1 - EPS); k('2-now-in', 'just inside the distance limit', c, minLow(c, 20));
  c = crossAt(1 + EPS); k('2-now-out', 'just outside: no signal on the cross candle', c, null, ['nowDist']);
  c = crossAt(0.5, { lowExt: 'cross' }); k('2-stop-cross-candle', 'the stop window includes the cross candle itself', c, P0 - 400);
  c = crossAt(0.5, { lowExt: 'oldest' }); k('2-stop-oldest', 'the stop window reaches the 20th candle back', c, P0 - 400);
  c = crossAt(0.5, { lowExt: 'outside' }); k('2-stop-outside', 'a lower low just outside the stop window is not the stop', c, minLow(c, 20));
  c = crossWait(50, null); k('2-touch-50', 'the EMA 20 touched on the 50th candle after the cross, and turned at once', c, sg('ema_cross', c)?.stop ?? -1);
  c = crossWait(51, null); k('2-touch-51', 'the EMA 20 touched on the 51st candle after the cross (too late)', c, null, ['crossTouch']);
  c = crossWait(10, 2 - EPS); k('2-turn-dist-in', 'after a pull-back: just inside the distance limit', c, sg('ema_cross', c)?.stop ?? -1);
  c = crossWait(10, 2 + EPS); k('2-turn-dist-out', 'after a pull-back: just outside the distance limit (the cross is used up)', c, null, ['turnDist']);
  c = crossWaitK(6); k('2-turn-6', 'after the cross: the turning candle 6 candles after the touch', c, sg('ema_cross', c)?.stop ?? -1);
  c = crossWaitK(7); k('2-turn-7', 'after the cross: the turning candle 7 candles after the touch (too late)', c, null, ['touchWindow']);
  return out;
}
export const mirrored = (c: Case): Case => ({ ...c, id: c.id + '-sell', candles: mirror(c.candles, P0), expect: c.expect ? { dir: -1, stop: 2 * P0 - c.expect.stop } : null });
export function cvdCases(): Case[] {
  const out: Case[] = []; const add = (id: string, what: string, c: C[], expectStop: number | null, off?: string[]) => out.push({ id, rule: 'cvd_absorption', what, candles: c, expect: expectStop == null ? null : { dir: 1, stop: expectStop }, off });
  const winLow = (c: C[], gap: number) => Math.min(...c.slice(c.length - 1 - gap - 8, c.length - 1 - gap).map((x) => x.low));
  let c = cvd({ z: 1.0 + 1e-3 }); add('3-z-in', 'the window is just beyond the sigma limit', c, winLow(c, 0));
  c = cvd({ z: 1.0 - 1e-3 }); add('3-z-out', 'the window is just short of the sigma limit', c, null, ['sigma']);
  for (const g of [1, 2]) { c = cvd({ z: 1.3, gap: g }); add(`3-trigger-after-${g}`, `the trigger comes ${g} candle(s) after the window`, c, winLow(c, g)); }
  c = cvd({ z: 1.3, gap: 3 }); add('3-trigger-too-late', 'the trigger comes 3 candles after the window end (too late)', c, null, ['triggerWindow']);
  c = cvd({ z: 1.3, gap: 2, voidBy: 5 }); add('3-void', 'a candle after the window trades beyond the window extreme first', c, null, ['void']);
  c = cvd({ z: 1.3, gap: 2, voidBy: 0 }); add('3-void-equal', 'a candle after the window only equals the window extreme: not void', c, winLow(c, 2));
  return out;
}
