/*
 * #3336 (DATA-1 item 21): ageWords, the words behind "Updated N s ago" on Scanner and Markets.
 * The real function, run: seconds under a minute, whole minutes under an hour, then whole hours; an age that is negative or not a number is 0 s.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ageWords } from '../lib/dataAge.ts';

test('A1. under a minute is seconds, rounded down', () => {
  assert.deepEqual(ageWords(0), { n: 0, unit: 's' });
  assert.deepEqual(ageWords(999), { n: 0, unit: 's' });
  assert.deepEqual(ageWords(12_000), { n: 12, unit: 's' });
  assert.deepEqual(ageWords(59_999), { n: 59, unit: 's' });
});

test('A2. from a minute to under an hour is whole minutes', () => {
  assert.deepEqual(ageWords(60_000), { n: 1, unit: 'm' });
  assert.deepEqual(ageWords(119_999), { n: 1, unit: 'm' });
  assert.deepEqual(ageWords(30 * 60_000), { n: 30, unit: 'm' });
  assert.deepEqual(ageWords(3_599_999), { n: 59, unit: 'm' });
});

test('A3. an hour or more is whole hours', () => {
  assert.deepEqual(ageWords(3_600_000), { n: 1, unit: 'h' });
  assert.deepEqual(ageWords(5 * 3_600_000 + 1_234), { n: 5, unit: 'h' });
  assert.deepEqual(ageWords(26 * 3_600_000), { n: 26, unit: 'h' });
});

test('A4. a negative or non-finite age reads as 0 s, never a negative or NaN', () => {
  for (const bad of [-1, -60_000, NaN, Infinity, -Infinity]) assert.deepEqual(ageWords(bad), { n: 0, unit: 's' }, `age ${bad}`);
});
