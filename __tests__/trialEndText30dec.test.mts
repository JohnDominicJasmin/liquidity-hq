/* QA (30 Dec): batch item N, the trial's end is named, not counted: lib/trialEndText.ts run for real.
 *   N1  trialEndParts: "UTC" for no zone, an empty one and an invalid one; the short zone name for a real one; the day is the day in THAT zone and in the reader's language
 *   N2  trialLastDay: today or tomorrow on the reader's own clock, either side of local midnight (the process zone is whatever it is: the times are built from local dates)
 * WHAT IT CANNOT PROVE: the mail's subject and title (they need the mail module's stand-ins), the banner on screen, the welcome retry. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { trialEndParts, trialLastDay, validTimeZone } from '../lib/trialEndText.ts';

const END = Date.UTC(2027, 0, 1, 3, 0);      // Friday 1 January 2027, 03:00 UTC
const LATE = Date.UTC(2027, 0, 1, 20, 0);    // Friday 20:00 UTC = Saturday 05:00 in Tokyo

test('N1. trialEndParts: UTC when the account has no usable zone, the zone\'s own short name when it has one', () => {
  for (const tz of [null, undefined, '', 'Mars/Phobos', 'not a zone']) assert.equal(trialEndParts(END, 'en-US', tz).time, '03:00 UTC', `zone ${JSON.stringify(tz)} reads as UTC`);
  for (const tz of ['UTC', 'Etc/UTC']) assert.equal(trialEndParts(END, 'en-US', tz).time, '03:00 UTC');
  assert.equal(trialEndParts(END, 'en-US', 'Asia/Tokyo').time, '12:00 GMT+9', 'a real zone: its clock and its short name');
  assert.equal(validTimeZone('Asia/Tokyo'), 'Asia/Tokyo'); assert.equal(validTimeZone('Mars/Phobos'), null);
  const utcDay = trialEndParts(LATE, 'en-US', null).day, tokyoDay = trialEndParts(LATE, 'en-US', 'Asia/Tokyo').day;
  assert.match(utcDay, /Friday/); assert.match(tokyoDay, /Saturday/, 'the day is the day in the account\'s zone, not in UTC');
  assert.match(utcDay, /January/); assert.match(utcDay, /\b1\b/);
  const ru = trialEndParts(END, 'ru', null).day; assert.match(ru, /пятница/i, `the day is in the reader's language: ${ru}`); assert.match(ru, /января/);
  assert.doesNotMatch(trialEndParts(END, 'en-US', null).day, /in \d+ days|tomorrow/i, 'the day is named, never counted');
});

test('N2. trialLastDay: today or tomorrow on the reader\'s own clock, either side of local midnight', () => {
  const mid = new Date(2027, 0, 2, 0, 0).getTime();          // local midnight between 1 and 2 January
  const H = 3_600_000;
  assert.equal(trialLastDay(mid - 60_000, mid - H, 'en').when, 'today', 'ends 23:59, now 23:00 the same day');
  assert.equal(trialLastDay(mid + 2 * H, mid - H, 'en').when, 'tomorrow', 'ends 02:00 after midnight, now 23:00 before it');
  assert.equal(trialLastDay(mid + 20 * H, mid + 60_000, 'en').when, 'today', 'ends 20:00, now just after midnight');
  assert.equal(trialLastDay(mid + 26 * H, mid + 60_000, 'en').when, 'tomorrow', 'ends 02:00 the next day');
  assert.match(trialLastDay(mid + 2 * H, mid - H, 'en').time, /^\d{2}:\d{2}$/, 'the time is a 24-hour clock with two digits');
});
