/* QA: PR #3526, a strategy reason prints its candle count, funding and open-interest change as plain numbers, never with a currency sign. The REAL lib/strategies/reason.ts runs; the sentences are the
 * English label defaults filled the way the page fills them.
 *   Q1  n, fr, oi: the count is a whole number, funding has four decimals, OI up to two decimals without trailing zeros, a non-number prints N/A (never a number), none carries a sign, on "$" and "HK$" coins alike
 *   Q2  the five sentences of the PR table, word for word (CVD buy and sell, squeeze buy and sell, funding 0.1)
 *   Q3  no label row of any language puts a sign in front of {n}, {fr} or {oi} (the sign never came from a label)
 *   Q4  every other number goes through the same code as before: prices through priceText with the coin's sign, tag and count* as plain integers, non-numbers skipped
 * WHAT THIS CANNOT PROVE: that a real fired CVD or squeeze call shows it (a browser check on a strategy fixture). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { strategyPriceParams } from '@/lib/strategies/reason';
import { priceText } from '@/lib/numberFormat';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const fill = (key: string, p: Record<string, string>) => EN[key].replace(/\{(\w+)\}/g, (_m, k) => p[k] ?? `{${k}}`);
const res = (params: Record<string, unknown>) => ({ params }) as never;
const P = (params: Record<string, unknown>, sign?: string) => strategyPriceParams(res(params), sign);

test('Q1. n, fr, oi print as plain numbers on every coin', () => {
  for (const sign of ['$', 'HK$']) {
    assert.deepEqual(P({ n: 8 }, sign), { n: '8' });
    assert.equal(P({ n: 8.4 }, sign).n, '8'); assert.equal(P({ n: 8.6 }, sign).n, '9');
    assert.equal(P({ fr: 0.0123 }, sign).fr, '0.0123'); assert.equal(P({ fr: 0.1 }, sign).fr, '0.1000'); assert.equal(P({ fr: -0.0345 }, sign).fr, '-0.0345'); assert.equal(P({ fr: 0 }, sign).fr, '0.0000');
    assert.equal(P({ oi: 4.2 }, sign).oi, '4.2'); assert.equal(P({ oi: 12.256 }, sign).oi, '12.26'); assert.equal(P({ oi: 5 }, sign).oi, '5'); assert.equal(P({ oi: 4.25 }, sign).oi, '4.25'); assert.equal(P({ oi: -3.5 }, sign).oi, '-3.5');
    for (const bad of [NaN, Infinity, -Infinity]) for (const k of ['n', 'fr', 'oi']) assert.equal(P({ [k]: bad }, sign)[k], 'N/A', `${k}=${bad} did not read as unknown`);
    for (const v of Object.values(P({ n: 8, fr: 0.0123, oi: 4.2 }, sign))) assert.doesNotMatch(v, /\$|HK/, 'a currency sign is on a plain number');
  }
});

test('Q2. the five sentences of the PR table, word for word', () => {
  const buy = P({ n: 8, low: 46951.2, trigger: 47100 });
  assert.equal(fill('STRAT_CVD_BUY', buy), 'Heavy selling for 8 candles, price held $46,951.2; closed above $47,100.');
  const sell = P({ n: 8, high: 2.3456, trigger: 2.31 });
  assert.equal(fill('STRAT_CVD_SELL', sell), 'Heavy buying for 8 candles, price held $2.3456; closed below $2.31.');
  assert.equal(fill('STRAT_SQUEEZE_BUY', P({ fr: 0.0123, oi: 4.2, swing: 46951.2 })), 'Shorts paying an extreme rate for this coin (funding 0.0123%, OI up 4.2%); closed above $46,951.2.');
  assert.equal(fill('STRAT_SQUEEZE_SELL', P({ fr: -0.0345, oi: 12.256, swing: 0.5123 })), 'Longs paying an extreme rate for this coin (funding -0.0345%, OI up 12.26%); closed below $0.5123.');
  assert.match(fill('STRAT_SQUEEZE_BUY', P({ fr: 0.1, oi: 5, swing: 1 })), /funding 0\.1000%, OI up 5%/);
  assert.equal(fill('STRAT_CVD_BUY', P({ n: 8, low: 46951.2, trigger: 47100 }, 'HK$')), 'Heavy selling for 8 candles, price held HK$46,951.2; closed above HK$47,100.', 'on a Hong Kong coin the prices keep HK$ and the count has no sign');
});

test('Q3. no label row of any language puts a sign in front of {n}, {fr} or {oi}', () => {
  const rows: Array<[string, string, string]> = [];
  for (const f of readdirSync(new URL('../lib/', import.meta.url)).filter((x) => /^labelDefaults.*\.json$/.test(x))) {
    const j = JSON.parse(read(`lib/${f}`)) as Record<string, string>;
    for (const [k, v] of Object.entries(j)) if (/^STRAT_(CVD|SQUEEZE)_/.test(k)) rows.push([f, k, v]);
  }
  for (const f of readdirSync(new URL('../supabase/migrations/', import.meta.url)).filter((x) => /strateg|labels/i.test(x))) {
    for (const line of read(`supabase/migrations/${f}`).split('\n')) { const m = line.match(/\('(STRAT_(?:CVD|SQUEEZE)_[A-Z_]+)','[a-z]{2}','((?:[^']|'')*)'\)/); if (m) rows.push([f, m[1], m[2]]); }
  }
  assert.ok(rows.length >= 8, `only ${rows.length} strategy rows found: the scan did not see the labels`);
  for (const [f, k, v] of rows) assert.doesNotMatch(v, /(\$|HK\$|US\$|¥|₩|\p{Sc})\s*\{(n|fr|oi)\}/u, `${f} ${k}: a currency sign sits in front of a plain number`);
  assert.ok(rows.some(([, k, v]) => k === 'STRAT_CVD_BUY' && v.includes('{n}')) && rows.some(([, k, v]) => k === 'STRAT_SQUEEZE_BUY' && v.includes('{fr}') && v.includes('{oi}')), 'the placeholders are not where the test looks');
});

test('Q4. every other number goes through the same code as before', () => {
  const o = P({ low: 46951.2, high: 2.3456, trigger: 47100, swing: 0.5123, entry: 123456.789, count1: 3, countUp: 4, tag: 2, why: 'x', noTaker: true });
  for (const [k, v] of Object.entries({ low: 46951.2, high: 2.3456, trigger: 47100, swing: 0.5123, entry: 123456.789 })) assert.equal(o[k], priceText(v), `${k}: not what priceText prints`);
  assert.equal(o.low, '$46,951.2'); assert.equal(o.trigger, '$47,100');
  assert.equal(o.count1, '3'); assert.equal(o.countUp, '4'); assert.equal(o.tag, '2');
  assert.equal('why' in o, false); assert.equal('noTaker' in o, false);
  assert.equal(P({ low: 46951.2 }, 'HK$').low, 'HK$46,951.2');
  assert.deepEqual(strategyPriceParams(null), {});
});
