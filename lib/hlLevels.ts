/* Real future liquidation levels from Hyperliquid positions: the arithmetic, with no network and no React so a test can call exactly what the
 * server and the chart call.
 *
 * WHAT A LEVEL IS. A position on a tracked account has a liquidation price the venue itself reports (`liquidationPx`). A long is liquidated
 * below the mark and a short above it. Positions with no liquidation price (cross margin with spare margin) are left out: they are never drawn
 * at 0 or at the mark. Levels are summed into price buckets, so one band is "this much could be liquidated around here".
 *
 * Prices are Hyperliquid's own; for a 1000x listing (kPEPE) the caller divides by `hlMultiplier` before the levels reach a chart. */

export interface HlPos {
  coin: string;
  side: 'long' | 'short';
  /** Position notional in USD, always positive. */
  usd: number;
  /** The venue's liquidation price, already per token. */
  liq: number;
}

export interface HlBand {
  lo: number;
  hi: number;
  usd: number;
  /** Accounts behind the band. */
  n: number;
  side: 'long' | 'short';
}

/** A finite positive number from a string or number; '' and null are NOT zero, they are missing. */
function pos(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : NaN;
  if (typeof v !== 'string' || v.trim() === '') return NaN;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : NaN;
}

/** The positions in one `clearinghouseState` answer that have a liquidation price. A body of any other shape yields none. */
export function parseHlPositions(body: unknown): HlPos[] {
  const rows = (body as { assetPositions?: unknown } | null)?.assetPositions;
  if (!Array.isArray(rows)) return [];
  const out: HlPos[] = [];
  for (const r of rows) {
    const p = (r as { position?: Record<string, unknown> } | null)?.position;
    if (!p || typeof p.coin !== 'string') continue;
    const szi = Number(p.szi);
    const usd = pos(p.positionValue);
    const liq = pos(p.liquidationPx);
    if (!Number.isFinite(szi) || szi === 0 || !(usd > 0) || !(liq > 0)) continue;
    out.push({ coin: p.coin, side: szi > 0 ? 'long' : 'short', usd, liq });
  }
  return out;
}

/** Bucket width: half a percent of the mark, rounded to two significant digits so the edges are readable numbers. */
export function hlStep(mark: number): number {
  const raw = mark * 0.005;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)) - 1);
  return Math.max(Math.round(raw / mag) * mag, Number.EPSILON);
}

/** Levels of one coin within `windowPct` of the mark, summed into buckets, biggest `max` kept. Longs below the mark, shorts above it. */
export function bucketHlBands(all: readonly HlPos[], coin: string, mark: number, windowPct = 0.15, max = 40): HlBand[] {
  if (!(mark > 0)) return [];
  const step = hlStep(mark);
  const lo = mark * (1 - windowPct);
  const hi = mark * (1 + windowPct);
  const acc = new Map<string, HlBand>();
  for (const p of all) {
    if (p.coin !== coin) continue;
    if (p.side === 'long' ? p.liq >= mark : p.liq <= mark) continue; // a level on the wrong side of the mark is stale, not a level
    if (p.liq < lo || p.liq > hi) continue;
    const k = Math.floor(p.liq / step);
    const key = `${p.side}:${k}`;
    const b = acc.get(key) ?? { lo: k * step, hi: (k + 1) * step, usd: 0, n: 0, side: p.side };
    b.usd += p.usd;
    b.n += 1;
    acc.set(key, b);
  }
  return [...acc.values()].sort((a, b) => b.usd - a.usd).slice(0, max);
}

/** The amount on a tooltip: $2.1M, $850K. Nothing else is printed on or beside a band. */
export function fmtHlUsd(n: number): string {
  if (!Number.isFinite(n)) return '';
  if (n >= 999_500) return '$' + (n / 1_000_000).toFixed(1) + 'M'; // from 999,500 the K branch would round up to "$1000K"
  if (n >= 1_000) return '$' + Math.round(n / 1_000) + 'K';
  return '$' + Math.round(n);
}

/** Which of five see-through steps a band takes, from its size against the biggest on screen. */
export function hlStepOf(usd: number, maxUsd: number): 1 | 2 | 3 | 4 | 5 {
  if (!(maxUsd > 0)) return 1;
  const r = usd / maxUsd;
  return r > 0.8 ? 5 : r > 0.55 ? 4 : r > 0.3 ? 3 : r > 0.12 ? 2 : 1;
}
