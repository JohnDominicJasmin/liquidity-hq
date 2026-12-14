/*
 * AUD-15 (#1185): every transition of `pricesFailed`, the flag that tells "the price read failed" from "still loading".
 *
 * The setters live inside MarketProvider's React hooks and this repo has no DOM renderer, so each test takes the expression
 * the provider really uses, evaluates it, and runs it over its cases. A reworded setter fails here and needs re-deriving.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../components/MarketProvider.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const STORE = readFileSync(new URL('../lib/marketStore.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const one = (re: RegExp, what: string): string => {
  const hits = [...SRC.matchAll(re)];
  assert.equal(hits.length, 1, `${what}: expected the setter exactly once, found ${hits.length}`);
  return hits[0][1];
};
// eslint-disable-next-line @typescript-eslint/no-implied-eval
const fn = (args: string[], expr: string) => new Function(...args, `return (${expr});`) as (...a: unknown[]) => unknown;

test('P1. the store starts with no failure: nothing has been asked yet', () => {
  assert.match(STORE, /^\s*pricesFailed: false,$/m);
});

test('P2. one coin update: a finite price clears the flag; a patch without one leaves it as it was', () => {
  const next = fn(['s', 'patch'], one(/pricesFailed: (Number\.isFinite\(patch\?\.price\) \? false : s\.pricesFailed),/g, 'updateCoin'));
  assert.equal(next({ pricesFailed: true }, { price: 100 }), false);
  assert.equal(next({ pricesFailed: true }, { price: 0 }), false, 'a zero is still a price that arrived');
  for (const patch of [{}, { price: NaN }, { price: undefined }, { change: 1.2 }, undefined]) {
    assert.equal(next({ pricesFailed: true }, patch), true, `${JSON.stringify(patch)} must not clear the failure`);
    assert.equal(next({ pricesFailed: false }, patch), false, `${JSON.stringify(patch)} must not raise it either`);
  }
});

test('P3. many coins at once: one finite price among them clears it', () => {
  const any = fn(['ids', 'patches'], one(/const anyPrice = (ids\.some\(id => Number\.isFinite\(patches\[id\]\?\.price\)\));/g, 'updateCoins anyPrice'));
  assert.equal(any(['A', 'B'], { A: { change: 1 }, B: { price: 2 } }), true);
  assert.equal(any(['A', 'B'], { A: { change: 1 }, B: { price: NaN } }), false);
  const next = fn(['anyPrice', 's'], one(/return \{ \.\.\.s, coins, pricesFailed: (anyPrice \? false : s\.pricesFailed) \};/g, 'updateCoins'));
  assert.equal(next(true, { pricesFailed: true }), false);
  assert.equal(next(false, { pricesFailed: true }), true);
});

test('P4. a seed clears it only when it actually wrote a price', () => {
  one(/(return any \? \{ \.\.\.s, coins, pricesFailed: false \} : s;)/g, 'seedPrices');
  assert.match(SRC, /if \(coins\[id as CoinId\]\?\.price == null && Number\.isFinite\(patches\[id\]\?\.price\)\) \{/, 'a seed writes only a missing coin with a finite price');
});

test('P5. the backup poll raises it on both failures: a body that is not a list, and a thrown request', () => {
  one(/if \(!Array\.isArray\(data\)\) \{ (setStore\(s => \(\{ \.\.\.s, pricesFailed: true \}\)\)); return; \}/g, 'restPoll bad body');
  one(/\} catch \{ (setStore\(s => \(\{ \.\.\.s, pricesFailed: true \}\)\)); \}/g, 'restPoll thrown');
  assert.equal([...SRC.matchAll(/pricesFailed: true/g)].length, 2, 'a third place raises the flag: add its case here');
});
