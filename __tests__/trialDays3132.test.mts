/* QA: PR #3132, a new 14-day trial read "15 days left" when the browser clock ran a little behind. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { trialDaysLeft, CLOCK_ROOM_MS } from '../lib/trialDays.ts';

const DAY = 86_400_000;
test('T1. day 0 reads 14 even with a clock up to ten minutes behind; the last day is never 0 while time is left', () => {
  assert.equal(CLOCK_ROOM_MS, 10 * 60 * 1000);
  for (const behind of [0, 5_000, 10 * 60 * 1000]) assert.equal(trialDaysLeft(14 * DAY + behind), 14, String(behind));
  assert.equal(trialDaysLeft(13 * DAY + CLOCK_ROOM_MS + 1), 14);
  assert.equal(trialDaysLeft(13 * DAY), 13);
  for (const little of [1, 60_000, CLOCK_ROOM_MS]) assert.equal(trialDaysLeft(little), 1, String(little));
  for (const over of [0, -1, NaN]) assert.equal(trialDaysLeft(over), 0, String(over));
});
