/* Correlation maths for /correlation, kept out of the component so it can be pinned.
 *
 * Three things the component did wrong, all giving a confident-looking number from bad input:
 *  - ALIGNMENT. It paired the OLDEST bar of the longer series with the OLDEST bar of the shorter one (slice(0, n)).
 *    Both series end at the newest bar, so the right edge is the one they share: a coin with a shorter history was
 *    paired with the wrong dates of the other. Right-align (slice(-n)).
 *  - NON-FINITE INPUT. A bad or zero close made a NaN or Infinity return; NaN passes `denom < 1e-10` and came out as
 *    NaN, which then landed on the "Alts Lockstep" panel. Any non-finite term now returns null.
 *  - SAMPLE SIZE. Five returns were enough to print r to two decimals. The floor is MIN_RETURNS.
 * The newest kline is still open, so `closedCloses` drops it. */

export const MIN_RETURNS = 20;

/** Closes of finished bars only: the last bar from the exchange is still forming. */
export function closedCloses(closes: number[]): number[] {
  return closes.slice(0, -1);
}

/** Simple returns. A non-finite close, or a zero previous close, makes the whole series unusable (empty). */
export function pctReturns(closes: number[]): number[] {
  const r: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    const prev = closes[i - 1], cur = closes[i];
    if (!Number.isFinite(prev) || !Number.isFinite(cur) || prev === 0) return [];
    r.push((cur - prev) / prev);
  }
  return r;
}

/** Pearson r over the most recent overlap of two return series, or null when it cannot be stated honestly. */
export function pearson(a: number[], b: number[]): number | null {
  const n = Math.min(a.length, b.length);
  if (n < MIN_RETURNS) return null;
  const xs = a.slice(-n), ys = b.slice(-n);
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0, dx2 = 0, dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    num += dx * dy; dx2 += dx * dx; dy2 += dy * dy;
  }
  const denom = Math.sqrt(dx2 * dy2);
  if (!Number.isFinite(denom) || denom < 1e-10) return null;
  const r = num / denom;
  if (!Number.isFinite(r)) return null;
  return Math.max(-1, Math.min(1, r));
}

/** The BTC-vs-alts average, or null unless at least half of the alts have a usable correlation. */
export function btcAltAverage(vsBtc: (number | null)[], altCount: number): number | null {
  const ok = vsBtc.filter((v): v is number => v !== null && Number.isFinite(v));
  if (ok.length === 0 || ok.length * 2 < altCount) return null;
  return ok.reduce((s, v) => s + v, 0) / ok.length;
}

/** Least-correlated first: a pair at -0.8 is a strong relationship, so rank by distance from zero. */
export function weakestPairs<T extends { r: number }>(pairs: T[], take: number): T[] {
  return [...pairs].sort((x, y) => Math.abs(x.r) - Math.abs(y.r)).slice(0, take);
}

/* ── MATCHED BY CANDLE TIME (PM 2026-12-28, row 250) ─────────────────────────────────────────────────────────────────────────────────────────
 * `pearson` above pairs two series by position from the right. That is only right when both end on the same candle. One coin's series ending a
 * candle earlier (its re-read failed and it kept its last returns, a read crossed the full hour, a cache served the list from before the hour)
 * paired every return with the wrong hour of the other coin: BTC with ETH read 0.93 right and 0.06 one candle late. These keep each return with the
 * open time of the candle it ends on, drop the forming candle by its time, and compare a pair only on the times both have. */

/** One return per closed candle: `ts[i]` is the open time of the candle that return ends on, ascending. */
export interface TimedReturns { ts: number[]; r: number[] }

/** Candles already closed at `nowMs` (open time + interval at or before now), ascending by open time, one per time. A forming candle is dropped by
 *  its time, wherever it is in the list. */
export function closedByTime(rows: Array<{ t: number; c: number }>, intervalMs: number, nowMs: number): Array<{ t: number; c: number }> {
  const byT = new Map<number, number>();
  for (const x of rows) if (Number.isFinite(x.t) && x.t + intervalMs <= nowMs) byT.set(x.t, x.c);
  return [...byT.entries()].sort((a, b) => a[0] - b[0]).map(([t, c]) => ({ t, c }));
}

/** Returns between NEIGHBOURING candles only (a gap in the list is not bridged). A non-finite close, or a zero previous close, makes the whole
 *  series unusable (empty), as pctReturns does. */
export function timedReturns(rows: Array<{ t: number; c: number }>, intervalMs: number): TimedReturns {
  const ts: number[] = [], r: number[] = [];
  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1].c, cur = rows[i].c;
    if (!Number.isFinite(prev) || !Number.isFinite(cur) || prev === 0) return { ts: [], r: [] };
    if (rows[i].t - rows[i - 1].t !== intervalMs) continue;
    ts.push(rows[i].t); r.push((cur - prev) / prev);
  }
  return { ts, r };
}

/** Pearson r over the candle times both series have (at least MIN_RETURNS of them), or null. */
export function pearsonByTime(a: TimedReturns, b: TimedReturns): number | null {
  const xs: number[] = [], ys: number[] = [];
  let i = 0, j = 0;
  while (i < a.ts.length && j < b.ts.length) {
    if (a.ts[i] === b.ts[j]) { xs.push(a.r[i]); ys.push(b.r[j]); i++; j++; }
    else if (a.ts[i] < b.ts[j]) i++;
    else j++;
  }
  return pearson(xs, ys);
}
