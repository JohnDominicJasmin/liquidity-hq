/* QA: PR #3511, the proxy answers premium-index and bybit-tickers with only the contracts the app reads. The REAL lib/payloadTrim.ts functions run on bodies built from the app's own coin tables.
 *   P1  trimPremiumIndex: every row of BINANCE_SYMS survives with exactly the six fields; every other contract goes; the order is kept; the extra fields (time, estimatedSettlePrice ...) go
 *   P2  trimPremiumIndex leaves alone what it does not recognise: the single-symbol object, a list with none of our symbols, anything that is not a list (the SAME object comes back)
 *   P3  trimBybitTickersToOurs: every contract of UNIVERSE_SYM_TO_COIN and BYBIT_SYMS survives with exactly the 13 fields; USDC perpetuals and dated futures go; the envelope (retCode, time ...) is kept
 *   P4  trimBybitTickersToOurs leaves alone a body without result.list, a body with none of our contracts, a non-object (the SAME object comes back)
 *   P5  the proxy route: premium-index and bybit-tickers carry the trims, and the Bybit fallback answer of premium-index is NOT trimmed
 *   P6  the page still finds what it looks up: MarketProvider reads each row through BINANCE_SYMS / BYBIT_SYMS / UNIVERSE_SYM_TO_COIN, the same tables the trims keep, and the fields it reads from a premium row are all kept
 * WHAT THIS CANNOT PROVE: the byte saving on the real Binance and Bybit bodies (measured by Dev: 25.8 KB to 1.2 KB gzip), or that the page still shows every figure (a browser check on the qa site). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { trimPremiumIndex, trimBybitTickersToOurs, PREMIUM_INDEX_FIELDS, BYBIT_TICKER_FIELDS } from '@/lib/payloadTrim';
import { BINANCE_SYMS, BYBIT_SYMS, UNIVERSE_SYM_TO_COIN } from '@/lib/coins';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const OURS_BINANCE = [...new Set(Object.values(BINANCE_SYMS))];
const OURS_BYBIT = [...new Set([...Object.keys(UNIVERSE_SYM_TO_COIN), ...Object.values(BYBIT_SYMS)])];
const keys = (o: unknown) => Object.keys(o as object).sort();

const premiumRow = (symbol: string) => ({ symbol, markPrice: '1.1', indexPrice: '1.0', estimatedSettlePrice: '1.05', lastFundingRate: '0.0001', interestRate: '0.0001', nextFundingTime: 1_700_000_000_000, time: 1_699_999_999_000 });
const bybitRow = (symbol: string) => ({ symbol, lastPrice: '1', indexPrice: '1', markPrice: '1', prevPrice24h: '1', openInterest: '5', openInterestValue: '5', fundingRate: '0.0001', nextFundingTime: '1', highPrice24h: '2', lowPrice24h: '0.5', price24hPcnt: '0.1', turnover24h: '9', volume24h: '9', bid1Price: '1', ask1Price: '1', fundingIntervalHour: '8', basis: '', deliveryTime: '0' });

test('P1. trimPremiumIndex keeps our contracts with six fields, drops the rest, keeps the order', () => {
  const foreign = ['ZZZUSDT_240329', 'FOOUSDC', 'BTCUSDT_250627', 'NOTACOIN'];
  const list = [premiumRow(foreign[0]), ...OURS_BINANCE.map(premiumRow), premiumRow(foreign[1]), premiumRow(foreign[2]), premiumRow(foreign[3])];
  const out = trimPremiumIndex(list) as Array<Record<string, unknown>>;
  assert.deepEqual(out.map((r) => r.symbol), OURS_BINANCE, 'the kept rows, in the order they came');
  for (const r of out) assert.deepEqual(keys(r), [...PREMIUM_INDEX_FIELDS].sort(), `${r.symbol}: not exactly the six fields`);
  assert.deepEqual([...PREMIUM_INDEX_FIELDS], ['symbol', 'markPrice', 'indexPrice', 'interestRate', 'lastFundingRate', 'nextFundingTime']);
  assert.ok(OURS_BINANCE.length >= 40, `only ${OURS_BINANCE.length} Binance symbols: the coin table changed`);
});

test('P2. trimPremiumIndex leaves a body it does not recognise exactly as it was', () => {
  const single = premiumRow(OURS_BINANCE[0]);
  assert.equal(trimPremiumIndex(single), single, 'the single-symbol object was changed');
  const none = [premiumRow('ZZZUSDT_240329'), premiumRow('FOOUSDC')];
  assert.equal(trimPremiumIndex(none), none, 'a list with none of our symbols was emptied');
  for (const v of [null, undefined, 'x', 7, { code: -1003, msg: 'rate limit' }, []]) assert.equal(trimPremiumIndex(v), v);
});

test('P3. trimBybitTickersToOurs keeps our contracts with 13 fields, drops USDC perpetuals and dated futures, keeps the envelope', () => {
  const foreign = ['BTC-27DEC24', 'ETHPERP', 'SOL-31JAN25-200-C', 'FOOUSDC'];
  const body = { retCode: 0, retMsg: 'OK', time: 1_700_000_000_000, result: { category: 'linear', list: [bybitRow(foreign[0]), ...OURS_BYBIT.map(bybitRow), bybitRow(foreign[1]), bybitRow(foreign[2]), bybitRow(foreign[3])] } };
  const out = trimBybitTickersToOurs(body) as typeof body;
  assert.deepEqual(out.result.list.map((r) => r.symbol), OURS_BYBIT, 'the kept contracts, in order');
  for (const r of out.result.list) assert.deepEqual(keys(r), [...BYBIT_TICKER_FIELDS].sort(), `${r.symbol}: not exactly the 13 fields`);
  assert.equal(BYBIT_TICKER_FIELDS.length, 13);
  assert.equal(out.retCode, 0); assert.equal(out.retMsg, 'OK'); assert.equal(out.time, body.time); assert.equal(out.result.category, 'linear');
  assert.ok(OURS_BYBIT.length >= 600, `only ${OURS_BYBIT.length} Bybit contracts kept: the coin table changed`);
});

test('P4. trimBybitTickersToOurs leaves a body it does not recognise exactly as it was', () => {
  const noList = { retCode: 10006, retMsg: 'rate limit', result: {} };
  assert.equal(trimBybitTickersToOurs(noList), noList);
  const none = { retCode: 0, result: { list: [bybitRow('BTC-27DEC24'), bybitRow('FOOUSDC')] } };
  assert.equal(trimBybitTickersToOurs(none), none, 'a list with none of our contracts was emptied');
  for (const v of [null, undefined, 'x', 7, [], { result: { list: 'x' } }]) assert.equal(trimBybitTickersToOurs(v), v);
});

test('P5. the proxy route: both entries carry the trims, and the Bybit fallback answer is not trimmed', () => {
  const r = read('app/api/proxy/route.ts');
  assert.match(r, /'premium-index':\s*\{ url: 'https:\/\/fapi\.binance\.com\/fapi\/v1\/premiumIndex',\s*params: \['symbol'\], ttlMs: 60_000, trim: trimPremiumIndex,/);
  assert.match(r, /type=bybit-tickers|'bybit-tickers':[\s\S]{0,400}trim: trimBybitTickersToOurs/);
  assert.match(r, /trim: trimBybitTickersToOurs \}/);
  assert.match(r, /entry\.trim \? entry\.trim\(body, req\.nextUrl\.searchParams\) : body\), viaFallback: false/, 'the trim applies to the primary body');
  assert.ok(r.includes('viaFallback: true'), 'the fallback branch moved');
  assert.doesNotMatch(r.slice(r.indexOf('bybitFallback', r.indexOf('viaFallback: true') - 1200), r.indexOf('viaFallback: true') + 60), /\.trim\(/, 'the fallback body is trimmed');
});

test('P6. the page looks rows up through the tables the trims keep, and reads only kept fields of a premium row', () => {
  const m = read('components/MarketProvider.tsx');
  assert.match(m, /Object\.entries\(BINANCE_SYMS\)\.map\(\(\[id, sym\]\) => \[sym, id as CoinId\]\)/, 'SYM_MAP is no longer built from BINANCE_SYMS');
  assert.match(m, /const item = bySymbol\[BYBIT_SYMS\[coin\]\];/);
  assert.match(m, /UNIVERSE_SYM_TO_COIN/);
  const fn = m.slice(m.indexOf('const fetchPremiumIndex = useCallback'), m.indexOf('}, [updateCoin]);', m.indexOf('const fetchPremiumIndex = useCallback')));
  const read2 = new Set([...fn.matchAll(/\bitem\.([A-Za-z]+)/g)].map((x) => x[1]));
  assert.ok(read2.size >= 4, `the premium consumer was not found (${[...read2]})`);
  for (const f of read2) assert.ok((PREMIUM_INDEX_FIELDS as readonly string[]).includes(f), `MarketProvider reads item.${f} from a premium row, but the trim drops it`);
});
