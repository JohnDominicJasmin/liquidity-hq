/* QA, row 349 (the guard): Binance counts spot and futures requests apart, each against its own limit (lib/exchangeGuard.ts). The REAL guard runs over a stood-in fetch; the clock is Node's mocked Date, stopped at a minute's start (so a wait for the next minute is
 * longer than the guard's 15 s and is refused at once, never slept). The used weight comes from the stand-in's x-mbx-used-weight-1m header, the way Binance sends it.
 *   C1 a spot answer of weight 1300 does not stop a futures call (futures limit 1200, spot 3000)
 *   C2 (MOVED 1 Jan 2027 for #3794, row 366: a call with no caller is a JOB, stopped at 1,800; a VISITOR's call is stopped at 1,200, at once) a futures answer of weight 1800 stops the next job's futures call with 429 "binance: request budget spent this minute (futures, used weight 1800)" and NO network call; a spot call still goes
 *   C2v a futures answer of weight 1300 stops the next VISITOR's futures call at once with 429 "binance: visitor share of the minute spent (futures, used weight 1300)" and NO network call; a job's call still goes
 *   C2b both limits at their edge: visitor 1199 passes and 1200 is refused at once; job 1799 passes and 1800 is refused
 *   C3 spot: 1300 and 2999 still pass; 3000 stops spot calls with "(spot, used weight 3000)", no network call; a futures call still goes
 *   C4 binanceCounterOf: api.binance.com, api1 to api4, binance.vision and *.binance.vision are spot; fapi, fapi1, fapi2, dapi, www and any other Binance host (and a string that is no URL) are futures; look-alike hosts are futures
 *   C5 a new minute clears both sides, and the visitors' share too
 *   C6 a 418 on either side stops both: "binance: cooling down", no network call (the breaker and the slots are one for Binance)
 *   C7 _exchangeGuardStats().binance.binanceSpotWeight shows the spot weight (0 before any), binanceWeight stays the futures one, and every other exchange shows null (not absent)
 * Each cell is proven by a planted fault (qa plant batch). */
import test, { afterEach, beforeEach, mock } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';

const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));

const T0 = Date.UTC(2026, 11, 31, 12, 0, 0);   // a minute's first millisecond
mock.timers.enable({ apis: ['Date'], now: T0 });
const tick = (ms: number) => mock.timers.tick(ms);

const guard = await import('../lib/exchangeGuard.ts');

/* ── stand-in network: counts the requests that really left, answers with the next status and used weight ── */
const net = { sent: 0, next: { status: 200, weight: 0 } };
const realFetch = globalThis.fetch;
globalThis.fetch = (async () => {
  net.sent++;
  const headers: Record<string, string> = net.next.weight > 0 ? { 'x-mbx-used-weight-1m': String(net.next.weight) } : {};
  return new Response('[]', { status: net.next.status, headers });
}) as typeof fetch;
process.on('exit', () => { globalThis.fetch = realFetch; });

beforeEach(() => { mock.timers.setTime(T0); guard._setExchangeBreakerStore(null); guard._resetExchangeGuard(); net.sent = 0; net.next = { status: 200, weight: 0 }; });
afterEach(() => { guard._resetExchangeGuard(); guard._setExchangeBreakerStore(undefined); });

const SPOT = 'https://api.binance.com/api/v3/ticker/24hr';
const FUT = 'https://fapi.binance.com/fapi/v1/premiumIndex';
const call = (url: string) => guard.exchangeFetch(url).then((r: Response) => `ok${r.status}`, (e: Error & { status?: number }) => `${e.status ?? '?'}:${e.message}`);
/** One answer from `url` that reports `weight` as the side's used weight. */
const answer = async (url: string, weight: number, status = 200) => { net.next = { status, weight }; const r = await call(url); net.next = { status: 200, weight: 0 }; return r; };

test('C1. a spot answer of weight 1300 does not stop a futures call', async () => {
  assert.equal(await answer(SPOT, 1300), 'ok200'); assert.equal(net.sent, 1);
  assert.equal(await call(FUT), 'ok200', 'the futures call was held back by the spot weight'); assert.equal(net.sent, 2, 'the futures request did not leave');
});

const callAs = (url: string, caller: 'visitor' | 'job') => guard.exchangeFetch(url, { caller }).then((r: Response) => `ok${r.status}`, (e: Error & { status?: number }) => `${e.status ?? '?'}:${e.message}`);

test('C2. a futures answer of weight 1800 stops the next job\'s futures call with no network call; a spot call still goes', async () => {
  assert.equal(await answer(FUT, 1800), 'ok200'); assert.equal(net.sent, 1);
  assert.equal(await call(FUT), '429:binance: request budget spent this minute (futures, used weight 1800)'); assert.equal(net.sent, 1, 'a request left although the futures budget was spent');
  assert.equal(await callAs(FUT, 'job'), '429:binance: request budget spent this minute (futures, used weight 1800)', 'a call that says it is a job is the same as one that says nothing'); assert.equal(net.sent, 1);
  assert.equal(await call(SPOT), 'ok200', 'the spot call was held back by the futures weight'); assert.equal(net.sent, 2);
});

test('C2v. a futures answer of weight 1300 stops the next visitor at once, with no network call; a job still goes', async () => {
  assert.equal(await answer(FUT, 1300), 'ok200'); assert.equal(net.sent, 1);
  assert.equal(await callAs(FUT, 'visitor'), '429:binance: visitor share of the minute spent (futures, used weight 1300)'); assert.equal(net.sent, 1, 'a request left although the visitors\' share was spent');
  assert.equal(await call(FUT), 'ok200', 'the job was held back by the visitors\' share'); assert.equal(net.sent, 2);
  assert.equal(await callAs(FUT, 'visitor'), '429:binance: visitor share of the minute spent (futures, used weight 1300)', 'the visitors\' share is still spent'); assert.equal(net.sent, 2);
  assert.equal(await callAs(SPOT, 'visitor'), 'ok200', 'the visitors\' futures share holds back a spot call'); assert.equal(net.sent, 3);
});

test('C2b. both limits at their edge: visitor 1199 passes and 1200 is refused at once; job 1799 passes and 1800 is refused', async () => {
  assert.equal(await answer(FUT, 1199), 'ok200'); assert.equal(net.sent, 1);
  assert.equal(await callAs(FUT, 'visitor'), 'ok200', 'a visitor at 1199 is under the share of 1200'); assert.equal(net.sent, 2);
  assert.equal(await answer(FUT, 1200), 'ok200'); assert.equal(net.sent, 3);
  assert.equal(await callAs(FUT, 'visitor'), '429:binance: visitor share of the minute spent (futures, used weight 1200)'); assert.equal(net.sent, 3, 'a visitor request left at 1200');
  assert.equal(await call(FUT), 'ok200', 'a job at 1200 is under its limit of 1800'); assert.equal(net.sent, 4);
  assert.equal(await answer(FUT, 1799), 'ok200'); assert.equal(net.sent, 5);
  assert.equal(await call(FUT), 'ok200', 'a job at 1799 is under its limit of 1800'); assert.equal(net.sent, 6);
  assert.equal(await answer(FUT, 1800), 'ok200'); assert.equal(net.sent, 7);
  assert.equal(await call(FUT), '429:binance: request budget spent this minute (futures, used weight 1800)'); assert.equal(net.sent, 7, 'a job request left at 1800');
});

test('C3. spot: 1300 and 2999 still pass; 3000 stops spot calls; a futures call still goes', async () => {
  assert.equal(await answer(SPOT, 1300), 'ok200'); assert.equal(await call(SPOT), 'ok200', 'spot at 1300 is under its own limit of 3000'); assert.equal(net.sent, 2);
  assert.equal(await answer(SPOT, 2999), 'ok200'); assert.equal(await call(SPOT), 'ok200', 'spot at 2999 is under 3000'); assert.equal(net.sent, 4);
  assert.equal(await answer(SPOT, 3000), 'ok200'); assert.equal(net.sent, 5);
  assert.equal(await call(SPOT), '429:binance: request budget spent this minute (spot, used weight 3000)'); assert.equal(net.sent, 5, 'a spot request left at 3000');
  assert.equal(await call('https://api3.binance.com/api/v3/klines'), '429:binance: request budget spent this minute (spot, used weight 3000)', 'a numbered spot mirror is the same counter'); assert.equal(net.sent, 5);
  assert.equal(await call(FUT), 'ok200', 'the futures call was held back by the spot weight'); assert.equal(net.sent, 6);
});

test('C4. which host counts where', () => {
  for (const u of ['https://api.binance.com/api/v3/ping', 'https://api1.binance.com/x', 'https://api2.binance.com/x', 'https://api3.binance.com/x', 'https://api4.binance.com/x', 'https://data-api.binance.vision/api/v3/klines', 'https://testnet.binance.vision/api', 'https://binance.vision/x', 'HTTPS://API.BINANCE.COM/x'])
    assert.equal(guard.binanceCounterOf(u), 'spot', `${u} is spot`);
  for (const u of ['https://fapi.binance.com/fapi/v1/klines', 'https://fapi1.binance.com/x', 'https://fapi2.binance.com/x', 'https://dapi.binance.com/x', 'https://www.binance.com/x', 'https://something.binance.com/x', 'https://xapi.binance.com/x', 'https://api.binance.com.example.net/x', 'https://evilbinance.vision/x', 'not a url', ''])
    assert.equal(guard.binanceCounterOf(u), 'futures', `${u} is futures`);
  assert.equal(guard.binanceCounterOf(new URL('https://api2.binance.com/x')), 'spot', 'a URL object reads the same');
});

test('C5. a new minute clears both sides and the visitors\' share', async () => {
  await answer(FUT, 1800); await answer(SPOT, 3000);
  assert.match(await call(FUT), /^429:binance: request budget spent this minute \(futures, used weight 1800\)$/); assert.match(await call(SPOT), /^429:binance: request budget spent this minute \(spot, used weight 3000\)$/); assert.match(await callAs(FUT, 'visitor'), /^429:binance: visitor share of the minute spent \(futures, used weight 1800\)$/);
  tick(60_000);
  assert.equal(await call(FUT), 'ok200', 'futures did not clear with the new minute'); assert.equal(await call(SPOT), 'ok200', 'spot did not clear with the new minute'); assert.equal(await callAs(FUT, 'visitor'), 'ok200', 'the visitors\' share did not clear with the new minute');
});

test('C6. a 418 on either side stops both, with no network call', async () => {
  assert.equal(await answer(SPOT, 0, 418), 'ok418'); assert.equal(net.sent, 1);
  assert.equal(await call(FUT), '429:binance: cooling down', 'a spot 418 did not stop the futures side'); assert.equal(await call(SPOT), '429:binance: cooling down'); assert.equal(net.sent, 1, 'a request left during the stop');
  guard._resetExchangeGuard(); net.sent = 0;
  assert.equal(await answer(FUT, 0, 418), 'ok418'); assert.equal(net.sent, 1);
  assert.equal(await call(SPOT), '429:binance: cooling down', 'a futures 418 did not stop the spot side'); assert.equal(await call(FUT), '429:binance: cooling down'); assert.equal(net.sent, 1);
});

test('C7. the stats show both weights; null (not absent) for the other exchanges', async () => {
  type Stats = Record<string, { binanceWeight: number | null; binanceSpotWeight: number | null }>;
  const before = guard._exchangeGuardStats() as Stats;
  assert.equal(before.binance.binanceSpotWeight, 0, 'no spot answer yet: 0, not null and not absent'); assert.equal(before.binance.binanceWeight, 0);
  await answer(SPOT, 1300); await answer(FUT, 700);
  const st = guard._exchangeGuardStats() as Stats;
  assert.equal(st.binance.binanceSpotWeight, 1300); assert.equal(st.binance.binanceWeight, 700, 'binanceWeight stays the futures weight');
  for (const ex of ['bybit', 'okx', 'hyperliquid']) { assert.ok('binanceSpotWeight' in st[ex], `${ex}: the key is missing`); assert.equal(st[ex].binanceSpotWeight, null, `${ex}: not null`); }
});
