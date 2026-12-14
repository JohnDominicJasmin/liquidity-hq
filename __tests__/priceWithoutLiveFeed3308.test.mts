/* QA: PR #3308 (#1185 AUD-10), a coin the live socket does not carry takes every fresh server price; a coin it does carry keeps the socket's.
 *   T1  the condition, taken from the provider and RUN over the four cases, plus the stale answer
 *   T2  which coins those are: a futures-only coin (SPX) is one, BTC is not
 *   T3  the snapshot is read every minute
 * WHAT THIS CANNOT PROVE: prices moving on screen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BINANCE_SPOT_SYMS } from '../lib/coins.ts';

const src = readFileSync(new URL('../components/MarketProvider.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const decl = /const noLiveFeed = ([^;]+);/.exec(src);
const cond = /if \(\((noLiveFeed \|\| [^)]*\.price == null)\) && v\.price\) \{/.exec(src);

test('T1. who takes the server price', () => {
  assert.ok(decl && cond, 'the condition is gone');
  const takes = new Function('id', 'BINANCE_SPOT_SYMS', 'body', 'storeRef', 'v', `const noLiveFeed = ${decl[1]}; return Boolean((${cond[1]}) && v.price);`) as (...a: unknown[]) => boolean;
  const run = (id: string, have: number | null, stale: boolean, price = 10) => takes(id, { btc: 'BTCUSDT' }, { stale }, { current: { coins: { [id]: { price: have } } } }, { price });
  assert.equal(run('btc', 100, false), false, 'a live coin was overwritten by the slower server price');
  assert.equal(run('btc', null, false), true, 'a live coin lost its first paint');
  assert.equal(run('spx', 100, false), true, 'a coin with no socket kept its old price');
  assert.equal(run('spx', 100, true), false, 'a stale answer replaced a price');
  assert.equal(run('spx', null, true), true, 'with no price at all even a stale one is better than none');
  assert.equal(run('spx', 100, false, 0), false, 'a missing price replaced a price');
});

test('T2. SPX has no spot stream, BTC has', () => {
  assert.equal('spx' in BINANCE_SPOT_SYMS, false);
  assert.equal('btc' in BINANCE_SPOT_SYMS, true);
});

test('T3. the snapshot is read every minute', () => {
  assert.match(src, /\[fetchSnapshot, 60 \* 1000\]/);
});
