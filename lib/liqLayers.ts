/* The Arena chart's liquidation layer follows the timeframe the trader is on (owner bug, 2026-12-10: the same three lines on 15m, 1h and 1d).
 *
 * WHAT IT DRAWS NOW. Two kinds of level, never mixed up:
 *  - REALIZED: positions that already blew up, from the stored liquidation feed over a look-back that grows with the timeframe.
 *  - ESTIMATED: where positions at common leverage would be liquidated, the same arithmetic as the Liq map page (lib/liqBands.ts), from open
 *    interest and the long/short split. Drawn only when that split was measured (an unknown split has no amount to rank by, and 50/50 is not
 *    substituted, #1651).
 * Both are cut to the price range the timeframe cares about, so a 1d chart is not left with a thin band beside the price.
 *
 * Pure: no React, no DOM, so a test can call exactly what the chart calls. */
import { computeBands } from './liqBands.ts';
import { bucketSz, topClustersForCoin } from './liqClusters.ts';

export interface LiqProfile {
  /** How far back the realized read goes, in days (the table keeps 7: RETAIN_MS in app/api/liq-events/purge/route.ts). */
  days: number;
  /** How far from the price a level is still drawn, as a fraction of the price. */
  maxDist: number;
}

/** 1m to 1h: the last 24 h within 5%. 2h and 4h: 3 days within 10%. 1d: the widest read the table holds, within 25%. 1w and 1M: the same read, within 50%. */
export function liqProfile(tf: string): LiqProfile {
  switch (tf) {
    case '2h': case '4h': return { days: 3, maxDist: 0.10 };
    case '1d': return { days: 7, maxDist: 0.25 };
    case '1w': case '1M': return { days: 7, maxDist: 0.50 };
    default: return { days: 1, maxDist: 0.05 };
  }
}

/** Pages of 1000 stored rows to read for a look-back (newest first); a longer one is capped, and a read that fills its last page is partial. */
export function liqWindowPages(days: number): number {
  return Math.min(10, Math.max(3, Math.round(days * 3)));
}

export interface StoredLiq { side: string; usd: number; price: number; ts: number }
export interface LiqWindowBucket { label: string; price: number; longUsd: number; shortUsd: number; total: number; coin: string }

/** Stored rows (price already per-token) folded into the feed's own price buckets, for one coin. */
export function bucketWindowRows(rows: readonly StoredLiq[], coin: string): LiqWindowBucket[] {
  const map = new Map<number, { longUsd: number; shortUsd: number }>();
  for (const r of rows) {
    if (!Number.isFinite(r.price) || r.price <= 0 || !Number.isFinite(r.usd)) continue;
    const sz = bucketSz(r.price);
    const bp = Math.round(r.price / sz) * sz;
    const cur = map.get(bp) ?? { longUsd: 0, shortUsd: 0 };
    if (r.side === 'LONG') cur.longUsd += r.usd; else cur.shortUsd += r.usd;
    map.set(bp, cur);
  }
  return [...map.entries()]
    .map(([price, v]) => ({ label: String(price), price, longUsd: v.longUsd, shortUsd: v.shortUsd, total: v.longUsd + v.shortUsd, coin: coin.toLowerCase() }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 100);
}

export type LiqLevelKind = 'realized' | 'estimated';
export interface LiqLevel {
  price: number;
  kind: LiqLevelKind;
  /** Which positions: longs or shorts liquidated (realized), or that would be (estimated). 'mixed' when a realized bucket is level. */
  side: 'long' | 'short' | 'mixed';
  usd: number;
}

export const LIQ_REALIZED_LINES = 8;
export const LIQ_ESTIMATED_PER_SIDE = 2;

/** The levels the chart draws for a profile. `realized` is the coin's stored clusters (any coin: filtered here); `market` is its price, open interest
 *  and the measured long/short split (null when unknown). */
export function buildLiqLevels(
  realized: readonly { coin: string; price: number; total: number; longUsd: number; shortUsd: number }[] | null | undefined,
  coin: string,
  market: { price: number; oi: number; longRatio: number | null; shortRatio: number | null } | null,
  profile: LiqProfile,
): LiqLevel[] {
  const out: LiqLevel[] = [];
  const px = market?.price ?? 0;
  const near = (p: number) => !(px > 0) || Math.abs(p - px) / px <= profile.maxDist;
  // Filter to the range FIRST, then take the heaviest: a heavy cluster far away must not push out the ones near the price.
  const inRange = (realized ?? []).filter(b => near(b.price));
  for (const b of topClustersForCoin(inRange, coin, LIQ_REALIZED_LINES)) {
    out.push({ price: b.price, kind: 'realized', side: b.longUsd > b.shortUsd ? 'long' : b.shortUsd > b.longUsd ? 'short' : 'mixed', usd: b.total });
  }
  if (market && market.price > 0 && market.oi > 0) {
    const bands = computeBands(market.price, market.oi, market.longRatio, market.shortRatio, profile.maxDist);
    const take = (list: typeof bands.longs, side: 'long' | 'short') => {
      list.filter(b => b.usdM !== null && b.usdM > 0)
        .sort((a, b) => (b.usdM ?? 0) - (a.usdM ?? 0))
        .slice(0, LIQ_ESTIMATED_PER_SIDE)
        .forEach(b => out.push({ price: b.price, kind: 'estimated', side, usd: (b.usdM ?? 0) * 1e6 }));
    };
    take(bands.longs, 'long');
    take([...bands.shortsDisplay], 'short');
  }
  return out;
}

export interface PlacedLiq { y: number; labelY: number; kind: LiqLevelKind; side: LiqLevel['side']; usd: number; count: number }

/** Where each tag goes, in the chart's own pixels, so no two tags print on top of each other at any zoom.
 *  Levels of the SAME kind whose lines are closer than `mergePx` become one line (their dollars added, placed at the weighted position).
 *  Then every tag is moved the smallest distance, up or down, that clears the other tags and the `obstacles` (labels other layers already
 *  drew, in the same pixels). Estimated and realized levels are never merged with each other. */
export function placeLiqLabels(
  levels: readonly { y: number; kind: LiqLevelKind; side: LiqLevel['side']; usd: number }[],
  obstacles: readonly number[] = [],
  opts: { mergePx?: number; stepPx?: number; minY?: number; maxY?: number } = {},
): PlacedLiq[] {
  const mergePx = opts.mergePx ?? 12;
  const step = opts.stepPx ?? 14;
  const lo = opts.minY ?? 12;
  const hi = opts.maxY ?? Infinity;
  const valid = levels.filter(l => Number.isFinite(l.y) && l.y >= 0);
  const groups: Array<{ kind: LiqLevelKind; items: typeof valid }> = [];
  for (const kind of ['realized', 'estimated'] as const) {
    const of = valid.filter(l => l.kind === kind).sort((a, b) => a.y - b.y);
    let cur: typeof valid = [];
    for (const l of of) {
      if (cur.length && l.y - cur[cur.length - 1].y < mergePx) cur.push(l);
      else { if (cur.length) groups.push({ kind, items: cur }); cur = [l]; }
    }
    if (cur.length) groups.push({ kind, items: cur });
  }
  const merged = groups.map(g => {
    const usd = g.items.reduce((s, i) => s + i.usd, 0);
    const y = usd > 0 ? g.items.reduce((s, i) => s + i.y * i.usd, 0) / usd : g.items.reduce((s, i) => s + i.y, 0) / g.items.length;
    const long = g.items.filter(i => i.side === 'long').reduce((s, i) => s + i.usd, 0);
    const short = g.items.filter(i => i.side === 'short').reduce((s, i) => s + i.usd, 0);
    const side: LiqLevel['side'] = long > short ? 'long' : short > long ? 'short' : 'mixed';
    return { y, kind: g.kind, side, usd, count: g.items.length };
  }).sort((a, b) => a.y - b.y);

  const taken = [...obstacles];
  const clear = (v: number) => v >= lo && v <= hi && !taken.some(t => Math.abs(t - v) < step);
  return merged.map(m => {
    const want = m.y - 3;
    let labelY = want;
    for (let k = 0; k < 60 && !clear(labelY); k++) {
      const d = Math.ceil((k + 1) / 2) * step;
      const cand = k % 2 === 0 ? want - d : want + d;
      if (clear(cand)) { labelY = cand; break; }
      if (k === 59) labelY = Math.min(hi, Math.max(lo, want));
    }
    taken.push(labelY);
    return { ...m, labelY };
  });
}
