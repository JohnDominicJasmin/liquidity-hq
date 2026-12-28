/* QA: #3626 "S/R flip's past marks are all found within the chart's time budget" (row 199, PM 2026-12-26; cells written from the PR text, "What QA asserts"). The rule is unchanged; only work that repeated itself is cached, inside one run.
 * Real source is transpiled and run with the project's own relative imports followed (srFlip, chartDrawings and what they import), and ONE module replaced by a spy: lib/srLevels.ts, so the level computations are COUNTED
 * (PM: do not assert milliseconds on a runner; the count cannot flicker). Data: QA's recorded candles (qa/fixtures/btc-klines-2026-12-25: btc, eth, sol x 15m, 1h, 4h, 1d, the last 1,000, closed).
 *   R1 MAIN: for each of the 12 recorded series, the past marks with an unlimited budget are IDENTICAL to asking the live rule at each candle (detect on candles.slice(0, k + 1) with no memo, newest first), and each mark is what the live rule says at its own candle
 *   R2 the work: with the memo the whole run makes at most one level computation per candle prefix; without it (control) many times more
 *   R3 detectSrFlip gives the same result with and without a prefixMemo, at every cut-off candle of every series
 *   R4 a memo is never reused between two series: a memo filled by series A leaves series B's answer unchanged (the key carries the candle's time); every key names a candle of its own series
 *   R5 the live call has no memo and makes no memo entries; the memo is created by recentSignals, one per run */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

const nodeRequire = createRequire(import.meta.url);
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/** loads lib code from source, following relative and "@/" imports, with chosen modules (by repo-relative path) replaced */
function makeLoader(over: Record<string, unknown>) {
  const cache = new Map<string, Record<string, unknown>>();
  const keyOf = (fromRel: string, id: string) => { const rel = id.startsWith('@/') ? id.slice(2) : path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), id)); return /\.(ts|tsx|mts)$/.test(rel) ? rel : `${rel}.ts`; };
  const load = (rel: string): Record<string, unknown> => {
    if (rel in over) return over[rel] as Record<string, unknown>;
    const hit = cache.get(rel); if (hit) return hit;
    const m: { exports: Record<string, unknown> } = { exports: {} }; cache.set(rel, m.exports);
    const code = ts.transpileModule(read(rel), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    new Function('exports', 'module', 'require', code)(m.exports, m, (id: string) => (id.startsWith('.') || id.startsWith('@/') ? load(keyOf(rel, id)) : nodeRequire(id)));
    cache.set(rel, m.exports); return m.exports;
  };
  return load;
}
const real = makeLoader({})('lib/srLevels.ts') as { computeSRLevels: (...a: unknown[]) => unknown };
let calls = 0;
const spy = { ...real, computeSRLevels: (...a: unknown[]) => { calls++; return real.computeSRLevels(...a); } };
const load = makeLoader({ 'lib/srLevels.ts': spy });
type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };
type Result = { verdict: string; signalTimestamp?: number | null; signalDir?: string | null } & Record<string, unknown>;
type Def = { minCandles: number; needsLive?: boolean; detect: (c: readonly Candle[], ctx: Record<string, unknown>) => Result };
const SR = load('lib/strategies/srFlip.ts') as { SR_FLIP: Def; detectSrFlip: (c: readonly Candle[], ctx: Record<string, unknown>) => Result };
const SR_OWN_WINDOW = (SR as unknown as { OWN_WINDOW: number }).OWN_WINDOW;
const CD = load('lib/strategies/chartDrawings.ts') as { recentSignals: (d: Def, c: readonly Candle[], ctx: Record<string, unknown>, o?: { count?: number; windowBars?: number; budgetMs?: number }) => Array<{ ts: number; dir: string }> };

const TF_MS: Record<string, number> = { '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000, '1d': 86_400_000 };
const SERIES: Array<{ id: string; coin: string; tf: string; candles: Candle[] }> = [];
for (const sym of ['btcusdt', 'ethusdt', 'solusdt']) for (const tf of ['15m', '1h', '4h', '1d']) {
  const rows = JSON.parse(read(`qa/fixtures/btc-klines-2026-12-25/${sym}-${tf}.json`)) as Array<[number, string, string, string, string, string]>;
  SERIES.push({ id: `${sym} ${tf}`, coin: sym.replace('usdt', ''), tf, candles: rows.map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] })) });
}
const ctxOf = (s: { coin: string; tf: string }) => ({ coin: s.coin, tf: s.tf, tfMs: TF_MS[s.tf] });
const UNLIMITED = { budgetMs: 1e9 };

/** the live rule asked candle by candle, no memo: what recentSignals means, written out */
function reference(s: { coin: string; tf: string; candles: Candle[] }, count = 6, windowBars = 160) {
  const n = s.candles.length, out: Array<{ ts: number; dir: string }> = [], seen = new Set<string>();
  for (let k = n - 2; k >= Math.max(SR.SR_FLIP.minCandles - 1, n - 1 - windowBars); k--) {
    const r = SR.SR_FLIP.detect(s.candles.slice(0, k + 1), ctxOf(s));
    if (r.verdict === 'wait' || r.signalTimestamp == null || !r.signalDir) continue;
    const id = `${r.signalDir}:${r.signalTimestamp}`; if (seen.has(id)) continue; seen.add(id);
    if (r.signalTimestamp === s.candles[n - 1].time) continue;
    out.push({ ts: r.signalTimestamp, dir: r.signalDir }); if (out.length >= count) break;
  }
  return out;
}

test('R1. MAIN: on every recorded series the past marks equal the live rule asked at each candle, and each mark is what the live rule says at its own candle', () => {
  let total = 0;
  for (const s of SERIES) {
    const got = CD.recentSignals(SR.SR_FLIP, s.candles, ctxOf(s), UNLIMITED);
    assert.deepEqual(got, reference(s), `${s.id}: the past marks differ from the live rule asked candle by candle`);
    for (const m of got) {
      const k = s.candles.findIndex((c) => c.time === m.ts); assert.ok(k > 0, `${s.id}: a mark at a time that is not a candle`);
      const live = SR.SR_FLIP.detect(s.candles.slice(0, k + 1), ctxOf(s));
      assert.ok(live.verdict !== 'wait' && live.signalTimestamp === m.ts && live.signalDir === m.dir, `${s.id}: the live rule at the mark's own candle does not say ${m.dir} there (it says ${live.verdict})`);
    }
    total += got.length;
  }
  assert.ok(total >= 20, `CONTROL: the recorded series carry only ${total} marks, too few to prove anything`);
});

/* RE-ANCHORED 28 Dec (the rule reads its OWN 300-candle window, srFlip.ts OWN_WINDOW; PM's list D): before, every cut-off of a run read the whole series up to it, so the chart's levels at a candle were the same for all later cut-offs and each prefix was worked out ONCE (at most one level computation per candle). Now each cut-off reads its own window of 300, which moves one candle with it: the levels at a candle are computed on a different window for every cut-off, so they cannot be shared and each cut-off needs its own: one per candle it looks back over (LOOKBACK = 120 in srFlip.ts, pinned below) plus one for the target levels at the retest. The need is therefore at most (LOOKBACK + 1) level computations per cut-off, and this is what the cell pins; the memo no longer saves work BETWEEN cut-offs (the control below says so honestly: the run without it makes the same number). Written from that reasoning, not from the count the code happens to reach: a computation that is repeated inside one cut-off, or any extra pass, exceeds it. The time one full run takes is printed for the record (a runner measures it; no assertion on milliseconds). */
/* RE-ANCHORED 28 Dec (fix/arena-sr-flip-faster 0a31372a8, PM: the chart's levels are kept from one candle to the next): a run of past marks does 20 to 22 level computations per cut-off, not LOOKBACK + 1 = 121. The upper bound is the decision (a window read twice, or a pass added, shows as more); the lower bound is the control that the spy counts. */
test('R2. the work of a run: 20 to 22 level computations per cut-off (the levels are kept from one candle to the next)', () => {
  assert.match(read('lib/strategies/srFlip.ts'), /\nconst LOOKBACK = 120;/, 'CONTROL: the look-back of the rule is 120 candles (this bound is written from it)');
  assert.equal(SR_OWN_WINDOW, 300, 'the rule reads its own 300 candles');
  const s = SERIES.find((x) => x.id === 'btcusdt 4h')!; const n = s.candles.length;
  const cutoffs = (n - 2) - Math.max(SR.SR_FLIP.minCandles - 1, n - 1 - 160) + 1;   // recentSignals walks the cut-offs from the one before the newest back through its window of 160
  assert.ok(cutoffs > 100, `CONTROL: only ${cutoffs} cut-offs`);
  calls = 0; const t0 = performance.now(); CD.recentSignals(SR.SR_FLIP, s.candles, ctxOf(s), UNLIMITED); const ms = Math.round(performance.now() - t0); const withMemo = calls;
  calls = 0; reference(s); const without = calls;
  console.log(`[SRFLIP] one full past-marks run over ${cutoffs} cut-offs: ${withMemo} level computations (${(withMemo / cutoffs).toFixed(1)} per cut-off), ${ms} ms on this machine; without the memo ${without}`);
  assert.ok(withMemo <= cutoffs * 22, `${withMemo} level computations for ${cutoffs} cut-offs: more than 22 per cut-off, so the levels are not kept from one candle to the next, a window is read twice or a pass was added`);
  assert.ok(withMemo >= cutoffs * 20, `CONTROL: only ${withMemo} computations for ${cutoffs} cut-offs (under 20 per cut-off): the spy counts too little (the bound proves nothing)`);
  assert.ok(without >= withMemo, 'the memo makes the run do MORE work than no memo');
});

test('R3. detectSrFlip gives the same result with and without a prefixMemo, at every cut-off candle of every series', () => {
  let cuts = 0;
  for (const s of SERIES) {
    const memo = new Map<string, unknown>(); const n = s.candles.length;
    for (let k = Math.max(SR.SR_FLIP.minCandles - 1, n - 161); k < n; k++) {
      const upTo = s.candles.slice(0, k + 1);
      assert.deepEqual(SR.detectSrFlip(upTo, { ...ctxOf(s), prefixMemo: memo }), SR.detectSrFlip(upTo, ctxOf(s)), `${s.id} at candle ${k}: the answer depends on the memo`); cuts++;
    }
  }
  assert.ok(cuts > 1500, `CONTROL: only ${cuts} cut-offs compared`);
});

test('R4. a memo is never reused between two series; every key names a candle of its own series', () => {
  const A = SERIES.find((x) => x.id === 'btcusdt 1h')!; const shifted: Candle[] = SERIES.find((x) => x.id === 'ethusdt 1h')!.candles.map((c) => ({ ...c, time: c.time + 7 * 86_400_000 }));   // another coin, another week: its times are not A's
  const B = { coin: 'eth', tf: '1h', candles: shifted }; const memo = new Map<string, unknown>(); const n = A.candles.length;
  for (let k = n - 60; k < n; k++) SR.detectSrFlip(A.candles.slice(0, k + 1), { ...ctxOf(A), prefixMemo: memo });
  assert.ok(memo.size > 20, 'CONTROL: series A filled the memo');
  const times = new Set(A.candles.map((c) => String(c.time))); for (const key of memo.keys()) assert.ok(times.has(key.split(':').pop()!), `a key does not carry a candle time of its own series: ${key}`);
  for (let k = n - 60; k < n; k++) { const upTo = B.candles.slice(0, k + 1); assert.deepEqual(SR.detectSrFlip(upTo, { ...ctxOf(B), prefixMemo: memo }), SR.detectSrFlip(upTo, ctxOf(B)), `series B at candle ${k}: answered from series A's memo`); }
});

test('R5. the live call has no memo and makes no memo entries; recentSignals makes one memo per run', () => {
  const s = SERIES[0]; const ctx = ctxOf(s) as Record<string, unknown>; assert.equal(ctx.prefixMemo, undefined, 'CONTROL: the live context has no memo');
  const src = read('lib/strategies/chartDrawings.ts'); assert.equal((src.match(/new Map<string, unknown>\(\)/g) ?? []).length >= 1 && /const prefixMemo = new Map<string, unknown>\(\);/.test(src), true, 'recentSignals does not create its memo');
  assert.ok(src.indexOf('const prefixMemo = new Map') > src.indexOf('export function recentSignals') && src.indexOf('const prefixMemo = new Map') < src.indexOf('for (let k = n - 2'), 'the memo is not created once per run, before the loop');
  const other = read('lib/strategies/srFlip.ts'); assert.ok(/const memo = _ctx\.prefixMemo;/.test(other) && /memo\?\.get\(key\)/.test(other) && /memo\?\.set\(key,/.test(other), 'the detector does not treat the memo as optional');
  const types = read('lib/strategies/types.ts'); assert.ok(/prefixMemo\?: Map<string, unknown>;/.test(types), 'the memo is not an optional context field');
});
