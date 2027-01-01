/* QA: #3719, assert 7 of its "How to test": an EMA signal fire carries `source` (the venue of the candles its entry came from); an RSI, squeeze or whale fire does not.
 *   S1  heldCandleVenue (lib/ribbonCandles.ts, the REAL reader on stood-in exchanges): null before anything is held; right after fetchRibbonCandles it names the venue that answered
 *       (binance-futures; bybit when Binance gives nothing; okx when both give nothing); it never fetches
 *   S2  checkEMASignal (cut out of app/api/telegram/alert/route.ts and run on stub candles, as alertsScanGroupA does): the queued entry carries `source` = what heldCandleVenue says right after the candles were read; when nothing is held it carries none
 *   S3  the fire log gets it: the entry's `source` is handed to the fire row (`source: e.source`), and no other queue entry is built with a `source` field (the RSI, squeeze and whale entries are built without one, so their fire rows have none)
 * NOT PROVEN HERE: the live route's delivery, the database column (the strategy fires already write it; the column exists). */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { closedCandles, getClosedCandles as _unused, fetchRibbonCandles, heldCandleVenue, clearCandleCache } from '../lib/ribbonCandles.ts';
import { _resetExchangeGuard } from '../lib/exchangeGuard.ts';
import { STRICT_FILTER_PARAMS, DEFAULT_FILTER_PARAMS } from '../lib/strategyCore.ts';
void _unused;

const TF15 = 900_000;
const BUCKET = Math.floor(Date.UTC(2026, 11, 24, 12, 7, 0) / TF15) * TF15;
type Mode = 'ok' | 'empty';
const w = { binance: 'ok' as Mode, bybit: 'ok' as Mode, okx: 'ok' as Mode, calls: 0 };
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const u = new URL(String(input)); const limit = Number(u.searchParams.get('limit') ?? 300);
  if (u.host !== 'fapi.binance.com' && u.host !== 'api.bybit.com' && u.host !== 'www.okx.com') throw new Error(`a request left for ${u.host}`);
  w.calls++;
  const mode = u.host === 'fapi.binance.com' ? w.binance : u.host === 'api.bybit.com' ? w.bybit : w.okx;
  if (mode === 'empty') return u.host === 'www.okx.com' ? json({ code: '0', data: [] }) : u.host === 'api.bybit.com' ? json({ result: { list: [] } }) : json([]);
  const ts = Array.from({ length: Math.min(limit, 600) }, (_, i) => BUCKET - (Math.min(limit, 600) - 1 - i) * TF15);   // closed bars and the forming one (BUCKET)
  if (u.host === 'fapi.binance.com') return json(ts.map((t) => [t, '100', '110', '90', '105', '12']));
  if (u.host === 'api.bybit.com') return json({ result: { list: [...ts].reverse().map((t) => [String(t), '100', '110', '90', '105', '12', '1200']) } });
  return json({ code: '0', data: [...ts.filter((t) => t < BUCKET)].reverse().map((t) => [String(t), '100', '110', '90', '105', '12', '12', '1200', '1']) });
}) as typeof fetch;
beforeEach(() => { w.binance = 'ok'; w.bybit = 'ok'; w.okx = 'ok'; w.calls = 0; clearCandleCache(); _resetExchangeGuard(); });
test.after(() => { globalThis.fetch = realFetch; });

const NOW = BUCKET + 300_000;
test('S1. heldCandleVenue names the venue that answered, and never fetches', async () => {
  assert.equal(heldCandleVenue('btc', '15m', NOW), null, 'nothing held yet: null');
  assert.equal(w.calls, 0, 'heldCandleVenue fetched');
  await fetchRibbonCandles('btc', '15m', NOW, 300);
  assert.equal(heldCandleVenue('btc', '15m', NOW), 'binance-futures'); const calls = w.calls; heldCandleVenue('btc', '15m', NOW); assert.equal(w.calls, calls, 'heldCandleVenue fetched');
  assert.equal(heldCandleVenue('eth', '15m', NOW), null, 'another coin is not held'); assert.equal(heldCandleVenue('btc', '1h', NOW), null, 'another timeframe is not held');
  clearCandleCache(); w.binance = 'empty';
  await fetchRibbonCandles('btc', '15m', NOW, 300); assert.equal(heldCandleVenue('btc', '15m', NOW), 'bybit', 'Binance gave nothing: the set is Bybit\'s');
  clearCandleCache(); w.binance = 'empty'; w.bybit = 'empty';
  await fetchRibbonCandles('btc', '15m', NOW, 300); assert.equal(heldCandleVenue('btc', '15m', NOW), 'okx', 'both gave nothing: the set is OKX\'s');
});

/* ── S2: checkEMASignal, cut out of the route and run on stub candles (the pattern of alertsScanGroupA) ── */
const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (src: string, re: RegExp): string => {
  const m = re.exec(src); assert.ok(m, `not found: ${re}`);
  let start = m!.index + m![0].length - 1;
  if (src[start] === '(') { let pd = 0; for (; start < src.length; start++) { if (src[start] === '(') pd++; else if (src[start] === ')') { pd--; if (pd === 0) break; } } }
  let i = src.indexOf('{', start), d = 0, q = '';
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '/' && n === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; }
  }
  return src.slice(m!.index, i + 1);
};
const scopeOf = (stubs: Record<string, unknown>) => new Proxy(stubs, {
  has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
  get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : () => { throw new Error(`unexpected dependency ${k}`); }),
});
const run = <R,>(code: string, scope: unknown): R => new Function('scope', `with (scope) { ${code} }`)(scope) as R;
const ROUTE = read('app/api/telegram/alert/route.ts');
const TF_MS: Record<string, number> = { '1m': 60_000, '5m': 300_000, '15m': 900_000, '30m': 1_800_000, '1h': 3_600_000, '2h': 7_200_000, '4h': 14_400_000, '1d': 86_400_000 };
const candlesFor = (tf: string) => { const ms = TF_MS[tf], open = Math.floor(Date.now() / ms) * ms; return Array.from({ length: 80 }, (_, i) => ({ time: open - (79 - i) * ms, open: 100, high: 101, low: 99, close: 100, volume: 1 })); };
const checkSrc = strip(cut(ROUTE, /async function checkEMASignal\([\s\S]*?\): Promise<string\[\]> \{/));
type Entry = { coin: string; dir: string; ruleKey: string; price: number; source?: string };
async function scan(held: string | null) {
  const queue: Entry[] = [];
  const order: string[] = [];
  const detect = (c: { time: number }[]) => ({ signalLongs: [{ timestamp: c[c.length - 3].time, index: c.length - 1, fillIndex: c.length - 1, armIndex: c.length - 3, dir: 'long', entryPrice: 100, sl: 99, tp: 102, pending: false }], signalShorts: [] });
  const fn = run<(stamp: string, q: Entry[], muted: Set<string>, tf: string) => Promise<string[]>>(`${checkSrc}\nreturn checkEMASignal;`, scopeOf({
    COINS: ['btc'], LABELS: { btc: 'BTC' }, fmtSignalPrice: (n: number) => String(n), TF_MS, closedCandles,
    fetchRibbonCandles: async () => { order.push('candles'); return candlesFor('1h'); },
    heldCandleVenue: () => { order.push('venue'); return held; },
    noteCandleVenue: () => {},   /* ROW 349: the route notes where the candles came from for the [alert] line; the stand-in does nothing, the read order under test is unchanged */
    detectEMASignals: detect, DEFAULT_FILTER_PARAMS, STRICT_FILTER_PARAMS, emaSignalLastTs: new Map<string, number>(),
  }));
  await fn('stamp', queue, new Set(), '1h');
  return { queue, order };
}
for (const venue of ['binance-futures', 'bybit', 'okx']) {
  test(`S2. an EMA signal entry carries source = ${venue} (what the candle reader holds right after it served the candles)`, async () => {
    const r = await scan(venue);
    assert.ok(r.queue.length >= 1, 'no entry was queued (the stub signal was not picked up)');
    for (const e of r.queue) { assert.equal(e.ruleKey.startsWith('ema_signal_'), true); assert.equal(e.source, venue, `the ${e.ruleKey} entry has source ${e.source}`); }
    assert.ok(r.order.indexOf('candles') >= 0 && r.order.indexOf('venue') > r.order.indexOf('candles'), `the venue is read after the candles, not before (${r.order.join(',')})`);
  });
}
test('S2b. CONTROL: with nothing held the entry carries no source (not a made-up venue)', async () => {
  const r = await scan(null); assert.ok(r.queue.length >= 1);
  for (const e of r.queue) assert.equal(e.source, undefined, `source is ${e.source}`);
});

/* ── S3: the fire row gets it, and only EMA entries are built with one ── */
/** the text of every `queue.push(...)` call in the route (parentheses matched, strings and comments skipped) */
function pushBodies(src: string): Array<{ at: number; body: string }> {
  const out: Array<{ at: number; body: string }> = []; let from = 0;
  for (;;) {
    const i = src.indexOf('queue.push(', from); if (i < 0) break;
    let d = 0, q = '', j = i + 'queue.push'.length;
    for (; j < src.length; j++) {
      const c = src[j], n = src[j + 1];
      if (q) { if (c === '\\') j++; else if (c === q) q = ''; continue; }
      if (c === '/' && n === '/') { j = src.indexOf('\n', j); continue; }
      if (c === '/' && n === '*') { j = src.indexOf('*/', j + 2) + 1; continue; }
      if (c === "'" || c === '"' || c === '`') { q = c; continue; }
      if (c === '(') d++; else if (c === ')') { d--; if (d === 0) break; }
    }
    out.push({ at: i, body: src.slice(i, j + 1) }); from = j;
  }
  return out;
}
test('S3. the fire log takes source from the entry, and only the EMA entry is built with one (RSI, squeeze and whale entries are not)', () => {
  const bodies = pushBodies(ROUTE);
  assert.ok(bodies.length >= 8, `found only ${bodies.length} queue.push calls: the cut is wrong`);
  const withSource = bodies.filter((b) => /(^|[\s,{])source\s*:/.test(b.body.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')));
  assert.equal(withSource.length, 1, `${withSource.length} entries are pushed with a source field (only the EMA signal's may be)`);
  assert.match(withSource[0].body, /ruleKey,?[^]*?source:\s*entryVenue|source:\s*entryVenue[^]*?ruleKey/); assert.match(withSource[0].body, /ruleKey\s*,|ruleKey:/);
  assert.match(ROUTE.slice(ROUTE.lastIndexOf('async function checkEMASignal', withSource[0].at), withSource[0].at), /const entryVenue = heldCandleVenue\(coin, tf\)/, 'the venue is read from the held set before the entry is built');
  const fireRows = ROUTE.split('\n').filter((l) => /source:\s*e\.source/.test(l) && !/^\s*(\/\/|\/\*|\*)/.test(l));
  assert.equal(fireRows.length, 1, 'the fire row is built with source: e.source exactly once');
});
