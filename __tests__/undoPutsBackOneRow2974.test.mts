/* QA: PR #2974 (Undo for deletes): an Undo puts back ONLY the deleted row at its old place; what was added or changed during the Undo window survives. putBack run for real; U5 pins that every delete route uses it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { putBack } from '../lib/undoRestore.ts';
import { appPath } from './_appPath.mts';

const row = (id: string) => ({ id });
const ids = (l: { id: string }[]) => l.map((x) => x.id).join(',');
const idOf = (x: { id: string }) => x.id;

test('U1. the deleted row goes back at its old place, in the middle, the start and the end', () => {
  assert.equal(ids(putBack([row('a'), row('c')], row('b'), 1, idOf)), 'a,b,c');
  assert.equal(ids(putBack([row('b'), row('c')], row('a'), 0, idOf)), 'a,b,c');
  assert.equal(ids(putBack([row('a'), row('b')], row('c'), 2, idOf)), 'a,b,c');
});

test('U2. a row added during the Undo window survives the Undo (the bug a whole-list snapshot has)', () => {
  const afterDelete = [row('a'), row('c'), row('NEW')];   // b was deleted, NEW was added while the Undo showed
  assert.equal(ids(putBack(afterDelete, row('b'), 1, idOf)), 'a,b,c,NEW');
});

test('U3. Undo twice or after a reload does not double the row; an index past the end or below zero is clamped; the list is never mutated', () => {
  const l = [row('a'), row('b')];
  assert.equal(ids(putBack(l, row('b'), 1, idOf)), 'a,b');
  assert.equal(ids(putBack(l, row('z'), 99, idOf)), 'a,b,z');
  assert.equal(ids(putBack(l, row('z'), -5, idOf)), 'z,a,b');
  assert.equal(ids(putBack([row('a'), row('b'), row('c')], row('z'), -1, idOf)), 'z,a,b,c');   // a negative index is not counted from the end
  assert.equal(ids(l), 'a,b');
});

test('U4. putBack is not a snapshot restore: it keeps what is in the list now', () => {
  const now = [row('x')];
  const out = putBack(now, row('y'), 0, idOf);
  assert.ok(out.includes(now[0]), 'the current row was replaced');
  assert.notEqual(out, now, 'the same array was returned');
});

const SRC = (rel: string) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
test('U5. every delete with an Undo puts its one row back with putBack, never the snapshot list', () => {
  const want: Array<[string, RegExp]> = [
    [appPath('app/alerts/page.tsx'), /setPriceAlerts\(prev => putBack\(prev, item, index, a => a\.id\)\)/],
    /* RE-ANCHORED for the integration #3284: the Journal saves rules and theses through the account-notes helpers, so the one row goes back into the CURRENT list (not a snapshot) and that list is saved */
    ['components/TradeJournal.tsx', /persistRules\(putBack\(currentRules\(\), item, index, r => r\.id\)\)/],
    ['components/TradeJournal.tsx', /saveTheses\(putBack\(currentTheses\(\), item, index, th => th\.id\)\)/],
    ['components/GrokChat.tsx', /setConvos\(prev => putBack\(prev, item, index, c => c\.id\)\)/],
    ['components/HypothesisTracker.tsx', /putBack\(now\.data, item, index, e => e\.id\)/],
  ];
  for (const [file, re] of want) assert.match(SRC(file), re, file + ' does not use putBack for its Undo');
});
