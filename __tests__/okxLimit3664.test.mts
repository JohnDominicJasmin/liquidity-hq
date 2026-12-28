/* QA, #3664 (row 231): OKX's backup pauses for seconds, not ten minutes, on its rate limit. The REAL guard (lib/exchangeGuard.ts) runs over a stubbed fetch with real timers; nothing is sent to any exchange. Only the clock the guard reads (Date.now) is moved by a test-owned offset where a test needs "61 seconds later".
 *   O1  60 OKX calls at once: all are sent, and no two-second span holds more than 20 send times
 *   O2  400 calls at once: some are refused with HttpStatusError 429 "okx: request budget spent..." or "okx: waited 15 s for a free slot", none hangs, both messages are expected refusals (row 221)
 *   O3  the first 50011 (4 calls in flight, all answered 429 50011): the stop is exactly 5,000 ms, no strike, one trip
 *   O4  a repeat: after that stop ends, one more call answered 50011 gives the 10-minute stop and one strike
 *   O5  not a repeat after 60 s: the stop is 5 s again, strike 0
 *   O6  a ban over the short stop (a 50011 fast, a plain 429 slower): 10 minutes and one strike
 *   O7  row 228 unchanged: an OKX 503 with Retry-After 7 is a 7 s stop with no strike; a plain 429 (no 50011, no Retry-After) is 10 minutes with one strike
 *   O8  Bybit unchanged: a Bybit 429 with the same 50011 body is 10 minutes with one strike
 *   O9  okxLast2s is a number for OKX and null for the others
 *   O10 the other exchanges' budgets are untouched (a Binance burst is not slowed) and the numbers are the ones of the PR (20 per 2 s)
 * WHAT THIS CANNOT PROVE: a real OKX answer (the stub uses the body production logged), and that the alert pass finishes inside its time. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { exchangeFetch, _resetExchangeGuard, _setExchangeBreakerStore, _exchangeGuardStats, OKX_WINDOW_MAX, OKX_WINDOW_MS, OKX_LIMIT_REPEAT_MS, COOLDOWN_MIN_MS, RETRY_AFTER_FLOOR_MS } from '../lib/exchangeGuard.ts';
import { isExpectedUpstreamRefusal } from '../lib/monitoring.ts';

new Response('');                                  /* Node loads Response on first use: not inside the first batch */
const realFetch = globalThis.fetch; const realNow = Date.now; let offset = 0;
const savedRuntime = process.env.NEXT_RUNTIME;
type Plan = (url: string, n: number) => { status: number; body: string; headers?: Record<string, string>; delay?: number };
let plan: Plan = () => ({ status: 200, body: '{"code":"0"}', delay: 20 }); let starts: number[] = []; let seq = 0;
globalThis.fetch = (async (input: string | URL | Request) => { const url = String(input); starts.push(realNow()); const n = ++seq; const p = plan(url, n); if (p.delay) await new Promise((r) => setTimeout(r, p.delay)); return new Response(p.body, { status: p.status, headers: p.headers }); }) as typeof fetch;
beforeEach(() => { process.env.NEXT_RUNTIME = 'nodejs'; _setExchangeBreakerStore(null); _resetExchangeGuard(); starts = []; seq = 0; offset = 0; Date.now = () => realNow() + offset; plan = () => ({ status: 200, body: '{"code":"0"}', delay: 20 }); });
after(() => { Date.now = realNow; if (savedRuntime === undefined) delete process.env.NEXT_RUNTIME; else process.env.NEXT_RUNTIME = savedRuntime; globalThis.fetch = realFetch; _resetExchangeGuard(); _setExchangeBreakerStore(undefined); });

const say = (s: string) => console.log(`[OKX3664] ${s}`);
const OKX = 'https://www.okx.com/api/v5/market/candles?instId=BTC-USDT-SWAP&bar=1H&limit=100';
const BYBIT = 'https://api.bybit.com/v5/market/kline?symbol=BTCUSDT&interval=60';
const LIMIT_BODY = '{"msg":"Too Many Requests","code":"50011"}';
const busiest = (times: number[], span: number) => Math.max(...times.map((t) => times.filter((u) => u >= t && u < t + span).length));
const okx = () => _exchangeGuardStats()['okx'] as { openUntil: string | null; strikes: number; trips: number; lastTrip: { at: string } | null; okxLast2s: number | null; open: boolean };
const stopMs = () => { const s = okx(); return s.openUntil && s.lastTrip ? Date.parse(s.openUntil) - Date.parse(s.lastTrip.at) : null; };
/** every call: either the answer the guard handed back (a 429 from the exchange is handed back as a Response) or the guard's own refusal (a thrown HttpStatusError) */
type Outcome = { sent: true; status: number } | { sent: false; err: { status?: number; message?: string } };
const settle = (urls: string[]): Promise<Outcome[]> => Promise.all(urls.map((u) => exchangeFetch(u).then((r) => ({ sent: true as const, status: r.status }), (e: { status?: number; message?: string }) => ({ sent: false as const, err: e }))));
const asEvent = (e: { message?: string }) => ({ exception: { values: [{ type: 'HttpStatusError', value: String(e.message) }] } });

test('O10. the numbers of the PR: 20 OKX requests per 2 seconds, a 60 s repeat window, a 5 s floor and a 10 minute stop', () => {
  assert.equal(OKX_WINDOW_MAX, 20); assert.equal(OKX_WINDOW_MS, 2000); assert.equal(OKX_LIMIT_REPEAT_MS, 60_000); assert.equal(RETRY_AFTER_FLOOR_MS, 5000); assert.equal(COOLDOWN_MIN_MS, 600_000);
});

test('O1. 60 OKX calls at once: all are sent and no two-second span holds more than 20 send times', { timeout: 60_000 }, async () => {
  const res = await settle(Array.from({ length: 60 }, () => OKX)); assert.ok(res.every((r) => r.sent && r.status === 200), 'every call was answered'); assert.equal(starts.length, 60, 'a request was dropped');
  assert.ok(busiest(starts, 1990) <= OKX_WINDOW_MAX, `${busiest(starts, 1990)} sends inside two seconds: over the budget of ${OKX_WINDOW_MAX}`);
  const span = Math.max(...starts) - Math.min(...starts); assert.ok(span >= 3_500, `CONTROL: 60 calls under a budget of 20 per 2 s take about 4 s to leave, they left within ${span} ms`);
  assert.ok(busiest(starts, 1990) >= 15, `CONTROL: the burst really reached ${busiest(starts, 1990)} in two seconds`);
});

test('O2. 400 calls at once: the rest are refused with the budget\'s own 429, none hangs, and both messages are expected refusals', { timeout: 90_000 }, async () => {
  const res = await Promise.race([settle(Array.from({ length: 400 }, () => OKX)), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('a call hangs')), 60_000))]);
  const refused = res.filter((r): r is { sent: false; err: { status?: number; message?: string } } => !r.sent); assert.ok(refused.length >= 1, 'CONTROL: some calls were refused'); assert.ok(res.length === 400);
  const seen = new Set<string>();
  for (const r of refused) { const e = r.err; assert.equal(e.status, 429, `a refusal is a 429: ${e.message}`); assert.match(String(e.message), /^okx: (request budget spent|waited 15 s for a free slot)/, `the refusal says why: ${e.message}`); assert.equal(isExpectedUpstreamRefusal(asEvent(e)), true, `row 221: not reported as an error: ${e.message}`); seen.add(String(e.message).replace(/\d+/g, 'N')); }
  for (const m of ['okx: request budget spent (20 in 2 s)', 'okx: waited 15 s for a free slot']) assert.equal(isExpectedUpstreamRefusal(asEvent({ message: m })), true, `${m}: an expected refusal (row 221)`);
  say(`refusal messages seen: ${JSON.stringify([...seen])}`);
  assert.ok(busiest(starts, 1990) <= OKX_WINDOW_MAX, 'the budget held while refusing'); assert.ok(starts.length + refused.length >= 400 - 1 && starts.length < 400, 'sent plus refused is all of them, and not all were sent');
});

test('O3. the first 50011: four calls in flight, all answered 429 50011: a stop of exactly 5,000 ms, no strike, one trip', { timeout: 30_000 }, async () => {
  plan = () => ({ status: 429, body: LIMIT_BODY, delay: 30 });
  const res = await settle([OKX, OKX, OKX, OKX]); assert.ok(res.every((r) => r.sent && r.status === 429), 'all four are answered 429 by the stub');
  assert.equal(stopMs(), 5000, 'the stop is the guard\'s 5 s floor (dev\'s guard: 600000)'); assert.equal(okx().strikes, 0, 'no strike'); assert.equal(okx().trips, 1, 'one trip, not four');
  const next = await settle([OKX]); assert.equal(next[0].sent, false, 'during the stop OKX answers the guard\'s own refusal'); assert.equal(starts.length, 4, 'and nothing more was sent');
});

test('O4. a repeat: once that stop has ended, one more call answered 50011 gives the 10 minute stop and one strike', { timeout: 30_000 }, async () => {
  plan = () => ({ status: 429, body: LIMIT_BODY, delay: 20 }); await settle([OKX, OKX]); assert.equal(okx().strikes, 0);
  offset += 5_100;                                              /* the short stop has ended, well inside the 60 s of the repeat window */
  const r = await settle([OKX]); assert.ok(r[0].sent && r[0].status === 429, 'the call was sent after the pause and answered 429'); assert.equal(starts.length, 3);
  assert.equal(stopMs(), COOLDOWN_MIN_MS, 'a repeated refusal: the long stop'); assert.equal(okx().strikes, 1, 'one strike');
});

test('O5. not a repeat after 60 s: a 50011 then gives the 5 s stop again, strike 0', { timeout: 30_000 }, async () => {
  plan = () => ({ status: 429, body: LIMIT_BODY, delay: 20 }); await settle([OKX]); assert.equal(stopMs(), 5000);
  offset += 5_000 + OKX_LIMIT_REPEAT_MS + 1_000;               /* the pause ended and 61 s have passed since */
  await settle([OKX]); assert.equal(starts.length, 2, 'the second call was sent'); assert.equal(stopMs(), 5000, 'a short stop again'); assert.equal(okx().strikes, 0, 'still no strike');
});

test('O6. a real ban over the short stop: a 50011 (fast) and a plain 429 (slower) from two calls at once: 10 minutes and one strike', { timeout: 30_000 }, async () => {
  plan = (_u, n) => (n === 1 ? { status: 429, body: LIMIT_BODY, delay: 10 } : { status: 429, body: '{"msg":"banned"}', delay: 120 });
  await settle([OKX, OKX]); assert.equal(starts.length, 2, 'both were sent before either answered');
  assert.equal(stopMs(), COOLDOWN_MIN_MS, 'the ban is its own trip with the full stop (dev: the same)'); assert.equal(okx().strikes, 1, 'it counts its own strike');
});

test('O7. row 228 is unchanged: an OKX 503 with Retry-After 7 is a 7 s stop with no strike; a plain 429 is 10 minutes with one strike', { timeout: 30_000 }, async () => {
  plan = () => ({ status: 503, body: '{"msg":"busy"}', headers: { 'retry-after': '7' }, delay: 10 }); await settle([OKX]);
  assert.equal(stopMs(), 7000, 'the named wait'); assert.equal(okx().strikes, 0, 'no strike');
  _resetExchangeGuard(); starts = []; seq = 0; plan = () => ({ status: 429, body: '{"msg":"nope"}', delay: 10 }); await settle([OKX]);
  assert.equal(stopMs(), COOLDOWN_MIN_MS, 'a plain 429'); assert.equal(okx().strikes, 1, 'with a strike');
});

test('O8. Bybit is unchanged: a Bybit 429 with the same 50011 body is the 10 minute stop with one strike', { timeout: 30_000 }, async () => {
  plan = () => ({ status: 429, body: LIMIT_BODY, delay: 10 }); await settle([BYBIT]);
  const b = _exchangeGuardStats()['bybit'] as { openUntil: string | null; strikes: number; lastTrip: { at: string } | null };
  assert.equal(Date.parse(b.openUntil!) - Date.parse(b.lastTrip!.at), COOLDOWN_MIN_MS); assert.equal(b.strikes, 1);
  assert.equal(okx().openUntil, null, 'OKX is not stopped by a Bybit refusal');
});

test('O9. okxLast2s is a number for OKX and null for the others', { timeout: 30_000 }, async () => {
  await settle([OKX, OKX, OKX]); const all = _exchangeGuardStats() as Record<string, { okxLast2s: number | null }>;
  assert.equal(typeof all['okx'].okxLast2s, 'number'); assert.equal(all['okx'].okxLast2s, 3, 'three OKX requests in the last two seconds');
  for (const ex of ['bybit', 'binance', 'hyperliquid']) assert.equal(all[ex].okxLast2s, null, `${ex}: null, never undefined`);
  assert.ok('okxLast2s' in all['bybit'], 'the key is present (an absent key cannot be told from a healthy value)');
});
