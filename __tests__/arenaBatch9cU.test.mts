/* QA, batch 9c (stub tests; nothing is rendered, nothing is sent). The components' and hooks' own text is cut out of the source and run against stubs.
 *   U1  no sector rotation factor and no AI line for XAU and TSLA (they are not alts); an altcoin keeps both
 *   U2  a Binance answer whose rows have 6 columns keeps the last good perps reading and is retried a minute later; it is never cached as "unknown" for the hour
 *   U3  the Choppiness, RSI divergence and Options gamma rows are absent (not "clear") when their input is missing: a missing options reading; no ribbon read yet (source shape for the two ribbon rows)
 *   U4  the 200-day row: a tangled ribbon below the average is not "Against"; above the average it is unchanged; a long or short against the average is still "Against"
 *   U5  the live liquidation list starts empty when old events are in storage, while the clusters still use those events
 * NOT covered: P2 and P5 (P2: the statement does not name the figure; P5: a blocked socket and a page change need a browser) and Q3, Q6, Q9, Q12 (the rule cannot be derived from the code alone).
 * U3 (the two ribbon rows) and U1's chart side are source-shape checks; the rows are built inside a component. */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { isAlt, computeSectorRotation } from '../lib/sectorRotation.ts';
import { defaultStore } from '../lib/marketStore.ts';
import { gexRegimeFactor } from '../lib/confluence.ts';
import { appPath } from './_appPath.mts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
function scopeOf(stubs: Record<string, unknown>) {
  return new Proxy(stubs, {
    has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
    get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : () => { throw new Error(`unexpected dependency ${k}`); }),
  });
}
const run = <R,>(code: string, scope: unknown): R => new Function('scope', `with (scope) { ${code} }`)(scope) as R;

/* ───────────── U1 ───────────── */
test('U1. XAU and TSLA are not alts and get no sector rotation; an altcoin keeps it', () => {
  assert.equal(isAlt('doge'), true, 'CONTROL: an altcoin');
  const wrong: string[] = [];
  for (const c of ['xau', 'tsla']) if (isAlt(c)) wrong.push(`${c} is treated as an alt (the Confluence factor and the AI line are built for it)`);
  const st = { ...defaultStore, btcDomHistory: [50, 51, 52], altSeasonScore: 20, coins: { btc: { vol24: 1e9, oi: 1e9 }, xau: { vol24: 1e8, oi: 1e8 }, tsla: { vol24: 1e8, oi: 1e8 }, doge: { vol24: 1e8, oi: 1e8 } } } as never;
  assert.notEqual(computeSectorRotation(st, 'doge').line, '-', 'CONTROL: an altcoin has a line');
  const arena = read(appPath('app/arena/page.tsx'));
  const at = arena.indexOf('computeSectorRotation(store, selectedCoin).line');
  assert.ok(at > 0, 'CONTROL: the AI line was not found');
  const guarded = /isAlt\(selectedCoin\)/.test(arena.slice(Math.max(0, at - 160), at + 120));
  for (const c of ['xau', 'tsla']) if (computeSectorRotation(st, c).line !== '-' && !guarded) wrong.push(`${c}: the AI context carries a sector rotation line`);
  assert.deepEqual(wrong, []);
});

/* ───────────── U2 ───────────── */
test('U2. a Binance answer with 6-column rows keeps the last good perps reading and is retried, never cached as unknown', async (t) => {
  const HOUR = 3_600_000, T0 = Math.floor(1_900_000_000_000 / HOUR) * HOUR + 10 * 60_000;
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const mode = { v: 'good' as 'good' | 'short' }; let calls = 0;
  const bars = (perpMul: number) => Array.from({ length: 168 }, (_, i) => { const start = Math.floor(Date.now() / HOUR) * HOUR - (167 - i) * HOUR; return [start, '1', '1', '1', '1', '1', start + HOUR - 1, String(1e6 * perpMul), 1, '1', String(4e5 * perpMul), '0']; });
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = String(input); calls += 1;
    const perp = u.includes('source=binance-futures');
    const rows = mode.v === 'short' ? bars(1).map((r) => r.slice(0, 6)) : bars(perp ? 3 : 1);
    return new Response(JSON.stringify(rows), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  try {
    const { readPerpSpot } = await import('../lib/usePerpSpot.ts');
    const first = await readPerpSpot('btc');
    assert.notEqual(first.lean, 'unknown', 'CONTROL: the good answer gives a reading (' + first.lean + ')');
    t.mock.timers.setTime(T0 + HOUR + 5_000);
    mode.v = 'short';
    const second = await readPerpSpot('btc');
    assert.equal(second.lean, first.lean, `an answer of 6-column rows replaced the last good reading with "${second.lean}"`);
    const before = calls;
    t.mock.timers.setTime(T0 + HOUR + 5_000 + 61_000);
    mode.v = 'good';
    const third = await readPerpSpot('btc');
    assert.ok(calls > before, 'the reading was not asked for again a minute later (it was held for the rest of the hour)');
    assert.notEqual(third.lean, 'unknown');
  } finally { globalThis.fetch = realFetch; }
});

/* ───────────── U3 ───────────── */
test('U3. the Options gamma row is absent, not "clear", when there is no options reading', () => {
  const src = read('components/ConfluenceScore.tsx');
  const line = /\.\.\.\(coin === 'btc'[^\n]*gexRegimeFactor\([^\n]*\n/.exec(src)?.[0] ?? '';
  assert.ok(line, 'CONTROL: the GEX line was not found');
  const absentInFunction = (gexRegimeFactor(null) as unknown) == null;
  const absentInComponent = /btcNetGex\s*!=\s*null|btcNetGex\s*!==\s*null|btcNetGex\s*!==\s*undefined/.test(line);
  assert.ok(absentInFunction || absentInComponent, 'with no options reading the row is built anyway and reads "clear" (gexRegimeFactor(null) is a penalty row with active: false)');
});
test('U3b. the Choppiness and RSI divergence rows are absent, not "clear", while the ribbon read is missing', () => {
  const src = read('components/ConfluenceScore.tsx');
  const wrong: string[] = [];
  for (const key of ['CONFLUENCE_SCORE_FACTOR_CHOPPINESS', 'CONFLUENCE_SCORE_FACTOR_RSI_DIVERGENCE']) {
    const at = src.indexOf(key);
    assert.ok(at > 0, `CONTROL: ${key} not found`);
    const before = src.slice(Math.max(0, at - 220), at);
    if (!/\.\.\.\([^\n]*\?\s*\[/.test(before) && !/\.\.\.\([^\n]*&&\s*\[/.test(before)) wrong.push(`${key}: the row is always in the list, so it reads "clear" while the input is locked, loading or failed`);
  }
  assert.deepEqual(wrong, []);
});

/* ───────────── U4 ───────────── */
test('U4. the 200-day row: tangled ribbon below the average is not "Against"; above it is unchanged', () => {
  const src = read('lib/useEMAStrategy.ts');
  const expr = /label: '200 SMA Filter \(Daily\)',[\s\S]*?pass:\s*([^\n]*?),\n/.exec(src)?.[1];
  assert.ok(expr, 'CONTROL: the row was not found');
  const pass = (o: { have200D: boolean; setupDir: 'long' | 'short' | null; counterTrend: boolean; above200D: boolean }) => new Function('have200D', 'judged', 'counterTrend', 'above200D', `return (${expr});`)(o.have200D, { setupDir: o.setupDir }, o.counterTrend, o.above200D) as boolean | null;
  assert.equal(pass({ have200D: true, setupDir: 'long', counterTrend: true, above200D: false }), false, 'CONTROL: a long below the average is Against');
  assert.equal(pass({ have200D: true, setupDir: 'short', counterTrend: false, above200D: false }), true, 'CONTROL: a short below the average is fine');
  assert.equal(pass({ have200D: true, setupDir: null, counterTrend: false, above200D: true }), true, 'a tangled ribbon above the average is unchanged (true)');
  assert.notEqual(pass({ have200D: true, setupDir: null, counterTrend: false, above200D: false }), false, 'a tangled ribbon below the average reads Against although the ribbon points nowhere');
});

/* ───────────── U5 ───────────── */
test('U5. the live liquidation list starts empty with old events in storage, while the clusters still use them', () => {
  const src = read('components/LiqFeed.tsx');
  const from = src.indexOf('    try {\n      const stored = localStorage.getItem(STORAGE_KEY);'), to = src.indexOf('} catch { /* corrupted storage - ignore */ }', from);
  assert.ok(from > 0 && to > from, 'CONTROL: the seed block was not found');
  const block = strip(`function seed(): void { ${src.slice(from, to + '} catch { /* corrupted storage - ignore */ }'.length)} }`);
  const now = Date.now();
  const stored = JSON.stringify([{ id: 1, symbol: 'BTCUSDT', coin: 'BTC', side: 'LONG', usd: 300_000, price: 64_000, ts: now - 20 * 60_000, source: 'BN' }]);
  const feedCalls: unknown[][] = []; const rebuilds: unknown[][] = []; const history = { current: [] as unknown[] }; let idCounter = 0;
  run<() => void>(`${block}\nreturn seed;`, scopeOf({
    localStorage: { getItem: () => stored }, STORAGE_KEY: 'k', CLUSTER_WIN: 3_600_000, FEED_SIZE: 50, historyRef: history, rebuild: (h: unknown[]) => { rebuilds.push(h); }, setFeed: (v: unknown[]) => { feedCalls.push(v); },
    get idCounter() { return idCounter; }, set idCounter(v: number) { idCounter = v; },
  }))();
  assert.equal(history.current.length, 1, 'CONTROL: the stored event is in the history');
  assert.equal(rebuilds.length >= 1 && (rebuilds[0] as unknown[]).length === 1, true, 'the clusters no longer use the stored events');
  assert.deepEqual(feedCalls.filter((v) => Array.isArray(v) && v.length > 0), [], 'the live list is filled from storage with events that are not live');
});
