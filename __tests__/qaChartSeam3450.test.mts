/* QA: PR #3450, window.__LHQ_QA_CHART__ (lib/qaChartSeam.ts): the read-only view of what the Arena chart holds, for the matrix that checks the numbers.
 *   S1 THE GATE: the seam is on for NEXT_PUBLIC_APP_ENV === 'dev' and for nothing else (prod, unset, misspelt, 'Dev', 'staging' all leave window clean); the real installQaChartSeam is run under each value
 *   S2 READ-ONLY, COPIES: get() hands back plain data: changing what it returns changes neither the chart's data nor the next get(); functions drop out and NaN / Infinity become null; nothing live is returned
 *   S3 NO WAY TO DRAW: the module takes only TYPES from klinecharts (no runtime import) and calls none of the methods that draw, create, change or remove anything; only the reads it needs
 *   S4 WIRING: the chart installs it once the chart exists, removes it when the chart goes, and nothing else in the app imports it
 * Proven red by planting defects in the real files (see the PR comment). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const g = globalThis as unknown as { window?: Record<string, unknown>; document?: unknown };
let n = 0;
async function load(env: string | undefined) {
  if (env === undefined) delete process.env.NEXT_PUBLIC_APP_ENV; else process.env.NEXT_PUBLIC_APP_ENV = env;
  return (await import(`../lib/qaChartSeam.ts?x=${Date.now()}-${n++}`)) as typeof import('../lib/qaChartSeam.ts');
}
const bar = (i: number) => ({ timestamp: 1_700_000_000_000 + i * 60_000, open: 100 + i, high: 101 + i, low: 99 + i, close: 100.5 + i, volume: 10 + i });
function fakeChart() {
  const data = [bar(0), bar(1), bar(2)];
  const calls: string[] = [];
  const chart = {
    getDataList: () => (calls.push('getDataList'), data),
    getIndicators: () => (calls.push('getIndicators'), [{ id: 'ind_1', name: 'SMA', shortName: 'SMA', paneId: 'candle_pane', calcParams: [12], figures: [{ key: 'sma', title: 'SMA: ', type: 'line' }], visible: true, result: [{ sma: 100 }, { sma: Number.NaN }, { sma: 101.5 }], calc: () => 1 }]),
    getOverlays: () => (calls.push('getOverlays'), [{ id: 'ov_1', name: 'srLevelLine', groupId: 'sr', paneId: 'candle_pane', points: [{ timestamp: 1, value: 100 }], extendData: { label: 'S1 $100' }, visible: true, lock: false, zLevel: 3, onClick: () => 1 }]),
    convertToPixel: (p: unknown[]) => (calls.push('convertToPixel'), p.map(() => ({ x: 10, y: 20 }))),
    getSymbol: () => ({ ticker: 'BTCUSDT' }), getPeriod: () => ({ type: 'minute', span: 15 }),
  };
  return { chart, data, calls };
}
const INFO = { coin: 'btc', tf: '15m', layers: { sr: true, structure: false, liq: false, ema: true, rsi: true, gex: false } };

test('S1. the seam is on for dev and for nothing else', async () => {
  for (const [env, on] of [['dev', true], ['prod', false], [undefined, false], ['Dev', false], ['development', false], ['staging', false], ['', false], ['production', false]] as const) {
    g.window = {}; g.document = { querySelector: () => ({ getAttribute: () => 'ema_stack' }) };
    const m = await load(env); assert.equal(m.QA_CHART_SEAM_ON, on, `NEXT_PUBLIC_APP_ENV=${JSON.stringify(env)}`);
    const { chart } = fakeChart(); const off = m.installQaChartSeam(() => chart as never, () => INFO);
    assert.equal('__LHQ_QA_CHART__' in g.window, on, `window.__LHQ_QA_CHART__ must ${on ? '' : 'NOT '}exist under ${JSON.stringify(env)}`);
    off(); assert.equal('__LHQ_QA_CHART__' in g.window, false, 'the cleanup must remove it');
  }
  delete g.window; delete g.document; delete process.env.NEXT_PUBLIC_APP_ENV;
  const m = await load('dev'); assert.doesNotThrow(() => m.installQaChartSeam(() => null, () => INFO)(), 'no window (a server render) must be a no-op');
});

test('S2. get() returns a plain copy: edits do not reach the chart, the next call, or anything live', async () => {
  g.window = {}; g.document = { querySelector: () => ({ getAttribute: () => 'ema_stack' }) };
  const m = await load('dev'); const { chart, data } = fakeChart(); m.installQaChartSeam(() => chart as never, () => INFO);
  const api = (g.window as { __LHQ_QA_CHART__: { get: () => ReturnType<typeof m.snapshotChart> | null } }).__LHQ_QA_CHART__;
  assert.ok(Object.isFrozen(api), 'the published object must be frozen');
  const a = api.get()!; assert.equal(a.coin, 'btc'); assert.equal(a.strategy, 'ema_stack'); assert.equal(a.candles.length, 3); assert.deepEqual(a.layers, INFO.layers); assert.deepEqual(a.labelBoxes, []);
  assert.equal(a.indicators[0].result[1] === null || (a.indicators[0].result[1] as { sma: unknown }).sma === null, true, 'NaN must become null');
  assert.ok(!JSON.stringify(a).includes('function'), 'a function leaked'); assert.equal((a.indicators[0] as unknown as Record<string, unknown>).calc, undefined); assert.equal((a.overlays[0] as unknown as Record<string, unknown>).onClick, undefined);
  assert.equal(a.overlays[0].label, 'S1 $100'); assert.deepEqual(a.overlays[0].pixels, [{ x: 10, y: 20 }]);
  a.candles[0].close = 999999; a.candles.push(bar(9)); (a.indicators[0].result as unknown[]).length = 0; a.layers.sr = false; (a.overlays[0].points as unknown[]).length = 0;
  assert.equal(data[0].close, 100.5, 'editing the copy changed the chart\'s own data'); assert.equal(data.length, 3);
  const b = api.get()!; assert.equal(b.candles[0].close, 100.5); assert.equal(b.candles.length, 3); assert.equal(b.indicators[0].result.length, 3); assert.equal(b.layers.sr, true); assert.equal(b.overlays[0].points.length, 1);
  assert.notEqual(a, b); assert.notEqual(a.candles, b.candles);
  assert.equal(m.installQaChartSeam(() => null, () => INFO) !== undefined, true);
  delete g.window; delete g.document;
});

test('S3. nothing here can draw or change the chart; only reads', () => {
  const src = read('lib/qaChartSeam.ts'), code = strip(src);
  assert.ok(/import type \{ Chart \} from 'klinecharts';/.test(code), 'CONTROL: the type-only import is gone'); assert.ok(!/import \{[^}]*\} from 'klinecharts'/.test(code) && !/require\('klinecharts'\)/.test(code), 'klinecharts is imported at run time');
  const used = [...code.matchAll(/\bchart\.(\w+)\(/g)].map((m) => m[1]).sort();
  assert.deepEqual([...new Set(used)], ['convertToPixel', 'getDataList', 'getIndicators', 'getOverlays', 'getPeriod', 'getSymbol'], 'the seam calls something beyond the six reads');
  assert.ok(!/\.(create|override|remove|set|apply|scroll|zoom|resize|clear|update|push|insert|add|delete|reset)\w*\(/i.test(code.replace(/delete w\.__LHQ_QA_CHART__/, '').replace(/JSON\.(parse|stringify)/g, '')), 'a method that changes something is called');
  assert.ok(/JSON\.parse\(JSON\.stringify\(v \?\? null\)\)/.test(code), 'the deep copy through JSON is gone'); assert.ok(/Object\.freeze\(\{ get \}\)/.test(code), 'the published object is no longer frozen');
  assert.ok(/QA_CHART_SEAM_ON = process\.env\.NEXT_PUBLIC_APP_ENV === 'dev';/.test(code), 'the gate is not exactly === \'dev\'');
});

test('S4. wiring: installed once the chart exists, removed with it, imported nowhere else', () => {
  const chart = strip(read('components/KLineProChart.tsx'));
  assert.ok(/if \(!chartReady\) return;\s*return installQaChartSeam\(\(\) => chartRef\.current,/.test(chart), 'the chart does not install the seam only once it exists and return its cleanup');
  const hits: string[] = [];
  const walk = (dir: string) => { for (const e of readdirSync(new URL('../' + dir + '/', import.meta.url), { withFileTypes: true })) { if (e.name.startsWith('.')) continue; const p = `${dir}/${e.name}`; if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p); } else if (/\.(ts|tsx)$/.test(e.name) && p !== 'lib/qaChartSeam.ts' && /qaChartSeam/.test(read(p))) hits.push(p); } };
  for (const d of ['app', 'components', 'lib']) walk(d);
  assert.deepEqual(hits, ['components/KLineProChart.tsx'], 'the seam is imported by something other than the chart');
});
