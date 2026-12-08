/* QA: PR #2938, the alert log's Bybit candle count includes the distribution check's own reads: one per coin with a Bybit symbol, counted where the read is made.
 * Read from the source: the check is not exported. WHAT IT CANNOT PROVE: the number on a live pass. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../app/api/telegram/alert/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const start = src.indexOf('async function checkDistribution(');
const body = src.slice(start, src.indexOf('\n}\n', start)).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

test('one count for each Bybit candle read in the distribution check, under the same condition', () => {
  assert.ok(start >= 0 && body.length > 500, 'CONTROL: the check was not found');
  const reads = body.match(/api\.bybit\.com\/v5\/market\/kline/g) ?? [];
  const counts = body.match(/runCounters\.bybitKlineCalls \+= 1;/g) ?? [];
  assert.equal(reads.length, 1, 'CONTROL: the number of Bybit candle reads changed');
  assert.equal(counts.length, reads.length);
  assert.match(body, /if \(bySym\) runCounters\.bybitKlineCalls \+= 1;/);
  assert.match(body, /bySym \? exchangeFetch\(`https:\/\/api\.bybit\.com\/v5\/market\/kline/, 'the read is no longer made only for a coin with a Bybit symbol');
  assert.ok(body.indexOf('bybitKlineCalls += 1') < body.indexOf('api.bybit.com/v5/market/kline'));
});
