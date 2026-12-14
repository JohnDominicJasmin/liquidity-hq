/* #2449, re-anchored for #3242: every funding rate the app shows or decides on is per 8 HOURS, scaled by the contract's OWN interval, from ONE helper (lib/fundingInterval.ts). Bybit lists 8 h, 4 h and 1 h contracts, Binance lists 8 h ones and the few it moved to 4 h or 1 h (GET /fapi/v1/fundingInfo).
 *   F1-F3  fundingScaleTo8h and parseBinanceFundingInfo, the REAL functions: 8 -> 1, 4 -> 2, 1 -> 8, missing / invalid / zero / negative -> 1; Binance rows read fundingIntervalHours, junk rows left out
 *   F4     the call sites import the ONE helper (no private copy is left in the market store or the alert route) and scale by the contract's interval: the Bybit ticker fills, fetchAllFR, the Binance legs of /api/funding and of the alert job
 *   F5     the scope: the Binance premium-index leg of /api/funding IS scaled now (by design: it was the unscaled path); the funding-rate HISTORY endpoint still carries no factor (the Funding page history stays on its own basis)
 *   R1-R3  the REAL /api/funding route with the venues stood in: a 4 h and a 1 h Bybit contract come out x2 and x8, a 4 h Binance contract x2 by Binance's own interval, 8 h unchanged; with Binance's fundingInfo unreadable and nothing cached NO Binance rate is served (never an assumed 8 h) and Bybit is unchanged
 * WHAT IT CANNOT PROVE: that the live exchanges still send the interval fields (the funding health row would show a change), and the Arena line in a browser. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { fundingScaleTo8h, parseBinanceFundingInfo } from '../lib/fundingInterval.ts';
import { BINANCE_SYMS, BYBIT_SYMS } from '../lib/coins.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const MP = read('components/MarketProvider.tsx'), AL = read('app/api/telegram/alert/route.ts'), FR = read('app/api/funding/route.ts');

test('F1. an 8 hour contract is unchanged, a 4 hour one is doubled, a 1 hour one is x8, a 2 hour one x4 (numbers and numeric strings alike)', () => {
  for (const [h, f] of [[8, 1], [4, 2], [1, 8], [2, 4], ['8', 1], ['4', 2], ['1', 8], [12, 8 / 12]] as const) assert.equal(fundingScaleTo8h(h as never), f, String(h));
  assert.equal(-0.00008909 * fundingScaleTo8h(4), -0.00017818, 'BONK: -0.0089% per 4 h reads -0.0178% per 8 h');
});
test('F2. a missing, empty, invalid, zero or negative interval is left as it is (factor 1), never NaN or Infinity', () => {
  for (const v of [undefined, null, '', 'abc', '0', 0, -4, '-4', 'NaN', NaN, Infinity, ' ']) assert.equal(fundingScaleTo8h(v as never), 1, `interval ${JSON.stringify(v)}`);
});
test('F3. parseBinanceFundingInfo reads symbol and fundingIntervalHours (number or string), leaves out rows without a usable interval or symbol, and returns {} for anything that is not a list', () => {
  assert.deepEqual(parseBinanceFundingInfo([{ symbol: 'GMTUSDT', fundingIntervalHours: 4 }, { symbol: 'FETUSDT', fundingIntervalHours: '1' }, { symbol: 'X', fundingIntervalHours: 0 }, { symbol: 'Y', fundingIntervalHours: 'abc' }, { symbol: 5, fundingIntervalHours: 4 }, { fundingIntervalHours: 4 }, null, 'junk']), { GMTUSDT: 4, FETUSDT: 1 });
  for (const bad of [null, undefined, {}, 'x', 7]) assert.deepEqual(parseBinanceFundingInfo(bad), {});
});
test('F4. one helper, no private copies: the market store, the alert route and /api/funding import it; each scales by the contract\'s own interval; the Binance fallback of the funding chip reads the scaled /api/funding figure', () => {
  for (const [f, src] of [['MarketProvider', MP], ['alert route', AL], ['/api/funding', FR]] as const) { assert.ok(src.includes("import { fundingScaleTo8h } from '@/lib/fundingInterval';"), `${f} does not import the shared helper`); assert.ok(!/function fundingScaleTo8h/.test(src), `${f} has a private copy again`); }
  assert.ok(MP.includes('parseFloat(item.fundingRate as string) * fundingScaleTo8h(item.fundingIntervalHour)'), 'the Bybit ticker fill no longer scales');
  assert.ok(AL.includes('result[coin] = parseFloat(item.fundingRate) * fundingScaleTo8h(item.fundingIntervalHour);'), 'fetchAllFR no longer scales');
  assert.ok(FR.includes('rates[coin] = parseFloat(item.fundingRate) * fundingScaleTo8h(item.fundingIntervalHour);') || FR.includes('parseFloat(item.fundingRate) * fundingScaleTo8h(item.fundingIntervalHour)'), 'the Bybit leg of /api/funding no longer scales');
  assert.ok(FR.includes('rates[coin] = rate * fundingScaleTo8h(intervals[item.symbol]);'), 'the Binance leg of /api/funding no longer scales by Binance\'s own interval');
  assert.ok(FR.includes('try { intervals = await getBinanceFundingIntervals(); } catch { return { rates: {}, nextMs: {}, hours: {} }; }'), 'unreadable intervals no longer mean NO Binance rates');
  assert.ok(FR.includes('hours[coin]  = intervals[item.symbol] ?? 8;') && FR.includes('binanceHours:  bn.hours[coin] ?? null,'), 'the route no longer hands the page the Binance interval per coin');
  assert.ok(MP.includes('* fundingScaleTo8h(item.fundingIntervalHour);') && MP.includes('const nextFrEstimate = (P + Math.max(-0.0005, Math.min(0.0005, ir - P))) * fundingScaleTo8h(hours);   // per 8 hours'), 'the next-rate estimate is not scaled by the contract interval');
  assert.ok(MP.includes("if (typeof hours !== 'number') return;") && MP.includes('if (viaFallback) return;'), 'an estimate is written without a known interval, or from a Bybit-fallback answer');
  assert.ok(AL.includes('if (coin && BINANCE_ONLY_FR_COINS.has(coin) && intervals) {') && AL.includes('result[coin] = fr * fundingScaleTo8h(intervals[item.symbol]);'), 'the Binance-only coins are not scaled by their interval, or are used with unknown intervals');
  assert.ok(MP.includes("fetch('/api/funding', { cache: 'no-store' })") && !MP.includes("type=premium-index', { cache: 'no-store' });\n      if (!res.ok || res.headers.get('X-Data-Source')") , 'the fallback chip reads the raw premium index again');
});
test('F5. the scope: the funding-rate HISTORY endpoint carries no factor (the Funding page history stays on its own basis); the route\'s own comments no longer claim a fixed 8-hour schedule', () => {
  assert.equal(read('app/api/market/funding-rate/route.ts').includes('fundingScaleTo8h'), false, 'the funding-rate history endpoint is scaled: the Funding page would mix bases');
  assert.ok(!/fixed 8-hour schedule/.test(FR), 'a comment still says funding settles on a fixed 8-hour schedule');
});

/* ── the REAL route, venues stood in ── */
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const world = { infoUp: true };
const bn = (c: string) => BINANCE_SYMS[c as keyof typeof BINANCE_SYMS] as string, bb = (c: string) => BYBIT_SYMS[c as keyof typeof BYBIT_SYMS] as string;
const realFetch = globalThis.fetch; const realNow = Date.now; let clock = Date.UTC(2026, 0, 1); Date.now = () => clock;
globalThis.fetch = (async (input: unknown) => {
  const url = new URL(String((input as { url?: string }).url ?? input));
  if (/binance\.com$/.test(url.host) && url.pathname === '/fapi/v1/fundingInfo') return world.infoUp ? json(200, [{ symbol: bn('doge'), fundingIntervalHours: 4 }]) : json(500, { error: 'down' });
  if (/binance\.com$/.test(url.host) && url.pathname === '/fapi/v1/premiumIndex') return json(200, [{ symbol: bn('btc'), lastFundingRate: '0.0001', nextFundingTime: 1 }, { symbol: bn('doge'), lastFundingRate: '-0.00008909', nextFundingTime: 1 }]);
  if (url.host === 'api.bybit.com') return json(200, { retCode: 0, result: { list: [
    { symbol: bb('btc'), fundingRate: '0.0002', nextFundingTime: '1', fundingIntervalHour: '8' }, { symbol: bb('doge'), fundingRate: '-0.00008909', nextFundingTime: '1', fundingIntervalHour: '4' }, { symbol: bb('sol'), fundingRate: '0.00001', nextFundingTime: '1', fundingIntervalHour: '1' }] } });
  return json(404, {});
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; Date.now = realNow; });
let ip = 0; const call = async () => { const { GET } = await import('../app/api/funding/route.ts') as { GET: (q: NextRequest) => Promise<Response> }; const res = await GET(new NextRequest('http://localhost/api/funding', { headers: { 'x-forwarded-for': `10.8.0.${++ip}` } })); const b = await res.json() as { data: { coin: string; binance: number | null; bybit: number | null }[] }; return { status: res.status, row: (c: string) => b.data.find((r) => r.coin === c)! }; };
const close = (a: number | null, b: number) => assert.ok(a !== null && Math.abs(a - b) < 1e-12, `${a} vs ${b}`);

test('R1. with Binance\'s intervals unreadable and nothing cached, /api/funding serves NO Binance rate at all (never an assumed 8 hours), and Bybit is still scaled by its own interval', async () => {
  world.infoUp = false; const r = await call(); assert.equal(r.status, 200);
  for (const c of ['btc', 'doge', 'sol']) { assert.equal(r.row(c).binance, null, `${c}: a Binance rate was served without knowing its interval`); assert.equal((r.row(c) as unknown as { binanceHours: number | null }).binanceHours, null, `${c}: an interval was invented`); }
  close(r.row('btc').bybit, 0.0002); close(r.row('doge').bybit, -0.00017818); close(r.row('sol').bybit, 0.00008);
});
test('R2. once the intervals are readable: Binance rates are scaled by Binance\'s own interval (4 h doge x2, the default 8 h btc unchanged), Bybit by its own (4 h x2, 1 h x8, 8 h x1); the table is per 8 hours', async () => {
  clock += 7 * 60 * 60_000; world.infoUp = true; const r = await call();
  close(r.row('doge').binance, -0.00017818); close(r.row('btc').binance, 0.0001);
  close(r.row('doge').bybit, -0.00017818); close(r.row('sol').bybit, 0.00008); close(r.row('btc').bybit, 0.0002);
  assert.ok(Math.abs(r.row('doge').binance! - r.row('doge').bybit!) < 1e-12, 'the two venues disagree on the same contract once both are per 8 hours');
  const hrs = (c: string) => (r.row(c) as unknown as { binanceHours: number | null }).binanceHours; assert.equal(hrs('doge'), 4, 'the page is not told the Binance interval'); assert.equal(hrs('btc'), 8, 'a contract not listed by fundingInfo is 8 hours');
});
