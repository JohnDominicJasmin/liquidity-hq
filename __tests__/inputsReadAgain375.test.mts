import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { mount, flush } from './_hooksRuntime.mts';
import { installFakeNet } from './_fakeVenue.mts';

/* QA, #3803 (row 375): A REFUSED INPUT IS READ AGAIN WITHIN A MINUTE, A REFUSAL ONLY. The REAL hook (lib/useStrategySignal.ts) runs in the small hooks runtime (__tests__/_hooksRuntime.mts) with a fake clock and a fake network; the fake network's candles are the venue
 * of _fakeVenue.mts, and the three inputs of the derivatives strategies (open interest history, taker volume, funding history) are answered or refused by this file. The strategy is mounted 10 minutes into a 1h candle on BTC-like coins, so the next candle close is about 3004 s away
 * (the wait is to the close + its 3 s skew + 1 s). WRITTEN RULES (PM / the PR's words, not the code): an input read that the venue REFUSED (a non-ok answer, or every venue tried refused) is read again after 45 s, at most 3 times in a row, then at the candle close as before;
 * an answered read (even one with too little history, or an empty one) starts the count again and is never re-read quickly; a coin Binance does not list is no refusal; and the call stays on screen the whole time (never loading again, never empty).
 *   Q1  open interest refused on every read: reads at about 1, 46, 91, 136 s, then at the close (about 3004 s), nothing more in between or after
 *   Q2  taker volume refused (CVD absorption): the same times        Q3  funding refused by every venue (Binance 503, Bybit 503): the Bybit reads at the same times
 *   Q4  an answered read starts the count again: refused at 1 and 46, answered at 91, refused at the close: 3 quick re-reads follow the close (3049, 3094, 3139)
 *   Q5  Binance funding refused and Bybit answers an EMPTY history: no quick re-read (first read and the close only)
 *   Q6  too little history (open interest with 13 rows, funding with 10 points): no quick re-read
 *   Q7  the call is on screen after the first read and stays: never loading, never empty, in Q1 to Q4
 *   Q8  THE LINE GOES AWAY: taker refused at the first read and answered at the second (about 46 s): until then the call's reason is "needs taker data" (params.noTaker), from the next flush after 46 s it is not, with no loading state in between and no third read before the close; the same for the open interest of the squeeze ("needs live funding and open interest", params.noLive)
 *   N1  the notes, one function at a time: a 503 marks the read as refused; too short, no rows, or a coin Binance does not list does not (open interest, taker, funding)
 * Each scenario starts a day later than the one before, so the funding module's 30-minute block and cache of one cannot reach the next. */
const { useStrategySignal } = await import('../lib/useStrategySignal.ts');
const live = await import('../lib/strategies/liveInputs.ts');
const { binanceFuturesSymbol } = await import('../lib/coins.ts');

type Mode = 'ok' | 'down' | 'short' | 'empty';
interface Ctl { oi?: (n: number) => Mode; taker?: (n: number) => Mode; bn?: Mode; by?: Mode }
const H1 = 3_600_000, H8 = 8 * H1;
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
/** the fake venue's answers to the three inputs, and the times they were asked at */
function installInputs(ctl: Ctl, t0: number) {
  const reads = { oi: [] as number[], taker: [] as number[], bn: [] as number[], by: [] as number[] };
  const net = installFakeNet(); const inner = globalThis.fetch; let oiN = 0, tkN = 0;
  const at = () => Math.round((Date.now() - t0) / 1000);
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(String(input), 'http://fake.local'); const type = u.searchParams.get('type');
    if (u.pathname === '/api/proxy' && type === 'oi-hist') {
      reads.oi.push(at()); const mode = (ctl.oi ?? (() => 'ok'))(oiN++); if (mode === 'down') return json({ error: 'down' }, 502); if (mode === 'empty') return json([]);
      const end = Math.floor(Date.now() / H1) * H1; const n = mode === 'short' ? 13 : 500;
      return json(Array.from({ length: n }, (_, i) => ({ sumOpenInterest: String(1_000_000 + i * 100), sumOpenInterestValue: String((1_000_000 + i * 100) * 100), timestamp: end - (n - 1 - i) * H1 })));
    }
    if (u.pathname === '/api/proxy' && type === 'funding-rate-1') {
      reads.bn.push(at()); const mode = ctl.bn ?? 'ok'; if (mode === 'down') return json({ error: 'down' }, 503); if (mode === 'empty') return json([]);
      const start = Number(u.searchParams.get('startTime')), end = Number(u.searchParams.get('endTime')); const rows: unknown[] = [];
      for (let t = Math.ceil(start / H8) * H8; t <= end; t += H8) rows.push({ fundingTime: t, fundingRate: String(0.0001 + 0.00005 * Math.sin(t / H8)) });
      return json(mode === 'short' ? rows.slice(-10) : rows);
    }
    if (u.pathname === '/api/proxy' && type === 'funding-history') {
      reads.by.push(at()); const mode = ctl.by ?? 'ok'; if (mode === 'down') return json({ error: 'down' }, 503); if (mode === 'empty') return json({ retCode: 0, result: { list: [] } });
      const start = Number(u.searchParams.get('startTime')), upper = Number(u.searchParams.get('endTime')); const list: unknown[] = [];
      for (let t = Math.floor(upper / H8) * H8; t >= start && list.length < 200; t -= H8) list.push({ fundingRate: String(0.0001 + 0.00005 * Math.sin(t / H8)), fundingRateTimestamp: String(t) });
      return json({ retCode: 0, result: { list } });
    }
    if (u.pathname === '/api/market/klines' && u.searchParams.get('taker') === '1') {
      reads.taker.push(at()); const mode = (ctl.taker ?? (() => 'ok'))(tkN++); if (mode === 'down') return json({ error: 'down' }, 502); if (mode === 'empty') return json([]);
    }
    return inner(input, init);
  }) as typeof fetch;
  return { reads, restore: () => net.restore() };
}
type Seen = { at: number; loading: boolean; hasResult: boolean; error: boolean; noTaker: boolean; noLive: boolean };
/** mount the strategy 10 minutes into the hour, tick the fake clock for `span` seconds (1 s steps to 140 s and from 2990 to 3250 s, else 10 s), return the read times and what the hook showed */
async function scenario(id: string, coin: string, day: number, ctl: Ctl, span: number, fundingNow: number | null = null) {
  const t0 = Date.UTC(2027, 0, day, 12, 10, 0);
  mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: t0 });
  const inp = installInputs(ctl, t0); const seen: Seen[] = [];
  const h = mount(() => useStrategySignal(coin as never, '1h', id, [], fundingNow));
  try {
    for (let s = 0; s < span;) { const step = s < 140 || (s >= 2990 && s < 3250) ? 1 : 10; mock.timers.tick(step * 1000); s += step; await flush(); const c = h.current as { loading: boolean; result: { params?: Record<string, unknown> } | null; error: boolean }; seen.push({ at: s, loading: c.loading, hasResult: !!c.result, error: c.error, noTaker: c.result?.params?.noTaker === true, noLive: c.result?.params?.noLive === true }); }
  } finally { h.unmount(); inp.restore(); mock.timers.reset(); }
  return { reads: inp.reads, seen };
}
const near = (a: number, b: number, tol = 3) => Math.abs(a - b) <= tol;
const CLOSE = 3004;   // 50 min to the close + 3 s skew + 1 s
/** the first three gaps are 45 s, the last read is at the close, and nothing else was read */
const quickThenClose = (offs: number[], what: string) => {
  assert.equal(offs.length, 5, `${what}: expected 5 reads (the first, three re-reads, the close), got ${offs.length}: ${offs.join(', ')}`);
  assert.ok(offs[0] <= 3, `${what}: the first read at ${offs[0]} s`);
  for (let i = 1; i <= 3; i++) assert.ok(near(offs[i] - offs[i - 1], 45), `${what}: re-read ${i} came ${offs[i] - offs[i - 1]} s after the one before (45 expected): ${offs.join(', ')}`);
  assert.ok(near(offs[4], CLOSE, 12), `${what}: after the three re-reads the next read came at ${offs[4]} s, expected the candle close at about ${CLOSE}: ${offs.join(', ')}`);
};
const stays = (seen: Seen[], what: string) => {
  const first = seen.findIndex((s) => s.hasResult); assert.ok(first >= 0 && seen[first].at <= 5, `${what}: the call was not on screen within 5 s (first at ${first >= 0 ? seen[first].at : 'never'})`);
  const bad = seen.slice(first).filter((s) => s.loading || !s.hasResult || s.error);
  assert.deepEqual(bad.map((s) => `at ${s.at} s loading=${s.loading} result=${s.hasResult} error=${s.error}`).slice(0, 5), [], `${what}: the call left the screen`);
};

test('Q1+Q7. open interest refused on every read: 45 s re-reads, three of them, then the close; the call stays on screen', async () => {
  const r = await scenario('funding_oi_squeeze', 'btc', 3, { oi: () => 'down' }, 3100);
  quickThenClose(r.reads.oi, 'open interest'); stays(r.seen, 'open interest refused');
});
test('Q2+Q7. taker volume refused: the same times', async () => {
  const r = await scenario('cvd_absorption', 'eth', 5, { taker: () => 'down' }, 3100);
  quickThenClose(r.reads.taker, 'taker'); stays(r.seen, 'taker refused');
});
test('Q3+Q7. funding refused by every venue: the Bybit read follows the same times', async () => {
  const r = await scenario('funding_oi_squeeze', 'sol', 7, { bn: 'down', by: 'down' }, 3100);
  quickThenClose(r.reads.by, 'funding (Bybit)'); assert.equal(r.reads.bn.length >= 1 && r.reads.bn[0] <= 3, true, 'CONTROL: Binance was asked first'); stays(r.seen, 'funding refused');
});
test('Q4+Q7. an answered read starts the count again: refused, refused, answered, then refused at the close gives three quick re-reads again', async () => {
  const r = await scenario('funding_oi_squeeze', 'btc', 9, { oi: (n) => (n === 2 ? 'ok' : 'down') }, 3200);
  const o = r.reads.oi; assert.equal(o.length, 7, `expected 7 reads (1, 46, 91, the close, and three re-reads after it), got ${o.length}: ${o.join(', ')}`);
  assert.ok(o[0] <= 3 && near(o[1] - o[0], 45) && near(o[2] - o[1], 45), `the first three reads: ${o.slice(0, 3).join(', ')}`);
  assert.ok(near(o[3], CLOSE, 12), `after the answered read the next is the close (about ${CLOSE}), got ${o[3]}: ${o.join(', ')}`);
  for (let i = 4; i <= 6; i++) assert.ok(near(o[i] - o[i - 1], 45), `re-read after the close: gap ${o[i] - o[i - 1]} s at ${o[i]}: ${o.join(', ')}`);
  stays(r.seen, 'count restarted');
});
test('Q5. Binance funding refused and Bybit answers an empty history: no quick re-read', async () => {
  const r = await scenario('funding_oi_squeeze', 'eth', 11, { bn: 'down', by: 'empty' }, 3100);
  assert.equal(r.reads.by.length, 2, `the Bybit funding history was read ${r.reads.by.length} times (first read and the close expected): ${r.reads.by.join(', ')}`);
  assert.ok(r.reads.by[0] <= 3 && near(r.reads.by[1], CLOSE, 12), `reads at ${r.reads.by.join(', ')}`);
  assert.equal(r.reads.oi.length, 2, `open interest was read again quickly although it answered: ${r.reads.oi.join(', ')}`);
});
test('Q6. too little history: open interest with 13 rows, funding with 10 points: no quick re-read', async () => {
  const r = await scenario('funding_oi_squeeze', 'sol', 13, { oi: () => 'short', bn: 'short' }, 3100);
  assert.equal(r.reads.oi.length, 2, `open interest was read ${r.reads.oi.length} times: ${r.reads.oi.join(', ')}`); assert.ok(near(r.reads.oi[1], CLOSE, 12), `second read at ${r.reads.oi[1]}`);
  assert.ok(r.reads.bn.length <= 2 && r.reads.by.length === 0, `funding was read again quickly: Binance ${r.reads.bn.join(', ')}, Bybit ${r.reads.by.join(', ')}`);
});

test('Q8a. taker refused at the first read, answered at the second: the "needs taker data" line is gone from the next flush after 46 s, never loading in between, no third read before the close', async () => {
  const r = await scenario('cvd_absorption', 'sol', 15, { taker: (n) => (n === 0 ? 'down' : 'ok') }, 3100);
  assert.equal(r.reads.taker.length, 3, `expected reads at the start, at 46 s and at the close, got ${r.reads.taker.join(', ')}`); assert.ok(r.reads.taker[0] <= 3 && near(r.reads.taker[1] - r.reads.taker[0], 45) && near(r.reads.taker[2], CLOSE, 12), `read times ${r.reads.taker.join(', ')}`);
  const before = r.seen.filter((x) => x.at >= 5 && x.at <= r.reads.taker[1] - 3), after = r.seen.filter((x) => x.at >= r.reads.taker[1] + 3 && x.at <= 3000);
  assert.ok(before.length > 20 && before.every((x) => x.noTaker), 'CONTROL: until the second read the call says it needs taker data');
  assert.deepEqual(after.filter((x) => x.noTaker).slice(0, 3).map((x) => x.at), [], 'the "needs taker data" line stayed after the answered second read');
  assert.deepEqual(r.seen.filter((x) => x.at >= 5 && (x.loading || !x.hasResult)).slice(0, 3).map((x) => x.at), [], 'the call went to loading or empty between the reads');
});
test('Q8b. open interest refused at the first read, answered at the second: the squeeze\'s "needs live funding and open interest" line is gone, never loading, no third read before the close', async () => {
  const r = await scenario('funding_oi_squeeze', 'eth', 17, { oi: (n) => (n === 0 ? 'down' : 'ok') }, 3100, 0.0001);
  assert.equal(r.reads.oi.length, 3, `expected reads at the start, at 46 s and at the close, got ${r.reads.oi.join(', ')}`); assert.ok(r.reads.oi[0] <= 3 && near(r.reads.oi[1] - r.reads.oi[0], 45) && near(r.reads.oi[2], CLOSE, 12), `read times ${r.reads.oi.join(', ')}`);
  const before = r.seen.filter((x) => x.at >= 5 && x.at <= r.reads.oi[1] - 3), after = r.seen.filter((x) => x.at >= r.reads.oi[1] + 3 && x.at <= 3000);
  assert.ok(before.length > 20 && before.every((x) => x.noLive), 'CONTROL: until the second read the call says it needs live funding and open interest');
  assert.deepEqual(after.filter((x) => x.noLive).slice(0, 3).map((x) => x.at), [], 'the "needs live" line stayed after the answered second read');
  assert.deepEqual(r.seen.filter((x) => x.at >= 5 && (x.loading || !x.hasResult)).slice(0, 3).map((x) => x.at), [], 'the call went to loading or empty between the reads');
});

/* ---------------------------------------------------------------- N1: the notes, function by function */
type Note = { refused?: boolean };
const call = live as unknown as {
  fetchOiRelative: (coin: string, tf: string, tfMs: number, signal?: AbortSignal, note?: Note) => Promise<unknown>;
  fetchTakerMap: (coin: string, iv: string, limit: number, signal?: AbortSignal, note?: Note) => Promise<unknown>;
  fetchFundingHistory: (coin: string, signal?: AbortSignal, nowMs?: number, note?: Note) => Promise<unknown>;
};
const withFetch = async (fn: (log: string[]) => Promise<void>, answer: (u: URL) => Response) => {
  const real = globalThis.fetch; const log: string[] = []; globalThis.fetch = (async (input: RequestInfo | URL) => { const u = new URL(String(input), 'http://fake.local'); log.push(u.pathname + '?' + (u.searchParams.get('type') ?? '')); return answer(u); }) as typeof fetch;
  try { await fn(log); } finally { globalThis.fetch = real; }
};
test('N1. a 503 marks the read as refused; too short, no rows and a coin Binance does not list do not', async () => {
  assert.equal(binanceFuturesSymbol('anthropic'), undefined, 'CONTROL: the coin used as "not listed" has no Binance futures symbol'); assert.ok(binanceFuturesSymbol('btc'), 'CONTROL: BTC is listed');
  mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 20, 12, 0, 0) });
  try {
    const oiRows = (n: number) => json(Array.from({ length: n }, (_, i) => ({ sumOpenInterest: String(1e6 + i), timestamp: Date.now() - (n - i) * H1 })));
    const run = async (f: (n: Note) => Promise<unknown>, answer: (u: URL) => Response) => { const note: Note = {}; let log: string[] = []; await withFetch(async (l) => { log = l; await f(note); }, answer); return { note, log }; };
    /* open interest */
    assert.equal((await run((n) => call.fetchOiRelative('btc', '1h', H1, undefined, n), () => json({ e: 1 }, 503))).note.refused, true, 'open interest 503 is a refusal');
    assert.notEqual((await run((n) => call.fetchOiRelative('btc', '1h', H1, undefined, n), () => oiRows(13))).note.refused, true, 'open interest with 13 rows is an answer');
    assert.notEqual((await run((n) => call.fetchOiRelative('btc', '1h', H1, undefined, n), () => json([]))).note.refused, true, 'open interest with no rows is an answer');
    const un = await run((n) => call.fetchOiRelative('anthropic', '1h', H1, undefined, n), () => json({ e: 1 }, 503)); assert.notEqual(un.note.refused, true, 'a coin Binance does not list is no refusal'); assert.deepEqual(un.log, [], 'and nothing is asked for it');
    /* taker volume */
    assert.equal((await run((n) => call.fetchTakerMap('btc', '1h', 600, undefined, n), () => json({ e: 1 }, 502))).note.refused, true, 'taker 502 is a refusal');
    assert.notEqual((await run((n) => call.fetchTakerMap('btc', '1h', 600, undefined, n), () => json([]))).note.refused, true, 'taker with no rows is an answer');
    assert.notEqual((await run((n) => call.fetchTakerMap('anthropic', '1h', 600, undefined, n), () => json({ e: 1 }, 502))).note.refused, true, 'taker of a coin Binance does not list is no refusal');
    /* funding history: each case on its own coin and a later day, so the module's block and cache of one cannot reach the next */
    const fund = async (coin: string, day: number, bn: Mode, by: Mode) => {
      const now = Date.UTC(2027, 0, day, 12, 0, 0); mock.timers.setTime(now); const note: Note = {};
      await withFetch(async () => { await call.fetchFundingHistory(coin, undefined, now, note); }, (u) => {
        const type = u.searchParams.get('type'); const mode = type === 'funding-rate-1' ? bn : by; if (mode === 'down') return json({ e: 1 }, 503);
        if (type === 'funding-rate-1') return json(mode === 'empty' ? [] : [{ fundingTime: now - H8, fundingRate: '0.0001' }]); return json({ retCode: 0, result: { list: mode === 'empty' ? [] : [{ fundingRate: '0.0001', fundingRateTimestamp: String(now - H8) }] } });
      });
      return note;
    };
    assert.equal((await fund('btc', 22, 'down', 'down')).refused, true, 'funding refused by every venue is a refusal');
    assert.notEqual((await fund('eth', 24, 'down', 'empty')).refused, true, 'Binance refused but Bybit answered an empty history: an answer');
    assert.notEqual((await fund('sol', 26, 'short', 'short')).refused, true, 'funding with too little history is an answer');
  } finally { mock.timers.reset(); }
});
