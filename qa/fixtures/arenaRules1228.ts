/* ORACLES AND HAND-MADE CANDLES FOR THE NEW ARENA SIGNAL RULES (QA, 28 Dec). Written from the build order's words (PM's order and its "Exact readings"), NOT from the app's code and not from PM's reference script. Pure functions, no app import.
 * The oracle answers what the words say; the fixtures are built so that the oracle's answer is the intended one, and the test file checks that before it asks the app anything.
 * ATR is Wilder's ATR(14) (PM, 28 Dec; the first value the plain mean of the first 14 true ranges, then (new range + 13 x old) / 14), taken at the signal candle with that candle's own range inside it.
 * EMAs are seeded with the plain average of their first values (as the app reads a window); every fixture opens with a long flat stretch. */
export interface C { time: number; open: number; high: number; low: number; close: number; volume?: number; takerBuy?: number; takerSell?: number }
export const T0 = 1_760_000_000_000, TF = 3_600_000;

/* ---- the constants of the words, in one place (names only; the values are the order's) ---- */
export const L = { EMA_FAST: 20, EMA_MID: 50, EMA_SLOW: 100, EMA_LONG: 200, QUIET: 10, AGAINST: 3, BREAK_ATR: 1, STOP_BARS: 6, HELD: 5, ARM_ATR: 1, TOUCH_WINDOW: 6, TURN_ATR: 2, CROSS_NOW_ATR: 1, CROSS_TOUCH: 50, CROSS_STOP_BARS: 20, SIGMA: 1.0, TRIGGER_CANDLES: 3, SPACING: 4, ATR_N: 14 } as const;

/** EMA seeded with the plain average of the first `n` values (NaN before that), then k = 2 / (n + 1): the way the app reads a window, written out here. */
export const ema = (v: readonly number[], n: number): number[] => { const out: number[] = new Array<number>(v.length).fill(NaN); if (v.length < n) return out; const k = 2 / (n + 1); let e = 0; for (let i = 0; i < n; i++) e += v[i]; e /= n; out[n - 1] = e; for (let i = n; i < v.length; i++) { e = v[i] * k + e * (1 - k); out[i] = e; } return out; };
/** The plain mean of the last `n` values (NaN before n exist): the MA 200 of the EMA stack off 4h (31 Dec 2026). Written here, not imported. */
export const sma = (v: readonly number[], n: number): number[] => { const out: number[] = new Array<number>(v.length).fill(NaN); let s = 0; for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= n) s -= v[i - n]; if (i >= n - 1) out[i] = s / n; } return out; };
export const trAt = (c: readonly C[], i: number): number => (i === 0 ? c[0].high - c[0].low : Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close)));
/** Wilder's ATR(14) (PM, 28 Dec): the first value (at index 13) is the plain mean of the first 14 true ranges, then (new range + 13 x old) / 14. Taken at index i, that candle's own range inside it. Written here, not imported. */
export const atrAt = (c: readonly C[], i: number, n = L.ATR_N): number => { let a = 0; const m = Math.min(i + 1, n); for (let k = 0; k < m; k++) a += trAt(c, k); a /= m; for (let k = n; k <= i; k++) a = (trAt(c, k) + (n - 1) * a) / n; return a; };

/** candles from a list of closes: open = the previous close, a wick above and below the body */
export function fromCloses(closes: readonly number[], wick = 3, t0 = T0): C[] {
  return closes.map((cl, i) => { const o = i === 0 ? cl : closes[i - 1]; return { time: t0 + i * TF, open: o, high: Math.max(o, cl) + wick, low: Math.min(o, cl) - wick, close: cl, volume: 1000 }; });
}
export const flat = (p: number, n: number): number[] => new Array<number>(n).fill(p);
export const lin = (from: number, to: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + ((to - from) * (i + 1)) / n);
/** the mirror image around a price: Buy becomes Sell (open/close mapped, highs and lows swapped, taker flow swapped) */
export const mirror = (c: readonly C[], axis: number): C[] => c.map((x) => ({ ...x, open: 2 * axis - x.open, close: 2 * axis - x.close, high: 2 * axis - x.low, low: 2 * axis - x.high, ...(x.takerBuy != null ? { takerBuy: x.takerSell, takerSell: x.takerBuy } : {}) }));

export interface Sig { i: number; dir: 1 | -1; kind: 'break' | 'pullback' | 'cross' | 'cross-pullback' | 'both'; stop: number }

/* ======== EMA 20/50/100/200: break (1a) and pullback (1b) ======== */
/** `off`: names of conditions to IGNORE, used only to prove that a negative case fails for exactly the one reason it is built for (with the condition off the signal must appear). */
export type Off = readonly string[];
export function emaStackSignals(c: readonly C[], off: Off = []): Sig[] {
  const on = (k: string) => !off.includes(k);
  const cl = c.map((x) => x.close); const e20 = ema(cl, L.EMA_FAST), e50 = ema(cl, L.EMA_MID), e100 = ema(cl, L.EMA_SLOW), e200 = sma(cl, L.EMA_LONG);   // the 200 is the plain mean of 200 closes (31 Dec 2026)
  const out: Sig[] = [];
  for (const d of [1, -1] as const) {
    const bey = (x: number, y: number) => d * (x - y) > 0;
    const beyondAll = (i: number) => bey(cl[i], e20[i]) && bey(cl[i], e50[i]) && bey(cl[i], e100[i]) && bey(cl[i], e200[i]);
    const trend = (i: number) => bey(e20[i], e50[i]) && bey(cl[i], e100[i]) && bey(cl[i], e200[i]);
    let run = 0; let phase: 'idle' | 'armed' | 'touched' = 'idle'; let armedAt = -1, touchAt = -1;
    for (let i = 0; i < c.length; i++) {
      run = trend(i) ? run + 1 : 0; const a = atrAt(c, i); let consumedHere = false;
      /* 1a, the break */
      let brk: Sig | null = null;
      if (i >= L.EMA_LONG + L.QUIET && beyondAll(i)) {
        let quiet = true; for (let k = i - L.QUIET; k < i; k++) if (beyondAll(k)) { quiet = false; break; }
        const farthest = d > 0 ? Math.max(e20[i], e50[i], e100[i], e200[i]) : Math.min(e20[i], e50[i], e100[i], e200[i]);
        if ((quiet || !on('quiet')) && (d * (e20[i] - e20[i - L.AGAINST]) > 0 || !on('against')) && (d * (cl[i] - farthest) <= L.BREAK_ATR * a || !on('breakDist'))) {
          let ext = d > 0 ? Infinity : -Infinity; for (let k = i - L.STOP_BARS + 1; k <= i; k++) ext = d > 0 ? Math.min(ext, c[k].low) : Math.max(ext, c[k].high);
          brk = { i, dir: d, kind: 'break', stop: ext };
        }
      }
      /* 1b, the pullback */
      let pull: Sig | null = null;
      if (bey(e50[i], e20[i])) { phase = 'idle'; }   // EMA 20 back over EMA 50 resets
      if (phase === 'touched' && i - touchAt >= L.TOUCH_WINDOW + 1 && on('touchWindow')) { phase = 'idle'; consumedHere = true; }   // candle 7 reached without a signal: a new arming at the earliest on the candle after
      if (phase === 'armed' && armedAt < i && (d > 0 ? c[i].low <= e20[i] : c[i].high >= e20[i])) { phase = 'touched'; touchAt = i; }
      if (phase === 'touched') {
        const prevExt = d > 0 ? c[i - 1].high : c[i - 1].low;
        const turning = bey(cl[i], e20[i]) && bey(cl[i], prevExt) && trend(i);
        if (turning) {
          if (d * (cl[i] - e20[i]) <= L.TURN_ATR * a || !on('turnDist')) {
            let ext = d > 0 ? Infinity : -Infinity; for (let k = touchAt; k <= i; k++) ext = d > 0 ? Math.min(ext, c[k].low) : Math.max(ext, c[k].high);
            const stop = d > 0 ? Math.min(ext, e50[i]) : Math.max(ext, e50[i]);
            pull = { i, dir: d, kind: 'pullback', stop };
          }
          phase = 'idle'; consumedHere = true;   // a signal, or a turning candle that only fails the limit: the setup is used up
        }
      }
      if (phase === 'idle' && !consumedHere && (run >= L.HELD || !on('held')) && (d * (cl[i] - e20[i]) >= L.ARM_ATR * a || !on('arm'))) { phase = 'armed'; armedAt = i; }
      if (brk && pull) out.push({ i, dir: d, kind: 'both', stop: pull.stop }); else if (pull) out.push(pull); else if (brk) out.push(brk);
    }
  }
  return out.sort((x, y) => x.i - y.i);
}

/* ======== Golden / death cross: at once (2a) or after a pullback (2b) ======== */
export function crossSignals(c: readonly C[], off: Off = []): Sig[] {
  const on = (k: string) => !off.includes(k);
  const cl = c.map((x) => x.close); const e20 = ema(cl, L.EMA_FAST), e50 = ema(cl, L.EMA_MID), e200 = ema(cl, L.EMA_LONG);
  const out: Sig[] = [];
  for (const d of [1, -1] as const) {
    const bey = (x: number, y: number) => d * (x - y) > 0;
    let waiting = false, crossAt = -1, touchAt = -1;
    for (let i = L.EMA_LONG; i < c.length; i++) {
      const a = atrAt(c, i);
      const crossed = bey(e50[i], e200[i]) && !bey(e50[i - 1], e200[i - 1]);
      if (crossed) {
        const dist = d * (cl[i] - e50[i]);
        if (dist > 0 && (dist <= L.CROSS_NOW_ATR * a || !on('nowDist'))) {
          let ext = d > 0 ? Infinity : -Infinity; for (let k = i - L.CROSS_STOP_BARS + 1; k <= i; k++) ext = d > 0 ? Math.min(ext, c[k].low) : Math.max(ext, c[k].high);
          out.push({ i, dir: d, kind: 'cross', stop: ext }); waiting = false; continue;
        }
        waiting = true; crossAt = i; touchAt = -1; continue;
      }
      if (!waiting) continue;
      if (!bey(e50[i], e200[i])) { waiting = false; continue; }   // the 50 does not stay beyond the 200: the cross is off
      if (touchAt < 0) {
        if (i - crossAt > L.CROSS_TOUCH && on('crossTouch')) { waiting = false; continue; }   // candles 1 to 50 may touch, 51 is too late
        if (d > 0 ? c[i].low <= e20[i] : c[i].high >= e20[i]) touchAt = i; else continue;
      }
      if (i - touchAt > L.TOUCH_WINDOW && on('touchWindow')) { waiting = false; continue; }
      const prevExt = d > 0 ? c[i - 1].high : c[i - 1].low;
      if (bey(cl[i], e20[i]) && bey(cl[i], prevExt)) {
        if (d * (cl[i] - e20[i]) <= L.TURN_ATR * a || !on('turnDist')) {
          let ext = d > 0 ? Infinity : -Infinity; for (let k = touchAt; k <= i; k++) ext = d > 0 ? Math.min(ext, c[k].low) : Math.max(ext, c[k].high);
          out.push({ i, dir: d, kind: 'cross-pullback', stop: d > 0 ? Math.min(ext, e50[i]) : Math.max(ext, e50[i]) });
        }
        waiting = false;   // one signal per cross; a turning candle that only fails the limit uses the cross up
      }
    }
  }
  return out.sort((x, y) => x.i - y.i);
}

/* ======== CVD absorption: 1.0 sigma, the trigger on any of the 3 candles after the window ======== */
export interface CvdSig { i: number; dir: 1 | -1; stop: number; z: number }
const WIN = 8, HISTORY = 100, PRIOR = 20, HOLD_ATR = 0.2, NET_ATR = 0.3;
export function cvdSignals(c: readonly C[], off: Off = []): CvdSig[] {
  const on = (k: string) => !off.includes(k);
  const n = c.length; const delta = c.map((x) => (x.takerBuy ?? NaN) - (x.takerSell ?? NaN));
  const sumAt = (e: number) => { let s = 0; for (let i = e - WIN + 1; i <= e; i++) s += delta[i]; return s; };
  const out: CvdSig[] = []; const lastOf: Record<string, number> = {};
  for (let k = 0; k < n; k++) {
    for (const d of [1, -1] as const) {
      /* the trigger candle k closes beyond the previous candle's extreme and is the FIRST such candle after a window that ended 1 to 3 candles before it */
      const prevExt = d > 0 ? c[k - 1]?.high : c[k - 1]?.low; if (prevExt == null || !(d * (c[k].close - prevExt) > 0)) continue;
      let found: CvdSig | null = null;
      /* several windows can qualify for one trigger (a window shifted by one candle still has a large sum); the rule does not say which: the app takes the EARLIEST window that arms (PM asked 28 Dec), so the gaps are walked from the largest down */
      const gaps = Array.from({ length: on('triggerWindow') ? L.TRIGGER_CANDLES : L.TRIGGER_CANDLES + 1 }, (_, g) => g).reverse();
      for (const gap of gaps) { if (found) break;
        const end = k - 1 - gap; if (end - HISTORY - WIN + 1 < 0 || end - WIN - PRIOR + 1 < 0) continue;
        /* first one only: no candle between the window's end and k closed beyond its previous candle's extreme in this direction */
        let firstOnly = true; for (let m = end + 1; m < k; m++) { const pe = d > 0 ? c[m - 1].high : c[m - 1].low; if (d * (c[m].close - pe) > 0) { firstOnly = false; break; } }
        if (!firstOnly && on('firstOnly')) continue;
        const prev: number[] = []; for (let e = end - HISTORY; e < end; e++) prev.push(sumAt(e)); const cur = sumAt(end);
        if (!Number.isFinite(cur) || prev.some((v) => !Number.isFinite(v))) continue;
        const mean = prev.reduce((a, v) => a + v, 0) / prev.length; const sd = Math.sqrt(prev.reduce((a, v) => a + (v - mean) ** 2, 0) / prev.length); if (!(sd > 0)) continue;
        const z = (cur - mean) / sd; if (!(d > 0 ? z <= -L.SIGMA : z >= L.SIGMA) && on('sigma')) continue;
        const win = c.slice(end - WIN + 1, end + 1), before = c.slice(end - WIN - PRIOR + 1, end - WIN + 1); const a = atrAt(c, end);
        const winLow = Math.min(...win.map((x) => x.low)), winHigh = Math.max(...win.map((x) => x.high)); const net = win[win.length - 1].close - win[0].open;
        const held = d > 0 ? winLow >= Math.min(...before.map((x) => x.low)) - HOLD_ATR * a && net >= -NET_ATR * a : winHigh <= Math.max(...before.map((x) => x.high)) + HOLD_ATR * a && net <= NET_ATR * a;
        if (!held) continue;
        /* void when any candle after the window, the trigger candle included, trades strictly beyond the window's extreme */
        let voided = false; for (let m = end + 1; m <= k; m++) if (d > 0 ? c[m].low < winLow : c[m].high > winHigh) { voided = true; break; }
        if (voided && on('void')) continue;
        found = { i: k, dir: d, stop: d > 0 ? winLow : winHigh, z };
      }
      if (!found) continue;
      const key = String(d); if (lastOf[key] != null && k - lastOf[key] < L.SPACING && on('spacing')) continue;   // at least 4 candles after the last signal of the same direction
      lastOf[key] = k; out.push(found);
    }
  }
  return out.sort((x, y) => x.i - y.i);
}

/** the last candle's signal, if any */
export const lastOnly = <T extends { i: number }>(sigs: T[], n: number): T | null => sigs.find((s) => s.i === n - 1) ?? null;
