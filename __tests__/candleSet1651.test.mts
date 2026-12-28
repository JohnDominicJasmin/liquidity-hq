/* QA: branch tmp/candle-set (PM 2026-12-24, #1651), ONE shared candle set per coin and timeframe for the AI read, the track record and the alerts, and the fire log that stores the call as the Arena showed it. The REAL lib/ribbonCandles.ts and
 * lib/alertOutcomes.ts run with the exchanges and the database stood in (fetch): Binance futures, Bybit and OKX answer what each test says, and every request is counted.
 *   C1  ONE VENUE FOR ALL CALLERS: three callers with different limits (300, 400, no limit) and the plain series reader hold the SAME closed bars from ONE venue after ONE request (limit 499); another coin or timeframe is its own set
 *   C2  A LONGER READ (1000) is one more request to the SAME venue and replaces the entry, so the shorter readers then get the tail of the same longer series; a venue that gives no long read gives way to a FULL set from the next venue, for everybody
 *   C3  A VENUE WITH OLD CANDLES IS SKIPPED ALTHOUGH IT ANSWERS 200: Binance answering with candles that stop one bar behind is not ready; the next ready venue wins; OKX is not asked while Binance or Bybit answered; with none ready the newest answer is held only
 *       BAR_RETRY_MS inside the grace, asked again after it, and final once the grace is over (never asked all day)
 *   C4  A 418 OR A 429 IS NOT ASKED AGAIN: after Binance's 418 (or Bybit's 429) no other coin or timeframe is sent to that exchange, the next venue answers, and a refused venue is never asked for the same candle again
 *   F1  THE FIRE LOG: entry, stop and target are stored as shown; a rule that shows none leaves the column null (the key is not sent); the venue is stored as `source`
 *   F2  AN INSERT STILL WORKS WHEN THE NEW COLUMNS ARE MISSING: the database names one missing column per error; each is left out one by one, the others stay, the metric pair goes together; all five missing still stores the fire in six tries; an error that names no known column is not retried
 *   F3  the strategy track route hands the fire log what the Arena showed: entry from params.entry, stop from params.inv (the "wrong if" level), target from params.target, null when it is not a number, and the venue of the set
 * WHAT THIS CANNOT PROVE: the real exchanges (their candle shapes and rate limits), the real database (PostgREST's wording of a missing-column error is the documented one), or the migration (applied by PM). */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const TF = 900_000;                                   // 15m
const BUCKET = Math.floor(Date.UTC(2026, 11, 24, 12, 7, 0) / TF) * TF;
const LAST_CLOSED = BUCKET - TF;                      // the open time of the newest closed bar
const AT = (secondsInto: number) => BUCKET + secondsInto * 1000;

type Mode = 'ok' | 'stale' | 'empty' | '418' | '429' | 'longEmpty';
const w = { binance: 'ok' as Mode, bybit: 'ok' as Mode, okx: 'ok' as Mode, calls: [] as Array<{ host: string; symbol: string; interval: string; limit: number }>, posts: [] as Array<Record<string, unknown>[]>, missing: new Set<string>(), unknownError: false };
const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

/** closed bars ending at `lastTime`, `forming` = also the bar of the current bucket (the venue has rolled over) */
function times(count: number, lastTime: number): number[] { return Array.from({ length: count }, (_, i) => lastTime - (count - 1 - i) * TF); }
function barsFor(mode: Mode, limit: number): number[] {
  const rolled = mode !== 'stale';
  const last = rolled ? BUCKET : LAST_CLOSED;                      // a stale venue's newest bar is the one that should have closed: it has not rolled over to the new forming bar
  return times(Math.min(limit, 1200), last);
}
const row = (t: number) => [t, '100', '110', '90', '105', '12'];

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'fapi.binance.com' || url.host === 'api.bybit.com' || url.host === 'www.okx.com') {
    const limit = Number(url.searchParams.get('limit') ?? 0);
    const host = url.host;
    w.calls.push({ host, symbol: url.searchParams.get('symbol') ?? url.searchParams.get('instId') ?? '', interval: url.searchParams.get('interval') ?? url.searchParams.get('bar') ?? '', limit });
    const mode = host === 'fapi.binance.com' ? w.binance : host === 'api.bybit.com' ? w.bybit : w.okx;
    if (mode === '418') return json(418, { code: -1003, msg: 'banned' });
    if (mode === '429') return json(429, { retCode: 10006, retMsg: 'rate limit' }, { 'retry-after': '1' });
    if (mode === 'empty' || (mode === 'longEmpty' && limit >= 1000)) return host === 'www.okx.com' ? json(200, { code: '0', data: [] }) : host === 'api.bybit.com' ? json(200, { result: { list: [] } }) : json(200, []);
    const ts = barsFor(mode, limit);
    if (host === 'fapi.binance.com') return json(200, ts.map(row));
    if (host === 'api.bybit.com') return json(200, { result: { list: [...ts].reverse().map((t) => [String(t), '100', '110', '90', '105', '12', '1200']) } });
    return json(200, { code: '0', data: [...ts.filter((t) => t < BUCKET)].reverse().map((t) => [String(t), '100', '110', '90', '105', '12', '12', '1200', '1']) });
  }
  if (url.host === 'stand-in.invalid') {
    if (req.method === 'POST' && url.pathname.endsWith('_alert_fires')) {
      const rows = JSON.parse(await req.text()) as Record<string, unknown>[];
      w.posts.push(rows);
      const gone = [...w.missing].filter((c) => rows.some((r) => c in r));
      if (w.unknownError) return json(400, { code: 'PGRST204', message: "Could not find the 'zzz_not_ours' column of 'lhq_dev_alert_fires' in the schema cache" });
      if (gone.length) return json(400, { code: 'PGRST204', message: `Could not find the '${gone[0]}' column of 'lhq_dev_alert_fires' in the schema cache` });
      return new Response(null, { status: 201 });
    }
    if (req.method === 'GET') return json(200, []);
    return new Response(null, { status: 204 });
  }
  throw new Error(`a request left for ${url.host}`);
}) as typeof fetch;

const realFetch = fetch;   // (the stand-in above)
after(() => { /* the process ends with the file */ void realFetch; });

const { getClosedCandles, fetchRibbonCandles, clearCandleCache, BASE_SET_LIMIT, LONG_SET_LIMIT, BAR_RETRY_MS } = await import('../lib/ribbonCandles.ts');
const { _resetExchangeGuard, _setExchangeBreakerStore } = await import('../lib/exchangeGuard.ts');
const { persistAlertFires } = await import('../lib/alertOutcomes.ts');

beforeEach(() => {
  w.binance = 'ok'; w.bybit = 'ok'; w.okx = 'ok'; w.calls = []; w.posts = []; w.missing = new Set(); w.unknownError = false;
  clearCandleCache(); _resetExchangeGuard(); _setExchangeBreakerStore(null);
});
const to = (host: string) => w.calls.filter((c) => c.host === host);

test('C1. one venue, one request, the same closed bars for every caller of a coin and timeframe', async () => {
  const now = AT(300);
  const a = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 300, nowMs: now });
  const b = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 400, nowMs: now });
  const d = await getClosedCandles({ coin: 'btc', tf: '15m', nowMs: now });
  const c = await fetchRibbonCandles('btc', '15m', now, 300);
  assert.equal(to('fapi.binance.com').length, 1, 'four callers made more than one request to the venue');
  assert.equal(to('fapi.binance.com')[0].limit, BASE_SET_LIMIT); assert.equal(BASE_SET_LIMIT, 499);
  assert.equal(to('api.bybit.com').length + to('www.okx.com').length, 0, 'another venue was asked although the first answered and was ready');
  for (const s of [a, b, d]) { assert.ok(s, 'no set'); assert.equal(s!.venue, 'binance-futures'); assert.equal(s!.lastClosedTime, LAST_CLOSED, 'the newest closed bar is not the one that closed last'); }
  /* RE-ANCHORED for #3573 9f45f710c: a read of N counts the forming bar (lib/ribbonCandles.ts getClosedCandles slices the last Math.max(1, limit - 1) closed bars), so 300 gives 299 and 400 gives 399; the no-limit reader gets every closed bar */
  assert.equal(a!.candles.length, 299); assert.equal(b!.candles.length, 399);
  assert.deepEqual(b!.candles.slice(-299), a!.candles, 'the 300 and the 400 reader hold different bars');
  assert.deepEqual(d!.candles.slice(-299), a!.candles);
  assert.equal(a!.fetchedAt, b!.fetchedAt); assert.equal(a!.fetchedAt, d!.fetchedAt);
  assert.equal(c[c.length - 1].time, BUCKET, 'the series reader keeps the forming bar of the SAME set');
  assert.deepEqual(c.slice(0, -1).slice(-299), a!.candles.slice(-299));
  await getClosedCandles({ coin: 'eth', tf: '15m', limit: 300, nowMs: now });
  await getClosedCandles({ coin: 'btc', tf: '1h', limit: 300, nowMs: now });
  assert.equal(to('fapi.binance.com').length, 3, 'another coin and another timeframe are each their own set (one request each)');
});

test('C2. a longer read is one more request to the same venue and the shorter readers then get its tail; a venue that gives none gives way to a full set from the next', async () => {
  const now = AT(300);
  const short = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 300, nowMs: now });
  const long = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 1000, nowMs: now });
  assert.deepEqual(to('fapi.binance.com').map((c) => c.limit), [499, 1500], 'the long read must be ONE more request, from the same venue');   /* RE-ANCHORED 28 Dec: the long set is 1500 on every timeframe since the alternating Buy / Sell rule (owner's order, lib/ribbonCandles.ts LONG_SET_LIMIT); the venue answers a 1500 read in one call */
  assert.ok(long!.candles.length > 900 && long!.venue === 'binance-futures'); assert.equal(LONG_SET_LIMIT, 1500);
  const again = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 300, nowMs: now });
  assert.equal(to('fapi.binance.com').length, 2, 'a shorter reader after the long read asked the venue again');
  assert.deepEqual(again!.candles, long!.candles.slice(-299), 'the shorter reader does not hold the tail of the long series');   /* #3573: a read of 300 is 299 closed bars */
  assert.deepEqual(again!.candles, short!.candles, 'the same bars as before the long read (the series did not shift)');
  /* the venue gives no long read: a FULL set from the next venue, for everybody; two venues are never held side by side */
  w.binance = 'longEmpty';
  const s0 = await getClosedCandles({ coin: 'eth', tf: '15m', limit: 300, nowMs: now }); assert.equal(s0!.venue, 'binance-futures');
  const l1 = await getClosedCandles({ coin: 'eth', tf: '15m', limit: 1000, nowMs: now });
  assert.equal(l1!.venue, 'bybit', 'the long read was not taken from the next venue'); assert.ok(l1!.candles.length > 900);
  const s1 = await getClosedCandles({ coin: 'eth', tf: '15m', limit: 300, nowMs: now });
  assert.equal(s1!.venue, 'bybit', 'a shorter reader still holds the first venue: two venues side by side for one key');
  assert.deepEqual(s1!.candles, l1!.candles.slice(-299));
  const binanceBefore = to('fapi.binance.com').length;
  await getClosedCandles({ coin: 'eth', tf: '15m', limit: 1000, nowMs: now + 5000 });
  assert.equal(to('fapi.binance.com').length, binanceBefore, 'a refused long read was asked again at once');
  /* nobody can give the long read: the shorter set stays for everybody and the long read is not asked for again for LONG_RETRY_MS */
  w.calls = []; w.binance = 'ok';
  const base = await getClosedCandles({ coin: 'xrp', tf: '15m', limit: 300, nowMs: now });
  w.binance = 'longEmpty'; w.bybit = 'longEmpty'; w.okx = 'empty'; w.calls = [];
  const refused = await getClosedCandles({ coin: 'xrp', tf: '15m', limit: 1000, nowMs: now });
  assert.equal(refused!.venue, 'binance-futures', 'the shorter set did not stay when nobody gave the long read'); assert.deepEqual(refused!.candles.slice(-299), base!.candles);
  const asked = w.calls.length; assert.ok(asked >= 2, 'Binance and Bybit should both have been tried for the long read');   /* (OKX too until PM's long-read policy of 2026-12-24 is in: O1 and O2 below; it is not required here so this pin stays green on both sides of that change) */
  await getClosedCandles({ coin: 'xrp', tf: '15m', limit: 1000, nowMs: now + 5000 });
  assert.equal(w.calls.length, asked, 'a refused long read was asked again within LONG_RETRY_MS');
  await getClosedCandles({ coin: 'xrp', tf: '15m', limit: 1000, nowMs: now + 61_000 });
  assert.ok(w.calls.length > asked, 'a refused long read is never asked again');
});

test('C3. a venue that answers 200 with old candles is skipped; with none ready the newest is held 15 s inside the grace and is final after it', async () => {
  /* Binance stale, Bybit ready: Bybit wins, OKX is not asked */
  w.binance = 'stale';
  const s = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 300, nowMs: AT(300) });
  assert.equal(s!.venue, 'bybit', 'a venue whose candles stop one bar behind was taken although it answered 200');
  assert.equal(s!.lastClosedTime, LAST_CLOSED);
  assert.deepEqual([to('fapi.binance.com').length, to('api.bybit.com').length, to('www.okx.com').length], [1, 1, 0]);
  /* nobody ready, inside the grace (20 s into the candle): the newest answer, held BAR_RETRY_MS, asked again after it, final after the grace */
  clearCandleCache(); w.calls = []; w.binance = 'stale'; w.bybit = 'stale';
  const first = await getClosedCandles({ coin: 'sol', tf: '15m', limit: 300, nowMs: AT(20) });
  assert.ok(first, 'no answer although two venues answered');
  assert.equal(to('www.okx.com').length, 0, 'OKX was asked although Binance and Bybit answered (lagging)');
  const n1 = w.calls.length;
  await getClosedCandles({ coin: 'sol', tf: '15m', limit: 300, nowMs: AT(25) });
  assert.equal(w.calls.length, n1, 'the held answer was asked again before BAR_RETRY_MS');
  assert.equal(BAR_RETRY_MS, 15_000);
  await getClosedCandles({ coin: 'sol', tf: '15m', limit: 300, nowMs: AT(20) + BAR_RETRY_MS + 1000 });
  assert.ok(w.calls.length > n1, 'the held answer was never asked again after BAR_RETRY_MS');
  const n2 = w.calls.length;
  await getClosedCandles({ coin: 'sol', tf: '15m', limit: 300, nowMs: AT(61) });   // the grace is over: this answer is final
  const n3 = w.calls.length;
  await getClosedCandles({ coin: 'sol', tf: '15m', limit: 300, nowMs: AT(120) });
  await getClosedCandles({ coin: 'sol', tf: '15m', limit: 300, nowMs: AT(600) });
  assert.equal(w.calls.length, n3, 'a bar no venue has is asked for again and again after the grace is over');
  void n2;
});

test('C4. after a 418 or a 429 that exchange is not asked again, and the next venue answers', async () => {
  w.binance = '418';
  const a = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 300, nowMs: AT(300) });
  assert.equal(a!.venue, 'bybit', 'the next venue did not answer after a 418');
  const binanceAfter = to('fapi.binance.com').length;
  assert.equal(binanceAfter, 1);
  await getClosedCandles({ coin: 'eth', tf: '15m', limit: 300, nowMs: AT(300) });
  await getClosedCandles({ coin: 'btc', tf: '1h', limit: 300, nowMs: AT(300) });
  await getClosedCandles({ coin: 'btc', tf: '15m', limit: 1000, nowMs: AT(310) });
  assert.equal(to('fapi.binance.com').length, binanceAfter, 'Binance was asked again after its 418: that is what extends a ban');
  /* Bybit's 429 with nothing from Binance: OKX is the last resort, and Bybit is not asked again */
  clearCandleCache(); _resetExchangeGuard(); w.calls = []; w.binance = 'empty'; w.bybit = '429';
  const o = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 300, nowMs: AT(300) });
  assert.equal(o!.venue, 'okx', 'OKX was not used as the last resort');
  const bybitAfter = to('api.bybit.com').length; assert.equal(bybitAfter, 1);
  await getClosedCandles({ coin: 'eth', tf: '15m', limit: 300, nowMs: AT(300) });
  assert.equal(to('api.bybit.com').length, bybitAfter, 'Bybit was asked again after its 429');
});

const FIRE = { ruleKey: 'strat_channel_15m', coin: 'btc', dir: 'long' as const, label: 'Channel', price: 64000, firedAt: new Date(Date.UTC(2026, 11, 24, 12, 0, 0)).toISOString() };

test('F1. entry, stop and target are stored as shown, null when a rule has none, and the venue is stored', async () => {
  await persistAlertFires([{ ...FIRE, source: 'bybit', entry: 64010.5, stop: 63200, target: 65800 }] as never);
  const row1 = w.posts[0][0];
  assert.deepEqual([row1.source, row1.entry, row1.stop, row1.target], ['bybit', 64010.5, 63200, 65800]);
  w.posts = [];
  await persistAlertFires([{ ...FIRE, ruleKey: 'strat_vwap_reclaim_15m', coin: 'eth', source: 'binance-futures', entry: null, stop: 3100, target: null }] as never);
  const row2 = w.posts[0][0];
  assert.equal('entry' in row2, false, 'a rule that shows no entry sent one (a made-up value would be stored)'); assert.equal('target' in row2, false);
  assert.equal(row2.stop, 3100); assert.equal(row2.source, 'binance-futures');
  w.posts = [];
  await persistAlertFires([{ ...FIRE, ruleKey: 'strat_bos_fvg_15m', coin: 'sol', entry: NaN as never, stop: undefined as never }] as never);
  const row3 = w.posts[0][0]; assert.deepEqual(['entry' in row3, 'stop' in row3, 'target' in row3, 'source' in row3], [false, false, false, false], 'a non-number or a missing value must not be sent');
});

test('F2. an insert still works when the new columns are missing: one by one, the others stay', async () => {
  const fire = { ...FIRE, source: 'bybit', entry: 64010.5, stop: 63200, target: 65800, metricValue: 3, thresholdKind: 'pct' };
  w.missing = new Set(['source']);
  let t = await persistAlertFires([fire] as never);
  assert.equal(t.stored, 1); assert.equal(t.failed, 0);
  let last = w.posts[w.posts.length - 1][0];
  assert.deepEqual(['source' in last, last.entry, last.stop, last.target, last.metric_value], [false, 64010.5, 63200, 65800, 3], 'a missing source cost the other columns');
  assert.equal(w.posts.length, 2, 'one failed try and one that worked');
  /* all five (the metric pair counts as one) missing: six tries, base columns kept */
  w.posts = []; w.missing = new Set(['metric_value', 'source', 'entry', 'stop', 'target']);
  t = await persistAlertFires([fire] as never);
  assert.equal(t.stored, 1, 'the fire was lost although only new columns were missing'); assert.equal(w.posts.length, 6, 'the retries are not one per missing column');
  last = w.posts[w.posts.length - 1][0];
  assert.deepEqual(Object.keys(last).sort(), ['agree_count', 'agree_net', 'coin', 'dir', 'fired_at', 'label', 'price_at_fire', 'rule_key'].sort(), 'the stored row is not the base columns');
  /* an error that names no known column is counted, not retried */
  w.posts = []; w.missing = new Set(); w.unknownError = true;
  t = await persistAlertFires([fire] as never);
  assert.equal(t.failed, 1); assert.equal(t.stored, 0); assert.equal(w.posts.length, 1, 'an error naming no known column was retried');
});

test('F3. the strategy track route hands the fire log the call as the Arena showed it, and the venue of the set', () => {
  const r = read('app/api/strategies/track/route.ts');
  assert.ok(r.includes("source: set?.venue,"), 'the venue of the set is not written on the fire');
  assert.ok(r.includes("entry: typeof r.params.entry === 'number' ? r.params.entry : null,"), 'entry is not read from params.entry as a number');
  assert.ok(r.includes("stop: typeof r.params.inv === 'number' ? r.params.inv : null,"), 'stop is not the "wrong if" level (params.inv)');
  assert.ok(r.includes("target: typeof r.params.target === 'number' ? r.params.target : null,"), 'target is not read from params.target as a number');
  assert.ok(r.includes('const wanted = candlesWanted(def, tfMs, Date.now());') && r.includes('getClosedCandles({ coin, tf: tf as EMASignalTF, limit: wanted + ALTERNATE_LOOKBACK })'), 'the fire is judged on the shared set, asked for the strategy\'s wanted size and the alternation lookback behind it (#3545; 28 Dec: the previous signal up to 500 candles back is needed)');
  assert.doesNotMatch(r, /fetchRibbonCandles\(/, 'the track route fetches its own series again');
  const sql = read('supabase/migrations/20261224b_alert_fires_source.sql');
  for (const t of ['lhq_alert_fires', 'lhq_dev_alert_fires']) assert.match(sql, new RegExp(`alter table ${t} add column if not exists source text, add column if not exists entry numeric, add column if not exists stop numeric, add column if not exists target numeric;`), `${t}: the four nullable columns`);
});

/* (O1 and O2 were todo pins until Dev's change of 2026-12-24 (d426fb764): green since.) O2's second half (a long read after Binance is back replaces the OKX set) is QA's reading of "an OKX-only set carries its real length": the set must not claim to be the long one, or nothing ever upgrades it in that candle. Dev may satisfy it differently (say so on the PR).
 * ── THE LONG-READ POLICY PM DECIDED ON 2026-12-24 (a longer read replaces the held set only when it is READY and REALLY longer; OKX is not asked for a long read while a set is held; an OKX-only set carries its real length).
 * RED UNTIL DEV CHANGES IT: measured on tmp/candle-set 3656a7b67, a good 499-candle Binance set is replaced for everybody by OKX's 299 when Binance and Bybit refuse the long read, and an OKX-only set is labelled as the long set,
 * so it is never upgraded in that candle. They carry `todo` so the head is not red while they wait: take the flag off when Dev's change is in (the test then has to pass without it). */

test('O1. Binance holds 499; Binance and Bybit refuse the long read; OKX would give 299: the 400 and 300 readers keep their full count from Binance and OKX is not asked', async () => {
  const now = AT(300);
  const held = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 300, nowMs: now });
  assert.equal(held!.venue, 'binance-futures');
  w.binance = 'longEmpty'; w.bybit = 'longEmpty'; w.calls = [];
  const long = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 1000, nowMs: now });
  assert.equal(long!.venue, 'binance-futures', 'the long read replaced the held Binance set with another venue');
  assert.ok(long!.candles.length >= 490, `the held set shrank to ${long!.candles.length} candles`);
  const r400 = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 400, nowMs: now });
  const r300 = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 300, nowMs: now });
  assert.equal(r400!.candles.length, 399, 'the 400 reader lost candles'); assert.equal(r300!.candles.length, 299);   /* #3573: a read of N is N - 1 closed bars */
  assert.deepEqual([r400!.venue, r300!.venue], ['binance-futures', 'binance-futures']);
  assert.equal(to('www.okx.com').length, 0, 'OKX was asked for a long read while a set was held');
});

test('O2. nothing held and only OKX answers: 299 candles, and the length says so: a long read in the same candle is served by Binance once it answers', async () => {
  const now = AT(300);
  w.binance = 'empty'; w.bybit = 'empty';
  const okx = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 1000, nowMs: now });
  assert.equal(okx!.venue, 'okx'); assert.equal(okx!.candles.length, 299, 'OKX gives at most 300 candles (299 closed)');
  /* the held set is an OKX set of 299: it must not claim to be the long set, so a long read after Binance is back replaces it with a real one */
  w.binance = 'ok'; w.bybit = 'ok'; w.calls = [];
  const again = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 1000, nowMs: now + 20_000 });
  assert.equal(again!.venue, 'binance-futures', 'the OKX set of 299 was kept as if it were the long set');
  assert.ok(again!.candles.length > 900, `the long read still holds ${again!.candles.length} candles`);
});
