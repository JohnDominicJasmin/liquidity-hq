/* QA, #3637 (row 212): one slow candle read no longer costs the strategy fire log the rest of its run (/api/strategies/track). The route's own SlowRead and withinLimit are cut out of the source and run with a fake clock; the walk is pinned by its source.
 *   W1 withinLimit: an answer inside 4 s is returned; one that does not come in 4 s is a SlowRead naming the read and the time; the read itself is NOT cancelled (it still finishes) and its late failure is swallowed
 *   W2 each of the three waits in a unit (the unit's candles, the BTC candles, the taker klines) is held to the limit; the taker request itself is cut a second after it
 *   W3 a unit is counted as evaluated only after ALL its reads came back (so a unit tried twice is counted once)
 *   W4 a unit put aside gets one more try at the end of the walk while budget is left; only what is still missing is skipped; the run is not ok while any unit stays skipped; the health text and the answer name them
 *   W5 the route exports only dynamic and GET
 * Each cell is proven by a planted fault (qa plant batch). */
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const route = readFileSync(new URL('../app/api/strategies/track/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const must = (re: RegExp, what: string) => { const m = re.exec(route); assert.ok(m, `CONTROL: ${what} not found`); return m!; };

function limiter() {
  const src = must(/(const UNIT_READ_LIMIT_MS = [\d_]+;[\s\S]*?async function withinLimit<T>[\s\S]*?\n\})\n/, 'SlowRead and withinLimit')[1];
  const js = strip(`${src}\nreturn { withinLimit, SlowRead, UNIT_READ_LIMIT_MS };`.replace(/^/, 'function build() {\n') + '\n}');
  return (new Function(`${js}\nreturn build;`)() as () => { withinLimit: <T>(p: Promise<T>, what: string) => Promise<T>; SlowRead: new (w: string, ms: number) => Error & { what: string; ms: number }; UNIT_READ_LIMIT_MS: number })();
}
const flush = async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => setImmediate(r)); };

test('W1. withinLimit: a read inside 4 s is returned, a slower one is a SlowRead, the read itself is not cancelled and its late failure is swallowed', async (t: TestContext) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_900_000_000_000 });
  const L = limiter(); assert.equal(L.UNIT_READ_LIMIT_MS, 4_000, 'CONTROL: the limit is 4 s as the PR says');
  const fast = L.withinLimit(new Promise<string>((res) => setTimeout(() => res('candles'), 1_000)), 'btc 15m'); t.mock.timers.tick(1_000); assert.equal(await fast, 'candles', 'inside the limit');
  let finished = false; const slowRead = new Promise<string>((res) => setTimeout(() => { finished = true; res('late'); }, 9_000)); const slow = L.withinLimit(slowRead, 'eth 1h');
  const caught = slow.then(() => null, (e: unknown) => e as { what: string; ms: number; message: string }); t.mock.timers.tick(4_000); const err = await caught;
  assert.ok(err instanceof L.SlowRead, 'a SlowRead'); assert.equal(err!.what, 'eth 1h'); assert.ok(err!.ms >= 4_000, `the time it had taken: ${err!.ms}`); assert.match(err!.message, /slow read: eth 1h \d+ ms/);
  assert.equal(finished, false, 'CONTROL: the read was still running at the limit'); t.mock.timers.tick(5_000); await flush(); assert.equal(finished, true, 'the read is not cancelled: it finishes by itself and fills the shared set'); assert.equal(await slowRead, 'late');
  let unhandled = 0; const onUnhandled = () => { unhandled += 1; }; process.on('unhandledRejection', onUnhandled);
  const failing = new Promise<string>((_, rej) => setTimeout(() => rej(new Error('late failure')), 8_000)); const w = L.withinLimit(failing, 'sol 4h'); const wc = w.then(() => 'ok', (e: unknown) => (e instanceof L.SlowRead ? 'slow' : 'other'));
  t.mock.timers.tick(4_000); assert.equal(await wc, 'slow'); t.mock.timers.tick(5_000); await flush(); process.off('unhandledRejection', onUnhandled);   /* the read fails after the limit: its failure is swallowed */
  assert.equal(unhandled, 0, 'a read that fails after the limit became an unhandled rejection');
  assert.match(route, /async function withinLimit<T>\(p: Promise<T>, what: string\): Promise<T> \{\n\s*const t0 = Date\.now\(\);\n\s*p\.catch\(\(\) => \{\}\);/, 'the late failure of the read is swallowed where the limit is taken (the runner may not report an unhandled rejection, so this is pinned by its text too)');
});

test('W2. each of the three waits in a unit is held to the limit', () => {
  assert.match(route, /const set = await withinLimit\(getClosedCandles\(\{ coin, tf: tf as EMASignalTF, limit: wanted \+ ALTERNATE_LOOKBACK \}\), `\$\{coin\} \$\{tf\}`\);/, 'the unit\'s candles');   /* RE-ANCHORED 28 Dec: wanted plus the alternation lookback */
  assert.match(route, /await withinLimit\(getClosedCandles\(\{ coin: 'btc', tf: tf as EMASignalTF, limit: wanted \+ ALTERNATE_LOOKBACK \}\), `btc \$\{tf\} \(for \$\{coin\}\)`\)/, 'the BTC candles');
  assert.match(route, /const raw = await withinLimit\(\(async \(\) => \{\n\s*const res = await exchangeFetch\(`https:\/\/fapi\.binance\.com\/fapi\/v1\/klines\?symbol=\$\{sym\}&interval=\$\{tf\}&limit=\$\{Math\.min\(1500, wanted \+ ALTERNATE_LOOKBACK\)\}`, \{ cache: 'no-store', signal: AbortSignal\.timeout\(UNIT_READ_LIMIT_MS \+ 1_000\) \}\);[\s\S]*?\}\)\(\), `taker \$\{coin\} \$\{tf\}`\);/, 'the taker read is inside the limit and its request is cut a second after it');
  const code = route.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''); assert.equal((code.match(/withinLimit\(/g) ?? []).length, 3, 'exactly the three waits (the definition is withinLimit<T>(, comments left out)');
});

test('W3. a unit is counted as evaluated only after all its reads came back', () => {
  const unit = must(/(const evalUnit = async[\s\S]*?\n  \};\n)\n  \/\*\* Runs one unit/, 'evalUnit')[1];
  const reads = [...unit.matchAll(/withinLimit\(/g)].map((m) => m.index!); const at = unit.indexOf('evaluated++;'); assert.ok(at > 0 && reads.length >= 3, 'CONTROL: the unit and its three reads were found');
  assert.ok(reads.every((i) => i < at), 'evaluated++ comes after every read of the unit'); assert.equal((unit.match(/evaluated\+\+/g) ?? []).length, 1, 'counted once');
});

test('W4. a unit put aside is tried again while budget is left; what stays missing is skipped, the run is not ok, the health text and the answer name it', () => {
  const tail = must(/(const skipped: Array<[\s\S]*?return NextResponse\.json\(\{[^\n]*\}\);)/, 'the retry and the answer')[1];
  assert.match(tail, /if \(Date\.now\(\) - startedAt > BUDGET_MS\) \{ skipped\.push\(s\); continue; \}\n\s*const again = await tryUnit\(s\.unit\);\n\s*if \(again\) skipped\.push\(\{ unit: s\.unit, \.\.\.again \}\);/, 'one more try while budget is left; only a unit still slow is skipped');
  assert.match(tail, /const ok = errors\.length === 0 && tally\.failed === 0 && !cut && skipped\.length === 0;/, 'the run is not ok while a unit stays skipped');
  assert.match(tail, /\$\{skipped\.length\} unit\$\{skipped\.length === 1 \? '' : 's'\} skipped: slow read \(\$\{skipped\.map\(\(s\) => `\$\{s\.what\} \$\{s\.ms\} ms`\)\.join\(', '\)\}\)/, 'the health text names the read and the time');
  assert.match(tail, /skipped: skipped\.map\(\(s\) => `\$\{s\.unit\.def\.id\} \$\{s\.what\} \$\{s\.ms\} ms`\)/, 'the answer carries skipped'); assert.match(tail, /console\.warn\(`\[strategies-track\] slow read skipped: \$\{s\.unit\.def\.id\} \$\{s\.what\} \$\{s\.ms\} ms`\)/, 'each skipped unit is logged');
  const walk = must(/(for \(let u = 0; u < units\.length; u\+\+\) \{[\s\S]*?\n  \})\n  const skipped/, 'the walk')[1]; assert.match(walk, /const s = await tryUnit\(unit\);\n\s*if \(s\) slow\.push\(\{ unit, \.\.\.s \}\);/, 'a slow unit is put aside and the walk goes on'); assert.equal(/break;/.test(walk.replace(/if \(Date\.now\(\) - startedAt > BUDGET_MS\) break;/, '')), false, 'nothing else stops the walk');
});

test('W5. the route exports only dynamic and GET', () => {
  const exp = [...route.matchAll(/^export (?:const|async function|function|class) (\w+)/gm)].map((m) => m[1]).sort(); assert.deepEqual(exp, ['GET', 'dynamic']);
});
