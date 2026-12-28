/* QA: the Arena matrix case list (qa/e2e/_arenaMatrix.ts). The matrix is only as good as its list, so the list is checked on its own, without a browser:
 *   C1 the lists are the build's (16 strategies + auto, 4 selectable indicators, 16 adjustable numbers) and the coins and timeframes are the chart's own
 *   C2 the pairwise cover is a real all-pairs cover (every pair of values of every two factors is in at least one case), deterministic, and not bloated
 *   C3 the single-factor sweeps hold every value of every factor; the number sweep holds min, default, max, an odd valid value and four invalid entries for every number
 *   C4 ids are unique, shards partition the list (no case twice, none lost)
 * Proven red by planting defects in the generator (see the PR comment). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as M from '../qa/e2e/_arenaMatrix.ts';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('C1. the lists are the build\'s', () => {
  assert.equal(M.STRATEGY_IDS.length, 15); assert.deepEqual(M.STRATEGY_CHOICES.slice(0, 1), ['auto']); assert.equal(M.STRATEGY_CHOICES.length, 16);   /* 28 Dec (owner's decision via PM): the Channel breakout strategy is removed (#3700): 16 to 15 */
  assert.deepEqual([...M.INDICATOR_IDS].sort(), ['BOLL', 'MACD', 'SAR', 'SMA'], 'the panel\'s selectable indicators changed: update the plan');
  assert.equal(M.NUMBER_PARAMS.length, 16, 'the number of adjustable numbers in the Edit settings box changed'); assert.deepEqual([...new Set(M.NUMBER_PARAMS.map((p) => p.indicator))].sort(), ['BOLL', 'EMA_RIBBON', 'MACD', 'RSI', 'SAR', 'SMA']);
  /* the chart's own timeframe list, read from its source, equals ours */
  const src = read('components/KLineProChart.tsx'); const m = /const TFS: ChartTf\[\] = \[([^\]]+)\];/.exec(src); assert.ok(m, 'CONTROL: the chart\'s TFS line was not found');
  assert.deepEqual(m![1].split(',').map((x) => x.trim().replace(/'/g, '')), [...M.TFS], 'the chart\'s timeframes differ from the matrix\'s');
  assert.deepEqual([...M.COINS], ['btc', 'eth', 'sol', 'tsla', 'xau']);
  const sel = read('components/StrategyPanel.tsx'); assert.ok(sel.includes('data-testid="strategy-set-select"') && sel.includes('strategy-indicator-'), 'CONTROL: the panel selectors the runner uses are gone');
});

test('C2. the pairwise cover covers every pair, the same every time', () => {
  for (const plan of ['pro', 'free'] as const) {
    const cells = M.pairwise(plan); const f = (c: M.Cell) => [c.coin, c.tf, c.strategy, c.layers, c.indicators];
    const vals = [[...M.COINS], [...M.TFS], [...M.STRATEGY_CHOICES], Object.keys(M.LAYER_PRESETS), plan === 'pro' ? Object.keys(M.INDICATOR_SETS) : ['none', ...M.INDICATOR_IDS]];
    for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) for (const va of vals[a]) for (const vb of vals[b]) assert.ok(cells.some((c) => f(c)[a] === va && f(c)[b] === vb), `${plan}: pair ${a}=${va} with ${b}=${vb} is not covered`);
    const sizes = vals.map((v) => v.length).sort((x, y) => y - x); const need = sizes[0] * sizes[1];   /* the two largest factors alone need their product: it moved with the strategy count (17 x 10 = 170, now 16 x 10 = 160) */
    assert.ok(cells.length >= need && cells.length <= 400, `${plan}: ${cells.length} pairwise cases (the two largest factors alone need ${need})`);
    assert.deepEqual(M.pairwise(plan).map((c) => c.id), cells.map((c) => c.id), 'the cover is not deterministic');
  }
});

test('C3. every value of every factor is in the sweeps; every number has its values and its invalid entries', () => {
  const sf = M.singleFactor('pro');
  for (const c of M.COINS) assert.ok(sf.some((x) => x.coin === c), c); for (const t of M.TFS) assert.ok(sf.some((x) => x.tf === t), t);
  for (const s of M.STRATEGY_CHOICES) { assert.ok(sf.some((x) => x.strategy === s && x.coin === 'btc' && M.TFS.every((t) => sf.some((y) => y.strategy === s && y.tf === t))), `${s} over every timeframe`); assert.ok(M.COINS.every((c) => sf.some((y) => y.strategy === s && y.coin === c)), `${s} over every coin`); }
  for (const l of Object.keys(M.LAYER_PRESETS)) assert.ok(sf.some((x) => x.layers === l), l);
  for (const i of Object.keys(M.INDICATOR_SETS)) assert.ok(sf.some((x) => x.indicators === i), i);
  const ns = M.numberSweep();
  for (const p of M.NUMBER_PARAMS) {
    for (const how of ['min', 'default', 'max', 'odd']) for (const c of M.COINS) for (const t of M.NUMBER_TFS) assert.ok(ns.some((x) => x.kind === 'number' && x.number!.indicator === p.indicator && x.number!.key === p.key && x.number!.how === how && x.coin === c && x.tf === t), `${p.indicator}.${p.key} ${how} ${c} ${t}`);
    const inv = ns.filter((x) => x.kind === 'invalid' && x.number!.indicator === p.indicator && x.number!.key === p.key); assert.deepEqual(inv.map((x) => x.number!.how).sort(), [...M.INVALID_ENTRIES].sort(), `${p.indicator}.${p.key} invalid entries`);
    const odd = M.oddValue(p); assert.ok(odd > p.min && odd < p.max && odd !== p.def, `${p.indicator}.${p.key}: odd value ${odd} is not odd`);
    assert.ok(Number(M.invalidText(p, 'too-large')) > p.max && Number(M.invalidText(p, 'negative')) < 0 && M.invalidText(p, 'empty') === '' && M.invalidText(p, 'zero') === '0');
  }
  assert.ok(M.freeCap().length >= 6);
});

test('C4. unique ids; shards partition the list', () => {
  const all = M.allCells(); assert.equal(new Set(all.map((c) => c.id)).size, all.length, 'duplicate ids');
  for (const n of [1, 3, 8, 12]) { const got = Array.from({ length: n }, (_, k) => M.shard(all, k + 1, n)); assert.equal(got.reduce((s, g) => s + g.length, 0), all.length, `${n} shards lose or repeat cases`); assert.equal(new Set(got.flat().map((c) => c.id)).size, all.length); assert.ok(Math.max(...got.map((g) => g.length)) - Math.min(...got.map((g) => g.length)) <= 1, 'shards are uneven'); }
  console.log(`[ARENAMATRIX] total ${all.length} cases: pro ${all.filter((c) => c.plan === 'pro').length}, free ${all.filter((c) => c.plan === 'free').length}; by kind ${JSON.stringify(Object.fromEntries([...new Set(all.map((c) => c.kind))].map((k) => [k, all.filter((c) => c.kind === k).length])))}`);
});
