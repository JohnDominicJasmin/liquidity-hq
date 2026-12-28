/* QA: #3627 "the channel strategy counts a rail's touches from its first point" (row 201, PM 2026-12-26; cells written from the PR text, "What QA asserts"; the signals the channel gives are FEWER than before: expected, no fault).
 * Real source is transpiled and run with its relative imports followed; one module replaced by a spy where a call must be seen (lib/chartStructureDetect.ts for findChannel). Data: QA's recorded candles (qa/fixtures/btc-klines-2026-12-25).
 *   F1 measureFit: with fromIndex: k the touches before k are not counted; without it (or fromIndex 0) the count is unchanged; past the end it is 0
 *   D1 MAIN: with the DEFAULT options detectStructures gives the result dev gives, on 36 recorded windows (golden digests taken from the dev code, origin/qa 75a634427): the chart's structure layer and Draw structure are unchanged
 *   D2 counting from the first pivot refuses a rail the default counting accepts: on three recorded windows the same options differ only in touchesFromFirstPivot, 1 structure against 0
 *   C1 findChannel calls the detector with CHANNEL_DETECT (and the timeframe)     C2 CHANNEL_DETECT is exactly { touchesFromFirstPivot: true, tolerance: { pct: 0.003 }, minExtraTouches: 3, minDerivedTouches: 3 }
 *   C3 the rails the channel draws are the ones it judged (end prices on the judged fit, start at the rail's first pivot), for the watched channel and for a breakout
 *   W1 STRAT_CHANNEL_DESC: every language's latest row still names 3+ pivots and nothing names a number of touches */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import path from 'node:path';
import ts from 'typescript';

const nodeRequire = createRequire(import.meta.url);
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
function makeLoader(over: Record<string, unknown>) {
  const cache = new Map<string, Record<string, unknown>>();
  const keyOf = (fromRel: string, id: string) => { const rel = id.startsWith('@/') ? id.slice(2) : path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), id)); return /\.(ts|tsx|mts)$/.test(rel) ? rel : `${rel}.ts`; };
  const load = (rel: string): Record<string, unknown> => {
    if (rel in over) return over[rel] as Record<string, unknown>;
    const hit = cache.get(rel); if (hit) return hit;
    const m: { exports: Record<string, unknown> } = { exports: {} }; cache.set(rel, m.exports);
    const code = ts.transpileModule(read(rel), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
    new Function('exports', 'module', 'require', code)(m.exports, m, (id: string) => (id.startsWith('.') || id.startsWith('@/') ? load(keyOf(rel, id)) : nodeRequire(id)));
    cache.set(rel, m.exports); return m.exports;
  };
  return load;
}
type SC = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
type Fit = { slope: number; intercept: number; pointCount: number };
type Rail = { side: 'high' | 'low'; fit: Fit; pivots: Array<{ index: number }> };
const plain = makeLoader({});
const CS = plain('lib/chartStructures.ts') as { measureFit: (c: readonly SC[], fit: Fit, o: { side: string; tolerance: { pct: number } | { abs: number }; fromIndex?: number }) => { touchCount: number }; lineValueAt: (f: Fit, i: number) => number };
const DET = plain('lib/chartStructureDetect.ts') as { detectStructures: (c: readonly SC[], o: Record<string, unknown>) => { structures: unknown[] } };
let seen: Array<{ timeframe?: string } & Record<string, unknown>> = [];
const spied = makeLoader({ 'lib/chartStructureDetect.ts': { ...DET, detectStructures: (c: readonly SC[], o: Record<string, unknown>) => { seen.push(o); return DET.detectStructures(c, o); } } });
const CH = spied('lib/strategies/channel.ts') as { CHANNEL_DETECT: Record<string, unknown>; OWN_WINDOW: number; findChannel: (c: readonly Candle[], tf: string) => { upper: Rail; lower: Rail; dir: string } | null; detectChannel: (c: readonly Candle[], ctx: Record<string, unknown>) => { verdict: string; overlay?: { lines: Array<{ points: Array<{ ts: number; price: number }> }> } } };

type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };
const TF_MS: Record<string, number> = { '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000, '1d': 86_400_000 };
const SERIES: Array<{ id: string; sym: string; tf: string; rows: Array<[number, string, string, string, string, string]> }> = [];
for (const sym of ['btcusdt', 'ethusdt', 'solusdt']) for (const tf of ['15m', '1h', '4h', '1d']) SERIES.push({ id: `${sym} ${tf}`, sym, tf, rows: JSON.parse(read(`qa/fixtures/btc-klines-2026-12-25/${sym}-${tf}.json`)) });
const toSC = (rows: typeof SERIES[number]['rows']): SC[] => rows.map((r) => ({ timestamp: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));
const toC = (rows: typeof SERIES[number]['rows']): Candle[] => rows.map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));
const serie = (id: string) => SERIES.find((s) => s.id === id)!;

test('F1. measureFit: with fromIndex k the touches before k are not counted; without it the count is unchanged', () => {
  const flat: SC[] = Array.from({ length: 20 }, (_, i) => ({ timestamp: i * 60_000, open: 95, high: [2, 4, 6, 12, 14].includes(i) ? 100 : 96, low: 94, close: 95, volume: 1 }));
  const fit: Fit = { slope: 0, intercept: 100, pointCount: 3 }; const tol = { pct: 0.001 };
  const all = CS.measureFit(flat, fit, { side: 'high', tolerance: tol }).touchCount;
  assert.equal(all, 5, 'CONTROL: five candles touch the line');
  assert.equal(CS.measureFit(flat, fit, { side: 'high', tolerance: tol, fromIndex: 10 }).touchCount, 2, 'touches before fromIndex are still counted');
  assert.equal(CS.measureFit(flat, fit, { side: 'high', tolerance: tol, fromIndex: 0 }).touchCount, all, 'fromIndex 0 changes the count');
  assert.equal(CS.measureFit(flat, fit, { side: 'high', tolerance: tol, fromIndex: 13 }).touchCount, 1, 'a later fromIndex does not count only what follows');
  assert.equal(CS.measureFit(flat, fit, { side: 'high', tolerance: tol, fromIndex: 99 }).touchCount, 0, 'past the end the count is not 0');
});

const GOLD: Record<string, string> = JSON.parse(String.raw`{"btcusdt 15m 200":"6ae507c1fa18","btcusdt 15m 500":"6ae507c1fa18","btcusdt 15m 1000":"6ae507c1fa18","btcusdt 1h 200":"f74751494c50","btcusdt 1h 500":"3af5b4362fdd","btcusdt 1h 1000":"6d9967add9d0","btcusdt 4h 200":"6ae507c1fa18","btcusdt 4h 500":"6ae507c1fa18","btcusdt 4h 1000":"6ae507c1fa18","btcusdt 1d 200":"6ae507c1fa18","btcusdt 1d 500":"a28c6e1ae637","btcusdt 1d 499":"6ae507c1fa18","ethusdt 15m 200":"6ae507c1fa18","ethusdt 15m 500":"6ae507c1fa18","ethusdt 15m 1000":"6ae507c1fa18","ethusdt 1h 200":"6ae507c1fa18","ethusdt 1h 500":"6ae507c1fa18","ethusdt 1h 1000":"6ae507c1fa18","ethusdt 4h 200":"6ae507c1fa18","ethusdt 4h 500":"6ae507c1fa18","ethusdt 4h 1000":"6ae507c1fa18","ethusdt 1d 200":"6ae507c1fa18","ethusdt 1d 500":"a28c6e1ae637","ethusdt 1d 499":"6ae507c1fa18","solusdt 15m 200":"ef132f2bf653","solusdt 15m 500":"dde225a90b93","solusdt 15m 1000":"3c1d2967150d","solusdt 1h 200":"02f54cdf4f3b","solusdt 1h 500":"16b5a2d03d28","solusdt 1h 1000":"68b81d61d3f6","solusdt 4h 200":"6ae507c1fa18","solusdt 4h 500":"6ae507c1fa18","solusdt 4h 1000":"6ae507c1fa18","solusdt 1d 200":"6ae507c1fa18","solusdt 1d 500":"a28c6e1ae637","solusdt 1d 499":"6ae507c1fa18"}`);
test('D1. MAIN: with the default options detectStructures gives the result dev gives, on 36 recorded windows', () => {
  let withStructures = 0;
  for (const s of SERIES) for (const w of [200, 500, 'all'] as const) {
    const all = toSC(s.rows); const win = w === 'all' ? all : all.slice(all.length - w); const key = `${s.sym} ${s.tf} ${w === 'all' ? all.length : w}`;
    const res = DET.detectStructures(win, { timeframe: s.tf }); if (res.structures.length > 0) withStructures++;
    assert.equal(createHash('md5').update(JSON.stringify(res)).digest('hex').slice(0, 12), GOLD[key], `${key}: the chart's default structure result is not dev's`);
  }
  assert.equal(Object.keys(GOLD).length, 36, 'CONTROL: 36 golden digests'); assert.ok(withStructures >= 8, `CONTROL: only ${withStructures} windows hold a structure, too few to prove the default is unchanged`);
});

test('D2. counting from the first pivot refuses a rail the default counting accepts (same options otherwise)', () => {
  const A = { tolerance: { pct: 0.003 }, minExtraTouches: 3, minDerivedTouches: 3 };
  for (const [id, end] of [['btcusdt 1h', 860], ['btcusdt 4h', 780], ['ethusdt 1h', 1000]] as const) {
    const s = serie(id); const all = toSC(s.rows); const win = all.slice(Math.max(0, end - 300), end);
    const a = DET.detectStructures(win, { timeframe: s.tf, ...A }).structures.length, b = DET.detectStructures(win, { timeframe: s.tf, ...A, touchesFromFirstPivot: true }).structures.length;
    assert.equal(a, 1, `${id} window ending ${end}: CONTROL: the default counting accepts it (${a})`); assert.equal(b, 0, `${id} window ending ${end}: counting from the first pivot still accepts a rail whose extra touches came before it (${b})`);
  }
});

test('C1. findChannel calls the detector with CHANNEL_DETECT and the timeframe', () => {
  const s = serie('btcusdt 1h'); seen = []; CH.findChannel(toC(s.rows).slice(0, 400), '1h');
  assert.equal(seen.length, 1, 'CONTROL: one detector call'); assert.deepEqual(seen[0], { timeframe: '1h', ...CH.CHANNEL_DETECT }, 'the detector is not asked with CHANNEL_DETECT');
});

test('C2. CHANNEL_DETECT is exactly the four settings the PR states', () => {
  assert.deepEqual(CH.CHANNEL_DETECT, { touchesFromFirstPivot: true, tolerance: { pct: 0.003 }, minExtraTouches: 3, minDerivedTouches: 3 });
});

test('C3. the rails the channel draws are the ones it judged: end prices on the judged fit, start at the rail\'s first pivot', () => {
  assert.equal(CH.OWN_WINDOW, 300, 'the channel reads its own 300 candles (PM 2026-12-28)');
  let watched = 0, broke = 0;
  for (const s of SERIES) {
    const c = toC(s.rows); const n = c.length;
    for (let end = n; end > n - 300 && (watched < 40 || broke < 3); end -= 7) {
      /* RE-ANCHORED 28 Dec (PM 2026-12-28, the channel reads its OWN window: lib/strategies/channel.ts OWN_WINDOW, the newest 300 candles wherever it runs): the strategy draws and judges on the newest OWN_WINDOW candles of what it is given, so the judge is asked on the SAME candles. Asked on a longer window (as this test did before) it can see no channel where the strategy, on its own window, draws one: that is the window, not a fault; on the same window the two must agree on EVERY candle, and the assertion below says so. */
      const full = c.slice(0, end); const win = full.length > CH.OWN_WINDOW ? full.slice(-CH.OWN_WINDOW) : full; const ctx = { coin: s.sym.replace('usdt', ''), tf: s.tf, tfMs: TF_MS[s.tf] }; const r = CH.detectChannel(full, ctx); if (!r.overlay || r.overlay.lines.length !== 2) continue;
      const m = win.length; const isWait = r.verdict === 'wait'; const k = isWait ? m - 1 : win.findIndex((x) => x.time === (r as unknown as { signalTimestamp: number }).signalTimestamp);
      const fit = CH.findChannel(isWait ? win : win.slice(0, k), s.tf); assert.ok(fit, `${s.id} end ${end}: a drawn channel with no judged channel on the strategy's own ${CH.OWN_WINDOW} candles`);
      const [top, bottom] = r.overlay.lines; const first = (rail: Rail) => Math.max(0, Math.min(...rail.pivots.map((p) => p.index), k));
      assert.ok(Math.abs(top.points[1].price - CS.lineValueAt(fit!.upper.fit, k)) < 1e-6 && Math.abs(bottom.points[1].price - CS.lineValueAt(fit!.lower.fit, k)) < 1e-6, `${s.id} end ${end}: a drawn rail ends off the rail the strategy judged`);
      assert.ok(top.points[0].ts === win[first(fit!.upper)].time && bottom.points[0].ts === win[first(fit!.lower)].time, `${s.id} end ${end}: a drawn rail starts away from its first pivot`);
      if (isWait) watched++; else broke++;
    }
  }
  assert.ok(watched >= 5, `CONTROL: only ${watched} watched channels found on the recorded series`);
});

test('W1. STRAT_CHANNEL_DESC: every language\'s latest row still names three pivots (3+ in English), and nothing names a number of touches', () => {
  const last: Record<string, string> = {};
  for (const f of readdirSync(new URL('../supabase/migrations/', import.meta.url)).sort()) for (const m of read(`supabase/migrations/${f}`).matchAll(/\('STRAT_CHANNEL_DESC','([a-z]{2})','((?:[^']|'')*)'\)/g)) last[m[1]] = m[2].replace(/''/g, "'");
  assert.deepEqual(Object.keys(last).sort(), ['ar', 'en', 'ko', 'ru', 'zh'], 'CONTROL: a row for each of the five languages');
  assert.match(read('lib/labelDefaults.en.json'), /"STRAT_CHANNEL_DESC": "First close outside a channel whose broken rail has 3\+ pivots\."/, 'the English default changed');
  for (const [lang, text] of Object.entries(last)) { if (lang === 'en') assert.ok(/3\+ pivots/.test(text), `en: the description no longer names 3+ pivots: ${text}`); assert.doesNotMatch(text, /touch/i, `${lang}: names touches`); assert.deepEqual(text.match(/\d+/g), ['3'], `${lang}: a number other than the 3 pivots appears: ${text}`); }
});

test('D3. every rail the detector returns carries the touch count of its OWN counting: from its first pivot (fitted) or first index (derived) when asked so, the whole window when not', () => {
  type R = { side: 'high' | 'low'; gate: string; fit: Fit; pivots: Array<{ index: number }>; quality: { touchCount: number }; from: { timestamp: number } };
  const A = { tolerance: { pct: 0.003 }, minExtraTouches: 3, minDerivedTouches: 3 }; let rails = 0, derived = 0, differs = 0;
  for (const s of SERIES.filter((x) => x.tf !== '1d')) {
    const all = toSC(s.rows);
    for (let end = all.length; end > all.length - 500; end -= 10) {
      const win = all.slice(Math.max(0, end - 300), end);
      for (const fromFirst of [true, false]) for (const st of DET.detectStructures(win, { timeframe: s.tf, ...A, touchesFromFirstPivot: fromFirst }).structures as Array<{ rails: R[] }>) for (const r of st.rails) {
        const first = r.gate === 'derived' ? win.findIndex((c) => c.timestamp === r.from.timestamp) : Math.min(...r.pivots.map((p) => p.index));
        const own = CS.measureFit(win, r.fit, { side: r.side, tolerance: A.tolerance, fromIndex: fromFirst ? first : undefined }).touchCount;
        assert.equal(r.quality.touchCount, own, `${s.id} end ${end}: a ${r.gate} rail carries ${r.quality.touchCount} touches, its own counting (${fromFirst ? 'from the first point' : 'whole window'}) gives ${own}`);
        if (fromFirst) { rails++; if (r.gate === 'derived') derived++; if (CS.measureFit(win, r.fit, { side: r.side, tolerance: A.tolerance }).touchCount !== own) differs++; }
      }
    }
  }
  assert.ok(rails >= 15 && derived >= 5 && differs >= 5, `CONTROL: ${rails} rails, ${derived} derived, ${differs} where the two countings differ: too few to prove the counting`);
});
