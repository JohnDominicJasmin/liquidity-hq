/* QA, #3585 additions to batch 9c (arenaBatch9cU.test.mts covers U1 to U5 and passes). Stub tests; the component's and the hook's own text is run with stubs and a fake clock.
 *   V1  Confluence on 1W and 1M (aboveCeiling): no Choppiness row and no RSI divergence row; on a read ribbon both are there; with no chop value only the RSI divergence row is there; the "perps not used" count is the number of rows listed
 *   V2  a perps-vs-spot answer that carries the header X-Data-Source: bybit-fallback counts as a failed read even when its rows have all 12 columns: the last good reading stays and the read is tried again a minute later */
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { computeConfluence, orderFlowFactor, multiTfRsiFactor, gexRegimeFactor } from '../lib/confluence.ts';
import { computeSectorRotation, isAlt } from '../lib/sectorRotation.ts';
import { perpScorePenalty, perpNoticeTone } from '../lib/perpSpot.ts';
import { defaultStore } from '../lib/marketStore.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/* ───────────── V1 ───────────── */
const SRC = read('components/ConfluenceScore.tsx');
function rows(props: Record<string, unknown>): string[] {
  const from = SRC.indexOf('  const { t } = useLabels();'), to = SRC.indexOf('  const result = computeConfluence(factors);');
  assert.ok(from > 0 && to > from, 'CONTROL: the factor list was not found');
  const fn = new Function('scope', `with (scope) { ${strip(`function f(props: Record<string, unknown>): string[] | null { const { coin, emaSignal, jpyUsd, structure, aboveCeiling = false } = props as { coin: string; emaSignal: Record<string, unknown>; jpyUsd: number | null; structure: unknown; aboveCeiling?: boolean }; ${SRC.slice(from, to)}\n return factors.map((x: { label: string }) => x.label); }`)}\nreturn f; }`);
  const store = { ...defaultStore, btcDomHistory: [50, 50.1, 50.2], altSeasonScore: 50, btcNetGex: null, coins: { btc: { price: 64000, change: 1, fundingRate: 0.0001 }, doge: { price: 0.15, change: 1, fundingRate: 0.0001, rsi14: 55, rsi1h: 55, rsi4h: 55 } } };
  const scope = new Proxy({
    useLabels: () => ({ t: (k: string, v?: Record<string, unknown>) => (v && 'n' in v ? `${k}:${v.n}` : k) }), useMarket: () => ({ store }), useNews: () => ({ econRaw: [], econStale: false }), usePerpSpot: () => null,
    scoreBias: () => ({ bias: 'neutral' }), orderFlowFactor, multiTfRsiFactor, gexRegimeFactor, computeSectorRotation, isAlt, perpScorePenalty, perpNoticeTone,
  } as Record<string, unknown>, { has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)), get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : () => { throw new Error(`unexpected dependency ${String(k)}`); }) });
  return (fn(scope) as (p: Record<string, unknown>) => string[])(props);
}
const READ = { loading: false, error: false, signalLock: false, verdict: 'TRENDING_LONG', chopRegime: 'trending', reversalWarnings: [] as string[] };
const CHOP = 'CONFLUENCE_SCORE_FACTOR_CHOPPINESS', DIV = 'CONFLUENCE_SCORE_FACTOR_RSI_DIVERGENCE';
test('V1a. CONTROL: on a timeframe the ribbon is read, Choppiness and RSI divergence are rows', () => {
  const r = rows({ coin: 'doge', emaSignal: READ, jpyUsd: null, structure: null });
  assert.ok(r.includes(CHOP) && r.includes(DIV), `rows: ${r.join(', ')}`);
});
test('V1b. on 1W and 1M (above the analysis ceiling) there is no Choppiness row and no RSI divergence row', () => {
  const r = rows({ coin: 'doge', emaSignal: READ, jpyUsd: null, structure: null, aboveCeiling: true });
  assert.deepEqual(r.filter((x) => x === CHOP || x === DIV), [], 'the rows read "clear" from the 1d stand-in read on a timeframe where the ribbon is not read');
});
test('V1b2. (row 339) on 1W and 1M the EMA ribbon row and its vote are gone too; on 1D and below the row stays, for a long and for a short read', () => {
  const EMA = 'CONFLUENCE_SCORE_FACTOR_EMA_RIBBON';
  assert.equal(rows({ coin: 'doge', emaSignal: READ, jpyUsd: null, structure: null, aboveCeiling: true }).includes(EMA), false, 'a row for the ribbon on a timeframe where the ribbon is not read (it voted from the 1d stand-in)');
  assert.equal(rows({ coin: 'doge', emaSignal: READ, jpyUsd: null, structure: null, aboveCeiling: false }).includes(EMA), true, 'CONTROL: the ribbon row is there on a timeframe where it is read');
  for (const bad of [{ loading: true }, { error: true }, { signalLock: true }, { verdict: 'LOADING' }]) assert.equal(rows({ coin: 'doge', emaSignal: { ...READ, ...bad }, jpyUsd: null, structure: null }).includes(EMA), false, `no read (${JSON.stringify(bad)}): no row`);
  assert.match(SRC, /\.\.\.\(!ribbonRead\n/, 'the row is no longer dropped on !ribbonRead');
});
test('V1c. with the ribbon read but no chop value there is no Choppiness row, and the RSI divergence row is there', () => {
  const r = rows({ coin: 'doge', emaSignal: { ...READ, chopRegime: null }, jpyUsd: null, structure: null });
  assert.equal(r.includes(CHOP), false, 'a Choppiness row without a value reads "clear"'); assert.equal(r.includes(DIV), true, 'CONTROL: the RSI divergence row stays');
});
test('V1d. the "perps not used" count is the number of rows listed', () => {
  assert.match(SRC, /CONFLUENCE_PERP_SPOT_NOT_USED', \{ n: factors\.length \}/, 'the count is not factors.length');
  assert.ok(rows({ coin: 'doge', emaSignal: READ, jpyUsd: null, structure: null, aboveCeiling: true }).length >= 1, 'CONTROL: rows are listed');
});

/* ───────────── V2 ───────────── */
test('V2. a bybit-fallback answer with 12 columns is a failed read: the last good reading stays, and it is read again a minute later', async (t: TestContext) => {
  const HOUR = 3_600_000, T0 = Math.floor(1_900_000_000_000 / HOUR) * HOUR + 10 * 60_000;
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const mode = { v: 'good' as 'good' | 'fallback' }; let calls = 0;
  const bars = (perpMul: number) => Array.from({ length: 168 }, (_, i) => { const start = Math.floor(Date.now() / HOUR) * HOUR - (167 - i) * HOUR; return [start, '1', '1', '1', '1', '1', start + HOUR - 1, String(1e6 * perpMul), 1, '1', String(4e5 * perpMul), '0']; });
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = String(input); calls += 1; const perp = u.includes('source=binance-futures');
    /* the fallback's rows are complete (12 columns) and say the opposite: spot-led */
    const rowsOut = mode.v === 'fallback' ? bars(perp ? 0.4 : 1) : bars(perp ? 3 : 1);
    return new Response(JSON.stringify(rowsOut), { status: 200, headers: { 'content-type': 'application/json', ...(mode.v === 'fallback' ? { 'X-Data-Source': 'bybit-fallback' } : {}) } });
  }) as typeof fetch;
  try {
    const { readPerpSpot } = await import('../lib/usePerpSpot.ts');
    const first = await readPerpSpot('btc');
    assert.notEqual(first.lean, 'unknown', 'CONTROL: the good answer gives a reading');
    t.mock.timers.setTime(T0 + HOUR + 5_000); mode.v = 'fallback';
    const second = await readPerpSpot('btc');
    assert.equal(second.lean, first.lean, `a fallback answer replaced the last good reading "${first.lean}" with "${second.lean}"`);
    const before = calls; t.mock.timers.setTime(T0 + HOUR + 5_000 + 61_000); mode.v = 'good';
    const third = await readPerpSpot('btc');
    assert.ok(calls > before, 'the reading was not asked for again a minute later'); assert.equal(third.lean, first.lean);
  } finally { globalThis.fetch = realFetch; }
});
test('V1e. the Arena page passes the ceiling to the Confluence Score, so the rule above applies on 1W and 1M', () => {
  const arena = read('app/(main)/arena/page.tsx');
  const tag = /<ConfluenceScore[^>]*\/>/.exec(arena)?.[0];
  assert.ok(tag, 'CONTROL: the ConfluenceScore tag was not found');
  assert.match(tag!, /aboveCeiling=\{aboveAnalysisCeiling\}/, 'the page does not pass aboveCeiling, so on 1W and 1M the two rows read "clear" from the 1d stand-in read');
});
