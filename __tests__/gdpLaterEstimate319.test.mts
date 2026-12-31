/* QA (1 Jan): a GDP second or third estimate shows no "actual" on its release day (#3778, row 319). lib/econActual.ts fredActual and referencePeriodStart are imported and run for real, on hand-made rows and fixed clocks.
 *   L1  a later estimate (the event's UTC month is not January, April, July or October): undefined for the whole UTC day of the event, the quarter's row from the first millisecond of the next UTC day; the boundary is exact (23:59:59.999 / 00:00:00.000), and it follows the event's UTC date (an event at 23:30 UTC waits 30 minutes, one at 00:30 UTC waits 23.5 hours)
 *   L2  the rule holds for every later-estimate month (Feb, Mar, May, Jun, Aug, Sep, Nov, Dec), the month end and the year end (Dec 31 to Jan 1, Feb 28 to Mar 1)
 *   L3  advance estimates (January, April, July, October) are unchanged: the row is read on the release day, formatted as before; before the event there is still nothing
 *   L4  after the wait, a missing quarter row still gives nothing; other event types keep their own rules (a monthly release is read on its day)
 * WHAT IT CANNOT PROVE: the events table on screen (the news browser cells) and the route's wiring (calendarPublicGroupC). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { fredActual, referencePeriodStart } from '../lib/econActual.ts';

const U = (y: number, m: number, d = 1, h = 0, mi = 0, s = 0, ms = 0) => Date.UTC(y, m - 1, d, h, mi, s, ms);
const row = (eventTs: number, value: number): [number, number] => [referencePeriodStart('quarter', eventTs) as number, value];

test('gdpLaterEstimate319 L1. a later estimate: nothing all UTC day, the quarter\'s row from the next UTC midnight (exact boundary), by the event\'s UTC date', () => {
  const event = U(2026, 11, 25, 13, 30);   /* second estimate of the third quarter */
  const rows: [number, number][] = [[U(2026, 4), 2.1], [U(2026, 7), 3.0]];
  assert.equal(referencePeriodStart('quarter', event), U(2026, 7), 'CONTROL: November reports the third quarter, the row is there');
  assert.equal(fredActual(rows, event, 'GDP', U(2026, 11, 25, 12, 0)), undefined, 'before the event');
  assert.equal(fredActual(rows, event, 'GDP', event), undefined, 'at the event');
  assert.equal(fredActual(rows, event, 'GDP', U(2026, 11, 25, 14, 30)), undefined, 'an hour after: the row is the earlier estimate');
  assert.equal(fredActual(rows, event, 'GDP', U(2026, 11, 25, 23, 59, 59, 999)), undefined, 'the last millisecond of the UTC day');
  assert.equal(fredActual(rows, event, 'GDP', U(2026, 11, 26)), '+3.0%', 'the first millisecond of the next UTC day');
  assert.equal(fredActual(rows, event, 'GDP', U(2026, 11, 28, 9, 0)), '+3.0%', 'and after');
  const late = U(2026, 11, 25, 23, 30);
  assert.equal(fredActual(rows, late, 'GDP', U(2026, 11, 25, 23, 59)), undefined, '30 minutes before the next UTC midnight'); assert.equal(fredActual(rows, late, 'GDP', U(2026, 11, 26, 0, 0)), '+3.0%', 'an event at 23:30 UTC waits 30 minutes');
  const early = U(2026, 11, 25, 0, 30);
  assert.equal(fredActual(rows, early, 'GDP', U(2026, 11, 25, 23, 59)), undefined, 'an event at 00:30 UTC waits the whole day'); assert.equal(fredActual(rows, early, 'GDP', U(2026, 11, 26)), '+3.0%');
  const neg: [number, number][] = [[U(2026, 7), -0.5]]; assert.equal(fredActual(neg, event, 'GDP', U(2026, 11, 27)), '-0.5%', 'a negative quarter keeps its sign');
});

test('gdpLaterEstimate319 L2. every later-estimate month, the month end and the year end', () => {
  for (const m of [2, 3, 5, 6, 8, 9, 11, 12]) {
    const event = U(2027, m, 20, 13, 30); const rows: [number, number][] = [row(event, 1.8)];
    assert.equal(new Date(event).getUTCMonth() % 3 !== 0, true, `CONTROL: month ${m} is a later estimate`);
    assert.equal(fredActual(rows, event, 'GDP', U(2027, m, 20, 20, 0)), undefined, `month ${m}: the release day`);
    assert.equal(fredActual(rows, event, 'GDP', U(2027, m, 21)), '+1.8%', `month ${m}: the next day`);
  }
  const dec31 = U(2026, 12, 31, 13, 30); const q3: [number, number][] = [[U(2026, 7), 2.2]];
  assert.equal(fredActual(q3, dec31, 'GDP', U(2026, 12, 31, 23, 59)), undefined, 'year end, the same day'); assert.equal(fredActual(q3, dec31, 'GDP', U(2027, 1, 1)), '+2.2%', 'Jan 1 follows Dec 31');
  const feb28 = U(2027, 2, 28, 13, 30); const q4: [number, number][] = [[U(2026, 10), 0.9]];
  assert.equal(fredActual(q4, feb28, 'GDP', U(2027, 2, 28, 23, 59)), undefined, 'a non-leap February end, the same day'); assert.equal(fredActual(q4, feb28, 'GDP', U(2027, 3, 1)), '+0.9%', 'Mar 1 follows Feb 28');
});

test('gdpLaterEstimate319 L3. the advance estimates are unchanged: read on the release day, nothing before the event', () => {
  for (const m of [1, 4, 7, 10]) {
    const event = U(2027, m, 29, 12, 30); const rows: [number, number][] = [row(event, 2.4)];
    assert.equal(new Date(event).getUTCMonth() % 3, 0, `CONTROL: month ${m} is an advance estimate`);
    assert.equal(fredActual(rows, event, 'GDP', U(2027, m, 29, 12, 31)), '+2.4%', `month ${m}: the row is read a minute after the release`);
    assert.equal(fredActual(rows, event, 'GDP', event), '+2.4%', `month ${m}: at the release`);
    assert.equal(fredActual(rows, event, 'GDP', U(2027, m, 29, 12, 0)), undefined, `month ${m}: before the release there is nothing`);
  }
});

test('gdpLaterEstimate319 L4. after the wait a missing quarter row still gives nothing; a monthly release is still read on its day', () => {
  const event = U(2026, 11, 25, 13, 30);
  assert.equal(fredActual([[U(2026, 4), 2.1]], event, 'GDP', U(2026, 11, 27)), undefined, 'the quarter\'s row is missing');
  assert.equal(fredActual([], event, 'GDP', U(2026, 11, 27)), undefined, 'no rows');
  const cpi: [number, number][] = [[U(2026, 9), 300], [U(2026, 10), 301.5], [U(2026, 11), 304.5]];
  assert.equal(fredActual(cpi, U(2026, 12, 10, 13, 30), 'CPI', U(2026, 12, 10, 14, 30)), '+1.0%', 'a monthly release is read on its own day');
});
