/* #3595 R1 to R4 (PM's review): WHEN A CALCULATOR BOX TAKES THE COIN'S LIVE PRICE. Expectations are PM's rules, written as literals; the REAL lib/liveFill.ts runs on a stand-in of sessionStorage (what lib/useKeptChoice.ts reads and writes).
 *   R1  a coin with no price yet is not marked as filled; the call that follows with a price fills
 *   R2  an empty box, or one that still holds exactly what the app wrote, takes the live price (a stale price never stays under a live coin)
 *   R3  a box the person typed in keeps its text, unless the coin changed by hand on this page; the position sizer (otherCoinIsChange = false) keeps an entry that came with its address
 *   R4  what the app filled for BTC is replaced by ETH's price when the coin changed while the calculator was closed, for the calculators that keep their text (otherCoinIsChange true); an untouched box is refilled for any coin, also in the sizer
 * Each cell was made red by a planted defect in lib/liveFill.ts before its green was trusted (see the PR comment). */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map<string, string>();
(globalThis as unknown as { sessionStorage: Storage }).sessionStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null), setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); }, clear: () => store.clear(),
  key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; },
} as unknown as Storage;
Object.defineProperty(globalThis.sessionStorage, 'length', { get: () => store.size });
const { liveFill } = await import('../lib/liveFill.ts');
const rec = (key: string) => { const raw = store.get('lhq_kept_' + key); return raw ? JSON.parse(raw) as { c: string; v: string } : null; };
beforeEach(() => store.clear());

test('R1. a coin with no price yet fills nothing and writes no record; the next call with a price fills', () => {
  assert.equal(liveFill('calc_pnl_fill', 'eth', null, '', false), null); assert.equal(liveFill('calc_pnl_fill', 'eth', '', '', false), null);
  assert.equal(rec('calc_pnl_fill'), null, 'a record was written for a coin with no price: it would count as filled');
  assert.equal(liveFill('calc_pnl_fill', 'eth', '3000', '', false), '3000'); assert.deepEqual(rec('calc_pnl_fill'), { c: 'eth', v: '3000' });
});
test('R1b. no coin at all fills nothing', () => { assert.equal(liveFill('k', '', '100', '', false), null); });
test('R2. an empty box takes the live price and records what it wrote and for which coin', () => {
  assert.equal(liveFill('calc_rr_fill', 'btc', '60000', '', false), '60000'); assert.deepEqual(rec('calc_rr_fill'), { c: 'btc', v: '60000' });
});
test('R2b. a box that still holds exactly what the app wrote is refilled when the price moves (same coin)', () => {
  liveFill('calc_rr_fill', 'btc', '60000', '', false);
  assert.equal(liveFill('calc_rr_fill', 'btc', '60100', '60000', false), '60100'); assert.deepEqual(rec('calc_rr_fill'), { c: 'btc', v: '60100' });
});
test('R3. a box the person typed in keeps its text when nothing but the price moved', () => {
  liveFill('calc_rr_fill', 'btc', '60000', '', false);
  assert.equal(liveFill('calc_rr_fill', 'btc', '60100', '59500', false), null, 'a typed entry was overwritten by the live price'); assert.deepEqual(rec('calc_rr_fill'), { c: 'btc', v: '60000' }, 'the record changed although nothing was filled');
});
test('R3b. a coin changed by hand on this page refills even a typed box', () => {
  liveFill('calc_rr_fill', 'btc', '60000', '', false);
  assert.equal(liveFill('calc_rr_fill', 'eth', '3000', '59500', true), '3000');
});
test('R3c. a coin picked by hand on this page refills a typed box even when the record is for the same coin (the by-hand flag is its own reason, not only a different record)', () => {
  liveFill('calc_rr_fill', 'btc', '60000', '', false);
  assert.equal(liveFill('calc_rr_fill', 'btc', '60100', '59500', true), '60100');
});
test('R4. filled for BTC and untouched, the coin is ETH when the calculator opens again: ETH\'s price, never BTC\'s', () => {
  liveFill('calc_pnl_fill', 'btc', '60000', '', false);
  assert.equal(liveFill('calc_pnl_fill', 'eth', '3000', '60000', false), '3000', 'another coin\'s price stayed under this coin'); assert.deepEqual(rec('calc_pnl_fill'), { c: 'eth', v: '3000' });
});
test('R4b. a record made for another coin means the coin changed while the calculator was closed: a TYPED box is refilled too (calculators that keep their text)', () => {
  liveFill('calc_pnl_fill', 'btc', '60000', '', false);
  assert.equal(liveFill('calc_pnl_fill', 'eth', '3000', '123', false), '3000');
});
test('R4c. the position sizer (otherCoinIsChange false) keeps an entry typed or shared in its address, even when its record is for another coin', () => {
  liveFill('calc_ps_fill', 'btc', '60000', '', false, false);
  assert.equal(liveFill('calc_ps_fill', 'eth', '3000', '55000', false, false), null, 'the address entry was overwritten by the live price');
  assert.deepEqual(rec('calc_ps_fill'), { c: 'btc', v: '60000' });
});
test('R4d. but an UNTOUCHED sizer box is refilled for any coin', () => {
  liveFill('calc_ps_fill', 'btc', '60000', '', false, false);
  assert.equal(liveFill('calc_ps_fill', 'eth', '3000', '60000', false, false), '3000');
});
test('R4e. no record at all (first visit) and a typed box: left alone, also when the coin differs', () => {
  assert.equal(liveFill('fresh', 'eth', '3000', '777', false), null);
});
