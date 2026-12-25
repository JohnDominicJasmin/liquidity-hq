import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { mount, flush } from './_hooksRuntime.mts';
import { installFakeNet } from './_fakeVenue.mts';

/* T16 (owner, row 160): FEWER RSI REVERSAL MARKERS. The written rule (PM's list):
 *   (1) a divergence below ANY ONE of the limits gives no marker: RSI difference under 3, price difference under 0.25 ATR(14), swings closer than 5 or further than 60 candles apart; one that meets all of them does
 *   (2) the RSI divergence STRATEGY gives exactly the same signals before and after (the golden test below must stay GREEN after the change)
 *   (3) the Confluence penalty is off when the only clear divergence is older than 10 closed candles, and on when one is within them
 *   (4) the hover wording exists in all five languages (en, ko, zh, ru, ar); ko, zh, ru and ar are not English
 * The limits are READ FROM THE RULE ABOVE, not from the code (the code has none yet), and each cell says which number it checks.
 *   M1  the markers the real hook returns (reversalWarnings) are exactly the divergences that meet all four limits: on 30 seeded random-walk series (5 m, 999 closed candles), every divergence the detector finds is measured (RSI difference, price difference
 *       in ATR(14) at the confirming swing, distance in candles); a divergence clearly outside a limit (10 % margin on the two measured ones) must have no marker, one clearly inside all must have one. CONTROLS: every limit is hit by some divergence, and some meet all.
 *   G1  GOLDEN, must stay green: lib/strategies/rsiDivergence.ts over 536 stored windows (4 seeded series, a window every 3 candles) gives exactly the 20 signals captured from dev below
 *   C1  the Confluence penalty (the expression of components/ConfluenceScore.tsx, run on the REAL hook's output) is on with a clear divergence 3 to 8 candles old and off with the newest clear one 12 or more candles old
 *   W1  the keys the hover tooltip uses (read from components/KLineProChart.tsx, so a new key is picked up) have a row in en, ko, zh, ru and ar; ko, zh, ru and ar differ from English and are in their own script
 * WHAT THIS CANNOT PROVE: the chart on screen at 390 (qa/e2e/rsi-reversal-hover-390.spec.ts), that the translations are good. */
const { useEMAStrategy } = await import('../lib/useEMAStrategy.ts');
const { DEFAULT_FILTER_PARAMS, atrArr } = await import('../lib/strategyCore.ts');
const { detectRSIDivergence, rsiArr } = await import('../lib/divergence.ts');
const { detectRsiDivergenceTrigger } = await import('../lib/strategies/rsiDivergence.ts');
const NO_SELECTION: readonly string[] = []; const NO_PARAMS = {};
const prng = (s: number) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/* ── M1 and C1: the real hook on seeded series ─────────────────────────────────────────────────────────────────────── */
const IV = 300_000; const BASE = 60_000;
const K0 = Math.round(Date.UTC(2026, 11, 25, 12, 0, 0) / IV) - 1400;
const pathOf = (seed: number) => { const r = prng(seed); let drift = 0; const arr: number[] = []; for (let j = 0; j < 1600; j++) { const prev = arr[j - 1] ?? BASE; if (j % 40 === 0) drift = (r() - 0.5) * 0.004; arr.push(prev * (1 + drift + (r() - 0.5) * 0.004)); } return (k: number): number => arr[k - K0]; };
/** the candles the fake venue shows as closed (it gives newest first, 1000 asked, the forming bar dropped by the hook): oldest first */
function closedModel(finalOf: (k: number) => number, endOpen: number) {
  const out = []; for (let k = 998; k >= 0; k--) { const t = endOpen - k * IV; const c = finalOf(Math.round(t / IV)); out.push({ time: t, open: c * 0.999, high: c * 1.002, low: c * 0.997, close: c, volume: 10 }); } return out;
}
function measure(candles: ReturnType<typeof closedModel>) {
  const rsi = rsiArr(candles.map((c) => c.close), 14); const atr = atrArr(candles, 14);
  return detectRSIDivergence(candles, 14).map((e) => {
    const priorPrice = e.dir === 'bearish' ? candles[e.priorSwingIndex].high : candles[e.priorSwingIndex].low;
    const rsiDiff = Math.abs(rsi[e.index] - rsi[e.priorSwingIndex]); const priceAtr = Math.abs(e.anchorPrice - priorPrice) / atr[e.index]; const dist = e.index - e.priorSwingIndex;
    const clearlyOut = rsiDiff < 3 * 0.9 || priceAtr < 0.25 * 0.9 || dist < 5 || dist > 60;
    const clearlyIn = rsiDiff >= 3 * 1.1 && priceAtr >= 0.25 * 1.1 && dist >= 5 && dist <= 60;
    return { ...e, rsiDiff, priceAtr, dist, clearlyOut, clearlyIn, failed: [rsiDiff < 3 ? 'rsi' : '', priceAtr < 0.25 ? 'atr' : '', dist < 5 ? 'near' : '', dist > 60 ? 'far' : ''].filter(Boolean) };
  });
}
/** the hook, mounted at a moment in the middle of the candle that follows `endOpen` (so the last closed candle opens at endOpen) */
async function emaAt<T = ReturnType<typeof useEMAStrategy>>(finalOf: (k: number) => number, endOpen: number, whileClockIsSet?: (sig: ReturnType<typeof useEMAStrategy>) => T): Promise<T> {
  const now = endOpen + IV + 100_000; mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now });
  const net = installFakeNet({ finalOf: (_b, t, ms) => finalOf(Math.round(t / ms)) });
  const h = mount(() => useEMAStrategy('btc', '5m', 0.0001, 0, DEFAULT_FILTER_PARAMS, NO_SELECTION, true, NO_PARAMS));
  try { for (let i = 0; i < 6; i++) { mock.timers.tick(200); await flush(); } return (whileClockIsSet ? whileClockIsSet(h.current) : h.current) as T; } finally { h.unmount(); net.restore(); mock.timers.reset(); }
}
const END = (Math.floor(Date.UTC(2026, 11, 25, 12, 0, 0) / IV)) * IV;

test('M1. the markers are exactly the divergences that meet all four limits', async () => {
  const hit = { rsi: 0, atr: 0, near: 0, far: 0, all: 0 }; const wrong: string[] = [];
  for (let seed = 1; seed <= 30; seed++) {
    const f = pathOf(seed);
    const sig = await emaAt(f, END); const have = new Set(sig.reversalWarnings.map((w) => w.timestamp));
    const model = measure(closedModel(f, END));
    assert.ok(model.length > 0, `CONTROL: seed ${seed} has divergences`);
    for (const e of model) {
      if (e.clearlyOut) { for (const x of e.failed) hit[x as 'rsi']++; if (have.has(e.timestamp)) wrong.push(`seed ${seed}: a marker at a divergence outside the limits (${e.failed.join('+')}: RSI diff ${e.rsiDiff.toFixed(1)}, price diff ${e.priceAtr.toFixed(2)} ATR, ${e.dist} candles apart)`); }
      else if (e.clearlyIn) { hit.all++; if (!have.has(e.timestamp)) wrong.push(`seed ${seed}: no marker at a divergence inside every limit (RSI diff ${e.rsiDiff.toFixed(1)}, price diff ${e.priceAtr.toFixed(2)} ATR, ${e.dist} candles apart)`); }
    }
  }
  console.log(`[T16] divergences measured by limit hit: ${JSON.stringify(hit)}; markers wrong: ${wrong.length}`);
  for (const k of ['rsi', 'atr', 'near', 'far', 'all'] as const) assert.ok(hit[k] >= (k === 'far' ? 1 : 3), `CONTROL: only ${hit[k]} divergence(s) in the "${k}" class: the cell would not prove that limit`);
  assert.deepEqual(wrong.slice(0, 8), [], `${wrong.length} marker(s) disagree with the limits`);
});

/* ── G1: golden ─────────────────────────────────────────────────────────────────────────────────────────────────────── */
function walk(seed: number, n: number) {
  const r = prng(seed); let p = 100; let drift = 0; const out = [];
  for (let i = 0; i < n; i++) { if (i % 37 === 0) drift = (r() - 0.5) * 0.006; const o = p; p = p * (1 + drift + (r() - 0.5) * 0.012); const hi = Math.max(o, p) * (1 + r() * 0.004), lo = Math.min(o, p) * (1 - r() * 0.004); out.push({ time: 1_700_000_000_000 + i * 900_000, open: o, high: hi, low: lo, close: p, volume: 10 + r() * 5 }); }
  return out;
}
const GOLDEN = ['11:414:buy:1700371700000:105.06650', '11:447:sell:1700401400000:115.38896', '11:558:sell:1700502200000:108.73101', '11:564:sell:1700506700000:108.92907', '11:594:sell:1700533700000:112.84680', '11:663:buy:1700596700000:101.43048',
  '12:405:sell:1700363600000:103.29885', '12:558:sell:1700501300000:98.400802', '12:588:buy:1700528300000:90.890001', '12:603:buy:1700542700000:90.515487', '13:372:buy:1700334800000:97.497344', '13:576:sell:1700518400000:103.83692', '13:582:sell:1700523800000:104.17665',
  '14:318:buy:1700285300000:76.489296', '14:372:buy:1700333900000:71.253166', '14:417:sell:1700374400000:79.748331', '14:483:sell:1700433800000:89.718181', '14:510:buy:1700459000000:84.196423', '14:534:buy:1700480600000:84.608231', '14:615:sell:1700553500000:96.203591'];
test('G1. GOLDEN: the RSI divergence strategy gives exactly the signals dev gave (captured from the strategy code path before the change)', () => {
  const lines: string[] = []; let windows = 0;
  for (const seed of [11, 12, 13, 14]) { const all = walk(seed, 700); for (let end = 300; end <= 699; end += 3) { windows++; const r = detectRsiDivergenceTrigger(all.slice(0, end + 1), {} as never); if (r.verdict !== 'wait') lines.push(`${seed}:${end}:${r.verdict}:${r.signalTimestamp}:${(r.params.swing as number).toPrecision(8)}`); } }
  assert.equal(windows, 536, 'CONTROL: the number of stored windows');
  assert.deepEqual(lines, GOLDEN, 'the strategy now gives different signals than before the change');
});

/* ── C1: the Confluence penalty ──────────────────────────────────────────────────────────────────────────────────────── */
test('C1. the Confluence penalty is on with a clear divergence within 10 closed candles and off when the newest clear one is older', async () => {
  const src = readFileSync(new URL('../components/ConfluenceScore.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const m = /label: t\('CONFLUENCE_SCORE_FACTOR_RSI_DIVERGENCE'\),\n\s*weight: \d+, active: ([^\n]+?),\n/.exec(src); assert.ok(m, 'CONTROL: the penalty factor was not found in components/ConfluenceScore.tsx');
  /* find, on seeded series, an end whose newest clear divergence is 12 or more candles old and one whose newest clear divergence is 3 to 8 candles old (age: the last closed candle's index less the confirming swing's) */
  let f: (k: number) => number = pathOf(1); let oldEnd = 0, recentEnd = 0, seedUsed = 0;
  for (let seed = 1; seed <= 20 && !(oldEnd && recentEnd); seed++) {
    const g = pathOf(seed); oldEnd = 0; recentEnd = 0;
    for (let e = END - 60 * IV; e <= END + 60 * IV && !(oldEnd && recentEnd); e += IV) {
      const clear = measure(closedModel(g, e)).filter((x) => x.clearlyIn); if (!clear.length) continue;
      const age = 998 - clear[clear.length - 1].index;
      if (age >= 12 && age <= 40 && !oldEnd) oldEnd = e; if (age >= 3 && age <= 8 && !recentEnd) recentEnd = e;
    }
    if (oldEnd && recentEnd) { f = g; seedUsed = seed; }
  }
  assert.ok(oldEnd && recentEnd, `CONTROL: no series end with the newest clear divergence 12+ / 3 to 8 candles old was found (old ${oldEnd}, recent ${recentEnd})`);
  console.log(`[T16] penalty scenario: seed ${seedUsed}, old end ${new Date(oldEnd).toISOString()}, recent end ${new Date(recentEnd).toISOString()}`);
  const run = new Function('emaSignal', 'coin', 'tf', 'Date', `return (${m![1]});`) as (...a: unknown[]) => boolean;
  const penalty = (end: number) => emaAt(f, end, (sig) => { try { return { on: run(sig, 'btc', '5m', Date) as boolean, warnings: sig.reversalWarnings.length }; } catch (e) { if (e instanceof ReferenceError) assert.fail(`CONTROL re-point: the penalty expression uses ${e.message}`); throw e; } });
  const recent = await penalty(recentEnd); const old = await penalty(oldEnd);
  console.log(`[T16] penalty with a clear divergence within 8 candles: ${recent.on} (${recent.warnings} marker(s)); newest clear 12 or more candles old: ${old.on} (${old.warnings} marker(s))`);
  assert.equal(recent.on, true, 'the penalty is off although a clear divergence is within 10 closed candles');
  assert.equal(old.on, false, 'the penalty is on although the newest clear divergence is more than 10 closed candles old');
});

/* ── W1: the hover wording in five languages ───────────────────────────────────────────────────────────────────────── */
test('W1. every key the hover tooltip uses has a row in en, ko, zh, ru and ar; the four are not English and are in their own script', () => {
  const chart = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const a = chart.indexOf('{rwTooltip && ('); assert.ok(a > 0, 'CONTROL: the tooltip block was not found'); const z = chart.indexOf('\n        )}', a); const block = chart.slice(a, z);
  const keys = [...new Set([...block.matchAll(/tl\('([A-Z0-9_]+)'/g)].map((x) => x[1]))]; assert.ok(keys.length >= 2, `CONTROL: the tooltip block names ${keys.length} key(s)`);
  const en = JSON.parse(readFileSync(new URL('../lib/labelDefaults.en.json', import.meta.url), 'utf8')) as Record<string, string>;
  const rows = new Map<string, string>(); const dir = new URL('../supabase/migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/\('([A-Z0-9_]+)','(ko|zh|ru|ar)','((?:[^']|'')*)'\)/g)) rows.set(`${m[1]}|${m[2]}`, m[3].replace(/''/g, "'"));
  const script: Record<string, RegExp> = { ko: /[가-힯]/, zh: /[㐀-鿿]/, ru: /[Ѐ-ӿ]/, ar: /[؀-ۿ]/ };
  const bad: string[] = [];
  for (const k of keys) {
    if (!en[k]) bad.push(`${k}: no English default`);
    for (const l of ['ko', 'zh', 'ru', 'ar']) { const v = rows.get(`${k}|${l}`); if (!v) bad.push(`${k}: no ${l} row`); else if (v === en[k] || !script[l].test(v)) bad.push(`${k}: the ${l} row is not in ${l}`); }
  }
  console.log(`[T16] tooltip keys: ${keys.join(', ')}`);
  assert.deepEqual(bad, []);
});

/* ── D1 and B1: the PR's own names (#3588): clearDivergences in lib/divergence.ts, and barsAgo on each marker ───────────────────────── */
test('D1. clearDivergences keeps exactly the divergences that meet all four limits (the limits are the rule\'s numbers, not the code\'s constants)', async () => {
  const { clearDivergences } = await import('../lib/divergence.ts') as unknown as { clearDivergences: (c: unknown[], e: unknown[], p?: number) => Array<{ timestamp: number }> };
  const wrong: string[] = []; let kept = 0, dropped = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const f = pathOf(seed); const candles = closedModel(f, END); const m = measure(candles); const got = new Set(clearDivergences(candles, detectRSIDivergence(candles, 14), 14).map((e) => e.timestamp));
    for (const e of m) { if (e.clearlyIn) { kept++; if (!got.has(e.timestamp)) wrong.push(`seed ${seed}: a clear divergence was dropped`); } else if (e.clearlyOut) { dropped++; if (got.has(e.timestamp)) wrong.push(`seed ${seed}: an unclear divergence (${e.failed.join('+')}) was kept`); } }
  }
  assert.ok(kept >= 5 && dropped >= 5, `CONTROL: ${kept} clear and ${dropped} unclear divergences were measured`);
  assert.deepEqual(wrong.slice(0, 6), []);
});
test('B1. each marker carries barsAgo: the number of closed candles between its confirming swing and the last closed candle', async () => {
  const bad: string[] = []; let n = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const f = pathOf(seed); const sig = await emaAt(f, END); const model = closedModel(f, END); const idx = new Map(detectRSIDivergence(model, 14).map((e) => [e.timestamp, e.index]));
    for (const w of sig.reversalWarnings) { n++; const want = model.length - 1 - (idx.get(w.timestamp) ?? NaN); if ((w as { barsAgo?: number }).barsAgo !== want) bad.push(`seed ${seed}: barsAgo ${(w as { barsAgo?: number }).barsAgo}, expected ${want}`); }
  }
  assert.ok(n >= 5, `CONTROL: only ${n} marker(s) checked`); assert.deepEqual(bad.slice(0, 6), []);
});
