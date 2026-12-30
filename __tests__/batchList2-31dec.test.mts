/* QA (31 Dec): list 2 (#3765), the parts that run as plain functions, REAL code on hand-made inputs.
 *   Y1  feedState with the price's age: a live feed whose prices stopped is "delayed" past the grace time; the backup past its poll plus the grace; left out, the status alone decides as before
 *   X2  crossingSeen: an alert says "crossed earlier" only when the crossing was SEEN in a candle of the window (true), is false when every eligible candle is already past and the window starts after the alert was made, null when nothing can be said
 *   G   pickGeoEvents (the one rule for the war and politics stories, page and briefing alike): newest first, 12 hours, a whole-word keyword, one story per first 50 characters, the limit, a bad date is skipped
 *   N   navRoutes: the drawer's and the footer's one list: no hidden route, every name has English text, and the drawer and the chat's facts read it
 * WHAT IT CANNOT PROVE: the notices on screen, the mails and Telegram lines, the membership stop (X3, X4, X5 need the server and the database). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { feedState, CONNECTING_GRACE_MS, BACKUP_POLL_MS } from '../lib/feedStatus.ts';
import { crossingSeen } from '../lib/priceAlertEval.ts';
import { pickGeoEvents } from '../lib/geoEvents.ts';
import { DRAWER_SECTIONS, FOOTER_PAGES } from '../lib/navRoutes.ts';
import { isHiddenRoute } from '../lib/hiddenRoutes.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;

test('Y1. feedState: a feed whose prices stopped is delayed once the age passes its limit', () => {
  const live = (age: number | null) => feedState('Live', false, 0, age); const back = (age: number | null) => feedState('Live · backup feed', false, 0, age);
  assert.notEqual(live(null), 'delayed', 'no age: the status alone decides'); assert.notEqual(live(CONNECTING_GRACE_MS), 'delayed', 'at the limit it is still live'); assert.equal(live(CONNECTING_GRACE_MS + 1), 'delayed', 'one ms past the limit');
  assert.equal(back(null), 'backup'); assert.equal(back(BACKUP_POLL_MS + CONNECTING_GRACE_MS), 'backup', 'the backup may stand still for its own poll time'); assert.equal(back(BACKUP_POLL_MS + CONNECTING_GRACE_MS + 1), 'delayed');
  assert.equal(feedState('Live', false, 0), live(null), 'left out, the same as before (a call with three arguments)'); assert.ok(BACKUP_POLL_MS === 30_000 && CONNECTING_GRACE_MS > 0);
});

const T0 = Date.UTC(2026, 11, 30, 10, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();
const candle = (startMs: number, low: number, high: number) => ({ startMs, open: (low + high) / 2, high, low, close: (low + high) / 2, volume: 1 }) as never;
const alert = (direction: 'above' | 'below', target_price: number, createdMs: number) => ({ direction, target_price, created_at: iso(createdMs) }) as never;
test('X2. crossingSeen: seen, not seen, or nothing to say', () => {
  const min = 60_000;
  assert.equal(crossingSeen(alert('above', 100, T0 + 30_000), [candle(T0 + min, 99, 99.5), candle(T0 + 2 * min, 99.4, 101)]), true, 'an eligible candle had the price under the target: the crossing was seen');
  assert.equal(crossingSeen(alert('below', 100, T0 + 30_000), [candle(T0 + min, 99, 101)]), true, 'below: a candle whose high was above the target: seen (the mirror of the first case)');
  assert.equal(crossingSeen(alert('below', 100, T0 - 3_600_000), [candle(T0, 98, 99.8), candle(T0 + min, 98.5, 99.5)]), false, 'below: every candle already under the target, the window starts after the alert: not seen');
  assert.equal(crossingSeen(alert('above', 100, T0 - 3_600_000), [candle(T0, 101, 102), candle(T0 + min, 101.5, 103)]), false, 'every eligible candle is already past and the window starts after the alert was made: reached before, not seen');
  assert.equal(crossingSeen(alert('above', 100, T0 + 30_000), null), null, 'candles could not be read');
  assert.equal(crossingSeen(alert('above', 100, T0 + 10 * min), [candle(T0, 99, 101), candle(T0 + min, 99, 101)]), null, 'no candle after the creation minute is eligible yet');
  assert.equal(crossingSeen(alert('above', 100, T0 + 30_000), [candle(T0, 101, 102), candle(T0 + min, 101, 102), candle(T0 + 2 * min, 101, 102)]), null, 'made with the price already past: there was no "earlier"');
});

const row = (headline: string, agoSec: number, now: number, source = 'src') => ({ headline, source, published_at: iso((now - agoSec) * 1000) });
test('G. pickGeoEvents: newest first, 12 hours, whole words, one per 50 characters, the limit', () => {
  const now = 1_800_000_000;
  const A = 'Taiwan holds large scale military exercises as the PLA navy drills near the strait'; const rows = [row(A, 7200, now), row(A + ' again', 3600, now), row('China PLA navy drills near Taiwan', 600, now), row('Council approves plan for stadium', 300, now), row('Taiwan old story', 13 * 3600, now), { headline: 'Taiwan broken date', source: 's', published_at: 'not a date' }];
  const out = pickGeoEvents(rows, now, 8);
  assert.deepEqual(out.map((o) => o.headline), ['China PLA navy drills near Taiwan', A + ' again'], 'newest first; the 13-hour-old, the no-keyword, the broken-date and the 50-character repeat are out');
  assert.match(out[0].tag, /TAIWAN/i); assert.equal(out[0].ts, now - 600);
  assert.equal(pickGeoEvents(rows, now, 1).length, 1, 'the limit'); assert.equal(pickGeoEvents([], now).length, 0);
});

test('N. navRoutes: one list for the drawer and the footer, no hidden page, every name has English text; the drawer and the facts read it', () => {
  const items = [...DRAWER_SECTIONS.flatMap((s) => s.items), ...FOOTER_PAGES]; assert.ok(items.length >= 15, `the list was found (${items.length})`);
  for (const i of items) { assert.equal(isHiddenRoute(i.path), false, `${i.path} is hidden but listed`); assert.ok((EN[i.labelKey] ?? '').length > 0, `${i.path}: ${i.labelKey} has no English name`); }
  assert.equal(new Set(items.map((i) => i.path)).size, items.length, 'a page is listed twice'); assert.ok(items.some((i) => i.path === '/dashboard') && items.some((i) => i.path === '/arena'));
  assert.ok(read('components/NavDrawer.tsx').includes("from '@/lib/navRoutes'"), 'the drawer does not read the shared list'); assert.ok(read('lib/chatProductFacts.ts').includes("from './navRoutes.ts'"), 'the chat facts do not read the shared list');
});
