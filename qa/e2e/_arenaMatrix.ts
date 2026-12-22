/* THE ARENA MATRIX: what is varied, and the cases that cover it (owner, 2026-12-21: "every time frame, every strategy, every chart layer, every indicator, every adjustable number, different coins and timeframes").
 * PURE: no browser here, so the case list can be unit-tested (__tests__/arenaMatrixCases.test.mts): the lists are the build's own (the strategy registry and the indicator registry are imported, not copied), so a
 * strategy or an indicator added later is in the matrix without anyone remembering. Coins and timeframes are named here and pinned against the chart's own list by the test.
 *
 * THREE KINDS OF CASE
 *   SINGLE-FACTOR: every value of one factor once, the others at their defaults, over the coins and timeframes that matter.
 *   PAIRWISE (all-pairs): every pair of values of two factors appears together in at least one case (coin x tf x strategy x layer set x indicator set), by a greedy cover with a fixed seed. Most failures need two things together, and this finds them with a few hundred cases, not billions.
 *   NUMBERS: every adjustable number at its minimum, its default, its maximum and one odd value, over 5 coins x 3 timeframes; and four invalid entries (empty, zero, negative, too large) once each (the refusal does not depend on the coin).
 * SHARDS: a case's shard is its index modulo the shard count, so the runs are split evenly and no case runs twice. */
import { SELECTABLE_INDICATORS, LAYER_SETTINGS } from '../../lib/strategyRegistry';
import { STRATEGIES } from '../../lib/strategies';

export const COINS = ['btc', 'eth', 'sol', 'tsla', 'xau'] as const;
export const TFS = ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w', '1M'] as const;
export const NUMBER_TFS = ['1m', '1h', '1d'] as const;
export type Coin = (typeof COINS)[number]; export type Tf = (typeof TFS)[number];
/** the 16 strategies of the build, plus the two menu modes */
export const STRATEGY_IDS: readonly string[] = STRATEGIES.map((s) => s.id);
export const STRATEGY_CHOICES: readonly string[] = ['auto', ...STRATEGY_IDS];
/** switchable layers (GEX is drawn where it exists and has no switch) */
export const LAYERS = ['sr', 'structure', 'liq', 'ema', 'rsi'] as const;
export type Layer = (typeof LAYERS)[number];
export type LayerSet = Record<Layer, boolean>;
const set = (on: readonly Layer[]): LayerSet => Object.fromEntries(LAYERS.map((l) => [l, on.includes(l)])) as LayerSet;
export const LAYER_PRESETS: Record<string, LayerSet> = {
  default: set(LAYERS), 'all-off': set([]), 'sr-only': set(['sr']), 'structure-only': set(['structure']), 'liq-only': set(['liq']), 'ema-only': set(['ema']), 'rsi-only': set(['rsi']), 'no-liq': set(['sr', 'structure', 'ema', 'rsi']),
};
/** the indicator CHECKBOXES the Strategy panel offers (the registry's own SELECTABLE_INDICATORS: today SMA, Parabolic SAR, MACD, Bollinger; the other registry entries are not wired into the panel and cannot be switched on by a user) */
export const INDICATOR_IDS: readonly string[] = SELECTABLE_INDICATORS.map((i) => i.id);
/** indicator sets used by the pairwise cover: none, each one alone, pairs, all */
export const INDICATOR_SETS: Record<string, readonly string[]> = {
  none: [], 'all-on': INDICATOR_IDS, ...Object.fromEntries(INDICATOR_IDS.map((id) => [id.toLowerCase(), [id]])), 'sma-boll': ['SMA', 'BOLL'], 'macd-sar': ['MACD', 'SAR'],
};

export interface NumberParam { indicator: string; key: string; label: string; kind: 'int' | 'float'; min: number; max: number; def: number }
/** every adjustable NUMBER in the panel's "Edit settings" box: the EMA ribbon and RSI layers, then the selectable indicators (enums are not numbers) */
export const NUMBER_PARAMS: readonly NumberParam[] = [...LAYER_SETTINGS, ...SELECTABLE_INDICATORS].flatMap((i) => i.paramSchema.flatMap((p) => (p.kind === 'int' || p.kind === 'float' ? [{ indicator: i.id, key: p.key, label: p.label, kind: p.kind, min: p.min, max: p.max, def: p.default } as NumberParam] : [])));
/** an odd valid value: not the minimum, the default or the maximum */
export function oddValue(p: NumberParam): number {
  const taken = new Set([p.min, p.def, p.max]); const span = p.max - p.min;
  for (const f of [0.37, 0.61, 0.23, 0.77, 0.5, 0.11]) { const v = p.kind === 'int' ? Math.round(p.min + span * f) : Math.round((p.min + span * f) * 1000) / 1000; if (!taken.has(v) && v > p.min && v < p.max) return v; }
  return p.kind === 'int' ? p.min + 1 : Math.round((p.min + 0.01) * 1000) / 1000;
}
export const INVALID_ENTRIES = ['empty', 'zero', 'negative', 'too-large'] as const;
export type Invalid = (typeof INVALID_ENTRIES)[number];
export function invalidText(p: NumberParam, k: Invalid): string { return k === 'empty' ? '' : k === 'zero' ? '0' : k === 'negative' ? '-5' : String(p.max * 10 + 1); }

export type Plan = 'pro' | 'free';
export interface Cell {
  id: string; plan: Plan; kind: 'coin-tf' | 'strategy-tf' | 'strategy-coin' | 'layer' | 'indicator' | 'all' | 'pairwise' | 'number' | 'invalid' | 'free-cap';
  coin: Coin; tf: Tf; strategy: string; layers: string; indicators: string;
  number?: { indicator: string; key: string; label: string; value: string; valid: boolean; how: string };
}
const base = { strategy: 'auto', layers: 'default', indicators: 'none' };
let seq = 0;
const cell = (c: Omit<Cell, 'id'>): Cell => ({ id: `${c.kind}-${c.plan}-${c.coin}-${c.tf}-${c.strategy}-${c.layers}-${c.indicators}${c.number ? `-${c.number.indicator}.${c.number.key}=${c.number.how}` : ''}`, ...c });

/** every value of one factor once */
export function singleFactor(plan: Plan): Cell[] {
  const out: Cell[] = [];
  for (const coin of COINS) for (const tf of TFS) out.push(cell({ plan, kind: 'coin-tf', coin, tf, ...base }));                                         // 50
  for (const s of STRATEGY_CHOICES) for (const tf of TFS) out.push(cell({ plan, kind: 'strategy-tf', coin: 'btc', tf, ...base, strategy: s }));           // 170
  for (const s of STRATEGY_CHOICES) for (const coin of COINS) out.push(cell({ plan, kind: 'strategy-coin', coin, tf: '15m', ...base, strategy: s }));     // 85
  for (const [name] of Object.entries(LAYER_PRESETS)) for (const coin of COINS) for (const tf of ['5m', '1h', '1d'] as Tf[]) out.push(cell({ plan, kind: 'layer', coin, tf, ...base, layers: name })); // 8 x 15
  const inds = plan === 'pro' ? Object.keys(INDICATOR_SETS) : INDICATOR_IDS;                                                                            // Free: one indicator at a time (cap 1)
  for (const name of inds) for (const coin of COINS) for (const tf of ['5m', '1h', '1d'] as Tf[]) out.push(cell({ plan, kind: 'indicator', coin, tf, ...base, indicators: plan === 'pro' ? name : name }));
  return out;
}

/** all-pairs cover over coin, tf, strategy, layer preset and indicator set (Pro). Greedy, fixed seed, so the same list every time. */
export function pairwise(plan: Plan = 'pro'): Cell[] {
  const factors: Array<{ name: string; values: string[] }> = [
    { name: 'coin', values: [...COINS] }, { name: 'tf', values: [...TFS] }, { name: 'strategy', values: [...STRATEGY_CHOICES] },
    { name: 'layers', values: Object.keys(LAYER_PRESETS) }, { name: 'indicators', values: plan === 'pro' ? Object.keys(INDICATOR_SETS) : ['none', ...INDICATOR_IDS] },
  ];
  let state = 20261221; const rnd = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
  const key = (a: number, va: number, b: number, vb: number) => `${a}:${va}|${b}:${vb}`;
  const uncovered = new Set<string>();
  for (let a = 0; a < factors.length; a++) for (let b = a + 1; b < factors.length; b++) for (let va = 0; va < factors[a].values.length; va++) for (let vb = 0; vb < factors[b].values.length; vb++) uncovered.add(key(a, va, b, vb));
  const tests: number[][] = [];
  while (uncovered.size) {
    let best: number[] = []; let bestGain = -1;
    for (let attempt = 0; attempt < 40; attempt++) {
      const pick: number[] = []; const order = factors.map((_, i) => i).sort(() => rnd() - 0.5);
      for (const f of order) {
        let bv = 0; let bg = -1;
        for (let v = 0; v < factors[f].values.length; v++) { let g = 0; for (const o of order) { if (o === f || pick[o] === undefined) continue; const [a, b, va, vb] = f < o ? [f, o, v, pick[o]] : [o, f, pick[o], v]; if (uncovered.has(key(a, va, b, vb))) g++; } g += rnd() * 0.5; if (g > bg) { bg = g; bv = v; } }
        pick[f] = bv;
      }
      let gain = 0; for (let a = 0; a < factors.length; a++) for (let b = a + 1; b < factors.length; b++) if (uncovered.has(key(a, pick[a], b, pick[b]))) gain++;
      if (gain > bestGain) { bestGain = gain; best = pick; }
    }
    tests.push(best); for (let a = 0; a < factors.length; a++) for (let b = a + 1; b < factors.length; b++) uncovered.delete(key(a, best[a], b, best[b]));
  }
  return tests.map((t) => cell({ plan, kind: 'pairwise', coin: factors[0].values[t[0]] as Coin, tf: factors[1].values[t[1]] as Tf, strategy: factors[2].values[t[2]], layers: factors[3].values[t[3]], indicators: factors[4].values[t[4]] }));
}

/** every number at min, default, max and one odd value over 5 coins x 3 timeframes, and four invalid entries once each */
export function numberSweep(): Cell[] {
  const out: Cell[] = [];
  NUMBER_PARAMS.forEach((p, pi) => {
    const values: Array<[string, number]> = [['min', p.min], ['default', p.def], ['max', p.max], ['odd', oddValue(p)]];
    for (const [how, v] of values) for (const coin of COINS) for (const tf of NUMBER_TFS) out.push(cell({ plan: 'pro', kind: 'number', coin, tf, ...base, indicators: p.indicator, number: { indicator: p.indicator, key: p.key, label: p.label, value: String(v), valid: true, how } }));
    INVALID_ENTRIES.forEach((k, ki) => out.push(cell({ plan: 'pro', kind: 'invalid', coin: COINS[(pi + ki) % COINS.length], tf: NUMBER_TFS[(pi + ki) % NUMBER_TFS.length], ...base, indicators: p.indicator, number: { indicator: p.indicator, key: p.key, label: p.label, value: invalidText(p, k), valid: false, how: k } })));
  });
  return out;
}

/** a Free account: the second indicator is refused with a clear message (cap 1), on three coins and two timeframes */
export function freeCap(): Cell[] {
  const out: Cell[] = [];
  for (const coin of ['btc', 'eth', 'tsla'] as Coin[]) for (const tf of ['15m', '1h'] as Tf[]) out.push(cell({ plan: 'free', kind: 'free-cap', coin, tf, ...base, indicators: 'SMA+MACD' }));
  return out;
}

export function allCells(): Cell[] {
  const all = [...singleFactor('pro'), ...pairwise('pro'), ...numberSweep(), ...singleFactor('free'), ...pairwise('free'), ...freeCap()];
  const seen = new Set<string>(); const out: Cell[] = [];
  for (const c of all) { if (seen.has(c.id)) continue; seen.add(c.id); out.push(c); }
  void seq; return out;
}
/** the shard "i/n" (1-based) of a plan's cases */
export function shard(cells: Cell[], i: number, n: number): Cell[] { return cells.filter((_, idx) => idx % n === i - 1); }
