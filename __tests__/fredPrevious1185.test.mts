/* QA (30 Dec): batch item E (#3736), the events table fills Previous from FRED: lib/econActual.ts fredPrevious, run for real on hand-made rows.
 *   E1  a release that has happened: the period directly before the one it reports, in the same unit as its Actual (CPI +0.5% against an Actual of +1.0%, payrolls +150K, GDP +2.1%)
 *   E2  the exact period is missing: undefined, never the nearest row
 *   E3  a coming release: the month before the one it reports (re-anchored 31 Dec, #3770)   E3b Jan/Feb/Mar rows   E3c a late actual   E3d FOMC next meeting only   E3e GDP advance estimates only   E3f the route's nextOfType
 *   E4  FOMC: the rate in effect before the decision (the last row dated on or before its day); the Actual is the row after it; before FRED holds one, no Actual but a Previous
 *   E5  an unknown type or no rows: undefined
 * WHAT IT CANNOT PROVE: the table on screen (the news browser cells), the route's wiring (calendarPublicGroupC). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { fredActual, fredPrevious } from '../lib/econActual.ts';
const stripTypes = (nodeModule as unknown as { stripTypeScriptTypes: (source: string) => string }).stripTypeScriptTypes;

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

/* RE-ANCHORED (#3770, QA 31 Dec: the January, February and March NFP rows all showed the same -6K). A coming release no longer takes the LAST row: its previous is the row of the period before the one it reports, or nothing. These rows already hold the reported month's own row (FRED published early), and that does not change the previous. */
test('E3. a coming release: the change of the month before the one it reports (the reported month\'s own row, if FRED holds it, does not change that)', () => {
  const dec10 = U(2026, 12, 10, 13, 30), before = U(2026, 12, 5);
  assert.equal(fredPrevious(CPI, dec10, 'CPI', before), '+0.5%', 'CPI Dec 10 reports November: its previous is October\'s change (+0.5%), not the last row (+1.0%)');
  assert.equal(fredActual(CPI, dec10, 'CPI', before), undefined, 'CONTROL: the Actual of a coming release stays empty');
  assert.equal(fredPrevious(NFP, U(2026, 12, 5, 13, 30), 'NFP', U(2026, 12, 1)), '+150K', 'NFP Dec 5: October\'s change');
});
test('E3b. the NFP rows of January, February and March: the first shows a number, the later ones a dash (QA 31 Dec: all three showed -6K)', () => {
  const rows: [number, number][] = [[U(2026, 9), 158000], [U(2026, 10), 158150], [U(2026, 11), 158400]];   /* published to November (the Dec 5 release) */
  const now = U(2026, 12, 20);
  assert.equal(fredPrevious(rows, U(2027, 1, 8, 13, 30), 'NFP', now), '+250K', 'January reports December: its previous is November\'s change, which FRED holds');
  assert.equal(fredPrevious(rows, U(2027, 2, 5, 13, 30), 'NFP', now), undefined, 'February reports January: its previous is December, which nobody has yet');
  assert.equal(fredPrevious(rows, U(2027, 3, 5, 13, 30), 'NFP', now), undefined, 'March: the same');
  for (const type of ['CPI', 'PPI', 'PCE', 'RETAIL']) { const r: [number, number][] = [[U(2026, 9), 100], [U(2026, 10), 101], [U(2026, 11), 102]]; assert.notEqual(fredPrevious(r, U(2027, 1, 14, 13, 30), type, now), undefined, `${type} January`); assert.equal(fredPrevious(r, U(2027, 2, 12, 13, 30), type, now), undefined, `${type} February`); assert.equal(fredPrevious(r, U(2027, 3, 12, 13, 30), type, now), undefined, `${type} March`); }
});
test('E3c. a late actual leaves the next release of its kind without a previous', () => {
  const rows: [number, number][] = [[U(2026, 9), 158000], [U(2026, 10), 158150]];   /* November's row is not published yet */
  const now = U(2026, 12, 8);
  assert.equal(fredActual(rows, U(2026, 12, 5, 13, 30), 'NFP', now), undefined, 'CONTROL: the December 5 release has no number yet');
  assert.equal(fredPrevious(rows, U(2027, 1, 8, 13, 30), 'NFP', now), undefined, 'the January release has no previous: its previous is the number that is late');
  assert.equal(fredPrevious(rows, U(2026, 12, 5, 13, 30), 'NFP', now), '+150K', 'the late release itself keeps its own previous (October)');
});
test('E3d. FOMC: a coming meeting shows the current rate only when it is the next one; past meetings are unchanged (E4)', () => {
  const rows: [number, number][] = [[U(2026, 12, 8), 4.5], [U(2026, 12, 10), 4.5]], now = U(2026, 12, 9);
  assert.equal(fredPrevious(rows, U(2026, 12, 10, 19, 0), 'FOMC', now, true), '4.50%', 'the next meeting: the current rate');
  assert.equal(fredPrevious(rows, U(2027, 1, 28, 19, 0), 'FOMC', now, false), undefined, 'a later meeting: nothing');
  assert.equal(fredPrevious(rows, U(2027, 1, 28, 19, 0), 'FOMC', now), undefined, 'the default is not the next meeting');
});
test('E3e. GDP: a previous only for the advance estimate (UTC month January, April, July, October); the second and third show nothing, past or coming', () => {
  const rows: [number, number][] = []; for (let y = 2025; y <= 2026; y++) for (const m of [1, 4, 7, 10]) rows.push([U(y, m), 2 + ((y * 4 + m) % 5) / 10]);
  const now = U(2026, 11, 5);
  const have = (m: number) => fredPrevious(rows, U(2026, m, 27, 12, 30), 'GDP', now) !== undefined, comingHave = (m: number) => fredPrevious(rows, U(2027, m, 27, 12, 30), 'GDP', now) !== undefined;
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((m) => have(m)), [1, 4, 7, 10], 'past releases: only January, April, July and October');
  assert.deepEqual([1, 2, 3].filter((m) => comingHave(m)), [1], 'coming 2027 rows: January is an advance estimate and its quarter before (Q3 2026) is held; February and March are never first estimates');
  assert.equal(fredPrevious(rows, U(2026, 10, 29, 12, 30), 'GDP', now), fredPrevious(rows, U(2026, 10, 29, 12, 30), 'GDP', U(2026, 10, 1)), 'past or coming the advance estimate gives the same quarter before');
  assert.equal(new Date(U(2026, 4, 30)).getUTCMonth() % 3, 0, 'CONTROL: the rule is the UTC month, April is 3 % 3 = 0 (month index)');
});
test('E3f. the route: nextOfType is true for exactly one coming event per type, the earliest', () => {
  const route = readFileSync(new URL('../app/api/econ-calendar/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const a = route.indexOf('const nextOfType = new Map<string, number>();'); const z = route.indexOf('\n  }\n', a) + 4; assert.ok(a > 0 && z > a, 'CONTROL: the nextOfType block was not found');
  const run = (events: Array<{ type: string; isoDate: string }>, now: Date) => new Function('events', 'now', `${stripTypes(route.slice(a, z))}\nreturn nextOfType;`)(events, now) as Map<string, number>;
  const now = new Date(Date.UTC(2026, 11, 20));
  const ev = [{ type: 'NFP', isoDate: '2026-12-05T13:30:00Z' }, { type: 'NFP', isoDate: '2027-02-05T13:30:00Z' }, { type: 'NFP', isoDate: '2027-01-08T13:30:00Z' }, { type: 'FOMC', isoDate: '2027-01-28T19:00:00Z' }, { type: 'FOMC', isoDate: '2026-12-30T19:00:00Z' }, { type: 'CPI', isoDate: '2026-12-10T13:30:00Z' }];
  const m = run(ev, now); assert.equal(m.get('NFP'), Date.parse('2027-01-08T13:30:00Z'), 'NFP: the earliest COMING one (the Dec 5 release is past)'); assert.equal(m.get('FOMC'), Date.parse('2026-12-30T19:00:00Z')); assert.equal(m.has('CPI'), false, 'a type with nothing coming has no next');
  assert.equal(m.size, 2); assert.match(route, /nextOfType\.get\(e\.type\) === ts\)/, 'the route does not pass nextOfType to fredPrevious');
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
