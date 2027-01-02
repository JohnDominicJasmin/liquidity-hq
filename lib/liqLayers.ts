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

/** Stored rows (price already per-token) folded into the feed's own price buckets, for one coin. Each bucket is placed at its dollar-weighted
 *  price (where its liquidations were), not at the rounded step it was grouped by, the same as the live feed's clusters. */
export function bucketWindowRows(rows: readonly StoredLiq[], coin: string): LiqWindowBucket[] {
  const map = new Map<number, { longUsd: number; shortUsd: number; pxUsd: number }>();
  for (const r of rows) {
    if (!Number.isFinite(r.price) || r.price <= 0 || !Number.isFinite(r.usd)) continue;
    const sz = bucketSz(r.price);
    const bp = Math.round(r.price / sz) * sz;
    const cur = map.get(bp) ?? { longUsd: 0, shortUsd: 0, pxUsd: 0 };
    if (r.side === 'LONG') cur.longUsd += r.usd; else cur.shortUsd += r.usd;
    cur.pxUsd += r.price * r.usd;
    map.set(bp, cur);
  }
  return [...map.entries()]
    .map(([step, v]) => { const total = v.longUsd + v.shortUsd; const price = total > 0 ? v.pxUsd / total : step; return { label: String(price), price, longUsd: v.longUsd, shortUsd: v.shortUsd, total, coin: coin.toLowerCase() }; })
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
/** At most this many realized levels per side (longs, shorts, level), the ones nearest the price: five tags stacked into one blob read as noise (owner item 145, PM 2026-12-12). */
export const LIQ_REALIZED_PER_SIDE = 3;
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
  const realizedAll = topClustersForCoin(inRange, coin, LIQ_REALIZED_LINES).map(b => ({
    price: b.price, kind: 'realized' as const, side: (b.longUsd > b.shortUsd ? 'long' : b.shortUsd > b.longUsd ? 'short' : 'mixed') as LiqLevel['side'], usd: b.total,
  }));
  for (const side of ['long', 'short', 'mixed'] as const) {
    realizedAll.filter(l => l.side === side)
      .sort((a, b) => (px > 0 ? Math.abs(a.price - px) - Math.abs(b.price - px) : b.usd - a.usd))   // the nearest to the price (the heaviest when the price is unknown)
      .slice(0, LIQ_REALIZED_PER_SIDE)
      .forEach(l => out.push(l));
  }
  /* OWNER DECISION B (pending): no estimated lines. They were the leverage table's two heaviest tiers (always 20x and 10x) at fixed offsets from today's price, with dollar figures that came from hard-coded tier weights. */
  return out;
}

export interface PlacedLiq { y: number; labelY: number; kind: LiqLevelKind; side: LiqLevel['side']; usd: number; count: number; /** The pane has no free place left for this tag: its line is drawn, its tag is not. */ hidden?: true }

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

  /* ONE STACK, SAME ORDER AS THE LINES (the rule the EMA labels and the S/R tags follow): the tags keep their top-to-bottom order and each sits as near its own line as it can,
     moved only as far as the tag spacing needs (pool-adjacent-violators on the positions), then a tag that still lands on another layer's tag steps just below it. */
  const n = merged.length;
  const pos: number[] = [];
  const blocks: Array<{ sum: number; cnt: number }> = [];
  for (let r = 0; r < n; r++) {
    blocks.push({ sum: merged[r].y - 3 - r * step, cnt: 1 });
    while (blocks.length > 1 && blocks[blocks.length - 2].sum / blocks[blocks.length - 2].cnt > blocks[blocks.length - 1].sum / blocks[blocks.length - 1].cnt) {
      const b = blocks.pop()!; const a = blocks[blocks.length - 1]; a.sum += b.sum; a.cnt += b.cnt;
    }
  }
  for (const b of blocks) for (let c = 0; c < b.cnt; c++) pos.push(b.sum / b.cnt + pos.length * step);
  for (let r = 0; r < n; r++) pos[r] = Math.max(lo, pos[r]);
  for (let r = 1; r < n; r++) pos[r] = Math.max(pos[r], pos[r - 1] + step);
  for (let r = n - 1; r >= 0; r--) { const cap = r === n - 1 ? hi : pos[r + 1] - step; if (pos[r] > cap) pos[r] = Math.max(lo, cap); }
  for (let r = 0; r < n; r++) {
    if (r > 0) pos[r] = Math.max(pos[r], pos[r - 1] + step);
    for (let guard = 0; guard < 8; guard++) {
      const hit = obstacles.find(o => Math.abs(pos[r] - o) < step);
      if (hit === undefined) break;
      pos[r] = hit + step;
    }
  }
  /* THE TAGS FIT THE PANE (a phone chart is short): from the bottom up, a tag past the pane's bottom, or past the tag below it, moves up just far enough,
     and steps above any other layer's tag it would land on. A tag that finds no place below the top keeps its line and drops its tag, rather than
     printing on another one (it used to be pinned to the bottom edge, where several could stack on one spot). */
  const hidden = new Set<number>();
  if (Number.isFinite(hi)) {
    let cap = hi;
    for (let r = n - 1; r >= 0; r--) {
      let y = Math.min(pos[r], cap);
      for (let guard = 0; guard < 8; guard++) {
        const hit = obstacles.find(o => Math.abs(y - o) < step);
        if (hit === undefined) break;
        y = hit - step;
      }
      if (y < lo) { hidden.add(r); continue; }
      pos[r] = y;
      cap = y - step;
    }
  }
  return merged.map((m, r) => ({ ...m, labelY: pos[r], ...(hidden.has(r) ? { hidden: true as const } : {}) }));
}
