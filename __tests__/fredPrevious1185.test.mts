/* QA (30 Dec): batch item E (#3736), the events table fills Previous from FRED: lib/econActual.ts fredPrevious, run for real on hand-made rows.
 *   E1  a release that has happened: the period directly before the one it reports, in the same unit as its Actual (CPI +0.5% against an Actual of +1.0%, payrolls +150K, GDP +2.1%)
 *   E2  the exact period is missing: undefined, never the nearest row
 *   E3  a coming release: the last number FRED has published
 *   E4  FOMC: the rate in effect before the decision (the last row dated on or before its day); the Actual is the row after it; before FRED holds one, no Actual but a Previous
 *   E5  an unknown type or no rows: undefined
 * WHAT IT CANNOT PROVE: the table on screen (the news browser cells), the route's wiring (calendarPublicGroupC). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { fredActual, fredPrevious } from '../lib/econActual.ts';

const U = (y: number, m: number, d = 1, h = 0, mi = 0) => Date.UTC(y, m - 1, d, h, mi);
const CPI: [number, number][] = [[U(2026, 9), 300], [U(2026, 10), 301.5], [U(2026, 11), 304.5]];
const NFP: [number, number][] = [[U(2026, 9), 158000], [U(2026, 10), 158150], [U(2026, 11), 158400]];
const GDP: [number, number][] = [[U(2026, 1), 1.4], [U(2026, 4), 2.1], [U(2026, 7), 3.0]];

test('E1. a release that has happened: the period before the one it reports, in the Actual\'s own unit', () => {
  const dec10 = U(2026, 12, 10, 13, 30), now = U(2026, 12, 20);
  assert.equal(fredActual(CPI, dec10, 'CPI', now), '+1.0%', 'CONTROL: the Actual is November\'s change');
  assert.equal(fredPrevious(CPI, dec10, 'CPI', now), '+0.5%', 'CPI Previous is October\'s change (+0.5%), not November\'s');
  const dec5 = U(2026, 12, 5, 13, 30);
  assert.equal(fredActual(NFP, dec5, 'NFP', now), '+250K'); assert.equal(fredPrevious(NFP, dec5, 'NFP', now), '+150K');
  const oct29 = U(2026, 10, 29, 12, 30);
  assert.equal(fredActual(GDP, oct29, 'GDP', U(2026, 11, 5)), '+3.0%'); assert.equal(fredPrevious(GDP, oct29, 'GDP', U(2026, 11, 5)), '+2.1%', 'GDP Previous is the quarter before (Q2)');
});

test('E2. the exact period before is missing: no number, never the nearest row', () => {
  const noOct: [number, number][] = [[U(2026, 9), 300], [U(2026, 11), 304.5]];
  assert.equal(fredPrevious(noOct, U(2026, 12, 10, 13, 30), 'CPI', U(2026, 12, 20)), undefined);
  const noQ2: [number, number][] = [[U(2026, 1), 1.4], [U(2026, 7), 3.0]];
  assert.equal(fredPrevious(noQ2, U(2026, 10, 29, 12, 30), 'GDP', U(2026, 11, 5)), undefined);
  assert.equal(fredPrevious([[U(2026, 10), 301.5]], U(2026, 12, 10, 13, 30), 'CPI', U(2026, 12, 20)), undefined, 'CONTROL: a monthly change with no row before it has no number');
});

test('E3. a coming release: the last number FRED has published', () => {
  const dec10 = U(2026, 12, 10, 13, 30), before = U(2026, 12, 5);
  assert.equal(fredPrevious(CPI, dec10, 'CPI', before), '+1.0%');
  assert.equal(fredActual(CPI, dec10, 'CPI', before), undefined, 'CONTROL: the Actual of a coming release stays empty');
  assert.equal(fredPrevious(NFP, U(2026, 12, 5, 13, 30), 'NFP', U(2026, 12, 1)), '+250K');
});

test('E4. FOMC: the rate in effect before the decision; the Actual is the row after it', () => {
  const rows: [number, number][] = [[U(2026, 12, 8), 4.5], [U(2026, 12, 10), 4.5], [U(2026, 12, 11), 4.25]];
  const decision = U(2026, 12, 10, 19, 0), after = U(2026, 12, 11, 12, 0);
  assert.equal(fredActual(rows, decision, 'FOMC', after), '4.25%'); assert.equal(fredPrevious(rows, decision, 'FOMC', after), '4.50%');
  const noNew = rows.slice(0, 2);
  assert.equal(fredActual(noNew, decision, 'FOMC', after), undefined, 'CONTROL: FRED holds no new row yet: no Actual'); assert.equal(fredPrevious(noNew, decision, 'FOMC', after), '4.50%', 'but the Previous is known');
  assert.equal(fredPrevious(rows, U(2026, 12, 1, 19, 0), 'FOMC', after), undefined, 'a decision before the first row: no Previous');
});

test('E5. an unknown type, or no rows: no number', () => {
  assert.equal(fredPrevious(CPI, U(2026, 12, 10), 'XYZ', U(2026, 12, 20)), undefined);
  assert.equal(fredPrevious([], U(2026, 12, 10), 'CPI', U(2026, 12, 20)), undefined);
});
