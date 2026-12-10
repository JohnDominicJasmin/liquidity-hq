/* QA: #3188, the windows named after a market follow that market's daylight saving. The REAL getCurrentWindow (lib/session.ts), no network, instants chosen from the PR's worked examples and
 * from the weeks where the US and the UK are on DIFFERENT time (2027-03-14 to 03-28 and 2027-10-31 to 11-07).
 *   D1  winter (Wed 2026-12-09): Pre-NY 13:00-14:30, NY Session 14:30-19:00, Prime 19:00-22:00, London Open 08:00-11:00 (UTC); each edge paired with the instant before it
 *   D2  summer (Wed 2026-07-08): each window one hour earlier (London 07:00-10:00, Pre-NY 12:00-13:30, NY Session 13:30-18:00, Prime 18:00-21:00)
 *   D3  the split weeks: US summer with UK winter, and the reverse, each market on its own clock
 *   D4  the Monday evening window is fixed UTC (it belongs to no market): Mon 2026-12-14 14:45 is Monday evening, 15:00 is NY Session
 * Each case pairs an instant inside a window with the one just outside it, so a window that was moved the wrong way, or not moved at all, is red. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { getCurrentWindow } from '../lib/session.ts';

const at = (iso: string) => getCurrentWindow(new Date(iso))?.name ?? null;
const table = (rows: Array<[string, string | null]>) => { for (const [iso, want] of rows) assert.equal(at(iso), want, `${iso}: expected ${want}, got ${at(iso)}`); };

test('D1. winter: New York is UTC-5, London UTC+0', () => {
  table([
    ['2026-12-09T07:59:00Z', null], ['2026-12-09T08:00:00Z', 'London Open'], ['2026-12-09T10:59:00Z', 'London Open'], ['2026-12-09T11:00:00Z', null],
    ['2026-12-09T12:59:00Z', null], ['2026-12-09T13:00:00Z', 'Pre-NY'], ['2026-12-09T13:45:00Z', 'Pre-NY'], ['2026-12-09T14:29:00Z', 'Pre-NY'],
    ['2026-12-09T14:30:00Z', 'NY Session'], ['2026-12-09T18:59:00Z', 'NY Session'], ['2026-12-09T19:00:00Z', 'Prime'], ['2026-12-09T21:59:00Z', 'Prime'], ['2026-12-09T22:00:00Z', null],
  ]);
});

test('D2. summer: both markets an hour earlier in UTC', () => {
  table([
    ['2026-07-08T06:59:00Z', null], ['2026-07-08T07:00:00Z', 'London Open'], ['2026-07-08T09:59:00Z', 'London Open'], ['2026-07-08T10:00:00Z', null],
    ['2026-07-08T11:59:00Z', null], ['2026-07-08T12:00:00Z', 'Pre-NY'], ['2026-07-08T13:15:00Z', 'Pre-NY'], ['2026-07-08T13:29:00Z', 'Pre-NY'],
    ['2026-07-08T13:30:00Z', 'NY Session'], ['2026-07-08T17:59:00Z', 'NY Session'], ['2026-07-08T18:00:00Z', 'Prime'], ['2026-07-08T20:59:00Z', 'Prime'], ['2026-07-08T21:00:00Z', null],
  ]);
});

test('D3. the split weeks: each market follows its own daylight saving, not the other\'s', () => {
  table([
    /* 2027-03-09 both on winter: NY Session opens 14:30, London 08:00 */
    ['2027-03-09T14:15:00Z', 'Pre-NY'], ['2027-03-09T14:30:00Z', 'NY Session'],
    /* 2027-03-16 and 03-23: the US is on summer time (since 03-14), the UK still on winter (until 03-28): NY Session at 13:30, London Open still at 08:00 */
    ['2027-03-16T13:15:00Z', 'Pre-NY'], ['2027-03-16T13:30:00Z', 'NY Session'], ['2027-03-23T07:30:00Z', null], ['2027-03-23T08:00:00Z', 'London Open'], ['2027-03-23T13:30:00Z', 'NY Session'],
    /* 2027-03-30: the UK is on summer time too: London Open at 07:00 */
    ['2027-03-30T06:59:00Z', null], ['2027-03-30T07:00:00Z', 'London Open'],
    /* 2027-10-27: UK summer (until 10-31), US summer (until 11-07): both early; 2027-11-03: the UK is on winter, the US still on summer: NY Session still opens 13:30 */
    ['2027-11-03T13:30:00Z', 'NY Session'], ['2027-11-03T14:30:00Z', 'NY Session'],
    /* 2027-11-10: both on winter: NY Session at 14:30, Pre-NY before it */
    ['2027-11-10T13:30:00Z', 'Pre-NY'], ['2027-11-10T14:30:00Z', 'NY Session'],
  ]);
});

test('D4. the Monday evening window stays fixed in UTC', () => {
  table([['2026-12-14T14:45:00Z', 'Mon Evening'], ['2026-12-14T15:00:00Z', 'NY Session']]);
});
