/* QA, #3811 "Tests to add": the Confluence Score box and its top-row cell say Loading while the main readings are still on their way (components/ConfluenceScore.tsx). The component's own text, from `const { t } = useLabels();` to the `panelState` line, is run with stubs (the same method as arenaPanelsU3Ceiling3585.test.mts; a cut of our own source, nothing external), with `waitOverFor` and `shownFor` in scope as the component's state.
 *   (1) only VWAP, price below it, ribbon and RSI on their way: loading, never a number; CONTROL: the same with the wait over is ready (the -100 the wait prevents)
 *   (2) the ribbon read, one order-flow input and the RSI: ready with no wait
 *   (3) no RSI: loading before the wait ends, ready after it
 *   (4) nothing at all, the ribbon failed: loading, then unavailable
 *   (5) a shown score (shownFor = the coin) and the ribbon loading again: ready, not loading
 *   (6) the ribbon failed with the rest there: ready; oiTrendAnswered with oiTrend null counts as order flow
 *   (7) the render: the scale exists only in the ready branch and data-confluence-state carries the state */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { computeConfluence, orderFlowFactor, multiTfRsiFactor, gexRegimeFactor } from '../lib/confluence.ts';
import { computeSectorRotation, isAlt } from '../lib/sectorRotation.ts';
import { perpScorePenalty, perpNoticeTone } from '../lib/perpSpot.ts';
import { defaultStore } from '../lib/marketStore.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const SRC = readFileSync(new URL('../components/ConfluenceScore.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
type EMA = Record<string, unknown>;
const from = SRC.indexOf('  const { t } = useLabels();'); const pAt = SRC.indexOf("  const panelState: 'loading' | 'unavailable' | 'ready' ="); const to = SRC.indexOf('\n', pAt);
assert.ok(from > 0 && pAt > from && to > pAt, 'CONTROL: the cut of the component was not found');
const fn = new Function('scope', `with (scope) { ${strip(`function f(props: Record<string, unknown>, waitOverFor: string | null, shownFor: string | null): { panelState: string; score: number | null; verdict: string | null } { const { coin, emaSignal, jpyUsd, structure, aboveCeiling = false } = props as { coin: string; emaSignal: Record<string, unknown>; jpyUsd: number | null; structure: Record<string, unknown> | null; aboveCeiling?: boolean }; ${SRC.slice(from, to)}\n return { panelState, score: typeof result?.score === 'number' ? result.score : null, verdict: result?.verdict ?? null }; }`)}\nreturn f; }`);
const full = (over: { d?: Record<string, unknown>; ema: EMA; waitOver?: boolean; shown?: boolean; coin?: string; bare?: boolean }) => {
  const coin = over.coin ?? 'doge';
  const store = { ...defaultStore, btcDomHistory: over.bare ? [] : [50, 50.1, 50.2], altSeasonScore: over.bare ? null : 50, btcNetGex: null, coins: { btc: { price: 64000, change: 1, fundingRate: null }, [coin]: { price: 0.15, change: 1, ...(over.d ?? {}) } } };
  const scope = new Proxy({
    useLabels: () => ({ t: (k: string) => k }), useMarket: () => ({ store }), useNews: () => ({ econRaw: [], econStale: false }), usePerpSpot: () => null,
    scoreBias: () => ({ bias: 'neutral' }), computeConfluence, orderFlowFactor, multiTfRsiFactor, gexRegimeFactor, computeSectorRotation, isAlt, perpScorePenalty, perpNoticeTone,
  } as Record<string, unknown>, { has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)), get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : () => { throw new Error(`unexpected dependency ${String(k)}`); }) });
  return (fn(scope) as (p: Record<string, unknown>, w: string | null, s: string | null) => { panelState: string; score: number | null; verdict: string | null })({ coin, emaSignal: over.ema, jpyUsd: null, structure: null }, over.waitOver ? coin : null, over.shown ? coin : null);
};
const state = (over: Parameters<typeof full>[0]) => full(over).panelState;
const LOADING: EMA = { loading: true, error: false, signalLock: false, verdict: 'LOADING', chopRegime: null, reversalWarnings: [] };
const READ: EMA = { loading: false, error: false, signalLock: false, verdict: 'TRENDING_LONG', chopRegime: 'trending', reversalWarnings: [] };
const FAILED: EMA = { loading: false, error: true, signalLock: false, verdict: 'LOADING', chopRegime: null, reversalWarnings: [] };

test('(1) only VWAP below the price, ribbon and RSI on their way: loading; with the wait over it is ready (CONTROL: what the wait prevents)', () => {
  assert.equal(state({ d: { vwap: 0.2 }, ema: LOADING }), 'loading', 'a lone VWAP read a score before the other readings arrived');
  assert.equal(state({ d: { vwap: 0.2 }, ema: LOADING, waitOver: true }), 'ready', 'CONTROL: after the wait the same data makes a score (so "loading" above is the wait, not a missing input)');
});
test('(2) the ribbon read, one order-flow input and the RSI: ready with no wait', () => {
  assert.equal(state({ d: { vwap: 0.2, rsi14: 55 }, ema: READ }), 'ready');
});
test('(3) no RSI: loading before the wait ends, ready after it', () => {
  assert.equal(state({ d: { vwap: 0.2 }, ema: READ }), 'loading'); assert.equal(state({ d: { vwap: 0.2 }, ema: READ, waitOver: true }), 'ready');
});
test('(4) nothing at all, the ribbon failed: loading, then unavailable', () => {
  /* a major (BTC): an alt can have a sector-rotation direction, which is a reading on its own */ assert.equal(state({ d: {}, ema: FAILED, bare: true }), 'loading'); assert.equal(state({ d: {}, ema: FAILED, waitOver: true, bare: true }), 'unavailable', 'an altcoin with an EMPTY store (no dominance history, no altseason score, nothing else)');
});
test('(4b) an altcoin with ONLY the altseason reading after the wait: what the box shows, and with which number (PM 2 Jan)', () => {
  const r = full({ d: {}, ema: FAILED, waitOver: true }); console.log('[CONFLUENCE] altcoin with only the altseason reading (score 50, BTC dominance history 50 / 50.1 / 50.2), after the wait: box state ' + r.panelState + ', score ' + r.score + ', verdict ' + r.verdict);
  assert.equal(r.panelState, 'ready', 'the altseason reading is a real input for an altcoin: the box makes a score from it'); assert.ok(r.score !== null, 'a score number'); const w = full({ d: {}, ema: FAILED }); assert.equal(w.panelState, 'loading', 'CONTROL: before the wait the same store is loading');
});
test('(5) a shown score and the ribbon loading again (a timeframe switch): ready, never back to loading', () => {
  assert.equal(state({ d: { vwap: 0.2, rsi14: 55 }, ema: LOADING, shown: true }), 'ready'); assert.equal(state({ d: { vwap: 0.2, rsi14: 55 }, ema: LOADING }), 'loading', 'CONTROL: without the shown mark the same read is loading');
});
test('(6) the ribbon failed with the rest there: ready; oiTrendAnswered with oiTrend null counts as order flow', () => {
  assert.equal(state({ d: { vwap: 0.2, rsi14: 55 }, ema: FAILED }), 'ready', 'a failed ribbon with everything else there is an answer, not a wait');
  assert.equal(state({ d: { oiTrend: null, oiTrendAnswered: true, rsi14: 55 }, ema: READ }), 'ready', 'an answered, empty open-interest trend is an order-flow answer');
  assert.equal(state({ d: { oiTrend: null, rsi14: 55 }, ema: READ }), 'loading', 'CONTROL: the same without the answered mark still waits');
});
test('(7) the render: the scale exists only in the ready branch, and the state is on the card', () => {
  assert.match(SRC, /data-confluence-state=\{panelState\}/, 'the card says its state'); const split = SRC.indexOf("{panelState !== 'ready' ? ("); assert.ok(split > 0, 'the loading/unavailable branch was found');
  const scale = SRC.indexOf('confluence-scale'); assert.ok(scale > split, 'the scale is drawn before the loading branch ends: it can show while loading');
});
