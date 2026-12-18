/* QA: PR #3368 (every error a customer sees reaches GlitchTip, our own table and the /ops card). Dev writes no tests; these are the pins Dev asked for.
 *   C1  cleanShownError rejects an unknown area, and an area that is not a string
 *   C2  it rejects a key with lowercase letters, spaces or the wrong length, and a key that is not a string
 *   C3  a coin over 16 characters, with capitals or with other characters becomes null (the row is still reported without it)
 *   C4  a tf outside the list becomes null; every tf in the list is kept
 *   C5  a status of 600, 1.5, -1 or a string becomes null; 0 and 599 are kept
 *   C6  a valid report comes back as exactly the six cleaned fields, nothing else, and an unknown source becomes null
 *   A1  admitShownError admits one key once, and stops after 8 distinct ones (MAX_PER_PAGE)
 *   R1  POST /api/shown-error answers 204 on every path (source: it never returns another status)
 *   R2  it inserts only after cleanShownError accepted the row, and the insert holds only the six cleaned columns
 *   R3  it is rate limited three ways (per address 30 a minute, 300 in all, 100 per area) and the limit check comes before the insert
 * WHAT THIS CANNOT PROVE: the route running against a real table (QA's browser check on the dev site: block /api/market/klines, press a read, one row in lhq_dev_shown_errors), and that GlitchTip receives the event. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanShownError, admitShownError, SHOWN_ERROR_AREAS, MAX_PER_PAGE } from '../lib/shownErrors.ts';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ROUTE = read('app/api/shown-error/route.ts');

test('C1. an unknown or non-string area is not reportable; every listed area is', () => {
  for (const bad of ['nope', 'ARENA-READ', 'arena read', '', null, undefined, 5, {}]) assert.equal(cleanShownError(bad, 'ARENA_ERROR_X', {}), null, `area ${String(bad)}`);
  assert.ok(SHOWN_ERROR_AREAS.length >= 10, 'the area list shrank');
  for (const a of SHOWN_ERROR_AREAS) assert.ok(cleanShownError(a, 'ARENA_ERROR_X', {}), `listed area ${a} was rejected`);
});

test('C2. a key must be 2 to 60 capitals, digits or underscores', () => {
  for (const bad of ['arena_error_x', 'ARENA ERROR', 'A', 'A'.repeat(61), 'ARENA-ERROR', 'ARENA_ERROR!', '', null, undefined, 7]) assert.equal(cleanShownError('arena-read', bad, {}), null, `key ${String(bad)}`);
  for (const ok of ['AB', 'ARENA_ERROR_BYBIT_API', 'A'.repeat(60), 'E2']) assert.ok(cleanShownError('arena-read', ok, {}), `key ${ok}`);
});

test('C3. a coin is 1 to 16 lowercase letters or digits, else it is dropped (not the whole report)', () => {
  for (const bad of ['a'.repeat(17), 'BTC', 'btc usdt', 'btc-usdt', '', 'btc/usdt', 5]) assert.equal(cleanShownError('arena-read', 'ARENA_ERROR_X', { coin: bad })?.coin, null, `coin ${String(bad)}`);
  assert.equal(cleanShownError('arena-read', 'ARENA_ERROR_X', { coin: 'a'.repeat(16) })?.coin, 'a'.repeat(16));
  assert.equal(cleanShownError('arena-read', 'ARENA_ERROR_X', { coin: 'btc' })?.coin, 'btc');
});

test('C4. a tf must be in the list; every listed tf is kept', () => {
  for (const bad of ['2d', '1H', '1 h', '60', '', 5]) assert.equal(cleanShownError('arena-read', 'ARENA_ERROR_X', { tf: bad })?.tf, null, `tf ${String(bad)}`);
  for (const ok of ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '8h', '12h', '1d', '3d', '1w', '1M']) assert.equal(cleanShownError('arena-read', 'ARENA_ERROR_X', { tf: ok })?.tf, ok, `tf ${ok}`);
});

test('C5. a status must be a whole number from 0 to 599', () => {
  for (const bad of [600, 1.5, -1, '404', NaN, Infinity, null]) assert.equal(cleanShownError('arena-read', 'ARENA_ERROR_X', { status: bad })?.status, null, `status ${String(bad)}`);
  for (const ok of [0, 200, 429, 599]) assert.equal(cleanShownError('arena-read', 'ARENA_ERROR_X', { status: ok })?.status, ok, `status ${ok}`);
});

test('C6. a valid report comes back as exactly the six cleaned fields; an unknown source is dropped; a context that is not an object is ignored', () => {
  const r = cleanShownError('arena-read', 'ARENA_ERROR_BYBIT_API', { coin: 'eth', tf: '1h', source: 'bybit', status: 502, email: 'a@b.c', message: 'free text', url: 'https://x' });
  assert.deepEqual(r, { area: 'arena-read', key: 'ARENA_ERROR_BYBIT_API', coin: 'eth', tf: '1h', source: 'bybit', status: 502 });
  assert.deepEqual(Object.keys(r!).sort(), ['area', 'coin', 'key', 'source', 'status', 'tf']);
  assert.equal(cleanShownError('arena-read', 'ARENA_ERROR_X', { source: 'someones-server' })?.source, null);
  assert.deepEqual(cleanShownError('chart', 'CHART_ERROR_X', 'text'), { area: 'chart', key: 'CHART_ERROR_X', coin: null, tf: null, source: null, status: null });
  assert.deepEqual(cleanShownError('chart', 'CHART_ERROR_X', null), { area: 'chart', key: 'CHART_ERROR_X', coin: null, tf: null, source: null, status: null });
});

test('A1. one report is admitted once, and a page stops after 8 distinct ones', () => {
  assert.equal(MAX_PER_PAGE, 8, 'the per-page cap changed (update this pin with it)');
  const seen = new Set<string>();
  const e = cleanShownError('arena-read', 'ARENA_ERROR_X', { coin: 'btc', tf: '1h' })!;
  assert.equal(admitShownError(seen, e), true, 'the first report was refused');
  assert.equal(admitShownError(seen, e), false, 'the same report was admitted twice');
  assert.equal(admitShownError(seen, { ...e, coin: 'eth' }), true, 'a different coin is a different report');
  const s2 = new Set<string>(); let admitted = 0;
  for (let i = 0; i < 20; i++) if (admitShownError(s2, cleanShownError('arena-read', `ARENA_ERROR_${i}X`, {})!)) admitted++;
  assert.equal(admitted, 8, 'a page must stop after 8 distinct reports');
  assert.equal(admitShownError(s2, cleanShownError('arena-read', 'ARENA_ERROR_BRANDNEW', {})!), false, 'the 9th was admitted');
});

test('R1. the route answers 204 on every path and never another status', () => {
  const statuses = [...ROUTE.matchAll(/status:\s*(\d{3})/g)].map((m) => m[1]);
  assert.ok(statuses.length >= 5, 'fewer return paths than before: update this pin or check the route');
  assert.deepEqual([...new Set(statuses)], ['204'], `the route can answer something other than 204: ${[...new Set(statuses)].join(', ')}`);
  assert.doesNotMatch(ROUTE, /NextResponse\.json\(/, 'the route answers with a body');
});

test('R2. it inserts only after the row was cleaned, and only the six cleaned columns', () => {
  const clean = ROUTE.indexOf('cleanShownError(');
  const reject = ROUTE.indexOf('if (!e) return new NextResponse(null, { status: 204 });');
  const insert = ROUTE.indexOf('.insert(');
  assert.ok(clean > 0 && reject > clean && insert > reject, 'the insert is not behind the cleaned-row check');
  assert.equal(ROUTE.match(/\.insert\(/g)?.length, 1, 'more than one insert');
  assert.match(ROUTE, /\.insert\(\{ area: e\.area, error_key: e\.key, coin: e\.coin, tf: e\.tf, source: e\.source, status: e\.status \}\)/, 'the inserted columns are not exactly the six cleaned fields');
  assert.doesNotMatch(ROUTE.slice(insert, insert + 200), /\bip\b|req\.|body|headers/, 'something from the request (address, body, headers) goes into the insert');
});

test('R3. three rate limits (30 a minute per address, 300 in all, 100 per area), all before the insert', () => {
  assert.match(ROUTE, /rateLimit\(`shown-error:\$\{ip\}`, 30, 60_000\)/, 'the per-address limit changed');
  assert.match(ROUTE, /rateLimit\('shown-error:all', 300, 60_000\)/, 'the global limit changed');
  assert.match(ROUTE, /rateLimit\(`shown-error:area:\$\{e\.area\}`, 100, 60_000\)/, 'the per-area limit changed');
  const insert = ROUTE.indexOf('.insert(');
  for (const s of ['shown-error:${ip}', "shown-error:all'", 'shown-error:area:']) assert.ok(ROUTE.indexOf(s) > 0 && ROUTE.indexOf(s) < insert, `limit ${s} is not before the insert`);
});
