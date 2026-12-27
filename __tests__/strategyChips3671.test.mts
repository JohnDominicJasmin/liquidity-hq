/* QA, #3671 row 243 (the chips a strategy switched on go off with it). Pure cells on lib/strategyChips.ts; the steps are the ones of the PR's "How to test" (2 to 8). The page itself (picking, reload, the settings write) is a browser cell after the release.
 *   C1  Pro, Bollinger off before (step 2): picking the squeeze strategy adds it; switching away takes exactly it off; the customer's other chips stay
 *   C2  Pro, Bollinger on before (step 3): nothing is recorded as the strategy's; switching away leaves it on
 *   C3  Free, MACD on (step 4): Bollinger replaces MACD; switching away or to Custom gives MACD back and takes Bollinger off
 *   C4  a chip touched while the strategy is picked becomes the customer's (step 5), Pro and Free; "no change" changes nothing
 *   C5  Free, no chip on (step 6): the strategy's chip goes off again and nothing is on afterwards
 *   C6  reload in the middle (step 7): the record survives a JSON round trip and gives the same result
 *   C7  readStrategyChips: null for anything but two string lists; an empty record is no record
 *   C8  edge cases: a strategy with several chips on Free keeps one; a chip the customer already has is never "added"; ownChips never duplicates
 * "Let the read choose" (step 8) clears every chip: it does not use this module (browser cell). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ownChips, pickStrategyChips, touchChips, readStrategyChips } from '../lib/strategyChips.ts';

const BB = 'bollinger';

test('C1. Pro, Bollinger off before: it is added with the strategy and goes off when the strategy changes; the other chips stay', () => {
  const own = ['macd', 'rsi'];
  const p = pickStrategyChips(own, [BB], false); assert.deepEqual(p.selection, ['macd', 'rsi', BB]); assert.deepEqual(p.rec, { added: [BB], replaced: [] });
  assert.deepEqual(ownChips(p.selection, p.rec), ['macd', 'rsi'], 'switching to another strategy or Custom: exactly the strategy\'s chip goes');
});

test('C2. Pro, Bollinger on before: nothing is recorded; switching away leaves it on', () => {
  const own = ['macd', BB]; const p = pickStrategyChips(own, [BB], false); assert.deepEqual(p.selection, own); assert.equal(p.rec, null, 'a chip the customer already had is never the strategy\'s');
  assert.deepEqual(ownChips(p.selection, p.rec), own);
});

test('C3. Free, MACD on: Bollinger replaces MACD; switching away gives MACD back and takes Bollinger off', () => {
  const p = pickStrategyChips(['macd'], [BB], true); assert.deepEqual(p.selection, [BB], 'a Free account keeps one chip'); assert.deepEqual(p.rec, { added: [BB], replaced: ['macd'] });
  assert.deepEqual(ownChips(p.selection, p.rec), ['macd'], 'MACD is back, Bollinger is off');
});

test('C4. a chip touched while the strategy is picked becomes the customer\'s: Pro keeps Bollinger; Free keeps the tapped chip and MACD does not come back', () => {
  const pro = pickStrategyChips(['macd'], [BB], false);
  const afterOff = touchChips(pro.rec, [...pro.selection], ['macd']);                      // Bollinger turned off by hand
  assert.equal(afterOff, null, 'it left `added`: nothing is the strategy\'s any more');
  const afterOn = touchChips(afterOff, ['macd'], ['macd', BB]); assert.equal(afterOn, null); assert.deepEqual(ownChips(['macd', BB], afterOn), ['macd', BB], 'Pro: Bollinger stays after the switch');
  const proTouchOther = touchChips(pro.rec, [...pro.selection], [...pro.selection, 'rsi']); assert.deepEqual(proTouchOther, { added: [BB], replaced: [] }, 'touching a different chip does not make Bollinger the customer\'s'); assert.deepEqual(ownChips([...pro.selection, 'rsi'], proTouchOther), ['macd', 'rsi'], 'rsi is theirs, Bollinger still goes');
  const free = pickStrategyChips(['macd'], [BB], true); const freeTap = touchChips(free.rec, [BB], ['rsi']);
  assert.equal(freeTap, null, 'Free: the new chip is their choice, `replaced` is dropped'); assert.deepEqual(ownChips(['rsi'], freeTap), ['rsi'], 'MACD does not come back');
  assert.equal(touchChips(pro.rec, ['macd', BB], ['macd', BB]), pro.rec, 'no change: the record is untouched'); assert.equal(touchChips(null, ['a'], ['b']), null);
});

test('C5. Free, no chip on: the strategy\'s chip goes off again and nothing is on afterwards', () => {
  const p = pickStrategyChips([], [BB], true); assert.deepEqual(p.selection, [BB]); assert.deepEqual(p.rec, { added: [BB], replaced: [] });
  assert.deepEqual(ownChips(p.selection, p.rec), []);
});

test('C6. reload in the middle: the record survives a JSON round trip (as the settings row stores it) and gives the same answer', () => {
  for (const [own, oneChip] of [[['macd'], false], [['macd'], true], [[], true]] as const) {
    const p = pickStrategyChips(own, [BB], oneChip); const back = readStrategyChips(JSON.parse(JSON.stringify(p.rec)));
    assert.deepEqual(back, p.rec); assert.deepEqual(ownChips(p.selection, back), ownChips(p.selection, p.rec));
  }
});

test('C7. a saved value is read defensively: anything but { added: string[], replaced: string[] } is no record; an empty record is no record', () => {
  for (const bad of [undefined, null, 0, 1, 'x', true, [], ['a'], {}, { added: ['a'] }, { replaced: ['a'] }, { added: 'a', replaced: [] }, { added: [1], replaced: [] }, { added: ['a'], replaced: [null] }, { added: [{}], replaced: [] }, { added: [], replaced: [] }])
    assert.equal(readStrategyChips(bad), null, JSON.stringify(bad));
  assert.deepEqual(readStrategyChips({ added: ['a'], replaced: [] }), { added: ['a'], replaced: [] }); assert.deepEqual(readStrategyChips({ added: [], replaced: ['b'] }), { added: [], replaced: ['b'] }); assert.deepEqual(readStrategyChips({ added: ['a'], replaced: ['b'], extra: 1 }), { added: ['a'], replaced: ['b'] }, 'an extra key is dropped');
});

test('C8. edge cases: a strategy with two chips on Free keeps one; a chip already on is never "added"; ownChips never duplicates', () => {
  const two = pickStrategyChips(['macd'], [BB, 'vwap'], true); assert.deepEqual(two.selection, [BB]); assert.deepEqual(two.rec, { added: [BB], replaced: ['macd'] });
  const some = pickStrategyChips(['vwap'], [BB, 'vwap'], false); assert.deepEqual(some.selection, ['vwap', BB]); assert.deepEqual(some.rec, { added: [BB], replaced: [] }, 'vwap was the customer\'s');
  assert.deepEqual(ownChips(['macd'], { added: [], replaced: ['macd'] }), ['macd'], 'a replaced chip that is already on is not added twice');
  assert.deepEqual(ownChips([BB], { added: [BB], replaced: ['macd', 'macd'] }), ['macd'], 'a duplicated replaced entry comes back once');
  assert.deepEqual(ownChips(['a', 'b'], null), ['a', 'b'], 'no record: the selection as it is');
});
