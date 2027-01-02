import test from 'node:test';
import assert from 'node:assert/strict';
import { signalTimeText, longestSignalTime, isDayOrLongerTf } from '../lib/signalTimeText.ts';
import { gateSignal } from '../lib/signalCoinGate.ts';

/* QA, #3802 (row 373): HOW A SIGNAL'S TIME IS WRITTEN, AND WHAT A LOCKED COIN SAYS ABOUT ITS MARKS. The REAL signalTimeText, longestSignalTime and gateSignal run; the expectations are worked out here from the PR's words, not from its code:
 * on 1d, 1w and 1M a candle is a day or longer, so the time of its signal is its day with the YEAR and no clock; on a shorter timeframe it is the day and the clock, no year. The top row keeps its width with longestSignalTime, which must be at least as long as
 * either format in every language the app speaks. A locked coin draws no marks, so none can be "not shown by the stricter setting" or "hidden by the strategy choice".
 *   D1  1d, 1w, 1M: the year (2025) and no clock, in en, ko, zh, ru and the device's language          D2  1m to 4h: the clock and no year, in the same languages
 *   D3  longestSignalTime is at least as long as the clock text and the date text for every month, several days and hours, in en, ko, zh, ru
 *   D4  isDayOrLongerTf is true for exactly 1d, 1w, 1M
 *   G1  gateSignal on a locked coin (signed out, Free, trial, pending on a coin outside the lists) gives strictHidesMarks false and markersFilteredBySelection false; the input had both true (control)
 *   G2  a coin the plan may read keeps the same object, both flags as they were */
const LOCS: Array<string | undefined> = ['en', 'ko', 'zh', 'ru', undefined];
const MS = new Date(2025, 10, 1, 22, 55).getTime();   // 1 Nov 2025, 22:55 in the reader's own clock

test('D1. 1d, 1w and 1M: the day with its year, no clock, in every language', () => {
  for (const loc of LOCS) for (const tf of ['1d', '1w', '1M']) {
    const s = signalTimeText(MS, loc, tf);
    assert.ok(s.includes('2025'), `${loc ?? 'device'} ${tf}: "${s}" has no year`);
    assert.equal(s.includes(':'), false, `${loc ?? 'device'} ${tf}: "${s}" has a clock`);
  }
});
test('D2. 1m to 4h: the clock, no year, in every language', () => {
  for (const loc of LOCS) for (const tf of ['1m', '5m', '15m', '30m', '1h', '4h']) {
    const s = signalTimeText(MS, loc, tf);
    assert.ok(s.includes(':'), `${loc ?? 'device'} ${tf}: "${s}" has no clock`);
    assert.equal(s.includes('2025'), false, `${loc ?? 'device'} ${tf}: "${s}" has a year`);
  }
  assert.ok(signalTimeText(MS, 'en', null).includes(':') && signalTimeText(MS, 'en', undefined).includes(':'), 'no timeframe: the clock, as before');
});
test('D3. longestSignalTime is at least as long as both formats, whatever the month, day or hour, in every language', () => {
  for (const loc of ['en', 'ko', 'zh', 'ru'] as const) {
    const longest = longestSignalTime(loc); assert.ok(longest.length > 0, `${loc}: the longest text is empty`);
    for (let m = 0; m < 12; m++) for (const day of [1, 8, 10, 22, 28]) for (const hour of [0, 9, 11, 12, 13, 22]) {
      const at = new Date(2026, m, day, hour, 55).getTime();
      for (const tf of ['15m', '1d']) { const s = signalTimeText(at, loc, tf); assert.ok(s.length <= longest.length, `${loc} ${tf} ${m + 1}/${day} ${hour}:55: "${s}" (${s.length}) is longer than the measured "${longest}" (${longest.length})`); }
    }
  }
});
test('D4. isDayOrLongerTf is true for exactly 1d, 1w and 1M', () => {
  for (const tf of ['1d', '1w', '1M']) assert.equal(isDayOrLongerTf(tf), true, tf);
  for (const tf of ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '12h', '', null, undefined]) assert.equal(isDayOrLongerTf(tf as string), false, String(tf));
});

const SIG = { loading: false, verdict: 'BUY', phase: 'p', conditions: [], signalDir: 'long', signalTimestamp: 1, lockedMarkers: [], strictHidesMarks: true, markersFilteredBySelection: true } as never;
test('G1. a locked coin: no mark can be "not shown by the stricter setting" or "hidden by the strategy choice"', () => {
  const was = SIG as unknown as Record<string, unknown>; assert.equal(was.strictHidesMarks, true, 'CONTROL: the input has the flag set'); assert.equal(was.markersFilteredBySelection, true, 'CONTROL: the input has the flag set');
  for (const plan of ['signed_out', 'free', 'trial', 'pending'] as const) {
    const out = gateSignal(SIG, plan, 'aero') as unknown as Record<string, unknown>;
    assert.notEqual(out, was, `${plan}: the locked coin came back unchanged`);
    assert.equal(out.strictHidesMarks, false, `${plan}: a locked coin still says the stricter setting hides marks`);
    assert.equal(out.markersFilteredBySelection, false, `${plan}: a locked coin still says the strategy choice hides marks`);
  }
});
test('G2. a coin the plan may read keeps the same object and both flags', () => {
  for (const [plan, coin] of [['pro', 'aero'], ['free', 'btc'], ['trial', 'eth'], ['signed_out', 'btc']] as const) {
    const out = gateSignal(SIG, plan, coin); assert.equal(out, SIG, `${plan} ${coin}: the allowed coin's signal was replaced`);
    assert.equal((out as unknown as Record<string, unknown>).strictHidesMarks, true); assert.equal((out as unknown as Record<string, unknown>).markersFilteredBySelection, true);
  }
});
