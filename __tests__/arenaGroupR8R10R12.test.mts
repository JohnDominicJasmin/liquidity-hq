/* QA, group R (#3584): R8, R10 and R12 from the PR body. Stub tests: the component's and the hook's own text is cut out of the source and run with a fake clock and stubs; nothing is rendered, nothing is sent.
 *   R8   Market Structure reads again at each 4h close plus the settle time (not 4 hours after the page opened); a failed read is tried again within a minute
 *   R10  "Volume Above MA" passes at the 20-candle average or more and fails just under it (it passed at 0.7 x)
 *   R12  the EMA detail lines show a small price the way the chart does (it read 0)
 * R1 and R2 are in arenaNumbersR1Newest, klinesClosedAnswersR2 and arenaNumbersR2Repeat; the T3 pin in staleSignalKept2678 follows the new retry expression. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { CLOSE_SKEW_MS, msUntilNextClose } from '../lib/candles.ts';
import { COIN_DEC, fmtPrice } from '../lib/marketStore.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const run = <R,>(code: string, stubs: Record<string, unknown>): R => new Function('scope', `with (scope) { ${code} }`)(new Proxy(stubs, {
  has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
  get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : () => { throw new Error(`unexpected dependency ${String(k)}`); }),
})) as R;

/* ───────────── R8 ───────────── */
const H4 = 4 * 3_600_000;
async function structureTimers(ok: boolean, nowMs: number, t: { mock: { timers: { enable: (o: { apis: string[]; now: number }) => void } } }) {
  const src = read('components/MarketStructure.tsx');
  const end = src.indexOf('}, [load]);'); assert.ok(end > 0, 'CONTROL: the load effect was not found');
  const start = src.lastIndexOf('useEffect(() => {', end) + 'useEffect(() => '.length;
  const body = strip(`async function effect(): Promise<unknown> ${src.slice(start, end)} }`.replace('async function effect(): Promise<unknown>', 'function effect(): unknown'));
  t.mock.timers.enable({ apis: ['Date'], now: nowMs });
  const delays: number[] = []; let loads = 0;
  const cleanup = run<() => (() => void) | void>(`${body}\nreturn effect;`, {
    load: async () => { loads += 1; return ok; }, runRef: { current: 0 }, msUntilNextClose, CLOSE_SKEW_MS,
    setTimeout: (_f: unknown, ms: number) => { delays.push(ms); return delays.length; }, clearTimeout() {}, setInterval: (_f: unknown, ms: number) => { delays.push(ms); return delays.length; }, clearInterval() {},
  })();
  for (let i = 0; i < 6; i += 1) await new Promise((r) => setImmediate(r));
  if (typeof cleanup === 'function') cleanup();
  return { delays, loads };
}
test('R8a. Market Structure reads again at the next 4h close plus the settle time, not 4 hours after the page opened', async (t) => {
  const nextClose = (Math.floor(1_900_000_000_000 / H4) + 1) * H4;
  const now = nextClose - 10 * 60_000;
  const { delays, loads } = await structureTimers(true, now, t);
  assert.ok(loads >= 1, 'CONTROL: the first read ran');
  const next = Math.min(...delays);
  assert.ok(next >= 10 * 60_000 + CLOSE_SKEW_MS && next <= 10 * 60_000 + CLOSE_SKEW_MS + 2_000, `the next read is ${Math.round(next / 1000)} s away; the close plus settle time is ${Math.round((10 * 60_000 + CLOSE_SKEW_MS) / 1000)} s away (a fixed 4-hour interval is ${H4 / 1000} s)`);
});
test('R8b. a failed Market Structure read is tried again within a minute', async (t) => {
  const { delays } = await structureTimers(false, (Math.floor(1_900_000_000_000 / H4) + 1) * H4 - 10 * 60_000, t);
  assert.ok(delays.length > 0 && Math.min(...delays) <= 60_000, `after a failed read the next one is ${delays.length ? Math.round(Math.min(...delays) / 1000) : 'never'} s away`);
});

/* ───────────── R10 ───────────── */
test('R10. "Volume Above MA" passes at the 20-candle average and fails just under it', () => {
  const expr = /const volAboveMA = ([^;\n]*);/.exec(read('lib/useEMAStrategy.ts'))?.[1];
  assert.ok(expr, 'CONTROL: the row was not found');
  const f = (volma20: number, lastVol: number) => new Function('volma20', 'lastVol', `return (${expr});`)(volma20, lastVol) as boolean;
  assert.equal(f(1000, 1000), true, 'at exactly the average');
  assert.equal(f(1000, 1500), true, 'CONTROL: above the average');
  assert.equal(f(1000, 990), false, 'at 0.99 x the average the row passes (it passed at 0.7 x)');
  assert.equal(f(0, 5), false, 'CONTROL: no average, no pass');
});

/* ───────────── R12 ───────────── */
test('R12. the EMA detail lines show a small price the way the chart does', () => {
  const m = /const fmt = \(n: number\) => ([^;\n]*);/.exec(read('lib/useEMAStrategy.ts'));
  assert.ok(m, 'CONTROL: the detail formatter was not found');
  const fmt = (coin: string, n: number) => new Function('coin', 'fmtPrice', 'COIN_DEC', 'n', `return ${strip(`const v = ${m![1]};`).replace(/^const v = /, '').replace(/;\s*$/, '')};`)(coin, fmtPrice, COIN_DEC, n) as string;
  const readable = (shown: string, v: number) => { const x = parseFloat(shown.replace(/[^0-9.]/g, '')); return Number.isFinite(x) && Math.abs(x - v) / v <= 0.005; };
  const wrong: string[] = [];
  for (const [coin, v] of [['pepe', 0.0000043], ['bonk', 0.0000234], ['doge', 0.1523]] as const) { const s = fmt(coin, v); if (!readable(s, v)) wrong.push(`${coin} ${v} shows as ${s}`); }
  assert.deepEqual(wrong, []);
  assert.equal(fmt('btc', 64231.5), fmtPrice(64231.5, COIN_DEC.btc), 'CONTROL: a large price is the chart\'s format too');
});
