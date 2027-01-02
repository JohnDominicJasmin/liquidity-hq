/* THE HOURLY TOP-TRADER LONG SHARE IS READ ONCE AN HOUR, NEVER LATE (Dev's branch fix/alert-run-reads-hourly-data-once, 2289217df; PM 2 Jan 2027).
 * The helper topRatio1h is private to app/api/telegram/alert/route.ts, so the test holds a COPY of its text between the markers below and runs it on a fake exchange and a fake clock; THE COPY IS CHECKED AGAINST THE ROUTE (whitespace removed), so the route changing turns H0 red instead of an old copy passing.
 *   H0  the copy is the route's text
 *   H1  an answer whose entry carries the current hour is held until the next full hour: the second pass inside the hour makes no read; at the next full hour (exactly) it reads again
 *   H2  RESTART AT HOUR + 1 MINUTE with the previous hour's entry: the value is used for this pass and NOT held: the next pass reads again; when the entry of the current hour arrives it is used at once and then held
 *   H3  TWO HOURS WITHOUT AN ANSWER (the exchange keeps answering an entry two hours old): every pass reads, none is held; the value is still used each time
 *   H4  A REFUSED READ IS NEVER HELD: an HTTP error, an empty list, an entry without a number and a thrown fetch each give null and the next pass reads again; a held value is not replaced by a failed read inside its hour
 *   H5  COINS ARE INDEPENDENT: a held BTC value does not answer for ETH
 * Fake clock: node's mock timers on Date; fake exchange: counts the reads. */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

type Reply = { ok: boolean; json: () => Promise<unknown> };
let reads = 0; let reply: () => Promise<Reply> = async () => ({ ok: true, json: async () => [] });
const exchangeFetch = async (_url: string, _init?: object): Promise<Reply> => { reads += 1; return reply(); };

/*MIRROR-START*/
const topRatio1hHeld = new Map<string, { v: number; ts: number; until: number }>();
async function topRatio1h(sym: string): Promise<number | null> {
  const now = Date.now();
  const held = topRatio1hHeld.get(sym);
  if (held && now < held.until) return held.v;
  try {
    const r = await exchangeFetch(`https://fapi.binance.com/futures/data/topLongShortPositionRatio?symbol=${sym}&period=1h&limit=1`,
      { cache: 'no-store', signal: AbortSignal.timeout(8_000) });
    if (!r.ok) return null;
    const top = await r.json() as Array<{ longAccount: string; timestamp?: number | string }>;
    const v = parseFloat(top[0]?.longAccount ?? '');
    if (!isFinite(v)) return null;
    const ts = Number(top[0]?.timestamp);
    const hourStart = Math.floor(now / 3_600_000) * 3_600_000;
    if (Number.isFinite(ts) && ts >= hourStart) topRatio1hHeld.set(sym, { v, ts, until: hourStart + 3_600_000 });
    return v;
  } catch { return null; }
}
/*MIRROR-END*/

const HOUR = 3_600_000, T0 = Date.UTC(2027, 0, 2, 10, 0, 0);   // a full hour
const norm = (t: string) => t.replace(/\s+/g, '');
const entry = (ts: number, v = '0.61') => async (): Promise<Reply> => ({ ok: true, json: async () => [{ longAccount: v, timestamp: ts }] });
const reset = (now: number) => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now }); topRatio1hHeld.clear(); reads = 0; };

test('H0. the copy is the route\'s text', () => {
  const route = readFileSync(new URL('../app/api/telegram/alert/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const a = route.indexOf('const topRatio1hHeld = '), b = route.indexOf('async function checkDistribution('); assert.ok(a > 0 && b > a, 'CONTROL: the helper is found in the route');
  const mine = readFileSync(new URL(import.meta.url), 'utf8').replace(/\r\n/g, '\n'); const m = mine.slice(mine.indexOf('/*MIRROR-START*/') + 16, mine.indexOf('/*MIRROR-END*/'));
  assert.equal(norm(m), norm(route.slice(a, b)), 'the tested text is the route\'s text');
});
test('H1. an entry of the current hour is held until the next full hour, exactly', async () => {
  reset(T0 + 5 * 60_000); reply = entry(T0); assert.equal(await topRatio1h('BTCUSDT'), 0.61); assert.equal(reads, 1);
  mock.timers.tick(30 * 60_000); assert.equal(await topRatio1h('BTCUSDT'), 0.61); assert.equal(reads, 1, 'inside the hour: no second read');
  mock.timers.tick(HOUR - 35 * 60_000 - 1); assert.equal(await topRatio1h('BTCUSDT'), 0.61); assert.equal(reads, 1, '1 ms before the next full hour: still held');
  reply = entry(T0 + HOUR, '0.70'); mock.timers.tick(1); assert.equal(await topRatio1h('BTCUSDT'), 0.70); assert.equal(reads, 2, 'at the full hour it reads again and takes the new value');
});
test('H2. a restart at hour + 1 minute with the previous hour\'s entry: used, not held; the current hour\'s entry is taken the first pass that sees it', async () => {
  reset(T0 + 60_000); reply = entry(T0 - HOUR, '0.55'); assert.equal(await topRatio1h('BTCUSDT'), 0.55, 'the old entry is used for this pass'); assert.equal(topRatio1hHeld.size, 0, 'and not held');
  mock.timers.tick(30_000); assert.equal(await topRatio1h('BTCUSDT'), 0.55); assert.equal(reads, 2, 'the next pass reads again');
  reply = entry(T0, '0.63'); mock.timers.tick(30_000); assert.equal(await topRatio1h('BTCUSDT'), 0.63, 'the new entry is used at once'); assert.equal(reads, 3); assert.equal(topRatio1hHeld.get('BTCUSDT')?.until, T0 + HOUR, 'held until the next full hour');
  mock.timers.tick(10 * 60_000); await topRatio1h('BTCUSDT'); assert.equal(reads, 3, 'and then held');
});
test('H3. two hours without an answer for the new hour: every pass reads, none is held', async () => {
  reset(T0 + 2 * HOUR + 120_000); reply = entry(T0, '0.48'); for (let i = 0; i < 4; i++) { assert.equal(await topRatio1h('ETHUSDT'), 0.48); mock.timers.tick(45_000); } assert.equal(reads, 4, 'an entry two hours old is read every pass'); assert.equal(topRatio1hHeld.size, 0);
});
test('H4. a refused read is never held, and never replaces a held value inside its hour', async () => {
  reset(T0 + 120_000);
  for (const [name, r] of [['HTTP error', async (): Promise<Reply> => ({ ok: false, json: async () => ({}) })], ['empty list', async (): Promise<Reply> => ({ ok: true, json: async () => [] })], ['no number', async (): Promise<Reply> => ({ ok: true, json: async () => [{ longAccount: 'x', timestamp: T0 }] })], ['thrown fetch', async (): Promise<Reply> => { throw new Error('down'); }]] as const) {
    topRatio1hHeld.clear(); reply = r; const before = reads; assert.equal(await topRatio1h('BTCUSDT'), null, name); assert.equal(topRatio1hHeld.size, 0, name + ': not held'); assert.equal(await topRatio1h('BTCUSDT'), null); assert.equal(reads - before, 2, name + ': read again on the next pass');
  }
  reply = entry(T0, '0.66'); topRatio1hHeld.clear(); assert.equal(await topRatio1h('BTCUSDT'), 0.66); reply = async () => ({ ok: false, json: async () => ({}) }); mock.timers.tick(10 * 60_000); assert.equal(await topRatio1h('BTCUSDT'), 0.66, 'a failing exchange inside the hour changes nothing: the held value answers (no read at all)');
});
test('H5. coins are independent', async () => {
  reset(T0 + 60_000); reply = entry(T0, '0.60'); assert.equal(await topRatio1h('BTCUSDT'), 0.60); reply = entry(T0, '0.52'); assert.equal(await topRatio1h('ETHUSDT'), 0.52, 'a held BTC value does not answer for ETH'); assert.equal(reads, 2);
});
