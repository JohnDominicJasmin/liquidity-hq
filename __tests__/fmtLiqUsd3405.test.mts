/* QA: PR #3405 (and #3404), an amount just under a million never prints as "$1000K". Two formatters write the same kind of figure on the Arena chart:
 * fmtHlUsd (lib/hlLevels.ts, the Hyperliquid bands) and fmtLiqUsd (components/KLineProChart.tsx, the older cluster label, not exported, so its real source is cut out and run).
 *   F1 both give the same hand-worked text over the edges: 12, 950, 999.4K, 999.5K, 999.9K, 1M, 2.1M, 850K
 *   F2 planted defects (the old 1,000,000 edge, a K branch that never rounds up into M) are caught in both */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fmtHlUsd } from '../lib/hlLevels.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const CHART = read('components/KLineProChart.tsx');

function cut(src: string): (n: number) => string {
  const m = src.match(/function fmtLiqUsd\(n: number\): string \{\n([\s\S]*?)\n\}\n/);
  if (!m) throw new Error('fmtLiqUsd was not found in components/KLineProChart.tsx');
  return new Function('n', m[1]) as (n: number) => string;   // our own committed source, run in a test
}

const WANT: Array<[number, string]> = [
  [0, '$0'], [12, '$12'], [949.6, '$950'], [999, '$999'], [1_000, '$1K'], [1_499, '$1K'], [1_500, '$2K'], [850_000, '$850K'],
  [999_499, '$999K'],     // still under the edge: the K branch, 999.499 rounds to 999
  [999_500, '$1.0M'],     // the edge: 999.5 would round to 1000 in the K branch
  [999_900, '$1.0M'], [999_999, '$1.0M'], [1_000_000, '$1.0M'], [1_049_999, '$1.0M'], [1_050_000, '$1.1M'], [2_100_000, '$2.1M'],
];

function problems(name: string, f: (n: number) => string): string[] {
  const bad: string[] = [];
  for (const [n, want] of WANT) { const got = f(n); if (got !== want) bad.push(`${name}(${n}): got "${got}", want "${want}"`); }
  if (f(NaN) !== '') bad.push(`${name}(NaN) is not empty`);
  if (f(Infinity) !== '') bad.push(`${name}(Infinity) is not empty`);
  return bad;
}

test('F1. both formatters agree with the hand-worked texts over the edges', () => {
  assert.deepEqual(problems('fmtHlUsd', fmtHlUsd), []);
  assert.deepEqual(problems('fmtLiqUsd', cut(CHART)), []);
});

test('F2. planted defects are caught', () => {
  const mut = (from: string, to: string) => { const o = CHART.replace(from, () => to); assert.notEqual(o, CHART, `mutation did not apply: ${from}`); return o; };
  const cases: Array<[string, string]> = [
    ['old 1,000,000 edge', mut('if (n >= 999_500) return', 'if (n >= 1_000_000) return')],
    ['edge 999,000 (too early)', mut('if (n >= 999_500) return', 'if (n >= 999_000) return')],
    ['K branch truncates', mut('Math.round(n / 1_000)', 'Math.floor(n / 1_000)')],
    ['million rounds up', mut('(n / 1_000_000).toFixed(1)', 'Math.ceil(n / 1_000_000)')],
    ['NaN passes', mut("if (!Number.isFinite(n)) return '';", '')],
  ];
  for (const [name, src] of cases) assert.notDeepEqual(problems('fmtLiqUsd', cut(src)), [], `NOT caught: ${name}`);
});
