/* QA (1 Jan): the trial day count is ONE number on the plan badge, the trial banner and /upgrade (#3778, PM order: "the same number on badge, banner and /upgrade at 13.9, 1.5 and 0.5 days left").
 *   D1  trialDaysLeft (the real function): 13.9 days left reads 14, 1.5 reads 2, 0.5 reads 1; a trial that has just begun reads 14 even with a clock ten minutes behind; the last day is never 0 while time is left; no time or a bad value reads 0
 *   D2  the three screens take their count from that one function and from nothing else (no Math.floor / Math.round / Math.ceil of day arithmetic beside it)
 * WHAT IT CANNOT PROVE: the rendering (the pictures do). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { trialDaysLeft, CLOCK_ROOM_MS } from '../lib/trialDays.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const DAY = 86_400_000;

test('trialDaysSame3778 D1. trialDaysLeft: 13.9 days reads 14, 1.5 reads 2, 0.5 reads 1; the first ten minutes of a day are not counted; never 0 while time is left', () => {
  assert.equal(trialDaysLeft(13.9 * DAY), 14); assert.equal(trialDaysLeft(1.5 * DAY), 2); assert.equal(trialDaysLeft(0.5 * DAY), 1);
  assert.equal(trialDaysLeft(14 * DAY), 14, 'a brand-new trial reads 14');
  assert.equal(trialDaysLeft(14 * DAY + CLOCK_ROOM_MS - 1), 14, 'a clock a little behind still reads 14 on day 0');
  assert.equal(trialDaysLeft(14 * DAY + CLOCK_ROOM_MS + DAY), 15, 'a day and ten minutes more is a day more (the room is a small one)');
  assert.equal(trialDaysLeft(1), 1, 'one millisecond left is the last day, not 0'); assert.equal(trialDaysLeft(CLOCK_ROOM_MS), 1);
  assert.equal(trialDaysLeft(0), 0); assert.equal(trialDaysLeft(-5 * DAY), 0); assert.equal(trialDaysLeft(Number.NaN), 0);
  for (const left of [13.9, 1.5, 0.5, 7.2, 2.0001]) assert.equal(trialDaysLeft(left * DAY), Math.max(1, Math.ceil((left * DAY - CLOCK_ROOM_MS) / DAY)));
});

test('trialDaysSame3778 D2. badge, banner and /upgrade take the count from trialDaysLeft and nothing else', () => {
  const badge = read('components/PlanBadge.tsx'), banner = read('components/TrialBanner.tsx'), up = read('app/(main)/upgrade/page.tsx');
  assert.ok(badge.includes("import { trialDaysLeft } from '@/lib/trialDays';") && /trialDaysLeft\(displayTrialEndsAt - now\)/.test(badge), 'the badge does not use trialDaysLeft');
  assert.ok(banner.includes("import { trialDaysLeft } from '@/lib/trialDays';") && banner.includes('const daysLeft = trialDaysLeft(msLeft);'), 'the banner does not use trialDaysLeft');
  assert.ok(up.includes("import { trialDaysLeft } from '@/lib/trialDays';") && up.includes('const trialDays = Number.isFinite(trialMsLeft) ? trialDaysLeft(trialMsLeft) : 0;'), '/upgrade does not use trialDaysLeft');
  for (const [name, src] of [['badge', badge], ['banner', banner], ['upgrade', up]] as const) assert.equal(/Math\.(floor|round|ceil)\([^)]*(86_?400_?000|DAY_MS|24 \* 60 \* 60)/.test(src), false, `${name}: its own day arithmetic is back`);
  assert.ok(up.includes('trialMsLeft = isTrial && trialEndsAt ? trialEndsAt - nowMs : NaN'), '/upgrade does not count from the account trial end and the server clock');
});
